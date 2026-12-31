import { sendSofraEmail } from "@/lib/mailer";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://sofra-os-mi.vercel.app").replace(
  /\/+$/,
  ""
);

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface WelcomeEmailParams {
  to: string;
  restaurantName: string;
  slug: string;
  planLabel?: string;
}

export function buildWelcomeEmailHtml({
  restaurantName,
  slug,
  planLabel = "Sofra-Starter",
}: Omit<WelcomeEmailParams, "to">): string {
  const safeName = escapeHtml(restaurantName || slug);
  const safeSlug = encodeURIComponent(slug);
  const dashboardUrl = `${SITE_URL}/dashboard`;
  const menuUrl = `${SITE_URL}/m/${safeSlug}`;
  const terminalUrl = `${SITE_URL}/terminal`;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مرحباً بك في سُفرة | SofraOS</title>
</head>
<body style="margin:0;padding:24px;background-color:#05070B;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#F4F4F5;">
  <div style="max-width:580px;margin:0 auto;border-radius:24px;overflow:hidden;border:1px solid rgba(255,255,255,0.12);background-color:#0B0E15;box-shadow:0 24px 60px rgba(0,0,0,0.7);">
    <!-- Top Gold Accent -->
    <div style="height:4px;background:linear-gradient(90deg,#10B981 0%,#F59E0B 50%,#FBBF24 100%);"></div>

    <!-- Header -->
    <div style="padding:28px 28px 22px;background:linear-gradient(135deg,#18140B 0%,#0B0E15 70%);border-bottom:1px solid rgba(255,255,255,0.08);">
      <span style="display:inline-block;padding:4px 12px;border-radius:999px;background:rgba(245,158,11,0.16);border:1px solid rgba(251,191,36,0.35);color:#FBBF24;font-size:11px;font-weight:900;letter-spacing:0.4px;">
        سُفرة | SofraOS • ترحيب رسمي
      </span>
      <h1 style="margin:14px 0 6px;font-size:22px;font-weight:900;color:#FFFFFF;line-height:1.4;">
        أهلاً بك في عائلة سُفرة — ${safeName}
      </h1>
      <p style="margin:0;font-size:13px;color:#A1A1AA;line-height:1.7;">
        تم تفعيل حساب مطعمك بنجاح على باقة <strong style="color:#34D399;">${escapeHtml(planLabel)}</strong>.
        كل أدواتك جاهزة الآن لإدارة المنيو، الكاشير، المطبخ، والتقارير في شاشة واحدة.
      </p>
    </div>

    <!-- Body -->
    <div style="padding:26px 28px;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:separate;border-spacing:0 10px;">
        <tr>
          <td style="background:#111520;border:1px solid rgba(255,255,255,0.09);border-radius:14px;padding:14px 16px;">
            <div style="font-size:11px;color:#FBBF24;font-weight:800;margin-bottom:4px;">1. لوحة تحكم المدير</div>
            <div style="font-size:12px;color:#D4D4D8;margin-bottom:8px;">أضف أصناف المنيو، الأسعار، الشعار، وأدر الموظفين والطابعات.</div>
            <a href="${dashboardUrl}" style="display:inline-block;padding:8px 16px;border-radius:10px;background:#F59E0B;color:#09090B;font-size:12px;font-weight:900;text-decoration:none;">
              فتح لوحة التحكم ←
            </a>
          </td>
        </tr>
        <tr>
          <td style="background:#111520;border:1px solid rgba(255,255,255,0.09);border-radius:14px;padding:14px 16px;">
            <div style="font-size:11px;color:#34D399;font-weight:800;margin-bottom:4px;">2. رابط المنيو الرقمي (QR)</div>
            <div style="font-size:12px;color:#D4D4D8;margin-bottom:6px;">رابطك المباشر لمشاركته مع العملاء أو طباعته على الطاولات:</div>
            <a href="${menuUrl}" style="font-family:monospace;font-size:12px;color:#34D399;font-weight:700;text-decoration:none;" dir="ltr">${menuUrl}</a>
          </td>
        </tr>
        <tr>
          <td style="background:linear-gradient(135deg,rgba(16,185,129,0.08),rgba(245,158,11,0.06));border:1px solid rgba(16,185,129,0.28);border-radius:14px;padding:14px 16px;">
            <div style="font-size:11px;color:#34D399;font-weight:900;margin-bottom:4px;">نصيحة أمنية لتشغيل جهاز الكاشير (/terminal)</div>
            <div style="font-size:12px;color:#E4E4E7;line-height:1.7;">
              لربط جهاز الكاشير أو شاشة المطبخ أو النداء بأمان تام (بدون تسجيل دخول المالك على جهاز الموظفين):
              افتح <strong>لوحة التحكم ← الموظفين والشاشات</strong>، ولّد <strong>كود ربط من 6 أرقام</strong>، ثم افتح الرابط التالي على جهاز الكاشير:
            </div>
            <div style="margin-top:8px;">
              <a href="${terminalUrl}" style="font-family:monospace;font-size:12px;color:#FBBF24;font-weight:800;text-decoration:none;" dir="ltr">${terminalUrl}</a>
            </div>
          </td>
        </tr>
      </table>

      <p style="margin:18px 0 0;font-size:12px;color:#71717A;line-height:1.7;text-align:center;">
        تحتاج مساعدة في تجهيز المنيو أو ربط الطابعة الحرارية؟ فريق دعم سُفرة معك خطوة بخطوة.
      </p>
    </div>

    <!-- Footer -->
    <div style="padding:14px 24px;border-top:1px solid rgba(255,255,255,0.07);background-color:#07090E;text-align:center;font-size:11px;color:#71717A;">
      © 2026 SofraOS — منظومة تشغيل المطاعم والكافيهات السحابية
    </div>
  </div>
</body>
</html>`;
}

export async function sendCorporateWelcomeEmail(params: WelcomeEmailParams): Promise<boolean> {
  const cleanEmail = (params.to || "").trim().toLowerCase();
  if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    return false;
  }
  try {
    return await sendSofraEmail({
      to: cleanEmail,
      subject: `مرحباً بك في سُفرة — تم تفعيل «${params.restaurantName}» بنجاح 🎉`,
      html: buildWelcomeEmailHtml(params),
    });
  } catch (err) {
    console.error("[SofraMail] Welcome email failed:", err instanceof Error ? err.message : "unknown");
    return false;
  }
}
