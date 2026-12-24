import { sendSofraEmail } from "./mailer";

const cooldownMap = new Map<string, number>();
const COOLDOWN_MS = 15 * 60 * 1000; // 15 minutes per error key to prevent email flooding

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
  <div style="max-width:560px;margin:0 auto;border-radius:18px;border:1px solid #ef4444;background:#0f121a;padding:22px;">
    <div style="font-size:12px;font-weight:bold;color:#f87171;margin-bottom:6px;">🚨 تنبيه عطل تلقائي — SofraOS</div>
    <h2 style="margin:0 0 12px;color:#fff;font-size:18px;">عطل في: ${params.area}</h2>
    <p style="margin:0 0 10px;color:#e4e4e7;font-size:13px;line-height:1.6;"><b>الرسالة:</b> ${params.message}</p>
    ${params.details ? `<pre style="background:#07090e;border:1px solid #27272a;padding:10px;border-radius:10px;color:#fbbf24;font-size:11px;white-space:pre-wrap;">${params.details}</pre>` : ""}
    <p style="margin:12px 0 0;font-size:11px;color:#a1a1aa;">الوقت: ${timeStr} • يمكن إيقاف الميزة مؤقتاً من Kill Switch في لوحة المطور (/admin).</p>
  </div>
</body>
</html>`;

    await sendSofraEmail({
      to,
      subject: `🚨 تنبيه عطل SofraOS: ${params.area}`,
      html,
      senderName: "SofraOS Monitor | سُفرة",
    });
  } catch {
    // never crash caller due to alerting
  }
}
