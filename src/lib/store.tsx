"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { subscribeRealtimeConfig } from "@/lib/realtimeBus";
import {
  AuditLogRecord,
  CancellationRequest,
  CashierDirectMessage,
  ConnectedDeviceSession,
  DailyShiftSummary,
  HourlyRoomSession,
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderSplitPayment,
  OrderStatus,
  PaymentMethod,
  PlanTier,
  RestaurantConfig,
  ShiftExpense,
  ShiftHandoverRecord,
  ShiftState,
  ShiftTimelineEvent,
  StaffAccount,
  TableSessionRecord,
  WaiterCall,
  WaiterCallAddOnItem,
  WaiterCallKind,
  WaiterCallReason,
} from "./types";
import { getBusinessDayKey as getCutoffBusinessDayKey } from "./shiftAnalytics";
import { clearLastGuestMenu } from "./guestMenuGuard";
import { readTerminalToken } from "./terminalPairing";
import {
  buildFreshDemoOrders,
  DEFAULT_CATEGORIES,
  DEFAULT_MENU_ITEMS,
  DEFAULT_RESTAURANT,
  DEFAULT_STAFF,
  INITIAL_ORDERS,
} from "./seed";

const STORAGE_KEY = "sofra_os_state_v1";
const DEMO_SANDBOX_KEY = "sofra_demo_sandbox_v1";

function isDemoRestaurant(r?: { slug?: string; is_demo?: boolean } | null): boolean {
  return Boolean(r && (r.slug === "nile-grill" || r.is_demo));
}

function isUrlDemoMode(): boolean {
  if (typeof window === "undefined") return false;
  const sp = new URLSearchParams(window.location.search);
  const path = window.location.pathname || "/";
  return (
    sp.get("demo") === "1" ||
    sp.get("slug")?.trim().toLowerCase() === DEFAULT_RESTAURANT.slug ||
    path === `/m/${DEFAULT_RESTAURANT.slug}`
  );
}
const CHANNEL_NAME = "sofra_os_realtime_sync";
const OFFLINE_QUEUE_KEY = "sofra_offline_sync_queue";
const MAX_OFFLINE_QUEUE_ITEMS = 25;
const MAX_OFFLINE_QUEUE_BYTES = 1_500_000;

interface OfflineQueueEntry {
  id: string;
  slug: string;
  client_order_id?: string;
  state: PersistedState;
  queuedAt: number;
  includesMenuEdit?: boolean;
}

function generateClientOrderId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `co-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readOfflineQueue(): OfflineQueueEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (e): e is OfflineQueueEntry =>
          Boolean(e && typeof e === "object" && e.slug && e.slug !== "nile-grill" && e.state)
      );
    }
    // Backward compatibility with legacy single-snapshot queue object
    const legacy = parsed as { slug?: string; state?: PersistedState; queuedAt?: number } | null;
    if (legacy?.slug && legacy.state && legacy.slug !== "nile-grill") {
      return [
        {
          id: `legacy-${legacy.queuedAt || Date.now()}`,
          slug: legacy.slug,
          state: legacy.state,
          queuedAt: legacy.queuedAt || Date.now(),
        },
      ];
    }
  } catch {
    // ignore corrupt queue
  }
  return [];
}

function writeOfflineQueue(entries: OfflineQueueEntry[]): OfflineQueueEntry[] {
  if (typeof window === "undefined") return entries;
  let bounded = entries
    .filter((e) => e.slug && e.slug !== "nile-grill")
    .slice(-MAX_OFFLINE_QUEUE_ITEMS)
    .map((e) => ({ ...e, state: pruneStateForStorage(e.state) }));

  let serialized = JSON.stringify(bounded);
  while (serialized.length > MAX_OFFLINE_QUEUE_BYTES && bounded.length > 1) {
    // Drop oldest non-order snapshot first if possible, otherwise oldest entry
    const dropIdx = bounded.findIndex((e) => !e.client_order_id);
    bounded.splice(dropIdx >= 0 ? dropIdx : 0, 1);
    serialized = JSON.stringify(bounded);
  }

  try {
    if (bounded.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, serialized);
    }
  } catch {
    // QuotaExceededError fallback: keep only the latest entry
    if (bounded.length > 1) {
      bounded = bounded.slice(-1);
      try {
        localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(bounded));
      } catch {
        // ignore
      }
    }
  }

  window.dispatchEvent(
    new CustomEvent("sofra:offline-sync", {
      detail: { pending: bounded.length > 0, count: bounded.length },
    })
  );
  return bounded;
}

function enqueueOfflineMutation(entry: Omit<OfflineQueueEntry, "id" | "queuedAt">): number {
  const existing = readOfflineQueue();
  const nextEntry: OfflineQueueEntry = {
    ...entry,
    id: entry.client_order_id || `sync-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    queuedAt: Date.now(),
  };

  // Coalesce consecutive non-order state snapshots for the same slug to keep queue bounded
  const last = existing[existing.length - 1];
  if (
    last &&
    last.slug === nextEntry.slug &&
    !last.client_order_id &&
    !nextEntry.client_order_id
  ) {
    existing[existing.length - 1] = {
      ...nextEntry,
      includesMenuEdit: Boolean(last.includesMenuEdit || nextEntry.includesMenuEdit),
    };
  } else {
    existing.push(nextEntry);
  }

  return writeOfflineQueue(existing).length;
}

function mergeServerAndLocalState(
  serverState: PersistedState,
  localState: PersistedState,
  preferServerMenu: boolean
): PersistedState {
  const orderMap = new Map<string, Order>();
  for (const o of serverState.orders || []) {
    const key = o.client_order_id || o.id;
    orderMap.set(key, o);
  }
  for (const o of localState.orders || []) {
    const key = o.client_order_id || o.id;
    orderMap.set(key, o);
  }
  const mergedOrders = Array.from(orderMap.values()).sort((a, b) => b.createdAt - a.createdAt);

  const callMap = new Map<string, WaiterCall>();
  for (const c of serverState.waiterCalls || []) callMap.set(c.id, c);
  for (const c of localState.waiterCalls || []) callMap.set(c.id, c);
  const mergedCalls = Array.from(callMap.values()).sort((a, b) => b.createdAt - a.createdAt);

  const localShiftOpened = localState.shift?.openedAt || 0;
  const serverShiftOpened = serverState.shift?.openedAt || 0;
  const bestHeartbeat = Math.max(
    serverState.restaurant?.cashierHeartbeatAt || 0,
    localState.restaurant?.cashierHeartbeatAt || 0
  );
  const baseRestaurant = preferServerMenu ? serverState.restaurant : localState.restaurant;

  return pruneStateForStorage({
    restaurant:
      bestHeartbeat > 0
        ? { ...baseRestaurant, cashierHeartbeatAt: bestHeartbeat }
        : baseRestaurant,
    categories: preferServerMenu ? serverState.categories : localState.categories,
    menuItems: preferServerMenu ? serverState.menuItems : localState.menuItems,
    staffAccounts: preferServerMenu
      ? serverState.staffAccounts || DEFAULT_STAFF
      : localState.staffAccounts || DEFAULT_STAFF,
    orders: mergedOrders,
    waiterCalls: mergedCalls,
    shift: localShiftOpened >= serverShiftOpened ? localState.shift : serverState.shift,
    nextOrderNumber: Math.max(
      serverState.nextOrderNumber || 1,
      localState.nextOrderNumber || 1
    ),
  });
}

interface PersistedState {
  restaurant: RestaurantConfig;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  orders: Order[];
  waiterCalls: WaiterCall[];
  shift: ShiftState;
  staffAccounts: StaffAccount[];
  nextOrderNumber: number;
  cancellationRequests?: CancellationRequest[];
  shiftTimeline?: ShiftTimelineEvent[];
  cashierMessages?: CashierDirectMessage[];
  deviceSessions?: ConnectedDeviceSession[];
  tableSessions?: Record<string, TableSessionRecord>;
  roomSessions?: Record<string, HourlyRoomSession>;
  auditLogs?: AuditLogRecord[];
  dailyShiftSummaries?: DailyShiftSummary[];
}

interface SofraContextValue extends PersistedState {
  hydrated: boolean;
  remoteSynced: boolean;
  isAuthenticated: boolean;
  updateRestaurant: (patch: Partial<RestaurantConfig>) => void;
  createNewRestaurant: (patch: {
    nameAr: string;
    slug: string;
    city: string;
    plan: PlanTier;
    ownerEmail?: string;
    ownerPhone?: string;
    ownerPassword?: string;
    referredByCode?: string;
  }) => Promise<boolean>;
  refreshRemoteNow: () => Promise<void>;
  switchRestaurantState: (nextState: PersistedState) => void;
  addStaffAccount: (staff: StaffAccount) => void;
  updateStaffAccount: (id: string, patch: Partial<StaffAccount>) => void;
  deleteStaffAccount: (id: string) => void;
  addMenuItem: (item: MenuItem) => void;
  updateMenuItem: (id: string, patch: Partial<MenuItem>) => void;
  deleteMenuItem: (id: string) => void;
  addCategory: (cat: MenuCategory) => void;
  toggleCategory: (id: string) => void;
  deleteCategory: (id: string) => void;
  reorderCategories: (fromIdx: number, toIdx: number) => void;
  placeOrder: (order: Omit<Order, "id" | "orderNumber" | "createdAt">) => Order;
  updateOrderStatus: (
    orderId: string,
    status: OrderStatus,
    rejectionReason?: string,
    isComp?: boolean,
    cancelledByCustomer?: boolean
  ) => void;
  appendTimelineEvent: (
    event: Omit<ShiftTimelineEvent, "id" | "atIso"> & { id?: string; atIso?: string }
  ) => void;
  createCancellationRequest: (
    req: Omit<CancellationRequest, "id" | "requestedAt" | "status">
  ) => CancellationRequest;
  resolveCancellationRequest: (
    requestId: string,
    decision: "approved" | "rejected",
    resolvedBy?: string
  ) => void;
  rateOrder: (orderId: string, rating: number, feedbackText?: string) => void;
  markOrderPrinted: (
    orderId: string,
    isDuplicate?: boolean,
    meta?: { actorName?: string; transport?: string; copyType?: "customer" | "kitchen" | "both" }
  ) => void;
  triggerWaiterCall: (
    tableNumber: number,
    reason: WaiterCallReason,
    options?: {
      kind?: WaiterCallKind;
      paymentPreference?: PaymentMethod;
      tableSessionId?: string;
      addOnItems?: WaiterCallAddOnItem[];
      addOnTotal?: number;
      note?: string;
    }
  ) => void;
  resolveWaiterCall: (callId: string, status?: "done" | "rejected") => void;
  approvePaidAddOnCall: (callId: string) => Order | null;
  settleTableSession: (tableNumber: number, paymentMethod?: PaymentMethod) => void;
  editOrVoidOrderItem: (
    orderId: string,
    itemIndex: number,
    newQuantity: number,
    options?: { reason?: string; approvedBy?: "cashier" | "manager_pin"; actorName?: string }
  ) => { updatedOrder: Order | null; removed: boolean; requiredPin: boolean };
  mergeTableOrders: (
    sourceTable: number,
    targetTable: number,
    actorName?: string
  ) => Order | null;
  applySplitBill: (
    orderId: string,
    splitPayments: OrderSplitPayment[],
    splitGuests?: number,
    actorName?: string
  ) => Order | null;
  startRoomTimer: (roomId: string) => void;
  pauseRoomTimer: (roomId: string) => void;
  settleRoomSession: (
    roomId: string,
    paymentMethod?: PaymentMethod,
    actorName?: string
  ) => Order | null;
  toggleShift: (
    openingCash?: number,
    cashierName?: string,
    forceOpen?: boolean,
    handoverSummary?: ShiftHandoverRecord
  ) => void;
  addShiftExpense: (
    expense: Omit<ShiftExpense, "id" | "createdAt"> & { id?: string; createdAt?: number }
  ) => ShiftExpense;
  removeShiftExpenseWithAudit: (
    expenseId: string,
    reason: string,
    authorizedBy: string
  ) => boolean;
  recordPrinterFail: () => void;
  resetDemoData: () => void;
  isOnline: boolean;
  pendingCount: number;
  syncNow: () => Promise<void>;
  conflictNotice: string | null;
  clearConflictNotice: () => void;
  sessionRevokedNotice: string | null;
  sendCashierMessage: (payload: {
    title?: string;
    message: string;
    kind: "notice" | "approval_code";
    approvalCode?: string;
    expiresInMinutes?: number;
    targetScope: "current_branch" | "all_branches";
    senderName?: string;
  }) => Promise<boolean>;
  ackCashierMessage: (
    messageId: string,
    ackType: "delivered" | "read",
    readBy?: string
  ) => Promise<void>;
  registerCurrentDeviceSession: (
    role: "owner" | "cashier" | "kitchen" | "queue",
    deviceLabel?: string
  ) => Promise<void>;
  revokeDeviceSession: (params: {
    sessionId?: string;
    revokeAll?: boolean;
    deleteSessionId?: string;
    deleteAllRevoked?: boolean;
  }) => Promise<boolean>;
}

