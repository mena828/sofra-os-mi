"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { buildScreenUrl } from "@/lib/routeUrls";
import { QRCodeSVG } from "qrcode.react";
import {
  PostLoginInstallBanner,
  PwaInstallButton,
  buildLockedStaffPath,
  readStaffLock,
} from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { VersionBadge } from "@/components/VersionBadge";
import { LivePulseDot } from "@/components/LivePulseDot";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { MelorAiWidget } from "@/components/MelorAiWidget";
import { OwnerAccountSecurityCard } from "@/components/OwnerAccountSecurityCard";
import { QrStudioSection } from "@/components/QrStudioSection";
import { TerminalPairingSection } from "@/components/dashboard/TerminalPairingSection";
import {
  clearTempManagerElevation,
  getTerminalPrimaryScreen,
  readTempManagerElevation,
  readTerminalToken,
  touchTempManagerElevation,
} from "@/lib/terminalPairing";
import { useSofra } from "@/lib/store";
import { exportCorporatePdfReport } from "@/lib/pdfReport";
import { formatBusinessDayWindow, getBusinessDayStartMs } from "@/lib/shiftAnalytics";
import { hashManagerPin, isHashedManagerPin } from "@/lib/pinSecurity";
import {
  DEV_WHATSAPP,
  DEV_WHATSAPP_INTL,
  INSTAPAY_NUMBER,
  OWNER_NAME_AR,
  SUPPORT_WHATSAPP,
  SUPPORT_WHATSAPP_INTL,
} from "@/lib/contacts";
import { compressImageFile } from "@/lib/imageUtils";
import {
  compressImageToDataUrl,
  uploadCompressedImage,
} from "@/lib/imageCompress";
import {
  FontFamilyKey,
  MenuItem,
  MenuTemplateKey,
  PlanTier,
  RestaurantConfig,
  StaffRole,
  validateGoogleMapsUrl,
} from "@/lib/types";
import {
  DEFAULT_PLATFORM_PLANS,
  PLAN_FEATURE_CATALOG,
  PlatformBroadcast,
  PlatformPlansMap,
} from "@/lib/superAdminTypes";
import { isPlanFeatureEnabled, resolveEffectivePlanRule } from "@/lib/planLimits";
import { UiPrefsToggles } from "@/components/UiPrefsToggles";
import { useUiPrefs } from "@/lib/uiPrefs";
import {
  LayoutDashboard,
  Palette,
  UtensilsCrossed,
  ShieldCheck,
  QrCode,
  Menu,
  LogOut,
  ExternalLink,
  Plus,
  Trash2,
  Eye,
  EyeOff,
  Printer,
  Star,
  RotateCcw,
  Upload,
  Sparkles,
  Loader2,
  CheckCircle2,
  Users,
  Copy,
  KeyRound,
  RefreshCw,
  Edit3,
  Check,
  Monitor,
  ChefHat,
  Tv,
  Receipt,
  Image as ImageIcon,
  MapPin,
  Navigation,
  Wallet,
  MessageCircle,
  Clock,
  Bike,
  Lock,
  Crown,
  X,
  Phone,
  Mail,
  UserCheck,
  Bell,
  Megaphone,
  Wrench,
  AlertTriangle,
  MoreHorizontal,
  BellRing,
  Settings,
  ChevronDown,
} from "lucide-react";

type TabId =
  | "overview"
  | "branding"
  | "menu"
  | "operations"
  | "receipt"
  | "staff"
  | "qr"
  | "promos"
  | "delivery"
  | "plans";

const PLAN_ORDER: Record<PlanTier, number> = { free: 0, growth: 1, business: 2 };
const PLAN_DISPLAY: Record<PlanTier, string> = { free: "Starter", growth: "PRO", business: "ULTRA" };
const TAB_REQUIRED_PLAN: Partial<Record<TabId, PlanTier>> = {
  receipt: "growth",
  promos: "growth",
  delivery: "growth",
};

const DASHBOARD_TABS: Array<{
  id: TabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "overview", label: "التقارير والأرباح", icon: LayoutDashboard },
  { id: "branding", label: "شكل المنيو والهوية", icon: Palette },
  { id: "menu", label: "المنيو والأصناف", icon: UtensilsCrossed },
  { id: "operations", label: "المطبخ والأمان", icon: ShieldCheck },
  { id: "receipt", label: "مصمم البون", icon: Receipt },
  { id: "staff", label: "الموظفين والشاشات", icon: Users },
  { id: "qr", label: "الترابيزات والـ QR", icon: QrCode },
  { id: "promos", label: "الخصومات والـ AI", icon: Sparkles },
  { id: "delivery", label: "التوصيل والمناطق", icon: Bike },
  { id: "plans", label: "الباقات والاشتراك", icon: Crown },
];

