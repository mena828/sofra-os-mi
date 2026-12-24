"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSofra } from "@/lib/store";
import { ScreenPinGate } from "@/components/ScreenPinGate";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { ChefHat, Clock, CheckCircle2, ArrowRight, Flame, AlertCircle } from "lucide-react";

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

  const delayLimitMins = restaurant.orderDelayAlertMinutes ?? 15;
  const lateCount = kitchenOrders.filter(
    (o) => now > 0 && Math.floor((now - o.createdAt) / 60000) >= delayLimitMins
  ).length;

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#07080B] text-white flex flex-col">
      {/* Commercial KDS Telemetry Bar */}
      <header className="sticky top-0 z-30 border-b border-white/15 bg-[#0B0D13]/90 backdrop-blur-2xl px-3 sm:px-4 py-3">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              href="/pos"
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white shrink-0"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
            <SofraBrandLogo className="h-10 w-10" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-extrabold flex items-center gap-1.5 truncate">
                <ChefHat className="h-4 w-4 text-amber-400 shrink-0" />
                <span className="truncate">المطبخ (KDS) — {restaurant.nameAr}</span>
              </h1>
              <p className="text-[10px] sm:text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                </span>
                مباشر — الأوردر ثابت حتى الضغط على «تجهيز كامل»
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PwaInstallButton />
            {lateCount > 0 && (
              <div className="flex items-center gap-1 rounded-xl bg-rose-500/20 border border-rose-500/40 px-2.5 py-1.5 text-[11px] font-black text-rose-300">
                <AlertCircle className="h-3.5 w-3.5" />
                <span>متأخر: {lateCount}</span>
              </div>
            )}
            <div className="rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-[11px] sm:text-xs font-black text-zinc-950 shadow-lg">
              نشطة: {kitchenOrders.length}
            </div>
          </div>
        </div>
      </header>

      {/* All-Day Production Summary Strip */}
      {allDaySummary.length > 0 && (
        <div className="border-b border-white/10 bg-[#14171F] px-4 py-2.5">
          <div className="mx-auto max-w-[1440px] flex items-center gap-3 overflow-x-auto">
            <span className="shrink-0 flex items-center gap-1 text-xs font-extrabold text-amber-400">
              <Flame className="h-3.5 w-3.5" />
              إجمالي المطلوب حالياً:
            </span>
            {allDaySummary.map(([name, qty]) => (
              <span
                key={name}
                className="shrink-0 rounded-lg bg-white/5 border border-white/10 px-2.5 py-1 text-xs font-bold text-zinc-200"
              >
                <strong className="text-amber-400">{qty}×</strong> {name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Fixed Horizontal Ticket Grid */}
      <main className="flex-1 p-4 sm:p-6 mx-auto w-full max-w-[1440px]">
        {kitchenOrders.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#111318] p-16 text-center space-y-2">
            <p className="text-xl font-black text-white">المطبخ فارغ حالياً</p>
            <p className="text-sm text-zinc-400">جميع الأوردرات تم تجهيزها وتسليمها</p>
          </div>
        ) : (
          <div className="grid gap-4 grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {kitchenOrders.map((order) => {
              const mins = now > 0 ? Math.max(0, Math.floor((now - order.createdAt) / 60000)) : 0;
              const isLate = mins >= delayLimitMins;
              const warnAt = Math.max(5, Math.floor(delayLimitMins * 0.65));
              const isWarn = mins >= warnAt && mins < delayLimitMins;

              const headerBg = isLate
                ? "bg-rose-600 text-white"
                : isWarn
                ? "bg-amber-500 text-zinc-950"
                : "bg-emerald-500 text-zinc-950";

              return (
                <div
                  key={order.id}
                  className="rounded-3xl border border-white/15 border-t-white/25 bg-gradient-to-b from-white/[0.06] to-[#0E1117] overflow-hidden flex flex-col justify-between shadow-[0_20px_50px_rgba(0,0,0,0.65)]"
                >
                  <div>
                    {/* High-Contrast Ticket Header */}
                    <div className={`px-4 py-3 flex items-center justify-between ${headerBg}`}>
                      <div>
                        <span className="text-2xl font-black">#{order.orderNumber}</span>
                        <p className="text-xs font-extrabold opacity-90">
                          {order.type === "dine-in"
                            ? `صالة — ترابيزة ${order.tableNumber}`
                            : "دليفري / تيك أواي"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 rounded-lg bg-black/25 px-2.5 py-1 text-sm font-black">
                        <Clock className="h-4 w-4" />
                        <span>{mins} د</span>
                      </div>
                    </div>

                    {/* Ticket Items */}
                    <div className="p-4 space-y-3">
                      {order.items.map((item, idx) => (
                        <div key={idx} className="border-b border-white/10 pb-2.5 last:border-0 last:pb-0">
                          <div className="flex items-start gap-2">
                            <span className="rounded-md bg-white/10 px-2 py-0.5 text-sm font-black text-amber-400">
                              {item.quantity}×
                            </span>
                            <p className="text-base font-extrabold text-white leading-snug">
                              {item.nameAr}
                            </p>
                          </div>
                          {item.selectedAddons.length > 0 && (
                            <p className="text-xs font-bold text-amber-300 mt-1 pr-8">
                              + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                            </p>
                          )}
                          {item.notes && (
                            <p className="mt-1.5 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-black text-white">
                              ملاحظة: {item.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-3 border-t border-white/10 bg-black/20">
                    <button
                      onClick={() => updateOrderStatus(order.id, "ready")}
                      className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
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
