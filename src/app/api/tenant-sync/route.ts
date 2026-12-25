import { NextResponse } from "next/server";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertOrdersBatch,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { sanitizeTenantState, verifySessionToken } from "@/lib/security";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") || "nile-grill";
  const since = searchParams.get("since") || "";

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, found: false });
  }
  if (slug === "nile-grill") {
    return NextResponse.json({ configured: true, found: false, isDemo: true });
  }
  const remote = await fetchTenantState(slug);
  if (!remote) {
    return NextResponse.json({ configured: true, found: false });
  }
  // Bandwidth saver: if client already has this exact updatedAt, return 17-byte response
  if (since && remote.updatedAt === since) {
    return NextResponse.json({
      configured: true,
      found: true,
      changed: false,
      updatedAt: remote.updatedAt,
    });
  }
  const isOwner = verifySessionToken(req.headers.get("cookie"), slug);
  return NextResponse.json({
    configured: true,
    found: true,
    changed: true,
    state: sanitizeTenantState(remote.state as Record<string, unknown>, isOwner),
    updatedAt: remote.updatedAt,
  });
}

export async function POST(req: Request) {
  try {
    const rawBody = await req.text();
    let body: unknown = {};
    try {
      body = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
    }
    const { slug, state, action, online } = body as {
      slug?: string;
      state?: unknown;
      action?: string;
      online?: boolean;
    };
    if (!slug) {
      return NextResponse.json({ error: "Missing slug" }, { status: 400 });
    }
    // Never allow public tenant-sync to overwrite the shared demo or super-admin row
    const incomingDemo = Boolean((state as { restaurant?: { is_demo?: boolean } })?.restaurant?.is_demo);
    if (slug === "nile-grill" || slug === "__sofra_super_admin__" || incomingDemo) {
      return NextResponse.json({ configured: true, ok: false, protected: true }, { status: 403 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ configured: false, ok: false });
    }

    if (action === "heartbeat") {
      const existing = await fetchTenantState<Record<string, unknown>>(slug);
      if (!existing?.state || typeof existing.state !== "object") {
        return NextResponse.json({ configured: true, ok: false });
      }
      const existingRest =
        existing.state.restaurant && typeof existing.state.restaurant === "object"
          ? (existing.state.restaurant as Record<string, unknown>)
          : {};
      const now = Date.now();
      const nextRest: Record<string, unknown> = {
        ...existingRest,
        ...(online === false
          ? { cashierOfflineAt: now }
          : { cashierHeartbeatAt: now, cashierOfflineAt: undefined }),
      };
      if (online !== false) {
        delete nextRest.cashierOfflineAt;
      }
      const nextState = {
        ...existing.state,
        restaurant: nextRest,
      };
      const ok = await upsertTenantState(slug, nextState, existing.updatedAt);
      return NextResponse.json({ configured: true, ok, ts: now });
    }

    if (!state) {
      return NextResponse.json({ error: "Missing slug or state" }, { status: 400 });
    }

    // Server-side guard: if incoming state has a brand-new pending order, validate against live restaurant flags
    const incoming = state as {
      restaurant?: {
        isOpen?: boolean;
        deliveryPaused?: boolean;
        cashierHeartbeatAt?: number;
        cashierOfflineAt?: number;
        [key: string]: unknown;
      };
      orders?: Array<{ id?: string; status?: string; type?: string; items?: Array<{ menuItemId?: string }> }>;
      menuItems?: Array<{ id?: string; available?: boolean }>;
      [key: string]: unknown;
    };
    const existing = await fetchTenantState<typeof incoming>(slug);
    if (!existing) {
      const adminRow = await fetchTenantState<{
        deletedSlugs?: string[];
        archivedTenants?: Array<{ slug: string }>;
      }>("__sofra_super_admin__");
      const isDeleted =
        (adminRow?.state?.deletedSlugs || []).includes(slug) ||
        (adminRow?.state?.archivedTenants || []).some((a) => a.slug === slug);
      if (isDeleted) {
        return NextResponse.json(
          { configured: true, ok: false, deleted: true, error: "تم حذف هذا المطعم" },
          { status: 410 }
        );
      }
    }
    if (existing?.state?.restaurant && Array.isArray(incoming.orders) && incoming.orders.length > 0) {
      const existingIds = new Set((existing.state.orders || []).map((o) => o.id));
      const newPendingOrders = incoming.orders.filter(
        (o) => o.id && !existingIds.has(o.id) && o.status === "pending"
      );
      if (newPendingOrders.length > 0) {
        if (existing.state.restaurant.isOpen === false) {
          return NextResponse.json(
            { ok: false, error: "المطعم مغلق مؤقتاً الآن — لا يمكن إرسال طلبات جديدة." },
            { status: 409 }
          );
        }
        const hasDelivery = newPendingOrders.some((o) => o.type === "delivery");
        if (hasDelivery && existing.state.restaurant.deliveryPaused) {
          return NextResponse.json(
            { ok: false, error: "تم إيقاف الدليفري مؤقتاً وقت الذروة — يمكنك إكمال الطلب صالة أو تيك أواي." },
            { status: 409 }
          );
        }
      }
    }

    // Preserve fresher cashierHeartbeatAt / cashierOfflineAt from existing state so ordinary syncs never clobber heartbeat
    let stateToSave = state;
    if (existing?.state?.restaurant && typeof state === "object" && state !== null && incoming.restaurant) {
      const existingHb = Number(existing.state.restaurant.cashierHeartbeatAt) || 0;
      const incomingHb = Number(incoming.restaurant.cashierHeartbeatAt) || 0;
      const existingOff = Number(existing.state.restaurant.cashierOfflineAt) || 0;
      const incomingOff = Number(incoming.restaurant.cashierOfflineAt) || 0;
      const bestHb = Math.max(existingHb, incomingHb);
      const bestOff = Math.max(existingOff, incomingOff);
      stateToSave = {
        ...incoming,
        restaurant: {
          ...incoming.restaurant,
          ...(bestHb > 0 ? { cashierHeartbeatAt: bestHb } : {}),
          ...(bestOff > bestHb ? { cashierOfflineAt: bestOff } : {}),
        },
        ...(Array.isArray((existing.state as Record<string, unknown>).posApprovalCodes)
          ? { posApprovalCodes: (existing.state as Record<string, unknown>).posApprovalCodes }
          : {}),
        ...(Array.isArray((existing.state as Record<string, unknown>).pushSubscriptions)
          ? { pushSubscriptions: (existing.state as Record<string, unknown>).pushSubscriptions }
          : {}),
      };
    }

    const ok = await upsertTenantState(slug, stateToSave, existing?.updatedAt);
    if (ok && typeof state === "object" && state !== null && Array.isArray((state as { orders?: unknown[] }).orders)) {
      const orders = (state as { orders: Parameters<typeof upsertOrdersBatch>[1] }).orders;
      upsertOrdersBatch(slug, orders).catch(() => {});
    }
    return NextResponse.json({ configured: true, ok });
  } catch {
    return NextResponse.json({ error: "Failed to sync tenant state" }, { status: 500 });
  }
}