function NumericInput({
  value,
  onCommit,
  fallback = 0,
  step,
  min,
  disabled,
  className,
  placeholder,
}: {
  value: number;
  onCommit: (num: number) => void;
  fallback?: number;
  step?: string;
  min?: number;
  disabled?: boolean;
  className?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = React.useState(String(value));

  React.useEffect(() => {
    setDraft(String(value));
  }, [value]);

  return (
    <input
      type="number"
      step={step}
      min={min}
      disabled={disabled}
      placeholder={placeholder}
      value={draft}
      onChange={(e) => {
        const raw = e.target.value;
        setDraft(raw);
        if (raw.trim() !== "") {
          const parsed = Number(raw);
          if (!Number.isNaN(parsed)) {
            onCommit(parsed);
          }
        }
      }}
      onBlur={() => {
        if (draft.trim() === "" || Number.isNaN(Number(draft))) {
          setDraft(String(fallback));
          onCommit(fallback);
        } else {
          const parsed = Number(draft);
          const finalVal = min !== undefined ? Math.max(min, parsed) : parsed;
          setDraft(String(finalVal));
          onCommit(finalVal);
        }
      }}
      className={className}
    />
  );
}

export default function OwnerDashboardPage() {
  const router = useRouter();
  const {
    restaurant,
    categories,
    menuItems,
    orders,
    waiterCalls,
    shift,
    staffAccounts,
    remoteSynced,
    isAuthenticated,
    updateRestaurant,
    createNewRestaurant,
    switchRestaurantState,
    addStaffAccount,
    updateStaffAccount,
    deleteStaffAccount,
    addMenuItem,
    updateMenuItem,
    deleteMenuItem,
    addCategory,
    toggleCategory,
    deleteCategory,
    reorderCategories,
    refreshRemoteNow,
    resetDemoData,
    cancellationRequests,
    shiftTimeline,
    resolveCancellationRequest,
    cashierMessages = [],
    deviceSessions = [],
    sendCashierMessage,
    revokeDeviceSession,
  } = useSofra();

  const [msgKind, setMsgKind] = useState<"notice" | "approval_code">("notice");
  const [msgText, setMsgText] = useState("");
  const [msgScope, setMsgScope] = useState<"current_branch" | "all_branches">("current_branch");
  const [msgExpiresMins, setMsgExpiresMins] = useState(10);
  const [msgSending, setMsgSending] = useState(false);
  const [msgFeedback, setMsgFeedback] = useState<string | null>(null);
  const [exportLoading, setExportLoading] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [pdfPeriodFilter, setPdfPeriodFilter] = useState<"today" | "7d" | "30d" | "all">("all");

  const [activeTab, setActiveTab] = useState<TabId>("overview");
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [globalDeliveryPhoneOtp, setGlobalDeliveryPhoneOtp] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
    const lock = readStaffLock();
    if (lock && typeof window !== "undefined") {
      window.location.replace(buildLockedStaffPath(lock));
    }
  }, []);

  const isExplicitDemoUrl =
    hydrated &&
    typeof window !== "undefined" &&
    (() => {
      const sp = new URLSearchParams(window.location.search);
      return sp.get("demo") === "1" || sp.get("slug")?.trim().toLowerCase() === "nile-grill";
    })();
  const hasVerifiedImpersonation =
    hydrated &&
    typeof window !== "undefined" &&
    Boolean(sessionStorage.getItem("sofra_impersonate_slug"));
  const [tempManagerRemainingSec, setTempManagerRemainingSec] = useState<number>(0);
  const [isTempManagerActive, setIsTempManagerActive] = useState<boolean>(false);
  const [pairedTerminalOnDevice, setPairedTerminalOnDevice] = useState<boolean>(false);

  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    const term = readTerminalToken();
    setPairedTerminalOnDevice(Boolean(term && !isExplicitDemoUrl));

    const checkElevation = () => {
      const elev = readTempManagerElevation();
      const targetSlug = (term?.slug || restaurant.slug || "").trim().toLowerCase();
      if (elev && (!targetSlug || elev.slug === targetSlug || (isExplicitDemoUrl && elev.isDemo))) {
        setIsTempManagerActive(true);
        const rem = Math.max(0, Math.floor((elev.expiresAt - Date.now()) / 1000));
        setTempManagerRemainingSec(rem);
        return true;
      }
      setIsTempManagerActive(false);
      setTempManagerRemainingSec(0);
      return false;
    };

    checkElevation();

    const onActivity = () => {
      if (readTempManagerElevation()) {
        touchTempManagerElevation();
      }
    };
    const onPopState = () => {
      if (readTerminalToken() && !readTempManagerElevation()) {
        const t = readTerminalToken();
        if (t) {
          router.replace(`/${getTerminalPrimaryScreen(t)}?slug=${encodeURIComponent(t.slug)}&access=pin`);
        }
      }
    };

    const timer = setInterval(() => {
      const elev = readTempManagerElevation();
      if (elev) {
        setIsTempManagerActive(true);
        setTempManagerRemainingSec(Math.max(0, Math.floor((elev.expiresAt - Date.now()) / 1000)));
      } else if (isTempManagerActive) {
        setIsTempManagerActive(false);
        setTempManagerRemainingSec(0);
        const t = readTerminalToken();
        if (t && !isExplicitDemoUrl) {
          router.replace(`/${getTerminalPrimaryScreen(t)}?slug=${encodeURIComponent(t.slug)}&access=pin`);
        } else if (isExplicitDemoUrl) {
          router.replace("/pos?slug=nile-grill&demo=1");
        }
      }
    }, 1000);

    window.addEventListener("pointerdown", onActivity, { passive: true });
    window.addEventListener("keydown", onActivity, { passive: true });
    window.addEventListener("scroll", onActivity, { passive: true });
    window.addEventListener("popstate", onPopState);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
      window.removeEventListener("scroll", onActivity);
      window.removeEventListener("popstate", onPopState);
    };
  }, [hydrated, isExplicitDemoUrl, restaurant.slug, isTempManagerActive, router]);

  const exitTempManagerMode = () => {
    clearTempManagerElevation();
    setIsTempManagerActive(false);
    setTempManagerRemainingSec(0);
    const term = readTerminalToken();
    if (term && !isExplicitDemoUrl) {
      router.replace(`/${getTerminalPrimaryScreen(term)}?slug=${encodeURIComponent(term.slug)}&access=pin`);
      return;
    }
    router.replace(isExplicitDemoUrl ? "/pos?slug=nile-grill&demo=1" : "/pos");
  };

  const isAuthorizedDashboard =
    isExplicitDemoUrl ||
    isTempManagerActive ||
    hasVerifiedImpersonation ||
    (isAuthenticated && !pairedTerminalOnDevice);

  const postToNativeShell = (payload: {
    type:
      | "SOFRA_LOGOUT"
      | "SOFRA_SWITCH_ACCOUNT"
      | "SOFRA_OPEN_APP_SETTINGS"
      | "SOFRA_PRINT_HTML"
      | "SOFRA_SHARE_FILE";
    reason?: string;
    html?: string;
    title?: string;
    dataUrl?: string;
    base64?: string;
    mimeType?: string;
    filename?: string;
  }): boolean => {
    if (typeof window === "undefined") return false;
    const rn = (window as unknown as {
      ReactNativeWebView?: { postMessage?: (msg: string) => void };
    }).ReactNativeWebView;
    if (rn && typeof rn.postMessage === "function") {
      try {
        rn.postMessage(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  };

  const downloadOrShareFile = async (opts: {
    blob: Blob;
    filename: string;
    mimeType: string;
  }): Promise<"native" | "browser"> => {
    if (typeof window === "undefined") return "browser";
    const rn = (window as unknown as {
      ReactNativeWebView?: { postMessage?: (msg: string) => void };
    }).ReactNativeWebView;
    if (rn && typeof rn.postMessage === "function") {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () =>
          typeof reader.result === "string"
            ? resolve(reader.result)
            : reject(new Error("Failed to encode file"));
        reader.onerror = () => reject(new Error("FileReader error"));
        reader.readAsDataURL(opts.blob);
      });
      rn.postMessage(
        JSON.stringify({
          type: "SOFRA_SHARE_FILE",
          dataUrl,
          filename: opts.filename,
          mimeType: opts.mimeType,
        })
      );
      return "native";
    }
    const url = URL.createObjectURL(opts.blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = opts.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return "browser";
  };

  const isMobileAppShell = (): boolean => {
    if (typeof window === "undefined") return false;
    const rn = (window as unknown as { ReactNativeWebView?: unknown }).ReactNativeWebView;
    if (Boolean(rn)) return true;
    if (typeof navigator !== "undefined" && navigator.userAgent?.includes("SofraOwnerApp")) {
      return true;
    }
    try {
      return new URLSearchParams(window.location.search).get("mobile_app") === "1";
    } catch {
      return false;
    }
  };

  useEffect(() => {
    if (!hydrated || !remoteSynced) return;
    if (!isAuthorizedDashboard) {
      const term = readTerminalToken();
      if (term && !isExplicitDemoUrl) {
        router.replace(`/${getTerminalPrimaryScreen(term)}?slug=${encodeURIComponent(term.slug)}&access=pin`);
      } else if (
        isMobileAppShell() &&
        postToNativeShell({ type: "SOFRA_LOGOUT", reason: "session_expired" })
      ) {
        return;
      } else {
        router.replace("/login");
      }
    }
  }, [hydrated, remoteSynced, isAuthorizedDashboard, isExplicitDemoUrl, router]);

  const handleOwnerLogout = async () => {
    if (typeof window !== "undefined") {
      try {
        sessionStorage.removeItem("sofra_impersonate_slug");
        sessionStorage.removeItem("sofra_switching_account");
        localStorage.removeItem(`sofra_pos_unlocked_${restaurant.slug}`);
        localStorage.removeItem("sofra_google_user_v1");
        localStorage.removeItem("sofra_google_access_token");
        localStorage.removeItem("sofra_active_slug");
        localStorage.removeItem("sofra_active_tenant_slug");
        localStorage.removeItem("sofra_session_role");
        localStorage.removeItem("sofra_os_state_v1");
        window.dispatchEvent(new CustomEvent("sofra:google-logout"));
        await fetch("/api/auth-restaurant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "logout" }),
        }).catch(() => {});
      } catch {
        // ignore
      }
      setMobileDrawerOpen(false);
      if (isMobileAppShell() && postToNativeShell({ type: "SOFRA_LOGOUT" })) {
        return;
      }
      window.location.assign("/login");
      return;
    }
    setMobileDrawerOpen(false);
    router.replace("/login");
  };

  // Per-Device Web Push & Browser Notification State
  const [deviceNotifPerm, setDeviceNotifPerm] = useState<
    "granted" | "denied" | "default" | "unsupported"
  >("default");
  const [devicePushSubscribed, setDevicePushSubscribed] = useState(false);
  const [deviceNotifDismissed, setDeviceNotifDismissed] = useState(false);
  const [inNativeApp, setInNativeApp] = useState(false);
  const [deviceIsIosNeedsInstall, setDeviceIsIosNeedsInstall] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [enablingNotif, setEnablingNotif] = useState(false);

  // One-Time 4-Digit Approval Code Generator State
  const [generatedOtpCode, setGeneratedOtpCode] = useState<string | null>(null);
  const [otpExpiresAt, setOtpExpiresAt] = useState<number>(0);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState<number>(0);
  const [otpGenerating, setOtpGenerating] = useState(false);
  const [otpError, setOtpError] = useState<string | null>(null);
  const lastSeenPendingReqRef = React.useRef<string | null>(null);
  const lastSeenTimelineRef = React.useRef<string | null>(null);
  const lastSeenOrderRef = React.useRef<string | null>(null);
  const lastSeenCheckCallRef = React.useRef<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nativeShell = isMobileAppShell();
    setInNativeApp(nativeShell);
    const ua = navigator.userAgent || "";
    if (nativeShell || /SofraOwnerApp/i.test(ua)) {
      setDeviceNotifPerm("unsupported");
      setDeviceNotifDismissed(true);
      return;
    }
    const isIos = /iphone|ipad|ipod/i.test(ua);
    const isStandalone =
      Boolean((navigator as { standalone?: boolean }).standalone) ||
      window.matchMedia?.("(display-mode: standalone)").matches;
    if (isIos && !isStandalone) {
      setDeviceIsIosNeedsInstall(true);
    }
    if (typeof Notification === "undefined") {
      setDeviceNotifPerm("unsupported");
      setDeviceNotifDismissed(true);
      return;
    }
    setDeviceNotifPerm(Notification.permission);

    fetch("/api/push")
      .then((r) => r.json())
      .then(async (data: { vapidConfigured?: boolean; publicKey?: string | null }) => {
        if (data.publicKey) setVapidPublicKey(data.publicKey);
        if (
          Notification.permission === "granted" &&
          "serviceWorker" in navigator &&
          data.publicKey
        ) {
          const reg = await navigator.serviceWorker.ready.catch(() => null);
          const existingSub = await reg?.pushManager?.getSubscription().catch(() => null);
          if (existingSub) {
            setDevicePushSubscribed(true);
          }
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!otpExpiresAt) {
      setOtpSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.max(0, Math.ceil((otpExpiresAt - Date.now()) / 1000));
      setOtpSecondsLeft(left);
      if (left <= 0) {
        setGeneratedOtpCode(null);
        setOtpExpiresAt(0);
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [otpExpiresAt]);

  const urlBase64ToUint8Array = (base64String: string) => {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = window.atob(base64);
    const out = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
    return out;
  };

  const enableDeviceNotifications = async () => {
    if (typeof Notification === "undefined") {
      setDeviceNotifPerm("unsupported");
      return;
    }
    setEnablingNotif(true);
    try {
      const perm = await Notification.requestPermission();
      setDeviceNotifPerm(perm);
      if (perm === "granted" && "serviceWorker" in navigator && vapidPublicKey) {
        const reg = await navigator.serviceWorker.ready.catch(() => null);
        if (reg?.pushManager) {
          let sub = await reg.pushManager.getSubscription();
          if (!sub) {
            sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
            });
          }
          const json = sub.toJSON();
          if (json.endpoint && json.keys?.p256dh && json.keys?.auth) {
            await fetch("/api/push", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "subscribe",
                slug: restaurant.slug,
                deviceLabel: /mobile|android|iphone/i.test(navigator.userAgent)
                  ? "موبايل المدير"
                  : "جهاز المدير",
                subscription: json,
              }),
            });
            setDevicePushSubscribed(true);
          }
        }
      }
    } catch {
      // fallback gracefully to in-app toast
    } finally {
      setEnablingNotif(false);
    }
  };

  const handleGenerateOtp = async () => {
    setOtpGenerating(true);
    setOtpError(null);
    try {
      const res = await fetch("/api/pos-approval", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          slug: restaurant.slug,
          createdBy: restaurant.ownerName || "المدير",
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        expiresAt?: number;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.code) {
        setOtpError(data.error || "تعذر توليد الكود");
        return;
      }
      setGeneratedOtpCode(data.code);
      setOtpExpiresAt(data.expiresAt || Date.now() + 120_000);
    } catch {
      setOtpError("تعذر الاتصال بالخادم لتوليد الكود");
    } finally {
      setOtpGenerating(false);
    }
  };

  // Trigger Browser Notification + Chime on new governance requests, post-prep cancels, new orders, and check requests
  useEffect(() => {
    const fireAlert = (title: string, body: string) => {
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        try {
          new Notification(title, { body, icon: "/icons/icon-192.png?v=2" });
        } catch {
          // ignore
        }
      }
    };

    const pendingReq = (cancellationRequests || []).find((r) => r.status === "pending");
    if (pendingReq && lastSeenPendingReqRef.current && pendingReq.id !== lastSeenPendingReqRef.current) {
      fireAlert(
        pendingReq.actionType === "comp" ? "طلب موافقة ضيافة" : "طلب موافقة إلغاء",
        `أوردر #${pendingReq.orderNumber} — ${pendingReq.reason}`
      );
    }
    if (pendingReq) lastSeenPendingReqRef.current = pendingReq.id;

    const latestReviewTl = (shiftTimeline || []).find((t) => t.needsReview);
    if (latestReviewTl && lastSeenTimelineRef.current && latestReviewTl.id !== lastSeenTimelineRef.current) {
      fireAlert(
        "تنبيه مراجعة — وضع مرن",
        `أوردر #${latestReviewTl.orderNumber || ""} — ${latestReviewTl.reason}`
      );
    }
    if (latestReviewTl) lastSeenTimelineRef.current = latestReviewTl.id;

    const latestPendingOrder = orders.find((o) => o.status === "pending");
    if (latestPendingOrder && lastSeenOrderRef.current && latestPendingOrder.id !== lastSeenOrderRef.current) {
      fireAlert("طلب جديد", `أوردر #${latestPendingOrder.orderNumber} — ${latestPendingOrder.total} ج.م`);
    }
    if (latestPendingOrder) lastSeenOrderRef.current = latestPendingOrder.id;

    const latestCheckCall = waiterCalls.find(
      (w) => !w.resolved && (w.kind === "check_request" || w.reason === "check_request" || w.reason === "bill")
    );
    if (latestCheckCall && lastSeenCheckCallRef.current && latestCheckCall.id !== lastSeenCheckCallRef.current) {
      fireAlert("طلب الحساب", `ترابيزة ${latestCheckCall.tableNumber} تطلب الحساب`);
    }
    if (latestCheckCall) lastSeenCheckCallRef.current = latestCheckCall.id;
  }, [cancellationRequests, shiftTimeline, orders, waiterCalls]);
  const [managerPinDraft, setManagerPinDraft] = useState("");
  const [managerPinSaved, setManagerPinSaved] = useState<string | null>(null);
  const [credCurrentPass, setCredCurrentPass] = useState("");
  const [credNewEmail, setCredNewEmail] = useState("");
  const [credNewPass, setCredNewPass] = useState("");
  const [credSaving, setCredSaving] = useState(false);
  const [credError, setCredError] = useState<string | null>(null);
  const [credMsg, setCredMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!mobileDrawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileDrawerOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileDrawerOpen]);
  const [previewFont, setPreviewFont] = useState<FontFamilyKey | null>(null);
  const [brandingError, setBrandingError] = useState<string | null>(null);
  const [floatingToast, setFloatingToast] = useState<string | null>(null);
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [branchModalOpen, setBranchModalOpen] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [newBranchCity, setNewBranchCity] = useState("الإسكندرية");
  const [branchSwitching, setBranchSwitching] = useState(false);
  const [previewReceipt, setPreviewReceipt] = useState<RestaurantConfig["receiptConfig"] | null>(null);
  const [previewReceiptLogo, setPreviewReceiptLogo] = useState<string | null>(null);
  const [upgradeTarget, setUpgradeTarget] = useState<{
    plan: PlanTier;
    name: string;
    monthly: number;
    yearly: number;
  } | null>(null);
  const [upCycle, setUpCycle] = useState<"monthly" | "yearly">("monthly");
  const [upMethod, setUpMethod] = useState<"wallet" | "instapay">("instapay");
  const [upTxRef, setUpTxRef] = useState("");
  const [upScreenshot, setUpScreenshot] = useState("");
  const [upSubmitting, setUpSubmitting] = useState(false);
  const [upError, setUpError] = useState<string | null>(null);
  const [upCopied, setUpCopied] = useState<string | null>(null);
  const [upCouponCode, setUpCouponCode] = useState("");
  const [upCouponApplied, setUpCouponApplied] = useState<{
    code: string;
    discountType: "percent" | "fixed";
    discountPercent: number;
    discountAmountEgp: number;
  } | null>(null);
  const [upCouponError, setUpCouponError] = useState<string | null>(null);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap>(DEFAULT_PLATFORM_PLANS);
  const { theme, lang, isEn, toggleTheme, toggleLang } = useUiPrefs();
  const [platformPayments, setPlatformPayments] = useState<{
    instapayNumber: string;
    walletNumber: string;
    instapayHandle: string;
    paymentName: string;
  }>({
    instapayNumber: INSTAPAY_NUMBER,
    walletNumber: DEV_WHATSAPP,
    instapayHandle: "",
    paymentName: OWNER_NAME_AR,
  });
  const [pendingUpgrade, setPendingUpgrade] = useState<{
    id: string;
    targetPlan: PlanTier;
    billingCycle: "monthly" | "yearly";
    amountEgp: number;
    txRef: string;
    hasScreenshot: boolean;
  } | null>(null);
  const [editUpgradeOpen, setEditUpgradeOpen] = useState(false);
  const [editTxRef, setEditTxRef] = useState("");
  const [editScreenshot, setEditScreenshot] = useState("");
  const [editUpgradeSaving, setEditUpgradeSaving] = useState(false);
  const [editUpgradeError, setEditUpgradeError] = useState<string | null>(null);
  const [copiedShiftId, setCopiedShiftId] = useState<string | null>(null);
  const [expandedShiftTimelineId, setExpandedShiftTimelineId] = useState<string | null>(null);
  const [shiftPage, setShiftPage] = useState(0);
  const [recentBillingDecision, setRecentBillingDecision] = useState<{
    id: string;
    targetPlan: PlanTier;
    billingCycle: "monthly" | "yearly";
    amountEgp: number;
    txRef: string;
    status: "approved" | "rejected";
    adminNote?: string | null;
    decidedAt: number;
  } | null>(null);
  const [supportTicketsInbox, setSupportTicketsInbox] = useState<
    Array<{
      id: string;
      subject: string;
      message: string;
      status: string;
      adminReply?: string;
      repliedAt?: number;
      createdAt: number;
    }>
  >([]);
  const [onboardingDismissed, setOnboardingDismissed] = useState(false);
  const [onboardingQrDone, setOnboardingQrDone] = useState(false);
  const isStarterPlan = (restaurant.plan || "free") === "free";

  useEffect(() => {
    if (typeof window === "undefined" || !restaurant.slug) return;
    try {
      setOnboardingDismissed(
        localStorage.getItem(`sofra_onboarding_dismissed_${restaurant.slug}`) === "1"
      );
      setOnboardingQrDone(
        localStorage.getItem(`sofra_onboarding_qr_${restaurant.slug}`) === "1"
      );
    } catch {
      // ignore
    }
  }, [restaurant.slug]);

  useEffect(() => {
    if (!restaurant.slug || restaurant.slug === "nile-grill") {
      setPendingUpgrade(null);
      setRecentBillingDecision(null);
      setSupportTicketsInbox([]);
      return;
    }
    let cancelled = false;
    fetch(`/api/billing?slug=${encodeURIComponent(restaurant.slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d?.ok && d.pendingRequest) {
          setPendingUpgrade(d.pendingRequest);
          setEditTxRef(d.pendingRequest.txRef || "");
        } else {
          setPendingUpgrade(null);
        }
        setRecentBillingDecision(d?.ok && d.recentDecision ? d.recentDecision : null);
      })
      .catch(() => {});

    fetch(`/api/support?slug=${encodeURIComponent(restaurant.slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && Array.isArray(d?.tickets)) {
          setSupportTicketsInbox(d.tickets);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [restaurant.slug]);

  const linkedBranches =
    restaurant.branches && restaurant.branches.length > 0
      ? restaurant.branches.map((b) => ({
          ...b,
          slug: b.slug || restaurant.slug,
        }))
      : [{ id: "main", slug: restaurant.slug, nameAr: restaurant.nameAr, city: restaurant.city }];

  const handleSwitchBranch = async (targetSlug: string) => {
    setBranchMenuOpen(false);
    if (!targetSlug || targetSlug === restaurant.slug) return;
    setBranchSwitching(true);
    try {
      // Cache current branch locally before switching
      const currentSnapshot = {
        restaurant,
        categories,
        menuItems,
        orders,
        waiterCalls,
        shift,
        staffAccounts,
        nextOrderNumber: 101,
      };
      try {
        localStorage.setItem(`sofra_branch_cache_${restaurant.slug}`, JSON.stringify(currentSnapshot));
      } catch {
        // ignore
      }

      const res = await fetch(`/api/tenant-sync?slug=${encodeURIComponent(targetSlug)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (data?.found && data?.state?.restaurant) {
        switchRestaurantState(data.state);
        showFloatingToast(`تم الانتقال إلى ${data.state.restaurant.nameAr} ✓`);
        return;
      }

      const cachedRaw = localStorage.getItem(`sofra_branch_cache_${targetSlug}`);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached?.restaurant) {
          switchRestaurantState(cached);
          showFloatingToast(`تم الانتقال إلى ${cached.restaurant.nameAr} ✓`);
          return;
        }
      }
      showFloatingToast("تعذر تحميل بيانات الفرع — حاول مرة أخرى");
    } catch {
      showFloatingToast("تعذر الاتصال بالسيرفر لتبديل الفرع");
    } finally {
      setBranchSwitching(false);
    }
  };

  const handleCreateBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (restaurant.plan !== "business") {
      setBranchModalOpen(false);
      showFloatingToast("إضافة فروع مستقلة متاح في باقة ULTRA فقط 🔒");
      return;
    }
    const cleanName = newBranchName.trim();
    const cleanCity = newBranchCity.trim() || "الإسكندرية";
    if (!cleanName) return;

    const baseSlug = restaurant.slug.replace(/-b[a-z0-9]+$/, "");
    const newSlug = `${baseSlug}-b${Date.now().toString(36).slice(-4)}`;
    const updatedBranches = [
      ...linkedBranches,
      {
        id: `br-${Date.now().toString(36)}`,
        slug: newSlug,
        nameAr: cleanName,
        city: cleanCity,
        active: true,
      },
    ];

    // Save current branch with updated branch list first
    const currentWithBranches = {
      restaurant: { ...restaurant, branches: updatedBranches },
      categories,
      menuItems,
      orders,
      waiterCalls,
      shift,
      staffAccounts,
      nextOrderNumber: 101,
    };
    try {
      localStorage.setItem(
        `sofra_branch_cache_${restaurant.slug}`,
        JSON.stringify(currentWithBranches)
      );
    } catch {
      // ignore
    }
    if (restaurant.slug !== "nile-grill") {
      fetch("/api/tenant-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug: restaurant.slug, state: currentWithBranches }),
      }).catch(() => {});
    }

    // Create the new independent branch workspace
    createNewRestaurant({
      nameAr: cleanName,
      slug: newSlug,
      city: cleanCity,
      plan: "business",
      ownerEmail: restaurant.ownerEmail,
      ownerPhone: restaurant.ownerPhone,
      ownerPassword: restaurant.ownerPassword,
    });
    // Ensure new branch inherits ownerName, branches list, and activeBranchId
    setTimeout(() => {
      updateRestaurant({
        ownerName: restaurant.ownerName,
        branches: updatedBranches,
        activeBranchId: updatedBranches[updatedBranches.length - 1].id,
      });
    }, 60);

    setNewBranchName("");
    setBranchModalOpen(false);
    showFloatingToast(`تم إنشاء ${cleanName} بلوحة تحكم ومنيو مستقل ✓`);
  };

  const showFloatingToast = (msg: string) => {
    setFloatingToast(msg);
    setTimeout(() => setFloatingToast((prev) => (prev === msg ? null : prev)), 2200);
  };

  const isFeatureLocked = (feature: "receipt" | "promos" | "delivery"): boolean => {
    const ov = restaurant.featureOverrides?.[feature];
    if (typeof ov === "boolean") return !ov;
    return PLAN_ORDER[restaurant.plan || "free"] < PLAN_ORDER["growth"];
  };

  // New Menu Item State
  const [newName, setNewName] = useState("");
  const [newPrice, setNewPrice] = useState("150");
  const [newCat, setNewCat] = useState(categories[0]?.id || "grills");
  const [newDesc, setNewDesc] = useState("");
  const [newImage, setNewImage] = useState("");

  // Full Item Editor Modal State
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [newAddonName, setNewAddonName] = useState("");
  const [newAddonPrice, setNewAddonPrice] = useState("15");

  // New Category State
  const [newCatName, setNewCatName] = useState("");
  const [newCatIcon, setNewCatIcon] = useState("🍽️");

  // AI Menu Import State
  const [importOpen, setImportOpen] = useState(false);
  const [importRawText, setImportRawText] = useState("");
  const [importLoading, setImportLoading] = useState(false);
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [importedPreview, setImportedPreview] = useState<
    Array<{ nameAr: string; descAr: string; price: number; categoryId: string; image: string }>
  >([]);

  // Delivery Zone & Promo Code inputs
  const [zoneName, setZoneName] = useState("");
  const [zoneFee, setZoneFee] = useState("25");
  const [promoCodeInput, setPromoCodeInput] = useState("");
  const [promoDiscountInput, setPromoDiscountInput] = useState("20");
  const [promoDescInput, setPromoDescInput] = useState("");
  const [promoFontStyle, setPromoFontStyle] = useState<"modern-bold" | "luxury-calligraphy" | "geometric">("modern-bold");
  const [promoPlacement, setPromoPlacement] = useState<"center-3d" | "top-right" | "bottom-glass">("center-3d");
  const [promoLighting, setPromoLighting] = useState<"match-brand" | "golden-dramatic" | "neon-studio" | "daylight-clean">("match-brand");
  const [activePromoPrompt, setActivePromoPrompt] = useState<{
    code: string;
    prompt: string;
    styleIdx: number;
  } | null>(null);

  // Global Platform Broadcast Banner & Notifications Inbox
  const [platformAnnouncement, setPlatformAnnouncement] = useState("");
  const [dismissedAnnouncement, setDismissedAnnouncement] = useState("");
  const [platformBroadcasts, setPlatformBroadcasts] = useState<PlatformBroadcast[]>([]);
  const [dismissedBroadcastIds, setDismissedBroadcastIds] = useState<string[]>([]);
  const [broadcastTick, setBroadcastTick] = useState<number>(0);
  const [inboxOpen, setInboxOpen] = useState(false);
  const [floatingInboxOpen, setFloatingInboxOpen] = useState(false);

  // Developer & Support Contact Modal
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportTopic, setSupportTopic] = useState("مشكلة فنية");
  const [supportNote, setSupportNote] = useState("");

  React.useEffect(() => {
    setBroadcastTick(Date.now());
    if (!platformBroadcasts.some((b) => b.expiresAtIso)) return;
    const t = setInterval(() => setBroadcastTick(Date.now()), 5000);
    return () => clearInterval(t);
  }, [platformBroadcasts]);

  React.useEffect(() => {
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let backoffIdx = -1;
    let lastFetchAt = 0;
    const BASE_MS = 30000;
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
        void fetchAnnouncement();
      }, delayMs);
    };

    const fetchAnnouncement = async () => {
      if (disposed || stopped || !canRun()) {
        clearTimer();
        return;
      }
      const now = Date.now();
      if (now - lastFetchAt < 2000) {
        scheduleNext();
        return;
      }
      lastFetchAt = now;

      try {
        const r = await fetch("/api/platform-config", { cache: "no-store" });
        if (r.status === 401 || r.status === 404) {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            stopped = true;
            clearTimer();
            return;
          }
          scheduleNext(BACKOFF_MS[backoffIdx]);
          return;
        }
        const d = await r.json();
        if (String(d?.code || d?.error?.code || "") === "42501") {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            stopped = true;
            clearTimer();
            return;
          }
          scheduleNext(BACKOFF_MS[backoffIdx]);
          return;
        }
        if (r.ok) backoffIdx = -1;
        if (!disposed && Array.isArray(d?.broadcasts)) {
          setPlatformBroadcasts(d.broadcasts);
        }
        if (!disposed && typeof d?.platformAnnouncement === "string") {
          setPlatformAnnouncement(d.platformAnnouncement);
        }
        if (!disposed && d?.killSwitches) {
          setGlobalDeliveryPhoneOtp(Boolean(d.killSwitches.deliveryPhoneOtp));
        }
        if (!disposed && d?.platformPlans) {
          setPlatformPlans({
            free: { ...DEFAULT_PLATFORM_PLANS.free, ...(d.platformPlans.free || {}) },
            growth: { ...DEFAULT_PLATFORM_PLANS.growth, ...(d.platformPlans.growth || {}) },
            business: { ...DEFAULT_PLATFORM_PLANS.business, ...(d.platformPlans.business || {}) },
          });
        }
        if (!disposed && (d?.instapayNumber || d?.walletNumber || d?.paymentName)) {
          setPlatformPayments({
            instapayNumber: d.instapayNumber || INSTAPAY_NUMBER,
            walletNumber: d.walletNumber || DEV_WHATSAPP,
            instapayHandle: d.instapayHandle || "",
            paymentName: d.paymentName || OWNER_NAME_AR,
          });
        }
      } catch {
        // keep relaxed cadence
      }
      scheduleNext();
    };

    const onResumeOrPause = () => {
      if (canRun()) {
        void fetchAnnouncement();
      } else {
        clearTimer();
      }
    };

    void fetchAnnouncement();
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
  }, []);
  const [copiedPromoPrompt, setCopiedPromoPrompt] = useState(false);

  // GPS & Maps input state
  const [mapsLinkInput, setMapsLinkInput] = useState("");
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);
  const [gpsPairId, setGpsPairId] = useState<string | null>(null);

  React.useEffect(() => {
    if (!gpsPairId) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    let backoffIdx = -1;
    let lastPollAt = 0;
    const BASE_MS = 15000;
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
        void pollGps();
      }, delayMs);
    };

    const pollGps = async () => {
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

      try {
        const res = await fetch(`/api/gps-sync?pairId=${encodeURIComponent(gpsPairId)}`);
        if (res.status === 401 || res.status === 404) {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            stopped = true;
            clearTimer();
            return;
          }
          scheduleNext(BACKOFF_MS[backoffIdx]);
          return;
        }
        const data = await res.json();
        if (String(data?.code || data?.error?.code || "") === "42501") {
          backoffIdx += 1;
          if (backoffIdx >= BACKOFF_MS.length) {
            stopped = true;
            clearTimer();
            return;
          }
          scheduleNext(BACKOFF_MS[backoffIdx]);
          return;
        }
        if (res.ok) backoffIdx = -1;
        if (!disposed && data?.found && typeof data.lat === "number" && typeof data.lng === "number") {
          updateRestaurant({ latitude: data.lat, longitude: data.lng });
          setGpsStatusMsg(
            `✓ تم استلام إحداثيات الموبايل بدقة بنجاح (${data.lat}, ${data.lng}) — دقة ±${data.accuracy || 5}م`
          );
          setGpsPairId(null);
          return;
        }
      } catch {
        // keep polling silently
      }
      scheduleNext();
    };

    const onResumeOrPause = () => {
      if (canRun()) {
        void pollGps();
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
  }, [gpsPairId, updateRestaurant]);

  // Staff Account State
  const [staffUsername, setStaffUsername] = useState("");
  const [staffPassword, setStaffPassword] = useState("1234");
  const [staffRole, setStaffRole] = useState<StaffRole>("cashier");
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [editPassVal, setEditPassVal] = useState("");
  const [copiedLink, setCopiedLink] = useState<string | null>(null);

  // Dynamic QR Tables State
  const [customTableNum, setCustomTableNum] = useState("");
  const [newRoomName, setNewRoomName] = useState("");
  const [newRoomRate, setNewRoomRate] = useState("100");

  // Online link copy state
  const [copiedOnlineLink, setCopiedOnlineLink] = useState(false);
  const [saveToast, setSaveToast] = useState(false);
  const [giftDropdownOpen, setGiftDropdownOpen] = useState(false);

  const isDemoMode = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const validOrders = orders.filter((o) => o.status !== "rejected");
  const totalRevenue = validOrders.reduce((s, o) => s + o.total, 0);
  const avgOrder = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;
  const ratedOrders = orders.filter((o) => o.rating && o.rating > 0);
  const avgRating =
    ratedOrders.length > 0
      ? (ratedOrders.reduce((s, o) => s + (o.rating || 0), 0) / ratedOrders.length).toFixed(1)
      : null;

  const baseUrl =
    hydrated && typeof window !== "undefined" ? window.location.origin : "https://sofraos.com";

  // Top Selling Items for Accounting & Review
  const topDishes = React.useMemo(() => {
    const counts = new Map<string, { name: string; qty: number; revenue: number }>();
    validOrders.forEach((o) => {
      o.items.forEach((it) => {
        const cur = counts.get(it.menuItemId) || { name: it.nameAr, qty: 0, revenue: 0 };
        cur.qty += it.quantity;
        cur.revenue += it.unitPrice * it.quantity;
        counts.set(it.menuItemId, cur);
      });
    });
    return Array.from(counts.values()).sort((a, b) => b.qty - a.qty).slice(0, 5);
  }, [validOrders]);

  const buildGeminiPromoPrompt = (
    code: string,
    discountPercent: number,
    description: string | undefined,
    styleIdx: number
  ) => {
    const fontLabels: Record<typeof promoFontStyle, string> = {
      "modern-bold": "Bold modern Arabic display typography (like Cairo/Hamdy Bold), ultra-crisp, high-impact",
      "luxury-calligraphy": "Elegant modern Arabic Thuluth/Diwani luxury calligraphy blended with clean geometric numerals",
      "geometric": "Minimalist geometric Arabic & English sans-serif typography, balanced editorial spacing",
    };
    const placementLabels: Record<typeof promoPlacement, string> = {
      "center-3d": "Centered floating 3D frosted-glass badge right in the middle of the composition",
      "top-right": "Positioned cleanly in the top-right corner paired with the restaurant logo",
      "bottom-glass": "Anchored in a sleek bottom frosted-glass ribbon spanning across the lower third",
    };
    const templateTone =
      restaurant.template === "classic-light"
        ? "warm sunlit cream & stone luxury aesthetic"
        : restaurant.template === "street-fast"
        ? "bold high-energy street-food neon & dark contrast"
        : "luxury dark obsidian 3D glassmorphic studio";
    const lightingLabels: Record<typeof promoLighting, string> = {
      "match-brand": `Match the restaurant's exact brand identity (${templateTone}) with primary accent color ${restaurant.primaryColor} and subtle specular rim lighting`,
      "golden-dramatic": "Dramatic warm golden-hour rim lighting with dark matte shadows and glowing amber highlights",
      "neon-studio": `Vibrant studio neon edge lighting in ${restaurant.primaryColor} and emerald accents on deep charcoal`,
      "daylight-clean": "Crisp bright editorial daylight, soft natural shadows, clean appetizing commercial look",
    };
    const topMenuNames = menuItems
      .filter((m) => m.available)
      .slice(0, 3)
      .map((m) => `${m.nameAr} (${m.nameEn})`)
      .join(", ");
    const descLine = description?.trim()
      ? `Offer details: "${description.trim()}".`
      : `Special ${discountPercent}% OFF discount on direct orders.`;

    return `Create a bespoke, ultra-high-resolution promotional poster (1:1 square) for "${restaurant.nameAr}" (${restaurant.nameEn}), Variation #${(styleIdx % 6) + 1}.
1. BRANDING & LOGO: Place the attached restaurant LOGO cleanly at the top with "${restaurant.nameAr}" clearly readable.
2. FEATURED DISHES (ONLY real dishes from their menu): Visually showcase appetizing gourmet photography of ${topMenuNames || "their signature grilled dishes"}. Do NOT add unrelated foods.
3. TYPOGRAPHY & FONT: ${fontLabels[promoFontStyle]}.
4. CODE & DISCOUNT PLACEMENT: Feature "${discountPercent}% خصم" and Promo Code "${code}" at: ${placementLabels[promoPlacement]}. ${descLine}
5. COLORS & LIGHTING: ${lightingLabels[promoLighting]}.
Keep the layout clean, premium, and completely free of generic AI clutter.`;
  };

  const handleDetectOwnerGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatusMsg("المتصفح لا يدعم تحديد الموقع الجغرافي (GPS).");
      return;
    }
    setGpsStatusMsg("جاري تحديد موقع المطعم بدقة...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const acc = Math.round(pos.coords.accuracy || 0);
        updateRestaurant({ latitude: lat, longitude: lng });
        setGpsStatusMsg(
          `✓ تم حفظ إحداثيات المطعم بنجاح (${lat}, ${lng}) — دقة الجهاز ±${acc}م`
        );
      },
      () => {
        setGpsStatusMsg("تعذر الوصول للـ GPS — تأكد من السماح للمتصفح بالموقع أو أضف الإحداثيات من خرائط جوجل.");
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 10000 }
    );
  };

  const handleParseMapsLink = () => {
    const raw = mapsLinkInput.trim();
    if (!raw) return;
    // Matches @lat,lng or q=lat,lng or plain "lat, lng"
    const match = raw.match(/(-?\d{1,3}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
    if (match) {
      const lat = Number(parseFloat(match[1]).toFixed(6));
      const lng = Number(parseFloat(match[2]).toFixed(6));
      updateRestaurant({ latitude: lat, longitude: lng });
      setGpsStatusMsg(`✓ تم استخراج الإحداثيات من خرائط جوجل وحفظها (${lat}, ${lng})`);
      setMapsLinkInput("");
    } else {
      setGpsStatusMsg("لم يتم العثور على إحداثيات في الرابط — انسخ رابط خرائط جوجل أو اكتب خط العرض والطول مثل: 24.0889, 32.8998");
    }
  };

  const handleAddItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newDesc.trim()) return;
    addMenuItem({
      id: `m-${Date.now()}`,
      categoryId: newCat,
      nameAr: newName.trim(),
      nameEn: newName.trim(),
      descAr: newDesc.trim(),
      descEn: newDesc.trim(),
      price: Number(newPrice) || 100,
      image:
        newImage.trim() ||
        "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=800&q=80",
      available: true,
      addons: [],
    });
    setNewName("");
    setNewDesc("");
    setNewImage("");
  };

  const handleImportAnalyze = async (file?: File) => {
    setImportLoading(true);
    setImportNotice(null);
    try {
      let rawText = importRawText;
      let imageBase64 = "";
      let mimeType = "image/jpeg";
      const isImgFile =
        file &&
        (file.type.startsWith("image/") ||
          /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name));

      if (file) {
        if (isImgFile) {
          mimeType = file.type && file.type.startsWith("image/") ? file.type : "image/jpeg";
          imageBase64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => {
              const dataUrl = String(reader.result || "");
              const img = new Image();
              img.onload = () => {
                const maxW = 1600;
                const scale = img.width > maxW ? maxW / img.width : 1;
                const canvas = document.createElement("canvas");
                canvas.width = Math.round(img.width * scale);
                canvas.height = Math.round(img.height * scale);
                const ctx = canvas.getContext("2d");
                if (ctx) {
                  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                  mimeType = "image/jpeg";
                  resolve(canvas.toDataURL("image/jpeg", 0.82));
                } else {
                  resolve(dataUrl);
                }
              };
              img.onerror = () => resolve(dataUrl);
              img.src = dataUrl;
            };
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
        } else if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
          mimeType = "application/pdf";
          imageBase64 = await new Promise<string>((resolve) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result || ""));
            reader.onerror = () => resolve("");
            reader.readAsDataURL(file);
          });
        } else {
          rawText = await file.text();
          setImportRawText(rawText);
        }
      }

      const res = await fetch("/api/import-menu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText, imageBase64, mimeType }),
      });
      const data = await res.json();
      if (!res.ok) {
        setImportNotice(data.message || "تعذر تحليل الملف — جرب صورة أوضح أو الصق النص من Gemini");
        return;
      }
      if (data.message) setImportNotice(data.message);
      if (Array.isArray(data.items)) {
        setImportedPreview(data.items);
        if (data.items.length === 0 && !data.message) {
          setImportNotice("لم يتم العثور على أصناف واضحة — تأكد من وضوح الصورة أو استخدم برومبت Gemini");
        }
      }
    } catch {
      setImportNotice("حدث خطأ أثناء رفع الصورة — تأكد من اتصال الإنترنت وحاول مرة أخرى");
    } finally {
      setImportLoading(false);
    }
  };

  const confirmImportAll = () => {
    importedPreview.forEach((dish, idx) => {
      addMenuItem({
        id: `imp-${Date.now()}-${idx}`,
        categoryId: dish.categoryId || "grills",
        nameAr: dish.nameAr,
        nameEn: dish.nameAr,
        descAr: dish.descAr,
        descEn: dish.descAr,
        price: dish.price,
        image: dish.image,
        available: true,
        addons: [],
      });
    });
    setImportedPreview([]);
    setImportRawText("");
    setImportOpen(false);
  };

  const peakHours = [
    { hour: "1 ظ", pct: 25 },
    { hour: "3 ع", pct: 48 },
    { hour: "5 م", pct: 62 },
    { hour: "7 م", pct: 85 },
    { hour: "9 م", pct: 100 },
    { hour: "11 م", pct: 74 },
  ];

  const tableCount = Math.max(1, restaurant.tableCount || 5);
  const unreadInboxCount =
    platformBroadcasts.filter(
      (b) =>
        (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) &&
        (b.audience === "all" || b.audience === "managers")
    ).length +
    (restaurant.directNotice?.message ? 1 : 0) +
    (pendingUpgrade ? 1 : 0) +
    (recentBillingDecision ? 1 : 0) +
    supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length;

  if (!hydrated || !remoteSynced || !isAuthorizedDashboard) {
    return (
      <div className="min-h-screen bg-[#07080B] flex items-center justify-center p-4 text-zinc-300" dir="rtl">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="h-9 w-9 rounded-full border-2 border-amber-400/30 border-t-amber-400 animate-spin" />
          <p className="text-xs font-bold text-zinc-400">جاري التحقق من جلسة المدير...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full max-w-full overflow-x-clip bg-[#07080B] text-zinc-100 pb-24 lg:pb-8">
      <ImpersonationBanner
        restaurantName={restaurant.nameAr}
        role="owner"
        directNotice={restaurant.directNotice}
      />
      {isTempManagerActive && (
        <div
          dir="rtl"
          className="no-print sticky top-0 z-40 border-b border-amber-400/40 bg-amber-500/15 backdrop-blur-xl px-4 py-2"
        >
          <div className="mx-auto max-w-[1600px] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 font-black text-amber-200">
              <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
              <span>
                وضع المدير المؤقت نشط — إغلاق تلقائي بعد{" "}
                <span dir="ltr" className="font-mono text-white">
                  {String(Math.floor(tempManagerRemainingSec / 60)).padStart(2, "0")}:
                  {String(tempManagerRemainingSec % 60).padStart(2, "0")}
                </span>
              </span>
            </div>
            <button
              type="button"
              onClick={exitTempManagerMode}
              className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition cursor-pointer"
            >
              إغلاق وضع المدير والعودة للكاشير
            </button>
          </div>
        </div>
      )}
      {/* Executive Glass Header */}
      <header className="sticky top-0 z-30 rounded-b-3xl md:rounded-none border-b border-amber-500/20 md:border-white/10 bg-[#0B0C11]/85 md:bg-[#0B0D13]/90 backdrop-blur-xl md:backdrop-blur-2xl px-3.5 py-2 md:py-2.5 sm:px-5 no-print shadow-[0_8px_30px_rgba(0,0,0,0.6)] md:shadow-none">
        {/* Mobile Single-Row Glass Top Bar (< 768px) */}
        <div className="flex md:hidden items-center justify-between gap-2 h-11">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="أقسام لوحة التحكم"
              className="h-9 w-9 shrink-0 rounded-xl border border-white/10 bg-white/[0.06] flex items-center justify-center text-zinc-100 hover:bg-white/10 active:scale-95 transition"
            >
              <Menu className="h-4 w-4" />
            </button>
            <SofraBrandLogo className="h-8 w-8 shrink-0" />
            <div className="min-w-0 flex-1 flex flex-col justify-center">
              <span className="text-[13px] font-black text-white truncate leading-tight">
                {restaurant.nameAr}
              </span>
              <span className="inline-flex items-center gap-1 text-[9.5px] font-bold text-emerald-400 leading-tight mt-0.5">
                <LivePulseDot size="sm" />
                <span>مباشر</span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                updateRestaurant({});
                setSaveToast(true);
                setTimeout(() => setSaveToast(false), 2500);
              }}
              className="h-9 inline-flex items-center gap-1 rounded-xl bg-gradient-to-l from-emerald-400 to-emerald-500 px-3 text-[11px] font-black text-zinc-950 shadow-[0_0_16px_rgba(16,185,129,0.38)] hover:brightness-110 active:scale-95 transition whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{saveToast ? "تم ✓" : "حفظ"}</span>
            </button>
            <button
              type="button"
              onClick={() => setInboxOpen(true)}
              aria-label="الرسائل والإشعارات"
              className="relative h-9 w-9 shrink-0 rounded-xl border border-amber-400/35 bg-amber-500/12 flex items-center justify-center text-amber-300 hover:bg-amber-500/20 active:scale-95 transition"
            >
              <Bell className="h-4 w-4" />
              {unreadInboxCount > 0 && (
                <span className="absolute -top-1 -left-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[9px] font-black text-zinc-950 ring-2 ring-[#0B0D13]">
                  {unreadInboxCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Desktop & Tablet Header (md+) — Unchanged */}
        <div className="hidden md:flex mx-auto max-w-[1600px] flex-wrap xl:flex-nowrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="flex items-center gap-2.5 min-w-0 w-full xl:w-auto">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              aria-label="أقسام لوحة التحكم"
              className="lg:hidden rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-200 hover:bg-white/10 hover:text-white transition shrink-0"
            >
              <Menu className="h-5 w-5" />
            </button>
            <SofraBrandLogo className="h-10 w-10 shrink-0" />
            <div className="min-w-0 flex-1">
              <h1 className="text-sm sm:text-base font-black flex items-center gap-1.5 whitespace-nowrap min-w-0">
                <span className="bg-gradient-to-l from-amber-300 via-amber-400 to-amber-500 bg-clip-text text-transparent shrink-0">
                  لوحة التحكم
                </span>
                <span className="text-zinc-500 shrink-0">—</span>
                <span className="text-white truncate">{restaurant.nameAr}</span>
              </h1>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                <p className="text-[10px] sm:text-[11px] text-emerald-400 font-bold flex items-center gap-1.5 whitespace-nowrap">
                  <LivePulseDot size="sm" />
                  تحديثات لحظية مباشرة
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("plans")}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300 hover:bg-amber-500/25 transition whitespace-nowrap"
                >
                  <Crown className="h-3 w-3" />
                  باقة {PLAN_DISPLAY[restaurant.plan] || "Starter"}
                  {restaurant.plan === "free"
                    ? " • مجانية"
                    : hydrated && restaurant.subscriptionEndsAt
                      ? ` • باقي ${Math.max(0, Math.ceil((restaurant.subscriptionEndsAt - Date.now()) / 86400000))} يوم`
                      : ""}
                </button>
                {pendingUpgrade && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditTxRef(pendingUpgrade.txRef);
                      setEditScreenshot("");
                      setEditUpgradeError(null);
                      setEditUpgradeOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/25 transition whitespace-nowrap"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
                    <span>طلب ترقيتك قيد المراجعة</span>
                    <span className="text-sky-300/80 underline">تعديل</span>
                  </button>
                )}
                {isDemoMode && (
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoData();
                      setFloatingToast("✓ تم إعادة ضبط بيانات الديمو بنجاح");
                      setTimeout(() => setFloatingToast(null), 3000);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-300 hover:text-white transition whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>إعادة ضبط الديمو</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="w-full xl:w-auto min-w-0 flex flex-wrap xl:flex-nowrap items-center justify-start gap-1.5 sm:gap-2 pb-0.5 xl:pb-0">
            {/* Header Branch Switcher right next to Menu Link */}
            <div className="relative shrink-0 snap-start">
              <button
                type="button"
                disabled={branchSwitching}
                onClick={() => setBranchMenuOpen((v) => !v)}
                className="flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-2.5 py-2 text-[11px] font-bold text-sky-200 hover:bg-sky-500/25 transition whitespace-nowrap shrink-0"
              >
                <MapPin className="h-3.5 w-3.5 text-sky-300" />
                <span className="max-w-[110px] truncate">
                  {branchSwitching ? "جاري التحويل..." : restaurant.nameAr}
                </span>
                <span className="text-[9px] opacity-80">▼</span>
              </button>

              {branchMenuOpen && (
                <div className="fixed top-[122px] right-3 xl:absolute xl:top-auto xl:left-0 xl:right-auto xl:mt-2 z-[70] w-64 max-w-[calc(100vw-1.5rem)] max-h-[70dvh] overflow-y-auto rounded-2xl border border-white/15 border-t-white/30 bg-[#0F1219]/95 backdrop-blur-2xl p-2 shadow-[0_24px_60px_rgba(0,0,0,0.9)] space-y-1">
                  <p className="px-2.5 py-1 text-[10px] font-black text-zinc-400">
                    اختر الفرع لإدارة إعداداته ومنيوه:
                  </p>
                  {linkedBranches.map((br) => {
                    const isCurrent = (br.slug || restaurant.slug) === restaurant.slug;
                    return (
                      <button
                        key={br.id}
                        type="button"
                        onClick={() => handleSwitchBranch(br.slug || restaurant.slug)}
                        className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-right text-xs transition ${
                          isCurrent
                            ? "bg-amber-500/20 border border-amber-400/40 text-amber-300 font-black"
                            : "text-zinc-200 hover:bg-white/[0.06] border border-transparent font-bold"
                        }`}
                      >
                        <span className="truncate">{br.nameAr}</span>
                        <span className="text-[10px] text-zinc-400 shrink-0">{br.city}</span>
                      </button>
                    );
                  })}
                  <div className="border-t border-white/10 pt-1.5 mt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setBranchMenuOpen(false);
                        if (restaurant.plan !== "business") {
                          showFloatingToast("إضافة فروع مستقلة متاح في باقة ULTRA 🔒");
                          setActiveTab("plans");
                          return;
                        }
                        setBranchModalOpen(true);
                      }}
                      className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-amber-400/15 border border-amber-400/40 py-2 text-[11px] font-black text-amber-300 hover:bg-amber-400/25 transition"
                    >
                      {restaurant.plan !== "business" ? (
                        <>
                          <Lock className="h-3 w-3" />
                          <span>+ إضافة فرع جديد (ULTRA)</span>
                        </>
                      ) : (
                        <>
                          <Plus className="h-3.5 w-3.5" />
                          <span>+ إضافة فرع جديد مستقل</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(`${baseUrl}/m/${restaurant.slug}?mode=delivery`);
                setCopiedOnlineLink(true);
                setOnboardingQrDone(true);
                try {
                  localStorage.setItem(`sofra_onboarding_qr_${restaurant.slug}`, "1");
                } catch {
                  // ignore
                }
                setTimeout(() => setCopiedOnlineLink(false), 2000);
              }}
              className="shrink-0 snap-start flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25 transition whitespace-nowrap"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>{copiedOnlineLink ? "تم النسخ ✓" : "لينك المنيو"}</span>
            </button>
            <Link
              href={`/m/${restaurant.slug}?table=4`}
              target={inNativeApp ? undefined : "_blank"}
              className="shrink-0 snap-start flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-2 text-[11px] font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition whitespace-nowrap"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>معاينة المنيو</span>
            </Link>
            <Link
              href={`/pos${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
              className="shrink-0 snap-start rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-bold text-white hover:bg-white/10 transition whitespace-nowrap"
            >
              الكاشير POS
            </Link>
            <div className="shrink-0 snap-start">
              <PwaInstallButton />
            </div>
            <button
              type="button"
              onClick={() => setInboxOpen(true)}
              className="relative shrink-0 snap-start flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20 transition whitespace-nowrap"
              title="الرسائل والإشعارات"
            >
              <Bell className="h-3.5 w-3.5 text-amber-400" />
              <span className="hidden sm:inline">الرسائل والإشعارات</span>
              {(platformBroadcasts.filter((b) => (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) && (b.audience === "all" || b.audience === "managers")).length +
                (restaurant.directNotice?.message ? 1 : 0) +
                (pendingUpgrade ? 1 : 0) +
                (recentBillingDecision ? 1 : 0) +
                supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length) > 0 && (
                <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-zinc-950">
                  {platformBroadcasts.filter((b) => (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) && (b.audience === "all" || b.audience === "managers")).length +
                    (restaurant.directNotice?.message ? 1 : 0) +
                    (pendingUpgrade ? 1 : 0) +
                    (recentBillingDecision ? 1 : 0) +
                    supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="lg:hidden shrink-0 snap-start flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-200 hover:bg-sky-500/25 transition whitespace-nowrap"
              title="تواصل مع المطور والدعم الفني"
            >
              <MessageCircle className="h-3.5 w-3.5 text-sky-300" />
              <span>الدعم</span>
            </button>
            <button
              type="button"
              onClick={() => {
                updateRestaurant({});
                setSaveToast(true);
                setTimeout(() => setSaveToast(false), 2500);
              }}
              className="shrink-0 snap-start flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" />
              <span>{saveToast ? "تم حفظ البيانات ✓" : "حفظ التغييرات"}</span>
            </button>
            {isDemoMode ? (
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("تحذير: ده هيرجع كل البيانات والتعديلات للإعدادات الافتراضية (الديمو). متأكد؟")) {
                    resetDemoData();
                  }
                }}
                title="إعادة ضبط بيانات الديمو (تحذير: يرجع كل شيء للوضع الافتراضي)"
                className="shrink-0 snap-start rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-rose-400 transition"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await refreshRemoteNow();
                  setFloatingToast("✓ تم تحديث البيانات من السحابة");
                  setTimeout(() => setFloatingToast(null), 2500);
                }}
                title="تحديث البيانات من السحابة"
                className="shrink-0 snap-start rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-emerald-400 transition"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      {(() => {
        const activeManagerBroadcasts = platformBroadcasts.filter((b) => {
          if (b.audience !== "all" && b.audience !== "managers") return false;
          // Only critical (maintenance) or general (all) broadcasts pin to the top banner;
          // normal/light alerts live inside the bottom floating notifications box.
          if (b.type !== "maintenance" && b.audience !== "all") return false;
          if (!b.expiresAtIso) return true;
          const exp = Date.parse(b.expiresAtIso);
          return Number.isFinite(exp) && exp > broadcastTick;
        });
        const activeTop = activeManagerBroadcasts.find((b) => !dismissedBroadcastIds.includes(b.id));
        const fallbackBanner =
          activeManagerBroadcasts.length === 0 &&
          platformAnnouncement &&
          platformAnnouncement !== dismissedAnnouncement
            ? {
                id: "legacy",
                message: platformAnnouncement,
                type: "feature" as const,
              }
            : null;
        const banner = activeTop || fallbackBanner;
        if (!banner) return null;

        const isMaint = banner.type === "maintenance";
        const isAlert = banner.type === "alert";
        return (
          <div className="mx-auto max-w-[1600px] px-3 sm:px-6 pt-3 no-print">
            <div
              className={`rounded-2xl border backdrop-blur-2xl px-4 py-3 flex items-center justify-between gap-3 ${
                isMaint
                  ? "border-rose-400/45 bg-gradient-to-r from-rose-500/20 via-[#141722]/90 to-amber-500/10 shadow-[0_12px_35px_rgba(244,63,94,0.16)]"
                  : isAlert
                  ? "border-sky-400/45 bg-gradient-to-r from-sky-500/20 via-[#141722]/90 to-indigo-500/10 shadow-[0_12px_35px_rgba(56,189,248,0.16)]"
                  : "border-amber-400/45 bg-gradient-to-r from-amber-500/20 via-[#141722]/90 to-sky-500/15 shadow-[0_12px_35px_rgba(245,158,11,0.16)]"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-black text-zinc-950 ${
                    isMaint ? "bg-rose-400" : isAlert ? "bg-sky-400" : "bg-amber-400"
                  }`}
                >
                  {isMaint ? (
                    <Wrench className="h-3 w-3" />
                  ) : isAlert ? (
                    <AlertTriangle className="h-3 w-3" />
                  ) : (
                    <Megaphone className="h-3 w-3" />
                  )}
                  <span>{isMaint ? "صيانة" : isAlert ? "تنبيه" : "إعلان الإدارة"}</span>
                </span>
                <p className="text-xs sm:text-sm font-bold text-white truncate sm:whitespace-normal">
                  {banner.message}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setInboxOpen(true)}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-white/10 transition"
                >
                  الإشعارات
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (banner.id === "legacy") {
                      setDismissedAnnouncement(platformAnnouncement);
                    } else {
                      setDismissedBroadcastIds((prev) => [...prev, banner.id]);
                    }
                  }}
                  className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-300 hover:text-white transition"
                >
                  إخفاء
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      <div className="mx-auto w-full max-w-[1600px] p-3 sm:p-6 grid gap-5 lg:gap-6 lg:grid-cols-12">
        {/* Sticky Right Sidebar Navigation (Desktop) */}
        <aside className="no-scrollbar hidden lg:flex lg:flex-col lg:col-span-3 lg:sticky lg:top-24 lg:self-start lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto gap-2 no-print min-w-0">
          {DASHBOARD_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as TabId)}
                className={`shrink-0 lg:w-full flex items-center justify-between gap-2 rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold transition border ${
                  active
                    ? "bg-gradient-to-r from-amber-400 to-amber-500 border-amber-300 text-zinc-950 font-black shadow-lg shadow-amber-500/20"
                    : "bg-[#0E1117] border-white/10 text-zinc-300 hover:border-white/20 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{tab.label}</span>
                </span>
              </button>
            );
          })}

          {/* Developer / Support Quick Contact Card (Desktop Sidebar) */}
          <div className="hidden lg:block mt-2 rounded-2xl border border-emerald-500/25 bg-[#131922] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-black text-white">
              <MessageCircle className="h-4 w-4 text-emerald-400 shrink-0" />
              <span>محتاج مساعدة أو تطوير؟</span>
            </div>
            <p className="text-[11px] text-zinc-300 leading-relaxed">
              تواصل مباشرة مع <strong className="text-amber-300">مطور ومدير المنصة</strong> لحل أي مشكلة أو إضافة ميزة لمطعمك — برسالة جاهزة فيها بيانات مطعمك.
            </p>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
            >
              تواصل مع المطور واتساب
            </button>
          </div>

          {/* Manager / Owner Quick Info Card (Desktop Sidebar Bottom) */}
          <div className="hidden lg:block rounded-2xl border border-white/10 bg-[#131922] p-3.5 space-y-1.5 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-black text-white">
                <UserCheck className="h-3.5 w-3.5 text-amber-400" />
                بيانات المدير
              </span>
              <button
                type="button"
                onClick={() => setActiveTab("branding")}
                className="text-[10px] font-bold text-amber-400 hover:underline"
              >
                تعديل
              </button>
            </div>
            <p className="text-zinc-200 font-bold truncate">
              {restaurant.ownerName || "أضف اسم المدير من الهوية"}
            </p>
            {restaurant.ownerPhone && (
              <p className="inline-flex items-center gap-1.5 text-zinc-400 font-mono" dir="ltr">
                <Phone className="h-3 w-3 text-emerald-400 shrink-0" />
                {restaurant.ownerPhone}
              </p>
            )}
            {restaurant.ownerEmail && (
              <p className="flex items-center gap-1.5 text-zinc-500 font-mono truncate" dir="ltr">
                <Mail className="h-3 w-3 text-amber-400 shrink-0" />
                <span className="truncate">{restaurant.ownerEmail}</span>
              </p>
            )}
            <button
              type="button"
              onClick={() => void handleOwnerLogout()}
              className="mt-2 w-full flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] font-black text-rose-300 hover:bg-rose-500/20 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{isEn ? "Sign Out" : "تسجيل خروج"}</span>
            </button>
            <div className="pt-2 border-t border-white/10 mt-2">
              <UiPrefsToggles
                theme={theme}
                lang={lang}
                onToggleTheme={toggleTheme}
                onToggleLang={toggleLang}
                compact
              />
            </div>
          </div>
        </aside>

        {/* Main Content Area */}
        <main className="lg:col-span-9 space-y-6 min-w-0 pb-28 lg:pb-24">
          {/* Per-Device Notification Status Banner (hidden in native shell / unsupported WebView) */}
          {!deviceNotifDismissed && !inNativeApp && deviceNotifPerm !== "unsupported" && (
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-l from-amber-500/10 via-[#111622] to-[#0E1117] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <BellRing className="h-5 w-5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-xs font-black text-white">تفعيل إشعارات هذا الجهاز</p>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        deviceNotifPerm === "granted"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : deviceNotifPerm === "denied"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {deviceNotifPerm === "granted"
                        ? devicePushSubscribed
                          ? "مفعّلة ✓"
                          : "مفعّلة (أثناء فتح المتصفح)"
                        : deviceNotifPerm === "denied"
                        ? "محظورة من المتصفح"
                        : "غير مفعّلة"}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    {deviceIsIosNeedsInstall
                      ? "على الآيفون: اضغط مشاركة ← إضافة إلى الشاشة الرئيسية أولاً لتفعيل الإشعارات."
                      : deviceNotifPerm === "denied"
                      ? "تم حظر الإشعارات من إعدادات المتصفح — يمكنك السماح بها من أيقونة القفل بجانب الرابط."
                      : "استقبل تنبيهات طلبات الإلغاء، الضيافة، الأوردرات الجديدة وطلبات الحساب على هذا الجهاز."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {deviceNotifPerm !== "granted" && (
                  <button
                    type="button"
                    disabled={enablingNotif}
                    onClick={enableDeviceNotifications}
                    className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50"
                  >
                    {enablingNotif ? "جاري التفعيل..." : "تفعيل الآن"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDeviceNotifDismissed(true)}
                  className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-400 hover:text-white"
                >
                  تخطي
                </button>
              </div>
            </div>
          )}
          {(restaurant.isSuspended ||
            (hydrated &&
              restaurant.plan !== "free" &&
              typeof restaurant.subscriptionEndsAt === "number" &&
              restaurant.subscriptionEndsAt <= Date.now())) && (
            <div className="rounded-[24px] border-2 border-rose-500/60 bg-gradient-to-br from-rose-500/20 via-[#150B10] to-black p-5 sm:p-6 shadow-[0_20px_60px_rgba(244,63,94,0.25)] space-y-2">
              <h3 className="text-base sm:text-lg font-black text-rose-300">
                {restaurant.isSuspended
                  ? "⛔ حساب المطعم معلّق مؤقتاً من إدارة منصة سُفرة"
                  : "⏳ انتهت مدة اشتراك مطعمك في منصة سُفرة"}
              </h3>
              <p className="text-xs sm:text-sm text-zinc-200 leading-relaxed">
                {restaurant.isSuspended
                  ? "تم إيقاف لوحة التحكم مؤقتاً لحين مراجعة الاشتراك أو التواصل مع إدارة المنصة. بمجرد فك التعليق هتفتحلك فوراً خلال ثانيتين."
                  : "انتهى عدد الأيام المتاح في اشتراكك. تواصل مع إدارة المنصة لتجديد الاشتراك وهيتفعل حسابك لحظياً في نفس اللحظة."}
              </p>
            </div>
          )}
          <div
            className={
              restaurant.isSuspended ||
              (hydrated &&
                restaurant.plan !== "free" &&
                typeof restaurant.subscriptionEndsAt === "number" &&
                restaurant.subscriptionEndsAt <= Date.now())
                ? "pointer-events-none select-none opacity-30 blur-[2px] transition space-y-6"
                : "space-y-6"
            }
          >
          {/* 1. OVERVIEW & Z-REPORT */}
          {activeTab === "overview" && (() => {
            const pendingCancelReqs = (cancellationRequests || []).filter(
              (r) => r.status === "pending"
            );
            const reviewTimelineItems = (shiftTimeline || []).filter(
              (t) => t.needsReview || t.action === "cancel_after_prep" || t.action === "comp"
            );
            const shiftVoidCount = orders.filter(
              (o) =>
                o.status === "rejected" &&
                !o.cancelledByCustomer &&
                (!shift.openedAt || o.createdAt >= shift.openedAt)
            ).length;
            const shiftTotalCount = orders.filter(
              (o) => !shift.openedAt || o.createdAt >= shift.openedAt
            ).length;
            const cancelRatePct =
              shiftTotalCount >= 3 ? Math.round((shiftVoidCount / shiftTotalCount) * 100) : 0;
            const onboardingSteps = [
              {
                id: "branding",
                label: "إكمال الشعار والألوان",
                done: Boolean(restaurant.logoUrl || restaurant.primaryColor),
                tab: "branding" as TabId,
              },
              {
                id: "menu",
                label: "إضافة أو رفع المنيو",
                done: menuItems.length >= 3,
                tab: "menu" as TabId,
              },
              {
                id: "receipt",
                label: "ضبط الكاشير وطريقة الطباعة",
                done: Boolean(
                  restaurant.receiptConfig?.headerNote ||
                    restaurant.receiptConfig?.footerNote ||
                    restaurant.managerPasscode
                ),
                tab: "receipt" as TabId,
              },
              {
                id: "qr",
                label: "تحميل الـ QR ومشاركة رابط المنيو",
                done: Boolean(copiedOnlineLink || validOrders.length > 0 || onboardingQrDone),
                tab: "qr" as TabId,
              },
            ];
            const completedOnboardingCount = onboardingSteps.filter((s) => s.done).length;
            const showOnboarding =
              !isDemoMode &&
              !onboardingDismissed &&
              completedOnboardingCount < onboardingSteps.length;

            const governancePanel = (
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Pending Cancellation Requests + One-Time 4-Digit Code */}
                <div className="rounded-2xl border border-amber-500/30 bg-[#0E1117] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <KeyRound className="h-4 w-4 text-amber-400" />
                      <span>اعتماد الإلغاء وكود الموافقة السريع</span>
                    </h3>
                    <span className="rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      {restaurant.cancellationMode === "strict" ? "وضع صارم 🔒" : "وضع مرن"}
                    </span>
                  </div>

                  {/* One-Time 4-Digit Code Generator */}
                  <div className="rounded-xl border border-white/10 bg-zinc-950/70 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div>
                        <p className="text-xs font-bold text-zinc-200">كود موافقة لمرة واحدة (4 أرقام)</p>
                        <p className="text-[10px] text-zinc-400">صالح لمدة دقيقتين ويُستهلك فور الاستخدام</p>
                      </div>
                      <button
                        type="button"
                        disabled={otpGenerating || isDemoMode}
                        onClick={handleGenerateOtp}
                        className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-40"
                      >
                        {otpGenerating ? "جاري التوليد..." : "توليد كود 4 أرقام"}
                      </button>
                    </div>
                    {generatedOtpCode && (
                      <div className="flex items-center justify-between rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-2">
                        <span dir="ltr" className="text-xl font-mono font-black tracking-[0.35em] text-emerald-300">
                          {generatedOtpCode}
                        </span>
                        <span className="text-xs font-bold text-amber-300">
                          ينتهي خلال {otpSecondsLeft} ث
                        </span>
                      </div>
                    )}
                    {otpError && <p className="text-[11px] font-bold text-rose-400">{otpError}</p>}
                  </div>

                  {/* Pending Cancellation Requests (Strict Mode Inbox) */}
                  {pendingCancelReqs.length > 0 ? (
                    <div className="space-y-2">
                      <p className="text-[11px] font-black text-rose-300">
                        طلبات إلغاء/ضيافة بانتظار قرارك ({pendingCancelReqs.length}):
                      </p>
                      {pendingCancelReqs.map((req) => (
                        <div
                          key={req.id}
                          className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <strong className="text-white">
                              أوردر #{req.orderNumber} —{" "}
                              {req.actionType === "comp" ? "تحويل لضيافة" : "إلغاء"}
                            </strong>
                            <span className="text-[10px] text-zinc-400">بواسطة {req.requestedBy}</span>
                          </div>
                          <p className="text-[11px] text-zinc-300">السبب: {req.reason}</p>
                          {req.customerPhone && (
                            <p className="text-[10px] font-mono text-zinc-400" dir="ltr">
                              {req.customerPhone}
                            </p>
                          )}
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                resolveCancellationRequest(
                                  req.id,
                                  "approved",
                                  restaurant.ownerName || "المدير"
                                )
                              }
                              className="flex-1 rounded-lg bg-emerald-500 py-1.5 text-xs font-black text-zinc-950"
                            >
                              موافقة ✓
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                resolveCancellationRequest(
                                  req.id,
                                  "rejected",
                                  restaurant.ownerName || "المدير"
                                )
                              }
                              className="flex-1 rounded-lg border border-rose-500/40 bg-rose-600/20 py-1.5 text-xs font-bold text-rose-200"
                            >
                              رفض ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-500">لا توجد طلبات إلغاء معلقة حالياً.</p>
                  )}
                </div>

                {/* Review Indicators (مؤشرات تحتاج مراجعة) */}
                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-400" />
                      <span>مؤشرات تحتاج مراجعة</span>
                    </h3>
                    {cancelRatePct >= 15 && (
                      <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                        نسبة إلغاء الكاشير: {cancelRatePct}%
                      </span>
                    )}
                  </div>
                  {reviewTimelineItems.length === 0 && cancelRatePct < 15 ? (
                    <p className="text-xs text-zinc-500">
                      لا توجد مؤشرات حساسة أو إلغاءات بعد التحضير في الوردية الحالية ✓
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {reviewTimelineItems.slice(0, 8).map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 text-[11px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-zinc-200 truncate">
                              {ev.action === "comp" ? "ضيافة" : "إلغاء بعد التحضير"} — طلب #
                              {ev.orderNumber || "-"}
                            </p>
                            <p className="text-[10px] text-zinc-400 truncate">
                              {ev.reason} ({ev.actorName || "الكاشير"})
                            </p>
                          </div>
                          <span className="text-[10px] text-zinc-500 shrink-0" suppressHydrationWarning>
                            {hydrated
                              ? new Date(ev.atIso).toLocaleTimeString("ar-EG", {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })
                              : ""}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );

            const rawShiftRecords =
              shift.shiftHistory && shift.shiftHistory.length > 0
                ? shift.shiftHistory
                : shift.lastHandover
                  ? [shift.lastHandover]
                  : [];
            const SHIFTS_PER_PAGE = 5;
            const totalShiftPages = Math.max(1, Math.ceil(rawShiftRecords.length / SHIFTS_PER_PAGE));
            const safeShiftPage = Math.min(shiftPage, totalShiftPages - 1);
            const pagedShifts = rawShiftRecords.slice(
              safeShiftPage * SHIFTS_PER_PAGE,
              (safeShiftPage + 1) * SHIFTS_PER_PAGE
            );

            const cashierSummaryMap = new Map<
              string,
              {
                cashierName: string;
                shiftsCount: number;
                ordersCount: number;
                cashSales: number;
                totalExpenses: number;
                varianceSum: number;
                voidsComps: number;
              }
            >();
            for (const rec of rawShiftRecords) {
              const name = rec.fromCashier || "كاشير";
              const cur = cashierSummaryMap.get(name) || {
                cashierName: name,
                shiftsCount: 0,
                ordersCount: 0,
                cashSales: 0,
                totalExpenses: 0,
                varianceSum: 0,
                voidsComps: 0,
              };
              cur.shiftsCount += 1;
              cur.ordersCount += rec.ordersCount || 0;
              cur.cashSales += rec.cashSales || 0;
              cur.totalExpenses += rec.totalExpenses || 0;
              cur.varianceSum += rec.cashVariance || 0;
              cur.voidsComps += (rec.voidsCount || 0) + (rec.compsCount || 0);
              cashierSummaryMap.set(name, cur);
            }
            const cashierSummaries = Array.from(cashierSummaryMap.values());

            const retentionDays =
              restaurant.plan === "business"
                ? 90
                : restaurant.plan === "growth"
                ? 30
                : 10;
            const retentionPlanLabel =
              restaurant.plan === "business"
                ? "ULTRA"
                : restaurant.plan === "growth"
                ? "PRO"
                : "Starter";

            const handleExportPdf = (overridePeriod?: "today" | "7d" | "30d" | "all") => {
              const period = overridePeriod ?? pdfPeriodFilter;
              const nowMs = Date.now();
              const startCutoff =
                period === "today"
                  ? getBusinessDayStartMs(nowMs, restaurant.businessDayCutoffHour ?? 5)
                  : period === "7d"
                  ? nowMs - 7 * 86400000
                  : period === "30d"
                  ? nowMs - 30 * 86400000
                  : 0;
              const periodLabel =
                period === "today"
                  ? "اليوم"
                  : period === "7d"
                  ? "آخر 7 أيام"
                  : period === "30d"
                  ? "آخر 30 يوماً"
                  : "كل السجل المتاح";
              const filteredOrd = startCutoff
                ? orders.filter((o) => o.createdAt >= startCutoff)
                : orders;
              const filteredExp = startCutoff
                ? (shift.expenses || []).filter((e) => e.createdAt >= startCutoff)
                : shift.expenses || [];
              const filteredHandovers = startCutoff
                ? rawShiftRecords.filter((h) => h.closedAt >= startCutoff)
                : rawShiftRecords;
              const ok = exportCorporatePdfReport({
                restaurant,
                periodLabel,
                orders: filteredOrd,
                expenses: filteredExp,
                handovers: filteredHandovers,
                cashierName: shift.cashierName,
                openingCash: shift.openingCash,
                inNativeApp,
              });
              setExportStatus(
                ok
                  ? inNativeApp
                    ? `✓ تم فتح نافذة الطباعة وحفظ PDF (${periodLabel})`
                    : `✓ تم فتح تقرير PDF (${periodLabel}) للطباعة أو الحفظ`
                  : "تعذر فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة."
              );
              setTimeout(() => setExportStatus(null), 4000);
            };

            return (
            <div className="space-y-5 md:space-y-6">
              {/* 1. Live Business KPIs FIRST at the very top */}
              <div className="space-y-2.5 md:space-y-4">
                <div
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-bold ${
                    isDemoMode
                      ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                      : "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-300"
                  }`}
                >
                  <span className="relative flex h-2 w-2">
                    <span
                      className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                        isDemoMode ? "bg-amber-400" : "bg-emerald-400"
                      }`}
                    />
                    <span
                      className={`relative inline-flex rounded-full h-2 w-2 ${
                        isDemoMode ? "bg-amber-500" : "bg-emerald-500"
                      }`}
                    />
                  </span>
                  <span>
                    {isDemoMode
                      ? "وضع تجريبي (Demo) — بيانات نيل جريل للعرض فقط"
                      : "تحديثات لحظية مباشر مع المنيو والكاشير"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5 md:gap-4 lg:grid-cols-4">
                  <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] sm:text-xs text-zinc-400 truncate">إجمالي المبيعات</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0 ${
                          isDemoMode
                            ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isDemoMode ? "bg-amber-400" : "bg-emerald-400"
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                              isDemoMode ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                        </span>
                        {isDemoMode ? "تجريبي" : "مباشر"}
                      </span>
                    </div>
                    <p className="text-lg sm:text-2xl font-black text-amber-400 mt-1.5 tabular-nums truncate">
                      {totalRevenue.toFixed(0)} ج.م
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] sm:text-xs text-zinc-400 truncate">عدد الأوردرات</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0 ${
                          isDemoMode
                            ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isDemoMode ? "bg-amber-400" : "bg-emerald-400"
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                              isDemoMode ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                        </span>
                        {isDemoMode ? "تجريبي" : "مباشر"}
                      </span>
                    </div>
                    <p className="text-lg sm:text-2xl font-black text-white mt-1.5 tabular-nums">{validOrders.length}</p>
                  </div>
                  <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] sm:text-xs text-zinc-400 truncate">متوسط الفاتورة</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0 ${
                          isDemoMode
                            ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isDemoMode ? "bg-amber-400" : "bg-emerald-400"
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                              isDemoMode ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                        </span>
                        {isDemoMode ? "تجريبي" : "مباشر"}
                      </span>
                    </div>
                    <p className="text-lg sm:text-2xl font-black text-emerald-400 mt-1.5 tabular-nums truncate">
                      {avgOrder.toFixed(0)} ج.م
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-3.5 sm:p-5">
                    <div className="flex items-center justify-between gap-1.5">
                      <p className="text-[11px] sm:text-xs text-zinc-400 truncate">تقييم العملاء</p>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full border px-1.5 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold shrink-0 ${
                          isDemoMode
                            ? "bg-amber-500/15 border-amber-500/30 text-amber-300"
                            : "bg-emerald-500/15 border-emerald-500/30 text-emerald-300"
                        }`}
                      >
                        <span className="relative flex h-1.5 w-1.5">
                          <span
                            className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-75 ${
                              isDemoMode ? "bg-amber-400" : "bg-emerald-400"
                            }`}
                          />
                          <span
                            className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                              isDemoMode ? "bg-amber-500" : "bg-emerald-500"
                            }`}
                          />
                        </span>
                        {isDemoMode ? "تجريبي" : "مباشر"}
                      </span>
                    </div>
                    {avgRating ? (
                      <p className="text-lg sm:text-2xl font-black text-amber-400 mt-1.5 flex items-center gap-1 tabular-nums">
                        {avgRating} <Star className="h-4 w-4 sm:h-5 sm:w-5 fill-amber-400" />
                      </p>
                    ) : (
                      <div className="mt-1.5 space-y-1">
                        <p className="text-[11px] sm:text-xs font-bold text-zinc-400 truncate">لا توجد تقييمات</p>
                        <button
                          type="button"
                          onClick={() => setActiveTab("qr")}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[9.5px] sm:text-[10px] font-black text-amber-300 hover:bg-amber-500/20 transition"
                        >
                          مشاركة المنيو ←
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* 2. Peak Hours & Shift Z-Report */}
              <div className="grid gap-4 md:gap-6 md:grid-cols-2">
                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 sm:p-5 space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white">ساعات الذروة (Peak Hours)</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        توضيح أكتر الأوقات اللي بيكون فيها ضغط أوردرات في مطعمك
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                      </span>
                      مباشر
                    </span>
                  </div>
                  <div className="flex items-end justify-between gap-2 h-40 pt-4">
                    {peakHours.map((p) => (
                      <div key={p.hour} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
                        <div
                          style={{ height: `${p.pct}%` }}
                          className="w-full max-w-[34px] rounded-t-lg bg-gradient-to-t from-amber-600 to-amber-400"
                        />
                        <span className="text-[11px] text-zinc-400 font-semibold">{p.hour}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 sm:p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white">تقرير الوردية (Z-Report)</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        ملخص مبيعات الكاش وإنستاباي • اليوم التشغيلي:{" "}
                        <span className="text-amber-300 font-bold">
                          {formatBusinessDayWindow(restaurant.businessDayCutoffHour ?? 5)}
                        </span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                        </span>
                        مباشر
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          shift.isOpen
                            ? "bg-emerald-500/20 text-emerald-400"
                            : "bg-zinc-700 text-zinc-300"
                        }`}
                      >
                        {shift.isOpen ? "وردية مفتوحة" : "وردية مغلقة"}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-2 text-xs pt-2">
                    <div className="flex justify-between text-zinc-300">
                      <span>الكاشير المسؤول:</span>
                      <span className="font-bold text-white">{shift.cashierName}</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>رصيد بداية الوردية:</span>
                      <span className="font-bold">{shift.openingCash} ج.م</span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>مبيعات الكاش:</span>
                      <span className="font-bold text-emerald-400">
                        {validOrders
                          .filter((o) => o.paymentMethod === "cash")
                          .reduce((s, o) => s + o.total, 0)
                          .toFixed(0)}{" "}
                        ج.م
                      </span>
                    </div>
                    <div className="flex justify-between text-zinc-300">
                      <span>إنستاباي (InstaPay):</span>
                      <span className="font-bold text-sky-400">
                        {validOrders
                          .filter((o) => o.paymentMethod !== "cash")
                          .reduce((s, o) => s + o.total, 0)
                          .toFixed(0)}{" "}
                        ج.م
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* 3. Governance (Cancellation Approval & Review Indicators) moved BELOW KPIs/Peak Hours */}
              {governancePanel}

              {/* 4. Corporate PDF Report Export & Retention Window Notice */}
              <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-l from-amber-500/10 via-[#0E1117] to-emerald-500/5 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300">
                      <ShieldCheck className="h-3 w-3" />
                      سياسة الاحتفاظ بالبيانات — باقة {retentionPlanLabel}
                    </span>
                    <span className="text-[11px] font-bold text-amber-300">
                      تفاصيل الطلبات محفوظة لمدة {retentionDays} {retentionDays === 10 ? "أيام" : "يوماً"}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">
                    يتم حفظ الملخصات المالية اليومية (<span dir="ltr" className="font-mono text-zinc-200">daily_shift_summaries</span>) بشكل دائم، بينما تُنظَّف السجلات الثقيلة تلقائياً بعد {retentionDays} {retentionDays === 10 ? "أيام" : "يوماً"} (والإشعارات وسجلات النظام بعد 7 أيام). صدّر تقرير PDF قبل انتهاء المدة للاحتفاظ بأرشيفك.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label="فترة تقرير PDF"
                    value={pdfPeriodFilter}
                    onChange={(e) =>
                      setPdfPeriodFilter(e.target.value as "today" | "7d" | "30d" | "all")
                    }
                    className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-bold text-zinc-100 focus:border-amber-400 focus:outline-none"
                  >
                    <option value="today">اليوم</option>
                    <option value="7d">آخر 7 أيام</option>
                    <option value="30d">آخر 30 يوماً</option>
                    <option value="all">كل السجل المتاح</option>
                  </select>
                  {isPlanFeatureEnabled(restaurant, "pdfExport", platformPlans) ? (
                    <button
                      type="button"
                      onClick={() => handleExportPdf()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 px-4 py-2 text-xs font-black text-zinc-950 shadow-lg shadow-amber-500/20 transition"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>{isEn ? "Export PDF Report" : "تصدير تقرير PDF"}</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-4 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>{isEn ? "PDF Reports (PRO / ULTRA)" : "تقارير PDF — ترقية إلى PRO"}</span>
                    </button>
                  )}
                </div>
              </div>
              {showOnboarding && (
                <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-500/[0.08] via-[#0E1117] to-[#0B0D13] p-4 sm:p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300 text-xs font-black">
                        {completedOnboardingCount}/4
                      </span>
                      <div>
                        <h3 className="text-sm font-black text-white">دليل أول 5 دقايق</h3>
                        <p className="text-[11px] text-zinc-400">
                          خطوات سريعة لتجهيز مطعمك لاستقبال أول طلبات العملاء
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOnboardingDismissed(true);
                        try {
                          localStorage.setItem(`sofra_onboarding_dismissed_${restaurant.slug}`, "1");
                        } catch {
                          // ignore
                        }
                      }}
                      className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:text-white transition"
                    >
                      إخفاء الدليل
                    </button>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {onboardingSteps.map((st, idx) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setActiveTab(st.tab)}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-right text-xs transition ${
                          st.done
                            ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                            : "border-white/10 bg-white/[0.03] text-zinc-200 hover:border-amber-400/40"
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-black ${
                              st.done
                                ? "bg-emerald-500 text-zinc-950"
                                : "bg-amber-500/20 text-amber-300"
                            }`}
                          >
                            {st.done ? "✓" : idx + 1}
                          </span>
                          <span className={`font-bold truncate ${st.done ? "line-through opacity-80" : ""}`}>
                            {st.label}
                          </span>
                        </span>
                        {!st.done && <span className="text-[10px] font-black text-amber-300 shrink-0">ابدأ ←</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Customer Reviews Card */}
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-white text-sm">آراء وتقييمات العملاء</h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      التقييمات والملاحظات المرسلة من شاشة ما بعد الطلب
                    </p>
                  </div>
                  {avgRating && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 text-xs font-black text-amber-300">
                      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                      {avgRating} ({ratedOrders.length})
                    </span>
                  )}
                </div>
                {ratedOrders.length === 0 ? (
                  <p className="text-xs text-zinc-500">لا توجد تقييمات مسجلة بعد.</p>
                ) : (
                  <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {ratedOrders.slice(0, 6).map((ro) => (
                      <div
                        key={ro.id}
                        className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-1.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-black text-white">أوردر #{ro.orderNumber}</span>
                          <span className="inline-flex items-center gap-0.5 text-amber-400 font-black">
                            {ro.rating} <Star className="h-3 w-3 fill-amber-400" />
                          </span>
                        </div>
                        {ro.feedbackText ? (
                          <p className="text-zinc-300 leading-relaxed">{ro.feedbackText}</p>
                        ) : (
                          <p className="text-zinc-500 italic">بدون ملاحظة نصية</p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Accounting Review: Top Dishes & Exact Date/Time Order Log */}
              <div className="grid gap-6 lg:grid-cols-12">
                <div className="lg:col-span-4 rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-sm">الأصناف الأكثر طلباً</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">ترتيب الأكلات الأعلى مبيعاً وإيراداً</p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-bold text-emerald-300 shrink-0">
                      <span className="relative flex h-1.5 w-1.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                      </span>
                      مباشر
                    </span>
                  </div>
                  {topDishes.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-5 text-center space-y-3">
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        ستظهر هنا أكثر الأصناف طلباً بمجرد تسجيل أول أوردراتك.
                      </p>
                      <button
                        type="button"
                        onClick={() => setActiveTab("menu")}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                      >
                        إضافة أصناف للمنيو
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {topDishes.map((d, idx) => (
                        <div
                          key={d.name}
                          className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-[10px] font-black text-amber-400">
                              {idx + 1}
                            </span>
                            <span className="font-bold text-white truncate">{d.name}</span>
                          </div>
                          <div className="text-left shrink-0">
                            <span className="font-black text-emerald-400">{d.qty} طلب</span>
                            <span className="block text-[10px] text-zinc-400">{d.revenue.toFixed(0)} ج.م</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="lg:col-span-8 rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h3 className="font-bold text-white text-sm">سجل المراجعة والحسابات التفصيلي</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        مراجعة كاملة لكل الأوردرات بالتاريخ والساعة الدقيقة وطريقة الدفع
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                        <span className="relative flex h-1.5 w-1.5">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
                        </span>
                        مباشر
                      </span>
                      <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-300">
                        {validOrders.length} أوردر
                      </span>
                    </div>
                  </div>
                  {validOrders.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center space-y-3">
                      <p className="text-xs text-zinc-400 leading-relaxed">
                        لا توجد أوردرات مسجلة بعد — ابدأ باستقبال أول طلب من الكاشير أو رابط المنيو.
                      </p>
                      <Link
                        href={`/pos${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                      >
                        فتح شاشة الكاشير POS
                      </Link>
                    </div>
                  ) : (
                  <div className="overflow-x-auto max-h-72 overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="border-b border-white/10 text-zinc-400">
                        <tr>
                          <th className="py-2 font-bold">رقم</th>
                          <th className="py-2 font-bold">النوع</th>
                          <th className="py-2 font-bold">التاريخ والوقت</th>
                          <th className="py-2 font-bold">الدفع</th>
                          <th className="py-2 font-bold">الإجمالي</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {validOrders.map((o) => {
                          const dt = new Date(o.createdAt);
                          const dateStr = hydrated
                            ? dt.toLocaleDateString("ar-EG", {
                                day: "2-digit",
                                month: "2-digit",
                                year: "numeric",
                              })
                            : "";
                          const timeStr = hydrated
                            ? dt.toLocaleTimeString("ar-EG", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            : "";
                          return (
                            <tr key={o.id} className="hover:bg-white/[0.02]">
                              <td className="py-2.5 font-mono font-bold text-amber-400">#{o.orderNumber}</td>
                              <td className="py-2.5 text-zinc-200">
                                {o.type === "dine-in" ? `صالة (${o.tableNumber || "-"})` : "دليفري"}
                              </td>
                              <td className="py-2.5 text-zinc-400 whitespace-nowrap">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="h-3 w-3 text-zinc-500" />
                                  {dateStr} • {timeStr}
                                </span>
                              </td>
                              <td className="py-2.5">
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    o.paymentMethod === "instapay"
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-emerald-500/20 text-emerald-300"
                                  }`}
                                >
                                  {o.paymentMethod === "instapay" ? "إنستاباي" : "كاش"}
                                </span>
                              </td>
                              <td className="py-2.5 font-black text-white">{o.total.toFixed(0)} ج.م</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  )}
                </div>
              </div>

              {/* Shifts & Cashiers Audit Section */}
              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-white text-sm flex items-center gap-2">
                      <Receipt className="h-4 w-4 text-amber-400" />
                      <span>الورديات وسجل الكاشيرات</span>
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      مقارنة أداء الكاشيرات، نتيجة الجرد الأعمى (عجز/زيادة)، ومؤشرات المراجعة
                    </p>
                  </div>
                  <span className="rounded-full bg-white/5 border border-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-300">
                    {rawShiftRecords.length} وردية مغلقة
                  </span>
                </div>

                {rawShiftRecords.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] p-6 text-center space-y-3">
                    <p className="text-xs text-zinc-400 leading-relaxed">
                      لم يتم إغلاق أي وردية بعد — ستظهر هنا تفاصيل الجرد الأعمى والعجز والزيادة فور إغلاق أول وردية من الكاشير.
                    </p>
                    <Link
                      href={`/pos${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      فتح شاشة الكاشير POS
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Cashier Comparison Summary */}
                    {cashierSummaries.length > 0 && (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        {cashierSummaries.map((cs) => {
                          const avgVar = Math.round(cs.varianceSum / Math.max(1, cs.shiftsCount));
                          return (
                            <div
                              key={cs.cashierName}
                              className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5 space-y-2 text-xs"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-black text-white">{cs.cashierName}</span>
                                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                                  {cs.shiftsCount} وردية
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5 text-[11px] text-zinc-300">
                                <span>الأوردرات: <strong className="text-white">{cs.ordersCount}</strong></span>
                                <span>مبيعات الكاش: <strong className="text-emerald-300">{cs.cashSales.toFixed(0)} ج.م</strong></span>
                                <span>المصروفات: <strong className="text-amber-300">{cs.totalExpenses.toFixed(0)} ج.م</strong></span>
                                <span>
                                  متوسط الفرق:{" "}
                                  <strong className={avgVar === 0 ? "text-emerald-300" : avgVar < 0 ? "text-rose-300" : "text-amber-300"}>
                                    {avgVar > 0 ? `+${avgVar}` : avgVar} ج.م
                                  </strong>
                                </span>
                                <span className="col-span-2 text-zinc-400">
                                  إلغاءات / ضيافة: <strong className="text-white">{cs.voidsComps}</strong>
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Paginated Shift Handover List */}
                    <div className="space-y-3">
                      {pagedShifts.map((rec) => {
                        const variance = Math.round(rec.cashVariance || 0);
                        const varianceBadge =
                          variance === 0
                            ? { label: "مطابق", cls: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30" }
                            : variance < 0
                              ? { label: `عجز ${Math.abs(variance)} ج.م`, cls: "bg-rose-500/20 text-rose-300 border-rose-500/30" }
                              : { label: `زيادة +${variance} ج.م`, cls: "bg-amber-500/20 text-amber-300 border-amber-500/30" };

                        const waSummary = [
                          `📋 *ملخص وردية — ${restaurant.nameAr}*`,
                          `👤 الكاشير: ${rec.fromCashier}`,
                          `🕒 الإغلاق: ${new Date(rec.closedAt).toLocaleString("ar-EG")}`,
                          `🧾 الأوردرات: ${rec.ordersCount} | الإيراد: ${rec.shiftRevenue.toFixed(0)} ج.م`,
                          `💵 الكاش: ${rec.cashSales.toFixed(0)} ج.م | إنستاباي: ${rec.instapaySales.toFixed(0)} ج.م`,
                          `💸 المصروفات: ${rec.totalExpenses.toFixed(0)} ج.م`,
                          `🧮 المتوقع بالدرج: ${rec.expectedCash.toFixed(0)} ج.م | الجرد الفعلي: ${rec.countedCash.toFixed(0)} ج.م`,
                          `⚖️ حالة الجرد: ${varianceBadge.label}`,
                          rec.anomalies?.length
                            ? `⚠️ مؤشرات: ${rec.anomalies.map((a) => a.label).join(" • ")}`
                            : "✅ لا توجد مؤشرات غير اعتيادية",
                        ].join("\n");

                        return (
                          <div
                            key={rec.id}
                            className="rounded-xl border border-white/10 bg-[#121620] p-4 space-y-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black text-white text-sm">{rec.fromCashier}</span>
                                <span className={`rounded-full border px-2.5 py-0.5 text-[10px] font-black ${varianceBadge.cls}`}>
                                  {varianceBadge.label}
                                </span>
                                <span className="text-[11px] text-zinc-400">
                                  {new Date(rec.closedAt).toLocaleString("ar-EG", {
                                    day: "2-digit",
                                    month: "2-digit",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(waSummary);
                                    setCopiedShiftId(rec.id);
                                    setTimeout(() => setCopiedShiftId(null), 2000);
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:bg-white/10 transition"
                                >
                                  <Copy className="h-3 w-3" />
                                  {copiedShiftId === rec.id ? "تم النسخ ✓" : "نسخ ملخص واتساب"}
                                </button>
                                <a
                                  href={`https://wa.me/?text=${encodeURIComponent(waSummary)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[10px] font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                                >
                                  <MessageCircle className="h-3 w-3" />
                                  إرسال واتساب
                                </a>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-zinc-300">
                              <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                                الأوردرات: <strong className="text-white">{rec.ordersCount}</strong>
                              </div>
                              <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                                كاش: <strong className="text-emerald-300">{rec.cashSales.toFixed(0)} ج.م</strong>
                              </div>
                              <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                                مصروفات: <strong className="text-amber-300">{rec.totalExpenses.toFixed(0)} ج.م</strong>
                              </div>
                              <div className="rounded-lg bg-white/[0.03] px-2.5 py-1.5">
                                الجرد: <strong className="text-white">{rec.countedCash.toFixed(0)} / {rec.expectedCash.toFixed(0)} ج.م</strong>
                              </div>
                            </div>

                            {rec.anomalies && rec.anomalies.length > 0 && (
                              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 space-y-1.5">
                                <p className="text-[10px] font-black text-amber-300">مؤشرات تحتاج مراجعة:</p>
                                <div className="flex flex-wrap gap-1.5">
                                  {rec.anomalies.map((anom, idx) => (
                                    <span
                                      key={`${rec.id}-anom-${idx}`}
                                      className={`rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                        anom.severity === "high"
                                          ? "border-rose-400/40 bg-rose-500/15 text-rose-200"
                                          : "border-amber-400/40 bg-amber-500/15 text-amber-200"
                                      }`}
                                    >
                                      {anom.label}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Expandable Chronological Shift Timeline */}
                            <div className="pt-1 border-t border-white/10">
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedShiftTimelineId((prev) =>
                                    prev === rec.id ? null : rec.id
                                  )
                                }
                                className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-300 hover:text-sky-200 transition"
                              >
                                <Clock className="h-3.5 w-3.5" />
                                <span>
                                  {expandedShiftTimelineId === rec.id
                                    ? "إخفاء الخط الزمني للوردية"
                                    : "عرض الخط الزمني للوردية (Timeline)"}
                                </span>
                              </button>
                              {expandedShiftTimelineId === rec.id && (
                                <ol className="mt-2.5 space-y-2 border-r-2 border-white/15 pr-3 text-[11px]">
                                  <li className="relative">
                                    <span className="font-black text-emerald-300">1. فتح الوردية</span>
                                    <span className="text-zinc-400 mr-2">
                                      ({rec.openedAt ? new Date(rec.openedAt).toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }) : "غير مسجل"})
                                    </span>
                                    <p className="text-zinc-300">
                                      الكاشير: <strong>{rec.fromCashier}</strong> • عهدة افتتاحية:{" "}
                                      <strong>{rec.openingCash.toFixed(0)} ج.م</strong>
                                    </p>
                                  </li>
                                  <li className="relative">
                                    <span className="font-black text-amber-300">2. حركة الطلبات والإلغاءات والمصروفات</span>
                                    <p className="text-zinc-300">
                                      أوردرات: <strong>{rec.ordersCount}</strong> (إيراد{" "}
                                      <strong>{rec.shiftRevenue.toFixed(0)} ج.م</strong>) • إلغاءات:{" "}
                                      <strong>{rec.voidsCount || 0}</strong> • مصروفات:{" "}
                                      <strong>{rec.totalExpenses.toFixed(0)} ج.م</strong>
                                    </p>
                                  </li>
                                  <li className="relative">
                                    <span className="font-black text-sky-300">3. الجرد الأعمى وتقفيل الوردية</span>
                                    <span className="text-zinc-400 mr-2">
                                      ({new Date(rec.closedAt).toLocaleString("ar-EG", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" })})
                                    </span>
                                    <p className="text-zinc-300">
                                      المتوقع: <strong>{rec.expectedCash.toFixed(0)} ج.م</strong> • الجرد الفعلي:{" "}
                                      <strong>{rec.countedCash.toFixed(0)} ج.م</strong> • النتيجة:{" "}
                                      <strong>{varianceBadge.label}</strong>
                                    </p>
                                  </li>
                                </ol>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {totalShiftPages > 1 && (
                      <div className="flex items-center justify-between pt-2 text-xs">
                        <button
                          type="button"
                          disabled={safeShiftPage === 0}
                          onClick={() => setShiftPage((p) => Math.max(0, p - 1))}
                          className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-40"
                        >
                          السابق
                        </button>
                        <span className="text-zinc-400 font-bold">
                          صفحة {safeShiftPage + 1} من {totalShiftPages}
                        </span>
                        <button
                          type="button"
                          disabled={safeShiftPage >= totalShiftPages - 1}
                          onClick={() => setShiftPage((p) => Math.min(totalShiftPages - 1, p + 1))}
                          className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 font-bold text-zinc-200 disabled:opacity-40"
                        >
                          التالي
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
            );
          })()}

          {/* 2. BRANDING & 3D TEMPLATES WITH GLOWING ANIMATED 3D PHONE */}
          {activeTab === "branding" && (
            <div className="grid gap-6 xl:grid-cols-12 items-start">
              <div className="xl:col-span-7 rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-6">
                <div>
                  <h2 className="text-lg font-black text-white">هوية المطعم وتصميم المنيو</h2>
                  <p className="text-xs text-zinc-400">كل تعديل يظهر فوراً على الموبايل الـ 3D المضيء</p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-1.5">
                      اسم المطعم (عربي)
                    </label>
                    <input
                      type="text"
                      value={restaurant.nameAr}
                      onChange={(e) => updateRestaurant({ nameAr: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-1.5">
                      اسم المطعم (إنجليزي)
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={restaurant.nameEn}
                      onChange={(e) => updateRestaurant({ nameEn: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-400 mb-1.5">
                      الوصف المختصر للمطعم
                    </label>
                    <input
                      type="text"
                      value={restaurant.taglineAr}
                      onChange={(e) => updateRestaurant({ taglineAr: e.target.value })}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Upload Logo & Banner Images */}
                <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-4">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-zinc-400">
                      لوجو المطعم (صورة من جهازك)
                    </label>
                    <div className="flex items-center gap-3">
                      <img
                        src={restaurant.logoUrl || "/images/nile-grill-logo.jpg"}
                        alt="Logo"
                        className="h-12 w-12 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                      <label className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 py-2.5 px-3 text-xs font-bold text-amber-300 cursor-pointer hover:bg-amber-500/15 transition">
                        <ImageIcon className="h-4 w-4" />
                        <span>رفع لوجو جديد</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const outcome = await uploadCompressedImage(f, "sofra/branding", { maxDimension: 600 });
                            updateRestaurant({ logoUrl: outcome.url });
                            if (outcome.warning) showFloatingToast(outcome.warning);
                          }}
                        />
                      </label>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-zinc-400">
                      صورة البانر الخلفية للمنيو
                    </label>
                    <div className="flex items-center gap-3">
                      <img
                        src={restaurant.bannerUrl}
                        alt="Banner"
                        className="h-12 w-16 rounded-xl object-cover border border-white/15 shrink-0"
                      />
                      <label className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-sky-500/40 bg-sky-500/10 py-2.5 px-3 text-xs font-bold text-sky-300 cursor-pointer hover:bg-sky-500/15 transition">
                        <Upload className="h-4 w-4" />
                        <span>رفع بانر جديد</span>
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const f = e.target.files?.[0];
                            if (!f) return;
                            const outcome = await uploadCompressedImage(f, "sofra/branding", { maxDimension: 1200 });
                            updateRestaurant({ bannerUrl: outcome.url });
                            if (outcome.warning) showFloatingToast(outcome.warning);
                          }}
                        />
                      </label>
                    </div>
                  </div>
                </div>

                {/* Manager / Owner Identity & Contact Details */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-black text-white flex items-center gap-1.5">
                      <Users className="h-3.5 w-3.5 text-amber-400" />
                      <span>بيانات المدير / المالك (تظهر في شاشة الكاشير ولوحة الإدارة)</span>
                    </h3>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3 text-xs">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        اسم المدير
                      </label>
                      <input
                        type="text"
                        value={restaurant.ownerName || ""}
                        onChange={(e) => updateRestaurant({ ownerName: e.target.value })}
                        placeholder="مثلاً: أ/ محمد أحمد"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        رقم موبايل المدير (واتساب)
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={restaurant.ownerPhone || ""}
                        onChange={(e) => updateRestaurant({ ownerPhone: e.target.value })}
                        placeholder="01012345678"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        البريد الإلكتروني الحالي
                      </label>
                      <input
                        type="email"
                        dir="ltr"
                        readOnly
                        value={restaurant.ownerEmail || ""}
                        placeholder="owner@gmail.com"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950/70 px-3 py-2 font-mono text-zinc-300 cursor-not-allowed"
                      />
                    </div>
                  </div>

                  {/* Guarded Owner Account Security (Email / Password Self-Change) */}
                  <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.04] p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="text-xs font-black text-amber-300">
                        🔐 أمان حساب المالك (تغيير البريد أو كلمة المرور)
                      </p>
                      {restaurant.mustChangePassword && (
                        <span className="rounded-full bg-rose-500/20 border border-rose-500/40 px-2.5 py-0.5 text-[10px] font-black text-rose-300">
                          يرجى تغيير كلمة المرور المؤقتة الآن
                        </span>
                      )}
                    </div>
                    <div className="grid gap-2.5 sm:grid-cols-3 text-xs">
                      <input
                        type="password"
                        autoComplete="current-password"
                        dir="ltr"
                        value={credCurrentPass}
                        onChange={(e) => setCredCurrentPass(e.target.value)}
                        placeholder="كلمة المرور الحالية *"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                      <input
                        type="email"
                        name="newEmail"
                        inputMode="email"
                        autoComplete="email"
                        dir="ltr"
                        value={credNewEmail}
                        onChange={(e) => setCredNewEmail(e.target.value)}
                        placeholder="بريد إلكتروني جديد (اختياري)"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-white"
                      />
                      <input
                        type="password"
                        autoComplete="new-password"
                        dir="ltr"
                        value={credNewPass}
                        onChange={(e) => setCredNewPass(e.target.value)}
                        placeholder="كلمة مرور جديدة (8+ أحرف)"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                    </div>
                    {credNewPass.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl border border-white/10 bg-zinc-950/70 p-2 text-[11px]">
                        {[
                          { ok: credNewPass.length >= 8, label: "8 أحرف على الأقل" },
                          { ok: /[A-Z]/.test(credNewPass), label: "حرف كبير (A-Z)" },
                          { ok: /[a-z]/.test(credNewPass), label: "حرف صغير (a-z)" },
                          { ok: /[0-9]/.test(credNewPass), label: "رقم (0-9)" },
                        ].map((rule) => (
                          <div
                            key={rule.label}
                            className={`flex items-center gap-1 font-bold transition-colors ${
                              rule.ok ? "text-emerald-400" : "text-zinc-500"
                            }`}
                          >
                            <CheckCircle2 className="h-3 w-3 shrink-0" />
                            <span>{rule.label}</span>
                          </div>
                        ))}
                      </div>
                    )}
                    {credError && (
                      <p className="text-[11px] font-bold text-rose-300">{credError}</p>
                    )}
                    {credMsg && (
                      <p className="text-[11px] font-bold text-emerald-300">{credMsg}</p>
                    )}
                    <button
                      type="button"
                      disabled={credSaving || (!credNewEmail.trim() && !credNewPass)}
                      onClick={async () => {
                        setCredError(null);
                        setCredMsg(null);
                        if (!credCurrentPass) {
                          setCredError("أدخل كلمة المرور الحالية أولاً.");
                          return;
                        }
                        if (credNewPass && credNewPass === credCurrentPass) {
                          setCredError("كلمة السر الجديدة هي نفس كلمة السر الحالية — أدخل كلمة سر جديدة");
                          return;
                        }
                        if (
                          credNewPass &&
                          (credNewPass.length < 8 ||
                            !/[A-Z]/.test(credNewPass) ||
                            !/[a-z]/.test(credNewPass) ||
                            !/[0-9]/.test(credNewPass))
                        ) {
                          setCredError("كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف (حرف كبير + صغير + رقم).");
                          return;
                        }
                        setCredSaving(true);
                        try {
                          const res = await fetch("/api/auth-restaurant", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              action: "change-owner-credentials",
                              slug: restaurant.slug,
                              currentPassword: credCurrentPass,
                              newEmail: credNewEmail.trim() || undefined,
                              newPassword: credNewPass || undefined,
                            }),
                          });
                          const data = await res.json();
                          if (!res.ok || !data.ok) {
                            setCredError(data.error || "تعذر تحديث بيانات الحساب");
                            return;
                          }
                          updateRestaurant({
                            ...(data.ownerEmail ? { ownerEmail: data.ownerEmail } : {}),
                            mustChangePassword: false,
                          });
                          try {
                            sessionStorage.removeItem("sofra_must_change_password");
                          } catch {
                            // ignore
                          }
                          setCredCurrentPass("");
                          setCredNewEmail("");
                          setCredNewPass("");
                          setCredMsg("تم تحديث بيانات الأمان بنجاح ✓");
                        } catch {
                          setCredError("تعذر الاتصال بالسيرفر");
                        } finally {
                          setCredSaving(false);
                        }
                      }}
                      className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-50"
                    >
                      {credSaving ? "جاري الحفظ..." : "حفظ بيانات الحساب"}
                    </button>
                  </div>
                </div>

                {/* Primary Color + Open/Closed Status */}
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-1.5">
                      اللون الأساسي للمنيو
                    </label>
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="color"
                        value={restaurant.primaryColor}
                        onChange={(e) => updateRestaurant({ primaryColor: e.target.value })}
                        className="h-9 w-12 rounded-lg bg-transparent cursor-pointer"
                      />
                      {["#f59e0b", "#10b981", "#2646e8", "#e11d48", "#8b5cf6"].map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => updateRestaurant({ primaryColor: c })}
                          style={{ backgroundColor: c }}
                          className={`h-7 w-7 rounded-full border-2 transition ${
                            restaurant.primaryColor === c ? "border-white scale-110" : "border-transparent"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                    <button
                      type="button"
                      onClick={() => updateRestaurant({ isOpen: !restaurant.isOpen })}
                      className={`flex-1 flex items-center justify-between rounded-xl border p-3 transition ${
                        restaurant.isOpen
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/10 text-rose-300"
                      }`}
                    >
                      <span className="text-xs font-bold">
                        حالة المطعم الذكية: {restaurant.isOpen ? "مفتوح الآن" : "مغلق مؤقتاً"}
                        {restaurant.workingHoursEnabled ? " (مربوط بساعات العمل)" : ""}
                      </span>
                      <span
                        className={`h-3 w-3 rounded-full shrink-0 ${
                          restaurant.isOpen ? "bg-emerald-400 shadow-[0_0_10px_#34d399]" : "bg-rose-400"
                        }`}
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const nextPaused = !(restaurant.deliveryPaused ?? restaurant.delivery_paused);
                        updateRestaurant({ deliveryPaused: nextPaused, delivery_paused: nextPaused });
                      }}
                      className={`flex-1 flex items-center justify-between rounded-xl border p-3 transition ${
                        restaurant.deliveryPaused ?? restaurant.delivery_paused
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
                          : "border-white/15 bg-white/5 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      <span className="text-xs font-bold">
                        {restaurant.deliveryPaused ?? restaurant.delivery_paused
                          ? "⏸️ إيقاف التوصيل مؤقتاً (مفعل)"
                          : "🛵 إيقاف التوصيل مؤقتاً"}
                      </span>
                      <span
                        className={`h-3 w-3 rounded-full shrink-0 ${
                          restaurant.deliveryPaused ?? restaurant.delivery_paused
                            ? "bg-amber-400 shadow-[0_0_10px_#fbbf24]"
                            : "bg-zinc-500"
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Google Maps Review Booster URL */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2">
                  <label
                    htmlFor="google-maps-review-url"
                    className="block text-xs font-black text-white"
                  >
                    رابط تقييم مطعمك على Google Maps (اختياري)
                  </label>
                  <p className="text-[11px] text-zinc-400 leading-relaxed">
                    أضف رابط التقييم المباشر لخرائط جوجل (يبدأ بـ https:// مثل g.page أو maps.app.goo.gl أو google.com/maps) ليظهر زر «قيّمنا على Google Maps» لجميع العملاء بعد الطلب دون أي تمييز.
                  </p>
                  <input
                    id="google-maps-review-url"
                    type="url"
                    dir="ltr"
                    value={restaurant.googleMapsReviewUrl || ""}
                    onChange={(e) => updateRestaurant({ googleMapsReviewUrl: e.target.value })}
                    placeholder="https://g.page/r/..."
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  {Boolean((restaurant.googleMapsReviewUrl || "").trim()) &&
                    !validateGoogleMapsUrl(restaurant.googleMapsReviewUrl) && (
                      <p className="text-[11px] font-bold text-rose-400">
                        الرابط غير صالح — يجب أن يبدأ بـ https:// ويشير إلى نطاق Google Maps (مثل g.page أو maps.app.goo.gl أو google.com/maps).
                      </p>
                    )}
                </div>

                {/* 4 Arabic Fonts (Starter: 2 fonts, PRO+: all 4 fonts; Starter can preview 3 & 4) */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <label className="block text-xs font-bold text-zinc-400">
                      الخط العربي للمنيو (4 خطوط فخمة)
                    </label>
                    {isStarterPlan && (
                      <span className="text-[10px] font-bold text-amber-300">
                        متاح خطين مجاناً • والخطوط الأخرى للمعاينة (PRO 🔒)
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: "cairo", label: "Cairo", pro: false },
                      { id: "tajawal", label: "Tajawal", pro: false },
                      { id: "ibm", label: "IBM Plex", pro: true },
                      { id: "readex", label: "Readex Pro", pro: true },
                    ].map((f) => {
                      const activeFont = previewFont || restaurant.fontFamily;
                      const isLockedFont = isStarterPlan && f.pro;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setBrandingError(null);
                            if (isLockedFont) {
                              setPreviewFont(f.id as FontFamilyKey);
                            } else {
                              setPreviewFont(null);
                              updateRestaurant({ fontFamily: f.id as FontFamilyKey });
                            }
                          }}
                          className={`rounded-xl border p-2.5 text-xs font-bold transition flex items-center justify-center gap-1 ${
                            activeFont === f.id
                              ? "border-amber-500 bg-amber-500/15 text-amber-400"
                              : "border-white/10 bg-white/5 text-zinc-300"
                          }`}
                        >
                          <span>{f.label}</span>
                          {isLockedFont && <Lock className="h-3 w-3 text-amber-300 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3 Menu Templates */}
                <div>
                  <label className="block text-xs font-bold text-zinc-400 mb-2">قالب المنيو</label>
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    {[
                      { id: "modern-dark", title: "مودرن داكن", desc: "زجاجي 3D فاخر" },
                      { id: "classic-light", title: "كلاسيك فاتح", desc: "مريح للعائلات" },
                      { id: "street-fast", title: "ستريت فود", desc: "إضافة سريعة 2×2" },
                    ].map((tpl) => (
                      <button
                        key={tpl.id}
                        onClick={() => updateRestaurant({ template: tpl.id as MenuTemplateKey })}
                        className={`rounded-2xl border p-3 text-right transition ${
                          restaurant.template === tpl.id
                            ? "border-amber-500 bg-amber-500/15"
                            : "border-white/10 bg-white/5 hover:bg-white/10"
                        }`}
                      >
                        <p className="font-extrabold text-xs text-white">{tpl.title}</p>
                        <p className="text-[10px] text-zinc-400 mt-0.5">{tpl.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Card Style & Toggles */}
                <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-2">شكل الكروت</label>
                    <div className="grid grid-cols-3 gap-2 text-[11px] font-bold">
                      {[
                        { id: "glass", label: "زجاجي 3D" },
                        { id: "rounded", label: "دائري ناعم" },
                        { id: "sharp", label: "حاد عصري" },
                      ].map((cs) => (
                        <button
                          key={cs.id}
                          onClick={() =>
                            updateRestaurant({ cardStyle: cs.id as "glass" | "rounded" | "sharp" })
                          }
                          className={`rounded-xl border py-2 transition ${
                            (restaurant.cardStyle || "glass") === cs.id
                              ? "border-amber-500 bg-amber-500/15 text-amber-400"
                              : "border-white/10 bg-white/5 text-zinc-300"
                          }`}
                        >
                          {cs.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 justify-end">
                    <label className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 cursor-pointer">
                      <span className="text-xs font-bold text-zinc-200">عرض السعرات الحرارية</span>
                      <input
                        type="checkbox"
                        checked={restaurant.showCalories ?? true}
                        onChange={(e) => updateRestaurant({ showCalories: e.target.checked })}
                        className="accent-amber-500 h-4 w-4"
                      />
                    </label>
                    <label className="w-full flex items-center justify-between rounded-xl border border-white/10 bg-white/5 p-3 cursor-pointer">
                      <span className="text-xs font-bold text-zinc-200">إيموجي الأقسام متحركة</span>
                      <input
                        type="checkbox"
                        checked={restaurant.animatedEmojis ?? true}
                        onChange={(e) => updateRestaurant({ animatedEmojis: e.target.checked })}
                        className="accent-amber-500 h-4 w-4"
                      />
                    </label>
                  </div>
                </div>

                {brandingError && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-bold text-rose-200">
                    {brandingError}
                  </div>
                )}

                <div className="border-t border-white/10 pt-4 flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-[11px] text-zinc-400">
                    {previewFont
                      ? `معاينة خط ${previewFont} (متاح للحفظ في PRO 🔒)`
                      : "جميع التغييرات متزامنة مع المنيو"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (isStarterPlan && previewFont) {
                        setBrandingError(
                          `لا يمكن حفظ الخط (${previewFont}) لأنه مخصص لباقة PRO 🔒 — اختر Cairo أو Tajawal أو قم بترقية باقتك`
                        );
                        return;
                      }
                      setBrandingError(null);
                      updateRestaurant({});
                      setSaveToast(true);
                      setTimeout(() => setSaveToast(false), 2500);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-5 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                  >
                    <Check className="h-4 w-4" />
                    <span>{saveToast ? "تم الحفظ ✓" : "حفظ إعدادات الهوية"}</span>
                  </button>
                </div>
              </div>

              {/* LIVE GLOWING & FLOATING 3D PHONE PREVIEW */}
              <div className="xl:col-span-5 flex flex-col items-center justify-center sticky top-24 py-4">
                <div className="relative">
                  {/* Dynamic Ambient Glow Behind Phone */}
                  <div
                    style={{
                      background: `radial-gradient(circle, ${restaurant.primaryColor}40 0%, rgba(16,185,129,0.12) 45%, transparent 72%)`,
                    }}
                    className="pointer-events-none absolute -inset-10 blur-2xl"
                  />

                  <motion.div
                    animate={{ y: [0, -7, 0] }}
                    transition={{ duration: 4.5, repeat: Infinity, ease: "easeInOut" }}
                    whileHover={{ rotateY: 0, rotateX: 0, scale: 1.02 }}
                    className="relative w-[300px] sm:w-[320px] rounded-[44px] border-[6px] border-zinc-800 bg-zinc-950 p-2.5 shadow-[0_35px_80px_-15px_rgba(0,0,0,0.95),inset_0_1px_1px_rgba(255,255,255,0.2)] ring-1 ring-white/20 transition-all duration-500"
                    style={{
                      transform: "perspective(1200px) rotateY(8deg) rotateX(3deg)",
                    }}
                  >
                    <div className="mx-auto mb-2 h-5 w-24 rounded-full bg-black border border-white/10 flex items-center justify-center">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    </div>

                    <div
                      className={`relative no-scrollbar font-${previewFont || restaurant.fontFamily} h-[575px] overflow-y-auto rounded-[34px] border border-white/10 transition-colors duration-300 flex flex-col justify-between ${
                        restaurant.template === "classic-light"
                          ? "bg-[#ECE8E0] text-stone-900"
                          : "bg-[#09090B] text-zinc-100"
                      }`}
                    >
                      <div>
                        <div className="relative h-36 w-full">
                          <img
                            src={restaurant.bannerUrl}
                            alt="Banner"
                            className="h-full w-full object-cover"
                          />
                          <div
                            className={`absolute inset-0 ${
                              restaurant.template === "classic-light"
                                ? "bg-gradient-to-t from-[#ECE8E0] via-[#ECE8E0]/65 to-black/25"
                                : "bg-gradient-to-t from-[#09090B] via-[#09090B]/65 to-black/25"
                            }`}
                          />
                          <div className="absolute top-2.5 inset-x-3 flex justify-between items-center text-[9px] font-bold text-white/90">
                            <span>9:41</span>
                            <span className="rounded-full bg-black/50 px-2 py-0.5">
                              {restaurant.isOpen ? "مفتوح الآن" : "مغلق"}
                            </span>
                          </div>
                          <div className="absolute bottom-2 inset-x-3 flex items-center gap-2">
                            {restaurant.logoUrl ? (
                              <img
                                src={restaurant.logoUrl}
                                alt={restaurant.nameAr}
                                className="h-10 w-10 rounded-xl object-cover shrink-0 shadow ring-1 ring-white/25"
                              />
                            ) : (
                              <div
                                style={{ backgroundColor: restaurant.primaryColor }}
                                className="h-10 w-10 rounded-xl flex items-center justify-center text-zinc-950 font-black text-xs shrink-0 shadow"
                              >
                                {restaurant.logoText}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-extrabold truncate">{restaurant.nameAr}</p>
                              <p className="text-[9px] opacity-75 truncate">{restaurant.taglineAr}</p>
                            </div>
                          </div>
                        </div>

                        <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-3 py-2.5">
                          <span
                            style={{ backgroundColor: restaurant.primaryColor, color: "#09090b" }}
                            className="shrink-0 rounded-full px-2.5 py-1 text-[10px] font-extrabold"
                          >
                            الكل
                          </span>
                          {categories.slice(0, 3).map((c, idx) => (
                            <span
                              key={c.id}
                              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold flex items-center gap-1 ${
                                restaurant.template === "classic-light"
                                  ? "bg-[#DFDAD0] text-stone-800"
                                  : "bg-white/10 text-zinc-300"
                              }`}
                            >
                              {restaurant.animatedEmojis !== false ? (
                                <motion.span
                                  animate={{ y: [0, -2, 0] }}
                                  transition={{ duration: 1.8, repeat: Infinity, delay: idx * 0.25 }}
                                >
                                  {c.icon}
                                </motion.span>
                              ) : (
                                <span>{c.icon}</span>
                              )}
                              <span>{c.nameAr}</span>
                            </span>
                          ))}
                        </div>

                        <div
                          className={`px-3 pb-4 ${
                            restaurant.template === "street-fast"
                              ? "grid grid-cols-2 gap-2"
                              : "space-y-2.5"
                          }`}
                        >
                          {menuItems.slice(0, 5).map((item) => (
                            <div
                              key={item.id}
                              className={`overflow-hidden p-2 transition-all duration-300 ${
                                restaurant.cardStyle === "sharp"
                                  ? `rounded-[4px] border-2 ${
                                      restaurant.template === "classic-light"
                                        ? "bg-white border-stone-900/20"
                                        : "bg-zinc-950 border-white/25"
                                    }`
                                  : restaurant.cardStyle === "rounded"
                                  ? `rounded-[24px] border ${
                                      restaurant.template === "classic-light"
                                        ? "bg-white border-[#D6D0C4] shadow-md"
                                        : "bg-zinc-900/80 border-white/10"
                                    }`
                                  : `rounded-2xl border backdrop-blur-xl ${
                                      restaurant.template === "classic-light"
                                        ? "bg-white/90 border-[#DCD6CA] shadow-[0_8px_20px_rgba(0,0,0,0.08)]"
                                        : "bg-gradient-to-br from-white/[0.1] to-white/[0.02] border-white/20 border-t-white/35 shadow-[0_10px_25px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.2)]"
                                    }`
                              } ${
                                restaurant.template === "street-fast"
                                  ? "flex flex-col gap-1.5"
                                  : restaurant.template === "classic-light"
                                  ? "flex flex-row items-center gap-2.5"
                                  : "flex gap-2.5"
                              }`}
                            >
                              <img
                                src={item.image}
                                alt={item.nameAr}
                                className={
                                  restaurant.template === "street-fast"
                                    ? "aspect-[16/10] w-full rounded-lg object-cover object-center"
                                    : "h-14 w-14 rounded-xl object-cover object-center shrink-0"
                                }
                              />
                              <div className="flex-1 min-w-0 flex flex-col justify-between">
                                <p className="text-[11px] font-extrabold truncate mt-0.5">{item.nameAr}</p>
                                <div className="flex items-center justify-between mt-1">
                                  <span
                                    style={{ color: restaurant.primaryColor }}
                                    className="text-[11px] font-black"
                                  >
                                    {item.price} ج.م
                                  </span>
                                  <span
                                    style={{ backgroundColor: restaurant.primaryColor }}
                                    className="h-5 w-5 rounded-md flex items-center justify-center text-[11px] font-black text-zinc-950"
                                  >
                                    +
                                  </span>
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Realistic Mini Bottom Floating Bar inside Phone */}
                      <div className="sticky bottom-0 inset-x-0 border-t border-white/10 bg-[#09090B]/95 backdrop-blur-md px-2.5 py-2 flex items-center justify-between text-[9px] font-bold text-white">
                        <span
                          style={{ backgroundColor: restaurant.primaryColor }}
                          className="rounded-lg px-2 py-1 text-zinc-950 font-black"
                        >
                          صالة (4)
                        </span>
                        <span className="text-zinc-400">دليفري</span>
                        <span
                          style={{ backgroundColor: restaurant.primaryColor }}
                          className="rounded-lg px-2.5 py-1 text-zinc-950 font-black"
                        >
                          السلة • 385 ج.م
                        </span>
                      </div>
                    </div>
                  </motion.div>
                </div>
                <p className="mt-4 text-[11px] text-zinc-400">
                  معاينة 3D تفاعلية — مرّر الماوس على الموبايل لاعتداله
                </p>
              </div>
            </div>
          )}

          {/* 3. MENU & CATEGORIES MANAGEMENT + AI IMPORT */}
          {activeTab === "menu" && (
            <div className="space-y-6">
              {/* Dedicated Menu-Upload Service Card */}
              <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-l from-emerald-500/10 via-[#0E1117] to-[#0B0D13] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-black text-white">
                    مش فاضي ترفع المنيو؟ فريق سُفرة يرفعهولك بالكامل خلال ساعات
                  </p>
                  <p className="text-xs text-zinc-300">
                    ابعت صور المنيو الورقي أو ملف الأسعار على واتساب <span className="font-mono text-emerald-300" dir="ltr">{SUPPORT_WHATSAPP}</span> وهنجهزهولك جاهز للتشغيل.
                  </p>
                </div>
                <a
                  href={`https://wa.me/${SUPPORT_WHATSAPP_INTL}?text=${encodeURIComponent(`مرحباً فريق سُفرة، أرغب في خدمة رفع المنيو لمطعم ${restaurant.nameAr}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition shrink-0"
                >
                  <MessageCircle className="h-4 w-4" />
                  تواصل واتساب ({SUPPORT_WHATSAPP})
                </a>
              </div>

              {/* Custom Categories Manager */}
              <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-black text-white text-sm">أقسام المنيو (تقدر تضيف أو تخفي أي قسم)</h3>
                    <p className="text-[11px] text-zinc-400">
                      لو مطعمك بيقدم بيتزا، حلويات، أو قهوة مختصة — ضيف أقسامك الخاصة هنا
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap sm:flex-nowrap gap-2">
                  <input
                    type="text"
                    value={newCatIcon}
                    onChange={(e) => setNewCatIcon(e.target.value)}
                    placeholder="🍕"
                    className="w-14 shrink-0 text-center rounded-xl border border-white/10 bg-zinc-950 py-2 text-sm"
                  />
                  <input
                    type="text"
                    value={newCatName}
                    onChange={(e) => setNewCatName(e.target.value)}
                    placeholder="اسم القسم الجديد (مثلاً: بيتزا إيطالي)"
                    className="flex-1 min-w-0 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newCatName.trim()) return;
                      const id = `cat-${Date.now()}`;
                      addCategory({
                        id,
                        nameAr: newCatName.trim(),
                        nameEn: newCatName.trim(),
                        icon: newCatIcon.trim() || "🍽️",
                        active: true,
                      });
                      setNewCat(id);
                      setNewCatName("");
                    }}
                    className="w-full sm:w-auto shrink-0 rounded-xl bg-amber-500 px-4 py-2.5 sm:py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    + إضافة قسم
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-[11px] font-bold text-zinc-400">
                    ترتيب الأقسام في المنيو (من اليمين لليسار)
                  </span>
                  {isStarterPlan && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/10 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                      <Lock className="h-2.5 w-2.5" /> إعادة الترتيب متاح في PRO
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {categories.map((cat, idx) => {
                    const isActive = cat.active !== false;
                    return (
                      <div
                        key={cat.id}
                        className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          isActive
                            ? "border-sky-500/35 bg-sky-500/10 text-white"
                            : "border-white/10 bg-white/5 text-zinc-500 opacity-60"
                        }`}
                      >
                        <div className="flex items-center gap-0.5 border-l border-white/10 pl-1.5">
                          <button
                            type="button"
                            disabled={isStarterPlan || idx === 0}
                            onClick={() => reorderCategories(idx, idx - 1)}
                            title={isStarterPlan ? "ترتيب الأقسام متاح في باقة PRO" : "تقديم القسم"}
                            className="text-zinc-400 hover:text-amber-300 disabled:opacity-30 text-[10px] px-0.5"
                          >
                            →
                          </button>
                          <button
                            type="button"
                            disabled={isStarterPlan || idx === categories.length - 1}
                            onClick={() => reorderCategories(idx, idx + 1)}
                            title={isStarterPlan ? "ترتيب الأقسام متاح في باقة PRO" : "تأخير القسم"}
                            className="text-zinc-400 hover:text-amber-300 disabled:opacity-30 text-[10px] px-0.5"
                          >
                            ←
                          </button>
                        </div>
                        <span>{cat.icon}</span>
                        <span>{cat.nameAr}</span>
                        <button
                          type="button"
                          onClick={() => toggleCategory(cat.id)}
                          title={isActive ? "إخفاء القسم" : "إظهار القسم"}
                          className="text-sky-400 hover:text-sky-300"
                        >
                          {isActive ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCategory(cat.id)}
                          className="text-zinc-500 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <form onSubmit={handleAddItem} className="rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-white flex items-center gap-2">
                      <Plus className="h-4 w-4 text-amber-400" />
                      إضافة صنف جديد للمنيو
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      أضف صنفاً يدوياً أو استورد المنيو بالكامل من ملف أو صورة بالـ AI
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2 text-xs font-extrabold text-amber-300 hover:bg-amber-500/25 transition"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>استيراد منيو بالـ AI (PDF / CSV / صورة)</span>
                  </button>
                </div>

                {/* Clickable Category Pills (No ugly <select>!) */}
                <div>
                  <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">اختر القسم:</label>
                  <div className="no-scrollbar w-full min-w-0 flex items-center justify-start gap-2 overflow-x-auto flex-nowrap overscroll-x-contain touch-pan-x snap-x pb-1">
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNewCat(c.id)}
                        className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold border transition flex items-center gap-1.5 ${
                          newCat === c.id
                            ? "bg-amber-500 border-amber-400 text-zinc-950 font-black"
                            : "bg-zinc-950 border-white/10 text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        <span>{c.icon}</span>
                        <span>{c.nameAr}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="اسم الصنف"
                    required
                    className="sm:col-span-2 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="number"
                    value={newPrice}
                    onChange={(e) => setNewPrice(e.target.value)}
                    placeholder="السعر (ج.م)"
                    className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm font-bold text-amber-400 focus:border-amber-500 focus:outline-none"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="وصف الطبق (إجباري — اكتب المكونات والكلمات المفتاحية للبحث)..."
                    required
                    className="w-full sm:flex-1 min-w-0 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                  <label className="cursor-pointer shrink-0 flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition">
                    <ImageIcon className="h-4 w-4 text-amber-400" />
                    <span>{newImage ? "تم اختيار الصورة ✓" : "رفع صورة الصنف"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUrl = await compressImageFile(f, 700, 0.78);
                          setNewImage(dataUrl);
                        } catch {
                          // ignore
                        }
                      }}
                    />
                  </label>
                  {isStarterPlan && menuItems.length >= 15 ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="w-full sm:w-auto shrink-0 rounded-xl border border-amber-400/50 bg-amber-500/15 px-4 py-3 sm:py-2.5 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition flex items-center justify-center gap-1.5"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      <span>وصلت للحد (15 صنف) — ترقية لـ PRO</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      className="w-full sm:w-auto shrink-0 rounded-xl bg-amber-500 px-5 py-3 sm:py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      إضافة للمنيو
                    </button>
                  )}
                </div>
                {newImage && (
                  <div className="flex items-center gap-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-xs">
                    <img src={newImage} alt="معاينة" className="h-12 w-12 rounded-lg object-cover" />
                    <span className="text-emerald-300 font-bold flex-1">صورة الصنف جاهزة للإضافة</span>
                    <button
                      type="button"
                      onClick={() => setNewImage("")}
                      className="text-rose-300 font-bold hover:underline"
                    >
                      إزالة
                    </button>
                  </div>
                )}
              </form>

              <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-bold text-white">
                      الأصناف الحالية ({menuItems.length}{isStarterPlan ? " / 15 في Starter" : ""})
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      عدّل اسم وسعر وصورة ووصف وإضافات أي صنف بالكامل، أو اتحكم في إتاحته فوراً
                    </p>
                  </div>
                </div>
                <div className="space-y-2.5">
                  {menuItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <label
                          className="relative group cursor-pointer shrink-0"
                          title="اضغط لتغيير صورة الصنف فوراً"
                        >
                          <img
                            src={item.image}
                            alt={item.nameAr}
                            className="h-12 w-12 rounded-lg object-cover"
                          />
                          <span className="absolute inset-0 rounded-lg bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                            <ImageIcon className="h-4 w-4 text-amber-300" />
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const dataUrl = await compressImageFile(f, 700, 0.78);
                                updateMenuItem(item.id, { image: dataUrl });
                              } catch {
                                // ignore
                              }
                            }}
                          />
                        </label>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="font-bold text-sm text-white truncate">{item.nameAr}</p>
                            {item.isPopular && (
                              <span className="rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[9px] font-black text-amber-300">
                                ⭐ مميز
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-amber-400 font-bold">
                            {item.price} ج.م
                            {item.addons?.length ? ` • ${item.addons.length} إضافات` : ""}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingItem({ ...item, addons: item.addons || [] })}
                          className="flex items-center gap-1 rounded-lg border border-amber-400/35 bg-amber-500/15 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => updateMenuItem(item.id, { available: !item.available })}
                          className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                            item.available
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                          }`}
                        >
                          {item.available ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                          {item.available ? "متاح" : "نفذت الكمية"}
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteMenuItem(item.id)}
                          className="rounded-lg bg-white/5 p-2 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 4. OPERATIONS, RECEIPT DESIGNER, TAXES & SECURITY */}
          {activeTab === "operations" && (
            <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 sm:p-6 space-y-6 min-w-0 overflow-x-hidden">
              <div>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h2 className="text-lg font-extrabold text-white">وضع المطبخ والطباعة</h2>
                  {isStarterPlan && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                      <Lock className="h-3 w-3" /> متاح في باقة PRO / ULTRA
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  اختر طريقة تشغيل المطبخ المناسبة لمطعمك: طابعة حرارية فقط أو شاشة مطبخ KDS
                </p>
                <div className="grid gap-3 sm:grid-cols-2 mt-3">
                  <button
                    type="button"
                    onClick={() => {
                      updateRestaurant({
                        operatingMode: "fast",
                        kitchenMode: "printer-only",
                      });
                    }}
                    className={`rounded-2xl border p-4 text-right transition ${
                      (restaurant.operatingMode ||
                        (restaurant.kitchenMode === "kds" ? "kds" : "fast")) === "fast"
                        ? "border-amber-500 bg-amber-500/15"
                        : "border-white/10 bg-white/5"
                    }`}
                  >
                    <p className="font-extrabold text-sm text-white flex items-center gap-2">
                      <Printer className="h-4 w-4 text-amber-400" />
                      <span>تشغيل سريع (بدون تعقيد المراحل)</span>
                    </p>
                    <p className="text-xs text-zinc-400 mt-1">
                      كاشير بسيط ومباشر: زر واحد «قبول وطباعة (عميل + مطبخ)» بدون أزرار «جاهز» أو تكدس.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isStarterPlan) {
                        updateRestaurant({
                          operatingMode: "kds",
                          kitchenMode: "kds",
                        });
                      }
                    }}
                    className={`rounded-2xl border p-4 text-right transition ${
                      isStarterPlan ? "opacity-60 cursor-not-allowed " : ""
                    }${
                      (restaurant.operatingMode ||
                        (restaurant.kitchenMode === "kds" ? "kds" : "fast")) === "kds"
                        ? "border-amber-500 bg-amber-500/15"
                        : "border-white/10 bg-white/5"
                    }`}
                  >
                    <p className="font-extrabold text-sm text-white">تشغيل مطبخ متقدم (KDS)</p>
                    <p className="text-xs text-zinc-400 mt-1">
                      المطبخ يتابع ويحدد «جاهز» من شاشة KDS التفاعلية دون إشغال الكاشير.
                    </p>
                  </button>
                </div>

                {/* Auto-print, Cancellation Mode & Audit Watermark */}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 space-y-2">
                    <p className="text-xs font-extrabold text-white">حوكمة الإلغاء والضيافة بعد التحضير</p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => updateRestaurant({ cancellationMode: "flexible" })}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          restaurant.cancellationMode !== "strict"
                            ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                            : "border-white/10 bg-white/5 text-zinc-400"
                        }`}
                      >
                        وضع مرن (افتراضي)
                      </button>
                      <button
                        type="button"
                        onClick={() => updateRestaurant({ cancellationMode: "strict" })}
                        className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                          restaurant.cancellationMode === "strict"
                            ? "border-amber-500 bg-amber-500/15 text-amber-300"
                            : "border-white/10 bg-white/5 text-zinc-400"
                        }`}
                      >
                        وضع صارم (موافقة مدير)
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                      المرن يسجل الإلغاء مع تنبيه ومراجعة؛ الصارم يطلب موافقتك المباشرة أو كود 4 أرقام.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateRestaurant({
                          autoPrintOnConfirm: !Boolean(restaurant.autoPrintOnConfirm),
                        })
                      }
                      className={`w-full flex items-center justify-between rounded-2xl border p-3 text-right transition ${
                        restaurant.autoPrintOnConfirm
                          ? "border-sky-500/40 bg-sky-500/10"
                          : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-white">طباعة تلقائية عند تأكيد الطلب</p>
                        <p className="text-[10px] text-zinc-400">افتراضياً معطلة لتجنب حظر المتصفح</p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                          restaurant.autoPrintOnConfirm
                            ? "bg-sky-500/25 text-sky-300"
                            : "bg-zinc-800 text-zinc-400"
                        }`}
                      >
                        {restaurant.autoPrintOnConfirm ? "مفعلة" : "معطلة"}
                      </span>
                    </button>

                    <div
                      className="w-full flex items-center justify-between rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-right"
                    >
                      <div>
                        <p className="text-xs font-bold text-white">ختم «*** إعادة طباعة — نسخة #N ***»</p>
                        <p className="text-[10px] text-zinc-400">مفعل إلزامياً ولا يمكن تعطيله لحماية الصندوق ومنع التلاعب</p>
                      </div>
                      <span className="rounded-full px-2.5 py-0.5 text-[10px] font-black bg-amber-500/25 text-amber-300 shrink-0">
                        إلزامي 🔒
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-5">
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-zinc-200">ضريبة القيمة المضافة % (للصالة)</label>
                    <button
                      type="button"
                      onClick={() => updateRestaurant({ vatEnabled: restaurant.vatEnabled !== true })}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                        restaurant.vatEnabled === true
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-zinc-800 text-zinc-400 border border-white/10"
                      }`}
                    >
                      {restaurant.vatEnabled === true ? "مفعل ✓" : "معطل"}
                    </button>
                  </div>
                  <NumericInput
                    disabled={restaurant.vatEnabled !== true}
                    value={restaurant.vatRate}
                    fallback={0}
                    min={0}
                    onCommit={(num) => updateRestaurant({ vatRate: num })}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-40"
                  />
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-bold text-zinc-200">الخدمة (صالة) %</label>
                    <button
                      type="button"
                      onClick={() => updateRestaurant({ serviceEnabled: restaurant.serviceEnabled === false })}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold transition ${
                        restaurant.serviceEnabled !== false
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-zinc-800 text-zinc-400 border border-white/10"
                      }`}
                    >
                      {restaurant.serviceEnabled !== false ? "مفعل ✓" : "معطل"}
                    </button>
                  </div>
                  <NumericInput
                    disabled={restaurant.serviceEnabled === false}
                    value={restaurant.serviceRate}
                    fallback={0}
                    min={0}
                    onCommit={(num) => updateRestaurant({ serviceRate: num })}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white disabled:opacity-40"
                  />
                </div>
              </div>

              <div className="space-y-4 border-t border-white/10 pt-5 text-sm">
                <div>
                  <h3 className="font-bold text-white flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-amber-400" />
                    موقع المطعم وإحداثيات الـ GPS (Geofencing)
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    حدد موقع مطعمك بدقة عشان السيستم يتأكد من GPS العميل ويمنع أي طلب صالة من بره المطعم
                  </p>
                </div>

                <div className="rounded-2xl border border-amber-500/25 bg-amber-500/[0.04] p-4 space-y-3 text-xs">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={handleDetectOwnerGps}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      <Navigation className="h-3.5 w-3.5" />
                      تحديد موقعي الحالي (GPS)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        window.open(
                          `https://www.google.com/maps/search/?api=1&query=${restaurant.latitude || 24.0889},${restaurant.longitude || 32.8998}`,
                          "_blank"
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 font-bold text-white hover:bg-white/10 transition"
                    >
                      <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                      فتح خرائط جوجل (Google Maps)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setGpsPairId(gpsPairId ? null : `pair-${Date.now().toString(36)}`)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2 font-bold text-sky-300 hover:bg-sky-500/25 transition"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      {gpsPairId ? "إغلاق QR الموبايل" : "📱 مسح QR لأخذ الموقع من الموبايل"}
                    </button>
                  </div>

                  {gpsPairId && (
                    <div className="rounded-2xl border border-sky-500/35 bg-black/50 p-4 flex flex-col sm:flex-row items-center gap-4">
                      <div className="rounded-2xl bg-white p-2.5 shrink-0">
                        <QRCodeSVG value={`${baseUrl}/gps-sync?pair=${gpsPairId}`} size={132} />
                      </div>
                      <div className="space-y-2 text-xs">
                        <p className="font-black text-sky-300 flex items-center gap-1.5">
                          <span className="relative flex h-2 w-2">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-sky-400 opacity-75" />
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-sky-500" />
                          </span>
                          في انتظار مسح الـ QR بكاميرا موبايلك...
                        </p>
                        <p className="text-[11px] text-zinc-300 leading-relaxed">
                          امسح الكود بالموبايل واضغط «تفعيل الـ GPS وإرسال الموقع» — الإحداثيات هتنزل هنا أوتوماتيك في نفس اللحظة بدقة الموبايل!
                        </p>
                        {baseUrl.includes("localhost") && (
                          <p className="text-[10px] text-amber-300 font-semibold">
                            💡 لو بتجرب على نفس الواي فاي، افتح الداشبورد من <span className="font-mono" dir="ltr">http://192.168.1.6:3000/dashboard</span> (أو من رابط Vercel) عشان الموبايل يقدر يفتح الكود.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={mapsLinkInput}
                      onChange={(e) => setMapsLinkInput(e.target.value)}
                      placeholder="الصق رابط خرائط جوجل هنا أو الإحداثيات (مثلاً: 24.0889, 32.8998)"
                      className="flex-1 min-w-[200px] rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={handleParseMapsLink}
                      className="rounded-xl bg-white/10 px-3.5 py-2 font-bold text-amber-300 hover:bg-white/15 transition"
                    >
                      استخراج الإحداثيات
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">خط العرض (Latitude)</label>
                      <input
                        type="number"
                        step="0.000001"
                        dir="ltr"
                        value={restaurant.latitude ?? 24.0889}
                        onChange={(e) => updateRestaurant({ latitude: parseFloat(e.target.value) || 0 })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">خط الطول (Longitude)</label>
                      <input
                        type="number"
                        step="0.000001"
                        dir="ltr"
                        value={restaurant.longitude ?? 32.8998}
                        onChange={(e) => updateRestaurant({ longitude: parseFloat(e.target.value) || 0 })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">نطاق الصالة المسموح</label>
                      <div className="grid grid-cols-4 gap-1">
                        {[20, 50, 100, 150].map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => updateRestaurant({ geofenceRadiusMeters: r })}
                            className={`rounded-lg py-2 font-bold border transition ${
                              restaurant.geofenceRadiusMeters === r
                                ? "border-amber-500 bg-amber-500/20 text-amber-300"
                                : "border-white/10 bg-zinc-950 text-zinc-400"
                            }`}
                          >
                            {r}م
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {gpsStatusMsg && (
                    <p className="text-emerald-400 font-bold text-[11px]">{gpsStatusMsg}</p>
                  )}
                </div>
              </div>

              {/* Payment Settings (Cash / InstaPay / WhatsApp Receipt) */}
              <div className="space-y-3 border-t border-white/10 pt-5 text-sm">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div>
                    <h3 className="font-bold text-white flex items-center gap-2">
                      <Wallet className="h-4 w-4 text-emerald-400" />
                      طرق الدفع والتحويل (كاش / إنستاباي / واتساب السكرينات)
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      أضف رقم الكاش وحساب إنستاباي ورقم الواتساب اللي العميل هيبعت عليه سكرين الدفع بعد تأكيد الطلب
                    </p>
                  </div>
                  {isStarterPlan && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300">
                      <Lock className="h-3 w-3" /> التفعيل متاح في باقة PRO (المعاينة متاحة)
                    </span>
                  )}
                </div>

                <div className="grid gap-3 sm:grid-cols-2 text-xs">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">رقم محفظة الكاش / التحويل (فودافون كاش / إلخ)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={restaurant.cashWalletNumber || ""}
                      onChange={(e) => updateRestaurant({ cashWalletNumber: e.target.value })}
                      placeholder="01012345678"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">اسم صاحب الحساب (يظهر للعميل)</label>
                    <input
                      type="text"
                      value={restaurant.cashAccountName || ""}
                      onChange={(e) => updateRestaurant({ cashAccountName: e.target.value })}
                      placeholder="مطعم نيل جريل — أسوان"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">حساب إنستاباي (InstaPay Handle / IPA)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={restaurant.instapayHandle}
                      onChange={(e) => updateRestaurant({ instapayHandle: e.target.value })}
                      placeholder="restaurant@instapay"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-purple-300"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">رقم الواتساب لاستلام سكرينات الدفع (بالكود الدولي)</label>
                    <input
                      type="text"
                      dir="ltr"
                      value={restaurant.paymentWhatsapp || ""}
                      onChange={(e) => updateRestaurant({ paymentWhatsapp: e.target.value })}
                      placeholder="201012345678"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-emerald-400"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 text-xs">
                  <button
                    type="button"
                    disabled={isStarterPlan}
                    onClick={() => updateRestaurant({ acceptCash: restaurant.acceptCash === false })}
                    className={`rounded-xl border px-3.5 py-2 font-bold transition ${
                      isStarterPlan
                        ? "border-white/10 bg-zinc-900 text-zinc-500 cursor-not-allowed opacity-60"
                        : restaurant.acceptCash !== false
                        ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                        : "border-white/10 bg-white/5 text-zinc-400"
                    }`}
                  >
                    💵 الدفع كاش {isStarterPlan ? "(PRO 🔒)" : restaurant.acceptCash !== false ? "(مفعل ✓)" : "(معطل)"}
                  </button>
                  <button
                    type="button"
                    disabled={isStarterPlan}
                    onClick={() => updateRestaurant({ acceptInstapay: restaurant.acceptInstapay === false })}
                    className={`rounded-xl border px-3.5 py-2 font-bold transition ${
                      isStarterPlan
                        ? "border-white/10 bg-zinc-900 text-zinc-500 cursor-not-allowed opacity-60"
                        : restaurant.acceptInstapay !== false
                        ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-white/5 text-zinc-400"
                    }`}
                  >
                    ⚡ الدفع إنستاباي {isStarterPlan ? "(PRO 🔒)" : restaurant.acceptInstapay !== false ? "(مفعل ✓)" : "(معطل)"}
                  </button>
                </div>
              </div>

              {/* Working Hours & Free Gift Controls */}
              <div className="grid gap-4 sm:grid-cols-2 border-t border-white/10 pt-5 text-xs">
                {/* Working Hours */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-sm flex items-center gap-1.5">
                        <Clock className="h-4 w-4 text-amber-400" />
                        مواعيد العمل الذكية بالـ AI
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        السيستم بيحدد لوحده وقت الفتح والإغلاق عشان مفيش عميل يطلب والمطعم مقفول
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isStarterPlan}
                      onClick={() =>
                        updateRestaurant({ workingHoursEnabled: restaurant.workingHoursEnabled === false })
                      }
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                        isStarterPlan
                          ? "bg-amber-500/15 text-amber-300 border border-amber-400/40 cursor-not-allowed"
                          : restaurant.workingHoursEnabled !== false
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                          : "bg-zinc-800 text-zinc-400 border border-white/10"
                      }`}
                    >
                      {isStarterPlan ? "PRO 🔒" : restaurant.workingHoursEnabled !== false ? "مفعل ✓" : "معطل"}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">يفتح الساعة</label>
                      <input
                        type="time"
                        dir="ltr"
                        value={restaurant.openTime || "10:00"}
                        onChange={(e) => updateRestaurant({ openTime: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">يقفل الساعة</label>
                      <input
                        type="time"
                        dir="ltr"
                        value={restaurant.closeTime || "02:00"}
                        onChange={(e) => updateRestaurant({ closeTime: e.target.value })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                    </div>
                  </div>

                  {/* Flexible Business-Day Cutoff (e.g. 05:00 AM - 04:59 AM) */}
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="business-day-cutoff-hour"
                        className="text-[11px] font-bold text-amber-300"
                      >
                        بداية اليوم التشغيلي (Business-Day Cutoff)
                      </label>
                      <span className="rounded-md border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-black text-amber-200">
                        {formatBusinessDayWindow(restaurant.businessDayCutoffHour ?? 5)}
                      </span>
                    </div>
                    <select
                      id="business-day-cutoff-hour"
                      value={restaurant.businessDayCutoffHour ?? 5}
                      onChange={(e) =>
                        updateRestaurant({ businessDayCutoffHour: Number(e.target.value) })
                      }
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
                    >
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((h) => (
                        <option key={h} value={h}>
                          {String(h).padStart(2, "0")}:00 صباحاً {h === 5 ? "(مُوصى به للمطاعم والكافيهات الساهرة)" : h === 0 ? "(منتصف الليل)" : ""}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10px] text-zinc-400 leading-relaxed">
                      طلبات ما بعد منتصف الليل (حتى قبل ساعة الإغلاق التشغيلي) تبقى مجمّعة في نفس يوم العمل داخل Z-Report وتقارير PDF.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => updateRestaurant({ isOpen: !restaurant.isOpen })}
                      className={`rounded-xl border py-2 px-2.5 text-[11px] font-bold transition ${
                        restaurant.isOpen
                          ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                          : "border-rose-500/40 bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {restaurant.isOpen ? "🟢 المطعم مفتوح أونلاين" : "🔴 المطعم مغلق مؤقتاً"}
                    </button>
                    <button
                      type="button"
                      disabled={isStarterPlan}
                      onClick={() =>
                        updateRestaurant({
                          allowCashierStoreToggle: restaurant.allowCashierStoreToggle === false,
                        })
                      }
                      className={`rounded-xl border py-2 px-2.5 text-[11px] font-bold transition ${
                        isStarterPlan
                          ? "border-amber-400/30 bg-amber-500/10 text-amber-300 opacity-65 cursor-not-allowed"
                          : restaurant.allowCashierStoreToggle !== false
                          ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                          : "border-white/10 bg-white/5 text-zinc-400"
                      }`}
                    >
                      {isStarterPlan
                        ? "إذن الكاشير (PRO 🔒)"
                        : restaurant.allowCashierStoreToggle !== false
                        ? "إذن الكاشير للفتح/الإغلاق ✓"
                        : "الإغلاق للمدير فقط 🔒"}
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isStarterPlan}
                    onClick={() =>
                      updateRestaurant({
                        autoCloseWhenShiftClosed: restaurant.autoCloseWhenShiftClosed === false,
                      })
                    }
                    className={`w-full rounded-xl border py-2 px-3 text-[11px] font-bold transition flex items-center justify-between ${
                      isStarterPlan
                        ? "border-amber-400/30 bg-amber-500/10 text-amber-300 opacity-65 cursor-not-allowed"
                        : restaurant.autoCloseWhenShiftClosed !== false
                        ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                        : "border-white/10 bg-white/5 text-zinc-400"
                    }`}
                  >
                    <span>قفل تلقائي للمنيو عند إغلاق وردية الكاشير</span>
                    <span>
                      {isStarterPlan
                        ? "PRO 🔒"
                        : restaurant.autoCloseWhenShiftClosed !== false
                        ? "مفعل ✓"
                        : "معطل"}
                    </span>
                  </button>

                  <div className="pt-2 border-t border-white/10 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-zinc-300">
                        🛵 إيقاف الدليفري وقت الذروة (ضغط المطبخ)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          updateRestaurant({
                            allowCashierDeliveryToggle: restaurant.allowCashierDeliveryToggle === false,
                          })
                        }
                        className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold transition ${
                          restaurant.allowCashierDeliveryToggle !== false
                            ? "border-sky-500/40 bg-sky-500/15 text-sky-300"
                            : "border-white/10 bg-white/5 text-zinc-400"
                        }`}
                      >
                        {restaurant.allowCashierDeliveryToggle !== false
                          ? "إذن الكاشير لإيقاف الدليفري ✓"
                          : "إيقاف الدليفري للمدير فقط 🔒"}
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateRestaurant({ deliveryPaused: !restaurant.deliveryPaused })}
                      className={`w-full rounded-xl border py-2 px-3 text-[11px] font-bold transition flex items-center justify-between ${
                        restaurant.deliveryPaused
                          ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
                          : "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                      }`}
                    >
                      <span>
                        {restaurant.deliveryPaused
                          ? "⏸️ الدليفري متوقف مؤقتاً الآن (الصالة شغالة)"
                          : "🛵 الدليفري شغال ويستقبل طلبات"}
                      </span>
                      <span className="text-[10px] opacity-80">اضغط للتبديل</span>
                    </button>

                    <div className="pt-1">
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        ⏱️ تنبيه تأخر الأوردر في المطبخ والكاشير (بالدقائق)
                      </label>
                      <div className="grid grid-cols-4 gap-1.5">
                        {[15, 20, 30, 40].map((mins) => {
                          const cur = restaurant.orderDelayAlertMinutes ?? 15;
                          return (
                            <button
                              key={mins}
                              type="button"
                              onClick={() => updateRestaurant({ orderDelayAlertMinutes: mins })}
                              className={`rounded-lg py-1.5 text-[11px] font-bold border transition ${
                                cur === mins
                                  ? "border-amber-500 bg-amber-500/20 text-amber-300"
                                  : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-white"
                              }`}
                            >
                              {mins} د
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      {!isDemoMode && (restaurant.managerPasscode || "").trim() === "202600" && (
                        <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/15 p-3 text-xs font-bold text-rose-200">
                          ⚠️ تنبيه أمان: رمز المدير الحالي ما زال يطابق الرمز الافتراضي التجريبي — يرجى تغييره فوراً برمز خاص بمطعمك.
                        </div>
                      )}
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        باسورد دخول المدير من شاشة الكاشير (أكثر من 4 أرقام/حروف)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          autoComplete="new-password"
                          dir="ltr"
                          value={managerPinDraft}
                          onChange={(e) => {
                            setManagerPinSaved(null);
                            setManagerPinDraft(e.target.value);
                          }}
                          placeholder={
                            isHashedManagerPin(restaurant.managerPasscode)
                              ? "•••••• (محمي ومشفر)"
                              : isDemoMode
                              ? "أدخل رمز المدير الجديد (مثال: 202600)"
                              : "أدخل رمز المدير الجديد"
                          }
                          className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-xs font-bold text-amber-400"
                        />
                        <button
                          type="button"
                          disabled={managerPinDraft.trim().length < 4}
                          onClick={async () => {
                            if (!isDemoMode && managerPinDraft.trim() === "202600") {
                              setManagerPinSaved("⚠️ لا يمكن استخدام الرمز التجريبي 202600 لمطعم حقيقي — اختر رمزاً خاصاً.");
                              return;
                            }
                            const hashed = await hashManagerPin(managerPinDraft, restaurant.slug);
                            updateRestaurant({ managerPasscode: hashed });
                            setManagerPinDraft("");
                            setManagerPinSaved("تم تشفير وحفظ رمز المدير ✓");
                          }}
                          className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                        >
                          حفظ مشفر
                        </button>
                      </div>
                      {managerPinSaved && (
                        <p className="mt-1 text-[11px] font-bold text-emerald-300">{managerPinSaved}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Free Gift Progress Bar Settings */}
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-white text-sm">🎁 هدية الفاتورة المجانية</h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        حدد المبلغ المطلوب والهدية من المنيو لتشجيع العميل يزود طلبه
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isStarterPlan}
                      onClick={() =>
                        updateRestaurant({ freeGiftEnabled: restaurant.freeGiftEnabled === false })
                      }
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition ${
                        isStarterPlan
                          ? "bg-amber-500/15 text-amber-300 border border-amber-400/40 cursor-not-allowed"
                          : restaurant.freeGiftEnabled !== false
                          ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                          : "bg-zinc-800 text-zinc-400 border border-white/10"
                      }`}
                    >
                      {isStarterPlan ? "PRO 🔒" : restaurant.freeGiftEnabled !== false ? "مفعل ✓" : "ملغي"}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">الحد الأدنى للهدية (ج.م)</label>
                      <NumericInput
                        min={50}
                        fallback={300}
                        value={restaurant.freeGiftThreshold ?? 300}
                        onCommit={(num) => updateRestaurant({ freeGiftThreshold: num })}
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                      />
                    </div>
                    <div className="relative">
                      <label className="block text-[11px] text-zinc-400 mb-1">الصنف الهدية من المنيو</label>
                      {(() => {
                        const selectedGift =
                          menuItems.find((m) => m.id === restaurant.freeGiftItemId) || menuItems[0];
                        return (
                          <>
                            <button
                              type="button"
                              onClick={() => setGiftDropdownOpen(!giftDropdownOpen)}
                              className="w-full rounded-xl border border-white/15 bg-zinc-950/90 px-3 py-2 text-xs text-white flex items-center justify-between gap-2 hover:border-amber-500/50 transition"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                {selectedGift?.image && (
                                  <img
                                    src={selectedGift.image}
                                    alt={selectedGift.nameAr}
                                    className="h-5 w-5 rounded-md object-cover shrink-0"
                                  />
                                )}
                                <span className="truncate font-bold">
                                  {selectedGift?.nameAr || "اختر صنفاً"}
                                </span>
                              </span>
                              <span
                                className={`text-zinc-400 text-[10px] transition-transform ${
                                  giftDropdownOpen ? "rotate-180 text-amber-400" : ""
                                }`}
                              >
                                ▼
                              </span>
                            </button>

                            {giftDropdownOpen && (
                              <div className="absolute left-0 right-0 mt-2 z-50 rounded-2xl border border-white/15 border-t-white/30 bg-[#0F1219]/95 backdrop-blur-2xl p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.9)] max-h-64 overflow-y-auto space-y-1">
                                {menuItems.map((item) => {
                                  const isSelected = item.id === selectedGift?.id;
                                  return (
                                    <button
                                      key={item.id}
                                      type="button"
                                      onClick={() => {
                                        updateRestaurant({ freeGiftItemId: item.id });
                                        setGiftDropdownOpen(false);
                                      }}
                                      className={`w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-right text-xs transition ${
                                        isSelected
                                          ? "bg-amber-500/20 border border-amber-500/40 text-amber-300 font-bold"
                                          : "text-zinc-200 hover:bg-white/[0.06] border border-transparent"
                                      }`}
                                    >
                                      <span className="flex items-center gap-2 min-w-0">
                                        {item.image && (
                                          <img
                                            src={item.image}
                                            alt={item.nameAr}
                                            className="h-7 w-7 rounded-lg object-cover shrink-0 ring-1 ring-white/10"
                                          />
                                        )}
                                        <span className="truncate">{item.nameAr}</span>
                                      </span>
                                      <span className="flex items-center gap-1.5 shrink-0">
                                        <span className="text-[10px] text-zinc-400 font-mono">
                                          {item.price} ج.م
                                        </span>
                                        {isSelected && <Check className="h-3.5 w-3.5 text-amber-400" />}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </>
                        );
                      })()}
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-2.5 border-t border-white/10 pt-5 text-sm">
                <div className="mb-2">
                  <h3 className="font-bold text-white">إعدادات منظومة الحماية (Anti-Spam)</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    تحكم في قواعد الأمان لمنع الطلبات الوهمية في الصالة والدليفري
                  </p>
                </div>
                {[
                  {
                    key: "geofencingEnabled",
                    label: `التحقق من الموقع الجغرافي للصالة (Geofencing ${restaurant.geofenceRadiusMeters}m)`,
                    hint: `يرفض أي أوردر صالة لو العميل بره المطعم بأكتر من ${restaurant.geofenceRadiusMeters} متر.`,
                    proOnly: false,
                  },
                  {
                    key: "autoPrintDineIn",
                    label: "طباعة أوردرات الصالة تلقائياً بعد التحقق",
                    hint: "أوردرات الصالة المحمية تطبع فوراً، أما الدليفري مبيطبعش غير بموافقة الكاشير.",
                    proOnly: false,
                  },
                  {
                    key: "deliveryOtpRequired",
                    label: "تأكيد رقم الموبايل (OTP) لأوردرات الدليفري",
                    hint: "يبعت كود تأكيد لموبايل العميل في أول طلب دليفري أونلاين.",
                    proOnly: true,
                    comingSoonDisabled: !globalDeliveryPhoneOtp,
                  },
                  {
                    key: "wifiWhitelistEnabled",
                    label: "قصر أوردرات الصالة على واي فاي المطعم (اختياري)",
                    hint: "اختياري: لو فعلته، مش هيطلب صالة غير اللي شابك على واي فاي المكان (غير مفضل لو العملاء فاتحين باقة 4G).",
                    proOnly: true,
                    comingSoonDisabled: false,
                  },
                ].map((toggle) => {
                  const isComingSoon = Boolean(toggle.comingSoonDisabled);
                  const val = isComingSoon
                    ? false
                    : (restaurant[toggle.key as keyof typeof restaurant] as boolean);
                  const isLockedToggle = isComingSoon || (isStarterPlan && toggle.proOnly);
                  return (
                    <button
                      key={toggle.key}
                      type="button"
                      disabled={isLockedToggle}
                      onClick={() => {
                        if (isLockedToggle) return;
                        updateRestaurant({ [toggle.key]: !val });
                      }}
                      className={`w-full flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-right transition ${
                        isLockedToggle
                          ? "border-white/10 bg-white/[0.02] opacity-60 cursor-not-allowed"
                          : val
                          ? "border-sky-500/40 bg-sky-500/[0.08] shadow-[0_0_20px_rgba(14,165,233,0.12)]"
                          : "border-white/10 bg-white/[0.02]"
                      }`}
                    >
                      <div>
                        <span className="block text-xs font-bold text-zinc-100 flex items-center flex-wrap gap-2">
                          <span>{toggle.label}</span>
                          {isComingSoon ? (
                            <span className="rounded-full border border-zinc-500/35 bg-zinc-800/80 px-2 py-0.5 text-[10px] font-bold text-zinc-300">
                              قريباً — غير مفعّل حالياً (يتطلب ربط خدمة SMS/OTP)
                            </span>
                          ) : isLockedToggle ? (
                            <span className="rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                              PRO 🔒
                            </span>
                          ) : null}
                        </span>
                        <span className="block text-[10px] text-zinc-400 mt-0.5">{toggle.hint}</span>
                      </div>
                      <span
                        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-all duration-300 ${
                          val
                            ? "bg-sky-500 shadow-[0_0_16px_rgba(56,189,248,0.75)]"
                            : "bg-zinc-800 border border-white/15"
                        }`}
                      >
                        <span
                          className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-300 ${
                            val ? "-translate-x-6" : "-translate-x-1"
                          }`}
                        />
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Historical sofra_orders Reporting & UTF-8 BOM CSV / JSON Export */}
              <div className="rounded-3xl border border-white/10 bg-[#0E1117] p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-black text-white">تصدير التقارير والنسخ الاحتياطي (CSV / JSON)</h3>
                    <p className="text-[11px] text-zinc-400">
                      تصدير سجل الطلبات التاريخي من جدول <code className="text-amber-300">sofra_orders</code> (متوافق مع Excel العربي UTF-8 BOM)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isPlanFeatureEnabled(restaurant, "pdfExport", platformPlans) ? (
                      <button
                        type="button"
                        onClick={() => {
                          const rawShiftRecordsExport =
                            shift.shiftHistory && shift.shiftHistory.length > 0
                              ? shift.shiftHistory
                              : shift.lastHandover
                              ? [shift.lastHandover]
                              : [];
                          const ok = exportCorporatePdfReport({
                            restaurant,
                            periodLabel: "التقرير الشامل",
                            orders,
                            expenses: shift.expenses || [],
                            handovers: rawShiftRecordsExport,
                            cashierName: shift.cashierName,
                            openingCash: shift.openingCash,
                            inNativeApp,
                          });
                          setExportStatus(
                            ok
                              ? inNativeApp
                                ? "✓ تم فتح نافذة الطباعة وحفظ تقرير PDF الشامل"
                                : "✓ تم فتح تقرير PDF الشامل للطباعة أو الحفظ"
                              : "تعذر فتح نافذة الطباعة — اسمح بالنوافذ المنبثقة."
                          );
                          setTimeout(() => setExportStatus(null), 4000);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>{isEn ? "Export PDF Report" : "تصدير تقرير PDF"}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab("plans")}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        <span>{isEn ? "PDF Reports (PRO+)" : "تقارير PDF — ترقية إلى PRO"}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={exportLoading}
                      onClick={async () => {
                        setExportLoading(true);
                        setExportStatus(null);
                        try {
                          let exportOrders = orders;
                          if (!isDemoMode) {
                            const res = await fetch(
                              `/api/tenant-sync?slug=${encodeURIComponent(restaurant.slug)}&action=history`,
                              { cache: "no-store" }
                            );
                            if (res.ok) {
                              const d = await res.json();
                              if (Array.isArray(d?.orders) && d.orders.length > 0) {
                                exportOrders = d.orders;
                              }
                            }
                          }
                          const esc = (v: unknown) => {
                            const s = String(v ?? "").replace(/"/g, '""');
                            return /^[=+\-@]/.test(s) ? `"'${s}"` : `"${s}"`;
                          };
                          const header = ["رقم الطلب", "التاريخ", "النوع", "الحالة", "الدفع", "المجموع", "الضريبة", "الخدمة", "التوصيل", "الإجمالي", "ملاحظات"].map(esc).join(",");
                          const rows = exportOrders.map((o) =>
                            [
                              o.orderNumber,
                              new Date(o.createdAt).toLocaleString("ar-EG"),
                              o.type,
                              o.status,
                              o.paymentMethod,
                              o.subtotal,
                              o.vatAmount,
                              o.serviceAmount,
                              o.deliveryFee,
                              o.total,
                              o.generalNotes || "",
                            ].map(esc).join(",")
                          );
                          const csv = "\uFEFF" + [header, ...rows].join("\r\n");
                          const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                          const target = await downloadOrShareFile({
                            blob,
                            filename: `sofra-${restaurant.slug}-orders.csv`,
                            mimeType: "text/csv",
                          });
                          setExportStatus(
                            target === "native"
                              ? `✓ تم تجهيز ملف CSV (${exportOrders.length} طلب) للمشاركة أو الحفظ`
                              : `✓ تم تصدير ${exportOrders.length} طلب بصيغة CSV (UTF-8 BOM)`
                          );
                        } finally {
                          setExportLoading(false);
                        }
                      }}
                      className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                    >
                      تصدير الطلبات CSV (Excel)
                    </button>
                    <button
                      type="button"
                      disabled={exportLoading}
                      onClick={async () => {
                        setExportLoading(true);
                        setExportStatus(null);
                        try {
                          let exportOrders = orders;
                          if (!isDemoMode) {
                            const res = await fetch(
                              `/api/tenant-sync?slug=${encodeURIComponent(restaurant.slug)}&action=history`,
                              { cache: "no-store" }
                            );
                            if (res.ok) {
                              const d = await res.json();
                              if (Array.isArray(d?.orders) && d.orders.length > 0) {
                                exportOrders = d.orders;
                              }
                            }
                          }
                          const payload = {
                            exportedAt: new Date().toISOString(),
                            restaurant: { slug: restaurant.slug, nameAr: restaurant.nameAr, plan: restaurant.plan },
                            menuItems,
                            orders: exportOrders,
                            shiftExpenses: shift.expenses || [],
                            shiftHistory: shift.shiftHistory || [],
                          };
                          const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json;charset=utf-8;" });
                          const target = await downloadOrShareFile({
                            blob,
                            filename: `sofra-${restaurant.slug}-backup.json`,
                            mimeType: "application/json",
                          });
                          setExportStatus(
                            target === "native"
                              ? `✓ تم تجهيز النسخة الاحتياطية JSON (${exportOrders.length} طلب) للمشاركة أو الحفظ`
                              : `✓ تم تصدير النسخة الاحتياطية JSON (${exportOrders.length} طلب)`
                          );
                        } finally {
                          setExportLoading(false);
                        }
                      }}
                      className="rounded-xl border border-sky-400/40 bg-sky-500/15 px-3.5 py-2 text-xs font-black text-sky-300 hover:bg-sky-500/25 transition"
                    >
                      نسخة احتياطية كاملة JSON
                    </button>
                  </div>
                </div>
                {exportStatus && (
                  <p className="text-xs font-bold text-emerald-300">{exportStatus}</p>
                )}
              </div>

              {/* SECURITY SECTION — 3 CLEAR CARDS ONLY */}
              <div className="border-t border-white/10 pt-5 space-y-4">
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-amber-400" />
                    <span>الأمان وحساب المدير</span>
                  </h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    حماية حساب المطعم، إدارة الأجهزة المتصلة، وسياسة قفل الشاشات المشتركة.
                  </p>
                </div>

                {/* 1. حساب المدير والأمان */}
                <OwnerAccountSecurityCard
                  slug={restaurant.slug}
                  initialEmail={restaurant.ownerEmail || ""}
                  initialVerified={
                    Boolean(restaurant.ownerEmailVerified) ||
                    restaurant.authProvider === "google"
                  }
                  isDemoMode={isDemoMode}
                  onEmailUpdated={(nextEmail, verified) =>
                    updateRestaurant({
                      ownerEmail: nextEmail,
                      ownerEmailVerified: verified,
                    })
                  }
                />

                {/* 2. الأجهزة والجلسات المتصلة */}
                <div className="rounded-3xl border border-white/10 bg-[#0E1117] p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-black text-white flex items-center gap-2 flex-wrap">
                        <span>الأجهزة والجلسات المتصلة</span>
                        <span className="text-[10px] font-normal text-zinc-500" dir="ltr">
                          v{restaurant.sessionVersion || 1}
                        </span>
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        متابعة الأجهزة المتصلة بحساب المطعم وإنهاء أي جلسة عن بُعد فوراً.
                      </p>
                      <p className="text-[10px] text-emerald-300/90 mt-1">
                        بعد إنهاء الجلسة يتم إبطال رمز المتصفح أمنياً فوراً، ولا يمكن إعادة تفعيله تلقائياً بدون تسجيل دخول جديد.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {deviceSessions.some((d) => d.revoked) && (
                        <button
                          type="button"
                          onClick={async () => {
                            const ok = await revokeDeviceSession({ deleteAllRevoked: true });
                            setExportStatus(ok ? "✓ تم حذف كل الجلسات المنتهية" : "تعذر الحذف");
                            setTimeout(() => setExportStatus(null), 3000);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-300 hover:bg-white/10 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-zinc-400" />
                          <span>حذف كل الجلسات المنتهية</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await revokeDeviceSession({ revokeAll: true });
                          setExportStatus(ok ? "✓ تم تسجيل خروج جميع الأجهزة وإيقاف الجلسات فوراً" : "تعذر إنهاء الجلسات");
                          setTimeout(() => setExportStatus(null), 3500);
                        }}
                        className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 text-xs font-black text-rose-300 hover:bg-rose-500/25 transition"
                      >
                        تسجيل خروج جميع الأجهزة
                      </button>
                    </div>
                  </div>

                  {deviceSessions.length === 0 ? (
                    <p className="text-xs text-zinc-500 py-2">
                      لم يتم تسجيل أجهزة نشطة بعد — يتم تسجيل كل جهاز تلقائياً عند فتح الكاشير أو المطبخ.
                    </p>
                  ) : (
                    <div className="grid gap-2 sm:grid-cols-2 min-w-0">
                      {deviceSessions.map((dev) => (
                        <div
                          key={dev.sessionId}
                          className={`rounded-2xl border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs min-w-0 ${
                            dev.revoked
                              ? "border-rose-500/25 bg-rose-500/5 opacity-60"
                              : "border-white/10 bg-white/[0.03]"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-black text-white truncate">{dev.deviceLabel}</div>
                            <div className="text-[10px] text-zinc-400">
                              الدور: {dev.role} • آخر ظهور:{" "}
                              {new Date(dev.lastSeenAt).toLocaleString("ar-EG")}
                            </div>
                          </div>
                          {dev.revoked ? (
                            <div className="flex items-center gap-1.5 shrink-0 flex-wrap justify-end">
                              <span className="rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-black text-rose-300">
                                منتهية
                              </span>
                              <button
                                type="button"
                                onClick={() => void revokeDeviceSession({ deleteSessionId: dev.sessionId })}
                                className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10px] font-bold text-zinc-300 hover:bg-rose-500/15 hover:text-rose-300 transition"
                              >
                                حذف
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void revokeDeviceSession({ sessionId: dev.sessionId })}
                              className="rounded-lg border border-rose-500/35 bg-rose-500/10 px-2.5 py-1 text-[10px] font-black text-rose-300 hover:bg-rose-500/25 shrink-0"
                            >
                              إنهاء جلسة هذا الجهاز
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-zinc-400">
                    <span>لإدارة روابط الشاشات وأكواد PIN أو ربط محطة جديدة (/terminal)</span>
                    <button
                      type="button"
                      onClick={() => setActiveTab("staff")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-white/10 transition"
                    >
                      <Users className="h-3.5 w-3.5" />
                      <span>فتح تبويب الموظفين والشاشات</span>
                    </button>
                  </div>
                </div>

                {/* 3. قفل الشاشات والأجهزة المشتركة */}
                <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.06] via-[#0E1117] to-[#0B0D13] p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="space-y-2 max-w-2xl">
                      <h3 className="text-sm font-black text-white flex items-center gap-2">
                        <Lock className="h-4 w-4 text-amber-400" />
                        <span>قفل الشاشات والأجهزة المشتركة</span>
                      </h3>
                      <p className="text-xs text-zinc-300 leading-relaxed">
                        عند تشغيل أي شاشة (كاشير أو مطبخ أو نداء) عبر رابط PIN أو عبر <span className="font-mono text-amber-300" dir="ltr">/terminal</span>، يتم <strong className="text-white">قفل الجهاز داخل هذه الشاشة فقط</strong> لمنع الموظف من الانتقال لإعدادات الإدارة أو التقارير المالية.
                      </p>
                      <div className="grid gap-2 sm:grid-cols-2 text-[11px] pt-1">
                        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                          <p className="font-black text-amber-300">🔐 قفل كود PIN للموظف</p>
                          <p className="text-zinc-400 leading-relaxed">
                            لا يمكن الخروج من شاشة الموظف إلا بالضغط على «تسجيل الخروج»، ويُطلب كود PIN عند فتحها مجدداً.
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-black/30 p-3 space-y-1">
                          <p className="font-black text-emerald-300">⏱️ وضع المدير المؤقت</p>
                          <p className="text-zinc-400 leading-relaxed">
                            من جهاز الكاشير يمكنك الدخول مؤقتاً للوحة الإدارة برمز المدير (Manager PIN)، ثم يعود الجهاز تلقائياً لشاشة الكاشير عند انتهاء الجلسة.
                          </p>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleOwnerLogout()}
                      className="inline-flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 text-xs font-black text-rose-200 hover:bg-rose-500/25 transition shrink-0"
                    >
                      <LogOut className="h-4 w-4" />
                      <span>تسجيل خروج ومسح الجلسة المحلية</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Explicit Save Changes Footer */}
              <div className="border-t border-white/10 pt-5 flex items-center justify-between gap-3 flex-wrap">
                <p className="text-[11px] text-zinc-400">
                  كل التعديلات بتتحفظ لحظياً في المتصفح وتقدر تضغط حفظ للتأكيد
                </p>
                <button
                  type="button"
                  onClick={() => {
                    updateRestaurant({});
                    setSaveToast(true);
                    setTimeout(() => setSaveToast(false), 2500);
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-6 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                >
                  <Check className="h-4 w-4" />
                  <span>{saveToast ? "تم حفظ البيانات بنجاح ✓" : "حفظ البيانات والتغييرات"}</span>
                </button>
              </div>
            </div>
          )}

          {/* 5. DEDICATED RECEIPT DESIGNER TAB WITH LIVE 3D PREVIEW + STARTER BASIC RECEIPT */}
          {activeTab === "receipt" && (() => {
            const receiptLocked = isFeatureLocked("receipt");
            const baseReceipt = restaurant.receiptConfig || {
              paperWidth: "80mm" as const,
              headerNote: restaurant.nameAr,
              footerNote: "شكراً لزيارتكم",
              printKitchenCopy: true,
              showPricesOnCustomerCopy: true,
              showLogoOnReceipt: true,
              showQrOnReceipt: false,
              fontSize: "md" as const,
            };
            const effectiveReceipt = receiptLocked ? (previewReceipt || baseReceipt) : baseReceipt;
            const effectiveLogo = previewReceiptLogo || restaurant.logoUrl;

            const updateReceiptDesigner = (
              patch: Partial<NonNullable<RestaurantConfig["receiptConfig"]>>
            ) => {
              const merged = { ...effectiveReceipt, ...patch };
              if (receiptLocked) {
                setPreviewReceipt(merged);
                return;
              }
              updateRestaurant({ receiptConfig: merged });
            };

            return (
            <div className="space-y-6">
            <div className="grid gap-6 xl:grid-cols-12 items-start">
              <div className="xl:col-span-7 rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-5 relative">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <h2 className="text-lg font-black text-white">مصمم البون الحراري الاحترافي (PRO)</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      جرّب مقاس الورق وحجم الخط واللوجو وشوف شكل البون لايف قبل الطباعة
                    </p>
                  </div>
                  {receiptLocked && (
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-400/25 transition"
                    >
                      <Lock className="h-3 w-3" />
                      <span>معاينة حرة — الحفظ في باقة PRO</span>
                    </button>
                  )}
                </div>

                <div className="space-y-5">

                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-2">مقاس ورق الطابعة</label>
                    <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                      {[
                        { id: "80mm", label: "80mm قياسي" },
                        { id: "76mm", label: "76mm متوسط" },
                        { id: "58mm", label: "58mm بلوتوث" },
                        { id: "a4", label: "A4 فاتورة" },
                      ].map((pw) => {
                        const active = (effectiveReceipt.paperWidth || "80mm") === pw.id;
                        return (
                          <button
                            key={pw.id}
                            type="button"
                            onClick={() =>
                              updateReceiptDesigner({
                                paperWidth: pw.id as "80mm" | "76mm" | "58mm" | "a4",
                              })
                            }
                            className={`rounded-xl border py-2 px-2 transition ${
                              active
                                ? "border-amber-500 bg-amber-500/15 text-amber-400 font-black"
                                : "border-white/10 bg-zinc-950 text-zinc-300"
                            }`}
                          >
                            {pw.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 mb-2">حجم خط البون</label>
                    <div className="grid grid-cols-3 gap-1.5 text-xs font-bold">
                      {[
                        { id: "sm", label: "صغير" },
                        { id: "md", label: "متوسط" },
                        { id: "lg", label: "كبير" },
                      ].map((fs) => {
                        const active = (effectiveReceipt.fontSize || "md") === fs.id;
                        return (
                          <button
                            key={fs.id}
                            type="button"
                            onClick={() =>
                              updateReceiptDesigner({
                                fontSize: fs.id as "sm" | "md" | "lg",
                              })
                            }
                            className={`rounded-xl border py-2.5 transition ${
                              active
                                ? "border-amber-500 bg-amber-500/15 text-amber-400 font-black"
                                : "border-white/10 bg-zinc-950 text-zinc-300"
                            }`}
                          >
                            {fs.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Transparent PNG Logo Upload for Receipt */}
                <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-3.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={effectiveLogo || "/images/nile-grill-logo.jpg"}
                      alt="Receipt Logo"
                      className="h-11 w-11 rounded-xl object-contain bg-white/5 p-1 border border-white/10 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">لوجو البون (يفضل PNG مفرغ)</p>
                      <p className="text-[10px] text-zinc-400">يظهر أعلى فاتورة العميل باللون الأسود</p>
                    </div>
                  </div>
                  <label className="shrink-0 rounded-xl border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-[11px] font-bold text-amber-300 cursor-pointer hover:bg-amber-500/25 transition">
                    رفع PNG مفرغ
                    <input
                      type="file"
                      accept="image/png,image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        const compressed = await compressImageFile(f, 320, 0.82);
                        setPreviewReceiptLogo(compressed);
                        showFloatingToast("معاينة مؤقتة للشعار — الترقية إلى باقة PRO تتيح حفظه على الفواتير");
                      }}
                    />
                  </label>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 mb-1.5">رسالة أعلى البون</label>
                  <input
                    type="text"
                    value={effectiveReceipt.headerNote || ""}
                    onChange={(e) => updateReceiptDesigner({ headerNote: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 mb-1.5">رسالة أسفل البون</label>
                  <input
                    type="text"
                    value={effectiveReceipt.footerNote || ""}
                    onChange={(e) => updateReceiptDesigner({ footerNote: e.target.value })}
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm text-white"
                  />
                </div>

                <div className="space-y-2.5 pt-2">
                  {[
                    { key: "showLogoOnReceipt", label: "إظهار لوجو المطعم أعلى البون", def: true },
                    { key: "showQrOnReceipt", label: "طباعة كود QR المنيو أسفل البون", def: false },
                    { key: "printKitchenCopy", label: "طباعة نسخة مطبخ ثانية بدون أسعار تلقائياً", def: true },
                    { key: "showPricesOnCustomerCopy", label: "إظهار تفاصيل الأسعار في بون العميل", def: true },
                  ].map((sw) => {
                    const val = (effectiveReceipt[
                      sw.key as "printKitchenCopy" | "showPricesOnCustomerCopy" | "showLogoOnReceipt" | "showQrOnReceipt"
                    ] ?? sw.def) as boolean;
                    return (
                      <button
                        key={sw.key}
                        type="button"
                        onClick={() => updateReceiptDesigner({ [sw.key]: !val })}
                        className={`w-full flex items-center justify-between rounded-2xl border p-3.5 transition ${
                          val
                            ? "border-sky-500/40 bg-sky-500/[0.08]"
                            : "border-white/10 bg-white/[0.02]"
                        }`}
                      >
                        <span className="text-xs font-bold text-zinc-100">{sw.label}</span>
                        <span
                          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-all duration-300 ${
                            val
                              ? "bg-sky-500 shadow-[0_0_14px_rgba(56,189,248,0.75)]"
                              : "bg-zinc-800 border border-white/15"
                          }`}
                        >
                          <span
                            className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-300 ${
                              val ? "-translate-x-6" : "-translate-x-1"
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="border-t border-white/10 pt-4 flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-[11px] text-zinc-400">
                    {receiptLocked
                      ? "يمكنك تجربة الخيارات للمعاينة — الحفظ الفعلي وتطبيقها على الطابعة متاح في PRO"
                      : "البون المخصص متزامن مع طابعة الكاشير"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (receiptLocked) {
                        showFloatingToast("هذا التصميم للمعاينة فقط — الترقية إلى باقة PRO تتيح حفظه واعتماده");
                        return;
                      }
                      updateRestaurant({});
                      setSaveToast(true);
                      setTimeout(() => setSaveToast(false), 2500);
                    }}
                    className={`inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-black shadow-lg transition ${
                      receiptLocked
                        ? "border border-amber-400/50 bg-amber-500/20 text-amber-200 hover:bg-amber-500/30"
                        : "bg-gradient-to-r from-emerald-400 to-emerald-500 text-zinc-950 hover:brightness-110"
                    }`}
                  >
                    {receiptLocked ? <Lock className="h-3.5 w-3.5" /> : <Check className="h-4 w-4" />}
                    <span>
                      {receiptLocked
                        ? "حفظ التصميم (مقفول — باقة PRO)"
                        : saveToast
                        ? "تم اعتماد البون ✓"
                        : "حفظ واعتماد البون"}
                    </span>
                  </button>
                </div>
              </div>
              </div>

              {/* LIVE 3D THERMAL RECEIPT PREVIEW + PRINTER CONNECTION UNDERNEATH */}
              <div className="xl:col-span-5 flex flex-col items-center justify-center sticky top-24 space-y-5">
                {receiptLocked && (
                  <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/45 bg-amber-400/15 px-3.5 py-1 text-[11px] font-black text-amber-300 shadow-[0_0_20px_rgba(245,158,11,0.2)]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>معاينة البون الاحترافي المتاح في باقة PRO ✨</span>
                  </div>
                )}
                <div className="relative">
                  <div className="pointer-events-none absolute -inset-8 rounded-full bg-amber-500/15 blur-2xl" />
                  <motion.div
                    animate={{ y: [0, -5, 0] }}
                    transition={{ duration: 4, repeat: Infinity, ease: "easeInOut" }}
                    style={{
                      transform: "perspective(1000px) rotateY(6deg)",
                      width: (effectiveReceipt.paperWidth || "80mm") === "58mm" ? "240px" : "290px",
                    }}
                    className={`relative bg-white text-black rounded-2xl p-5 shadow-[0_25px_60px_rgba(0,0,0,0.85)] transition-all duration-300 ${
                      effectiveReceipt.fontSize === "lg"
                        ? "text-sm"
                        : effectiveReceipt.fontSize === "sm"
                        ? "text-[10px]"
                        : "text-xs"
                    }`}
                  >
                    <div className="text-center border-b border-dashed border-black pb-2.5 mb-2.5">
                      {(effectiveReceipt.showLogoOnReceipt ?? true) && effectiveLogo && (
                        <img
                          src={effectiveLogo}
                          alt={restaurant.nameAr}
                          className="h-11 w-11 mx-auto mb-1.5 object-contain grayscale contrast-125"
                        />
                      )}
                      <p className="font-black text-base">{restaurant.nameAr}</p>
                      <p className="text-[10px] text-zinc-600 mt-0.5">
                        {effectiveReceipt.headerNote || restaurant.nameAr}
                      </p>
                      <p className="font-black text-xl mt-1.5">أوردر #104</p>
                      <p className="font-bold text-[11px]">صالة — ترابيزة 4</p>
                    </div>

                    <div className="space-y-1.5 border-b border-dashed border-black pb-2.5 mb-2.5">
                      <div className="flex justify-between">
                        <span>1× ميكس جريل النيل</span>
                        {(effectiveReceipt.showPricesOnCustomerCopy ?? true) && (
                          <span className="font-bold">385</span>
                        )}
                      </div>
                      <div className="flex justify-between">
                        <span>2× كركديه أسواني</span>
                        {(effectiveReceipt.showPricesOnCustomerCopy ?? true) && (
                          <span className="font-bold">90</span>
                        )}
                      </div>
                    </div>

                    {(effectiveReceipt.showPricesOnCustomerCopy ?? true) && (
                      <div className="flex justify-between font-black text-sm border-b border-black pb-2 mb-2">
                        <span>الإجمالي</span>
                        <span>475 ج.م</span>
                      </div>
                    )}

                    <p className="text-center text-[10px] text-zinc-700">
                      {effectiveReceipt.footerNote || "شكراً لزيارتكم"}
                    </p>

                    {effectiveReceipt.showQrOnReceipt && (
                      <div className="mt-2.5 pt-2 border-t border-dashed border-zinc-400 flex flex-col items-center">
                        <QRCodeSVG value={`${baseUrl}/m/${restaurant.slug}?mode=delivery`} size={58} />
                        <span className="text-[9px] text-zinc-600 mt-1">امسح لطلب الدليفري أونلاين</span>
                      </div>
                    )}
                  </motion.div>
                </div>

                <div className="w-full rounded-2xl border border-white/10 bg-[#0E1117] px-4 py-3 text-[11px] text-zinc-400 flex items-center justify-between gap-2">
                  <span>💡 ربط الطابعة الحرارية (USB / بلوتوث / Wi-Fi) بيتم مباشرة من شاشة <strong className="text-white">الكاشير (POS)</strong> عبر زرار «ربط الطابعة».</span>
                  <Link
                    href={`/pos${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                    className="shrink-0 rounded-lg bg-amber-500/15 border border-amber-500/30 px-2.5 py-1 font-bold text-amber-300 hover:bg-amber-500/25"
                  >
                    فتح الكاشير
                  </Link>
                </div>
              </div>
            </div>

            {/* Dedicated Basic Starter Receipt Card + Live Preview */}
            <div className="rounded-2xl border border-emerald-500/25 bg-[#0E1117] p-6 grid gap-6 xl:grid-cols-12 items-center">
              <div className="xl:col-span-7 space-y-4">
                <div>
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-black text-emerald-300 mb-2">
                    ✓ شغال مجاناً في باقة Starter
                  </span>
                  <h3 className="text-base font-black text-white">
                    البون الحراري العادي (اللي بيطبع في الباقة المجانية)
                  </h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    بون بسيط وواضح للعميل: مقاس الورق + اسم مطعمك + رسالة أعلى البون (بدون لوجو أو QR أو فوتر مخصص أو بون مطبخ).
                  </p>
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">مقاس الورق</label>
                    <select
                      value={restaurant.receiptConfig?.paperWidth || "80mm"}
                      onChange={(e) =>
                        updateRestaurant({
                          receiptConfig: {
                            ...baseReceipt,
                            paperWidth: e.target.value as "80mm" | "76mm" | "58mm" | "a4",
                            printKitchenCopy: false,
                            showLogoOnReceipt: false,
                            showQrOnReceipt: false,
                            showPricesOnCustomerCopy: true,
                          },
                        })
                      }
                      className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="80mm">80mm قياسي</option>
                      <option value="76mm">76mm متوسط</option>
                      <option value="58mm">58mm بلوتوث</option>
                      <option value="a4">A4 فاتورة / طابعة ورق عادية</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">رسالة أعلى البون</label>
                    <input
                      type="text"
                      value={restaurant.receiptConfig?.headerNote || ""}
                      onChange={(e) =>
                        updateRestaurant({
                          receiptConfig: {
                            ...baseReceipt,
                            headerNote: e.target.value,
                            printKitchenCopy: false,
                            showLogoOnReceipt: false,
                            showQrOnReceipt: false,
                            showPricesOnCustomerCopy: true,
                          },
                        })
                      }
                      placeholder={restaurant.nameAr}
                      className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              </div>

              <div className="xl:col-span-5 flex justify-center">
                <div
                  style={{ width: (restaurant.receiptConfig?.paperWidth || "80mm") === "58mm" ? "220px" : "260px" }}
                  className="bg-white text-black rounded-xl p-4 shadow-xl text-xs"
                >
                  <div className="text-center border-b border-dashed border-black pb-2 mb-2">
                    <p className="font-black text-sm">{restaurant.nameAr}</p>
                    {restaurant.receiptConfig?.headerNote && (
                      <p className="text-[10px] text-zinc-600">{restaurant.receiptConfig.headerNote}</p>
                    )}
                    <p className="font-black text-base mt-1">أوردر #104</p>
                  </div>
                  <div className="space-y-1 border-b border-dashed border-black pb-2 mb-2">
                    <div className="flex justify-between">
                      <span>1× ميكس جريل النيل</span>
                      <span className="font-bold">385</span>
                    </div>
                    <div className="flex justify-between">
                      <span>2× كركديه أسواني</span>
                      <span className="font-bold">90</span>
                    </div>
                  </div>
                  <div className="flex justify-between font-black text-xs">
                    <span>الإجمالي</span>
                    <span>475 ج.م</span>
                  </div>
                </div>
              </div>
            </div>
            </div>
            );
          })()}

          {/* 6. STAFF ACCOUNTS, TERMINAL PAIRING & UNIFIED SCREEN LINKS (3 CLEAR CARDS) */}
          {activeTab === "staff" && (
            <div className="space-y-6">
              {/* 1. حسابات الكاشير والموظفين */}
              <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-5">
                <div>
                  <h2 className="font-black text-white text-base flex items-center gap-2">
                    <Users className="h-5 w-5 text-amber-400" />
                    <span>حسابات الكاشير والموظفين</span>
                  </h2>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    أنشئ يوزر وباسورد لكل موظف، وتقدر تعدّل الباسورد أو توقف الحساب أو تضبط صلاحياته في أي وقت
                  </p>
                </div>

                <div className="rounded-2xl border border-white/10 bg-[#13161F] p-4 space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        اسم المستخدم (Username)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={staffUsername}
                        onChange={(e) => setStaffUsername(e.target.value.replace(/\s+/g, ""))}
                        placeholder="ahmed.pos"
                        className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm font-mono text-white focus:border-amber-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                        كلمة المرور (Password)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          dir="ltr"
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          placeholder="1234"
                          className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-sm font-mono font-bold text-amber-400 focus:border-amber-500 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setStaffPassword(String(Math.floor(1000 + Math.random() * 9000)))
                          }
                          className="shrink-0 flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:border-amber-400/50 hover:text-amber-300 transition"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>توليد</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {/* Custom Dark Segmented Role Pills */}
                    <div className="flex items-center gap-1.5 rounded-xl bg-zinc-950 p-1 border border-white/10 text-xs font-bold">
                      {[
                        { id: "cashier", label: "كاشير POS", ultraOnly: false },
                        { id: "kitchen", label: "شاشة المطبخ", ultraOnly: true },
                        { id: "manager", label: "مدير", ultraOnly: false },
                      ].map((r) => {
                        const lockedRole = r.ultraOnly && restaurant.plan !== "business";
                        return (
                          <button
                            key={r.id}
                            type="button"
                            onClick={() => {
                              if (lockedRole) {
                                setActiveTab("plans");
                              } else {
                                setStaffRole(r.id as StaffRole);
                              }
                            }}
                            className={`rounded-lg px-3.5 py-1.5 transition flex items-center gap-1 ${
                              staffRole === r.id
                                ? "bg-amber-500 text-zinc-950 font-black"
                                : lockedRole
                                  ? "text-amber-300/80 hover:bg-amber-500/10"
                                  : "text-zinc-400 hover:text-white"
                            }`}
                          >
                            {lockedRole && <Lock className="h-3 w-3" />}
                            <span>{r.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!staffUsername.trim()) return;
                        addStaffAccount({
                          id: `st-${Date.now()}`,
                          name: staffUsername.trim(),
                          username: staffUsername.trim(),
                          password: staffPassword.trim() || "1234",
                          role: staffRole,
                          active: true,
                          isOnline: true,
                          permissions: {
                            canOpenCloseStore: staffRole === "manager",
                            canAcceptRejectOrders: true,
                            canRefundOrCancel: staffRole === "manager",
                            canViewZReport: staffRole !== "kitchen",
                            canEditMenuAvailability: true,
                          },
                        });
                        setStaffUsername("");
                      }}
                      className="flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 px-5 py-2.5 text-xs font-black text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition"
                    >
                      <Plus className="h-4 w-4" />
                      <span>إضافة حساب الموظف</span>
                    </button>
                  </div>
                </div>

                {/* Staff List with Live Status, Inline Password Edit & Granular Permissions */}
                <div className="space-y-3">
                  {(staffAccounts || []).map((st) => {
                    const isEditing = editingStaffId === st.id;
                    const isWorkingNow = st.active && st.isOnline !== false;
                    const perms = st.permissions || {};
                    return (
                      <div
                        key={st.id}
                        className="rounded-2xl border border-white/10 bg-[#13161F] p-4 text-xs space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-mono font-black text-sm text-white">
                                {st.username}
                              </span>
                              <span className="rounded-md bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                                {st.role === "cashier"
                                  ? "كاشير POS"
                                  : st.role === "kitchen"
                                  ? "شاشة المطبخ"
                                  : "مدير"}
                              </span>
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${
                                  isWorkingNow
                                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                                    : "bg-zinc-800 border-white/10 text-zinc-400"
                                }`}
                              >
                                <span className="relative flex h-1.5 w-1.5">
                                  {isWorkingNow && (
                                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                                  )}
                                  <span
                                    className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                                      isWorkingNow ? "bg-emerald-500" : "bg-zinc-500"
                                    }`}
                                  />
                                </span>
                                {isWorkingNow ? "شغال الآن (مباشر)" : "متوقف / أوفلاين"}
                              </span>
                            </div>
                            {isEditing ? (
                              <div className="flex items-center gap-2 pt-1">
                                <input
                                  type="text"
                                  dir="ltr"
                                  value={editPassVal}
                                  onChange={(e) => setEditPassVal(e.target.value)}
                                  placeholder="الباسورد الجديد"
                                  className="w-32 rounded-lg border border-amber-500/50 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-amber-400 focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (editPassVal.trim()) {
                                      updateStaffAccount(st.id, { password: editPassVal.trim() });
                                    }
                                    setEditingStaffId(null);
                                  }}
                                  className="flex items-center gap-1 rounded-lg bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-zinc-950"
                                >
                                  <Check className="h-3 w-3" /> حفظ
                                </button>
                              </div>
                            ) : (
                              <p className="text-[11px] text-zinc-400 font-mono" dir="ltr">
                                كلمة السر: <strong className="text-zinc-200">{st.password || "1234"}</strong>
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 flex-wrap">
                            <button
                              type="button"
                              title="حالة استلام الوردية حالياً (هل الموظف فاتح شيفت؟)"
                              onClick={() =>
                                updateStaffAccount(st.id, { isOnline: st.isOnline === false })
                              }
                              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold border transition ${
                                st.isOnline !== false
                                  ? "border-sky-500/35 bg-sky-500/15 text-sky-300"
                                  : "border-white/10 bg-white/5 text-zinc-400"
                              }`}
                            >
                              {st.isOnline !== false ? "في الوردية الآن ✓" : "خارج الوردية"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingStaffId(isEditing ? null : st.id);
                                setEditPassVal(st.password);
                              }}
                              className="flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 hover:border-amber-400/50"
                            >
                              <Edit3 className="h-3 w-3 text-amber-400" />
                              <span>تعديل الباسورد</span>
                            </button>
                            <button
                              type="button"
                              title="تفعيل أو إيقاف قدرة الحساب على تسجيل الدخول"
                              onClick={() => updateStaffAccount(st.id, { active: !st.active })}
                              className={`rounded-lg px-3 py-1.5 text-[11px] font-bold ${
                                st.active
                                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                                  : "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                              }`}
                            >
                              {st.active ? "الحساب نشط ✓" : "الحساب موقوف"}
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteStaffAccount(st.id)}
                              className="rounded-lg bg-white/5 p-2 text-zinc-400 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Role-Focused Permissions Bar */}
                        <div className="pt-2.5 border-t border-white/10 flex flex-wrap items-center gap-1.5">
                          <span className="text-[10px] font-bold text-zinc-400 ml-1">
                            {st.role === "kitchen"
                              ? "صلاحيات المطبخ:"
                              : st.role === "manager"
                              ? "صلاحيات المدير:"
                              : "صلاحيات الكاشير:"}
                          </span>
                          {[
                            { key: "canOpenCloseStore", label: "فتح/إغلاق المطعم أونلاين" },
                            { key: "canAcceptRejectOrders", label: "قبول وطباعة الأوردرات" },
                            { key: "canRefundOrCancel", label: "إلغاء/تعديل حالة الأوردر" },
                            { key: "canViewZReport", label: "عرض تقرير الوردية Z-Report" },
                            { key: "canEditMenuAvailability", label: "إخفاء/إظهار الأصناف" },
                          ]
                            .filter((perm) =>
                              st.role === "kitchen"
                                ? perm.key === "canAcceptRejectOrders" ||
                                  perm.key === "canRefundOrCancel" ||
                                  perm.key === "canEditMenuAvailability"
                                : true
                            )
                            .map((perm) => {
                              const hasPerm = Boolean(perms[perm.key as keyof typeof perms]);
                              return (
                                <button
                                  key={perm.key}
                                  type="button"
                                  onClick={() =>
                                    updateStaffAccount(st.id, {
                                      permissions: {
                                        ...perms,
                                        [perm.key]: !hasPerm,
                                      },
                                    })
                                  }
                                  className={`rounded-full px-2.5 py-1 text-[10px] font-bold border transition ${
                                    hasPerm
                                      ? "border-amber-500/45 bg-amber-500/15 text-amber-300"
                                      : "border-white/10 bg-white/[0.02] text-zinc-500 hover:text-zinc-300"
                                  }`}
                                >
                                  {hasPerm ? "✓ " : "+ "}
                                  {perm.label}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* 2. ربط أجهزة الكاشير والشاشات (/terminal) */}
              {isPlanFeatureEnabled(restaurant, "terminalPairing", platformPlans) ? (
                <TerminalPairingSection
                  slug={restaurant.slug}
                  plan={restaurant.plan}
                  isDemoMode={isDemoMode}
                  baseUrl={baseUrl}
                />
              ) : (
                <div className="rounded-2xl border border-amber-400/35 bg-[#0E1117] p-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm font-black text-white flex items-center gap-2">
                      <Lock className="h-4 w-4 text-amber-400 shrink-0" />
                      <span>{isEn ? "Terminal Pairing (/terminal) — PRO & ULTRA" : "ربط أجهزة الكاشير والشاشات (/terminal) — متاح في PRO و ULTRA"}</span>
                    </h3>
                    <p className="text-xs text-zinc-400">
                      {isEn
                        ? "Pair cashier, kitchen, and queue devices securely with a 6-digit temporary code."
                        : "اربط أجهزة الكاشير والمطبخ وشاشة الانتظار بكود مؤقت آمن من 6 أرقام."}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab("plans")}
                    className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition shrink-0"
                  >
                    {isEn ? "Upgrade Plan" : "ترقية الباقة"}
                  </button>
                </div>
              )}

              {/* 3. روابط الشاشات السريعة وأكواد PIN (بطاقة واحدة موحّدة للتشغيل والتثبيت) */}
              <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                      <KeyRound className="h-5 w-5 text-amber-400 shrink-0" />
                      <span>روابط الشاشات السريعة وأكواد PIN</span>
                    </h2>
                    <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
                      افتح الرابط على جهاز الكاشير أو المطبخ أو التلفزيون المخصص وأدخل رمز PIN — يمكنك أيضاً تثبيت كل شاشة كتطبيق مستقل (PWA) على جهاز الموظف، وسيبقى الموظف مقيداً داخل شاشته فقط حتى يسجّل الخروج.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const posPin = restaurant.screenPins?.pos || (isDemoMode ? "1122" : "غير محدد");
                      const kdsPin = restaurant.screenPins?.kds || (isDemoMode ? "3344" : "غير محدد");
                      const queuePin = restaurant.screenPins?.queue || (isDemoMode ? "5566" : "غير محدد");
                      const summary = [
                        `روابط ورموز شاشات ${restaurant.nameAr}:`,
                        `POS: ${baseUrl}${buildScreenUrl("/pos", { slug: restaurant.slug, demo: isDemoMode, access: "pin" })} | PIN: ${posPin}`,
                        `KDS: ${baseUrl}${buildScreenUrl("/kds", { slug: restaurant.slug, demo: isDemoMode, access: "pin" })} | PIN: ${kdsPin}`,
                        `Queue: ${baseUrl}${buildScreenUrl("/queue", { slug: restaurant.slug, demo: isDemoMode, access: "pin" })} | PIN: ${queuePin}`,
                      ].join("\n");
                      navigator.clipboard?.writeText(summary);
                      setCopiedLink("all-screens");
                      setTimeout(() => setCopiedLink(null), 2000);
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/20 transition"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>{copiedLink === "all-screens" ? "تم نسخ الكل ✓" : "نسخ جميع الروابط وأكواد PIN"}</span>
                  </button>
                </div>

                <div className="grid gap-4 md:grid-cols-3 min-w-0">
                  {[
                    {
                      key: "pos" as const,
                      title: "شاشة الكاشير POS",
                      path: buildScreenUrl("/pos", { slug: restaurant.slug, demo: isDemoMode, access: "pin" }),
                      icon: Monitor,
                      accent: "text-amber-400 border-t-amber-400/60",
                    },
                    {
                      key: "kds" as const,
                      title: "شاشة المطبخ KDS",
                      path: buildScreenUrl("/kds", { slug: restaurant.slug, demo: isDemoMode, access: "pin" }),
                      icon: ChefHat,
                      accent: "text-rose-400 border-t-rose-400/60",
                    },
                    {
                      key: "queue" as const,
                      title: "شاشة انتظار العملاء TV",
                      path: buildScreenUrl("/queue", { slug: restaurant.slug, demo: isDemoMode, access: "pin" }),
                      icon: Tv,
                      accent: "text-emerald-400 border-t-emerald-400/60",
                    },
                  ].map((scr) => {
                    const Icon = scr.icon;
                    const pinVal = isDemoMode
                      ? restaurant.screenPins?.[scr.key] ||
                        (scr.key === "kds" ? "3344" : scr.key === "queue" ? "5566" : "1122")
                      : restaurant.screenPins?.[scr.key] || "";
                    const fullLink = `${baseUrl}${scr.path}`;
                    const isUltraScreen = scr.key === "kds" || scr.key === "queue";
                    const isScreenLocked =
                      isUltraScreen &&
                      !isPlanFeatureEnabled(
                        restaurant,
                        scr.key === "kds" ? "kds" : "queueScreen",
                        platformPlans
                      );
                    return (
                      <div
                        key={scr.key}
                        className={`relative rounded-2xl border border-white/10 border-t-2 ${scr.accent} bg-[#13161F] p-4 space-y-3 min-w-0 overflow-hidden`}
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="font-extrabold text-sm text-white truncate">{scr.title}</span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span className="font-mono text-[10px] text-zinc-500" dir="ltr">
                              /{scr.key}
                            </span>
                            <Icon className="h-4 w-4 opacity-85" />
                          </span>
                        </div>
                        {isScreenLocked ? (
                          <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-3.5 text-center space-y-2.5">
                            <p className="text-xs font-black text-amber-300 flex items-center justify-center gap-1.5">
                              <Lock className="h-3.5 w-3.5" />
                              هذه الشاشة غير متاحة في باقتك الحالية
                            </p>
                            <p className="text-[11px] text-zinc-300 leading-relaxed">
                              شاشة {scr.key === "kds" ? "المطبخ التفاعلية KDS" : "انتظار العملاء TV"} مخصصة لمشتركي باقة{" "}
                              <strong className="text-amber-300">سُفرة ULTRA</strong>.
                            </p>
                            <button
                              type="button"
                              onClick={() => setActiveTab("plans")}
                              className="w-full rounded-xl bg-amber-400 py-2 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                            >
                              الترقية إلى باقة ULTRA وتفعيلها فوراً 🚀
                            </button>
                          </div>
                        ) : (
                          <>
                            <div>
                              <label className="block text-[11px] text-zinc-400 mb-1">كود الـ PIN</label>
                              <input
                                type="text"
                                maxLength={6}
                                placeholder="4-6 أرقام"
                                value={pinVal}
                                onChange={(e) => {
                                  const nextPin = e.target.value;
                                  if (!isDemoMode && nextPin.trim() === "202600") return;
                                  updateRestaurant({
                                    screenPins: {
                                      pos: restaurant.screenPins?.pos || (isDemoMode ? "1122" : ""),
                                      kds: restaurant.screenPins?.kds || (isDemoMode ? "3344" : ""),
                                      queue: restaurant.screenPins?.queue || (isDemoMode ? "5566" : ""),
                                      [scr.key]: nextPin,
                                    },
                                  });
                                }}
                                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-base font-black text-amber-400 tracking-widest text-center focus:border-amber-500 focus:outline-none"
                              />
                            </div>

                            <div className="rounded-xl border border-white/10 bg-zinc-950/90 px-2.5 py-2 flex items-center gap-2 min-w-0">
                              <span className="font-mono text-[10px] text-zinc-400 min-w-0 flex-1 truncate" dir="ltr">
                                {fullLink}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(fullLink);
                                  setCopiedLink(scr.key);
                                  setTimeout(() => setCopiedLink(null), 1500);
                                }}
                                className="flex items-center justify-center gap-1 rounded-xl bg-amber-500 py-2 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>{copiedLink === scr.key ? "تم النسخ ✓" : "نسخ الرابط"}</span>
                              </button>
                              <Link
                                href={scr.path}
                                target={inNativeApp ? undefined : "_blank"}
                                className="flex items-center justify-center gap-1 rounded-xl border border-white/10 bg-white/5 py-2 text-[11px] font-bold text-zinc-200 hover:bg-white/10 transition"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                <span>فتح</span>
                              </Link>
                            </div>

                            <p className="text-[10px] text-zinc-400 leading-relaxed pt-1 border-t border-white/10">
                              لتثبيتها كتطبيق مستقل: افتح الرابط على جهاز الموظف فقط واضغط «تثبيت التطبيق» — لا تثبت شاشات الموظفين على جهاز المدير.
                            </p>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 6. DYNAMIC QR CENTER & TABLE MANAGEMENT */}
          {activeTab === "qr" && (
            <div className="space-y-6">
              <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-4 no-print">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h2 className="text-lg font-black text-white">مركز توليد وطباعة أكواد الـ QR</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      السيستم بيولّد كود QR فوري لكل ترابيزة — أي عميل يمسحه بيفتح منيو مطعمك برقم الترابيزة تلقائياً
                    </p>
                  </div>
                  <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-[11px] font-black text-amber-300">
                    {tableCount + 1} كود نشط (1 عام + {tableCount} ترابيزة)
                  </span>
                </div>

                {/* Add / Remove Tables Controls with Tier Limits (Starter: 3, PRO: 12, ULTRA: Unlimited) */}
                {(() => {
                  const maxTables =
                    restaurant.plan === "business" ? 100 : restaurant.plan === "growth" ? 12 : 3;
                  const atTableLimit = tableCount >= maxTables;
                  return (
                    <div className="space-y-3 pt-3 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          disabled={atTableLimit}
                          onClick={() => updateRestaurant({ tableCount: Math.min(maxTables, tableCount + 1) })}
                          className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black transition ${
                            atTableLimit
                              ? "bg-zinc-800 text-zinc-400 border border-white/10 cursor-not-allowed"
                              : "bg-emerald-500 text-zinc-950 hover:brightness-110"
                          }`}
                        >
                          {atTableLimit ? <Lock className="h-3.5 w-3.5 text-amber-300" /> : <Plus className="h-4 w-4" />}
                          <span>
                            {atTableLimit
                              ? `وصلت للحد الأقصى (${maxTables} ترابيزات)`
                              : `إضافة ترابيزة رقم ${tableCount + 1}`}
                          </span>
                        </button>

                        {tableCount > 1 && (
                          <button
                            type="button"
                            onClick={() => updateRestaurant({ tableCount: tableCount - 1 })}
                            className="flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/20 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>حذف آخر ترابيزة ({tableCount})</span>
                          </button>
                        )}

                        <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-zinc-300">
                          الحد المسموح لباقتك:{" "}
                          <strong className="text-amber-300">
                            {restaurant.plan === "business" ? "لا محدود ∞" : `${maxTables} ترابيزات`}
                          </strong>
                        </span>
                      </div>

                      {/* Multi-Branch Management (ULTRA Feature, Previewable in Starter/PRO) */}
                      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div>
                            <h3 className="text-xs font-black text-white flex items-center gap-1.5">
                              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                              إدارة الفروع المتعددة (أسوان / القاهرة / الإسكندرية)
                            </h3>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              أضف فروع مطعمك وتنقل بينها لمتابعة منيو وترابيزات كل فرع.
                            </p>
                          </div>
                          {restaurant.plan !== "business" && (
                            <button
                              type="button"
                              onClick={() => setActiveTab("plans")}
                              className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300"
                            >
                              <Lock className="h-3 w-3" /> متاح في ULTRA
                            </button>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {linkedBranches.map((br) => {
                            const isCurrent = (br.slug || restaurant.slug) === restaurant.slug;
                            return (
                              <button
                                key={br.id}
                                type="button"
                                onClick={() => handleSwitchBranch(br.slug || restaurant.slug)}
                                className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                  isCurrent
                                    ? "border-emerald-400/50 bg-emerald-500/15 text-emerald-300"
                                    : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                                }`}
                              >
                                {br.nameAr} ({br.city})
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            onClick={() => {
                              if (restaurant.plan !== "business") {
                                showFloatingToast("إضافة فروع مستقلة متاح في باقة ULTRA 🔒");
                                setActiveTab("plans");
                                return;
                              }
                              setBranchModalOpen(true);
                            }}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-black transition ${
                              restaurant.plan !== "business"
                                ? "border-white/10 bg-zinc-900 text-zinc-500 opacity-75 hover:opacity-100"
                                : "border-amber-400/40 bg-amber-400/15 text-amber-300 hover:bg-amber-400/25"
                            }`}
                          >
                            {restaurant.plan !== "business" ? "+ إضافة فرع جديد (ULTRA 🔒)" : "+ إضافة فرع جديد مستقل"}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={restaurant.plan === "business" ? 100 : restaurant.plan === "growth" ? 12 : 3}
                      value={customTableNum}
                      onChange={(e) => setCustomTableNum(e.target.value)}
                      placeholder="عدد الترابيزات"
                      className="w-32 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const cap = restaurant.plan === "business" ? 100 : restaurant.plan === "growth" ? 12 : 3;
                        const n = Number(customTableNum);
                        if (n >= 1) {
                          updateRestaurant({ tableCount: Math.min(cap, n) });
                          setCustomTableNum("");
                        }
                      }}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/10"
                    >
                      تطبيق
                    </button>
                  </div>
              </div>

              {/* Optional Hourly Rooms (Cafes / Workspaces / PlayStation) — PRO & ULTRA only */}
              <div className="rounded-2xl border border-emerald-500/25 bg-[#0C1412] p-5 space-y-4 no-print">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm sm:text-base font-black text-white flex items-center gap-2">
                      <Clock className="h-4 w-4 text-emerald-400" />
                      {isEn
                        ? "Hourly Rooms (Cafes / Workspaces / PlayStation)"
                        : "الغرف بالساعة (اختياري — كافيهات / مساحات عمل / بلايستيشن)"}
                    </h3>
                    <p className="text-[11px] text-zinc-400 mt-0.5">
                      {isEn
                        ? "Add rooms with an hourly rate to show the dedicated Hourly Rooms tab inside POS."
                        : "أضف غرفاً بتسعيرة ساعة (مثل 100 ج.م/ساعة) لتظهر في تبويب «الغرف بالساعة» داخل الكاشير بمؤقت حي ويُضاف بند «أجرة الغرفة» تلقائياً عند التحصيل."}
                    </p>
                  </div>
                  {isPlanFeatureEnabled(restaurant, "hourlyRooms", platformPlans) ? (
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-black text-emerald-300">
                      {(restaurant.hourlyRooms || []).length} {isEn ? "rooms" : "غرف مضافة"}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-400/25 transition"
                    >
                      <Lock className="h-3 w-3" />
                      <span>{isEn ? "Upgrade to PRO / ULTRA" : "متاح في باقة PRO و ULTRA — ترقية"}</span>
                    </button>
                  )}
                </div>

                {!isPlanFeatureEnabled(restaurant, "hourlyRooms", platformPlans) ? (
                  <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <p className="text-amber-100 font-bold">
                      {isEn
                        ? "Hourly Rooms live timers are unlocked on Sofra PRO & ULTRA plans."
                        : "ميزة الغرف بالساعة والمؤقت الحي مفعّلة في باقتي سُفرة PRO و ULTRA فقط."}
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="rounded-xl bg-amber-400 px-3.5 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      {isEn ? "View Plans" : "عرض الباقات"}
                    </button>
                  </div>
                ) : (
                <>
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex-1 min-w-[160px]">
                    <label className="block text-[11px] text-zinc-400 font-bold mb-1">اسم الغرفة</label>
                    <input
                      type="text"
                      value={newRoomName}
                      onChange={(e) => setNewRoomName(e.target.value)}
                      placeholder="مثال: غرفة VIP 1 أو PlayStation 2"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <div className="w-36">
                    <label className="block text-[11px] text-zinc-400 font-bold mb-1">سعر الساعة (ج.م)</label>
                    <input
                      type="number"
                      min={1}
                      value={newRoomRate}
                      onChange={(e) => setNewRoomRate(e.target.value)}
                      dir="ltr"
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-bold text-amber-300 tabular-nums focus:border-emerald-400 focus:outline-none"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const name = newRoomName.trim();
                      const rate = Math.max(1, Math.round(Number(newRoomRate) || 100));
                      if (!name) return;
                      const nextRooms = [
                        ...(restaurant.hourlyRooms || []),
                        {
                          id: `room-${Date.now().toString(36)}`,
                          nameAr: name,
                          hourlyRate: rate,
                          active: true,
                        },
                      ];
                      updateRestaurant({ hourlyRooms: nextRooms });
                      setNewRoomName("");
                      setNewRoomRate("100");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    <Plus className="h-4 w-4" />
                    <span>إضافة غرفة</span>
                  </button>
                </div>

                {(restaurant.hourlyRooms || []).length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {(restaurant.hourlyRooms || []).map((room) => (
                      <div
                        key={room.id}
                        className="rounded-xl border border-white/10 bg-[#0B0D12] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-black text-white truncate">{room.nameAr}</p>
                          <p className="text-[11px] font-bold text-amber-300 tabular-nums">
                            {room.hourlyRate} ج.م / ساعة
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateRestaurant({
                              hourlyRooms: (restaurant.hourlyRooms || []).filter((r) => r.id !== room.id),
                            })
                          }
                          className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 transition"
                          title="حذف الغرفة"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                </>
                )}
              </div>

              <QrStudioSection restaurant={restaurant} baseUrl={baseUrl} tableCount={tableCount} />
            </div>
          )}

          {/* 8. DEDICATED LUXURY 3D PROMO CODES & GEMINI AD STUDIO */}
          {activeTab === "promos" && (
            <div className="space-y-6">
              {/* Top Glassmorphic Studio Header & Creator */}
              <div className="rounded-3xl border border-amber-500/25 border-t-amber-300/40 bg-gradient-to-br from-amber-500/[0.08] via-[#0E1117] to-[#08090C] p-6 space-y-5 shadow-[0_24px_60px_rgba(0,0,0,0.65)]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <Sparkles className="h-5 w-5 text-amber-400" />
                      استوديو كوبونات الخصم الفاخرة وإعلانات Gemini
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      صمم كوبونات خصم 3D بأسلوب موقعك وأطباقك الحقيقية، وحدد الخط والمكان والألوان بدقة لـ Gemini.
                    </p>
                  </div>
                  {isFeatureLocked("promos") ? (
                    <button
                      type="button"
                      onClick={() => setActiveTab("plans")}
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-400/15 px-3 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-400/25 transition"
                    >
                      <Lock className="h-3 w-3" />
                      <span>الكوبونات وإعلانات AI مقفولة — باقة PRO</span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-bold text-emerald-300">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                      </span>
                      متزامن لحظياً مع السلة
                    </span>
                  )}
                </div>

                {/* Add Coupon Inputs */}
                <div className={`grid gap-2.5 sm:grid-cols-12 ${isFeatureLocked("promos") ? "opacity-55 pointer-events-none select-none" : ""}`}>
                  <input
                    type="text"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                    placeholder="كود الخصم (مثلاً: VIP20)"
                    className="sm:col-span-3 rounded-xl border border-white/15 bg-zinc-950/90 px-3.5 py-2.5 text-xs font-mono font-bold text-amber-300 focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="number"
                    value={promoDiscountInput}
                    onChange={(e) => setPromoDiscountInput(e.target.value)}
                    placeholder="نسبة %"
                    className="sm:col-span-2 rounded-xl border border-white/15 bg-zinc-950/90 px-3.5 py-2.5 text-xs font-bold text-white focus:border-amber-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    value={promoDescInput}
                    onChange={(e) => setPromoDescInput(e.target.value)}
                    placeholder="وصف/شرح الكوبون (مثلاً: خصم 20% على المشويات والطلبات المباشرة)"
                    className="sm:col-span-5 rounded-xl border border-white/15 bg-zinc-950/90 px-3.5 py-2.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!promoCodeInput.trim()) return;
                      const code = promoCodeInput.trim();
                      const discount = Number(promoDiscountInput) || 20;
                      const desc = promoDescInput.trim() || `خصم ${discount}% على طلباتك المباشرة`;
                      updateRestaurant({
                        promoCodes: [
                          ...restaurant.promoCodes,
                          {
                            code,
                            discountPercent: discount,
                            description: desc,
                            active: true,
                          },
                        ],
                      });
                      const seedIdx = Math.floor(Math.random() * 6);
                      setActivePromoPrompt({
                        code,
                        styleIdx: seedIdx,
                        prompt: buildGeminiPromoPrompt(code, discount, desc, seedIdx),
                      });
                      setPromoCodeInput("");
                      setPromoDescInput("");
                    }}
                    className="sm:col-span-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                  >
                    + إنشاء كوبون
                  </button>
                </div>

                {/* Bespoke Gemini Design Controls: Font, Placement, Brand Lighting */}
                <div className="grid gap-3 sm:grid-cols-3 pt-2 border-t border-white/10 text-xs">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">
                      نوع الخط في التصميم (Font)
                    </label>
                    <select
                      value={promoFontStyle}
                      onChange={(e) => setPromoFontStyle(e.target.value as typeof promoFontStyle)}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="modern-bold">عربي حديث جريء (Modern Bold)</option>
                      <option value="luxury-calligraphy">كلاسيك / ثلث فاخر (Luxury)</option>
                      <option value="geometric">هندسي نظيف (Geometric)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">
                      مكان الكود والخصم في الصورة (Placement)
                    </label>
                    <select
                      value={promoPlacement}
                      onChange={(e) => setPromoPlacement(e.target.value as typeof promoPlacement)}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="center-3d">في المنتصف بشارة 3D زجاجية</option>
                      <option value="top-right">في الأعلى يمين مع اللوجو</option>
                      <option value="bottom-glass">في الشريط الزجاجي السفلي</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-400 mb-1.5">
                      الألوان والإضاءة (Theme & Lighting)
                    </label>
                    <select
                      value={promoLighting}
                      onChange={(e) => setPromoLighting(e.target.value as typeof promoLighting)}
                      className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="match-brand">مطابقة ألوان وهوية موقعك تلقائياً ✓</option>
                      <option value="golden-dramatic">إضاءة ذهبية درامية فخمة</option>
                      <option value="neon-studio">استوديو نيون عصري</option>
                      <option value="daylight-clean">إضاءة نهارية نظيفة</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Luxury 3D VIP Ticket Cards */}
              <div className="grid gap-4 sm:grid-cols-2">
                {restaurant.promoCodes.map((p, idx) => (
                  <div
                    key={p.code}
                    className="group relative overflow-hidden rounded-3xl border border-amber-400/35 border-t-amber-200/50 bg-gradient-to-br from-white/[0.08] via-[#11141D] to-[#08090C] p-5 shadow-[0_20px_50px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.2)] transition-all duration-300 hover:-translate-y-1 hover:border-amber-400/70"
                  >
                    {/* Ticket side notches */}
                    <span className="absolute top-1/2 -right-3 h-6 w-6 -translate-y-1/2 rounded-full bg-[#07080B] border border-white/10" />
                    <span className="absolute top-1/2 -left-3 h-6 w-6 -translate-y-1/2 rounded-full bg-[#07080B] border border-white/10" />

                    <div className="flex items-start justify-between gap-3 px-2">
                      <div className="flex items-center gap-3">
                        {restaurant.logoUrl && (
                          <img
                            src={restaurant.logoUrl}
                            alt={restaurant.nameAr}
                            className="h-11 w-11 rounded-xl object-cover ring-1 ring-amber-400/40"
                          />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-black text-lg tracking-wider text-amber-400">
                              {p.code}
                            </span>
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-black text-emerald-300">
                              خصم {p.discountPercent}%
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-400 mt-1 leading-relaxed">
                            {p.description || `خصم ${p.discountPercent}% على الطلبات المباشرة`}
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          updateRestaurant({
                            promoCodes: restaurant.promoCodes.filter((x) => x.code !== p.code),
                          })
                        }
                        className="text-zinc-500 hover:text-rose-400 p-1.5 rounded-lg hover:bg-white/5"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="mt-4 pt-3 border-t border-dashed border-white/15 flex items-center justify-between px-2">
                      <span className="text-[10px] text-zinc-500">
                        أطباق مقترحة بالبرومبت من منيو {restaurant.nameAr}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const nextIdx = (idx + Math.floor(Math.random() * 5) + 1) % 6;
                          setActivePromoPrompt({
                            code: p.code,
                            styleIdx: nextIdx,
                            prompt: buildGeminiPromoPrompt(p.code, p.discountPercent, p.description, nextIdx),
                          });
                          setCopiedPromoPrompt(false);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3.5 py-1.5 text-[11px] font-black text-zinc-950 shadow hover:brightness-110 transition"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        توليد برومبت Gemini
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {activePromoPrompt && (
                <div className="rounded-3xl border border-amber-500/40 bg-gradient-to-br from-amber-500/10 via-zinc-900 to-zinc-950 p-5 space-y-3 text-xs shadow-2xl">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-extrabold text-amber-300 flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4" />
                      برومبت Gemini المخصص لهوية مطعمك وكود ({activePromoPrompt.code})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          const promoObj = restaurant.promoCodes.find((x) => x.code === activePromoPrompt.code);
                          const nextIdx = (activePromoPrompt.styleIdx + 1) % 6;
                          setActivePromoPrompt({
                            code: activePromoPrompt.code,
                            styleIdx: nextIdx,
                            prompt: buildGeminiPromoPrompt(
                              activePromoPrompt.code,
                              promoObj?.discountPercent || 20,
                              promoObj?.description,
                              nextIdx
                            ),
                          });
                          setCopiedPromoPrompt(false);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 font-bold text-white hover:bg-white/10"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        صياغة وتصميم مختلف
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(activePromoPrompt.prompt);
                          setCopiedPromoPrompt(true);
                          setTimeout(() => setCopiedPromoPrompt(false), 2500);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-amber-500 px-3.5 py-1.5 font-black text-zinc-950"
                      >
                        {copiedPromoPrompt ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedPromoPrompt ? "تم النسخ ✓" : "نسخ البرومبت"}
                      </button>
                    </div>
                  </div>
                  <pre
                    dir="ltr"
                    className="whitespace-pre-wrap rounded-2xl border border-white/10 bg-black/70 p-4 font-mono text-[11px] text-zinc-200 leading-relaxed"
                  >
                    {activePromoPrompt.prompt}
                  </pre>
                  <p className="text-[11px] text-emerald-300 font-semibold">
                    💡 طريقة الاستخدام: انسخ البرومبت وافتح Gemini، وارفع معاه <strong>صورة لوجو مطعمك</strong> واكتبله اسم المكان — Gemini هيطلعلك تصميم مخصص بأكلاتك وهوية موقعك تنزله فوراً!
                  </p>
                </div>
              )}
            </div>
          )}

          {/* 9. DEDICATED DELIVERY ZONES & PER-KM PRICING TAB */}
          {activeTab === "delivery" && (
            <div className="rounded-3xl border border-white/10 border-t-white/20 bg-[#0E1117] p-6 space-y-6">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                    <Bike className="h-5 w-5 text-sky-400" />
                    مناطق التوصيل وأسعارها
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    تحكم كامل في أحياء التوصيل وسعر الكيلومتر التقريبي، أو ألغِ رسوم المناطق بالكامل بضغطة واحدة.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    updateRestaurant({ deliveryZonesEnabled: restaurant.deliveryZonesEnabled === false })
                  }
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    restaurant.deliveryZonesEnabled !== false
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                      : "bg-zinc-800 text-zinc-400 border border-white/10"
                  }`}
                >
                  {restaurant.deliveryZonesEnabled !== false
                    ? "مفعل في الدليفري ✓"
                    : "ملغي (بدون رسوم مناطق)"}
                </button>
              </div>

              {/* Per-KM Estimated Delivery Pricing + GPS Distance Toggle (PRO Feature) */}
              <div className="rounded-2xl border border-sky-500/25 bg-sky-500/[0.04] p-4 text-xs space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-sky-300">
                      📍 التسعير التلقائي بالمسافة (GPS) في السلة
                    </span>
                    {isFeatureLocked("delivery") && (
                      <button
                        type="button"
                        onClick={() => setActiveTab("plans")}
                        className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black text-amber-300"
                      >
                        <Lock className="h-3 w-3" />
                        مقفول — باقة PRO
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={isFeatureLocked("delivery")}
                    onClick={() =>
                      updateRestaurant({
                        deliveryDistanceEnabled: restaurant.deliveryDistanceEnabled === false,
                      })
                    }
                    className={`rounded-full px-3 py-1 text-[11px] font-bold transition ${
                      isFeatureLocked("delivery")
                        ? "bg-zinc-800 text-zinc-500 border border-white/10 cursor-not-allowed"
                        : restaurant.deliveryDistanceEnabled !== false
                        ? "bg-sky-500/20 text-sky-300 border border-sky-500/40"
                        : "bg-zinc-800 text-zinc-400 border border-white/10"
                    }`}
                  >
                    {restaurant.deliveryDistanceEnabled !== false && !isFeatureLocked("delivery")
                      ? "مفعل في سلة العميل ✓"
                      : "معطل في السلة"}
                  </button>
                </div>

                <div className={`flex flex-wrap items-center justify-between gap-3 ${isFeatureLocked("delivery") ? "opacity-55 pointer-events-none select-none" : ""}`}>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                      سعر الكيلومتر الواحد (ج.م / كم) — يُضرب في المسافة
                    </label>
                    <NumericInput
                      min={0}
                      step="0.5"
                      fallback={0}
                      value={restaurant.deliveryPricePerKm ?? 3}
                      onCommit={(num) => updateRestaurant({ deliveryPricePerKm: num })}
                      className="w-36 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-amber-400 font-black"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateRestaurant({
                        addDeliveryFeeToInvoice: !restaurant.addDeliveryFeeToInvoice,
                      })
                    }
                    className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold transition ${
                      restaurant.addDeliveryFeeToInvoice
                        ? "border-amber-500/50 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-zinc-950 text-zinc-400 hover:text-white"
                    }`}
                  >
                    {restaurant.addDeliveryFeeToInvoice
                      ? "✓ إضافة رسوم التوصيل على فاتورة الكاشير"
                      : "التوصيل تقديري للعميل فقط (لا يُضاف للفاتورة)"}
                  </button>
                </div>
                <p className="text-[11px] text-zinc-400">
                  إضافة الأحياء يدوياً بالأسفل متاحة لجميع الباقات؛ أما حساب المسافة وسعر الكيلو تلقائياً عبر الـ GPS في سلة العميل متاح في باقة PRO.
                </p>
              </div>

              {/* Add Delivery Zone (Optional Fee) */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-white">الأحياء والمناطق (بأسعار اختيارية)</h3>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={zoneName}
                    onChange={(e) => setZoneName(e.target.value)}
                    placeholder="اسم المنطقة (مثلاً: المسلة)"
                    className="w-full sm:flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-xs text-white"
                  />
                  <input
                    type="number"
                    min={0}
                    value={zoneFee}
                    onChange={(e) => setZoneFee(e.target.value)}
                    placeholder="السعر (اختياري)"
                    className="w-full sm:w-28 rounded-xl border border-white/10 bg-zinc-950 px-3.5 py-2.5 text-xs text-amber-400 font-bold"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!zoneName.trim()) return;
                      updateRestaurant({
                        deliveryZones: [
                          ...restaurant.deliveryZones,
                          {
                            id: `z-${Date.now()}`,
                            nameAr: zoneName.trim(),
                            nameEn: zoneName.trim(),
                            fee: Number(zoneFee) || 0,
                          },
                        ],
                      });
                      setZoneName("");
                    }}
                    className="w-full sm:w-auto rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    + إضافة منطقة
                  </button>
                </div>

                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {restaurant.deliveryZones.map((z) => (
                    <div
                      key={z.id}
                      className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-xs"
                    >
                      <span className="font-bold text-white">{z.nameAr}</span>
                      <div className="flex items-center gap-2">
                        {z.fee > 0 && (
                          <span className="rounded-lg bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-amber-300 font-black">
                            {z.fee} ج.م
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            updateRestaurant({
                              deliveryZones: restaurant.deliveryZones.filter((x) => x.id !== z.id),
                            })
                          }
                          className="text-zinc-500 hover:text-rose-400 p-1"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11px] text-zinc-400 pt-2">
                  💡 المناطق اليدوية اختيارية تماماً لأصحاب المطاعم الراغبين في رسوم ثابتة لكل حي؛ عند تفعيل التسعير التلقائي بالمسافة/الخريطة يُخفى اختيار المنطقة تلقائياً من صفحة العميل ويُملأ العنوان من دبوس الخريطة مباشرة.
                </p>
              </div>
            </div>
          )}

          {/* 10. PLANS & SUBSCRIPTION */}
          {activeTab === "plans" && (
            <div className="space-y-6">
              {/* Current Subscription Hero Card */}
              <div className="rounded-[26px] border border-amber-400/35 border-t-amber-200/40 bg-gradient-to-br from-amber-500/15 via-[#10131C] to-emerald-500/10 backdrop-blur-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_20px_60px_rgba(245,158,11,0.14)]">
                <div className="flex items-start gap-3.5">
                  <div className="h-12 w-12 rounded-2xl bg-amber-400/20 border border-amber-400/40 flex items-center justify-center shrink-0">
                    <Crown className="h-6 w-6 text-amber-300" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-amber-300">اشتراكك الحالي في سُفرة</p>
                    <h2 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                      باقة سُفرة {PLAN_DISPLAY[restaurant.plan || "free"]}
                    </h2>
                    <p className="text-xs text-zinc-300 mt-1">
                      {restaurant.plan !== "free" && hydrated && restaurant.subscriptionEndsAt
                        ? `متبقي على التجديد: ${Math.max(0, Math.ceil((restaurant.subscriptionEndsAt - Date.now()) / 86400000))} يوم`
                        : "الاشتراك مفعل مجاناً بدون مدة انتهاء"}
                    </p>
                  </div>
                </div>
                <span className="self-start sm:self-center rounded-full border border-emerald-400/40 bg-emerald-500/15 px-4 py-2 text-xs font-black text-emerald-300">
                  ● نشط حالياً
                </span>
              </div>

              {/* Current Plan Quotas, Usage Bars & Feature Locks */}
              {(() => {
                const { rule: effRule, grandfathered, isDemo: isDemoPlan } = resolveEffectivePlanRule(
                  restaurant,
                  platformPlans
                );
                const itemsUsed = menuItems.length;
                const tablesUsed = restaurant.tableCount || 0;
                const aiImagesUsed = restaurant.usage?.aiImagesUsed || 0;
                const aiChatUsed = restaurant.usage?.aiChatUsed || 0;
                const bars = [
                  { label: "الأصناف", used: itemsUsed, max: effRule.maxItems },
                  { label: "الترابيزات", used: tablesUsed, max: effRule.maxTables },
                  { label: "صور AI / شهر", used: aiImagesUsed, max: effRule.aiImagesQuota },
                  { label: "رسائل AI / شهر", used: aiChatUsed, max: effRule.aiChatQuota },
                ];
                return (
                  <div className="rounded-2xl border border-white/10 bg-[#0E1117] p-4 sm:p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-black text-white">
                        حدود باقتك الحالية واستهلاكك ({effRule.label})
                      </h3>
                      <div className="flex items-center gap-2 text-[11px]">
                        {isDemoPlan && (
                          <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 font-black text-amber-300">
                            وضع الديمو (مفتوح للتجربة)
                          </span>
                        )}
                        {grandfathered && (
                          <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-black text-emerald-300">
                            ✓ محمي بحدود اشتراكك السابق
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3">
                      {bars.map((b) => {
                        const unlimited = b.max === -1;
                        const pct = unlimited || b.max <= 0 ? 0 : Math.min(100, Math.round((b.used / b.max) * 100));
                        return (
                          <div key={b.label} className="min-w-0 rounded-xl border border-white/10 bg-black/30 p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-1 text-[11px]">
                              <span className="text-zinc-400 font-bold truncate">{b.label}</span>
                              <span className="font-black text-white tabular-nums shrink-0">
                                {b.used} / {unlimited ? "∞" : b.max}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${pct >= 90 ? "bg-rose-500" : pct >= 70 ? "bg-amber-400" : "bg-emerald-400"}`}
                                style={{ width: unlimited ? "15%" : `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {(() => {
                      const catalogWithState = PLAN_FEATURE_CATALOG.map((feat) => ({
                        ...feat,
                        enabled: isPlanFeatureEnabled(restaurant, feat.key, platformPlans),
                      }));
                      const enabledCount = catalogWithState.filter((f) => f.enabled).length;
                      const topHighlights = [
                        ...catalogWithState.filter((f) => f.enabled),
                        ...catalogWithState.filter((f) => !f.enabled),
                      ].slice(0, 4);

                      return (
                        <div className="space-y-3 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {topHighlights.map((feat) => (
                              <div
                                key={feat.key}
                                className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                                  feat.enabled
                                    ? "border-emerald-500/25 bg-emerald-500/[0.08] text-emerald-100"
                                    : "border-white/10 bg-white/[0.02] text-zinc-400"
                                }`}
                              >
                                <span className="flex items-center gap-2 min-w-0">
                                  <span className={feat.enabled ? "text-emerald-400 shrink-0" : "text-zinc-500 shrink-0"}>
                                    {feat.enabled ? "✓" : "🔒"}
                                  </span>
                                  <span className="truncate">{feat.labelAr}</span>
                                </span>
                                <span
                                  className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-black ${
                                    feat.enabled
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-amber-500/15 text-amber-300"
                                  }`}
                                >
                                  {feat.enabled ? "مفعّل" : "باقة أعلى"}
                                </span>
                              </div>
                            ))}
                          </div>

                          <details className="group rounded-2xl border border-white/10 bg-black/25 overflow-hidden">
                            <summary className="flex items-center justify-between gap-2 cursor-pointer list-none px-3.5 py-2.5 text-xs font-black text-zinc-200 hover:bg-white/[0.03] transition select-none [&::-webkit-details-marker]:hidden">
                              <span className="flex items-center gap-2">
                                <ChevronDown className="h-4 w-4 text-amber-400 shrink-0 transition-transform duration-200 group-open:rotate-180" />
                                <span>عرض كافة تفاصيل ومميزات باقتك</span>
                              </span>
                              <span className="rounded-full border border-white/15 bg-white/5 px-2.5 py-0.5 text-[10px] font-black text-zinc-300 tabular-nums shrink-0">
                                {enabledCount} / {catalogWithState.length}
                              </span>
                            </summary>
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-3.5 pt-2.5 border-t border-white/10">
                              {catalogWithState.map((feat) => (
                                <div
                                  key={feat.key}
                                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] font-bold ${
                                    feat.enabled
                                      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-200"
                                      : "border-white/10 bg-white/[0.02] text-zinc-500"
                                  }`}
                                >
                                  <span className="flex items-center gap-2 min-w-0">
                                    <span className="shrink-0">{feat.enabled ? "✓" : "🔒"}</span>
                                    <span className="truncate">{feat.labelAr}</span>
                                  </span>
                                  {!feat.enabled && (
                                    <span className="shrink-0 text-[10px] text-amber-400 font-black">
                                      باقة أعلى
                                    </span>
                                  )}
                                </div>
                              ))}
                            </div>
                          </details>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* All 3 Plans Grid */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                {[
                  {
                    id: "free" as PlanTier,
                    name: platformPlans.free.label || "Sofra Starter",
                    price: platformPlans.free.monthlyPrice > 0 ? `${platformPlans.free.monthlyPrice.toLocaleString("en-US")} ج.م` : "مجانية",
                    period: platformPlans.free.subtitle || "ابدأ فوراً بدون تكلفة",
                    highlight: false,
                    features: platformPlans.free.features?.length
                      ? platformPlans.free.features
                      : DEFAULT_PLATFORM_PLANS.free.features || [],
                  },
                  {
                    id: "growth" as PlanTier,
                    name: platformPlans.growth.label || "Sofra PRO",
                    price: `${platformPlans.growth.monthlyPrice.toLocaleString("en-US")} ج.م`,
                    period: `شهرياً — ${platformPlans.growth.subtitle || "الأكثر طلباً"}`,
                    highlight: true,
                    features: platformPlans.growth.features?.length
                      ? platformPlans.growth.features
                      : DEFAULT_PLATFORM_PLANS.growth.features || [],
                  },
                  {
                    id: "business" as PlanTier,
                    name: platformPlans.business.label || "Sofra ULTRA",
                    price: `${platformPlans.business.monthlyPrice.toLocaleString("en-US")} ج.م`,
                    period: `شهرياً — ${platformPlans.business.subtitle || "للمطاعم الاحترافية"}`,
                    highlight: false,
                    features: platformPlans.business.features?.length
                      ? platformPlans.business.features
                      : DEFAULT_PLATFORM_PLANS.business.features || [],
                  },
                ].map((tier) => {
                  const isCurrent = (restaurant.plan || "free") === tier.id;
                  const isHigher = PLAN_ORDER[tier.id] > PLAN_ORDER[restaurant.plan || "free"];
                  const tierCfg = platformPlans[tier.id];
                  return (
                    <div
                      key={tier.id}
                      className={`min-w-0 rounded-[24px] border p-5 flex flex-col justify-between gap-5 transition ${
                        isCurrent
                          ? "border-2 border-emerald-400/70 bg-emerald-500/[0.08] shadow-[0_20px_50px_rgba(16,185,129,0.16)]"
                          : tier.highlight
                            ? "border-amber-400/40 bg-[#121622]"
                            : "border-white/10 bg-[#0E1117]"
                      }`}
                    >
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-black text-white truncate">{tier.name}</h3>
                          {isCurrent && (
                            <span className="shrink-0 rounded-full bg-emerald-500 px-2.5 py-1 text-[10px] font-black text-zinc-950">
                              ✓ باقتك الحالية
                            </span>
                          )}
                        </div>
                        <div>
                          <p className="text-2xl font-black text-amber-400">{tier.price}</p>
                          <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{tier.period}</p>
                        </div>
                        <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-zinc-200 leading-relaxed">
                          {tier.features.map((f) => (
                            <li key={f} className="flex items-start gap-2">
                              <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {isCurrent ? (
                        <div className="min-h-[44px] flex items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/15 py-2.5 px-4 text-center text-xs font-black text-emerald-300">
                          أنت مشترك في هذه الباقة ✓
                        </div>
                      ) : isHigher ? (
                        <button
                          type="button"
                          onClick={() => {
                            setUpError(null);
                            setUpTxRef("");
                            setUpScreenshot("");
                            setUpCouponCode("");
                            setUpCouponApplied(null);
                            setUpCouponError(null);
                            setUpgradeTarget({
                              plan: tier.id,
                              name: tier.name,
                              monthly: tierCfg.monthlyPrice,
                              yearly: tierCfg.yearlyTotal,
                            });
                          }}
                          className="min-h-[44px] w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-2.5 px-4 text-center text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                        >
                          طلب الترقية إلى {tier.name}
                        </button>
                      ) : (
                        <div className="min-h-[44px] flex items-center justify-center rounded-xl border border-white/10 bg-white/5 py-2.5 px-4 text-center text-[11px] font-bold text-zinc-400">
                          باقة أقل من اشتراكك الحالي
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          </div>
          <footer className="print:hidden no-print mt-8 pb-20 lg:pb-6 flex items-center justify-center gap-2 text-[11px] text-zinc-500">
            <span>لوحة إدارة المطعم • سُفرة | SofraOS</span>
            <VersionBadge inline />
          </footer>
        </main>
      </div>

      {/* Upgrade Billing Modal (Vodafone Cash 01064434517 & InstaPay 01282892924) */}
      {upgradeTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => !upSubmitting && setUpgradeTarget(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[#11151E] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-white">
                  ترقية إلى {upgradeTarget.name}
                </h3>
                <p className="text-xs text-zinc-400">حول المبلغ وارفع السكرين لتفعيل الباقة فوراً</p>
              </div>
              <button
                type="button"
                onClick={() => !upSubmitting && setUpgradeTarget(null)}
                className="rounded-full bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs font-bold">
              <button
                type="button"
                onClick={() => setUpCycle("monthly")}
                className={`rounded-xl border py-2 ${
                  upCycle === "monthly"
                    ? "border-amber-400 bg-amber-500/15 text-amber-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                شهري ({upgradeTarget.monthly.toLocaleString("en-US")} ج.م)
              </button>
              <button
                type="button"
                onClick={() => setUpCycle("yearly")}
                className={`rounded-xl border py-2 ${
                  upCycle === "yearly"
                    ? "border-emerald-400 bg-emerald-500/15 text-emerald-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                سنوي -20% ({upgradeTarget.yearly.toLocaleString("en-US")} ج.م)
              </button>
            </div>

            {/* Two Clear Copyable Payment Cards */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div
                onClick={() => setUpMethod("wallet")}
                className={`rounded-2xl border p-3 cursor-pointer space-y-1.5 ${
                  upMethod === "wallet"
                    ? "border-amber-400 bg-amber-500/10"
                    : "border-white/10 bg-black/40"
                }`}
              >
                <p className="text-[11px] font-bold text-zinc-300">محفظة إلكترونية ({platformPayments.paymentName})</p>
                <p dir="ltr" className="font-mono font-black text-white text-sm">{platformPayments.walletNumber}</p>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    navigator.clipboard?.writeText(platformPayments.walletNumber);
                    setUpCopied("wallet");
                    setTimeout(() => setUpCopied(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-amber-300"
                >
                  <Copy className="h-3 w-3" />
                  {upCopied === "wallet" ? "تم النسخ ✓" : "نسخ الرقم"}
                </button>
              </div>

              <div
                onClick={() => setUpMethod("instapay")}
                className={`rounded-2xl border p-3 cursor-pointer space-y-1.5 ${
                  upMethod === "instapay"
                    ? "border-amber-400 bg-amber-500/10"
                    : "border-white/10 bg-black/40"
                }`}
              >
                <p className="text-[11px] font-bold text-zinc-300">إنستاباي ({platformPayments.paymentName})</p>
                <p dir="ltr" className="font-mono font-black text-white text-sm">{platformPayments.instapayNumber}</p>
                {platformPayments.instapayHandle && (
                  <p dir="ltr" className="font-mono text-[10px] text-amber-300">{platformPayments.instapayHandle}</p>
                )}
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    navigator.clipboard?.writeText(platformPayments.instapayHandle || platformPayments.instapayNumber);
                    setUpCopied("instapay");
                    setTimeout(() => setUpCopied(null), 1500);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-amber-300"
                >
                  <Copy className="h-3 w-3" />
                  {upCopied === "instapay" ? "تم النسخ ✓" : "نسخ الحساب"}
                </button>
              </div>
            </div>

            {/* Optional Coupon Input */}
            <div className="space-y-1.5">
              <div className="flex gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={upCouponCode}
                  onChange={(e) => {
                    setUpCouponCode(e.target.value.toUpperCase());
                    setUpCouponError(null);
                  }}
                  placeholder="كود خصم (اختياري)"
                  className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-white uppercase focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    if (!upCouponCode.trim() || !upgradeTarget) return;
                    setUpCouponError(null);
                    try {
                      const r = await fetch("/api/platform-config", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "validate-coupon",
                          code: upCouponCode.trim(),
                          targetPlan: upgradeTarget.plan,
                        }),
                      });
                      const d = await r.json();
                      if (!r.ok || !d.ok) {
                        setUpCouponApplied(null);
                        setUpCouponError(d.error || "كود غير صالح");
                        return;
                      }
                      setUpCouponApplied({
                        code: d.code,
                        discountType: d.discountType || "percent",
                        discountPercent: d.discountPercent || 0,
                        discountAmountEgp: d.discountAmountEgp || 0,
                      });
                    } catch {
                      setUpCouponError("تعذر التحقق من الكود");
                    }
                  }}
                  className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/25"
                >
                  تطبيق
                </button>
              </div>
              {upCouponError && <p className="text-[11px] text-rose-400">{upCouponError}</p>}
              {upCouponApplied && (() => {
                const baseAmt = upCycle === "yearly" ? upgradeTarget.yearly : upgradeTarget.monthly;
                const finalAmt =
                  upCouponApplied.discountType === "fixed"
                    ? Math.max(0, baseAmt - upCouponApplied.discountAmountEgp)
                    : Math.max(0, Math.round(baseAmt * (1 - upCouponApplied.discountPercent / 100)));
                const discountAmt = Math.max(0, baseAmt - finalAmt);
                return (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300 space-y-0.5 tabular-nums">
                    <div className="flex justify-between">
                      <span>السعر الأصلي:</span>
                      <span>{baseAmt.toLocaleString("en-US")} ج.م</span>
                    </div>
                    <div className="flex justify-between text-amber-300">
                      <span>خصم ({upCouponApplied.code}):</span>
                      <span>-{discountAmt.toLocaleString("en-US")} ج.م</span>
                    </div>
                    <div className="flex justify-between font-black text-white pt-0.5 border-t border-emerald-500/20">
                      <span>المبلغ المستحق للدفع:</span>
                      <span>{finalAmt.toLocaleString("en-US")} ج.م</span>
                    </div>
                  </div>
                );
              })()}
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (upSubmitting) return;
                if (upTxRef.trim().length < 4) {
                  setUpError("يرجى إدخال رقم العملية (tx_ref)");
                  return;
                }
                setUpSubmitting(true);
                setUpError(null);
                const baseAmount = upCycle === "yearly" ? upgradeTarget.yearly : upgradeTarget.monthly;
                const amount = upCouponApplied
                  ? upCouponApplied.discountType === "fixed"
                    ? Math.max(0, baseAmount - upCouponApplied.discountAmountEgp)
                    : Math.max(0, Math.round(baseAmount * (1 - upCouponApplied.discountPercent / 100)))
                  : baseAmount;
                try {
                  const res = await fetch("/api/billing", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      tenantSlug: restaurant.slug,
                      restaurantName: restaurant.nameAr,
                      ownerEmail: restaurant.ownerEmail || "",
                      ownerPhone: restaurant.ownerPhone || "",
                      targetPlan: upgradeTarget.plan,
                      billingCycle: upCycle,
                      months: upCycle === "yearly" ? 12 : 1,
                      amountEgp: amount,
                      couponCode: upCouponApplied?.code || undefined,
                      paymentMethod: upMethod,
                      txRef: upTxRef.trim(),
                      screenshotDataUrl: upScreenshot || undefined,
                    }),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (!res.ok || !d.ok) {
                    setUpError(d.error || "تعذر إرسال طلب الترقية");
                    return;
                  }
                  const methodName = upMethod === "instapay" ? "إنستاباي" : "فودافون كاش";
                  const msg = `أهلاً إدارة سُفرة، طلب ترقية اشتراك:\nالمطعم: ${restaurant.nameAr} (/${restaurant.slug})\nالباقة الحالية: ${restaurant.plan}\nالباقة المطلوبة: ${upgradeTarget.name} (${upCycle === "yearly" ? "سنوي" : "شهري"})\nطريقة الدفع: ${methodName}\nالمبلغ: ${amount.toLocaleString("en-US")} ج.م\nرقم العملية: ${upTxRef.trim()}`;
                  window.open(`https://wa.me/${DEV_WHATSAPP_INTL}?text=${encodeURIComponent(msg)}`, "_blank");
                  setUpgradeTarget(null);
                  setFloatingToast("✓ تم إرسال طلب الترقية لمراجعة الإدارة وإيميل المالك بنجاح");
                  setTimeout(() => setFloatingToast(null), 4000);
                } finally {
                  setUpSubmitting(false);
                }
              }}
              className="space-y-3"
            >
              <input
                type="text"
                value={upTxRef}
                onChange={(e) => setUpTxRef(e.target.value)}
                placeholder="رقم العملية (tx_ref) أو الرقم المحول منه"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                required
              />
              <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/20 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-300 cursor-pointer">
                <span>{upScreenshot ? "✓ تم إرفاق سكرين التحويل" : "إرفاق سكرين شوت التحويل"}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(ev) => {
                    const file = ev.target.files?.[0];
                    if (!file) return;
                    const reader = new FileReader();
                    reader.onload = () => {
                      if (typeof reader.result === "string") setUpScreenshot(reader.result);
                    };
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              {upError && (
                <p className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2">
                  {upError}
                </p>
              )}
              <button
                type="submit"
                disabled={upSubmitting}
                className="w-full rounded-xl bg-emerald-500 py-3 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-50"
              >
                {upSubmitting ? "جاري الإرسال..." : "تأكيد إرسال التحويل وفتح واتساب ✓"}
              </button>
            </form>
          </div>
        </div>
      )}

      {editUpgradeOpen && pendingUpgrade && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setEditUpgradeOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-white/15 bg-zinc-900 p-5 text-zinc-100 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black text-white">طلب ترقيتك قيد المراجعة</h3>
                <p className="text-[11px] text-zinc-400 mt-0.5">
                  الباقة المطلوبة: {PLAN_DISPLAY[pendingUpgrade.targetPlan] || pendingUpgrade.targetPlan} • {pendingUpgrade.amountEgp} ج.م
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditUpgradeOpen(false)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (editUpgradeSaving) return;
                if (editTxRef.trim().length < 4) {
                  setEditUpgradeError("يرجى إدخال رقم عملية صحيح (tx_ref)");
                  return;
                }
                setEditUpgradeSaving(true);
                setEditUpgradeError(null);
                try {
                  const res = await fetch("/api/billing", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      tenantSlug: restaurant.slug,
                      requestId: pendingUpgrade.id,
                      txRef: editTxRef.trim(),
                      screenshotDataUrl: editScreenshot || undefined,
                    }),
                  });
                  const d = await res.json().catch(() => ({}));
                  if (!res.ok || !d.ok) {
                    setEditUpgradeError(d.error || "تعذر تحديث بيانات التحويل");
                    return;
                  }
                  setPendingUpgrade(d.pendingRequest);
                  setEditUpgradeOpen(false);
                  setFloatingToast("✓ تم تحديث بيانات طلب الترقية بنجاح");
                  setTimeout(() => setFloatingToast(null), 3500);
                } finally {
                  setEditUpgradeSaving(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block text-[11px] font-bold text-zinc-300 mb-1">
                  رقم العملية (tx_ref)
                </label>
                <input
                  type="text"
                  value={editTxRef}
                  onChange={(e) => setEditTxRef(e.target.value)}
                  placeholder="رقم العملية أو الرقم المحول منه"
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-sky-400 focus:outline-none"
                  required
                />
              </div>

              <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/20 bg-zinc-950/70 px-3 py-2.5 text-[11px] text-zinc-300 cursor-pointer">
                <span>
                  {editScreenshot
                    ? "✓ تم تجهيز صورة أوضح للتحويل"
                    : "إعادة رفع سكرين شوت أوضح للتحويل (اختياري)"}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (ev) => {
                    const file = ev.target.files?.[0];
                    if (!file) return;
                    try {
                      const compressed = await compressImageToDataUrl(file);
                      setEditScreenshot(compressed);
                    } catch {
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === "string") setEditScreenshot(reader.result);
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                />
              </label>

              {editUpgradeError && (
                <p className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2">
                  {editUpgradeError}
                </p>
              )}

              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="submit"
                  disabled={editUpgradeSaving}
                  className="flex-1 rounded-xl bg-sky-500 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-50"
                >
                  {editUpgradeSaving ? "جاري الحفظ..." : "حفظ التعديلات"}
                </button>
                <button
                  type="button"
                  disabled={editUpgradeSaving}
                  onClick={async () => {
                    if (editUpgradeSaving) return;
                    setEditUpgradeSaving(true);
                    setEditUpgradeError(null);
                    try {
                      const res = await fetch("/api/billing", {
                        method: "DELETE",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          tenantSlug: restaurant.slug,
                          requestId: pendingUpgrade.id,
                        }),
                      });
                      const d = await res.json().catch(() => ({}));
                      if (!res.ok || !d.ok) {
                        setEditUpgradeError(d.error || "تعذر إلغاء الطلب المعلّق");
                        return;
                      }
                      setPendingUpgrade(null);
                      setEditUpgradeOpen(false);
                      setFloatingToast("✓ تم إلغاء وحذف الطلب المعلّق — يمكنك إرسال طلب جديد الآن");
                      setTimeout(() => setFloatingToast(null), 4000);
                    } finally {
                      setEditUpgradeSaving(false);
                    }
                  }}
                  className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 transition disabled:opacity-50"
                >
                  إلغاء / حذف الطلب المعلّق
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* AI Menu Import Modal */}
      {importOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setImportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl bg-[#0E1117] border border-white/15 p-6 space-y-4 max-h-[88vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="font-extrabold text-white text-base">
                    استيراد المنيو بالذكاء الاصطناعي (AI Import)
                  </h3>
                  <p className="text-xs text-zinc-400">
                    ارفع ملف CSV / JSON / صورة منيو ورقي، أو الصق الأصناف والأسعار
                  </p>
                </div>
              </div>
              <button
                onClick={() => setImportOpen(false)}
                className="rounded-lg bg-white/10 px-3 py-1 text-xs font-bold text-zinc-300"
              >
                إغلاق
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isStarterPlan ? (
                <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs font-bold text-amber-300 opacity-75">
                  <Lock className="h-4 w-4 shrink-0" />
                  <span>رفع صورة المنيو للتحليل المباشر مقفول في Starter — متاح في PRO (استخدم نسخ برومبت Gemini / ChatGPT باليمين)</span>
                </div>
              ) : (
                <label className="flex items-center gap-2 rounded-xl border border-dashed border-amber-500/60 bg-amber-500/15 px-4 py-2.5 text-xs font-black text-amber-300 cursor-pointer hover:bg-amber-500/20 transition">
                  <Upload className="h-4 w-4" />
                  <span>رفع صورة المنيو للتحليل المباشر بالـ AI (أو PDF / CSV)</span>
                  <input
                    type="file"
                    accept=".csv,.txt,.json,.pdf,image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleImportAnalyze(f);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}

              <button
                type="button"
                onClick={() => {
                  const aiPrompt = `أنت خبير إدخال بيانات منيوهات مطاعم. اقرأ كل الأصناف والأسعار من صور المنيو المرفقة بدقة 100% وحوّلها إلى JSON array صالح فقط بدون أي شرح أو مقدمات أو markdown.
الشكل المطلوب لكل صنف:
[{"nameAr":"اسم الصنف بالعربي (ولو فيه أحجام زي وسط/كبير اكتبها في الاسم)","descAr":"وصف قصير شهي للمكونات في 5-8 كلمات","price":150,"categoryId":"grills","image":""}]
قواعد مهمة:
1. "price" يكون رقم فقط بدون كلمة ج.م أو EGP.
2. اختار "categoryId" من القيم دي فقط: "grills" للمشويات والطواجن، "sandwiches" للسندوتشات والبرجر والبيتزا، "appetizers" للمقبلات والسلطات والبطاطس، "drinks" للمشروبات والعصائر، "desserts" للحلويات.
3. سيب "image" فاضي "" تماماً.`;
                  navigator.clipboard?.writeText(aiPrompt);
                  setCopiedPrompt(true);
                  setTimeout(() => setCopiedPrompt(false), 2500);
                }}
                className="flex items-center gap-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 px-3.5 py-2.5 text-xs font-bold text-sky-300 hover:bg-sky-500/25 transition"
              >
                <Copy className="h-3.5 w-3.5" />
                <span>{copiedPrompt ? "تم نسخ البرومبت ✓" : "انسخ برومبت لـ Gemini / ChatGPT"}</span>
              </button>
            </div>

            {/* Clear Step-by-Step Gemini Image-to-Menu Guide */}
            <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 text-[11px] text-sky-100 leading-relaxed space-y-1">
              <p className="font-black text-sky-300">طريقة الاستيراد من صور المنيو عبر Gemini:</p>
              <p>1. اضغط <strong>«انسخ برومبت لـ Gemini»</strong> وابعته لـ Gemini مع صور المنيو الورقي بتاعك.</p>
              <p>2. هات النتيجة اللي هيديهالك Gemini والصقها في المربع تحت واضغط <strong>«تحليل بالـ AI»</strong>.</p>
              <p className="text-amber-300">3. الصور بتنزل افتراضية حسب القسم، وتقدر ترفع صورة كل صنف هنا مباشرة أو تعدّلها لاحقاً من قائمة الأصناف!</p>
            </div>

            {importLoading && (
              <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200">
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                <span>جاري تحليل المنيو بالذكاء الاصطناعي (Gemini Vision) واستخراج الأصناف والأسعار...</span>
              </div>
            )}

            {importNotice && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200">
                {importNotice}
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-zinc-400 mb-1.5">
                أو الصق المنيو هنا:
              </label>
              <textarea
                rows={4}
                value={importRawText}
                onChange={(e) => setImportRawText(e.target.value)}
                placeholder={"طاجن لحمة بالبصل 240 ج.م\nفراخ مشوية عالفحم 210 ج.م\nعصير مانجو فريش 55 ج.م"}
                className="w-full rounded-xl border border-white/10 bg-zinc-950 p-3 text-xs text-white focus:border-amber-500 focus:outline-none"
              />
            </div>

            <button
              type="button"
              disabled={importLoading || !importRawText.trim()}
              onClick={() => handleImportAnalyze()}
              className="flex items-center gap-2 rounded-xl bg-amber-500 px-5 py-2.5 text-xs font-black text-zinc-950 disabled:opacity-50"
            >
              {importLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              <span>تحليل بالـ AI واستخراج الأصناف</span>
            </button>

            {importedPreview.length > 0 && (
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-emerald-400">
                    تم استخراج {importedPreview.length} صنف جاهز للإضافة:
                  </p>
                  <button
                    type="button"
                    onClick={confirmImportAll}
                    className="flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-zinc-950"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    اعتماد وإضافة الكل للمنيو
                  </button>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto">
                  {importedPreview.map((d, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <label className="relative cursor-pointer shrink-0 group" title="رفع صورة لهذا الصنف">
                          <img src={d.image} alt={d.nameAr} className="h-10 w-10 rounded-lg object-cover" />
                          <span className="absolute inset-0 rounded-lg bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                            <ImageIcon className="h-3.5 w-3.5 text-amber-300" />
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                const url = await compressImageFile(f, 700, 0.78);
                                setImportedPreview((prev) =>
                                  prev.map((row, idx) => (idx === i ? { ...row, image: url } : row))
                                );
                              } catch {
                                // ignore
                              }
                            }}
                          />
                        </label>
                        <div className="min-w-0 flex-1">
                          <input
                            type="text"
                            value={d.nameAr}
                            onChange={(e) =>
                              setImportedPreview((prev) =>
                                prev.map((row, idx) => (idx === i ? { ...row, nameAr: e.target.value } : row))
                              )
                            }
                            className="w-full bg-transparent font-bold text-white outline-none border-b border-transparent focus:border-amber-400"
                          />
                          <p className="text-[11px] text-zinc-400 truncate">{d.descAr}</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <input
                          type="number"
                          value={d.price}
                          onChange={(e) =>
                            setImportedPreview((prev) =>
                              prev.map((row, idx) => (idx === i ? { ...row, price: Number(e.target.value) || 0 } : row))
                            )
                          }
                          className="w-16 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-center font-black text-amber-400"
                        />
                        <span className="text-zinc-400">ج.م</span>
                        <button
                          type="button"
                          onClick={() => setImportedPreview((prev) => prev.filter((_, idx) => idx !== i))}
                          className="p-1 text-zinc-400 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Full Menu Item Editor Modal */}
      {editingItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xl p-4 no-print"
          onClick={() => setEditingItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 border-t-white/25 bg-[#0C0F18]/95 backdrop-blur-2xl p-5 sm:p-6 shadow-2xl space-y-5"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Edit3 className="h-4 w-4 text-amber-400" />
                <span>تعديل الصنف بالكامل — {editingItem.nameAr}</span>
              </h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-lg bg-white/10 px-3 py-1 text-xs font-bold text-zinc-300 hover:text-white"
              >
                إغلاق
              </button>
            </div>

            {/* Image Preview + Upload + URL */}
            <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
              <img
                src={editingItem.image}
                alt={editingItem.nameAr}
                className="h-24 w-24 rounded-2xl object-cover border border-amber-400/30 shrink-0"
              />
              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition">
                    <ImageIcon className="h-3.5 w-3.5" />
                    <span>رفع صورة من الجهاز</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const url = await compressImageFile(f, 700, 0.78);
                          setEditingItem((prev) => (prev ? { ...prev, image: url } : null));
                        } catch {
                          // ignore
                        }
                      }}
                    />
                  </label>
                </div>
                <input
                  type="text"
                  value={editingItem.image}
                  onChange={(e) => setEditingItem({ ...editingItem, image: e.target.value })}
                  placeholder="أو الصق رابط الصورة المباشر..."
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-zinc-200 focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Names, Price & Category */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">اسم الصنف (عربي)</label>
                <input
                  type="text"
                  value={editingItem.nameAr}
                  onChange={(e) => setEditingItem({ ...editingItem, nameAr: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">اسم الصنف (إنجليزي)</label>
                <input
                  type="text"
                  value={editingItem.nameEn}
                  onChange={(e) => setEditingItem({ ...editingItem, nameEn: e.target.value })}
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">السعر (ج.م)</label>
                <input
                  type="number"
                  value={editingItem.price}
                  onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) || 0 })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm font-black text-amber-400 focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">القسم</label>
                <select
                  value={editingItem.categoryId}
                  onChange={(e) => setEditingItem({ ...editingItem, categoryId: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.icon} {c.nameAr}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Descriptions */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">الوصف (عربي)</label>
                <textarea
                  rows={2}
                  value={editingItem.descAr}
                  onChange={(e) => setEditingItem({ ...editingItem, descAr: e.target.value })}
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-400 mb-1">الوصف (إنجليزي)</label>
                <textarea
                  rows={2}
                  value={editingItem.descEn}
                  onChange={(e) => setEditingItem({ ...editingItem, descEn: e.target.value })}
                  dir="ltr"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-500 focus:outline-none"
                />
              </div>
            </div>

            {/* Toggles & Metadata */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setEditingItem({ ...editingItem, isPopular: !editingItem.isPopular })}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  editingItem.isPopular
                    ? "border-amber-400 bg-amber-500/20 text-amber-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                ⭐ الأكثر طلباً / مميز
              </button>
              <button
                type="button"
                onClick={() => setEditingItem({ ...editingItem, isUpsell: !editingItem.isUpsell })}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  editingItem.isUpsell
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                🛒 اقتراح في السلة (Upsell)
              </button>
              <button
                type="button"
                onClick={() =>
                  setEditingItem({ ...editingItem, isQuickAddOn: !editingItem.isQuickAddOn })
                }
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  editingItem.isQuickAddOn
                    ? "border-sky-400 bg-sky-500/20 text-sky-300"
                    : "border-white/10 bg-white/5 text-zinc-400"
                }`}
              >
                ⚡ إضافة سريعة للطاولة (Quick Add-On)
              </button>
              <button
                type="button"
                onClick={() => setEditingItem({ ...editingItem, available: !editingItem.available })}
                className={`rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  editingItem.available
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                    : "border-rose-400 bg-rose-500/20 text-rose-300"
                }`}
              >
                {editingItem.available ? "✓ متاح للطلب" : "✗ نفذت الكمية"}
              </button>
            </div>

            {/* Addons Manager */}
            <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 space-y-3">
              <p className="text-xs font-black text-white">إضافات الصنف الاختيارية (مثل: جبنة إضافية +15 ج.م)</p>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={newAddonName}
                  onChange={(e) => setNewAddonName(e.target.value)}
                  placeholder="اسم الإضافة (مثلاً: صوص شيدر)"
                  className="flex-1 min-w-[160px] rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <input
                  type="number"
                  value={newAddonPrice}
                  onChange={(e) => setNewAddonPrice(e.target.value)}
                  placeholder="السعر"
                  className="w-24 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs font-bold text-amber-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newAddonName.trim()) return;
                    setEditingItem({
                      ...editingItem,
                      addons: [
                        ...(editingItem.addons || []),
                        {
                          id: `ad-${Date.now()}`,
                          nameAr: newAddonName.trim(),
                          nameEn: newAddonName.trim(),
                          price: Number(newAddonPrice) || 0,
                        },
                      ],
                    });
                    setNewAddonName("");
                  }}
                  className="rounded-xl bg-white/10 hover:bg-white/15 px-3.5 py-2 text-xs font-bold text-amber-300"
                >
                  + إضافة
                </button>
              </div>
              {editingItem.addons?.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {editingItem.addons.map((ad) => (
                    <span
                      key={ad.id}
                      className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <span>{ad.nameAr} (+{ad.price} ج.م)</span>
                      <button
                        type="button"
                        onClick={() =>
                          setEditingItem({
                            ...editingItem,
                            addons: editingItem.addons.filter((x) => x.id !== ad.id),
                          })
                        }
                        className="text-rose-400 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex gap-2 pt-2">
              {isStarterPlan ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingItem(null);
                    setActiveTab("plans");
                  }}
                  className="flex-1 rounded-xl border border-amber-400/50 bg-amber-500/15 py-3 text-xs font-black text-amber-300 hover:bg-amber-500/25 transition flex items-center justify-center gap-1.5"
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>وضع المعاينة فقط — تعديل الأصناف متاح في باقة PRO (اضغط للترقية)</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    updateMenuItem(editingItem.id, editingItem);
                    setEditingItem(null);
                    setSaveToast(true);
                    setTimeout(() => setSaveToast(false), 2500);
                  }}
                  className="flex-1 rounded-xl bg-emerald-500 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
                >
                  حفظ تعديلات الصنف ✓
                </button>
              )}
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-xs font-bold text-zinc-300"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Messages & Notifications Inbox Modal */}
      {inboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 no-print"
          onClick={() => setInboxOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-3xl border border-amber-400/30 bg-[#0D111A] p-5 sm:p-6 shadow-2xl space-y-4 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="h-5 w-5 text-amber-400" />
                <h3 className="text-base font-black text-white">
                  {isEn ? "Messages & Notifications" : "الرسائل والإشعارات"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setInboxOpen(false)}
                className="rounded-xl border border-white/10 bg-white/5 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <UiPrefsToggles
              theme={theme}
              lang={lang}
              onToggleTheme={toggleTheme}
              onToggleLang={toggleLang}
              compact
            />

            <div className="space-y-2.5">
              {/* Direct Owner -> Cashier Messaging Composer */}
              <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-emerald-300">رسائل مباشرة للكاشير والمطبخ</span>
                  <span className="text-[10px] text-zinc-400">تصل فوراً بالـ Realtime + Web Push</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMsgKind("notice")}
                    className={`rounded-xl py-1.5 font-bold border ${
                      msgKind === "notice"
                        ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-zinc-950 text-zinc-400"
                    }`}
                  >
                    تنبيه / تعليمات تشغيل
                  </button>
                  <button
                    type="button"
                    onClick={() => setMsgKind("approval_code")}
                    className={`rounded-xl py-1.5 font-bold border ${
                      msgKind === "approval_code"
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-zinc-950 text-zinc-400"
                    }`}
                  >
                    كود موافقة (4 أرقام)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setMsgScope("current_branch")}
                    className={`rounded-lg px-2.5 py-1 font-bold border ${
                      msgScope === "current_branch"
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-zinc-950 text-zinc-400"
                    }`}
                  >
                    هذا الفرع فقط
                  </button>
                  <button
                    type="button"
                    onClick={() => setMsgScope("all_branches")}
                    className={`rounded-lg px-2.5 py-1 font-bold border ${
                      msgScope === "all_branches"
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : "border-white/10 bg-zinc-950 text-zinc-400"
                    }`}
                  >
                    جميع الفروع التابعة لي
                  </button>
                  {msgScope === "all_branches" && (!restaurant.branches || restaurant.branches.length <= 1) && (
                    <span className="text-[10px] text-zinc-400">(يوجد فرع واحد فقط حالياً)</span>
                  )}
                </div>

                {msgKind === "approval_code" && (
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-zinc-300">صلاحية الكود:</span>
                    {[5, 10, 15].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMsgExpiresMins(m)}
                        className={`rounded-lg px-2 py-0.5 font-bold border ${
                          msgExpiresMins === m
                            ? "border-amber-400 bg-amber-500/20 text-amber-200"
                            : "border-white/10 bg-zinc-950 text-zinc-400"
                        }`}
                      >
                        {m} د
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={msgText}
                    onChange={(e) => setMsgText(e.target.value)}
                    placeholder={
                      msgKind === "approval_code"
                        ? "مثال: موافقة خصم أو إلغاء طلب..."
                        : "اكتب رسالة فورية للكاشير..."
                    }
                    className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={msgSending || !msgText.trim()}
                    onClick={async () => {
                      setMsgSending(true);
                      setMsgFeedback(null);
                      const ok = await sendCashierMessage({
                        kind: msgKind,
                        message: msgText.trim(),
                        targetScope: msgScope,
                        expiresInMinutes: msgExpiresMins,
                        senderName: restaurant.ownerName || restaurant.nameAr,
                      });
                      setMsgSending(false);
                      if (ok) {
                        setMsgText("");
                        setMsgFeedback("✓ تم إرسال الرسالة للشاشات بنجاح");
                      } else {
                        setMsgFeedback("تعذر الإرسال — تأكد من تسجيل الدخول");
                      }
                    }}
                    className="rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-40"
                  >
                    إرسال
                  </button>
                </div>
                {msgFeedback && <p className="text-[11px] font-bold text-emerald-300">{msgFeedback}</p>}

                {cashierMessages.length > 0 && (
                  <div className="space-y-1.5 pt-1 border-t border-white/10 max-h-40 overflow-y-auto">
                    {cashierMessages.slice(0, 5).map((cm) => (
                      <div
                        key={cm.id}
                        className="rounded-xl border border-white/10 bg-black/35 px-2.5 py-2 text-[11px] flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <span className="font-bold text-white block truncate">
                            {cm.kind === "approval_code" ? `[كود ${cm.approvalCode}] ` : ""}
                            {cm.message}
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            {cm.targetScope === "all_branches" ? "جميع الفروع" : "هذا الفرع"} •{" "}
                            {new Date(cm.createdAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })}
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-md px-2 py-0.5 text-[10px] font-black ${
                            cm.readAt
                              ? "bg-emerald-500/20 text-emerald-300"
                              : cm.deliveredAt
                                ? "bg-sky-500/20 text-sky-300"
                                : "bg-white/10 text-zinc-300"
                          }`}
                        >
                          {cm.readAt ? "تمت القراءة ✓✓" : cm.deliveredAt ? "وصلت ✓" : "تم الإرسال"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {restaurant.directNotice?.message && (
                <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-black text-sky-300">
                    <span>رسالة مباشرة / رد الدعم الفني</span>
                    {restaurant.directNotice.createdAt && (
                      <span>{new Date(restaurant.directNotice.createdAt).toLocaleString("ar-EG")}</span>
                    )}
                  </div>
                  <p className="text-xs font-bold text-white leading-relaxed">{restaurant.directNotice.message}</p>
                </div>
              )}

              {pendingUpgrade && (
                <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-black text-amber-300">
                    <span>حالة طلب الترقية ({PLAN_DISPLAY[pendingUpgrade.targetPlan]})</span>
                    <span>قيد المراجعة</span>
                  </div>
                  <p className="text-xs font-bold text-zinc-200">
                    طلب ترقية بقيمة {pendingUpgrade.amountEgp} ج.م (مرجع: {pendingUpgrade.txRef}) قيد المراجعة من الإدارة.
                  </p>
                </div>
              )}

              {recentBillingDecision && (
                <div
                  className={`rounded-2xl border p-3.5 space-y-1 ${
                    recentBillingDecision.status === "approved"
                      ? "border-emerald-400/35 bg-emerald-500/10"
                      : "border-rose-400/35 bg-rose-500/10"
                  }`}
                >
                  <div
                    className={`flex items-center justify-between text-[10px] font-black ${
                      recentBillingDecision.status === "approved"
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    <span>
                      قرار طلب الترقية ({PLAN_DISPLAY[recentBillingDecision.targetPlan]}) —{" "}
                      {recentBillingDecision.status === "approved" ? "تمت الموافقة والتفعيل" : "مرفوض"}
                    </span>
                    <span>{new Date(recentBillingDecision.decidedAt).toLocaleString("ar-EG")}</span>
                  </div>
                  <p className="text-xs font-bold text-zinc-200 leading-relaxed">
                    {recentBillingDecision.status === "approved"
                      ? `تم اعتماد تحويلك بقيمة ${recentBillingDecision.amountEgp} ج.م (مرجع: ${recentBillingDecision.txRef}) وتفعيل الباقة.`
                      : `تم رفض طلب التحويل (مرجع: ${recentBillingDecision.txRef}).${
                          recentBillingDecision.adminNote ? ` السبب: ${recentBillingDecision.adminNote}` : ""
                        }`}
                  </p>
                </div>
              )}

              {supportTicketsInbox
                .filter((t) => Boolean(t.adminReply))
                .map((t) => (
                  <div
                    key={t.id}
                    className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px] font-black text-emerald-300">
                      <span>رد الدعم الفني على تذكرة: {t.subject}</span>
                      <span>
                        {new Date(t.repliedAt || t.createdAt).toLocaleString("ar-EG")}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-white leading-relaxed">{t.adminReply}</p>
                  </div>
                ))}

              {platformBroadcasts
                .filter(
                  (b) =>
                    (b.audience === "all" || b.audience === "managers") &&
                    (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick)
                )
                .map((b) => (
                  <div
                    key={b.id}
                    className="rounded-2xl border border-white/10 bg-white/[0.04] p-3.5 space-y-1"
                  >
                    <div className="flex items-center justify-between text-[10px] font-black text-amber-300">
                      <span>
                        {b.type === "maintenance"
                          ? "تنويه صيانة"
                          : b.type === "alert"
                          ? "تنبيه إداري"
                          : "إعلان الإدارة"}
                      </span>
                      <span>{new Date(b.createdAt).toLocaleString("ar-EG")}</span>
                    </div>
                    <p className="text-xs font-bold text-white leading-relaxed">{b.message}</p>
                  </div>
                ))}

              {!restaurant.directNotice?.message &&
                !pendingUpgrade &&
                !recentBillingDecision &&
                supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length === 0 &&
                platformBroadcasts.filter(
                  (b) =>
                    (b.audience === "all" || b.audience === "managers") &&
                    (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick)
                ).length === 0 && (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    لا توجد رسائل أو إشعارات جديدة حالياً.
                  </p>
                )}
            </div>
          </div>
        </div>
      )}

      {/* Developer & Technical Support Modal */}
      {supportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xl p-4 no-print"
          onClick={() => setSupportOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 border-t-white/25 bg-[#0C0F18]/95 backdrop-blur-2xl p-5 sm:p-6 shadow-[0_32px_90px_rgba(0,0,0,0.85),inset_0_1px_0_rgba(255,255,255,0.2)] space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-2xl border border-sky-400/40 bg-sky-500/15 flex items-center justify-center shrink-0">
                  <MessageCircle className="h-5 w-5 text-sky-300" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">تواصل مع مطور ومدير المنصة</h3>
                  <p className="text-[11px] text-zinc-400 mt-0.5">
                    دعم فني مباشر لحل المشاكل أو طلب تطوير خاص لمطعمك
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1 text-xs font-bold text-zinc-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] text-emerald-200 leading-relaxed">
              💡 <strong>رسالة جاهزة تلقائياً:</strong> هتتبعت بيانات مطعمك (<strong>{restaurant.nameAr}</strong>، الرابط <span dir="ltr">/{restaurant.slug}</span>، الباقة <strong>{PLAN_DISPLAY[restaurant.plan || "free"]}</strong>) — اكتب بس مشكلتك أو طلبك تحت!
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-zinc-300">نوع التواصل:</p>
              <div className="flex flex-wrap gap-1.5">
                {["مشكلة فنية", "طلب تطوير / ميزة جديدة", "مساعدة في الإعدادات", "ترقية أو تجديد الباقة"].map(
                  (topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setSupportTopic(topic)}
                      className={`rounded-xl px-3 py-1.5 text-[11px] font-bold border transition ${
                        supportTopic === topic
                          ? "border-amber-400 bg-amber-400 text-zinc-950 font-black"
                          : "border-white/10 bg-white/5 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {topic}
                    </button>
                  )
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                اكتب تفاصيل المشكلة أو التطوير المطلوب:
              </label>
              <textarea
                rows={4}
                value={supportNote}
                onChange={(e) => setSupportNote(e.target.value)}
                placeholder="مثال: محتاج مساعدة في ربط الطابعة الحرارية أو حابب أضيف ميزة جديدة في المنيو..."
                className="w-full rounded-2xl border border-white/15 bg-black/55 p-3 text-xs sm:text-sm text-white outline-none focus:border-amber-400"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const msg = [
                  `السلام عليكم أ/ ${OWNER_NAME_AR} (مطور ومدير منصة سُفرة SofraOS)،`,
                  `أتواصل مع حضرتك بخصوص: *${supportTopic}*`,
                  ``,
                  `📌 *بيانات المطعم:*`,
                  `• الاسم: ${restaurant.nameAr}`,
                  `• الرابط: /m/${restaurant.slug}`,
                  `• المدينة: ${restaurant.city}`,
                  `• الباقة الحالية: ${PLAN_DISPLAY[restaurant.plan || "free"]}`,
                  ``,
                  `📝 *التفاصيل / المشكلة:*`,
                  supportNote.trim() || "برجاء التواصل معي للمساعدة الفنية.",
                ].join("\n");
                window.open(`https://wa.me/201064434517?text=${encodeURIComponent(msg)}`, "_blank");
                setSupportOpen(false);
              }}
              className="w-full rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-500 py-3.5 text-sm font-black text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition flex items-center justify-center gap-2"
            >
              <MessageCircle className="h-4 w-4" />
              <span>إرسال الرسالة على واتساب الآن ←</span>
            </button>
          </div>
        </div>
      )}

      {/* Mobile App-Like Bottom Navigation Bar (375px safe grid + المزيد sheet) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-white/15 bg-[#0B0D13]/95 backdrop-blur-2xl px-1.5 pt-1.5 pb-[max(0.45rem,env(safe-area-inset-bottom))] grid grid-cols-6 gap-0.5 no-print shadow-[0_-10px_30px_rgba(0,0,0,0.65)]">
        {[
          { id: "overview", label: "التقارير", icon: LayoutDashboard },
          { id: "menu", label: "المنيو", icon: UtensilsCrossed },
          { id: "operations", label: "الأمان", icon: ShieldCheck },
          { id: "staff", label: "الموظفين", icon: Users },
          { id: "receipt", label: "البون", icon: Receipt },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id as TabId);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition ${
                active ? "text-amber-400 bg-amber-500/10" : "text-zinc-400 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">{item.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[10px] font-bold transition ${
            ["branding", "qr", "promos", "delivery", "plans"].includes(activeTab)
              ? "text-amber-400 bg-amber-500/10"
              : "text-zinc-400 hover:text-white"
          }`}
        >
          <MoreHorizontal className="h-4 w-4 shrink-0" />
          <span>المزيد</span>
          {(platformBroadcasts.filter((b) => (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) && (b.audience === "all" || b.audience === "managers")).length +
            (restaurant.directNotice?.message ? 1 : 0) +
            (pendingUpgrade ? 1 : 0) +
            (recentBillingDecision ? 1 : 0) +
            supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length) > 0 && (
            <span className="absolute top-1 left-2.5 h-2 w-2 rounded-full bg-amber-400" />
          )}
        </button>
      </nav>
      <AnimatePresence>
        {floatingToast && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.96 }}
            transition={{ duration: 0.22 }}
            className="fixed bottom-24 lg:bottom-8 left-1/2 -translate-x-1/2 z-50 w-[calc(100vw-2rem)] max-w-md rounded-2xl border border-amber-400/50 bg-[#141824]/95 backdrop-blur-2xl px-4 py-3 text-xs font-black text-amber-200 shadow-[0_20px_50px_rgba(0,0,0,0.85)] flex items-center justify-between gap-3"
          >
            <span>{floatingToast}</span>
            <button
              type="button"
              onClick={() => {
                setFloatingToast(null);
                setActiveTab("plans");
              }}
              className="shrink-0 rounded-full bg-amber-400 px-3 py-1 text-[11px] font-black text-zinc-950"
            >
              ترقية
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      {/* Add Independent Branch Modal (ULTRA) */}
      {branchModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setBranchModalOpen(false)}
        >
          <form
            onSubmit={handleCreateBranch}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-white/15 bg-[#0F1219] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <MapPin className="h-4 w-4 text-sky-400" />
                إنشاء فرع جديد مستقل
              </h3>
              <button
                type="button"
                onClick={() => setBranchModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-400 leading-relaxed">
              سيتم إنشاء لوحة تحكم كاملة، رابط منيو خاص، إعدادات بون، ومناطق توصيل مستقلة لهذا الفرع.
            </p>
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">اسم الفرع</label>
              <input
                type="text"
                required
                value={newBranchName}
                onChange={(e) => setNewBranchName(e.target.value)}
                placeholder="مثلاً: مطعم سُفرة — فرع الإسكندرية"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">المدينة / المحافظة</label>
              <input
                type="text"
                required
                value={newBranchCity}
                onChange={(e) => setNewBranchCity(e.target.value)}
                placeholder="الإسكندرية"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
            >
              إنشاء الفرع وفتح لوحة التحكم ✓
            </button>
          </form>
        </div>
      )}

      {/* Mobile RTL Slide-Over Sections Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-[100] no-print">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-black/75 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 34 }}
              className="fixed top-0 right-0 bottom-0 z-[101] w-[82vw] max-w-[320px] rounded-l-3xl bg-[#0B0C11]/92 backdrop-blur-2xl border-l border-t border-b border-white/10 flex flex-col shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between gap-2 px-4 py-4 border-b border-white/10 bg-gradient-to-l from-amber-500/[0.06] to-transparent">
                <div className="flex items-center gap-2.5 min-w-0">
                  <SofraBrandLogo className="h-9 w-9 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black text-amber-300 truncate">{restaurant.nameAr}</p>
                    <p className="text-[10px] text-zinc-400">أقسام لوحة التحكم</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="إغلاق القائمة"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="rounded-xl border border-white/10 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="no-scrollbar flex-1 overflow-y-auto p-3 space-y-2.5">
                {/* Mobile Drawer Quick Actions Header */}
                <div className="space-y-2 pb-2.5 border-b border-white/10">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setActiveTab("plans");
                        setMobileDrawerOpen(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-black text-amber-300"
                    >
                      <Crown className="h-3 w-3" />
                      <span>
                        باقة {PLAN_DISPLAY[restaurant.plan] || "Starter"}
                        {restaurant.plan === "free"
                          ? " • مجانية"
                          : hydrated && restaurant.subscriptionEndsAt
                            ? ` • باقي ${Math.max(0, Math.ceil((restaurant.subscriptionEndsAt - Date.now()) / 86400000))} يوم`
                            : ""}
                      </span>
                    </button>
                    {pendingUpgrade && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          setEditTxRef(pendingUpgrade.txRef);
                          setEditScreenshot("");
                          setEditUpgradeError(null);
                          setEditUpgradeOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[10px] font-bold text-sky-200"
                      >
                        <span className="h-1.5 w-1.5 rounded-full bg-sky-400 animate-pulse" />
                        <span>الترقية قيد المراجعة</span>
                      </button>
                    )}
                  </div>

                  {/* Branch Switcher inside Drawer */}
                  <div className="rounded-2xl border border-sky-400/25 bg-sky-500/[0.08] p-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 px-1">
                      <span className="inline-flex items-center gap-1 text-[10px] font-black text-sky-200">
                        <MapPin className="h-3 w-3 text-sky-300" />
                        <span>الفروع</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          if (restaurant.plan !== "business") {
                            showFloatingToast("إضافة فروع مستقلة متاح في باقة ULTRA 🔒");
                            setActiveTab("plans");
                            return;
                          }
                          setBranchModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300"
                      >
                        {restaurant.plan !== "business" ? (
                          <Lock className="h-2.5 w-2.5" />
                        ) : (
                          <Plus className="h-2.5 w-2.5" />
                        )}
                        <span>فرع جديد</span>
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {linkedBranches.map((br) => {
                        const isCurrent = (br.slug || restaurant.slug) === restaurant.slug;
                        return (
                          <button
                            key={br.id}
                            type="button"
                            disabled={branchSwitching}
                            onClick={() => {
                              setMobileDrawerOpen(false);
                              void handleSwitchBranch(br.slug || restaurant.slug);
                            }}
                            className={`rounded-xl px-2.5 py-1 text-[10.5px] transition border ${
                              isCurrent
                                ? "bg-amber-400/20 border-amber-400/50 text-amber-200 font-black"
                                : "bg-white/[0.04] border-white/10 text-zinc-300 font-bold hover:text-white"
                            }`}
                          >
                            {br.nameAr}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Quick Actions Grid */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      <Link
                        href={`/m/${restaurant.slug}?table=4`}
                        target={inNativeApp ? undefined : "_blank"}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl bg-gradient-to-b from-amber-400 to-amber-500 px-1 py-2 text-[9px] font-black text-zinc-950 shadow-md text-center leading-tight"
                      >
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                        <span>معاينة المنيو</span>
                      </Link>
                      <Link
                        href={`/pos${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] px-1 py-2 text-[9.5px] font-bold text-white"
                      >
                        <Monitor className="h-3.5 w-3.5 text-amber-400" />
                        <span>الكاشير</span>
                      </Link>
                      <Link
                        href={`/kds${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] px-1 py-2 text-[9.5px] font-bold text-white"
                      >
                        <ChefHat className="h-3.5 w-3.5 text-emerald-400" />
                        <span>المطبخ</span>
                      </Link>
                      <Link
                        href={`/queue${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                        onClick={() => setMobileDrawerOpen(false)}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] px-1 py-2 text-[9.5px] font-bold text-white"
                      >
                        <Tv className="h-3.5 w-3.5 text-sky-400" />
                        <span>النداء</span>
                      </Link>
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(`${baseUrl}/m/${restaurant.slug}?mode=delivery`);
                          setCopiedOnlineLink(true);
                          setOnboardingQrDone(true);
                          try {
                            localStorage.setItem(`sofra_onboarding_qr_${restaurant.slug}`, "1");
                          } catch {
                            // ignore
                          }
                          showFloatingToast("تم نسخ لينك المنيو ✓");
                          setTimeout(() => setCopiedOnlineLink(false), 2000);
                        }}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-emerald-500/35 bg-emerald-500/12 px-1.5 py-2 text-[10px] font-bold text-emerald-300"
                      >
                        <Copy className="h-3.5 w-3.5" />
                        <span>{copiedOnlineLink ? "تم النسخ" : "لينك المنيو"}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileDrawerOpen(false);
                          setSupportOpen(true);
                        }}
                        className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-sky-400/35 bg-sky-500/12 px-1.5 py-2 text-[10px] font-bold text-sky-200"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-sky-300" />
                        <span>الدعم</span>
                      </button>
                      {isDemoMode ? (
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm("تحذير: ده هيرجع كل البيانات والتعديلات للإعدادات الافتراضية (الديمو). متأكد؟")) {
                              setMobileDrawerOpen(false);
                              resetDemoData();
                            }
                          }}
                          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-1.5 py-2 text-[10px] font-bold text-rose-200"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>ضبط الديمو</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={async () => {
                            setMobileDrawerOpen(false);
                            await refreshRemoteNow();
                            setFloatingToast("✓ تم تحديث البيانات من السحابة");
                            setTimeout(() => setFloatingToast(null), 2500);
                          }}
                          className="flex flex-col items-center justify-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] px-1.5 py-2 text-[10px] font-bold text-zinc-200"
                        >
                          <RotateCcw className="h-3.5 w-3.5 text-emerald-400" />
                          <span>تحديث</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                {DASHBOARD_TABS.map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => {
                        setActiveTab(tab.id);
                        setMobileDrawerOpen(false);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                      className={`w-full flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold transition border ${
                        active
                          ? "bg-gradient-to-r from-amber-400 to-amber-500 border-amber-300 text-zinc-950 font-black shadow-lg shadow-amber-500/20"
                          : "bg-white/[0.03] border-white/10 text-zinc-200 hover:border-white/20 hover:text-white"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
                </div>
              </div>

              <div className="border-t border-white/10 p-3 space-y-1.5 bg-black/30">
                <button
                  type="button"
                  onClick={() => {
                    setMobileDrawerOpen(false);
                    setInboxOpen(true);
                  }}
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 transition"
                >
                  <span className="flex items-center gap-1.5">
                    <Bell className="h-3.5 w-3.5 text-amber-400" />
                    <span>الرسائل والإشعارات</span>
                  </span>
                  {(platformBroadcasts.filter((b) => (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) && (b.audience === "all" || b.audience === "managers")).length +
                    (restaurant.directNotice?.message ? 1 : 0) +
                    (pendingUpgrade ? 1 : 0) +
                    (recentBillingDecision ? 1 : 0) +
                    supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length) > 0 && (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-400 px-1 text-[10px] font-black text-zinc-950">
                      {platformBroadcasts.filter((b) => (!b.expiresAtIso || Date.parse(b.expiresAtIso) > broadcastTick) && (b.audience === "all" || b.audience === "managers")).length +
                        (restaurant.directNotice?.message ? 1 : 0) +
                        (pendingUpgrade ? 1 : 0) +
                        (recentBillingDecision ? 1 : 0) +
                        supportTicketsInbox.filter((t) => Boolean(t.adminReply)).length}
                    </span>
                  )}
                </button>
                {inNativeApp && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileDrawerOpen(false);
                      postToNativeShell({ type: "SOFRA_OPEN_APP_SETTINGS" });
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[11px] font-bold text-amber-200 hover:bg-amber-500/20 transition"
                  >
                    <Settings className="h-3.5 w-3.5 text-amber-300" />
                    <span>إعدادات التطبيق والبصمة</span>
                  </button>
                )}
                {!inNativeApp && <PostLoginInstallBanner />}

                <button
                  type="button"
                  onClick={() => void handleOwnerLogout()}
                  className="w-full flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-bold text-rose-300 hover:bg-rose-500/20 transition"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>تسجيل الخروج</span>
                </button>

                <div className="pt-1.5 mt-1 border-t border-white/10">
                  <Link
                    href="/?preview_site=1"
                    onClick={() => setMobileDrawerOpen(false)}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl py-1.5 text-[11px] font-semibold text-zinc-400 hover:text-zinc-200 transition"
                  >
                    <ExternalLink className="h-3 w-3" />
                    <span>معاينة الموقع التسويقي</span>
                  </Link>
                </div>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <MelorAiWidget
        orbBottomClass="bottom-[88px] md:bottom-6"
        windowBottomClass="bottom-[148px] md:bottom-24"
        context="dashboard"
        activeSection={activeTab}
        tenantSlug={restaurant.slug}
        authenticatedOwner={
          isAuthorizedDashboard
            ? {
                email: restaurant.ownerEmail || `${restaurant.slug}@sofraos.local`,
                name: restaurant.ownerName || restaurant.nameAr || "مالك المطعم",
                avatar: restaurant.logoUrl || undefined,
              }
            : null
        }
        restaurantSnapshot={{
          name: restaurant.nameAr,
          plan: restaurant.plan,
          itemsCount: menuItems.length,
          ordersCount: validOrders.length,
          todaySales: Math.round(totalRevenue),
          totalSales: Math.round(totalRevenue),
          avgTicket: Math.round(avgOrder),
          topItems: topDishes.map((d) => ({ name: d.name, qty: d.qty })),
          isOpen: restaurant.isOpen,
          deliveryPaused: Boolean(restaurant.deliveryPaused),
        }}
      />
    </div>
  );
}
