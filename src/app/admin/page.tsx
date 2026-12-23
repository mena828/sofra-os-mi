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
  ShoppingBag,
  LayoutDashboard,
  Search,
  Ban,
  PlayCircle,
  Minus,
  Plus,
  Bot,
  Send,
  Mail,
  ShieldAlert,
  X,
} from "lucide-react";

type AdminTab = "overview" | "restaurants" | "subscriptions" | "ai" | "settings";

interface AdminRestaurantRow {
  slug: string;
  nameAr: string;
  nameEn: string;
  city: string;
  plan: PlanTier;
  subscriptionMonths?: number;
  subscriptionEndsAt?: number | null;
  isSuspended?: boolean;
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
  emailAlertsConfigured?: boolean;
}

interface SecurityLogEntry {
  id: string;
  type: "login" | "failed_login" | "failed_pin";
  message: string;
  createdAt: number;
}

interface AdminSettings {
  username: string;
  ownerAvatarUrl?: string;
  gpsLockEnabled: boolean;
  recoveryLat?: number;
  recoveryLng?: number;
  recoveryRadiusMeters: number;
  alertEmail?: string;
  notifyOnLogin?: boolean;
  hasCustomPin?: boolean;
  securityLogs?: SecurityLogEntry[];
}

const PLAN_LABELS: Record<PlanTier, { label: string; color: string }> = {
  free: { label: "Starter", color: "text-zinc-200 border-white/20 bg-white/10" },
  growth: { label: "PRO", color: "text-emerald-300 border-emerald-400/40 bg-emerald-500/15" },
  business: { label: "ULTRA", color: "text-amber-300 border-amber-400/50 bg-amber-500/20" },
};

function getRemainingDays(endsAt?: number | null): number | null {
  if (!endsAt) return null;
  return Math.max(0, Math.ceil((endsAt - Date.now()) / 86400000));
}

function playFounderOrbSound() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    // Sleek crystal 3-note futuristic chime
    [659.25, 880, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + idx * 0.065);
      gain.gain.setValueAtTime(0.001, now + idx * 0.065);
      gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.065 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.065 + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.065);
      osc.stop(now + idx * 0.065 + 0.3);
    });
  } catch {
    // ignore audio restriction
  }
}

