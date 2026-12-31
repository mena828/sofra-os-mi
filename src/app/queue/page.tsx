"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSofra, playNotificationChime } from "@/lib/store";
import { ScreenPinGate, StaffLogoutButton } from "@/components/ScreenPinGate";
import { PwaInstallButton, readStaffLock } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { LivePulseDot } from "@/components/LivePulseDot";
import { VersionBadge } from "@/components/VersionBadge";
import { isPlanFeatureEnabled } from "@/lib/planLimits";
import { PlatformPlansMap } from "@/lib/superAdminTypes";
import { UiPrefsToggles } from "@/components/UiPrefsToggles";
import { useUiPrefs } from "@/lib/uiPrefs";
import {
  ArrowRight,
  Clock,
  CheckCircle2,
  Volume2,
  VolumeX,
  Utensils,
  Bike,
  ShoppingBag,
  Maximize2,
  Minimize2,
  Megaphone,
  Settings,
} from "lucide-react";

export default function QueueScreenPage() {
  return (
    <ScreenPinGate screenKey="queue" screenTitle="شاشة النداء الصوتي والانتظار (TV)">
      <QueueInner />
    </ScreenPinGate>
  );
}

function QueueInner() {
  const { restaurant, orders } = useSofra();
  const { theme, lang, isEn, toggleTheme, toggleLang } = useUiPrefs();
  const [settingsMenuOpen, setSettingsMenuOpen] = useState(false);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap | null>(null);
  const [soundOn, setSoundOn] = useState(true);

  useEffect(() => {
    fetch("/api/platform-config", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (d?.platformPlans) setPlatformPlans(d.platformPlans);
      })
      .catch(() => {});
  }, []);

  const queueAllowed = isPlanFeatureEnabled(restaurant, "queueScreen", platformPlans);
  const isDemoMode = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const demoQuery = isDemoMode ? "?slug=nile-grill&demo=1" : "";
  const [staffLocked, setStaffLocked] = useState(false);
  useEffect(() => {
    setStaffLocked(Boolean(readStaffLock()));
  }, []);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState("");
  const [spotlightOrder, setSpotlightOrder] = useState<number | null>(null);

  const preparing = orders.filter((o) => o.status === "accepted" || o.status === "preparing");
  const ready = orders.filter((o) => o.status === "ready");
  const announcedIdsRef = useRef<Set<string>>(new Set());
  const speechQueueRef = useRef<number[]>([]);
  const speakingRef = useRef(false);
  const initializedRef = useRef(false);

  const processSpeechQueue = useCallback(() => {
    if (speakingRef.current || speechQueueRef.current.length === 0) return;
    if (typeof window === "undefined") return;
    const nextNum = speechQueueRef.current.shift()!;
    speakingRef.current = true;
    setSpotlightOrder(nextNum);

    try {
      playNotificationChime("order");
    } catch {
      // ignore
    }

    if ("speechSynthesis" in window) {
      try {
        const utter = new SpeechSynthesisUtterance(
          `طلب رقم ${nextNum} جاهز للاستلام الآن`
        );
        utter.lang = "ar-EG";
        utter.rate = 0.95;
        utter.pitch = 1.05;
        utter.onend = () => {
          speakingRef.current = false;
          setTimeout(processSpeechQueue, 400);
        };
        utter.onerror = () => {
          speakingRef.current = false;
          setTimeout(processSpeechQueue, 400);
        };
        window.speechSynthesis.speak(utter);
        return;
      } catch {
        // fallback if speechSynthesis blocked
      }
    }
    setTimeout(() => {
      speakingRef.current = false;
      processSpeechQueue();
    }, 1800);
  }, []);

  const announceOrder = useCallback(
    (orderNumber: number) => {
      setSpotlightOrder(orderNumber);
      if (!soundOn) return;
      speechQueueRef.current.push(orderNumber);
      processSpeechQueue();
    },
    [soundOn, processSpeechQueue]
  );

  useEffect(() => {
    const updateClock = () => {
      try {
        setClockText(
          new Date().toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      } catch {
        // ignore
      }
    };
    updateClock();
    const t = setInterval(updateClock, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!initializedRef.current) {
      ready.forEach((o) => announcedIdsRef.current.add(o.id));
      if (ready[0]) setSpotlightOrder(ready[0].orderNumber);
      initializedRef.current = true;
      return;
    }
    for (const o of ready) {
      if (!announcedIdsRef.current.has(o.id)) {
        announcedIdsRef.current.add(o.id);
        announceOrder(o.orderNumber);
      }
    }
  }, [ready, announceOrder]);

  const toggleFullscreen = () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  if (platformPlans && !queueAllowed) {
    return (
      <div className="min-h-screen bg-[#07090E] text-white flex items-center justify-center p-6" dir="rtl">
        <div className="max-w-md w-full rounded-3xl border border-amber-500/30 bg-[#0D1018] p-6 text-center space-y-4">
          <Megaphone className="h-10 w-10 text-amber-400 mx-auto" />
          <h1 className="text-lg font-black">شاشة انتظار العملاء (Queue TV) — متاح في باقة أعلى</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            هذه الميزة مفعّلة في باقة سُفرة ULTRA (أو عند تفعيلها من إدارة المنصة). قم بالترقية من لوحة التحكم لتشغيل شاشة النداء الصوتي.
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
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#0B0F14] text-white flex flex-col justify-between p-3 sm:p-5 pb-16 sm:pb-16">
      <div className="mx-auto w-full max-w-[1560px] space-y-4 flex-1 flex flex-col min-w-0">
        {/* Clean TV Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.08] bg-[#131922] px-4 py-3 shadow-xl">
          <div className="flex items-center gap-3 min-w-0">
            {!staffLocked && (
              <Link
                href={`/pos${demoQuery}`}
                className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white shrink-0 transition"
                title="العودة للكاشير"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
            <SofraBrandLogo className="h-10 w-10 sm:h-11 sm:w-11 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-xl font-black text-white truncate">
                {isEn
                  ? `${restaurant.nameEn || restaurant.nameAr} — Queue Display`
                  : `${restaurant.nameAr} — شاشة نداء العملاء`}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">
                {isEn
                  ? "Follow your order number and head to pickup when it turns green"
                  : "تابع رقم طلبك وتوجّه للاستلام فور ظهوره في القائمة الخضراء"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 min-w-0 max-w-full flex-wrap">
            {clockText && (
              <span
                dir="ltr"
                className="inline-flex items-center rounded-xl border border-white/10 bg-[#0B0F14] px-3 py-1.5 text-sm font-mono font-black text-amber-300 tabular-nums"
              >
                {clockText}
              </span>
            )}
            <button
              type="button"
              onClick={() => announceOrder(spotlightOrder || ready[0]?.orderNumber || 102)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/15 px-3 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
              title="اختبار وتفعيل النداء الصوتي"
            >
              <Megaphone className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">اختبار النداء</span>
            </button>
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              title={soundOn ? "كتم النداء الصوتي" : "تفعيل النداء الصوتي"}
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
            <div className="w-fit inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-300 shrink-0">
              <LivePulseDot size="sm" />
              <span>مباشر</span>
            </div>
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

            <PwaInstallButton label={isEn ? "Install Display" : "تثبيت الشاشة"} />
            <StaffLogoutButton isDemoMode={isDemoMode} />
          </div>
        </header>

        {/* TV Split Grid: Ready (Primary 7 cols) vs Preparing (Secondary 5 cols) */}
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-12 flex-1 min-w-0">
          {/* PRIMARY: Ready for Pickup */}
          <div className="lg:col-span-7 rounded-3xl border-2 border-emerald-500/55 bg-gradient-to-b from-emerald-500/[0.12] to-[#0E1714] p-4 sm:p-6 flex flex-col shadow-[0_24px_60px_rgba(16,185,129,0.16)] min-w-0">
            <div className="flex items-center justify-between border-b border-emerald-500/25 pb-3.5 mb-4">
              <h2 className="text-lg sm:text-2xl font-black text-emerald-300 flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6" />
                جاهز للاستلام الآن
              </h2>
              <span className="rounded-xl bg-emerald-400 px-3.5 py-1 text-xs font-black text-zinc-950 tabular-nums">
                {ready.length} جاهز
              </span>
            </div>

            {/* Spotlight Banner for Currently Called Order */}
            {spotlightOrder !== null && ready.length > 0 && (
              <div className="mb-4 rounded-2xl border border-emerald-400/50 bg-emerald-500/20 px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <LivePulseDot size="md" />
                  <span className="text-xs sm:text-sm font-black text-emerald-200">
                    النداء الحالي:
                  </span>
                </div>
                <span className="text-2xl sm:text-4xl font-black text-white tabular-nums tracking-tight">
                  #{spotlightOrder} — يتجه للاستلام
                </span>
              </div>
            )}

            {ready.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-16 text-zinc-400 text-sm space-y-2">
                <CheckCircle2 className="h-10 w-10 opacity-30 text-emerald-400" />
                <p>سيظهر رقم طلبك هنا بالصوت والضوء فور جاهزيته</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4 content-start">
                {ready.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => announceOrder(o.orderNumber)}
                    className="rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-500 p-5 sm:p-7 text-center text-zinc-950 shadow-[0_14px_35px_rgba(16,185,129,0.35)] hover:brightness-105 transition flex flex-col items-center justify-center gap-1.5"
                    title="اضغط لإعادة النداء الصوتي"
                  >
                    <span className="text-5xl sm:text-7xl font-black tabular-nums tracking-tight leading-none">
                      #{o.orderNumber}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-black/15 px-3 py-0.5 text-xs font-black text-zinc-950">
                      {o.type === "dine-in" ? (
                        <>
                          <Utensils className="h-3.5 w-3.5" />
                          صالة {o.tableNumber ? `• ترابيزة ${o.tableNumber}` : ""}
                        </>
                      ) : o.type === "takeaway" ? (
                        <>
                          <ShoppingBag className="h-3.5 w-3.5" />
                          {o.customerName || "تيك أواي"}
                        </>
                      ) : (
                        <>
                          <Bike className="h-3.5 w-3.5" />
                          {o.customerName || "دليفري"}
                        </>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SECONDARY: Preparing */}
          <div className="lg:col-span-5 rounded-3xl border border-white/[0.08] bg-[#131922] p-4 sm:p-6 flex flex-col shadow-2xl min-w-0">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5 mb-4">
              <h2 className="text-lg sm:text-2xl font-black text-amber-400 flex items-center gap-2.5">
                <Clock className="h-6 w-6" />
                جاري التجهيز
              </h2>
              <span className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3 py-1 text-xs font-black text-amber-300 tabular-nums">
                {preparing.length} طلب
              </span>
            </div>

            {preparing.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-16 text-zinc-500 text-sm space-y-2">
                <Clock className="h-9 w-9 opacity-30" />
                <p>لا توجد طلبات قيد التجهيز حالياً</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 content-start">
                {preparing.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-[#1B2330] border border-amber-400/25 p-4 sm:p-5 text-center shadow-lg flex flex-col items-center justify-center gap-1.5"
                  >
                    <span className="text-3xl sm:text-5xl font-black text-amber-300 tabular-nums tracking-tight">
                      #{o.orderNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      {o.type === "dine-in"
                        ? `صالة ${o.tableNumber ? `• ت ${o.tableNumber}` : ""}`
                        : o.type === "takeaway"
                          ? "تيك أواي"
                          : "دليفري"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Welcome Ticker */}
        <footer className="rounded-2xl border border-white/[0.08] bg-[#131922] px-4 py-3 text-center text-xs sm:text-sm font-semibold text-zinc-300 flex flex-wrap items-center justify-center gap-2">
          <span>
            {restaurant.receiptConfig?.headerNote || `أهلاً بكم في ${restaurant.nameAr}`} • يرجى التوجّه إلى كاونتر الاستلام فور ظهور رقم طلبك في خانة «جاهز للاستلام الآن»
          </span>
          <VersionBadge inline />
        </footer>
      </div>
    </div>
  );
}
