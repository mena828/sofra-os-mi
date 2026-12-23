"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PlanTier } from "@/lib/types";
import {
  ShieldCheck,
  Lock,
  KeyRound,
  RefreshCw,
  ExternalLink,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Store,
  TrendingUp,
  Navigation,
  ArrowRight,
  LogOut,
  Check,
} from "lucide-react";

interface AdminRestaurantRow {
  slug: string;
  nameAr: string;
  nameEn: string;
  city: string;
  plan: PlanTier;
  isOpen: boolean;
  ordersCount: number;
  gmv: number;
  itemsCount: number;
  staffCount: number;
  updatedAt: string;
}

interface AdminHealth {
  supabase: boolean;
  gemini: boolean;
  firebaseOtp: boolean;
  customRecoveryKeySet: boolean;
}

interface AdminSettings {
  username: string;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
}

export default function SuperAdminPage() {
  const [authed, setAuthed] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Recovery mode
  const [recoverMode, setRecoverMode] = useState(false);
  const [recoveryKey, setRecoveryKey] = useState("");
  const [recNewUser, setRecNewUser] = useState("");
  const [recNewPass, setRecNewPass] = useState("");
  const [recMsg, setRecMsg] = useState<string | null>(null);

  // Dashboard data
  const [restaurants, setRestaurants] = useState<AdminRestaurantRow[]>([]);
  const [health, setHealth] = useState<AdminHealth | null>(null);
  const [adminSettings, setAdminSettings] = useState<AdminSettings | null>(null);

  // Security update form
  const [newAdminUser, setNewAdminUser] = useState("");
  const [newAdminPass, setNewAdminPass] = useState("");
  const [gpsLockEnabled, setGpsLockEnabled] = useState(false);
  const [recoveryLat, setRecoveryLat] = useState<number | undefined>(undefined);
  const [recoveryLng, setRecoveryLng] = useState<number | undefined>(undefined);
  const [secSavedMsg, setSecSavedMsg] = useState<string | null>(null);

  const loadData = useCallback(async (u: string, p: string) => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin", {
        headers: { "x-admin-user": u, "x-admin-pass": p },
        cache: "no-store",
      });
      if (!res.ok) {
        setAuthed(false);
        return;
      }
      const data = await res.json();
      setRestaurants(data.restaurants || []);
      setHealth(data.health || null);
      if (data.adminSettings) {
        setAdminSettings(data.adminSettings);
        setNewAdminUser(data.adminSettings.username);
        setGpsLockEnabled(Boolean(data.adminSettings.gpsLockEnabled));
        setRecoveryLat(data.adminSettings.recoveryLat);
        setRecoveryLng(data.adminSettings.recoveryLng);
      }
      setAuthed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("sofra_super_admin");
      if (saved) {
        const parsed = JSON.parse(saved) as { u: string; p: string };
        if (parsed.u && parsed.p) {
          setUsername(parsed.u);
          setPassword(parsed.p);
          loadData(parsed.u, parsed.p);
        }
      }
    } catch {
      // ignore
    }
  }, [loadData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", username: username.trim(), password: password.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "بيانات الدخول غير صحيحة");
        return;
      }
      sessionStorage.setItem(
        "sofra_super_admin",
        JSON.stringify({ u: username.trim(), p: password.trim() })
      );
      await loadData(username.trim(), password.trim());
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setRecMsg(null);
    setLoading(true);

    const submitWithCoords = async (lat?: number, lng?: number) => {
      try {
        const res = await fetch("/api/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "recover",
            recoveryKey: recoveryKey.trim(),
            newUsername: recNewUser.trim(),
            newPassword: recNewPass.trim(),
            lat,
            lng,
          }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          setAuthError(data.error || "فشل الاسترداد");
          setLoading(false);
          return;
        }
        setUsername(data.username);
        setPassword(recNewPass.trim());
        sessionStorage.setItem(
          "sofra_super_admin",
          JSON.stringify({ u: data.username, p: recNewPass.trim() })
        );
        setRecoverMode(false);
        setRecMsg("✓ تم تحديث اليوزر والباسورد بنجاح!");
        await loadData(data.username, recNewPass.trim());
      } catch {
        setAuthError("حدث خطأ أثناء الاتصال بالسيرفر");
        setLoading(false);
      }
    };

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => submitWithCoords(pos.coords.latitude, pos.coords.longitude),
        () => submitWithCoords(undefined, undefined),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      await submitWithCoords(undefined, undefined);
    }
  };

  const handleUpdateCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecSavedMsg(null);
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-user": username,
        "x-admin-pass": password,
      },
      body: JSON.stringify({
        action: "update-creds",
        newUsername: newAdminUser.trim() || username,
        newPassword: newAdminPass.trim() || password,
        gpsLockEnabled,
        recoveryLat,
        recoveryLng,
      }),
    });
    if (res.ok) {
      const nextU = newAdminUser.trim() || username;
      const nextP = newAdminPass.trim() || password;
      setUsername(nextU);
      setPassword(nextP);
      setNewAdminPass("");
      sessionStorage.setItem("sofra_super_admin", JSON.stringify({ u: nextU, p: nextP }));
      setSecSavedMsg("✓ تم حفظ بيانات المالك وإعدادات الأمان في Supabase بنجاح");
    }
  };

  const handleUpdateRestaurant = async (slug: string, patch: { plan?: PlanTier; isOpen?: boolean }) => {
    await fetch("/api/admin", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-admin-user": username,
        "x-admin-pass": password,
      },
      body: JSON.stringify({ slug, ...patch }),
    });
    await loadData(username, password);
  };

  const handleDeleteRestaurant = async (slug: string) => {
    if (!window.confirm(`متأكد من حذف مطعم "${slug}" نهائياً من قاعدة البيانات؟`)) return;
    await fetch(`/api/admin?slug=${encodeURIComponent(slug)}`, {
      method: "DELETE",
      headers: { "x-admin-user": username, "x-admin-pass": password },
    });
    await loadData(username, password);
  };

  const detectOfficeGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setRecoveryLat(Number(pos.coords.latitude.toFixed(6)));
        setRecoveryLng(Number(pos.coords.longitude.toFixed(6)));
        setSecSavedMsg("✓ تم التقاط إحداثيات موقعك — اضغط حفظ الإعدادات لتأكيدها");
      },
      () => setSecSavedMsg("تعذر الوصول للـ GPS — فعّل إذن الموقع أولاً"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#07080B] text-zinc-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#141720] to-[#0A0B0F] p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <img
                src="/images/logo.jpg"
                alt="SofraOS"
                className="h-12 w-12 rounded-2xl object-cover ring-2 ring-amber-400/50"
              />
              <div>
                <h1 className="text-lg font-black text-white">لوحة مالك المنصة (Super Admin)</h1>
                <p className="text-[11px] text-zinc-400">تحكم كامل في كل مطاعم واشتراكات SofraOS</p>
              </div>
            </div>
            <Link href="/" className="rounded-xl bg-white/5 p-2 text-zinc-400 hover:text-white">
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {!recoverMode ? (
            <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-bold">اسم المستخدم (Username)</label>
                <input
                  type="text"
                  dir="ltr"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="mena.admin"
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-zinc-400 mb-1 font-bold">كلمة المرور (Password)</label>
                <input
                  type="password"
                  dir="ltr"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-sm text-amber-400 focus:border-amber-500 focus:outline-none"
                />
              </div>

              {authError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-rose-300 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
              >
                {loading ? "جاري التحقق..." : "دخول لوحة المطور"}
              </button>

              <button
                type="button"
                onClick={() => {
                  setRecoverMode(true);
                  setAuthError(null);
                }}
                className="w-full text-center text-[11px] font-bold text-amber-300 hover:underline pt-1"
              >
                نسيت اليوزر أو الباسورد؟ (استرداد بمفتاح الأمان / GPS)
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-3 text-xs">
              <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-[11px] text-sky-200 leading-relaxed">
                أدخل <strong>مفتاح الاسترداد السري (ADMIN_RECOVERY_KEY)</strong> لتعيين يوزر وباسورد جداد فوراً.
              </div>
              <input
                type="password"
                dir="ltr"
                required
                value={recoveryKey}
                onChange={(e) => setRecoveryKey(e.target.value)}
                placeholder="مفتاح الاسترداد السري (ADMIN_RECOVERY_KEY)"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-amber-400 font-mono"
              />
              <input
                type="text"
                dir="ltr"
                required
                value={recNewUser}
                onChange={(e) => setRecNewUser(e.target.value)}
                placeholder="اسم المستخدم الجديد"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-white"
              />
              <input
                type="password"
                dir="ltr"
                required
                value={recNewPass}
                onChange={(e) => setRecNewPass(e.target.value)}
                placeholder="كلمة المرور الجديدة"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-white"
              />

              {authError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-rose-300 font-bold">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>{authError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black text-zinc-950"
              >
                {loading ? "جاري الاسترداد..." : "تحديث البيانات والدخول"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setRecoverMode(false);
                  setAuthError(null);
                }}
                className="w-full text-center text-[11px] text-zinc-400 hover:text-white"
              >
                العودة لتسجيل الدخول
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  const paidPro = restaurants.filter((r) => r.plan === "growth").length;
  const paidUltra = restaurants.filter((r) => r.plan === "business").length;
  const mrr = paidPro * 499 + paidUltra * 1199;
  const totalOrders = restaurants.reduce((s, r) => s + r.ordersCount, 0);
  const totalGmv = restaurants.reduce((s, r) => s + r.gmv, 0);

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#07080B] text-zinc-100 pb-12">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0B0D13]/90 backdrop-blur-2xl px-4 py-3">
        <div className="mx-auto max-w-7xl flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link href="/" className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white">
              <ArrowRight className="h-4 w-4" />
            </Link>
            <img src="/images/logo.jpg" alt="SofraOS" className="h-10 w-10 rounded-xl object-cover ring-1 ring-amber-400/50" />
            <div>
              <h1 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                <span>لوحة تحكم المطور ومالك المنصة</span>
                <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[10px] font-mono text-amber-300">
                  SUPER ADMIN
                </span>
              </h1>
              <p className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                متصل بقاعدة بيانات Supabase المركزية
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadData(username, password)}
              className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              <span>تحديث</span>
            </button>
            <button
              type="button"
              onClick={() => {
                sessionStorage.removeItem("sofra_super_admin");
                setAuthed(false);
                setPassword("");
              }}
              className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>خروج</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl p-4 sm:p-6 space-y-6">
        {recMsg && (
          <div className="rounded-2xl border border-emerald-500/40 bg-emerald-500/15 p-3 text-xs font-bold text-emerald-300">
            {recMsg}
          </div>
        )}

        {/* Platform KPIs */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5">
            <p className="text-xs text-zinc-400">إجمالي المطاعم على المنصة</p>
            <p className="text-3xl font-black text-white mt-1 tabular-nums">{restaurants.length}</p>
            <p className="text-[11px] text-amber-400 mt-1">
              {paidPro} PRO • {paidUltra} ULTRA
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5">
            <p className="text-xs text-zinc-400">دخل الاشتراكات الشهري (MRR)</p>
            <p className="text-3xl font-black text-emerald-400 mt-1 tabular-nums">
              {mrr.toLocaleString()} ج.م
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">صافي بدون عمولات</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5">
            <p className="text-xs text-zinc-400">إجمالي الطلبات المسجلة</p>
            <p className="text-3xl font-black text-amber-400 mt-1 tabular-nums">{totalOrders}</p>
            <p className="text-[11px] text-zinc-500 mt-1">عبر كل المطاعم</p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5">
            <p className="text-xs text-zinc-400">إجمالي مبيعات المطاعم (GMV)</p>
            <p className="text-3xl font-black text-sky-400 mt-1 tabular-nums">
              {totalGmv.toLocaleString()} ج.م
            </p>
            <p className="text-[11px] text-zinc-500 mt-1">0% عمولة من المنصة</p>
          </div>
        </div>

        {/* System Integrations Health */}
        {health && (
          <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
            <h2 className="text-sm font-black text-white flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-emerald-400" />
              حالة الأنظمة والخدمات المربوطة
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              {[
                { label: "قاعدة بيانات Supabase", ok: health.supabase, note: health.supabase ? "متصل وشغال" : "غير مربوط" },
                { label: "محرك Gemini AI", ok: health.gemini, note: health.gemini ? "GEMINI_API_KEY مفعل" : "مفتاح غير مضاف" },
                { label: "Firebase SMS OTP", ok: health.firebaseOtp, note: health.firebaseOtp ? "مفعل (SMS حقيقي)" : "وضع المحاكاة (أضف Config)" },
                { label: "مفتاح الاسترداد السري", ok: health.customRecoveryKeySet, note: health.customRecoveryKeySet ? "مخصص في Vercel" : "الافتراضي (يفضل تغييره في Vercel)" },
              ].map((h) => (
                <div
                  key={h.label}
                  className={`rounded-xl border p-3 flex items-center justify-between gap-2 ${
                    h.ok
                      ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                  }`}
                >
                  <div>
                    <p className="font-bold">{h.label}</p>
                    <p className="text-[10px] opacity-80 mt-0.5">{h.note}</p>
                  </div>
                  {h.ok ? <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" /> : <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* All Restaurants Management */}
        <div className="rounded-3xl border border-white/10 bg-[#0E1117] p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-base font-black text-white flex items-center gap-2">
                <Store className="h-4 w-4 text-amber-400" />
                إدارة المطاعم والاشتراكات ({restaurants.length})
              </h2>
              <p className="text-[11px] text-zinc-400">
                غيّر باقة أي مطعم، أوقفه أو شغّله، أو افتح المنيو الخاص بيه فوراً
              </p>
            </div>
          </div>

          {restaurants.length === 0 ? (
            <p className="text-xs text-zinc-500 py-8 text-center">
              لا توجد مطاعم مسجلة في Supabase بعد.
            </p>
          ) : (
            <div className="space-y-3">
              {restaurants.map((r) => (
                <div
                  key={r.slug}
                  className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-white">{r.nameAr}</span>
                      <span className="font-mono text-[11px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-md">
                        /{r.slug}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          r.isOpen ? "bg-emerald-500/20 text-emerald-300" : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {r.isOpen ? "مفتوح" : "مغلق"}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {r.city} • {r.itemsCount} صنف • {r.staffCount} موظف • {r.ordersCount} أوردر ({r.gmv.toFixed(0)} ج.م)
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex rounded-xl bg-zinc-950 p-1 border border-white/10 text-[11px] font-bold">
                      {(
                        [
                          { id: "free", label: "Starter" },
                          { id: "growth", label: "PRO" },
                          { id: "business", label: "ULTRA" },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleUpdateRestaurant(r.slug, { plan: p.id })}
                          className={`rounded-lg px-2.5 py-1 transition ${
                            r.plan === p.id
                              ? "bg-amber-500 text-zinc-950 font-black"
                              : "text-zinc-400 hover:text-white"
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleUpdateRestaurant(r.slug, { isOpen: !r.isOpen })}
                      className={`rounded-xl px-3 py-1.5 font-bold border transition ${
                        r.isOpen
                          ? "border-rose-500/35 bg-rose-500/10 text-rose-300"
                          : "border-emerald-500/35 bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {r.isOpen ? "إيقاف مؤقت" : "تفعيل"}
                    </button>

                    <Link
                      href={`/m/${r.slug}`}
                      target="_blank"
                      className="rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white"
                      title="فتح المنيو"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </Link>

                    <button
                      type="button"
                      onClick={() => handleDeleteRestaurant(r.slug)}
                      className="rounded-xl bg-white/5 p-2 text-zinc-500 hover:text-rose-400"
                      title="حذف المطعم"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Founder Account & GPS Recovery Security Settings */}
        <form
          onSubmit={handleUpdateCreds}
          className="rounded-3xl border border-amber-500/25 bg-[#0E1117] p-5 space-y-4 text-xs"
        >
          <div>
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-400" />
              تغيير اليوزر والباسورد + حماية الاسترداد بالـ GPS
            </h2>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              غيّر بيانات دخولك كمطور في أي وقت، واختيارياً اربط استرداد الحساب بموقعك الجغرافي للأمان الأقصى.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">اسم المستخدم الجديد</label>
              <input
                type="text"
                dir="ltr"
                value={newAdminUser}
                onChange={(e) => setNewAdminUser(e.target.value)}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white font-mono"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">
                كلمة المرور الجديدة (اتركها فارغة لعدم التغيير)
              </label>
              <input
                type="password"
                dir="ltr"
                value={newAdminPass}
                onChange={(e) => setNewAdminPass(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-amber-400 font-mono"
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-400" />
                <span className="font-bold text-white">قفل الاسترداد بالموقع الجغرافي (GPS Lock)</span>
              </div>
              <button
                type="button"
                onClick={() => setGpsLockEnabled(!gpsLockEnabled)}
                className={`rounded-full px-3 py-1 font-bold transition ${
                  gpsLockEnabled
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-zinc-800 text-zinc-400 border border-white/10"
                }`}
              >
                {gpsLockEnabled ? "مفعل ✓" : "معطل"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={detectOfficeGps}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500/15 border border-sky-500/35 px-3 py-2 font-bold text-sky-300"
              >
                <Navigation className="h-3.5 w-3.5" />
                التقاط موقعي الحالي كموقع أمان المالك
              </button>
              {recoveryLat && recoveryLng && (
                <span dir="ltr" className="font-mono text-[11px] text-zinc-300">
                  {recoveryLat}, {recoveryLng} (نطاق {adminSettings?.recoveryRadiusMeters || 150}م)
                </span>
              )}
            </div>
          </div>

          {secSavedMsg && <p className="text-emerald-400 font-bold">{secSavedMsg}</p>}

          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-2.5 font-black text-zinc-950 hover:brightness-110 transition"
          >
            <Check className="h-4 w-4" />
            حفظ بيانات المالك والأمان
          </button>
        </form>
      </main>
    </div>
  );
}
