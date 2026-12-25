"use client";

import React, { useEffect, useMemo, useState } from "react";
import { useSofra } from "@/lib/store";
import { KeyRound, MessageSquare, CheckCircle2, AlertTriangle, Lock, X } from "lucide-react";

export function CashierDirectMessagesBanner({
  role = "cashier",
}: {
  role?: "cashier" | "kitchen" | "queue";
}) {
  const {
    restaurant,
    cashierMessages = [],
    ackCashierMessage,
    registerCurrentDeviceSession,
    conflictNotice,
    clearConflictNotice,
    sessionRevokedNotice,
  } = useSofra();

  const [now, setNow] = useState(() => Date.now());

  const isDemo = useMemo(() => {
    if (restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo)) return true;
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get("demo") === "1" || sp.get("slug")?.trim().toLowerCase() === "nile-grill") {
        return true;
      }
    }
    return false;
  }, [restaurant.slug, restaurant.is_demo]);

  useEffect(() => {
    if (isDemo) return;
    void registerCurrentDeviceSession(role);
  }, [isDemo, registerCurrentDeviceSession, role]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const visibleMessages = useMemo(() => {
    return cashierMessages.filter((m) => {
      if (m.kind === "approval_code" && m.expiresAt && m.expiresAt <= now) {
        return false; // Auto-hide expired 4-digit approval codes
      }
      return !m.readAt || (m.kind === "approval_code" && m.expiresAt && m.expiresAt > now);
    });
  }, [cashierMessages, now]);

  useEffect(() => {
    for (const m of visibleMessages) {
      if (!m.deliveredAt) {
        void ackCashierMessage(m.id, "delivered");
      }
    }
  }, [visibleMessages, ackCashierMessage]);

  return (
    <>
      {/* Remote Session Revoked Lock Overlay (strictly non-demo tenants) */}
      {sessionRevokedNotice && !isDemo && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex items-center justify-center p-6"
        >
          <div className="max-w-md w-full rounded-3xl border border-rose-500/40 bg-[#120A0D] p-6 text-center space-y-4 shadow-2xl">
            <div className="h-14 w-14 mx-auto rounded-2xl border border-rose-400/40 bg-rose-500/15 flex items-center justify-center text-rose-400">
              <Lock className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-black text-white">تم إنهاء جلسة هذا الجهاز</h2>
            <p className="text-xs text-zinc-300 leading-relaxed">{sessionRevokedNotice}</p>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.removeItem(`sofra_pin_ok_${restaurant.slug}`);
                  localStorage.removeItem(`sofra_pin_ok_${restaurant.slug}`);
                } catch {
                  // ignore
                }
                window.location.href = "/auth";
              }}
              className="w-full rounded-xl bg-amber-400 py-3 text-xs font-black text-zinc-950 hover:brightness-110"
            >
              إعادة تسجيل الدخول
            </button>
          </div>
        </div>
      )}

      {/* Optimistic Conflict Guard Toast */}
      {conflictNotice && (
        <div
          dir="rtl"
          className="print:hidden fixed top-16 left-1/2 -translate-x-1/2 z-[95] max-w-md w-[92%] rounded-2xl border border-amber-400/50 bg-[#191408]/95 backdrop-blur-xl px-4 py-3 shadow-2xl flex items-center justify-between gap-3 text-xs text-amber-200"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
            <span>{conflictNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearConflictNotice}
            className="rounded-lg p-1 text-amber-300 hover:bg-white/10 shrink-0"
            aria-label="إغلاق"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Incoming Owner Direct Messages / One-Time 4-Digit Approval Codes */}
      {visibleMessages.length > 0 && (
        <div dir="rtl" className="print:hidden mx-auto max-w-[1600px] px-3 sm:px-6 pt-2 space-y-2">
          {visibleMessages.slice(0, 3).map((m) => {
            const secsLeft =
              m.kind === "approval_code" && m.expiresAt
                ? Math.max(0, Math.floor((m.expiresAt - now) / 1000))
                : null;
            const mm = secsLeft !== null ? String(Math.floor(secsLeft / 60)).padStart(2, "0") : "";
            const ss = secsLeft !== null ? String(secsLeft % 60).padStart(2, "0") : "";
            return (
              <div
                key={m.id}
                className={`rounded-2xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs shadow-lg ${
                  m.kind === "approval_code"
                    ? "border-amber-400/50 bg-gradient-to-r from-amber-500/15 to-emerald-500/10"
                    : "border-emerald-400/40 bg-emerald-500/10"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div
                    className={`h-8 w-8 rounded-xl flex items-center justify-center shrink-0 ${
                      m.kind === "approval_code"
                        ? "bg-amber-400/20 text-amber-300"
                        : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {m.kind === "approval_code" ? (
                      <KeyRound className="h-4 w-4" />
                    ) : (
                      <MessageSquare className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-white">
                        {m.title || "رسالة من الإدارة"}
                      </span>
                      <span className="text-[10px] text-zinc-400">• {m.senderName}</span>
                      {secsLeft !== null && (
                        <span
                          dir="ltr"
                          className="rounded-md bg-amber-500/20 border border-amber-400/40 px-1.5 py-0.5 font-mono text-[10px] font-black text-amber-300 tabular-nums"
                        >
                          ينتهي خلال {mm}:{ss}
                        </span>
                      )}
                    </div>
                    <p className="text-zinc-200 mt-0.5">{m.message}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {m.kind === "approval_code" && m.approvalCode && (
                    <span
                      dir="ltr"
                      className="rounded-xl border border-amber-400/60 bg-zinc-950 px-3 py-1.5 font-mono text-base font-black tracking-[0.25em] text-amber-300 tabular-nums"
                    >
                      {m.approvalCode}
                    </span>
                  )}
                  {!m.readAt && (
                    <button
                      type="button"
                      onClick={() => void ackCashierMessage(m.id, "read", restaurant.nameAr)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      <span>تم الاستلام ✓</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
