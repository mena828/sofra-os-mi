"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useSofra } from "@/lib/store";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { NumericPinKeypad } from "@/components/NumericPinKeypad";
import { OwnerMonitorRibbon } from "@/components/OwnerMonitorRibbon";
import {
  JUST_LOGGED_IN_KEY,
  PostLoginInstallBanner,
  buildLockedStaffPath,
  readStaffLock,
  writeStaffLock,
} from "@/components/PwaInstallButton";
import {
  clearTerminalToken,
  getTerminalPrimaryScreen,
  readTerminalToken,
  TerminalTokenState,
} from "@/lib/terminalPairing";
import { LogOut, ShieldCheck, Unplug, X } from "lucide-react";

interface Props {
  screenKey: "pos" | "kds" | "queue";
  screenTitle: string;
  children: React.ReactNode;
}

function PinGateInner({ screenKey, screenTitle, children }: Props) {
  const pathname = usePathname() || `/${screenKey}`;
  const router = useRouter();
  const searchParams = useSearchParams();
  const requiresPinParam = searchParams.get("access") === "pin";
  const urlSlug = searchParams.get("slug")?.trim().toLowerCase() || "";
  const urlDemo = searchParams.get("demo") === "1";
  const { restaurant, remoteSynced, isAuthenticated } = useSofra();
  const [terminalState, setTerminalState] = useState<TerminalTokenState | null>(null);
  const [terminalChecked, setTerminalChecked] = useState(false);

  useEffect(() => {
    setTerminalState(readTerminalToken());
    setTerminalChecked(true);
  }, []);

  const isDemoMode = urlDemo || urlSlug === "nile-grill";
  const isPairedForThisDevice = Boolean(terminalState && !isDemoMode);
  const requiresPin = requiresPinParam || isPairedForThisDevice;
  const effectiveSlug = isPairedForThisDevice
    ? terminalState!.slug
    : urlSlug || restaurant.slug;
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Strict Terminal Branch Lock-In: block other restaurants or disallowed screens
  useEffect(() => {
    if (!terminalChecked || !terminalState || isDemoMode) return;
    if (urlSlug && urlSlug !== terminalState.slug) {
      router.replace(`/${getTerminalPrimaryScreen(terminalState)}?slug=${encodeURIComponent(terminalState.slug)}&access=pin`);
      return;
    }
    if (!terminalState.allowedScreens.includes(screenKey)) {
      const primary = getTerminalPrimaryScreen(terminalState);
      router.replace(`/${primary}?slug=${encodeURIComponent(terminalState.slug)}&access=pin`);
      return;
    }
  }, [terminalChecked, terminalState, isDemoMode, urlSlug, screenKey, router]);

  // Strict Staff Lock-In: prevent switching to another screen if locked as staff (non-terminal mode)
  useEffect(() => {
    if (isPairedForThisDevice) return;
    const lock = readStaffLock();
    if (lock && lock.screen !== screenKey) {
      router.replace(buildLockedStaffPath(lock));
    }
  }, [screenKey, router, isPairedForThisDevice]);

  const demoFallbackPin = screenKey === "kds" ? "3344" : screenKey === "queue" ? "5566" : "1122";
  const rawPin = (restaurant.screenPins?.[screenKey] || "").trim();
  const expectedPin = isDemoMode ? rawPin || demoFallbackPin : rawPin;
  const storageKey = isDemoMode
    ? `sofra_demo_pin_session_${screenKey}`
    : `sofra_pin_session_${screenKey}`;

  // Restore saved PIN session if slug + PIN still match; auto-invalidate if owner changed PIN or slug
  useEffect(() => {
    if (!requiresPin) return;
    if (urlSlug && restaurant.slug !== urlSlug && !isDemoMode && !isPairedForThisDevice) {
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
  }, [requiresPin, isDemoMode, isPairedForThisDevice, storageKey, effectiveSlug, urlSlug, restaurant.slug, expectedPin, screenKey]);

  useEffect(() => {
    if (!terminalChecked) return;
    if (remoteSynced && !isDemoMode && !isAuthenticated && !requiresPin && !isPairedForThisDevice) {
      router.replace("/login");
    }
  }, [terminalChecked, remoteSynced, isDemoMode, isAuthenticated, requiresPin, isPairedForThisDevice, router]);

  if ((!remoteSynced || !terminalChecked) && !isDemoMode && !requiresPinParam) {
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
              هذه الشاشة مخصصة لطاقم مطعم مسجل الدخول. يرجى تسجيل الدخول بحساب مطعمك أو ربط المحطة من /terminal أو تجربة النسخة التجريبية.
            </p>
          </div>
          <div className="space-y-2.5 text-xs font-black">
            <Link
              href="/terminal"
              className="block w-full rounded-xl bg-amber-500 py-3 text-zinc-950 hover:brightness-110 transition"
            >
              ربط محطة جديدة (/terminal)
            </Link>
            <Link
              href="/login"
              className="block w-full rounded-xl border border-white/15 bg-white/5 py-3 text-zinc-200 hover:bg-white/10 transition"
            >
              تسجيل الدخول لحساب مطعمك
            </Link>
            <Link
              href={`${pathname}?slug=nile-grill&demo=1`}
              className="block w-full rounded-xl border border-white/10 bg-white/[0.03] py-3 text-zinc-300 hover:bg-white/10 transition"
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
        <OwnerMonitorRibbon
          isPairedTerminal={isPairedForThisDevice}
          isPinAccess={requiresPin}
          isDemoMode={isDemoMode}
        />
        {children}
        <PostLoginInstallBanner />
      </>
    );
  }

  const handleUnlock = () => {
    const entered = pinInput.trim();
    if (!isDemoMode && entered === "202600") {
      setError("غير مسموح باستخدام الرمز التجريبي لمطعم حقيقي");
      return;
    }
    if (!isDemoMode && !expectedPin) {
      setError("لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير لتعيينه");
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
      setPinInput("");
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#111318] p-6 sm:p-7 text-center space-y-5 shadow-2xl">
        <SofraBrandLogo className="mx-auto h-14 w-14" />
        <div>
          <h1 className="text-lg font-black text-white">{screenTitle}</h1>
          <p className="text-xs text-zinc-400 mt-1">
            {restaurant.nameAr} — أدخل رمز الـ PIN لتشغيل الشاشة
          </p>
        </div>

        <NumericPinKeypad
          value={pinInput}
          onChange={(next) => {
            setPinInput(next);
            setError(null);
          }}
          onSubmit={handleUnlock}
          maxLength={6}
          minLength={4}
          masked
          accent="amber"
          submitLabel="فتح الشاشة الآن"
          error={error}
        />

        <div className="flex flex-col items-center gap-2 pt-2 border-t border-white/10">
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
            <span>مربوط تلقائياً بحساب {restaurant.nameAr}</span>
          </div>
          {isPairedForThisDevice && terminalState && (
            <UnpairDeviceButton
              slug={terminalState.slug}
              token={terminalState.token}
              className="mt-1"
            />
          )}
        </div>
      </div>
    </div>
  );
}

export function UnpairDeviceButton({
  slug,
  token,
  className = "",
}: {
  slug: string;
  token: string;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleUnpair = async () => {
    if (!pin.trim()) {
      setErr("أدخل رمز المدير أولاً");
      return;
    }
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "unpair-verify",
          slug,
          token,
          managerPin: pin.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) {
        setErr(data?.error || "رمز المدير غير صحيح");
        return;
      }
      clearTerminalToken();
      writeStaffLock(null);
      setOpen(false);
      router.replace("/terminal");
    } catch {
      setErr("تعذر التحقق من رمز المدير — تأكد من الاتصال");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setPin("");
          setErr(null);
          setOpen(true);
        }}
        title="فصل الجهاز (إلغاء ربط المحطة) — يتطلب رمز المدير"
        className={`inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] font-black text-rose-300 hover:bg-rose-500/20 transition shrink-0 cursor-pointer ${className}`}
      >
        <Unplug className="h-3.5 w-3.5" />
        <span>فصل الجهاز (إلغاء ربط المحطة)</span>
      </button>

      {open && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-rose-500/35 bg-[#111318] p-5 space-y-4 shadow-2xl text-right"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Unplug className="h-5 w-5 text-rose-400" />
                <h3 className="text-sm font-black text-white">فصل الجهاز (إلغاء ربط المحطة)</h3>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              أدخل <strong className="text-white">رمز المدير (Manager PIN)</strong> لإلغاء ربط هذا الجهاز والعودة إلى صفحة{" "}
              <span dir="ltr" className="font-mono text-amber-300">/terminal</span>.
            </p>
            <NumericPinKeypad
              value={pin}
              onChange={(next) => {
                setPin(next);
                setErr(null);
              }}
              onSubmit={() => void handleUnpair()}
              maxLength={6}
              minLength={4}
              masked
              accent="rose"
              loading={loading}
              submitLabel="تأكيد فصل الجهاز"
              error={err}
            />
          </div>
        </div>
      )}
    </>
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
  const [terminalState, setTerminalState] = useState<TerminalTokenState | null>(null);

  useEffect(() => {
    setLocked(Boolean(readStaffLock()));
    setTerminalState(readTerminalToken());
  }, []);

  if (!locked && !terminalState) return null;

  const handleShiftLock = () => {
    // Keep terminal paired — 1-click lock back to employee PIN keypad!
    try {
      localStorage.removeItem("sofra_pin_session_pos");
      localStorage.removeItem("sofra_pin_session_kds");
      localStorage.removeItem("sofra_pin_session_queue");
      sessionStorage.removeItem(JUST_LOGGED_IN_KEY);
    } catch {
      // ignore
    }
    if (terminalState && !isDemoMode) {
      const target = `/${getTerminalPrimaryScreen(terminalState)}?slug=${encodeURIComponent(terminalState.slug)}&access=pin`;
      if (typeof window !== "undefined") {
        window.location.assign(target);
      } else {
        router.replace(target);
      }
      return;
    }
    writeStaffLock(null);
    try {
      localStorage.removeItem("sofra_session_role");
      if (!isDemoMode) {
        window.dispatchEvent(new Event("sofra:google-logout"));
      }
    } catch {
      // ignore
    }
    router.replace("/");
  };

  return (
    <div className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={handleShiftLock}
        title={
          terminalState && !isDemoMode
            ? "خروج الموظف وقفل الشاشة على لوحة الـ PIN لتبديل الوردية"
            : "تسجيل خروج الموظف وإلغاء قفل الشاشة"
        }
        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/15 px-2.5 py-1.5 text-[11px] font-black text-amber-200 hover:bg-amber-500/25 transition shrink-0 cursor-pointer"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span>{terminalState && !isDemoMode ? "خروج الموظف (تبديل الوردية)" : "تسجيل خروج"}</span>
      </button>
      {terminalState && !isDemoMode && (
        <UnpairDeviceButton slug={terminalState.slug} token={terminalState.token} />
      )}
    </div>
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