export default function SuperAdminPage() {
  const [authed, setAuthed] = useState(false);
  const [activeTab, setActiveTab] = useState<AdminTab>("overview");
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
  const [searchQuery, setSearchQuery] = useState("");
  const [customDaysInput, setCustomDaysInput] = useState<Record<string, string>>({});

  // Settings PIN Gate (default 1024, max 3 tries -> 30s cooldown)
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinLockUntil, setPinLockUntil] = useState<number>(0);
  const [pinCountdown, setPinCountdown] = useState(0);

  // Private Founder AI Chat
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMessages, setAiMessages] = useState<Array<{ role: "user" | "assistant"; text: string }>>([
    {
      role: "assistant",
      text: "أهلاً يا مينا! أنا مستشارك الخاص في سُفرة AI — قاري كل المطاعم والاشتراكات والمبيعات دلوقتي، والمحادثة دي سرية 100% بيننا جوه لوحة المطور. تحب نسأل في إيه النهاردة؟",
    },
  ]);
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);

  // Settings form
  const [editUser, setEditUser] = useState("");
  const [editPass, setEditPass] = useState("");
  const [editNewPin, setEditNewPin] = useState("");
  const [editAlertEmail, setEditAlertEmail] = useState("");
  const [notifyOnLogin, setNotifyOnLogin] = useState(true);
  const [editAvatar, setEditAvatar] = useState("");
  const [gpsEnabled, setGpsEnabled] = useState(false);
  const [gpsLat, setGpsLat] = useState<number | undefined>(undefined);
  const [gpsLng, setGpsLng] = useState<number | undefined>(undefined);
  const [gpsRadius, setGpsRadius] = useState(150);
  const [savingSettings, setSavingSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  // PIN Lockout countdown timer
  useEffect(() => {
    if (pinLockUntil <= Date.now()) {
      setPinCountdown(0);
      return;
    }
    const timer = setInterval(() => {
      const left = Math.ceil((pinLockUntil - Date.now()) / 1000);
      if (left <= 0) {
        setPinCountdown(0);
        setPinAttempts(0);
        setPinLockUntil(0);
      } else {
        setPinCountdown(left);
      }
    }, 500);
    return () => clearInterval(timer);
  }, [pinLockUntil]);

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
          setEditAlertEmail(data.adminSettings.alertEmail || "");
          setNotifyOnLogin(Boolean(data.adminSettings.notifyOnLogin));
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

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinLockUntil > Date.now()) return;
    setPinError(null);
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-admin-user": username,
        "x-admin-pass": password,
      },
      body: JSON.stringify({ action: "verify-pin", pin: pinInput.trim() }),
    });
    if (res.ok) {
      setSettingsUnlocked(true);
      setPinInput("");
      setPinAttempts(0);
      showToast("تم فتح إعدادات المطور الآمن ✓");
    } else {
      const nextAttempts = pinAttempts + 1;
      setPinAttempts(nextAttempts);
      setPinInput("");
      if (nextAttempts >= 3) {
        setPinLockUntil(Date.now() + 30000);
        setPinCountdown(30);
        setPinError("أدخلت الـ PIN خطأ 3 مرات — تم القفل لمدة 30 ثانية للحماية");
      } else {
        setPinError(`كود الـ PIN غير صحيح (${nextAttempts}/3 محاولات)`);
      }
    }
  };

  const handleSendAi = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = aiInput.trim();
    if (!q || aiLoading) return;
    const nextHistory = [...aiMessages, { role: "user" as const, text: q }];
    setAiMessages(nextHistory);
    setAiInput("");
    setAiLoading(true);
    try {
      const res = await fetch("/api/admin-ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-admin-user": username,
          "x-admin-pass": password,
        },
        body: JSON.stringify({ message: q, history: aiMessages }),
      });
      const data = await res.json();
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.reply || "تعذر الاتصال بمستشار المطور الآن، حاول مرة تانية.",
        },
      ]);
    } finally {
      setAiLoading(false);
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
    patch: {
      plan?: PlanTier;
      isOpen?: boolean;
      isSuspended?: boolean;
      addMonths?: number;
      setDays?: number;
      adjustDays?: number;
    }
  ) => {
    setRestaurants((prev) =>
      prev.map((r) => {
        if (r.slug !== slug) return r;
        let nextEndsAt = r.subscriptionEndsAt;
        if (typeof patch.setDays === "number") {
          nextEndsAt = Date.now() + Math.max(0, patch.setDays) * 86400000;
        } else if (typeof patch.adjustDays === "number") {
          const base = r.subscriptionEndsAt && r.subscriptionEndsAt > Date.now() ? r.subscriptionEndsAt : Date.now();
          nextEndsAt = Math.max(Date.now(), base + patch.adjustDays * 86400000);
        } else if (patch.addMonths) {
          const base = r.subscriptionEndsAt && r.subscriptionEndsAt > Date.now() ? r.subscriptionEndsAt : Date.now();
          nextEndsAt = base + patch.addMonths * 30 * 86400000;
        }
        return {
          ...r,
          ...(patch.plan ? { plan: patch.plan } : {}),
          ...(typeof patch.isOpen === "boolean" ? { isOpen: patch.isOpen } : {}),
          ...(typeof patch.isSuspended === "boolean" ? { isSuspended: patch.isSuspended } : {}),
          ...(typeof nextEndsAt === "number" ? { subscriptionEndsAt: nextEndsAt } : {}),
        };
      })
    );

    if (typeof patch.setDays === "number") {
      showToast(`تم تثبيت مدة الاشتراك على ${patch.setDays} يوم لحظياً ✓`);
    } else if (typeof patch.adjustDays === "number") {
      showToast(
        patch.adjustDays > 0
          ? `تمت إضافة +${patch.adjustDays} يوم لحظياً ✓`
          : `تم خصم ${Math.abs(patch.adjustDays)} يوم لحظياً ✓`
      );
    } else if (patch.plan) {
      showToast(`تم تغيير الباقة إلى ${PLAN_LABELS[patch.plan].label} لحظياً ✓`);
    } else if (typeof patch.isSuspended === "boolean") {
      showToast(patch.isSuspended ? "تم تعليق حساب المطعم فوراً ⛔" : "تم فك تعليق الحساب وتفعيله ✓");
    } else {
      showToast("تم التحديث لحظياً ✓");
    }

    const res = await fetch("/api/admin", {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        "x-admin-user": username,
        "x-admin-pass": password,
      },
      body: JSON.stringify({ slug, ...patch }),
    });
    if (!res.ok) {
      showToast("حدث خطأ أثناء الحفظ في السيرفر");
      fetchDashboard(username, password, true);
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
          newPin: editNewPin.trim() || undefined,
          alertEmail: editAlertEmail.trim(),
          notifyOnLogin,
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
        setEditNewPin("");
        sessionStorage.setItem("sofra_super_admin_creds", JSON.stringify({ u: nextU, p: nextP }));
        showToast("تم حفظ إعدادات المطور والأمان والصورة بنجاح ✓");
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
    setSettingsUnlocked(false);
    setPassword("");
  };

  const totalGmv = restaurants.reduce((s, r) => s + r.gmv, 0);
  const totalOrders = restaurants.reduce((s, r) => s + r.ordersCount, 0);
  const expiringSoonCount = restaurants.filter((r) => {
    const rem = getRemainingDays(r.subscriptionEndsAt);
    return rem !== null && rem <= 5;
  }).length;

  const filteredRestaurants = restaurants.filter((r) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      r.nameAr.toLowerCase().includes(q) ||
      r.slug.toLowerCase().includes(q) ||
      r.city.toLowerCase().includes(q)
    );
  });

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#06080E] text-zinc-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="pointer-events-none absolute inset-0">
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 h-80 w-80 rounded-full bg-sky-500/10 blur-[110px]" />
          <div className="absolute bottom-0 right-10 h-72 w-72 rounded-full bg-emerald-500/10 blur-[120px]" />
        </div>

        <motion.div
          initial={{ opacity: 0, y: 20, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="relative w-full max-w-md rounded-[30px] border border-white/15 border-t-white/30 bg-white/[0.04] backdrop-blur-2xl p-6 sm:p-8 shadow-[0_32px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.22)] space-y-6"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3.5">
              <div className="relative">
                <span className="absolute -inset-1.5 rounded-2xl bg-sky-400/20 blur-md" />
                <div className="relative h-12 w-12 rounded-2xl border border-sky-300/40 bg-zinc-950 p-0.5 overflow-hidden">
                  <img src="/images/mena-avatar.jpg" alt="Mena Emad" className="h-full w-full rounded-xl object-cover" />
                </div>
              </div>
              <div>
                <h1 className="text-lg font-black text-white">لوحة تحكم المطور</h1>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-xs font-extrabold tracking-wider bg-gradient-to-r from-sky-300 via-white to-sky-200 bg-clip-text text-transparent">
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
                  placeholder="Mena_828"
                  dir="ltr"
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-3 text-sm text-white outline-none focus:border-sky-400 transition"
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
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-3 text-sm text-white outline-none focus:border-sky-400 transition"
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
                className="w-full rounded-2xl bg-gradient-to-r from-sky-400 via-sky-500 to-cyan-400 py-3.5 text-sm font-black text-zinc-950 shadow-xl shadow-sky-500/20 hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                <Lock className="h-4 w-4" />
                <span>{loading ? "جاري التحقق..." : "دخول المطور الآمن"}</span>
              </button>

              <button
                type="button"
                onClick={() => setRecoverMode(true)}
                className="w-full text-center text-xs font-bold text-sky-300/90 hover:text-sky-200 py-1 transition"
              >
                نسيت اليوزر أو الباسورد؟ استرداد بمفتاح المالك / الـ GPS
              </button>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-3.5">
              <div className="rounded-2xl border border-sky-500/25 bg-sky-500/10 p-3 text-[11px] text-sky-200 leading-relaxed">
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
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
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
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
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
                  className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                />
              </div>

              {recMsg && (
                <div className="rounded-2xl border border-white/15 bg-white/5 p-3 text-xs font-bold text-sky-200">
                  {recMsg}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-2xl bg-sky-400 py-3 text-xs font-black text-zinc-950 hover:bg-sky-300 transition"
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

  const avatarSrc = editAvatar || settings?.ownerAvatarUrl || "/images/mena-avatar.jpg";

  const navItems: Array<{ id: AdminTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "نظرة عامة والأنظمة", shortLabel: "الرئيسية", icon: LayoutDashboard },
    { id: "restaurants", label: `المطاعم المسجلة (${restaurants.length})`, shortLabel: "المطاعم", icon: Store },
    { id: "subscriptions", label: "الاشتراكات والباقات", shortLabel: "الباقات", icon: Crown },
    { id: "ai", label: "مستشار المطور AI", shortLabel: "الـ AI", icon: Bot },
    { id: "settings", label: "إعدادات المطور والأمان", shortLabel: "الأمان", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-[#06080E] text-zinc-100 pb-24 lg:pb-12 relative overflow-x-clip">
      {/* Subtle Ambient Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-32 right-1/4 h-96 w-96 rounded-full bg-sky-500/[0.06] blur-[150px]" />
        <div className="absolute top-1/3 -left-24 h-80 w-80 rounded-full bg-emerald-500/[0.05] blur-[150px]" />
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-2xl border border-emerald-400/40 bg-emerald-950/90 backdrop-blur-2xl px-5 py-2.5 text-xs font-black text-emerald-200 shadow-2xl whitespace-nowrap"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleAvatarUpload}
        className="hidden"
      />

      {/* True Apple-Style Floating Glassmorphic Header */}
      <div className="sticky top-2.5 sm:top-3 z-40 mx-auto max-w-7xl px-3 sm:px-6">
        <header className="rounded-[26px] border border-white/15 border-t-white/30 bg-white/[0.04] backdrop-blur-2xl px-4 py-3.5 sm:px-6 sm:py-4 shadow-[0_24px_70px_rgba(0,0,0,0.6),inset_0_1px_0_rgba(255,255,255,0.22)]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <Link
                href="/"
                className="shrink-0 rounded-xl border border-white/15 bg-white/[0.06] p-2.5 text-zinc-300 hover:text-white transition"
                title="العودة للموقع"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>

              {/* Soft Light-Blue Glow Avatar */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative group shrink-0"
                title="اضغط لتغيير صورتك الشخصية"
              >
                <span className="absolute -inset-1 rounded-2xl bg-sky-400/25 blur-md opacity-75 group-hover:opacity-100 transition" />
                <div className="relative h-12 w-12 sm:h-13 sm:w-13 rounded-2xl border border-sky-300/40 bg-zinc-950/90 p-0.5 overflow-hidden shadow-md">
                  <img src={avatarSrc} alt="Mena Emad" className="h-full w-full rounded-[14px] object-cover" />
                  <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                    <Camera className="h-4 w-4 text-sky-300" />
                  </span>
                </div>
              </button>

              {/* Spacious 4-Item Identity Block */}
              <div className="min-w-0 space-y-1.5">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-base sm:text-xl font-black text-white tracking-tight">
                    لوحة تحكم المطور
                  </h1>
                  <span className="rounded-full border border-sky-400/35 bg-sky-400/15 backdrop-blur-md px-2.5 py-0.5 text-[10px] font-black text-sky-200">
                    مالك المنصة
                  </span>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                  <span className="text-xs sm:text-sm font-extrabold tracking-wider bg-gradient-to-r from-sky-300 via-white to-sky-200 bg-clip-text text-transparent">
                    Mena Emad
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 backdrop-blur-md px-2.5 py-0.5 text-[10px] sm:text-[11px] font-black text-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                    <span className="relative flex h-2 w-2">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                    </span>
                    متصل لحظياً
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fetchDashboard(username, password)}
                className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] backdrop-blur-md px-3.5 py-2 text-xs font-bold text-zinc-100 hover:bg-white/15 transition"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-sky-300" : ""}`} />
                <span>تحديث</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 backdrop-blur-md px-3.5 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/25 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>خروج</span>
              </button>
            </div>
          </div>
        </header>
      </div>

      {/* Main Grid with Fixed Right Sidebar on Desktop */}
      <div className="relative mx-auto max-w-7xl px-3 sm:px-6 pt-5 grid gap-5 lg:gap-6 lg:grid-cols-12 items-start">
        {/* Fixed Right Sidebar (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 lg:sticky lg:top-28 flex-col gap-2 rounded-[26px] border border-white/15 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-3 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
          <p className="px-3 pt-1 pb-2 text-[11px] font-black text-zinc-400 tracking-wide">
            أقسام لوحة المطور
          </p>
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-2xl px-4 py-3 text-sm font-bold transition border ${
                  active
                    ? "bg-gradient-to-r from-sky-400/90 to-cyan-400/90 border-sky-200/60 text-zinc-950 font-black shadow-lg shadow-sky-500/20"
                    : "bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </span>
                {tab.id === "settings" && !settingsUnlocked && <Lock className="h-3.5 w-3.5 opacity-70" />}
              </button>
            );
          })}
        </aside>

        {/* Main Content */}
        <main className="lg:col-span-9 space-y-6 min-w-0">
          {/* TAB 1: OVERVIEW & SYSTEM HEALTH */}
          {activeTab === "overview" && (
            <div className="space-y-6">
              <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    title: "المطاعم المسجلة",
                    value: restaurants.length,
                    sub: "نشطة على المنصة",
                    icon: Store,
                    accent: "text-white",
                  },
                  {
                    title: "إجمالي الطلبات",
                    value: totalOrders,
                    sub: "عبر كل المطاعم",
                    icon: ShoppingBag,
                    accent: "text-sky-300",
                  },
                  {
                    title: "إجمالي المبيعات (GMV)",
                    value: `${totalGmv.toFixed(0)} ج.م`,
                    sub: "قيمة الأوردرات الكلية",
                    icon: TrendingUp,
                    accent: "text-emerald-300",
                  },
                  {
                    title: "اشتراكات تحتاج متابعة",
                    value: expiringSoonCount,
                    sub: expiringSoonCount > 0 ? "قريبة من الانتهاء (≤ 5 أيام)" : "كل الاشتراكات مستقرة",
                    icon: CalendarClock,
                    accent: expiringSoonCount > 0 ? "text-rose-300" : "text-emerald-300",
                  },
                ].map((kpi, idx) => {
                  const Icon = kpi.icon;
                  return (
                    <motion.div
                      key={kpi.title}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: idx * 0.04 }}
                      className="rounded-[24px] border border-white/15 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-5 shadow-[0_16px_40px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] sm:text-xs font-bold text-zinc-400">{kpi.title}</p>
                        <Icon className={`h-4 w-4 ${kpi.accent}`} />
                      </div>
                      <p className={`text-xl sm:text-3xl font-black mt-2 tabular-nums ${kpi.accent}`}>{kpi.value}</p>
                      <p className="text-[10px] sm:text-[11px] text-zinc-400 mt-1">{kpi.sub}</p>
                    </motion.div>
                  );
                })}
              </div>

              <section className="rounded-[26px] border border-white/15 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-6 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                    <Sparkles className="h-4 w-4 text-sky-300" />
                    <span>حالة الأنظمة والخدمات المربوطة</span>
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 backdrop-blur-md px-3 py-1 text-[10px] font-black text-emerald-300 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    مراقبة حية • مباشر
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  {[
                    {
                      name: "قاعدة بيانات Supabase",
                      ok: health?.supabase,
                      desc: health?.supabase ? "متصل وشغال لحظياً (Realtime + 2s Sync)" : "غير مفعلة",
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
                      name: "تنبيهات الأمان بالإيميل",
                      ok: health?.emailAlertsConfigured && Boolean(settings?.alertEmail),
                      desc:
                        health?.emailAlertsConfigured && settings?.alertEmail
                          ? `مفعلة على ${settings.alertEmail}`
                          : "أضف إيميلك في الأمان + RESEND_API_KEY في Vercel",
                    },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className={`rounded-2xl border backdrop-blur-xl p-3.5 flex items-start gap-3 transition ${
                        item.ok
                          ? "border-emerald-400/30 bg-emerald-500/[0.08]"
                          : "border-sky-400/25 bg-sky-500/[0.06]"
                      }`}
                    >
                      {item.ok ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-sky-300 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-black text-white">{item.name}</p>
                        <p className="text-[11px] text-zinc-300 mt-0.5 leading-relaxed">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* TAB 2: RESTAURANTS DIRECTORY */}
          {activeTab === "restaurants" && (
            <section className="rounded-[26px] border border-white/15 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-6 space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                    <Store className="h-4 w-4 text-sky-300" />
                    <span>المطاعم المسجلة على المنصة ({filteredRestaurants.length})</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    راقب مبيعات كل مطعم، افتح المنيو، علّق الحساب، أو احذفه نهائياً.
                  </p>
                </div>
                <div className="relative w-full sm:w-64">
                  <Search className="h-4 w-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ابحث باسم المطعم أو المدينة..."
                    className="w-full rounded-xl border border-white/15 bg-black/45 pr-9 pl-3 py-2 text-xs text-white outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {filteredRestaurants.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
                  لا توجد مطاعم مطابقة للبحث.
                </div>
              ) : (
                <div className="grid gap-3.5 md:grid-cols-2">
                  {filteredRestaurants.map((r) => {
                    const planMeta = PLAN_LABELS[r.plan] || PLAN_LABELS.free;
                    const remDays = getRemainingDays(r.subscriptionEndsAt);
                    return (
                      <div
                        key={r.slug}
                        className={`rounded-2xl border backdrop-blur-xl p-4 sm:p-5 space-y-4 transition ${
                          r.isSuspended
                            ? "border-rose-500/40 bg-rose-950/25"
                            : "border-white/12 bg-black/40 hover:border-white/25"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-black text-white">{r.nameAr}</h3>
                              <span className="rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-sky-300">
                                /{r.slug}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${planMeta.color}`}>
                                {planMeta.label}
                              </span>
                              {r.isSuspended ? (
                                <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                                  ⛔ معلّق
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                  نشط • {remDays !== null ? `${remDays} يوم` : "مفتوح"}
                                </span>
                              )}
                            </div>
                          </div>
                          <Link
                            href={`/m/${r.slug}`}
                            target="_blank"
                            className="shrink-0 rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
                            title="معاينة منيو المطعم"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </Link>
                        </div>

                        <div className="grid grid-cols-3 gap-2 text-center rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-xs">
                          <div>
                            <p className="text-[10px] text-zinc-400">الأصناف</p>
                            <p className="font-black text-white mt-0.5">{r.itemsCount}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-zinc-400">الموظفين</p>
                            <p className="font-black text-white mt-0.5">{r.staffCount}</p>
                          </div>
                          <div>
                            <p className="text-[10px] text-zinc-400">المبيعات</p>
                            <p className="font-black text-emerald-300 mt-0.5">{r.gmv.toFixed(0)} ج.م</p>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => handleUpdateRestaurant(r.slug, { isSuspended: !r.isSuspended })}
                            className={`flex-1 flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black border transition ${
                              r.isSuspended
                                ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                                : "border-rose-500/35 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                            }`}
                          >
                            {r.isSuspended ? (
                              <>
                                <PlayCircle className="h-3.5 w-3.5" />
                                <span>فك التعليق</span>
                              </>
                            ) : (
                              <>
                                <Ban className="h-3.5 w-3.5" />
                                <span>تعليق الحساب</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveTab("subscriptions")}
                            className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs font-black text-sky-200 hover:bg-sky-500/20 transition"
                          >
                            الاشتراك
                          </button>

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
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* TAB 3: SUBSCRIPTIONS & EXACT DAY CONTROLS */}
          {activeTab === "subscriptions" && (
            <section className="rounded-[26px] border border-white/15 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
              <div>
                <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                  <Crown className="h-4 w-4 text-amber-400" />
                  <span>التحكم الكامل في الباقات وعدد الأيام</span>
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  غيّر باقة أي مطعم، اكتب عدد الأيام بالظبط (مثلاً 3 أو 7 أو 30)، أو زوّد ونقّص الأيام بضغطة واحدة.
                </p>
              </div>

              {restaurants.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
                  لا توجد مطاعم مسجلة بعد.
                </div>
              ) : (
                <div className="space-y-4">
                  {restaurants.map((r) => {
                    const remDays = getRemainingDays(r.subscriptionEndsAt);
                    const planMeta = PLAN_LABELS[r.plan] || PLAN_LABELS.free;
                    const daysDraft = customDaysInput[r.slug] ?? "";
                    return (
                      <div
                        key={r.slug}
                        className="rounded-2xl border border-white/12 bg-black/40 p-4 sm:p-5 space-y-4"
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="text-base font-black text-white">{r.nameAr}</h3>
                              <span className="rounded-lg bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-sky-300">
                                /{r.slug}
                              </span>
                              <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${planMeta.color}`}>
                                {planMeta.label}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-xs">
                              <CalendarClock className="h-4 w-4 text-sky-300" />
                              {remDays === null ? (
                                <span className="text-zinc-300 font-bold">مدة غير محددة</span>
                              ) : remDays <= 0 ? (
                                <span className="text-rose-300 font-black">منتهي الصلاحية (0 يوم)</span>
                              ) : remDays <= 5 ? (
                                <span className="text-amber-300 font-black">قرب يخلص • باقي {remDays} يوم</span>
                              ) : (
                                <span className="text-emerald-300 font-black">نشط • باقي {remDays} يوم</span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs text-zinc-400 font-bold">الباقة:</span>
                            <div className="flex rounded-xl border border-white/15 bg-zinc-950/90 p-1">
                              {(["free", "growth", "business"] as PlanTier[]).map((p) => (
                                <button
                                  key={p}
                                  type="button"
                                  onClick={() => handleUpdateRestaurant(r.slug, { plan: p })}
                                  className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition ${
                                    r.plan === p
                                      ? "bg-gradient-to-r from-sky-400 to-cyan-400 text-zinc-950 shadow"
                                      : "text-zinc-400 hover:text-white"
                                  }`}
                                >
                                  {PLAN_LABELS[p].label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-zinc-300">تحديد عدد الأيام بالظبط:</span>
                            <input
                              type="number"
                              min={0}
                              value={daysDraft}
                              onChange={(e) =>
                                setCustomDaysInput((prev) => ({ ...prev, [r.slug]: e.target.value }))
                              }
                              placeholder="مثلاً 7 أو 30"
                              dir="ltr"
                              className="w-28 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs font-mono text-white outline-none focus:border-sky-400"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const parsed = Number(daysDraft);
                                if (Number.isNaN(parsed) || parsed < 0 || daysDraft.trim() === "") {
                                  showToast("اكتب رقم أيام صحيح (0 أو أكثر)");
                                  return;
                                }
                                handleUpdateRestaurant(r.slug, { setDays: parsed });
                              }}
                              className="rounded-xl bg-sky-400 px-3.5 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                            >
                              تثبيت المدة
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            {[
                              { label: "-30 يوم", delta: -30, neg: true },
                              { label: "-7 أيام", delta: -7, neg: true },
                              { label: "-1 يوم", delta: -1, neg: true },
                              { label: "+1 يوم", delta: 1, neg: false },
                              { label: "+7 أيام", delta: 7, neg: false },
                              { label: "+30 يوم", delta: 30, neg: false },
                            ].map((btn) => (
                              <button
                                key={btn.label}
                                type="button"
                                onClick={() => handleUpdateRestaurant(r.slug, { adjustDays: btn.delta })}
                                className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition ${
                                  btn.neg
                                    ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                                }`}
                              >
                                {btn.neg ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                                <span>{btn.label.replace(/^[+-]/, "")}</span>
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
          )}

          {/* TAB 4: PRIVATE FOUNDER AI ASSISTANT */}
          {activeTab === "ai" && (
            <section className="rounded-[26px] border border-sky-400/25 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-6 space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div>
                  <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                    <Bot className="h-5 w-5 text-sky-300" />
                    <span>مستشار المطور الخاص — سُفرة AI</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    محادثة سرية معزولة تماماً عن العملاء؛ يقرأ أرقام المطاعم والاشتراكات لحظياً ويساعدك في إدارة المنصة.
                  </p>
                </div>
                <span className="rounded-full border border-sky-400/35 bg-sky-500/15 px-3 py-1 text-[10px] font-black text-sky-200">
                  🔒 خاص بـ Mena Emad فقط
                </span>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/45 p-3.5 sm:p-4 h-[340px] sm:h-[400px] overflow-y-auto space-y-3">
                {aiMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-xs sm:text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === "user"
                          ? "bg-sky-500/20 border border-sky-400/35 text-white"
                          : "bg-white/[0.06] border border-white/15 text-zinc-100"
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                ))}
                {aiLoading && (
                  <div className="flex justify-end">
                    <div className="rounded-2xl bg-white/[0.06] border border-white/15 px-4 py-2.5 text-xs text-sky-300">
                      جاري تحليل بيانات المنصة...
                    </div>
                  </div>
                )}
              </div>

              <form onSubmit={handleSendAi} className="flex gap-2">
                <input
                  type="text"
                  value={aiInput}
                  onChange={(e) => setAiInput(e.target.value)}
                  placeholder="اسألني عن المطاعم، الاشتراكات، خطط الأسعار، أو أي فكرة للمشروع..."
                  className="flex-1 rounded-2xl border border-white/15 bg-black/50 px-4 py-3 text-xs sm:text-sm text-white outline-none focus:border-sky-400"
                />
                <button
                  type="submit"
                  disabled={aiLoading}
                  className="rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-400 px-5 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition flex items-center gap-1.5"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">إرسال</span>
                </button>
              </form>
            </section>
          )}

          {/* TAB 5: PIN-LOCKED FOUNDER SETTINGS & SECURITY ALERTS */}
          {activeTab === "settings" && (
            <section className="rounded-[26px] border border-sky-400/25 border-t-white/25 bg-white/[0.04] backdrop-blur-2xl p-4 sm:p-6 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.16)]">
              {!settingsUnlocked ? (
                <div className="max-w-sm mx-auto py-8 text-center space-y-4">
                  <div className="h-14 w-14 mx-auto rounded-2xl border border-sky-400/40 bg-sky-500/15 flex items-center justify-center">
                    <Lock className="h-7 w-7 text-sky-300" />
                  </div>
                  <div>
                    <h2 className="text-base sm:text-lg font-black text-white">إعدادات المطور الآمن محمية بـ PIN</h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      أدخل كود الـ PIN المكون من 4 أرقام لفتح الإعدادات الحساسة (الافتراضي: 1024)
                    </p>
                  </div>
                  <form onSubmit={handleVerifyPin} className="space-y-3">
                    <input
                      type="password"
                      inputMode="numeric"
                      maxLength={4}
                      disabled={pinCountdown > 0}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ""))}
                      placeholder="••••"
                      dir="ltr"
                      className="w-full rounded-2xl border border-white/15 bg-black/50 px-4 py-3 text-center font-mono text-xl tracking-[0.5em] text-white outline-none focus:border-sky-400 disabled:opacity-40"
                    />
                    {pinError && (
                      <p className="text-xs font-bold text-rose-300">{pinError}</p>
                    )}
                    {pinCountdown > 0 ? (
                      <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 py-2.5 text-xs font-black text-rose-300">
                        انتظر {pinCountdown} ثانية قبل المحاولة مرة أخرى
                      </div>
                    ) : (
                      <button
                        type="submit"
                        className="w-full rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-400 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                      >
                        فتح الإعدادات الآمنة
                      </button>
                    )}
                  </form>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-sky-300">
                        <ShieldCheck className="h-4 w-4" />
                        <span>إعدادات المطور الآمن + تنبيهات الإيميل + الـ GPS</span>
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        تحكم في صورتك، اليوزر والباسورد، كود الـ PIN، وإيميل تنبيهات الأمان.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSettingsUnlocked(false)}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white"
                    >
                      قفل القسم 🔒
                    </button>
                  </div>

                  <form onSubmit={handleSaveSettings} className="space-y-4">
                    <div className="rounded-2xl border border-white/10 bg-black/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        <div className="relative shrink-0">
                          <span className="absolute -inset-1 rounded-2xl bg-sky-400/20 blur-md" />
                          <img
                            src={avatarSrc}
                            alt="Owner Avatar"
                            className="relative h-14 w-14 rounded-2xl border border-sky-300/40 object-cover bg-zinc-950"
                          />
                        </div>
                        <div>
                          <p className="text-xs font-black text-white">صورة المالك (Mena Emad)</p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            تظهر مع إضاءة زرقاء خفيفة داخل الهيدر الزجاجي للوحة المطور
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-black text-sky-200 hover:bg-sky-500/25 transition"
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

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label className="text-xs font-bold text-zinc-300 block mb-1.5">اسم المستخدم الجديد</label>
                        <input
                          type="text"
                          value={editUser}
                          onChange={(e) => setEditUser(e.target.value)}
                          dir="ltr"
                          className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                          كلمة المرور الجديدة
                        </label>
                        <input
                          type="password"
                          value={editPass}
                          onChange={(e) => setEditPass(e.target.value)}
                          placeholder="اتركها فارغة لعدم التغيير"
                          dir="ltr"
                          className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm text-white outline-none focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                          تغيير كود الـ PIN (4 أرقام)
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={editNewPin}
                          onChange={(e) => setEditNewPin(e.target.value.replace(/\D/g, ""))}
                          placeholder="الافتراضي 1024"
                          dir="ltr"
                          className="w-full rounded-2xl border border-white/10 bg-black/50 px-4 py-2.5 text-sm font-mono text-white outline-none focus:border-sky-400"
                        />
                      </div>
                    </div>

                    {/* Security Email Alerts */}
                    <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div>
                          <p className="text-xs font-black text-white flex items-center gap-2">
                            <Mail className="h-4 w-4 text-sky-300" />
                            <span>إيميل تنبيهات الأمان والدخول</span>
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            لو حد حاول يدخل وراك أو يكتب باسورد غلط، بيتبعتلك إيميل تحذير **واحد فقط** (حتى لو حاول مليون مرة).
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNotifyOnLogin((v) => !v)}
                          className={`rounded-xl px-3.5 py-1.5 text-[11px] font-black transition ${
                            notifyOnLogin
                              ? "bg-emerald-500 text-zinc-950"
                              : "bg-white/5 border border-white/10 text-zinc-400"
                          }`}
                        >
                          {notifyOnLogin ? "إشعار مع كل دخول ✓" : "تنبيه الفشل فقط"}
                        </button>
                      </div>
                      <input
                        type="email"
                        value={editAlertEmail}
                        onChange={(e) => setEditAlertEmail(e.target.value)}
                        placeholder="mena.emad@example.com"
                        dir="ltr"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-xs sm:text-sm text-white outline-none focus:border-sky-400"
                      />
                      {!health?.emailAlertsConfigured && (
                        <p className="text-[11px] text-sky-300/90">
                          💡 لإرسال الإيميل الفعلي أضف <code className="font-mono">RESEND_API_KEY</code> في إعدادات Vercel (مجاني 3,000 إيميل شهرياً).
                        </p>
                      )}
                    </div>

                    {/* GPS Recovery Lock */}
                    <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-3">
                      <div className="flex items-center justify-between gap-3 flex-wrap">
                        <div>
                          <p className="text-xs font-black text-white flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-emerald-400" />
                            <span>قفل الاسترداد بالموقع الجغرافي (GPS Lock)</span>
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            لو مفعّل، لن يتمكن أحد من استرداد الحساب إلا وهو داخل نطاق موقعك الجغرافي.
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
                          className="flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition"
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
                      className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-sky-400 to-cyan-400 px-6 py-3 text-xs font-black text-zinc-950 shadow-lg shadow-sky-500/20 hover:brightness-110 transition"
                    >
                      <Check className="h-4 w-4" />
                      <span>{savingSettings ? "جاري الحفظ..." : "حفظ إعدادات المطور والأمان"}</span>
                    </button>
                  </form>

                  {/* Security Activity Log */}
                  <div className="rounded-2xl border border-white/10 bg-black/40 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-black text-white flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-sky-300" />
                        <span>سجل محاولات الدخول والتنبيهات الأمنية (يُحذف تلقائياً بعد 48 ساعة)</span>
                      </h3>
                    </div>
                    {(settings?.securityLogs || []).length === 0 ? (
                      <p className="text-[11px] text-zinc-400">لا توجد تنبيهات أمنية مسجلة حتى الآن.</p>
                    ) : (
                      <div className="space-y-1.5 max-h-44 overflow-y-auto">
                        {(settings?.securityLogs || []).map((log) => (
                          <div
                            key={log.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]"
                          >
                            <span
                              className={
                                log.type === "login"
                                  ? "text-emerald-300 font-bold"
                                  : "text-rose-300 font-bold"
                              }
                            >
                              {log.message}
                            </span>
                            <span className="text-zinc-500 shrink-0 font-mono text-[10px]">
                              {new Date(log.createdAt).toLocaleString("ar-EG")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      </div>

      {/* Floating 3D Crystal Glassmorphic Founder AI Orb (Left Side) */}
      <div className="fixed bottom-20 lg:bottom-6 left-4 sm:left-6 z-50">
        <motion.button
          type="button"
          animate={{ y: [0, -5, 0] }}
          transition={{ duration: 3.4, repeat: Infinity, ease: "easeInOut" }}
          whileHover={{ scale: 1.07 }}
          whileTap={{ scale: 0.94 }}
          onClick={() => {
            playFounderOrbSound();
            setAiOpen((v) => !v);
          }}
          className="relative group flex items-center justify-center"
          title="مستشار المطور الخاص — سُفرة AI"
        >
          {/* Outer Ambient Halo */}
          <span className="absolute -inset-3 rounded-full bg-sky-400/25 blur-xl opacity-85 group-hover:opacity-100 transition" />
          {/* Rotating Neon Glass Ring */}
          <span
            className="absolute -inset-1 rounded-full bg-[conic-gradient(from_0deg,rgba(56,189,248,0.85),rgba(255,255,255,0.45),rgba(14,165,233,0.2),rgba(56,189,248,0.85))] animate-[spin_6s_linear_infinite] blur-[1px] opacity-85"
          />
          {/* 3D Frosted Glass Sphere */}
          <div className="relative h-16 w-16 sm:h-[70px] sm:w-[70px] rounded-full border-2 border-white/50 border-b-sky-300/40 bg-white/10 backdrop-blur-2xl p-0.5 shadow-[0_18px_45px_rgba(56,189,248,0.42),inset_0_3px_8px_rgba(255,255,255,0.45)] overflow-hidden">
            <img
              src={avatarSrc}
              alt="Mena AI"
              className="h-full w-full rounded-full object-cover object-center"
            />
            {/* Top Crystal Specular Reflection */}
            <span className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/35 via-transparent to-sky-950/30" />
          </div>
          <span className="absolute -top-1 -right-1 h-6 w-6 rounded-full border border-white/80 bg-gradient-to-br from-sky-400 to-cyan-300 text-zinc-950 flex items-center justify-center shadow-[0_0_16px_rgba(56,189,248,0.8)]">
            <Sparkles className="h-3.5 w-3.5" />
          </span>
        </motion.button>
      </div>

      {/* Non-Blocking Floating Glassmorphic AI Drawer (Control Dashboard While Open!) */}
      <AnimatePresence>
        {aiOpen && (
          <motion.div
            initial={{ opacity: 0, y: 18, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="fixed bottom-36 lg:bottom-24 left-3 sm:left-6 z-50 w-[calc(100vw-1.5rem)] sm:w-[410px] rounded-[28px] border border-white/20 border-t-white/40 bg-[#0A0F1A]/85 backdrop-blur-2xl p-4 shadow-[0_28px_80px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.25)] space-y-3"
          >
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
              <div className="flex items-center gap-2.5">
                <div className="relative h-9 w-9 rounded-full border border-sky-300/50 overflow-hidden shrink-0">
                  <img src={avatarSrc} alt="Mena AI" className="h-full w-full object-cover object-center" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                    <span>سُفرة AI — مستشار المطور</span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  </h3>
                  <p className="text-[10px] text-sky-300 font-bold">خاص بـ Mena Emad • تحكم في اللوحة وأنت فاتحه</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-2xl border border-white/10 bg-black/45 p-3 h-64 sm:h-72 overflow-y-auto space-y-2.5">
              {aiMessages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                      m.role === "user"
                        ? "bg-sky-500/20 border border-sky-400/35 text-white"
                        : "bg-white/[0.06] border border-white/15 text-zinc-100"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {aiLoading && (
                <div className="flex justify-end">
                  <div className="rounded-2xl bg-white/[0.06] border border-white/15 px-3.5 py-2 text-[11px] text-sky-300">
                    جاري تحليل بيانات المنصة...
                  </div>
                </div>
              )}
            </div>

            <form onSubmit={handleSendAi} className="flex gap-2">
              <input
                type="text"
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                placeholder="اسأل عن المطاعم، الاشتراكات، أو أي خطة..."
                className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3.5 py-2.5 text-xs text-white outline-none focus:border-sky-400"
              />
              <button
                type="submit"
                disabled={aiLoading}
                className="rounded-xl bg-gradient-to-r from-sky-400 to-cyan-400 px-3.5 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition flex items-center gap-1"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile App-Like Bottom Navigation Bar */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/15 bg-[#0A0D16]/90 backdrop-blur-2xl px-1.5 py-1.5 flex items-center justify-around shadow-[0_-12px_35px_rgba(0,0,0,0.65)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[10px] font-bold transition ${
                active ? "text-sky-300 bg-sky-500/15" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
