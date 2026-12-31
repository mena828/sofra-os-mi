"use client";

import React, { Suspense, useState, useMemo } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { useSofra } from "@/lib/store";

const DeliveryMapPicker = dynamic(() => import("@/components/DeliveryMapPicker"), {
  ssr: false,
  loading: () => (
    <div className="h-[190px] w-full rounded-xl border border-emerald-500/20 bg-zinc-900/70 flex items-center justify-center text-xs text-zinc-400">
      جاري تحميل الخريطة...
    </div>
  ),
});
import {
  isOwnerOrAdminSessionActive,
  LastGuestMenuEntry,
  readLastGuestMenu,
  saveLastGuestMenu,
} from "@/lib/guestMenuGuard";
import { SofraAiWidget } from "@/components/SofraAiWidget";
import { LivePulseDot } from "@/components/LivePulseDot";
import { VersionBadge } from "@/components/VersionBadge";
import { AddonOption, MenuItem, Order, OrderItem, OrderType, PaymentMethod, validateGoogleMapsUrl, WaiterCallReason } from "@/lib/types";
import {
  FirebaseConfirmationResult,
  isFirebaseOtpConfigured,
  sendFirebasePhoneOtp,
} from "@/lib/firebaseOtp";
import {
  Search,
  ShoppingBag,
  Bell,
  Sparkles,
  Plus,
  Minus,
  X,
  MapPin,
  ShieldCheck,
  CheckCircle2,
  Star,
  Globe,
  Utensils,
  Bike,
  Clock,
  Receipt,
  AlertTriangle,
  ArrowRight,
  Copy,
  Check,
  Navigation,
  MessageCircle,
  Phone,
} from "lucide-react";

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function isWithinWorkingHours(openTime: string, closeTime: string): boolean {
  const [oh, om] = openTime.split(":").map(Number);
  const [ch, cm] = closeTime.split(":").map(Number);
  if (Number.isNaN(oh) || Number.isNaN(ch)) return true;
  const now = new Date();
  const curMins = now.getHours() * 60 + now.getMinutes();
  const openMins = oh * 60 + (om || 0);
  const closeMins = ch * 60 + (cm || 0);
  if (closeMins >= openMins) {
    return curMins >= openMins && curMins <= closeMins;
  }
  // Overnight wraparound (e.g., 10:00 -> 02:00)
  return curMins >= openMins || curMins <= closeMins;
}

interface CartLine {
  key: string;
  item: MenuItem;
  quantity: number;
  selectedAddons: AddonOption[];
  notes: string;
}

export default function CustomerMenuPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090B] text-zinc-400 flex items-center justify-center">جاري تحميل المنيو...</div>}>
      <CustomerMenuPage />
    </Suspense>
  );
}

