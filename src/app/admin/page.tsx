"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { PlanTier } from "@/lib/types";
import {
  DEV_WHATSAPP,
  INSTAPAY_NUMBER,
  OWNER_NAME_AR,
  OWNER_NAME_EN,
} from "@/lib/contacts";
import { PwaInstallButton } from "@/components/PwaInstallButton";
import { VersionBadge } from "@/components/VersionBadge";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import { LivePulseDot } from "@/components/LivePulseDot";
import {
  AdminArchiveAuditTab,
  AdminFinanceTab,
  AdminPlansTab,
  AdminSupportGrowthTab,
} from "@/components/AdminSuperModules";
import {
  AffiliateRep,
  AuditLogEntry,
  BillingRequest,
  DEFAULT_KILL_SWITCHES,
  DEFAULT_LANDING_CMS,
  DEFAULT_MOBILE_APP_CONFIG,
  DEFAULT_PLATFORM_PLANS,
  DEFAULT_VERSION_CONTROL,
  KillSwitches,
  LandingCmsConfig,
  MobileAppConfig,
  PlatformBroadcast,
  PlatformCoupon,
  PlatformPlansMap,
  SupportTicket,
  TenantArchiveEntry,
  VersionControlConfig,
} from "@/lib/superAdminTypes";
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
  Send,
  Mail,
  ShieldAlert,
  X,
  BadgeCheck,
  Megaphone,
  Database,
  Download,
  Coins,
  Sliders,
  MessageSquare,
  RotateCcw,
  MapPin,
  LocateFixed,
  Phone,
  User,
  MessageCircle,
  Clock,
  Zap,
  Printer,
  Truck,
  Monitor,
  ChefHat,
  Info,
} from "lucide-react";

type AdminTab =
  | "overview"
  | "restaurants"
  | "subscriptions"
  | "finance"
  | "plans"
  | "support"
  | "archive"
  | "settings";

interface AdminRestaurantRow {
  slug: string;
  nameAr: string;
  nameEn: string;
  city: string;
  plan: PlanTier;
  subscriptionMonths?: number;
  subscriptionEndsAt?: number | null;
  ownerName?: string;
  ownerEmail?: string;
  ownerPhone?: string;
  loginMethod?: "google" | "email";
  mustChangePassword?: boolean;
  featureOverrides?: {
    ai?: boolean;
    receipt?: boolean;
    promos?: boolean;
    delivery?: boolean;
    kds?: boolean;
    queue?: boolean;
    hourlyRooms?: boolean;
    pdfExport?: boolean;
    terminalPairing?: boolean;
    deliveryMap?: boolean;
    tableSessionLock?: boolean;
  };
  isSuspended?: boolean;
  isOpen: boolean;
  is_demo?: boolean;
  isDemo?: boolean;
  is_test?: boolean;
  isTest?: boolean;
  tableCount?: number;
  branches?: Array<{ id: string; nameAr: string; city: string; slug?: string }>;
  ordersCount: number;
  gmv: number;
  itemsCount: number;
  staffCount: number;
  rowSizeKb?: number;
  updatedAt: string;
  atStarterLimit?: boolean;
  lifecycle?: {
    inGracePeriod: boolean;
    graceDaysLeft: number;
    expiringSoon: boolean;
    daysRemaining: number | null;
  };
  quotaStatus?: {
    usedImages: number;
    maxImages: number;
    usedChat: number;
    maxChat: number;
    usedOtp: number;
    maxOtp: number;
    at80Percent: boolean;
  };
}

interface AdminHealth {
  supabase: boolean;
  gemini: boolean;
  firebaseOtp: boolean;
  customRecoveryKeySet: boolean;
  emailAlertsConfigured?: boolean;
  aiProviders?: Array<{
    provider: string;
    model: string;
    status: "connected" | "failed" | "rate_limited" | "unconfigured" | "untested";
    httpStatus?: number;
    error?: string;
    latencyMs?: number;
  }>;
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
  paymentNumber?: string;
  walletNumber?: string;
  instapayHandle?: string;
  paymentName?: string;
  allowRegistrations?: boolean;
  platformAnnouncement?: string;
  billingProofRetentionDays?: number;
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
    // ignore
  }
}

