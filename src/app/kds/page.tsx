"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSofra } from "@/lib/store";
import { ScreenPinGate } from "@/components/ScreenPinGate";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { LivePulseDot } from "@/components/LivePulseDot";
import { ChefHat, Clock, CheckCircle2, ArrowRight, Flame, AlertCircle, Utensils, Bike } from "lucide-react";

export default function KDSPage() {
  return (
    <ScreenPinGate screenKey="kds" screenTitle="شاشة المطبخ التفاعلية (KDS)">
      <KDSInner />
    </ScreenPinGate>
  );
}

function KDSInner() {
  const { restaurant, orders, updateOrderStatus } = useSofra();
  const [now, setNow] = useState<number>(0);
  const [kdsFilter, setKdsFilter] = useState<"all" | "late" | "dine-in" | "delivery">("all");

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(t);
  }, []);

  const kitchenOrders = useMemo(
    () =>
      orders
        .filter((o) => o.status === "accepted" || o.status === "preparing")
        .sort((a, b) => a.createdAt - b.createdAt),
    [orders]
  );

  const delayLimitMins = restaurant.orderDelayAlertMinutes ?? 15;

  const filteredKitchenOrders = useMemo(() => {
    return kitchenOrders.filter((o) => {
      if (kdsFilter === "dine-in") return o.type === "dine-in";
      if (kdsFilter === "delivery") return o.type !== "dine-in";
      if (kdsFilter === "late") {
        const mins = now > 0 ? Math.floor((now - o.createdAt) / 60000) : 0;
        return mins >= delayLimitMins;
      }
      return true;
    });
  }, [kitchenOrders, kdsFilter, now, delayLimitMins]);

  // All-Day Item Summary (so chefs can fire multiple portions at once)
  const allDaySummary = useMemo(() => {
    const map = new Map<string, number>();
    kitchenOrders.forEach((o) => {
      o.items.forEach((it) => {
        map.set(it.nameAr, (map.get(it.nameAr) || 0) + it.quantity);
      });
    });
    return Array.from(map.entries());
  }, [kitchenOrders]);

  const lateCount = kitchenOrders.filter(
    (o) => now > 0 && Math.floor((now - o.createdAt) / 60000) >= delayLimitMins
  ).length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#090B10] text-white flex flex-col">
      {/* Commercial KDS Telemetry Bar */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0E1119]/95 backdrop-blur-2xl px-3 sm:px-5 py-3">
        <div className="mx-auto max-w-[1480px] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              href="/pos"
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white shrink-0 transition"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
            <SofraBrandLogo className="h-10 w-10 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black flex items-center gap-1.5 truncate">
                <ChefHat className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="truncate">شاشة المطبخ (KDS) — {restaurant.nameAr}</span>
              </h1>
              <p className="text-[10px] sm:text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                <LivePulseDot size="sm" />
                <span>مباشر — الأوردر ثابت حتى الضغط على «تجهيز كامل»</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {/* Quick KDS Channel Filters */}
            <div className="hidden md:flex items-center gap-1 rounded-xl border border-white/10 bg-white/[0.04] p-1 text-[11px] font-bold">
              {(
                [
                  { id: "all", label: `الكل (${kitchenOrders.length})` },
                  { id: "dine-in", label: "صالة" },
                  { id: "delivery", label: "دليفري" },
                  { id: "late", label: `متأخر (${lateCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setKdsFilter(tab.id)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    kdsFilter === tab.id
                      ? tab.id === "late" && lateCount > 0
                        ? "bg-rose-500 text-white font-black"
                        : "bg-amber-400 text-zinc-950 font-black"
                      : "text-zinc-300 hover:bg-white/10"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <PwaInstallButton />
            {lateCount > 0 && (
              <div className="flex items-center gap-1 rounded-xl bg-rose-500/20 border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-black text-rose-300">
                <AlertCircle className="h-3.5 w-3.5" />
                <span>متأخر: {lateCount}</span>
              </div>
            )}
            <div className="rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-[11px] sm:text-xs font-black text-zinc-950 shadow-lg tabular-nums">
              نشطة: {kitchenOrders.length}
            </div>
          </div>
        </div>
      </header>

      {/* All-Day Production Summary Strip */}
      {allDaySummary.length > 0 && (
        <div className="border-b border-white/10 bg-[#121620] px-4 py-2.5">
          <div className="mx-auto max-w-[1480px] flex items-center gap-2.5 overflow-x-auto no-scrollbar">
            <span className="shrink-0 flex items-center gap-1.5 text-xs font-black text-amber-400">
              <Flame className="h-4 w-4" />
              إجمالي المطلوب تحضيره:
            </span>
            {allDaySummary.map(([name, qty]) => (
              <span
                key={name}
                className="shrink-0 rounded-xl bg-white/[0.06] border border-white/10 px-3 py-1 text-xs font-bold text-zinc-100"
              >
                <strong className="text-amber-400 font-black ml-1">{qty}×</strong>
                {name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Fixed Horizontal Ticket Grid */}
      <main className="flex-1 p-4 sm:p-6 mx-auto w-full max-w-[1480px]">
        {filteredKitchenOrders.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-[#111520] p-16 text-center space-y-2">
            <ChefHat className="h-10 w-10 text-zinc-600 mx-auto" />
            <p className="text-xl font-black text-white">المطبخ فارغ حالياً</p>
            <p className="text-sm text-zinc-400">جميع الأوردرات تم تجهيزها وتسليمها</p>
          </div>
        ) : (
          <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {filteredKitchenOrders.map((order) => {
              const mins = now > 0 ? Math.max(0, Math.floor((now - order.createdAt) / 60000)) : 0;
              const isLate = mins >= delayLimitMins;
              const warnAt = Math.max(5, Math.floor(delayLimitMins * 0.65));
              const isWarn = mins >= warnAt && mins < delayLimitMins;

              const headerBg = isLate
                ? "bg-rose-600 text-white"
                : isWarn
                ? "bg-amber-400 text-zinc-950"
                : "bg-emerald-500 text-zinc-950";

              return (
                <div
                  key={order.id}
                  className={`rounded-3xl border overflow-hidden flex flex-col justify-between shadow-[0_16px_40px_rgba(0,0,0,0.55)] bg-[#121621] ${
                    isLate ? "border-rose-500/60" : "border-white/12"
                  }`}
                >
                  <div>
                    {/* High-Contrast Ticket Header */}
                    <div className={`px-4 py-3 flex items-center justify-between ${headerBg}`}>
                      <div>
                        <span className="text-2xl font-black tabular-nums">#{order.orderNumber}</span>
                        <p className="text-xs font-extrabold opacity-95 flex items-center gap-1 mt-0.5">
                          {order.type === "dine-in" ? (
                            <>
                              <Utensils className="h-3.5 w-3.5" />
                              صالة — ترابيزة {order.tableNumber}
                            </>
                          ) : (
                            <>
                              <Bike className="h-3.5 w-3.5" />
                              {order.type === "takeaway" ? "تيك أواي" : "دليفري"}
                            </>
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-xl bg-black/25 px-2.5 py-1 text-sm font-black tabular-nums">
                        <Clock className="h-4 w-4" />
                        <span>{mins} د</span>
                      </div>
                    </div>

                    {/* Ticket Items */}
                    <div className="p-4 space-y-3">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="border-b border-white/10 pb-2.5 last:border-0 last:pb-0">
                          <div className="flex items-start gap-2.5">
                            <span className="rounded-lg bg-amber-400/20 border border-amber-400/40 px-2.5 py-0.5 text-base font-black text-amber-300 tabular-nums shrink-0">
                              {item.quantity}×
                            </span>
                            <p className="text-base sm:text-lg font-extrabold text-white leading-snug">
                              {item.nameAr}
                            </p>
                          </div>
                          {item.selectedAddons.length > 0 && (
                            <p className="text-xs font-bold text-amber-300 mt-1 pr-10">
                              + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                            </p>
                          )}
                          {item.notes && (
                            <p className="mt-1.5 rounded-xl bg-rose-600/90 px-3 py-1.5 text-xs font-black text-white">
                              ملاحظة: {item.notes}
                            </p>
                          )}
                        </div>
                      ))}
                      {order.generalNotes && (
                        <div className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-200">
                          ملاحظة عامة: {order.generalNotes}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-3 border-t border-white/10 bg-black/25">
                    <button
                      onClick={() => updateOrderStatus(order.id, "ready")}
                      className="w-full flex items-center justify-center gap-2 rounded-2xl bg-emerald-400 py-3.5 text-sm font-black text-zinc-950 hover:brightness-105 active:scale-[0.99] transition shadow-lg"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      تجهيز كامل (جاهز للاستلام)
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
