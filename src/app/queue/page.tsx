"use client";

import React from "react";
import Link from "next/link";
import { useSofra } from "@/lib/store";
import { ScreenPinGate } from "@/components/ScreenPinGate";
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
    <div className="min-h-screen bg-[#0B0C10] text-white flex flex-col justify-between p-4 sm:p-6">
      <div className="mx-auto w-full max-w-[1440px] space-y-6 flex-1 flex flex-col">
        {/* Lobby TV Header */}
        <header className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
            <img
              src="/images/logo.jpg"
              alt="SofraOS"
              className="h-10 w-10 rounded-xl object-cover ring-1 ring-amber-500/30"
            />
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white">
                شاشة متابعة الطلبات — {restaurant.nameAr}
              </h1>
              <p className="text-xs text-zinc-400">تحديث لحظي تلقائي لأرقام الطلبات</p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-bold text-emerald-400">
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>مباشر</span>
          </div>
        </header>

        {/* Split Lobby Board */}
        <div className="grid gap-6 md:grid-cols-2 flex-1">
          {/* Preparing */}
          <div className="rounded-3xl border border-white/10 bg-[#111318] p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-white/10 pb-4 mb-5">
              <h2 className="text-xl font-black text-amber-400 flex items-center gap-2">
                <Clock className="h-5 w-5" />
                جاري التجهيز
              </h2>
              <span className="rounded-lg bg-amber-500/15 px-3 py-1 text-xs font-black text-amber-300">
                {preparing.length} طلب
              </span>
            </div>

            {preparing.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-zinc-500 text-sm">
                لا توجد طلبات قيد التجهيز حالياً
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {preparing.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-zinc-900 border border-amber-500/30 py-6 text-center text-3xl sm:text-4xl font-black text-amber-300"
                  >
                    #{o.orderNumber}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Ready for Pickup */}
          <div className="rounded-3xl border-2 border-emerald-500/50 bg-[#101916] p-6 flex flex-col">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-4 mb-5">
              <h2 className="text-xl font-black text-emerald-400 flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5" />
                جاهز للاستلام
              </h2>
              <span className="rounded-lg bg-emerald-500 px-3 py-1 text-xs font-black text-zinc-950">
                {ready.length} جاهز
              </span>
            </div>

            {ready.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-zinc-500 text-sm">
                سيظهر رقم طلبك هنا فور جاهزيته
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                {ready.map((o) => (
                  <div
                    key={o.id}
                    className="rounded-2xl bg-emerald-500 py-7 text-center text-4xl sm:text-5xl font-black text-zinc-950 shadow-xl shadow-emerald-500/20"
                  >
                    #{o.orderNumber}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Bottom Ticker */}
        <footer className="rounded-2xl border border-white/10 bg-[#111318] px-5 py-3 text-center text-xs font-semibold text-zinc-400">
          يرجى التوجه إلى كاونتر الاستلام فور ظهور رقم طلبك في خانة «جاهز للاستلام» • شكراً لاختياركم {restaurant.nameAr}
        </footer>
      </div>
    </div>
  );
}
