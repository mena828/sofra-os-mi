"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  MenuCategory,
  MenuItem,
  Order,
  OrderStatus,
  PlanTier,
  RestaurantConfig,
  ShiftState,
  StaffAccount,
  WaiterCall,
} from "./types";
import {
  buildFreshDemoOrders,
  DEFAULT_CATEGORIES,
  DEFAULT_MENU_ITEMS,
  DEFAULT_RESTAURANT,
  DEFAULT_STAFF,
  INITIAL_ORDERS,
} from "./seed";

const STORAGE_KEY = "sofra_os_state_v1";
const CHANNEL_NAME = "sofra_os_realtime_sync";

interface PersistedState {
  restaurant: RestaurantConfig;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  orders: Order[];
  waiterCalls: WaiterCall[];
  shift: ShiftState;
  staffAccounts: StaffAccount[];
  nextOrderNumber: number;
}

interface SofraContextValue extends PersistedState {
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
  updateOrderStatus: (orderId: string, status: OrderStatus) => void;
  rateOrder: (orderId: string, rating: number, feedbackText?: string) => void;
  markOrderPrinted: (orderId: string) => void;
  triggerWaiterCall: (tableNumber: number, reason: WaiterCall["reason"]) => void;
  resolveWaiterCall: (callId: string) => void;
  toggleShift: (openingCash?: number, cashierName?: string, forceOpen?: boolean) => void;
  resetDemoData: () => void;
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
};

const SofraContext = createContext<SofraContextValue | null>(null);