export default function SuperAdminPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [gpsGateStatus, setGpsGateStatus] = useState<"idle" | "requesting" | "granted" | "blocked">("idle");
  const [gpsPayload, setGpsPayload] = useState<{
    lat: number;
    lng: number;
    accuracyMeters: number;
    capturedAtIso: string;
  } | null>(null);
  const [gpsGateError, setGpsGateError] = useState<string | null>(null);
  const gpsRedirectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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
  const [subSearch, setSubSearch] = useState("");
  const [subPlanFilter, setSubPlanFilter] = useState<"all" | PlanTier | "expiring">("all");
  const [customDaysInput, setCustomDaysInput] = useState<Record<string, string>>({});
  const [deleteTarget, setDeleteTarget] = useState<AdminRestaurantRow | null>(null);
  const [restFilter, setRestFilter] = useState<
    "all" | "free" | "growth" | "business" | "grace" | "expiring" | "limit" | "suspended"
  >("all");
  const [financeData, setFinanceData] = useState({
    mrr: 0,
    totalRevenueApproved: 0,
    pendingBillingCount: 0,
    expiringSoonCount: 0,
    inGraceCount: 0,
  });
  const [billingRequests, setBillingRequests] = useState<BillingRequest[]>([]);
  const [coupons, setCoupons] = useState<PlatformCoupon[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicket[]>([]);
  const [affiliates, setAffiliates] = useState<AffiliateRep[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [abuseLogs, setAbuseLogs] = useState<Array<{ id: string; timestamp: number; tenantSlug: string; type: string; details: string }>>([]);
  const [securityEvents, setSecurityEvents] = useState<
    Array<{ id: string; tenant_slug: string | null; event_type: string; details: string | null; created_at: string }>
  >([]);
  const [secEventFilter, setSecEventFilter] = useState<string>("all");
  const [tempPasswordModal, setTempPasswordModal] = useState<{
    restaurantName: string;
    tempPassword: string;
    ownerEmail?: string;
    ownerPhone?: string;
  } | null>(null);
  const [supportActionLoading, setSupportActionLoading] = useState<string | null>(null);
  const [archivedTenants, setArchivedTenants] = useState<TenantArchiveEntry[]>([]);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap>(DEFAULT_PLATFORM_PLANS);
  const [killSwitches, setKillSwitches] = useState<KillSwitches>(DEFAULT_KILL_SWITCHES);
  const [graceDays, setGraceDays] = useState(3);
  const [versionControl, setVersionControl] = useState<VersionControlConfig>(DEFAULT_VERSION_CONTROL);
  const [vcBulletsText, setVcBulletsText] = useState("");
  const [mobileAppConfig, setMobileAppConfig] = useState<MobileAppConfig>(DEFAULT_MOBILE_APP_CONFIG);
  const [landingCms, setLandingCms] = useState<LandingCmsConfig>(DEFAULT_LANDING_CMS);
  const [landingCmsDraft, setLandingCmsDraft] = useState<LandingCmsConfig>(DEFAULT_LANDING_CMS);
  const [hasLandingRollback, setHasLandingRollback] = useState(false);
  const [broadcasts, setBroadcasts] = useState<PlatformBroadcast[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [cleaningDb, setCleaningDb] = useState(false);
  const [compressingSlug, setCompressingSlug] = useState<string | null>(null);

  // Settings PIN Gate
  const [settingsUnlocked, setSettingsUnlocked] = useState(false);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinAttempts, setPinAttempts] = useState(0);
  const [pinLockUntil, setPinLockUntil] = useState<number>(0);
  const [pinCountdown, setPinCountdown] = useState(0);

  // Private Founder AI Chat
  const [aiOpen, setAiOpen] = useState(false);
  const [aiMounted, setAiMounted] = useState(false);
  const aiBottomRef = useRef<HTMLDivElement | null>(null);
  const [aiMessages, setAiMessages] = useState<
    Array<{
      role: "user" | "assistant";
      text: string;
      createdAt?: string;
      isError?: boolean;
      retryPrompt?: string;
    }>
  >([
    {
      role: "assistant",
      text: "أهلاً يا مينا! أنا مستشارك الخاص في سُفرة AI — قاري كل المطاعم والاشتراكات والمبيعات دلوقتي، والمحادثة دي سرية 100% بيننا جوه لوحة المطور. تحب نسأل في إيه النهاردة؟",
    },
  ]);
  const [aiInput, setAiInput] = useState("");
  const [aiLoading, setAiLoading] = useState(false);

  useEffect(() => {
    setAiMounted(true);
    setAiMessages((prev) =>
      prev.map((m, idx) => (idx === 0 && !m.createdAt ? { ...m, createdAt: new Date().toISOString() } : m))
    );
  }, []);

  useEffect(() => {
    if (!aiOpen) return;
    const id = window.setTimeout(() => {
      aiBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 40);
    return () => window.clearTimeout(id);
  }, [aiOpen, aiMessages, aiLoading]);

  const formatFounderTime = (iso?: string) => {
    if (!iso) return "";
    try {
      return new Intl.DateTimeFormat("ar-EG", {
        hour: "2-digit",
        minute: "2-digit",
        day: "numeric",
        month: "short",
      }).format(new Date(iso));
    } catch {
      return "";
    }
  };

  const renderInlineBold = (line: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) =>
      part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
        <strong key={i} className="font-bold text-white">
          {part.slice(2, -2)}
        </strong>
      ) : (
        <React.Fragment key={i}>{part}</React.Fragment>
      )
    );
  };

  const renderFounderAiText = (text: string) => {
    const lines = text.split("\n");
    return (
      <div className="space-y-1">
        {lines.map((line, i) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={i} className="h-1" />;
          if (/^[-*•]\s+/.test(trimmed)) {
            const content = trimmed.replace(/^[-*•]\s+/, "");
            return (
              <div key={i} className="flex items-start gap-1.5">
                <span className="text-amber-400 shrink-0">•</span>
                <span>{renderInlineBold(content)}</span>
              </div>
            );
          }
          return <div key={i}>{renderInlineBold(line)}</div>;
        })}
      </div>
    );
  };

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
  const [editPayNumber, setEditPayNumber] = useState(INSTAPAY_NUMBER);
  const [editWalletNumber, setEditWalletNumber] = useState(DEV_WHATSAPP);
  const [editInstapay, setEditInstapay] = useState("");
  const [editPayName, setEditPayName] = useState(OWNER_NAME_AR);
  const [allowRegs, setAllowRegs] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const [lockoutSec, setLockoutSec] = useState(0);
  const [ownerOtpStep, setOwnerOtpStep] = useState<"idle" | "sent">("idle");
  const [ownerOtpCode, setOwnerOtpCode] = useState("");
  const [ownerOtpMasked, setOwnerOtpMasked] = useState("");
  const [ownerOtpLoading, setOwnerOtpLoading] = useState(false);

  useEffect(() => {
    if (lockoutSec <= 0) return;
    const t = setInterval(() => {
      setLockoutSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [lockoutSec]);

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
    async (_u = username, _p = password, silent = false) => {
      if (!silent) setLoading(true);
      try {
        const res = await fetch("/api/admin", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (res.status === 401) {
          try {
            sessionStorage.removeItem("sofra_admin_active");
            sessionStorage.removeItem("sofra_super_admin_creds");
            localStorage.removeItem("sofra_super_admin_creds");
          } catch {
            // ignore
          }
          setAuthed(false);
          return "stop" as const;
        }
        if (res.status === 404) {
          return "backoff" as const;
        }
        if (!res.ok) {
          setAuthed(false);
          return "stop" as const;
        }
        const data = await res.json();
        const errCode = String(data?.code || data?.error?.code || "");
        if (errCode === "42501" || String(data?.error || "").includes("42501")) {
          return "backoff" as const;
        }
        setRestaurants(data.restaurants || []);
        setHealth(data.health || null);
        setSettings(data.adminSettings || null);
        if (data.finance) setFinanceData(data.finance);
        if (data.billingRequests) setBillingRequests(data.billingRequests);
        if (data.coupons) setCoupons(data.coupons);
        if (data.supportTickets) setSupportTickets(data.supportTickets);
        if (data.affiliates) setAffiliates(data.affiliates);
        if (data.auditLogs) setAuditLogs(data.auditLogs);
        if (data.abuseLogs) setAbuseLogs(data.abuseLogs);
        if (data.securityEvents) setSecurityEvents(data.securityEvents);
        if (data.archivedTenants) setArchivedTenants(data.archivedTenants);
        if (data.platformPlans) setPlatformPlans(data.platformPlans);
        if (data.killSwitches) setKillSwitches(data.killSwitches);
        if (typeof data.graceDays === "number") setGraceDays(data.graceDays);
        if (data.versionControl) {
          setVersionControl({ ...DEFAULT_VERSION_CONTROL, ...data.versionControl });
          setVcBulletsText(
            Array.isArray(data.versionControl.releaseBullets)
              ? data.versionControl.releaseBullets.join("\n")
              : ""
          );
        }
        if (data.mobileAppConfig) {
          setMobileAppConfig({ ...DEFAULT_MOBILE_APP_CONFIG, ...data.mobileAppConfig });
        }
        if (data.landingCms) setLandingCms(data.landingCms);
        if (data.landingCmsDraft) setLandingCmsDraft(data.landingCmsDraft);
        setHasLandingRollback(Boolean(data.hasLandingRollback));
        if (Array.isArray(data.broadcasts)) setBroadcasts(data.broadcasts);
        if (data.adminSettings && !silent) {
          setEditUser(data.adminSettings.username || "");
          setEditAvatar(data.adminSettings.ownerAvatarUrl || "");
          setEditAlertEmail(data.adminSettings.alertEmail || "");
          setNotifyOnLogin(Boolean(data.adminSettings.notifyOnLogin));
          setGpsEnabled(Boolean(data.adminSettings.gpsLockEnabled));
          setGpsLat(data.adminSettings.recoveryLat);
          setGpsLng(data.adminSettings.recoveryLng);
          setGpsRadius(data.adminSettings.recoveryRadiusMeters || 150);
          setEditPayNumber(data.adminSettings.paymentNumber || INSTAPAY_NUMBER);
          setEditWalletNumber(data.adminSettings.walletNumber || DEV_WHATSAPP);
          setEditInstapay(data.adminSettings.instapayHandle || "");
          setEditPayName(data.adminSettings.paymentName || OWNER_NAME_AR);
          setAllowRegs(data.adminSettings.allowRegistrations !== false);
        }
        setAuthed(true);
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [username, password]
  );

  const submitAdminGoogleToken = useCallback(
    async (
      accessToken: string,
      gpsOverride?: { lat: number; lng: number; accuracyMeters: number; capturedAtIso: string } | null
    ) => {
      setAuthError(null);
      setLoading(true);
      try {
        const res = await fetch("/api/admin", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "google-login",
            accessToken,
            clientGps: gpsOverride ?? gpsPayload ?? undefined,
          }),
        });
        const data = await res.json();
        if (res.status === 401) {
          try {
            localStorage.removeItem("sofra_google_access_token");
          } catch {
            // ignore
          }
          const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
          const activeGps = gpsOverride ?? gpsPayload;
          if (supaUrl && !gpsOverride) {
            try {
              sessionStorage.setItem("sofra_admin_google_pending", "1");
              if (activeGps) {
                sessionStorage.setItem("sofra_admin_pending_gps", JSON.stringify(activeGps));
              }
            } catch {
              // ignore
            }
            const redirectTo = window.location.origin + "/admin";
            window.location.href = `${supaUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
              redirectTo
            )}`;
            return;
          }
        }
        if (!res.ok || !data.ok || !data.username) {
          setAuthError(data.error || "هذا الحساب غير مصرح له بدخول لوحة المطور");
          return;
        }
        setUsername(data.username);
        setPassword("");
        try {
          sessionStorage.removeItem("sofra_super_admin_creds");
          localStorage.removeItem("sofra_super_admin_creds");
          sessionStorage.removeItem("sofra_admin_pending_gps");
          sessionStorage.setItem("sofra_admin_active", "1");
        } catch {
          // ignore
        }
        await fetchDashboard(data.username, "");
      } catch {
        setAuthError("تعذر التحقق من حساب Google");
      } finally {
        setLoading(false);
      }
    },
    [fetchDashboard, gpsPayload]
  );

  const handleGoogleAdminLogin = () => {
    const existingToken = localStorage.getItem("sofra_google_access_token") || "";
    if (existingToken) {
      submitAdminGoogleToken(existingToken);
      return;
    }
    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supaUrl) {
      setAuthError("خدمة Google OAuth غير مهيأة حالياً");
      return;
    }
    try {
      sessionStorage.setItem("sofra_admin_google_pending", "1");
      if (gpsPayload) {
        sessionStorage.setItem("sofra_admin_pending_gps", JSON.stringify(gpsPayload));
      }
    } catch {
      // ignore
    }
    const redirectTo = window.location.origin + "/admin";
    window.location.href = `${supaUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
      redirectTo
    )}`;
  };

  useEffect(() => {
    return () => {
      if (gpsRedirectTimerRef.current) clearTimeout(gpsRedirectTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const hash = window.location.hash;
    if (hash && hash.includes("access_token=")) {
      const token = new URLSearchParams(hash.replace(/^#/, "")).get("access_token");
      if (token) {
        try {
          localStorage.setItem("sofra_google_access_token", token);
        } catch {
          // ignore
        }
        const pending = sessionStorage.getItem("sofra_admin_google_pending");
        sessionStorage.removeItem("sofra_admin_google_pending");
        let restoredGps: { lat: number; lng: number; accuracyMeters: number; capturedAtIso: string } | null = null;
        try {
          const rawGps = sessionStorage.getItem("sofra_admin_pending_gps");
          if (rawGps) restoredGps = JSON.parse(rawGps);
        } catch {
          // ignore
        }
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
        if (pending) {
          if (restoredGps) {
            setGpsPayload(restoredGps);
            setGpsGateStatus("granted");
          }
          submitAdminGoogleToken(token, restoredGps).finally(() => setCheckingSession(false));
          return;
        }
      }
    }

    try {
      sessionStorage.removeItem("sofra_super_admin_creds");
      localStorage.removeItem("sofra_super_admin_creds");
    } catch {
      // ignore
    }
    if (sessionStorage.getItem("sofra_admin_active") === "1") {
      fetchDashboard("", "").finally(() => setCheckingSession(false));
    } else {
      setCheckingSession(false);
    }
  }, [fetchDashboard, submitAdminGoogleToken]);

  useEffect(() => {
    if (!authed) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let backoffIdx = -1;
    let lastPollAt = 0;
    const BASE_MS = 20000;
    const BACKOFF_MS = [30000, 60000, 120000];

    const canRun = () =>
      (typeof document === "undefined" || document.visibilityState === "visible") &&
      (typeof navigator === "undefined" || navigator.onLine !== false);

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = (delayMs = BASE_MS) => {
      clearTimer();
      if (disposed || stopped || !canRun()) return;
      timer = setTimeout(() => {
        void runPoll();
      }, delayMs);
    };

    const runPoll = async () => {
      if (disposed || stopped || !canRun()) {
        clearTimer();
        return;
      }
      const now = Date.now();
      if (now - lastPollAt < 2000) {
        scheduleNext();
        return;
      }
      lastPollAt = now;

      const outcome = await fetchDashboard(username, password, true);
      if (outcome === "stop") {
        stopped = true;
        clearTimer();
        return;
      }
      if (outcome === "backoff") {
        backoffIdx += 1;
        if (backoffIdx >= BACKOFF_MS.length) {
          stopped = true;
          clearTimer();
          return;
        }
        scheduleNext(BACKOFF_MS[backoffIdx]);
        return;
      }
      backoffIdx = -1;
      scheduleNext();
    };

    const onResumeOrPause = () => {
      if (canRun()) {
        void runPoll();
      } else {
        clearTimer();
      }
    };

    scheduleNext();
    document.addEventListener("visibilitychange", onResumeOrPause);
    window.addEventListener("online", onResumeOrPause);
    window.addEventListener("offline", onResumeOrPause);
    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onResumeOrPause);
      window.removeEventListener("online", onResumeOrPause);
      window.removeEventListener("offline", onResumeOrPause);
      clearTimer();
    };
  }, [authed, username, password, fetchDashboard]);

  const [gpsOsOff, setGpsOsOff] = useState(false);

  const acquireFreshGps = (): Promise<{
    lat: number;
    lng: number;
    accuracyMeters: number;
    capturedAtIso: string;
  } | null> =>
    new Promise((resolve) => {
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        resolve(null);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const payload = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0,
            capturedAtIso: new Date().toISOString(),
          };
          setGpsPayload(payload);
          resolve(payload);
        },
        () => resolve(null),
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
      );
    });

  const handleRequestGpsGate = () => {
    setGpsGateError(null);
    setGpsOsOff(false);
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGpsGateStatus("blocked");
      setGpsGateError("خدمة تحديد الموقع غير مدعومة في هذا المتصفح.");
      gpsRedirectTimerRef.current = setTimeout(() => router.replace("/"), 2500);
      return;
    }
    setGpsGateStatus("requesting");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsPayload({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyMeters: Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 0,
          capturedAtIso: new Date().toISOString(),
        });
        setGpsGateStatus("granted");
      },
      (err) => {
        setGpsGateStatus("blocked");
        if (err.code === err.PERMISSION_DENIED) {
          setGpsOsOff(false);
          setGpsGateError("تم رفض إذن الموقع الجغرافي. الوصول إلى لوحة المطور محظور بدون توثيق الموقع.");
          gpsRedirectTimerRef.current = setTimeout(() => router.replace("/"), 2600);
        } else {
          setGpsOsOff(true);
          setGpsGateError(
            "خدمة الموقع (GPS) على الهاتف مغلقة أو غير متاحة حالياً — لا يمكن للموقع تشغيل زر الموقع في نظام الهاتف تلقائياً. فعّل الموقع من إعدادات الهاتف ثم اضغط إعادة المحاولة."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || lockoutSec > 0) return;
    setAuthError(null);
    setLoading(true);
    try {
      let activeGps = gpsPayload;
      if (!activeGps) {
        activeGps = await acquireFreshGps();
      }
      if (!activeGps) {
        setAuthError(
          "تعذر التقاط إحداثيات الموقع الجغرافي (GPS). تأكد من تشغيل خدمة الموقع على الجهاز وأعد المحاولة."
        );
        return;
      }
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          username: username.trim(),
          password,
          clientGps: activeGps,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 429 || data.locked) {
          const secs = Number(data.retryAfterSec) || 300;
          setLockoutSec(secs);
          setAuthError(data.error || "تم إيقاف محاولات الدخول مؤقتاً بسبب تكرار المحاولات.");
        } else {
          setAuthError(data.error || "اسم المستخدم أو كلمة المرور غير صحيحة (401)");
        }
        return;
      }
      try {
        sessionStorage.removeItem("sofra_super_admin_creds");
        localStorage.removeItem("sofra_super_admin_creds");
        sessionStorage.setItem("sofra_admin_active", "1");
      } catch {
        // ignore
      }
      setLockoutSec(0);
      setPassword("");
      await fetchDashboard(username.trim(), "");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestOwnerOtp = async () => {
    if (ownerOtpLoading) return;
    setAuthError(null);
    setOwnerOtpLoading(true);
    try {
      const activeGps = gpsPayload || (await acquireFreshGps());
      if (!activeGps) {
        setAuthError("يجب تفعيل الموقع الجغرافي (GPS) لإرسال كود البريد.");
        return;
      }
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "request-owner-otp", clientGps: activeGps }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "تعذر إرسال كود الدخول");
        return;
      }
      setOwnerOtpMasked(data.maskedEmail || "بريد المالك");
      setOwnerOtpStep("sent");
    } finally {
      setOwnerOtpLoading(false);
    }
  };

  const handleVerifyOwnerOtp = async () => {
    if (ownerOtpLoading || !/^\d{6}$/.test(ownerOtpCode.trim())) return;
    setAuthError(null);
    setOwnerOtpLoading(true);
    try {
      const activeGps = gpsPayload || (await acquireFreshGps());
      if (!activeGps) {
        setAuthError("يجب تفعيل الموقع الجغرافي (GPS) للمتابعة.");
        return;
      }
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify-owner-otp",
          code: ownerOtpCode.trim(),
          clientGps: activeGps,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setAuthError(data.error || "كود التحقق غير صحيح");
        return;
      }
      try {
        sessionStorage.setItem("sofra_admin_active", "1");
      } catch {
        // ignore
      }
      setLockoutSec(0);
      setOwnerOtpStep("idle");
      setOwnerOtpCode("");
      await fetchDashboard(data.username || "", "");
    } finally {
      setOwnerOtpLoading(false);
    }
  };

  const [testingAi, setTestingAi] = useState(false);

  const handleTestAiProviders = async () => {
    setTestingAi(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "test-ai-providers" }),
      });
      const data = await res.json();
      if (res.ok && data.aiProviders) {
        setHealth((prev) => (prev ? { ...prev, aiProviders: data.aiProviders } : prev));
        showToast("تم اختبار جميع محركات الذكاء الاصطناعي ✓");
      }
    } finally {
      setTestingAi(false);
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

  const handleSendAi = async (e?: React.FormEvent, customText?: string) => {
    e?.preventDefault();
    const q = (customText ?? aiInput).trim();
    if (!q || aiLoading) return;
    const nextHistory = [
      ...aiMessages,
      { role: "user" as const, text: q, createdAt: new Date().toISOString() },
    ];
    setAiMessages(nextHistory);
    if (!customText) setAiInput("");
    setAiLoading(true);
    try {
      const res = await fetch("/api/admin-ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ message: q, history: aiMessages }),
      });
      const data = await res.json();
      if (!res.ok || !data.reply) {
        setAiMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            text: data?.reply || "تعذر الاتصال بمستشار المطور الآن، حاول مرة تانية.",
            createdAt: new Date().toISOString(),
            isError: true,
            retryPrompt: q,
          },
        ]);
        return;
      }
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: data.reply,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setAiMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          text: "تعذر الاتصال بمستشار المطور الآن، حاول مرة تانية.",
          createdAt: new Date().toISOString(),
          isError: true,
          retryPrompt: q,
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
    const submitRecovery = async (
      lat?: number,
      lng?: number,
      accuracyMeters?: number
    ) => {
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
          clientGps:
            typeof lat === "number" && typeof lng === "number"
              ? {
                  lat,
                  lng,
                  accuracyMeters: accuracyMeters ?? 0,
                  capturedAtIso: new Date().toISOString(),
                }
              : gpsPayload ?? undefined,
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
        (pos) => submitRecovery(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy),
        () => submitRecovery(gpsPayload?.lat, gpsPayload?.lng, gpsPayload?.accuracyMeters),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    } else {
      await submitRecovery(gpsPayload?.lat, gpsPayload?.lng, gpsPayload?.accuracyMeters);
    }
  };

  const handleUpdateRestaurant = async (
    slug: string,
    patch: {
      plan?: PlanTier;
      isOpen?: boolean;
      isSuspended?: boolean;
      featureOverrides?: AdminRestaurantRow["featureOverrides"];
      addMonths?: number;
      setDays?: number;
      adjustDays?: number;
      setEndsAtIso?: string;
    }
  ) => {
    setRestaurants((prev) =>
      prev.map((r) => {
        if (r.slug !== slug) return r;
        const nextPlan = patch.plan ?? r.plan;
        let nextEndsAt: number | null | undefined = r.subscriptionEndsAt;
        if (nextPlan === "free") {
          nextEndsAt = null;
        } else if (typeof patch.setEndsAtIso === "string" && patch.setEndsAtIso.trim()) {
          const parsed = Date.parse(patch.setEndsAtIso);
          if (Number.isFinite(parsed)) nextEndsAt = parsed;
        } else if (typeof patch.setDays === "number") {
          nextEndsAt = Date.now() + Math.max(0, patch.setDays) * 86400000;
        } else if (typeof patch.adjustDays === "number") {
          const base = r.subscriptionEndsAt && r.subscriptionEndsAt > Date.now() ? r.subscriptionEndsAt : Date.now();
          nextEndsAt = Math.max(Date.now(), base + patch.adjustDays * 86400000);
        } else if (patch.addMonths) {
          const base = r.subscriptionEndsAt && r.subscriptionEndsAt > Date.now() ? r.subscriptionEndsAt : Date.now();
          nextEndsAt = base + patch.addMonths * 30 * 86400000;
        } else if (patch.plan && !nextEndsAt) {
          nextEndsAt = Date.now() + 30 * 86400000;
        }
        return {
          ...r,
          ...(patch.plan ? { plan: patch.plan } : {}),
          ...(typeof patch.isOpen === "boolean" ? { isOpen: patch.isOpen } : {}),
          ...(typeof patch.isSuspended === "boolean" ? { isSuspended: patch.isSuspended } : {}),
          ...(patch.featureOverrides
            ? { featureOverrides: { ...(r.featureOverrides || {}), ...patch.featureOverrides } }
            : {}),
          subscriptionEndsAt: nextEndsAt,
        };
      })
    );

    if (patch.plan === "free") {
      showToast("تم التحويل لباقة Starter (مجانية بدون مدة أيام) ✓");
    } else if (typeof patch.setDays === "number") {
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
      },
      body: JSON.stringify({ slug, ...patch }),
    });
    if (!res.ok) {
      showToast("حدث خطأ أثناء الحفظ في السيرفر");
      fetchDashboard(username, password, true);
    }
  };

  const confirmDeleteRestaurant = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const targetSlug = deleteTarget.slug;
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "soft-delete", slug: targetSlug }),
      });
      if (res.ok) {
        setRestaurants((prev) => prev.filter((r) => r.slug !== targetSlug));
        setDeleteTarget(null);
        showToast("تم نقل المطعم إلى سلة المحذوفات الآمنة (أرشيف 30 يوماً) ✓");
        fetchDashboard(undefined, undefined, true);
      } else {
        showToast("تعذر أرشفة المطعم، حاول مرة أخرى");
      }
    } finally {
      setDeleting(false);
    }
  };

  const adminPostAction = async (payload: Record<string, unknown>, successMsg: string) => {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      showToast(successMsg);
      await fetchDashboard(undefined, undefined, true);
    } else {
      const d = await res.json().catch(() => ({}));
      showToast(d.error || "تعذر تنفيذ العملية");
    }
  };

  const handleCompactAll = async () => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(`هل تريد ضغط وتنظيف جميع المطاعم (${restaurants.length}) وإيصالات التحويل المنتهية الآن؟`)
    ) {
      return;
    }
    setCleaningDb(true);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "compact-all" }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(
          `تم ضغط الكل (مضغوط: ${data.stats?.trimmedTenants || 0} • تالف: ${data.stats?.deletedCorrupt || 0} • إيصالات منظفة: ${data.stats?.proofsCleaned || 0})`
        );
        fetchDashboard(username, password, true);
      }
    } finally {
      setCleaningDb(false);
    }
  };

  const handleCompressTenant = async (slug: string) => {
    setCompressingSlug(slug);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "compress-tenant", slug }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        showToast(`تم ضغط بيانات المطعم (${data.beforeKb} KB ← ${data.afterKb} KB) ✓`);
        fetchDashboard(username, password, true);
      }
    } finally {
      setCompressingSlug(null);
    }
  };

  const exportRestaurantsCsv = () => {
    const headers = [
      "اسم المطعم",
      "الرابط",
      "المدينة",
      "الباقة",
      "الحالة",
      "الأيام المتبقية",
      "رقم الموبايل",
      "البريد الإلكتروني",
      "عدد الأصناف",
      "عدد الموظفين",
      "عدد الطلبات",
      "إجمالي المبيعات (ج.م)",
      "حجم الداتابيز (KB)",
      "آخر تحديث",
    ];
    const escapeCell = (val: unknown) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const rows = restaurants.map((r) => {
      const rem = r.plan === "free" ? "مجانية" : (getRemainingDays(r.subscriptionEndsAt) ?? "غير محدد");
      return [
        r.nameAr,
        `/${r.slug}`,
        r.city,
        PLAN_LABELS[r.plan]?.label || r.plan,
        r.isSuspended ? "معلّق" : "نشط",
        rem,
        r.ownerPhone || "",
        r.ownerEmail || "",
        r.itemsCount,
        r.staffCount,
        r.ordersCount,
        r.gmv.toFixed(0),
        r.rowSizeKb ?? 0,
        r.updatedAt ? new Date(r.updatedAt).toLocaleString("ar-EG") : "",
      ]
        .map(escapeCell)
        .join(",");
    });
    const csv = "\uFEFF" + [headers.map(escapeCell).join(","), ...rows].join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `SofraOS-Restaurants-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("تم تحميل تقرير Excel / CSV بالكامل ✓");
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
        showToast("تم تجهيز الشعار — اضغط حفظ الإعدادات لتثبيته ✓");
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
          paymentNumber: editPayNumber.trim() || INSTAPAY_NUMBER,
          walletNumber: editWalletNumber.trim() || DEV_WHATSAPP,
          instapayHandle: editInstapay.trim(),
          paymentName: editPayName.trim() || OWNER_NAME_AR,
          allowRegistrations: allowRegs,
        }),
      });
      if (res.ok) {
        const nextU = editUser.trim() || username;
        setUsername(nextU);
        setPassword("");
        setEditPass("");
        setEditNewPin("");
        try {
          sessionStorage.removeItem("sofra_super_admin_creds");
          sessionStorage.setItem("sofra_admin_active", "1");
        } catch {
          // ignore
        }
        showToast("تم حفظ إعدادات المطور والأمان بنجاح ✓");
        await fetchDashboard(nextU, "", true);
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

  const handleSendOwnerResetCode = async (slug: string, nameAr: string) => {
    setSupportActionLoading(`rst-${slug}`);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send-owner-reset-code", slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        showToast(data.error || "تعذر إرسال كود إعادة التعيين");
        return;
      }
      showToast(
        data.devCode
          ? `تم توليد كود التعيين (${data.devCode}) — وضع التطوير`
          : `تم إرسال كود إعادة التعيين إلى ${data.ownerEmail} (${nameAr}) ✓`
      );
      await fetchDashboard(undefined, undefined, true);
    } finally {
      setSupportActionLoading(null);
    }
  };

  const handleGenerateOwnerTempPassword = async (slug: string) => {
    setSupportActionLoading(`tmp-${slug}`);
    try {
      const res = await fetch("/api/admin", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "generate-owner-temp-password", slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok || !data.tempPassword) {
        showToast(data.error || "تعذر توليد كلمة المرور المؤقتة");
        return;
      }
      setTempPasswordModal({
        restaurantName: data.restaurantName || slug,
        tempPassword: data.tempPassword,
        ownerEmail: data.ownerEmail || "",
        ownerPhone: data.ownerPhone || "",
      });
      await fetchDashboard(undefined, undefined, true);
    } finally {
      setSupportActionLoading(null);
    }
  };

  const getFilteredSecurityEvents = () => {
    if (secEventFilter === "all") return securityEvents;
    if (secEventFilter === "admin_login") {
      return securityEvents.filter((ev) => ev.event_type.startsWith("admin_"));
    }
    return securityEvents.filter((ev) => ev.event_type === secEventFilter);
  };

  const sanitizeCsvCell = (val: unknown): string => {
    const raw = String(val ?? "").replace(/\r?\n/g, " ");
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleExportSecurityCsv = () => {
    const rows = getFilteredSecurityEvents();
    const header = ["id", "created_at_cairo", "event_type", "tenant_slug", "details"].join(",");
    const lines = rows.map((ev) => {
      const cairoTime = new Date(ev.created_at).toLocaleString("en-GB", {
        timeZone: "Africa/Cairo",
        hour12: false,
      });
      return [
        sanitizeCsvCell(ev.id),
        sanitizeCsvCell(cairoTime),
        sanitizeCsvCell(ev.event_type),
        sanitizeCsvCell(ev.tenant_slug || ""),
        sanitizeCsvCell(ev.details || ""),
      ].join(",");
    });
    const blob = new Blob(["\uFEFF" + [header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sofra-security-events-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportSecurityJson = () => {
    const rows = getFilteredSecurityEvents();
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sofra-security-events-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleLogout = async () => {
    try {
      sessionStorage.removeItem("sofra_super_admin_creds");
      sessionStorage.removeItem("sofra_admin_active");
      localStorage.removeItem("sofra_super_admin_creds");
      await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "logout" }),
      });
    } catch {
      // ignore
    }
    setAuthed(false);
    setSettingsUnlocked(false);
    setPassword("");
  };

  const isDemoOrTestTenant = (r: AdminRestaurantRow) =>
    r.slug === "nile-grill" || Boolean(r.isDemo || r.is_demo || r.isTest || r.is_test);
  const liveRestaurants = restaurants.filter((r) => !isDemoOrTestTenant(r));
  const totalGmv = liveRestaurants.reduce((s, r) => s + r.gmv, 0);
  const totalOrders = liveRestaurants.reduce((s, r) => s + r.ordersCount, 0);
  const expiringSoonCount = liveRestaurants.filter((r) => {
    if (r.plan === "free") return false;
    const rem = getRemainingDays(r.subscriptionEndsAt);
    return rem !== null && rem <= 5;
  }).length;

  const filteredRestaurants = restaurants.filter((r) => {
    if (restFilter === "free" && r.plan !== "free") return false;
    if (restFilter === "growth" && r.plan !== "growth") return false;
    if (restFilter === "business" && r.plan !== "business") return false;
    if (restFilter === "grace" && !r.lifecycle?.inGracePeriod) return false;
    if (restFilter === "expiring" && !r.lifecycle?.expiringSoon) return false;
    if (restFilter === "limit" && !r.atStarterLimit) return false;
    if (restFilter === "suspended" && !r.isSuspended) return false;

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
      <div className="min-h-screen bg-[#040807] text-zinc-100 flex flex-col items-center justify-center p-4 relative overflow-hidden">
        <style>{`
          @keyframes sofraOrbDriftA {
            0%, 100% { transform: translate3d(-4%, -2%, 0) scale(1); opacity: 0.72; }
            50% { transform: translate3d(5%, 4%, 0) scale(1.08); opacity: 0.95; }
          }
          @keyframes sofraOrbDriftB {
            0%, 100% { transform: translate3d(4%, 3%, 0) scale(1.04); opacity: 0.65; }
            50% { transform: translate3d(-5%, -4%, 0) scale(0.96); opacity: 0.9; }
          }
          @keyframes sofraGridShimmer {
            0%, 100% { opacity: 0.045; }
            50% { opacity: 0.085; }
          }
          .sofra-orb-a { animation: sofraOrbDriftA 18s ease-in-out infinite; will-change: transform, opacity; }
          .sofra-orb-b { animation: sofraOrbDriftB 22s ease-in-out infinite; will-change: transform, opacity; }
          .sofra-grid-shimmer { animation: sofraGridShimmer 10s ease-in-out infinite; will-change: opacity; }
          @media (prefers-reduced-motion: reduce) {
            .sofra-orb-a, .sofra-orb-b, .sofra-grid-shimmer { animation: none !important; }
          }
        `}</style>

        {/* Animated Executive Grid & Emerald/Gold Ambient Orbs */}
        <div
          className="pointer-events-none fixed inset-0 sofra-grid-shimmer"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.65) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.65) 1px, transparent 1px)",
            backgroundSize: "38px 38px",
          }}
        />
        <div className="pointer-events-none fixed inset-0 overflow-hidden">
          <div className="sofra-orb-a absolute -top-28 left-1/3 h-96 w-96 rounded-full bg-emerald-500/15 blur-[120px]" />
          <div className="sofra-orb-b absolute -bottom-24 right-1/4 h-88 w-88 rounded-full bg-amber-400/14 blur-[125px]" />
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-72 w-72 rounded-full bg-emerald-900/15 blur-[110px]" />
        </div>

        {/* Restricted Access Top Badge */}
        <div className="relative mb-4 inline-flex items-center gap-2 rounded-full border border-rose-500/35 bg-rose-500/10 backdrop-blur-xl px-4 py-1.5 text-[11px] font-black text-rose-300 shadow-[0_0_24px_rgba(244,63,94,0.15)]">
          <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
          <span>منطقة محظورة • مصرح لمالك ومطور المنصة فقط</span>
        </div>

        {/* Glowing Border Wrapper */}
        <div className="relative w-full max-w-md rounded-3xl p-[1px] bg-gradient-to-br from-emerald-400/40 via-amber-300/35 to-amber-500/40 shadow-[0_32px_90px_rgba(0,0,0,0.85),0_0_36px_rgba(16,185,129,0.12)]">
          <div className="w-full rounded-[23px] bg-[#080D0C]/92 backdrop-blur-xl p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <SofraBrandLogo className="h-12 w-12" />
                <div className="min-w-0 space-y-1.5">
                  <h1 className="text-lg font-black text-white whitespace-nowrap leading-none">
                    لوحة تحكم المطور
                  </h1>
                  <div className="flex items-center gap-2 flex-nowrap">
                    <span className="font-agoka text-base leading-normal overflow-visible py-0.5 text-amber-300 whitespace-nowrap drop-shadow-[0_0_10px_rgba(251,191,36,0.45)]">
                      {OWNER_NAME_EN}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[9.5px] font-black text-emerald-300 whitespace-nowrap shrink-0 leading-none">
                      <span>مدير المنصة</span>
                      <BadgeCheck className="h-3 w-3 text-emerald-400 -mt-0.5" />
                    </span>
                  </div>
                </div>
              </div>
              <Link
                href="/"
                aria-label="العودة للرئيسية"
                className="shrink-0 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-400 hover:text-white transition"
              >
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

          {checkingSession ? (
            <div className="py-8 flex flex-col items-center justify-center gap-3 text-center">
              <RefreshCw className="h-6 w-6 text-emerald-400 animate-spin" />
              <p className="text-xs font-bold text-zinc-300">جاري التحقق من الجلسة النشطة...</p>
            </div>
          ) : gpsGateStatus !== "granted" ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/35 p-5 space-y-3 text-center">
                <div className="mx-auto h-12 w-12 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-emerald-500/20 to-amber-500/20 flex items-center justify-center text-amber-300 shadow-[0_0_24px_rgba(16,185,129,0.2)]">
                  <LocateFixed className="h-6 w-6" />
                </div>
                <h2 className="text-base font-black text-white">
                  التحقق الإلزامي من الموقع الجغرافي
                </h2>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  تُرسل الإحداثيات فقط مع تنبيهات أمان تسجيل الدخول لتوثيق الجلسة وحماية حساب المالك.
                </p>
              </div>

              {gpsGateStatus === "blocked" ? (
                <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-4 space-y-3 text-center">
                  <p className="text-xs font-black text-rose-300">
                    {gpsGateError || "تم حظر الوصول لعدم تفعيل الموقع الجغرافي."}
                  </p>
                  {gpsOsOff ? (
                    <button
                      type="button"
                      onClick={handleRequestGpsGate}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      <LocateFixed className="h-3.5 w-3.5" />
                      <span>إعادة المحاولة بعد تفعيل الموقع</span>
                    </button>
                  ) : (
                    <p className="text-[11px] text-zinc-300 leading-relaxed">
                      لإعادة التفعيل: اضغط على أيقونة القفل بجانب رابط الموقع في شريط العنوان واسمح بإذن الموقع (Location)، ثم أعد فتح الصفحة. جاري التحويل...
                    </p>
                  )}
                </div>
              ) : (
                <button
                  type="button"
                  disabled={gpsGateStatus === "requesting"}
                  onClick={handleRequestGpsGate}
                  className="w-full rounded-xl bg-gradient-to-r from-emerald-500 via-emerald-400 to-amber-400 py-3.5 text-sm font-black text-zinc-950 shadow-xl shadow-emerald-500/20 hover:brightness-110 transition flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <MapPin className="h-4 w-4" />
                  <span>
                    {gpsGateStatus === "requesting"
                      ? "جاري تحديد الموقع..."
                      : "تفعيل الموقع والمتابعة"}
                  </span>
                </button>
              )}
            </div>
          ) : !recoverMode ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {gpsPayload && (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
                  <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                  <span>تم توثيق الموقع — دقة ±{Math.round(gpsPayload.accuracyMeters)} م</span>
                </div>
              )}
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">اسم المستخدم</label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Username"
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-3 text-sm text-white outline-none focus:border-amber-400 transition"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-300 block mb-1.5">كلمة المرور</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-3 text-sm text-white outline-none focus:border-amber-400 transition"
                />
              </div>

              {lockoutSec > 0 && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span>قفل مؤقت لحماية الحساب (429)</span>
                    <span className="font-mono text-amber-300" dir="ltr">
                      {String(Math.floor(lockoutSec / 60)).padStart(2, "0")}:
                      {String(lockoutSec % 60).padStart(2, "0")}
                    </span>
                  </div>
                  <p className="text-[11px] text-amber-200/80 font-normal">
                    يمكنك الدخول فوراً عبر Google أو كود البريد (Email OTP) أو رابط فك القفل المرسل لبريدك.
                  </p>
                </div>
              )}

              {authError && (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-bold text-rose-300">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || lockoutSec > 0}
                className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3.5 text-sm font-black text-zinc-950 shadow-xl shadow-amber-500/20 hover:brightness-110 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {lockoutSec > 0
                    ? `مقفول مؤقتاً (${Math.floor(lockoutSec / 60)}:${String(lockoutSec % 60).padStart(2, "0")})`
                    : loading
                    ? "جاري التحقق..."
                    : "دخول المطور الآمن"}
                </span>
              </button>

              <div className="rounded-xl border border-sky-500/25 bg-sky-500/[0.06] p-3 space-y-2.5">
                {ownerOtpStep === "idle" ? (
                  <button
                    type="button"
                    disabled={ownerOtpLoading}
                    onClick={handleRequestOwnerOtp}
                    className="w-full rounded-lg border border-sky-400/35 bg-sky-500/15 py-2 text-xs font-black text-sky-200 hover:bg-sky-500/25 transition disabled:opacity-60"
                  >
                    {ownerOtpLoading ? "جاري إرسال الكود..." : "إرسال كود دخول لبريد المالك (Email OTP)"}
                  </button>
                ) : (
                  <div className="space-y-2">
                    <p className="text-[11px] text-sky-200 font-bold">
                      تم إرسال كود من 6 أرقام إلى <span dir="ltr">{ownerOtpMasked}</span> (صالح 5 دقائق)
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={ownerOtpCode}
                        onChange={(e) => setOwnerOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="000000"
                        dir="ltr"
                        className="flex-1 rounded-lg border border-white/15 bg-black/60 px-3 py-2 text-center font-mono text-sm tracking-[0.3em] text-white outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        disabled={ownerOtpLoading || ownerOtpCode.length !== 6}
                        onClick={handleVerifyOwnerOtp}
                        className="rounded-lg bg-sky-400 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-50"
                      >
                        تأكيد
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleAdminLogin}
                className="w-full rounded-xl border border-white/15 bg-white text-zinc-950 py-3 text-xs sm:text-sm font-black hover:bg-zinc-100 transition flex items-center justify-center gap-2 shadow-md disabled:opacity-60"
              >
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                  />
                </svg>
                <span>{loading ? "جاري التحقق..." : "الدخول السريع بحساب Google"}</span>
              </button>

              <div className="pt-1 text-center">
                <button
                  type="button"
                  onClick={() => setRecoverMode(true)}
                  className="inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-[11px] sm:text-xs font-bold text-amber-300/90 hover:text-amber-200 py-1 max-w-full transition"
                >
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  <span>نسيت كلمة المرور؟ استرداد بمفتاح المالك / GPS</span>
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={handleRecover} className="space-y-3.5">
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-200 leading-relaxed">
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
                  className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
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
                  className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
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
                  className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                />
              </div>

              {recMsg && (
                <div className="rounded-xl border border-white/15 bg-white/5 p-3 text-xs font-bold text-amber-200">
                  {recMsg}
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 rounded-xl bg-amber-400 py-3 text-xs font-black text-zinc-950 hover:bg-amber-300 transition"
                >
                  {loading ? "جاري التحقق..." : "استرداد وتحديث"}
                </button>
                <button
                  type="button"
                  onClick={() => setRecoverMode(false)}
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-300"
                >
                  رجوع
                </button>
              </div>
            </form>
          )}
          </div>
        </div>
      </div>
    );
  }

  const headerLogoSrc = editAvatar || settings?.ownerAvatarUrl || "/images/logo.jpg";
  const aiOrbAvatarSrc = "/images/mena-avatar.jpg";

  const navItems: Array<{ id: AdminTab; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "overview", label: "نظرة عامة والأنظمة", shortLabel: "الرئيسية", icon: LayoutDashboard },
    { id: "restaurants", label: `المطاعم المسجلة (${restaurants.length})`, shortLabel: "المطاعم", icon: Store },
    { id: "subscriptions", label: "تعديل مدد الاشتراكات", shortLabel: "المدد", icon: Crown },
    { id: "finance", label: `المالية والتحويلات (${financeData.pendingBillingCount})`, shortLabel: "المالية", icon: Coins },
    { id: "plans", label: "الباقات والـ Kill Switch", shortLabel: "الباقات", icon: Sliders },
    { id: "support", label: "الدعم والبث والمندوبين", shortLabel: "الدعم", icon: MessageSquare },
    { id: "archive", label: `الأرشيف والتدقيق (${archivedTenants.length})`, shortLabel: "الأرشيف", icon: RotateCcw },
    { id: "settings", label: "إعدادات المطور والأمان", shortLabel: "الإعدادات", icon: ShieldCheck },
  ];

  return (
    <div className="min-h-screen bg-[#09090b] text-zinc-100 pb-24 lg:pb-12 relative overflow-x-clip">
      {/* Subtle Executive Background Grid & Glow */}
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.03]"
        style={{
          backgroundImage:
            "linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute -top-40 right-1/4 h-96 w-96 rounded-full bg-amber-500/[0.05] blur-[160px]" />
        <div className="absolute top-1/2 -left-24 h-80 w-80 rounded-full bg-sky-500/[0.05] blur-[160px]" />
      </div>

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.15 }}
            className="fixed top-20 left-1/2 -translate-x-1/2 z-50 rounded-xl border border-emerald-400/40 bg-emerald-950/95 backdrop-blur-xl px-4 py-2 text-xs font-black text-emerald-200 shadow-2xl whitespace-nowrap"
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

      {/* Floating Centered Glassmorphic Header (2-row on mobile < md, crisp single-row on >= md) */}
      <header className="sticky top-2 sm:top-3 z-40 mx-auto max-w-[1600px] px-2.5 sm:px-6">
        <div className="rounded-2xl border border-white/15 border-t-white/25 bg-[#0C0E14]/85 px-3 sm:px-5 py-2 sm:py-2.5 backdrop-blur-2xl shadow-[0_18px_45px_rgba(0,0,0,0.65),inset_0_1px_0_rgba(255,255,255,0.12)]">
          {/* Row 1 (All screens) */}
          <div className="flex items-center justify-between gap-2 sm:gap-3">
            {/* Right: Brand Crest + SofraWordmark (+ Desktop title/role) */}
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="relative group shrink-0"
                title="شعار المنصة"
              >
                {editAvatar || settings?.ownerAvatarUrl ? (
                  <>
                    <span className="absolute -inset-1 rounded-full bg-amber-500/20 blur-md" />
                    <div className="relative h-9 w-9 sm:h-11 sm:w-11 overflow-hidden flex items-center justify-center rounded-full border border-amber-400/40">
                      <img src={headerLogoSrc} alt="Sofra" className="h-full w-full object-cover" />
                    </div>
                  </>
                ) : (
                  <SofraBrandLogo className="h-9 w-9 sm:h-11 sm:w-11 md:h-12 md:w-12" />
                )}
                <span className="absolute inset-0 rounded-full bg-black/55 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                  <Camera className="h-3.5 w-3.5 text-amber-300" />
                </span>
              </button>

              <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0">
                <SofraWordmark className="text-[18px] sm:text-[21px] md:text-[23px] -translate-y-[0.06em] shrink-0" />

                <div className="hidden md:block h-8 w-px bg-white/15 shrink-0" />

                <div className="hidden md:flex min-w-fit flex-col gap-1.5 border-r border-amber-500/15 pr-4">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h1 className="text-xs sm:text-sm font-black tracking-tight bg-gradient-to-l from-white via-zinc-100 to-amber-200 bg-clip-text text-transparent whitespace-nowrap leading-none">
                      لوحة تحكم المطور
                    </h1>
                    <span className="w-fit inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 whitespace-nowrap">
                      <LivePulseDot size="sm" />
                      مباشر
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5 flex-nowrap pt-0.5 overflow-visible">
                    <span className="font-agoka text-xs sm:text-sm leading-[1.6] overflow-visible py-1 text-amber-300 drop-shadow-[0_1px_6px_rgba(245,158,11,0.22)] font-bold tracking-wide whitespace-nowrap">
                      Mina Emad
                    </span>
                    <span className="h-3.5 w-px bg-amber-400/25 shrink-0" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-300 whitespace-nowrap">
                      <span>مدير المنصة</span>
                      <BadgeCheck className="h-3.5 w-3.5 text-emerald-400 drop-shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Center: Clean Nav Links (Wide Desktop only; Sidebar handles lg) */}
            <nav className="hidden xl:flex items-center gap-5 text-xs font-bold text-zinc-300">
              {navItems.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`transition-colors ${
                    activeTab === tab.id ? "text-amber-400 font-black" : "hover:text-amber-400"
                  }`}
                >
                  {tab.shortLabel}
                </button>
              ))}
            </nav>

            {/* Left: Actions */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <div className="hidden sm:block">
                <PwaInstallButton />
              </div>
              <Link
                href="/"
                className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.06] p-2 text-zinc-300 hover:bg-white/10 hover:text-white transition shrink-0"
                title="العودة للموقع"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
              <button
                type="button"
                onClick={() => fetchDashboard(username, password)}
                className="flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.06] p-2 sm:px-3 sm:py-2 text-[11px] font-bold text-zinc-200 hover:bg-white/10 transition shrink-0"
                title="تحديث البيانات"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin text-amber-400" : "text-amber-400"}`} />
                <span className="hidden sm:inline">تحديث</span>
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-2.5 sm:px-3.5 py-2 text-[11px] sm:text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition shrink-0 whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" />
                <span>خروج</span>
              </button>
            </div>
          </div>

          {/* Row 2 (Mobile < md slim sub-strip) */}
          <div className="md:hidden flex items-center justify-between gap-2 pt-2 mt-2 border-t border-white/10">
            <div className="flex items-center gap-1.5 min-w-0 overflow-visible">
              <LivePulseDot size="sm" />
              <span className="text-[11px] font-black text-white whitespace-nowrap">
                لوحة تحكم المطور
              </span>
              <span className="h-3 w-px bg-white/15 shrink-0" aria-hidden="true" />
              <span className="font-agoka text-[11px] leading-[1.6] overflow-visible py-0.5 font-bold text-amber-300 truncate min-w-0">
                Mina Emad
              </span>
              <span className="h-3 w-px bg-white/15 shrink-0" aria-hidden="true" />
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-1.5 py-0.5 text-[9.5px] font-bold text-emerald-300 whitespace-nowrap shrink-0">
                <span>مدير المنصة</span>
                <BadgeCheck className="h-3 w-3 text-emerald-400 shrink-0" />
              </span>
            </div>
            <VersionBadge inline />
          </div>
        </div>
      </header>

      {/* Main Executive Workspace */}
      <div className="relative mx-auto max-w-[1600px] px-3 sm:px-6 pt-6 sm:pt-8 grid gap-6 lg:grid-cols-12 items-start">
        {/* Fixed Right Sidebar (Desktop) */}
        <aside className="hidden lg:flex lg:col-span-3 xl:col-span-2 lg:sticky lg:top-24 flex-col gap-1.5 rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-2xl p-2.5 shadow-[0_20px_50px_rgba(0,0,0,0.45)]">
          <p className="px-3 py-2 text-xs font-black text-zinc-400 border-b border-white/5 mb-1">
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
                className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm font-bold transition ${
                  active
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 font-black shadow-lg shadow-amber-500/15"
                    : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </span>
                {tab.id === "settings" && !settingsUnlocked && <Lock className="h-3.5 w-3.5 opacity-60" />}
              </button>
            );
          })}
        </aside>

        {/* Instant Snappy Content Area (No slow exit/jump lag) */}
        <main className="lg:col-span-9 xl:col-span-10 min-w-0 pb-28 md:pb-10 lg:pb-16">
          <motion.div
            key={activeTab}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14 }}
            className="space-y-6"
          >
            {/* TAB 1: OVERVIEW & SYSTEM HEALTH */}
            {activeTab === "overview" && (
              <div className="space-y-6">
                <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
                  {[
                    {
                      title: "المطاعم المسجلة",
                      value: liveRestaurants.length,
                      sub: "نشطة على المنصة (بدون التجريبي)",
                      icon: Store,
                      accent: "text-white",
                    },
                    {
                      title: "إجمالي الطلبات",
                      value: totalOrders,
                      sub: "عبر كل المطاعم",
                      icon: ShoppingBag,
                      accent: "text-amber-400",
                    },
                    {
                      title: "إجمالي المبيعات (GMV)",
                      value: `${totalGmv.toFixed(0)} ج.م`,
                      sub: "قيمة الأوردرات الكلية",
                      icon: TrendingUp,
                      accent: "text-emerald-400",
                    },
                    {
                      title: "اشتراكات تحتاج متابعة",
                      value: expiringSoonCount,
                      sub: expiringSoonCount > 0 ? "قريبة من الانتهاء (≤ 5 أيام)" : "كل الاشتراكات مستقرة",
                      icon: CalendarClock,
                      accent: expiringSoonCount > 0 ? "text-rose-400" : "text-emerald-400",
                    },
                  ].map((kpi) => {
                    const Icon = kpi.icon;
                    return (
                      <div
                        key={kpi.title}
                        className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-xl p-3.5 sm:p-5 shadow-[0_14px_35px_rgba(0,0,0,0.4)] min-w-0"
                      >
                        <div className="flex items-start justify-between gap-1.5 sm:gap-2">
                          <p className="text-[11px] sm:text-xs font-bold text-zinc-400 min-w-0 leading-snug">{kpi.title}</p>
                          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-400/25 px-1.5 sm:px-2.5 py-0.5 text-[9px] font-black text-emerald-300">
                              <LivePulseDot size="sm" />
                              <span className="hidden sm:inline">مباشر</span>
                            </span>
                            <Icon className={`h-4 w-4 shrink-0 ${kpi.accent}`} />
                          </div>
                        </div>
                        <p className={`text-xl sm:text-3xl font-black mt-2 tabular-nums ${kpi.accent}`}>{kpi.value}</p>
                        <p className="text-[10px] sm:text-[11px] text-zinc-500 mt-1">{kpi.sub}</p>
                      </div>
                    );
                  })}
                </div>

                <section className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-xl p-4 sm:p-6 shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
                  <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
                    <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                      <Sparkles className="h-4 w-4 text-amber-400" />
                      <span>حالة الأنظمة والخدمات المربوطة</span>
                    </h2>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCompactAll}
                        disabled={cleaningDb}
                        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[10px] font-black text-amber-300 hover:bg-amber-500/20 transition"
                      >
                        <Database className={`h-3 w-3 ${cleaningDb ? "animate-spin" : ""}`} />
                        <span>{cleaningDb ? "جاري ضغط الكل..." : "ضغط الكل الآن"}</span>
                      </button>
                      <span className="w-fit inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/30 px-3 py-1 text-[10px] font-black text-emerald-300">
                        <LivePulseDot size="sm" />
                        مراقبة حية • مباشر
                      </span>
                    </div>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {[
                      {
                        name: "قاعدة بيانات Supabase",
                        ok: health?.supabase,
                        desc: health?.supabase ? "متصل وشغال لحظياً (Realtime + 20s Fallback)" : "غير مفعلة",
                      },
                      (() => {
                        const geminiLive = health?.aiProviders?.find((p) => p.provider === "gemini");
                        const isConnected = geminiLive?.status === "connected";
                        const isFailed =
                          geminiLive?.status === "failed" || geminiLive?.status === "rate_limited";
                        return {
                          name: "محرك Gemini AI",
                          ok: Boolean(health?.gemini && isConnected),
                          desc: !health?.gemini
                            ? "مفتاح غير مضاف — أضف GEMINI_API_KEY في البيئة"
                            : isConnected
                            ? `متصل (${geminiLive.model}${geminiLive.latencyMs ? ` • ${geminiLive.latencyMs}ms` : ""})`
                            : isFailed
                            ? `فشل (${geminiLive.httpStatus || "ERR"}): ${geminiLive.error || "تعذر الاتصال"}`
                            : "مفتاح مضاف — اضغط «اختبار كل المحركات الآن» للتحقق",
                        };
                      })(),
                      {
                        name: "Firebase SMS OTP (اختياري)",
                        ok: true,
                        desc: health?.firebaseOtp
                          ? "مفعل (رسائل SMS حقيقية)"
                          : "اختياري (النظام يعتمد Email OTP حالياً)",
                      },
                      {
                        name: "تنبيهات الأمان بالإيميل",
                        ok: health?.emailAlertsConfigured && Boolean(settings?.alertEmail),
                        desc:
                          health?.emailAlertsConfigured && settings?.alertEmail
                            ? `مفعلة على ${settings.alertEmail.replace(/(^[^@]{2})[^@]*(@.*$)/, "$1****$2")}`
                            : "أضف إيميلك في الأمان + GMAIL_APP_PASSWORD في Vercel",
                      },
                    ].map((item) => (
                      <div
                        key={item.name}
                        className={`rounded-xl border p-3.5 flex items-start gap-3 ${
                          item.ok
                            ? "border-emerald-500/25 bg-emerald-500/[0.06]"
                            : "border-amber-500/25 bg-amber-500/[0.05]"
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

                  {/* Multi-Provider AI Engine Live Status & Test Button */}
                  <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-xs font-black text-white">
                          حالة محركات الذكاء الاصطناعي (Multi-Provider Failover)
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          يتحول النظام تلقائياً للمحرك الاحتياطي إذا تعطل الأساسي أو انتهت حصته
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={testingAi}
                        onClick={handleTestAiProviders}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-[11px] font-black text-amber-300 hover:bg-amber-500/25 transition disabled:opacity-50"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${testingAi ? "animate-spin" : ""}`} />
                        <span>{testingAi ? "جاري الاختبار..." : "اختبار كل المحركات الآن"}</span>
                      </button>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                      {(health?.aiProviders || []).map((p) => (
                        <div
                          key={p.provider}
                          className={`rounded-xl border p-3 text-xs space-y-1 ${
                            p.status === "connected"
                              ? "border-emerald-500/35 bg-emerald-500/10"
                              : p.status === "untested"
                              ? "border-amber-500/30 bg-amber-500/10"
                              : p.status === "unconfigured"
                              ? "border-white/10 bg-white/[0.03]"
                              : "border-rose-500/40 bg-rose-500/10"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-mono font-black uppercase text-white">{p.provider}</span>
                            <span
                              className={`text-[10px] font-black text-left ${
                                p.status === "connected"
                                  ? "text-emerald-300"
                                  : p.status === "untested"
                                  ? "text-amber-300"
                                  : p.status === "unconfigured"
                                  ? "text-zinc-400"
                                  : "text-rose-300"
                              }`}
                            >
                              {p.status === "connected"
                                ? `متصل ✓${p.latencyMs ? ` (${p.latencyMs}ms)` : ""}`
                                : p.status === "untested"
                                ? "مفتاح مضاف — اضغط اختبار"
                                : p.status === "rate_limited"
                                ? "فشل (429)"
                                : p.status === "unconfigured"
                                ? "مفتاح غير مضاف"
                                : `فشل (${p.httpStatus || "ERR"})`}
                            </span>
                          </div>
                          <p className="text-[10px] font-mono text-zinc-400 truncate">{p.model}</p>
                          {p.error && (
                            <p className="text-[10px] text-rose-300 truncate" title={p.error}>
                              {p.error}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                {/* Unified Broadcast Status Summary */}
                <section className="rounded-2xl border border-amber-400/25 border-t-amber-300/35 bg-[#0A0D14]/90 backdrop-blur-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
                  <div className="space-y-1">
                    <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                      <Megaphone className="h-4 w-4 text-amber-400" />
                      <span>البث العام الذكي (مؤقت وموجه)</span>
                    </h2>
                    <p className="text-xs text-zinc-400">
                      {broadcasts.length > 0
                        ? `يوجد حالياً ${broadcasts.length} بث نشط يظهر للمطاعم المستهدفة.`
                        : "لا توجد بثوث نشطة حالياً — يمكنك نشر بث محدد بالمدة والجمهور من تبويب الدعم والبث."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("support")}
                    className="rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    إدارة البث العام الذكي
                  </button>
                </section>
              </div>
            )}

            {/* TAB 2: RESTAURANTS DIRECTORY */}
            {activeTab === "restaurants" && (
              <section className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-xl p-4 sm:p-6 space-y-4 shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white flex-wrap">
                      <Store className="h-4 w-4 text-amber-400" />
                      <span>المطاعم المسجلة على المنصة ({filteredRestaurants.length})</span>
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-black text-emerald-300">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-400" />
                        </span>
                        مباشر
                      </span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      راقب مبيعات كل مطعم، افتح المنيو، علّق الحساب، أو احذفه نهائياً.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 w-full sm:w-auto flex-wrap">
                    <div className="relative flex-1 sm:w-60">
                      <Search className="h-4 w-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="ابحث باسم المطعم أو المدينة..."
                        className="w-full rounded-xl border border-white/10 bg-black/50 pr-9 pl-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={exportRestaurantsCsv}
                      className="flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-500/25 transition shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>تصدير Excel</span>
                    </button>
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {(
                    [
                      { id: "all", label: `الكل (${restaurants.length})` },
                      { id: "free", label: "Starter مجانية" },
                      { id: "growth", label: "PRO" },
                      { id: "business", label: "ULTRA" },
                      { id: "limit", label: "وصل لسقف المجانية" },
                      { id: "grace", label: "في فترة سماح" },
                      { id: "expiring", label: "ينتهي قريباً" },
                      { id: "suspended", label: "معلّقة" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setRestFilter(f.id)}
                      className={`rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                        restFilter === f.id
                          ? "border-amber-400 bg-amber-500 text-zinc-950 font-black"
                          : "border-white/10 bg-white/[0.04] text-zinc-300 hover:bg-white/10"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {filteredRestaurants.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
                    لا توجد مطاعم مطابقة للبحث.
                  </div>
                ) : (
                  <div className="grid gap-3.5 md:grid-cols-2">
                    {filteredRestaurants.map((r) => {
                      const planMeta = PLAN_LABELS[r.plan] || PLAN_LABELS.free;
                      const remDays = r.plan === "free" ? null : getRemainingDays(r.subscriptionEndsAt);
                      return (
                        <div
                          key={r.slug}
                          className={`rounded-xl border p-4 sm:p-5 space-y-4 transition ${
                            r.isSuspended
                              ? "border-rose-500/40 bg-rose-950/20"
                              : "border-white/10 bg-black/45 hover:border-white/20"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base font-black text-white">{r.nameAr}</h3>
                                <span
                                  dir="ltr"
                                  className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-amber-300"
                                >
                                  /{r.slug}
                                </span>
                                {r.atStarterLimit && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-black text-amber-300">
                                    <Zap className="h-3 w-3" />
                                    سقف المجانية (
                                    {r.itemsCount >= (platformPlans.free?.maxItems || 15)
                                      ? `الأصناف ${r.itemsCount}/${platformPlans.free?.maxItems || 15}`
                                      : `الترابيزات ${r.tableCount || 0}/${platformPlans.free?.maxTables || 3}`}
                                    )
                                  </span>
                                )}
                                {r.lifecycle?.inGracePeriod && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-400/40 px-2 py-0.5 text-[10px] font-black text-rose-300">
                                    <Clock className="h-3 w-3" />
                                    فترة سماح ({r.lifecycle.graceDaysLeft} يوم)
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${planMeta.color}`}>
                                  {planMeta.label}
                                </span>
                                {isDemoOrTestTenant(r) && (
                                  <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                                    ديمو / تجريبي
                                  </span>
                                )}
                                {r.isSuspended ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                                    <Ban className="h-3 w-3" />
                                    معلّق
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                    {r.plan === "free"
                                      ? "نشط • مجانية"
                                      : remDays !== null
                                        ? `نشط • ${remDays} يوم`
                                        : "نشط"}
                                  </span>
                                )}
                              </div>
                            </div>
                            <Link
                              href={`/m/${r.slug}`}
                              target="_blank"
                              className="shrink-0 rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
                              title="معاينة منيو المطعم"
                            >
                              <ExternalLink className="h-4 w-4" />
                            </Link>
                          </div>

                          <div className="grid grid-cols-4 gap-2 text-center rounded-xl border border-white/10 bg-white/[0.04] p-2.5 text-xs">
                            <div>
                              <p className="text-[10px] font-bold text-zinc-300">الأصناف</p>
                              <p className="font-black text-white mt-0.5 tabular-nums">{r.itemsCount}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-zinc-300">الموظفين</p>
                              <p className="font-black text-white mt-0.5 tabular-nums">{r.staffCount}</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-zinc-300">المبيعات</p>
                              <p className="font-black text-emerald-400 mt-0.5 tabular-nums">{r.gmv.toFixed(0)} ج.م</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-zinc-300 flex items-center justify-center gap-1">
                                <Database className="h-2.5 w-2.5" /> الحجم
                              </p>
                              <p
                                className={`font-mono font-black mt-0.5 ${
                                  (r.rowSizeKb || 0) > 200
                                    ? "text-rose-400"
                                    : (r.rowSizeKb || 0) > 50
                                      ? "text-amber-300"
                                      : "text-sky-300"
                                }`}
                              >
                                {r.rowSizeKb ?? 0} KB
                              </p>
                            </div>
                          </div>

                          {/* AI/OTP Quota Bar + Top-up + ULTRA Branches */}
                          {r.quotaStatus && (
                            <div className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                              <span className={r.quotaStatus.at80Percent ? "text-amber-300 font-bold" : "text-zinc-300"}>
                                الحصة: صور AI ({r.quotaStatus.usedImages}/{r.quotaStatus.maxImages}) • شات ({r.quotaStatus.usedChat}/{r.quotaStatus.maxChat}) • OTP ({r.quotaStatus.usedOtp}/{r.quotaStatus.maxOtp})
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() =>
                                    adminPostAction(
                                      { action: "top-up-quota", slug: r.slug, addImages: 15, addChat: 200, addOtp: 50 },
                                      `تم شحن رصيد إضافي لمطعم ${r.nameAr} ✓`
                                    )
                                  }
                                  className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-black text-amber-300 hover:bg-amber-500/25"
                                >
                                  + شحن رصيد AI/OTP
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const msg = window.prompt(`رسالة مباشرة إلى ${r.nameAr}:`);
                                    if (msg && msg.trim()) {
                                      adminPostAction(
                                        { action: "send-direct-notice", slug: r.slug, message: msg.trim() },
                                        `تم إرسال الإشعار لمطعم ${r.nameAr} ✓`
                                      );
                                    }
                                  }}
                                  className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2 py-0.5 font-bold text-sky-300 hover:bg-sky-500/25"
                                >
                                  إشعار مباشر
                                </button>
                              </div>
                            </div>
                          )}

                          {r.branches && r.branches.length > 0 && (
                            <details className="rounded-xl border border-emerald-500/25 bg-emerald-500/[0.06] px-3 py-2 text-[11px]">
                              <summary className="cursor-pointer font-black text-emerald-300">
                                فروع السلسلة ({r.branches.length} فرع) — اضغط للعرض
                              </summary>
                              <div className="mt-2 space-y-1">
                                {r.branches.map((br) => (
                                  <div key={br.id} className="flex items-center justify-between text-zinc-200">
                                    <span>• {br.nameAr} ({br.city})</span>
                                    {br.slug && <span dir="ltr" className="font-mono text-zinc-400">/{br.slug}</span>}
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}

                          {/* One-Click Impersonation + DB Compress Row */}
                          <div className="grid grid-cols-3 gap-2">
                            <Link
                              href={`/dashboard?tenant=${encodeURIComponent(r.slug)}&impersonate=${encodeURIComponent(r.slug)}`}
                              target="_blank"
                              onClick={() =>
                                fetch("/api/admin", {
                                  method: "POST",
                                  credentials: "same-origin",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "log-impersonation", slug: r.slug, targetScreen: "dashboard" }),
                                }).catch(() => {})
                              }
                              className="flex items-center justify-center gap-1 rounded-xl border border-amber-400/35 bg-amber-500/10 py-2 text-[11px] font-black text-amber-300 hover:bg-amber-500/20 transition"
                            >
                              <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                              <span>لوحة المطعم</span>
                            </Link>
                            <Link
                              href={`/pos?tenant=${encodeURIComponent(r.slug)}&impersonate=${encodeURIComponent(r.slug)}`}
                              target="_blank"
                              onClick={() =>
                                fetch("/api/admin", {
                                  method: "POST",
                                  credentials: "same-origin",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "log-impersonation", slug: r.slug, targetScreen: "pos" }),
                                }).catch(() => {})
                              }
                              className="flex items-center justify-center gap-1 rounded-xl border border-sky-400/35 bg-sky-500/10 py-2 text-[11px] font-black text-sky-300 hover:bg-sky-500/20 transition"
                            >
                              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                              <span>كاشير POS</span>
                            </Link>
                            <button
                              type="button"
                              disabled={compressingSlug === r.slug}
                              onClick={() => handleCompressTenant(r.slug)}
                              className="flex items-center justify-center gap-1 rounded-xl border border-emerald-400/35 bg-emerald-500/10 py-2 text-[11px] font-black text-emerald-300 hover:bg-emerald-500/20 transition"
                            >
                              <Database className="h-3.5 w-3.5 shrink-0" />
                              <span>{compressingSlug === r.slug ? "..." : "ضغط DB"}</span>
                            </button>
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
                              className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/20 transition"
                            >
                              الاشتراك
                            </button>

                            <button
                              type="button"
                              onClick={() => setDeleteTarget(r)}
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

            {/* TAB 3: SUBSCRIPTIONS, SEARCH, EXACT DAY CONTROLS & FEATURE OVERRIDES */}
            {activeTab === "subscriptions" && (
              <section className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-xl p-4 sm:p-6 space-y-5 shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-white">
                      <Crown className="h-4 w-4 text-amber-400" />
                      <span>الاشتراكات والباقات</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        مباشر
                      </span>
                    </h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      ابحث عن أي مطعم بالاسم أو الموبايل أو الإيميل، وخصص الباقة والأيام والميزات الفردية لحظياً.
                    </p>
                  </div>
                  <div className="relative w-full sm:w-72">
                    <Search className="h-4 w-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={subSearch}
                      onChange={(e) => setSubSearch(e.target.value)}
                      placeholder="ابحث بالاسم، الرابط، الإيميل، أو الموبايل..."
                      className="w-full rounded-xl border border-white/10 bg-black/50 pr-9 pl-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                {/* Quick Filter Pills */}
                <div className="flex items-center gap-2 flex-wrap">
                  {[
                    { id: "all", label: `الكل (${restaurants.length})` },
                    { id: "free", label: "Starter" },
                    { id: "growth", label: "PRO" },
                    { id: "business", label: "ULTRA" },
                    { id: "expiring", label: `قربت تخلص (${expiringSoonCount})` },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSubPlanFilter(f.id as "all" | PlanTier | "expiring")}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-black border transition ${
                        subPlanFilter === f.id
                          ? "bg-amber-400 border-amber-300 text-zinc-950"
                          : "bg-white/[0.03] border-white/10 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {(() => {
                  const subFiltered = restaurants.filter((r) => {
                    const q = subSearch.trim().toLowerCase();
                    const matchesSearch =
                      !q ||
                      r.nameAr.toLowerCase().includes(q) ||
                      r.slug.toLowerCase().includes(q) ||
                      (r.ownerEmail || "").toLowerCase().includes(q) ||
                      (r.ownerPhone || "").includes(q);
                    if (!matchesSearch) return false;
                    if (subPlanFilter === "all") return true;
                    if (subPlanFilter === "expiring") {
                      if (r.plan === "free") return false;
                      const rem = getRemainingDays(r.subscriptionEndsAt);
                      return rem !== null && rem <= 5;
                    }
                    return r.plan === subPlanFilter;
                  });

                  if (subFiltered.length === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
                        لا توجد مطاعم مطابقة لبحثك في الاشتراكات.
                      </div>
                    );
                  }

                  return (
                  <div className="space-y-4">
                    {subFiltered.map((r) => {
                      const remDays = r.plan === "free" ? null : getRemainingDays(r.subscriptionEndsAt);
                      const planMeta = PLAN_LABELS[r.plan] || PLAN_LABELS.free;
                      const daysDraft = customDaysInput[r.slug] ?? "";
                      return (
                        <div
                          key={r.slug}
                          className="rounded-xl border border-white/10 bg-black/45 p-4 sm:p-5 space-y-4"
                        >
                          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="text-base font-black text-white">{r.nameAr}</h3>
                                <span className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] font-mono text-amber-300">
                                  /{r.slug}
                                </span>
                                <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black border ${planMeta.color}`}>
                                  {planMeta.label}
                                </span>
                              </div>
                              {(r.ownerName || r.ownerEmail || r.ownerPhone) && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-400">
                                  {r.ownerName && (
                                    <span className="inline-flex items-center gap-1 text-zinc-200 font-bold">
                                      <User className="h-3 w-3 text-amber-400" />
                                      <span>{r.ownerName}</span>
                                    </span>
                                  )}
                                  {r.ownerPhone && (
                                    <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                                      <Phone className="h-3 w-3 text-emerald-400" />
                                      <span>{r.ownerPhone}</span>
                                    </span>
                                  )}
                                  {r.ownerEmail && (
                                    <span className="inline-flex items-center gap-1 font-mono" dir="ltr">
                                      <Mail className="h-3 w-3 text-sky-400" />
                                      <span>{r.ownerEmail}</span>
                                    </span>
                                  )}
                                  <span className="rounded-md border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                                    {r.loginMethod === "google" ? "Google" : "Email"}
                                  </span>
                                  {r.mustChangePassword && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-400/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                                      <Clock className="h-2.5 w-2.5" />
                                      مؤقتة
                                    </span>
                                  )}
                                  {r.ownerPhone && (
                                    <a
                                      href={`https://wa.me/2${r.ownerPhone.replace(/\D/g, "").replace(/^0?/, "0")}`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                                    >
                                      <MessageCircle className="h-3 w-3" />
                                      <span>واتساب</span>
                                    </a>
                                  )}
                                </div>
                              )}
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                <button
                                  type="button"
                                  disabled={!r.ownerEmail || supportActionLoading === `rst-${r.slug}`}
                                  onClick={() => handleSendOwnerResetCode(r.slug, r.nameAr)}
                                  className="rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-[10px] font-bold text-sky-300 hover:bg-sky-500/20 transition disabled:opacity-40"
                                >
                                  {supportActionLoading === `rst-${r.slug}` ? "جاري الإرسال..." : "إرسال كود إعادة تعيين"}
                                </button>
                                <button
                                  type="button"
                                  disabled={supportActionLoading === `tmp-${r.slug}`}
                                  onClick={() => handleGenerateOwnerTempPassword(r.slug)}
                                  className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[10px] font-bold text-amber-300 hover:bg-amber-500/20 transition disabled:opacity-40"
                                >
                                  {supportActionLoading === `tmp-${r.slug}`
                                    ? "جاري التوليد..."
                                    : "توليد كلمة مرور مؤقتة لمرة واحدة"}
                                </button>
                              </div>
                              <div className="flex items-center gap-2 text-xs">
                                <CalendarClock className="h-4 w-4 text-amber-400" />
                                {r.plan === "free" ? (
                                  <span className="text-zinc-400 font-bold">باقة مجانية — بدون مدة أيام</span>
                                ) : remDays === null ? (
                                  <span className="text-zinc-300 font-bold">مدة غير محددة</span>
                                ) : remDays <= 0 ? (
                                  <span className="text-rose-400 font-black">منتهي الصلاحية (0 يوم)</span>
                                ) : remDays <= 5 ? (
                                  <span className="text-amber-300 font-black">قرب يخلص • باقي {remDays} يوم</span>
                                ) : (
                                  <span className="text-emerald-400 font-black">نشط • باقي {remDays} يوم</span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 flex-wrap w-full lg:w-auto">
                              <span className="text-xs text-zinc-400 font-bold">الباقة:</span>
                              <div className="flex flex-1 sm:flex-none rounded-xl border border-white/10 bg-zinc-950 p-1">
                                {(["free", "growth", "business"] as PlanTier[]).map((p) => (
                                  <button
                                    key={p}
                                    type="button"
                                    onClick={() => handleUpdateRestaurant(r.slug, { plan: p })}
                                    className={`flex-1 sm:flex-none px-3 sm:px-3.5 py-1.5 rounded-lg text-xs font-black transition ${
                                      r.plan === p
                                        ? "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 shadow"
                                        : "text-zinc-400 hover:text-white"
                                    }`}
                                  >
                                    {PLAN_LABELS[p].label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Granular Per-Restaurant Feature Overrides */}
                          <div className="pt-3 border-t border-white/10 space-y-2">
                            <p className="text-[11px] font-bold text-zinc-400">
                              تخصيص الميزات يدوياً لهذا المطعم (فتح أو قفل أي ميزة مستقلة عن الباقة):
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {(
                                [
                                  { key: "receipt", label: "البون الحراري", defaultPlan: "growth", icon: Printer },
                                  { key: "promos", label: "الكوبونات والـ AI", defaultPlan: "growth", icon: Sparkles },
                                  { key: "delivery", label: "مناطق التوصيل", defaultPlan: "growth", icon: Truck },
                                  { key: "hourlyRooms", label: "الغرف بالساعة", defaultPlan: "growth", icon: Clock },
                                  { key: "pdfExport", label: "تقارير PDF", defaultPlan: "growth", icon: Download },
                                  { key: "terminalPairing", label: "ربط المحطات (/terminal)", defaultPlan: "growth", icon: KeyRound },
                                  { key: "deliveryMap", label: "خريطة التوصيل المجانية", defaultPlan: "free", icon: MapPin },
                                  { key: "tableSessionLock", label: "قفل جلسة الترابيزة PIN", defaultPlan: "free", icon: Lock },
                                  { key: "kds", label: "شاشة المطبخ KDS", defaultPlan: "business", icon: ChefHat },
                                  { key: "queue", label: "شاشة الانتظار TV", defaultPlan: "business", icon: Monitor },
                                ] as const
                              ).map((feat) => {
                                const FeatIcon = feat.icon;
                                const ov = r.featureOverrides?.[feat.key];
                                const byPlan =
                                  feat.defaultPlan === "free"
                                    ? true
                                    : feat.defaultPlan === "growth"
                                    ? r.plan === "growth" || r.plan === "business"
                                    : r.plan === "business";
                                const isOn = typeof ov === "boolean" ? ov : byPlan;
                                return (
                                  <button
                                    key={feat.key}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateRestaurant(r.slug, {
                                        featureOverrides: { [feat.key]: !isOn },
                                      })
                                    }
                                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                                      isOn
                                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                                    }`}
                                  >
                                    <FeatIcon className="h-3 w-3 shrink-0" />
                                    <span>{feat.label}</span>
                                    <span
                                      className={`inline-flex h-3.5 w-6 items-center rounded-full p-0.5 transition ${
                                        isOn ? "bg-emerald-400 justify-end" : "bg-zinc-700 justify-start"
                                      }`}
                                    >
                                      <span className="h-2.5 w-2.5 rounded-full bg-zinc-950" />
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          {/* Day Controls only shown for paid plans (PRO / ULTRA) */}
                          {r.plan !== "free" && (
                            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pt-3 border-t border-white/10">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-zinc-300">تحديد المدة أو تاريخ الانتهاء:</span>
                                <input
                                  type="number"
                                  min={0}
                                  value={daysDraft}
                                  onChange={(e) =>
                                    setCustomDaysInput((prev) => ({ ...prev, [r.slug]: e.target.value }))
                                  }
                                  placeholder="أيام"
                                  dir="ltr"
                                  className="w-20 rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-xs font-mono text-white outline-none focus:border-amber-400"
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
                                  className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                                >
                                  تثبيت
                                </button>
                                <input
                                  type="date"
                                  dir="ltr"
                                  defaultValue={
                                    r.subscriptionEndsAt
                                      ? new Date(r.subscriptionEndsAt).toISOString().slice(0, 10)
                                      : ""
                                  }
                                  onChange={(e) => {
                                    if (e.target.value) {
                                      handleUpdateRestaurant(r.slug, {
                                        setEndsAtIso: `${e.target.value}T23:59:59.000Z`,
                                      });
                                    }
                                  }}
                                  className="rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-xs font-mono text-zinc-200 outline-none focus:border-amber-400"
                                  title="تاريخ انتهاء الاشتراك"
                                />
                              </div>

                              <div className="flex flex-wrap items-center gap-1.5 w-full xl:w-auto">
                                {[
                                  { label: "30 يوم", delta: -30, neg: true },
                                  { label: "7 أيام", delta: -7, neg: true },
                                  { label: "1 يوم", delta: -1, neg: true },
                                  { label: "7 أيام", delta: 7, neg: false },
                                  { label: "30 يوم", delta: 30, neg: false },
                                  { label: "3 شهور", delta: 90, neg: false },
                                  { label: "سنة", delta: 365, neg: false },
                                ].map((btn) => (
                                  <button
                                    key={`${btn.neg ? "-" : "+"}${btn.label}`}
                                    type="button"
                                    onClick={() => handleUpdateRestaurant(r.slug, { adjustDays: btn.delta })}
                                    className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition ${
                                      btn.neg
                                        ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                                    }`}
                                  >
                                    {btn.neg ? <Minus className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                                    <span>{btn.label}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  );
                })()}
              </section>
            )}

            {activeTab === "finance" && (
              <AdminFinanceTab
                finance={financeData}
                billingRequests={billingRequests}
                coupons={coupons}
                proofRetentionDays={settings?.billingProofRetentionDays ?? 7}
                onReviewBilling={async (id, approve, rejectReason) => {
                  await adminPostAction(
                    { action: approve ? "approve-billing" : "reject-billing", id, rejectReason },
                    approve
                      ? "تم اعتماد التحويل وتفعيل الباقة ✓"
                      : "تم رفض الطلب وإخطار المطعم"
                  );
                }}
                onArchiveBilling={async (id) => {
                  await adminPostAction({ action: "archive-billing", id }, "تم نقل الطلب إلى الأرشيف ✓");
                }}
                onRestoreBilling={async (id) => {
                  await adminPostAction({ action: "restore-billing", id }, "تم استرجاع الطلب من الأرشيف ✓");
                }}
                onUndoBillingApproval={async (id) => {
                  await adminPostAction(
                    { action: "undo-billing-approval", id },
                    "تم التراجع عن الاعتماد وإرجاع الطلب إلى معلّق ✓"
                  );
                }}
                onSaveProofRetention={async (days) => {
                  await adminPostAction(
                    { action: "save-proof-retention", days },
                    days === 0
                      ? "تم ضبط الحذف الفوري لصور الإيصالات ✓"
                      : `تم ضبط مدة الاحتفاظ بصور الإيصالات إلى ${days} أيام ✓`
                  );
                }}
                onCleanupExpiredProofs={async () => {
                  await adminPostAction(
                    { action: "cleanup-expired-proofs" },
                    "تم تنظيف صور الإيصالات المنتهية ✓"
                  );
                }}
                onSaveCoupons={async (nextCoupons) => {
                  await adminPostAction({ action: "save-coupons", coupons: nextCoupons }, "تم تحديث الكوبونات ✓");
                }}
              />
            )}

            {activeTab === "plans" && (
              <AdminPlansTab
                platformPlans={platformPlans}
                killSwitches={killSwitches}
                graceDays={graceDays}
                onSavePlans={async (plans, gDays, applyMode) => {
                  await adminPostAction(
                    { action: "save-plans", platformPlans: plans, graceDays: gDays, applyMode },
                    applyMode === "new_only"
                      ? "تم حفظ الباقات والمميزات (مع حماية المشتركين القدامى) ✓"
                      : "تم حفظ الباقات والمميزات وتطبيقها على جميع المشتركين ✓"
                  );
                }}
                onSaveKillSwitches={async (ks) => {
                  await adminPostAction(
                    { action: "save-kill-switches", killSwitches: ks },
                    "تم تحديث مفاتيح الطوارئ (Kill Switch) ✓"
                  );
                }}
                onRunLifecycleSweep={async () => {
                  await adminPostAction(
                    { action: "run-lifecycle-sweep" },
                    "تم فحص دورة الاشتراكات وحفظ بيانات المنتهية ✓"
                  );
                }}
              />
            )}

            {activeTab === "support" && (
              <AdminSupportGrowthTab
                tickets={supportTickets}
                affiliates={affiliates}
                landingCms={landingCms}
                landingCmsDraft={landingCmsDraft}
                hasLandingRollback={hasLandingRollback}
                broadcasts={broadcasts}
                onReplyTicket={async (id, reply, close) => {
                  await adminPostAction({ action: "reply-ticket", id, reply, close }, "تم إرسال الرد للتذكرة ✓");
                }}
                onSendBroadcast={async (payload) => {
                  await adminPostAction(
                    {
                      action: "broadcast",
                      announcement: payload.message,
                      announcementType: payload.type,
                      audience: payload.audience,
                      durationHours: payload.durationHours,
                      durationMinutes: payload.durationMinutes,
                      openEnded: payload.openEnded,
                    },
                    "تم نشر البث العام بنجاح"
                  );
                }}
                onDeleteBroadcast={async (id) => {
                  await adminPostAction(
                    { action: "delete-broadcast", id },
                    "تم حذف وإيقاف البث عند الجميع"
                  );
                }}
                onSaveCms={async (cms, mode) => {
                  await adminPostAction(
                    { action: "save-cms", landingCms: cms, mode },
                    mode === "draft" ? "تم حفظ المسودة" : "تم نشر محتوى الرئيسية"
                  );
                }}
                onRollbackCms={async () => {
                  await adminPostAction({ action: "rollback-cms" }, "تم التراجع خطوة واحدة في محتوى الرئيسية");
                }}
                onSaveAffiliates={async (reps) => {
                  await adminPostAction({ action: "save-affiliates", affiliates: reps }, "تم تحديث قائمة المندوبين ✓");
                }}
              />
            )}

            {activeTab === "archive" && (
              <AdminArchiveAuditTab
                archivedTenants={archivedTenants}
                auditLogs={auditLogs}
                abuseLogs={abuseLogs}
                onRestoreTenant={async (slug) => {
                  await adminPostAction({ action: "restore-tenant", slug }, "تم استرجاع المطعم من الأرشيف ✓");
                }}
                onHardDeleteTenant={async (slug, confirmName) => {
                  await adminPostAction({ action: "hard-delete", slug, confirmName }, "تم الحذف النهائي من الأرشيف ✓");
                }}
              />
            )}

            {/* TAB 4: PIN-LOCKED FOUNDER SETTINGS & SECURITY ALERTS */}
            {activeTab === "settings" && (
              <section className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0A0D14]/90 backdrop-blur-xl p-4 sm:p-6 space-y-5 shadow-[0_18px_45px_rgba(0,0,0,0.4)]">
                {!settingsUnlocked ? (
                  <div className="max-w-sm mx-auto py-8 text-center space-y-4">
                    <div className="h-14 w-14 mx-auto rounded-2xl border border-amber-400/35 bg-amber-500/10 flex items-center justify-center">
                      <Lock className="h-7 w-7 text-amber-400" />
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
                        className="w-full rounded-xl border border-white/15 bg-black/55 px-4 py-3 text-center font-mono text-xl tracking-[0.5em] text-white outline-none focus:border-amber-400 disabled:opacity-40"
                      />
                      {pinError && <p className="text-xs font-bold text-rose-300">{pinError}</p>}
                      {pinCountdown > 0 ? (
                        <div className="rounded-xl border border-rose-500/30 bg-rose-500/15 py-2.5 text-xs font-black text-rose-300">
                          انتظر {pinCountdown} ثانية قبل المحاولة مرة أخرى
                        </div>
                      ) : (
                        <button
                          type="submit"
                          className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition"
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
                        <h2 className="text-sm sm:text-base font-black flex items-center gap-2 text-amber-300">
                          <ShieldCheck className="h-4 w-4" />
                          <span>إعدادات المطور الآمن + تنبيهات الإيميل + الـ GPS</span>
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          تحكم في الشعار، اليوزر والباسورد، كود الـ PIN، وإيميل تنبيهات الأمان.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSettingsUnlocked(false)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>قفل القسم</span>
                      </button>
                    </div>

                    <form onSubmit={handleSaveSettings} className="space-y-4">
                      <div className="rounded-xl border border-white/10 bg-black/45 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="flex items-center gap-3.5">
                          <img
                            src={headerLogoSrc}
                            alt="Logo"
                            className="h-14 w-14 rounded-xl border border-amber-400/35 object-cover bg-zinc-950"
                          />
                          <div>
                            <p className="text-xs font-black text-white">شعار لوحة المطور</p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              الافتراضي هو لوجو سُفرة الرسمي
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => fileInputRef.current?.click()}
                            className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/20 transition"
                          >
                            <Camera className="h-3.5 w-3.5" />
                            <span>تغيير الشعار</span>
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
                            autoComplete="off"
                            value={editUser}
                            onChange={(e) => setEditUser(e.target.value)}
                            dir="ltr"
                            className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                            كلمة المرور الجديدة
                          </label>
                          <input
                            type="password"
                            autoComplete="new-password"
                            value={editPass}
                            onChange={(e) => setEditPass(e.target.value)}
                            placeholder="اتركها فارغة لعدم التغيير"
                            dir="ltr"
                            className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm text-white outline-none focus:border-amber-400"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-zinc-300 block mb-1.5">
                            تغيير كود الـ PIN (4 أرقام)
                          </label>
                          <input
                            type="password"
                            autoComplete="new-password"
                            inputMode="numeric"
                            maxLength={4}
                            value={editNewPin}
                            onChange={(e) => setEditNewPin(e.target.value.replace(/\D/g, ""))}
                            placeholder="الافتراضي 1024"
                            dir="ltr"
                            className="w-full rounded-xl border border-white/10 bg-black/55 px-4 py-2.5 text-sm font-mono text-white outline-none focus:border-amber-400"
                          />
                        </div>
                      </div>

                      {/* Global Platform & Payment Controls */}
                      <div className="rounded-xl border border-amber-400/25 bg-black/45 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <p className="text-xs font-black text-amber-300">
                              إعدادات الدفع والتسجيلات على مستوى المنصة بالكامل
                            </p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              أي تعديل هنا بيظهر فوراً في شاشة دفع الاشتراكات في الموقع الرئيسي.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAllowRegs((v) => !v)}
                            className={`rounded-xl px-3.5 py-1.5 text-[11px] font-black transition ${
                              allowRegs
                                ? "bg-emerald-500 text-zinc-950"
                                : "bg-rose-500/20 border border-rose-500/40 text-rose-300"
                            }`}
                          >
                            {allowRegs ? "تسجيل المطاعم الجديدة مفتوح" : "تسجيل المطاعم مغلق"}
                          </button>
                        </div>

                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                              رقم إنستاباي (InstaPay)
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={editPayNumber}
                              onChange={(e) => setEditPayNumber(e.target.value)}
                              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono text-amber-300 outline-none focus:border-amber-400"
                            />
                            <span className="text-[10px] text-zinc-500 block mt-1">
                              يظهر مباشرة في نافذة ترقية الباقة بـ /dashboard
                            </span>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                              رقم فودافون / اتصالات كاش
                            </label>
                            <input
                              type="text"
                              dir="ltr"
                              value={editWalletNumber}
                              onChange={(e) => setEditWalletNumber(e.target.value)}
                              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono text-amber-300 outline-none focus:border-amber-400"
                            />
                            <span className="text-[10px] text-zinc-500 block mt-1">
                              رقم المحفظة الإلكترونية المعتمد لتحويل الاشتراكات
                            </span>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                              يوزر الإنستاباي (اختياري)
                            </label>
                            <input
                              type="text"
                              autoComplete="off"
                              dir="ltr"
                              value={editInstapay}
                              onChange={(e) => setEditInstapay(e.target.value)}
                              placeholder="mena@instapay"
                              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono text-white outline-none focus:border-amber-400"
                            />
                            <span className="text-[10px] text-zinc-500 block mt-1">
                              عنوان IPA للتحويل السريع عبر تطبيق إنستاباي
                            </span>
                          </div>
                          <div>
                            <label className="text-[11px] font-bold text-zinc-400 block mb-1">
                              اسم صاحب الحساب
                            </label>
                            <input
                              type="text"
                              value={editPayName}
                              onChange={(e) => setEditPayName(e.target.value)}
                              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-amber-400"
                            />
                            <span className="text-[10px] text-zinc-500 block mt-1">
                              الاسم الذي يظهر للمطعم للتأكد قبل إتمام التحويل
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <p className="text-xs font-black text-white flex items-center gap-2">
                              <Mail className="h-4 w-4 text-amber-400" />
                              <span>إيميل تنبيهات الأمان والدخول</span>
                            </p>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              لو حد حاول يدخل وراك أو يكتب باسورد غلط، بيتبعتلك إيميل تحذير واحد فقط (حتى لو حاول مليون مرة).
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
                        <div className="flex flex-col sm:flex-row gap-2 pl-0 sm:pl-16">
                          <input
                            type="email"
                            autoComplete="off"
                            value={editAlertEmail}
                            onChange={(e) => setEditAlertEmail(e.target.value)}
                            placeholder="mena.emad@example.com"
                            dir="ltr"
                            className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-4 py-2.5 text-xs sm:text-sm text-white outline-none focus:border-amber-400"
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await fetch("/api/admin", {
                                method: "POST",
                                headers: {
                                  "Content-Type": "application/json",
                                },
                                body: JSON.stringify({ action: "test-email", email: editAlertEmail.trim() }),
                              });
                              const data = await res.json();
                              showToast(data.ok ? "تم إرسال إيميل تجريبي لبريدك ✓" : data.error || "تعذر الإرسال");
                            }}
                            className="shrink-0 rounded-xl border border-amber-400/35 bg-amber-500/15 px-4 py-2.5 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                          >
                            إرسال تجربة الآن
                          </button>
                        </div>
                        {!health?.emailAlertsConfigured && (
                          <p className="inline-flex items-center gap-1.5 text-[11px] text-amber-300/90">
                            <Info className="h-3.5 w-3.5 shrink-0" />
                            <span>
                              لإرسال الإيميل الفعلي أضف <code className="font-mono">RESEND_API_KEY</code> في إعدادات Vercel (مجاني 3,000 إيميل شهرياً).
                            </span>
                          </p>
                        )}
                      </div>

                      <div className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3">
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
                            className="flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition"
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
                        className="w-full sm:w-auto flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-6 py-3 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition"
                      >
                        <Check className="h-4 w-4" />
                        <span>{savingSettings ? "جاري الحفظ..." : "حفظ إعدادات المطور والأمان"}</span>
                      </button>
                    </form>

                    <div className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-2.5">
                      <h3 className="text-xs font-black text-white flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-amber-400" />
                        <span>سجل محاولات الدخول والتنبيهات الأمنية (يُحذف تلقائياً بعد 48 ساعة)</span>
                      </h3>
                      {(settings?.securityLogs || []).length === 0 ? (
                        <p className="text-[11px] text-zinc-400">لا توجد تنبيهات أمنية مسجلة حتى الآن.</p>
                      ) : (
                        <div className="space-y-1.5 max-h-44 overflow-y-auto">
                          {(settings?.securityLogs || []).map((log) => (
                            <div
                              key={log.id}
                              className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-[11px]"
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

                    {/* Central sofra_security_events Viewer + Formula-Safe Export */}
                    <div className="rounded-xl border border-white/10 bg-black/45 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-xs font-black text-white flex items-center gap-2">
                          <ShieldAlert className="h-4 w-4 text-sky-400" />
                          <span>سجل الأحداث الأمنية المركزي (sofra_security_events)</span>
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleExportSecurityCsv}
                            className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                          >
                            تصدير CSV
                          </button>
                          <button
                            type="button"
                            onClick={handleExportSecurityJson}
                            className="rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-1 text-[11px] font-black text-sky-300 hover:bg-sky-500/25 transition"
                          >
                            تصدير JSON
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: "all", label: "الكل" },
                          { id: "admin_login", label: "دخول المطور" },
                          { id: "printer_fail", label: "أعطال الطابعة" },
                          { id: "void_spike", label: "زيادة الإلغاءات" },
                          { id: "cash_variance", label: "عجز/زيادة درج" },
                          { id: "import_fail", label: "فشل الاستيراد" },
                          { id: "password_reset", label: "إعادة تعيين كلمة السر" },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setSecEventFilter(f.id)}
                            className={`rounded-lg px-2.5 py-1 text-[10px] font-bold transition ${
                              secEventFilter === f.id
                                ? "bg-amber-500 text-zinc-950"
                                : "border border-white/10 bg-white/5 text-zinc-300 hover:text-white"
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {getFilteredSecurityEvents().length === 0 ? (
                        <p className="text-[11px] text-zinc-400">لا توجد أحداث أمنية مطابقة.</p>
                      ) : (
                        <>
                          {/* Mobile compact event cards (< md) */}
                          <div className="md:hidden max-h-80 overflow-y-auto space-y-2 pr-0.5">
                            {getFilteredSecurityEvents().map((ev) => (
                              <div
                                key={ev.id}
                                className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-1.5">
                                  <span
                                    dir="ltr"
                                    className="inline-flex items-center rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300"
                                  >
                                    {ev.event_type}
                                  </span>
                                  <span
                                    dir="ltr"
                                    className="font-mono text-[10px] text-zinc-400"
                                  >
                                    {new Date(ev.created_at).toLocaleString("ar-EG", {
                                      timeZone: "Africa/Cairo",
                                    })}
                                  </span>
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px]">
                                  <span className="text-zinc-500">المطعم:</span>
                                  <span dir="ltr" className="font-mono font-semibold text-sky-300 truncate">
                                    {ev.tenant_slug || "platform"}
                                  </span>
                                </div>
                                <p
                                  dir="ltr"
                                  className="text-[11px] text-zinc-300 break-words leading-relaxed"
                                >
                                  {ev.details || "-"}
                                </p>
                              </div>
                            ))}
                          </div>

                          {/* Desktop table (>= md) */}
                          <div className="hidden md:block overflow-x-auto max-h-72 overflow-y-auto rounded-lg border border-white/10">
                            <table className="w-full text-right text-[11px]">
                              <thead className="bg-white/5 text-zinc-400 sticky top-0">
                                <tr>
                                  <th className="px-3 py-2 font-bold">الوقت (القاهرة)</th>
                                  <th className="px-3 py-2 font-bold">النوع</th>
                                  <th className="px-3 py-2 font-bold">المطعم</th>
                                  <th className="px-3 py-2 font-bold">التفاصيل</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5">
                                {getFilteredSecurityEvents().map((ev) => (
                                  <tr key={ev.id} className="hover:bg-white/[0.03]">
                                    <td className="px-3 py-2 font-mono text-[10px] text-zinc-400 whitespace-nowrap" dir="ltr">
                                      {new Date(ev.created_at).toLocaleString("ar-EG", {
                                        timeZone: "Africa/Cairo",
                                      })}
                                    </td>
                                    <td className="px-3 py-2 font-mono font-bold text-amber-300 whitespace-nowrap" dir="ltr">
                                      {ev.event_type}
                                    </td>
                                    <td className="px-3 py-2 font-mono text-zinc-300 whitespace-nowrap" dir="ltr">
                                      {ev.tenant_slug || "platform"}
                                    </td>
                                    <td className="px-3 py-2 text-zinc-300 break-all max-w-md" dir="ltr">
                                      {ev.details || "-"}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Dynamic Version Control & Release Notes */}
                    <div className="rounded-xl border border-amber-500/25 bg-black/45 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-black text-amber-300">
                            إدارة رقم الإصدار وسجل التحديثات (Version Control)
                          </h3>
                          <p className="text-[11px] text-zinc-400">
                            تخصيص رقم الإصدار وعنوان التحديث الظاهر في شارة الإصدار عبر جميع الصفحات (أو تركه تلقائياً من version.json)
                          </p>
                        </div>
                        <label className="flex items-center gap-2 text-xs font-bold text-white cursor-pointer">
                          <input
                            type="checkbox"
                            checked={versionControl.enabled}
                            onChange={(e) =>
                              setVersionControl((prev) => ({ ...prev, enabled: e.target.checked }))
                            }
                            className="accent-amber-500"
                          />
                          تفعيل التخصيص اليدوي
                        </label>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">رقم الإصدار (مثال: 1.7.5)</span>
                          <input
                            type="text"
                            dir="ltr"
                            value={versionControl.versionOverride}
                            onChange={(e) =>
                              setVersionControl((prev) => ({ ...prev, versionOverride: e.target.value }))
                            }
                            placeholder="1.8.0 (تلقائي عند الترك فارغاً)"
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-amber-300"
                          />
                        </label>
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">عنوان التحديث الرئيسي</span>
                          <input
                            type="text"
                            value={versionControl.releaseHeadline}
                            onChange={(e) =>
                              setVersionControl((prev) => ({ ...prev, releaseHeadline: e.target.value }))
                            }
                            placeholder="مثال: ترقية الطلب السريع وإدارة الباقات..."
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                          />
                        </label>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="text-[11px] text-zinc-400 font-bold">نقاط التحديث (سطر لكل نقطة)</span>
                        <textarea
                          rows={3}
                          value={vcBulletsText}
                          onChange={(e) => setVcBulletsText(e.target.value)}
                          placeholder="ترقية شاشة الطلب السريع F2&#10;مصفوفة الباقات الديناميكية..."
                          className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-zinc-200"
                        />
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={async () => {
                            const bullets = vcBulletsText
                              .split(/\r?\n/)
                              .map((s) => s.trim())
                              .filter(Boolean);
                            await adminPostAction(
                              {
                                action: "save-version-control",
                                versionControl: { ...versionControl, releaseBullets: bullets },
                              },
                              "تم حفظ إعدادات رقم الإصدار وسجل التحديثات ✓"
                            );
                          }}
                          className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
                        >
                          حفظ إعدادات الإصدار
                        </button>
                      </div>
                    </div>

                    {/* Mobile App Control Panel (Sofra Owner) */}
                    <div className="rounded-xl border border-emerald-500/25 bg-black/45 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h3 className="text-xs font-black text-emerald-300">
                            إدارة تطبيق الموبايل (Sofra Owner)
                          </h3>
                          <p className="text-[11px] text-zinc-400">
                            التحكم في إصدارات التطبيق وإجبار التحديث ورابط تحميل APK / Play Store وإشعار التشغيل (متاح عبر{" "}
                            <span dir="ltr" className="font-mono text-zinc-300">/api/mobile-config</span>)
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-4 text-xs font-bold text-white">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mobileAppConfig.ownerAppEnabled}
                              onChange={(e) =>
                                setMobileAppConfig((prev) => ({
                                  ...prev,
                                  ownerAppEnabled: e.target.checked,
                                }))
                              }
                              className="accent-emerald-500"
                            />
                            تفعيل التطبيق
                          </label>
                          <label className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={mobileAppConfig.forceUpdate}
                              onChange={(e) =>
                                setMobileAppConfig((prev) => ({
                                  ...prev,
                                  forceUpdate: e.target.checked,
                                }))
                              }
                              className="accent-amber-500"
                            />
                            تحديث إجباري
                          </label>
                        </div>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">
                            أحدث إصدار (latestVersion)
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            value={mobileAppConfig.latestVersion}
                            onChange={(e) =>
                              setMobileAppConfig((prev) => ({
                                ...prev,
                                latestVersion: e.target.value,
                              }))
                            }
                            placeholder="1.0.0"
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-emerald-300"
                          />
                        </label>
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">
                            الحد الأدنى المسموح (minVersion)
                          </span>
                          <input
                            type="text"
                            dir="ltr"
                            value={mobileAppConfig.minVersion}
                            onChange={(e) =>
                              setMobileAppConfig((prev) => ({
                                ...prev,
                                minVersion: e.target.value,
                              }))
                            }
                            placeholder="1.0.0"
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-amber-300"
                          />
                        </label>
                      </div>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">
                            رابط تحميل ملف APK المباشر
                          </span>
                          <input
                            type="url"
                            dir="ltr"
                            value={mobileAppConfig.apkDownloadUrl}
                            onChange={(e) =>
                              setMobileAppConfig((prev) => ({
                                ...prev,
                                apkDownloadUrl: e.target.value,
                              }))
                            }
                            placeholder="https://expo.dev/artifacts/eas/..."
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-200"
                          />
                        </label>
                        <label className="space-y-1 text-xs">
                          <span className="text-[11px] text-zinc-400 font-bold">
                            رابط Google Play Store
                          </span>
                          <input
                            type="url"
                            dir="ltr"
                            value={mobileAppConfig.playStoreUrl}
                            onChange={(e) =>
                              setMobileAppConfig((prev) => ({
                                ...prev,
                                playStoreUrl: e.target.value,
                              }))
                            }
                            placeholder="https://play.google.com/store/apps/details?id=..."
                            className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-zinc-200"
                          />
                        </label>
                      </div>

                      <label className="block space-y-1 text-xs">
                        <span className="text-[11px] text-zinc-400 font-bold">
                          إعلان داخل التطبيق (اختياري)
                        </span>
                        <input
                          type="text"
                          value={mobileAppConfig.appAnnouncement}
                          onChange={(e) =>
                            setMobileAppConfig((prev) => ({
                              ...prev,
                              appAnnouncement: e.target.value,
                            }))
                          }
                          placeholder="مثال: يتوفر تحديث جديد يتضمن تنبيهات الوردية الفورية"
                          className="w-full rounded-lg border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                        />
                      </label>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminPostAction(
                              {
                                action: "save-mobile-app-config",
                                mobileAppConfig,
                              },
                              "تم حفظ إعدادات تطبيق Sofra Owner ✓"
                            );
                          }}
                          className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
                        >
                          حفظ إعدادات التطبيق
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </section>
            )}
          </motion.div>
        </main>
      </div>

      {/* Desktop & Mobile Admin Footer with inline VersionBadge */}
      <footer className="print:hidden mx-auto max-w-[1600px] px-4 sm:px-6 pb-20 lg:pb-6 pt-4 border-t border-white/10 mt-6 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span>لوحة تحكم المطور — سُفرة OS</span>
        <VersionBadge inline />
      </footer>

      {/* One-Time Temp Password Modal */}
      {tempPasswordModal && (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setTempPasswordModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#0d1017] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-300">
                كلمة مرور مؤقتة لمرة واحدة — {tempPasswordModal.restaurantName}
              </h3>
              <button
                type="button"
                onClick={() => setTempPasswordModal(null)}
                className="rounded-lg bg-white/5 px-2 py-1 text-xs text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              يُعرض هذا الرمز <strong className="text-white">مرة واحدة فقط</strong> ولن يُخزن كنص صريح. سيُطلب من المالك تغيير كلمة المرور فور تسجيل الدخول.
            </p>
            <div className="rounded-xl border border-amber-400/30 bg-black/60 p-3 text-center font-mono text-lg font-black tracking-wider text-amber-300 select-all" dir="ltr">
              {tempPasswordModal.tempPassword}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(tempPasswordModal.tempPassword);
                  showToast("تم نسخ كلمة المرور المؤقتة ✓");
                }}
                className="flex-1 rounded-xl bg-amber-500 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
              >
                نسخ كلمة المرور
              </button>
              {tempPasswordModal.ownerPhone && (
                <a
                  href={`https://wa.me/${
                    tempPasswordModal.ownerPhone.replace(/\D/g, "").startsWith("0")
                      ? "2" + tempPasswordModal.ownerPhone.replace(/\D/g, "")
                      : tempPasswordModal.ownerPhone.replace(/\D/g, "")
                  }?text=${encodeURIComponent(
                    `مرحباً، تم إنشاء كلمة مرور مؤقتة لحساب مطعم ${tempPasswordModal.restaurantName} في سُفرة:\n${tempPasswordModal.tempPassword}\nيرجى تسجيل الدخول وتغييرها فوراً.`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex-1 rounded-xl border border-emerald-400/40 bg-emerald-500/15 py-2.5 text-center text-xs font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                >
                  إرسال عبر واتساب
                </a>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sleek Frosted Glass 3D Founder AI Orb (Left Side) */}
      <div className="fixed bottom-[74px] md:bottom-14 left-3 sm:left-6 z-50">
        <button
          type="button"
          onClick={() => {
            playFounderOrbSound();
            setAiOpen((v) => !v);
          }}
          className="relative group flex items-center justify-center transition-transform duration-200 hover:scale-105 active:scale-95"
          title="مستشار المطور الخاص — سُفرة AI"
        >
          <span className="absolute -inset-1.5 rounded-full bg-sky-500/20 blur-lg opacity-70 group-hover:opacity-100 transition" />
          <div className="relative h-11 w-11 md:h-16 md:w-16 rounded-full border border-white/30 border-t-white/60 bg-white/[0.08] backdrop-blur-2xl p-0.5 shadow-[0_14px_34px_rgba(14,165,233,0.28),inset_0_2px_6px_rgba(255,255,255,0.35)] overflow-hidden">
            <img
              src={aiOrbAvatarSrc}
              alt="Mena AI"
              className="h-full w-full rounded-full object-cover object-center scale-[1.04]"
            />
            <span className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-b from-white/20 via-transparent to-black/30" />
          </div>
          <span className="absolute -top-0.5 -right-0.5 h-5 w-5 md:h-6 md:w-6 rounded-full border border-sky-300/60 bg-[#0A1220]/90 backdrop-blur-md text-sky-300 flex items-center justify-center shadow-lg">
            <Sparkles className="h-3 w-3 md:h-3.5 md:w-3.5" />
          </span>
        </button>
      </div>

      {/* Non-Blocking Floating Frosted Glass AI Drawer */}
      <AnimatePresence>
        {aiOpen && (
          <motion.div
            initial={{ opacity: 0, y: 12, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.97 }}
            transition={{ duration: 0.16 }}
            className="fixed bottom-[128px] md:bottom-32 left-3 right-3 sm:right-auto sm:left-6 z-[85] sm:w-[400px] max-h-[75dvh] overflow-y-auto rounded-[24px] border border-white/25 border-t-white/45 bg-slate-950/95 backdrop-blur-xl p-3.5 sm:p-4 shadow-[0_28px_80px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.28)] space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/15">
              <div className="flex items-center gap-2.5">
                <div className="relative h-9 w-9 rounded-full border border-sky-300/60 overflow-hidden shrink-0 shadow-md">
                  <img src={aiOrbAvatarSrc} alt="Mena AI" className="h-full w-full object-cover object-center" />
                </div>
                <div>
                  <h3 className="text-xs sm:text-sm font-black text-white flex items-center gap-1.5">
                    <span>سُفرة AI — مستشار المطور</span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                  </h3>
                  <p className="text-[10px] text-sky-300 font-bold">خاص بـ {OWNER_NAME_EN} • تحكم في اللوحة وأنت فاتحه</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                className="rounded-xl border border-white/15 bg-white/10 p-1.5 text-zinc-200 hover:bg-white/20 hover:text-white transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {[
                "تحليل الوضع والأرقام الآن",
                "فين المطاعم بتقف (نقاط الاحتكاك)؟",
                "فرص ترقية Starter إلى PRO",
                "أفكار تسويق ومزايا جديدة",
              ].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={aiLoading}
                  onClick={() => handleSendAi(undefined, chip)}
                  className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/50 hover:bg-amber-500/15 disabled:opacity-50 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/[0.04] backdrop-blur-xl p-3 h-52 sm:h-68 overflow-y-auto space-y-2.5">
              {aiMessages.map((m, idx) => (
                <div key={idx} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
                  <div
                    className={`w-fit max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-xs leading-relaxed backdrop-blur-md ${
                      m.role === "user"
                        ? "bg-amber-400/20 border border-amber-300/40 text-white"
                        : m.isError
                        ? "bg-rose-500/10 border border-rose-400/35 text-rose-100"
                        : "bg-white/[0.09] border border-white/20 text-zinc-100"
                    }`}
                  >
                    {m.role === "assistant" ? renderFounderAiText(m.text) : <div>{m.text}</div>}
                    {m.isError && m.retryPrompt && (
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleSendAi(undefined, m.retryPrompt)}
                        className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[10px] font-black text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 transition"
                      >
                        إعادة المحاولة ↻
                      </button>
                    )}
                    {aiMounted && m.createdAt && (
                      <div className="mt-1 text-[9.5px] text-zinc-400/80 tabular-nums text-left">
                        {formatFounderTime(m.createdAt)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {aiLoading && (
                <div className="flex justify-end">
                  <div className="inline-flex items-center gap-2 rounded-2xl bg-white/[0.09] border border-white/20 px-3.5 py-2 text-[11px] font-bold text-amber-300">
                    <span>المستشار يكتب</span>
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-bounce [animation-delay:0ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-bounce [animation-delay:150ms]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-bounce [animation-delay:300ms]" />
                    </span>
                  </div>
                </div>
              )}
              <div ref={aiBottomRef} />
            </div>

            <form onSubmit={(e) => handleSendAi(e)} className="flex items-end gap-2">
              <textarea
                rows={1}
                value={aiInput}
                onChange={(e) => setAiInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleSendAi();
                  }
                }}
                placeholder="اسأل عن المطاعم، الاشتراكات، أو أي خطة..."
                className="flex-1 resize-none max-h-24 rounded-xl border border-white/20 bg-white/[0.06] backdrop-blur-md px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={!aiInput.trim() || aiLoading}
                className="rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3.5 py-2.5 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 disabled:opacity-50 transition flex items-center gap-1"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Centered Glassmorphic Delete Confirmation Modal (with Full-Screen Blur) */}
      <AnimatePresence>
        {deleteTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => !deleting && setDeleteTarget(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-4"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.18 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl border border-rose-500/35 border-t-white/25 bg-[#0C0F18]/85 backdrop-blur-2xl p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.2)] space-y-5 text-center"
            >
              <div className="mx-auto h-14 w-14 rounded-2xl border border-rose-500/40 bg-rose-500/15 flex items-center justify-center">
                <Trash2 className="h-7 w-7 text-rose-400" />
              </div>

              <div className="space-y-2">
                <h3 className="text-lg font-black text-white">نقل المطعم للأرشيف الآمن (30 يوماً)</h3>
                <p className="text-xs text-zinc-300 leading-relaxed">
                  هل تريد أرشفة مطعم{" "}
                  <strong className="text-amber-300">«{deleteTarget.nameAr}»</strong>{" "}
                  <span dir="ltr" className="font-mono text-zinc-400">(/{deleteTarget.slug})</span>؟
                </p>
                <p className="text-[11px] text-amber-200/90 bg-amber-500/10 border border-amber-500/25 rounded-xl p-2.5 leading-relaxed">
                  سيُحفظ المطعم في سلة المحذوفات لمدة 30 يوماً ويمكنك استرجاعه بضغطة زر من تبويب «الأرشيف والتدقيق»، ولن يُحذف نهائياً إلا بعد كتابة اسمه يدوياً.
                </p>
              </div>

              <div className="flex gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteTarget(null)}
                  className="flex-1 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={confirmDeleteRestaurant}
                  className="flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-rose-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                >
                  {deleting ? "جاري الأرشفة..." : "نعم، انقل للأرشيف"}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile App-Like Bottom Navigation Bar (All 8 tabs fit visibly on 375px) */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/10 bg-[#080B11]/95 backdrop-blur-2xl shadow-[0_-12px_35px_rgba(0,0,0,0.7)]">
        <nav className="grid grid-cols-8 gap-0.5 px-1 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))]">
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
                className={`flex flex-col items-center justify-center gap-0.5 rounded-lg px-0.5 py-1.5 text-[9px] leading-tight font-bold transition whitespace-nowrap min-w-0 ${
                  active ? "text-amber-400 bg-amber-500/10" : "text-zinc-400 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate max-w-full">{item.shortLabel}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
