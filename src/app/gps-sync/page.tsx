"use client";

import React, { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Navigation, CheckCircle2, AlertTriangle, Loader2 } from "lucide-react";

function GpsSyncInner() {
  const searchParams = useSearchParams();
  const pairId = searchParams.get("pair") || "";

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneInfo, setDoneInfo] = useState<{ lat: number; lng: number; accuracy: number } | null>(
    null
  );

  const handleSendPhoneGps = () => {
    if (!pairId) {
      setError("كود الربط غير موجود — امسح الـ QR من شاشة المدير مرة أخرى.");
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("المتصفح لا يدعم تحديد الموقع الجغرافي (GPS).");
      return;
    }
    setLoading(true);
    setError(null);

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const accuracy = Math.round(pos.coords.accuracy || 0);
        try {
          const res = await fetch("/api/gps-sync", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pairId, lat, lng, accuracy }),
          });
          if (!res.ok) throw new Error("Failed");
          setDoneInfo({ lat, lng, accuracy });
        } catch {
          setError("تعذر إرسال الإحداثيات للسيرفر — تأكد من الاتصال بالإنترنت أو الواي فاي.");
        } finally {
          setLoading(false);
        }
      },
      () => {
        setLoading(false);
        setError("برجاء السماح للمتصفح بالوصول للموقع (GPS) ثم المحاولة مرة أخرى.");
      },
      { enableHighAccuracy: true, timeout: 12000 }
    );
  };

  return (
    <div className="min-h-screen bg-[#07080B] text-zinc-100 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#141720] to-[#0A0B0F] p-6 text-center space-y-5 shadow-2xl">
        <img
          src="/images/logo.jpg"
          alt="SofraOS"
          className="mx-auto h-14 w-14 rounded-2xl object-cover ring-2 ring-amber-400/50"
        />
        <div>
          <h1 className="text-lg font-black text-white">تحديد موقع المطعم بالـ GPS</h1>
          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
            سيتم أخذ إحداثيات موبايلك الدقيقة وإرسالها فوراً إلى لوحة تحكم المدير على اللابتوب.
          </p>
        </div>

        {doneInfo ? (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-4 space-y-2 text-xs">
            <CheckCircle2 className="h-8 w-8 text-emerald-400 mx-auto" />
            <p className="font-black text-emerald-300 text-sm">
              تم إرسال إحداثيات المطعم للابتوب بنجاح!
            </p>
            <p className="font-mono text-zinc-300">
              {doneInfo.lat}, {doneInfo.lng} (±{doneInfo.accuracy}م)
            </p>
            <p className="text-[11px] text-zinc-400">تقدر تقفل الصفحة دي وترجع للابتوب دلوقتي.</p>
          </div>
        ) : (
          <button
            type="button"
            disabled={loading}
            onClick={handleSendPhoneGps}
            className="w-full flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3.5 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Navigation className="h-4 w-4" />
            )}
            <span>{loading ? "جاري قراءة الـ GPS..." : "تفعيل الـ GPS وإرسال الموقع"}</span>
          </button>
        )}

        {error && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-right text-xs font-bold text-rose-300">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
}

export default function GpsSyncPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#07080B] text-zinc-400 flex items-center justify-center text-sm">
          جاري التحميل...
        </div>
      }
    >
      <GpsSyncInner />
    </Suspense>
  );
}
