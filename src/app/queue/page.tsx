"use client";

import React from "react";
import Link from "next/link";
import { useSofra } from "@/lib/store";
import { ScreenPinGate } from "@/components/ScreenPinGate";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { ArrowRight, Clock, CheckCircle2 } from "lucide-react";

export default function QueueScreenPage() {
  return (
    <ScreenPinGate screenKey="queue" screenTitle="شاشة انتظار العملاء (TV)">
      <QueueInner />
    </ScreenPinGate>
  );
}

function QueueInner() {
  const { restaurant, orders } = useSofra();
  const preparing = orders.filter((o) => o.status === "accepted" || o.status === "preparing");
  const ready = orders.filter((o) => o.status === "ready");

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#07080B] text-white flex flex-col justify-between p-3 sm:p-6">
      <div className="mx-auto w-full max-w-[1440px] space-y-4 sm:space-y-6 flex-1 flex flex-col min-w-0">
        {/* Lobby TV Header */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3.5 sm:pb-4">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <Link
              href="/"
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-400 hover:text-white shrink-0"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
            <SofraBrandLogo className="h-10 w-10" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-xl font-black text-white truncate">
                شاشة متابعة الطلبات — {restaurant.nameAr}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">تحديث لحظي تلقائي لأرقام الطلبات</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PwaInstallButton />
            <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-300 shrink-0">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
              </span>
              <span>مباشر</span>
            </div>
          </div>
        </header>

        {/* Split Lobby Board */}
        <div className="grid gap-4 sm:gap-6 md:grid-cols-2 flex-1 min-w-0">
          {/* Preparing */}
          <div className="rounded-3xl border border-white/15 border-t-white/25 bg-gradient-to-b from-white/[0.06] to-[#0E1117] p-4 sm:p-6 flex flex-col shadow-2xl min-w-0">
            <div className="flex items-center justify-between border-b border-white/10 pb-3 mb-4">
              <h2 className="text-base sm:text-xl font-black text-amber-400 flex items-center gap-2">
                <Clock className="h-4 w-4 sm:h-5 sm:w-5" />
                جاري التجهيز
              </h2>
              <span className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-[11px] font-black text-amber-300">
                {preparing.length} طلب
              </span>
            </div>

            {preparing.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-8 text-zinc-500 text-xs sm:text-sm">
                لا توجد طلبات قيد التجهيز حالياً
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 sm:gap-3">
                {preparing.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-zinc-900/90 border border-amber-500/35 py-4 sm:py-6 text-center text-2xl sm:text-4xl font-black text-amber-300 shadow-lg"
                  >
                    #{o.orderNumber}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ready for Pickup */}
          <div className="rounded-3xl border-2 border-emerald-500/50 border-t-emerald-300/60 bg-gradient-to-b from-emerald-500/[0.12] to-[#0B1310] p-4 sm:p-6 flex flex-col shadow-2xl min-w-0">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-3 mb-4">
              <h2 className="text-base sm:text-xl font-black text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 sm:h-5 sm:w-5" />
                جاهز للاستلام
              </h2>
              <span className="rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-zinc-950">
                {ready.length} جاهز
              </span>
            </div>

            {ready.length === 0 ? (
              <div className="flex-1 flex items-center justify-center py-8 text-zinc-400 text-xs sm:text-sm">
                سيظهر رقم طلبك هنا فور جاهزيته
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {ready.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-emerald-500 py-5 sm:py-7 text-center text-3xl sm:text-5xl font-black text-zinc-950 shadow-xl shadow-emerald-500/25"
                  >
                    #{o.orderNumber}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Ticker */}
        <footer className="rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-center text-[11px] sm:text-xs font-semibold text-zinc-400 leading-relaxed">
          يرجى التوجه إلى كاونتر الاستلام فور ظهور رقم طلبك في خانة «جاهز للاستلام» • شكراً لاختياركم {restaurant.nameAr}
        </footer>
      </div>
    </div>
  );
}
