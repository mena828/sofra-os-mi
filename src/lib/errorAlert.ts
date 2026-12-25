import { sendSofraEmail } from "./mailer";

const cooldownMap = new Map<string, number>();
const COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes per error key to prevent email flooding

function escapeHtmlAlert(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function wrapLtrTokens(text: string): string {
  const escaped = escapeHtmlAlert(text);
  return escaped.replace(
    /(\(?[A-Za-z0-9_./:-]+(?:\s+[A-Za-z0-9_./:-]+)*\)?)/g,
    '<bdi dir="ltr" style="unicode-bidi:isolate;">$1</bdi>'
  );
}

/**
 * Send an immediate outage/error alert to the platform owner's Gmail,
 * rate-limited per `errorKey` (15-minute cooldown).
 */
export async function notifyOwnerError(params: {
  errorKey: string;
  area: string;
  message: string;
  details?: string;
  alertEmail?: string;
}): Promise<void> {
  try {
    const now = Date.now();
    const lastSent = cooldownMap.get(params.errorKey) || 0;
    if (now - lastSent < COOLDOWN_MS) return;
    cooldownMap.set(params.errorKey, now);

    const to =
      params.alertEmail ||
      process.env.OWNER_ALERT_EMAIL ||
      process.env.GMAIL_USER ||
      "minaemad4p@gmail.com";

    const timeStr = new Date(now).toLocaleString("ar-EG", { timeZone: "Africa/Cairo" });
    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;border-radius:18px;border:1px solid #ef4444;background:#0f121a;overflow:hidden;">
    <div style="padding:16px 22px;background:#141824;border-bottom:1px solid #27272a;display:flex;align-items:center;gap:12px;">
      <img src="https://sofra-os-mi.vercel.app/icons/icon-192.png" alt="SofraOS" width="44" height="44" style="display:block;width:44px;height:44px;border-radius:10px;border:1px solid #3f3f46;" />
      <div>
        <div style="font-size:12px;font-weight:bold;color:#f87171;">تنبيه عطل تلقائي — <bdi dir="ltr">SofraOS</bdi></div>
        <h2 style="margin:4px 0 0;color:#fff;font-size:17px;">عطل في: ${wrapLtrTokens(params.area)}</h2>
      </div>
    </div>
    <div style="padding:20px 22px;">
      <p style="margin:0 0 10px;color:#e4e4e7;font-size:13px;line-height:1.7;"><b>الرسالة:</b> ${wrapLtrTokens(params.message)}</p>
      ${params.details ? `<pre dir="ltr" style="background:#07090e;border:1px solid #27272a;padding:10px;border-radius:10px;color:#fbbf24;font-size:11px;white-space:pre-wrap;text-align:left;">${escapeHtmlAlert(params.details)}</pre>` : ""}
      <p style="margin:12px 0 0;font-size:11px;color:#a1a1aa;line-height:1.6;">الوقت: ${escapeHtmlAlert(timeStr)} • يمكن إيقاف الميزة مؤقتاً من <bdi dir="ltr">Kill Switch</bdi> في لوحة المطور (<bdi dir="ltr">/admin</bdi>).</p>
    </div>
  </div>
</body>
</html>`;

    await sendSofraEmail({
      to,
      subject: `تنبيه عطل SofraOS: ${params.area}`,
      html,
      senderName: "SofraOS Monitor | سُفرة",
    });
  } catch {
    // never crash caller due to alerting
  }
}
