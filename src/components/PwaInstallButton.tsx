"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import { Download, Share, PlusSquare, MonitorSmartphone, X, ExternalLink } from "lucide-react";

const PWA_ENTRY_KEY = "sofra_pwa_entry_route";
export const STAFF_LOCK_KEY = "sofra_staff_lock";
export const JUST_LOGGED_IN_KEY = "sofra_just_logged_in";
const APP_SCREEN_ROUTES = ["/pos", "/dashboard", "/kds", "/queue", "/admin"];

export interface StaffLockState {
  screen: "pos" | "kds" | "queue";
  slug: string;
  isDemo?: boolean;
}

export function readStaffLock(): StaffLockState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STAFF_LOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StaffLockState>;
    if (
      (parsed.screen === "pos" || parsed.screen === "kds" || parsed.screen === "queue") &&
      typeof parsed.slug === "string" &&
      parsed.slug.trim()
    ) {
      return {
        screen: parsed.screen,
        slug: parsed.slug.trim(),
        isDemo: Boolean(parsed.isDemo),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

export function writeStaffLock(lock: StaffLockState | null) {
  if (typeof window === "undefined") return;
  try {
    if (!lock) {
      localStorage.removeItem(STAFF_LOCK_KEY);
    } else {
      localStorage.setItem(STAFF_LOCK_KEY, JSON.stringify(lock));
    }
  } catch {
    // ignore
  }
}

export function buildLockedStaffPath(lock: StaffLockState): string {
  const qs = lock.isDemo
    ? `?slug=${encodeURIComponent(lock.slug || "nile-grill")}&demo=1`
    : lock.slug
    ? `?slug=${encodeURIComponent(lock.slug)}`
    : "";
  return `/${lock.screen}${qs}`;
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

declare global {
  interface Window {
    __sofraDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function PwaInstallButton({
  className = "",
  label = "تثبيت التطبيق",
  alwaysShowLabel = false,
}: {
  className?: string;
  label?: string;
  alwaysShowLabel?: boolean;
}) {
  const pathname = usePathname();
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    setIsIOS(ios);

    if (window.__sofraDeferredPrompt) {
      setDeferredPrompt(window.__sofraDeferredPrompt);
    }

    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__sofraDeferredPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handlePromptReady = () => {
      if (window.__sofraDeferredPrompt) {
        setDeferredPrompt(window.__sofraDeferredPrompt);
      }
    };

    const handleAppInstalled = () => {
      window.__sofraDeferredPrompt = null;
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowHelpModal(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("sofra-pwa-prompt-ready", handlePromptReady);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("sofra-pwa-prompt-ready", handlePromptReady);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isStandalone) {
    return (
      <button
        type="button"
        onClick={() => window.open(window.location.href, "_blank", "noopener,noreferrer")}
        title="فتح هذه الشاشة في المتصفح العادي مع إبقاء التطبيق مفتوحاً"
        className={`flex items-center gap-1.5 px-2 sm:px-2.5 py-2 sm:py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-zinc-300 text-[11px] font-bold transition-all cursor-pointer shrink-0 ${className}`}
      >
        <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
        <span className="hidden lg:inline">فتح في المتصفح</span>
      </button>
    );
  }

  const handleClick = async () => {
    // Remember which screen the user installed from so reopening the app lands directly here
    if (pathname && APP_SCREEN_ROUTES.some((r) => pathname.startsWith(r))) {
      try {
        localStorage.setItem(PWA_ENTRY_KEY, pathname + window.location.search);
      } catch {
        // ignore
      }
    } else if (pathname === "/") {
      try {
        localStorage.removeItem(PWA_ENTRY_KEY);
      } catch {
        // ignore
      }
    }

    const promptEvent = deferredPrompt || window.__sofraDeferredPrompt;
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        window.__sofraDeferredPrompt = null;
        setDeferredPrompt(null);
      }
      return;
    }
    setShowHelpModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="تثبيت الشاشة كتطبيق مستقل — فتح أسهل بضغطة واحدة بدل المتصفح"
        aria-label={label}
        className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 sm:py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold transition-all cursor-pointer shrink-0 ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className={alwaysShowLabel ? "inline" : "hidden sm:inline"}>{label}</span>
      </button>

      {showHelpModal &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            dir="rtl"
            className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
            onClick={() => setShowHelpModal(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl bg-zinc-900/95 border border-amber-500/30 p-5 shadow-2xl text-right"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2 text-amber-400 font-bold text-base">
                  <MonitorSmartphone className="w-5 h-5" />
                  <span>تثبيت سُفرة كتطبيق مستقل</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowHelpModal(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isIOS ? (
                <div className="space-y-3 text-sm text-zinc-300">
                  <p className="text-zinc-400 text-xs">
                    لتثبيت هذه الشاشة على الآيفون أو الآيباد من متصفح Safari:
                  </p>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                    <Share className="w-5 h-5 text-amber-400 shrink-0" />
                    <span>
                      1. اضغط على زر <strong>المشاركة (Share)</strong> أسفل المتصفح.
                    </span>
                  </div>
                  <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                    <PlusSquare className="w-5 h-5 text-emerald-400 shrink-0" />
                    <span>
                      2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                    </span>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 text-sm text-zinc-300">
                  <p className="text-zinc-400 text-xs">
                    يمكنك تثبيت هذه الشاشة على الكمبيوتر أو الأندرويد في خطوة واحدة:
                  </p>
                  <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 leading-relaxed">
                    من قائمة المتصفح (<strong>⋮</strong> أو <strong>⋯</strong>) اختر{" "}
                    <strong className="text-amber-400">Apps / التطبيقات ← تثبيت هذا الموقع كتطبيق</strong>، أو اضغط أيقونة التثبيت في شريط العنوان بالأعلى.
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="mt-4 w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors cursor-pointer"
              >
                فهمت
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}

/**
 * When an installed PWA launches at "/", route directly based on verified auth state:
 * - Signed-in Admin -> /admin
 * - Signed-in Staff -> locked screen (/pos, /kds, /queue)
 * - Signed-in Manager -> /dashboard
 * - Logged out -> invokes onLoggedOutStandalone so "/" shows a clean Login screen
 */
export function PwaEntryRedirect({
  onLoggedOutStandalone,
}: {
  onLoggedOutStandalone?: () => void;
} = {}) {
  const router = useRouter();

  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (!standalone) return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("browser") === "1" || params.get("home") === "1") return;

    try {
      const adminActive = sessionStorage.getItem("sofra_admin_active") === "1";
      if (adminActive) {
        router.replace("/admin");
        return;
      }

      const staffLock = readStaffLock();
      if (staffLock) {
        router.replace(buildLockedStaffPath(staffLock));
        return;
      }

      const activeSlug = localStorage.getItem("sofra_active_slug");
      const sessionRole = localStorage.getItem("sofra_session_role");
      const isRealRestaurantSession = Boolean(activeSlug && activeSlug !== "nile-grill");

      if (isRealRestaurantSession) {
        if (sessionRole === "kitchen") {
          router.replace("/kds");
        } else if (sessionRole === "cashier") {
          router.replace("/pos");
        } else {
          router.replace("/dashboard");
        }
        return;
      }

      const saved = localStorage.getItem(PWA_ENTRY_KEY);
      if (
        saved &&
        saved !== "/" &&
        APP_SCREEN_ROUTES.some((r) => saved.startsWith(r)) &&
        sessionStorage.getItem("sofra_pwa_restored_once") !== "1"
      ) {
        sessionStorage.setItem("sofra_pwa_restored_once", "1");
        router.replace(saved);
        return;
      }

      onLoggedOutStandalone?.();
    } catch {
      onLoggedOutStandalone?.();
    }
  }, [router, onLoggedOutStandalone]);

  return null;
}

/**
 * Clean 1-tap Install App banner surfaced right after a manager or staff member signs in.
 */
export function PostLoginInstallBanner() {
  const pathname = usePathname();
  const [visible, setVisible] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    setIsIOS(ios);

    if (window.__sofraDeferredPrompt) {
      setDeferredPrompt(window.__sofraDeferredPrompt);
    }

    const syncFlag = () => {
      try {
        if (sessionStorage.getItem(JUST_LOGGED_IN_KEY) === "1") {
          setVisible(true);
        }
      } catch {
        // ignore
      }
    };
    syncFlag();

    const onPromptReady = () => {
      if (window.__sofraDeferredPrompt) {
        setDeferredPrompt(window.__sofraDeferredPrompt);
      }
    };
    const onInstalled = () => {
      setVisible(false);
      try {
        sessionStorage.removeItem(JUST_LOGGED_IN_KEY);
      } catch {
        // ignore
      }
    };

    window.addEventListener("sofra-pwa-prompt-ready", onPromptReady);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("sofra-pwa-prompt-ready", onPromptReady);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [pathname]);

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      sessionStorage.removeItem(JUST_LOGGED_IN_KEY);
    } catch {
      // ignore
    }
  };

  const handleInstall = async () => {
    if (pathname && APP_SCREEN_ROUTES.some((r) => pathname.startsWith(r))) {
      try {
        localStorage.setItem(PWA_ENTRY_KEY, pathname + window.location.search);
      } catch {
        // ignore
      }
    }
    const promptEvent = deferredPrompt || window.__sofraDeferredPrompt;
    if (promptEvent) {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice.outcome === "accepted") {
        window.__sofraDeferredPrompt = null;
        setDeferredPrompt(null);
        dismiss();
      }
      return;
    }
    setShowIosGuide(true);
  };

  return (
    <div
      dir="rtl"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-[90] rounded-2xl border border-amber-400/40 bg-zinc-950/95 backdrop-blur-xl p-3.5 shadow-[0_16px_40px_rgba(0,0,0,0.65)] text-right no-print"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
            <MonitorSmartphone className="h-4 w-4 text-amber-400" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-black text-white">تثبيت التطبيق على جهازك</p>
            <p className="text-[11px] text-zinc-400 mt-0.5 leading-snug">
              افتح شاشتك مباشرة بضغطة واحدة بدون متصفح.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="إغلاق"
          className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showIosGuide ? (
        <div className="mt-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-[11px] text-zinc-300 space-y-1">
          {isIOS ? (
            <>
              <p>1. اضغط زر <strong>المشاركة (Share)</strong> أسفل Safari.</p>
              <p>2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</p>
            </>
          ) : (
            <p>من قائمة المتصفح (⋮) اختر <strong>تثبيت التطبيق / Install App</strong>.</p>
          )}
        </div>
      ) : (
        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={handleInstall}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
          >
            <Download className="h-3.5 w-3.5" />
            <span>تثبيت الآن</span>
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 transition"
          >
            لاحقاً
          </button>
        </div>
      )}
    </div>
  );
}
