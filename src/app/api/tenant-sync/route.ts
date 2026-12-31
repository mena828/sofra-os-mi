import { NextResponse } from "next/server";
import {
  checkDuplicateOwner,
  fetchOrdersFromTable,
  fetchTenantState,
  findSiblingBranchSlugsByEmail,
  isSupabaseConfigured,
  upsertOrdersBatch,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { publishRealtimeConfigEvent } from "@/lib/realtimeBus";
import {
  createSessionToken,
  hashPassword,
  sanitizeTenantState,
  verifySessionToken,
  verifyTerminalToken,
} from "@/lib/security";
import { sendCorporateWelcomeEmail } from "@/lib/welcomeEmail";
import { PairedTerminalRecord } from "@/lib/terminalPairing";
import { formatPlanDisplayName } from "@/lib/types";
import { isAuthorizedSuperAdmin } from "@/lib/adminAuth";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";
import { sendWebPushToSubscriptions } from "@/lib/webPush";
import {
  CashierDirectMessage,
  ConnectedDeviceSession,
  PushSubscriptionRecord,
  RestaurantConfig,
} from "@/lib/types";
import { enforceServerPlanLimit } from "@/lib/planLimits";

const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface OrderItemLike {
  menuItemId?: string;
  nameAr?: string;
  nameEn?: string;
  unitPrice?: number;
  quantity?: number;
  selectedAddons?: Array<{ id?: string; nameAr?: string; price?: number }>;
  notes?: string;
}

interface OrderLike {
  id?: string;
  orderNumber?: number;
  type?: string;
  tableNumber?: string;
  status?: string;
  cancelReason?: string;
  paid?: boolean;
  items?: OrderItemLike[];
  subtotal?: number;
  discountAmount?: number;
  promoCode?: string;
  vatAmount?: number;
  serviceAmount?: number;
  deliveryFee?: number;
  total?: number;
  customerPhone?: string;
  createdAt?: number;
  [key: string]: unknown;
}

interface WaiterCallLike {
  id?: string;
  tableNumber?: string;
  reason?: string;
  kind?: string;
  paymentPreference?: string;
  addOnTotal?: number;
  resolved?: boolean;
  createdAt?: number;
  [key: string]: unknown;
}

interface MenuItemLike {
  id?: string;
  nameAr?: string;
  price?: number;
  available?: boolean;
  addons?: Array<{ id?: string; nameAr?: string; price?: number }>;
  [key: string]: unknown;
}

interface TenantSyncState {
  restaurant?: {
    slug?: string;
    nameAr?: string;
    plan?: string;
    plan_expires_at?: number;
    subscriptionEndsAt?: number;
    subscriptionMonths?: number;
    is_demo?: boolean;
    isOpen?: boolean;
    deliveryPaused?: boolean;
    autoPrintDineIn?: boolean;
    vatEnabled?: boolean;
    vatRate?: number;
    vatPercent?: number;
    taxRate?: number;
    serviceEnabled?: boolean;
    serviceRate?: number;
    servicePercent?: number;
    deliveryFee?: number;
    ownerEmail?: string;
    ownerPassword?: string;
    featureFlags?: Record<string, unknown>;
    cashierHeartbeatAt?: number;
    cashierOfflineAt?: number;
    [key: string]: unknown;
  };
  categories?: Array<{ id?: string; nameAr?: string; [key: string]: unknown }>;
  menuItems?: MenuItemLike[];
  orders?: OrderLike[];
  waiterCalls?: WaiterCallLike[];
  staffAccounts?: Array<{ id?: string; role?: string; name?: string; [key: string]: unknown }>;
  shift?: { isOpen?: boolean; openingCash?: number; [key: string]: unknown };
  shiftTimeline?: Array<{ id?: string; action?: string; orderId?: string; [key: string]: unknown }>;
  pushSubscriptions?: PushSubscriptionRecord[];
  posApprovalCodes?: unknown[];
  nextOrderNumber?: number;
  [key: string]: unknown;
}

function stableJson(val: unknown): string {
  return JSON.stringify(val ?? null);
}

function hasProtectedFieldTampering(
  existing: TenantSyncState,
  incoming: TenantSyncState
): boolean {
  // Check menuItems
  if (Array.isArray(incoming.menuItems)) {
    const exMenu = (existing.menuItems || []).map((m) => ({
      id: m.id,
      price: m.price,
      nameAr: m.nameAr,
      available: m.available,
    }));
    const inMenu = incoming.menuItems.map((m) => ({
      id: m.id,
      price: m.price,
      nameAr: m.nameAr,
      available: m.available,
    }));
    if (stableJson(exMenu) !== stableJson(inMenu)) return true;
  }

  // Check categories
  if (Array.isArray(incoming.categories)) {
    const exCats = (existing.categories || []).map((c) => ({ id: c.id, nameAr: c.nameAr }));
    const inCats = incoming.categories.map((c) => ({ id: c.id, nameAr: c.nameAr }));
    if (stableJson(exCats) !== stableJson(inCats)) return true;
  }

  // Check restaurant config
  if (incoming.restaurant && existing.restaurant) {
    const exR = existing.restaurant;
    const inR = incoming.restaurant;
    if (
      (inR.slug !== undefined && inR.slug !== exR.slug) ||
      (inR.nameAr !== undefined && inR.nameAr !== exR.nameAr) ||
      (inR.plan !== undefined && inR.plan !== exR.plan) ||
      (inR.isOpen !== undefined && inR.isOpen !== exR.isOpen) ||
      (inR.deliveryPaused !== undefined && inR.deliveryPaused !== exR.deliveryPaused) ||
      (inR.vatEnabled !== undefined && inR.vatEnabled !== exR.vatEnabled) ||
      (inR.vatRate !== undefined && inR.vatRate !== exR.vatRate) ||
      (inR.vatPercent !== undefined && inR.vatPercent !== exR.vatPercent) ||
      (inR.serviceEnabled !== undefined && inR.serviceEnabled !== exR.serviceEnabled) ||
      (inR.serviceRate !== undefined && inR.serviceRate !== exR.serviceRate) ||
      (inR.servicePercent !== undefined && inR.servicePercent !== exR.servicePercent)
    ) {
      return true;
    }
  }

  // Check staffAccounts
  if (Array.isArray(incoming.staffAccounts)) {
    const exStaff = (existing.staffAccounts || []).map((s) => ({ id: s.id, role: s.role, name: s.name }));
    const inStaff = incoming.staffAccounts.map((s) => ({ id: s.id, role: s.role, name: s.name }));
    if (stableJson(exStaff) !== stableJson(inStaff)) return true;
  }

  // Check shift
  if (incoming.shift && existing.shift) {
    if (
      incoming.shift.isOpen !== existing.shift.isOpen ||
      incoming.shift.openingCash !== existing.shift.openingCash
    ) {
      return true;
    }
  }

  return false;
}

function recomputeCustomerOrder(
  order: OrderLike,
  existingState: TenantSyncState
): OrderLike {
  const menuList = Array.isArray(existingState.menuItems) ? existingState.menuItems : [];
  const menuById = new Map(menuList.map((m) => [m.id, m]));

  const safeItems: OrderItemLike[] = Array.isArray(order.items)
    ? order.items.slice(0, 80).map((item) => {
        const qty = Math.max(1, Math.min(99, Math.round(Number(item.quantity) || 1)));
        const menuMatch = item.menuItemId ? menuById.get(item.menuItemId) : undefined;
        const unitPrice = menuMatch && typeof menuMatch.price === "number"
          ? menuMatch.price
          : Math.max(0, Number(item.unitPrice) || 0);
        return {
          ...item,
          unitPrice,
          quantity: qty,
        };
      })
    : [];

  const computedSubtotal = safeItems.reduce((sum, item) => {
    const addonsSum = Array.isArray(item.selectedAddons)
      ? item.selectedAddons.reduce((a, ad) => a + Math.max(0, Number(ad.price) || 0), 0)
      : 0;
    return sum + ((Number(item.unitPrice) || 0) + addonsSum) * (Number(item.quantity) || 1);
  }, 0);

  const rCfg = existingState.restaurant;
  const vatEnabled = rCfg?.vatEnabled === true;
  const rawVatRate = rCfg?.vatRate ?? rCfg?.vatPercent ?? rCfg?.taxRate ?? 0;
  const vatRate = vatEnabled ? Math.max(0, Number(rawVatRate) || 0) / 100 : 0;

  const serviceEnabled = rCfg?.serviceEnabled !== false;
  const rawServiceRate = rCfg?.serviceRate ?? rCfg?.servicePercent ?? 0;
  const serviceRate =
    order.type === "dine-in" && serviceEnabled
      ? Math.max(0, Number(rawServiceRate) || 0) / 100
      : 0;
  const discount = Math.min(computedSubtotal, Math.max(0, Number(order.discountAmount) || 0));
  const taxable = Math.max(0, computedSubtotal - discount);
  const vatAmount = Math.round(taxable * vatRate);
  const serviceAmount = Math.round(taxable * serviceRate);
  const deliveryFee =
    order.type === "delivery" ? Math.max(0, Number(order.deliveryFee) || 0) : 0;
  const total = Math.max(0, Math.round(taxable + vatAmount + serviceAmount + deliveryFee));

  const allowAutoAccept =
    existingState.restaurant?.autoPrintDineIn === true && order.type === "dine-in";

  return {
    ...order,
    status: allowAutoAccept && order.status === "accepted" ? "accepted" : "pending",
    paid: false,
    items: safeItems,
    subtotal: computedSubtotal,
    discountAmount: discount,
    vatAmount,
    serviceAmount,
    deliveryFee,
    total,
  };
}

async function fireCustomerEventWebPush(
  slug: string,
  prevState: TenantSyncState | undefined,
  nextState: TenantSyncState,
  updatedAt?: string
): Promise<void> {
  try {
    const subs = Array.isArray(prevState?.pushSubscriptions)
      ? prevState.pushSubscriptions
      : Array.isArray(nextState.pushSubscriptions)
        ? nextState.pushSubscriptions
        : [];
    if (subs.length === 0) return;

    const prevOrders = Array.isArray(prevState?.orders) ? prevState.orders : [];
    const nextOrders = Array.isArray(nextState.orders) ? nextState.orders : [];
    const prevOrdersMap = new Map(prevOrders.map((o) => [o.id, o]));

    const prevCalls = Array.isArray(prevState?.waiterCalls) ? prevState.waiterCalls : [];
    const nextCalls = Array.isArray(nextState.waiterCalls) ? nextState.waiterCalls : [];
    const prevCallIds = new Set(prevCalls.map((c) => c.id));

    const payloads: Array<{ title: string; body: string; url: string; tag: string }> = [];

    // 1. New customer orders
    for (const o of nextOrders) {
      if (o.id && !prevOrdersMap.has(o.id) && (o.status === "pending" || o.status === "accepted")) {
        const typeLabel =
          o.type === "dine-in"
            ? `صالة${o.tableNumber ? ` (ترابيزة ${o.tableNumber})` : ""}`
            : o.type === "delivery"
              ? "دليفري"
              : "تيك أواي";
        payloads.push({
          title: `طلب جديد #${o.orderNumber || ""}`.trim(),
          body: `${typeLabel} • الإجمالي ${Number(o.total || 0).toLocaleString("en-US")} ج.م`,
          url: "/dashboard",
          tag: `sofra-new-order-${o.id}`,
        });
      }
    }

    // 2. Customer self-cancel
    for (const o of nextOrders) {
      const prev = o.id ? prevOrdersMap.get(o.id) : undefined;
      if (
        prev &&
        prev.status === "pending" &&
        o.status === "rejected" &&
        o.cancelReason === "ألغاه العميل بنفسه"
      ) {
        payloads.push({
          title: `إلغاء طلب #${o.orderNumber || ""} من العميل`,
          body: "ألغاه العميل بنفسه قبل التحضير",
          url: "/dashboard",
          tag: `sofra-cancel-${o.id}`,
        });
      }
    }

    // 3. New waiter calls / check requests / quick-add requests
    for (const c of nextCalls) {
      if (c.id && !prevCallIds.has(c.id) && !c.resolved) {
        const tbl = c.tableNumber || "؟";
        if (c.kind === "check_request" || c.reason === "check_request") {
          payloads.push({
            title: `طلب الحساب — ترابيزة ${tbl}`,
            body: `العميل على ترابيزة ${tbl} يطلب الحساب (${c.paymentPreference || "كاش"})`,
            url: "/dashboard",
            tag: `sofra-check-${c.id}`,
          });
        } else if (c.kind === "paid_addon" || c.reason === "paid_addon") {
          payloads.push({
            title: `إضافة سريعة — ترابيزة ${tbl}`,
            body: `طلب إضافة مدفوعة لترابيزة ${tbl} (${Number(c.addOnTotal || 0)} ج.م)`,
            url: "/dashboard",
            tag: `sofra-addon-${c.id}`,
          });
        } else {
          payloads.push({
            title: `نداء ويتر — ترابيزة ${tbl}`,
            body: `ترابيزة ${tbl} تطلب خدمة الويتر`,
            url: "/dashboard",
            tag: `sofra-waiter-${c.id}`,
          });
        }
      }
    }

    // 4. Shift closed / Expense deleted governance alerts
    const prevTimeline = Array.isArray(prevState?.shiftTimeline) ? prevState.shiftTimeline : [];
    const prevTlIds = new Set(prevTimeline.map((t) => t.id));
    const nextTimeline = Array.isArray(nextState.shiftTimeline) ? nextState.shiftTimeline : [];
    for (const tl of nextTimeline) {
      if (!tl.id || prevTlIds.has(tl.id)) continue;
      if (tl.action === "shift_closed") {
        payloads.push({
          title: "إغلاق / تسليم وردية (Z-Report)",
          body: String(tl.reason || tl.details || "تم إغلاق الوردية وتسجيل الجرد"),
          url: "/dashboard",
          tag: `sofra-shift-${tl.id}`,
        });
      } else if (tl.action === "expense_deleted") {
        payloads.push({
          title: "تنبيه: حذف مصروف من الوردية",
          body: String(tl.reason || tl.details || "تم حذف مصروف مسجل مسبقاً"),
          url: "/dashboard",
          tag: `sofra-expdel-${tl.id}`,
        });
      }
    }

    if (payloads.length === 0) return;

    const deadSet = new Set<string>();
    const results = await Promise.allSettled(
      payloads.slice(0, 5).map((p) => sendWebPushToSubscriptions(subs, p))
    );
    for (const r of results) {
      if (r.status === "fulfilled") {
        for (const ep of r.value.deadEndpoints) deadSet.add(ep);
      }
    }

    if (deadSet.size > 0) {
      const cleaned = subs.filter((s) => !deadSet.has(s.endpoint));
      await upsertTenantState(
        slug,
        { ...nextState, pushSubscriptions: cleaned },
        updatedAt
      ).catch(() => {});
    }
  } catch {
    // Non-blocking: never fail tenant-sync if web push fails
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = (searchParams.get("slug") || "nile-grill").trim().toLowerCase();
  const since = searchParams.get("since") || "";
  const actionParam = searchParams.get("action") || "";
  const ownerOrderKey = (searchParams.get("ownerOrderKey") || "").trim();

  if (slug === "__sofra_super_admin__" || !SLUG_RE.test(slug)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, found: false });
  }
  if (slug === "nile-grill") {
    return NextResponse.json({ configured: true, found: false, isDemo: true });
  }

  if (actionParam === "history") {
    const cookieHeader = req.headers.get("cookie");
    const isOwner = verifySessionToken(cookieHeader, slug);
    const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }
    const [tableOrders, remote] = await Promise.all([
      fetchOrdersFromTable<OrderLike>(slug, 500),
      fetchTenantState<TenantSyncState>(slug),
    ]);
    const jsonOrders = Array.isArray(remote?.state?.orders) ? remote.state.orders : [];
    const byId = new Map<string, OrderLike>();
    for (const o of tableOrders) {
      if (o?.id) byId.set(o.id, o);
    }
    for (const o of jsonOrders) {
      if (o?.id && !byId.has(o.id)) byId.set(o.id, o);
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0)
    );
    return NextResponse.json(
      { ok: true, source: "sofra_orders+json_fallback", count: merged.length, orders: merged },
      { headers: { "Cache-Control": "no-store" } }
    );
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
  const cookieHeader = req.headers.get("cookie");
  const serverVer = Number((remote.state as TenantSyncState)?.restaurant?.sessionVersion) || 1;
  const isOwner = verifySessionToken(cookieHeader, slug, serverVer);
  const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
  const rawTermToken = req.headers.get("x-sofra-terminal-token");
  const verifiedTerm = !isOwner && !isAdmin ? verifyTerminalToken(rawTermToken, slug) : null;
  const pairedList = Array.isArray((remote.state as { pairedTerminals?: PairedTerminalRecord[] })?.pairedTerminals)
    ? ((remote.state as { pairedTerminals?: PairedTerminalRecord[] }).pairedTerminals as PairedTerminalRecord[])
    : [];
  const isActiveTerminal = Boolean(
    verifiedTerm && pairedList.some((t) => t.id === verifiedTerm.terminalId && !t.revoked)
  );
  return NextResponse.json({
    configured: true,
    found: true,
    changed: true,
    authenticated: isOwner || isAdmin || isActiveTerminal,
    isPairedTerminal: isActiveTerminal,
    state: sanitizeTenantState(
      remote.state as Record<string, unknown>,
      isOwner || isAdmin,
      isActiveTerminal,
      ownerOrderKey || undefined
    ),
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
    const {
      slug,
      state,
      action,
      online,
      terminalToken,
      expectedUpdatedAt,
      deviceSessionId,
      deviceLabel,
      deviceRole,
      clientSessionVersion,
      messagePayload,
      messageId,
      ackType,
      readBy,
      revokeSessionId,
      revokeAll,
      deleteSessionId,
      deleteAllRevoked,
    } = body as {
      slug?: string;
      state?: unknown;
      action?: string;
      online?: boolean;
      terminalToken?: string;
      expectedUpdatedAt?: string;
      deviceSessionId?: string;
      deviceLabel?: string;
      deviceRole?: "owner" | "cashier" | "kitchen" | "queue";
      clientSessionVersion?: number;
      messagePayload?: Partial<CashierDirectMessage>;
      messageId?: string;
      ackType?: "delivered" | "read";
      readBy?: string;
      revokeSessionId?: string;
      revokeAll?: boolean;
      deleteSessionId?: string;
      deleteAllRevoked?: boolean;
    };
    if (!slug || !SLUG_RE.test(slug)) {
      return NextResponse.json({ error: "Invalid or missing slug" }, { status: 400 });
    }
    // Never allow public tenant-sync to overwrite the shared demo or super-admin row
    const incomingDemo = Boolean((state as { restaurant?: { is_demo?: boolean } })?.restaurant?.is_demo);
    if (slug === "nile-grill" || slug === "__sofra_super_admin__" || incomingDemo) {
      return NextResponse.json({ configured: true, ok: false, protected: true }, { status: 403 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ configured: false, ok: false });
    }

    const cookieHeader = req.headers.get("cookie");
    const rawTermToken = req.headers.get("x-sofra-terminal-token") || terminalToken || null;

    if (action === "heartbeat") {
      const existing = await fetchTenantState<TenantSyncState>(slug);
      if (!existing?.state || typeof existing.state !== "object") {
        return NextResponse.json({ configured: true, ok: false });
      }
      const existingRest =
        existing.state.restaurant && typeof existing.state.restaurant === "object"
          ? (existing.state.restaurant as Record<string, unknown>)
          : {};
      const hbServerVer = Number(existingRest.sessionVersion) || 1;
      const hbOwner = verifySessionToken(cookieHeader, slug, hbServerVer);
      const hbAdmin = hbOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
      const hbTerm = !hbOwner && !hbAdmin ? verifyTerminalToken(rawTermToken, slug) : null;
      const hbPaired = Array.isArray((existing.state as { pairedTerminals?: PairedTerminalRecord[] }).pairedTerminals)
        ? ((existing.state as { pairedTerminals?: PairedTerminalRecord[] }).pairedTerminals as PairedTerminalRecord[])
        : [];
      const hbActiveTerm = Boolean(hbTerm && hbPaired.some((t) => t.id === hbTerm.terminalId && !t.revoked));
      if (!hbOwner && !hbAdmin && !hbActiveTerm) {
        return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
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

    const isOwner = verifySessionToken(cookieHeader, slug);
    const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
    const verifiedTermHeader = !isOwner && !isAdmin ? verifyTerminalToken(rawTermToken, slug) : null;
    const isAuthenticated = isOwner || isAdmin;

    if (action === "register_session") {
      if (slug === "nile-grill") {
        return NextResponse.json({ ok: true, demo: true, sessionVersion: 1 });
      }
      if (!isAuthenticated) {
        return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      const existing = await fetchTenantState<TenantSyncState>(slug);
      if (!existing?.state) return NextResponse.json({ ok: false }, { status: 404 });
      if (existing.state.restaurant?.is_demo) {
        return NextResponse.json({ ok: true, demo: true, sessionVersion: 1 });
      }
      const sessions = Array.isArray((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions)
        ? ((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions as ConnectedDeviceSession[])
        : [];
      const curVer = Number((existing.state.restaurant as { sessionVersion?: number } | undefined)?.sessionVersion) || 1;
      const existingEntry = sessions.find((s) => s.sessionId === deviceSessionId);
      if (existingEntry?.revoked || (typeof clientSessionVersion === "number" && clientSessionVersion < curVer)) {
        return NextResponse.json(
          { ok: false, sessionRevoked: true, error: "تم إنهاء جلسة هذا الجهاز من قِبل المدير" },
          { status: 401 }
        );
      }
      if (deviceSessionId) {
        const nextSession: ConnectedDeviceSession = {
          sessionId: String(deviceSessionId).slice(0, 80),
          deviceLabel: String(deviceLabel || "جهاز كاشير").slice(0, 80),
          role: deviceRole || "cashier",
          sessionVersion: curVer,
          lastSeenAt: Date.now(),
          revoked: false,
        };
        const merged = [nextSession, ...sessions.filter((s) => s.sessionId !== deviceSessionId)].slice(0, 25);
        await upsertTenantState(slug, { ...existing.state, deviceSessions: merged }, existing.updatedAt);
      }
      return NextResponse.json({ ok: true, sessionVersion: curVer });
    }

    if (action === "revoke_session") {
      if (!isAuthenticated) {
        return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      const existing = await fetchTenantState<TenantSyncState>(slug);
      if (!existing?.state?.restaurant) return NextResponse.json({ ok: false }, { status: 404 });
      const sessions = Array.isArray((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions)
        ? ((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions as ConnectedDeviceSession[])
        : [];
      const curVer = Number((existing.state.restaurant as { sessionVersion?: number }).sessionVersion) || 1;
      const now = Date.now();
      let nextVer = curVer;
      let nextSessions = sessions;
      if (deleteAllRevoked) {
        nextSessions = sessions.filter((s) => !s.revoked);
      } else if (deleteSessionId) {
        nextSessions = sessions.filter((s) => !(s.sessionId === deleteSessionId && s.revoked));
      } else if (revokeAll) {
        nextVer = curVer + 1;
        nextSessions = sessions.map((s) => ({ ...s, revoked: true, revokedAt: now }));
      } else if (revokeSessionId) {
        nextSessions = sessions.map((s) =>
          s.sessionId === revokeSessionId ? { ...s, revoked: true, revokedAt: now } : s
        );
      }
      const ok = await upsertTenantState(
        slug,
        {
          ...existing.state,
          restaurant: { ...existing.state.restaurant, sessionVersion: nextVer },
          deviceSessions: nextSessions,
        },
        existing.updatedAt
      );
      if (ok) {
        void publishRealtimeConfigEvent("session_revoked", slug);
      }
      return NextResponse.json({ ok, sessionVersion: nextVer });
    }

    if (action === "send_cashier_message") {
      if (!isAuthenticated) {
        return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
      }
      const existing = await fetchTenantState<TenantSyncState>(slug);
      if (!existing?.state?.restaurant) return NextResponse.json({ ok: false }, { status: 404 });
      const now = Date.now();
      const scope = messagePayload?.targetScope === "all_branches" ? "all_branches" : "current_branch";
      const ownerEmail = String(existing.state.restaurant.ownerEmail || "").trim().toLowerCase();
      let targetSlugs = [slug];
      if (scope === "all_branches") {
        const branchSlugs = Array.isArray((existing.state.restaurant as { branches?: Array<{ slug?: string }> }).branches)
          ? ((existing.state.restaurant as { branches?: Array<{ slug?: string }> }).branches || [])
              .map((b) => b.slug)
              .filter((s): s is string => Boolean(s && SLUG_RE.test(s)))
          : [];
        const emailSiblings = ownerEmail ? await findSiblingBranchSlugsByEmail(ownerEmail) : [];
        targetSlugs = Array.from(new Set([slug, ...branchSlugs, ...emailSiblings]));
      }

      const msgRecord: CashierDirectMessage = {
        id: `cmsg-${now}-${Math.random().toString(36).slice(2, 6)}`,
        title: messagePayload?.title?.trim() || (messagePayload?.kind === "approval_code" ? "كود موافقة لمرة واحدة" : "رسالة من الإدارة"),
        message: String(messagePayload?.message || "").trim().slice(0, 500),
        kind: messagePayload?.kind === "approval_code" ? "approval_code" : "notice",
        approvalCode: messagePayload?.kind === "approval_code"
          ? String(messagePayload?.approvalCode || Math.floor(1000 + Math.random() * 9000))
          : undefined,
        expiresAt: typeof messagePayload?.expiresAt === "number" ? messagePayload.expiresAt : undefined,
        targetScope: scope,
        targetBranchSlugs: targetSlugs,
        senderName: String(messagePayload?.senderName || existing.state.restaurant.nameAr || "المدير"),
        createdAt: now,
      };

      for (const tSlug of targetSlugs) {
        const tRemote = tSlug === slug ? existing : await fetchTenantState<TenantSyncState>(tSlug);
        if (!tRemote?.state) continue;
        const prevMsgs = Array.isArray((tRemote.state as { cashierMessages?: CashierDirectMessage[] }).cashierMessages)
          ? ((tRemote.state as { cashierMessages?: CashierDirectMessage[] }).cashierMessages as CashierDirectMessage[])
          : [];
        const okSave = await upsertTenantState(
          tSlug,
          { ...tRemote.state, cashierMessages: [msgRecord, ...prevMsgs].slice(0, 40) },
          tRemote.updatedAt
        );
        if (okSave) {
          void publishRealtimeConfigEvent("direct_notice", tSlug);
          const subs = Array.isArray(tRemote.state.pushSubscriptions) ? tRemote.state.pushSubscriptions : [];
          if (subs.length > 0) {
            void sendWebPushToSubscriptions(subs, {
              title: msgRecord.title || "رسالة جديدة للكاشير",
              body: msgRecord.kind === "approval_code"
                ? `${msgRecord.message} (كود الموافقة جاهز على شاشة الكاشير)`
                : msgRecord.message,
              url: "/pos",
              tag: `sofra-cmsg-${msgRecord.id}`,
            });
          }
        }
      }
      return NextResponse.json({ ok: true, message: msgRecord, targetSlugs });
    }

    if (action === "ack_cashier_message") {
      if (!isAuthenticated || !messageId) {
        return NextResponse.json({ ok: false }, { status: 400 });
      }
      const existing = await fetchTenantState<TenantSyncState>(slug);
      if (!existing?.state) return NextResponse.json({ ok: false }, { status: 404 });
      const prevMsgs = Array.isArray((existing.state as { cashierMessages?: CashierDirectMessage[] }).cashierMessages)
        ? ((existing.state as { cashierMessages?: CashierDirectMessage[] }).cashierMessages as CashierDirectMessage[])
        : [];
      const now = Date.now();
      const nextMsgs = prevMsgs.map((m) => {
        if (m.id !== messageId) return m;
        if (ackType === "read") {
          return { ...m, deliveredAt: m.deliveredAt || now, readAt: m.readAt || now, readBy: readBy || m.readBy || "كاشير" };
        }
        return { ...m, deliveredAt: m.deliveredAt || now };
      });
      const ok = await upsertTenantState(slug, { ...existing.state, cashierMessages: nextMsgs }, existing.updatedAt);
      if (ok) void publishRealtimeConfigEvent("direct_notice", slug);
      return NextResponse.json({ ok });
    }

    if (!state || typeof state !== "object") {
      return NextResponse.json({ error: "Missing slug or state" }, { status: 400 });
    }

    const incoming = state as TenantSyncState;
    const existing = await fetchTenantState<TenantSyncState>(slug);

    // Case 1: Brand-new tenant creation (signup or business branch creation)
    if (!existing) {
      if (!SLUG_RE.test(slug)) {
        return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح" }, { status: 400 });
      }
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

      if (!incoming.restaurant?.nameAr) {
        return NextResponse.json({ ok: false, error: "بيانات المطعم ناقصة" }, { status: 400 });
      }

      const normalizedOwnerEmail =
        typeof incoming.restaurant.ownerEmail === "string"
          ? incoming.restaurant.ownerEmail.trim().toLowerCase()
          : "";
      const normalizedOwnerPhone =
        typeof incoming.restaurant.ownerPhone === "string"
          ? incoming.restaurant.ownerPhone.trim()
          : "";

      if (!isAdmin && (normalizedOwnerEmail || normalizedOwnerPhone)) {
        const { duplicateEmail, duplicatePhone } = await checkDuplicateOwner(
          normalizedOwnerEmail,
          normalizedOwnerPhone
        );
        if (duplicateEmail) {
          return NextResponse.json(
            {
              configured: true,
              ok: false,
              duplicateEmail: true,
              error:
                "هذا البريد الإلكتروني مسجل بحساب مطعم بالفعل — سجل دخول بحسابك بدلاً من إنشاء مطعم جديد!",
            },
            { status: 409 }
          );
        }
        if (duplicatePhone) {
          return NextResponse.json(
            {
              configured: true,
              ok: false,
              duplicatePhone: true,
              error:
                "رقم الموبايل ده مسجل بحساب مطعم بالفعل — سجل دخول بحسابك بدلاً من إنشاء مطعم جديد!",
            },
            { status: 409 }
          );
        }
      }

      const rawPass = incoming.restaurant.ownerPassword;
      const safePass =
        typeof rawPass === "string" && rawPass && !rawPass.startsWith("scrypt$")
          ? hashPassword(rawPass)
          : rawPass;

      const newTenantState: TenantSyncState = {
        ...incoming,
        restaurant: {
          ...incoming.restaurant,
          slug,
          is_demo: false,
          plan: isAdmin ? incoming.restaurant.plan || "free" : "free",
          ...(normalizedOwnerEmail ? { ownerEmail: normalizedOwnerEmail } : {}),
          ...(safePass ? { ownerPassword: safePass } : {}),
        },
      };

      const ok = await upsertTenantState(slug, newTenantState);
      const res = NextResponse.json({ configured: true, ok });
      if (ok) {
        if (normalizedOwnerEmail && slug !== "nile-grill") {
          void sendCorporateWelcomeEmail({
            to: normalizedOwnerEmail,
            restaurantName: String(newTenantState.restaurant?.nameAr || slug),
            slug,
            planLabel: formatPlanDisplayName(String(newTenantState.restaurant?.plan || "free"), true),
          });
        }
        res.cookies.set("sofra_session", createSessionToken(slug), {
          httpOnly: true,
          sameSite: "lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: 30 * 24 * 3600,
        });
      }
      return res;
    }

    // Check whether caller is an active, non-revoked paired terminal for this exact slug
    const existingPairedList = Array.isArray((existing.state as { pairedTerminals?: PairedTerminalRecord[] }).pairedTerminals)
      ? ((existing.state as { pairedTerminals?: PairedTerminalRecord[] }).pairedTerminals as PairedTerminalRecord[])
      : [];
    const isActivePairedTerminal = Boolean(
      verifiedTermHeader &&
        existingPairedList.some((t) => t.id === verifiedTermHeader.terminalId && !t.revoked)
    );

    // Case 2: Unauthenticated / Public Customer Caller (QR menu /m/[slug])
    if (!isAuthenticated && !isActivePairedTerminal) {
      const pubIp = extractRequestTelemetry(req).ip || "unknown";
      const pubRl = checkMultiWindowRateLimit([
        { key: `sync-pub:ip:min:${pubIp}`, windowMs: 60_000, maxRequests: 35 },
      ]);
      if (!pubRl.allowed) {
        return NextResponse.json(
          { ok: false, error: "تم تجاوز الحد المسموح للطلبات — حاول بعد ثوانٍ" },
          { status: 429, headers: { "Retry-After": String(pubRl.retryAfterSec) } }
        );
      }
      if (hasProtectedFieldTampering(existing.state, incoming)) {
        return NextResponse.json(
          { ok: false, error: "غير مصرح بتعديل بيانات المطعم أو المنيو بدون تسجيل دخول" },
          { status: 403 }
        );
      }

      const existingOrders = Array.isArray(existing.state.orders) ? existing.state.orders : [];
      const existingOrderMap = new Map(existingOrders.map((o) => [o.id, o]));
      const incomingOrders = Array.isArray(incoming.orders) ? incoming.orders : [];
      const incomingOrderMap = new Map(incomingOrders.map((o) => [o.id, o]));

      // Reject deleting or tampering with existing non-pending orders
      for (const exOrder of existingOrders) {
        const match = exOrder.id ? incomingOrderMap.get(exOrder.id) : undefined;
        if (!match) {
          return NextResponse.json(
            { ok: false, error: "غير مصرح بحذف الطلبات" },
            { status: 403 }
          );
        }
        const isValidSelfCancel =
          exOrder.status === "pending" &&
          match.status === "rejected" &&
          match.cancelReason === "ألغاه العميل بنفسه" &&
          (!exOrder.customerPhone || match.customerPhone === exOrder.customerPhone);
        if (!isValidSelfCancel && match.status !== exOrder.status) {
          return NextResponse.json(
            { ok: false, error: "غير مصرح بتغيير حالة طلب قائم" },
            { status: 403 }
          );
        }
      }

      // Collect brand-new pending orders
      const newPendingOrders = incomingOrders
        .filter((o) => o.id && !existingOrderMap.has(o.id))
        .map((o) => recomputeCustomerOrder(o, existing.state));

      // Guard occupied dine-in tables with 4-digit sessionPin once cashier has approved the first order
      const existingTableSessions =
        (existing.state as { tableSessions?: Record<string, { status?: string; sessionPin?: string; tableSessionId?: string }> }).tableSessions || {};
      for (const no of newPendingOrders) {
        if (no.type === "dine-in" && no.tableNumber) {
          const tblKey = String(no.tableNumber);
          const sessionRec = existingTableSessions[tblKey];
          const occupiedOrder = existingOrders.find(
            (ex) =>
              ex.type === "dine-in" &&
              String(ex.tableNumber) === tblKey &&
              (ex.status === "accepted" || ex.status === "preparing" || ex.status === "ready") &&
              Boolean((ex as { tableSessionPin?: string }).tableSessionPin)
          );
          const activePin =
            (sessionRec?.status === "occupied" && sessionRec.sessionPin) ||
            ((occupiedOrder as { tableSessionPin?: string } | undefined)?.tableSessionPin || "");
          if (activePin) {
            const submittedPin = String((no as { tableSessionPin?: string }).tableSessionPin || "").trim();
            if (submittedPin !== activePin) {
              return NextResponse.json(
                {
                  ok: false,
                  sessionPinRequired: true,
                  tableNumber: no.tableNumber,
                  error: `الترابيزة رقم ${no.tableNumber} مشغولة حالياً — يرجى إدخال رمز الجلسة (4 أرقام) الظاهر لدى صاحب الطلب لإضافة أصناف.`,
                },
                { status: 403 }
              );
            }
          }
        }
      }

      if (newPendingOrders.length > 0) {
        if (existing.state.restaurant?.isOpen === false) {
          return NextResponse.json(
            { ok: false, error: "المطعم مغلق مؤقتاً الآن — لا يمكن إرسال طلبات جديدة." },
            { status: 409 }
          );
        }
        const hasDelivery = newPendingOrders.some((o) => o.type === "delivery");
        if (hasDelivery && existing.state.restaurant?.deliveryPaused) {
          return NextResponse.json(
            { ok: false, error: "تم إيقاف الدليفري مؤقتاً وقت الذروة — يمكنك إكمال الطلب صالة أو تيك أواي." },
            { status: 409 }
          );
        }
      }

      // Collect valid self-cancels
      const selfCancelIds = new Set<string>();
      for (const exOrder of existingOrders) {
        const match = exOrder.id ? incomingOrderMap.get(exOrder.id) : undefined;
        if (
          exOrder.id &&
          match &&
          exOrder.status === "pending" &&
          match.status === "rejected" &&
          match.cancelReason === "ألغاه العميل بنفسه" &&
          (!exOrder.customerPhone || match.customerPhone === exOrder.customerPhone)
        ) {
          selfCancelIds.add(exOrder.id);
        }
      }

      const mergedOrders = [
        ...newPendingOrders,
        ...existingOrders.map((o) =>
          o.id && selfCancelIds.has(o.id)
            ? { ...o, status: "rejected", cancelReason: "ألغاه العميل بنفسه" }
            : o
        ),
      ];

      // Collect brand-new waiter calls
      const existingCalls = Array.isArray(existing.state.waiterCalls) ? existing.state.waiterCalls : [];
      const existingCallIds = new Set(existingCalls.map((c) => c.id));
      const incomingCalls = Array.isArray(incoming.waiterCalls) ? incoming.waiterCalls : [];
      const newCalls = incomingCalls
        .filter((c) => c.id && !existingCallIds.has(c.id))
        .slice(0, 10)
        .map((c) => ({
          ...c,
          resolved: false,
          tableNumber: String(c.tableNumber || "1").slice(0, 20),
        }));
      const mergedCalls = [...newCalls, ...existingCalls].slice(0, 60);

      // Allow appending customer_cancel timeline events only for valid selfCancelIds
      const existingTimeline = Array.isArray(existing.state.shiftTimeline)
        ? existing.state.shiftTimeline
        : [];
      const existingTimelineIds = new Set(existingTimeline.map((t) => t.id));
      const incomingTimeline = Array.isArray(incoming.shiftTimeline) ? incoming.shiftTimeline : [];
      const newCancelEvents = incomingTimeline.filter(
        (t) =>
          t.id &&
          !existingTimelineIds.has(t.id) &&
          t.action === "customer_cancel" &&
          t.orderId &&
          selfCancelIds.has(t.orderId)
      );

      if (newPendingOrders.length === 0 && selfCancelIds.size === 0 && newCalls.length === 0) {
        return NextResponse.json({ configured: true, ok: true });
      }

      const nextNextOrderNumber = Math.max(
        Number(existing.state.nextOrderNumber) || 1,
        ...mergedOrders.map((o) => (Number(o.orderNumber) || 0) + 1)
      );

      const stateToSave: TenantSyncState = {
        ...existing.state,
        orders: mergedOrders,
        waiterCalls: mergedCalls,
        shiftTimeline: [...newCancelEvents, ...existingTimeline].slice(0, 200),
        nextOrderNumber: nextNextOrderNumber,
      };

      const ok = await upsertTenantState(slug, stateToSave, existing.updatedAt);
      if (ok) {
        upsertOrdersBatch(slug, mergedOrders as Parameters<typeof upsertOrdersBatch>[1]).catch(() => {});
        void fireCustomerEventWebPush(slug, existing.state, stateToSave);
        void publishRealtimeConfigEvent("tenant_sync", slug);
      }
      return NextResponse.json({ configured: true, ok });
    }

    // Case 3: Authenticated Owner / Staff / Super Admin
    // Demo tenant ("nile-grill" / is_demo) is ephemeral client-side for public visitors:
    // never return 401 sessionRevoked and never overwrite canonical seed from public visitors.
    const isDemoTenant = slug === "nile-grill" || Boolean(existing.state.restaurant?.is_demo);
    if (!isAdmin && isDemoTenant) {
      return NextResponse.json({ configured: true, ok: true, demo: true });
    }

    // Enforce server-side device/session revocation (401) for real non-demo tenants
    if (!isAdmin && !isActivePairedTerminal) {
      const devId = deviceSessionId || req.headers.get("x-sofra-device-id") || "";
      const rawVer = clientSessionVersion ?? Number(req.headers.get("x-sofra-session-version") || "0");
      const serverVer = Number((existing.state.restaurant as { sessionVersion?: number } | undefined)?.sessionVersion) || 1;
      if (!verifySessionToken(cookieHeader, slug, serverVer)) {
        return NextResponse.json(
          { ok: false, sessionRevoked: true, error: "تم إنهاء الجلسة — يرجى إعادة تسجيل الدخول" },
          { status: 401 }
        );
      }
      const sessions = Array.isArray((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions)
        ? ((existing.state as { deviceSessions?: ConnectedDeviceSession[] }).deviceSessions as ConnectedDeviceSession[])
        : [];
      const devEntry = devId ? sessions.find((s) => s.sessionId === devId) : undefined;
      if (devEntry?.revoked || (rawVer > 0 && rawVer < serverVer)) {
        return NextResponse.json(
          { ok: false, sessionRevoked: true, error: "تم إنهاء جلسة هذا الجهاز من قِبل المدير" },
          { status: 401 }
        );
      }
    }

    // Block saving demo passcode 202600 on real (is_demo !== true) tenants
    const isRealTenant = !existing.state.restaurant?.is_demo && slug !== "nile-grill";
    if (isRealTenant && incoming.restaurant) {
      const inMgr = String((incoming.restaurant as { managerPasscode?: string }).managerPasscode || "").trim();
      const inPins = (incoming.restaurant as { screenPins?: Record<string, string> }).screenPins;
      if (
        inMgr === "202600" ||
        (inPins && Object.values(inPins).some((p) => String(p || "").trim() === "202600"))
      ) {
        return NextResponse.json(
          { ok: false, error: "لا يمكن استخدام الرمز التجريبي 202600 كرمز دخول لمطعم حقيقي" },
          { status: 400 }
        );
      }
    }

    // Optimistic Conflict Guard: if expectedUpdatedAt is supplied and server has a newer revision with conflicting order edits
    if (expectedUpdatedAt && existing.updatedAt && expectedUpdatedAt !== existing.updatedAt) {
      const exOrders = new Map((existing.state.orders || []).map((o) => [o.id, o]));
      const inOrders = Array.isArray(incoming.orders) ? incoming.orders : [];
      const hasOrderConflict = inOrders.some((io) => {
        const eo = io.id ? exOrders.get(io.id) : undefined;
        return eo && (eo.status !== io.status || (eo.items?.length || 0) !== (io.items?.length || 0));
      });
      if (hasOrderConflict) {
        return NextResponse.json(
          {
            ok: false,
            conflict: true,
            serverUpdatedAt: existing.updatedAt,
            error: "تم تعديل الطلب من جهاز آخر — جاري تحديث أحدث نسخة",
          },
          { status: 409 }
        );
      }
    }
    if (!isAdmin && existing.state.restaurant && incoming.restaurant) {
      const itemsCount = Array.isArray(incoming.menuItems) ? incoming.menuItems.length : undefined;
      const prevItemsCount = Array.isArray(existing.state.menuItems) ? existing.state.menuItems.length : 0;
      const tablesCount =
        typeof incoming.restaurant.tableCount === "number" ? incoming.restaurant.tableCount : undefined;
      const prevTablesCount =
        typeof existing.state.restaurant.tableCount === "number" ? existing.state.restaurant.tableCount : 0;
      const branchesCount = Array.isArray(incoming.restaurant.branches)
        ? incoming.restaurant.branches.length
        : undefined;
      const prevBranchesCount = Array.isArray(existing.state.restaurant.branches)
        ? existing.state.restaurant.branches.length
        : 1;

      const limitCheck = await enforceServerPlanLimit({
        slug,
        restaurant: existing.state.restaurant as unknown as RestaurantConfig,
        itemsCount,
        prevItemsCount,
        tablesCount,
        prevTablesCount,
        branchesCount,
        prevBranchesCount,
      });
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { ok: false, planLimitExceeded: true, error: limitCheck.error },
          { status: 403 }
        );
      }
    }

    if (existing.state.restaurant && Array.isArray(incoming.orders) && incoming.orders.length > 0) {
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

    let stateToSave: TenantSyncState = incoming;
    if (existing.state.restaurant && incoming.restaurant) {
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
          // Preserve sensitive owner/screen fields if omitted by a sanitized client payload
          ...(existing.state.restaurant.ownerEmail && !incoming.restaurant.ownerEmail
            ? { ownerEmail: existing.state.restaurant.ownerEmail }
            : {}),
          ...(existing.state.restaurant.ownerEmailVerified !== undefined &&
          incoming.restaurant.ownerEmailVerified === undefined
            ? { ownerEmailVerified: existing.state.restaurant.ownerEmailVerified }
            : {}),
          ...(existing.state.restaurant.ownerPhone && !incoming.restaurant.ownerPhone
            ? { ownerPhone: existing.state.restaurant.ownerPhone }
            : {}),
          ...(existing.state.restaurant.ownerPassword && !incoming.restaurant.ownerPassword
            ? { ownerPassword: existing.state.restaurant.ownerPassword }
            : {}),
          ...(existing.state.restaurant.managerPasscode && !incoming.restaurant.managerPasscode
            ? { managerPasscode: existing.state.restaurant.managerPasscode }
            : {}),
          ...(existing.state.restaurant.screenPins && !incoming.restaurant.screenPins
            ? { screenPins: existing.state.restaurant.screenPins }
            : {}),
          ...(existing.state.restaurant.bannerUrl && incoming.restaurant.bannerUrl === undefined
            ? { bannerUrl: existing.state.restaurant.bannerUrl }
            : {}),
          // Never allow non-admin callers to tamper with platform billing/plan fields
          ...(!isAdmin
            ? {
                plan: existing.state.restaurant.plan,
                plan_expires_at: existing.state.restaurant.plan_expires_at,
                subscriptionEndsAt: existing.state.restaurant.subscriptionEndsAt,
                subscriptionMonths: existing.state.restaurant.subscriptionMonths,
                is_demo: existing.state.restaurant.is_demo,
                ...(existing.state.restaurant.featureFlags !== undefined
                  ? { featureFlags: existing.state.restaurant.featureFlags }
                  : {}),
                ...(existing.state.restaurant.sessionVersion !== undefined &&
                incoming.restaurant.sessionVersion === undefined
                  ? { sessionVersion: existing.state.restaurant.sessionVersion }
                  : {}),
              }
            : {}),
          ...(bestHb > 0 ? { cashierHeartbeatAt: bestHb } : {}),
          ...(bestOff > bestHb ? { cashierOfflineAt: bestOff } : {}),
        },
        ...(Array.isArray(existing.state.posApprovalCodes)
          ? { posApprovalCodes: existing.state.posApprovalCodes }
          : {}),
        ...(Array.isArray(existing.state.pushSubscriptions)
          ? { pushSubscriptions: existing.state.pushSubscriptions }
          : {}),
        ...(Array.isArray((existing.state as { cashierMessages?: unknown[] }).cashierMessages) &&
        !Array.isArray((incoming as { cashierMessages?: unknown[] }).cashierMessages)
          ? { cashierMessages: (existing.state as { cashierMessages?: unknown[] }).cashierMessages }
          : {}),
        ...(Array.isArray((existing.state as { deviceSessions?: unknown[] }).deviceSessions) &&
        !Array.isArray((incoming as { deviceSessions?: unknown[] }).deviceSessions)
          ? { deviceSessions: (existing.state as { deviceSessions?: unknown[] }).deviceSessions }
          : {}),
        ...(Array.isArray((existing.state as { terminalPairingCodes?: unknown[] }).terminalPairingCodes)
          ? { terminalPairingCodes: (existing.state as { terminalPairingCodes?: unknown[] }).terminalPairingCodes }
          : {}),
        ...(Array.isArray((existing.state as { pairedTerminals?: unknown[] }).pairedTerminals)
          ? { pairedTerminals: (existing.state as { pairedTerminals?: unknown[] }).pairedTerminals }
          : {}),
      };
    }

    const ok = await upsertTenantState(slug, stateToSave, existing.updatedAt);
    if (ok && Array.isArray(stateToSave.orders)) {
      upsertOrdersBatch(slug, stateToSave.orders as Parameters<typeof upsertOrdersBatch>[1]).catch(() => {});
      void fireCustomerEventWebPush(slug, existing.state, stateToSave);
    }
    if (ok) {
      void publishRealtimeConfigEvent("tenant_sync", slug);
    }
    return NextResponse.json({ configured: true, ok });
  } catch {
    return NextResponse.json({ error: "Failed to sync tenant state" }, { status: 500 });
  }
}
