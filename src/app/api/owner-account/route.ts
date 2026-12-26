import crypto from "crypto";
import { NextResponse } from "next/server";
import { getRequestAuthContext } from "@/lib/adminAuth";
import { sendSofraEmail } from "@/lib/mailer";
import {
  createSessionToken,
  hashPassword,
  verifyPassword,
} from "@/lib/security";
import {
  checkDuplicateOwner,
  fetchTenantState,
  insertSecurityEvent,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";
import { trackTenantUsage } from "@/lib/usageTracker";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_MAX_HITS = 20;

const rateHits = new Map<string, { count: number; resetAt: number }>();

type OtpPurpose =
  | "verify_current"
  | "change_email_current"
  | "change_email_new"
  | "change_password";

interface OwnerAccountOtpRecord {
  purpose: OtpPurpose;
  targetEmail: string;
  codeHash: string;
  expiresAt: number;
  used: boolean;
  requestedAt: number;
}

interface TenantPersisted {
  restaurant: RestaurantConfig;
  ownerAccountOtp?: OwnerAccountOtpRecord;
  [key: string]: unknown;
}

function getClientIp(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const entry = rateHits.get(key);
  if (!entry || now > entry.resetAt) {
    rateHits.set(key, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_MAX_HITS;
}

function getOtpSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sofra-owner-otp-secret"
  );
}

function hashOtpCode(
  slug: string,
  purpose: OtpPurpose,
  targetEmail: string,
  code: string
): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${slug}|${purpose}|${targetEmail.trim().toLowerCase()}|${code.trim()}`)
    .digest("hex");
}

function verifyOtpRecord(
  record: OwnerAccountOtpRecord | undefined,
  slug: string,
  purpose: OtpPurpose,
  targetEmail: string,
  code: string
): { ok: true } | { ok: false; error: string; status: number } {
  const cleanCode = code.trim();
  if (!/^\d{6}$/.test(cleanCode)) {
    return { ok: false, error: "أدخل كود التحقق المكون من 6 أرقام", status: 400 };
  }
  if (!record || record.purpose !== purpose) {
    return { ok: false, error: "لم يتم طلب كود تحقق صالح — اطلب كوداً جديداً", status: 400 };
  }
  if (record.used) {
    return { ok: false, error: "تم استخدام هذا الكود من قبل — اطلب كوداً جديداً", status: 400 };
  }
  if (record.targetEmail.trim().toLowerCase() !== targetEmail.trim().toLowerCase()) {
    return { ok: false, error: "البريد الإلكتروني لا يطابق طلب التحقق", status: 400 };
  }
  if (Date.now() > record.expiresAt) {
    return { ok: false, error: "انتهت صلاحية الكود (5 دقائق) — اطلب كوداً جديداً", status: 400 };
  }
  const expected = hashOtpCode(slug, purpose, targetEmail, cleanCode);
  const valid =
    expected.length === record.codeHash.length &&
    crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(record.codeHash));
  if (!valid) {
    return { ok: false, error: "كود التحقق غير صحيح", status: 401 };
  }
  return { ok: true };
}

function isStrongPassword(pw: string): boolean {
  return (
    pw.length >= 8 &&
    /[A-Z]/.test(pw) &&
    /[a-z]/.test(pw) &&
    /[0-9]/.test(pw)
  );
}

function buildOwnerOtpEmailHtml(params: {
  code: string;
  title: string;
  subtitle: string;
  restaurantName: string;
}) {
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background-color:#05070b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#f4f4f5;">
  <div style="max-width:520px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272a;background-color:#0b0e15;">
    <div style="padding:20px 24px;background:linear-gradient(135deg,#18130a 0%,#0b0e15 70%);border-bottom:1px solid #27272a;">
      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#fbbf24;color:#09090b;font-size:11px;font-weight:900;">
        أمان حساب المدير • OTP
      </span>
      <h1 style="margin:10px 0 4px;font-size:19px;font-weight:900;color:#ffffff;">${params.title}</h1>
      <p style="margin:0;font-size:12px;color:#fbbf24;font-weight:700;">${params.restaurantName || "SofraOS"}</p>
    </div>
    <div style="padding:24px;text-align:center;">
      <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#e4e4f5;">${params.subtitle}</p>
      <div style="display:inline-block;padding:14px 28px;border-radius:16px;border:1px solid #fbbf24;background-color:#07090e;font-family:monospace;font-size:30px;font-weight:900;letter-spacing:9px;color:#fbbf24;">
        ${params.code}
      </div>
      <p style="margin:18px 0 0;font-size:12px;color:#a1a1aa;">صالح لمدة 5 دقائق ولمرة واحدة فقط.</p>
    </div>
  </div>
</body>
</html>`;
}

