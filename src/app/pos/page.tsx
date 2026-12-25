"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSofra, playNotificationChime } from "@/lib/store";
import { Order } from "@/lib/types";
import { ThermalReceipt80mm } from "@/components/ThermalReceipt80mm";
import { ScreenPinGate } from "@/components/ScreenPinGate";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { PosQuickOrderModal } from "@/components/PosQuickOrderModal";
import { PosAiMiniWidget } from "@/components/PosAiMiniWidget";
import { LivePulseDot } from "@/components/LivePulseDot";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { sendSilentEscPos, SerialPortLike } from "@/lib/escpos";
import {
  Printer,
  Bell,
  Check,
  X,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  ChefHat,
  LayoutDashboard,
  ArrowRight,
  Clock,
  Lock,
  Unlock,
  Receipt,
  Utensils,
  Bike,
  CheckCircle2,
  Plus,
  Settings,
  Bluetooth,
  Usb,
  Phone,
  Copy,
  Download,
  Users,
  Zap,
  Mail,
  ShoppingBag,
} from "lucide-react";

export default function CloudPOSPage() {
  return (
    <ScreenPinGate screenKey="pos" screenTitle="شاشة الكاشير السحابي (Cloud POS)">
      <CloudPOSInner />
    </ScreenPinGate>
  );
}

