import crypto from "crypto";
import net from "net";
import { NextResponse } from "next/server";
import * as webpush from "web-push";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { verifyAdminSessionToken, verifySessionToken } from "@/lib/security";
import { PushSubscriptionRecord } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

function getVapidConfig() {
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

function isValidPushEndpoint(rawEndpoint: string): boolean {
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

function extractOtherTenantSlug(cookieHeader: string | null, targetSlug: string): string | null {
  if (!cookieHeader) return null;
  const match = cookieHeader.match(/(?:^|;\s*)sofra_session=([^;]+)/);
  if (!match) return null;
  try {
    const decoded = Buffer.from(match[1], "base64url").toString("utf8");
    const [slug] = decoded.split("|");
    if (slug && slug !== targetSlug && verifySessionToken(cookieHeader, slug)) {
      return slug;
    }
  } catch {
    // ignore malformed cookie
  }
  return null;
}

async function isAuthorizedSuperAdmin(cookieHeader: string | null): Promise<boolean> {
  if (!cookieHeader || !cookieHeader.includes("sofra_admin_session=")) return false;
  const defaultUser = (process.env.ADMIN_DEFAULT_USER || "Mena_828").trim();
  if (verifyAdminSessionToken(cookieHeader, defaultUser)) return true;
  const adminRow = await fetchTenantState<{ username?: string }>(ADMIN_ROW_SLUG).catch(() => null);
  const storedUser = adminRow?.state?.username?.trim();
  if (storedUser && verifyAdminSessionToken(cookieHeader, storedUser)) return true;
  return false;
}

export async function GET() {
  const vapid = getVapidConfig();
  return NextResponse.json({
    vapidConfigured: vapid.configured,
    publicKey: vapid.publicKey,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "subscribe" | "unsubscribe" | "notify";
      slug?: string;
      deviceLabel?: string;
      subscription?: {
        endpoint?: string;
        keys?: { p256dh?: string; auth?: string };
      };
      endpoint?: string;
      title?: string;
      body?: string;
      url?: string;
      tag?: string;
    };

    const slug = (body.slug || "").trim().toLowerCase();
    const action = body.action;
    if (!slug || !action) {
      return NextResponse.json({ ok: false, error: "بيانات ناقصة" }, { status: 400 });
    }
    if (!SLUG_RE.test(slug) || slug === ADMIN_ROW_SLUG) {
      return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
    }

    const cookieHeader = req.headers.get("cookie");
    const isOwner = verifySessionToken(cookieHeader, slug);
    const isSuperAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);

    if (!isOwner && !isSuperAdmin) {
      const otherTenant = extractOtherTenantSlug(cookieHeader, slug);
      if (otherTenant) {
        return NextResponse.json(
          { ok: false, error: "غير مصرح بالوصول لمطعم آخر" },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { ok: false, error: "يجب تسجيل الدخول أولاً" },
        { status: 401 }
      );
    }

    if (slug === "nile-grill" || !isSupabaseConfigured()) {
      return NextResponse.json({
        ok: true,
        sent: 0,
        fallback: "browser_notification",
      });
    }

    const existing = await fetchTenantState<Record<string, unknown>>(slug);
    if (!existing?.state) {
      return NextResponse.json({ ok: false, error: "المطعم غير موجود" }, { status: 404 });
    }

    const prevSubs: PushSubscriptionRecord[] = Array.isArray(existing.state.pushSubscriptions)
      ? (existing.state.pushSubscriptions as PushSubscriptionRecord[])
      : [];
    const now = Date.now();

    if (action === "subscribe") {
      const endpoint = (body.subscription?.endpoint || "").trim();
      const p256dh = (body.subscription?.keys?.p256dh || "").trim();
      const auth = (body.subscription?.keys?.auth || "").trim();
      if (!endpoint || !p256dh || !auth || !isValidPushEndpoint(endpoint)) {
        return NextResponse.json({ ok: false, error: "اشتراك أو رابط غير صالح" }, { status: 400 });
      }
      const nextRecord: PushSubscriptionRecord = {
        id: `push-${now}-${crypto.randomBytes(3).toString("hex")}`,
        deviceLabel: (body.deviceLabel || "جهاز المدير").slice(0, 60),
        endpoint,
        keys: { p256dh, auth },
        createdAt: now,
        lastSeenAt: now,
      };
      const nextSubs = [
        nextRecord,
        ...prevSubs.filter((s) => s.endpoint !== endpoint),
      ].slice(0, 25);

      const saved = await upsertTenantState(
        slug,
        { ...existing.state, pushSubscriptions: nextSubs },
        existing.updatedAt
      );
      return NextResponse.json({ ok: saved, count: nextSubs.length });
    }

    if (action === "unsubscribe") {
      const endpoint = (body.endpoint || body.subscription?.endpoint || "").trim();
      const nextSubs = prevSubs.filter((s) => s.endpoint !== endpoint);
      const saved = await upsertTenantState(
        slug,
        { ...existing.state, pushSubscriptions: nextSubs },
        existing.updatedAt
      );
      return NextResponse.json({ ok: saved, count: nextSubs.length });
    }

    if (action === "notify") {
      const vapid = getVapidConfig();
      if (!vapid.configured || !vapid.publicKey || !vapid.privateKey || prevSubs.length === 0) {
        return NextResponse.json({
          ok: true,
          sent: 0,
          fallback: "browser_notification",
        });
      }

      webpush.setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);

      const safeUrl =
        typeof body.url === "string" && body.url.startsWith("/") && !body.url.startsWith("//")
          ? body.url
          : "/dashboard";
      const payload = JSON.stringify({
        title: (body.title || "SofraOS — تنبيه الإدارة").slice(0, 120),
        body: (body.body || "يوجد إشعار جديد في لوحة المدير").slice(0, 240),
        url: safeUrl,
        tag: (body.tag || "sofra-manager-alert").slice(0, 60),
      });

      let sent = 0;
      const deadEndpoints = new Set<string>();

      await Promise.all(
        prevSubs.map(async (sub) => {
          if (!isValidPushEndpoint(sub.endpoint)) {
            deadEndpoints.add(sub.endpoint);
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

      if (deadEndpoints.size > 0) {
        const cleaned = prevSubs.filter((s) => !deadEndpoints.has(s.endpoint));
        await upsertTenantState(
          slug,
          { ...existing.state, pushSubscriptions: cleaned },
          existing.updatedAt
        );
      }

      return NextResponse.json({
        ok: true,
        sent,
        pruned: deadEndpoints.size,
      });
    }

    return NextResponse.json({ ok: false, error: "إجراء غير مدعوم" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "خطأ في الخادم" }, { status: 500 });
  }
}