const initialPersistedState: PersistedState = {
  restaurant: DEFAULT_RESTAURANT,
  categories: DEFAULT_CATEGORIES,
  menuItems: DEFAULT_MENU_ITEMS,
  orders: INITIAL_ORDERS,
  waiterCalls: [],
  shift: {
    isOpen: true,
    openedAt: Date.now() - 4 * 60 * 60 * 1000,
    cashierName: "كريم حسن",
    openingCash: 1000,
  },
  staffAccounts: DEFAULT_STAFF,
  nextOrderNumber: 103,
  cancellationRequests: [],
  shiftTimeline: [],
  cashierMessages: [],
  deviceSessions: [],
  roomSessions: {},
  auditLogs: [],
};

const SofraContext = createContext<SofraContextValue | null>(null);

function calcOrderTotals(
  items: OrderItem[],
  orderType: Order["type"],
  discountAmount: number,
  deliveryFee: number,
  restaurant: RestaurantConfig
) {
  const subtotal = items.reduce((sum, item) => {
    const addonsSum = (item.selectedAddons || []).reduce((a, b) => a + (Number(b.price) || 0), 0);
    return sum + ((Number(item.unitPrice) || 0) + addonsSum) * Math.max(1, Number(item.quantity) || 1);
  }, 0);
  const safeDiscount = Math.min(subtotal, Math.max(0, Number(discountAmount) || 0));
  const taxable = Math.max(0, subtotal - safeDiscount);
  const vatEnabled = restaurant.vatEnabled === true;
  const serviceEnabled = restaurant.serviceEnabled ?? restaurant.serviceRate > 0;
  const vatAmount = vatEnabled ? Math.round((taxable * (restaurant.vatRate || 0)) / 100) : 0;
  const serviceAmount =
    orderType === "dine-in" && serviceEnabled
      ? Math.round((taxable * (restaurant.serviceRate || 0)) / 100)
      : 0;
  const total = Math.max(0, taxable + vatAmount + serviceAmount + (orderType === "delivery" ? deliveryFee : 0));
  return { subtotal, discountAmount: safeDiscount, vatAmount, serviceAmount, total };
}

function getBusinessDayKey(
  ts: number,
  _openTime = "10:00",
  _closeTime = "02:00",
  cutoffHour?: number
): string {
  return getCutoffBusinessDayKey(ts, cutoffHour ?? 5);
}

function pruneStateForStorage(raw: PersistedState): PersistedState {
  const activeOrders = raw.orders.filter(
    (o) => o.status !== "completed" && o.status !== "rejected"
  );
  const archivedOrders = raw.orders
    .filter((o) => o.status === "completed" || o.status === "rejected")
    .slice(0, 80);

  const unresolvedCalls = raw.waiterCalls.filter((w) => !w.resolved);
  const resolvedCalls = raw.waiterCalls.filter((w) => w.resolved).slice(0, 5);

  return {
    ...raw,
    orders: [...activeOrders, ...archivedOrders].sort((a, b) => b.createdAt - a.createdAt),
    waiterCalls: [...unresolvedCalls, ...resolvedCalls],
  };
}

export function playNotificationChime(type: "order" | "waiter" | "ready" = "order") {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      type === "order"
        ? [587.33, 880, 1174.66] // Crisp POS chime
        : type === "waiter"
        ? [659.25, 659.25] // Double bell
        : [523.25, 659.25, 783.99];

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      gain.gain.setValueAtTime(0.001, now + idx * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.36);
    });
  } catch {
    // Ignore audio context autoplay restrictions silently
  }
}

export function rotateDeviceSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  const created = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    localStorage.setItem("sofra_device_session_id", created);
  } catch {
    // ignore
  }
  return created;
}

function getTerminalAuthHeaders(slug?: string): Record<string, string> {
  const term = readTerminalToken();
  if (!term) return {};
  if (slug && term.slug !== slug.trim().toLowerCase()) return {};
  return { "x-sofra-terminal-token": term.token };
}

function getOwnerOrderKeyParam(slug?: string): string {
  if (typeof window === "undefined" || !slug) return "";
  try {
    const key = localStorage.getItem(`sofra_session_owner_key_${slug.trim().toLowerCase()}`) || "";
    return key ? `&ownerOrderKey=${encodeURIComponent(key)}` : "";
  } catch {
    return "";
  }
}

function getOrCreateDeviceSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    const existing = localStorage.getItem("sofra_device_session_id");
    if (existing) return existing;
    return rotateDeviceSessionId();
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

