import crypto from "crypto";
import { NextResponse } from "next/server";
import { sendSofraEmail } from "@/lib/mailer";
import { sendCorporateWelcomeEmail } from "@/lib/welcomeEmail";
import { formatPlanDisplayName } from "@/lib/types";
import { checkDuplicateOwner, findTenantByEmailOrSlug, insertSecurityEvent, upsertTenantState } from "@/lib/supabaseRest";
import {
  createSessionToken,
  extractBearerToken,
  hashPassword,
  sanitizeTenantState,
  verifyPassword,
  verifySessionFromRequest,
  verifySessionToken,
} from "@/lib/security";
import { RestaurantConfig } from "@/lib/types";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";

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
    const ip = extractRequestTelemetry(req).ip || "unknown";
    const ipBurst = checkMultiWindowRateLimit([
      { key: `auth:ip:min:${ip}`, windowMs: 60_000, maxRequests: 15 },
    ]);
    if (!ipBurst.allowed) {
      return NextResponse.json(
        {
          ok: false,
          rateLimited: true,
          error: `تم تجاوز الحد المسموح لمحاولات الدخول — يرجى الانتظار ${ipBurst.retryAfterSec} ثانية`,
        },
        { status: 429, headers: { "Retry-After": String(ipBurst.retryAfterSec) } }
      );
    }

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
          mustChangePassword: false,
        },
      };
      const saved = await upsertTenantState(match.slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور الجديدة" }, { status: 500 });
      }
      await insertSecurityEvent({
        id: `sec-pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: match.slug,
        eventType: "password_reset",
        details: `method=google_oauth | email=${verifiedEmail}`,
      });
      return NextResponse.json({ ok: true, email: verifiedEmail });
    }

    if (body.action === "forgot-send") {
      const cleanEmail = (body.email || "").trim().toLowerCase();
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        return NextResponse.json({ ok: false, error: "يرجى إدخال بريد إلكتروني صحيح" }, { status: 400 });
      }
      const otpRl = checkMultiWindowRateLimit([
        { key: `forgot:ip:hr:${ip}`, windowMs: 3_600_000, maxRequests: 15 },
        { key: `forgot:email:min:${cleanEmail}`, windowMs: 60_000, maxRequests: 2 },
        { key: `forgot:email:hr:${cleanEmail}`, windowMs: 3_600_000, maxRequests: 6 },
      ]);
      if (!otpRl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            rateLimited: true,
            error: `تم تجاوز الحد المسموح لإرسال كود الاسترداد — انتظر ${otpRl.retryAfterSec} ثانية`,
          },
          { status: 429, headers: { "Retry-After": String(otpRl.retryAfterSec) } }
        );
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

      const sent = await sendSofraEmail({
        to: cleanEmail,
        subject: `🔐 كود استرداد كلمة المرور في سُفرة: ${code}`,
        html,
      });
      if (sent) {
        return NextResponse.json({ ok: true, token, expiresAt });
      }

      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, token, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود الاسترداد — تأكد من إعداد GMAIL_APP_PASSWORD في الخادم" },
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
      const validOtp =
        expected.length === token.length &&
        crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(token));
      if (!validOtp) {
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
          mustChangePassword: false,
        },
      };
      const saved = await upsertTenantState(match.slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور الجديدة" }, { status: 500 });
      }
      await insertSecurityEvent({
        id: `sec-pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: match.slug,
        eventType: "password_reset",
        details: `method=email_otp | email=${cleanEmail}`,
      });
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

      const token = createSessionToken(
        match.slug,
        Number(match.state.restaurant.sessionVersion) || 1
      );
      const res = NextResponse.json({
        ok: true,
        slug: match.slug,
        sessionToken: token,
        ownerEmail: verifiedEmail,
        restaurantName: match.state.restaurant.nameAr || match.slug,
        mustChangePassword: Boolean(match.state.restaurant.mustChangePassword),
        state: sanitizeTenantState(match.state, true),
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

    if (body.action === "verify-session") {
      const targetSlug = String((body as { slug?: string }).slug || "").trim().toLowerCase();
      if (!targetSlug || targetSlug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      const match = await findTenantByEmailOrSlug<TenantPersisted>(targetSlug);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
      }
      const serverVer = Number(match.state.restaurant.sessionVersion) || 1;
      const bearer = extractBearerToken(req);
      const authed =
        (bearer && verifySessionToken(`sofra_session=${bearer}`, match.slug, serverVer)) ||
        verifySessionToken(req.headers.get("cookie"), match.slug, serverVer);
      if (!authed) {
        return NextResponse.json({ ok: false, error: "انتهت صلاحية الجلسة" }, { status: 401 });
      }
      return NextResponse.json({
        ok: true,
        slug: match.slug,
        restaurantName: match.state.restaurant.nameAr || match.slug,
        state: sanitizeTenantState(match.state, true),
      });
    }

    if (body.action === "mint-mobile-token") {
      const targetSlug = String((body as { slug?: string }).slug || "").trim().toLowerCase();
      if (!targetSlug || targetSlug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      const match = await findTenantByEmailOrSlug<TenantPersisted>(targetSlug);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
      }
      const serverVer = Number(match.state.restaurant.sessionVersion) || 1;
      if (!verifySessionFromRequest(req, match.slug, serverVer)) {
        return NextResponse.json({ ok: false, error: "غير مصرح — يرجى تسجيل الدخول أولاً" }, { status: 401 });
      }
      const token = createSessionToken(match.slug, serverVer);
      return NextResponse.json({
        ok: true,
        slug: match.slug,
        sessionToken: token,
        restaurantName: match.state.restaurant.nameAr || match.slug,
        ownerEmail: match.state.restaurant.ownerEmail || "",
      });
    }

    if (body.action === "change-owner-credentials") {
      const slug = String((body as { slug?: string }).slug || "").trim();
      if (!slug || !verifySessionFromRequest(req, slug)) {
        return NextResponse.json({ ok: false, error: "غير مصرح — يرجى إعادة تسجيل الدخول" }, { status: 401 });
      }
      const match = await findTenantByEmailOrSlug<TenantPersisted>(slug);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
      }
      const serverVer = Number(match.state.restaurant.sessionVersion) || 1;
      if (!verifySessionFromRequest(req, slug, serverVer)) {
        return NextResponse.json({ ok: false, error: "غير مصرح — يرجى إعادة تسجيل الدخول" }, { status: 401 });
      }
      const currentPassword = String((body as { currentPassword?: string }).currentPassword || "");
      const newEmail = String((body as { newEmail?: string }).newEmail || "").trim().toLowerCase();
      const newPassword = String(body.newPassword || "");

      const storedPass = match.state.restaurant.ownerPassword || "";
      if (storedPass && !verifyPassword(currentPassword, storedPass)) {
        return NextResponse.json({ ok: false, error: "كلمة المرور الحالية غير صحيحة" }, { status: 401 });
      }
      if (!newEmail && !newPassword) {
        return NextResponse.json({ ok: false, error: "يرجى إدخال البريد الإلكتروني الجديد أو كلمة المرور الجديدة" }, { status: 400 });
      }
      if (newEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return NextResponse.json({ ok: false, error: "صيغة البريد الإلكتروني غير صحيحة" }, { status: 400 });
      }
      if (
        newEmail &&
        newEmail !== (match.state.restaurant.ownerEmail || "").trim().toLowerCase()
      ) {
        const { duplicateEmail } = await checkDuplicateOwner(newEmail, "");
        if (duplicateEmail) {
          return NextResponse.json({ ok: false, error: "هذا البريد الإلكتروني مستخدم في مطعم آخر بالفعل" }, { status: 409 });
        }
      }
      if (
        newPassword &&
        (newPassword.length < 8 ||
          !/[A-Z]/.test(newPassword) ||
          !/[a-z]/.test(newPassword) ||
          !/[0-9]/.test(newPassword))
      ) {
        return NextResponse.json(
          { ok: false, error: "كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف (حرف كبير + صغير + رقم)" },
          { status: 400 }
        );
      }
      if (newPassword && storedPass && verifyPassword(newPassword, storedPass)) {
        return NextResponse.json(
          { ok: false, error: "كلمة السر الجديدة هي نفس كلمة السر الحالية — أدخل كلمة سر جديدة" },
          { status: 400 }
        );
      }

      const updatedState: TenantPersisted = {
        ...match.state,
        restaurant: {
          ...match.state.restaurant,
          ...(newEmail ? { ownerEmail: newEmail } : {}),
          ...(newPassword ? { ownerPassword: hashPassword(newPassword), mustChangePassword: false } : {}),
        },
      };
      const saved = await upsertTenantState(match.slug, updatedState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ التعديلات" }, { status: 500 });
      }
      await insertSecurityEvent({
        id: `sec-cred-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: match.slug,
        eventType: "password_reset",
        details: `method=owner_self_change | emailChanged=${Boolean(newEmail)} | passChanged=${Boolean(newPassword)}`,
      });
      return NextResponse.json({
        ok: true,
        ownerEmail: updatedState.restaurant.ownerEmail || "",
        mustChangePassword: Boolean(updatedState.restaurant.mustChangePassword),
      });
    }

    if (body.action === "pin-login" || body.action === "staff-login" || body.action === "verify-manager-pin") {
      const targetSlug = String((body as { slug?: string }).slug || "").trim().toLowerCase();
      const enteredPin = String(
        (body as { pin?: string; passcode?: string }).pin ??
          (body as { passcode?: string }).passcode ??
          body.password ??
          ""
      ).trim();
      const screen = String((body as { screen?: string }).screen || "pos").trim().toLowerCase();

      if (!targetSlug || targetSlug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      if (targetSlug === "nile-grill") {
        const isDemoValid =
          body.action === "verify-manager-pin"
            ? enteredPin === "202600"
            : enteredPin === "202600" || enteredPin === "1122" || enteredPin === "3344" || enteredPin === "5566";
        if (!isDemoValid) {
          return NextResponse.json({ ok: false, error: "رمز الدخول التجريبي غير صحيح" }, { status: 401 });
        }
        return NextResponse.json({ ok: true, isDemo: true, slug: "nile-grill" });
      }

      const match = await findTenantByEmailOrSlug<TenantPersisted>(targetSlug);
      if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
        return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
      }
      const rest = match.state.restaurant;
      const isDemo = Boolean(rest.is_demo) || match.slug === "nile-grill";
      if (!isDemo && enteredPin === "202600") {
        return NextResponse.json(
          { ok: false, error: "غير مسموح باستخدام الرمز التجريبي 202600 لمطعم حقيقي" },
          { status: 403 }
        );
      }

      if (body.action === "verify-manager-pin") {
        const storedMgr = String(rest.managerPasscode || "").trim();
        if (!isDemo && !storedMgr) {
          return NextResponse.json(
            {
              ok: false,
              error: "لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير من Google لتعيينه",
            },
            { status: 403 }
          );
        }
        let valid = false;
        if (storedMgr.startsWith("sha256$")) {
          const [, salt, expectedHex] = storedMgr.split("$");
          if (salt && expectedHex) {
            const actualHex = crypto.createHash("sha256").update(`${salt}:${enteredPin}`).digest("hex");
            valid =
              actualHex.length === expectedHex.length &&
              crypto.timingSafeEqual(Buffer.from(actualHex), Buffer.from(expectedHex));
          }
        } else {
          valid = Boolean(storedMgr) && storedMgr === enteredPin;
        }
        if (!valid) {
          return NextResponse.json({ ok: false, error: "باسورد المدير غير صحيح" }, { status: 401 });
        }
        return NextResponse.json({ ok: true, slug: match.slug });
      }

      const screenPins = rest.screenPins as Record<string, string | undefined> | undefined;
      const expectedScreenPin = String(screenPins?.[screen] || "").trim();
      if (!isDemo && !expectedScreenPin) {
        return NextResponse.json(
          {
            ok: false,
            error: "لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير من Google لتعيينه",
          },
          { status: 403 }
        );
      }
      if (!expectedScreenPin || enteredPin !== expectedScreenPin) {
        return NextResponse.json({ ok: false, error: "رمز الدخول غير صحيح" }, { status: 401 });
      }
      return NextResponse.json({ ok: true, slug: match.slug, screen });
    }

    if (body.action === "send-welcome-email") {
      const targetSlug = String((body as { slug?: string }).slug || "").trim().toLowerCase();
      if (!targetSlug || targetSlug === "nile-grill" || targetSlug === ADMIN_ROW_SLUG) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
      if (!verifySessionFromRequest(req, targetSlug)) {
        return NextResponse.json({ ok: false, error: "غير مصرح" }, { status: 401 });
      }
      const match = await findTenantByEmailOrSlug<TenantPersisted>(targetSlug);
      const ownerEmail = match?.state?.restaurant?.ownerEmail?.trim().toLowerCase() || "";
      if (!match?.state?.restaurant || !ownerEmail) {
        return NextResponse.json({ ok: false, error: "لا يوجد بريد إلكتروني للمطعم" }, { status: 404 });
      }
      void sendCorporateWelcomeEmail({
        to: ownerEmail,
        restaurantName: match.state.restaurant.nameAr || targetSlug,
        slug: match.slug,
        planLabel: formatPlanDisplayName(match.state.restaurant.plan, true),
      });
      return NextResponse.json({ ok: true });
    }

    if (body.action === "logout") {
      const res = NextResponse.json({ ok: true });
      res.cookies.set("sofra_session", "", {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 0,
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

    const token = createSessionToken(
      match.slug,
      Number(match.state.restaurant.sessionVersion) || 1
    );
    const res = NextResponse.json({
      ok: true,
      slug: match.slug,
      sessionToken: token,
      ownerEmail: match.state.restaurant.ownerEmail || cleanEmail,
      restaurantName: match.state.restaurant.nameAr || match.slug,
      mustChangePassword: Boolean(match.state.restaurant.mustChangePassword),
      state: sanitizeTenantState(match.state, true),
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
