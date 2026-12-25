"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { RefreshCw, X, MessageCircle, Sparkles, CheckCircle2 } from "lucide-react";
import { APP_CHANGELOG } from "@/lib/changelog";
import { SUPPORT_WHATSAPP_INTL } from "@/lib/contacts";
import { useSofra } from "@/lib/store";

const INTERNAL_ROUTE_PREFIXES = [
  "/dashboard",
  "/pos",
  "/kds",
  "/queue",
  "/admin",
];

const CHECK_INTERVAL_MS = 15 * 60 * 1000; // ~15 minutes
const FOCUS_THROTTLE_MS = 60 * 1000; // 1 minute

interface VersionPayload {
  version?: string;
  sha?: string;
  builtAt?: string;
}

const CURRENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
const CURRENT_SHA = process.env.NEXT_PUBLIC_BUILD_SHA || "local";

export function VersionBadge({ inline = false }: { inline?: boolean } = {}) {
  const pathname = usePathname() || "/";
  const isInternalRoute = INTERNAL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isInternalRoute && !inline) {
    return null;
  }

  return <VersionBadgeInner pathname={pathname} inline={inline} />;
}

function VersionBadgeInner({ pathname, inline = false }: { pathname: string; inline?: boolean }) {
  const { restaurant } = useSofra();
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [lastCheckMsg, setLastCheckMsg] = useState<string | null>(null);
  const lastCheckAtRef = useRef<number>(0);

  const checkVersion = useCallback(async (manual = false) => {
    if (typeof window === "undefined") return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (
      !manual &&
      typeof document !== "undefined" &&
      document.visibilityState !== "visible"
    ) {
      return;
    }

    const now = Date.now();
    if (!manual && now - lastCheckAtRef.current < FOCUS_THROTTLE_MS) {
      return;
    }
    lastCheckAtRef.current = now;

    if (manual) {
      setChecking(true);
      setLastCheckMsg(null);
    }

    try {
      const res = await fetch(`/version.json?t=${now}`, { cache: "no-store" });
      if (!res.ok) return;
      const remote = (await res.json().catch(() => null)) as VersionPayload | null;
      if (remote?.version && remote.version !== CURRENT_VERSION) {
        setUpdateAvailable(remote.version);
      } else {
        setUpdateAvailable(null);
        if (manual) {
          setLastCheckMsg("أنت على أحدث إصدار متاح.");
        }
      }
    } catch {
      if (manual) {
        setLastCheckMsg("تعذر التحقق حالياً — تأكد من الاتصال.");
      }
    } finally {
      if (manual) setChecking(false);
    }
  }, []);

  useEffect(() => {
    void checkVersion(true);

    let timer: ReturnType<typeof setInterval> | null = null;
    const startTimer = () => {
      if (timer) clearInterval(timer);
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        timer = setInterval(() => {
          void checkVersion(false);
        }, CHECK_INTERVAL_MS);
      }
    };

    const onVisibilityOrOnline = () => {
      if (
        document.visibilityState === "visible" &&
        (typeof navigator === "undefined" || navigator.onLine)
      ) {
        void checkVersion(false);
        startTimer();
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    };

    startTimer();
    document.addEventListener("visibilitychange", onVisibilityOrOnline);
    window.addEventListener("focus", onVisibilityOrOnline);
    window.addEventListener("online", onVisibilityOrOnline);
    window.addEventListener("offline", onVisibilityOrOnline);

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityOrOnline);
      window.removeEventListener("focus", onVisibilityOrOnline);
      window.removeEventListener("online", onVisibilityOrOnline);
      window.removeEventListener("offline", onVisibilityOrOnline);
    };
  }, [checkVersion]);

  const handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const waMessage = `مرحباً دعم سُفرة، أحتاج مساعدة بخصوص:\nالإصدار: v${CURRENT_VERSION} (${CURRENT_SHA})\nالشاشة: ${pathname}\nالمطعم: ${restaurant.slug || "غير محدد"}\n\nتفاصيل المشكلة:\n`;
  const waHref = `https://wa.me/${SUPPORT_WHATSAPP_INTL}?text=${encodeURIComponent(waMessage)}`;

  const isPosRoute = pathname === "/pos" || pathname.startsWith("/pos/");
  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  const isQueueRoute = pathname === "/queue" || pathname.startsWith("/queue/");
  const hasMobileBottomNav =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/") ||
    isAdminRoute;

  const positionClass = isPosRoute
    ? "hidden md:flex bottom-2.5 right-3"
    : isAdminRoute || isQueueRoute
      ? "hidden md:flex bottom-2.5 left-3"
      : hasMobileBottomNav
        ? "bottom-[66px] lg:bottom-2.5 left-3"
        : "bottom-2.5 left-3";

  const modalNode =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900 p-5 text-zinc-100 shadow-2xl space-y-4"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-amber-400" />
                  <h3 className="text-sm font-black">إصدار النظام — SofraOS</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2.5 text-xs">
                <div>
                  <span className="text-zinc-400">الإصدار الحالي: </span>
                  <strong dir="ltr" className="font-mono text-amber-300">
                    v{CURRENT_VERSION}
                  </strong>
                </div>
                <div dir="ltr" className="font-mono text-[11px] text-zinc-400">
                  SHA: {CURRENT_SHA}
                </div>
              </div>

              <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                {APP_CHANGELOG.map((entry) => (
                  <div
                    key={entry.version}
                    className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span dir="ltr" className="font-mono font-bold text-amber-300">
                        v{entry.version}
                      </span>
                      <span className="text-zinc-500">{entry.date}</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-zinc-300 leading-relaxed list-disc list-inside">
                      {entry.highlights.map((h, i) => (
                        <li key={i}>{h}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              {lastCheckMsg && (
                <p className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{lastCheckMsg}</span>
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={checking}
                  onClick={() => void checkVersion(true)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition disabled:opacity-50"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
                  <span>{checking ? "جاري الفحص..." : "فحص التحديثات"}</span>
                </button>

                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>إبلاغ عن مشكلة</span>
                </a>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {inline ? (
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title="معلومات الإصدار وسجل التحديثات"
          className="print:hidden no-print inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:border-white/25 hover:text-white transition shrink-0"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/90" />
          <span dir="ltr">v{CURRENT_VERSION}</span>
        </button>
      ) : (
        <div
          className={`print:hidden no-print pointer-events-none fixed ${positionClass} z-[40] flex items-center gap-2`}
        >
          {updateAvailable ? (
            <button
              type="button"
              onClick={handleReload}
              className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-zinc-950/90 px-3 py-1 text-[11px] font-bold text-amber-300 shadow-lg backdrop-blur-md hover:bg-amber-500/20 transition"
            >
              <RefreshCw className="h-3 w-3" />
              <span>تحديث متاح (v{updateAvailable}) — حدّث الآن</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setModalOpen(true)}
            title="معلومات الإصدار وسجل التحديثات"
            className="pointer-events-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-zinc-950/75 px-2.5 py-1 text-[11px] font-semibold text-zinc-400 shadow backdrop-blur-md hover:border-white/25 hover:text-zinc-200 transition"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/80" />
            <span dir="ltr">v{CURRENT_VERSION}</span>
          </button>
        </div>
      )}

      {modalNode}
    </>
  );
}
