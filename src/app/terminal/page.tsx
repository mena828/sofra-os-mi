"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ChefHat,
  CheckCircle2,
  KeyRound,
  Monitor,
  ShieldCheck,
  Tv,
  Unplug,
  X,
} from "lucide-react";
import { SofraWordmark } from "@/components/SofraWordmark";
import { NumericPinKeypad } from "@/components/NumericPinKeypad";
import { JUST_LOGGED_IN_KEY, PostLoginInstallBanner } from "@/components/PwaInstallButton";
import {
  clearTerminalToken,
  getTerminalPrimaryScreen,
  readTerminalToken,
  TerminalScreen,
  TerminalTokenState,
  writeTerminalToken,
} from "@/lib/terminalPairing";

const SCREEN_CARDS: Record<
  TerminalScreen,
  {
    title: string;
    subtitle: string;
    href: string;
    icon: React.ComponentType<{ className?: string }>;
    accent: string;
  }
> = {
  pos: {
    title: "شاشة الكاشير (POS)",
    subtitle: "إدارة الطلبات، الطاولات، الصندوق، والطباعة الحرارية",
    href: "/pos",
    icon: Monitor,
    accent: "border-amber-400/35 hover:border-amber-400/65 text-amber-300",
  },
  kds: {
    title: "شاشة المطبخ (KDS)",
    subtitle: "متابعة التحضير بالمؤقت المباشر وإشعارات التأخير",
    href: "/kds",
    icon: ChefHat,
    accent: "border-rose-400/35 hover:border-rose-400/65 text-rose-300",
  },
  queue: {
    title: "شاشة انتظار العملاء (TV)",
    subtitle: "نداء الأرقام الجاهزة للعرض على شاشة الصالة",
    href: "/queue",
    icon: Tv,
    accent: "border-emerald-400/35 hover:border-emerald-400/65 text-emerald-300",
  },
};

