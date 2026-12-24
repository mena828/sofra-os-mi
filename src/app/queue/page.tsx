"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSofra, playNotificationChime } from "@/lib/store";
import { ScreenPinGate } from "@/components/ScreenPinGate";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { LivePulseDot } from "@/components/LivePulseDot";
import { ArrowRight, Clock, CheckCircle2, Volume2, VolumeX, Utensils, Bike } from "lucide-react";

export default function QueueScreenPage() {
  return (
    <ScreenPinGate screenKey="queue" screenTitle="شاشة انتظار العملاء (TV)">
      <QueueInner />
    </ScreenPinGate>
  );
}

function QueueInner() {
  const { restaurant, orders } = useSofra();
  const [soundOn, setSoundOn] = useState(true);
  const [clockText, setClockText] = useState("");
  const preparing = orders.filter((o) => o.status === "accepted" || o.status === "preparing");
  const ready = orders.filter((o) => o.status === "ready");
  const prevReadyCount = useRef(ready.length);

  useEffect(() => {
    const updateClock = () => {
      try {
        setClockText(
          new Date().toLocaleTimeString("ar-EG", {
            hour: "2-digit",
            minute: "2-digit",
          })
        );
      } catch {
        // ignore
      }
    };
    updateClock();
    const t = setInterval(updateClock, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (ready.length > prevReadyCount.current && soundOn) {
      playNotificationChime("order");
    }
    prevReadyCount.current = ready.length;
  }, [ready.length, soundOn]);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#090B10] text-white flex flex-col justify-between p-3 sm:p-6">
      <div className="mx-auto w-full max-w-[1480px] space-y-4 sm:space-y-6 flex-1 flex flex-col min-w-0">
        {/* Lobby TV Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#10131C]/90 backdrop-blur-xl px-4 py-3 shadow-xl">
          <div className="flex items-center gap-3 min-w-0">
            <Link
              href="/"
              className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-400 hover:text-white shrink-0 transition"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
            <SofraBrandLogo className="h-10 w-10 sm:h-11 sm:w-11 shrink-0" />
            <div className="min-w-0">
              <h1 className="text-sm sm:text-xl font-black text-white truncate">
                شاشة انتظار العملاء — {restaurant.nameAr}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate">
                تحديث لحظي تلقائي لأرقام الطلبات الجاهزة وقيد التجهيز
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {clockText && (
              <span className="hidden sm:inline-flex items-center rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-mono font-bold text-zinc-200 tabular-nums">
                {clockText}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSoundOn((v) => !v)}
              title={soundOn ? "كتم تنبيه الجاهزية" : "تفعيل تنبيه الجاهزية"}
              className={`rounded-xl border p-2 transition ${
                soundOn
                  ? "border-amber-400/35 bg-amber-500/15 text-amber-300"
                  : "border-white/10 bg-white/5 text-zinc-500"
              }`}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </button>
            <PwaInstallButton />
            <div className="w-fit inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-black text-emerald-300 shrink-0">
              <LivePulseDot />
              <span>مباشر</span>
            </div>
          </div>
        </header>

        {/* Split Lobby Board */}
        <div className="grid gap-4 sm:gap-6 md:grid-cols-2 flex-1 min-w-0">
          {/* Preparing */}
          <div className="rounded-3xl border border-white/12 border-t-white/25 bg-gradient-to-b from-white/[0.05] to-[#0E1118] p-4 sm:p-6 flex flex-col shadow-2xl min-w-0">
            <div className="flex items-center justify-between border-b border-white/10 pb-3.5 mb-5">
              <h2 className="text-base sm:text-2xl font-black text-amber-400 flex items-center gap-2.5">
                <Clock className="h-5 w-5 sm:h-6 sm:w-6" />
                جاري التجهيز
              </h2>
              <span className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-3 py-1 text-xs font-black text-amber-300 tabular-nums">
                {preparing.length} طلب
              </span>
            </div>

            {preparing.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-zinc-500 text-xs sm:text-sm space-y-2">
                <Clock className="h-8 w-8 opacity-30" />
                <p>لا توجد طلبات قيد التجهيز حالياً</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {preparing.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-[#131722] border border-amber-500/30 p-4 sm:p-5 text-center shadow-lg flex flex-col items-center justify-center gap-1.5"
                  >
                    <span className="text-3xl sm:text-5xl font-black text-amber-300 tabular-nums tracking-tight">
                      #{o.orderNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      {o.type === "dine-in" ? (
                        <>
                          <Utensils className="h-3 w-3 text-amber-400" />
                          صالة {o.tableNumber ? `• ت ${o.tableNumber}` : ""}
                        </>
                      ) : (
                        <>
                          <Bike className="h-3 w-3 text-sky-400" />
                          {o.type === "takeaway" ? "استلام" : "دليفري"}
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ready for Pickup */}
          <div className="rounded-3xl border-2 border-emerald-500/55 border-t-emerald-300/70 bg-gradient-to-b from-emerald-500/[0.14] to-[#0A1310] p-4 sm:p-6 flex flex-col shadow-[0_24px_60px_rgba(16,185,129,0.16)] min-w-0">
            <div className="flex items-center justify-between border-b border-emerald-500/25 pb-3.5 mb-5">
              <h2 className="text-base sm:text-2xl font-black text-emerald-300 flex items-center gap-2.5">
                <CheckCircle2 className="h-5 w-5 sm:h-6 sm:w-6" />
                جاهز للاستلام الآن
              </h2>
              <span className="rounded-xl bg-emerald-400 px-3 py-1 text-xs font-black text-zinc-950 tabular-nums">
                {ready.length} جاهز
              </span>
            </div>

            {ready.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center py-12 text-zinc-400 text-xs sm:text-sm space-y-2">
                <CheckCircle2 className="h-8 w-8 opacity-30 text-emerald-400" />
                <p>سيظهر رقم طلبك هنا فور جاهزيته للتسليم</p>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
                {ready.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-gradient-to-b from-emerald-400 to-emerald-500 p-5 sm:p-6 text-center text-zinc-950 shadow-[0_14px_35px_rgba(16,185,129,0.35)] flex flex-col items-center justify-center gap-1"
                  >
                    <span className="text-4xl sm:text-6xl font-black tabular-nums tracking-tight">
                      #{o.orderNumber}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-black/15 px-2.5 py-0.5 text-[11px] font-black text-zinc-950">
                      {o.type === "dine-in"
                        ? `صالة ${o.tableNumber ? `• ترابيزة ${o.tableNumber}` : ""}`
                        : o.customerName || "جاهز للاستلام"}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Ticker */}
        <footer className="rounded-2xl border border-white/10 bg-[#10131C] px-4 py-3 text-center text-[11px] sm:text-xs font-semibold text-zinc-300 leading-relaxed">
          يرجى التوجه إلى كاونتر الاستلام فور ظهور رقم طلبك في خانة «جاهز للاستلام الآن» • شكراً لاختياركم{" "}
          <span className="text-amber-400 font-black">{restaurant.nameAr}</span>
        </footer>
      </div>
    </div>
  );
}
