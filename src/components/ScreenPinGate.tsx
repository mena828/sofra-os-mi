"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSofra } from "@/lib/store";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import {
  JUST_LOGGED_IN_KEY,
  PostLoginInstallBanner,
  buildLockedStaffPath,
  readStaffLock,
  writeStaffLock,
} from "@/components/PwaInstallButton";
import { Lock, LogOut, ShieldCheck } from "lucide-react";

interface Props {
  screenKey: "pos" | "kds" | "queue";
  screenTitle: string;
  children: React.ReactNode;
}

function PinGateInner({ screenKey, screenTitle, children }: Props) {
  const pathname = usePathname() || `/${screenKey}`;
  const router = useRouter();
  const searchParams = useSearchParams();
  const requiresPin = searchParams.get("access") === "pin";
  const urlSlug = searchParams.get("slug")?.trim().toLowerCase() || "";
  const urlDemo = searchParams.get("demo") === "1";
  const { restaurant, remoteSynced, isAuthenticated } = useSofra();
  const effectiveSlug = urlSlug || restaurant.slug;
  const isDemoMode = urlDemo || urlSlug === "nile-grill" || Boolean(restaurant.is_demo);
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Strict Staff Lock-In: prevent switching to another screen if locked as staff
  useEffect(() => {
    const lock = readStaffLock();
    if (lock && lock.screen !== screenKey) {
      router.replace(buildLockedStaffPath(lock));
    }
  }, [screenKey, router]);

  const demoFallbackPin = screenKey === "kds" ? "3344" : screenKey === "queue" ? "5566" : "1122";
  const rawPin = (restaurant.screenPins?.[screenKey] || "").trim();
  const expectedPin = isDemoMode ? rawPin || demoFallbackPin : rawPin;
  const storageKey = isDemoMode
    ? `sofra_demo_pin_session_${screenKey}`
    : `sofra_pin_session_${screenKey}`;

  // Restore saved PIN session if slug + PIN still match; auto-invalidate if owner changed PIN or slug
  useEffect(() => {
    if (!requiresPin) return;
    if (urlSlug && restaurant.slug !== urlSlug && !isDemoMode) {
      setUnlocked(false);
      return;
    }
    if (!isDemoMode && (!expectedPin || expectedPin === "202600")) {
      localStorage.removeItem(storageKey);
      setUnlocked(false);
      return;
    }
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) {
        setUnlocked(false);
        return;
      }
      const parsed = JSON.parse(raw) as { slug?: string; pin?: string };
      if (parsed.slug === effectiveSlug && parsed.pin === expectedPin) {
        setUnlocked(true);
        writeStaffLock({ screen: screenKey, slug: effectiveSlug, isDemo: isDemoMode });
      } else {
        localStorage.removeItem(storageKey);
        setUnlocked(false);
      }
    } catch {
      setUnlocked(false);
    }
  }, [requiresPin, isDemoMode, storageKey, effectiveSlug, urlSlug, restaurant.slug, expectedPin, screenKey]);

  useEffect(() => {
    if (remoteSynced && !isDemoMode && !isAuthenticated && !requiresPin) {
      router.replace("/login");
    }
  }, [remoteSynced, isDemoMode, isAuthenticated, requiresPin, router]);

  if (!remoteSynced && !isDemoMode && !requiresPin) {
    return (
      <div className="min-h-screen bg-[#0B0D12] text-zinc-300 flex items-center justify-center p-4" dir="rtl">
        <div className="text-center space-y-2">
          <div className="h-8 w-8 mx-auto rounded-full border-2 border-amber-400 border-t-transparent animate-spin" />
          <p className="text-xs font-bold">جاري التحقق من الجلسة...</p>
        </div>
      </div>
    );
  }

  if (remoteSynced && !isDemoMode && !isAuthenticated && !requiresPin) {
    return (
      <div className="min-h-screen bg-[#0B0D12] text-white flex items-center justify-center p-4" dir="rtl">
        <div className="w-full max-w-sm rounded-3xl border border-white/10 bg-[#11141B] p-6 sm:p-8 text-center space-y-5 shadow-2xl">
          <SofraBrandLogo className="mx-auto h-16 w-16" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-black text-white">{screenTitle}</h1>
            <p className="text-xs text-zinc-400 leading-relaxed">
              هذه الشاشة مخصصة لطاقم مطعم مسجل الدخول. يرجى تسجيل الدخول بحساب مطعمك أو تجربة النسخة التجريبية.
            </p>
          </div>
          <div className="space-y-2.5 text-xs font-black">
            <Link
              href="/login"
              className="block w-full rounded-xl bg-amber-500 py-3 text-zinc-950 hover:brightness-110 transition"
            >
              تسجيل الدخول لحساب مطعمك
            </Link>
            <Link
              href={`${pathname}?slug=nile-grill&demo=1`}
              className="block w-full rounded-xl border border-white/15 bg-white/5 py-3 text-zinc-200 hover:bg-white/10 transition"
            >
              تجريب {screenTitle} (نايل جريل الديمو)
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!requiresPin || unlocked) {
    return (
      <>
        {children}
        <PostLoginInstallBanner />
      </>
    );
  }

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    const entered = pinInput.trim();
    if (!isDemoMode && entered === "202600") {
      setError("غير مسموح باستخدام الرمز التجريبي لمطعم حقيقي");
      return;
    }
    if (!isDemoMode && !expectedPin) {
      setError("لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير من Google لتعيينه");
      return;
    }
    if (entered && entered === expectedPin) {
      setUnlocked(true);
      setError(null);
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ slug: effectiveSlug, pin: expectedPin })
        );
        writeStaffLock({ screen: screenKey, slug: effectiveSlug, isDemo: isDemoMode });
        sessionStorage.setItem(JUST_LOGGED_IN_KEY, "1");
      } catch {
        // ignore
      }
    } else {
      setError("رمز الـ PIN غير صحيح — تأكد من الرمز المعتمد من صاحب المطعم");
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#111318] p-6 sm:p-8 text-center space-y-5 shadow-2xl">
        <SofraBrandLogo className="mx-auto h-16 w-16" />
        <div>
          <h1 className="text-lg font-black text-white">{screenTitle}</h1>
          <p className="text-xs text-zinc-400 mt-1">
            {restaurant.nameAr} — أدخل رمز الـ PIN لتشغيل الشاشة
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <div className="relative">
            <Lock className="absolute right-3 top-3 h-4 w-4 text-zinc-500" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={6}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setError(null);
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-white/15 bg-zinc-950 py-2.5 px-10 text-center text-xl font-mono font-black tracking-[0.4em] text-amber-400 focus:border-amber-500 focus:outline-none"
            />
          </div>
          {error && (
            <p className="text-xs font-bold text-rose-400">{error}</p>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-amber-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
          >
            فتح الشاشة الآن
          </button>
        </form>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 pt-2 border-t border-white/10">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>مربوط تلقائياً بحساب {restaurant.nameAr}</span>
        </div>
      </div>
    </div>
  );
}

export function StaffLogoutButton({
  className = "",
  isDemoMode = false,
}: {
  className?: string;
  isDemoMode?: boolean;
}) {
  const router = useRouter();
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    setLocked(Boolean(readStaffLock()));
  }, []);

  if (!locked) return null;

  const handleLogout = () => {
    writeStaffLock(null);
    try {
      localStorage.removeItem("sofra_pin_session_pos");
      localStorage.removeItem("sofra_pin_session_kds");
      localStorage.removeItem("sofra_pin_session_queue");
      localStorage.removeItem("sofra_session_role");
      sessionStorage.removeItem(JUST_LOGGED_IN_KEY);
      if (!isDemoMode) {
        window.dispatchEvent(new Event("sofra:google-logout"));
      }
    } catch {
      // ignore
    }
    router.replace("/");
  };

  return (
    <button
      type="button"
      onClick={handleLogout}
      title="تسجيل خروج الموظف وإلغاء قفل الشاشة"
      className={`inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-2.5 py-1.5 text-[11px] font-black text-rose-300 hover:bg-rose-500/25 transition shrink-0 ${className}`}
    >
      <LogOut className="h-3.5 w-3.5" />
      <span>تسجيل خروج</span>
    </button>
  );
}

export function ScreenPinGate({ screenKey, screenTitle, children }: Props) {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#09090B]" />}>
      <PinGateInner screenKey={screenKey} screenTitle={screenTitle}>
        {children}
      </PinGateInner>
    </Suspense>
  );
}