function getBusinessDayKey(ts: number, openTime = "10:00", closeTime = "02:00"): string {
  const [oh, om] = openTime.split(":").map(Number);
  const [ch, cm] = closeTime.split(":").map(Number);
  const openMins = (Number.isNaN(oh) ? 10 : oh) * 60 + (Number.isNaN(om) ? 0 : om);
  const closeMins = (Number.isNaN(ch) ? 2 : ch) * 60 + (Number.isNaN(cm) ? 0 : cm);
  const d = new Date(ts);
  const curMins = d.getHours() * 60 + d.getMinutes();
  // When closing time passes midnight (e.g. 10:00 -> 02:00), hours before openTime belong to yesterday's business day
  const effectiveDate = closeMins < openMins && curMins < openMins ? new Date(ts - 86400000) : d;
  return `${effectiveDate.getFullYear()}-${String(effectiveDate.getMonth() + 1).padStart(2, "0")}-${String(
    effectiveDate.getDate()
  ).padStart(2, "0")}`;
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

export function SofraProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PersistedState>(initialPersistedState);
  const [hydrated, setHydrated] = useState(false);
  const lastRemoteUpdatedRef = React.useRef<string>("");
  const lastLocalWriteAtRef = React.useRef<number>(0);

  // Load initial state from ?tenant=<slug> (Admin Impersonation) or localStorage + Supabase Cloud
  useEffect(() => {
    const tenantParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("tenant")?.trim().toLowerCase() || ""
        : "";
    const pathSlugMatch =
      typeof window !== "undefined" ? window.location.pathname.match(/^\/m\/([^/]+)/) : null;
    const urlMenuSlug = pathSlugMatch ? decodeURIComponent(pathSlugMatch[1]).trim().toLowerCase() : "";
    const explicitUrlSlug = tenantParam || urlMenuSlug;
    let activeSlug = explicitUrlSlug || DEFAULT_RESTAURANT.slug;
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
          if (!explicitUrlSlug) {
            activeSlug = hydratedRestaurant.slug;
            setState(localParsed);
          } else if (explicitUrlSlug === hydratedRestaurant.slug) {
            setState(localParsed);
          }
        }
      }
    } catch {
      // Fallback to initial state
    }

    if (activeSlug === DEFAULT_RESTAURANT.slug) {
      setState({
        ...initialPersistedState,
        orders: buildFreshDemoOrders(),
        nextOrderNumber: 108,
      });
    }
    setHydrated(true);

    if (activeSlug === DEFAULT_RESTAURANT.slug) {
      return;
    }

    fetch(`/api/tenant-sync?slug=${encodeURIComponent(activeSlug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((remote) => {
        if (remote?.found && remote?.state?.restaurant) {
          lastRemoteUpdatedRef.current = remote.updatedAt || "";
          setState(remote.state);
          try {
            if (remote.state.restaurant.slug !== "nile-grill" && !urlMenuSlug) {
              localStorage.setItem("sofra_active_slug", remote.state.restaurant.slug);
              localStorage.setItem(STORAGE_KEY, JSON.stringify(remote.state));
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
      .catch(() => {});
  }, []);

  // BroadcastChannel + storage event + Supabase Cloud Realtime Sync
  useEffect(() => {
    if (!hydrated) return;
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channel.onmessage = (event) => {
        if (event.data && event.data.type === "STATE_SYNC") {
          setState(event.data.payload);
        }
      };
    } catch {
      // BroadcastChannel unsupported fallback
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          setState(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("storage", onStorage);

    // 1. True Supabase Realtime WebSocket push (<100ms, ~95% less bandwidth)
    let ws: WebSocket | null = null;
    let hbTimer: ReturnType<typeof setInterval> | null = null;
    let wsConnected = false;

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
          wsConnected = true;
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
            if (ws?.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ topic: "phoenix", event: "heartbeat", payload: {}, ref: "hb" }));
            }
          }, 25000);
        };
        ws.onmessage = (msg) => {
          try {
            if (Date.now() - lastLocalWriteAtRef.current < 2000) return;
            const parsed = JSON.parse(msg.data);
            const record = parsed?.payload?.data?.record as
              | { is_open?: boolean; delivery_paused?: boolean; updated_at?: string }
              | undefined;
            if (record && typeof record.is_open === "boolean") {
              setState((prev) => ({
                ...prev,
                restaurant: {
                  ...prev.restaurant,
                  isOpen: record.is_open!,
                  deliveryPaused: Boolean(record.delivery_paused),
                },
              }));
              syncOnce();
            }
          } catch {
            // ignore non-record frames
          }
        };
        ws.onclose = () => {
          wsConnected = false;
        };
      } catch {
        wsConnected = false;
      }
    }

    // 2. Low-bandwidth fallback check (only when tab is visible, sends ?since= so unchanged = 17 bytes)
    const syncOnce = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (Date.now() - lastLocalWriteAtRef.current < 2500) return;
      try {
        const sinceParam = lastRemoteUpdatedRef.current
          ? `&since=${encodeURIComponent(lastRemoteUpdatedRef.current)}`
          : "";
        const res = await fetch(
          `/api/tenant-sync?slug=${encodeURIComponent(state.restaurant.slug)}${sinceParam}`,
          { cache: "no-store" }
        );
        const remote = await res.json();
        if (
          remote?.found &&
          remote?.changed !== false &&
          remote?.state?.restaurant &&
          remote.updatedAt &&
          remote.updatedAt !== lastRemoteUpdatedRef.current
        ) {
          lastRemoteUpdatedRef.current = remote.updatedAt;
          setState(remote.state);
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(remote.state));
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore network hiccup
      }
    };

    const cloudPoll = setInterval(() => {
      // Fast 1.5s visible-tab delta sync (?since= returns 17 bytes when unchanged)
      syncOnce();
    }, 1500);

    const safetyPoll = setInterval(syncOnce, 15000);

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        syncOnce();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("storage", onStorage);
      document.removeEventListener("visibilitychange", onVisibility);
      channel?.close();
      if (hbTimer) clearInterval(hbTimer);
      ws?.close();
      clearInterval(cloudPoll);
      clearInterval(safetyPoll);
    };
  }, [hydrated, state.restaurant.slug]);

  const commitState = useCallback((updater: (prev: PersistedState) => PersistedState) => {
    lastLocalWriteAtRef.current = Date.now();
    setState((prev) => {
      const next = pruneStateForStorage(updater(prev));
      const isDemoTenant = next.restaurant.slug === "nile-grill";
      try {
        // Sync across open tabs in the same browser session
        const channel = new BroadcastChannel(CHANNEL_NAME);
        channel.postMessage({ type: "STATE_SYNC", payload: next });
        channel.close();
        if (!isDemoTenant) {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        // Ignore storage errors
      }
      // Never persist public demo ("nile-grill") changes to Supabase so each visitor gets a clean demo on refresh
      if (!isDemoTenant) {
        const queueOfflineSnapshot = () => {
          try {
            localStorage.setItem(
              "sofra_offline_sync_queue",
              JSON.stringify({ slug: next.restaurant.slug, state: next, queuedAt: Date.now() })
            );
            window.dispatchEvent(new CustomEvent("sofra:offline-sync", { detail: { pending: true } }));
          } catch {
            // ignore storage errors
          }
        };

        if (typeof navigator !== "undefined" && !navigator.onLine) {
          queueOfflineSnapshot();
        } else {
          fetch("/api/tenant-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ slug: next.restaurant.slug, state: next }),
          })
            .then((res) => {
              if (!res.ok) queueOfflineSnapshot();
            })
            .catch(() => {
              queueOfflineSnapshot();
            });
        }
      }
      return next;
    });
  }, []);

  // Auto-flush queued offline mutations when internet connection returns
  useEffect(() => {
    if (typeof window === "undefined") return;
    const flushOfflineQueue = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        const raw = localStorage.getItem("sofra_offline_sync_queue");
        if (!raw) return;
        const queued = JSON.parse(raw) as { slug?: string; state?: unknown };
        if (!queued?.slug || !queued?.state || queued.slug === "nile-grill") {
          localStorage.removeItem("sofra_offline_sync_queue");
          return;
        }
        const res = await fetch("/api/tenant-sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: queued.slug, state: queued.state }),
        });
        if (res.ok) {
          localStorage.removeItem("sofra_offline_sync_queue");
          window.dispatchEvent(new CustomEvent("sofra:offline-sync", { detail: { pending: false } }));
        }
      } catch {
        // retry on next online event / interval
      }
    };

    flushOfflineQueue();
    window.addEventListener("online", flushOfflineQueue);
    const timer = window.setInterval(flushOfflineQueue, 12000);
    return () => {
      window.removeEventListener("online", flushOfflineQueue);
      window.clearInterval(timer);
    };
  }, []);

  const updateRestaurant = useCallback(
    (patch: Partial<RestaurantConfig>) => {
      commitState((prev) => ({
        ...prev,
        restaurant: { ...prev.restaurant, ...patch },
      }));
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
      commitState((prev) => ({
        ...prev,
        menuItems: [item, ...prev.menuItems],
      }));
    },
    [commitState]
  );

  const updateMenuItem = useCallback(
    (id: string, patch: Partial<MenuItem>) => {
      commitState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }));
    },
    [commitState]
  );

  const deleteMenuItem = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        menuItems: prev.menuItems.filter((m) => m.id !== id),
      }));
    },
    [commitState]
  );

  const addCategory = useCallback(
    (cat: MenuCategory) => {
      commitState((prev) => ({
        ...prev,
        categories: [...prev.categories, cat],
      }));
    },
    [commitState]
  );

  const toggleCategory = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        categories: prev.categories.map((c) =>
          c.id === id ? { ...c, active: c.active === false ? true : false } : c
        ),
      }));
    },
    [commitState]
  );

  const deleteCategory = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        categories: prev.categories.filter((c) => c.id !== id),
      }));
    },
    [commitState]
  );

  const reorderCategories = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitState((prev) => {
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
      });
    },
    [commitState]
  );

  const placeOrder = useCallback(
    (orderInput: Omit<Order, "id" | "orderNumber" | "createdAt">): Order => {
      let createdOrder!: Order;
      commitState((prev) => {
        const nowTs = Date.now();
        const currentDayKey = getBusinessDayKey(
          nowTs,
          prev.restaurant.openTime,
          prev.restaurant.closeTime
        );
        const lastOrder = prev.orders[0];
        const lastDayKey = lastOrder
          ? getBusinessDayKey(
              lastOrder.createdAt,
              prev.restaurant.openTime,
              prev.restaurant.closeTime
            )
          : "";
        const nextNum = !lastOrder || lastDayKey !== currentDayKey ? 1 : prev.nextOrderNumber;

        createdOrder = {
          ...orderInput,
          id: `ord-${nowTs}`,
          orderNumber: nextNum,
          createdAt: nowTs,
        };
        return {
          ...prev,
          orders: [createdOrder, ...prev.orders],
          nextOrderNumber: nextNum + 1,
        };
      });
      return createdOrder;
    },
    [commitState]
  );

  const updateOrderStatus = useCallback(
    (orderId: string, status: OrderStatus) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, status } : o)),
      }));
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
    (orderId: string) => {
      commitState((prev) => ({
        ...prev,
        orders: prev.orders.map((o) => (o.id === orderId ? { ...o, printedAt: Date.now() } : o)),
      }));
    },
    [commitState]
  );

  const triggerWaiterCall = useCallback(
    (tableNumber: number, reason: WaiterCall["reason"]) => {
      commitState((prev) => ({
        ...prev,
        waiterCalls: [
          {
            id: `wc-${Date.now()}`,
            tableNumber,
            reason,
            createdAt: Date.now(),
            resolved: false,
          },
          ...prev.waiterCalls,
        ],
      }));
    },
    [commitState]
  );

  const resolveWaiterCall = useCallback(
    (callId: string) => {
      commitState((prev) => ({
        ...prev,
        waiterCalls: prev.waiterCalls.map((c) => (c.id === callId ? { ...c, resolved: true } : c)),
      }));
    },
    [commitState]
  );

  const toggleShift = useCallback(
    (openingCash = 1000, cashierName = "كريم حسن", forceOpen = false) => {
      commitState((prev) => ({
        ...prev,
        shift:
          prev.shift.isOpen && !forceOpen
            ? { ...prev.shift, isOpen: false }
            : { isOpen: true, openedAt: Date.now(), cashierName, openingCash },
      }));
    },
    [commitState]
  );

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
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ slug: patch.slug, state: createdState }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data?.ok !== false) {
          return true;
        }
      } catch {
        // queue offline
      }
      try {
        localStorage.setItem(
          "sofra_offline_sync_queue",
          JSON.stringify({ slug: patch.slug, state: createdState, queuedAt: Date.now() })
        );
      } catch {
        // ignore
      }
      return false;
    },
    []
  );

  const refreshRemoteNow = useCallback(async () => {
    if (state.restaurant.slug === "nile-grill") return;
    try {
      const res = await fetch(
        `/api/tenant-sync?slug=${encodeURIComponent(state.restaurant.slug)}`,
        { cache: "no-store" }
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

  const switchRestaurantState = useCallback((nextState: PersistedState) => {
    try {
      localStorage.setItem("sofra_active_slug", nextState.restaurant.slug);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(nextState));
    } catch {
      // ignore
    }
    lastLocalWriteAtRef.current = Date.now();
    setState(nextState);
  }, []);

  const resetDemoData = useCallback(() => {
    const freshDemo: PersistedState = {
      ...initialPersistedState,
      orders: buildFreshDemoOrders(),
      nextOrderNumber: 108,
    };
    commitState(() => freshDemo);
  }, [commitState]);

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
        rateOrder,
        markOrderPrinted,
        triggerWaiterCall,
        resolveWaiterCall,
        toggleShift,
        resetDemoData,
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