async function resolveTargetSlug(
  req: Request,
  explicitSlug?: string | null
): Promise<{ ok: true; slug: string; isAdmin: boolean } | { ok: false; res: NextResponse }> {
  const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
  if (!isAdmin && !sessionSlug) {
    return {
      ok: false,
      res: NextResponse.json(
        { ok: false, error: "غير مصرح — يرجى تسجيل الدخول أولاً" },
        { status: 401 }
      ),
    };
  }
  const cleanExplicit = (explicitSlug || "").trim();
  const slug = cleanExplicit || sessionSlug || "";
  if (!slug || slug === ADMIN_ROW_SLUG) {
    return {
      ok: false,
      res: NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 }),
    };
  }
  if (!isAdmin && sessionSlug !== slug) {
    return {
      ok: false,
      res: NextResponse.json(
        { ok: false, error: "غير مصرح بالوصول إلى حساب مطعم آخر" },
        { status: 403 }
      ),
    };
  }
  return { ok: true, slug, isAdmin };
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const auth = await resolveTargetSlug(req, url.searchParams.get("slug"));
    if (!auth.ok) return auth.res;

    const row = await fetchTenantState<TenantPersisted>(auth.slug);
    if (!row?.state?.restaurant) {
      return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
    }
    const rest = row.state.restaurant;
    const isGoogle = rest.authProvider === "google";
    return NextResponse.json({
      ok: true,
      slug: auth.slug,
      ownerEmail: (rest.ownerEmail || "").trim().toLowerCase(),
      ownerEmailVerified: Boolean(rest.ownerEmailVerified) || isGoogle,
      hasPassword: Boolean(rest.ownerPassword),
      authProvider: rest.authProvider || "password",
    });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر تحميل بيانات الحساب" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as
      | {
          action?: string;
          slug?: string;
          code?: string;
          otpCode?: string;
          currentEmailOtpCode?: string;
          currentPassword?: string;
          newEmail?: string;
          newPassword?: string;
        }
      | null;

    if (!body?.action) {
      return NextResponse.json({ ok: false, error: "طلب غير صالح" }, { status: 400 });
    }

    const auth = await resolveTargetSlug(req, body.slug);
    if (!auth.ok) return auth.res;

    const ip = getClientIp(req);
    if (isRateLimited(`${ip}|${auth.slug}`)) {
      return NextResponse.json(
        { ok: false, error: "محاولات كثيرة — يرجى الانتظار قليلاً ثم المحاولة" },
        { status: 429 }
      );
    }

    const row = await fetchTenantState<TenantPersisted>(auth.slug);
    if (!row?.state?.restaurant) {
      return NextResponse.json({ ok: false, error: "الحساب غير موجود" }, { status: 404 });
    }

    const state = row.state;
    const rest = state.restaurant;
    const currentEmail = (rest.ownerEmail || "").trim().toLowerCase();
    const restaurantName = rest.nameAr || auth.slug;

    // 1. Send OTP to verify current ownerEmail
    if (body.action === "verify-email-send") {
      if (!currentEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail)) {
        return NextResponse.json(
          { ok: false, error: "لا يوجد بريد إلكتروني مسجل لهذا الحساب" },
          { status: 400 }
        );
      }
      if (
        state.ownerAccountOtp &&
        !state.ownerAccountOtp.used &&
        Date.now() - state.ownerAccountOtp.requestedAt < OTP_RESEND_COOLDOWN_MS
      ) {
        const waitSec = Math.ceil(
          (OTP_RESEND_COOLDOWN_MS - (Date.now() - state.ownerAccountOtp.requestedAt)) / 1000
        );
        return NextResponse.json(
          { ok: false, error: `يرجى الانتظار ${waitSec} ثانية قبل إعادة إرسال الكود` },
          { status: 429 }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const otpRecord: OwnerAccountOtpRecord = {
        purpose: "verify_current",
        targetEmail: currentEmail,
        codeHash: hashOtpCode(auth.slug, "verify_current", currentEmail, code),
        expiresAt,
        used: false,
        requestedAt: Date.now(),
      };

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: otpRecord,
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ طلب التحقق" }, { status: 500 });
      }

      const sent = await sendSofraEmail({
        to: currentEmail,
        subject: `🔐 كود تأكيد بريدك الإلكتروني في سُفرة: ${code}`,
        html: buildOwnerOtpEmailHtml({
          code,
          title: "تأكيد البريد الإلكتروني",
          subtitle: "أدخل هذا الكود لتوثيق بريد حساب المدير في لوحة التحكم:",
          restaurantName,
        }),
      });
      if (sent) {
        trackTenantUsage(auth.slug, "otp", 1).catch(() => {});
        return NextResponse.json({ ok: true, expiresAt });
      }
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود التحقق — يرجى المحاولة لاحقاً" },
        { status: 502 }
      );
    }

    // 2. Confirm current ownerEmail OTP
    if (body.action === "verify-email-confirm") {
      const check = verifyOtpRecord(
        state.ownerAccountOtp,
        auth.slug,
        "verify_current",
        currentEmail,
        body.code || ""
      );
      if (!check.ok) {
        return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
      }

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: { ...state.ownerAccountOtp!, used: true },
        restaurant: {
          ...rest,
          ownerEmail: currentEmail,
          ownerEmailVerified: true,
        },
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ حالة التوثيق" }, { status: 500 });
      }

      await insertSecurityEvent({
        id: `sec-ev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: auth.slug,
        eventType: "email_verified",
        details: `email=${currentEmail}`,
      });
      return NextResponse.json({ ok: true, ownerEmailVerified: true });
    }

    // 3. Send OTP to current email (for Google-only / passwordless accounts before changing email)
    if (body.action === "change-email-send-current-otp") {
      if (!currentEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail)) {
        return NextResponse.json(
          { ok: false, error: "لا يوجد بريد حالي مسجل" },
          { status: 400 }
        );
      }
      if (
        state.ownerAccountOtp &&
        !state.ownerAccountOtp.used &&
        Date.now() - state.ownerAccountOtp.requestedAt < OTP_RESEND_COOLDOWN_MS
      ) {
        const waitSec = Math.ceil(
          (OTP_RESEND_COOLDOWN_MS - (Date.now() - state.ownerAccountOtp.requestedAt)) / 1000
        );
        return NextResponse.json(
          { ok: false, error: `يرجى الانتظار ${waitSec} ثانية قبل إعادة إرسال الكود` },
          { status: 429 }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const otpRecord: OwnerAccountOtpRecord = {
        purpose: "change_email_current",
        targetEmail: currentEmail,
        codeHash: hashOtpCode(auth.slug, "change_email_current", currentEmail, code),
        expiresAt,
        used: false,
        requestedAt: Date.now(),
      };

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: otpRecord,
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ طلب التحقق" }, { status: 500 });
      }

      const sent = await sendSofraEmail({
        to: currentEmail,
        subject: `🔐 كود تأكيد تغيير البريد الإلكتروني: ${code}`,
        html: buildOwnerOtpEmailHtml({
          code,
          title: "تأكيد الهوية لتغيير البريد",
          subtitle: "أدخل هذا الكود لتأكيد ملكيتك للبريد الحالي قبل تغييره:",
          restaurantName,
        }),
      });
      if (sent) {
        trackTenantUsage(auth.slug, "otp", 1).catch(() => {});
        return NextResponse.json({ ok: true, expiresAt });
      }
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود التحقق للبريد الحالي" },
        { status: 502 }
      );
    }

    // 4. Send OTP to NEW email after verifying current password OR current email OTP
    if (body.action === "change-email-send-otp") {
      const newEmail = (body.newEmail || "").trim().toLowerCase();
      if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return NextResponse.json({ ok: false, error: "صيغة البريد الجديد غير صحيحة" }, { status: 400 });
      }
      if (newEmail === currentEmail) {
        return NextResponse.json(
          { ok: false, error: "البريد الجديد مطابق للبريد الحالي" },
          { status: 400 }
        );
      }

      const storedPass = rest.ownerPassword || "";
      const hasCurrentPw = Boolean(body.currentPassword);
      const hasCurrentOtp = Boolean(body.currentEmailOtpCode);

      if (hasCurrentPw && storedPass) {
        if (!verifyPassword(body.currentPassword || "", storedPass)) {
          return NextResponse.json(
            { ok: false, error: "كلمة المرور الحالية غير صحيحة" },
            { status: 401 }
          );
        }
      } else if (hasCurrentOtp) {
        const check = verifyOtpRecord(
          state.ownerAccountOtp,
          auth.slug,
          "change_email_current",
          currentEmail,
          body.currentEmailOtpCode || ""
        );
        if (!check.ok) {
          return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
        }
      } else {
        return NextResponse.json(
          {
            ok: false,
            error: storedPass
              ? "يرجى إدخال كلمة المرور الحالية أو كود OTP المرسل للبريد الحالي"
              : "يرجى تأكيد البريد الحالي بكود OTP أولاً",
          },
          { status: 400 }
        );
      }

      const { duplicateEmail } = await checkDuplicateOwner(newEmail, "");
      if (duplicateEmail) {
        return NextResponse.json(
          { ok: false, error: "هذا البريد الإلكتروني مستخدم في مطعم آخر بالفعل" },
          { status: 409 }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const otpRecord: OwnerAccountOtpRecord = {
        purpose: "change_email_new",
        targetEmail: newEmail,
        codeHash: hashOtpCode(auth.slug, "change_email_new", newEmail, code),
        expiresAt,
        used: false,
        requestedAt: Date.now(),
      };

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: otpRecord,
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ طلب تغيير البريد" }, { status: 500 });
      }

      const sent = await sendSofraEmail({
        to: newEmail,
        subject: `🔐 كود تأكيد بريدك الإلكتروني الجديد في سُفرة: ${code}`,
        html: buildOwnerOtpEmailHtml({
          code,
          title: "تأكيد البريد الإلكتروني الجديد",
          subtitle: "أدخل هذا الكود لإتمام تغيير بريد تسجيل الدخول لحسابك:",
          restaurantName,
        }),
      });
      if (sent) {
        trackTenantUsage(auth.slug, "otp", 1).catch(() => {});
        return NextResponse.json({ ok: true, expiresAt, targetEmail: newEmail });
      }
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, expiresAt, targetEmail: newEmail, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود التحقق للبريد الجديد" },
        { status: 502 }
      );
    }

    // 5. Confirm NEW email OTP and swap ownerEmail
    if (body.action === "change-email-confirm") {
      const newEmail = (body.newEmail || "").trim().toLowerCase();
      if (!newEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(newEmail)) {
        return NextResponse.json({ ok: false, error: "صيغة البريد الجديد غير صحيحة" }, { status: 400 });
      }

      const check = verifyOtpRecord(
        state.ownerAccountOtp,
        auth.slug,
        "change_email_new",
        newEmail,
        body.code || ""
      );
      if (!check.ok) {
        return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
      }

      const { duplicateEmail } = await checkDuplicateOwner(newEmail, "");
      if (duplicateEmail) {
        return NextResponse.json(
          { ok: false, error: "هذا البريد الإلكتروني مستخدم في مطعم آخر بالفعل" },
          { status: 409 }
        );
      }

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: { ...state.ownerAccountOtp!, used: true },
        restaurant: {
          ...rest,
          ownerEmail: newEmail,
          ownerEmailVerified: true,
        },
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر تحديث البريد الإلكتروني" }, { status: 500 });
      }

      await insertSecurityEvent({
        id: `sec-em-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: auth.slug,
        eventType: "email_changed",
        details: `from=${currentEmail} | to=${newEmail}`,
      });

      const res = NextResponse.json({
        ok: true,
        ownerEmail: newEmail,
        ownerEmailVerified: true,
      });
      if (!auth.isAdmin) {
        const refreshed = createSessionToken(auth.slug);
        res.cookies.set("sofra_session", refreshed, {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 30 * 24 * 3600,
        });
      }
      return res;
    }

    // 6. Send OTP for password change
    if (body.action === "change-password-send-otp") {
      if (!currentEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(currentEmail)) {
        return NextResponse.json(
          { ok: false, error: "لا يوجد بريد إلكتروني مسجل لإرسال الكود" },
          { status: 400 }
        );
      }
      if (
        state.ownerAccountOtp &&
        !state.ownerAccountOtp.used &&
        Date.now() - state.ownerAccountOtp.requestedAt < OTP_RESEND_COOLDOWN_MS
      ) {
        const waitSec = Math.ceil(
          (OTP_RESEND_COOLDOWN_MS - (Date.now() - state.ownerAccountOtp.requestedAt)) / 1000
        );
        return NextResponse.json(
          { ok: false, error: `يرجى الانتظار ${waitSec} ثانية قبل إعادة إرسال الكود` },
          { status: 429 }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + OTP_TTL_MS;
      const otpRecord: OwnerAccountOtpRecord = {
        purpose: "change_password",
        targetEmail: currentEmail,
        codeHash: hashOtpCode(auth.slug, "change_password", currentEmail, code),
        expiresAt,
        used: false,
        requestedAt: Date.now(),
      };

      const saved = await upsertTenantState(auth.slug, {
        ...state,
        ownerAccountOtp: otpRecord,
      });
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ طلب تغيير كلمة المرور" }, { status: 500 });
      }

      const sent = await sendSofraEmail({
        to: currentEmail,
        subject: `🔐 كود تغيير كلمة المرور في سُفرة: ${code}`,
        html: buildOwnerOtpEmailHtml({
          code,
          title: "تغيير كلمة المرور",
          subtitle: "أدخل هذا الكود لتأكيد تغيير كلمة مرور حساب المدير:",
          restaurantName,
        }),
      });
      if (sent) {
        trackTenantUsage(auth.slug, "otp", 1).catch(() => {});
        return NextResponse.json({ ok: true, expiresAt });
      }
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود تغيير كلمة المرور" },
        { status: 502 }
      );
    }

    // 7. Change password (via currentPassword OR Email OTP)
    if (body.action === "change-password") {
      const newPassword = body.newPassword || "";
      const storedPass = rest.ownerPassword || "";
      if (storedPass && newPassword && verifyPassword(newPassword, storedPass)) {
        return NextResponse.json(
          {
            ok: false,
            error: "كلمة السر الجديدة هي نفس كلمة السر الحالية — أدخل كلمة سر جديدة",
          },
          { status: 400 }
        );
      }

      if (!isStrongPassword(newPassword)) {
        return NextResponse.json(
          {
            ok: false,
            error: "كلمة المرور الجديدة يجب أن تكون 8 أحرف على الأقل (حرف كبير + صغير + رقم)",
          },
          { status: 400 }
        );
      }
      let usedOtp = false;

      if (body.otpCode) {
        const check = verifyOtpRecord(
          state.ownerAccountOtp,
          auth.slug,
          "change_password",
          currentEmail,
          body.otpCode
        );
        if (!check.ok) {
          return NextResponse.json({ ok: false, error: check.error }, { status: check.status });
        }
        usedOtp = true;
      } else if (storedPass) {
        if (!body.currentPassword || !verifyPassword(body.currentPassword, storedPass)) {
          return NextResponse.json(
            { ok: false, error: "كلمة المرور الحالية غير صحيحة" },
            { status: 401 }
          );
        }
      } else {
        return NextResponse.json(
          { ok: false, error: "يرجى تأكيد هويتك بكود OTP المرسل لإيميلك أولاً" },
          { status: 400 }
        );
      }

      const nextState: TenantPersisted = {
        ...state,
        ...(usedOtp && state.ownerAccountOtp
          ? { ownerAccountOtp: { ...state.ownerAccountOtp, used: true } }
          : {}),
        restaurant: {
          ...rest,
          ownerPassword: hashPassword(newPassword),
          mustChangePassword: false,
        },
      };

      const saved = await upsertTenantState(auth.slug, nextState);
      if (!saved) {
        return NextResponse.json({ ok: false, error: "تعذر حفظ كلمة المرور الجديدة" }, { status: 500 });
      }

      await insertSecurityEvent({
        id: `sec-pw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        tenantSlug: auth.slug,
        eventType: "password_changed",
        details: `method=${usedOtp ? "email_otp" : "current_password"}`,
      });

      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "إجراء غير مدعوم" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "حدث خطأ في السيرفر" }, { status: 500 });
  }
}
