import crypto from "crypto";
import { NextResponse } from "next/server";
import { sendSofraEmail } from "@/lib/mailer";
import { trackTenantUsage } from "@/lib/usageTracker";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";

function getOtpSecret(): string {
  return (
    process.env.ADMIN_RECOVERY_KEY ||
    process.env.RESEND_API_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    "sofra-otp-fallback-secret"
  );
}

function signOtp(email: string, code: string, expiresAt: number): string {
  return crypto
    .createHmac("sha256", getOtpSecret())
    .update(`${email.trim().toLowerCase()}|${code.trim()}|${expiresAt}`)
    .digest("hex");
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildOtpEmailHtml(code: string, restaurantName: string) {
  const safeName = escapeHtml(restaurantName || "مطعمك");
  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background-color:#05070b;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#f4f4f5;">
  <div style="max-width:520px;margin:0 auto;border-radius:20px;overflow:hidden;border:1px solid #27272a;background-color:#0b0e15;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
    <div style="padding:22px 24px;background:linear-gradient(135deg,#18130a 0%,#0b0e15 70%);border-bottom:1px solid #27272a;">
      <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#fbbf24;color:#09090b;font-size:11px;font-weight:900;">
        تأكيد الحساب • OTP
      </span>
      <h1 style="margin:10px 0 4px;font-size:20px;font-weight:900;color:#ffffff;">كود تفعيل مطعمك في سُفرة</h1>
      <p style="margin:0;font-size:12px;color:#fbbf24;font-weight:700;">SofraOS Cloud Restaurant System</p>
    </div>

    <div style="padding:26px 24px;text-align:center;">
      <p style="margin:0 0 18px;font-size:14px;line-height:1.7;color:#e4e4f5;">
        أهلاً بك في <b>سُفرة</b>! لإكمال تسجيل مطعم <b>«${safeName}»</b> وحماية حسابك، أدخل كود التحقق التالي (صالح لمدة 10 دقائق):
      </p>

      <div style="display:inline-block;padding:16px 32px;border-radius:16px;border:1px solid #fbbf24;background-color:#07090e;font-family:monospace;font-size:32px;font-weight:900;letter-spacing:10px;color:#fbbf24;">
        ${code}
      </div>

      <p style="margin:20px 0 0;font-size:12px;color:#a1a1aa;">
        لو لم تطلب إنشاء حساب على سُفرة، يمكنك تجاهل هذه الرسالة بأمان.
      </p>
    </div>

    <div style="padding:14px 24px;border-top:1px solid #1f2430;background-color:#07090e;text-align:center;font-size:11px;color:#71717a;">
      © 2026 SofraOS • حماية ذكية للمطاعم
    </div>
  </div>
</body>
</html>`;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "send" | "verify";
      email?: string;
      restaurantName?: string;
      tenantSlug?: string;
      code?: string;
      token?: string;
      expiresAt?: number;
    };

    const cleanEmail = (body.email || "").trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return NextResponse.json({ ok: false, error: "البريد الإلكتروني غير صحيح" }, { status: 400 });
    }

    if (body.action === "send") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const rl = checkMultiWindowRateLimit([
        { key: `otp:ip:min:${ip}`, windowMs: 60_000, maxRequests: 5 },
        { key: `otp:ip:hr:${ip}`, windowMs: 3_600_000, maxRequests: 20 },
        { key: `otp:email:min:${cleanEmail}`, windowMs: 60_000, maxRequests: 2 },
        { key: `otp:email:hr:${cleanEmail}`, windowMs: 3_600_000, maxRequests: 8 },
      ]);
      if (!rl.allowed) {
        return NextResponse.json(
          {
            ok: false,
            rateLimited: true,
            error: `تم تجاوز الحد المسموح لإرسال كود التحقق — يرجى الانتظار ${rl.retryAfterSec} ثانية`,
          },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        );
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      const expiresAt = Date.now() + 10 * 60 * 1000;
      const token = signOtp(cleanEmail, code, expiresAt);

      const sent = await sendSofraEmail({
        to: cleanEmail,
        subject: `🔐 كود تفعيل حسابك في سُفرة: ${code}`,
        html: buildOtpEmailHtml(code, body.restaurantName || "مطعمك"),
      });
      if (sent) {
        if (body.tenantSlug) trackTenantUsage(body.tenantSlug, "otp", 1).catch(() => {});
        return NextResponse.json({ ok: true, token, expiresAt });
      }

      // Fallback when no email provider is configured yet (dev only — never leak OTP in production)
      if (process.env.NODE_ENV !== "production") {
        return NextResponse.json({ ok: true, token, expiresAt, demoCode: code });
      }
      return NextResponse.json(
        { ok: false, error: "تعذر إرسال كود التحقق حالياً — حاول لاحقاً" },
        { status: 502 }
      );
    }

    if (body.action === "verify") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const vrl = checkMultiWindowRateLimit([
        { key: `otp-verify:ip:min:${ip}`, windowMs: 60_000, maxRequests: 10 },
        { key: `otp-verify:email:15m:${cleanEmail}`, windowMs: 15 * 60_000, maxRequests: 15 },
      ]);
      if (!vrl.allowed) {
        return NextResponse.json(
          { ok: false, rateLimited: true, error: `محاولات كثيرة — انتظر ${vrl.retryAfterSec} ثانية` },
          { status: 429, headers: { "Retry-After": String(vrl.retryAfterSec) } }
        );
      }
      const cleanCode = (body.code || "").trim();
      if (!/^\d{6}$/.test(cleanCode) || !body.token || !body.expiresAt) {
        return NextResponse.json({ ok: false, error: "أدخل كود التحقق المكون من 6 أرقام" }, { status: 400 });
      }
      if (Date.now() > body.expiresAt) {
        return NextResponse.json(
          { ok: false, error: "انتهت صلاحية الكود — اضغط إعادة إرسال الكود" },
          { status: 400 }
        );
      }
      const expected = signOtp(cleanEmail, cleanCode, body.expiresAt);
      const valid =
        expected.length === body.token.length &&
        crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(body.token));

      if (!valid) {
        return NextResponse.json({ ok: false, error: "كود التحقق غير صحيح، تأكد من الإيميل" }, { status: 401 });
      }
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ ok: false, error: "Invalid action" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "حدث خطأ في السيرفر" }, { status: 500 });
  }
}
