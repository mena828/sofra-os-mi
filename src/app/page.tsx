"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { AuthSubscriptionModal } from "@/components/AuthSubscriptionModal";
import { SofraWordmark, SofraBrandLogo } from "@/components/SofraWordmark";
import { VersionBadge } from "@/components/VersionBadge";
import { LastGuestMenuEntry, readLastGuestMenu } from "@/lib/guestMenuGuard";
import { subscribeRealtimeConfig } from "@/lib/realtimeBus";
import { MelorAiWidget } from "@/components/MelorAiWidget";
import { LivePulseDot } from "@/components/LivePulseDot";
import { PwaInstallButton, PwaEntryRedirect } from "@/components/PwaInstallButton";
import { AnimatedCheck3D } from "@/components/AnimatedCheck3D";
import { PlanTier } from "@/lib/types";
import {
  DEFAULT_LANDING_CMS,
  DEFAULT_PLATFORM_PLANS,
  LandingCmsConfig,
  PlatformPlansMap,
} from "@/lib/superAdminTypes";
import {
  Sparkles,
  QrCode,
  Monitor,
  Printer,
  ShieldCheck,
  TrendingUp,
  Check,
  Smartphone,
  ChefHat,
  LayoutDashboard,
  Clock,
  Zap,
  Globe,
  Tv,
  ArrowUpLeft,
  Star,
  Layers,
  CreditCard,
  X,
} from "lucide-react";

// Hero Typography & Metrics Preset:
// 1 = Original Cairo font + stacked metrics (Saved Preset #1)
// 2 = Hamdy V2 Bold headline + layered overlapping depth numbers (Preset #2)
const HERO_STYLE_PRESET: 1 | 2 = 2;

