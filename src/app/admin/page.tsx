"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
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
  Camera,
  CalendarClock,
  Sparkles,
  Crown,
  Users,
  ShoppingBag,
} from "lucide-react";

interface AdminRestaurantRow {
  slug: string;
  nameAr: string;
  nameEn: string;
  city: string;
  plan: PlanTier;
  subscriptionMonths?: number;
  subscriptionEndsAt?: number | null;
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
  ownerAvatarUrl?: string;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
}

const PLAN_LABELS: Record<PlanTier, { label: string; color: string }> = {
  free: { label: "Starter", color: "text-zinc-200 border-white/20 bg-white/10" },
  growth: { label: "PRO", color: "text-emerald-300 border-emerald-400/40 bg-emerald-500/15" },
  business: { label: "ULTRA", color: "text-amber-300 border-amber-400/50 bg-amber-500/20" },
};

function getRemainingDays(endsAt?: number | null): number | null {
  if (!endsAt) return null;
  return Math.ceil((endsAt - Date.now()) / 86400000);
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
  const [settings, setSettings] = useState<AdminSettings | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Settings form
  const [editUser, setEditUser] = useState("");
  const [editPass, setEditPass] = useState("");
  const [editAvatar, setEditAvatar] = useState("");
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsLat, setGpsLat] = useState<number | undefined>(undefined);
  const [gpsLng, setGpsLng] = useState<number | undefined>(undefined);
  const [gpsRadius, setGpsRadius] = useState(150);
  const [savingSettings, setSavingSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3200);
  };

  const fetchDashboard = useCallback(
    async (u = username, p = password, silent = false) => {
      if (!silent) setLoading(true);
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
        setSettings(data.adminSettings || null);
        if (data.adminSettings && !silent) {
          setEditUser(data.adminSettings.username || "");
          setEditAvatar(data.adminSettings.ownerAvatarUrl || "");
          setGpsEnabled(Boolean(data.adminSettings.gpsLockEnabled));
          setGpsLat(data.adminSettings.recoveryLat);
          setGpsLng(data.adminSettings.recoveryLng);
          setGpsRadius(data.adminSettings.recoveryRadiusMeters || 150);
        }
        setAuthed(true);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [username, password]
  );

  // Restore session from sessionStorage
  useEffect(() => {
    const saved = sessionStorage.getItem("sofra_super_admin_creds");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.u && parsed.p) {
          setUsername(parsed.u);
          setPassword(parsed.p);
          fetchDashboard(parsed.u, parsed.p);
        }
      } catch {
        // ignore
      }
    }
  }, [fetchDashboard]);

  // Live background refresh every 15s while authenticated
  useEffect(() => {
    if (!authed || !username || !password) return;
    const timer = setInterval(() => {
      fetchDashboard(username, password, true);
    }, 15000);
    return () => clearInterval(timer);
  }, [authed, username, password, fetchDashboard]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "login", username: username.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "بيانات الدخول غير صحيحة");
        return;
      }
      sessionStorage.setItem(
        "sofra_super_admin_creds",
        JSON.stringify({ u: username.trim(), p: password })
      );
      await fetchDashboard(username.trim(), password);
    } finally {
      setLoading(false);
    }
  };

  const handleRecover = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecMsg(null);
    setLoading(true);
    const submitRecovery = async (lat?: number, lng?: number) => {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "recover",
          recoveryKey: recoveryKey.trim(),
          newUsername: recNewUser.trim() || undefined,
          newPassword: recNewPass || undefined,
          lat,
          lng,
        }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok || !data.ok) {
        setRecMsg(data.error || "فشل الاسترداد");
        return;
      }
      setRecMsg("✅ تم تحديث بيانات المطور بنجاح! سجل دخول الآن بالبيانات الجديدة.");
      setTimeout(() => setRecoverMode(false), 1800);
    };

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => submitRecovery(pos.coords.latitude, pos.coords.longitude),
        () => submitRecovery(),
        { enableHighAccuracy: true, timeout: 6000 }
      );
    } else {
      await submitRecovery();
    }
  };

  const handleUpdateRestaurant = async (
    slug: string,
    patch: { plan?: PlanTier; isOpen?: boolean; addMonths?: number }
  ) => {
    // Optimistic update
    setRestaurants((prev) =>
      prev.map((r) => {
        if (r.slug !== slug) return r;
        const baseEnds =
          r.subscriptionEndsAt && r.subscriptionEndsAt > Date.now() ? r.subscriptionEndsAt : Date.now();
        return {
          ...r,
          ...(patch.plan ? { plan: patch.plan } : {}),
          ...(typeof patch.isOpen === "boolean" ? { isOpen: patch.isOpen } : {}),
          ...(patch.addMonths
            ? {
                subscriptionEndsAt: baseEnds + patch.addMonths * 30 * 86400000,
                subscriptionMonths: (r.subscriptionMonths ?? 0) + patch.addMonths,
              }
            : {}),
        };
      })
    );

    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-admin-user": username,
        "x-admin-pass": password,
      },
      body: JSON.stringify({ slug, ...patch }),
    });
    if (res.ok) {
      showToast(
        patch.addMonths
          ? `تم تمديد الاشتراك +${patch.addMonths} شهر لحظياً ✓`
          : patch.plan
            ? `تم تغيير الباقة إلى ${PLAN_LABELS[patch.plan].label} لحظياً ✓`
            : "تم تحديث حالة المطعم لحظياً ✓"
      );
      await fetchDashboard(username, password, true);
    } else {
      showToast("حدث خطأ أثناء التحديث");
    }
  };

  const handleDeleteRestaurant = async (slug: string, name: string) => {
    if (!window.confirm(`هل أنت متأكد من حذف مطعم "${name}" (${slug}) نهائياً من قاعدة البيانات؟`)) {
      return;
    }
    const res = await fetch(`/api/admin?slug=${encodeURIComponent(slug)}`, {
      method: "DELETE",
      headers: { "x-admin-user": username, "x-admin-pass": password },
    });
    if (res.ok) {
      showToast("تم حذف المطعم بنجاح");
      await fetchDashboard(username, password, true);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const size = 256;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
        setEditAvatar(dataUrl);
        showToast("تم تجهيز صورتك — اضغط حفظ الإعدادات لتثبيتها ✓");
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-user": username,
          "x-admin-pass": password,
        },
        body: JSON.stringify({
          action: "update-creds",
          newUsername: editUser.trim() || username,
          newPassword: editPass || password,
          ownerAvatarUrl: editAvatar,
          gpsLockEnabled: gpsEnabled,
          recoveryLat: gpsLat,
          recoveryLng: gpsLng,
          recoveryRadiusMeters: gpsRadius,
        }),
      });
      if (res.ok) {
        const nextU = editUser.trim() || username;
        const nextP = editPass || password;
        setUsername(nextU);
        setPassword(nextP);
        setEditPass("");
        sessionStorage.setItem("sofra_super_admin_creds", JSON.stringify({ u: nextU, p: nextP }));
        showToast("تم حفظ بيانات المطور والصورة وحماية GPS بنجاح ✓");
        await fetchDashboard(nextU, nextP, true);
      }
    } finally {
      setSavingSettings(false);
    }
  };

  const captureCurrentGps = () => {
    if (!navigator.geolocation) {
      showToast("المتصفح لا يدعم GPS");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(Number(pos.coords.latitude.toFixed(6)));
        setGpsLng(Number(pos.coords.longitude.toFixed(6)));
        showToast("تم التقاط إحداثيات موقعك الحالي ✓");
      },
      () => showToast("تعذر قراءة الموقع — فعّل إذن GPS"),
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleLogout = () => {
    sessionStorage.removeItem("sofra_super_admin_creds");
    setAuthed(false);
    setPassword("");
  };

  const totalGmv = restaurants.reduce((s, r) => s + r.gmv, 0);
  const totalOrders = restaurants.reduce((s, r) => s + r.ordersCount, 0);
  const expiringSoonCount = restaurants.filter((r) => {
    const rem = getRemainingDays(r.subscriptionEndsAt);
    return rem !== null && rem <= 5;
  }).length;

  // LOGIN / RECOVERY SCREEN
  if (!authed) {
    return (
      <div className="min-h-screen bg-[#06080E] text-zinc-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-80 rounded-full bg-amber-500/15 blur-[110px]" />
          <div className="absolute bottom-0 right-10 h-72 w-72 rounded-full bg-emerald-500/10 blur-[120px]" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4 }}
          className="relative w-full max-w-md rounded-[30px] border border-white/15 border-t-white/25 bg-[#0C101A]/85 backdrop-blur-2xl p-6 sm:p-8 shadow-[0_32px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.18)] space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="relative">
                <span className="absolute -inset-1.5 rounded-2xl bg-gradient-to-tr from-amber-500/45 to-emerald-400/35 blur-md animate-pulse" />
                <div className="relative h-12 w-12 rounded-2xl border border-amber-400/50 bg-zinc-950 p-0.5 overflow-hidden">
                  <img src="/images/logo.jpg" alt="SofraOS" className="h-full w-full rounded-xl object-cover" />
                </div>
              </div>
              <div>
                <h1 className="text-lg font-black text-white">لوحة تحكم المطور</h1>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-agoka text-sm tracking-wide bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
                    Mena Emad
                  </span>
                  <span className="text-[11px] text-zinc-400 font-bold">• مالك المنصة</span>
                </div>
              </div>
            </div>
            <Link
              href="/"
              className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white transition"
            >
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {!recoverMode ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">اسم المستخدم (Username)</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="mena.admin"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-3 text-sm text-white outline-none focus:border-amber-400 transition"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">كلمة المرور (Password)</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-3 text-sm text-white outline-none focus:border-amber-400 transition"
                />
              </div>

              {authError && (
                <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400 py-3.5 text-sm font-black text-zinc-950 shadow-xl shadow-amber-500/25 hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                <Lock className="h-4 w-4" />
                <span>{loading ? "جاري التحقق..." : "دخول المطور الآمن"}</span>
              </button>

              <button
                type="button"
                onClick={() => setRecoverMode(true)}
                className="w-full text-center text-xs font-bold text-amber-400/90 hover:text-amber-300 py-1 transition"
              >
                نسيت اليوزر أو الباسورد؟ استرداد بمفتاح المالك / الـ GPS
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-3.5">
              <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-200 leading-relaxed">
                أدخل <strong>مفتاح الاسترداد السري</strong> الخاص بك، ولو مفعّل قفل الـ GPS لازم تكون داخل نطاق موقعك المعتمد.
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1">مفتاح الاسترداد السري</label>
                <input
                  type="password"
                  required
                  value={recoveryKey}
                  onChange={(e) => setRecoveryKey(e.target.value)}
                  placeholder="ADMIN_RECOVERY_KEY"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1">يوزر جديد (اختياري)</label>
                <input
                  type="text"
                  value={recNewUser}
                  onChange={(e) => setRecNewUser(e.target.value)}
                  placeholder="اتركه فارغاً للإبقاء على الحالي"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1">باسورد جديد</label>
                <input
                  type="password"
                  required
                  value={recNewPass}
                  onChange={(e) => setRecNewPass(e.target.value)}
                  placeholder="كلمة مرور جديدة قوية"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>

              {recMsg && (
                <div className="rounded-2xl border border-white/15 bg-white/5 p-3 text-xs font-bold text-amber-200">
                  {recMsg}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-2xl bg-amber-400 py-3 text-xs font-black text-zinc-950 hover:bg-amber-300 transition"
                >
                  {loading ? "جاري التحقق..." : "استرداد وتحديث"}
                </button>
                <button
                  type="button"
                  onClick={() => setRecoverMode(false)}
                  className="rounded-2xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-300"
                >
                  رجوع
                </button>
              </div>
            </form>
          )}
        </motion.div>
      </div>
    );
  }

  const avatarSrc = editAvatar || settings?.ownerAvatarUrl || "/images/logo.jpg";

  return (
    <div className="min-h-screen bg-[#06080E] text-zinc-100 pb-16 relative overflow-x-clip">
      {/* Ambient Background Glows */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 right-1/4 h-96 w-96 rounded-full bg-amber-500/[0.09] blur-[140px]" />
        <div className="absolute top-1/3 -left-24 h-80 w-80 rounded-full bg-emerald-500/[0.07] blur-[140px]" />
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-emerald-400/40 bg-emerald-950/95 backdrop-blur-xl px-5 py-2.5 text-xs font-black text-emerald-200 shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Hidden File Input for Owner Photo */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />

      {/* Floating 3D Glassmorphic Header */}
      <div className="sticky top-2.5 sm:top-3 z-40 mx-auto max-w-7xl px-3 sm:px-6">
        <header className="rounded-[24px] border border-white/15 border-t-white/25 bg-[#0B0E17]/80 backdrop-blur-2xl px-3.5 py-3 sm:px-5 sm:py-3.5 shadow-[0_24px_70px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.2)]">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <Link
                href="/"
                className="shrink-0 rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white transition"
                title="العودة للموقع"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>

              {/* Glowing Avatar with quick photo upload */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative group shrink-0"
                title="اضغط لتغيير صورتك الشخصية"
              >
                <span className="absolute -inset-1.5 rounded-2xl bg-gradient-to-tr from-amber-500/60 via-amber-300/40 to-emerald-400/50 blur-md opacity-80 group-hover:opacity-100 transition" />
                <div className="relative h-11 w-11 sm:h-12 sm:w-12 rounded-2xl border border-amber-400/60 bg-zinc-950 p-0.5 overflow-hidden shadow-lg">
                  <img src={avatarSrc} alt="Mena Emad" className="h-full w-full rounded-[14px] object-cover" />
                  <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <Camera className="h-4 w-4 text-amber-300" />
                  </span>
                </div>
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-sm sm:text-lg font-black text-white leading-tight">
                    لوحة تحكم المطور
                  </h1>
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                    مالك المنصة
                  </span>
                </div>
                <div className="flex items-center gap-2.5 flex-wrap mt-0.5">
                  <span className="font-agoka text-sm sm:text-base tracking-wide bg-gradient-to-r from-amber-200 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
                    Mena Emad
                  </span>
                  <span className="text-[11px] text-emerald-400 font-bold flex items-center gap-1.5">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                    </span>
                    متصل لحظياً
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => fetchDashboard(username, password)}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-amber-400" : ""}`} />
                <span>تحديث</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        </header>
      </div>

      <main className="relative mx-auto max-w-7xl px-3 sm:px-6 pt-5 space-y-6">
        {/* KPIs */}
        <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: "المطاعم المسجلة",
              value: restaurants.length,
              sub: "نشطة على المنصة",
              icon: Store,
              accent: "text-white",
              glow: "from-white/10 to-transparent",
            },
            {
              title: "إجمالي الطلبات",
              value: totalOrders,
              sub: "عبر كل المطاعم",
              icon: ShoppingBag,
              accent: "text-amber-400",
              glow: "from-amber-500/15 to-transparent",
            },
            {
              title: "إجمالي المبيعات (GMV)",
              value: `${totalGmv.toFixed(0)} ج.م`,
              sub: "قيمة الأوردرات الكلية",
              icon: TrendingUp,
              accent: "text-emerald-400",
              glow: "from-emerald-500/15 to-transparent",
            },
            {
              title: "اشتراكات تحتاج متابعة",
              value: expiringSoonCount,
              sub: expiringSoonCount > 0 ? "قريبة من الانتهاء (≤ 5 أيام)" : "كل الاشتراكات مستقرة",
              icon: CalendarClock,
              accent: expiringSoonCount > 0 ? "text-rose-400" : "text-emerald-300",
              glow: expiringSoonCount > 0 ? "from-rose-500/15 to-transparent" : "from-emerald-500/10 to-transparent",
            },
          ].map((kpi, idx) => {
            const Icon = kpi.icon;
            return (
              <motion.div
                key={kpi.title}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.05 }}
                className={`rounded-[22px] border border-white/10 border-t-white/20 bg-gradient-to-br ${kpi.glow} bg-[#0D111A]/85 backdrop-blur-xl p-4 sm:p-5 shadow-[0_14px_35px_rgba(0,0,0,0.45)]`}
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] sm:text-xs font-bold text-zinc-400">{kpi.title}</p>
                  <Icon className={`h-4 w-4 ${kpi.accent}`} />
                </div>
                <p className={`text-xl sm:text-3xl font-black mt-2 tabular-nums ${kpi.accent}`}>{kpi.value}</p>
                <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-1">{kpi.sub}</p>
              </motion.div>
            );
          })}
        </div>

        {/* System Health */}
        <section className="rounded-[26px] border border-white/10 border-t-white/20 bg-[#0D111A]/85 backdrop-blur-xl p-4 sm:p-6 shadow-[0_18px_45px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
              <Sparkles className="h-4 w-4 text-emerald-400" />
              <span>حالة الأنظمة والخدمات المربوطة لحظياً</span>
            </h2>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              مراقبة حية
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              {
                name: "قاعدة بيانات Supabase",
                ok: health?.supabase,
                desc: health?.supabase ? "متصل وشغال لحظياً (Realtime)" : "غير مفعلة",
              },
              {
                name: "محرك Gemini AI",
                ok: health?.gemini,
                desc: health?.gemini ? "GEMINI_API_KEY مفعل وجاهز" : "أضف GEMINI_API_KEY في Vercel",
              },
              {
                name: "Firebase SMS OTP",
                ok: health?.firebaseOtp,
                desc: health?.firebaseOtp
                  ? "مفعل (رسائل SMS حقيقية)"
                  : "وضع التجربة جاهز — أضف مفاتيح Firebase لتفعيل الـ SMS الحقيقي",
              },
              {
                name: "مفتاح الاسترداد السري",
                ok: health?.customRecoveryKeySet,
                desc: health?.customRecoveryKeySet ? "مخصص ومؤمن في Vercel" : "الافتراضي نشط",
              },
            ].map((item) => (
              <div
                key={item.name}
                className={`rounded-2xl border p-3.5 flex items-start gap-3 transition ${
                  item.ok
                    ? "border-emerald-500/30 bg-emerald-500/[0.07]"
                    : "border-amber-500/30 bg-amber-500/[0.07]"
                }`}
              >
                {item.ok ? (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="text-xs font-black text-white">{item.name}</p>
                  <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Restaurants & Subscriptions */}
        <section className="rounded-[26px] border border-white/10 border-t-white/20 bg-[#0D111A]/85 backdrop-blur-xl p-4 sm:p-6 space-y-4 shadow-[0_18px_45px_rgba(0,0,0,0.45)]">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                <Crown className="h-4 w-4 text-amber-400" />
                <span>إدارة المطاعم والاشتراكات ({restaurants.length})</span>
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                غيّر باقة أي مطعم أو مدّ اشتراكه — التعديل بيسمّع لحظياً في لوحة تحكم المطعم فوراً
              </p>
            </div>
          </div>

          {restaurants.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
              لا توجد مطاعم مسجلة بعد في Supabase.
            </div>
          ) : (
            <div className="space-y-3.5">
              {restaurants.map((r) => {
                const remDays = getRemainingDays(r.subscriptionEndsAt);
                const planMeta = PLAN_LABELS[r.plan] || PLAN_LABELS.free;
                return (
                  <div
                    key={r.slug}
                    className="rounded-2xl border border-white/10 bg-black/45 p-4 sm:p-5 space-y-4 hover:border-white/20 transition"
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-black text-white">{r.nameAr}</h3>
                          <span className="rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-amber-300">
                            /{r.slug}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${planMeta.color}`}
                          >
                            {planMeta.label}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                              r.isOpen
                                ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                            }`}
                          >
                            {r.isOpen ? "مفتوح" : "متوقف"}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 flex-wrap text-xs text-zinc-400">
                          <span>{r.city}</span>
                          <span>•</span>
                          <span>{r.itemsCount} صنف</span>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {r.staffCount} موظف
                          </span>
                          <span>•</span>
                          <span className="text-emerald-300 font-bold">
                            {r.ordersCount} أوردر ({r.gmv.toFixed(0)} ج.م)
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {/* Plan Switcher */}
                        <div className="flex rounded-xl border border-white/10 bg-zinc-950 p-1">
                          {(["free", "growth", "business"] as PlanTier[]).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => handleUpdateRestaurant(r.slug, { plan: p })}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-black transition ${
                                r.plan === p
                                  ? "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 shadow"
                                  : "text-zinc-400 hover:text-white"
                              }`}
                            >
                              {PLAN_LABELS[p].label}
                            </button>
                          ))}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleUpdateRestaurant(r.slug, { isOpen: !r.isOpen })}
                          className={`rounded-xl px-3.5 py-2 text-xs font-bold border transition ${
                            r.isOpen
                              ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                          }`}
                        >
                          {r.isOpen ? "إيقاف مؤقت" : "تفعيل المطعم"}
                        </button>

                        <Link
                          href={`/m/${r.slug}`}
                          target="_blank"
                          className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
                          title="فتح المنيو"
                        >
                          <ExternalLink className="h-4 w-4" />
                        </Link>

                        <button
                          type="button"
                          onClick={() => handleDeleteRestaurant(r.slug, r.nameAr)}
                          className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-2 text-rose-400 hover:bg-rose-500/25 transition"
                          title="حذف المطعم نهائياً"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    {/* Subscription Duration Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-white/10">
                      <div className="flex items-center gap-2 flex-wrap text-xs">
                        <CalendarClock className="h-4 w-4 text-amber-400 shrink-0" />
                        <span className="text-zinc-400 font-bold">مدة الاشتراك:</span>
                        {remDays === null ? (
                          <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-[11px] font-bold text-zinc-300">
                            مفتوح / بدون تاريخ انتهاء
                          </span>
                        ) : remDays <= 0 ? (
                          <span className="rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-black text-rose-300">
                            منتهي الصلاحية!
                          </span>
                        ) : remDays <= 5 ? (
                          <span className="rounded-full bg-amber-500/20 border border-amber-500/40 px-2.5 py-0.5 text-[11px] font-black text-amber-300">
                            قرب يخلص • باقي {remDays} يوم
                          </span>
                        ) : (
                          <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
                            نشط • باقي {remDays} يوم
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] text-zinc-500 ml-1">تمديد:</span>
                        {[
                          { label: "+1 شهر", months: 1 },
                          { label: "+3 شهور", months: 3 },
                          { label: "+6 شهور", months: 6 },
                          { label: "+سنة", months: 12 },
                        ].map((opt) => (
                          <button
                            key={opt.months}
                            type="button"
                            onClick={() => handleUpdateRestaurant(r.slug, { addMonths: opt.months })}
                            className="rounded-xl border border-amber-400/25 bg-amber-500/10 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-400 hover:text-zinc-950 transition"
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Founder Profile, Photo & Security Settings */}
        <section className="rounded-[26px] border border-amber-500/25 border-t-amber-300/35 bg-[#0D111A]/85 backdrop-blur-xl p-4 sm:p-6 space-y-5 shadow-[0_18px_45px_rgba(0,0,0,0.45)]">
          <div>
            <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-amber-300">
              <ShieldCheck className="h-4 w-4" />
              <span>هوية المالك + تغيير اليوزر والباسورد + حماية الـ GPS</span>
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              ارفع صورتك الشخصية لتظهر مكان اللوجو في لوحة المطور، وعدّل بيانات دخولك أو فعّل قفل الاسترداد بالموقع الجغرافي.
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4">
            {/* Avatar Uploader Row */}
            <div className="rounded-2xl border border-white/10 bg-black/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <span className="absolute -inset-1 rounded-2xl bg-amber-500/30 blur-md" />
                  <img
                    src={avatarSrc}
                    alt="Owner Avatar"
                    className="relative h-14 w-14 rounded-2xl border border-amber-400/50 object-cover bg-zinc-950"
                  />
                </div>
                <div>
                  <p className="text-xs font-black text-white">صورة المالك (Mena Emad)</p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    تظهر مع إضاءة خلفية داخل الهيدر الزجاجي للوحة المطور
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                >
                  <Camera className="h-3.5 w-3.5" />
                  <span>رفع صورة جديدة</span>
                </button>
                {editAvatar && (
                  <button
                    type="button"
                    onClick={() => setEditAvatar("")}
                    className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-400 hover:text-white transition"
                  >
                    استعادة اللوجو
                  </button>
                )}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">اسم المستخدم الجديد</label>
                <input
                  type="text"
                  value={editUser}
                  onChange={(e) => setEditUser(e.target.value)}
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                  كلمة المرور الجديدة (اتركها فارغة لعدم التغيير)
                </label>
                <input
                  type="password"
                  value={editPass}
                  onChange={(e) => setEditPass(e.target.value)}
                  placeholder="••••••••"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <p className="text-xs font-black text-white flex items-center gap-2">
                    <KeyRound className="h-4 w-4 text-emerald-400" />
                    <span>قفل الاسترداد بالموقع الجغرافي (GPS Lock)</span>
                  </p>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    لو مفعّل، لن يتمكن أحد من استرداد الحساب حتى بمفتاح الاسترداد إلا وهو داخل نطاق موقعك الجغرافي.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setGpsEnabled((v) => !v)}
                  className={`rounded-xl px-4 py-2 text-xs font-black transition ${
                    gpsEnabled
                      ? "bg-emerald-500 text-zinc-950 shadow-lg shadow-emerald-500/20"
                      : "bg-white/5 border border-white/10 text-zinc-400"
                  }`}
                >
                  {gpsEnabled ? "مفعّل ✓" : "معطّل"}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={captureCurrentGps}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
                >
                  <Navigation className="h-3.5 w-3.5" />
                  <span>التقاط إحداثيات موقعي الآن</span>
                </button>
                {gpsLat && gpsLng && (
                  <span className="text-[11px] font-mono text-emerald-300">
                    {gpsLat}, {gpsLng} (نطاق {gpsRadius}م)
                  </span>
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={savingSettings}
              className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 px-6 py-3 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition"
            >
              <Check className="h-4 w-4" />
              <span>{savingSettings ? "جاري الحفظ..." : "حفظ إعدادات المطور والصورة"}</span>
            </button>
          </form>
        </section>
      </main>
    </div>
  );
}