export default function TerminalPairingPage() {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [paired, setPaired] = useState<TerminalTokenState | null>(null);
  const [pairingCode, setPairingCode] = useState("");
  const [pairingLoading, setPairingLoading] = useState(false);
  const [pairingError, setPairingError] = useState<string | null>(null);

  // Unpair modal (requires Manager PIN via NumericPinKeypad)
  const [unpairOpen, setUnpairOpen] = useState(false);
  const [unpairPin, setUnpairPin] = useState("");
  const [unpairLoading, setUnpairLoading] = useState(false);
  const [unpairError, setUnpairError] = useState<string | null>(null);

  useEffect(() => {
    const existing = readTerminalToken();
    setPaired(existing);
    setHydrated(true);

    if (!existing) return;

    // Silently confirm token wasn't revoked remotely from /dashboard
    fetch("/api/terminal-pairing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "verify-token",
        token: existing.token,
        slug: existing.slug,
      }),
    })
      .then((res) => res.json().catch(() => null).then((data) => ({ status: res.status, data })))
      .then(({ status, data }) => {
        if (status === 401 || data?.revoked) {
          clearTerminalToken();
          setPaired(null);
          setPairingError("تم إلغاء ربط هذا الجهاز من لوحة المدير — أدخل كود ربط جديد.");
        }
      })
      .catch(() => {
        // Keep working offline if network check fails
      });
  }, []);

  const handlePair = async () => {
    if (pairingCode.length !== 6) {
      setPairingError("أدخل كود الربط المكون من 6 أرقام");
      return;
    }
    setPairingError(null);
    setPairingLoading(true);
    try {
      const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
      const deviceLabel = /Windows/i.test(ua)
        ? "Windows PC"
        : /Android/i.test(ua)
        ? "Android Device"
        : /iPad|iPhone/i.test(ua)
        ? "iOS Device"
        : /Mac/i.test(ua)
        ? "Mac"
        : "POS Terminal";

      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "pair",
          code: pairingCode,
          deviceLabel,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        token?: string;
        terminalId?: string;
        slug?: string;
        restaurantName?: string;
        label?: string;
        allowedScreens?: TerminalScreen[];
        pairedAt?: number;
        error?: string;
      } | null;

      if (!res.ok || !data?.ok || !data.token || !data.slug) {
        setPairingError(data?.error || "كود الربط غير صحيح أو منتهي الصلاحية");
        return;
      }

      const savedState: TerminalTokenState = {
        token: data.token,
        terminalId: data.terminalId || "",
        slug: data.slug,
        restaurantName: data.restaurantName,
        label: data.label,
        allowedScreens: data.allowedScreens || ["pos"],
        pairedAt: data.pairedAt || Date.now(),
      };
      writeTerminalToken(savedState);
      try {
        sessionStorage.setItem(JUST_LOGGED_IN_KEY, "1");
      } catch {
        // ignore
      }
      setPaired(savedState);

      const primary = getTerminalPrimaryScreen(savedState);
      router.replace(`/${primary}?slug=${encodeURIComponent(savedState.slug)}&access=pin`);
    } catch {
      setPairingError("تعذر الاتصال بالسيرفر — تأكد من الإنترنت وحاول مرة أخرى");
    } finally {
      setPairingLoading(false);
    }
  };

  const handleConfirmUnpair = async () => {
    if (!paired) return;
    if (!unpairPin.trim()) {
      setUnpairError("أدخل رمز المدير أولاً");
      return;
    }
    setUnpairError(null);
    setUnpairLoading(true);
    try {
      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unpair-verify",
          slug: paired.slug,
          token: paired.token,
          managerPin: unpairPin.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setUnpairError(data?.error || "رمز المدير غير صحيح");
        return;
      }
      clearTerminalToken();
      setPaired(null);
      setUnpairOpen(false);
      setUnpairPin("");
      setPairingCode("");
    } catch {
      setUnpairError("تعذر التحقق من رمز المدير — تأكد من الاتصال");
    } finally {
      setUnpairLoading(false);
    }
  };

  return (
    <div
      dir="rtl"
      className="relative min-h-screen w-full flex flex-col bg-[#070709] text-zinc-100 overflow-x-hidden"
    >
      {/* Subtle Ambient Animated Grid (matches auth pages) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="sofra-grid-drift absolute inset-0"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to right, rgba(245,158,11,0.065) 1px, transparent 1px)",
            backgroundSize: "48px 48px, 48px 48px, 96px 96px",
          }}
        />
        <div className="absolute -top-44 right-1/4 h-[440px] w-[440px] rounded-full bg-amber-500/12 blur-[140px]" />
        <div className="absolute bottom-0 -left-32 h-[360px] w-[360px] rounded-full bg-emerald-500/8 blur-[140px]" />
      </div>

      {/* Floating Glassmorphic Header */}
      <header className="relative z-10 w-full px-3 sm:px-6 pt-4 sm:pt-5 flex justify-center">
        <div className="relative inline-flex w-full max-w-md items-center justify-between gap-3 rounded-full border border-white/10 bg-zinc-950/75 px-3.5 sm:px-4 py-2 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(251,191,36,0.28)]">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent"
          />
          <Link href="/" className="shrink-0">
            <SofraWordmark />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-white/10 hover:text-white transition whitespace-nowrap shrink-0"
          >
            <span>← الرئيسية</span>
          </Link>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-8 sm:py-12">
        {!hydrated ? (
          <div className="h-8 w-8 rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
        ) : paired ? (
          /* Paired Terminal Launcher (strictly branch-locked, NO /dashboard link) */
          <div className="w-full max-w-lg rounded-3xl border border-emerald-500/25 bg-[#0E1016]/90 p-6 sm:p-8 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)] space-y-6">
            <div className="text-center space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-black text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>محطة مربوطة بنجاح</span>
              </span>
              <h1 className="text-xl sm:text-2xl font-black text-white">
                {paired.restaurantName || paired.slug}
              </h1>
              <p className="text-xs text-zinc-400">
                {paired.label || "جهاز الكاشير"} — اختر الشاشة المسموح تشغيلها على هذا الجهاز:
              </p>
            </div>

            <div className="grid gap-3">
              {paired.allowedScreens.map((scr) => {
                const Meta = SCREEN_CARDS[scr];
                const Icon = Meta.icon;
                return (
                  <Link
                    key={scr}
                    href={`${Meta.href}?slug=${encodeURIComponent(paired.slug)}&access=pin`}
                    className={`rounded-2xl border bg-[#13161F] p-4 flex items-center gap-3.5 transition ${Meta.accent}`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] border border-white/10">
                      <Icon className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-black text-white">{Meta.title}</p>
                      <p className="text-[11px] text-zinc-400 truncate">{Meta.subtitle}</p>
                    </div>
                    <span className="text-xs font-black text-zinc-300 shrink-0">فتح ←</span>
                  </Link>
                );
              })}
            </div>

            <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>مقفول على فرع {paired.slug}</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setUnpairPin("");
                  setUnpairError(null);
                  setUnpairOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] font-black text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
              >
                <Unplug className="h-3.5 w-3.5" />
                <span>فصل الجهاز (إلغاء ربط المحطة)</span>
              </button>
            </div>
          </div>
        ) : (
          /* One-Time 6-Digit Pairing Screen (Custom Keypad, Zero <input type="password">) */
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#0E1016]/90 p-6 sm:p-7 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)] space-y-5">
            <div className="text-center space-y-2">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15">
                <KeyRound className="h-6 w-6 text-amber-400" />
              </div>
              <h1 className="text-lg sm:text-xl font-black text-white">ربط محطة التشغيل</h1>
              <p className="text-xs text-zinc-400 leading-relaxed">
                أدخل كود الربط المكون من <strong className="text-amber-300">6 أرقام</strong> الذي ولّده صاحب المطعم من{" "}
                <strong className="text-zinc-200">لوحة التحكم ← الموظفين والشاشات</strong>.
              </p>
            </div>

            <NumericPinKeypad
              value={pairingCode}
              onChange={(next) => {
                setPairingCode(next);
                setPairingError(null);
              }}
              onSubmit={() => void handlePair()}
              maxLength={6}
              minLength={6}
              masked={false}
              showSlots
              accent="amber"
              loading={pairingLoading}
              submitLabel="ربط الجهاز الآن ✓"
              error={pairingError}
            />

            <div className="pt-3 border-t border-white/10 space-y-2.5 text-center">
              <p className="text-[11px] text-zinc-500 flex items-center justify-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>الربط لمرة واحدة فقط ولا يتطلب كلمة مرور المدير</span>
              </p>
              <Link
                href="/pos?slug=nile-grill&demo=1"
                className="inline-flex items-center justify-center w-full rounded-xl border border-white/10 bg-white/[0.04] py-2.5 text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
              >
                تجريب شاشة الكاشير (الديمو nile-grill)
              </Link>
            </div>
          </div>
        )}
      </main>

      {/* Unpair Modal — Requires Manager PIN */}
      {unpairOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setUnpairOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-rose-500/35 bg-[#111318] p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Unplug className="h-5 w-5 text-rose-400" />
                <h2 className="text-sm font-black text-white">فصل الجهاز (إلغاء ربط المحطة)</h2>
              </div>
              <button
                type="button"
                onClick={() => setUnpairOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              أدخل <strong className="text-white">رمز المدير (Manager PIN)</strong> لتأكيد إلغاء ربط هذه المحطة ومسح صلاحياتها المحلية.
            </p>
            <NumericPinKeypad
              value={unpairPin}
              onChange={(next) => {
                setUnpairPin(next);
                setUnpairError(null);
              }}
              onSubmit={() => void handleConfirmUnpair()}
              maxLength={6}
              minLength={4}
              masked
              accent="rose"
              loading={unpairLoading}
              submitLabel="تأكيد فصل الجهاز"
              error={unpairError}
            />
          </div>
        </div>
      )}

      <PostLoginInstallBanner />
    </div>
  );
}
