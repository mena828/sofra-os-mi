import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { verifyAdminSessionToken, verifySessionToken } from "@/lib/security";
import {
  getVapidConfig,
  isValidPushEndpoint,
  sendWebPushToSubscriptions,
} from "@/lib/webPush";
import { PushSubscriptionRecord } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const SLUG_RE = /^[a-z0-9-]{2,64}$/;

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
      const result = await sendWebPushToSubscriptions(prevSubs, {
        title: body.title || "SofraOS — تنبيه الإدارة",
        body: body.body || "يوجد إشعار جديد في لوحة المدير",
        url: body.url || "/dashboard",
        tag: body.tag || "sofra-manager-alert",
      });

      if (!result.configured || prevSubs.length === 0) {
        return NextResponse.json({
          ok: true,
          sent: 0,
          fallback: "browser_notification",
        });
      }

      if (result.deadEndpoints.length > 0) {
        const deadSet = new Set(result.deadEndpoints);
        const cleaned = prevSubs.filter((s) => !deadSet.has(s.endpoint));
        await upsertTenantState(
          slug,
          { ...existing.state, pushSubscriptions: cleaned },
          existing.updatedAt
        );
      }

      return NextResponse.json({
        ok: true,
        sent: result.sent,
        pruned: result.deadEndpoints.length,
      });
    }

    return NextResponse.json({ ok: false, error: "إجراء غير مدعوم" }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: "خطأ في الخادم" }, { status: 500 });
  }
}