function CustomerMenuPage() {
  const searchParams = useSearchParams();
  const tableParam = Number(searchParams.get("table")) || 4;
  const hasExplicitTableQr = Boolean(searchParams.get("table"));
  const modeParam = searchParams.get("mode");

  const {
    restaurant,
    categories,
    menuItems,
    orders,
    tableSessions,
    shift,
    placeOrder,
    updateOrderStatus,
    appendTimelineEvent,
    triggerWaiterCall,
    rateOrder,
    refreshRemoteNow,
    resetDemoData,
    hydrated,
    remoteSynced,
  } = useSofra();

  const isDemoMode = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const isStatusReady = hydrated && (isDemoMode || remoteSynced);
  const isDeliveryPaused = Boolean(restaurant.deliveryPaused ?? restaurant.delivery_paused);

  const [lang, setLang] = useState<"ar" | "en">("ar");
  const isAr = lang === "ar";
  const [confirmCustomerCancel, setConfirmCustomerCancel] = useState(false);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [orderType, setOrderType] = useState<OrderType>(
    modeParam === "delivery" ? "delivery" : "dine-in"
  );
  const [tableNumber, setTableNumber] = useState<number>(tableParam);

  // Cart & Modals
  const [cart, setCart] = useState<CartLine[]>([]);
  const [selectedItem, setSelectedItem] = useState<MenuItem | null>(null);
  const [modalAddons, setModalAddons] = useState<AddonOption[]>([]);
  const [modalNotes, setModalNotes] = useState("");
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [deliveryPauseAck, setDeliveryPauseAck] = useState(false);
  const [storeClosedAck, setStoreClosedAck] = useState(false);
  const [isWaiterOpen, setIsWaiterOpen] = useState(false);

  React.useEffect(() => {
    if (isDeliveryPaused) {
      setDeliveryPauseAck(false);
      if (orderType === "delivery") {
        setOrderType("takeaway");
      }
    }
  }, [isDeliveryPaused, orderType]);
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [waiterSentMsg, setWaiterSentMsg] = useState<string | null>(null);
  const [serviceNote, setServiceNote] = useState("");
  const [selectedWaiterReason, setSelectedWaiterReason] = useState<"inquiry" | "table_addons" | "check" | null>(null);
  const [serviceCooldownUntil, setServiceCooldownUntil] = useState<number>(0);
  const [serviceCooldownLeft, setServiceCooldownLeft] = useState<number>(0);
  const [tableSessionPinInput, setTableSessionPinInput] = useState("");
  const [tableSessionPinError, setTableSessionPinError] = useState<string | null>(null);
  const [copiedSessionPin, setCopiedSessionPin] = useState(false);
  const [quickAddOnQty, setQuickAddOnQty] = useState<Record<string, number>>({});
  const [checkPayPref, setCheckPayPref] = useState<PaymentMethod>("cash");
  const [drawerTab, setDrawerTab] = useState<"service" | "addons" | "check">("service");

  // Checkout & Security state
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{
    code: string;
    percent: number;
    description?: string;
  } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [generalNotes, setGeneralNotes] = useState("");

  // Dine-in real GPS security
  const [gpsDistanceMeters, setGpsDistanceMeters] = useState<number | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [dineInOrderCount, setDineInOrderCount] = useState(0);

  // Post-Order Payment Details Modal
  const [paymentScreenOrder, setPaymentScreenOrder] = useState<Order | null>(null);
  const [lastGuestMenu, setLastGuestMenu] = useState<LastGuestMenuEntry | null>(null);
  const [demoConfirmModalOpen, setDemoConfirmModalOpen] = useState(false);
  const [copiedPayVal, setCopiedPayVal] = useState(false);

  // Delivery security & info
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState(restaurant.deliveryZones[0]?.id || "");
  const [otherZoneName, setOtherZoneName] = useState("");
  const [zoneDropdownOpen, setZoneDropdownOpen] = useState(false);
  const [deliveryDistanceKm, setDeliveryDistanceKm] = useState<number | null>(null);
  const [deliveryGpsLoading, setDeliveryGpsLoading] = useState(false);
  const [deliveryGpsError, setDeliveryGpsError] = useState<string | null>(null);
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryFloor, setDeliveryFloor] = useState("");
  const [deliveryApartment, setDeliveryApartment] = useState("");
  const [deliveryLandmark, setDeliveryLandmark] = useState("");
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [deliveryMapUrl, setDeliveryMapUrl] = useState<string | null>(null);
  const [otpSent, setOtpSent] = useState(false);
  const [otpSending, setOtpSending] = useState(false);
  const [otpInput, setOtpInput] = useState("");
  const [generatedOtp, setGeneratedOtp] = useState("4821");
  const [firebaseConfirm, setFirebaseConfirm] = useState<FirebaseConfirmationResult | null>(null);
  const [otpVerified, setOtpVerified] = useState(false);

  const [securityError, setSecurityError] = useState<string | null>(null);
  const [activeOrderId, setActiveOrderId] = useState<string | null>(null);
  const [ratingValue, setRatingValue] = useState(0);
  const [feedbackInput, setFeedbackInput] = useState("");
  const [feedbackDone, setFeedbackDone] = useState(false);

  // Restore active order tracker across page refreshes
  React.useEffect(() => {
    if (!restaurant.slug) return;
    try {
      const savedId = localStorage.getItem(`sofra_active_order_${restaurant.slug}`);
      if (savedId) setActiveOrderId(savedId);
    } catch {
      // ignore
    }
  }, [restaurant.slug]);

  // AI Recommender state
  const [aiMood, setAiMood] = useState<"grill" | "quick" | "budget">("grill");

  const activeOrder = useMemo(
    () => orders.find((o) => o.id === activeOrderId) || null,
    [orders, activeOrderId]
  );

  // Open dine-in session detection for current ?table=X
  const openTableOrders = useMemo(() => {
    if (orderType !== "dine-in") return [];
    return orders
      .filter(
        (o) =>
          o.type === "dine-in" &&
          o.tableNumber === tableNumber &&
          o.status !== "completed" &&
          o.status !== "rejected"
      )
      .sort((a, b) => a.createdAt - b.createdAt);
  }, [orders, orderType, tableNumber]);

  const hasOpenTableSession = openTableOrders.length > 0;
  const openTableSessionId = openTableOrders[0]?.tableSessionId;
  const activeTableSessionRec = tableSessions?.[String(tableNumber)];
  const activeTableApprovedOrder = useMemo(
    () =>
      openTableOrders.find(
        (o) => o.status === "accepted" || o.status === "preparing" || o.status === "ready"
      ) || null,
    [openTableOrders]
  );
  const activeTableSessionPin =
    (activeTableSessionRec?.status === "occupied" ? activeTableSessionRec.sessionPin : undefined) ||
    activeTableApprovedOrder?.tableSessionPin ||
    openTableOrders.find((o) => o.tableSessionPin)?.tableSessionPin;
  const isTableOccupied =
    Boolean(activeTableSessionRec?.status === "occupied") || Boolean(activeTableApprovedOrder);
  const isSessionOwnerBrowser = useMemo(() => {
    if (typeof window === "undefined" || !openTableSessionId) return false;
    try {
      if (activeOrder && activeOrder.tableSessionId === openTableSessionId) return true;
      const storedOwnerKey = localStorage.getItem(`sofra_session_owner_key_${restaurant.slug}`) || "";
      if (storedOwnerKey && openTableOrders.some((o) => o.client_order_id === storedOwnerKey)) {
        return true;
      }
      const unlockedSession = sessionStorage.getItem(`sofra_unlocked_tbl_${restaurant.slug}_${tableNumber}`);
      if (unlockedSession && unlockedSession === openTableSessionId) return true;
    } catch {
      // ignore
    }
    return false;
  }, [activeOrder, openTableOrders, openTableSessionId, restaurant.slug, tableNumber]);
  const requiresTableSessionPin =
    orderType === "dine-in" && isTableOccupied && !isSessionOwnerBrowser;
  const nextRoundNumber = hasOpenTableSession
    ? openTableOrders.reduce((max, o) => Math.max(max, o.roundNumber || 1), 1) + 1
    : 1;
  const openTableTotal = useMemo(
    () => openTableOrders.reduce((sum, o) => sum + o.total, 0),
    [openTableOrders]
  );

  const quickAddOnItems = useMemo(
    () => menuItems.filter((it) => it.available && it.isQuickAddOn),
    [menuItems]
  );

  const quickAddOnTotal = useMemo(
    () =>
      quickAddOnItems.reduce(
        (sum, it) => sum + it.price * (quickAddOnQty[it.id] || 0),
        0
      ),
    [quickAddOnItems, quickAddOnQty]
  );

  const hasValidGoogleMapsUrl = useMemo(
    () => validateGoogleMapsUrl(restaurant.googleMapsReviewUrl),
    [restaurant.googleMapsReviewUrl]
  );

  // Restore & tick per-table service call anti-spam cooldown (3 minutes)
  React.useEffect(() => {
    if (!restaurant.slug) return;
    const key = `sofra_service_cd_${restaurant.slug}_${tableNumber}`;
    try {
      const saved = Math.max(
        Number(sessionStorage.getItem(key) || 0),
        Number(localStorage.getItem(key) || 0)
      );
      if (saved > Date.now()) setServiceCooldownUntil(saved);
    } catch {
      // ignore
    }
  }, [restaurant.slug, tableNumber]);

  React.useEffect(() => {
    if (isDemoMode) {
      const fromDemoLink =
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("demo") === "1";
      if (fromDemoLink || isOwnerOrAdminSessionActive()) {
        setLastGuestMenu(null);
      } else {
        setLastGuestMenu(readLastGuestMenu());
      }
      return;
    }
    if (restaurant.slug && restaurant.slug !== "nile-grill") {
      saveLastGuestMenu({
        slug: restaurant.slug,
        name: restaurant.nameAr || restaurant.slug,
        tableNumber: orderType === "dine-in" ? tableNumber : undefined,
        tableSessionId: openTableSessionId,
      });
    }
  }, [isDemoMode, restaurant.slug, restaurant.nameAr, orderType, tableNumber, openTableSessionId]);

  React.useEffect(() => {
    if (serviceCooldownUntil <= Date.now()) {
      setServiceCooldownLeft(0);
      return;
    }
    const update = () => {
      const secs = Math.max(0, Math.ceil((serviceCooldownUntil - Date.now()) / 1000));
      setServiceCooldownLeft(secs);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [serviceCooldownUntil]);

  // Template & Card styling
  const isLight = restaurant.template === "classic-light";
  const isStreet = restaurant.template === "street-fast";
  const fontClass = `font-${restaurant.fontFamily}`;
  const cardStyleType = restaurant.cardStyle || "glass";

  const getCardClasses = () => {
    const base = "group relative overflow-hidden transition-all duration-300 cursor-pointer ";
    if (cardStyleType === "sharp") {
      return (
        base +
        "rounded-[4px] border-2 " +
        (isLight
          ? "bg-white border-zinc-900/20 hover:border-zinc-900 shadow-sm"
          : "bg-zinc-950 border-white/20 hover:border-amber-400")
      );
    }
    if (cardStyleType === "rounded") {
      return (
        base +
        "rounded-[28px] border " +
        (isLight
          ? "bg-white border-zinc-200/90 shadow-md hover:shadow-xl"
          : "bg-zinc-900/80 border-white/10 hover:border-white/25 shadow-xl")
      );
    }
    // "glass" — True 3D Glassmorphic with top specular highlight & glow
    return (
      base +
      "rounded-2xl border backdrop-blur-xl " +
      (isLight
        ? "bg-white/90 border-[#DCD6CA] shadow-[0_10px_30px_rgba(28,25,23,0.08),inset_0_1px_0_rgba(255,255,255,1)] hover:-translate-y-1"
        : "bg-gradient-to-br from-white/[0.09] via-white/[0.04] to-transparent border-white/15 border-t-white/30 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] hover:-translate-y-1.5 hover:shadow-[0_24px_48px_-10px_rgba(0,0,0,0.9),0_0_25px_rgba(245,158,11,0.18)]")
    );
  };

  const visibleCategories = useMemo(
    () => categories.filter((c) => c.active !== false),
    [categories]
  );

  const filteredItems = useMemo(() => {
    const activeCatIds = new Set(visibleCategories.map((c) => c.id));
    return menuItems.filter((item) => {
      if (!activeCatIds.has(item.categoryId)) return false;
      const matchCat = activeCategory === "all" || item.categoryId === activeCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.descAr.toLowerCase().includes(q) ||
        item.descEn.toLowerCase().includes(q) ||
        item.addons.some(
          (a) => a.nameAr.toLowerCase().includes(q) || a.nameEn.toLowerCase().includes(q)
        );
      return matchCat && matchSearch;
    });
  }, [menuItems, visibleCategories, activeCategory, searchQuery]);

  const upsellItems = useMemo(() => {
    const inCartIds = new Set(cart.map((c) => c.item.id));
    return menuItems.filter((m) => m.isUpsell && m.available && !inCartIds.has(m.id)).slice(0, 3);
  }, [menuItems, cart]);

  // Sync cart items against live menuItems (live price & out-of-stock guard)
  const liveCart = useMemo(() => {
    const map = new Map(menuItems.map((m) => [m.id, m]));
    return cart.map((line) => {
      const liveItem = map.get(line.item.id);
      return liveItem ? { ...line, item: liveItem } : line;
    });
  }, [cart, menuItems]);

  const hasUnavailableCartItem = useMemo(
    () => liveCart.some((line) => line.item.available === false),
    [liveCart]
  );

  // Cart Calculations
  const subtotal = useMemo(() => {
    return liveCart.reduce((sum, line) => {
      const addonsTotal = line.selectedAddons.reduce((a, b) => a + b.price, 0);
      return sum + (line.item.price + addonsTotal) * line.quantity;
    }, 0);
  }, [liveCart]);

  const discountAmount = appliedPromo ? Math.round((subtotal * appliedPromo.percent) / 100) : 0;
  const afterDiscount = Math.max(0, subtotal - discountAmount);
  const vatAmount =
    orderType === "dine-in" && restaurant.vatEnabled === true
      ? Math.round(afterDiscount * (restaurant.vatRate / 100))
      : 0;
  const serviceAmount =
    orderType === "dine-in" && restaurant.serviceEnabled !== false
      ? Math.round(afterDiscount * (restaurant.serviceRate / 100))
      : 0;
  const canUseDistancePricing =
    (restaurant.plan !== "free" || restaurant.featureOverrides?.delivery === true) &&
    restaurant.deliveryDistanceEnabled !== false;
  const estimatedDistanceFee =
    canUseDistancePricing && deliveryDistanceKm !== null
      ? Math.max(
          restaurant.deliveryBaseFee ?? 0,
          Math.round(deliveryDistanceKm * (restaurant.deliveryPricePerKm ?? 3))
        )
      : null;

  const isOtherZone = selectedZoneId === "other";
  const deliveryZoneObj = isOtherZone
    ? null
    : restaurant.deliveryZones.find((z) => z.id === selectedZoneId);
  const deliveryFee: number =
    orderType === "delivery" && restaurant.addDeliveryFeeToInvoice
      ? estimatedDistanceFee !== null
        ? estimatedDistanceFee
        : deliveryZoneObj?.fee || 0
      : 0;
  const grandTotal = afterDiscount + vatAmount + serviceAmount + deliveryFee;

  const cartCount = cart.reduce((s, c) => s + c.quantity, 0);

  const openItemModal = (item: MenuItem) => {
    if (!item.available) return;
    setSelectedItem(item);
    setModalAddons([]);
    setModalNotes("");
  };

  const quickAdd = (item: MenuItem) => {
    if (!item.available) return;
    addToCart(item, [], "");
  };

  const addToCart = (item: MenuItem, addons: AddonOption[], notes: string) => {
    const key = `${item.id}-${addons.map((a) => a.id).sort().join(",")}-${notes}`;
    setCart((prev) => {
      const existing = prev.find((l) => l.key === key);
      if (existing) {
        return prev.map((l) => (l.key === key ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [...prev, { key, item, quantity: 1, selectedAddons: addons, notes }];
    });
    setSelectedItem(null);
  };

  const updateQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((l) => (l.key === key ? { ...l, quantity: l.quantity + delta } : l))
        .filter((l) => l.quantity > 0)
    );
  };

  const requestRealGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsError(isAr ? "المتصفح لا يدعم الـ GPS" : "Geolocation unsupported");
      return;
    }
    setGpsLoading(true);
    setGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const restLat = restaurant.latitude ?? 24.0889;
        const restLng = restaurant.longitude ?? 32.8998;
        const rawDist = haversineMeters(pos.coords.latitude, pos.coords.longitude, restLat, restLng);
        // On laptops/desktops without hardware GPS, Wi-Fi/IP triangulation has larger accuracy uncertainty.
        // Account for reported accuracy above 100m so the same device testing on Wi-Fi isn't falsely blocked,
        // while still strictly enforcing geofencing on mobile GPS and distant locations.
        const acc = pos.coords.accuracy || 0;
        const effectiveDist = acc > 100 ? Math.max(0, rawDist - Math.min(acc, 500)) : rawDist;
        setGpsDistanceMeters(effectiveDist);
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        setGpsError(
          isAr
            ? "برجاء تفعيل الـ GPS والسماح للمتصفح بتحديد موقعك للتأكد إنك داخل المطعم."
            : "Please enable GPS location permission to verify you are inside the restaurant."
        );
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 }
    );
  };

  const applyPromoCode = () => {
    const found = restaurant.promoCodes.find(
      (p) => p.active && p.code.toUpperCase() === promoInput.trim().toUpperCase()
    );
    if (found) {
      setAppliedPromo({
        code: found.code,
        percent: found.discountPercent,
        description: found.description,
      });
      setSecurityError(null);
    } else {
      setSecurityError(isAr ? "كود الخصم غير صحيح أو منتهي" : "Invalid promo code");
    }
  };

  const requestDeliveryGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setDeliveryGpsError("المتصفح لا يدعم تحديد الموقع الجغرافي.");
      return;
    }
    setDeliveryGpsLoading(true);
    setDeliveryGpsError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const restLat = restaurant.latitude ?? 24.0889;
        const restLng = restaurant.longitude ?? 32.8998;
        const meters = haversineMeters(pos.coords.latitude, pos.coords.longitude, restLat, restLng);
        const km = Math.max(0.2, Number((meters / 1000).toFixed(1)));
        setDeliveryDistanceKm(km);
        setDeliveryGpsLoading(false);
      },
      () => {
        setDeliveryGpsLoading(false);
        setDeliveryGpsError("برجاء السماح بتحديد الموقع لحساب المسافة والتوصيل التقريبي.");
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 }
    );
  };

  const isOutsideWorkingHours =
    isStatusReady &&
    !isDemoMode &&
    restaurant.plan !== "free" &&
    restaurant.workingHoursEnabled !== false &&
    !isWithinWorkingHours(restaurant.openTime || "10:00", restaurant.closeTime || "02:00");
  const isManuallyClosed =
    isStatusReady &&
    !isDemoMode &&
    (!restaurant.isOpen || (restaurant.autoCloseWhenShiftClosed !== false && !shift.isOpen));
  const isRestaurantClosedNow = isStatusReady && !isDemoMode && (isManuallyClosed || isOutsideWorkingHours);

  const [heartbeatNow, setHeartbeatNow] = useState(() => Date.now());
  React.useEffect(() => {
    const t = setInterval(() => setHeartbeatNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const cashierHeartbeatAt = restaurant.cashierHeartbeatAt;
  const cashierOfflineAt = restaurant.cashierOfflineAt;
  const isCashierOffline =
    !isDemoMode &&
    !isRestaurantClosedNow &&
    shift.isOpen &&
    typeof cashierHeartbeatAt === "number" &&
    (heartbeatNow - cashierHeartbeatAt > 180000 ||
      (typeof cashierOfflineAt === "number" && cashierOfflineAt >= cashierHeartbeatAt));

  const restaurantCallPhone =
    restaurant.publicPhone ||
    restaurant.paymentWhatsapp ||
    restaurant.branches?.find((b) => b.active !== false && b.phone)?.phone ||
    restaurant.ownerPhone ||
    "";

  React.useEffect(() => {
    if (isRestaurantClosedNow) {
      setStoreClosedAck(false);
    }
  }, [isRestaurantClosedNow]);

  const freeGiftThreshold = restaurant.freeGiftThreshold ?? 300;
  const freeGiftItem = menuItems.find((m) => m.id === restaurant.freeGiftItemId);
  const freeGiftName = freeGiftItem ? (isAr ? freeGiftItem.nameAr : freeGiftItem.nameEn) : isAr ? "مشروب هدية مجاناً" : "Free Gift";

  const executePlaceOrder = () => {
    const orderItems: OrderItem[] = cart.map((l) => ({
      menuItemId: l.item.id,
      nameAr: l.item.nameAr,
      nameEn: l.item.nameEn,
      unitPrice: l.item.price,
      quantity: l.quantity,
      selectedAddons: l.selectedAddons,
      notes: l.notes || undefined,
    }));

    const submittedSessionPin = requiresTableSessionPin
      ? tableSessionPinInput.replace(/\D/g, "").slice(0, 4)
      : activeTableSessionPin || undefined;
    const computedMapUrl =
      orderType === "delivery" && deliveryLat !== null && deliveryLng !== null
        ? deliveryMapUrl || `https://maps.google.com/?q=${deliveryLat.toFixed(6)},${deliveryLng.toFixed(6)}`
        : undefined;

    const created = placeOrder({
      type: orderType,
      tableNumber: orderType === "dine-in" ? tableNumber : undefined,
      tableSessionPin: orderType === "dine-in" ? submittedSessionPin : undefined,
      status:
        orderType === "dine-in" && restaurant.autoPrintDineIn ? "accepted" : "pending",
      items: orderItems,
      subtotal,
      discountAmount,
      promoCode: appliedPromo?.code,
      vatAmount,
      serviceAmount,
      deliveryFee,
      total: grandTotal,
      paymentMethod,
      customerName: customerName || undefined,
      customerPhone: customerPhone || undefined,
      deliveryZone:
        orderType === "delivery"
          ? isOtherZone
            ? otherZoneName.trim() || "منطقة أخرى (يُحدد هاتفياً)"
            : deliveryZoneObj?.nameAr
          : undefined,
      deliveryAddress: deliveryAddress || undefined,
      deliveryFloor: orderType === "delivery" ? deliveryFloor.trim() || undefined : undefined,
      deliveryApartment: orderType === "delivery" ? deliveryApartment.trim() || undefined : undefined,
      deliveryLandmark: orderType === "delivery" ? deliveryLandmark.trim() || undefined : undefined,
      deliveryLat: orderType === "delivery" && deliveryLat !== null ? deliveryLat : undefined,
      deliveryLng: orderType === "delivery" && deliveryLng !== null ? deliveryLng : undefined,
      deliveryMapUrl: computedMapUrl,
      generalNotes: generalNotes || undefined,
      securityVerified:
        orderType === "dine-in"
          ? { geofencePassed: true, pinPassed: true }
          : { otpPassed: otpVerified },
    });

    if (orderType === "dine-in") {
      setDineInOrderCount((c) => c + 1);
      try {
        if (created.client_order_id && !requiresTableSessionPin) {
          localStorage.setItem(`sofra_session_owner_key_${restaurant.slug}`, created.client_order_id);
        }
        if (requiresTableSessionPin && openTableSessionId) {
          sessionStorage.setItem(
            `sofra_unlocked_tbl_${restaurant.slug}_${tableNumber}`,
            openTableSessionId
          );
        }
      } catch {
        // ignore
      }
      setTableSessionPinError(null);
    }
    setCart([]);
    setIsCartOpen(false);
    setActiveOrderId(created.id);
    try {
      localStorage.setItem(`sofra_active_order_${restaurant.slug}`, created.id);
    } catch {
      // ignore
    }
    if (orderType !== "dine-in" || paymentMethod === "instapay") {
      setPaymentScreenOrder(created);
    }
    setFeedbackDone(false);
    setRatingValue(0);
  };

  const handlePlaceOrder = () => {
    setSecurityError(null);
    if (cart.length === 0) return;

    if (isRestaurantClosedNow) {
      setStoreClosedAck(false);
      setSecurityError(
        isManuallyClosed
          ? isAr
            ? "⏸️ عذراً، المطعم مغلق مؤقتاً الآن من قِبل الإدارة."
            : "Sorry, the restaurant is temporarily closed."
          : isAr
            ? `⏰ عذراً، المطعم خارج ساعات العمل الرسمية حالياً (من ${restaurant.openTime || "10:00"} إلى ${restaurant.closeTime || "02:00"}).`
            : `Sorry, we are currently closed (Hours: ${restaurant.openTime || "10:00"} - ${restaurant.closeTime || "02:00"}).`
      );
      return;
    }

    if (isCashierOffline) {
      setSecurityError(
        "الطلب الأونلاين متوقف مؤقتاً لأن الكاشير غير متصل حالياً — تقدر تتصفح المنيو وتطلب بالتليفون"
      );
      return;
    }

    if (hasUnavailableCartItem) {
      setSecurityError(
        isAr
          ? "⚠️ يوجد صنف في السلة نفد للتو من المطبخ — يرجى حذفه لإكمال الطلب."
          : "An item in your cart just sold out — please remove it to continue."
      );
      return;
    }

    if (restaurant.plan === "free") {
      setSecurityError(
        isAr
          ? "هذا المطعم على باقة العرض فقط — الطلب الأونلاين متاح في باقة النمو والأعمال."
          : "Ordering is disabled on the Free Showcase plan."
      );
      return;
    }

    if (orderType === "dine-in") {
      if (!isDemoMode && restaurant.geofencingEnabled) {
        if (gpsDistanceMeters === null) {
          requestRealGps();
          setSecurityError(
            isAr
              ? "📍 جاري طلب تفعيل الـ GPS... اسمح للمتصفح بتحديد موقعك ثم اضغط تأكيد مرة أخرى."
              : "Requesting GPS permission — please allow location and try again."
          );
          return;
        }
        if (gpsDistanceMeters > restaurant.geofenceRadiusMeters) {
          setSecurityError(
            isAr
              ? `📍 عذراً، أنت خارج نطاق الصالة (${gpsDistanceMeters}م) — طلبات الصالة متاحة من داخل المطعم فقط، يمكنك التحويل إلى طلب توصيل (دليفري).`
              : `You are ${gpsDistanceMeters}m away — Dine-in is only allowed inside the restaurant. Please switch to Delivery.`
          );
          return;
        }
      }
      if (requiresTableSessionPin) {
        const cleanPin = tableSessionPinInput.replace(/\D/g, "");
        if (cleanPin.length !== 4) {
          const msg = isAr
            ? `الترابيزة ${tableNumber} مشغولة حالياً — أدخل رمز الجلسة (4 أرقام) من شاشة صاحب الطلب لإضافة أصناف.`
            : `Table ${tableNumber} is occupied — enter the 4-digit session PIN to add items.`;
          setTableSessionPinError(msg);
          setSecurityError(msg);
          return;
        }
        if (activeTableSessionPin && cleanPin !== activeTableSessionPin) {
          const msg = isAr
            ? "رمز الجلسة غير صحيح — تأكد من الرقم الظاهر على شاشة صاحب الطلب أو الإيصال."
            : "Incorrect session PIN.";
          setTableSessionPinError(msg);
          setSecurityError(msg);
          return;
        }
        setTableSessionPinError(null);
      }
      if (dineInOrderCount >= restaurant.rateLimitMaxOrders) {
        setSecurityError(
          isAr
            ? "⏳ تم تجاوز الحد الأقصى للأوردرات في هذه الجلسة. تواصل مع الكاشير."
            : "Rate limit reached for this session."
        );
        return;
      }
    } else {
      // Delivery / Takeaway checks (11-digit +20 Egyptian phone, no OTP friction)
      if (orderType === "delivery") {
        const cleanPhone = customerPhone.replace(/\D/g, "");
        if (!customerName.trim() || !deliveryAddress.trim()) {
          setSecurityError(
            isAr ? "برجاء إدخال الاسم والعنوان بالتفصيل" : "Please fill your name and delivery address"
          );
          return;
        }
        if (!/^01[0125]\d{8}$/.test(cleanPhone)) {
          setSecurityError(
            isAr
              ? "رقم الموبايل ده غلط يا باشا — لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015"
              : "Please enter a valid 11-digit Egyptian mobile number"
          );
          return;
        }
      }
    }

    if (isDemoMode) {
      setDemoConfirmModalOpen(true);
      return;
    }

    executePlaceOrder();
  };

  const startServiceCooldown = () => {
    const until = Date.now() + 180_000; // 3 minutes cooldown
    setServiceCooldownUntil(until);
    try {
      const key = `sofra_service_cd_${restaurant.slug}_${tableNumber}`;
      sessionStorage.setItem(key, String(until));
      localStorage.setItem(key, String(until));
    } catch {
      // ignore
    }
  };

  const formatCooldown = (secs: number): string => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const handleWaiterCall = (reason: WaiterCallReason, noteOverride?: string) => {
    if (serviceCooldownLeft > 0) return;
    triggerWaiterCall(tableNumber, reason, {
      kind: reason === "check_request" ? "check_request" : "service",
      tableSessionId: openTableSessionId,
      paymentPreference: reason === "check_request" ? checkPayPref : undefined,
      note: (noteOverride ?? serviceNote).trim() || undefined,
    });
    startServiceCooldown();
    setServiceNote("");
    setSelectedWaiterReason(null);
    const labels: Partial<Record<WaiterCallReason, string>> = {
      waiter: `تم إرسال نداء (استفسار / مساعدة) لترابيزة ${tableNumber} ✓`,
      general: `تم إرسال طلب (إضافات للترابيزة) لترابيزة ${tableNumber} ✓`,
      tissues: `تم إرسال طلب مناديل لترابيزة ${tableNumber} ✓`,
      cleaning: `تم إرسال طلب تنظيف لترابيزة ${tableNumber} ✓`,
      cutlery: `تم إرسال طلب أدوات أكل لترابيزة ${tableNumber} ✓`,
      charcoal: `تم إرسال طلب فحم / خدمة خاصة لترابيزة ${tableNumber} ✓`,
      water: `تم إرسال طلب مياه لترابيزة ${tableNumber} ✓`,
      check_request: `تم إرسال طلب الحساب / إنهاء الجلسة لترابيزة ${tableNumber} للكاشير ✓`,
    };
    setWaiterSentMsg(labels[reason] || `تم إرسال الطلب لترابيزة ${tableNumber} ✓`);
    setTimeout(() => {
      setWaiterSentMsg(null);
      setIsWaiterOpen(false);
    }, 1800);
  };

  const handlePaidAddOnSubmit = () => {
    const selected = quickAddOnItems
      .filter((it) => (quickAddOnQty[it.id] || 0) > 0)
      .map((it) => ({
        menuItemId: it.id,
        nameAr: it.nameAr,
        nameEn: it.nameEn,
        unitPrice: it.price,
        quantity: quickAddOnQty[it.id] || 1,
      }));
    if (selected.length === 0) return;
    triggerWaiterCall(tableNumber, "paid_addon", {
      kind: "paid_addon",
      tableSessionId: openTableSessionId,
      addOnItems: selected,
      addOnTotal: quickAddOnTotal,
    });
    setQuickAddOnQty({});
    setWaiterSentMsg(`تم إرسال الإضافة المدفوعة للكاشير (${quickAddOnTotal} ج.م) للاعتماد على فاتورة ترابيزة ${tableNumber} ✓`);
    setTimeout(() => {
      setWaiterSentMsg(null);
      setIsWaiterOpen(false);
    }, 2000);
  };

  const handleCheckRequest = () => {
    const prefLabel =
      checkPayPref === "instapay" ? "إنستاباي" : checkPayPref === "card" ? "فيزا" : "كاش";
    triggerWaiterCall(tableNumber, "check_request", {
      kind: "check_request",
      paymentPreference: checkPayPref,
      tableSessionId: openTableSessionId,
    });
    setWaiterSentMsg(`تم إرسال طلب الحساب (${prefLabel}) لترابيزة ${tableNumber} للكاشير ✓`);
    setTimeout(() => {
      setWaiterSentMsg(null);
      setIsWaiterOpen(false);
    }, 2000);
  };

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className={`min-h-screen w-full max-w-full overflow-x-clip pb-28 transition-colors duration-300 ${fontClass} ${
        isLight
          ? "bg-[#ECE8E0] text-stone-900"
          : "bg-[#09090B] text-zinc-100"
      }`}
    >
      {/* Top Hero Banner with Smooth Multi-Stop Seamless Fade */}
      <div className="relative h-64 sm:h-80 w-full overflow-hidden">
        <img
          src={restaurant.bannerUrl}
          alt={restaurant.nameAr}
          className="h-full w-full object-cover object-center scale-[1.02]"
        />
        <div
          className={`absolute inset-0 ${
            isLight
              ? "bg-gradient-to-t from-[#ECE8E0] via-[#ECE8E0]/65 via-35% to-black/35"
              : "bg-gradient-to-t from-[#09090B] via-[#09090B]/70 via-35% to-black/25"
          }`}
        />

        {/* Top Bar Controls */}
        <div className="absolute top-3 inset-x-0">
          <div className="mx-auto max-w-3xl px-4 flex items-center justify-end">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setLang(isAr ? "en" : "ar")}
              className="flex items-center gap-1 rounded-full bg-black/50 backdrop-blur-md px-3 py-1.5 text-xs font-semibold text-white border border-white/15"
            >
              <Globe className="h-3.5 w-3.5 text-amber-400" />
              {isAr ? "EN" : "عربي"}
            </button>
          </div>
          </div>
        </div>

        {/* Restaurant Identity */}
        <div className="absolute bottom-4 inset-x-0">
          <div className="mx-auto max-w-3xl px-4 flex items-end gap-3.5">
          {restaurant.logoUrl ? (
            <img
              src={restaurant.logoUrl}
              alt={restaurant.nameAr}
              className="h-14 w-14 sm:h-16 sm:w-16 shrink-0 rounded-2xl object-cover shadow-xl border-2 border-white/20"
            />
          ) : (
            <div
              style={{ backgroundColor: restaurant.primaryColor }}
              className="flex h-14 w-14 sm:h-16 sm:w-16 shrink-0 items-center justify-center rounded-2xl text-zinc-950 font-black text-xl shadow-xl border-2 border-white/20"
            >
              {restaurant.logoText}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h1
                className={`truncate text-xl sm:text-2xl font-extrabold ${
                  isLight ? "text-zinc-900" : "text-white"
                }`}
              >
                {isAr ? restaurant.nameAr : restaurant.nameEn}
              </h1>
              {!isStatusReady ? (
                <span className="shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border border-white/15 bg-white/5 text-zinc-400 animate-pulse">
                  {isAr ? "جاري التحقق..." : "Checking..."}
                </span>
              ) : (
                <span
                  className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                    !isRestaurantClosedNow
                      ? "bg-emerald-500/20 border-emerald-500/40 text-emerald-400"
                      : "bg-rose-500/20 border-rose-500/40 text-rose-300"
                  }`}
                >
                  {!isRestaurantClosedNow ? (isAr ? "مفتوح الآن" : "Open") : isAr ? "مغلق الآن" : "Closed"}
                </span>
              )}
            </div>
            <p className={`truncate text-xs mt-0.5 ${isLight ? "text-zinc-600" : "text-zinc-300"}`}>
              {isAr ? restaurant.taglineAr : restaurant.taglineEn}
            </p>
          </div>
          </div>
        </div>
      </div>

      {/* Demo Sandbox Top Banner + Wrong-Place Guard */}
      {isDemoMode && (
        <div className="mx-auto max-w-3xl px-4 mt-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/15 px-3.5 py-2.5 text-[11px] font-bold text-amber-100">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>معاينة تجريبية فقط — هذا ليس مطعماً حقيقياً ولن يُرسل أي طلب للمطبخ</span>
            </span>
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                setCart([]);
              }}
              className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-black text-amber-200 hover:bg-amber-500/25 transition"
            >
              إعادة ضبط التجربة
            </button>
          </div>
          {lastGuestMenu && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-rose-400/50 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-100">
              <span className="flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>
                  أنت في المنيو التجريبي (المكان الغلط!) — هل كنت تقصد منيو{" "}
                  <strong>{lastGuestMenu.name}</strong>؟
                </span>
              </span>
              <Link
                href={`/m/${encodeURIComponent(lastGuestMenu.slug)}${
                  lastGuestMenu.tableNumber ? `?table=${lastGuestMenu.tableNumber}` : ""
                }`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition shrink-0"
              >
                <span>العودة إلى منيو {lastGuestMenu.name}</span>
                <ArrowRight className="h-3.5 w-3.5 rotate-180" />
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Cashier Offline Heartbeat Notice with tel: fallback */}
      {isCashierOffline && (
        <div className="mx-auto max-w-3xl px-4 mt-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2.5 text-xs font-bold text-amber-100">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                الطلب الأونلاين متوقف مؤقتاً لأن الكاشير غير متصل حالياً — تقدر تتصفح المنيو وتطلب بالتليفون
              </span>
            </div>
            {restaurantCallPhone && (
              <a
                href={`tel:${restaurantCallPhone.replace(/\s+/g, "")}`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition shrink-0"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>اتصل بالمطعم ({restaurantCallPhone})</span>
              </a>
            )}
          </div>
        </div>
      )}

      {/* Delivery Paused Banner (Dine-in & Takeaway stay OPEN) */}
      {!isRestaurantClosedNow && isDeliveryPaused && (
        <div className="mx-auto max-w-3xl px-4 mt-3">
          <div className="flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2 text-[11px] font-bold text-amber-200">
            <Bike className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            <span>التوصيل متوقف مؤقتاً — يمكنك الطلب للصالة أو الاستلام</span>
          </div>
        </div>
      )}

      {/* Open-Table QR Session Badge */}
      {orderType === "dine-in" && (hasExplicitTableQr || hasOpenTableSession) && (
        <div className="mx-auto max-w-3xl px-4 mt-3">
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs font-bold ${
              hasOpenTableSession
                ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                : isLight
                ? "border-amber-500/40 bg-amber-50 text-amber-900"
                : "border-amber-500/30 bg-amber-500/10 text-amber-200"
            }`}
          >
            <div className="flex items-center gap-2">
              <LivePulseDot size="sm" />
              <span>
                {hasOpenTableSession
                  ? isAr
                    ? `ترابيزة ${tableNumber} — فاتورة مفتوحة (${openTableOrders.length} دفعة • ${openTableTotal} ج.م)`
                    : `Table ${tableNumber} — Open Tab (${openTableOrders.length} rounds • ${openTableTotal} EGP)`
                  : isAr
                  ? `ترابيزة ${tableNumber} — جلسة طلب جديدة`
                  : `Table ${tableNumber} — Fresh Session`}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDrawerTab("service");
                  setIsWaiterOpen(true);
                }}
                className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] font-black hover:bg-white/20 transition"
              >
                {isAr ? "خدمة / إضافة" : "Service / Add-on"}
              </button>
              {hasOpenTableSession && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerTab("check");
                    setIsWaiterOpen(true);
                  }}
                  className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                >
                  {isAr ? "طلب الحساب" : "Request Check"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Live Order Tracker Banner (if customer placed an order) */}
      {activeOrder && (
        <div className="mx-auto max-w-3xl px-4 mt-4">
          <div
            className={`rounded-2xl p-4 border ${
              isLight
                ? "bg-white border-amber-500/40 shadow-md"
                : "glass-panel border-amber-500/40"
            }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <LivePulseDot size="sm" />
                <span className="text-sm font-extrabold">
                  {isAr ? `طلبك رقم #${activeOrder.orderNumber}` : `Order #${activeOrder.orderNumber}`}
                </span>
                {activeOrder.isAddOnRound && (
                  <span className="rounded-full bg-sky-500/20 border border-sky-400/30 px-2 py-0.5 text-[10px] font-black text-sky-300">
                    {isAr ? `دفعة إضافية #${activeOrder.roundNumber || 2}` : `Round #${activeOrder.roundNumber || 2}`}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-500">
                  {activeOrder.status === "pending" && (isAr ? "في انتظار الكاشير" : "Pending")}
                  {activeOrder.status === "accepted" && (isAr ? "تم القبول ✓" : "Accepted")}
                  {activeOrder.status === "preparing" && (isAr ? "جاري التحضير 🔥" : "Preparing")}
                  {activeOrder.status === "ready" && (isAr ? "طلبك جاهز! 🎉" : "Ready!")}
                  {activeOrder.status === "completed" && (isAr ? "تم التسليم ✓" : "Completed")}
                  {activeOrder.status === "rejected" &&
                    (activeOrder.cancelledByCustomer
                      ? isAr
                        ? "ملغي من العميل"
                        : "Cancelled by you"
                      : isAr
                      ? "تم الرفض"
                      : "Rejected")}
                </span>
                <Link
                  href="/queue"
                  className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300 hover:text-white transition"
                >
                  {isAr ? "شاشة الانتظار" : "Queue"}
                </Link>
                {(activeOrder.status === "completed" || activeOrder.status === "rejected") && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveOrderId(null);
                      try {
                        localStorage.removeItem(`sofra_active_order_${restaurant.slug}`);
                      } catch {
                        // ignore
                      }
                    }}
                    className="rounded-full bg-white/10 p-1 text-zinc-400 hover:text-white"
                    title={isAr ? "إغلاق" : "Dismiss"}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            {/* Customer Self-Cancel while pending and not yet sent to kitchen */}
            {activeOrder.status === "pending" && !activeOrder.printedAt && (
              <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                {!confirmCustomerCancel ? (
                  <button
                    type="button"
                    onClick={() => setConfirmCustomerCancel(true)}
                    className="text-[11px] font-bold text-rose-400/90 hover:text-rose-300 underline underline-offset-4 transition"
                  >
                    {isAr ? "إلغاء الطلب (قبل إرساله للمطبخ)" : "Cancel order (before kitchen)"}
                  </button>
                ) : (
                  <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2">
                    <span className="text-[11px] font-bold text-rose-200">
                      {isAr ? "تأكيد إلغاء طلبك؟" : "Confirm cancelling your order?"}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          updateOrderStatus(
                            activeOrder.id,
                            "rejected",
                            "ألغاه العميل بنفسه",
                            false,
                            true
                          );
                          appendTimelineEvent({
                            action: "customer_cancel",
                            orderId: activeOrder.id,
                            orderNumber: activeOrder.orderNumber,
                            reason: "ألغاه العميل بنفسه",
                            customerPhone: activeOrder.customerPhone,
                            approvedBy: "customer",
                            actorName: activeOrder.customerName || "العميل",
                            needsReview: false,
                          });
                          setConfirmCustomerCancel(false);
                        }}
                        className="rounded-lg bg-rose-600 px-3 py-1 text-[11px] font-black text-white hover:bg-rose-500 transition"
                      >
                        {isAr ? "نعم، إلغاء الطلب" : "Yes, Cancel"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmCustomerCancel(false)}
                        className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-300 hover:text-white transition"
                      >
                        {isAr ? "تراجع" : "Keep"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Progress Steps */}
            <div className="grid grid-cols-3 gap-1.5 text-center text-[10px] font-bold">
              {[
                { key: "pending", label: isAr ? "تم الاستلام" : "Received" },
                { key: "preparing", label: isAr ? "جاري التجهيز" : "Preparing" },
                {
                  key: "ready",
                  label: isAr
                    ? activeOrder.type === "delivery"
                      ? "جاهز / في الطريق"
                      : "جاهز للتقديم"
                    : "Ready / On the way",
                },
              ].map((step, idx) => {
                const orderIdx =
                  activeOrder.status === "pending"
                    ? 0
                    : activeOrder.status === "accepted" || activeOrder.status === "preparing"
                    ? 1
                    : activeOrder.status === "ready" || activeOrder.status === "completed"
                    ? 2
                    : -1;
                const done = orderIdx >= idx;
                return (
                  <div
                    key={step.key}
                    className={`rounded-lg py-1.5 transition ${
                      done
                        ? "bg-emerald-500 text-zinc-950"
                        : isLight
                        ? "bg-zinc-200 text-zinc-500"
                        : "bg-white/5 text-zinc-500"
                    }`}
                  >
                    {step.label}
                  </div>
                );
              })}
            </div>

            {/* Internal Rating & Feedback (Saved to Dashboard Reviews) */}
            {!feedbackDone && activeOrder.status !== "rejected" && (
              <div className="mt-3 pt-3 border-t border-white/10 space-y-2">
                <p className="text-xs font-bold">
                  {isAr ? "قيّم تجربتك (يوصل للمدير مباشرة):" : "Rate your experience:"}
                </p>
                <div className="flex items-center gap-2">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRatingValue(s)}
                      className="p-1 transition hover:scale-110"
                    >
                      <Star
                        className={`h-6 w-6 ${
                          s <= ratingValue ? "fill-amber-400 text-amber-400" : "text-zinc-500"
                        }`}
                      />
                    </button>
                  ))}
                </div>
                {ratingValue > 0 && (
                  <div className="space-y-2">
                    <textarea
                      rows={2}
                      value={feedbackInput}
                      onChange={(e) => setFeedbackInput(e.target.value)}
                      placeholder={
                        isAr
                          ? "ملاحظة سريعة للإدارة (اختياري)..."
                          : "Optional feedback note for the manager..."
                      }
                      className="w-full rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        rateOrder(activeOrder.id, ratingValue, feedbackInput.trim() || undefined);
                        setFeedbackDone(true);
                      }}
                      className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-zinc-950"
                    >
                      {isAr ? "إرسال التقييم" : "Submit Rating"}
                    </button>
                  </div>
                )}
              </div>
            )}
            {feedbackDone && (
              <p className="mt-2 text-xs font-bold text-emerald-400">
                {isAr ? "شكراً لتقييمك! رأيك وصل للإدارة ❤️" : "Thank you for your feedback!"}
              </p>
            )}

            {/* Direct Google Maps Review Button (No gating: shown equally to all customers when configured) */}
            {hasValidGoogleMapsUrl && restaurant.googleMapsReviewUrl && (
              <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-zinc-400">
                  {isAr ? "تحب تشاركنا رأيك على خرائط جوجل؟" : "Share your review on Google Maps:"}
                </span>
                <a
                  href={restaurant.googleMapsReviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3 py-1.5 text-xs font-black text-zinc-950 hover:bg-zinc-200 transition"
                >
                  <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  <span>{isAr ? "قيّمنا على Google Maps" : "Review on Google Maps"}</span>
                </a>
              </div>
            )}

            {/* Active Table Session PIN Display (shown to first diner once approved by cashier) */}
            {activeOrder.type === "dine-in" &&
              activeOrder.tableSessionPin &&
              activeOrder.status !== "completed" &&
              activeOrder.status !== "rejected" && (
                <div className="mt-3 rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-black text-amber-300 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>
                        {isAr
                          ? `رمز جلسة ترابيزة ${activeOrder.tableNumber || tableNumber}`
                          : `Table ${activeOrder.tableNumber || tableNumber} Session PIN`}
                      </span>
                    </p>
                    <p className="text-[10px] text-zinc-300">
                      {isAr
                        ? "شاركه مع أصدقائك على نفس الترابيزة لإضافة طلبات على نفس الفاتورة"
                        : "Share with friends at your table to add items to the same tab"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      dir="ltr"
                      className="rounded-lg bg-black/50 border border-amber-400/50 px-3 py-1.5 font-mono text-base font-black tracking-[0.25em] text-amber-300 tabular-nums"
                    >
                      {activeOrder.tableSessionPin}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(activeOrder.tableSessionPin || "");
                        setCopiedSessionPin(true);
                        setTimeout(() => setCopiedSessionPin(false), 1800);
                      }}
                      className="rounded-lg bg-amber-500/20 border border-amber-400/40 p-2 text-amber-200 hover:bg-amber-500/30 transition"
                      aria-label={isAr ? "نسخ رمز الجلسة" : "Copy session PIN"}
                    >
                      {copiedSessionPin ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              )}

            {/* Follow-up Actions */}
            <div className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2">
              {activeOrder.type === "dine-in" && hasOpenTableSession ? (
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrderId(null);
                    try {
                      localStorage.removeItem(`sofra_active_order_${restaurant.slug}`);
                    } catch {
                      // ignore
                    }
                  }}
                  className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                >
                  {isAr ? `إضافة أصناف أخرى لترابيزة ${tableNumber}` : `Add more items to Table ${tableNumber}`}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveOrderId(null);
                    try {
                      localStorage.removeItem(`sofra_active_order_${restaurant.slug}`);
                    } catch {
                      // ignore
                    }
                  }}
                  className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                >
                  {isAr ? "طلب أوردر جديد" : "Start New Order"}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPaymentScreenOrder(activeOrder)}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition inline-flex items-center gap-1"
              >
                <Receipt className="h-3.5 w-3.5" />
                <span>{isAr ? "عرض الإيصال" : "View Receipt"}</span>
              </button>
              {activeOrder.type === "dine-in" && hasOpenTableSession && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerTab("check");
                    setIsWaiterOpen(true);
                  }}
                  className="rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                >
                  {isAr ? "طلب الحساب / إنهاء الجلسة" : "Request Check / End Session"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Search & Sticky Category Tabs */}
      <div
        className={`sticky top-0 z-30 border-b backdrop-blur-xl transition-colors ${
          isLight
            ? "bg-[#ECE8E0]/95 border-[#D6D0C4]"
            : "bg-[#09090B]/90 border-white/10"
        }`}
      >
        <div className="mx-auto max-w-3xl px-4 py-3 space-y-3">
          <div className="relative">
            <Search className="absolute right-3 top-2.5 h-4 w-4 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isAr ? "ابحث عن طبق، مشويات، عصير..." : "Search dishes..."}
              className={`w-full rounded-xl border pr-9 pl-3 py-2 text-sm focus:outline-none ${
                isLight
                  ? "bg-white border-zinc-200 text-zinc-900 focus:border-amber-500"
                  : "bg-zinc-900/90 border-white/10 text-white focus:border-amber-500"
              }`}
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
            <button
              onClick={() => setActiveCategory("all")}
              style={
                activeCategory === "all"
                  ? { backgroundColor: restaurant.primaryColor, color: "#09090b" }
                  : undefined
              }
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                activeCategory === "all"
                  ? ""
                  : isLight
                  ? "bg-zinc-200/80 text-zinc-700"
                  : "bg-white/5 text-zinc-300"
              }`}
            >
              {isAr ? "الكل" : "All"}
            </button>
            {visibleCategories.map((cat, idx) => (
              <button
                key={cat.id}
                onClick={() => setActiveCategory(cat.id)}
                style={
                  activeCategory === cat.id
                    ? { backgroundColor: restaurant.primaryColor, color: "#09090b" }
                    : undefined
                }
                className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition flex items-center gap-1.5 ${
                  activeCategory === cat.id
                    ? ""
                    : isLight
                    ? "bg-zinc-200/80 text-zinc-700"
                    : "bg-white/5 text-zinc-300"
                }`}
              >
                {restaurant.animatedEmojis !== false ? (
                  <motion.span
                    animate={{ y: [0, -3, 0], rotate: [0, 8, -8, 0] }}
                    transition={{ duration: 2.2, repeat: Infinity, delay: idx * 0.25 }}
                    className="inline-block"
                  >
                    {cat.icon}
                  </motion.span>
                ) : (
                  <span>{cat.icon}</span>
                )}
                <span>{isAr ? cat.nameAr : cat.nameEn}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Menu Items Grid — 3 Genuinely Distinct Templates */}
      <main className="mx-auto max-w-3xl px-4 pt-5">
        <div
          className={
            isStreet
              ? "grid grid-cols-2 gap-3"
              : isLight
              ? "grid grid-cols-1 gap-3"
              : "grid grid-cols-1 sm:grid-cols-2 gap-4"
          }
        >
          {filteredItems.map((item) => (
            <motion.div
              key={item.id}
              layout
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => openItemModal(item)}
              className={`${getCardClasses()} ${!item.available ? "opacity-55 grayscale" : ""}`}
            >
              <div
                className={
                  isStreet
                    ? "flex flex-col h-full"
                    : isLight
                    ? "flex flex-row items-center gap-3 p-3"
                    : "flex sm:flex-col"
                }
              >
                <div
                  className={`relative overflow-hidden shrink-0 ${
                    isStreet
                      ? "aspect-[16/10] w-full"
                      : isLight
                      ? "h-24 w-24 rounded-xl"
                      : "h-28 w-28 sm:aspect-[16/10] sm:h-auto sm:w-full"
                  }`}
                >
                  <img
                    src={item.image}
                    alt={item.nameAr}
                    className="h-full w-full object-cover object-center transition duration-500 group-hover:scale-105"
                  />
                  {item.isPopular && !isLight && (
                    <span className="absolute top-2 right-2 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-zinc-950 shadow">
                      🔥 {isAr ? "الأكثر طلباً" : "Popular"}
                    </span>
                  )}
                  {!item.available && (
                    <div className="absolute inset-0 bg-black/65 flex items-center justify-center">
                      <span className="rounded-lg bg-rose-600 px-2.5 py-1 text-[11px] font-bold text-white">
                        {isAr ? "نفد اليوم" : "Sold Out"}
                      </span>
                    </div>
                  )}
                </div>

                <div
                  className={`flex flex-1 flex-col justify-between ${
                    isLight ? "p-1" : "p-3 sm:p-4"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-bold text-sm sm:text-base leading-snug line-clamp-1">
                        {isAr ? item.nameAr : item.nameEn}
                      </h3>
                      {isLight && item.isPopular && (
                        <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                          مميز
                        </span>
                      )}
                    </div>
                    {!isStreet && (
                      <p
                        className={`mt-1 text-xs line-clamp-2 ${
                          isLight ? "text-zinc-500" : "text-zinc-400"
                        }`}
                      >
                        {isAr ? item.descAr : item.descEn}
                      </p>
                    )}
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        style={{ color: restaurant.primaryColor }}
                        className="font-extrabold text-sm sm:text-base"
                      >
                        {item.price} {isAr ? "ج.م" : "EGP"}
                      </span>
                      {restaurant.showCalories && item.calories && !isStreet && (
                        <span className="text-[10px] text-zinc-500">
                          • {item.calories} سعرة
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={!item.available}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (item.addons.length === 0) {
                          quickAdd(item);
                        } else {
                          openItemModal(item);
                        }
                      }}
                      style={{ backgroundColor: item.available ? restaurant.primaryColor : undefined }}
                      className={`flex items-center justify-center rounded-xl text-zinc-950 font-extrabold shadow transition hover:brightness-110 disabled:bg-zinc-600 ${
                        isStreet ? "px-3 py-1.5 text-xs gap-1" : "h-8 w-8"
                      }`}
                    >
                      <Plus className="h-4 w-4" />
                      {isStreet && <span>{isAr ? "أضف" : "Add"}</span>}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      </main>

      {/* Subtle Footer with inline VersionBadge (always above sticky bottom bar) */}
      <footer className="print:hidden no-print mx-auto max-w-3xl px-4 pt-6 pb-24 flex items-center justify-center gap-2 text-[11px] text-zinc-500">
        {(restaurant.plan === "free" || isDemoMode) && (
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 hover:text-amber-300 transition"
          >
            <img src="/images/logo.jpg" alt="SofraOS" className="h-5 w-5 rounded object-cover" />
            <span>تم إنشاء المنيو بواسطة سُفرة</span>
          </a>
        )}
        <VersionBadge inline />
      </footer>

      {/* Floating Smart Sofra AI Assistant */}
      <SofraAiWidget
        restaurantName={restaurant.nameAr}
        menuItems={menuItems}
        primaryColor={restaurant.primaryColor}
        onAddToCart={(item) => quickAdd(item)}
      />

      {/* Bottom Floating Bar: Mobile-safe Dine-in / Delivery Switch + Waiter Call + Smart Cart */}
      <div className="fixed bottom-0 inset-x-0 z-40 max-w-full overflow-x-hidden border-t border-white/10 bg-[#09090B]/95 backdrop-blur-xl px-2 sm:px-4 py-2">
        <div className="mx-auto max-w-3xl flex items-center justify-between gap-1 sm:gap-2 min-w-0">
          {/* Dine-In vs Takeaway vs Delivery Switch */}
          <div className="flex items-center rounded-xl bg-white/5 p-0.5 sm:p-1 border border-white/10 text-[10px] sm:text-xs font-bold min-w-0 overflow-x-auto no-scrollbar">
            <button
              onClick={() => setOrderType("dine-in")}
              style={
                orderType === "dine-in"
                  ? { backgroundColor: restaurant.primaryColor, color: "#09090b" }
                  : undefined
              }
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 transition shrink-0 whitespace-nowrap ${
                orderType === "dine-in" ? "" : "text-zinc-400"
              }`}
            >
              <Utensils className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{isAr ? `صالة (${tableNumber})` : `T${tableNumber}`}</span>
            </button>
            <button
              onClick={() => setOrderType("takeaway")}
              style={
                orderType === "takeaway"
                  ? { backgroundColor: restaurant.primaryColor, color: "#09090b" }
                  : undefined
              }
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 transition shrink-0 whitespace-nowrap ${
                orderType === "takeaway" ? "" : "text-zinc-400"
              }`}
            >
              <ShoppingBag className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{isAr ? "تيك أواي" : "Takeaway"}</span>
            </button>
            <button
              type="button"
              disabled={isDeliveryPaused}
              title={isDeliveryPaused ? "التوصيل متوقف مؤقتاً — يمكنك الطلب للصالة أو الاستلام" : undefined}
              onClick={() => {
                if (!isDeliveryPaused) setOrderType("delivery");
              }}
              style={
                orderType === "delivery" && !isDeliveryPaused
                  ? { backgroundColor: restaurant.primaryColor, color: "#09090b" }
                  : undefined
              }
              className={`flex items-center gap-1 rounded-lg px-1.5 sm:px-2.5 py-1.5 transition shrink-0 whitespace-nowrap ${
                isDeliveryPaused
                  ? "opacity-45 cursor-not-allowed text-zinc-500"
                  : orderType === "delivery"
                    ? ""
                    : "text-zinc-400"
              }`}
            >
              <Bike className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0" />
              <span>{isAr ? "دليفري" : "Delivery"}</span>
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {orderType === "dine-in" && hasExplicitTableQr && !isRestaurantClosedNow && (
              <button
                type="button"
                aria-label={isAr ? "نداء الويتر" : "Call Waiter"}
                onClick={() => {
                  setDrawerTab("service");
                  setIsWaiterOpen(true);
                }}
                className="flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2 sm:px-3 py-2 text-[11px] sm:text-xs font-bold text-zinc-200 hover:bg-white/10 transition shrink-0"
              >
                <Bell className="h-3.5 w-3.5 sm:h-4 sm:w-4" style={{ color: restaurant.primaryColor }} />
                <span className="hidden sm:inline">{isAr ? "نداء الويتر" : "Waiter"}</span>
              </button>
            )}

            <button
              onClick={() => {
                refreshRemoteNow();
                if (isRestaurantClosedNow) {
                  setStoreClosedAck(false);
                } else if (restaurant.deliveryPaused && orderType === "delivery") {
                  setDeliveryPauseAck(false);
                }
                setIsCartOpen(true);
              }}
              style={
                isRestaurantClosedNow || (restaurant.deliveryPaused && orderType === "delivery")
                  ? undefined
                  : { backgroundColor: restaurant.primaryColor }
              }
              className={`flex items-center gap-1 rounded-xl px-2.5 sm:px-4 py-2 text-[11px] sm:text-sm font-extrabold shadow-lg transition shrink-0 whitespace-nowrap ${
                isRestaurantClosedNow || (restaurant.deliveryPaused && orderType === "delivery")
                  ? "border border-rose-500/40 bg-rose-950/60 text-rose-200 hover:bg-rose-950/80"
                  : "text-zinc-950 hover:brightness-110"
              }`}
            >
              <ShoppingBag className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              <span>
                {isRestaurantClosedNow
                  ? isAr
                    ? "🚫 مغلق"
                    : "Closed"
                  : restaurant.deliveryPaused && orderType === "delivery"
                    ? isAr
                      ? "🚫 التوصيل متوقف"
                      : "Paused"
                    : isAr
                      ? "السلة"
                      : "Cart"}
              </span>
              {cartCount > 0 && (
                <span className="rounded-full bg-zinc-950 px-1.5 sm:px-2 py-0.5 text-[10px] font-bold text-amber-400">
                  {cartCount} • {grandTotal}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Item Details & Addons Modal */}
      <AnimatePresence>
        {selectedItem && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setSelectedItem(null)}
          >
            <motion.div
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#111115] border border-white/10 text-zinc-100 overflow-hidden max-h-[90vh] flex flex-col"
            >
              <div className="relative w-full shrink-0 bg-zinc-950 flex items-center justify-center">
                <img
                  src={selectedItem.image}
                  alt={selectedItem.nameAr}
                  className="w-full h-auto max-h-[45vh] object-contain"
                />
                <button
                  onClick={() => setSelectedItem(null)}
                  className="absolute top-3 left-3 rounded-full bg-black/70 p-2 text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-5 space-y-4 overflow-y-auto">
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-extrabold text-white">
                      {isAr ? selectedItem.nameAr : selectedItem.nameEn}
                    </h3>
                    <span className="text-lg font-black text-amber-400">
                      {selectedItem.price} ج.م
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    {isAr ? selectedItem.descAr : selectedItem.descEn}
                  </p>
                </div>

                {selectedItem.addons.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-zinc-300">
                      {isAr ? "إضافات وأحجام اختيارية:" : "Optional Add-ons:"}
                    </p>
                    {selectedItem.addons.map((addon) => {
                      const checked = modalAddons.some((a) => a.id === addon.id);
                      return (
                        <label
                          key={addon.id}
                          className={`flex items-center justify-between rounded-xl border p-3 cursor-pointer text-xs transition ${
                            checked
                              ? "border-amber-500 bg-amber-500/10"
                              : "border-white/10 bg-white/5"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setModalAddons((prev) =>
                                  checked ? prev.filter((a) => a.id !== addon.id) : [...prev, addon]
                                )
                              }
                              className="accent-amber-500 h-4 w-4"
                            />
                            <span className="font-semibold text-white">
                              {isAr ? addon.nameAr : addon.nameEn}
                            </span>
                          </div>
                          <span className="font-bold text-amber-400">+{addon.price} ج.م</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                    {isAr ? "ملاحظات للمطبخ (مثلاً: بدون بصل)" : "Kitchen Notes"}
                  </label>
                  <input
                    type="text"
                    value={modalNotes}
                    onChange={(e) => setModalNotes(e.target.value)}
                    placeholder={isAr ? "اكتب ملاحظاتك هنا..." : "Special instructions..."}
                    className="w-full rounded-xl border border-white/10 bg-zinc-900 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="p-4 border-t border-white/10 bg-zinc-950">
                <button
                  onClick={() => addToCart(selectedItem, modalAddons, modalNotes)}
                  className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 py-3 text-sm font-extrabold text-zinc-950"
                >
                  {isAr ? "إضافة للسلة" : "Add to Cart"} •{" "}
                  {selectedItem.price + modalAddons.reduce((a, b) => a + b.price, 0)} ج.م
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Quick Service, Paid Add-ons & Check Request Drawer */}
      <AnimatePresence>
        {isWaiterOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setIsWaiterOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-[#111115] border border-white/10 p-5 space-y-4 text-zinc-100 max-h-[90vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-extrabold">خدمة الترابيزة — ترابيزة {tableNumber}</h3>
                <button onClick={() => setIsWaiterOpen(false)}>
                  <X className="h-5 w-5 text-zinc-400" />
                </button>
              </div>

              {waiterSentMsg ? (
                <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/30 p-4 text-center text-sm font-bold text-emerald-400">
                  {waiterSentMsg}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Drawer Mode Tabs */}
                  <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-white/5 p-1 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setDrawerTab("service")}
                      className={`rounded-lg py-2 transition ${
                        drawerTab === "service"
                          ? "bg-amber-500 text-zinc-950 font-black"
                          : "text-zinc-300 hover:bg-white/5"
                      }`}
                    >
                      طلبات مجانية
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab("addons")}
                      className={`rounded-lg py-2 transition ${
                        drawerTab === "addons"
                          ? "bg-sky-500 text-zinc-950 font-black"
                          : "text-zinc-300 hover:bg-white/5"
                      }`}
                    >
                      إضافات سريعة ({quickAddOnItems.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDrawerTab("check")}
                      className={`rounded-lg py-2 transition ${
                        drawerTab === "check"
                          ? "bg-emerald-500 text-zinc-950 font-black"
                          : "text-zinc-300 hover:bg-white/5"
                      }`}
                    >
                      طلب الحساب
                    </button>
                  </div>

                  {drawerTab === "service" && (
                    <div className="space-y-3">
                      {serviceCooldownLeft > 0 && (
                        <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200 flex items-center gap-2">
                          <Clock className="h-4 w-4 text-amber-400 shrink-0" />
                          <span>
                            يمكنك إرسال نداء جديد بعد{" "}
                            <span dir="ltr" className="font-mono font-black text-amber-300 tabular-nums">
                              {formatCooldown(serviceCooldownLeft)}
                            </span>
                          </span>
                        </div>
                      )}

                      <div className="space-y-1.5">
                        <p className="text-[11px] font-bold text-zinc-300">
                          اختر سبب النداء (مطلوب لمنع الإزعاج):
                        </p>
                        <div className="grid grid-cols-1 gap-2">
                          {(
                            [
                              {
                                id: "inquiry",
                                label: "استفسار / مساعدة",
                                sub: "حضور الويتر للمساعدة أو الاستفسار",
                              },
                              {
                                id: "table_addons",
                                label: "إضافات للترابيزة",
                                sub: "مناديل، مياه، أدوات أكل، فحم، أو تنظيف",
                              },
                              {
                                id: "check",
                                label: "طلب الحساب 🧾",
                                sub: "تنبيه الكاشير بتجهيز الحساب وإنهاء الجلسة",
                              },
                            ] as const
                          ).map((opt) => {
                            const selected = selectedWaiterReason === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={serviceCooldownLeft > 0}
                                onClick={() => setSelectedWaiterReason(opt.id)}
                                className={`rounded-2xl border p-3 text-right transition disabled:opacity-45 disabled:cursor-not-allowed ${
                                  selected
                                    ? "border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/40"
                                    : "border-white/15 bg-white/[0.04] hover:border-amber-400/50"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <p className="text-xs font-black text-white">{opt.label}</p>
                                  {selected && <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />}
                                </div>
                                <p className="text-[10px] text-zinc-400 mt-0.5">{opt.sub}</p>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedWaiterReason === "check" ? (
                        <div className="space-y-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3">
                          <p className="text-[11px] font-bold text-emerald-200">
                            وسيلة الدفع المفضلة:
                          </p>
                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                { id: "cash", label: "كاش" },
                                { id: "instapay", label: "إنستاباي" },
                                { id: "card", label: "فيزا" },
                              ] as const
                            ).map((pm) => (
                              <button
                                key={pm.id}
                                type="button"
                                onClick={() => setCheckPayPref(pm.id)}
                                className={`rounded-lg border py-1.5 text-[11px] font-black transition ${
                                  checkPayPref === pm.id
                                    ? "border-emerald-400 bg-emerald-500/25 text-emerald-200"
                                    : "border-white/10 bg-black/25 text-zinc-300"
                                }`}
                              >
                                {pm.label}
                              </button>
                            ))}
                          </div>
                          <p className="text-[10px] text-zinc-300 leading-relaxed">
                            ملاحظة: الإغلاق النهائي للترابيزة يتم بواسطة الكاشير فقط بعد التحصيل.
                          </p>
                        </div>
                      ) : selectedWaiterReason ? (
                        <input
                          type="text"
                          value={serviceNote}
                          onChange={(e) => setServiceNote(e.target.value)}
                          placeholder={
                            selectedWaiterReason === "table_addons"
                              ? "مثال: مناديل، مياه، شوك، فحم..."
                              : "تفاصيل مختصرة (اختياري)..."
                          }
                          className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                        />
                      ) : null}

                      <button
                        type="button"
                        disabled={!selectedWaiterReason || serviceCooldownLeft > 0}
                        onClick={() => {
                          if (!selectedWaiterReason || serviceCooldownLeft > 0) return;
                          if (selectedWaiterReason === "check") {
                            handleWaiterCall("check_request", "طلب الحساب 🧾");
                          } else if (selectedWaiterReason === "table_addons") {
                            handleWaiterCall(
                              "general",
                              serviceNote.trim() || "إضافات للترابيزة"
                            );
                          } else {
                            handleWaiterCall(
                              "waiter",
                              serviceNote.trim() || "استفسار / مساعدة"
                            );
                          }
                        }}
                        className="w-full rounded-xl bg-amber-500 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        {serviceCooldownLeft > 0
                          ? `انتظر ${formatCooldown(serviceCooldownLeft)}`
                          : !selectedWaiterReason
                          ? "اختر سبب النداء أولاً"
                          : "إرسال النداء الآن"}
                      </button>

                      <p className="text-center text-[10px] text-zinc-500">
                        فترة تهدئة 3 دقائق بين كل نداء لمنع تكرار الطلبات
                      </p>
                    </div>
                  )}

                  {drawerTab === "addons" && (
                    <div className="space-y-3">
                      {quickAddOnItems.length === 0 ? (
                        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-center text-xs text-zinc-400">
                          لا توجد إضافات سريعة مفعلة حالياً من إدارة المطعم. يمكنك الطلب مباشرة من المنيو.
                        </div>
                      ) : (
                        <>
                          <p className="text-[11px] text-zinc-400">
                            اختر الإضافات المطلوبة وسيرد الكاشير باعتمادها مباشرة على فاتورة ترابيزة {tableNumber}:
                          </p>
                          <div className="space-y-2 max-h-56 overflow-y-auto">
                            {quickAddOnItems.map((it) => {
                              const qty = quickAddOnQty[it.id] || 0;
                              return (
                                <div
                                  key={it.id}
                                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2"
                                >
                                  <div className="min-w-0">
                                    <p className="text-xs font-black text-white truncate">{it.nameAr}</p>
                                    <p className="text-[11px] font-bold text-amber-400">{it.price} ج.م</p>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuickAddOnQty((p) => ({
                                          ...p,
                                          [it.id]: Math.max(0, (p[it.id] || 0) - 1),
                                        }))
                                      }
                                      className="h-7 w-7 rounded-lg bg-white/10 flex items-center justify-center text-xs font-bold"
                                    >
                                      -
                                    </button>
                                    <span className="w-5 text-center text-xs font-black">{qty}</span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setQuickAddOnQty((p) => ({
                                          ...p,
                                          [it.id]: (p[it.id] || 0) + 1,
                                        }))
                                      }
                                      className="h-7 w-7 rounded-lg bg-sky-500 text-zinc-950 flex items-center justify-center text-xs font-black"
                                    >
                                      +
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            disabled={quickAddOnTotal <= 0}
                            onClick={handlePaidAddOnSubmit}
                            className="w-full rounded-xl bg-sky-500 py-3 text-xs font-black text-zinc-950 disabled:opacity-45 hover:brightness-110 transition"
                          >
                            إرسال الإضافة للفاتورة ({quickAddOnTotal} ج.م)
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {drawerTab === "check" && (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-200">
                        {hasOpenTableSession
                          ? `إجمالي الفاتورة المفتوحة لترابيزة ${tableNumber}: ${openTableTotal} ج.م (${openTableOrders.length} دفعة)`
                          : `طلب تجهيز الحساب لترابيزة ${tableNumber}`}
                      </div>
                      <p className="text-xs font-bold text-zinc-300">اختر وسيلة الدفع المفضلة:</p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: "cash", label: "💵 كاش" },
                            { id: "instapay", label: "📱 إنستاباي" },
                            { id: "card", label: "💳 فيزا" },
                          ] as const
                        ).map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setCheckPayPref(pm.id)}
                            className={`rounded-xl border py-2.5 text-xs font-black transition ${
                              checkPayPref === pm.id
                                ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                                : "border-white/10 bg-white/5 text-zinc-400"
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleCheckRequest}
                        className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                      >
                        تأكيد طلب الحساب لترابيزة {tableNumber}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* AI Chef Recommender Modal */}
      <AnimatePresence>
        {isAiOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            onClick={() => setIsAiOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-[#111115] border border-amber-500/30 p-6 space-y-4 text-zinc-100"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-amber-400" />
                  <h3 className="text-base font-extrabold">مساعد سُفرة الذكي للترشيحات</h3>
                </div>
                <button onClick={() => setIsAiOpen(false)}>
                  <X className="h-5 w-5 text-zinc-400" />
                </button>
              </div>
              <p className="text-xs text-zinc-400">اختار مودك النهاردة وهنرشحلك أنسب وجبة:</p>
              <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                <button
                  onClick={() => setAiMood("grill")}
                  className={`rounded-xl py-2 border ${
                    aiMood === "grill"
                      ? "bg-amber-500 text-zinc-950 border-amber-500"
                      : "bg-white/5 border-white/10 text-zinc-300"
                  }`}
                >
                  🔥 مزاج مشويات
                </button>
                <button
                  onClick={() => setAiMood("quick")}
                  className={`rounded-xl py-2 border ${
                    aiMood === "quick"
                      ? "bg-amber-500 text-zinc-950 border-amber-500"
                      : "bg-white/5 border-white/10 text-zinc-300"
                  }`}
                >
                  🍔 سريع ولذيذ
                </button>
                <button
                  onClick={() => setAiMood("budget")}
                  className={`rounded-xl py-2 border ${
                    aiMood === "budget"
                      ? "bg-amber-500 text-zinc-950 border-amber-500"
                      : "bg-white/5 border-white/10 text-zinc-300"
                  }`}
                >
                  💰 اقتصادي
                </button>
              </div>

              <div className="space-y-2.5 pt-2">
                {menuItems
                  .filter((m) =>
                    aiMood === "grill"
                      ? m.categoryId === "grills"
                      : aiMood === "quick"
                      ? m.categoryId === "sandwiches"
                      : m.price <= 140
                  )
                  .slice(0, 2)
                  .map((rec) => (
                    <div
                      key={rec.id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 p-3"
                    >
                      <div>
                        <p className="text-sm font-bold text-white">{rec.nameAr}</p>
                        <p className="text-xs text-amber-400 font-bold">{rec.price} ج.م</p>
                      </div>
                      <button
                        onClick={() => {
                          quickAdd(rec);
                          setIsAiOpen(false);
                        }}
                        className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-zinc-950"
                      >
                        أضف للسلة
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Smart Cart & Security Checkout Drawer */}
      <AnimatePresence>
        {isCartOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm"
            onClick={() => setIsCartOpen(false)}
          >
            <motion.div
              initial={{ x: isAr ? -300 : 300 }}
              animate={{ x: 0 }}
              exit={{ x: isAr ? -300 : 300 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-[#111115] border-r border-white/10 text-zinc-100 h-full flex flex-col overflow-hidden"
            >
              <div className="flex items-center justify-between p-4 border-b border-white/10">
                <h3 className="text-lg font-extrabold flex items-center gap-2">
                  <ShoppingBag className="h-5 w-5 text-amber-400" />
                  سلة المشتريات ({orderType === "dine-in" ? `صالة — ترابيزة ${tableNumber}` : "دليفري"})
                </h3>
                <button onClick={() => setIsCartOpen(false)}>
                  <X className="h-5 w-5 text-zinc-400" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-5">
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center justify-center text-center py-12 px-4 space-y-4">
                    <div className="relative">
                      <span className="absolute -inset-2 rounded-3xl bg-amber-500/20 blur-xl" />
                      <div className="relative h-16 w-16 rounded-3xl border border-white/20 border-t-white/40 bg-white/[0.06] backdrop-blur-2xl flex items-center justify-center shadow-[0_16px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.25)]">
                        <ShoppingBag className="h-7 w-7 text-amber-400" />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-base font-black text-white">سلتك لسه فاضية!</h4>
                      <p className="text-xs text-zinc-400 max-w-[260px] leading-relaxed">
                        تصفح المنيو واختار أطباقك المفضلة، أو لو قاعد في الصالة تقدر تطلب الويتر بضغطة واحدة.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsCartOpen(false)}
                      className="rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 px-6 py-2.5 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition"
                    >
                      تصفح المنيو الآن
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Store Closed Notice */}
                    {isRestaurantClosedNow && (
                      <div className="rounded-2xl border border-rose-500/40 bg-rose-500/15 p-3.5 text-xs font-bold text-rose-200 space-y-1">
                        {isManuallyClosed ? (
                          <>
                            <p>⏸️ المطعم مغلق مؤقتاً الآن</p>
                            <p className="text-[11px] text-rose-300/90 font-normal">
                              تم إيقاف استقبال الطلبات مؤقتاً من الإدارة. يمكنك تصفح المنيو وسيتاح الطلب فور إعادة الفتح.
                            </p>
                          </>
                        ) : (
                          <>
                            <p>⏰ المطعم خارج ساعات العمل الرسمية حالياً</p>
                            <p className="text-[11px] text-rose-300/90 font-normal">
                              مواعيد العمل الرسمية من {restaurant.openTime || "10:00"} إلى {restaurant.closeTime || "02:00"}.
                            </p>
                          </>
                        )}
                      </div>
                    )}

                    {/* Free Gift Progress Bar (Configurable by Owner) */}
                    {restaurant.freeGiftEnabled !== false && (
                      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3 space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold">
                          <span className="text-amber-300">
                            {subtotal >= freeGiftThreshold
                              ? `🎁 مبروك! كسبت ${freeGiftName} مجاناً مع طلبك!`
                              : `🎁 فاضلك ${freeGiftThreshold - subtotal} ج.م وتاخد ${freeGiftName} مجاناً`}
                          </span>
                          <span className="text-amber-400">
                            {Math.min(100, Math.round((subtotal / freeGiftThreshold) * 100))}%
                          </span>
                        </div>
                        <div className="h-2 w-full rounded-full bg-black/40 overflow-hidden">
                          <div
                            style={{
                              width: `${Math.min(100, Math.round((subtotal / freeGiftThreshold) * 100))}%`,
                              backgroundColor: restaurant.primaryColor,
                            }}
                            className="h-full rounded-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    )}

                    {/* Cart Lines */}
                    <div className="space-y-3">
                      {cart.map((line) => (
                        <div
                          key={line.key}
                          className="rounded-2xl border border-white/10 bg-white/5 p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-bold text-white truncate">
                              {isAr ? line.item.nameAr : line.item.nameEn}
                            </p>
                            {line.selectedAddons.length > 0 && (
                              <p className="text-[11px] text-amber-400">
                                + {line.selectedAddons.map((a) => a.nameAr).join("، ")}
                              </p>
                            )}
                            {line.notes && (
                              <p className="text-[11px] text-zinc-400">ملاحظة: {line.notes}</p>
                            )}
                            <p className="text-xs font-bold text-zinc-300 mt-1">
                              {(line.item.price +
                                line.selectedAddons.reduce((a, b) => a + b.price, 0)) *
                                line.quantity}{" "}
                              ج.م
                            </p>
                          </div>
                          <div className="flex items-center gap-2 rounded-xl bg-zinc-900 p-1 border border-white/10">
                            <button
                              onClick={() => updateQty(line.key, -1)}
                              className="p-1 text-zinc-300 hover:text-white"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="text-xs font-extrabold w-4 text-center">
                              {line.quantity}
                            </span>
                            <button
                              onClick={() => updateQty(line.key, 1)}
                              className="p-1 text-amber-400 hover:text-amber-300"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Upsell Engine */}
                    {upsellItems.length > 0 && (
                      <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3.5 space-y-2.5">
                        <p className="text-xs font-extrabold text-emerald-300">
                          ✨ كمل وجبتك (إضافات ومشروبات مقترحة):
                        </p>
                        <div className="space-y-2">
                          {upsellItems.map((u) => (
                            <div
                              key={u.id}
                              className="flex items-center justify-between rounded-xl bg-black/30 px-3 py-2 text-xs"
                            >
                              <span className="font-semibold text-white">{u.nameAr}</span>
                              <button
                                onClick={() => quickAdd(u)}
                                className="rounded-lg bg-emerald-500 px-2.5 py-1 font-bold text-zinc-950"
                              >
                                +{u.price} ج.م
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Promo Code */}
                    <div className="space-y-1.5">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={promoInput}
                          onChange={(e) => setPromoInput(e.target.value)}
                          placeholder="كود الخصم (جرّب SOFRA15)"
                          className="flex-1 rounded-xl border border-white/10 bg-zinc-900 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                        />
                        <button
                          onClick={applyPromoCode}
                          className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-amber-400 hover:bg-white/15"
                        >
                          تطبيق
                        </button>
                      </div>
                      {appliedPromo && (
                        <p className="text-[11px] font-bold text-emerald-400">
                          ✓ تم تطبيق كود {appliedPromo.code} ({appliedPromo.percent}% خصم)
                          {appliedPromo.description ? ` — ${appliedPromo.description}` : ""}
                        </p>
                      )}
                    </div>

                    {/* Security & Order Type Specific Fields */}
                    {orderType === "dine-in" ? (
                      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/5 p-3.5 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-bold text-amber-300 flex items-center gap-1.5">
                            <ShieldCheck className="h-4 w-4" />
                            حماية أوردرات الصالة (GPS)
                          </span>
                          <button
                            type="button"
                            onClick={requestRealGps}
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                              gpsDistanceMeters !== null && gpsDistanceMeters <= restaurant.geofenceRadiusMeters
                                ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                : gpsDistanceMeters !== null
                                ? "bg-rose-500/20 text-rose-300 border border-rose-500/40"
                                : "bg-amber-500 text-zinc-950"
                            }`}
                          >
                            <Navigation className="h-3 w-3" />
                            {gpsLoading
                              ? "جاري التحديد..."
                              : gpsDistanceMeters === null
                              ? "تفعيل الـ GPS للتحقق"
                              : gpsDistanceMeters <= restaurant.geofenceRadiusMeters
                              ? `📍 داخل النطاق (${gpsDistanceMeters}م ✓)`
                              : `📍 خارج النطاق (${gpsDistanceMeters}م)`}
                          </button>
                        </div>
                        {gpsError && (
                          <p className="text-[11px] text-rose-300 font-semibold">{gpsError}</p>
                        )}
                        {gpsDistanceMeters !== null && gpsDistanceMeters > restaurant.geofenceRadiusMeters && (
                          <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 space-y-2">
                            <p className="text-[11px] font-bold text-rose-200 leading-relaxed">
                              معلش يا باشا أنت بره الصالة ({gpsDistanceMeters}م) — أنت مش موجود في الصالة فمعلش ارجع اطلب من جديد ولكن دليفري مش صالة.
                            </p>
                            <button
                              type="button"
                              onClick={() => {
                                setOrderType("delivery");
                                setSecurityError(null);
                              }}
                              className="w-full rounded-lg bg-sky-500 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                            >
                              تحويل الطلب إلى دليفري الآن 🛵
                            </button>
                          </div>
                        )}
                        {requiresTableSessionPin && (
                          <div className="rounded-xl border border-amber-400/45 bg-amber-500/10 p-3 space-y-2">
                            <p className="text-[11px] font-black text-amber-200 flex items-center gap-1.5">
                              <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
                              <span>ترابيزة {tableNumber} مشغولة حالياً — أدخل رمز الجلسة (4 أرقام)</span>
                            </p>
                            <p className="text-[10px] text-zinc-300 leading-relaxed">
                              يمكنك تصفح المنيو بحرية، ولإضافة أصناف على فاتورة نفس الترابيزة اطلب رمز الجلسة المكون من 4 أرقام من صاحب الطلب أو من الإيصال.
                            </p>
                            <input
                              type="text"
                              inputMode="numeric"
                              maxLength={4}
                              dir="ltr"
                              value={tableSessionPinInput}
                              onChange={(e) => {
                                setTableSessionPinInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                                setTableSessionPinError(null);
                              }}
                              placeholder="• • • •"
                              className="w-full rounded-xl border border-amber-400/50 bg-zinc-950 px-3 py-2.5 text-center font-mono text-lg font-black tracking-[0.4em] text-amber-300 focus:border-amber-300 focus:outline-none"
                            />
                            {tableSessionPinError && (
                              <p className="text-[10px] font-bold text-rose-300">{tableSessionPinError}</p>
                            )}
                          </div>
                        )}
                        {hasExplicitTableQr && !isRestaurantClosedNow && (
                          <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-zinc-400">محتاج مساعدة على الترابيزة؟</span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsCartOpen(false);
                                setDrawerTab("service");
                                setIsWaiterOpen(true);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-amber-300 hover:bg-white/15"
                            >
                              <Bell className="h-3 w-3" />
                              نداء الويتر / الفاتورة
                            </button>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="rounded-2xl border border-sky-500/25 bg-sky-500/5 p-3.5 space-y-2.5 text-xs">
                        <p className="font-bold text-sky-300 flex items-center gap-1.5">
                          <MapPin className="h-4 w-4" />
                          بيانات التوصيل (تأكيد هاتفي عبر الكاشير)
                        </p>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="الاسم بالكامل"
                          className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-white"
                        />
                        <div className="flex items-center gap-2" dir="ltr">
                          <span className="shrink-0 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-2 text-xs font-mono font-black text-amber-300">
                            +20
                          </span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={11}
                            value={customerPhone}
                            onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, "").slice(0, 11))}
                            placeholder="01234567890"
                            className="flex-1 rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 font-mono text-white"
                          />
                        </div>
                        {customerPhone.length > 0 && !/^01[0125]\d{8}$/.test(customerPhone) && (
                          <p className="text-[10px] font-bold text-rose-400">
                            الرقم لازم يكون 11 رقم ويبدأ بـ 010 أو 011 أو 012 أو 015 ({customerPhone.length}/11)
                          </p>
                        )}
                        {restaurant.deliveryZonesEnabled !== false && (
                          <div className="relative space-y-1.5">
                            <label className="block text-[11px] font-bold text-zinc-400">
                              منطقة التوصيل:
                            </label>
                            <button
                              type="button"
                              onClick={() => setZoneDropdownOpen(!zoneDropdownOpen)}
                              className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2.5 text-xs text-white flex items-center justify-between gap-2 hover:border-sky-500/50 transition"
                            >
                              <span className="flex items-center gap-1.5 font-bold truncate">
                                <MapPin className="h-3.5 w-3.5 text-sky-400 shrink-0" />
                                <span className="truncate">
                                  {isOtherZone
                                    ? "منطقة أخرى (يُحدد مع الكاشير)"
                                    : deliveryZoneObj?.nameAr || "اختر منطقة التوصيل"}
                                </span>
                              </span>
                              <span className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[10px] text-zinc-400 transition-transform ${
                                    zoneDropdownOpen ? "rotate-180 text-sky-400" : ""
                                  }`}
                                >
                                  ▼
                                </span>
                              </span>
                            </button>

                            {zoneDropdownOpen && (
                              <div className="rounded-2xl border border-white/15 border-t-white/25 bg-[#0F1219]/95 backdrop-blur-2xl p-1.5 shadow-[0_20px_50px_rgba(0,0,0,0.85)] space-y-1">
                                {restaurant.deliveryZones.map((z) => {
                                  const isSelected = z.id === selectedZoneId;
                                  return (
                                    <button
                                      key={z.id}
                                      type="button"
                                      onClick={() => {
                                        setSelectedZoneId(z.id);
                                        setZoneDropdownOpen(false);
                                      }}
                                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-right text-xs transition ${
                                        isSelected
                                          ? "bg-sky-500/20 border border-sky-500/40 text-sky-200 font-bold"
                                          : "text-zinc-200 hover:bg-white/[0.06] border border-transparent"
                                      }`}
                                    >
                                      <span className="truncate">{z.nameAr}</span>
                                      <span className="flex items-center gap-1.5 shrink-0">
                                        {restaurant.addDeliveryFeeToInvoice && z.fee > 0 && (
                                          <span className="rounded-md bg-white/5 px-2 py-0.5 text-[11px] font-mono font-bold text-amber-400">
                                            +{z.fee} ج.م
                                          </span>
                                        )}
                                        {isSelected && <Check className="h-3.5 w-3.5 text-sky-400 shrink-0" />}
                                      </span>
                                    </button>
                                  );
                                })}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedZoneId("other");
                                    setZoneDropdownOpen(false);
                                  }}
                                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-right text-xs transition border-t border-white/10 mt-1 pt-2.5 ${
                                    isOtherZone
                                      ? "bg-amber-500/20 border border-amber-500/40 text-amber-200 font-bold"
                                      : "text-zinc-200 hover:bg-white/[0.06] border border-transparent"
                                  }`}
                                >
                                  <span>📍 منطقة أخرى</span>
                                  {isOtherZone && <Check className="h-3.5 w-3.5 text-amber-400 shrink-0" />}
                                </button>
                              </div>
                            )}
                            {isOtherZone && (
                              <input
                                type="text"
                                value={otherZoneName}
                                onChange={(e) => setOtherZoneName(e.target.value)}
                                placeholder="اكتب اسم المنطقة أو الحي بتاعك..."
                                className="w-full rounded-xl border border-amber-500/40 bg-zinc-900 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                              />
                            )}
                          </div>
                        )}
                        <input
                          type="text"
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="العنوان بالتفصيل (اسم الشارع، رقم العمارة)"
                          className="w-full rounded-lg border border-white/10 bg-zinc-900 px-3 py-2 text-white"
                        />

                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={deliveryFloor}
                            onChange={(e) => setDeliveryFloor(e.target.value)}
                            placeholder="الدور"
                            className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-2 text-white"
                          />
                          <input
                            type="text"
                            value={deliveryApartment}
                            onChange={(e) => setDeliveryApartment(e.target.value)}
                            placeholder="الشقة"
                            className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-2 text-white"
                          />
                          <input
                            type="text"
                            value={deliveryLandmark}
                            onChange={(e) => setDeliveryLandmark(e.target.value)}
                            placeholder="علامة مميزة"
                            className="w-full rounded-lg border border-white/10 bg-zinc-900 px-2.5 py-2 text-white"
                          />
                        </div>

                        <DeliveryMapPicker
                          lat={deliveryLat}
                          lng={deliveryLng}
                          defaultLat={restaurant.latitude ?? 24.0889}
                          defaultLng={restaurant.longitude ?? 32.8998}
                          isAr={isAr}
                          onChange={({ lat, lng, mapUrl }) => {
                            setDeliveryLat(lat);
                            setDeliveryLng(lng);
                            setDeliveryMapUrl(mapUrl);
                            const restLat = restaurant.latitude ?? 24.0889;
                            const restLng = restaurant.longitude ?? 32.8998;
                            const meters = haversineMeters(lat, lng, restLat, restLng);
                            setDeliveryDistanceKm(Math.max(0.2, Number((meters / 1000).toFixed(1))));
                          }}
                        />

                        {/* Delivery GPS Distance & Estimated Fee Calculator (PRO + owner toggle) */}
                        {canUseDistancePricing && (
                        <div className="rounded-xl border border-sky-500/25 bg-black/35 p-3 space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-[11px] font-bold text-sky-200">
                              📍 حساب المسافة وسعر التوصيل التقريبي:
                            </span>
                            <button
                              type="button"
                              onClick={requestDeliveryGps}
                              className="inline-flex items-center gap-1 rounded-lg bg-sky-500 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                            >
                              <Navigation className="h-3 w-3" />
                              {deliveryGpsLoading ? "جاري التحديد..." : "تحديد موقعي"}
                            </button>
                          </div>
                          {deliveryGpsError && (
                            <p className="text-[10px] text-rose-300 font-semibold">{deliveryGpsError}</p>
                          )}
                          {deliveryDistanceKm !== null && estimatedDistanceFee !== null && (
                            <div className="rounded-lg bg-sky-500/10 border border-sky-500/30 p-2.5 space-y-1 text-[11px]">
                              <div className="flex items-center justify-between font-bold text-white">
                                <span>المسافة عن المطعم: ~{deliveryDistanceKm} كم</span>
                                <span className="text-amber-400">التوصيل التقريبي: ~{estimatedDistanceFee} ج.م</span>
                              </div>
                              <p className="text-[10px] text-zinc-400 leading-relaxed">
                                السعر تقريبي لحين اتصال مندوب الدليفري لتأكيد التوصيل والاتفاق عند الوصول (المطعم غير مسؤول عن تسعيرة التوصيل الخارجي).
                              </p>
                            </div>
                          )}
                        </div>
                        )}
                      </div>
                    )}

                    {/* Payment Method (Cash & InstaPay only) */}
                    <div className="space-y-2 text-xs">
                      <p className="font-bold text-zinc-300">طريقة الدفع:</p>
                      <div className="grid grid-cols-2 gap-2">
                        {[
                          ...(restaurant.acceptCash !== false
                            ? [{ id: "cash", label: "💵 كاش / محفظة كاش" }]
                            : []),
                          ...(restaurant.acceptInstapay !== false
                            ? [{ id: "instapay", label: "⚡ إنستاباي (InstaPay)" }]
                            : []),
                        ].map((pm) => (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => setPaymentMethod(pm.id as PaymentMethod)}
                            className={`rounded-xl border py-2.5 font-bold transition ${
                              paymentMethod === pm.id
                                ? "border-amber-500 bg-amber-500/15 text-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.18)]"
                                : "border-white/10 bg-white/5 text-zinc-300"
                            }`}
                          >
                            {pm.label}
                          </button>
                        ))}
                      </div>
                      {(orderType !== "dine-in" || paymentMethod === "instapay") && (
                        <p className="rounded-lg bg-white/5 border border-white/10 p-2 text-[11px] text-zinc-300">
                          بعد الضغط على <strong className="text-amber-400">تأكيد وإرسال الطلب</strong>، هتظهرلك شاشة بيانات الدفع ونسخ الرقم وإرسال سكرين الدفع على الواتساب مباشرة.
                        </p>
                      )}
                    </div>

                    {/* Totals Summary */}
                    <div className="rounded-2xl border border-white/10 bg-zinc-900/80 p-3.5 space-y-1.5 text-xs">
                      <div className="flex justify-between text-zinc-400">
                        <span>المجموع الفرعي</span>
                        <span>{subtotal} ج.م</span>
                      </div>
                      {discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-400 font-bold">
                          <span>خصم ({appliedPromo?.code})</span>
                          <span>-{discountAmount} ج.م</span>
                        </div>
                      )}
                      {vatAmount > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>ضريبة القيمة المضافة ({restaurant.vatRate}%)</span>
                          <span>{vatAmount} ج.م</span>
                        </div>
                      )}
                      {serviceAmount > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>الخدمة ({restaurant.serviceRate}%)</span>
                          <span>{serviceAmount} ج.م</span>
                        </div>
                      )}
                      {deliveryFee > 0 ? (
                        <div className="flex justify-between text-zinc-400">
                          <span>رسوم التوصيل (مضافة للفاتورة)</span>
                          <span>{deliveryFee} ج.م</span>
                        </div>
                      ) : (
                        orderType === "delivery" &&
                        estimatedDistanceFee !== null && (
                          <div className="flex justify-between text-sky-300 font-bold">
                            <span>توصيل تقريبي (للعميل فقط — ~{deliveryDistanceKm} كم)</span>
                            <span>~{estimatedDistanceFee} ج.م</span>
                          </div>
                        )
                      )}
                      <div className="flex justify-between text-base font-extrabold text-white pt-2 border-t border-white/10">
                        <span>الإجمالي النهائي</span>
                        <span className="text-amber-400">{grandTotal} ج.م</span>
                      </div>
                    </div>

                    {isDemoMode && lastGuestMenu && (
                      <div className="rounded-xl border border-rose-400/50 bg-rose-500/15 p-3 space-y-2 text-xs font-bold text-rose-100">
                        <div className="flex items-start gap-2">
                          <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                          <span>
                            أنت في المنيو التجريبي (المكان الغلط!) — هل كنت تقصد منيو{" "}
                            <strong>{lastGuestMenu.name}</strong>؟
                          </span>
                        </div>
                        <Link
                          href={`/m/${encodeURIComponent(lastGuestMenu.slug)}${
                            lastGuestMenu.tableNumber ? `?table=${lastGuestMenu.tableNumber}` : ""
                          }`}
                          className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                        >
                          <span>العودة إلى منيو {lastGuestMenu.name}</span>
                        </Link>
                      </div>
                    )}

                    {securityError && (
                      <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-bold text-rose-300">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{securityError}</span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {cart.length > 0 && (
                <div className="p-4 border-t border-white/10 bg-zinc-950">
                  {isRestaurantClosedNow ? (
                    <button
                      type="button"
                      onClick={() => setStoreClosedAck(false)}
                      className="w-full rounded-xl border border-rose-500/40 bg-rose-950/35 py-3.5 text-sm font-extrabold text-rose-300 opacity-85 hover:opacity-100 transition flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <span><AlertTriangle className="inline h-4 w-4 ml-1" /> المطعم مغلق مؤقتاً — اضغط للتفاصيل</span>
                    </button>
                  ) : isCashierOffline ? (
                    <div className="space-y-2">
                      <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-200 text-center">
                        الطلب الأونلاين متوقف مؤقتاً لأن الكاشير غير متصل حالياً — تقدر تتصفح المنيو وتطلب بالتليفون
                      </div>
                      {restaurantCallPhone ? (
                        <a
                          href={`tel:${restaurantCallPhone.replace(/\s+/g, "")}`}
                          className="w-full rounded-xl bg-emerald-500 py-3 text-sm font-black text-zinc-950 flex items-center justify-center gap-2 hover:brightness-110 transition"
                        >
                          <Phone className="h-4 w-4" />
                          <span>اطلب بالتليفون الآن ({restaurantCallPhone})</span>
                        </a>
                      ) : (
                        <button
                          type="button"
                          disabled
                          className="w-full rounded-xl border border-amber-500/30 bg-amber-950/30 py-3 text-xs font-extrabold text-amber-300 opacity-70 cursor-not-allowed"
                        >
                          الطلب الأونلاين متوقف مؤقتاً (الكاشير غير متصل)
                        </button>
                      )}
                    </div>
                  ) : restaurant.deliveryPaused && orderType === "delivery" ? (
                    <button
                      type="button"
                      onClick={() => setDeliveryPauseAck(false)}
                      className="w-full rounded-xl border border-rose-500/40 bg-rose-950/35 py-3.5 text-sm font-extrabold text-rose-300 opacity-85 hover:opacity-100 transition flex items-center justify-center gap-2 cursor-not-allowed"
                    >
                      <span><AlertTriangle className="inline h-4 w-4 ml-1" /> التوصيل متوقف مؤقتاً — اضغط للتفاصيل</span>
                    </button>
                  ) : (
                    <button
                      onClick={handlePlaceOrder}
                      className="w-full rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 py-3.5 text-sm font-extrabold text-zinc-950 shadow-lg"
                    >
                      {hasOpenTableSession && orderType === "dine-in"
                        ? `إرسال دفعة إضافية #${nextRoundNumber} لترابيزة ${tableNumber} (${grandTotal} ج.م)`
                        : `تأكيد وإرسال الطلب (${grandTotal} ج.م)`}
                    </button>
                  )}
                </div>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Demo Order Non-Real Confirmation Guard Modal */}
      <AnimatePresence>
        {demoConfirmModalOpen && isDemoMode && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
            onClick={() => setDemoConfirmModalOpen(false)}
          >
            <motion.div
              initial={{ scale: 0.92, opacity: 0, y: 12 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.92, opacity: 0, y: 12 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md rounded-3xl border border-amber-400/45 bg-zinc-950 p-6 text-center space-y-4 shadow-2xl overflow-hidden"
            >
              <div className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 select-none text-[10px] font-black tracking-widest text-amber-400/35 uppercase">
                DEMO PREVIEW ONLY — NOT A REAL ORDER
              </div>
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/40 bg-amber-500/15 text-amber-400">
                <AlertTriangle className="h-6 w-6" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-black text-white">
                  تنبيه: هذه معاينة تجريبية فقط
                </h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  لم يتم إرسال أو تأكيد أي طلب لمطعم حقيقي. هذا المنيو مخصص لأصحاب المطاعم لتجربة النظام محلياً فقط.
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                {lastGuestMenu && (
                  <Link
                    href={`/m/${encodeURIComponent(lastGuestMenu.slug)}${
                      lastGuestMenu.tableNumber ? `?table=${lastGuestMenu.tableNumber}` : ""
                    }`}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition shadow-lg"
                  >
                    <span>العودة إلى منيو {lastGuestMenu.name}</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDemoConfirmModalOpen(false);
                    executePlaceOrder();
                  }}
                  className="w-full rounded-xl border border-dashed border-amber-400/40 bg-amber-500/10 py-2.5 text-xs font-bold text-amber-200 hover:bg-amber-500/20 transition"
                >
                  متابعة المعاينة التجريبية (محلياً فقط)
                </button>
                <button
                  type="button"
                  onClick={() => setDemoConfirmModalOpen(false)}
                  className="w-full rounded-xl border border-white/10 bg-white/5 py-2 text-xs font-bold text-zinc-400 hover:text-white transition"
                >
                  إغلاق
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Real-time Top-Level Store Closed or Delivery Paused 3D Modal */}
      <AnimatePresence>
        {(isRestaurantClosedNow && !storeClosedAck) ||
        (!isRestaurantClosedNow && restaurant.deliveryPaused && orderType === "delivery" && !deliveryPauseAck) ? (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/65 backdrop-blur-md"
          >
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 16 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 16 }}
              className="relative w-full max-w-md rounded-3xl border border-amber-400/45 border-t-amber-300/70 bg-gradient-to-br from-[#1A1D26]/95 via-[#11131B]/95 to-rose-950/50 backdrop-blur-2xl p-6 text-center space-y-4 shadow-[0_30px_80px_rgba(0,0,0,0.88),inset_0_1px_0_rgba(255,255,255,0.25)]"
            >
              <button
                type="button"
                aria-label="إغلاق"
                onClick={() => {
                  if (isRestaurantClosedNow) setStoreClosedAck(true);
                  else setDeliveryPauseAck(true);
                }}
                className="absolute top-4 left-4 h-8 w-8 rounded-full border border-white/15 bg-white/5 flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="h-4 w-4" />
              </button>

              {isRestaurantClosedNow ? (
                <>
                  <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-2xl shadow-[0_0_24px_rgba(244,63,94,0.3)]">
                    {isManuallyClosed ? "⏸️" : "⏰"}
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-base font-black text-white">
                      {isManuallyClosed
                        ? isAr
                          ? "المطعم مغلق مؤقتاً الآن"
                          : "Restaurant Temporarily Closed"
                        : isAr
                          ? "المطعم خارج ساعات العمل الرسمية"
                          : "Outside Official Working Hours"}
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      {isManuallyClosed
                        ? isAr
                          ? "تم إيقاف استقبال الطلبات مؤقتاً من قِبل الإدارة. يمكنك تصفح المنيو الآن بحرية، وسيتاح إرسال الطلبات فور إعادة الفتح."
                          : "Ordering is temporarily paused by management. You can browse the menu and order once reopened."
                        : isAr
                          ? `مواعيد العمل الرسمية من ${restaurant.openTime || "10:00"} إلى ${restaurant.closeTime || "02:00"}. يمكنك تصفح المنيو الآن، وسيتاح الطلب في أوقات العمل.`
                          : `Official working hours are ${restaurant.openTime || "10:00"} to ${restaurant.closeTime || "02:00"}.`}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStoreClosedAck(true)}
                    className="w-full rounded-xl border border-white/15 bg-white/10 py-2.5 text-xs font-black text-white hover:bg-white/15 transition"
                  >
                    {isAr ? "تصفح المنيو فقط" : "Browse Menu Only"}
                  </button>
                </>
              ) : (
                <>
                  <div className="mx-auto h-14 w-14 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-2xl shadow-[0_0_24px_rgba(245,158,11,0.3)]">
                    🛵
                  </div>
                  <div className="space-y-1.5">
                    <h4 className="text-base font-black text-white">
                      خدمة التوصيل متوقفة مؤقتاً خلال ساعات الذروة 🛵
                    </h4>
                    <p className="text-xs text-zinc-300 leading-relaxed">
                      تم إيقاف طلبات <strong className="text-amber-300">التوصيل (الدليفري) مؤقتاً</strong> نظراً لضغط العمل في المطبخ وحرصاً على جودة الطلبات. يمكنك تصفح المنيو، أو الطلب داخل الصالة، أو المحاولة لاحقاً.
                    </p>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setOrderType("dine-in")}
                      className="flex-1 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                    >
                      اطلب صالة بدلاً من ذلك
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeliveryPauseAck(true)}
                      className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                    >
                      حسناً
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Post-Order 3D Glassmorphic Payment Details & WhatsApp Screenshot Modal */}
      <AnimatePresence>
        {paymentScreenOrder && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
            onClick={() => setPaymentScreenOrder(null)}
          >
            <motion.div
              initial={{ scale: 0.94, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.94, y: 16 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-white/15 border-t-white/30 bg-gradient-to-br from-[#161922] via-[#101218] to-[#0B0C10] p-6 space-y-5 text-zinc-100 shadow-[0_30px_80px_rgba(0,0,0,0.85)]"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    تم إرسال أوردر #{paymentScreenOrder.orderNumber} للكاشير
                  </span>
                  <h3 className="text-lg font-black text-white mt-1.5">
                    بيانات الدفع وإرسال السكرين
                  </h3>
                </div>
                <button
                  onClick={() => setPaymentScreenOrder(null)}
                  className="rounded-xl bg-white/5 p-2 text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4 flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-300">المبلغ المطلوب دفعه:</span>
                <span className="text-2xl font-black text-amber-400">
                  {paymentScreenOrder.total} ج.م
                </span>
              </div>

              {paymentScreenOrder.paymentMethod === "instapay" ? (
                <div className="rounded-2xl border border-purple-500/30 bg-purple-500/10 p-4 space-y-3">
                  <p className="text-xs font-bold text-purple-200">
                    ⚡ التحويل عبر إنستاباي (InstaPay):
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/50 border border-white/10 px-3 py-2.5">
                    <span dir="ltr" className="font-mono text-sm font-black text-white truncate">
                      {restaurant.instapayHandle}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(restaurant.instapayHandle);
                        setCopiedPayVal(true);
                        setTimeout(() => setCopiedPayVal(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-purple-500 px-3 py-1.5 text-xs font-black text-white shrink-0"
                    >
                      {copiedPayVal ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPayVal ? "تم النسخ" : "نسخ"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 space-y-3">
                  <p className="text-xs font-bold text-emerald-200">
                    💵 الدفع عبر محفظة الكاش / عند الاستلام:
                  </p>
                  {restaurant.cashAccountName && (
                    <p className="text-[11px] text-zinc-300">
                      اسم الحساب: <strong className="text-white">{restaurant.cashAccountName}</strong>
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 rounded-xl bg-black/50 border border-white/10 px-3 py-2.5">
                    <span dir="ltr" className="font-mono text-sm font-black text-white">
                      {restaurant.cashWalletNumber || "01012345678"}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(restaurant.cashWalletNumber || "01012345678");
                        setCopiedPayVal(true);
                        setTimeout(() => setCopiedPayVal(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-black text-zinc-950 shrink-0"
                    >
                      {copiedPayVal ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPayVal ? "تم النسخ" : "نسخ"}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5 pt-1">
                <a
                  href={`https://wa.me/${(restaurant.paymentWhatsapp || "201012345678").replace(/[^0-9]/g, "")}?text=${encodeURIComponent(
                    `مرحباً ${restaurant.nameAr}، ده سكرين الدفع الخاص بأوردر رقم #${paymentScreenOrder.orderNumber} بقيمة ${paymentScreenOrder.total} ج.م (${
                      paymentScreenOrder.paymentMethod === "instapay" ? "إنستاباي" : "كاش"
                    }).`
                  )}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full flex items-center justify-center gap-2 rounded-2xl bg-[#25D366] py-3.5 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                >
                  <MessageCircle className="h-4 w-4" />
                  إرسال سكرين الدفع عبر واتساب
                </a>
                <button
                  type="button"
                  onClick={() => setPaymentScreenOrder(null)}
                  className="w-full rounded-2xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                >
                  متابعة حالة الطلب لايف
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
