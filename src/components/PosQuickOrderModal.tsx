"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  MenuCategory,
  MenuItem,
  Order,
  OrderItem,
  OrderType,
  PaymentMethod,
  RestaurantConfig,
} from "@/lib/types";
import {
  X,
  Search,
  Plus,
  Minus,
  Trash2,
  Printer,
  Check,
  Utensils,
  ShoppingBag,
  Bike,
  WifiOff,
  Zap,
  Banknote,
  Smartphone,
  CreditCard,
  Eye,
  Percent,
  ShieldAlert,
  StickyNote,
  AlertTriangle,
} from "lucide-react";

const MODIFIER_CHIPS = [
  "بدون بصل",
  "بدون شطة",
  "زيادة صوص",
  "ملح خفيف",
  "سخن جداً",
  "تغليف منفصل",
] as const;

interface PosQuickOrderModalProps {
  open: boolean;
  onClose: () => void;
  inlineMode?: boolean;
  restaurant: RestaurantConfig;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  activeOrders?: Order[];
  isOnline: boolean;
  isPrinterReady: boolean;
  printerStatusLabel?: string;
  isDemoMode?: boolean;
  isManagerUnlocked?: boolean;
  onOpenPrinterModal: () => void;
  onOpenOccupiedTable?: (tableNumber: number) => void;
  preselectedTable?: number | null;
  onClearPreselectedTable?: () => void;
  lang?: "ar" | "en";
  onSubmitOrder: (
    orderInput: Omit<Order, "id" | "orderNumber" | "createdAt">,
    shouldPrint: boolean
  ) => Promise<void>;
}

