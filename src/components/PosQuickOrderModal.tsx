"use client";

import React, { useMemo, useState } from "react";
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
} from "lucide-react";

interface PosQuickOrderModalProps {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantConfig;
  categories: MenuCategory[];
  menuItems: MenuItem[];
  isOnline: boolean;
  isPrinterReady: boolean;
  printerStatusLabel?: string;
  isDemoMode?: boolean;
  onOpenPrinterModal: () => void;
  onSubmitOrder: (
    orderInput: Omit<Order, "id" | "orderNumber" | "createdAt">,
    shouldPrint: boolean
  ) => Promise<void>;
}

export function PosQuickOrderModal({
  open,
  onClose,
  restaurant,
  categories,
  menuItems,
  isOnline,
  isPrinterReady,
  printerStatusLabel,
  isDemoMode = false,
  onOpenPrinterModal,
  onSubmitOrder,
}: PosQuickOrderModalProps) {
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [orderType, setOrderType] = useState<OrderType>("dine-in");
  const [tableNumber, setTableNumber] = useState<number>(1);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [selectedZoneId, setSelectedZoneId] = useState<string>(
    restaurant.deliveryZones[0]?.id || ""
  );
  const [generalNotes, setGeneralNotes] = useState("");
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [mobilePane, setMobilePane] = useState<"menu" | "cart">("menu");
  const [submitting, setSubmitting] = useState(false);

  const activeCategories = useMemo(
    () => categories.filter((c) => c.active !== false),
    [categories]
  );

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

  const vatAmount = useMemo(() => {
    if (!restaurant.vatEnabled || !restaurant.vatRate) return 0;
    return Math.round((subtotal * restaurant.vatRate) / 100);
  }, [subtotal, restaurant.vatEnabled, restaurant.vatRate]);

  const serviceAmount = useMemo(() => {
    if (orderType !== "dine-in" || !restaurant.serviceEnabled || !restaurant.serviceRate) {
      return 0;
    }
    return Math.round((subtotal * restaurant.serviceRate) / 100);
  }, [subtotal, orderType, restaurant.serviceEnabled, restaurant.serviceRate]);

  const selectedZone = useMemo(
    () => restaurant.deliveryZones.find((z) => z.id === selectedZoneId),
    [restaurant.deliveryZones, selectedZoneId]
  );

  const deliveryFee = useMemo(() => {
    if (orderType !== "delivery") return 0;
    if (selectedZone) return selectedZone.fee;
    return restaurant.deliveryBaseFee || 0;
  }, [orderType, selectedZone, restaurant.deliveryBaseFee]);

  const grandTotal = subtotal + vatAmount + serviceAmount + deliveryFee;

  const unavailableCartIds = useMemo(
    () => new Set(menuItems.filter((m) => m.available === false).map((m) => m.id)),
    [menuItems]
  );
  const hasUnavailableInCart = useMemo(
    () => cart.some((c) => unavailableCartIds.has(c.menuItemId)),
    [cart, unavailableCartIds]
  );

  if (!open) return null;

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

  const clearCart = () => {
    setCart([]);
    setGeneralNotes("");
    setCustomerName("");
    setCustomerPhone("");
    setDeliveryAddress("");
  };

  const handleConfirm = async (shouldPrint: boolean) => {
    if (cart.length === 0 || submitting || hasUnavailableInCart) return;
    setSubmitting(true);
    try {
      await onSubmitOrder(
        {
          type: orderType,
          tableNumber: orderType === "dine-in" ? tableNumber : undefined,
          status: "accepted",
          items: cart,
          subtotal,
          discountAmount: 0,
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
          generalNotes:
            orderType === "takeaway"
              ? `تيك أواي${generalNotes.trim() ? ` — ${generalNotes.trim()}` : ""}`
              : generalNotes.trim() || undefined,
          securityVerified: {
            geofencePassed: true,
            pinPassed: true,
            otpPassed: true,
          },
        },
        shouldPrint
      );
      clearCart();
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const totalCount = cart.reduce((s, c) => s + c.quantity, 0);
  const tableList = Array.from(
    { length: Math.min(Math.max(restaurant.tableCount || 8, 4), 16) },
    (_, i) => i + 1
  );

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="fixed inset-x-2.5 top-2.5 bottom-24 sm:inset-x-4 sm:top-4 sm:bottom-20 md:inset-x-6 md:top-5 md:bottom-20 rounded-3xl border border-white/20 border-t-white/35 bg-[#0C0E15] shadow-[0_32px_100px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.2)] flex flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b border-white/10 bg-white/[0.03]">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400">
              <Zap className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                طلب كاشير سريع (Quick POS)
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-300">
                    <WifiOff className="h-3 w-3" />
                    أوفلاين — حفظ محلي وطباعة فورية
                  </span>
                )}
              </h2>
              <p className="text-[11px] text-zinc-400">
                اختر الأصناف بضغطة واحدة — يقبل الأوردر ويطبع البون فوراً حتى بدون إنترنت
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenPrinterModal}
              className={`flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                isDemoMode
                  ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                  : isPrinterReady
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  : "border-rose-500/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
              }`}
            >
              <Printer className="h-3.5 w-3.5" />
              <span>{printerStatusLabel || (isPrinterReady ? "الطابعة جاهزة ✓" : "ربط الطابعة")}</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="h-9 w-9 rounded-xl border border-white/15 bg-white/5 flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white"
              title="إغلاق (ESC)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Mobile Switcher */}
        <div className="flex lg:hidden border-b border-white/10 bg-zinc-950/60 p-1.5 gap-1.5">
          <button
            type="button"
            onClick={() => setMobilePane("menu")}
            className={`flex-1 rounded-xl py-2 text-xs font-black ${
              mobilePane === "menu"
                ? "bg-amber-500 text-zinc-950"
                : "bg-white/5 text-zinc-300"
            }`}
          >
            الأقسام والمنيو ({filteredItems.length})
          </button>
          <button
            type="button"
            onClick={() => setMobilePane("cart")}
            className={`flex-1 rounded-xl py-2 text-xs font-black ${
              mobilePane === "cart"
                ? "bg-amber-500 text-zinc-950"
                : "bg-white/5 text-zinc-300"
            }`}
          >
            الفاتورة ({totalCount}) • {grandTotal} ج.م
          </button>
        </div>

        {/* 3-Column Body: Categories on LEFT, Menu in CENTER, Cart/Receipt on RIGHT */}
        <div
          dir="ltr"
          className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 overflow-hidden"
        >
          {/* LEFT COLUMN: Categories */}
          <aside
            dir="rtl"
            className={`${
              mobilePane === "menu" ? "flex" : "hidden lg:flex"
            } lg:col-span-2 border-b lg:border-b-0 lg:border-r border-white/10 bg-black/25 p-2.5 flex-row lg:flex-col gap-1.5 overflow-x-auto flex-nowrap touch-pan-x lg:overflow-y-auto shrink-0`}
          >
            <button
              type="button"
              onClick={() => setSelectedCategoryId("all")}
              className={`shrink-0 flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-black text-right border active:scale-[0.98] ${
                selectedCategoryId === "all"
                  ? "border-amber-400/60 bg-amber-500 text-zinc-950 shadow-lg"
                  : "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10"
              }`}
            >
              <span>🍽️ كل الأصناف</span>
              <span className="text-[10px] opacity-80">{menuItems.length}</span>
            </button>

            {activeCategories.map((cat) => {
              const count = menuItems.filter((m) => m.categoryId === cat.id).length;
              const active = selectedCategoryId === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`shrink-0 flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs font-bold text-right border active:scale-[0.98] ${
                    active
                      ? "border-amber-400/60 bg-amber-500 text-zinc-950 font-black shadow-lg"
                      : "border-white/10 bg-white/[0.04] text-zinc-200 hover:bg-white/10"
                  }`}
                >
                  <span className="truncate">
                    {cat.icon} {cat.nameAr}
                  </span>
                  <span className="text-[10px] opacity-80">{count}</span>
                </button>
              );
            })}
          </aside>

          {/* CENTER COLUMN: Search + Menu Grid */}
          <section
            dir="rtl"
            className={`${
              mobilePane === "menu" ? "flex" : "hidden lg:flex"
            } lg:col-span-6 flex-col min-h-0 p-3 sm:p-4 bg-white/[0.015]`}
          >
            <div className="relative mb-3 shrink-0">
              <Search className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-zinc-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم الصنف بسرعة..."
                className="w-full rounded-xl border border-white/15 bg-zinc-950/90 pr-10 pl-8 py-2.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2.5 content-start pb-2">
              {filteredItems.map((item) => {
                const inCart = cart.find((c) => c.menuItemId === item.id);
                const disabled = item.available === false;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => addItem(item)}
                    className={`relative text-right rounded-2xl border p-2.5 flex flex-col justify-between gap-2 active:scale-[0.97] ${
                      disabled
                        ? "border-white/5 bg-zinc-900/50 opacity-45 cursor-not-allowed"
                        : inCart
                          ? "border-amber-400/60 bg-amber-500/15 shadow-[0_0_20px_rgba(245,158,11,0.12)]"
                          : "border-white/10 bg-white/[0.04] hover:border-white/25 hover:bg-white/[0.08]"
                    }`}
                  >
                    {inCart && (
                      <span className="absolute top-2 left-2 h-6 min-w-[24px] px-1.5 rounded-full bg-amber-500 text-zinc-950 text-xs font-black flex items-center justify-center shadow">
                        {inCart.quantity}
                      </span>
                    )}
                    <div className="flex items-start gap-2">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.nameAr}
                          className="h-11 w-11 rounded-xl object-cover shrink-0 border border-white/10"
                        />
                      ) : (
                        <div className="h-11 w-11 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-zinc-500 shrink-0">
                          <Utensils className="h-4 w-4" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black text-white leading-snug line-clamp-2">
                          {item.nameAr}
                        </div>
                        {disabled && (
                          <span className="inline-block mt-0.5 rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-bold text-rose-300">
                            نفد اليوم
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-white/5 tabular-nums">
                      <span className="text-xs font-black text-amber-400">
                        {item.price} ج.م
                      </span>
                      <span className="h-6 w-6 rounded-lg bg-white/10 flex items-center justify-center text-zinc-200">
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
          </section>

          {/* RIGHT COLUMN: Order Summary, Table/Delivery & Instant Print */}
          <aside
            dir="rtl"
            className={`${
              mobilePane === "cart" ? "flex" : "hidden lg:flex"
            } lg:col-span-4 border-t lg:border-t-0 lg:border-l border-white/10 bg-[#0A0C12] flex-col min-h-0`}
          >
            {/* Order Type Tabs */}
            <div className="p-3 border-b border-white/10 space-y-2.5 shrink-0">
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderType("dine-in")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-black border ${
                    orderType === "dine-in"
                      ? "border-amber-400 bg-amber-500 text-zinc-950"
                      : "border-white/10 bg-white/5 text-zinc-300"
                  }`}
                >
                  <Utensils className="h-3.5 w-3.5" />
                  صالة
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType("takeaway")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-black border ${
                    orderType === "takeaway"
                      ? "border-amber-400 bg-amber-500 text-zinc-950"
                      : "border-white/10 bg-white/5 text-zinc-300"
                  }`}
                >
                  <ShoppingBag className="h-3.5 w-3.5" />
                  تيك أواي
                </button>
                <button
                  type="button"
                  onClick={() => setOrderType("delivery")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-2 text-xs font-black border ${
                    orderType === "delivery"
                      ? "border-amber-400 bg-amber-500 text-zinc-950"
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
                    <span>رقم الترابيزة:</span>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={tableNumber}
                      onChange={(e) => setTableNumber(Math.max(1, Number(e.target.value) || 1))}
                      className="w-16 rounded-lg border border-white/15 bg-zinc-950 px-2 py-1 text-center text-xs font-black text-amber-400 focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {tableList.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setTableNumber(num)}
                        className={`rounded-lg py-1 text-[11px] font-black border ${
                          tableNumber === num
                            ? "border-amber-400 bg-amber-500/25 text-amber-300"
                            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {orderType === "delivery" && (
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="اسم العميل"
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="رقم الموبايل"
                    className="rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  {restaurant.deliveryZones.length > 0 && (
                    <select
                      value={selectedZoneId}
                      onChange={(e) => setSelectedZoneId(e.target.value)}
                      className="rounded-xl border border-white/10 bg-zinc-950 px-2 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    >
                      {restaurant.deliveryZones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.nameAr} (+{z.fee} ج.م)
                        </option>
                      ))}
                    </select>
                  )}
                  <input
                    type="text"
                    value={deliveryAddress}
                    onChange={(e) => setDeliveryAddress(e.target.value)}
                    placeholder="العنوان بالتفصيل"
                    className={`${
                      restaurant.deliveryZones.length > 0 ? "" : "col-span-2"
                    } rounded-xl border border-white/10 bg-zinc-950 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none`}
                  />
                </div>
              )}
            </div>

            {/* Cart Items List */}
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-8 text-zinc-500 text-xs space-y-2">
                  <ShoppingBag className="h-8 w-8 opacity-40" />
                  <p>اضغط على أي صنف في المنيو لإضافته فوراً</p>
                </div>
              ) : (
                cart.map((c) => (
                  <div
                    key={c.menuItemId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">
                        {c.nameAr}
                      </div>
                      <div className="text-[11px] text-amber-400 font-bold">
                        {c.unitPrice * c.quantity} ج.م
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => changeQty(c.menuItemId, -1)}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center text-zinc-200 hover:bg-rose-500/20"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="w-6 text-center text-xs font-black text-white">
                        {c.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => changeQty(c.menuItemId, 1)}
                        className="h-7 w-7 rounded-lg border border-white/15 bg-white/5 flex items-center justify-center text-zinc-200 hover:bg-emerald-500/20"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Footer Totals + Payment + Print/Submit */}
            <div className="p-3 border-t border-white/10 bg-black/40 space-y-2.5 shrink-0">
              <input
                type="text"
                value={generalNotes}
                onChange={(e) => setGeneralNotes(e.target.value)}
                placeholder="ملاحظة للمطبخ (اختياري)..."
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setPaymentMethod("cash")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold border ${
                    paymentMethod === "cash"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <Banknote className="h-3.5 w-3.5" />
                  نقدي
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("instapay")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold border ${
                    paymentMethod === "instapay"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  إنستاباي
                </button>
                <button
                  type="button"
                  onClick={() => setPaymentMethod("card")}
                  className={`flex items-center justify-center gap-1 rounded-xl py-1.5 text-[11px] font-bold border ${
                    paymentMethod === "card"
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  <CreditCard className="h-3.5 w-3.5" />
                  فيزا
                </button>
              </div>

              <div className="space-y-1 text-xs border-t border-white/10 pt-2 tabular-nums">
                <div className="flex justify-between text-zinc-400">
                  <span>المجموع الفرعي</span>
                  <span>{subtotal} ج.م</span>
                </div>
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
                <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-2.5 text-[11px] text-rose-200 flex items-center justify-between gap-2">
                  <span>يوجد صنف في السلة نفد اليوم</span>
                  <button
                    type="button"
                    onClick={() =>
                      setCart((prev) => prev.filter((c) => !unavailableCartIds.has(c.menuItemId)))
                    }
                    className="rounded-lg bg-rose-600 px-2 py-1 text-[10px] font-black text-white shrink-0"
                  >
                    إزالة النافد
                  </button>
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={cart.length === 0 || submitting || isDemoMode || hasUnavailableInCart}
                  title={isDemoMode ? "الطباعة الفعلية متاحة عند تفعيل حساب مطعمك" : undefined}
                  onClick={() => handleConfirm(true)}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.99] tabular-nums"
                >
                  <Printer className="h-4 w-4" />
                  <span>
                    {isDemoMode
                      ? `تأكيد (الطباعة مقفلة بالديمو)`
                      : `تأكيد وطباعة فورية (${grandTotal} ج.م)`}
                  </span>
                </button>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    title="مسح الفاتورة"
                    className="px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={cart.length === 0 || submitting || hasUnavailableInCart}
                onClick={() => handleConfirm(false)}
                className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-[11px] font-bold text-zinc-200 hover:bg-white/10 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>حفظ وإرسال للمطبخ بدون طباعة</span>
              </button>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
