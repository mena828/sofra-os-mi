import crypto from "crypto";
import { NextResponse } from "next/server";
import { checkDuplicateOwner, findTenantByEmailOrSlug, upsertTenantState } from "@/lib/supabaseRest";
import { createSessionToken, hashPassword, sanitizeTenantState, verifyPassword } from "@/lib/security";
import { RestaurantConfig } from "@/lib/types";

function getResetSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.BREVO_API_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sofra-reset-fallback-secret"
  );
}

function signResetOtp(email: string, code: string, expiresAt: number): string {
  return crypto
    .createHmac("sha256", getResetSecret())
    .update(`${email.trim().toLowerCase()}|${code.trim()}|${expiresAt}`)
    .digest("hex");
}

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface TenantPersisted {
  restaurant: RestaurantConfig;
  [key: string]: unknown;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      email?: string;
      phone?: string;
      password?: string;
      accessToken?: string;
      code?: string;
      token?: string;
      expiresAt?: number;
      newPassword?: string;
    };

    if (body.action === "forgot-reset-google") {
      const accessToken = (body.accessToken || "").trim();
      const newPassword = body.newPassword || "";
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!accessToken || !supabaseUrl || !supabaseKey) {
        return NextResponse.json({ ok: false, error: "جلسة Google غير صالحة" }, { status: 400 });
      }
      if (
        newPassword.length < 8 ||
        !/[A-Z]/.test(newPassword) ||
        !/[a-z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword)
      ) {
        return NextResponse.json(
          { ok: false, error: "كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف (حرف كبير + صغير + رقم)" },
          { status: 400 }
        );
      }

      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: { apikey: supabaseKey, Authorization: `Bearer ${accessToken}` },
        cache: "no-store",
      });
      if (!userRes.ok) {
        return NextResponse.json(
          { ok: false, error: "انتهت جلسة Google — يرجى إعادة تسجيل الدخول بـ Google" },
          { status: 401 }
        );
      }
      const supaUser = (await userRes.json()) as { email?: string };
      const verifiedEmail = (supaUser.email || "").trim().toLowerCase();
      if (!verifiedEmail) {
        return NextResponse.json({ ok: false, error: "تعذر قراءة البريد من Google" }, { status: 400 });
      }

      const match = await findTenantByEmailOrSlug<TenantPersisted>(verifiedEmail);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json(
          { ok: false, error: `لا يوجد مطعم مسجل بالبريد (${verifiedEmail})` },
          { status: 404 }
        );
      }

      const updatedState: TenantPersisted = {
        ...match.state,
        restaurant: {
          ...match.state.restaurant,
          ownerPassword: hashPassword(newPassword),
        },
      };
      const saved = await upsertTenantState(match.slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور الجديدة" }, { status: 500 });
      }
      return NextResponse.json({ ok: true, email: verifiedEmail });
    }

    if (body.action === "forgot-send") {
      const cleanEmail = (body.email || "").trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return NextResponse.json({ ok: false, error: "يرجى إدخال بريد إلكتروني صحيح" }, { status: 400 });
      }
      const match = await findTenantByEmailOrSlug<TenantPersisted>(cleanEmail);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json(
          { ok: false, error: "لا يوجد مطعم مسجل بهذا البريد الإلكتروني" },
          { status: 404 }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const token = signResetOtp(cleanEmail, code, expiresAt);
      const html = `<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#0b0e15;color:#fff;padding:24px;border-radius:16px">
        <h2 style="color:#fbbf24;margin:0 0 8px">استرداد كلمة المرور — سُفرة | SofraOS</h2>
        <p>مرحباً، تم طلب إعادة تعيين كلمة المرور لحساب مطعم <b>${match.state.restaurant.nameAr}</b>. أدخل الكود التالي (صالح لمدة 10 دقائق):</p>
        <div style="display:inline-block;padding:12px 24px;border:1px solid #fbbf24;border-radius:12px;font-size:26px;font-weight:bold;letter-spacing:8px;color:#fbbf24;background:#05070b">${code}</div>
      </div>`;

      const brevoKey = process.env.BREVO_API_KEY;
      if (brevoKey) {
        const senderEmail = process.env.BREVO_SENDER_EMAIL || "minaemad4p@gmail.com";
        const brevoRes = await fetch("https://api.brevo.com/v3/smtp/email", {
          method: "POST",
          headers: {
            "api-key": brevoKey,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({
            sender: { name: "سُفرة | SofraOS", email: senderEmail },
            to: [{ email: cleanEmail }],
            subject: `🔐 كود استرداد كلمة المرور في سُفرة: ${code}`,
            htmlContent: html,
          }),
        });
        if (brevoRes.ok) {
          return NextResponse.json({ ok: true, token, expiresAt });
        }
      }

      const resendKey = process.env.RESEND_API_KEY;
      if (resendKey) {
        const rRes = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: process.env.RESEND_FROM_EMAIL || "SofraOS <onboarding@resend.dev>",
            to: [cleanEmail],
            subject: `🔐 كود استرداد كلمة المرور في سُفرة: ${code}`,
            html,
          }),
        });
        if (rRes.ok) {
          return NextResponse.json({ ok: true, token, expiresAt });
        }
      }

      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, token, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود الاسترداد — تأكد من إعداد BREVO_API_KEY في الخادم" },
        { status: 500 }
      );
    }

    if (body.action === "forgot-reset") {
      const cleanEmail = (body.email || "").trim().toLowerCase();
      const code = (body.code || "").trim();
      const token = (body.token || "").trim();
      const expiresAt = Number(body.expiresAt || 0);
      const newPassword = body.newPassword || "";

      if (!cleanEmail || !code || !token || !expiresAt) {
        return NextResponse.json({ ok: false, error: "بيانات الاسترداد غير مكتملة" }, { status: 400 });
      }
      if (Date.now() > expiresAt) {
        return NextResponse.json({ ok: false, error: "انتهت صلاحية الكود — اطلب كوداً جديداً" }, { status: 400 });
      }
      const expected = signResetOtp(cleanEmail, code, expiresAt);
      if (expected !== token) {
        return NextResponse.json({ ok: false, error: "كود الاسترداد غير صحيح" }, { status: 401 });
      }
      if (
        newPassword.length < 8 ||
        !/[A-Z]/.test(newPassword) ||
        !/[a-z]/.test(newPassword) ||
        !/[0-9]/.test(newPassword)
      ) {
        return NextResponse.json(
          { ok: false, error: "كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف (حرف كبير + صغير + رقم)" },
          { status: 400 }
        );
      }

      const match = await findTenantByEmailOrSlug<TenantPersisted>(cleanEmail);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
      }

      const updatedState: TenantPersisted = {
        ...match.state,
        restaurant: {
          ...match.state.restaurant,
          ownerPassword: hashPassword(newPassword),
        },
      };
      const saved = await upsertTenantState(match.slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور الجديدة" }, { status: 500 });
      }
      return NextResponse.json({ ok: true });
    }

    if (body.action === "google-login") {
      const accessToken = (body.accessToken || "").trim();
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (!accessToken || !supabaseUrl || !supabaseKey) {
        return NextResponse.json(
          { ok: false, error: "جلسة Google غير صالحة أو غير مكتملة" },
          { status: 400 }
        );
      }

      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: supabaseKey,
          Authorization: `Bearer ${accessToken}`,
        },
        cache: "no-store",
      });
      if (!userRes.ok) {
        return NextResponse.json(
          { ok: false, error: "انتهت جلسة Google — يرجى تسجيل الدخول بـ Google مرة أخرى" },
          { status: 401 }
        );
      }
      const supaUser = (await userRes.json()) as { email?: string };
      const verifiedEmail = (supaUser.email || "").trim().toLowerCase();
      if (!verifiedEmail) {
        return NextResponse.json(
          { ok: false, error: "تعذر قراءة البريد الإلكتروني من حساب Google" },
          { status: 400 }
        );
      }

      const match = await findTenantByEmailOrSlug<TenantPersisted>(verifiedEmail);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json(
          {
            ok: false,
            notRegistered: true,
            email: verifiedEmail,
            error: `لا يوجد مطعم مسجل بالبريد (${verifiedEmail}) — يمكنك إنشاء حساب جديد الآن`,
          },
          { status: 404 }
        );
      }

      const token = createSessionToken(match.slug);
      const res = NextResponse.json({
        ok: true,
        slug: match.slug,
        state: sanitizeTenantState(match.state),
      });
      res.cookies.set("sofra_session", token, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 30 * 24 * 3600,
      });
      return res;
    }

    if (body.action === "hash-password") {
      const cleanPass = body.password || "";
      if (!cleanPass) return NextResponse.json({ ok: false }, { status: 400 });
      return NextResponse.json({ ok: true, hashed: hashPassword(cleanPass) });
    }

    if (body.action === "check-duplicate") {
      const { duplicateEmail, duplicatePhone } = await checkDuplicateOwner(
        body.email || "",
        body.phone || ""
      );
      if (duplicateEmail && duplicatePhone) {
        return NextResponse.json(
          {
            ok: false,
            field: "both",
            error: "رقم الموبايل والبريد الإلكتروني مسجلين بحساب مطعم تاني بالفعل — استخدم بيانات جديدة أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      if (duplicatePhone) {
        return NextResponse.json(
          {
            ok: false,
            field: "phone",
            error: "رقم الموبايل ده مربوط بحساب مطعم تاني بالفعل — جرب رقم تاني أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      if (duplicateEmail) {
        return NextResponse.json(
          {
            ok: false,
            field: "email",
            error: "البريد الإلكتروني ده مسجل بحساب مطعم تاني بالفعل — جرب إيميل تاني أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    const { email, password } = body;
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPass = password || "";

    if (!cleanEmail || !cleanPass) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال البريد الإلكتروني وكلمة المرور" },
        { status: 400 }
      );
    }

    const match = await findTenantByEmailOrSlug<TenantPersisted>(cleanEmail);
    if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
      return NextResponse.json(
        { ok: false, error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    const restPass = match.state.restaurant.ownerPassword || "";
    if (!verifyPassword(cleanPass, restPass)) {
      return NextResponse.json(
        { ok: false, error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    const token = createSessionToken(match.slug);
    const res = NextResponse.json({
      ok: true,
      slug: match.slug,
      state: sanitizeTenantState(match.state),
    });
    res.cookies.set("sofra_session", token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 30 * 24 * 3600,
    });
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر التحقق من الحساب" }, { status: 500 });
  }
}
