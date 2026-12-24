import { NextResponse } from "next/server";
import { checkDuplicateOwner, findTenantByEmailOrSlug } from "@/lib/supabaseRest";
import { createSessionToken, hashPassword, sanitizeTenantState, verifyPassword } from "@/lib/security";
import { RestaurantConfig } from "@/lib/types";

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
    };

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
