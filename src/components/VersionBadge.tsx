"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { RefreshCw, X, MessageCircle, Sparkles, CheckCircle2 } from "lucide-react";
import { APP_CHANGELOG } from "@/lib/changelog";
import { SUPPORT_WHATSAPP_INTL } from "@/lib/contacts";
import { useSofra } from "@/lib/store";
import type { VersionControlConfig } from "@/lib/superAdminTypes";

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
  commitCount?: number;
  firstCommitDate?: string;
  lastCommitDate?: string;
  builtAt?: string;
}

export const PROJECT_START_DATE = "2026-11-25";
const CURRENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "2.1.1";
const CURRENT_SHA = process.env.NEXT_PUBLIC_BUILD_SHA || "local";

export function VersionBadge({
  inline = true,
  guestMode = false,
  hideSupportReport = false,
}: {
  inline?: boolean;
  guestMode?: boolean;
  hideSupportReport?: boolean;
} = {}) {
  const pathname = usePathname() || "/";
  const isInternalRoute = INTERNAL_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (!isInternalRoute && !inline) {
    return null;
  }

  return (
    <VersionBadgeInner
      pathname={pathname}
      hideSupport={guestMode || hideSupportReport}
    />
  );
}

function VersionBadgeInner({
  pathname,
  hideSupport = false,
}: {
  pathname: string;
  hideSupport?: boolean;
}) {
  const { restaurant } = useSofra();
  const [updateAvailable, setUpdateAvailable] = useState<string | null>(null);
  const [gitMeta, setGitMeta] = useState<{
    commitCount: number;
    firstCommitDate: string;
    lastCommitDate: string;
  }>({
    commitCount: 208,
    firstCommitDate: PROJECT_START_DATE,
    lastCommitDate: "2026-12-26",
  });
  const [adminVc, setAdminVc] = useState<VersionControlConfig | null>(null);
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
      const [verRes, cfgRes] = await Promise.all([
        fetch(`/version.json?t=${now}`, { cache: "no-store" }),
        fetch(`/api/platform-config`, { cache: "no-store" }).catch(() => null),
      ]);
      if (cfgRes && cfgRes.ok) {
        const cfgJson = (await cfgRes.json().catch(() => null)) as {
          versionControl?: VersionControlConfig;
        } | null;
        if (cfgJson?.versionControl) {
          setAdminVc(cfgJson.versionControl);
        }
      }
      if (!verRes.ok) return;
      const remote = (await verRes.json().catch(() => null)) as VersionPayload | null;
      if (remote?.commitCount || remote?.builtAt || remote?.lastCommitDate) {
        setGitMeta((prev) => ({
          commitCount: remote.commitCount || prev.commitCount,
          firstCommitDate: PROJECT_START_DATE,
          lastCommitDate:
            remote.builtAt?.slice(0, 10) ||
            remote.lastCommitDate ||
            new Date().toISOString().slice(0, 10),
        }));
      }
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

  const displayVersion =
    adminVc?.enabled && adminVc.versionOverride?.trim()
      ? adminVc.versionOverride.trim().replace(/^v/i, "")
      : CURRENT_VERSION;

  const waHref = hideSupport
    ? ""
    : `https://wa.me/${SUPPORT_WHATSAPP_INTL}?text=${encodeURIComponent(
        `مرحباً دعم سُفرة، أحتاج مساعدة بخصوص:\nالإصدار: v${displayVersion} (${CURRENT_SHA})\nالشاشة: ${pathname}\nالمطعم: ${restaurant.slug || "غير محدد"}\n\nتفاصيل المشكلة:\n`
      )}`;

  const modalNode =
    modalOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            dir="rtl"
            className="fixed inset-0 z-[110] flex items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm"
            onClick={() => setModalOpen(false)}
          >
            <div
              className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-2xl border border-white/15 bg-zinc-900 p-4 sm:p-5 text-zinc-100 shadow-2xl space-y-3.5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                  <h3 className="text-sm font-black truncate">سجل تحديثات النظام — سُفرة</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-zinc-400">الإصدار الحالي: </span>
                    <strong dir="ltr" className="font-mono text-amber-300">
                      v{displayVersion}
                    </strong>
                  </div>
                  <div className="text-[11px] font-bold text-emerald-300">
                    إجمالي التحديثات البرمجية: {gitMeta.commitCount} تحديث
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                  <span>
                    فترة البناء والتطوير:{" "}
                    <span dir="ltr" className="font-mono text-zinc-300">
                      {gitMeta.firstCommitDate} — {gitMeta.lastCommitDate}
                    </span>
                  </span>
                </div>
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto pl-1">
                {adminVc?.enabled && (adminVc.releaseHeadline || (adminVc.releaseBullets?.length ?? 0) > 0) && (
                  <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span dir="ltr" className="font-mono font-bold text-amber-300">
                        v{displayVersion}
                      </span>
                      <span className="text-[10px] font-bold text-emerald-300">إعلان الإدارة</span>
                    </div>
                    {adminVc.releaseHeadline && (
                      <p className="text-[11px] font-bold text-white">{adminVc.releaseHeadline}</p>
                    )}
                    {adminVc.releaseBullets && adminVc.releaseBullets.length > 0 && (
                      <ul className="space-y-1 text-[11px] text-zinc-200 leading-relaxed list-disc list-inside">
                        {adminVc.releaseBullets.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
                {APP_CHANGELOG.map((entry) => (
                  <div
                    key={entry.version}
                    className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span dir="ltr" className="font-mono font-bold text-amber-300">
                        v{entry.version}
                      </span>
                      <span dir="ltr" className="text-zinc-500 font-mono">
                        {entry.date}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-white leading-snug">{entry.title}</p>
                    {entry.summary && (
                      <p className="text-[10.5px] text-amber-200/85 leading-snug">{entry.summary}</p>
                    )}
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

                {!hideSupport && (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    <span>إبلاغ عن مشكلة</span>
                  </a>
                )}
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <span className="print:hidden no-print inline-flex items-center gap-1.5 shrink-0">
        {updateAvailable ? (
          <button
            type="button"
            onClick={handleReload}
            className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-300 hover:bg-amber-500/25 transition"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            <span>تحديث (v{updateAvailable})</span>
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          title="معلومات الإصدار وسجل التحديثات"
          className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/[0.06] px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:border-white/25 hover:text-white transition shrink-0"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400/90" />
          <span dir="ltr">v{displayVersion}</span>
        </button>
      </span>

      {modalNode}
    </>
  );
}