function CloudPOSInner() {
  const {
    restaurant,
    categories,
    menuItems,
    orders,
    waiterCalls,
    shift,
    staffAccounts,
    placeOrder,
    updateOrderStatus,
    updateRestaurant,
    markOrderPrinted,
    resolveWaiterCall,
    toggleShift,
  } = useSofra();

  const [quickOrderOpen, setQuickOrderOpen] = useState(false);

  const [filter, setFilter] = useState<"all" | "pending" | "active" | "ready" | "completed" | "rejected">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "dine-in" | "delivery" | "takeaway">("all");
  const [cashTendered, setCashTendered] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(orders[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<"details" | "receipt">("details");
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingOfflineSync, setPendingOfflineSync] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [now, setNow] = useState<number>(0);
  const router = useRouter();
  const [newOrderAlert, setNewOrderAlert] = useState<string | null>(null);
  const [managerGateOpen, setManagerGateOpen] = useState(false);
  const [managerPassInput, setManagerPassInput] = useState("");
  const [managerPassError, setManagerPassError] = useState<string | null>(null);
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [nextCashierName, setNextCashierName] = useState("");

  // Printer Connection & Silent Print State
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [printerConnType, setPrinterConnType] = useState<"silent-usb" | "wifi" | "kiosk-browser">("silent-usb");
  const [printerIp, setPrinterIp] = useState("192.168.1.200:9100");
  const [serialPort, setSerialPort] = useState<SerialPortLike | null>(null);
  const [serialStatus, setSerialStatus] = useState<string | null>(null);
  const [printToast, setPrintToast] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    try {
      setPendingOfflineSync(Boolean(localStorage.getItem("sofra_offline_sync_queue")));
    } catch {
      // ignore
    }
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onSyncEvent = (ev: Event) => {
      const pending = Boolean((ev as CustomEvent<{ pending?: boolean }>).detail?.pending);
      setPendingOfflineSync(pending);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "F2") {
        ev.preventDefault();
        setQuickOrderOpen((prev) => !prev);
      } else if (ev.key === "Escape") {
        setQuickOrderOpen(false);
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("sofra:offline-sync", onSyncEvent);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("sofra:offline-sync", onSyncEvent);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const prevOrderCountRef = useRef(orders.length);
  const prevWaiterCountRef = useRef(waiterCalls.filter((w) => !w.resolved).length);
  const skipNextAutoPrintRef = useRef(false);
  const alertedDelayedIdsRef = useRef<Set<string>>(new Set());
  const delayLimitMins = restaurant.orderDelayAlertMinutes ?? 15;

  // Gentle chime once per delayed order in kitchen
  useEffect(() => {
    if (now <= 0) return;
    const delayedNow = orders.filter(
      (o) =>
        (o.status === "accepted" || o.status === "preparing") &&
        Math.floor((now - o.createdAt) / 60000) >= delayLimitMins
    );
    let shouldChime = false;
    delayedNow.forEach((o) => {
      if (!alertedDelayedIdsRef.current.has(o.id)) {
        alertedDelayedIdsRef.current.add(o.id);
        shouldChime = true;
      }
    });
    if (shouldChime && soundEnabled && typeof window !== "undefined") {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(523.25, ctx.currentTime);
          osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
          gain.gain.setValueAtTime(0.06, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.42);
        }
      } catch {
        // ignore audio errors
      }
    }
  }, [orders, now, delayLimitMins, soundEnabled]);

  // Restore saved printer connection prefs & auto-reconnect previously paired USB/Bluetooth printer
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(`sofra_printer_prefs_${restaurant.slug}`);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          connType?: "silent-usb" | "wifi" | "kiosk-browser";
          ip?: string;
        };
        if (parsed.connType) setPrinterConnType(parsed.connType);
        if (parsed.ip) setPrinterIp(parsed.ip);
      }
    } catch {
      // ignore
    }

    const nav = navigator as unknown as {
      serial?: { getPorts?: () => Promise<SerialPortLike[]> };
    };
    if (nav.serial?.getPorts) {
      nav.serial
        .getPorts()
        .then(async (ports) => {
          if (!ports || ports.length === 0) return;
          const port = ports[0];
          try {
            if (!port.writable) {
              try {
                await port.open({ baudRate: 9600 });
              } catch {
                await port.open({ baudRate: 115200 });
              }
            }
            setSerialPort(port);
            setSerialStatus("تم الاتصال تلقائياً بالطابعة المحفوظة ✓");
          } catch {
            setSerialPort(null);
            setSerialStatus("الطابعة غير متصلة حالياً — تأكد من تشغيلها وتوصيلها.");
          }
        })
        .catch(() => {});
    }
  }, [restaurant.slug]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        `sofra_printer_prefs_${restaurant.slug}`,
        JSON.stringify({ connType: printerConnType, ip: printerIp })
      );
    } catch {
      // ignore
    }
  }, [restaurant.slug, printerConnType, printerIp]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (orders.length > prevOrderCountRef.current) {
      if (soundEnabled) playNotificationChime("order");
      const newest = orders[0];
      if (newest) {
        setSelectedOrderId(newest.id);
        setChannelFilter(newest.type === "dine-in" ? "dine-in" : "delivery");
        setNewOrderAlert(
          newest.type === "dine-in"
            ? `🔔 أوردر صالة جديد #${newest.orderNumber} — ترابيزة ${newest.tableNumber || "-"}`
            : `🛵 أوردر دليفري جديد #${newest.orderNumber} — ${newest.customerName || "عميل أونلاين"}`
        );
        setTimeout(() => setNewOrderAlert(null), 5000);
        if (skipNextAutoPrintRef.current) {
          skipNextAutoPrintRef.current = false;
        } else if (
          newest.type === "dine-in" &&
          restaurant.autoPrintDineIn &&
          !newest.printedAt &&
          isOnline
        ) {
          triggerPrint(newest);
        }
      }
    }
    prevOrderCountRef.current = orders.length;
  }, [orders, soundEnabled, restaurant.autoPrintDineIn, isOnline]);

  useEffect(() => {
    const activeCalls = waiterCalls.filter((w) => !w.resolved).length;
    if (activeCalls > prevWaiterCountRef.current && soundEnabled) {
      playNotificationChime("waiter");
    }
    prevWaiterCountRef.current = activeCalls;
  }, [waiterCalls, soundEnabled]);

  const triggerPrint = async (order: Order): Promise<boolean> => {
    setPrintError(null);

    // 1. Direct USB / Bluetooth ESC/POS thermal printer (must be connected!)
    if (printerConnType === "silent-usb") {
      if (!serialPort) {
        setPrintError(
          "⚠️ لا توجد طابعة متصلة! اربط الطابعة الحرارية أولاً ليتم قبول وطباعة الأوردر."
        );
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
      const ok = await sendSilentEscPos(serialPort, order, restaurant);
      if (!ok) {
        setSerialPort(null);
        setSerialStatus("انقطع الاتصال بالطابعة — أعد التوصيل وتأكد من تشغيلها.");
        setPrintError(
          "⚠️ فشل الإرسال للطابعة الحرارية — تأكد أن الطابعة متصلة ومشغلة وبها ورق."
        );
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
      setPrintOrder(order);
      markOrderPrinted(order.id);
      setPrintToast(
        `✓ طُبع أوردر #${order.orderNumber} نسختين (عميل + مطبخ • ${restaurant.receiptConfig?.paperWidth || "80mm"}) بنجاح`
      );
      setTimeout(() => setPrintToast(null), 3500);
      return true;
    }

    // 2. Network / Wi-Fi printer cannot be opened via raw TCP from an HTTPS browser without OS spooler
    if (printerConnType === "wifi") {
      setPrintError(
        "⚠️ الطباعة المباشرة عبر IP من المتصفح تتطلب اختيار «متصفح النظام (Kiosk / Wi-Fi)» أو ربط USB."
      );
      setPrinterModalOpen(true);
      setTimeout(() => setPrintError(null), 5500);
      return false;
    }

    // 3. Chrome Kiosk / System Print (USB / Wi-Fi / Network installed on OS)
    setPrintOrder(order);
    markOrderPrinted(order.id);
    setTimeout(() => {
      window.print();
    }, 150);
    setPrintToast(
      `✓ جاري طباعة أوردر #${order.orderNumber} (${restaurant.receiptConfig?.paperWidth || "80mm"} عميل + مطبخ)`
    );
    setTimeout(() => setPrintToast(null), 3500);
    return true;
  };

  const spawnSampleOrder = () => {
    const sampleDish = menuItems[0] || {
      id: "m1",
      nameAr: "ميكس جريل النيل الملكي",
      nameEn: "Royal Nile Mix Grill",
      price: 385,
    };
    const sampleDrink = menuItems[6] || {
      id: "m7",
      nameAr: "كركديه أسواني مثلج",
      nameEn: "Iced Hibiscus",
      price: 45,
    };
    const subtotal = sampleDish.price + sampleDrink.price;
    const vatAmount = Math.round(subtotal * (restaurant.vatRate / 100));
    const serviceAmount = Math.round(subtotal * (restaurant.serviceRate / 100));
    skipNextAutoPrintRef.current = true;
    const created = placeOrder({
      type: "dine-in",
      tableNumber: Math.floor(Math.random() * 6) + 1,
      status: "pending",
      items: [
        {
          menuItemId: sampleDish.id,
          nameAr: sampleDish.nameAr,
          nameEn: sampleDish.nameEn,
          unitPrice: sampleDish.price,
          quantity: 1,
          selectedAddons: [],
          notes: "بدون بصل في السلطة",
        },
        {
          menuItemId: sampleDrink.id,
          nameAr: sampleDrink.nameAr,
          nameEn: sampleDrink.nameEn,
          unitPrice: sampleDrink.price,
          quantity: 1,
          selectedAddons: [],
        },
      ],
      subtotal,
      discountAmount: 0,
      vatAmount,
      serviceAmount,
      deliveryFee: 0,
      total: subtotal + vatAmount + serviceAmount,
      paymentMethod: "cash",
      securityVerified: { geofencePassed: true, pinPassed: true },
    });
    setSelectedOrderId(created.id);
    setFilter("all");
  };

  const connectBluetoothOrSerial = async () => {
    try {
      const nav = navigator as unknown as { serial?: { requestPort: () => Promise<SerialPortLike> } };
      if (!nav.serial) {
        setSerialStatus("المتصفح الحالي لا يدعم WebSerial — استخدم Chrome/Edge على الكمبيوتر.");
        return;
      }
      const port = await nav.serial.requestPort();
      await port.open({ baudRate: 9600 });
      setSerialPort(port);
      setSerialStatus("تم ربط الطابعة الحرارية بنجاح ✓ ستطبع الآن بصمت بدون أي نوافذ!");
    } catch {
      setSerialStatus("لم يتم اختيار منفذ طابعة (تأكد من توصيل الطابعة بالـ USB أو البلوتوث).");
    }
  };

  const activeWaiterCalls = waiterCalls.filter((w) => !w.resolved);

  const activeOrdersList = orders.filter(
    (o) => o.status !== "completed" && o.status !== "rejected"
  );
  const dineInActiveCount = activeOrdersList.filter((o) => o.type === "dine-in").length;
  const deliveryActiveCount = activeOrdersList.filter((o) => o.type === "delivery").length;
  const takeawayActiveCount = activeOrdersList.filter((o) => o.type === "takeaway").length;

  const filteredOrders = orders.filter((o) => {
    const matchChannel =
      channelFilter === "all"
        ? true
        : o.type === channelFilter;
    if (!matchChannel) return false;
    if (filter === "pending") return o.status === "pending";
    if (filter === "active") return o.status === "accepted" || o.status === "preparing";
    if (filter === "ready") return o.status === "ready";
    if (filter === "completed") return o.status === "completed";
    if (filter === "rejected") return o.status === "rejected";
    return o.status !== "completed" && o.status !== "rejected";
  });

  const selectedOrder =
    orders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null;

  const shiftRevenue = orders
    .filter((o) => o.status !== "rejected")
    .reduce((sum, o) => sum + o.total, 0);

  const pendingCount = orders.filter((o) => o.status === "pending").length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0C0F16] text-zinc-100 flex flex-col relative">
      <ThermalReceipt80mm order={printOrder} restaurant={restaurant} />

      <ImpersonationBanner restaurantName={restaurant.nameAr} role="pos" />

      <div className="no-print relative flex-1 flex flex-col">
        {/* Compact Enterprise POS Top Bar (Calmer matte surface for 12h shifts) */}
        <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#121621]/95 backdrop-blur-xl px-4 py-2.5">
          <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white transition"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>
              <SofraBrandLogo className="h-10 w-10" />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-sm sm:text-base font-extrabold text-white">
                    {restaurant.nameAr}
                  </h1>
                  <span className="rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono font-bold text-zinc-300">
                    POS TERMINAL
                  </span>
                  {!isOnline ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                      أوفلاين — محفوظ محلياً
                    </span>
                  ) : pendingOfflineSync ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
                      جاري مزامنة الأوردرات...
                    </span>
                  ) : (
                    <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                      <LivePulseDot size="sm" />
                      متصل لحظياً
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 text-[11px] text-zinc-400">
                  <span>
                    الكاشير:{" "}
                    {shift.cashierName === "المدير" && restaurant.ownerName
                      ? restaurant.ownerName
                      : shift.cashierName}
                  </span>
                  <span>•</span>
                  <span>
                    مبيعات الوردية:{" "}
                    <strong className="text-emerald-400">{shiftRevenue.toFixed(0)} ج.م</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setQuickOrderOpen(true)}
                className="flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 active:scale-[0.98]"
                title="إنشاء أوردر سريع من شاشة الكاشير (F2) — يعمل أوفلاين وأونلاين"
              >
                <Zap className="h-3.5 w-3.5" />
                <span>طلب سريع</span>
                <span className="hidden md:inline rounded bg-black/15 px-1 py-0.5 text-[10px] font-mono">
                  F2
                </span>
              </button>
              <PwaInstallButton />
              <button
                type="button"
                onClick={() => {
                  const header = ["رقم الأوردر", "التاريخ والوقت", "النوع", "الحالة", "اسم العميل", "الموبايل", "الإجمالي", "الخصم", "الدفع"];
                  const rows = orders.map((o) => [
                    `#${o.orderNumber}`,
                    new Date(o.createdAt).toLocaleString("ar-EG"),
                    o.type === "dine-in" ? `صالة ${o.tableNumber || ""}` : "دليفري",
                    o.status,
                    o.customerName || "-",
                    o.customerPhone || "-",
                    o.total.toFixed(2),
                    o.discountAmount.toFixed(2),
                    o.paymentMethod,
                  ]);
                  const csv = "\uFEFF" + [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
                  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `sofra-orders-${restaurant.slug}-${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                  setPrintToast("✓ تم حفظ سجل الأوردرات كملف Excel/CSV على الجهاز");
                  setTimeout(() => setPrintToast(null), 3500);
                }}
                title="حفظ نسخة أرشيف من الأوردرات بتاريخها على الكمبيوتر"
                className="flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20 transition"
              >
                <Download className="h-3.5 w-3.5" />
                <span className="hidden md:inline">حفظ السجل</span>
              </button>
              {/* + Sample Order (Prominent ONLY on Demo nile-grill; tucked in Printer Modal for live restaurants) */}
              {restaurant.slug === "nile-grill" && (
                <div className="relative group">
                  <button
                    onClick={spawnSampleOrder}
                    className="flex items-center gap-1 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>أوردر تجريبي</span>
                  </button>
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                    للتجربة فقط: ينشئ أوردر وهمي لاختبار التنبيه الصوتي وشكل البون.
                  </div>
                </div>
              )}

              {/* Printer Setup & Live Connection Status */}
              {(() => {
                const isPrinterReady =
                  (printerConnType === "silent-usb" && Boolean(serialPort)) ||
                  printerConnType === "kiosk-browser";
                return (
                  <div className="relative group flex flex-col items-center">
                    <button
                      onClick={() => setPrinterModalOpen(true)}
                      className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                        isPrinterReady
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20"
                      }`}
                    >
                      <span className="relative flex h-2 w-2">
                        {isPrinterReady && (
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        )}
                        <span
                          className={`relative inline-flex rounded-full h-2 w-2 ${
                            isPrinterReady ? "bg-emerald-400" : "bg-rose-500"
                          }`}
                        />
                      </span>
                      <Printer className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {isPrinterReady ? "الطابعة متصلة ✓" : "ربط الطابعة"}
                      </span>
                    </button>
                    {!isPrinterReady && (
                      <span className="text-[9px] font-bold text-rose-400 mt-0.5 whitespace-nowrap">
                        الطابعة مش شغالة
                      </span>
                    )}
                    <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                      توصيل الطابعة الحرارية مرة واحدة وحفظ مقاس الورقة ({restaurant.receiptConfig?.paperWidth || "80mm"}) للاتصال التلقائي.
                    </div>
                  </div>
                );
              })()}

              {/* Rush Hour Pause Delivery Toggle */}
              <div className="relative group">
                <button
                  type="button"
                  disabled={restaurant.allowCashierDeliveryToggle === false}
                  onClick={() => updateRestaurant({ deliveryPaused: !restaurant.deliveryPaused })}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                    restaurant.allowCashierDeliveryToggle === false
                      ? "border-white/10 bg-zinc-900 text-zinc-500 cursor-not-allowed opacity-70"
                      : restaurant.deliveryPaused
                      ? "border-rose-500/50 bg-rose-500/20 text-rose-200"
                      : "border-sky-500/35 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
                  }`}
                >
                  <Bike className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">
                    {restaurant.allowCashierDeliveryToggle === false
                      ? "الدليفري (للمدير 🔒)"
                      : restaurant.deliveryPaused
                      ? "الدليفري متوقف (ذروة)"
                      : "الدليفري متاح"}
                  </span>
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  إيقاف الدليفري مؤقتاً وقت ضغط المطبخ مع إبقاء الصالة شغالة — يظهر إشعار فوري في سلة العميل.
                </div>
              </div>

              {/* Store Open/Closed Online Toggle (if permitted by Owner) */}
              {restaurant.allowCashierStoreToggle !== false && (
                <div className="relative group">
                  <button
                    onClick={() => updateRestaurant({ isOpen: !restaurant.isOpen })}
                    className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                      restaurant.isOpen
                        ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                        : "border-rose-500/50 bg-rose-500/20 text-rose-200"
                    }`}
                  >
                    <span className="relative flex h-2 w-2">
                      {restaurant.isOpen && (
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      )}
                      <span
                        className={`relative inline-flex rounded-full h-2 w-2 ${
                          restaurant.isOpen ? "bg-emerald-500" : "bg-rose-500"
                        }`}
                      />
                    </span>
                    <span className="hidden sm:inline">
                      {restaurant.isOpen ? "المطعم مفتوح" : "المطعم مغلق"}
                    </span>
                  </button>
                  <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                    فتح أو إغلاق استقبال أوردرات المنيو أونلاين فوراً لو حصل ظرف أو مفيش حد قدام الكاشير.
                  </div>
                </div>
              )}

              {/* Online/Offline */}
              <div className="relative group">
                <button
                  onClick={() => setIsOnline(!isOnline)}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                    isOnline
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400"
                      : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                  }`}
                >
                  {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{isOnline ? "متصل" : "أوفلاين"}</span>
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-52 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  حالة الاتصال بالسيرفر لاستقبال أوردرات المنيو والدليفري لحظياً (اضغط للتبديل).
                </div>
              </div>

              {/* Sound Toggle */}
              <div className="relative group">
                <button
                  onClick={() => {
                    setSoundEnabled(!soundEnabled);
                    if (!soundEnabled) playNotificationChime("order");
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                    soundEnabled
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-400"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  <span className="hidden sm:inline">{soundEnabled ? "تنبيه صوتي" : "صامت"}</span>
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full right-0 mt-2 w-52 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  تشغيل أو كتم رنة التنبيه التلقائية عند وصول أوردر جديد أو نداء ويتر.
                </div>
              </div>

              {/* Cashier Shift Handover / Resume */}
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => {
                    if (!shift.isOpen) {
                      toggleShift(1000, restaurant.ownerName || "الكاشير");
                      return;
                    }
                    setNextCashierName("");
                    setHandoverModalOpen(true);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition ${
                    shift.isOpen
                      ? "border-white/10 bg-white/5 text-zinc-200 hover:border-amber-400/50"
                      : "border-emerald-500/40 bg-emerald-500 text-zinc-950"
                  }`}
                >
                  {shift.isOpen ? <Users className="h-3.5 w-3.5 text-amber-400" /> : <Unlock className="h-3.5 w-3.5" />}
                  <span>{shift.isOpen ? "تبديل الكاشير" : "فتح الوردية"}</span>
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full left-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  تسليم الشيفت لكاشير آخر وإرسال ملخص المبيعات للمدير بدون إغلاق الشاشة.
                </div>
              </div>

              {/* KDS Screen */}
              <div className="relative group">
                <Link
                  href="/kds"
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10"
                >
                  <ChefHat className="h-3.5 w-3.5 text-rose-400" />
                  <span className="hidden md:inline">شاشة المطبخ</span>
                </Link>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full left-0 mt-2 w-52 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  فتح شاشة المطبخ لمتابعة الأوردرات الجاري تحضيرها لحظياً.
                </div>
              </div>

              {/* Owner Dashboard (Protected by Manager Password Gate) */}
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => {
                    setManagerPassInput("");
                    setManagerPassError(null);
                    setManagerGateOpen(true);
                  }}
                  className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition"
                >
                  <Lock className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden md:inline">دخول المدير</span>
                </button>
                <div className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-200 delay-300 absolute top-full left-0 mt-2 w-56 rounded-xl border border-white/15 bg-zinc-950/95 p-2.5 text-[11px] text-zinc-200 shadow-2xl z-50 leading-relaxed">
                  دخول لوحة تحكم المدير وحسابات المطعم بباسورد المدير الخاص (محمية من الكاشير).
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Responsive Notifications Stack: top under header on mobile, bottom-right on desktop */}
        {(printError || newOrderAlert || printToast || activeWaiterCalls.length > 0) && (
          <div className="fixed top-16 inset-x-3 md:top-auto md:inset-x-auto md:bottom-4 md:right-4 z-50 md:w-[360px] space-y-2 pointer-events-none no-print">
            {printError && (
              <div className="pointer-events-auto rounded-2xl border border-rose-500/60 bg-[#1B090C]/95 backdrop-blur-xl px-4 py-3 text-xs font-black text-rose-200 shadow-2xl">
                {printError}
              </div>
            )}
            {newOrderAlert && (
              <div className="pointer-events-auto rounded-2xl border border-amber-400/50 bg-[#14110B]/95 backdrop-blur-xl px-4 py-3 text-xs font-black text-amber-300 shadow-2xl animate-pulse">
                {newOrderAlert}
              </div>
            )}
            {printToast && (
              <div className="pointer-events-auto rounded-2xl border border-emerald-500/45 bg-[#091510]/95 backdrop-blur-xl px-4 py-3 text-xs font-extrabold text-emerald-300 shadow-2xl">
                {printToast}
              </div>
            )}
            {activeWaiterCalls.length > 0 && (
              <div className="pointer-events-auto rounded-2xl border border-amber-500/40 bg-[#0D1017]/95 backdrop-blur-xl p-3 space-y-2 shadow-2xl">
                <div className="flex items-center gap-2 text-xs font-extrabold text-amber-400">
                  <Bell className="h-4 w-4 animate-bounce shrink-0" />
                  <span>نداءات الصالة ({activeWaiterCalls.length})</span>
                </div>
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {activeWaiterCalls.map((wc) => (
                    <div
                      key={wc.id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/90 border border-amber-500/30 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-extrabold text-white block">ترابيزة {wc.tableNumber}</span>
                        <span className="text-amber-300 font-bold text-[11px] block truncate">
                          {wc.reason === "bill"
                            ? "طلب الفاتورة"
                            : wc.reason === "water"
                            ? `مياه إضافية (عدّ الموجودين على ترابيزة ${wc.tableNumber})`
                            : "نداء ويتر"}
                        </span>
                      </div>
                      <button
                        onClick={() => resolveWaiterCall(wc.id)}
                        className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-2.5 py-1 text-[11px] font-black text-zinc-950 shrink-0 transition"
                      >
                        تم
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Split-Pane POS Workspace */}
        <div className="mx-auto w-full max-w-[1440px] flex-1 grid lg:grid-cols-12 gap-0 min-w-0 pb-20 lg:pb-16">
          {/* RIGHT PANE: Orders Queue (7 Columns) */}
          <div className="lg:col-span-7 min-w-0 border-b lg:border-b-0 lg:border-l border-white/10 p-3 sm:p-4 space-y-4">
            {/* Channel Tabs (All / Dine-In / Delivery / Takeaway) + Status Filter Tabs */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {[
                  { id: "all", label: `الكل (${activeOrdersList.length})`, color: "amber" },
                  { id: "dine-in", label: `صالة (${dineInActiveCount})`, color: "amber" },
                  { id: "delivery", label: `دليفري (${deliveryActiveCount})`, color: "sky" },
                  { id: "takeaway", label: `تيك أواي (${takeawayActiveCount})`, color: "emerald" },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => setChannelFilter(ch.id as typeof channelFilter)}
                    className={`rounded-xl py-2 px-1.5 sm:py-2.5 sm:px-3 text-[11px] sm:text-xs font-black border transition truncate min-h-[40px] ${
                      channelFilter === ch.id
                        ? ch.color === "sky"
                          ? "border-sky-500 bg-sky-500/20 text-sky-300"
                          : ch.color === "emerald"
                          ? "border-emerald-500 bg-emerald-500/20 text-emerald-300"
                          : "border-amber-500 bg-amber-500/20 text-amber-300"
                        : "border-white/10 bg-[#131922] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="no-scrollbar flex items-center gap-1 rounded-xl bg-[#131922] p-1 border border-white/10 overflow-x-auto max-w-full">
                  {[
                    { id: "all", label: `النشطة (${activeOrdersList.length})` },
                    { id: "pending", label: `انتظار (${pendingCount})` },
                    { id: "active", label: "بالمطبخ" },
                    { id: "ready", label: "جاهز" },
                    { id: "completed", label: "مكتملة" },
                    { id: "rejected", label: "ملغاة" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setFilter(t.id as typeof filter)}
                      className={`shrink-0 rounded-lg px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold transition ${
                        filter === t.id
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] text-zinc-500">
                  {restaurant.kitchenMode === "printer-only"
                    ? `وضع الطابعة ${restaurant.receiptConfig?.paperWidth || "80mm"} (عميل + مطبخ)`
                    : "مربوط بشاشة المطبخ KDS"}
                </span>
              </div>
            </div>

            {/* Scannable Order Rows */}
            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#111318] p-8 sm:p-12 text-center space-y-4">
                <p className="text-sm text-zinc-400">لا توجد أوردرات في هذا القسم حالياً.</p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={spawnSampleOrder}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    <Plus className="h-4 w-4" />
                    إنشاء أوردر تجريبي الآن
                  </button>
                  <Link
                    href="/m/nile-grill?table=4"
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
                  >
                    افتح المنيو للطلب
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredOrders.map((order) => {
                  const isSelected = selectedOrder?.id === order.id;
                  const minsAgo =
                    now > 0 ? Math.max(1, Math.floor((now - order.createdAt) / 60000)) : 1;
                  const isDelayed =
                    (order.status === "accepted" || order.status === "preparing") &&
                    now > 0 &&
                    minsAgo >= delayLimitMins;

                  return (
                    <div
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`rounded-2xl border p-3 sm:p-4 cursor-pointer transition flex items-center justify-between gap-2.5 sm:gap-4 ${
                        isSelected
                          ? isDelayed
                            ? "border-rose-500 bg-rose-500/15 shadow-lg"
                            : "border-amber-500 bg-amber-500/[0.08] shadow-lg"
                          : isDelayed
                          ? "border-rose-500/75 bg-rose-950/25 hover:border-rose-400"
                          : order.status === "pending"
                          ? "border-amber-500/40 bg-[#111318] hover:border-amber-500/70"
                          : "border-white/10 bg-[#111318] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                        <div
                          className={`flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 flex-col items-center justify-center rounded-xl font-black text-xs sm:text-sm ${
                            order.status === "pending"
                              ? "bg-amber-500 text-zinc-950"
                              : order.status === "ready"
                              ? "bg-emerald-500 text-zinc-950"
                              : "bg-white/10 text-white"
                          }`}
                        >
                          #{order.orderNumber}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-white truncate">
                              {order.type === "dine-in" ? (
                                <>
                                  <Utensils className="h-3.5 w-3.5 text-amber-400" />
                                  صالة • ترابيزة {order.tableNumber}
                                </>
                              ) : (
                                <>
                                  <Bike className="h-3.5 w-3.5 text-sky-400" />
                                  دليفري • {order.customerName || "عميل"}
                                </>
                              )}
                            </span>

                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isDelayed
                                  ? "bg-rose-500/25 text-rose-200 border border-rose-500/40"
                                  : order.status === "pending"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : order.status === "ready"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-sky-500/20 text-sky-300"
                              }`}
                            >
                              {isDelayed
                                ? `⚠️ متأخر ${minsAgo} د`
                                : order.status === "pending"
                                ? "بانتظار القبول"
                                : order.status === "ready"
                                ? "جاهز للتسليم"
                                : "في المطبخ"}
                            </span>
                          </div>

                          <p className="mt-1 text-xs text-zinc-400 truncate">
                            {order.items.map((i) => `${i.quantity}× ${i.nameAr}`).join(" • ")}
                          </p>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <p className="text-base font-black text-amber-400">
                          {order.total.toFixed(0)} ج.م
                        </p>
                        <p className="text-[11px] text-zinc-400 flex items-center justify-end gap-1 mt-0.5">
                          <Clock className="h-3 w-3" /> {minsAgo} د
                        </p>
                        <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                          {new Date(order.createdAt).toLocaleString("ar-EG", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* LEFT PANE: Sticky Order Inspector & 80mm Receipt Terminal (5 Columns) */}
          <div className="lg:col-span-5 min-w-0 bg-[#0E1015] p-3.5 sm:p-6 flex flex-col justify-between">
            {!selectedOrder ? (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 text-sm py-20">
                <Receipt className="h-10 w-10 mb-3 opacity-30" />
                اختر أوردراً من القائمة لعرض التفاصيل والطباعة
              </div>
            ) : (
              <div className="space-y-5">
                {/* Inspector Header + Mode Switch */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
                  <div>
                    <h2 className="text-lg font-black text-white">
                      تفاصيل أوردر #{selectedOrder.orderNumber}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mt-0.5">
                      <span>
                        {selectedOrder.type === "dine-in"
                          ? `صالة — ترابيزة ${selectedOrder.tableNumber}`
                          : `دليفري — ${selectedOrder.deliveryZone || ""}`}
                      </span>
                      <span>•</span>
                      <span className="font-mono text-zinc-300">
                        {new Date(selectedOrder.createdAt).toLocaleString("ar-EG", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span>•</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          selectedOrder.paymentMethod === "instapay"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {selectedOrder.paymentMethod === "instapay" ? "⚡ إنستاباي" : "💵 كاش"}
                      </span>
                    </div>
                  </div>

                  <div className="flex rounded-lg bg-white/5 p-1 border border-white/10 text-[11px] font-bold">
                    <button
                      onClick={() => setInspectorTab("details")}
                      className={`rounded-md px-3 py-1 transition ${
                        inspectorTab === "details"
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400"
                      }`}
                    >
                      التفاصيل
                    </button>
                    <button
                      onClick={() => setInspectorTab("receipt")}
                      className={`rounded-md px-3 py-1 transition ${
                        inspectorTab === "receipt"
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400"
                      }`}
                    >
                      معاينة {restaurant.receiptConfig?.paperWidth || "80mm"}
                    </button>
                  </div>
                </div>

                {inspectorTab === "details" ? (
                  <div className="space-y-4">
                    {selectedOrder.type === "delivery" && (
                      <div className="space-y-2">
                        <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 text-xs space-y-1">
                          <p className="font-bold text-sky-300">
                            {selectedOrder.customerName} — {selectedOrder.customerPhone}
                          </p>
                          <p className="text-zinc-300">{selectedOrder.deliveryAddress}</p>
                        </div>
                        {selectedOrder.customerPhone && (
                          <div className="rounded-xl border border-amber-400/35 bg-gradient-to-l from-amber-500/15 via-amber-500/5 to-transparent px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-300 shrink-0">
                                <Phone className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold text-amber-300/90">
                                  تأكيد الطلب قبل التجهيز
                                </p>
                                <p
                                  className="font-mono text-sm font-black text-white tracking-wider truncate"
                                  dir="ltr"
                                >
                                  {selectedOrder.customerPhone}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={`tel:${selectedOrder.customerPhone}`}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 shadow-md transition"
                              >
                                <Phone className="h-3.5 w-3.5" />
                                <span>اتصال سريع</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(selectedOrder.customerPhone || "");
                                  setPrintToast(`✓ تم نسخ رقم العميل: ${selectedOrder.customerPhone}`);
                                  setTimeout(() => setPrintToast(null), 2500);
                                }}
                                title="نسخ رقم العميل"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 transition"
                              >
                                <Copy className="h-3.5 w-3.5 text-amber-300" />
                                <span>نسخ</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-2xl border border-white/10 bg-[#111318] p-4 space-y-3">
                      {selectedOrder.items.map((item, idx) => {
                        const unit =
                          item.unitPrice +
                          item.selectedAddons.reduce((a, b) => a + b.price, 0);
                        return (
                          <div
                            key={idx}
                            className="border-b border-white/5 pb-2.5 last:border-0 last:pb-0"
                          >
                            <div className="flex justify-between text-sm font-bold text-white">
                              <span>
                                {item.quantity}× {item.nameAr}
                              </span>
                              <span className="text-zinc-300">
                                {(unit * item.quantity).toFixed(0)} ج.م
                              </span>
                            </div>
                            {item.selectedAddons.length > 0 && (
                              <p className="text-xs text-amber-400 mt-0.5">
                                + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                              </p>
                            )}
                            {item.notes && (
                              <p className="mt-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 py-1 text-xs font-bold text-rose-200">
                                ملاحظة المطبخ: {item.notes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Financial Breakdown */}
                    <div className="rounded-2xl border border-white/10 bg-[#111318] p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between text-zinc-400">
                        <span>المجموع الفرعي</span>
                        <span>{selectedOrder.subtotal.toFixed(0)} ج.م</span>
                      </div>
                      {selectedOrder.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-400 font-bold">
                          <span>خصم ({selectedOrder.promoCode})</span>
                          <span>-{selectedOrder.discountAmount.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      <div className="flex justify-between text-zinc-400">
                        <span>الضريبة ({restaurant.vatRate}%)</span>
                        <span>{selectedOrder.vatAmount.toFixed(0)} ج.م</span>
                      </div>
                      {selectedOrder.serviceAmount > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>الخدمة ({restaurant.serviceRate}%)</span>
                          <span>{selectedOrder.serviceAmount.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      {selectedOrder.deliveryFee > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>التوصيل</span>
                          <span>{selectedOrder.deliveryFee.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      <div className="flex justify-between text-base font-black text-white pt-2 border-t border-white/10 tabular-nums">
                        <span>الإجمالي</span>
                        <span className="text-amber-400">
                          {selectedOrder.total.toLocaleString("en-US")} ج.م
                        </span>
                      </div>
                      {selectedOrder.paymentMethod === "cash" && (
                        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-400 font-bold">حاسبة الباقي (كاش):</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              dir="ltr"
                              value={cashTendered}
                              onChange={(e) => setCashTendered(e.target.value)}
                              placeholder="المدفوع"
                              className="w-20 rounded-lg border border-white/15 bg-zinc-950 px-2 py-1 text-center font-mono text-white"
                            />
                            {Number(cashTendered) > 0 && (
                              <span className="font-black text-emerald-400 tabular-nums">
                                الباقي: {Math.max(0, Number(cashTendered) - Math.round(selectedOrder.total))} ج.م
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Inline Live 80mm Dual Receipt Preview */
                  <div className="grid grid-cols-2 gap-3 max-h-[420px] overflow-y-auto">
                    <div className="bg-white text-black rounded-xl p-3 text-[11px] shadow">
                      <p className="text-center font-black border-b border-dashed border-black pb-1 mb-2">
                        بون العميل #{selectedOrder.orderNumber}
                      </p>
                      {selectedOrder.items.map((it, i) => (
                        <div key={i} className="flex justify-between mb-1">
                          <span>
                            {it.quantity}× {it.nameAr}
                          </span>
                          <span className="font-bold">{it.unitPrice * it.quantity}</span>
                        </div>
                      ))}
                      <div className="border-t border-black mt-2 pt-1 flex justify-between font-black">
                        <span>الإجمالي</span>
                        <span>{selectedOrder.total.toFixed(0)} ج.م</span>
                      </div>
                    </div>

                    <div className="bg-white text-black rounded-xl p-3 text-[11px] shadow">
                      <p className="text-center font-black border-b-2 border-black pb-1 mb-2">
                        بون المطبخ #{selectedOrder.orderNumber}
                      </p>
                      {selectedOrder.items.map((it, i) => (
                        <div key={i} className="mb-1.5 border-b border-dotted border-zinc-400 pb-1">
                          <p className="font-black">
                            {it.quantity} × {it.nameAr}
                          </p>
                          {it.notes && (
                            <p className="bg-black text-white px-1.5 py-0.5 text-[10px] font-bold mt-0.5">
                              {it.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tactile Action Terminal */}
                <div className="space-y-2.5 pt-2">
                  {selectedOrder.status === "pending" ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      {((printerConnType === "silent-usb" && Boolean(serialPort)) ||
                        printerConnType === "kiosk-browser") ? (
                        <button
                          onClick={async () => {
                            const printed = await triggerPrint(selectedOrder);
                            if (!printed) return;
                            updateOrderStatus(selectedOrder.id, "preparing");
                          }}
                          className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-black text-zinc-950 hover:brightness-110 transition"
                        >
                          <Check className="h-4 w-4" />
                          قبول وطباعة {restaurant.receiptConfig?.paperWidth || "80mm"}
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            updateOrderStatus(selectedOrder.id, "preparing");
                            setPrintToast(`✓ تم قبول أوردر #${selectedOrder.orderNumber} وإرساله للمطبخ`);
                            setTimeout(() => setPrintToast(null), 3000);
                          }}
                          className="min-h-[44px] flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3.5 text-sm font-black text-zinc-950 hover:brightness-110 transition"
                        >
                          <Check className="h-4 w-4" />
                          قبول الطلب (بدون طابعة)
                        </button>
                      )}
                      <button
                        onClick={() => updateOrderStatus(selectedOrder.id, "rejected")}
                        className="flex items-center justify-center gap-2 rounded-xl bg-rose-600/20 border border-rose-500/40 py-3.5 text-sm font-extrabold text-rose-300 hover:bg-rose-600/30 transition"
                      >
                        <X className="h-4 w-4" />
                        رفض الأوردر
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      {selectedOrder.status !== "ready" && (
                        <button
                          onClick={() => updateOrderStatus(selectedOrder.id, "ready")}
                          className="rounded-xl bg-amber-500 py-3.5 text-sm font-black text-zinc-950 hover:brightness-110 transition"
                        >
                          تحديد كـ «جاهز»
                        </button>
                      )}
                      <button
                        onClick={() => updateOrderStatus(selectedOrder.id, "completed")}
                        className={`flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 py-3.5 text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/30 transition ${
                          selectedOrder.status === "ready" ? "col-span-2" : ""
                        }`}
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        تم التسليم وإنهاء
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => triggerPrint(selectedOrder)}
                    className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                  >
                    <Printer className="h-4 w-4 text-amber-400" />
                    إعادة طباعة بون 80mm (عميل + مطبخ)
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Printer Connection & Hardware Setup Modal */}
      {printerModalOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setPrinterModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-3xl bg-[#111318] border border-white/15 p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-white">ربط طابعة الفواتير والمطبخ</h3>
                <p className="text-xs text-zinc-400">اختر طريقة توصيل الطابعة الحرارية (80mm / 58mm)</p>
              </div>
              <button
                onClick={() => setPrinterModalOpen(false)}
                className="rounded-lg bg-white/10 p-2 text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs font-bold">
              <button
                onClick={() => setPrinterConnType("silent-usb")}
                className={`rounded-xl border p-3 flex flex-col items-center gap-1.5 ${
                  printerConnType === "silent-usb"
                    ? "border-amber-500 bg-amber-500/15 text-amber-400"
                    : "border-white/10 bg-white/5 text-zinc-300"
                }`}
              >
                <Bluetooth className="h-5 w-5" />
                <span>صامت USB/بلوتوث</span>
              </button>
              <button
                onClick={() => setPrinterConnType("wifi")}
                className={`rounded-xl border p-3 flex flex-col items-center gap-1.5 ${
                  printerConnType === "wifi"
                    ? "border-amber-500 bg-amber-500/15 text-amber-400"
                    : "border-white/10 bg-white/5 text-zinc-300"
                }`}
              >
                <Wifi className="h-5 w-5" />
                <span>شبكة Wi-Fi</span>
              </button>
              <button
                onClick={() => setPrinterConnType("kiosk-browser")}
                className={`rounded-xl border p-3 flex flex-col items-center gap-1.5 ${
                  printerConnType === "kiosk-browser"
                    ? "border-amber-500 bg-amber-500/15 text-amber-400"
                    : "border-white/10 bg-white/5 text-zinc-300"
                }`}
              >
                <Usb className="h-5 w-5" />
                <span>متصفح Kiosk</span>
              </button>
            </div>

            {printerConnType === "silent-usb" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-3 text-xs">
                <p className="font-bold text-white">الطباعة الصامتة المباشرة (بدون أي نافذة متصفح):</p>
                <p className="text-zinc-300">
                  اربط طابعة الفواتير (USB أو بلوتوث) مباشرة عبر منفذ <span className="font-mono text-amber-400">WebSerial ESC/POS</span> عشان تطبع في أقل من ثانية من غير ما يفتح مربع الطباعة.
                </p>
                <button
                  onClick={connectBluetoothOrSerial}
                  className="w-full rounded-xl bg-amber-500 py-2.5 font-black text-zinc-950"
                >
                  {serialPort ? "تم الربط ✓ (اضغط لتغيير المنفذ)" : "ربط الطابعة الحرارية الآن"}
                </button>
                {serialStatus && (
                  <p className="text-emerald-400 font-bold">{serialStatus}</p>
                )}
              </div>
            )}

            {printerConnType === "kiosk-browser" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2 text-xs text-zinc-300">
                <p className="font-bold text-white">وضع Chrome Kiosk Printing:</p>
                <p>1. افتح Chrome من اختصار مضاف له <code className="text-amber-400 font-mono">--kiosk-printing</code>.</p>
                <p>2. هذا الوضع يطبع عبر <code className="font-mono">window.print()</code> على الطابعة الافتراضية في الويندوز.</p>
              </div>
            )}

            {printerConnType === "wifi" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2.5 text-xs">
                <label className="block font-bold text-zinc-300">عنوان IP الطابعة على الراوتر:</label>
                <input
                  type="text"
                  dir="ltr"
                  value={printerIp}
                  onChange={(e) => setPrinterIp(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-black px-3 py-2 font-mono text-amber-400"
                />
                <p className="text-zinc-400 text-[11px]">
                  تأكد إن جهاز الكاشير والطابعة متصلين على نفس شبكة الراوتر (Port 9100).
                </p>
              </div>
            )}

            {/* Paper Width Selector right inside POS Printer Settings */}
            <div className="space-y-2 text-xs">
              <p className="font-bold text-zinc-300">مقاس ورق الطابعة:</p>
              <div className="grid grid-cols-4 gap-2">
                {(["80mm", "76mm", "58mm", "a4"] as const).map((sz) => {
                  const active = (restaurant.receiptConfig?.paperWidth || "80mm") === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        updateRestaurant({
                          receiptConfig: {
                            paperWidth: sz,
                            headerNote: restaurant.receiptConfig?.headerNote || "",
                            footerNote: restaurant.receiptConfig?.footerNote || "",
                            printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
                            showPricesOnCustomerCopy:
                              restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
                            showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
                            showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
                            fontSize: restaurant.receiptConfig?.fontSize || "md",
                          },
                        })
                      }
                      className={`rounded-xl border py-2 font-mono font-bold transition ${
                        active
                          ? "border-amber-500 bg-amber-500/20 text-amber-300"
                          : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {sz.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedOrder && (
              <button
                onClick={() => {
                  setPrinterModalOpen(false);
                  triggerPrint(selectedOrder);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-black text-zinc-950"
              >
                <Printer className="h-4 w-4" />
                طباعة اختبارية الآن (مقاس {restaurant.receiptConfig?.paperWidth || "80mm"})
              </button>
            )}

            {restaurant.slug !== "nile-grill" && (
              <button
                type="button"
                onClick={() => {
                  setPrinterModalOpen(false);
                  spawnSampleOrder();
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-2.5 text-[11px] font-bold text-zinc-300 hover:text-white transition"
              >
                <Plus className="h-3.5 w-3.5 text-amber-400" />
                إنشاء أوردر تجريبي لاختبار الطابعة والصوت
              </button>
            )}
          </div>
        </div>
      )}
      {/* Cashier Shift Handover Modal + WhatsApp Z-Report */}
      {handoverModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setHandoverModalOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const targetName = nextCashierName.trim() || "كاشير";
              toggleShift(shift.openingCash || 1000, targetName, true);
              setHandoverModalOpen(false);
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0F1219] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-black text-white">تبديل الكاشير وتسليم الوردية</h3>
              </div>
              <button
                type="button"
                onClick={() => setHandoverModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs space-y-1">
              <p className="text-zinc-400">
                الكاشير الحالي: <strong className="text-white">{shift.cashierName}</strong>
              </p>
              <p className="text-zinc-400">
                مبيعات الوردية الحالية:{" "}
                <strong className="text-emerald-400">{shiftRevenue.toFixed(0)} ج.م</strong> ({orders.filter((o) => o.status !== "rejected").length} أوردر)
              </p>
            </div>

            {staffAccounts.filter((s) => s.active && s.role === "cashier").length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-zinc-400">اختر الكاشير المستلم:</label>
                <div className="flex flex-wrap gap-1.5">
                  {staffAccounts
                    .filter((s) => s.active && s.role === "cashier")
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNextCashierName(c.name)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          nextCashierName === c.name
                            ? "border-amber-400 bg-amber-400/20 text-amber-300"
                            : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">اسم الكاشير المستلم</label>
              <input
                type="text"
                required
                value={nextCashierName}
                onChange={(e) => setNextCashierName(e.target.value)}
                placeholder="اكتب اسم الكاشير الجديد..."
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="submit"
                className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
              >
                تسليم الوردية للكاشير المستلم ✓
              </button>

              {restaurant.ownerPhone && (
                <button
                  type="button"
                  onClick={() => {
                    const cashSales = orders
                      .filter((o) => o.status !== "rejected" && o.paymentMethod === "cash")
                      .reduce((s, o) => s + o.total, 0);
                    const instaSales = orders
                      .filter((o) => o.status !== "rejected" && o.paymentMethod === "instapay")
                      .reduce((s, o) => s + o.total, 0);
                    const msg = `📊 ملخص تسليم وردية — ${restaurant.nameAr}\nالكاشير المسلّم: ${shift.cashierName}\nإجمالي المبيعات: ${shiftRevenue.toFixed(0)} ج.م\n💵 كاش: ${cashSales.toFixed(0)} ج.م\n⚡ إنستاباي: ${instaSales.toFixed(0)} ج.م\nعدد الطلبات: ${orders.filter((o) => o.status !== "rejected").length}`;
                    const waPhone = restaurant.ownerPhone!.replace(/\D/g, "").replace(/^0/, "20");
                    window.open(`https://wa.me/${waPhone}?text=${encodeURIComponent(msg)}`, "_blank");
                  }}
                  className="w-full rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
                >
                  إرسال ملخص الوردية للمدير واتساب 📲
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  toggleShift();
                  setHandoverModalOpen(false);
                }}
                className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 py-2 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 transition"
              >
                إغلاق الوردية بالكامل (نهاية اليوم)
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Manager Password Gate Modal */}
      {managerGateOpen && (
        <div
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setManagerGateOpen(false)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const expected = restaurant.managerPasscode || "202600";
              if (managerPassInput.trim() === expected) {
                setManagerGateOpen(false);
                router.push("/dashboard");
              } else {
                setManagerPassError("باسورد المدير غير صحيح");
              }
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#141720] to-[#0B0C10] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Lock className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-black text-white">دخول لوحة المدير</h3>
              </div>
              <button
                type="button"
                onClick={() => setManagerGateOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400">
              أدخل باسورد المدير للدخول إلى الحسابات وإعدادات المطعم من شاشة الكاشير.
            </p>
            <input
              type="password"
              dir="ltr"
              autoFocus
              value={managerPassInput}
              onChange={(e) => {
                setManagerPassInput(e.target.value);
                setManagerPassError(null);
              }}
              placeholder="باسورد المدير (الافتراضي: 202600)"
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 font-mono text-sm text-amber-400 focus:border-amber-500 focus:outline-none"
            />
            {managerPassError && (
              <p className="text-xs font-bold text-rose-400">{managerPassError}</p>
            )}
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition"
            >
              فتح لوحة المدير
            </button>
          </form>
        </div>
      )}
      <PosQuickOrderModal
        open={quickOrderOpen}
        onClose={() => setQuickOrderOpen(false)}
        restaurant={restaurant}
        categories={categories}
        menuItems={menuItems}
        isOnline={isOnline}
        isPrinterReady={
          (printerConnType === "silent-usb" && Boolean(serialPort)) ||
          printerConnType === "kiosk-browser"
        }
        onOpenPrinterModal={() => setPrinterModalOpen(true)}
        onSubmitOrder={async (orderInput, shouldPrint) => {
          skipNextAutoPrintRef.current = true;
          const created = placeOrder(orderInput);
          setSelectedOrderId(created.id);
          if (shouldPrint) {
            await triggerPrint(created);
          } else {
            setPrintToast(`✓ تم حفظ أوردر #${created.orderNumber} وإرساله للمطبخ`);
            setTimeout(() => setPrintToast(null), 3000);
          }
        }}
      />

      <PosAiMiniWidget
        restaurantSlug={restaurant.slug}
        restaurantName={restaurant.nameAr}
        posSnapshot={{
          pendingCount,
          isOnline,
          isPrinterReady:
            (printerConnType === "silent-usb" && Boolean(serialPort)) ||
            printerConnType === "kiosk-browser",
          deliveryPaused: Boolean(restaurant.deliveryPaused),
          isOpen: restaurant.isOpen,
        }}
      />

      {/* Bottom Manager Info & Quick Contact Strip */}
      <footer className="mt-auto border-t border-white/10 bg-[#0A0C12] px-4 py-2.5">
        <div className="mx-auto max-w-[1600px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-black text-amber-300">
              المدير: {restaurant.ownerName || "إدارة المطعم"}
            </span>
            {restaurant.ownerPhone && (
              <span className="inline-flex items-center gap-1 font-mono text-zinc-300" dir="ltr">
                <Phone className="h-3 w-3 text-emerald-400" />
                {restaurant.ownerPhone.replace(/(\d{3})\d{5}(\d{3})/, "$1*****$2")}
              </span>
            )}
            {restaurant.ownerEmail && (
              <span className="hidden sm:inline-flex items-center gap-1 font-mono text-zinc-400" dir="ltr">
                <Mail className="h-3 w-3 text-amber-400" />
                {restaurant.ownerEmail.replace(/(^[^@]{2})[^@]*(@.*$)/, "$1****$2")}
              </span>
            )}
          </div>
          {restaurant.ownerPhone && (
            <a
              href={`https://wa.me/${restaurant.ownerPhone.replace(/\D/g, "").replace(/^0/, "20")}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              تواصل مع المدير واتساب
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