export function SofraProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(initialPersistedState);
  const [conflictNotice, setConflictNotice] = useState<string | null>(null);
  const [sessionRevokedNotice, setSessionRevokedNotice] = useState<string | null>(null);
  const clearConflictNotice = useCallback(() => setConflictNotice(null), []);
  const [hydrated, setHydrated] = useState(false);
  const [remoteSynced, setRemoteSynced] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);
  const lastRemoteUpdatedRef = React.useRef<string>("");
  const lastLocalWriteAtRef = React.useRef<number>(0);
  const lastConfigVersionRef = React.useRef<string | number | null>(null);
  const flushingQueueRef = React.useRef<boolean>(false);

  // Load initial state from ?tenant=<slug> / ?slug=<slug> / ?demo=1 or localStorage + Supabase Cloud
  useEffect(() => {
    const searchParams =
      typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
    const tenantParam = searchParams?.get("tenant")?.trim().toLowerCase() || "";
    const slugParam = searchParams?.get("slug")?.trim().toLowerCase() || "";
    const demoParam = searchParams?.get("demo") === "1" ? DEFAULT_RESTAURANT.slug : "";
    const pathSlugMatch =
      typeof window !== "undefined" ? window.location.pathname.match(/^\/m\/([^/]+)/) : null;
    const urlMenuSlug = pathSlugMatch ? decodeURIComponent(pathSlugMatch[1]).trim().toLowerCase() : "";
    const explicitUrlSlug = tenantParam || slugParam || demoParam || urlMenuSlug;
    const savedTerminal = !urlMenuSlug && demoParam !== DEFAULT_RESTAURANT.slug ? readTerminalToken() : null;
    let savedActiveSlug = "";
    try {
      const s = localStorage.getItem("sofra_active_slug")?.trim().toLowerCase() || "";
      if (s && s !== DEFAULT_RESTAURANT.slug) savedActiveSlug = s;
    } catch {
      // ignore
    }
    let activeSlug = savedTerminal?.slug || explicitUrlSlug || savedActiveSlug;
    let localParsed: PersistedState | null = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && parsed.restaurant) {
          const isValidImg = (u?: string) =>
            Boolean(u && (u.startsWith("/images/") || u.startsWith("data:image/") || u.startsWith("http")));
          const hydratedRestaurant = {
            ...DEFAULT_RESTAURANT,
            ...parsed.restaurant,
            logoUrl: isValidImg(parsed.restaurant.logoUrl)
              ? parsed.restaurant.logoUrl
              : DEFAULT_RESTAURANT.logoUrl,
            bannerUrl: isValidImg(parsed.restaurant.bannerUrl)
              ? parsed.restaurant.bannerUrl!
              : DEFAULT_RESTAURANT.bannerUrl,
          };
          const defaultImgMap = new Map(DEFAULT_MENU_ITEMS.map((m) => [m.id, m.image]));
          const hydratedItems = (parsed.menuItems || DEFAULT_MENU_ITEMS).map((item) => ({
            ...item,
            image: isValidImg(item.image)
              ? item.image
              : defaultImgMap.get(item.id) || item.image,
          }));
          localParsed = {
            ...parsed,
            restaurant: hydratedRestaurant,
            menuItems: hydratedItems,
            staffAccounts: parsed.staffAccounts || DEFAULT_STAFF,
          };
          if (!explicitUrlSlug && hydratedRestaurant.slug !== DEFAULT_RESTAURANT.slug) {
            activeSlug = hydratedRestaurant.slug;
            setState(localParsed);
          } else if (explicitUrlSlug && explicitUrlSlug === hydratedRestaurant.slug) {
            setState(localParsed);
          }
        }
      }
    } catch {
      // Fallback to initial state
    }

    if (!activeSlug) {
      setHydrated(true);
      setRemoteSynced(true);
      return;
    }

    if (activeSlug === DEFAULT_RESTAURANT.slug) {
      let sandboxOrders = buildFreshDemoOrders();
      let sandboxWaiterCalls: WaiterCall[] = [];
      let sandboxNextOrder = 108;
      let sandboxShift: ShiftState = {
        ...initialPersistedState.shift,
        isOpen: false,
      };
      try {
        const rawSandbox = sessionStorage.getItem(DEMO_SANDBOX_KEY);
        if (rawSandbox) {
          const parsedSandbox = JSON.parse(rawSandbox) as {
            orders?: Order[];
            waiterCalls?: WaiterCall[];
            nextOrderNumber?: number;
            shift?: ShiftState;
          };
          if (Array.isArray(parsedSandbox.orders)) sandboxOrders = parsedSandbox.orders;
          if (Array.isArray(parsedSandbox.waiterCalls)) sandboxWaiterCalls = parsedSandbox.waiterCalls;
          if (typeof parsedSandbox.nextOrderNumber === "number") {
            sandboxNextOrder = parsedSandbox.nextOrderNumber;
          }
          if (parsedSandbox.shift && typeof parsedSandbox.shift === "object") {
            sandboxShift = {
              ...parsedSandbox.shift,
              cashierName: parsedSandbox.shift.cashierName || "كريم حسن",
            };
          }
        }
      } catch {
        // ignore sessionStorage errors
      }
      setSessionRevokedNotice(null);
      setState({
        ...initialPersistedState,
        restaurant: {
          ...DEFAULT_RESTAURANT,
          is_demo: true,
          isOpen: true,
        },
        shift: sandboxShift,
        orders: sandboxOrders,
        waiterCalls: sandboxWaiterCalls,
        nextOrderNumber: sandboxNextOrder,
      });
    }
    setHydrated(true);

    if (activeSlug === DEFAULT_RESTAURANT.slug) {
      setRemoteSynced(true);
      return;
    }

    fetch(
      `/api/tenant-sync?slug=${encodeURIComponent(activeSlug)}${getOwnerOrderKeyParam(activeSlug)}`,
      {
        cache: "no-store",
        headers: getTerminalAuthHeaders(activeSlug),
      }
    )
      .then((r) => r.json())
      .then((remote) => {
        if (remote?.found && remote?.state?.restaurant) {
          lastRemoteUpdatedRef.current = remote.updatedAt || "";
          const authed = Boolean(remote.authenticated);
          setIsAuthenticated(authed && !remote.isPairedTerminal);
          setState(remote.state);
          try {
            if (remote.state.restaurant.slug !== "nile-grill" && !urlMenuSlug) {
              if (authed) {
                localStorage.setItem("sofra_active_slug", remote.state.restaurant.slug);
                localStorage.setItem(STORAGE_KEY, JSON.stringify(remote.state));
              } else if (!explicitUrlSlug && savedActiveSlug) {
                // Clear stale owner keys when the server session cookie is missing or expired
                localStorage.removeItem("sofra_active_slug");
                localStorage.removeItem("sofra_active_tenant_slug");
                localStorage.removeItem("sofra_session_role");
                localStorage.removeItem(STORAGE_KEY);
              }
            }
          } catch {
            // ignore
          }
        } else if (remote?.configured && !urlMenuSlug) {
          fetch("/api/tenant-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              slug: activeSlug,
              state: localParsed || initialPersistedState,
            }),
          }).catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => {
        setRemoteSynced(true);
      });
  }, []);

  // Re-evaluate demo/slug isolation on client-side Next.js route transitions (e.g. clicking "تجريب الكاشير" on /)
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const syncRouteMode = () => {
      const sp = new URLSearchParams(window.location.search);
      const path = window.location.pathname || "/";
      const wantsDemo =
        sp.get("demo") === "1" ||
        sp.get("slug")?.trim().toLowerCase() === DEFAULT_RESTAURANT.slug ||
        path === `/m/${DEFAULT_RESTAURANT.slug}`;

      if (wantsDemo) {
        setSessionRevokedNotice(null);
      }

      if (wantsDemo && state.restaurant.slug !== DEFAULT_RESTAURANT.slug) {
        let sandboxOrders = buildFreshDemoOrders();
        let sandboxWaiterCalls: WaiterCall[] = [];
        let sandboxNextOrder = 108;
        let sandboxShift: ShiftState = { ...initialPersistedState.shift, isOpen: false };
        try {
          const rawSandbox = sessionStorage.getItem(DEMO_SANDBOX_KEY);
          if (rawSandbox) {
            const parsedSandbox = JSON.parse(rawSandbox) as {
              orders?: Order[];
              waiterCalls?: WaiterCall[];
              nextOrderNumber?: number;
              shift?: ShiftState;
            };
            if (Array.isArray(parsedSandbox.orders)) sandboxOrders = parsedSandbox.orders;
            if (Array.isArray(parsedSandbox.waiterCalls)) sandboxWaiterCalls = parsedSandbox.waiterCalls;
            if (typeof parsedSandbox.nextOrderNumber === "number") sandboxNextOrder = parsedSandbox.nextOrderNumber;
            if (parsedSandbox.shift && typeof parsedSandbox.shift === "object") sandboxShift = parsedSandbox.shift;
          }
        } catch {
          // ignore
        }
        setState({
          ...initialPersistedState,
          restaurant: { ...DEFAULT_RESTAURANT, is_demo: true, isOpen: true },
          shift: sandboxShift,
          orders: sandboxOrders,
          waiterCalls: sandboxWaiterCalls,
          nextOrderNumber: sandboxNextOrder,
        });
        setRemoteSynced(true);
        return;
      }

      if (!wantsDemo && !path.startsWith("/m/") && state.restaurant.slug === DEFAULT_RESTAURANT.slug) {
        try {
          const activeRealSlug = localStorage.getItem("sofra_active_slug");
          const raw = localStorage.getItem(STORAGE_KEY);
          if (activeRealSlug && activeRealSlug !== DEFAULT_RESTAURANT.slug && raw) {
            const parsed = JSON.parse(raw) as PersistedState;
            if (parsed?.restaurant?.slug === activeRealSlug) {
              setState(parsed);
            }
          }
        } catch {
          // ignore
        }
      }
    };

    syncRouteMode();
    const origPush = window.history.pushState;
    const origReplace = window.history.replaceState;
    const onNav = () => setTimeout(syncRouteMode, 0);
    window.history.pushState = function (...args) {
      origPush.apply(this, args);
      onNav();
    };
    window.history.replaceState = function (...args) {
      origReplace.apply(this, args);
      onNav();
    };
    window.addEventListener("popstate", onNav);
    return () => {
      window.history.pushState = origPush;
      window.history.replaceState = origReplace;
      window.removeEventListener("popstate", onNav);
    };
  }, [hydrated, state.restaurant.slug]);

  // BroadcastChannel + storage event + Supabase Cloud Realtime Sync
  useEffect(() => {
    if (!hydrated) return;
    const currentSlug = state.restaurant.slug;
    const isDemo = isDemoRestaurant(state.restaurant);
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(`${CHANNEL_NAME}_${currentSlug}`);
      channel.onmessage = (event) => {
        if (
          event.data &&
          event.data.type === "STATE_SYNC" &&
          event.data.payload?.restaurant?.slug === currentSlug
        ) {
          setState(event.data.payload);
        }
      };
    } catch {
      // BroadcastChannel unsupported fallback
    }

    const onStorage = (e: StorageEvent) => {
      if (isDemo) return;
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as PersistedState;
          if (parsed?.restaurant?.slug === currentSlug) {
            setState(parsed);
          }
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("storage", onStorage);

    if (isDemo) {
      return () => {
        window.removeEventListener("storage", onStorage);
        channel?.close();
      };
    }

    // 1. True Supabase Realtime WebSocket push (<100ms, ~95% less bandwidth)
    let ws: WebSocket | null = null;
    let hbTimer: ReturnType<typeof setInterval> | null = null;
    let fallbackTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;
    let pollingStopped = false;
    let backoffIdx = -1;
    let lastSyncAttemptAt = 0;
    const FALLBACK_MS = 20000;
    const BACKOFF_MS = [30000, 60000, 120000];

    const isVisibleAndOnline = () =>
      (typeof document === "undefined" || document.visibilityState === "visible") &&
      (typeof navigator === "undefined" || navigator.onLine !== false);

    const clearFallbackTimer = () => {
      if (fallbackTimer) {
        clearTimeout(fallbackTimer);
        fallbackTimer = null;
      }
    };

    const scheduleFallback = (delayMs = FALLBACK_MS) => {
      clearFallbackTimer();
      if (disposed || pollingStopped || !isVisibleAndOnline()) return;
      fallbackTimer = setTimeout(() => {
        void syncOnce();
      }, delayMs);
    };

    // 2. Low-bandwidth fallback check (only when tab is visible & online, sends ?since= so unchanged = 17 bytes)
    const syncOnce = async (forceRealtimeTrigger = false) => {
      if (isDemo || disposed || pollingStopped || !isVisibleAndOnline()) {
        clearFallbackTimer();
        return;
      }
      const now = Date.now();
      if (!forceRealtimeTrigger && now - lastLocalWriteAtRef.current < 2500) {
        scheduleFallback();
        return;
      }
      if (now - lastSyncAttemptAt < 1500) {
        scheduleFallback();
        return;
      }
      lastSyncAttemptAt = now;

      let nextDelay = FALLBACK_MS;
      try {
        const sinceParam = lastRemoteUpdatedRef.current
          ? `&since=${encodeURIComponent(lastRemoteUpdatedRef.current)}`
          : "";
        const res = await fetch(
          `/api/tenant-sync?slug=${encodeURIComponent(state.restaurant.slug)}${sinceParam}${getOwnerOrderKeyParam(state.restaurant.slug)}`,
          { cache: "no-store" }
        );
        if (res.status === 401 || res.status === 404) {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            pollingStopped = true;
            clearFallbackTimer();
            return;
          }
          scheduleFallback(BACKOFF_MS[backoffIdx]);
          return;
        }
        const remote = await res.json();
        const errCode = String(remote?.code || remote?.error?.code || "");
        if (errCode === "42501" || String(remote?.error || "").includes("42501")) {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            pollingStopped = true;
            clearFallbackTimer();
            return;
          }
          scheduleFallback(BACKOFF_MS[backoffIdx]);
          return;
        }

        if (res.ok) {
          backoffIdx = -1;
        }

        if (
          remote?.found &&
          remote?.changed !== false &&
          remote?.state?.restaurant &&
          remote.updatedAt &&
          remote.updatedAt !== lastRemoteUpdatedRef.current
        ) {
          lastRemoteUpdatedRef.current = remote.updatedAt;
          const hasPending = readOfflineQueue().some((q) => q.slug === state.restaurant.slug);
          setState((prev) => {
            const nextState = hasPending
              ? mergeServerAndLocalState(remote.state, prev, true)
              : remote.state;
            try {
              localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
            } catch {
              // ignore
            }
            return nextState;
          });
        }
      } catch {
        // ignore network hiccup; keep relaxed fallback cadence
      }
      scheduleFallback(nextDelay);
    };

    const sbUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
    const sbKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
    if (sbUrl && sbKey && typeof WebSocket !== "undefined") {
      try {
        const wsHost = sbUrl.replace(/^https?:\/\//, "");
        ws = new WebSocket(
          `wss://${wsHost}/realtime/v1/websocket?apikey=${encodeURIComponent(sbKey)}&vsn=1.0.0`
        );
        const topic = `realtime:public:sofra_public_pulse`;
        ws.onopen = () => {
          ws?.send(
            JSON.stringify({
              topic,
              event: "phx_join",
              payload: {
                config: {
                  postgres_changes: [
                    {
                      event: "*",
                      schema: "public",
                      table: "sofra_public_pulse",
                      filter: `slug=eq.${state.restaurant.slug}`,
                    },
                  ],
                },
              },
              ref: "1",
            })
          );
          hbTimer = setInterval(() => {
            if (ws?.readyState === WebSocket.OPEN && isVisibleAndOnline()) {
              ws.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: "hb" }));
            }
          }, 25000);
        };
        ws.onmessage = (msg) => {
          try {
            if (Date.now() - lastLocalWriteAtRef.current < 2000) return;
            const parsed = JSON.parse(msg.data);
            const record = parsed?.payload?.data?.record as
              | {
                  is_open?: boolean;
                  delivery_paused?: boolean;
                  updated_at?: string;
                  config_version?: number | string;
                }
              | undefined;
            if (record) {
              if (typeof record.is_open === "boolean") {
                setState((prev) => ({
                  ...prev,
                  restaurant: {
                    ...prev.restaurant,
                    isOpen: record.is_open!,
                    deliveryPaused: Boolean(record.delivery_paused),
                    delivery_paused: Boolean(record.delivery_paused),
                  },
                }));
              }
              if (record.config_version !== undefined) {
                lastConfigVersionRef.current = record.config_version;
              }
              void syncOnce(true);
            }
          } catch {
            // ignore non-record frames
          }
        };
        ws.onclose = () => {
          // Fallback timer handles recovery when visible & online
        };
      } catch {
        // Fallback timer handles recovery when visible & online
      }
    }

    scheduleFallback(FALLBACK_MS);

    const onVisibilityOrOnline = () => {
      if (isVisibleAndOnline()) {
        void syncOnce(true);
      } else {
        clearFallbackTimer();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityOrOnline);
    window.addEventListener("online", onVisibilityOrOnline);
    window.addEventListener("offline", onVisibilityOrOnline);

    const unsubscribeBus = subscribeRealtimeConfig(
      (ev) => {
        if (ev.topic === "session_revoked" && !isDemo && !isUrlDemoMode()) {
          setSessionRevokedNotice("تم إنهاء جلسة هذا الجهاز من قِبل المدير — يرجى إعادة التحقق.");
          try {
            sessionStorage.removeItem(`sofra_pin_ok_${state.restaurant.slug}`);
            localStorage.removeItem(`sofra_pin_ok_${state.restaurant.slug}`);
          } catch {
            // ignore
          }
        }
        if (!isDemo) {
          void syncOnce(true);
        }
      },
      {
        topics: [
          "billing_decision",
          "direct_notice",
          "plans",
          "kill_switch",
          "maintenance",
          "broadcasts",
          "pos_governance",
          "tenant_sync",
          "session_revoked",
        ],
        tenantSlug: state.restaurant.slug,
      }
    );

    return () => {
      disposed = true;
      unsubscribeBus();
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibilityOrOnline);
      window.removeEventListener("online", onVisibilityOrOnline);
      window.removeEventListener("offline", onVisibilityOrOnline);
      channel?.close();
      if (hbTimer) clearInterval(hbTimer);
      ws?.close();
      clearFallbackTimer();
    };
  }, [hydrated, state.restaurant.slug]);

  const commitState = useCallback(
    (
      updater: (prev: PersistedState) => PersistedState,
      options?: { clientOrderId?: string; includesMenuEdit?: boolean }
    ) => {
      lastLocalWriteAtRef.current = Date.now();
      setState((prev) => {
        const nextRaw = pruneStateForStorage(updater(prev));
        const isDemoTenant = isDemoRestaurant(nextRaw.restaurant);
        const next: PersistedState = isDemoTenant
          ? {
              ...nextRaw,
              restaurant: {
                ...nextRaw.restaurant,
                is_demo: true,
                isOpen: true,
              },
            }
          : nextRaw;
        try {
          // Sync across open tabs in the same browser session (including demo tabs)
          const channel = new BroadcastChannel(`${CHANNEL_NAME}_${next.restaurant.slug}`);
          channel.postMessage({ type: "STATE_SYNC", payload: next });
          channel.close();
          if (isDemoTenant) {
            sessionStorage.setItem(
              DEMO_SANDBOX_KEY,
              JSON.stringify({
                orders: next.orders,
                waiterCalls: next.waiterCalls,
                nextOrderNumber: next.nextOrderNumber,
                shift: next.shift,
              })
            );
          } else {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
          }
        } catch {
          // Ignore storage errors
        }
        // Never persist public demo ("nile-grill") changes to Supabase so each visitor gets a clean demo on refresh
        if (!isDemoTenant) {
          const queueOfflineSnapshot = () => {
            const count = enqueueOfflineMutation({
              slug: next.restaurant.slug,
              client_order_id: options?.clientOrderId,
              state: next,
              includesMenuEdit: options?.includesMenuEdit,
            });
            setPendingCount(count);
          };

          if (typeof navigator !== "undefined" && !navigator.onLine) {
            queueOfflineSnapshot();
          } else {
            const devId = getOrCreateDeviceSessionId();
            const curVer = Number(next.restaurant.sessionVersion) || 1;
            fetch("/api/tenant-sync", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-sofra-device-id": devId,
                "x-sofra-session-version": String(curVer),
                ...getTerminalAuthHeaders(next.restaurant.slug),
              },
              body: JSON.stringify({
                slug: next.restaurant.slug,
                state: next,
                client_order_id: options?.clientOrderId,
                expectedUpdatedAt: lastRemoteUpdatedRef.current || undefined,
                deviceSessionId: devId,
                clientSessionVersion: curVer,
              }),
            })
              .then(async (res) => {
                if (res.status === 409) {
                  setConflictNotice("تم تعديل الطلب من جهاز آخر — تم تحديث أحدث نسخة تلقائياً");
                  setTimeout(() => setConflictNotice(null), 5000);
                  void refreshRemoteNow();
                  return;
                }
                if (res.status === 401) {
                  const errJson = await res.json().catch(() => null);
                  if (errJson?.sessionRevoked) {
                    setSessionRevokedNotice("تم إنهاء جلسة هذا الجهاز من قِبل المدير — يرجى إعادة تسجيل الدخول.");
                    return;
                  }
                }
                if (!res.ok) queueOfflineSnapshot();
              })
              .catch(() => {
                queueOfflineSnapshot();
              });
          }
        }
        return next;
      });
    },
    []
  );

  const flushOfflineQueueOnce = useCallback(async (): Promise<"ok" | "backoff" | "idle"> => {
    if (typeof window === "undefined") return "idle";
    if (typeof navigator !== "undefined" && !navigator.onLine) return "idle";
    if (flushingQueueRef.current) return "idle";

    const queue = readOfflineQueue();
    setPendingCount(queue.length);
    if (queue.length === 0) return "idle";

    flushingQueueRef.current = true;
    try {
      let remaining = [...queue];
      for (const entry of queue) {
        if (typeof navigator !== "undefined" && !navigator.onLine) {
          break;
        }

        let payloadState = entry.state;
        // Never overwrite newer server menu edits from stale offline cache
        if (!entry.includesMenuEdit) {
          try {
            const checkRes = await fetch(
              `/api/tenant-sync?slug=${encodeURIComponent(entry.slug)}`,
              { cache: "no-store", headers: getTerminalAuthHeaders(entry.slug) }
            );
            if (checkRes.ok) {
              const remote = (await checkRes.json().catch(() => null)) as
                | { found?: boolean; state?: PersistedState }
                | null;
              if (remote?.found && remote?.state?.restaurant) {
                payloadState = mergeServerAndLocalState(remote.state, entry.state, true);
              }
            }
          } catch {
            // Proceed with local entry state if pre-check fails
          }
        }

        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getTerminalAuthHeaders(entry.slug),
          },
          body: JSON.stringify({
            slug: entry.slug,
            state: payloadState,
            client_order_id: entry.client_order_id,
          }),
        });

        if (res.status === 401 || res.status === 404) {
          return "backoff";
        }
        if (!res.ok) {
          return "idle";
        }

        remaining = remaining.filter((item) => item.id !== entry.id);
        const persisted = writeOfflineQueue(remaining);
        setPendingCount(persisted.length);
      }
      return "ok";
    } catch {
      return "idle";
    } finally {
      flushingQueueRef.current = false;
    }
  }, []);

  const syncNow = useCallback(async () => {
    await flushOfflineQueueOnce();
  }, [flushOfflineQueueOnce]);

  // Auto-flush queued offline mutations sequentially when internet connection returns
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(typeof navigator === "undefined" ? true : navigator.onLine !== false);
    setPendingCount(readOfflineQueue().length);

    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let backoffIdx = -1;
    let lastFlushAt = 0;
    const BASE_MS = 20000;
    const BACKOFF_MS = [30000, 60000, 120000];

    const canRun = () =>
      (typeof document === "undefined" || document.visibilityState === "visible") &&
      (typeof navigator === "undefined" || navigator.onLine !== false);

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = (delayMs = BASE_MS) => {
      clearTimer();
      if (disposed || stopped || !canRun()) return;
      timer = setTimeout(() => {
        void runFlush();
      }, delayMs);
    };

    const runFlush = async () => {
      if (disposed || stopped || !canRun()) {
        clearTimer();
        return;
      }
      const now = Date.now();
      if (now - lastFlushAt < 1500) {
        scheduleNext();
        return;
      }
      lastFlushAt = now;

      const status = await flushOfflineQueueOnce();
      if (status === "backoff") {
        backoffIdx += 1;
        if (backoffIdx >= BACKOFF_MS.length) {
          stopped = true;
          clearTimer();
          return;
        }
        scheduleNext(BACKOFF_MS[backoffIdx]);
        return;
      }
      if (status === "ok") {
        backoffIdx = -1;
      }
      scheduleNext();
    };

    const onResumeOrPause = () => {
      setIsOnline(typeof navigator === "undefined" ? true : navigator.onLine !== false);
      if (canRun()) {
        void runFlush();
      } else {
        clearTimer();
      }
    };

    const onOfflineEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ count?: number }>).detail;
      if (typeof detail?.count === "number") {
        setPendingCount(detail.count);
      } else {
        setPendingCount(readOfflineQueue().length);
      }
    };

    void runFlush();
    window.addEventListener("online", onResumeOrPause);
    window.addEventListener("offline", onResumeOrPause);
    window.addEventListener("sofra:offline-sync", onOfflineEvent);
    document.addEventListener("visibilitychange", onResumeOrPause);
    return () => {
      disposed = true;
      window.removeEventListener("online", onResumeOrPause);
      window.removeEventListener("offline", onResumeOrPause);
      window.removeEventListener("sofra:offline-sync", onOfflineEvent);
      document.removeEventListener("visibilitychange", onResumeOrPause);
      clearTimer();
    };
  }, [flushOfflineQueueOnce]);

  const updateRestaurant = useCallback(
    (patch: Partial<RestaurantConfig>) => {
      commitState((prev) => {
        const syncedDeliveryPaused =
          patch.deliveryPaused !== undefined
            ? patch.deliveryPaused
            : patch.delivery_paused !== undefined
            ? patch.delivery_paused
            : prev.restaurant.deliveryPaused;
        const prevHb = prev.restaurant.cashierHeartbeatAt || 0;
        const nextHb =
          typeof patch.cashierHeartbeatAt === "number" && patch.cashierHeartbeatAt > prevHb
            ? patch.cashierHeartbeatAt
            : prevHb > 0
            ? prevHb
            : undefined;
        return {
          ...prev,
          restaurant: {
            ...prev.restaurant,
            ...patch,
            ...(nextHb !== undefined ? { cashierHeartbeatAt: nextHb } : {}),
            deliveryPaused: syncedDeliveryPaused,
            delivery_paused: syncedDeliveryPaused,
          },
        };
      });
    },
    [commitState]
  );

  const addStaffAccount = useCallback(
    (staff: StaffAccount) => {
      commitState((prev) => ({
        ...prev,
        staffAccounts: [staff, ...(prev.staffAccounts || [])],
      }));
    },
    [commitState]
  );

  const updateStaffAccount = useCallback(
    (id: string, patch: Partial<StaffAccount>) => {
      commitState((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts || []).map((s) =>
          s.id === id ? { ...s, ...patch } : s
        ),
      }));
    },
    [commitState]
  );

  const deleteStaffAccount = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        staffAccounts: (prev.staffAccounts || []).filter((s) => s.id !== id),
      }));
    },
    [commitState]
  );

  const addMenuItem = useCallback(
    (item: MenuItem) => {
      commitState(
        (prev) => ({
          ...prev,
          menuItems: [item, ...prev.menuItems],
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const updateMenuItem = useCallback(
    (id: string, patch: Partial<MenuItem>) => {
      commitState(
        (prev) => ({
          ...prev,
          menuItems: prev.menuItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const deleteMenuItem = useCallback(
    (id: string) => {
      commitState(
        (prev) => ({
          ...prev,
          menuItems: prev.menuItems.filter((m) => m.id !== id),
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const addCategory = useCallback(
    (cat: MenuCategory) => {
      commitState(
        (prev) => ({
          ...prev,
          categories: [...prev.categories, cat],
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const toggleCategory = useCallback(
    (id: string) => {
      commitState(
        (prev) => ({
          ...prev,
          categories: prev.categories.map((c) =>
            c.id === id ? { ...c, active: c.active === false ? true : false } : c
          ),
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      commitState(
        (prev) => ({
          ...prev,
          categories: prev.categories.filter((c) => c.id !== id),
        }),
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const reorderCategories = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitState(
        (prev) => {
          if (
            fromIdx < 0 ||
            toIdx < 0 ||
            fromIdx >= prev.categories.length ||
            toIdx >= prev.categories.length ||
            fromIdx === toIdx
          ) {
            return prev;
          }
          const nextCats = [...prev.categories];
          const [moved] = nextCats.splice(fromIdx, 1);
          nextCats.splice(toIdx, 0, moved);
          return { ...prev, categories: nextCats };
        },
        { includesMenuEdit: true }
      );
    },
    [commitState]
  );

  const placeOrder = useCallback(
    (orderInput: Omit<Order, "id" | "orderNumber" | "createdAt">): Order => {
      const clientOrderId = orderInput.client_order_id || generateClientOrderId();
      let createdOrder!: Order;
      commitState(
        (prev) => {
          const nowTs = Date.now();
          const currentDayKey = getBusinessDayKey(
            nowTs,
            prev.restaurant.openTime,
            prev.restaurant.closeTime,
            prev.restaurant.businessDayCutoffHour
          );
          const lastOrder = prev.orders[0];
          const lastDayKey = lastOrder
            ? getBusinessDayKey(
                lastOrder.createdAt,
                prev.restaurant.openTime,
                prev.restaurant.closeTime,
                prev.restaurant.businessDayCutoffHour
              )
            : "";
          const nextNum = !lastOrder || lastDayKey !== currentDayKey ? 1 : prev.nextOrderNumber;

          // Auto-merge add-ons into the SINGLE active open dine-in order for this table
          if (orderInput.type === "dine-in" && orderInput.tableNumber) {
            const openTableOrders = prev.orders.filter(
              (o) =>
                o.type === "dine-in" &&
                o.tableNumber === orderInput.tableNumber &&
                o.status !== "completed" &&
                o.status !== "rejected"
            );
            if (openTableOrders.length > 0) {
              const sorted = [...openTableOrders].sort((a, b) => a.createdAt - b.createdAt);
              const root = sorted[0];
              const existingItems = root.items.map((it) => ({
                ...it,
                printedToKitchen: it.printedToKitchen ?? Boolean(root.printedAt),
              }));
              const addedItems: OrderItem[] = orderInput.items.map((it) => ({
                ...it,
                printedToKitchen: false,
                isDeltaAddOn: true,
                addedAt: nowTs,
              }));
              const mergedItems = [...existingItems, ...addedItems];
              const nextRound = (root.roundNumber || 1) + 1;
              const totals = calcOrderTotals(
                mergedItems,
                "dine-in",
                (root.discountAmount || 0) + (orderInput.discountAmount || 0),
                0,
                prev.restaurant
              );
              const existingNote = (root.generalNotes || "").trim();
              const addNote = (orderInput.generalNotes || "").trim();
              const mergedNote =
                existingNote && addNote
                  ? `${existingNote} | إضافة ${nextRound}: ${addNote}`
                  : existingNote || addNote || undefined;

              const mergedOrder: Order = {
                ...root,
                items: mergedItems,
                deltaItems: addedItems,
                roundNumber: nextRound,
                isAddOnRound: true,
                lastAddOnAt: nowTs,
                generalNotes: mergedNote,
                ...totals,
              };
              createdOrder = mergedOrder;
              return {
                ...prev,
                orders: prev.orders.map((o) => (o.id === root.id ? mergedOrder : o)),
              };
            }
          }

          const tableSessionId =
            orderInput.type === "dine-in" && orderInput.tableNumber
              ? orderInput.tableSessionId || `tbl-${orderInput.tableNumber}-${nowTs}`
              : orderInput.tableSessionId;
          const stampedItems: OrderItem[] = orderInput.items.map((it) => ({
            ...it,
            printedToKitchen: false,
            addedAt: it.addedAt ?? nowTs,
          }));

          createdOrder = {
            ...orderInput,
            items: stampedItems,
            id: `ord-${nowTs}`,
            client_order_id: clientOrderId,
            orderNumber: nextNum,
            createdAt: nowTs,
            ...(tableSessionId ? { tableSessionId } : {}),
            ...(orderInput.type === "dine-in" && orderInput.tableNumber
              ? { roundNumber: 1, isAddOnRound: false }
              : {}),
            ...(orderInput.status === "accepted" ? { acceptedAt: nowTs } : {}),
          };
          return {
            ...prev,
            orders: [createdOrder, ...prev.orders],
            nextOrderNumber: nextNum + 1,
          };
        },
        { clientOrderId }
      );
      return createdOrder;
    },
    [commitState]
  );

  const updateOrderStatus = useCallback(
    (
      orderId: string,
      status: OrderStatus,
      rejectionReason?: string,
      isComp?: boolean,
      cancelledByCustomer?: boolean
    ) => {
      const nowTs = Date.now();
      commitState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        let generatedPin: string | undefined;
        let targetSessionId: string | undefined;
        let nextTableSessions = prev.tableSessions ? { ...prev.tableSessions } : {};

        if (
          target &&
          target.type === "dine-in" &&
          target.tableNumber &&
          (status === "accepted" || status === "preparing")
        ) {
          const tblKey = String(target.tableNumber);
          const existingSession = nextTableSessions[tblKey];
          targetSessionId = target.tableSessionId || `tbl-${target.tableNumber}-${target.createdAt}`;
          if (existingSession?.status === "occupied" && existingSession.sessionPin) {
            generatedPin = existingSession.sessionPin;
          } else {
            const existingOrderWithPin = prev.orders.find(
              (o) =>
                o.type === "dine-in" &&
                o.tableNumber === target.tableNumber &&
                o.status !== "completed" &&
                o.status !== "rejected" &&
                Boolean(o.tableSessionPin)
            );
            generatedPin =
              existingOrderWithPin?.tableSessionPin ||
              target.tableSessionPin ||
              String(Math.floor(1000 + Math.random() * 9000));
            nextTableSessions[tblKey] = {
              tableNumber: target.tableNumber,
              tableSessionId: targetSessionId,
              sessionPin: generatedPin,
              status: "occupied",
              openedAt: target.createdAt,
              approvedAt: nowTs,
              rootOrderId: target.id,
            };
          }
        }

        return {
          ...prev,
          tableSessions: nextTableSessions,
          orders: prev.orders.map((o) => {
            if (o.id === orderId) {
              return {
                ...o,
                status,
                ...(status === "accepted" || status === "preparing"
                  ? { acceptedAt: o.acceptedAt ?? nowTs }
                  : {}),
                ...(generatedPin
                  ? { tableSessionPin: generatedPin, tableSessionId: targetSessionId || o.tableSessionId }
                  : {}),
                ...(status === "ready" ? { readyAt: o.readyAt ?? nowTs } : {}),
                ...(status === "completed" ? { completedAt: o.completedAt ?? nowTs } : {}),
                ...(status === "rejected" && rejectionReason ? { rejectionReason } : {}),
                ...(isComp
                  ? {
                      isComp: true,
                      hospitalityReason: rejectionReason || "ضيافة",
                      hospitalityBy: prev.shift?.cashierName || "الكاشير",
                      hospitalityAt: nowTs,
                    }
                  : {}),
                ...(cancelledByCustomer ? { cancelledByCustomer: true } : {}),
              };
            }
            if (
              generatedPin &&
              target?.tableNumber &&
              o.type === "dine-in" &&
              o.tableNumber === target.tableNumber &&
              o.status !== "completed" &&
              o.status !== "rejected" &&
              !o.tableSessionPin
            ) {
              return {
                ...o,
                tableSessionPin: generatedPin,
                tableSessionId: targetSessionId || o.tableSessionId,
              };
            }
            return o;
          }),
        };
      });
    },
    [commitState]
  );

  const appendTimelineEvent = useCallback(
    (event: Omit<ShiftTimelineEvent, "id" | "atIso"> & { id?: string; atIso?: string }) => {
      const entry: ShiftTimelineEvent = {
        ...event,
        id: event.id || `tl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        atIso: event.atIso || new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        shiftTimeline: [entry, ...(prev.shiftTimeline || [])].slice(0, 150),
      }));
    },
    [commitState]
  );

  const createCancellationRequest = useCallback(
    (req: Omit<CancellationRequest, "id" | "requestedAt" | "status">) => {
      const nowTs = Date.now();
      const created: CancellationRequest = {
        ...req,
        id: `creq-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
        requestedAt: nowTs,
        status: "pending",
      };
      commitState((prev) => ({
        ...prev,
        cancellationRequests: [created, ...(prev.cancellationRequests || [])].slice(0, 60),
        shiftTimeline: [
          {
            id: `tl-${nowTs}-req`,
            action: "cancel_request" as const,
            orderId: req.orderId,
            orderNumber: req.orderNumber,
            reason: req.reason,
            customerPhone: req.customerPhone,
            approvedBy: "cashier" as const,
            actorName: req.requestedBy,
            atIso: new Date(nowTs).toISOString(),
            needsReview: true,
          },
          ...(prev.shiftTimeline || []),
        ].slice(0, 150),
      }));
      return created;
    },
    [commitState]
  );

  const resolveCancellationRequest = useCallback(
    (requestId: string, decision: "approved" | "rejected", resolvedBy = "المدير") => {
      const nowTs = Date.now();
      commitState((prev) => {
        const target = (prev.cancellationRequests || []).find((r) => r.id === requestId);
        if (!target || target.status !== "pending") return prev;
        const nextRequests = (prev.cancellationRequests || []).map((r) =>
          r.id === requestId ? { ...r, status: decision, resolvedBy, resolvedAt: nowTs } : r
        );
        const nextOrders =
          decision === "approved"
            ? prev.orders.map((o) =>
                o.id === target.orderId
                  ? {
                      ...o,
                      status: "rejected" as const,
                      rejectionReason:
                        target.actionType === "comp"
                          ? `ضيافة (بموافقة ${resolvedBy}): ${target.reason}`
                          : `ملغي (بموافقة ${resolvedBy}): ${target.reason}`,
                      ...(target.actionType === "comp" ? { isComp: true } : {}),
                    }
                  : o
              )
            : prev.orders;
        const tlEntry: ShiftTimelineEvent = {
          id: `tl-${nowTs}-res`,
          action: decision === "approved" ? "cancel_approved" : "cancel_rejected",
          orderId: target.orderId,
          orderNumber: target.orderNumber,
          reason: target.reason,
          customerPhone: target.customerPhone,
          approvedBy: "manager_remote",
          actorName: resolvedBy,
          atIso: new Date(nowTs).toISOString(),
        };
        return {
          ...prev,
          cancellationRequests: nextRequests,
          orders: nextOrders,
          shiftTimeline: [tlEntry, ...(prev.shiftTimeline || [])].slice(0, 150),
        };
      });
    },
    [commitState]
  );

  const rateOrder = useCallback(
    (orderId: string, rating: number, feedbackText?: string) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, rating, feedbackText } : o)),
      }));
    },
    [commitState]
  );

  const markOrderPrinted = useCallback(
    (
      orderId: string,
      isDuplicate?: boolean,
      meta?: { actorName?: string; transport?: string; copyType?: "customer" | "kitchen" | "both" }
    ) => {
      const nowTs = Date.now();
      commitState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const wasPrinted = Boolean(target.printedAt || (target.printCount || 0) >= 1);
        const nextPrintCount = wasPrinted
          ? Math.max(2, (target.printCount || 1) + 1)
          : 1;
        const isForcedReprint = wasPrinted || Boolean(isDuplicate) || nextPrintCount >= 2;
        const copyType = meta?.copyType || "both";
        const nextKitchenCount =
          copyType === "customer"
            ? target.kitchenPrintCount || 0
            : (target.kitchenPrintCount || (wasPrinted ? 1 : 0)) + 1;
        const actor = meta?.actorName || prev.shift?.cashierName || "الكاشير";
        const transport = meta?.transport || "system";
        const historyEntry = {
          copyType,
          copyNumber: nextPrintCount,
          at: nowTs,
          actorName: actor,
          transport,
        };
        const nextOrders = prev.orders.map((o) => {
          if (o.id !== orderId) return o;
          return {
            ...o,
            items:
              copyType === "customer"
                ? o.items
                : o.items.map((it) => ({ ...it, printedToKitchen: true })),
            printedAt: o.printedAt ?? nowTs,
            printCount: nextPrintCount,
            kitchenPrintCount: nextKitchenCount,
            printHistory: [...(o.printHistory || []), historyEntry].slice(-25),
            ...(isForcedReprint ? { reprintCount: (o.reprintCount || 0) + 1 } : {}),
          };
        });
        const nextAuditLogs = isForcedReprint
          ? [
              {
                id: `aud-reprint-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
                action: "reprint" as const,
                orderId: target.id,
                orderNumber: target.orderNumber,
                tableNumber: target.tableNumber,
                detail: `*** إعادة طباعة — نسخة #${nextPrintCount} *** (${transport})`,
                reason: `إعادة طباعة بون — نسخة #${nextPrintCount}`,
                actorName: actor,
                approvedBy: "cashier" as const,
                at: nowTs,
              },
              ...(prev.auditLogs || []),
            ].slice(0, 200)
          : prev.auditLogs;
        return {
          ...prev,
          orders: nextOrders,
          auditLogs: nextAuditLogs,
        };
      });
    },
    [commitState]
  );

  const triggerWaiterCall = useCallback(
    (
      tableNumber: number,
      reason: WaiterCallReason,
      options?: {
        kind?: WaiterCallKind;
        paymentPreference?: PaymentMethod;
        tableSessionId?: string;
        addOnItems?: WaiterCallAddOnItem[];
        addOnTotal?: number;
        note?: string;
      }
    ) => {
      const inferredKind: WaiterCallKind =
        options?.kind ||
        (reason === "bill" || reason === "check_request"
          ? "check_request"
          : reason === "paid_addon"
          ? "paid_addon"
          : "service");

      commitState((prev) => {
        const openOrder = prev.orders.find(
          (o) =>
            o.type === "dine-in" &&
            o.tableNumber === tableNumber &&
            o.status !== "completed" &&
            o.status !== "rejected"
        );
        const sessionId =
          options?.tableSessionId ||
          openOrder?.tableSessionId ||
          (openOrder ? `tbl-${tableNumber}-${openOrder.createdAt}` : undefined);

        return {
          ...prev,
          waiterCalls: [
            {
              id: `wc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              tableNumber,
              reason,
              kind: inferredKind,
              paymentPreference: options?.paymentPreference,
              status: "pending",
              ...(sessionId ? { tableSessionId: sessionId } : {}),
              ...(options?.addOnItems ? { addOnItems: options.addOnItems } : {}),
              ...(options?.addOnTotal !== undefined ? { addOnTotal: options.addOnTotal } : {}),
              ...(options?.note ? { note: options.note } : {}),
              createdAt: Date.now(),
              resolved: false,
            },
            ...prev.waiterCalls,
          ],
        };
      });
    },
    [commitState]
  );

  const resolveWaiterCall = useCallback(
    (callId: string, status: "done" | "rejected" = "done") => {
      commitState((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) =>
          c.id === callId ? { ...c, resolved: true, status } : c
        ),
      }));
    },
    [commitState]
  );

  const approvePaidAddOnCall = useCallback(
    (callId: string): Order | null => {
      let createdOrder: Order | null = null;
      const clientOrderId = generateClientOrderId();
      commitState(
        (prev) => {
          const call = prev.waiterCalls.find((c) => c.id === callId);
          if (!call || !call.addOnItems || call.addOnItems.length === 0) return prev;

          const nowTs = Date.now();
          const currentDayKey = getBusinessDayKey(
            nowTs,
            prev.restaurant.openTime,
            prev.restaurant.closeTime,
            prev.restaurant.businessDayCutoffHour
          );
          const lastOrder = prev.orders[0];
          const lastDayKey = lastOrder
            ? getBusinessDayKey(
                lastOrder.createdAt,
                prev.restaurant.openTime,
                prev.restaurant.closeTime,
                prev.restaurant.businessDayCutoffHour
              )
            : "";
          const nextNum = !lastOrder || lastDayKey !== currentDayKey ? 1 : prev.nextOrderNumber;

          const openTableOrders = prev.orders.filter(
            (o) =>
              o.type === "dine-in" &&
              o.tableNumber === call.tableNumber &&
              o.status !== "completed" &&
              o.status !== "rejected"
          );
          const sorted = [...openTableOrders].sort((a, b) => a.createdAt - b.createdAt);
          const root = sorted[0];

          const newDeltaItems: OrderItem[] = call.addOnItems.map((it) => ({
            menuItemId: it.menuItemId,
            nameAr: it.nameAr,
            nameEn: it.nameEn,
            unitPrice: it.unitPrice,
            quantity: it.quantity,
            selectedAddons: [],
            printedToKitchen: false,
            isDeltaAddOn: true,
            addedAt: nowTs,
          }));

          // Auto-merge QR add-on into the active open table order bill
          if (root) {
            const existingItems = root.items.map((it) => ({
              ...it,
              printedToKitchen: it.printedToKitchen ?? Boolean(root.printedAt),
            }));
            const mergedItems = [...existingItems, ...newDeltaItems];
            const nextRound = (root.roundNumber || 1) + 1;
            const totals = calcOrderTotals(
              mergedItems,
              "dine-in",
              root.discountAmount || 0,
              0,
              prev.restaurant
            );
            const mergedOrder: Order = {
              ...root,
              items: mergedItems,
              deltaItems: newDeltaItems,
              roundNumber: nextRound,
              isAddOnRound: true,
              lastAddOnAt: nowTs,
              ...totals,
            };
            createdOrder = mergedOrder;
            return {
              ...prev,
              orders: prev.orders.map((o) => (o.id === root.id ? mergedOrder : o)),
              waiterCalls: prev.waiterCalls.map((c) =>
                c.id === callId
                  ? { ...c, resolved: true, status: "approved", approvedOrderId: root.id }
                  : c
              ),
            };
          }

          const subtotal = call.addOnItems.reduce(
            (sum, it) => sum + it.unitPrice * it.quantity,
            0
          );
          const vatEnabled = prev.restaurant.vatEnabled === true;
          const serviceEnabled = prev.restaurant.serviceEnabled ?? prev.restaurant.serviceRate > 0;
          const vatAmount = vatEnabled
            ? Math.round((subtotal * prev.restaurant.vatRate) / 100)
            : 0;
          const serviceAmount = serviceEnabled
            ? Math.round((subtotal * prev.restaurant.serviceRate) / 100)
            : 0;
          const total = subtotal + vatAmount + serviceAmount;

          const orderId = `ord-${nowTs}`;
          createdOrder = {
            id: orderId,
            client_order_id: clientOrderId,
            orderNumber: nextNum,
            createdAt: nowTs,
            acceptedAt: nowTs,
            type: "dine-in",
            tableNumber: call.tableNumber,
            tableSessionId:
              call.tableSessionId || `tbl-${call.tableNumber}-${nowTs}`,
            roundNumber: 1,
            isAddOnRound: false,
            status: "accepted",
            items: newDeltaItems,
            deltaItems: newDeltaItems,
            subtotal,
            discountAmount: 0,
            vatAmount,
            serviceAmount,
            deliveryFee: 0,
            total,
            paymentMethod: "cash",
            generalNotes: call.note || "إضافة سريعة من الطاولة",
            securityVerified: { geofencePassed: true, pinPassed: true },
          };

          return {
            ...prev,
            orders: [createdOrder, ...prev.orders],
            nextOrderNumber: nextNum + 1,
            waiterCalls: prev.waiterCalls.map((c) =>
              c.id === callId
                ? { ...c, resolved: true, status: "approved", approvedOrderId: orderId }
                : c
            ),
          };
        },
        { clientOrderId }
      );
      return createdOrder;
    },
    [commitState]
  );

  const settleTableSession = useCallback(
    (tableNumber: number, paymentMethod?: PaymentMethod) => {
      const nowTs = Date.now();
      commitState((prev) => {
        const nextTableSessions = { ...(prev.tableSessions || {}) };
        const tblKey = String(tableNumber);
        if (nextTableSessions[tblKey]) {
          nextTableSessions[tblKey] = {
            ...nextTableSessions[tblKey],
            status: "closed",
            closedAt: nowTs,
          };
        }
        return {
          ...prev,
          tableSessions: nextTableSessions,
          orders: prev.orders.map((o) =>
            o.type === "dine-in" &&
            o.tableNumber === tableNumber &&
            o.status !== "completed" &&
            o.status !== "rejected"
              ? {
                  ...o,
                  status: "completed",
                  completedAt: o.completedAt ?? nowTs,
                  ...(paymentMethod ? { paymentMethod } : {}),
                }
              : o
          ),
          waiterCalls: prev.waiterCalls.map((c) =>
            c.tableNumber === tableNumber && !c.resolved
              ? { ...c, resolved: true, status: "done" }
              : c
          ),
        };
      });
    },
    [commitState]
  );

  const editOrVoidOrderItem = useCallback(
    (
      orderId: string,
      itemIndex: number,
      newQuantity: number,
      options?: { reason?: string; approvedBy?: "cashier" | "manager_pin"; actorName?: string }
    ): { updatedOrder: Order | null; removed: boolean; requiredPin: boolean } => {
      let updatedOrder: Order | null = null;
      let removed = false;
      let requiredPin = false;
      const nowTs = Date.now();

      commitState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target || !target.items[itemIndex]) return prev;
        const item = target.items[itemIndex];
        const isPrinted = Boolean(item.printedToKitchen || target.printedAt);
        if (isPrinted && options?.approvedBy !== "manager_pin") {
          requiredPin = true;
          return prev;
        }
        const safeQty = Math.max(0, Math.floor(newQuantity));
        let nextItems: OrderItem[];
        if (safeQty === 0) {
          nextItems = target.items.filter((_, idx) => idx !== itemIndex);
          removed = true;
        } else {
          nextItems = target.items.map((it, idx) =>
            idx === itemIndex ? { ...it, quantity: safeQty } : it
          );
        }

        const actor = options?.actorName || prev.shift?.cashierName || "الكاشير";
        const reason = (options?.reason || "").trim() || (isPrinted ? "تعديل مدير" : "تعديل قبل الطباعة");
        const alertText = removed
          ? `تم إلغاء ${item.quantity}× ${item.nameAr} (${reason})`
          : `تم تعديل ${item.nameAr} من ${item.quantity}× إلى ${safeQty}× (${reason})`;

        const totals = calcOrderTotals(
          nextItems,
          target.type,
          target.discountAmount || 0,
          target.deliveryFee || 0,
          prev.restaurant
        );

        const nextOrder: Order = {
          ...target,
          items: nextItems,
          ...totals,
          ...(isPrinted ? { kitchenAlertNote: alertText, kitchenAlertAt: nowTs } : {}),
        };
        updatedOrder = nextOrder;

        const nextAudit: AuditLogRecord[] = isPrinted
          ? [
              {
                id: `aud-${nowTs}-${Math.random().toString(36).slice(2, 6)}`,
                action: removed ? ("item_void" as const) : ("item_edit" as const),
                orderId: target.id,
                orderNumber: target.orderNumber,
                tableNumber: target.tableNumber,
                itemName: item.nameAr,
                detail: alertText,
                reason,
                actorName: actor,
                approvedBy: "manager_pin" as const,
                at: nowTs,
              },
              ...(prev.auditLogs || []),
            ].slice(0, 200)
          : prev.auditLogs || [];

        const nextTimeline: ShiftTimelineEvent[] = isPrinted
          ? [
              {
                id: `tl-${nowTs}-itm`,
                action: removed ? ("item_void" as const) : ("item_edit" as const),
                orderId: target.id,
                orderNumber: target.orderNumber,
                reason: alertText,
                approvedBy: "manager_pin" as const,
                actorName: actor,
                atIso: new Date(nowTs).toISOString(),
                needsReview: true,
              },
              ...(prev.shiftTimeline || []),
            ].slice(0, 150)
          : prev.shiftTimeline || [];

        return {
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? nextOrder : o)),
          auditLogs: nextAudit,
          shiftTimeline: nextTimeline,
        };
      });

      return { updatedOrder, removed, requiredPin };
    },
    [commitState]
  );

  const mergeTableOrders = useCallback(
    (sourceTable: number, targetTable: number, actorName?: string): Order | null => {
      if (!sourceTable || !targetTable || sourceTable === targetTable) return null;
      let mergedResult: Order | null = null;
      const nowTs = Date.now();
      commitState((prev) => {
        const openSrc = prev.orders.filter(
          (o) =>
            o.type === "dine-in" &&
            o.tableNumber === sourceTable &&
            o.status !== "completed" &&
            o.status !== "rejected"
        );
        const openDst = prev.orders.filter(
          (o) =>
            o.type === "dine-in" &&
            o.tableNumber === targetTable &&
            o.status !== "completed" &&
            o.status !== "rejected"
        );
        if (openSrc.length === 0 || openDst.length === 0) return prev;
        const targetRoot = [...openDst].sort((a, b) => a.createdAt - b.createdAt)[0];
        const allOtherOrders = [...openSrc, ...openDst.filter((o) => o.id !== targetRoot.id)];
        const combinedItems: OrderItem[] = [
          ...targetRoot.items,
          ...allOtherOrders.flatMap((o) => o.items),
        ];
        const combinedDiscount =
          (targetRoot.discountAmount || 0) +
          allOtherOrders.reduce((s, o) => s + (o.discountAmount || 0), 0);
        const totals = calcOrderTotals(combinedItems, "dine-in", combinedDiscount, 0, prev.restaurant);
        const prevMerged = targetRoot.mergedFromTables || [targetTable];
        const nextMerged = Array.from(new Set([...prevMerged, sourceTable]));

        const mergedOrder: Order = {
          ...targetRoot,
          items: combinedItems,
          ...totals,
          isMergedBill: true,
          mergedFromTables: nextMerged,
          generalNotes: [
            targetRoot.generalNotes,
            `دمج مع طاولة #${sourceTable}`,
          ]
            .filter(Boolean)
            .join(" | "),
        };
        mergedResult = mergedOrder;
        const dropIds = new Set(allOtherOrders.map((o) => o.id));
        const actor = actorName || prev.shift?.cashierName || "الكاشير";
        const detail = `دمج طاولة #${sourceTable} في فاتورة طاولة #${targetTable} (أوردر #${targetRoot.orderNumber})`;

        const nextTableSessions = { ...(prev.tableSessions || {}) };
        if (nextTableSessions[String(sourceTable)]) {
          nextTableSessions[String(sourceTable)] = {
            ...nextTableSessions[String(sourceTable)],
            status: "closed",
            closedAt: nowTs,
          };
        }

        return {
          ...prev,
          tableSessions: nextTableSessions,
          orders: prev.orders
            .filter((o) => !dropIds.has(o.id))
            .map((o) => (o.id === targetRoot.id ? mergedOrder : o)),
          auditLogs: [
            {
              id: `aud-${nowTs}-mrg`,
              action: "table_merge" as const,
              orderId: targetRoot.id,
              orderNumber: targetRoot.orderNumber,
              tableNumber: targetTable,
              detail,
              reason: "دمج طاولات",
              actorName: actor,
              approvedBy: "cashier" as const,
              at: nowTs,
            },
            ...(prev.auditLogs || []),
          ].slice(0, 200),
          shiftTimeline: [
            {
              id: `tl-${nowTs}-mrg`,
              action: "table_merge" as const,
              orderId: targetRoot.id,
              orderNumber: targetRoot.orderNumber,
              reason: detail,
              approvedBy: "cashier" as const,
              actorName: actor,
              atIso: new Date(nowTs).toISOString(),
            },
            ...(prev.shiftTimeline || []),
          ].slice(0, 150),
        };
      });
      return mergedResult;
    },
    [commitState]
  );

  const applySplitBill = useCallback(
    (
      orderId: string,
      splitPayments: OrderSplitPayment[],
      splitGuests?: number,
      actorName?: string
    ): Order | null => {
      let updated: Order | null = null;
      const nowTs = Date.now();
      commitState((prev) => {
        const target = prev.orders.find((o) => o.id === orderId);
        if (!target) return prev;
        const primaryMethod =
          splitPayments.length > 0
            ? [...splitPayments].sort((a, b) => b.amount - a.amount)[0].method
            : target.paymentMethod;
        const nextOrder: Order = {
          ...target,
          paymentMethod: primaryMethod,
          splitPayments,
          ...(splitGuests && splitGuests > 1 ? { splitGuests } : {}),
        };
        updated = nextOrder;
        const actor = actorName || prev.shift?.cashierName || "الكاشير";
        const detail = `تقسيم فاتورة #${target.orderNumber}: ${splitPayments
          .map((p) => `${p.method === "cash" ? "كاش" : p.method === "card" ? "فيزا" : "إنستاباي"} ${p.amount} ج.م`)
          .join(" + ")}${splitGuests && splitGuests > 1 ? ` (${splitGuests} أفراد)` : ""}`;
        return {
          ...prev,
          orders: prev.orders.map((o) => (o.id === orderId ? nextOrder : o)),
          auditLogs: [
            {
              id: `aud-${nowTs}-spl`,
              action: "bill_split" as const,
              orderId: target.id,
              orderNumber: target.orderNumber,
              tableNumber: target.tableNumber,
              detail,
              reason: "تقسيم الفاتورة",
              actorName: actor,
              approvedBy: "cashier" as const,
              at: nowTs,
            },
            ...(prev.auditLogs || []),
          ].slice(0, 200),
          shiftTimeline: [
            {
              id: `tl-${nowTs}-spl`,
              action: "bill_split" as const,
              orderId: target.id,
              orderNumber: target.orderNumber,
              reason: detail,
              approvedBy: "cashier" as const,
              actorName: actor,
              atIso: new Date(nowTs).toISOString(),
            },
            ...(prev.shiftTimeline || []),
          ].slice(0, 150),
        };
      });
      return updated;
    },
    [commitState]
  );

  const startRoomTimer = useCallback(
    (roomId: string) => {
      const nowTs = Date.now();
      commitState((prev) => {
        const room = (prev.restaurant.hourlyRooms || []).find((r) => r.id === roomId);
        if (!room) return prev;
        const cur = prev.roomSessions?.[roomId];
        if (cur?.status === "running") return prev;
        return {
          ...prev,
          roomSessions: {
            ...(prev.roomSessions || {}),
            [roomId]: {
              roomId: room.id,
              roomNameAr: room.nameAr,
              hourlyRate: room.hourlyRate,
              status: "running",
              startedAt: nowTs,
              accumulatedMs: cur?.accumulatedMs || 0,
              linkedOrderId: cur?.linkedOrderId,
            },
          },
        };
      });
    },
    [commitState]
  );

  const pauseRoomTimer = useCallback(
    (roomId: string) => {
      const nowTs = Date.now();
      commitState((prev) => {
        const cur = prev.roomSessions?.[roomId];
        if (!cur || cur.status !== "running") return prev;
        const segmentMs = cur.startedAt ? Math.max(0, nowTs - cur.startedAt) : 0;
        return {
          ...prev,
          roomSessions: {
            ...(prev.roomSessions || {}),
            [roomId]: {
              ...cur,
              status: "paused",
              startedAt: undefined,
              pausedAt: nowTs,
              accumulatedMs: (cur.accumulatedMs || 0) + segmentMs,
            },
          },
        };
      });
    },
    [commitState]
  );

  const settleRoomSession = useCallback(
    (roomId: string, paymentMethod: PaymentMethod = "cash", actorName?: string): Order | null => {
      let settledOrder: Order | null = null;
      const nowTs = Date.now();
      commitState((prev) => {
        const room = (prev.restaurant.hourlyRooms || []).find((r) => r.id === roomId);
        const cur = prev.roomSessions?.[roomId];
        if (!room || !cur) return prev;
        const liveMs =
          cur.status === "running" && cur.startedAt ? Math.max(0, nowTs - cur.startedAt) : 0;
        const totalMs = (cur.accumulatedMs || 0) + liveMs;
        const elapsedMinutes = Math.max(1, Math.round(totalMs / 60000));
        const roomCharge = Math.round((elapsedMinutes / 60) * (room.hourlyRate || 0));

        const roomLineItem: OrderItem = {
          menuItemId: `room-charge-${room.id}`,
          nameAr: `أجرة الغرفة — ${room.nameAr} (${elapsedMinutes} د)`,
          nameEn: `Room Charge - ${room.nameEn || room.nameAr} (${elapsedMinutes} min)`,
          unitPrice: roomCharge,
          quantity: 1,
          selectedAddons: [],
          printedToKitchen: true,
          addedAt: nowTs,
        };

        const currentDayKey = getBusinessDayKey(
          nowTs,
          prev.restaurant.openTime,
          prev.restaurant.closeTime,
          prev.restaurant.businessDayCutoffHour
        );
        const lastOrder = prev.orders[0];
        const lastDayKey = lastOrder
          ? getBusinessDayKey(
              lastOrder.createdAt,
              prev.restaurant.openTime,
              prev.restaurant.closeTime,
              prev.restaurant.businessDayCutoffHour
            )
          : "";
        const nextNum = !lastOrder || lastDayKey !== currentDayKey ? 1 : prev.nextOrderNumber;

        const existingOrder = cur.linkedOrderId
          ? prev.orders.find((o) => o.id === cur.linkedOrderId)
          : undefined;
        const baseItems = existingOrder ? [...existingOrder.items, roomLineItem] : [roomLineItem];
        const totals = calcOrderTotals(
          baseItems,
          "dine-in",
          existingOrder?.discountAmount || 0,
          0,
          prev.restaurant
        );

        const nextOrder: Order = existingOrder
          ? {
              ...existingOrder,
              items: baseItems,
              ...totals,
              status: "completed",
              completedAt: nowTs,
              paymentMethod,
              roomId: room.id,
              roomName: room.nameAr,
              roomElapsedMinutes: elapsedMinutes,
              roomChargeAmount: roomCharge,
            }
          : {
              id: `ord-room-${nowTs}`,
              client_order_id: generateClientOrderId(),
              orderNumber: nextNum,
              createdAt: nowTs,
              acceptedAt: nowTs,
              completedAt: nowTs,
              type: "dine-in",
              status: "completed",
              items: baseItems,
              ...totals,
              deliveryFee: 0,
              paymentMethod,
              roomId: room.id,
              roomName: room.nameAr,
              roomElapsedMinutes: elapsedMinutes,
              roomChargeAmount: roomCharge,
              generalNotes: `تحصيل غرفة بالساعة: ${room.nameAr} (${elapsedMinutes} دقيقة × ${room.hourlyRate} ج.م/ساعة)`,
              securityVerified: { geofencePassed: true, pinPassed: true, otpPassed: true },
            };

        settledOrder = nextOrder;
        const nextRooms = { ...(prev.roomSessions || {}) };
        delete nextRooms[roomId];
        const actor = actorName || prev.shift?.cashierName || "الكاشير";
        const detail = `تحصيل ${room.nameAr}: ${elapsedMinutes} دقيقة — ${roomCharge} ج.م`;

        return {
          ...prev,
          roomSessions: nextRooms,
          orders: existingOrder
            ? prev.orders.map((o) => (o.id === existingOrder.id ? nextOrder : o))
            : [nextOrder, ...prev.orders],
          nextOrderNumber: existingOrder ? prev.nextOrderNumber : nextNum + 1,
          auditLogs: [
            {
              id: `aud-${nowTs}-rm`,
              action: "room_settle" as const,
              orderId: nextOrder.id,
              orderNumber: nextOrder.orderNumber,
              detail,
              reason: "تحصيل غرفة بالساعة",
              actorName: actor,
              approvedBy: "cashier" as const,
              at: nowTs,
            },
            ...(prev.auditLogs || []),
          ].slice(0, 200),
          shiftTimeline: [
            {
              id: `tl-${nowTs}-rm`,
              action: "room_settle" as const,
              orderId: nextOrder.id,
              orderNumber: nextOrder.orderNumber,
              reason: detail,
              approvedBy: "cashier" as const,
              actorName: actor,
              atIso: new Date(nowTs).toISOString(),
            },
            ...(prev.shiftTimeline || []),
          ].slice(0, 150),
        };
      });
      return settledOrder;
    },
    [commitState]
  );

  const toggleShift = useCallback(
    (
      openingCash = 1000,
      cashierName = "كريم حسن",
      forceOpen = false,
      handoverSummary?: ShiftHandoverRecord
    ) => {
      commitState((prev) => {
        const nextHistory = handoverSummary
          ? [handoverSummary, ...(prev.shift.shiftHistory || [])].slice(0, 30)
          : prev.shift.shiftHistory;
        const tlEntry: ShiftTimelineEvent | null = handoverSummary
          ? {
              id: `tl-shift-${Date.now()}`,
              action: "shift_closed",
              orderId: handoverSummary.id,
              reason: `إغلاق/تسليم وردية • المتوقع ${handoverSummary.expectedCash} ج.م • المعدود ${handoverSummary.countedCash} ج.م • الفرق ${handoverSummary.cashVariance >= 0 ? "+" : ""}${handoverSummary.cashVariance} ج.م${handoverSummary.varianceNote ? ` (${handoverSummary.varianceNote})` : ""}`,
              approvedBy: "cashier",
              actorName: handoverSummary.fromCashier || prev.shift.cashierName,
              atIso: new Date().toISOString(),
            }
          : null;
        return {
          ...prev,
          shiftTimeline: tlEntry
            ? [tlEntry, ...(prev.shiftTimeline || [])].slice(0, 150)
            : prev.shiftTimeline,
          shift:
            prev.shift.isOpen && !forceOpen
              ? {
                  ...prev.shift,
                  isOpen: false,
                  expenses: [],
                  printerFailCount: 0,
                  lastHandover: handoverSummary || prev.shift.lastHandover,
                  shiftHistory: nextHistory,
                }
              : {
                  id: `shift-${Date.now()}`,
                  isOpen: true,
                  openedAt: Date.now(),
                  cashierName,
                  openingCash: Math.max(0, Number(openingCash) || 0),
                  expenses: [],
                  printerFailCount: 0,
                  lastHandover: handoverSummary || prev.shift.lastHandover,
                  shiftHistory: nextHistory,
                },
        };
      });
    },
    [commitState]
  );

  const removeShiftExpenseWithAudit = useCallback(
    (expenseId: string, reason: string, authorizedBy: string) => {
      if (!reason.trim()) return false;
      let removed = false;
      commitState((prev) => {
        const target = (prev.shift.expenses || []).find((e) => e.id === expenseId);
        if (!target) return prev;
        removed = true;
        const nextExpenses = (prev.shift.expenses || []).filter((e) => e.id !== expenseId);
        const tlEntry: ShiftTimelineEvent = {
          id: `tl-exp-del-${Date.now()}`,
          action: "expense_deleted",
          orderId: target.id,
          reason: `حذف مصروف (${target.category}: ${target.amount} ج.م) — السبب: ${reason.trim()}`,
          approvedBy: "manager_pin",
          actorName: authorizedBy || "المدير",
          atIso: new Date().toISOString(),
          needsReview: true,
        };
        return {
          ...prev,
          shiftTimeline: [tlEntry, ...(prev.shiftTimeline || [])].slice(0, 150),
          shift: {
            ...prev.shift,
            expenses: nextExpenses,
          },
        };
      });
      return removed;
    },
    [commitState]
  );

  const addShiftExpense = useCallback(
    (expense: Omit<ShiftExpense, "id" | "createdAt"> & { id?: string; createdAt?: number }) => {
      const entry: ShiftExpense = {
        id: expense.id || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        shiftId: expense.shiftId || state.shift.id,
        category: expense.category,
        amount: Math.max(0, Number(expense.amount) || 0),
        note: expense.note?.trim() || undefined,
        cashierName: expense.cashierName || state.shift.cashierName || "كاشير",
        createdAt: expense.createdAt || Date.now(),
      };
      commitState((prev) => {
        const nextExpenses = [entry, ...(prev.shift.expenses || [])];
        if (typeof window !== "undefined" && isDemoRestaurant(prev.restaurant)) {
          try {
            sessionStorage.setItem("sofra_demo_expenses_v1", JSON.stringify(nextExpenses));
          } catch {
            // ignore
          }
        }
        return {
          ...prev,
          shift: {
            ...prev.shift,
            expenses: nextExpenses,
          },
        };
      });
      return entry;
    },
    [commitState, state.shift.id, state.shift.cashierName]
  );

  const recordPrinterFail = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      shift: {
        ...prev.shift,
        printerFailCount: (prev.shift.printerFailCount || 0) + 1,
      },
    }));
  }, [commitState]);

  const createNewRestaurant = useCallback(
    async (patch: {
      nameAr: string;
      slug: string;
      city: string;
      plan: PlanTier;
      ownerEmail?: string;
      ownerPhone?: string;
      ownerPassword?: string;
      referredByCode?: string;
    }): Promise<boolean> => {
      const createdState: PersistedState = {
        restaurant: {
          ...DEFAULT_RESTAURANT,
          nameAr: patch.nameAr,
          nameEn: patch.slug,
          slug: patch.slug,
          city: patch.city,
          plan: patch.plan,
          ownerEmail: patch.ownerEmail,
          ownerPhone: patch.ownerPhone,
          ownerPassword: patch.ownerPassword,
          referredByCode: patch.referredByCode,
          isOpen: true,
          subscriptionMonths: 1,
          subscriptionEndsAt: Date.now() + 30 * 86400000,
        },
        categories: [
          { id: "cat-main", nameAr: "الأطباق الرئيسية", nameEn: "Main Dishes", icon: "🍽️", active: true },
          { id: "cat-drinks", nameAr: "المشروبات", nameEn: "Drinks", icon: "🥤", active: true },
        ],
        menuItems: [
          {
            id: `item-${Date.now()}-1`,
            categoryId: "cat-main",
            nameAr: "وجبة مميزة (صنف تجريبي)",
            nameEn: "Signature Dish (Sample)",
            descAr: "صنف افتراضي يمكنك تعديله أو حذفه وإضافة أصناف مطعمك من لوحة التحكم.",
            descEn: "Sample dish — edit or replace with your own menu items.",
            price: 120,
            image: "",
            available: true,
            isPopular: true,
            addons: [],
          },
          {
            id: `item-${Date.now()}-2`,
            categoryId: "cat-drinks",
            nameAr: "مشروب طازج (صنف تجريبي)",
            nameEn: "Fresh Drink (Sample)",
            descAr: "مشروب افتراضي قابل للتعديل من إدارة المنيو.",
            descEn: "Sample drink — edit from Menu Management.",
            price: 35,
            image: "",
            available: true,
            addons: [],
          },
        ],
        orders: [],
        waiterCalls: [],
        shift: {
          isOpen: true,
          openedAt: Date.now(),
          cashierName: "المدير",
          openingCash: 0,
        },
        staffAccounts: DEFAULT_STAFF,
        nextOrderNumber: 1,
      };
      try {
        clearLastGuestMenu();
        localStorage.setItem("sofra_active_slug", patch.slug);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(createdState));
      } catch {
        // ignore
      }
      lastLocalWriteAtRef.current = Date.now();
      setState(createdState);

      try {
        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ slug: patch.slug, state: createdState }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok !== false) {
          setIsAuthenticated(true);
          return true;
        }
      } catch {
        // queue offline
      }
      const count = enqueueOfflineMutation({
        slug: patch.slug,
        state: createdState,
        includesMenuEdit: true,
      });
      setPendingCount(count);
      return false;
    },
    []
  );

  const refreshRemoteNow = useCallback(async () => {
    if (state.restaurant.slug === "nile-grill") return;
    try {
      const res = await fetch(
        `/api/tenant-sync?slug=${encodeURIComponent(state.restaurant.slug)}${getOwnerOrderKeyParam(state.restaurant.slug)}`,
        { cache: "no-store", headers: getTerminalAuthHeaders(state.restaurant.slug) }
      );
      const remote = await res.json();
      if (remote?.found && remote?.state?.restaurant) {
        lastRemoteUpdatedRef.current = remote.updatedAt || "";
        setState(remote.state);
      }
    } catch {
      // ignore
    }
  }, [state.restaurant.slug]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const clearClientSessionKeys = (prevSlug: string) => {
      clearLastGuestMenu();
      localStorage.removeItem("sofra_active_slug");
      localStorage.removeItem("sofra_active_tenant_slug");
      localStorage.removeItem("sofra_session_role");
      localStorage.removeItem("sofra_google_user_v1");
      localStorage.removeItem("sofra_google_access_token");
      localStorage.removeItem(STORAGE_KEY);
      sessionStorage.removeItem("sofra_must_change_password");
      sessionStorage.removeItem("sofra_welcome_intro");
      sessionStorage.removeItem(DEMO_SANDBOX_KEY);
      // Clear any guest cart / table keys
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          (k.startsWith("sofra_guest_cart_") ||
            k.startsWith("sofra_table_") ||
            k.startsWith("sofra_pin_session_"))
        ) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => localStorage.removeItem(k));
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.ready
          .then((reg) => reg.pushManager.getSubscription())
          .then((sub) => {
            if (sub) {
              if (prevSlug && prevSlug !== "nile-grill") {
                fetch("/api/push", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    action: "unsubscribe",
                    slug: prevSlug,
                    endpoint: sub.endpoint,
                  }),
                  keepalive: true,
                }).catch(() => {});
              }
              return sub.unsubscribe();
            }
            return undefined;
          })
          .catch(() => {});
      }
    };

    const onLogout = () => {
      try {
        const prevSlug = localStorage.getItem("sofra_active_slug") || "";
        clearClientSessionKeys(prevSlug);
        setIsAuthenticated(false);
        setState(initialPersistedState);
        fetch("/api/auth-restaurant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "logout" }),
          keepalive: true,
        }).catch(() => {});
        try {
          if (typeof BroadcastChannel !== "undefined") {
            const bc = new BroadcastChannel("sofra_auth_sync");
            bc.postMessage({ type: "sofra_logout" });
            bc.close();
          }
        } catch {
          // ignore
        }
      } catch {
        // ignore
      }
    };

    const onStorageSync = (e: StorageEvent) => {
      if (e.key === "sofra_active_slug" && !e.newValue) {
        setIsAuthenticated(false);
        setState(initialPersistedState);
      }
    };

    let bcListener: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bcListener = new BroadcastChannel("sofra_auth_sync");
        bcListener.onmessage = (ev) => {
          if (ev.data?.type === "sofra_logout") {
            setIsAuthenticated(false);
            setState(initialPersistedState);
          }
        };
      }
    } catch {
      // ignore
    }

    window.addEventListener("sofra:google-logout", onLogout);
    window.addEventListener("storage", onStorageSync);
    return () => {
      window.removeEventListener("sofra:google-logout", onLogout);
      window.removeEventListener("storage", onStorageSync);
      bcListener?.close();
    };
  }, []);

  const switchRestaurantState = useCallback((nextState: PersistedState) => {
    try {
      clearLastGuestMenu();
      localStorage.setItem("sofra_active_slug", nextState.restaurant.slug);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // ignore
    }
    setIsAuthenticated(true);
    setSessionRevokedNotice(null);
    lastLocalWriteAtRef.current = Date.now();
    setState(nextState);
  }, []);

  const sendCashierMessage = useCallback(
    async (payload: {
      title?: string;
      message: string;
      kind: "notice" | "approval_code";
      approvalCode?: string;
      expiresInMinutes?: number;
      targetScope: "current_branch" | "all_branches";
      senderName?: string;
    }) => {
      const expiresAt =
        payload.kind === "approval_code"
          ? Date.now() + (payload.expiresInMinutes || 10) * 60 * 1000
          : undefined;
      const code =
        payload.kind === "approval_code"
          ? payload.approvalCode || String(Math.floor(1000 + Math.random() * 9000))
          : undefined;

      if (isDemoRestaurant(state.restaurant)) {
        const msg: CashierDirectMessage = {
          id: `cmsg-${Date.now()}`,
          title: payload.title || (payload.kind === "approval_code" ? "كود موافقة (ديمو)" : "رسالة من الإدارة"),
          message: payload.message,
          kind: payload.kind,
          approvalCode: code,
          expiresAt,
          targetScope: payload.targetScope,
          targetBranchSlugs: [state.restaurant.slug],
          senderName: payload.senderName || state.restaurant.nameAr,
          createdAt: Date.now(),
        };
        commitState((prev) => ({
          ...prev,
          cashierMessages: [msg, ...(prev.cashierMessages || [])].slice(0, 40),
        }));
        return true;
      }

      try {
        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getTerminalAuthHeaders(state.restaurant.slug),
          },
          body: JSON.stringify({
            slug: state.restaurant.slug,
            action: "send_cashier_message",
            messagePayload: {
              ...payload,
              approvalCode: code,
              expiresAt,
            },
          }),
        });
        if (res.ok) {
          await refreshRemoteNow();
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [commitState, refreshRemoteNow, state.restaurant]
  );

  const ackCashierMessage = useCallback(
    async (messageId: string, ackType: "delivered" | "read", readBy?: string) => {
      const now = Date.now();
      commitState((prev) => ({
        ...prev,
        cashierMessages: (prev.cashierMessages || []).map((m) => {
          if (m.id !== messageId) return m;
          if (ackType === "read") {
            return { ...m, deliveredAt: m.deliveredAt || now, readAt: m.readAt || now, readBy: readBy || "كاشير" };
          }
          return { ...m, deliveredAt: m.deliveredAt || now };
        }),
      }));
      if (isDemoRestaurant(state.restaurant)) return;
      await fetch("/api/tenant-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getTerminalAuthHeaders(state.restaurant.slug),
        },
        body: JSON.stringify({
          slug: state.restaurant.slug,
          action: "ack_cashier_message",
          messageId,
          ackType,
          readBy,
        }),
      }).catch(() => {});
    },
    [commitState, state.restaurant]
  );

  const registerCurrentDeviceSession = useCallback(
    async (role: "owner" | "cashier" | "kitchen" | "queue", deviceLabel?: string) => {
      if (isDemoRestaurant(state.restaurant) || isUrlDemoMode()) return;
      const devId = getOrCreateDeviceSessionId();
      const label =
        deviceLabel ||
        (typeof navigator !== "undefined"
          ? /Mobi|Android|iPhone/i.test(navigator.userAgent)
            ? `موبايل (${role})`
            : `كمبيوتر (${role})`
          : `جهاز (${role})`);
      const curVer = Number(state.restaurant.sessionVersion) || 1;
      try {
        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getTerminalAuthHeaders(state.restaurant.slug),
          },
          body: JSON.stringify({
            slug: state.restaurant.slug,
            action: "register_session",
            deviceSessionId: devId,
            deviceLabel: label,
            deviceRole: role,
            clientSessionVersion: curVer,
          }),
        });
        if (res.status === 401) {
          const data = await res.json().catch(() => null);
          if (data?.sessionRevoked) {
            setSessionRevokedNotice("تم إنهاء جلسة هذا الجهاز من قِبل المدير — يرجى إعادة تسجيل الدخول.");
          }
        }
      } catch {
        // ignore
      }
    },
    [state.restaurant]
  );

  const revokeDeviceSession = useCallback(
    async (params: {
      sessionId?: string;
      revokeAll?: boolean;
      deleteSessionId?: string;
      deleteAllRevoked?: boolean;
    }) => {
      if (isDemoRestaurant(state.restaurant)) return true;
      try {
        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...getTerminalAuthHeaders(state.restaurant.slug),
          },
          body: JSON.stringify({
            slug: state.restaurant.slug,
            action: "revoke_session",
            revokeSessionId: params.sessionId,
            revokeAll: params.revokeAll,
            deleteSessionId: params.deleteSessionId,
            deleteAllRevoked: params.deleteAllRevoked,
          }),
        });
        if (res.ok) {
          await refreshRemoteNow();
          return true;
        }
        return false;
      } catch {
        return false;
      }
    },
    [refreshRemoteNow, state.restaurant]
  );

  const resetDemoData = useCallback(() => {
    if (!isDemoRestaurant(state.restaurant)) return;
    try {
      sessionStorage.removeItem(DEMO_SANDBOX_KEY);
    } catch {
      // ignore
    }
    const freshDemo: PersistedState = {
      ...initialPersistedState,
      restaurant: {
        ...DEFAULT_RESTAURANT,
        is_demo: true,
        isOpen: true,
      },
      shift: {
        ...initialPersistedState.shift,
        isOpen: true,
      },
      orders: buildFreshDemoOrders(),
      waiterCalls: [],
      nextOrderNumber: 108,
    };
    commitState(() => freshDemo);
  }, [commitState, state.restaurant]);

  return (
    <SofraContext.Provider
      value={{
        ...state,
        updateRestaurant,
        createNewRestaurant,
        refreshRemoteNow,
        switchRestaurantState,
        addStaffAccount,
        updateStaffAccount,
        deleteStaffAccount,
        addMenuItem,
        updateMenuItem,
        deleteMenuItem,
        addCategory,
        toggleCategory,
        deleteCategory,
        reorderCategories,
        placeOrder,
        updateOrderStatus,
        appendTimelineEvent,
        createCancellationRequest,
        resolveCancellationRequest,
        rateOrder,
        markOrderPrinted,
        triggerWaiterCall,
        resolveWaiterCall,
        approvePaidAddOnCall,
        settleTableSession,
        editOrVoidOrderItem,
        mergeTableOrders,
        applySplitBill,
        startRoomTimer,
        pauseRoomTimer,
        settleRoomSession,
        toggleShift,
        addShiftExpense,
        removeShiftExpenseWithAudit,
        recordPrinterFail,
        resetDemoData,
        isOnline,
        pendingCount,
        syncNow,
        hydrated,
        remoteSynced,
        isAuthenticated,
        conflictNotice,
        clearConflictNotice,
        sessionRevokedNotice,
        sendCashierMessage,
        ackCashierMessage,
        registerCurrentDeviceSession,
        revokeDeviceSession,
      }}
    >
      {children}
    </SofraContext.Provider>
  );
}

export function useSofra() {
  const ctx = useContext(SofraContext);
  if (!ctx) throw new Error("useSofra must be used within SofraProvider");
  return ctx;
}

export function useOfflineSync() {
  const { isOnline, pendingCount, syncNow } = useSofra();
  return { isOnline, pendingCount, syncNow };
}
