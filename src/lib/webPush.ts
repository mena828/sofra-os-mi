import net from "net";
import * as webpush from "web-push";
import { PushSubscriptionRecord } from "@/lib/types";

export interface VapidConfig {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
}

export interface WebPushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface SendWebPushResult {
  configured: boolean;
  sent: number;
  deadEndpoints: string[];
}

export function getVapidConfig(): VapidConfig {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:minaemad4p@gmail.com").trim();
  return {
    configured: Boolean(publicKey && privateKey),
    publicKey: publicKey || null,
    privateKey: privateKey || null,
    subject,
  };
}

function isPrivateOrBlockedIp(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (net.isIPv4(lower)) {
    const parts = lower.split(".").map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(lower)) {
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (/^fe[89ab]/i.test(lower)) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrBlockedIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

export function isValidPushEndpoint(rawEndpoint: string): boolean {
  try {
    const parsed = new URL(rawEndpoint);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (!host) return false;
    if (
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.endsWith(".arpa")
    ) {
      return false;
    }
    if (net.isIP(host)) {
      return !isPrivateOrBlockedIp(host);
    }
    if (!host.includes(".")) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Sends an encrypted RFC 8291 Web Push notification to all valid subscriptions
 * and collects 404/410 (or invalid) endpoints for pruning.
 */
export async function sendWebPushToSubscriptions(
  subscriptions: PushSubscriptionRecord[],
  input: WebPushPayload
): Promise<SendWebPushResult> {
  const vapid = getVapidConfig();
  if (!vapid.configured || !vapid.publicKey || !vapid.privateKey || subscriptions.length === 0) {
    return {
      configured: vapid.configured,
      sent: 0,
      deadEndpoints: [],
    };
  }

  webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

  const safeUrl =
    typeof input.url === "string" && input.url.startsWith("/") && !input.url.startsWith("//")
      ? input.url
      : "/dashboard";
  const payload = JSON.stringify({
    title: (input.title || "SofraOS — تنبيه الإدارة").slice(0, 120),
    body: (input.body || "يوجد إشعار جديد في لوحة المدير").slice(0, 240),
    url: safeUrl,
    tag: (input.tag || "sofra-manager-alert").slice(0, 60),
  });

  let sent = 0;
  const deadEndpoints = new Set<string>();

  await Promise.allSettled(
    subscriptions.map(async (sub) => {
      if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || !isValidPushEndpoint(sub.endpoint)) {
        if (sub?.endpoint) deadEndpoints.add(sub.endpoint);
        return;
      }
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.keys.p256dh,
              auth: sub.keys.auth,
            },
          },
          payload,
          {
            TTL: 86400,
            urgency: "high",
          }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" && err !== null && "statusCode" in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          deadEndpoints.add(sub.endpoint);
        }
      }
    })
  );

  return {
    configured: true,
    sent,
    deadEndpoints: Array.from(deadEndpoints),
  };
}