export function PosQuickOrderModal({
  open,
  onClose,
  inlineMode = false,
  restaurant,
  categories,
  menuItems,
  activeOrders = [],
  isOnline,
  isPrinterReady,
  printerStatusLabel,
  isDemoMode = false,
  isManagerUnlocked = false,
  onOpenPrinterModal,
  onOpenOccupiedTable,
  preselectedTable = null,
  onClearPreselectedTable,
  lang = "ar",
  onSubmitOrder,
}: PosQuickOrderModalProps) {
  const isEn = lang === "en";
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [orderType, setOrderType] = useState<OrderType>("dine-in");
  const [tableNumber, setTableNumber] = useState<number>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [splitPaymentNote, setSplitPaymentNote] = useState("");
  const [cashTendered, setCashTendered] = useState<string>("");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    restaurant.deliveryZones[0]?.id || ""
  );
  const [customDeliveryFee, setCustomDeliveryFee] = useState<string>("");
  const [generalNotes, setGeneralNotes] = useState("");
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [editingNoteIdx, setEditingNoteIdx] = useState<number | null>(null);
  const [mobilePane, setMobilePane] = useState<"menu" | "cart">("menu");
  const [submitting, setSubmitting] = useState(false);

  // Discount + governance
  const [discountOpen, setDiscountOpen] = useState(false);
  const [discountType, setDiscountType] = useState<"fixed" | "percent">("fixed");
  const [discountValue, setDiscountValue] = useState<string>("");
  const [discountReason, setDiscountReason] = useState("");
  const [discountPin, setDiscountPin] = useState("");
  const [discountError, setDiscountError] = useState<string | null>(null);

  // Confirm close if cart non-empty & Preview overlay
  const [confirmCloseOpen, setConfirmCloseOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active !== false),
    [categories]
  );

  const occupiedTables = useMemo(() => {
    const set = new Set<number>();
    for (const o of activeOrders) {
      if (
        o.type === "dine-in" &&
        o.tableNumber &&
        o.status !== "completed" &&
        o.status !== "rejected"
      ) {
        set.add(o.tableNumber);
      }
    }
    return set;
  }, [activeOrders]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return menuItems.filter((item) => {
      if (selectedCategoryId !== "all" && item.categoryId !== selectedCategoryId) {
        return false;
      }
      if (!q) return true;
      return (
        item.nameAr.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q)
      );
    });
  }, [menuItems, selectedCategoryId, searchQuery]);

  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
    [cart]
  );

  const discountAmount = useMemo(() => {
    const raw = Math.max(0, Number(discountValue) || 0);
    if (!raw || subtotal <= 0) return 0;
    if (discountType === "percent") {
      return Math.min(subtotal, Math.round((subtotal * Math.min(100, raw)) / 100));
    }
    return Math.min(subtotal, Math.round(raw));
  }, [discountValue, discountType, subtotal]);

  const taxable = Math.max(0, subtotal - discountAmount);

  // Exact parity with tenant-sync/route.ts:
  // vatEnabled === true ? vatRate : 0; serviceEnabled !== false ? serviceRate : 0
  const vatAmount = useMemo(() => {
    if (restaurant.vatEnabled !== true || !restaurant.vatRate) return 0;
    return Math.round((taxable * Number(restaurant.vatRate)) / 100);
  }, [taxable, restaurant.vatEnabled, restaurant.vatRate]);

  const serviceAmount = useMemo(() => {
    if (
      orderType !== "dine-in" ||
      restaurant.serviceEnabled === false ||
      !restaurant.serviceRate
    ) {
      return 0;
    }
    return Math.round((taxable * Number(restaurant.serviceRate)) / 100);
  }, [taxable, orderType, restaurant.serviceEnabled, restaurant.serviceRate]);

  const selectedZone = useMemo(
    () => restaurant.deliveryZones.find((z) => z.id === selectedZoneId),
    [restaurant.deliveryZones, selectedZoneId]
  );

  const deliveryFee = useMemo(() => {
    if (orderType !== "delivery") return 0;
    if (customDeliveryFee.trim() !== "") {
      return Math.max(0, Math.round(Number(customDeliveryFee) || 0));
    }
    if (selectedZone) return selectedZone.fee;
    return restaurant.deliveryBaseFee || 0;
  }, [orderType, customDeliveryFee, selectedZone, restaurant.deliveryBaseFee]);

  const grandTotal = Math.max(0, taxable + vatAmount + serviceAmount + deliveryFee);

  const cashTenderedNum = Number(cashTendered) || 0;
  const cashChange =
    paymentMethod === "cash" && cashTenderedNum > 0
      ? cashTenderedNum - grandTotal
      : 0;

  const unavailableCartIds = useMemo(
    () => new Set(menuItems.filter((m) => m.available === false).map((m) => m.id)),
    [menuItems]
  );
  const hasUnavailableInCart = useMemo(
    () => cart.some((c) => unavailableCartIds.has(c.menuItemId)),
    [cart, unavailableCartIds]
  );

  const requiresManagerForDiscount = useMemo(() => {
    if (discountAmount <= 0 || isManagerUnlocked || isDemoMode) return false;
    const pct = subtotal > 0 ? (discountAmount / subtotal) * 100 : 0;
    return restaurant.cancelMode === "strict_otp" || pct > 15 || discountAmount > 100;
  }, [discountAmount, subtotal, isManagerUnlocked, isDemoMode, restaurant.cancelMode]);

  // Pre-select occupied table when coming from "➕ إضافة أصناف للطاولة"
  useEffect(() => {
    if (!preselectedTable || preselectedTable <= 0) return;
    setOrderType("dine-in");
    setTableNumber(preselectedTable);
    setMobilePane("menu");
    const t = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 80);
    return () => clearTimeout(t);
  }, [preselectedTable]);

  // Listen for global F9 confirm/print shortcut from /pos
  useEffect(() => {
    if (!open && !inlineMode) return;
    const onConfirmShortcut = () => {
      if (cart.length > 0 && !submitting && !hasUnavailableInCart) {
        void handleConfirm(isPrinterReady && !isDemoMode);
      }
    };
    window.addEventListener("sofra:pos-confirm-shortcut", onConfirmShortcut);
    return () => window.removeEventListener("sofra:pos-confirm-shortcut", onConfirmShortcut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inlineMode, cart.length, submitting, hasUnavailableInCart, isPrinterReady, isDemoMode]);

  // Auto-focus search on open
  useEffect(() => {
    if (!open) return;
    setConfirmCloseOpen(false);
    const t = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
    return () => clearTimeout(t);
  }, [open]);

  const requestClose = () => {
    if (inlineMode) return;
    if (cart.length > 0 && !confirmCloseOpen) {
      setConfirmCloseOpen(true);
      return;
    }
    setConfirmCloseOpen(false);
    onClose();
  };

  // Keyboard shortcuts: Esc to close (with confirm if cart non-empty), Ctrl+Enter to submit
  useEffect(() => {
    if (!open && !inlineMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (previewOpen) {
          e.preventDefault();
          setPreviewOpen(false);
          return;
        }
        if (!inlineMode) {
          e.preventDefault();
          requestClose();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (cart.length > 0 && !submitting && !hasUnavailableInCart) {
          void handleConfirm(isPrinterReady && !isDemoMode);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, inlineMode, cart.length, submitting, hasUnavailableInCart, confirmCloseOpen, previewOpen, isPrinterReady, isDemoMode]);

  if (!open && !inlineMode) return null;

  const addItem = (item: MenuItem) => {
    if (item.available === false) return;
    setCart((prev) => {
      const idx = prev.findIndex((c) => c.menuItemId === item.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
        return next;
      }
      return [
        ...prev,
        {
          menuItemId: item.id,
          nameAr: item.nameAr,
          nameEn: item.nameEn,
          unitPrice: item.price,
          quantity: 1,
          selectedAddons: [],
          notes: "",
        },
      ];
    });
  };

  const changeQty = (menuItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) =>
          c.menuItemId === menuItemId ? { ...c, quantity: c.quantity + delta } : c
        )
        .filter((c) => c.quantity > 0)
    );
  };

  const toggleItemModifier = (idx: number, chip: string) => {
    setCart((prev) =>
      prev.map((item, i) => {
        if (i !== idx) return item;
        const current = (item.notes || "")
          .split("،")
          .map((s) => s.trim())
          .filter(Boolean);
        const exists = current.includes(chip);
        const next = exists ? current.filter((c) => c !== chip) : [...current, chip];
        return { ...item, notes: next.join("، ") };
      })
    );
  };

  const setItemCustomNote = (idx: number, note: string) => {
    setCart((prev) => prev.map((item, i) => (i === idx ? { ...item, notes: note } : item)));
  };

  const clearCart = () => {
    setCart([]);
    setGeneralNotes("");
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
    setCustomDeliveryFee("");
    setCashTendered("");
    setSplitPaymentNote("");
    setDiscountValue("");
    setDiscountReason("");
    setDiscountPin("");
    setDiscountError(null);
    setDiscountOpen(false);
    setEditingNoteIdx(null);
    setConfirmCloseOpen(false);
  };

  const validateAndBuildOrder = (): Omit<Order, "id" | "orderNumber" | "createdAt"> | null => {
    setDiscountError(null);
    if (discountAmount > 0) {
      if (!discountReason.trim()) {
        setDiscountError("يرجى كتابة سبب الخصم (إلزامي)");
        return null;
      }
      if (requiresManagerForDiscount) {
        const isDemo = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
        const expectedPass = (restaurant.managerPasscode || "").trim();
        if (!isDemo && discountPin.trim() === "202600") {
          setDiscountError("غير مسموح باستخدام الرمز التجريبي لمطعم حقيقي");
          return null;
        }
        if (!expectedPass || discountPin.trim() !== expectedPass) {
          setDiscountError("الخصم يتطلب كود/باسورد المدير الصحيح");
          return null;
        }
      }
    }

    const noteParts: string[] = [];
    if (orderType === "takeaway") noteParts.push("تيك أواي");
    if (discountAmount > 0 && discountReason.trim()) {
      noteParts.push(`خصم (${discountAmount} ج.م): ${discountReason.trim()}`);
    }
    if (splitPaymentNote.trim()) {
      noteParts.push(`الدفع: ${splitPaymentNote.trim()}`);
    }
    if (generalNotes.trim()) noteParts.push(generalNotes.trim());

    return {
      type: orderType,
      tableNumber: orderType === "dine-in" ? tableNumber : undefined,
      status: "accepted",
      items: cart,
      subtotal,
      discountAmount,
      vatAmount,
      serviceAmount,
      deliveryFee,
      total: grandTotal,
      paymentMethod,
      customerName:
        orderType === "delivery"
          ? customerName.trim() || "عميل كاشير"
          : orderType === "takeaway"
            ? customerName.trim() || "تيك أواي"
            : undefined,
      customerPhone: orderType === "delivery" ? customerPhone.trim() || undefined : undefined,
      deliveryZone: orderType === "delivery" ? selectedZone?.nameAr : undefined,
      deliveryAddress: orderType === "delivery" ? deliveryAddress.trim() || undefined : undefined,
      generalNotes: noteParts.length > 0 ? noteParts.join(" — ") : undefined,
      securityVerified: {
        geofencePassed: true,
        pinPassed: true,
        otpPassed: true,
      },
    };
  };

  const handleConfirm = async (shouldPrint: boolean) => {
    if (cart.length === 0 || submitting || hasUnavailableInCart) return;
    const payload = validateAndBuildOrder();
    if (!payload) {
      setMobilePane("cart");
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitOrder(payload, shouldPrint);
      clearCart();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const totalCount = cart.reduce((s, c) => s + c.quantity, 0);
  const tableList = Array.from(
    { length: Math.min(Math.max(restaurant.tableCount || 8, 4), 24) },
    (_, i) => i + 1
  );

  const cardContent = (
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          inlineMode
            ? "w-full flex-1 min-h-[calc(100dvh-150px)] rounded-2xl border border-white/10 bg-[#11141B] shadow-[0_20px_50px_rgba(0,0,0,0.45)] flex flex-col overflow-hidden"
            : "w-full h-[100dvh] sm:h-[calc(100dvh-2rem)] md:h-[calc(100dvh-2.5rem)] max-w-[1440px] sm:rounded-3xl border border-white/10 bg-[#11141B] shadow-[0_32px_100px_rgba(0,0,0,0.92)] flex flex-col overflow-hidden"
        }
      >
        {/* Top Header (hidden in inlineMode so menu & cart have maximum clean workspace) */}
        {!inlineMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-5 py-2.5 sm:py-3 border-b border-white/10 bg-[#0B0D12] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center text-amber-400 shrink-0">
                <Zap className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2 truncate">
                  <span>طلب سريع (F2)</span>
                  <span className="hidden sm:inline-flex rounded-md border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-zinc-300">
                    Ctrl+Enter للإرسال
                  </span>
                  {!isOnline && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-300">
                      <WifiOff className="h-3 w-3" />
                      أوفلاين
                    </span>
                  )}
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">
                  {restaurant.nameAr} • إضافة فورية وتعديل وحساب الباقي
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenPrinterModal}
                className={`min-h-[44px] sm:min-h-[38px] flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                  isDemoMode
                    ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    : isPrinterReady
                    ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    : "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                }`}
              >
                <Printer className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">
                  {printerStatusLabel || (isPrinterReady ? "الطابعة جاهزة ✓" : "طابعة غير مربوطة")}
                </span>
                <span className="sm:hidden">{isPrinterReady ? "جاهزة" : "طابعة"}</span>
              </button>

              <button
                type="button"
                onClick={requestClose}
                className="min-h-[44px] min-w-[44px] sm:h-9 sm:w-9 sm:min-h-0 sm:min-w-0 rounded-xl border border-white/15 bg-white/5 flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white"
                title="إغلاق (ESC)"
                aria-label="إغلاق"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}

        {/* Pre-selected Table Add-on Banner */}
        {preselectedTable && orderType === "dine-in" && tableNumber === preselectedTable && (
          <div className="px-3.5 sm:px-4 py-2 bg-sky-500/15 border-b border-sky-400/35 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-black text-sky-200 flex items-center gap-1.5">
              <Utensils className="h-3.5 w-3.5 text-sky-300 shrink-0" />
              <span>
                {isEn
                  ? `Adding items to: Dine-in • Table ${preselectedTable}`
                  : `إضافة أصناف لـ: صالة • ترابيزة ${preselectedTable}`}
              </span>
            </span>
            {onClearPreselectedTable && (
              <button
                type="button"
                onClick={onClearPreselectedTable}
                className="rounded-lg border border-sky-300/35 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-sky-200 hover:bg-white/10"
              >
                {isEn ? "Dismiss" : "إلغاء التحديد"}
              </button>
            )}
          </div>
        )}

        {/* Confirm close banner if cart non-empty */}
        {confirmCloseOpen && (
          <div className="px-4 py-2.5 bg-amber-500/15 border-b border-amber-400/35 flex flex-wrap items-center justify-between gap-2 text-xs shrink-0">
            <span className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              السلة تحتوي على {totalCount} أصناف — هل تريد إغلاق الطلب السريع وتجاهل السلة؟
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmCloseOpen(false)}
                className="rounded-lg border border-white/15 bg-white/10 px-3 py-1.5 font-bold text-white"
              >
                تراجع
              </button>
              <button
                type="button"
                onClick={() => {
                  clearCart();
                  onClose();
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 font-black text-white"
              >
                نعم، إغلاق
              </button>
            </div>
          </div>
        )}

        {/* Mobile Tab Switcher (375px) */}
        <div className="flex lg:hidden border-b border-white/10 bg-zinc-950/70 p-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setMobilePane("menu")}
            className={`flex-1 min-h-[44px] rounded-xl text-xs font-black transition ${
              mobilePane === "menu"
                ? "bg-gradient-to-r from-emerald-500 to-emerald-400 text-zinc-950 shadow"
                : "bg-white/5 text-zinc-300 border border-white/10"
            }`}
          >
            الكتالوج ({filteredItems.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("cart")}
            className={`flex-1 min-h-[44px] rounded-xl text-xs font-black transition tabular-nums ${
              mobilePane === "cart"
                ? "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 shadow"
                : "bg-white/5 text-zinc-300 border border-white/10"
            }`}
          >
            السلة ({totalCount}) • {grandTotal} ج.م
          </button>
        </div>

        {/* Desktop 2-Column Split-Pane: Right (Catalog) + Left (Cart & Checkout) */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden">
          {/* RIGHT PANE (in RTL = first grid column): Sticky Search + Category Pills + Item Grid */}
          <section
            className={`${
              mobilePane === "menu" ? "flex" : "hidden lg:flex"
            } lg:col-span-7 flex-col min-h-0 border-b lg:border-b-0 lg:border-l border-emerald-500/15 bg-white/[0.015]`}
          >
            {/* Sticky Search + Category Pills */}
            <div className="p-3 sm:p-4 border-b border-white/10 bg-[#08120F]/90 space-y-2.5 shrink-0">
              <div className="relative">
                <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400" />
                <input
                  ref={searchInputRef}
                  data-pos-search-input="1"
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isEn ? "Search Arabic or English... (Ctrl+K)" : "ابحث بالعربي أو الإنجليزي... (Ctrl+K)"}
                  className="w-full min-h-[44px] rounded-xl border border-emerald-500/25 bg-zinc-950/90 pr-10 pl-9 py-2 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 h-7 w-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white"
                    aria-label="مسح البحث"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId("all")}
                  className={`shrink-0 min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-black border transition ${
                    selectedCategoryId === "all"
                      ? "border-amber-400/70 bg-amber-400 text-zinc-950 shadow"
                      : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  🍽️ الكل ({menuItems.length})
                </button>
                {activeCategories.map((cat) => {
                  const count = menuItems.filter((m) => m.categoryId === cat.id).length;
                  const active = selectedCategoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryId(cat.id)}
                      className={`shrink-0 min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold border transition ${
                        active
                          ? "border-amber-400/70 bg-amber-400 text-zinc-950 font-black shadow"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {cat.icon} {cat.nameAr} <span className="opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Item Grid */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-4 pb-20 sm:pb-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start">
              {filteredItems.map((item) => {
                const inCart = cart.find((c) => c.menuItemId === item.id);
                const disabled = item.available === false;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => addItem(item)}
                    className={`relative text-right rounded-2xl border p-2.5 sm:p-3 flex flex-col justify-between gap-2 transition active:scale-[0.97] min-h-[112px] ${
                      disabled
                        ? "border-rose-500/20 bg-zinc-900/60 opacity-50 cursor-not-allowed"
                        : inCart
                          ? "border-amber-400/70 bg-amber-500/10 shadow-[0_0_16px_rgba(245,158,11,0.1)]"
                          : "border-white/10 bg-[#0B0D12] hover:border-amber-400/40 hover:bg-white/[0.04]"
                    }`}
                  >
                    {inCart && (
                      <span className="absolute top-2 left-2 h-6 min-w-[24px] px-1.5 rounded-full bg-amber-400 text-zinc-950 text-xs font-black flex items-center justify-center shadow tabular-nums">
                        {inCart.quantity}
                      </span>
                    )}
                    <div className="flex items-start gap-2">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.nameAr}
                          className="h-12 w-12 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="h-12 w-12 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400 shrink-0">
                          <Utensils className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black text-white leading-snug line-clamp-2">
                          {item.nameAr}
                        </div>
                        {item.nameEn && (
                          <div className="text-[10px] text-zinc-500 truncate mt-0.5" dir="ltr">
                            {item.nameEn}
                          </div>
                        )}
                        {disabled && (
                          <span className="inline-block mt-1 rounded bg-rose-500/25 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-black text-rose-200">
                            نفد اليوم (مغلق)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1.5 border-t border-white/10 tabular-nums">
                      <span className="text-xs font-black text-amber-400">
                        {item.price} ج.م
                      </span>
                      <span className="h-7 w-7 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                        <Plus className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </button>
                );
              })}

              {filteredItems.length === 0 && (
                <div className="col-span-full py-12 text-center text-xs text-zinc-500">
                  لا توجد أصناف مطابقة للبحث.
                </div>
              )}
            </div>

            {/* Mobile Sticky Bottom Summary Dock */}
            {cart.length > 0 && (
              <div className="lg:hidden p-2.5 border-t border-emerald-500/25 bg-[#081310] flex items-center justify-between gap-2 shrink-0">
                <div className="text-xs tabular-nums">
                  <span className="text-zinc-400">الإجمالي ({totalCount} صنف): </span>
                  <strong className="text-amber-400 font-black">{grandTotal} ج.م</strong>
                </div>
                <button
                  type="button"
                  onClick={() => setMobilePane("cart")}
                  className="min-h-[44px] rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 text-xs font-black text-zinc-950"
                >
                  مراجعة وإرسال ←
                </button>
              </div>
            )}
          </section>

          {/* LEFT PANE (in RTL = second grid column): Cart, Modifiers, Table/Delivery, Discount, Cash Change & Submit */}
          <aside
            className={`${
              mobilePane === "cart" ? "flex" : "hidden lg:flex"
            } lg:col-span-5 bg-[#0B0D12] flex-col min-h-0`}
          >
            {/* Order Type + Table / Delivery Controls */}
            <div className="p-3 border-b border-white/10 space-y-2.5 shrink-0">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderType("dine-in")}
                  className={`min-h-[44px] sm:min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-xs font-black border transition ${
                    orderType === "dine-in"
                      ? "border-amber-400 bg-amber-400 text-zinc-950"
                      : "border-white/10 bg-white/5 text-zinc-300"
                  }`}
                >
                  <Utensils className="h-3.5 w-3.5" />
                  صالة
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType("takeaway")}
                  className={`min-h-[44px] sm:min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-xs font-black border transition ${
                    orderType === "takeaway"
                      ? "border-amber-400 bg-amber-400 text-zinc-950"
                      : "border-white/10 bg-white/5 text-zinc-300"
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  تيك أواي
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType("delivery")}
                  className={`min-h-[44px] sm:min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-xs font-black border transition ${
                    orderType === "delivery"
                      ? "border-amber-400 bg-amber-400 text-zinc-950"
                      : "border-white/10 bg-white/5 text-zinc-300"
                  }`}
                >
                  <Bike className="h-3.5 w-3.5" />
                  دليفري
                </button>
              </div>

              {orderType === "dine-in" && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 font-bold">
                    <span>اختر الترابيزة (مشغول بالبرتقالي):</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={tableNumber}
                      onChange={(e) => setTableNumber(Math.max(1, Number(e.target.value) || 1))}
                      className="w-16 rounded-lg border border-white/15 bg-zinc-950 px-2 py-1 text-center text-xs font-black text-amber-400 focus:border-amber-400 focus:outline-none tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-6 sm:grid-cols-8 gap-1">
                    {tableList.map((num) => {
                      const isOccupied = occupiedTables.has(num);
                      const isSelected = tableNumber === num;
                      return (
                        <button
                          key={num}
                          type="button"
                          onClick={() => setTableNumber(num)}
                          title={isOccupied ? `ترابيزة ${num} — مشغولة (سيتم دمج الأصناف الجديدة تلقائياً في فاتورتها)` : `ترابيزة ${num} — متاحة`}
                          className={`rounded-lg py-1.5 text-[11px] font-black border transition tabular-nums ${
                            isSelected
                              ? "border-amber-400 bg-amber-400 text-zinc-950"
                              : isOccupied
                                ? "border-amber-500/45 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25"
                                : "border-white/10 bg-white/[0.04] text-zinc-300 hover:border-amber-400/40"
                          }`}
                        >
                          {num}
                        </button>
                      );
                    })}
                  </div>
                  {occupiedTables.has(tableNumber) && (
                    <div className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-sky-200 leading-snug">
                        ➕ إضافة على طاولة #{tableNumber} المفتوحة — سيتم دمج الأصناف في الفاتورة الحالية وطباعة تذكرة الإضافة فقط للمطبخ.
                      </span>
                      {onOpenOccupiedTable && (
                        <button
                          type="button"
                          onClick={() => onOpenOccupiedTable(tableNumber)}
                          className="shrink-0 rounded-lg border border-sky-300/40 bg-sky-500/20 px-2 py-1 text-[10px] font-black text-sky-100 hover:bg-sky-500/30 transition"
                        >
                          فتح الفاتورة
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {orderType === "takeaway" && (
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="اسم العميل (اختياري)..."
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              )}

              {orderType === "delivery" && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اسم العميل"
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="رقم الموبايل"
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  {restaurant.deliveryZones.length > 0 && (
                    <select
                      value={selectedZoneId}
                      onChange={(e) => {
                        setSelectedZoneId(e.target.value);
                        setCustomDeliveryFee("");
                      }}
                      className="rounded-xl border border-white/10 bg-zinc-950 px-2 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    >
                      {restaurant.deliveryZones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.nameAr} (+{z.fee} ج.م)
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="number"
                    min={0}
                    dir="ltr"
                    value={customDeliveryFee}
                    onChange={(e) => setCustomDeliveryFee(e.target.value)}
                    placeholder={`توصيل (${selectedZone?.fee ?? restaurant.deliveryBaseFee ?? 0} ج.م)`}
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-amber-300 font-mono focus:border-amber-400 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="العنوان بالتفصيل"
                    className="col-span-2 rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              )}
            </div>

            {/* Cart Items + Per-Item Modifiers */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 text-zinc-500 text-xs space-y-2">
                  <ShoppingBag className="h-8 w-8 opacity-40 text-emerald-400" />
                  <p>اضغط على أي صنف لإضافته للسلة فوراً</p>
                </div>
              ) : (
                cart.map((c, idx) => (
                  <div
                    key={c.menuItemId}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-bold text-white truncate">
                          {c.nameAr}
                        </div>
                        <div className="text-[11px] text-amber-400 font-bold tabular-nums">
                          {c.unitPrice * c.quantity} ج.م
                          {c.notes ? (
                            <span className="text-emerald-300 font-normal"> • {c.notes}</span>
                          ) : null}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingNoteIdx(editingNoteIdx === idx ? null : idx)
                          }
                          title="ملاحظة / تعديل الصنف"
                          className={`h-8 w-8 rounded-lg border flex items-center justify-center transition ${
                            editingNoteIdx === idx || c.notes
                              ? "border-amber-400/50 bg-amber-500/15 text-amber-300"
                              : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                          }`}
                        >
                          <StickyNote className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => changeQty(c.menuItemId, -1)}
                          className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center text-zinc-200 hover:bg-rose-500/20"
                          aria-label="تقليل الكمية"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="w-6 text-center text-xs font-black text-white tabular-nums">
                          {c.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => changeQty(c.menuItemId, 1)}
                          className="h-8 w-8 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center text-zinc-200 hover:bg-emerald-500/20"
                          aria-label="زيادة الكمية"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {editingNoteIdx === idx && (
                      <div className="pt-1.5 border-t border-white/10 space-y-1.5">
                        <div className="flex flex-wrap gap-1">
                          {MODIFIER_CHIPS.map((chip) => {
                            const active = (c.notes || "").includes(chip);
                            return (
                              <button
                                key={chip}
                                type="button"
                                onClick={() => toggleItemModifier(idx, chip)}
                                className={`rounded-lg px-2 py-1 text-[10px] font-bold border transition ${
                                  active
                                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                                    : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25"
                                }`}
                              >
                                {chip}
                              </button>
                            );
                          })}
                        </div>
                        <input
                          type="text"
                          value={c.notes || ""}
                          onChange={(e) => setItemCustomNote(idx, e.target.value)}
                          placeholder="ملاحظة خاصة للصنف..."
                          className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-white focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {/* Footer: Notes, Discount, Payment + Change Calc, Totals & Honest Print Actions */}
            <div className="p-3 border-t border-emerald-500/20 bg-black/50 space-y-2 shrink-0">
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder="ملاحظة للمطبخ (اختياري)..."
                  className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setDiscountOpen((v) => !v)}
                  className={`shrink-0 flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold transition ${
                    discountAmount > 0 || discountOpen
                      ? "border-amber-400/60 bg-amber-500/15 text-amber-300"
                      : "border-white/10 bg-white/5 text-zinc-300 hover:text-white"
                  }`}
                >
                  <Percent className="h-3.5 w-3.5" />
                  خصم
                </button>
              </div>

              {/* Optional Discount + Governance */}
              {discountOpen && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-2.5 space-y-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    <select
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as "fixed" | "percent")}
                      className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-[11px] font-bold text-white"
                    >
                      <option value="fixed">مبلغ (ج.م)</option>
                      <option value="percent">نسبة (%)</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      dir="ltr"
                      value={discountValue}
                      onChange={(e) => setDiscountValue(e.target.value)}
                      placeholder={discountType === "percent" ? "مثال: 10%" : "مثال: 25"}
                      className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-xs font-mono text-amber-300"
                    />
                    <input
                      type="text"
                      value={discountReason}
                      onChange={(e) => setDiscountReason(e.target.value)}
                      placeholder="سبب الخصم *"
                      className="rounded-lg border border-white/15 bg-zinc-950 px-2 py-1.5 text-[11px] text-white"
                    />
                  </div>
                  {requiresManagerForDiscount && (
                    <div className="flex items-center gap-2">
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                      <input
                        type="password"
                        dir="ltr"
                        value={discountPin}
                        onChange={(e) => setDiscountPin(e.target.value)}
                        placeholder="كود/باسورد المدير لاعتماد الخصم"
                        className="flex-1 rounded-lg border border-amber-400/40 bg-zinc-950 px-2.5 py-1 text-[11px] font-mono text-amber-300"
                      />
                    </div>
                  )}
                  {discountError && (
                    <p className="text-[11px] font-bold text-rose-400">{discountError}</p>
                  )}
                </div>
              )}

              {/* Payment Method + Cash Change Calculator */}
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("cash")}
                  className={`min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold border ${
                    paymentMethod === "cash"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  كاش
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("card")}
                  className={`min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold border ${
                    paymentMethod === "card"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  فيزا / بطاقة
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("instapay")}
                  className={`min-h-[38px] flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold border ${
                    paymentMethod === "instapay"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  إنستاباي
                </button>
              </div>

              {paymentMethod === "cash" && grandTotal > 0 && (
                <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-2.5 py-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="text-zinc-300 font-bold">حاسبة الباقي:</span>
                    <div className="flex items-center gap-1">
                      {[100, 200, 500].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          onClick={() => setCashTendered(String(bill))}
                          className="rounded-md border border-white/15 bg-white/5 px-1.5 py-0.5 text-[10px] font-mono font-bold text-zinc-200 hover:bg-emerald-500/20"
                        >
                          {bill}
                        </button>
                      ))}
                      <input
                        type="number"
                        min={0}
                        dir="ltr"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder="المدفوع"
                        className="w-20 rounded-lg border border-white/15 bg-zinc-950 px-2 py-1 text-center text-[11px] font-mono font-black text-emerald-300"
                      />
                    </div>
                  </div>
                  {cashTenderedNum > 0 && (
                    <div className="flex justify-between text-[11px] font-black tabular-nums">
                      <span className="text-zinc-400">الباقي للعميل:</span>
                      <span className={cashChange >= 0 ? "text-emerald-300" : "text-rose-400"}>
                        {cashChange >= 0 ? `${cashChange} ج.م` : `ناقص ${Math.abs(cashChange)} ج.م`}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <input
                type="text"
                value={splitPaymentNote}
                onChange={(e) => setSplitPaymentNote(e.target.value)}
                placeholder="ملاحظة دفع مقسّم / مرجع (اختياري)..."
                className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-300 placeholder:text-zinc-600 focus:border-amber-400 focus:outline-none"
              />

              {/* Totals Breakdown */}
              <div className="space-y-0.5 text-xs border-t border-white/10 pt-2 tabular-nums">
                <div className="flex justify-between text-zinc-400">
                  <span>المجموع الفرعي</span>
                  <span>{subtotal} ج.م</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between text-emerald-300">
                    <span>الخصم</span>
                    <span>-{discountAmount} ج.م</span>
                  </div>
                )}
                {vatAmount > 0 && (
                  <div className="flex justify-between text-zinc-400">
                    <span>الضريبة ({restaurant.vatRate}%)</span>
                    <span>{vatAmount} ج.م</span>
                  </div>
                )}
                {serviceAmount > 0 && (
                  <div className="flex justify-between text-zinc-400">
                    <span>الخدمة ({restaurant.serviceRate}%)</span>
                    <span>{serviceAmount} ج.م</span>
                  </div>
                )}
                {deliveryFee > 0 && (
                  <div className="flex justify-between text-zinc-400">
                    <span>رسوم التوصيل</span>
                    <span>{deliveryFee} ج.م</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black text-white pt-1">
                  <span>الإجمالي النهائي</span>
                  <span className="text-amber-400">{grandTotal} ج.م</span>
                </div>
              </div>

              {hasUnavailableInCart && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-2 text-[11px] text-rose-200 flex items-center justify-between gap-2">
                  <span>يوجد صنف نافد في السلة</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) => prev.filter((c) => !unavailableCartIds.has(c.menuItemId)))
                    }
                    className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-black text-white shrink-0"
                  >
                    إزالة
                  </button>
                </div>
              )}

              {/* Honest Print & Submit Actions */}
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={cart.length === 0 || submitting || hasUnavailableInCart}
                  onClick={() => handleConfirm(true)}
                  className="flex-1 min-h-[44px] flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.99] tabular-nums"
                >
                  <Printer className="h-4 w-4" />
                  <span>
                    {isDemoMode
                      ? `إنشاء وطباعة (${grandTotal} ج.م)`
                      : isPrinterReady
                        ? `إنشاء وطباعة (${grandTotal} ج.م)`
                        : `إنشاء (طابعة غير مربوطة)`}
                  </span>
                </button>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    title="مسح السلة"
                    className="min-h-[44px] px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={cart.length === 0 || submitting || hasUnavailableInCart}
                  onClick={() => handleConfirm(false)}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>إنشاء فقط</span>
                </button>
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={() => setPreviewOpen(true)}
                  className="min-h-[40px] flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 text-[11px] font-bold text-zinc-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Eye className="h-3.5 w-3.5 text-amber-400" />
                  <span>معاينة</span>
                </button>
              </div>
            </div>
          </aside>
        </div>

        {/* Built-in Receipt Preview Overlay */}
        {previewOpen && (
          <div
            className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setPreviewOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl bg-white text-zinc-950 p-5 space-y-3 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-dashed border-zinc-400 pb-2">
                <h3 className="text-sm font-black">معاينة الفاتورة — {restaurant.nameAr}</h3>
                <button
                  type="button"
                  onClick={() => setPreviewOpen(false)}
                  className="rounded-lg bg-zinc-200 p-1 text-zinc-700 hover:bg-zinc-300"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="text-xs space-y-1 border-b border-dashed border-zinc-300 pb-2">
                <div>
                  النوع:{" "}
                  <strong>
                    {orderType === "dine-in"
                      ? `صالة (ترابيزة ${tableNumber})`
                      : orderType === "delivery"
                        ? "دليفري"
                        : "تيك أواي"}
                  </strong>
                </div>
                {cart.map((c) => (
                  <div key={c.menuItemId} className="flex justify-between tabular-nums">
                    <span>
                      {c.quantity}× {c.nameAr}
                      {c.notes ? ` (${c.notes})` : ""}
                    </span>
                    <strong>{c.unitPrice * c.quantity} ج.م</strong>
                  </div>
                ))}
              </div>
              <div className="text-xs space-y-1 tabular-nums">
                <div className="flex justify-between">
                  <span>المجموع الفرعي</span>
                  <span>{subtotal} ج.م</span>
                </div>
                {discountAmount > 0 && (
                  <div className="flex justify-between">
                    <span>الخصم</span>
                    <span>-{discountAmount} ج.م</span>
                  </div>
                )}
                {vatAmount > 0 && (
                  <div className="flex justify-between">
                    <span>الضريبة ({restaurant.vatRate}%)</span>
                    <span>{vatAmount} ج.م</span>
                  </div>
                )}
                {serviceAmount > 0 && (
                  <div className="flex justify-between">
                    <span>الخدمة ({restaurant.serviceRate}%)</span>
                    <span>{serviceAmount} ج.م</span>
                  </div>
                )}
                {deliveryFee > 0 && (
                  <div className="flex justify-between">
                    <span>التوصيل</span>
                    <span>{deliveryFee} ج.م</span>
                  </div>
                )}
                <div className="flex justify-between text-sm font-black border-t border-zinc-300 pt-1.5">
                  <span>الإجمالي</span>
                  <span>{grandTotal} ج.م</span>
                </div>
              </div>
              <p className="text-[10px] text-center text-zinc-500 border-t border-dashed border-zinc-300 pt-2">
                إيصال تشغيلي غير ضريبي
              </p>
            </div>
          </div>
        )}
      </div>
  );

  if (inlineMode) {
    return cardContent;
  }

  return (
    <div
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label="الطلب السريع F2"
      className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center sm:p-3 md:p-5"
      onClick={requestClose}
    >
      {cardContent}
    </div>
  );
}
