import nodemailer from "nodemailer";

export interface SendMailAttachment {
  filename: string;
  content: string; // base64 or data URL
  encoding?: "base64";
}

export interface SendMailOptions {
  to: string;
  subject: string;
  html: string;
  senderName?: string;
  attachments?: SendMailAttachment[];
}

/**
 * Unified SofraOS email sender:
 * 1. Gmail SMTP (GMAIL_USER + GMAIL_APP_PASSWORD) — free 500 emails/day to any recipient
 * 2. Brevo API (BREVO_API_KEY)
 * 3. Resend API (RESEND_API_KEY)
 */
export async function sendSofraEmail({
  to,
  subject,
  html,
  senderName = "سُفرة | SofraOS",
  attachments,
}: SendMailOptions): Promise<boolean> {
  if (!to) return false;

  const gmailUser = (process.env.GMAIL_USER || "").trim();
  const gmailPass = (process.env.GMAIL_APP_PASSWORD || "").replace(/\s+/g, "");
  if (gmailUser && gmailPass) {
    try {
      const transporter = nodemailer.createTransport({
        service: "gmail",
        auth: {
          user: gmailUser,
          pass: gmailPass,
        },
      });
      const mappedAttachments = (attachments || []).map((att) => {
        const raw = att.content.includes(",") ? att.content.split(",")[1] : att.content;
        return {
          filename: att.filename,
          content: raw,
          encoding: "base64" as const,
        };
      });
      await transporter.sendMail({
        from: `"${senderName}" <${gmailUser}>`,
        to,
        subject,
        html,
        attachments: mappedAttachments.length > 0 ? mappedAttachments : undefined,
      });
      return true;
    } catch (err) {
      const e = err as { code?: string; responseCode?: number; message?: string };
      console.error("[SofraMail] Gmail SMTP failed:", e?.code || e?.responseCode || e?.message || "unknown");
    }
  }

  const brevoKey = process.env.BREVO_API_KEY;
  if (brevoKey) {
    try {
      const senderEmail = process.env.BREVO_SENDER_EMAIL || gmailUser || "minaemad4p@gmail.com";
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: to }],
          subject,
          htmlContent: html,
        }),
      });
      if (res.ok) return true;
      console.error("[SofraMail] Brevo API failed:", res.status);
    } catch (err) {
      console.error("[SofraMail] Brevo API error:", err instanceof Error ? err.message : "unknown");
    }
  }

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.EMAIL_FROM ||
            process.env.RESEND_FROM_EMAIL ||
            `${senderName} <onboarding@resend.dev>`,
          to: [to],
          subject,
          html,
        }),
      });
      if (res.ok) return true;
      console.error("[SofraMail] Resend API failed:", res.status);
    } catch (err) {
      console.error("[SofraMail] Resend API error:", err instanceof Error ? err.message : "unknown");
    }
  }

  return false;
}
