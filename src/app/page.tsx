"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { SofraWordmark, SofraBrandLogo } from "@/components/SofraWordmark";
import { buildScreenUrl } from "@/lib/routeUrls";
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
  const [standaloneLoggedOut, setStandaloneLoggedOut] = useState(false);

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
        const activeSlug = localStorage.getItem("sofra_active_slug");
        const sessionRole = localStorage.getItem("sofra_session_role");
        const isRealRestaurantSession = Boolean(activeSlug && activeSlug !== "nile-grill");

        if (isRealRestaurantSession) {
          const targetRoute =
            sessionRole === "kitchen"
              ? "/kds"
              : sessionRole === "cashier"
                ? "/pos"
                : "/dashboard";
          setActiveSessionLink({
            href: targetRoute,
            labelAr: "أنت مسجل الدخول — العودة إلى لوحة التحكم",
            labelEn: "Signed in — Return to Dashboard",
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
        e.key === "sofra_last_guest_menu"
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
        const targetPath =
          draft.mode === "login"
            ? "/login"
            : `/signup?plan=${draft.plan || "growth"}&billing=${draft.billing || "monthly"}`;
        router.push(targetPath);
      }
    } catch {
      // ignore
    }

    const handleOpenAuth = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode?: "login" | "register"; plan?: PlanTier }>).detail;
      const targetPath =
        detail?.mode === "login"
          ? "/login"
          : `/signup?plan=${detail?.plan || "growth"}`;
      router.push(targetPath);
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
  const router = useRouter();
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
  const mergeWave15BulletsAr = (
    tier: PlanTier,
    baseList: string[]
  ): string[] => {
    const flags = {
      ...DEFAULT_PLATFORM_PLANS[tier].featureFlags,
      ...(platformPlans[tier]?.featureFlags || {}),
    };
    const out = [...baseList];
    const hasAny = (kws: string[]) => out.some((line) => kws.some((k) => line.includes(k)));
    if (flags.deliveryMap && !hasAny(["خريطة التوصيل", "Leaflet"])) {
      out.push("خريطة التوصيل المجانية (Leaflet/OSM) ومناطق التوصيل");
    }
    if (flags.tableSessionLock && !hasAny(["قفل جلسة الترابيزة", "جلسة الترابيزة"])) {
      out.push("قفل جلسة الترابيزة برمز PIN لمنع الطلبات المكررة");
    }
    if (flags.hourlyRooms && !hasAny(["الغرف بالساعة", "غرف بالساعة"])) {
      out.push("الغرف بالساعة والمؤقت الحي (كافيهات / مساحات عمل / بلايستيشن)");
    }
    if (flags.terminalPairing && !hasAny(["/terminal", "ربط المحطات", "ربط محطات"])) {
      out.push("ربط محطات الكاشير والمطبخ (/terminal) بكود مؤقت آمن");
    }
    if (flags.pdfExport && !hasAny(["PDF", "تقارير PDF"])) {
      out.push("تصدير تقارير PDF الاحترافية وملخصات الوردية اليومية");
    }
    return out;
  };

  const freeFeatures = isAr
    ? mergeWave15BulletsAr(
        "free",
        freeCfg.features?.length
          ? freeCfg.features
          : DEFAULT_PLATFORM_PLANS.free.features || []
      )
    : [
        "3D QR Menu (up to 15 items & 3 tables) + 3 templates & 2 Arabic fonts",
        "Cloud POS & Quick Order (F2) offline + Drawer & Expenses Z-Report",
        "Free Delivery Map (Leaflet/OSM) + peak-hour pause & delivery zones",
        "Table Session PIN lock + GPS protection + waiter call & order ratings",
        "Menu import via Gemini prompt + auto image compression (0% fee)",
        "Instant Google sign-in (no OTP) + password recovery",
      ];
  const growthFeatures = isAr
    ? mergeWave15BulletsAr(
        "growth",
        growthCfg.features?.length
          ? growthCfg.features
          : DEFAULT_PLATFORM_PLANS.growth.features || []
      )
    : [
        "Everything in Starter + unlimited menu items & up to 12 QR tables",
        "Hourly Rooms with live timers (cafes / workspaces / PlayStation)",
        "Terminal Pairing (/terminal) + split & merge open-table bills",
        "PDF Reports + CSV/JSON exports + custom 80mm thermal receipt designer",
        "Sofra AI assistant + Web Push alerts + promo coupons + AI menu import",
        "Reprint tracking + hospitality guard + InstaPay + delivery OTP",
      ];
  const businessFeatures = isAr
    ? mergeWave15BulletsAr(
        "business",
        businessCfg.features?.length
          ? businessCfg.features
          : DEFAULT_PLATFORM_PLANS.business.features || []
      )
    : [
        "Multi-branch management (isolated dashboard, menu & delivery per branch)",
        "Unlimited QR tables + one-click branch switcher in the header",
        "Live interactive Kitchen Display System (KDS) with PIN & delay timers",
        "Customer Queue TV display with ready-order callouts",
        "Hourly Rooms + Terminal Pairing (/terminal) + PDF Reports + strict 4-digit PIN",
        "Drawer & Expenses Z-Report + all Sofra PRO features & priority support",
      ];

  const toggleLang = () => {
    const next = lang === "ar" ? "en" : "ar";
    setLang(next);
    if (typeof document !== "undefined") {
      document.documentElement.dir = next === "ar" ? "rtl" : "ltr";
      document.documentElement.lang = next;
    }
  };

  if (standaloneLoggedOut) {
    return (
      <div
        dir={isAr ? "rtl" : "ltr"}
        className="min-h-screen w-full bg-[#070709] text-zinc-100 flex flex-col items-center justify-center p-5 relative overflow-hidden"
      >
        <PwaEntryRedirect onLoggedOutStandalone={() => setStandaloneLoggedOut(true)} />
        <div className="pointer-events-none fixed inset-0">
          <div className="absolute -top-40 right-1/4 h-[420px] w-[420px] rounded-full bg-amber-500/12 blur-[140px]" />
        </div>
        <div className="relative z-10 w-full max-w-md rounded-3xl border border-white/15 bg-[#0C0E14]/90 p-6 sm:p-8 text-center space-y-6 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-col items-center gap-3">
            <SofraBrandLogo className="h-16 w-16" />
            <SofraWordmark className="text-3xl" />
            <p className="text-xs text-zinc-400 leading-relaxed">
              {isAr
                ? "سجّل الدخول بحساب المدير أو حساب الموظف للوصول إلى شاشتك مباشرة"
                : "Sign in with your manager or staff account to open your screen"}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => router.push("/login")}
              className="w-full rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3.5 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition cursor-pointer"
            >
              {isAr ? "تسجيل الدخول" : "Sign In"}
            </button>
            <button
              type="button"
              onClick={() => router.push("/signup?plan=free")}
              className="w-full rounded-2xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-zinc-200 hover:bg-white/10 transition cursor-pointer"
            >
              {isAr ? "إنشاء حساب مطعم جديد" : "Create New Restaurant"}
            </button>
          </div>

          <div className="pt-2 border-t border-white/10">
            <a
              href="https://sofra-os-mi.vercel.app/?browser=1"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400 hover:text-amber-300 transition"
            >
              <Globe className="h-3.5 w-3.5" />
              <span>{isAr ? "فتح الموقع التعريفي في المتصفح" : "Open public website in browser"}</span>
              <ArrowUpLeft className="h-3 w-3" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      dir={isAr ? "rtl" : "ltr"}
      className="min-h-screen w-full max-w-full bg-[#070709] text-zinc-100 overflow-x-clip"
    >
      <PwaEntryRedirect onLoggedOutStandalone={() => setStandaloneLoggedOut(true)} />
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
      {lastGuestMenu && !guestBannerDismissed && (
        <div className="relative z-50 mx-auto max-w-6xl px-3 pt-2.5 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-100 backdrop-blur-md shadow-lg">
            <div className="flex items-center gap-2 min-w-0">
              <QrCode className="h-4 w-4 text-amber-400 shrink-0" />
              <span className="truncate sm:whitespace-normal">
                {isAr ? (
                  <>
                    كنت تتصفح منيو <strong>{lastGuestMenu.name}</strong>
                    {lastGuestMenu.tableNumber ? ` (ترابيزة ${lastGuestMenu.tableNumber})` : ""} — هل تود العودة لإكمال طلبك؟
                  </>
                ) : (
                  <>
                    You were browsing <strong>{lastGuestMenu.name}</strong>
                    {lastGuestMenu.tableNumber ? ` (Table ${lastGuestMenu.tableNumber})` : ""} — return to complete your order?
                  </>
                )}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <Link
                href={`/m/${encodeURIComponent(lastGuestMenu.slug)}${
                  lastGuestMenu.tableNumber ? `?table=${lastGuestMenu.tableNumber}` : ""
                }`}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
              >
                <span>{isAr ? "العودة إلى المنيو" : "Return to Menu"}</span>
                <ArrowUpLeft className="h-3.5 w-3.5 ltr:rotate-90" />
              </Link>
              <button
                type="button"
                aria-label={isAr ? "إغلاق التنبيه" : "Dismiss notice"}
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
          <div className="flex items-center gap-1.5 sm:gap-3">
            <SofraBrandLogo className="h-11 w-11 sm:h-12 sm:w-12" />
            <div className={`flex items-center gap-2.5 ${isAr ? "-mr-1 sm:mr-0" : ""}`}>
              {isAr ? (
                <SofraWordmark className="text-[24px] sm:text-[26px]" />
              ) : (
                <span className="font-agoka text-xl sm:text-2xl leading-none tracking-wide bg-gradient-to-l from-[#FFF1BD] via-[#E5B85B] to-[#B87D24] bg-clip-text text-transparent">
                  Sofra
                </span>
              )}
              {isAr && (
                <span className="hidden sm:inline-flex font-agoka text-lg sm:text-[20px] leading-none translate-y-[0.22em] tracking-wide text-[#E5B85B]">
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
            {activeSessionLink && (
              <PwaInstallButton label={isAr ? "تثبيت التطبيق" : "Install App"} />
            )}
            <button
              onClick={toggleLang}
              className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] px-2.5 py-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 transition"
            >
              <Globe className="h-3.5 w-3.5 text-amber-400" />
              <span>{isAr ? "EN" : "عربي"}</span>
            </button>
            <Link
              href="/login"
              className="hidden sm:inline-flex rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
            >
              {isAr ? "دخول" : "Sign In"}
            </Link>
            <Link
              href="/signup?plan=free"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 sm:px-4 py-2 text-xs font-black text-zinc-950 shadow-[0_6px_18px_rgba(245,158,11,0.3)] hover:brightness-110 transition whitespace-nowrap"
            >
              {isAr ? "ابدأ مجاناً" : "Start Free"}
            </Link>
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
      <section className="relative mx-auto max-w-7xl px-4 pt-8 pb-14 sm:px-6 lg:pt-20 lg:pb-24">
        <div className="grid gap-12 lg:grid-cols-12 lg:items-center">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-6 min-w-0 space-y-6"
          >
            <div className="flex flex-col items-center w-full lg:w-fit space-y-5">
              <div className="inline-flex max-w-full items-center justify-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 sm:px-3.5 py-1.5 text-[10px] sm:text-xs font-bold text-amber-300 text-center leading-snug sm:whitespace-nowrap self-center mx-auto">
                <Zap className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-amber-400 shrink-0" />
                <span>
                  {isAr
                    ? landingCms.heroBadge?.trim() || "0% عمولة على كل أوردر — يعمل من المتصفح بدون تحميل تطبيق"
                    : "0% Commission — Browser-Based Cloud POS & 3D Menu"}
                </span>
              </div>

              <h1
                className={`font-black text-white ${
                  !isAr
                    ? "font-agoka tracking-tight text-center lg:text-left text-3xl sm:text-5xl lg:text-[52px] leading-[1.22]"
                    : HERO_STYLE_PRESET === 2
                    ? "font-hamdy tracking-normal [word-spacing:0.12em] text-center text-2xl sm:text-4xl lg:text-[40px] leading-[1.8] sm:leading-[1.9] overflow-visible pt-2"
                    : "tracking-normal text-center lg:text-right text-3xl sm:text-5xl lg:text-[54px] leading-[1.18]"
                }`}
              >
                {isAr ? (
                  <>
                    <span className="block overflow-visible">النظام السحابي</span>
                    <span className="block overflow-visible">
                      <span className="inline-block overflow-visible text-white me-3 sm:me-5">المتكامل</span>
                      <span className="inline-block overflow-visible text-emerald-400 me-1.5 sm:me-2.5">لإدارة</span>
                      <span className="inline-block overflow-visible text-amber-400">مطعمك</span>
                    </span>
                    <span className="block overflow-visible">ومضاعفة مبيعاتك</span>
                  </>
                ) : (
                  <>
                    The Complete{" "}
                    <span className="inline-block bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-400 bg-clip-text text-transparent">
                      Cloud OS
                    </span>{" "}
                    For Modern Restaurants
                  </>
                )}
              </h1>
            </div>

            <p className="max-w-xl mx-auto lg:mx-0 text-center lg:text-start text-sm leading-relaxed text-zinc-400 sm:text-lg">
              {isAr
                ? "منيو 3D ذكي بـ 3 قوالب، كاشير سحابي يطبع بون حراري 80mm تلقائياً (حتى لو مفيش شاشة في المطبخ)، وحماية متكاملة ضد الطلبات الوهمية."
                : "3D QR Menu with 3 dynamic templates, Cloud POS with auto 80mm thermal printing, and multi-layer anti-spam protection."}
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
              <Link
                href="/m/nile-grill?table=4&demo=1"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 px-6 py-3.5 text-sm font-black text-zinc-950 shadow-xl shadow-amber-500/25 hover:brightness-110 transition"
              >
                <Smartphone className="h-4 w-4" />
                {isAr ? "افتح المنيو التفاعلي الآن" : "Open Live Menu"}
              </Link>
              <Link
                href={buildScreenUrl("/pos", { slug: "nile-grill", demo: true })}
                className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3.5 text-sm font-bold text-white hover:bg-white/10 transition"
              >
                <Monitor className="h-4 w-4 text-emerald-400" />
                {isAr ? "جرب شاشة الكاشير" : "Try Cloud POS"}
              </Link>
            </div>

            {/* Trust Metrics (Preset 1 vs Preset 2 Overlapping Depth Effect in AR; clean vertical stack in EN) */}
            {!isAr ? (
              <div className="grid grid-cols-3 gap-3 sm:gap-6 pt-6 border-t border-white/10">
                {[
                  {
                    num: "0%",
                    label: "Order Commission",
                    color: "text-zinc-100",
                  },
                  {
                    num: "80mm",
                    label: "Auto Thermal Print",
                    color: "text-amber-400",
                  },
                  {
                    num: "+22%",
                    label: "Avg Ticket Lift",
                    color: "text-emerald-400",
                  },
                ].map((m) => (
                  <div
                    key={m.num}
                    className="flex flex-col items-center lg:items-start gap-1.5 min-w-0 text-center lg:text-start"
                  >
                    <span
                      className={`text-2xl sm:text-3xl lg:text-4xl font-black leading-[1.1] tracking-tight tabular-nums ${m.color}`}
                    >
                      {m.num}
                    </span>
                    <p className="text-[11px] sm:text-xs font-semibold text-zinc-400 leading-snug">
                      {m.label}
                    </p>
                  </div>
                ))}
              </div>
            ) : HERO_STYLE_PRESET === 1 ? (
              <div className="grid grid-cols-3 gap-4 pt-4 border-t border-white/10">
                <div>
                  <p className="text-xl sm:text-2xl font-black text-white">0%</p>
                  <p className="text-[11px] text-zinc-400">عمولة على الأوردرات</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-black text-amber-400">80mm</p>
                  <p className="text-[11px] text-zinc-400">طباعة حرارية تلقائية</p>
                </div>
                <div>
                  <p className="text-xl sm:text-2xl font-black text-emerald-400">+22%</p>
                  <p className="text-[11px] text-zinc-400">زيادة متوسط الفاتورة</p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-4 sm:gap-8 pt-6 border-t border-white/10">
                {[
                  {
                    num: "0%",
                    label: "عمولة على الأوردرات",
                    color: "text-zinc-200",
                  },
                  {
                    num: "80mm",
                    label: "طباعة حرارية تلقائية",
                    color: "text-amber-400",
                  },
                  {
                    num: "+22%",
                    label: "زيادة متوسط الفاتورة",
                    color: "text-emerald-400",
                  },
                ].map((m) => (
                  <div key={m.num} className="relative pt-7 pb-1 text-center lg:text-start">
                    <span
                      aria-hidden="true"
                      style={{
                        maskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.08) 90%)",
                        WebkitMaskImage: "linear-gradient(to bottom, rgba(0,0,0,0.85) 15%, rgba(0,0,0,0.08) 90%)",
                      }}
                      className={`pointer-events-none select-none absolute top-0 right-1/2 translate-x-1/2 lg:translate-x-0 lg:right-0 text-3xl sm:text-[42px] font-black leading-none tracking-tight tabular-nums ${m.color}`}
                    >
                      {m.num}
                    </span>
                    <p className="relative z-10 text-xs sm:text-sm font-bold text-zinc-100 leading-snug drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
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
                    <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-black text-zinc-950 shrink-0">
                          #104
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-extrabold text-white truncate">
                            {isAr ? "صالة • ترابيزة 4" : "Dine-in • Table 4"}
                          </p>
                          <p className="text-[10px] text-zinc-400">Geofencing ✓ • PIN ✓</p>
                        </div>
                      </div>
                      <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-400">
                        {isAr ? "طُبع 80mm تلقائياً" : "Auto-prints 80mm"}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-xs text-zinc-300">
                      <div className="flex justify-between gap-2">
                        <span>{isAr ? "1× ميكس جريل النيل الملكي" : "1× Royal Nile Mix Grill"}</span>
                        <span className="font-bold text-white shrink-0 tabular-nums">
                          {isAr ? "385 ج.م" : "385 EGP"}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span>{isAr ? "2× كركديه أسواني مثلج" : "2× Iced Aswan Hibiscus"}</span>
                        <span className="font-bold text-white shrink-0 tabular-nums">
                          {isAr ? "90 ج.م" : "90 EGP"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
                      <span className="text-zinc-400">
                        {isAr ? "الإجمالي شامل الضريبة" : "Total incl. VAT"}
                      </span>
                      <span className="text-sm font-black text-amber-400 tabular-nums">
                        {isAr ? "599 ج.م" : "599 EGP"}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-[#13161E] p-3.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
                        <Printer className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-white truncate">
                          {isAr
                            ? "طباعة حرارية نسختين (عميل + مطبخ بدون أسعار)"
                            : "Dual Thermal Print (Customer + Kitchen w/o prices)"}
                        </p>
                        <p className="text-[11px] text-zinc-400 truncate">
                          {isAr
                            ? "يعمل مباشرة بدون الحاجة لشاشة في المطبخ"
                            : "Works instantly without a kitchen display"}
                        </p>
                      </div>
                    </div>
                    <Link
                      href={buildScreenUrl("/pos", { slug: "nile-grill", demo: true })}
                      className="shrink-0 rounded-lg bg-white/10 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-500 hover:text-zinc-950 transition whitespace-nowrap"
                    >
                      {isAr ? "افتح الكاشير" : "Open POS"}
                    </Link>
                  </div>
                </div>
              )}

              {activeSimTab === "menu" && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-white/10 bg-[#13161E] p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <span className="text-[10px] font-bold text-amber-400">
                        {isAr ? "الأكثر طلباً" : "Most Popular"}
                      </span>
                      <h4 className="font-extrabold text-white text-sm truncate">
                        {isAr ? "ميكس جريل النيل الملكي" : "Royal Nile Mix Grill"}
                      </h4>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {isAr
                          ? "كفتة + شيش طاووق + ريش ضاني + أرز بسمتي"
                          : "Kofta + Shish Tawook + Lamb Chops + Basmati Rice"}
                      </p>
                      <p className="text-sm font-black text-amber-400 pt-0.5 tabular-nums">
                        {isAr ? "385 ج.م" : "385 EGP"}
                      </p>
                    </div>
                    <img
                      src="/images/dish-mix-grill.jpg"
                      alt="Mix Grill"
                      className="h-20 w-24 rounded-xl object-cover border border-white/10 shrink-0"
                    />
                  </div>
                  <div className="rounded-xl border border-white/10 bg-[#13161E] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-zinc-300 truncate">
                      {isAr
                        ? "اقتراح Upsell: كركديه أسواني مثلج"
                        : "Upsell Pick: Iced Aswan Hibiscus"}
                    </span>
                    <span className="font-black text-emerald-400 shrink-0 tabular-nums">
                      {isAr ? "+45 ج.م" : "+45 EGP"}
                    </span>
                  </div>
                </div>
              )}

              {activeSimTab === "kds" && (
                <div className="space-y-3">
                  <div className="rounded-2xl border border-white/10 bg-[#13161E] overflow-hidden">
                    <div className="bg-amber-500 text-zinc-950 px-3.5 py-2 flex justify-between items-center text-xs font-black">
                      <span>{isAr ? "#104 • صالة ترابيزة 4" : "#104 • Dine-in Table 4"}</span>
                      <span>{isAr ? "8 دقائق" : "8 min"}</span>
                    </div>
                    <div className="p-3.5 space-y-2 text-xs">
                      <p className="font-bold text-white">
                        {isAr ? "1× ميكس جريل النيل الملكي" : "1× Royal Nile Mix Grill"}
                      </p>
                      <p className="rounded bg-rose-500/20 border border-rose-500/30 px-2 py-1 text-[11px] font-bold text-rose-200">
                        {isAr ? "ملاحظة: بدون بصل في السلطة" : "Note: No onions in salad"}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </section>

      {/* Hardware & Ecosystem Visual Showcase */}
      <section className="mx-auto max-w-7xl px-4 pb-6 sm:px-6">
        <div className="glass-panel overflow-hidden rounded-3xl border border-white/15">
          <div className="grid lg:grid-cols-12 items-center">
            <div className="lg:col-span-7 min-w-0 relative h-56 sm:h-80 lg:h-[380px]">
              <img
                src="/images/hero-system.jpg"
                alt={
                  isAr
                    ? "منظومة سُفرة للكاشير والمنيو والطباعة الحرارية"
                    : "SofraOS POS, Menu & Thermal Printing Ecosystem"
                }
                className="h-full w-full object-cover"
              />
              <div
                className={`absolute inset-0 ${
                  isAr ? "bg-gradient-to-l" : "bg-gradient-to-r"
                } from-[#070709] via-transparent to-transparent hidden lg:block`}
              />
            </div>
            <div className="lg:col-span-5 min-w-0 p-6 sm:p-8 space-y-4">
              <span className="inline-block rounded-full bg-amber-500/15 border border-amber-500/30 px-3 py-1 text-[11px] font-extrabold text-amber-400">
                {isAr ? "جاهز للتشغيل في أي مطعم" : "Ready for Any Restaurant"}
              </span>
              <h2 className="text-2xl font-black text-white leading-snug">
                {isAr
                  ? "تابلت الكاشير + موبايل العميل + طابعة 80mm في تناغم لحظي"
                  : "Cashier Tablet + Guest Phone + 80mm Printer in Real-Time Sync"}
              </h2>
              <p className="text-sm text-zinc-400 leading-relaxed">
                {isAr
                  ? "كل ترابيزة ليها QR Code خاص بيها؛ بمجرد ما العميل يطلب، الأوردر بيوصل للكاشير برقم الترابيزة تلقائياً بصوت تنبيه، والطابعة الحرارية بتطبع بون العميل وبون المطبخ فوراً بدون أي تدخل يدوي."
                  : "Every table has its own QR code. The moment a guest orders, it alerts your POS with the table number and prints both customer and kitchen receipts automatically."}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link
                  href={buildScreenUrl("/pos", { slug: "nile-grill", demo: true })}
                  className="rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                >
                  {isAr ? "افتح شاشة الكاشير الآن" : "Open Cloud POS"}
                </Link>
                <Link
                  href="/m/nile-grill?table=4&demo=1"
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
                >
                  {isAr ? "جرب المنيو" : "Try Live Menu"}
                </Link>
              </div>
            </div>
          </div>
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
                <span className="text-xs font-extrabold text-amber-400">
                  {isAr ? "01 • منيو العميل 3D" : "01 • 3D Customer Menu"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    {isAr ? "مباشر" : "Live"}
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-amber-400 transition ltr:rotate-90" />
                </div>
              </div>
              {/* Mini UI Preview */}
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white truncate">
                    {isAr ? "ميكس جريل النيل" : "Nile Mix Grill"}
                  </span>
                  <span className="text-[11px] font-black text-amber-400 shrink-0 tabular-nums">
                    {isAr ? "385 ج.م" : "385 EGP"}
                  </span>
                </div>
                <div className="flex gap-1.5 text-[10px]">
                  <span className="rounded bg-amber-500 px-2 py-0.5 font-bold text-zinc-950">
                    {isAr ? "صالة (4)" : "Dine-in (4)"}
                  </span>
                  <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-400">
                    {isAr ? "دليفري" : "Delivery"}
                  </span>
                  <span className="rounded bg-white/5 px-2 py-0.5 text-zinc-400 ms-auto">
                    {isAr ? "سُفرة AI" : "Sofra AI"}
                  </span>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isAr
                  ? "المنيو الرقمي الذي يتصفحه العميل ويطلب منه مباشرة من موبايله"
                  : "Interactive digital menu guests browse and order from right on their phones."}
              </p>
            </Link>

            {/* 2. Cloud POS Card (2 cols) */}
            <Link
              href={buildScreenUrl("/pos", { slug: "nile-grill", demo: true })}
              className="lg:col-span-2 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-emerald-400">
                  {isAr ? "02 • شاشة الكاشير POS" : "02 • Cloud POS Terminal"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    {isAr ? "مباشر" : "Live"}
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-emerald-400 transition ltr:rotate-90" />
                </div>
              </div>
              {/* Mini Split-Pane Preview */}
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg bg-white/5 p-2 space-y-1">
                  <p className="font-black text-white">{isAr ? "#107 • صالة 4" : "#107 • Table 4"}</p>
                  <p className="text-emerald-400 font-bold tabular-nums">{isAr ? "422 ج.م" : "422 EGP"}</p>
                </div>
                <div className="rounded-lg bg-emerald-500/15 border border-emerald-500/30 p-2 flex flex-col justify-between">
                  <p className="font-bold text-emerald-300">{isAr ? "بون 80mm" : "80mm Ticket"}</p>
                  <p className="text-zinc-300">{isAr ? "عميل + مطبخ" : "Guest + Kitchen"}</p>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isAr
                  ? "استقبال الطلبات، تنبيه صوتي، وطباعة بون حراري تلقائياً"
                  : "Receive orders with sound alerts and automatic thermal receipt printing."}
              </p>
            </Link>

            {/* 3. Owner Dashboard Card (2 cols) */}
            <Link
              href={buildScreenUrl("/dashboard", { slug: "nile-grill", demo: true })}
              className="lg:col-span-2 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-sky-400">
                  {isAr ? "03 • لوحة تحكم المدير" : "03 • Owner Dashboard"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    {isAr ? "مباشر" : "Live"}
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-sky-400 transition ltr:rotate-90" />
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
                <div className="text-end">
                  <p className="text-[10px] text-zinc-400">{isAr ? "موبايل 3D + QR" : "3D Mobile + QR"}</p>
                  <p className="text-xs font-black text-white">Z-Report</p>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isAr
                  ? "متابعة المبيعات والأرباح، تعديل المنيو، وتوليد الـ QR لايف"
                  : "Track sales & profits, edit menus, and generate QR codes in real time."}
              </p>
            </Link>

            {/* 4. KDS Card (3 cols) */}
            <Link
              href={buildScreenUrl("/kds", { slug: "nile-grill", demo: true })}
              className="lg:col-span-3 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-rose-400">
                  {isAr ? "04 • شاشة المطبخ KDS (اختيارية)" : "04 • Kitchen Display KDS (Optional)"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    {isAr ? "مباشر" : "Live"}
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-rose-400 transition ltr:rotate-90" />
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-[10px]">
                <div className="rounded-lg overflow-hidden border border-white/10">
                  <div className="bg-emerald-500 text-zinc-950 px-2 py-1 font-black flex justify-between">
                    <span>#105</span>
                    <span>{isAr ? "3 د" : "3m"}</span>
                  </div>
                  <div className="p-2 text-zinc-300 font-bold">
                    {isAr ? "1× ميكس جريل" : "1× Mix Grill"}
                  </div>
                </div>
                <div className="rounded-lg overflow-hidden border border-white/10">
                  <div className="bg-amber-500 text-zinc-950 px-2 py-1 font-black flex justify-between">
                    <span>#104</span>
                    <span>{isAr ? "12 د" : "12m"}</span>
                  </div>
                  <div className="p-2 text-zinc-300 font-bold">
                    {isAr ? "2× شيش طاووق" : "2× Shish Tawook"}
                  </div>
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isAr
                  ? "تنظيم تحضير الأوردرات للشيف بمؤقت تأخير وإجمالي المطلوب"
                  : "Keep kitchen prep organized with delay timers and order totals."}
              </p>
            </Link>

            {/* 5. Queue Display Card (3 cols) */}
            <Link
              href={buildScreenUrl("/queue", { slug: "nile-grill", demo: true })}
              className="lg:col-span-3 group glass-card-3d rounded-2xl p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-extrabold text-amber-300">
                  {isAr ? "05 • شاشة النداء الصوتي للعملاء (TV)" : "05 • Queue Display TV"}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                    <LivePulseDot size="sm" />
                    {isAr ? "مباشر" : "Live"}
                  </span>
                  <ArrowUpLeft className="h-4 w-4 text-zinc-500 group-hover:text-amber-400 transition ltr:rotate-90" />
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-zinc-950 p-3 grid grid-cols-2 gap-2 text-center text-[11px] font-black">
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 py-2 text-amber-300">
                  {isAr ? "جاري التجهيز: #105" : "Preparing: #105"}
                </div>
                <div className="rounded-lg bg-emerald-500 py-2 text-zinc-950">
                  {isAr ? "جاهز للاستلام: #102" : "Ready: #102"}
                </div>
              </div>
              <p className="text-xs text-zinc-400 leading-relaxed">
                {isAr
                  ? "شاشة تلفزيون في صالة المطعم لنداء أرقام الطلبات الجاهزة بالصوت والضوء"
                  : "Lobby TV display calling out ready order numbers with audio and visual cues."}
              </p>
            </Link>
          </div>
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
                  <p className="text-4xl font-black text-white sm:text-5xl tabular-nums">
                    {monthlySaved.toLocaleString("en-US")}{" "}
                    <span className="text-lg text-emerald-400">{isAr ? "ج.م" : "EGP"}</span>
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
      </section>

      {/* Architecture & Features */}
      <section id="architecture" className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <h2 className="text-2xl font-black text-white sm:text-4xl">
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
                  className="inline-flex items-center justify-center cursor-default"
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
              title: isAr ? "الطاولات المفتوحة، الغرف بالساعة وتقارير PDF" : "Open Tables, Hourly Rooms & PDF Reports",
              desc: isAr
                ? "دمج وتقسيم الفواتير، مؤقت حي للغرف بالساعة، خريطة توصيل مجانية، ربط المحطات (/terminal)، وتقارير Z-Report و PDF احترافية."
                : "Split/merge open-table bills, live hourly rooms timers, free Leaflet delivery map, terminal pairing, and Z-Report / PDF exports.",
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
                <span>
                  {isAr
                    ? "سيستم تقليدي غالي ومصاريف صيانة وأجهزة وهاردوير مكلفة."
                    : "Expensive legacy POS systems with costly hardware and maintenance fees."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>
                  {isAr
                    ? "العميل يتصل، الكاشير يسيب شغله ويكتب الأوردر يدوي ويطبعه ويديه للمطبخ."
                    : "Guests call in while the cashier stops working to write and print orders manually."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>
                  {isAr
                    ? "في الصالة: الويتر يروح للترابيزة، يكتب الطلب في ورقة، يرجع للكاشير، وبعدها الكاشير يطبع للمطبخ!"
                    : "Dine-in: Waiters take paper notes, walk to the POS, then re-enter and print for the kitchen."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 text-xs font-bold">✕</span>
                <span>
                  {isAr
                    ? "عمولات تطبيقات التوصيل بتاكل حتى 25% من أرباحك كل شهر."
                    : "Delivery app commissions eat up to 25% of your profits every month."}
                </span>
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
                <span>
                  {isAr
                    ? "العميل يمسح الـ QR من موبايله، يتصفح منيو 3D، ويبعت الأوردر بنفسه في ثواني."
                    : "Guests scan the QR code, browse a 3D menu, and place orders themselves in seconds."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={1} />
                <span>
                  {isAr
                    ? "الأوردر بيرن عند الكاشير ويطبع بون حراري 80mm تلقائياً (نسخة عميل + نسخة مطبخ) بدون أي تدخل."
                    : "Orders chime at the POS and auto-print 80mm dual receipts (customer + kitchen) hands-free."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={2} />
                <span>
                  {isAr
                    ? "في الصالة: حماية GPS تلقائية + نداء الويتر وطلب الفاتورة بضغطة زر واحدة."
                    : "Dine-in: Built-in GPS protection plus one-tap waiter call and check request."}
                </span>
              </li>
              <li className="flex items-start gap-3">
                <AnimatedCheck3D variant="emerald" index={3} />
                <span>
                  {isAr
                    ? "وفر 100% من عمولات تطبيقات التوصيل + مساعد ذكي وكوبونات خصم تضاعف مبيعاتك."
                    : "Keep 100% of delivery app fees plus AI assistance and promo codes to lift sales."}
                </span>
              </li>
            </ul>
          </div>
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
              onClick={() => router.push(`/signup?plan=free&billing=${billingCycle}`)}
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
                    {isAr
                      ? `الإجمالي السنوي: ${growthCfg.yearlyTotal.toLocaleString("en-US")} ج.م${growthSavings > 0 ? ` (وفر ${growthSavings.toLocaleString("en-US")} ج.م)` : ""}`
                      : `Billed yearly: ${growthCfg.yearlyTotal.toLocaleString("en-US")} EGP${growthSavings > 0 ? ` (save ${growthSavings.toLocaleString("en-US")} EGP)` : ""}`}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[11px] font-semibold text-amber-300/90">
                    {isAr
                      ? "تغطي تكلفتها من أول 3 أوردرات دليفري!"
                      : "Pays for itself in your first 3 delivery orders!"}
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
              onClick={() => router.push(`/signup?plan=growth&billing=${billingCycle}`)}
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
                    {isAr
                      ? `الإجمالي السنوي: ${businessCfg.yearlyTotal.toLocaleString("en-US")} ج.م${businessSavings > 0 ? ` (وفر ${businessSavings.toLocaleString("en-US")} ج.م)` : ""}`
                      : `Billed yearly: ${businessCfg.yearlyTotal.toLocaleString("en-US")} EGP${businessSavings > 0 ? ` (save ${businessSavings.toLocaleString("en-US")} EGP)` : ""}`}
                  </p>
                ) : (
                  <p className="mt-2.5 text-[11px] font-semibold text-zinc-400">
                    {isAr
                      ? "النظام المتكامل للمطاعم الكبيرة والسلاسل"
                      : "Complete suite for high-volume venues & chains"}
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
              onClick={() => router.push(`/signup?plan=business&billing=${billingCycle}`)}
              className="mt-8 block w-full rounded-2xl border border-emerald-400/40 bg-emerald-500/15 py-3.5 text-center text-sm font-extrabold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              {isAr ? "اشترك في سُفرة ULTRA" : "Choose Sofra ULTRA"}
            </button>
          </div>
        </div>
      </section>

      {/* Executive 3D Glassmorphic Bottom Conversion Card */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-amber-500/25 border-t-white/20 bg-gradient-to-br from-[#0F121B]/95 via-[#0B0D13]/95 to-amber-500/[0.06] backdrop-blur-2xl p-6 sm:p-10 shadow-[0_24px_70px_rgba(0,0,0,0.75),0_0_50px_rgba(245,158,11,0.08)]">
          {/* Subtle Ambient Glow */}
          <div className="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-amber-500/10 blur-[90px]" />
          <div className="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-emerald-500/10 blur-[90px]" />

          <div className="relative flex flex-col lg:flex-row items-center justify-between gap-7 lg:gap-10">
            <div className="space-y-4 text-center lg:text-start flex-1">
              {/* Brand Lockup Pill */}
              <div className="inline-flex items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] px-3.5 py-2 leading-none">
                <span className="flex items-center justify-center shrink-0 -translate-y-[2.5px]">
                  <SofraBrandLogo className="h-8 w-8 sm:h-9 sm:w-9" />
                </span>
                {isAr ? (
                  <span className="flex items-center leading-none">
                    <SofraWordmark className="text-[20px] sm:text-[22px]" />
                  </span>
                ) : (
                  <span className="inline-flex items-center font-agoka text-lg leading-none text-[#E5B85B]">
                    Sofra
                  </span>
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
                onClick={() => router.push(`/signup?plan=growth&billing=${billingCycle}`)}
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

              {activeSessionLink && (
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
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-white/10 pt-8 pb-24 sm:pb-10 text-center text-xs text-zinc-500">
        <div
          className={`mx-auto max-w-7xl px-4 flex flex-col sm:flex-row items-center justify-between gap-4 ${
            isAr ? "sm:pl-24" : "sm:pr-24"
          }`}
        >
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
              className="flex items-center gap-2 hover:opacity-90 transition cursor-pointer shrink-0 leading-none"
              aria-label={isAr ? "العودة لأعلى الصفحة" : "Back to top"}
            >
              <span className="flex items-center justify-center shrink-0 -translate-y-[2.5px]">
                <SofraBrandLogo className="h-7 w-7" />
              </span>
              {isAr ? (
                <span className="flex items-center leading-none">
                  <SofraWordmark className="text-[18px]" />
                </span>
              ) : (
                <span className="inline-flex items-center font-agoka text-base leading-none text-[#E5B85B]">
                  Sofra
                </span>
              )}
            </button>
            <p className="flex items-center leading-relaxed sm:leading-none">
              {isAr
                ? "© 2026 سُفرة (SofraOS) — جميع الحقوق محفوظة. صُنع لمطاعم مصر والوطن العربي."
                : "© 2026 SofraOS — All rights reserved. Built for restaurants in Egypt & MENA."}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-4 font-semibold text-zinc-400">
            <Link href="/m/nile-grill?table=4&demo=1" className="hover:text-amber-400 transition-colors">
              {isAr ? "المنيو" : "Menu"}
            </Link>
            <Link href={buildScreenUrl("/pos", { slug: "nile-grill", demo: true })} className="hover:text-amber-400 transition-colors">
              {isAr ? "الكاشير" : "POS"}
            </Link>
            <Link href={buildScreenUrl("/dashboard", { slug: "nile-grill", demo: true })} className="hover:text-amber-400 transition-colors">
              {isAr ? "لوحة المدير" : "Dashboard"}
            </Link>
            <Link href={buildScreenUrl("/kds", { slug: "nile-grill", demo: true })} className="hover:text-amber-400 transition-colors">
              {isAr ? "المطبخ" : "KDS"}
            </Link>
            <Link href="/privacy" className="hover:text-amber-400 transition-colors">
              {isAr ? "سياسة الخصوصية" : "Privacy"}
            </Link>
            <Link href="/terms" className="hover:text-amber-400 transition-colors">
              {isAr ? "الشروط والأحكام" : "Terms"}
            </Link>
            <VersionBadge inline hideSupportReport />
          </div>
        </div>
      </footer>

      {/* Melor AI Floating Consultant */}
      <MelorAiWidget
        lang={lang}
        orbBottomClass="bottom-3 sm:bottom-4"
        windowBottomClass="bottom-20 sm:bottom-24"
      />
    </div>
  );
}
