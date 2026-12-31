"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSofra, playNotificationChime } from "@/lib/store";
import { ScreenPinGate, StaffLogoutButton } from "@/components/ScreenPinGate";
import { PwaInstallButton, readStaffLock } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { VersionBadge } from "@/components/VersionBadge";
import { LivePulseDot } from "@/components/LivePulseDot";
import { CashierDirectMessagesBanner } from "@/components/CashierDirectMessagesBanner";
import { isPlanFeatureEnabled } from "@/lib/planLimits";
import { PlatformPlansMap } from "@/lib/superAdminTypes";
import { UiPrefsToggles } from "@/components/UiPrefsToggles";
import { useUiPrefs } from "@/lib/uiPrefs";
import {
  ChefHat,
  Clock,
  CheckCircle2,
  ArrowRight,
  Flame,
  AlertCircle,
  Utensils,
  Bike,
  ShoppingBag,
  Volume2,
  VolumeX,
  RotateCcw,
  Maximize2,
  Minimize2,
  Settings,
} from "lucide-react";

export default function KDSPage() {
  return (
    <ScreenPinGate screenKey="kds" screenTitle="شاشة المطبخ التفاعلية (KDS)">
      <KDSInner />
    </ScreenPinGate>
  );
}

function KDSInner() {
  const { restaurant, orders, updateOrderStatus } = useSofra();
  const { theme, lang, isEn, toggleTheme, toggleLang } = useUiPrefs();
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap | null>(null);
  const [now, setNow] = useState<number>(0);

  useEffect(() => {
    fetch("/api/platform-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.platformPlans) setPlatformPlans(d.platformPlans);
      })
      .catch(() => {});
  }, []);

  const kdsAllowed = isPlanFeatureEnabled(restaurant, "kds", platformPlans);
  const isDemoMode = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const demoQuery = isDemoMode ? "?slug=nile-grill&demo=1" : "";
  const [staffLocked, setStaffLocked] = useState(false);
  useEffect(() => {
    setStaffLocked(Boolean(readStaffLock()));
  }, []);
  const [kdsFilter, setKdsFilter] = useState<
    "all" | "dine-in" | "delivery" | "takeaway" | "late"
  >("all");
  const [soundOn, setSoundOn] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [checkedItems, setCheckedItems] = useState<Record<string, boolean>>({});
  const [lastBumpedId, setLastBumpedId] = useState<string | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const kitchenOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === "accepted" || o.status === "preparing")
        .sort((a, b) => a.createdAt - b.createdAt),
    [orders]
  );

  const prevCountRef = useRef(kitchenOrders.length);
  useEffect(() => {
    if (kitchenOrders.length > prevCountRef.current && soundOn) {
      playNotificationChime("order");
    }
    prevCountRef.current = kitchenOrders.length;
  }, [kitchenOrders.length, soundOn]);

  const delayLimitMins = restaurant.prepSlaMinutes ?? restaurant.orderDelayAlertMinutes ?? 15;
  const warnThresholdMins = Math.max(1, Math.ceil(delayLimitMins * 0.8));

  const filteredKitchenOrders = useMemo(() => {
    return kitchenOrders.filter((o) => {
      if (kdsFilter === "dine-in") return o.type === "dine-in";
      if (kdsFilter === "delivery") return o.type === "delivery";
      if (kdsFilter === "takeaway") return o.type === "takeaway";
      if (kdsFilter === "late") {
        const mins = now > 0 ? Math.floor((now - o.createdAt) / 60000) : 0;
        return mins > delayLimitMins;
      }
      return true;
    });
  }, [kitchenOrders, kdsFilter, now, delayLimitMins]);

  // All-Day Item Summary across active tickets
  const allDaySummary = useMemo(() => {
    const map = new Map<string, number>();
    kitchenOrders.forEach((o) => {
      o.items.forEach((it) => {
        map.set(it.nameAr, (map.get(it.nameAr) || 0) + it.quantity);
      });
    });
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [kitchenOrders]);

  const lateCount = kitchenOrders.filter(
    (o) => now > 0 && Math.floor((now - o.createdAt) / 60000) > delayLimitMins
  ).length;

  const completedToday = orders.filter(
    (o) => o.status === "ready" || o.status === "completed"
  ).length;

  const prepSamples = orders
    .filter((o) => o.readyAt && (o.acceptedAt || o.createdAt))
    .map((o) => Math.max(1, Math.round(((o.readyAt as number) - (o.acceptedAt || o.createdAt)) / 60000)));
  const avgPrepMins =
    prepSamples.length > 0
      ? Math.round(prepSamples.reduce((a, b) => a + b, 0) / prepSamples.length)
      : null;

  const toggleItemCheck = (orderId: string, idx: number) => {
    const key = `${orderId}_${idx}`;
    setCheckedItems((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleBump = (orderId: string) => {
    setLastBumpedId(orderId);
    updateOrderStatus(orderId, "ready");
  };

  const handleRecall = () => {
    if (!lastBumpedId) return;
    updateOrderStatus(lastBumpedId, "preparing");
    setLastBumpedId(null);
  };

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  if (platformPlans && !kdsAllowed) {
    return (
      <div className="min-h-screen bg-[#07090E] text-white flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full rounded-3xl border border-amber-500/30 bg-[#0D1018] p-6 text-center space-y-4">
          <ChefHat className="h-10 w-10 text-amber-400 mx-auto" />
          <h1 className="text-lg font-black">شاشة المطبخ (KDS) — متاح في باقة أعلى</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            هذه الميزة مفعّلة في باقة سُفرة ULTRA (أو عند تفعيلها من إدارة المنصة). قم بالترقية من لوحة التحكم لتشغيل شاشة المطبخ التفاعلية.
          </p>
          <div className="flex gap-2 justify-center">
            {!staffLocked && (
              <Link href={`/dashboard${demoQuery}`} className="rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-zinc-950">
                الترقية من لوحة التحكم
              </Link>
            )}
            <Link href={`/pos${demoQuery}`} className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white">
              العودة للكاشير
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0B0F14] text-white flex flex-col">
      {/* Commercial KDS Telemetry Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#131922]/95 backdrop-blur-xl px-3 sm:px-5 py-3">
        <div className="mx-auto max-w-[1560px] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            {!staffLocked && (
              <Link
                href={`/pos${demoQuery}`}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white shrink-0 transition"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <SofraBrandLogo className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black flex items-center gap-1.5 truncate">
                <ChefHat className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="truncate">
                  {isEn ? `Kitchen (KDS) — ${restaurant.nameEn || restaurant.nameAr}` : `شاشة المطبخ (KDS) — ${restaurant.nameAr}`}
                </span>
              </h1>
              <p className="text-[10px] sm:text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                <LivePulseDot size="sm" />
                <span>
                  {isEn
                    ? "Live — Tap an item to check off or Bump when ready"
                    : "مباشر — اضغط على أي صنف للشطب أو «تجهيز كامل» للإرسال"}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto min-w-0 flex-wrap">
            {/* Channel Filters with live counts */}
            <div className="no-scrollbar flex items-center gap-1 rounded-xl border border-white/10 bg-[#0B0F14] p-1 text-[11px] font-bold max-w-full overflow-x-auto flex-nowrap">
              {(
                [
                  { id: "all", label: `الكل (${kitchenOrders.length})` },
                  { id: "dine-in", label: "صالة" },
                  { id: "delivery", label: "دليفري" },
                  { id: "takeaway", label: "تيك أواي" },
                  { id: "late", label: `متأخر (${lateCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKdsFilter(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 transition ${
                    kdsFilter === tab.id
                      ? tab.id === "late" && lateCount > 0
                        ? "bg-rose-500 text-white font-black"
                        : "bg-amber-400 text-zinc-950 font-black"
                      : "text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {lastBumpedId && (
              <button
                type="button"
                onClick={handleRecall}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                title="تراجع وإرجاع آخر أوردر تم تجهيزه"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>تراجع</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              title={soundOn ? "كتم صوت الأوردرات" : "تفعيل صوت الأوردرات"}
              className={`rounded-xl border p-2 transition ${
                soundOn
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-white/5 text-zinc-500"
              }`}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              title="ملء الشاشة"
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
            >
              {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            </button>

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setSettingsMenuOpen((v) => !v)}
                aria-expanded={settingsMenuOpen}
                aria-label={isEn ? "Display settings" : "إعدادات العرض"}
                title={isEn ? "Display settings (Theme & Language)" : "إعدادات العرض (المظهر واللغة)"}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
              >
                <Settings className="h-4 w-4" />
              </button>
              {settingsMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setSettingsMenuOpen(false)} aria-hidden="true" />
                  <div
                    className={`absolute ${isEn ? "right-0" : "left-0"} top-full mt-2 w-52 rounded-2xl border border-white/15 bg-[#111520] p-2.5 shadow-2xl z-50 space-y-2`}
                  >
                    <p className="text-[10px] font-bold text-zinc-400 px-1">
                      {isEn ? "Display Preferences" : "تفضيلات الشاشة"}
                    </p>
                    <UiPrefsToggles
                      theme={theme}
                      lang={lang}
                      onToggleTheme={toggleTheme}
                      onToggleLang={toggleLang}
                    />
                  </div>
                </>
              )}
            </div>

            <PwaInstallButton label={isEn ? "Install KDS" : "تثبيت المطبخ"} />
            <StaffLogoutButton isDemoMode={isDemoMode} />

            {lateCount > 0 && (
              <div className="flex items-center gap-1 rounded-xl bg-rose-500/20 border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-black text-rose-300 tabular-nums">
                <AlertCircle className="h-3.5 w-3.5" />
                <span>متأخر: {lateCount}</span>
              </div>
            )}
          </div>
        </div>
      </header>
      <CashierDirectMessagesBanner role="kitchen" />

      {/* All-Day Production Summary Strip */}
      {allDaySummary.length > 0 && (
        <div className="border-b border-white/[0.08] bg-[#10151E] px-4 py-2.5">
          <div className="mx-auto max-w-[1560px] flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            <span className="shrink-0 flex items-center gap-1.5 text-xs font-black text-amber-400">
              <Flame className="h-4 w-4" />
              إجمالي المطلوب تحضيره:
            </span>
            {allDaySummary.map(([name, qty]) => (
              <span
                key={name}
                className="shrink-0 rounded-xl bg-[#1B2330] border border-white/10 px-3 py-1 text-xs font-bold text-zinc-100"
              >
                <strong className="text-amber-400 font-black tabular-nums ml-1">{qty}×</strong>
                {name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Ticket Grid (Zero Prices on Kitchen Screen) */}
      <main className="flex-1 p-4 sm:p-5 pb-16 mx-auto w-full max-w-[1560px]">
        {filteredKitchenOrders.length === 0 ? (
          <div className="rounded-3xl border border-white/[0.08] bg-[#131922] p-12 sm:p-16 text-center space-y-4 max-w-xl mx-auto my-8 shadow-2xl">
            <SofraBrandLogo className="h-16 w-16 mx-auto" />
            <div className="space-y-1">
              <p className="text-2xl font-black text-white">المطبخ جاهز — لا توجد تذاكر حالياً</p>
              <p className="text-sm text-zinc-400">
                سيظهر هنا كل طلب يقبله الكاشير فورياً مع مؤقت التحضير وإجمالي الأصناف
              </p>
            </div>
            <div className="inline-flex items-center gap-4 rounded-2xl border border-white/10 bg-[#0B0F14] px-5 py-2.5 text-xs font-bold text-zinc-300 tabular-nums">
              <span>تم تجهيز {completedToday} أوردر اليوم</span>
              <span>•</span>
              <span className="text-emerald-400">
                هدف SLA: {delayLimitMins} د{avgPrepMins !== null ? ` (المتوسط الفعلي: ${avgPrepMins} د)` : ""}
              </span>
            </div>
          </div>
        ) : (
          <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredKitchenOrders.map((order) => {
              const mins = now > 0 ? Math.max(0, Math.floor((now - order.createdAt) / 60000)) : 0;
              const isLate = mins > delayLimitMins;
              const isWarn = mins >= warnThresholdMins && mins <= delayLimitMins;

              const headerBg = isLate
                ? "bg-rose-600 text-white"
                : isWarn
                  ? "bg-amber-400 text-zinc-950"
                  : "bg-emerald-500 text-zinc-950";

              return (
                <div
                  key={order.id}
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between shadow-2xl bg-[#131922] ${
                    isLate ? "border-rose-500/70" : isWarn ? "border-amber-400/50" : "border-white/10"
                  }`}
                >
                  <div>
                    {/* High-Contrast SLA Header */}
                    <div className={`px-4 py-3 flex items-center justify-between ${headerBg}`}>
                      <div>
                        <span className="text-3xl font-black tabular-nums leading-none">
                          #{order.orderNumber}
                        </span>
                        <p className="text-xs font-black opacity-95 flex items-center gap-1 mt-1">
                          {order.type === "dine-in" ? (
                            <>
                              <Utensils className="h-3.5 w-3.5" />
                              {order.isAddOnRound
                                ? `إضافة — ترابيزة ${order.tableNumber} (دفعة #${order.roundNumber || 2})`
                                : `صالة — ترابيزة ${order.tableNumber}`}
                            </>
                          ) : order.type === "takeaway" ? (
                            <>
                              <ShoppingBag className="h-3.5 w-3.5" />
                              تيك أواي
                            </>
                          ) : (
                            <>
                              <Bike className="h-3.5 w-3.5" />
                              دليفري
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl bg-black/25 px-3 py-1.5 text-base font-black tabular-nums">
                        <Clock className="h-4 w-4" />
                        <span>{mins} د</span>
                      </div>
                    </div>

                    {/* Ticket Items (Tap-to-Check, No Prices) */}
                    <div className="p-4 space-y-3">
                      {order.items.map((item, idx) => {
                        const checked = Boolean(checkedItems[`${order.id}_${idx}`]);
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => toggleItemCheck(order.id, idx)}
                            className={`w-full text-right border-b border-white/10 pb-2.5 last:border-0 last:pb-0 transition ${
                              checked ? "opacity-45 line-through" : ""
                            }`}
                          >
                            <div className="flex items-start gap-2.5">
                              <span className="rounded-lg bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-lg font-black text-amber-300 tabular-nums shrink-0">
                                {item.quantity}×
                              </span>
                              <p className="text-base sm:text-lg font-extrabold text-white leading-snug">
                                {item.nameAr}
                              </p>
                            </div>
                            {item.selectedAddons.length > 0 && (
                              <p className="text-xs font-bold text-amber-300 mt-1 pr-11">
                                + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                              </p>
                            )}
                            {item.notes && (
                              <p className="mt-1.5 rounded-xl bg-rose-600 px-3 py-1.5 text-xs sm:text-sm font-black text-white">
                                ملاحظة: {item.notes}
                              </p>
                            )}
                          </button>
                        );
                      })}
                      {order.isAddOnRound && order.deltaItems && order.deltaItems.length > 0 && (
                        <div className="rounded-xl border border-sky-400/50 bg-sky-500/20 px-3 py-2 text-xs font-black text-sky-200 space-y-1">
                          <p>➕ إضافة جديدة — طاولة #{order.tableNumber || "-"}</p>
                          <p className="text-[11px] font-bold text-sky-100">
                            {order.deltaItems.map((d) => `${d.quantity}× ${d.nameAr}`).join("، ")}
                          </p>
                        </div>
                      )}
                      {order.kitchenAlertNote && (
                        <div className="rounded-xl border border-rose-400/60 bg-rose-600/25 px-3 py-2 text-xs font-black text-rose-100">
                          ⚠️ تنبيه تعديل/إلغاء: {order.kitchenAlertNote}
                        </div>
                      )}
                      {order.generalNotes && (
                        <div className="rounded-xl border border-amber-400/45 bg-amber-500/20 px-3 py-2 text-xs font-black text-amber-200">
                          ملاحظة عامة: {order.generalNotes}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Action Footer */}
                  <div className="p-3 border-t border-white/10 bg-[#0B0F14]/60 flex gap-2">
                    {order.status === "accepted" && (
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(order.id, "preparing")}
                        className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-3.5 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                      >
                        ابدأ التحضير
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleBump(order.id)}
                      className="flex-1 flex items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3.5 text-sm font-black text-zinc-950 hover:brightness-105 active:scale-[0.99] transition shadow-lg"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                      <span>تجهيز كامل (Bump)</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <footer className="print:hidden no-print mt-8 pb-6 flex items-center justify-center gap-2 text-[11px] text-zinc-500">
          <span>شاشة المطبخ KDS • سُفرة | SofraOS</span>
          <VersionBadge inline />
        </footer>
      </main>
    </div>
  );
}