export default function LandingPage() {
  const [activeSessionLink, setActiveSessionLink] = useState<{
    href: string;
    labelAr: string;
    labelEn: string;
  } | null>(null);
  const [lastGuestMenu, setLastGuestMenu] = useState<LastGuestMenuEntry | null>(null);
  const [guestBannerDismissed, setGuestBannerDismissed] = useState(false);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap>(DEFAULT_PLATFORM_PLANS);
  const [landingCms, setLandingCms] = useState<LandingCmsConfig>(DEFAULT_LANDING_CMS);
  const [lang, setLang] = useState<"ar" | "en">("ar");
  const [monthlySales, setMonthlySales] = useState(120000);
  const [commissionRate, setCommissionRate] = useState(25);
  const [activeSimTab, setActiveSimTab] = useState<"menu" | "pos" | "kds">("pos");
  const [billingCycle, setBillingCycle] = useState<"monthly" | "yearly">("monthly");
  const [authModal, setAuthModal] = useState<{
    open: boolean;
    mode: "login" | "register";
    plan: PlanTier;
  }>({ open: false, mode: "register", plan: "growth" });

  useEffect(() => {
    try {
      const refParam = new URLSearchParams(window.location.search).get("ref")?.trim() || "";
      if (/^[A-Za-z0-9_-]{2,32}$/.test(refParam)) {
        sessionStorage.setItem("sofra_ref_code", refParam.toUpperCase());
      }
    } catch {
      // ignore storage access issues
    }
    const syncActiveBanner = () => {
      try {
        const adminActive = sessionStorage.getItem("sofra_admin_active") === "1";
        const activeSlug = localStorage.getItem("sofra_active_slug");
        const sessionRole = localStorage.getItem("sofra_session_role");
        const isRealRestaurantSession = Boolean(activeSlug && activeSlug !== "nile-grill");

        if (adminActive) {
          setActiveSessionLink({
            href: "/admin",
            labelAr: "أنت مسجل الدخول — لوحة المطور",
            labelEn: "Signed in — Developer Admin",
          });
        } else if (isRealRestaurantSession) {
          const targetRoute =
            sessionRole === "kitchen"
              ? "/kds"
              : sessionRole === "cashier"
                ? "/pos"
                : "/dashboard";
          let activeRestaurantNameAr = "";
          let activeRestaurantNameEn = "";
          try {
            const rawState = localStorage.getItem("sofra_os_state_v1");
            if (rawState) {
              const parsed = JSON.parse(rawState) as {
                restaurant?: { slug?: string; nameAr?: string; nameEn?: string };
              };
              if (
                parsed?.restaurant?.slug === activeSlug ||
                (!parsed?.restaurant?.slug && activeSlug)
              ) {
                activeRestaurantNameAr = parsed?.restaurant?.nameAr?.trim() || "";
                activeRestaurantNameEn = parsed?.restaurant?.nameEn?.trim() || "";
              }
            }
          } catch {
            // ignore malformed storage
          }
          setActiveSessionLink({
            href: targetRoute,
            labelAr: activeRestaurantNameAr
              ? `أنت مسجل الدخول: ${activeRestaurantNameAr} — العودة إلى لوحة التحكم`
              : "أنت مسجل الدخول — العودة إلى لوحة التحكم",
            labelEn:
              activeRestaurantNameEn || activeRestaurantNameAr
                ? `Signed in: ${activeRestaurantNameEn || activeRestaurantNameAr} — Return to Dashboard`
                : "Signed in — Return to Dashboard",
          });
        } else {
          setActiveSessionLink(null);
          const guestEntry = readLastGuestMenu();
          setLastGuestMenu(guestEntry || null);
        }
      } catch {
        // ignore storage access issues
      }
    };
    syncActiveBanner();

    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bc = new BroadcastChannel("sofra_auth_sync");
        bc.onmessage = (ev) => {
          if (ev.data?.type === "sofra_logout") {
            setActiveSessionLink(null);
            setLastGuestMenu(null);
          } else {
            syncActiveBanner();
          }
        };
      }
    } catch {
      // ignore
    }
    const onStorageSync = (e: StorageEvent) => {
      if (
        e.key === "sofra_active_slug" ||
        e.key === "sofra_session_role" ||
        e.key === "sofra_last_guest_menu" ||
        e.key === "sofra_os_state_v1"
      ) {
        syncActiveBanner();
      }
    };
    window.addEventListener("storage", onStorageSync);
    window.addEventListener("sofra:google-logout", syncActiveBanner);

    try {
      const rawDraft = sessionStorage.getItem("sofra_auth_draft");
      if (rawDraft) {
        const draft = JSON.parse(rawDraft) as {
          mode?: "login" | "register";
          plan?: PlanTier;
          billing?: "monthly" | "yearly";
        };
        if (draft.billing) setBillingCycle(draft.billing);
        setAuthModal({
          open: true,
          mode: draft.mode || "register",
          plan: draft.plan || "growth",
        });
      }
    } catch {
      // ignore
    }

    const handleOpenAuth = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: "login" | "register"; plan?: PlanTier }>).detail;
      setAuthModal({
        open: true,
        mode: detail?.mode || "register",
        plan: detail?.plan || "growth",
      });
    };
    window.addEventListener("sofra:open-auth", handleOpenAuth);

    const fetchPlatformConfig = () => {
      fetch("/api/platform-config", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d?.platformPlans) {
            setPlatformPlans({
              free: { ...DEFAULT_PLATFORM_PLANS.free, ...(d.platformPlans.free || {}) },
              growth: { ...DEFAULT_PLATFORM_PLANS.growth, ...(d.platformPlans.growth || {}) },
              business: { ...DEFAULT_PLATFORM_PLANS.business, ...(d.platformPlans.business || {}) },
            });
          }
          if (d?.landingCms) {
            const mergedCms = { ...DEFAULT_LANDING_CMS, ...d.landingCms };
            setLandingCms(mergedCms);
            if (mergedCms.seoTitle && typeof document !== "undefined") {
              document.title = mergedCms.seoTitle;
            }
          }
        })
        .catch(() => {});
    };

    fetchPlatformConfig();
    const unsubRealtime = subscribeRealtimeConfig(
      () => {
        fetchPlatformConfig();
      },
      { topics: ["homepage_cms", "plans", "broadcasts", "maintenance", "kill_switch"] }
    );

    return () => {
      window.removeEventListener("sofra:open-auth", handleOpenAuth);
      window.removeEventListener("storage", onStorageSync);
      window.removeEventListener("sofra:google-logout", syncActiveBanner);
      bc?.close();
      unsubRealtime();
    };
  }, []);
  const [btnPos, setBtnPos] = useState({ x: 50, y: 50 });
  const [btnHovered, setBtnHovered] = useState(false);

  const isAr = lang === "ar";
  const monthlySaved = Math.round((monthlySales * commissionRate) / 100);
  const yearlySaved = monthlySaved * 12;

  const freeCfg = platformPlans.free;
  const growthCfg = platformPlans.growth;
  const businessCfg = platformPlans.business;
  const priceGrowth = billingCycle === "monthly" ? growthCfg.monthlyPrice : growthCfg.yearlyPerMonth;
  const priceBusiness = billingCycle === "monthly" ? businessCfg.monthlyPrice : businessCfg.yearlyPerMonth;
  const growthSavings = Math.max(0, growthCfg.monthlyPrice * 12 - growthCfg.yearlyTotal);
  const businessSavings = Math.max(0, businessCfg.monthlyPrice * 12 - businessCfg.yearlyTotal);
  const freeFeatures = freeCfg.features?.length ? freeCfg.features : DEFAULT_PLATFORM_PLANS.free.features || [];
  const growthFeatures = growthCfg.features?.length ? growthCfg.features : DEFAULT_PLATFORM_PLANS.growth.features || [];
  const businessFeatures = businessCfg.features?.length ? businessCfg.features : DEFAULT_PLATFORM_PLANS.business.features || [];

  const toggleLang = () => {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    if (typeof document !== "undefined") {
      document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
      document.documentElement.lang = next;
    }
  };

  return (
    <div className="min-h-screen w-full max-w-full bg-[#070709] text-zinc-100 overflow-x-clip">
      <PwaEntryRedirect />
      {/* Executive Subtle Ambient Grid & Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div
          className="absolute inset-0 opacity-[0.035]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
            backgroundSize: "48px 48px",
          }}
        />
        <div className="absolute -top-48 right-1/4 h-[500px] w-[500px] rounded-full bg-amber-500/12 blur-[140px]" />
        <div className="absolute top-1/2 -left-32 h-[420px] w-[420px] rounded-full bg-emerald-500/8 blur-[140px]" />
      </div>

      {/* Floating Centered Glassmorphic Header */}
      {activeSessionLink && (
        <div className="relative z-50 mx-auto max-w-6xl px-3 pt-2.5 sm:px-6">
          <div className="flex items-center justify-center">
            <Link
              href={activeSessionLink.href}
              className="inline-flex items-center gap-2 rounded-full border border-amber-500/35 bg-amber-500/10 px-3.5 py-1.5 text-[11px] sm:text-xs font-bold text-amber-300 backdrop-blur-md hover:bg-amber-500/20 transition"
            >
              <LayoutDashboard className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              <span>{isAr ? activeSessionLink.labelAr : activeSessionLink.labelEn}</span>
              <ArrowUpLeft className="h-3.5 w-3.5 text-amber-400 shrink-0" />
            </Link>
          </div>
        </div>
      )}
      {!activeSessionLink && lastGuestMenu && !guestBannerDismissed && (
        <div className="relative z-50 mx-auto max-w-6xl px-3 pt-2.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-100 backdrop-blur-md shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <QrCode className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate sm:whitespace-normal">
                كنت تتصفح منيو <strong>{lastGuestMenu.name}</strong>
                {lastGuestMenu.tableNumber ? ` (ترابيزة ${lastGuestMenu.tableNumber})` : ""} — هل تود العودة لإكمال طلبك؟
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={`/m/${encodeURIComponent(lastGuestMenu.slug)}${
                  lastGuestMenu.tableNumber ? `?table=${lastGuestMenu.tableNumber}` : ""
                }`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
              >
                <span>العودة إلى المنيو</span>
                <ArrowUpLeft className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                aria-label="إغلاق التنبيه"
                onClick={() => setGuestBannerDismissed(true)}
                className="rounded-lg border border-white/15 bg-white/5 p-1 text-zinc-300 hover:bg-white/15 hover:text-white transition"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
      <header className="sticky top-3 z-50 mx-auto max-w-6xl px-3 sm:px-6">
        <div className="flex items-center justify-between rounded-2xl border border-white/15 border-t-white/25 bg-[#0C0E14]/75 px-4 py-2.5 backdrop-blur-2xl shadow-[0_18px_45px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]">
          <div className="flex items-center gap-2 sm:gap-3">
            <SofraBrandLogo className="h-11 w-11 sm:h-12 sm:w-12" />
            <div className="flex items-center gap-2.5">
              {isAr ? (
                <SofraWordmark className="text-[24px] sm:text-[26px]" />
              ) : (
                <span className="font-agoka text-xl sm:text-2xl leading-none tracking-wide [text-box:trim-both_cap_alphabetic] bg-gradient-to-l from-[#FFF1BD] via-[#E5B85B] to-[#B87D24] bg-clip-text text-transparent">
                  Sofra
                </span>
              )}
              {isAr && (
                <span className="hidden sm:inline-flex items-center font-agoka text-lg sm:text-[20px] leading-none [text-box:trim-both_cap_alphabetic] tracking-wide text-[#E5B85B]">
                  Sofra
                </span>
              )}
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-7 text-xs font-bold text-zinc-300">
            <a href="#live-demo" className="hover:text-amber-400 transition-colors">
              {isAr ? "الشاشات" : "Screens"}
            </a>
            <a href="#calculator" className="hover:text-amber-400 transition-colors">
              {isAr ? "حاسبة التوفير" : "Savings"}
            </a>
            <a href="#architecture" className="hover:text-amber-400 transition-colors">
              {isAr ? "المميزات" : "Features"}
            </a>
            <a href="#pricing" className="hover:text-amber-400 transition-colors">
              {isAr ? "الباقات" : "Pricing"}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <PwaInstallButton label={isAr ? "تثبيت التطبيق" : "Install App"} />
            <button
              onClick={toggleLang}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 transition"
            >
              <Globe className="h-3.5 w-3.5 text-amber-400" />
              <span>{isAr ? "EN" : "عربي"}</span>
            </button>
            <button
              onClick={() => setAuthModal({ open: true, mode: "login", plan: "growth" })}
              className="hidden sm:inline-flex rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
            >
              {isAr ? "دخول" : "Sign In"}
            </button>
            <button
              onClick={() => setAuthModal({ open: true, mode: "register", plan: "free" })}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 sm:px-4 py-2 text-xs font-black text-zinc-950 shadow-[0_6px_18px_rgba(245,158,11,0.3)] hover:brightness-110 transition whitespace-nowrap"
            >
              {isAr ? "ابدأ مجاناً" : "Start Free"}
            </button>
          </div>
        </div>
      </header>

      {/* Seasonal Promo Banner (from Landing CMS, auto-hidden on expiry) */}
      {(() => {
        const promoText = landingCms.seasonalPromoText?.trim();
        if (!promoText) return null;
        if (landingCms.seasonalPromoExpiresAt) {
          const exp = Date.parse(landingCms.seasonalPromoExpiresAt);
          if (Number.isFinite(exp) && exp <= Date.now()) return null;
        }
        return (
          <div className="mx-auto max-w-7xl px-4 pt-4 sm:px-6">
            <div className="rounded-2xl border border-amber-400/35 bg-gradient-to-r from-amber-500/20 via-amber-500/10 to-emerald-500/15 px-4 py-2.5 text-center text-xs sm:text-sm font-black text-amber-200 shadow-lg">
              {promoText}
            </div>
          </div>
        );
      })()}

      {/* Hero Section */}
      <section className="relative mx-auto max-w-7xl px-4 pt-3.5 pb-10 sm:px-6 sm:pt-6 sm:pb-12 lg:pt-9 lg:pb-16">
        <div className="grid gap-7 sm:gap-10 lg:gap-12 lg:grid-cols-12 lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-6 min-w-0 space-y-3.5 sm:space-y-5 text-center"
          >
            <div className="flex flex-col items-center w-full gap-3 sm:gap-4">
              <div className="inline-flex max-w-full items-center justify-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 sm:px-4 py-1 sm:py-1.5 text-[10px] sm:text-xs font-bold text-amber-300 text-center leading-relaxed mb-1 sm:mb-2">
                <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-400 shrink-0" />
                <span>
                  {isAr
                    ? landingCms.heroBadge?.trim() || "منظومة سُفرة السحابية للمطاعم والكافيهات • 0% عمولة على الطلبات"
                    : "0% Commission — Browser-Based Cloud POS & 3D Menu"}
                </span>
              </div>

              <h1
                className={`w-full font-black tracking-tight text-white text-center overflow-visible px-2 ${
                  !isAr
                    ? "font-agoka text-3xl sm:text-5xl lg:text-[52px] leading-[1.22]"
                    : HERO_STYLE_PRESET === 2
                    ? "font-hamdy text-[clamp(1.18rem,5.2vw,1.5rem)] sm:text-[clamp(1.55rem,2.65vw,2.4rem)] leading-[1.8] sm:leading-[1.95] mt-1 sm:mt-2"
                    : "text-3xl sm:text-5xl lg:text-[54px] leading-[1.35] mt-1 sm:mt-2"
                }`}
              >
                {isAr ? (
                  <span className="flex flex-col items-center gap-2 sm:gap-3.5 overflow-visible px-2">
                    <span className="block whitespace-nowrap">النظام السحابي المتكامل</span>
                    <span className="block whitespace-nowrap overflow-visible px-1">
                      لإدارة{" "}
                      <span className="inline-block py-1.5 px-3 sm:px-4 overflow-visible bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                        مطعمك
                        <span className="inline-block w-2 sm:w-3" aria-hidden="true" />
                        أو
                        <span className="inline-block w-2.5 sm:w-3.5" aria-hidden="true" />
                        كافيهك
                      </span>
                    </span>
                    <span className="block whitespace-nowrap">ومضاعفة مبيعاتك</span>
                  </span>
                ) : (
                  <>
                    The Complete{" "}
                    <span className="inline-block bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                      Cloud OS
                    </span>{" "}
                    For Restaurants &amp; Cafes
                  </>
                )}
              </h1>
            </div>

            <p className="max-w-xl mx-auto text-center text-[13px] leading-relaxed text-zinc-400 sm:text-lg">
              {isAr
                ? "منيو 3D ذكي بـ 3 قوالب، كاشير سحابي يطبع بون حراري 80mm تلقائياً (حتى لو مفيش شاشة في المطبخ أو البار)، وحماية متكاملة ضد الطلبات الوهمية."
                : "3D QR Menu with 3 dynamic templates, Cloud POS with auto 80mm thermal printing for kitchen & bar, and multi-layer anti-spam protection."}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-3 pt-0.5 sm:pt-1">
              <Link
                href="/m/nile-grill?table=4&demo=1"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 px-4 sm:px-6 py-2.5 sm:py-3.5 text-xs sm:text-sm font-black text-zinc-950 shadow-xl shadow-amber-500/25 hover:brightness-110 transition"
              >
                <Smartphone className="h-4 w-4" />
                {isAr ? "افتح المنيو التفاعلي الآن" : "Open Live Menu"}
              </Link>
              <Link
                href="/pos?slug=nile-grill&demo=1"
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 sm:px-5 py-2.5 sm:py-3.5 text-xs sm:text-sm font-bold text-white hover:bg-white/10 transition"
              >
                <Monitor className="h-4 w-4 text-emerald-400" />
                {isAr ? "جرب شاشة الكاشير" : "Try Cloud POS"}
              </Link>
            </div>

            {/* Trust Metrics (Preset 1 vs Preset 2 Overlapping Depth Effect) */}
            {HERO_STYLE_PRESET === 1 ? (
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10">
                <div>
                  <p className="text-xl sm:text-2xl font-black text-white">0%</p>
                  <p className="text-[11px] text-zinc-400">{isAr ? "عمولة على الأوردرات" : "Order Commission"}</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-black text-amber-400">80mm</p>
                  <p className="text-[11px] text-zinc-400">{isAr ? "طباعة حرارية تلقائية" : "Auto Thermal Print"}</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-black text-emerald-400">+22%</p>
                  <p className="text-[11px] text-zinc-400">{isAr ? "زيادة متوسط الفاتورة" : "Avg Ticket Lift"}</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 sm:gap-8 pt-3 sm:pt-4 border-t border-white/10">
                {[
                  {
                    num: "0%",
                    label: isAr ? "عمولة على الأوردرات" : "Order Commission",
                    color: "text-zinc-200",
                  },
                  {
                    num: "80mm",
                    label: isAr ? "طباعة حرارية تلقائية" : "Auto Thermal Print",
                    color: "text-amber-400",
                  },
                  {
                    num: "+22%",
                    label: isAr ? "زيادة متوسط الفاتورة" : "Avg Ticket Lift",
                    color: "text-emerald-400",
                  },
                ].map((m) => (
                  <div key={m.num} className="relative pt-5 sm:pt-7 pb-1 text-center">
                    <span
                      aria-hidden="true"
                      style={{
                        maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.08) 90%)",
                        WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.08) 90%)",
                      }}
                      className={`pointer-events-none select-none absolute top-0 right-1/2 translate-x-1/2 text-2xl sm:text-[42px] font-black leading-none tracking-tight tabular-nums ${m.color}`}
                    >
                      {m.num}
                    </span>
                    <p className="relative z-10 text-[11px] sm:text-sm font-bold text-zinc-100 leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                      {m.label}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </motion.div>

          {/* Interactive Executive System Console */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1 }}
            className="lg:col-span-6 min-w-0"
          >
            <div className="rounded-3xl bg-[#0D0F14]/90 backdrop-blur-2xl p-4 sm:p-6 border border-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.75)] space-y-4">
              {/* Console Top Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <SofraBrandLogo className="h-9 w-9" />
                  <div>
                    <p className="text-xs font-extrabold text-white">
                      {isAr ? "نيل جريل — أسوان" : "Nile Grill — Aswan"}
                    </p>
                    <p className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {isAr ? "مربوط لايف بالكاشير والمطبخ" : "Live Synced"}
                    </p>
                  </div>
                </div>

                <div className="flex gap-1 rounded-xl bg-black/40 p-1 border border-white/10 text-[11px] font-bold">
                  {[
                    { id: "pos", label: isAr ? "الكاشير" : "POS" },
                    { id: "menu", label: isAr ? "المنيو" : "Menu" },
                    { id: "kds", label: isAr ? "المطبخ" : "KDS" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      onClick={() => setActiveSimTab(tab.id as "pos" | "menu" | "kds")}
                      className={`rounded-lg px-3 py-1.5 transition ${
                        activeSimTab === tab.id
                          ? "bg-amber-500 text-zinc-950 font-black"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Cohesive Monochrome/Amber Console Body */}
              {activeSimTab === "pos" && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-white/10 bg-[#13161E] p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-black text-zinc-950">
                          #104
                        </span>
                        <div>
                          <p className="text-xs font-extrabold text-white">صالة • ترابيزة 4</p>
                          <p className="text-[10px] text-zinc-400">Geofencing ✓ • PIN ✓</p>
                        </div>
                      </div>
                      <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                        طُبع 80mm تلقائياً
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-zinc-300">
                      <div className="flex justify-between">
                        <span>1× ميكس جريل النيل الملكي</span>
                        <span className="font-bold text-white">385 ج.م</span>
                      </div>
                      <div className="flex justify-between">
                        <span>2× كركديه أسواني مثلج</span>
                        <span className="font-bold text-white">90 ج.م</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                      <span className="text-zinc-400">الإجمالي شامل الضريبة</span>
                      <span className="text-sm font-black text-amber-400">599 ج.م</span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#13161E] p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                        <Printer className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-white truncate">
                          طباعة حرارية نسختين (عميل + مطبخ بدون أسعار)
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          يعمل مباشرة بدون الحاجة لشاشة في المطبخ
                        </p>
                      </div>
                    </div>
                    <Link
                      href="/pos?slug=nile-grill&demo=1"
                      className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-500 hover:text-zinc-950 transition"
                    >
                      افتح الكاشير
                    </Link>
                  </div>
                </div>
              )}

              {activeSimTab === "menu" && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-white/10 bg-[#13161E] p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <span className="text-[10px] font-bold text-amber-400">الأكثر طلباً</span>
                      <h4 className="font-extrabold text-white text-sm truncate">
                        ميكس جريل النيل الملكي
                      </h4>
                      <p className="text-[11px] text-zinc-400 truncate">
                        كفتة + شيش طاووق + ريش ضاني + أرز بسمتي
                      </p>
                      <p className="text-sm font-black text-amber-400 pt-0.5">385 ج.م</p>
                    </div>
                    <img
                      src="/images/dish-mix-grill.jpg"
                      alt="Mix Grill"
                      className="h-20 w-24 rounded-xl object-cover border border-white/10 shrink-0"
                    />
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#13161E] px-3.5 py-2.5 flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-300">
                      اقتراح Upsell: كركديه أسواني مثلج
                    </span>
                    <span className="font-black text-emerald-400">+45 ج.م</span>
                  </div>
                </div>
              )}

              {activeSimTab === "kds" && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-white/10 bg-[#13161E] overflow-hidden">
                    <div className="bg-amber-500 text-zinc-950 px-3.5 py-2 flex justify-between items-center text-xs font-black">
                      <span>#104 • صالة ترابيزة 4</span>
                      <span>8 دقائق</span>
                    </div>
                    <div className="p-3.5 space-y-2 text-xs">
                      <p className="font-bold text-white">1× ميكس جريل النيل الملكي</p>
                      <p className="rounded bg-rose-500/20 border border-rose-500/30 px-2 py-1 text-[11px] font-bold text-rose-200">
                        ملاحظة: بدون بصل في السلطة
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Hardware & Ecosystem Visual Showcase */}
      <section className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
        <div className="glass-panel overflow-hidden rounded-3xl border border-white/15">
          <div className="grid lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 min-w-0 relative h-56 sm:h-80 lg:h-[380px]">
              <img
                src="/images/hero-system.jpg"
                alt="منظومة سُفرة للكاشير والمنيو والطباعة الحرارية"
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-l from-[#070709] via-transparent to-transparent hidden lg:block" />
            </div>
            <div className="lg:col-span-5 min-w-0 p-6 sm:p-8 space-y-4">
              <span className="inline-block rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[11px] font-extrabold text-amber-400">
                جاهز للتشغيل في أي مطعم
              </span>
              <h2 className="text-2xl font-black text-white leading-snug">
                تابلت الكاشير + موبايل العميل + طابعة 80mm في تناغم لحظي
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                كل ترابيزة ليها QR Code خاص بيها؛ بمجرد ما العميل يطلب، الأوردر بيوصل للكاشير برقم الترابيزة تلقائياً بصوت تنبيه، والطابعة الحرارية بتطبع بون العميل وبون المطبخ فوراً بدون أي تدخل يدوي.
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href="/pos?slug=nile-grill&demo=1"
                  className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                >
                  افتح شاشة الكاشير الآن
                </Link>
                <Link
                  href="/m/nile-grill?table=4&demo=1"
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
                >
                  جرب المنيو
                </Link>
              </div>
            </div>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Live System Launchpad (5 Screens Interactive Cards) */}
      {landingCms.demoLinksEnabled !== false &&
        !(landingCms.hiddenSections || []).includes("demo") && (
      <section id="live-demo" className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="glass-panel rounded-3xl p-6 sm:p-8 border border-white/10">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
            <div>
              <span className="text-xs font-extrabold uppercase tracking-wider text-amber-400">
                LIVE SYNCED ECOSYSTEM
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white mt-1">
                {isAr
                  ? "جرّب الـ 5 شاشات لايف دلوقتي (مربوطة ببعض في نفس اللحظة)"
                  : "Test All 5 Live-Synced Screens Now"}
              </h2>
            </div>
            <span className="w-fit self-start sm:self-auto inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-1.5 text-xs font-bold text-emerald-300 shrink-0">
              <LivePulseDot />
              {isAr ? "تزامن فوري عبر التابات" : "Real-time Cross-Tab Sync"}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
            {/* 1. Customer Menu Card (2 cols) */}
            <Link
              href="/m/nile-grill?table=4&demo=1"
              className="lg:col-span-2 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-400">01 • منيو العميل 3D</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    مباشر
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-amber-400 transition" />
                </div>
              </div>
              {/* Mini UI Preview */}
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-white">ميكس جريل النيل</span>
                  <span className="text-[11px] font-black text-amber-400">385 ج.م</span>
                </div>
                <div className="flex gap-1.5 text-[10px]">
                  <span className="rounded bg-amber-500 px-2 py-0.5 font-bold text-zinc-950">صالة (4)</span>
                  <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-400">دليفري</span>
                  <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-400 mr-auto">سُفرة AI</span>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                المنيو الرقمي الذي يتصفحه العميل ويطلب منه مباشرة من موبايله
              </p>
            </Link>

            {/* 2. Cloud POS Card (2 cols) */}
            <Link
              href="/pos?slug=nile-grill&demo=1"
              className="lg:col-span-2 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-emerald-400">02 • شاشة الكاشير POS</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    مباشر
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-emerald-400 transition" />
                </div>
              </div>
              {/* Mini Split-Pane Preview */}
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg bg-white/5 p-2 space-y-1">
                  <p className="font-black text-white">#107 • صالة 4</p>
                  <p className="text-emerald-400 font-bold">422 ج.م</p>
                </div>
                <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 p-2 flex flex-col justify-between">
                  <p className="font-bold text-emerald-300">بون 80mm</p>
                  <p className="text-zinc-300">عميل + مطبخ</p>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                استقبال الطلبات، تنبيه صوتي، وطباعة بون حراري تلقائياً
              </p>
            </Link>

            {/* 3. Owner Dashboard Card (2 cols) */}
            <Link
              href="/dashboard?slug=nile-grill&demo=1"
              className="lg:col-span-2 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-sky-400">03 • لوحة تحكم المدير</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    مباشر
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-sky-400 transition" />
                </div>
              </div>
              {/* Mini Chart + QR Preview */}
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 flex items-end justify-between gap-2 h-[66px]">
                <div className="flex items-end gap-1.5 h-full">
                  <div className="w-2.5 h-[40%] rounded-t bg-sky-500/60" />
                  <div className="w-2.5 h-[70%] rounded-t bg-sky-500/80" />
                  <div className="w-2.5 h-[100%] rounded-t bg-amber-400" />
                  <div className="w-2.5 h-[60%] rounded-t bg-sky-500/60" />
                </div>
                <div className="text-left">
                  <p className="text-[10px] text-zinc-400">موبايل 3D + QR</p>
                  <p className="text-xs font-black text-white">Z-Report</p>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                متابعة المبيعات والأرباح، تعديل المنيو، وتوليد الـ QR لايف
              </p>
            </Link>

            {/* 4. KDS Card (3 cols) */}
            <Link
              href="/kds?slug=nile-grill&demo=1"
              className="lg:col-span-3 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-rose-400">04 • شاشة المطبخ KDS (اختيارية)</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    مباشر
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-rose-400 transition" />
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg overflow-hidden border border-white/10">
                  <div className="bg-emerald-500 text-zinc-950 px-2 py-1 font-black flex justify-between">
                    <span>#105</span>
                    <span>3 د</span>
                  </div>
                  <div className="p-2 text-zinc-300 font-bold">1× ميكس جريل</div>
                </div>
                <div className="rounded-lg overflow-hidden border border-white/10">
                  <div className="bg-amber-500 text-zinc-950 px-2 py-1 font-black flex justify-between">
                    <span>#104</span>
                    <span>12 د</span>
                  </div>
                  <div className="p-2 text-zinc-300 font-bold">2× شيش طاووق</div>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                تنظيم تحضير الأوردرات للشيف بمؤقت تأخير وإجمالي المطلوب
              </p>
            </Link>

            {/* 5. Queue Display Card (3 cols) */}
            <Link
              href="/queue?slug=nile-grill&demo=1"
              className="lg:col-span-3 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-300">05 • شاشة النداء الصوتي للعملاء (TV)</span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    مباشر
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-amber-400 transition" />
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-center text-[11px] font-black">
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 py-2 text-amber-300">
                  جاري التجهيز: #105
                </div>
                <div className="rounded-lg bg-emerald-500 py-2 text-zinc-950">
                  جاهز للاستلام: #102
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                شاشة تلفزيون في صالة المطعم لنداء أرقام الطلبات الجاهزة بالصوت والضوء
              </p>
            </Link>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>
      )}

      {/* Commission Savings Calculator */}
      <section id="calculator" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="glass-panel rounded-3xl p-6 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
            <div className="lg:col-span-7 min-w-0 space-y-5">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-400">
                <TrendingUp className="h-4 w-4" />
                <span>{isAr ? "حاسبة التوفير الحقيقية" : "Commission Savings Calculator"}</span>
              </div>
              <h2 className="text-2xl font-black text-white sm:text-3xl">
                {isAr
                  ? "احسب بتدفع كام عمولة لتطبيقات التوصيل كل سنة!"
                  : "See How Much You Lose to Delivery Apps"}
              </h2>
              <p className="text-sm text-zinc-400">
                {isAr
                  ? "تطبيقات التوصيل بتاخد من 20% لـ 30% من تعبك. مع سُفرة عميلك بيطلب من منيو مطعمك بـ 0% عمولة."
                  : "Keep 100% of your revenue with direct QR & delivery ordering."}
              </p>

              <div className="space-y-4 pt-2">
                <div>
                  <div className="flex justify-between text-sm font-semibold mb-2">
                    <span className="text-zinc-300">
                      {isAr ? "مبيعات الدليفري الشهرية:" : "Monthly Delivery Sales:"}
                    </span>
                    <span className="text-amber-400 font-black">
                      {monthlySales.toLocaleString("en-US")} {isAr ? "ج.م" : "EGP"}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={20000}
                    max={500000}
                    step={10000}
                    value={monthlySales}
                    onChange={(e) => setMonthlySales(Number(e.target.value))}
                    className="w-full accent-amber-500 cursor-pointer"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-sm font-semibold mb-2">
                    <span className="text-zinc-300">
                      {isAr ? "نسبة عمولة تطبيق التوصيل:" : "Delivery App Commission:"}
                    </span>
                    <span className="text-rose-400 font-black">{commissionRate}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={30}
                    step={1}
                    value={commissionRate}
                    onChange={(e) => setCommissionRate(Number(e.target.value))}
                    className="w-full accent-rose-500 cursor-pointer"
                  />
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 min-w-0">
              <div className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-emerald-500/15 to-zinc-950 p-6 text-center space-y-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                  {isAr ? "توفيرك الصافي مع سُفرة (0% عمولة)" : "Your Net Savings"}
                </p>
                <div>
                  <p className="text-4xl font-black text-white sm:text-5xl">
                    {monthlySaved.toLocaleString("en-US")}{" "}
                    <span className="text-lg text-emerald-400">ج.م</span>
                  </p>
                  <p className="text-xs text-zinc-400 mt-1">{isAr ? "شهرياً في جيبك" : "Saved monthly"}</p>
                </div>
                <div className="border-t border-white/10 pt-4">
                  <p className="text-sm text-zinc-300">
                    {isAr ? "توفيرك السنوي:" : "Yearly Savings:"}{" "}
                    <span className="font-black text-amber-400">
                      {yearlySaved.toLocaleString("en-US")} {isAr ? "ج.م" : "EGP"}
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Architecture & Features */}
      <section id="architecture" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="text-center max-w-4xl lg:max-w-none mx-auto mb-12">
          <h2 className="text-2xl font-black text-white sm:text-3xl lg:text-[2.15rem] xl:text-4xl lg:whitespace-nowrap">
            {isAr ? "مصمم لتشغيل المطاعم الحقيقي في مصر" : "Engineered for Real Kitchens"}
          </h2>
          <p className="mt-3 text-sm text-zinc-400">
            {isAr
              ? "سواء عندك شاشات في المطبخ أو شغال بطابعة حرارية فقط — كل تفصيلة محسوبة."
              : "Works with or without kitchen displays, built with enterprise-grade reliability."}
          </p>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            {
              icon: <Layers className="h-6 w-6 text-amber-400" />,
              title: isAr ? "3 قوالب 3D + 4 خطوط عربية" : "3 Templates + 4 Arabic Fonts",
              desc: isAr
                ? "مودرن داكن فاخر، كلاسيك فاتح نظيف، أو ستريت فود سريع — تتحكم فيهم لحظياً من لوحة المدير."
                : "Modern Dark, Classic Clean, or Street Fast Food controlled live from Owner Dashboard.",
            },
            {
              icon: (
                <Link
                  href="/admin"
                  className="inline-flex items-center justify-center w-full h-full rounded-xl hover:bg-emerald-500/15 transition"
                >
                  <Printer className="h-6 w-6 text-emerald-400" />
                </Link>
              ),
              title: isAr ? "وضع الطابعة فقط (بدون شاشة مطبخ)" : "Printer-Only Kitchen Mode",
              desc: isAr
                ? "يطبع بون عميل بالأسعار + بون مطبخ بدون أسعار وبخط ضخم للملاحظات تلقائياً على طابعة 80mm."
                : "Auto-prints Customer receipt + Kitchen ticket with large bold notes on 80mm thermal printers.",
            },
            {
              icon: <ShieldCheck className="h-6 w-6 text-sky-400" />,
              title: isAr ? "منظومة حماية ضد الطلبات الوهمية" : "Anti-Spam Order Security",
              desc: isAr
                ? "Geofencing (80م) + كود جلسة يومي + Rate Limit للصالة، وOTP + موافقة الكاشير للدليفري."
                : "Geofencing + Daily PIN + Rate Limit for dine-in; OTP + Cashier approval for delivery.",
            },
            {
              icon: <ChefHat className="h-6 w-6 text-rose-400" />,
              title: isAr ? "شاشة مطبخ KDS ثابتة" : "Fixed-Grid KDS",
              desc: isAr
                ? "شبكة أفقية ثابتة مستحيل الأوردر يتوه فيها، بمؤقت يتغير لونه عند التأخير وعداد علوي."
                : "Fixed horizontal grid with color-coded timers so zero orders ever get buried.",
            },
            {
              icon: <CreditCard className="h-6 w-6 text-amber-400" />,
              title: isAr ? "ضرائب، توصيل، وإنستاباي" : "VAT, Zones & InstaPay",
              desc: isAr
                ? "حساب تلقائي للضريبة 14% والخدمة 12%، مناطق توصيل، كوبونات خصم، ودفع كاش/فيزا/إنستاباي."
                : "Built-in VAT/Service calculation, delivery zone fees, promo codes, and InstaPay support.",
            },
            {
              icon: <Clock className="h-6 w-6 text-amber-400" />,
              title: isAr ? "إدارة الطاولات المفتوحة وتقييمات جوجل" : "Open Tables & Google Maps Reviews",
              desc: isAr
                ? "فاتورة موحدة للطاولة على مدار الجلسة، طلبات خدمة سريعة، وزر مباشر لرفع تقييماتك على Google Maps بعد كل أوردر."
                : "Unified multi-round open-table bills, quick table service calls, and direct Google Maps review prompts.",
            },
          ].map((feat, i) => (
            <div key={i} className="glass-card-3d rounded-2xl p-6 space-y-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 border border-white/10">
                {feat.icon}
              </div>
              <h3 className="text-lg font-extrabold text-white">{feat.title}</h3>
              <p className="text-sm leading-relaxed text-zinc-400">{feat.desc}</p>
            </div>
          ))}
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Before & After SofraOS Comparison Section (Dark vs Glowing 3D) */}
      <section className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-10 space-y-2.5">
          <span className="inline-block rounded-full border border-white/15 bg-white/5 px-3.5 py-1 text-[11px] font-extrabold text-zinc-300">
            {isAr ? "الفرق الحقيقي في التشغيل" : "BEFORE & AFTER SOFRAOS"}
          </span>
          <h2 className="text-2xl font-black text-white sm:text-4xl">
            {isAr ? "مطعمك قبل سُفرة.. وبعد سُفرة" : "Your Restaurant Before & After"}
          </h2>
          <p className="text-sm text-zinc-400">
            {isAr
              ? "بدل ما تدفع آلاف الجنيهات في سيستم معقد وتضيع وقت الكاشير والويتر، شوف إزاي سُفرة بتوفرلك الوقت والفلوس"
              : "See how SofraOS eliminates manual chaos and 25% delivery commissions"}
          </p>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 items-stretch">
          {/* BEFORE: Dark Dimmed Card */}
          <div className="rounded-[28px] border border-white/10 bg-[#0A0B0F] p-5 sm:p-8 space-y-5 opacity-85">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-white/10 pb-4">
              <div>
                <span className="text-[11px] font-mono font-bold text-rose-400/90">BEFORE SOFRA</span>
                <h3 className="text-lg sm:text-xl font-black text-zinc-200 mt-0.5">
                  {isAr ? "قبل سُفرة — الفوضى والتكلفة العالية" : "Before — Manual Chaos & High Costs"}
                </h3>
              </div>
              <span className="self-start sm:self-auto shrink-0 whitespace-nowrap rounded-full bg-rose-500/15 border border-rose-500/30 px-3 py-1 text-xs font-bold text-rose-300">
                {isAr ? "بطء وغلطات" : "Slow"}
              </span>
            </div>
            <ul className="space-y-3.5 text-xs sm:text-sm text-zinc-400">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>سيستم تقليدي غالي ومصاريف صيانة وأجهزة وهاردوير مكلفة.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>العميل يتصل، الكاشير يسيب شغله ويكتب الأوردر يدوي ويطبعه ويديه للمطبخ.</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>في الصالة: الويتر يروح للترابيزة، يكتب الطلب في ورقة، يرجع للكاشير، وبعدها الكاشير يطبع للمطبخ!</span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>عمولات تطبيقات التوصيل بتاكل حتى 25% من أرباحك كل شهر.</span>
              </li>
            </ul>
          </div>

          {/* AFTER: Glowing Bright 3D Glassmorphic Card */}
          <div className="relative rounded-[28px] border-2 border-amber-400/70 border-t-amber-200 bg-gradient-to-br from-amber-500/20 via-[#121620] to-emerald-500/10 backdrop-blur-2xl p-5 sm:p-8 space-y-5 shadow-[0_28px_80px_rgba(245,158,11,0.22),inset_0_1px_0_rgba(255,255,255,0.28)]">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 border-b border-white/15 pb-4">
              <div>
                <span className="text-[11px] font-mono font-bold text-emerald-300">AFTER SOFRAOS</span>
                <h3 className="text-lg sm:text-xl font-black text-white mt-0.5">
                  {isAr ? "بعد سُفرة — سرعة وأتمتة كاملة 100%" : "After — Instant Cloud Automation"}
                </h3>
              </div>
              <span className="self-start sm:self-auto shrink-0 whitespace-nowrap rounded-full bg-emerald-500 px-3 py-1 text-xs font-black text-zinc-950 shadow-lg shadow-emerald-500/30">
                {isAr ? "0% عمولة" : "0% Fee"}
              </span>
            </div>
            <ul className="space-y-3.5 text-xs sm:text-sm text-zinc-100 font-medium">
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={0} />
                <span>العميل يمسح الـ QR من موبايله، يتصفح منيو 3D، ويبعت الأوردر بنفسه في ثواني.</span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={1} />
                <span>الأوردر بيرن عند الكاشير ويطبع بون حراري 80mm تلقائياً (نسخة عميل + نسخة مطبخ) بدون أي تدخل.</span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={2} />
                <span>في الصالة: حماية GPS تلقائية + نداء الويتر وطلب الفاتورة بضغطة زر واحدة.</span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={3} />
                <span>وفر 100% من عمولات تطبيقات التوصيل + مساعد ذكي وكوبونات خصم تضاعف مبيعاتك.</span>
              </li>
            </ul>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Upgraded 3D Pricing Section */}
      <section id="pricing" className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-12 space-y-4">
          <span className="inline-block rounded-full border border-amber-500/30 bg-amber-500/10 px-3.5 py-1 text-[11px] font-extrabold text-amber-400">
            {isAr ? "استثمار بعائد فوري" : "TRANSPARENT SAAS PRICING"}
          </span>
          <h2 className="text-2xl font-black text-white sm:text-4xl">
            {isAr ? "باقات واضحة بـ 0% عمولة على أوردراتك" : "Transparent SaaS Pricing"}
          </h2>
          <p className="text-sm text-zinc-400">
            {isAr
              ? "اشتراكك الشهري أقل من عمولة 3 أوردرات فقط على تطبيقات التوصيل — وكل ميزة هنا شغالة فعلياً في السيستم."
              : "Every feature listed is live and ready to deploy."}
          </p>

          {/* Monthly / Yearly Toggle */}
          <div className="inline-flex items-center rounded-2xl bg-[#111318] p-1.5 border border-white/15 text-xs font-bold shadow-lg">
            <button
              onClick={() => setBillingCycle("monthly")}
              className={`rounded-xl px-5 py-2.5 transition ${
                billingCycle === "monthly" ? "bg-amber-500 text-zinc-950 font-black" : "text-zinc-400 hover:text-white"
              }`}
            >
              {isAr ? "دفع شهري" : "Monthly"}
            </button>
            <button
              onClick={() => setBillingCycle("yearly")}
              className={`rounded-xl px-5 py-2.5 transition flex items-center gap-2 ${
                billingCycle === "yearly" ? "bg-amber-500 text-zinc-950 font-black" : "text-zinc-400 hover:text-white"
              }`}
            >
              <span>{isAr ? "دفع سنوي" : "Yearly"}</span>
              <span className="rounded-md bg-emerald-500/20 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-black text-emerald-400">
                {isAr ? "وفر 20%" : "-20%"}
              </span>
            </button>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3 lg:items-stretch pt-4 [perspective:1400px]">
          {/* 1. Starter (3D Inward Right Tilt on Desktop) */}
          <div className="rounded-[28px] border border-white/15 border-t-white/30 bg-gradient-to-b from-white/[0.07] via-[#0E1016]/90 to-[#08090C]/95 backdrop-blur-2xl p-7 sm:p-8 flex flex-col justify-between shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-500 ease-out lg:[transform:rotateY(-8deg)_scale(0.97)] lg:hover:[transform:rotateY(0deg)_scale(1.01)]">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">{freeCfg.label || "Sofra-Starter"}</h3>
                <span className="rounded-lg bg-white/10 border border-white/10 px-2.5 py-1 text-[10px] font-mono font-bold text-zinc-300">
                  FREE
                </span>
              </div>
              <p className="mt-1.5 text-xs text-zinc-400">
                {isAr ? (freeCfg.subtitle || "فرع واحد — تشغيل كامل للمنيو والكاشير وأوردرات الصالة") : "1 Branch — Digital Menu + Cloud POS"}
              </p>

              <div className="my-6 pb-6 border-b border-white/10 flex items-baseline gap-2">
                <span className="text-5xl sm:text-6xl font-black tracking-tight tabular-nums text-white">
                  {freeCfg.monthlyPrice}
                </span>
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-extrabold text-zinc-300">
                  {isAr ? "ج.م" : "EGP"}
                </span>
              </div>

              <ul className="space-y-3.5 text-xs sm:text-sm font-medium text-zinc-200">
                {freeFeatures.map((feat, idx) => (
                  <li key={idx} className="flex items-center gap-3">
                    <AnimatedCheck3D variant="emerald" index={idx} /> {feat}
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => setAuthModal({ open: true, mode: "register", plan: "free" })}
              className="mt-8 block w-full rounded-2xl border border-white/15 bg-white/[0.06] py-3.5 text-center text-sm font-extrabold text-white hover:bg-white/15 transition"
            >
              {isAr ? "ابدأ مجاناً الآن" : "Start Free"}
            </button>
          </div>

          {/* 2. Sofra PRO (Flagship 3D Center Pedestal) */}
          <div className="relative z-10 lg:-translate-y-4 lg:scale-[1.03] rounded-[28px] border-2 border-amber-400/85 border-t-amber-200 bg-gradient-to-b from-amber-500/20 via-[#12141C]/95 to-[#08090C] backdrop-blur-2xl p-7 sm:p-8 flex flex-col justify-between shadow-[0_32px_90px_rgba(245,158,11,0.25),inset_0_1px_0_rgba(255,255,255,0.3)] transition-transform duration-500 hover:scale-[1.04]">
            <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-gradient-to-r from-amber-300 via-amber-400 to-amber-500 px-4 py-1 text-[11px] font-black text-zinc-950 shadow-lg flex items-center gap-1.5 whitespace-nowrap">
              <Star className="h-3.5 w-3.5 fill-zinc-950" />
              {isAr ? "الأكثر طلباً لمطاعم مصر" : "MOST POPULAR"}
            </div>
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">{isAr ? (growthCfg.label || "سُفرة PRO") : "Sofra PRO"}</h3>
                <span className="rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[10px] font-mono font-black text-amber-300">
                  PRO
                </span>
              </div>
              <p className="mt-1.5 text-xs text-zinc-300">
                {isAr ? (growthCfg.subtitle || "النظام التشغيلي الكامل للمطاعم والكافيهات النشطة") : "Full operations for active venues"}
              </p>

              <div className="my-6 pb-6 border-b border-white/10">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  {billingCycle === "yearly" && (
                    <span className="text-xl font-bold text-zinc-500 line-through tabular-nums">
                      {growthCfg.monthlyPrice.toLocaleString("en-US")}
                    </span>
                  )}
                  <span className="text-5xl sm:text-6xl font-black tracking-tight tabular-nums bg-gradient-to-b from-amber-200 via-amber-400 to-amber-500 bg-clip-text text-transparent">
                    {priceGrowth.toLocaleString("en-US")}
                  </span>
                  <span className="rounded-md bg-amber-500/20 border border-amber-400/30 px-2 py-0.5 text-xs font-black text-amber-300">
                    {isAr ? "ج.م" : "EGP"}
                  </span>
                </div>
                {billingCycle === "yearly" ? (
                  <p className="mt-3 inline-block rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-300">
                    الإجمالي السنوي: {growthCfg.yearlyTotal.toLocaleString("en-US")} ج.م{growthSavings > 0 ? ` (وفر ${growthSavings.toLocaleString("en-US")} ج.م)` : ""}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[11px] font-semibold text-amber-300/90">
                    تغطي تكلفتها من أول 3 أوردرات دليفري!
                  </p>
                )}
              </div>

              <ul className="space-y-3.5 text-xs sm:text-sm font-medium text-zinc-100">
                {growthFeatures.map((feat, idx) => (
                  <li key={idx} className="flex items-center gap-3">
                    <AnimatedCheck3D variant="amber" index={idx} /> {feat}
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => setAuthModal({ open: true, mode: "register", plan: "growth" })}
              className="mt-8 block w-full rounded-2xl bg-gradient-to-r from-amber-400 to-amber-600 py-4 text-center text-sm font-black text-zinc-950 shadow-xl shadow-amber-500/25 hover:brightness-110 transition"
            >
              {isAr ? "اشترك في سُفرة PRO" : "Choose Sofra PRO"}
            </button>
          </div>

          {/* 3. Sofra ULTRA (3D Inward Left Tilt on Desktop) */}
          <div className="rounded-[28px] border border-emerald-500/35 border-t-emerald-300/50 bg-gradient-to-b from-emerald-500/[0.12] via-[#0E1016]/90 to-[#08090C]/95 backdrop-blur-2xl p-7 sm:p-8 flex flex-col justify-between shadow-[0_24px_60px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-500 ease-out lg:[transform:rotateY(8deg)_scale(0.97)] lg:hover:[transform:rotateY(0deg)_scale(1.01)]">
            <div>
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-black text-white">{isAr ? (businessCfg.label || "سُفرة ULTRA") : "Sofra ULTRA"}</h3>
                <span className="rounded-lg bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-1 text-[10px] font-mono font-black text-emerald-300">
                  ULTRA
                </span>
              </div>
              <p className="mt-1.5 text-xs text-zinc-400">
                {isAr ? (businessCfg.subtitle || "كل أدوات الذكاء الاصطناعي والمطبخ والشاشات") : "Full AI + KDS + Queue Suite"}
              </p>

              <div className="my-6 pb-6 border-b border-white/10">
                <div className="flex items-baseline gap-2.5 flex-wrap">
                  {billingCycle === "yearly" && (
                    <span className="text-xl font-bold text-zinc-500 line-through tabular-nums">
                      {businessCfg.monthlyPrice.toLocaleString("en-US")}
                    </span>
                  )}
                  <span className="text-5xl sm:text-6xl font-black tracking-tight tabular-nums text-white">
                    {priceBusiness.toLocaleString("en-US")}
                  </span>
                  <span className="rounded-md bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-xs font-black text-emerald-300">
                    {isAr ? "ج.م" : "EGP"}
                  </span>
                </div>
                {billingCycle === "yearly" ? (
                  <p className="mt-3 inline-block rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-1 text-[11px] font-bold text-emerald-300">
                    الإجمالي السنوي: {businessCfg.yearlyTotal.toLocaleString("en-US")} ج.م{businessSavings > 0 ? ` (وفر ${businessSavings.toLocaleString("en-US")} ج.م)` : ""}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[11px] font-semibold text-zinc-400">
                    النظام المتكامل للمطاعم الكبيرة والسلاسل
                  </p>
                )}
              </div>

              <ul className="space-y-3.5 text-xs sm:text-sm font-medium text-zinc-200">
                {businessFeatures.map((feat, idx) => (
                  <li key={idx} className="flex items-center gap-3">
                    <AnimatedCheck3D variant="emerald" index={idx} /> {feat}
                  </li>
                ))}
              </ul>
            </div>
            <button
              onClick={() => setAuthModal({ open: true, mode: "register", plan: "business" })}
              className="mt-8 block w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/15 py-3.5 text-center text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              {isAr ? "اشترك في سُفرة ULTRA" : "Choose Sofra ULTRA"}
            </button>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Executive 3D Glassmorphic Bottom Conversion Card */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-amber-500/25 border-t-white/20 bg-gradient-to-br from-[#0F121B]/95 via-[#0B0D13]/95 to-amber-500/[0.06] backdrop-blur-2xl p-6 sm:p-10 shadow-[0_24px_70px_rgba(0,0,0,0.75),0_0_50px_rgba(245,158,11,0.08)]">
          {/* Subtle Ambient Glow */}
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-amber-500/10 blur-[90px]" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-[90px]" />

          <div className="relative flex flex-col lg:flex-row items-center justify-between gap-7 lg:gap-10">
            <div className="space-y-4 text-center lg:text-right flex-1">
              {/* Brand Lockup Pill */}
              <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2">
                <SofraBrandLogo className="h-8 w-8 sm:h-9 sm:w-9" />
                {isAr ? (
                  <SofraWordmark className="text-[20px] sm:text-[22px] -translate-y-[0.04em]" />
                ) : (
                  <span className="font-agoka text-lg text-[#E5B85B]">Sofra</span>
                )}
              </div>

              <h2 className="text-xl sm:text-3xl font-black text-white leading-snug">
                {isAr ? (
                  <>
                    بطّل تدفع{" "}
                    <span className="text-amber-400">25% من تعبك</span>{" "}
                    عمولات — خلّي{" "}
                    <span className="text-emerald-400">أرباح مطعمك في جيبك</span>{" "}
                    من النهاردة
                  </>
                ) : (
                  "Stop Paying 25% Commissions — Keep 100% of Your Restaurant Revenue"
                )}
              </h2>

              <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed max-w-2xl mx-auto lg:mx-0">
                {isAr
                  ? "منيو 3D ذكي، كاشير سحابي، وطباعة 80mm تلقائية بدون أي عمولة على أوردراتك — يعمل من أي لابتوب أو موبايل."
                  : "Smart 3D Menu, Cloud POS, and automatic 80mm thermal printing with 0% commission — works on any device."}
              </p>
            </div>

            <div className="w-full lg:w-auto flex flex-col items-center lg:items-stretch gap-3 shrink-0">
              <button
                onClick={() => setAuthModal({ open: true, mode: "register", plan: "growth" })}
                onMouseEnter={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setBtnPos({
                    x: ((e.clientX - rect.left) / rect.width) * 100,
                    y: ((e.clientY - rect.top) / rect.height) * 100,
                  });
                  setBtnHovered(true);
                }}
                onMouseMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setBtnPos({
                    x: ((e.clientX - rect.left) / rect.width) * 100,
                    y: ((e.clientY - rect.top) / rect.height) * 100,
                  });
                }}
                onMouseLeave={() => setBtnHovered(false)}
                className="relative overflow-hidden w-full lg:w-64 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 px-8 py-4 text-sm sm:text-base font-black text-zinc-950 shadow-[0_14px_35px_rgba(245,158,11,0.35)] transition-shadow duration-500 hover:shadow-[0_18px_45px_rgba(16,185,129,0.4)] cursor-pointer"
              >
                <span
                  aria-hidden="true"
                  style={{
                    left: `${btnPos.x}%`,
                    top: `${btnPos.y}%`,
                    transform: `translate(-50%, -50%) scale(${btnHovered ? 3.2 : 0})`,
                  }}
                  className="pointer-events-none absolute h-40 w-40 rounded-full bg-gradient-to-r from-emerald-400 via-emerald-300 to-amber-200 opacity-95 transition-transform duration-700 ease-out"
                />
                <span className="relative z-10">{isAr ? "سجل الآن وابدأ مجاناً" : "Register Now"}</span>
              </button>

              <div className="w-full lg:w-64 rounded-2xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 flex flex-col items-center gap-1.5 text-center">
                <PwaInstallButton
                  alwaysShowLabel
                  label={isAr ? "تثبيت التطبيق على جهازك" : "Install App"}
                  className="w-full justify-center !py-2"
                />
                <span className="text-[10px] font-semibold text-zinc-400 leading-snug">
                  {isAr
                    ? "فتح أسهل بضغطة واحدة بدل المتصفح كل يوم"
                    : "One-click app launch every day"}
                </span>
              </div>
            </div>
          </div>
        </div>
        {/* Subtle Supported Venues Strip */}
        <div className="mt-10 pt-5 border-t border-white/[0.07] text-center">
          <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 tracking-wide">
            {isAr
              ? "مصمم لـ: مطاعم • كافيهات ولاونجات • حلويات وعصائر • مطابخ سحابية ودليفري • مراكب وفنادق أسوان"
              : "Built for: Restaurants • Cafes & Lounges • Desserts & Juice Bars • Cloud Kitchens • Aswan Boats & Hotels"}
          </p>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 pt-8 pb-24 sm:pb-10 text-center text-xs text-zinc-500">
        <div className="mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          <p>© 2026 سُفرة (SofraOS) — جميع الحقوق محفوظة. صُنع لمطاعم مصر والوطن العربي.</p>
          <div className="flex flex-wrap items-center justify-center gap-4 font-semibold text-zinc-400">
            <Link href="/m/nile-grill?table=4&demo=1" className="hover:text-amber-400 transition-colors">المنيو</Link>
            <Link href="/pos?slug=nile-grill&demo=1" className="hover:text-amber-400 transition-colors">الكاشير</Link>
            <Link href="/dashboard?slug=nile-grill&demo=1" className="hover:text-amber-400 transition-colors">لوحة المدير</Link>
            <Link href="/kds?slug=nile-grill&demo=1" className="hover:text-amber-400 transition-colors">المطبخ</Link>
            <Link href="/privacy" className="hover:text-amber-400 transition-colors">سياسة الخصوصية</Link>
            <Link href="/terms" className="hover:text-amber-400 transition-colors">الشروط والأحكام</Link>
            <VersionBadge inline />
          </div>
        </div>
      </footer>

      {/* Frosted Glassmorphic Auth & Subscription Modal */}
      <AuthSubscriptionModal
        isOpen={authModal.open}
        onClose={() => setAuthModal((prev) => ({ ...prev, open: false }))}
        initialMode={authModal.mode}
        initialPlan={authModal.plan}
        initialBilling={billingCycle}
      />

      {/* Melor AI Floating Consultant */}
      <MelorAiWidget />
    </div>
  );
}
