"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useSofra } from "@/lib/store";
import { Lock, ShieldCheck } from "lucide-react";

interface Props {
  screenKey: "pos" | "kds" | "queue";
  screenTitle: string;
  children: React.ReactNode;
}

function PinGateInner({ screenKey, screenTitle, children }: Props) {
  const searchParams = useSearchParams();
  const requiresPin = searchParams.get("access") === "pin";
  const { restaurant } = useSofra();
  const [unlocked, setUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [error, setError] = useState(false);

  if (!requiresPin || unlocked) {
    return <>{children}</>;
  }

  const expectedPin = restaurant.screenPins?.[screenKey] || "1122";

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput.trim() === expectedPin) {
      setUnlocked(true);
      setError(false);
    } else {
      setError(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-white flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#111318] p-6 sm:p-8 text-center space-y-5 shadow-2xl">
        <img
          src="/images/logo.jpg"
          alt="SofraOS"
          className="mx-auto h-14 w-14 rounded-2xl object-cover ring-1 ring-amber-500/40"
        />
        <div>
          <h1 className="text-lg font-black text-white">{screenTitle}</h1>
          <p className="text-xs text-zinc-400 mt-1">
            {restaurant.nameAr} — أدخل رمز الـ PIN لتشغيل الشاشة
          </p>
        </div>

        <form onSubmit={handleUnlock} className="space-y-3">
          <div className="relative">
            <Lock className="absolute right-3 top-3 h-4 w-4 text-zinc-500" />
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setError(false);
              }}
              placeholder="••••"
              className="w-full rounded-xl border border-white/15 bg-zinc-950 py-2.5 px-10 text-center text-xl font-mono font-black tracking-[0.4em] text-amber-400 focus:border-amber-500 focus:outline-none"
            />
          </div>
          {error && (
            <p className="text-xs font-bold text-rose-400">
              رمز الـ PIN غير صحيح (الرمز الافتراضي: {expectedPin})
            </p>
          )}
          <button
            type="submit"
            className="w-full rounded-xl bg-amber-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
          >
            فتح الشاشة الآن
          </button>
        </form>

        <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 pt-2 border-t border-white/10">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>مربوط تلقائياً بحساب {restaurant.nameAr}</span>
        </div>
      </div>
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
