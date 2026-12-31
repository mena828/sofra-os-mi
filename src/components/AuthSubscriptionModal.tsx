"use client";

import React, { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useSofra, rotateDeviceSessionId } from "@/lib/store";
import { JUST_LOGGED_IN_KEY, writeStaffLock } from "@/components/PwaInstallButton";
import { clearLastGuestMenu } from "@/lib/guestMenuGuard";
import { uploadCompressedImage } from "@/lib/imageCompress";
import {
  DEV_WHATSAPP,
  DEV_WHATSAPP_INTL,
  INSTAPAY_NUMBER,
  OWNER_NAME_AR,
  SUPPORT_WHATSAPP,
  SUPPORT_WHATSAPP_INTL,
} from "@/lib/contacts";
import { PlanTier } from "@/lib/types";
import { DEFAULT_PLATFORM_PLANS, PlatformPlansMap } from "@/lib/superAdminTypes";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import {
  X,
  Store,
  MapPin,
  ChevronDown,
  ShieldCheck,
  CreditCard,
  Smartphone,
  Zap,
  CheckCircle2,
  ArrowRight,
  Lock,
  Check,
  AlertCircle,
} from "lucide-react";

const EGYPT_GOVERNORATES = [
  "أسوان",
  "الأقصر",
  "قنا",
  "سوهاج",
  "أسيوط",
  "المنيا",
  "بني سويف",
  "الفيوم",
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الشرقية",
  "الدقهلية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "البحر الأحمر",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
  "الوادي الجديد",
];

const ARABIC_WORD_MAP: Record<string, string> = {
  مطعم: "matam",
  كافيه: "cafe",
  كوفي: "coffee",
  مشويات: "grill",
  جريل: "grill",
  شواية: "grill",
  برجر: "burger",
  بيتزا: "pizza",
  شاورما: "shawarma",
  كشري: "koshary",
  فول: "foul",
  فلافل: "falafel",
  طعمية: "taameya",
  أسماك: "seafood",
  سمك: "fish",
  حلويات: "sweets",
  حلواني: "bakery",
  نيل: "nile",
  النيل: "nile",
  أسوان: "aswan",
  اسوان: "aswan",
  القاهرة: "cairo",
  الاسكندرية: "alex",
  إسكندرية: "alex",
  الجيزة: "giza",
  الحسن: "elhasan",
  حسن: "hasan",
  الملك: "king",
  السلطان: "sultan",
  الباشا: "basha",
  الأصيل: "aseel",
};

const ARABIC_CHAR_MAP: Record<string, string> = {
  ا: "a", أ: "a", إ: "e", آ: "a", ى: "a", ة: "a",
  ب: "b", ت: "t", ث: "th", ج: "g", ح: "h", خ: "kh",
  د: "d", ذ: "z", ر: "r", ز: "z", س: "s", ش: "sh",
  ص: "s", ض: "d", ط: "t", ظ: "z", ع: "a", غ: "gh",
  ف: "f", ق: "k", ك: "k", ل: "l", م: "m", ن: "n",
  ه: "h", و: "w", ي: "y", ئ: "y", ؤ: "o", ء: "",
};

function arabicNameToSlug(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "sofra-place";
  const words = trimmed
    .replace(/[^\u0600-\u06FFa-zA-Z0-9\s-]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const converted = words
    .map((w) => {
      if (ARABIC_WORD_MAP[w]) return ARABIC_WORD_MAP[w];
      return w
        .split("")
        .map((ch) => {
          if (/[a-zA-Z0-9-]/.test(ch)) return ch.toLowerCase();
          return ARABIC_CHAR_MAP[ch] ?? "";
        })
        .join("");
    })
    .filter(Boolean)
    .join("-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return converted.length >= 3 ? converted.slice(0, 32) : `sofra-${Math.floor(100 + Math.random() * 900)}`;
}

// Simulated existing restaurant slugs in database
const TAKEN_SLUGS = new Set([
  "nile-grill",
  "sofra-demo",
  "aswan-cafe",
  "cairo-burger",
  "el-hati",
]);

function sanitizeMobileRedirect(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const proto = parsed.protocol.toLowerCase();
    if (proto === "sofraowner:" || proto === "exp:" || proto === "exps:") {
      return trimmed;
    }
    if (proto === "http:" || proto === "https:") {
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1") {
        return trimmed;
      }
    }
    return null;
  } catch {
    return null;
  }
}

const MOBILE_REDIRECT_KEY = "sofra_mobile_redirect_v1";
const MOBILE_INLINE_KEY = "sofra_mobile_inline_v1";
const MOBILE_REDIRECT_TTL_MS = 15 * 60 * 1000;

interface SofraNativeWebViewWindow extends Window {
  ReactNativeWebView?: {
    postMessage?: (message: string) => void;
  };
}

function hasReactNativeWebView(): boolean {
  if (typeof window === "undefined") return false;
  const rn = (window as SofraNativeWebViewWindow).ReactNativeWebView;
  return Boolean(rn && typeof rn.postMessage === "function");
}

function readPersistedMobileInline(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw =
      localStorage.getItem(MOBILE_INLINE_KEY) ||
      sessionStorage.getItem(MOBILE_INLINE_KEY);
    if (!raw) return false;
    try {
      const parsed = JSON.parse(raw) as { active?: boolean; exp?: number };
      if (parsed?.exp && Date.now() > parsed.exp) {
        localStorage.removeItem(MOBILE_INLINE_KEY);
        sessionStorage.removeItem(MOBILE_INLINE_KEY);
        return false;
      }
      return Boolean(parsed?.active);
    } catch {
      return raw === "1";
    }
  } catch {
    return false;
  }
}

function persistMobileInline() {
  if (typeof window === "undefined") return;
  try {
    const payload = JSON.stringify({ active: true, exp: Date.now() + MOBILE_REDIRECT_TTL_MS });
    localStorage.setItem(MOBILE_INLINE_KEY, payload);
    sessionStorage.setItem(MOBILE_INLINE_KEY, payload);
  } catch {
    // ignore
  }
}

function clearPersistedMobileInline() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(MOBILE_INLINE_KEY);
    sessionStorage.removeItem(MOBILE_INLINE_KEY);
  } catch {
    // ignore
  }
}

function postNativeAuthMessage(payload: Record<string, unknown>): boolean {
  if (typeof window === "undefined") return false;
  const rn = (window as SofraNativeWebViewWindow).ReactNativeWebView;
  if (!rn || typeof rn.postMessage !== "function") return false;
  try {
    rn.postMessage(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

function readPersistedMobileRedirect(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      localStorage.getItem(MOBILE_REDIRECT_KEY) ||
      sessionStorage.getItem(MOBILE_REDIRECT_KEY);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as { url?: string; exp?: number };
      if (parsed?.exp && Date.now() > parsed.exp) {
        localStorage.removeItem(MOBILE_REDIRECT_KEY);
        sessionStorage.removeItem(MOBILE_REDIRECT_KEY);
        return null;
      }
      return sanitizeMobileRedirect(parsed?.url);
    } catch {
      return sanitizeMobileRedirect(raw);
    }
  } catch {
    return null;
  }
}

function persistMobileRedirect(uri: string | null) {
  if (typeof window === "undefined" || !uri) return;
  try {
    const payload = JSON.stringify({ url: uri, exp: Date.now() + MOBILE_REDIRECT_TTL_MS });
    localStorage.setItem(MOBILE_REDIRECT_KEY, payload);
    sessionStorage.setItem(MOBILE_REDIRECT_KEY, payload);
  } catch {
    // ignore
  }
}

function clearPersistedMobileRedirect() {
  if (typeof window === "undefined") return;
  try {
    localStorage.removeItem(MOBILE_REDIRECT_KEY);
    sessionStorage.removeItem(MOBILE_REDIRECT_KEY);
  } catch {
    // ignore
  }
}

function buildMobileRedirectUrl(
  baseUri: string,
  params: { token: string; slug: string; name?: string; email?: string }
): string {
  const url = new URL(baseUri);
  url.searchParams.set("token", params.token);
  url.searchParams.set("slug", params.slug);
  if (params.name) url.searchParams.set("name", params.name);
  if (params.email) url.searchParams.set("email", params.email);
  return url.toString();
}

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "login" | "register";
  initialStep?: "form" | "forgot";
  initialPlan?: PlanTier;
  initialBilling?: "monthly" | "yearly";
  fullPage?: boolean;
  mobileRedirect?: string;
  mobileInline?: boolean;
}

export function AuthSubscriptionModal({
  isOpen,
  onClose,
  initialMode = "register",
  initialStep = "form",
  initialPlan = "growth",
  initialBilling = "monthly",
  fullPage = false,
  mobileRedirect: mobileRedirectProp,
  mobileInline: mobileInlineProp = false,
}: Props) {
  const router = useRouter();
  const { restaurant, isAuthenticated, remoteSynced, createNewRestaurant, switchRestaurantState } = useSofra();
  const [storedMobileInline, setStoredMobileInline] = useState<boolean>(() => {
    if (mobileInlineProp) {
      persistMobileInline();
      return true;
    }
    if (typeof window === "undefined") return false;
    try {
      const qsInline = new URLSearchParams(window.location.search).get("mobile_inline");
      if (qsInline === "1") {
        persistMobileInline();
        return true;
      }
    } catch {
      // ignore
    }
    return readPersistedMobileInline() || hasReactNativeWebView();
  });
  const [storedMobileRedirect, setStoredMobileRedirect] = useState<string | null>(() => {
    const fromProp = sanitizeMobileRedirect(mobileRedirectProp);
    if (fromProp) {
      persistMobileRedirect(fromProp);
      return fromProp;
    }
    if (typeof window === "undefined") return null;
    try {
      const qs = new URLSearchParams(window.location.search).get("mobile_redirect");
      const fromQs = sanitizeMobileRedirect(qs);
      if (fromQs) {
        persistMobileRedirect(fromQs);
        return fromQs;
      }
    } catch {
      // ignore
    }
    return readPersistedMobileRedirect();
  });
  const safeMobileRedirect = useMemo(() => {
    const resolved =
      sanitizeMobileRedirect(mobileRedirectProp) ||
      storedMobileRedirect ||
      readPersistedMobileRedirect();
    return resolved;
  }, [mobileRedirectProp, storedMobileRedirect]);
  const safeMobileRedirectRef = React.useRef<string | null>(safeMobileRedirect);
  safeMobileRedirectRef.current = safeMobileRedirect;

  const isMobileInline = useMemo(() => {
    if (mobileInlineProp || storedMobileInline) return true;
    if (typeof window === "undefined") return false;
    return readPersistedMobileInline() || hasReactNativeWebView();
  }, [mobileInlineProp, storedMobileInline]);
  const isMobileInlineRef = React.useRef<boolean>(isMobileInline);
  isMobileInlineRef.current = isMobileInline;

  const checkInlineActiveNow = React.useCallback(() => {
    if (isMobileInlineRef.current) return true;
    if (typeof window === "undefined") return false;
    try {
      if (new URLSearchParams(window.location.search).get("mobile_inline") === "1") {
        return true;
      }
    } catch {
      // ignore
    }
    return readPersistedMobileInline() || hasReactNativeWebView();
  }, []);

  React.useEffect(() => {
    if (safeMobileRedirect) {
      persistMobileRedirect(safeMobileRedirect);
    }
  }, [safeMobileRedirect]);

  React.useEffect(() => {
    if (mobileInlineProp || isMobileInline || hasReactNativeWebView()) {
      persistMobileInline();
      setStoredMobileInline(true);
    }
  }, [mobileInlineProp, isMobileInline]);

  const [mobileUnregisteredEmail, setMobileUnregisteredEmail] = useState<string | null>(null);
  const [mobileHandingOffUrl, setMobileHandingOffUrl] = useState<string | null>(null);
  const [mobileInlinePosting, setMobileInlinePosting] = useState(false);
  const [mobileHandoffBusy, setMobileHandoffBusy] = useState(false);

  const performMobileHandoff = React.useCallback(
    (payload: { token: string; slug: string; name?: string; email?: string }) => {
      const inlineActive = checkInlineActiveNow();
      if (inlineActive && hasReactNativeWebView()) {
        try {
          sessionStorage.removeItem("sofra_auth_draft");
          sessionStorage.removeItem("sofra_switching_account");
          clearPersistedMobileRedirect();
          clearPersistedMobileInline();
        } catch {
          // ignore
        }
        setMobileInlinePosting(true);
        setMobileHandingOffUrl(null);
        postNativeAuthMessage({
          type: "SOFRA_MOBILE_AUTH",
          token: payload.token,
          slug: payload.slug,
          name: payload.name || "",
          email: payload.email || "",
        });
        return true;
      }

      const targetBase =
        safeMobileRedirectRef.current ||
        safeMobileRedirect ||
        readPersistedMobileRedirect();
      if (!targetBase) {
        if (inlineActive) {
          setMobileInlinePosting(true);
          return true;
        }
        return false;
      }
      try {
        sessionStorage.removeItem("sofra_auth_draft");
        sessionStorage.removeItem("sofra_switching_account");
        clearPersistedMobileRedirect();
        clearPersistedMobileInline();
      } catch {
        // ignore
      }
      const targetUrl = buildMobileRedirectUrl(targetBase, payload);
      setMobileHandingOffUrl(targetUrl);
      if (typeof window !== "undefined") {
        // Immediately return to the native app without stalling on the fallback button
        try {
          window.location.replace(targetUrl);
        } catch {
          window.location.href = targetUrl;
        }
        window.setTimeout(() => {
          try {
            window.location.href = targetUrl;
          } catch {
            // ignore
          }
        }, 250);
      }
      return true;
    },
    [checkInlineActiveNow, safeMobileRedirect]
  );

  const [activeOwnerSession, setActiveOwnerSession] = useState<{
    slug: string;
    nameAr: string;
  } | null>(null);
  const [suppressActiveSessionCard, setSuppressActiveSessionCard] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return sessionStorage.getItem("sofra_switching_account") === "1";
    } catch {
      return false;
    }
  });

  const navigateToDashboard = React.useCallback(
    (targetSlug?: string) => {
      try {
        sessionStorage.removeItem("sofra_switching_account");
        if (targetSlug && targetSlug !== "nile-grill") {
          localStorage.setItem("sofra_active_slug", targetSlug);
          localStorage.setItem("sofra_session_role", "owner");
        }
      } catch {
        // ignore
      }
      setSuppressActiveSessionCard(true);
      setActiveOwnerSession(null);
      if (!fullPage) {
        onClose();
        router.replace("/dashboard");
        return;
      }
      if (typeof window !== "undefined") {
        window.location.assign("/dashboard");
      } else {
        router.replace("/dashboard");
      }
    },
    [fullPage, onClose, router]
  );

  React.useEffect(() => {
    if (!fullPage || initialStep === "forgot" || suppressActiveSessionCard) {
      setActiveOwnerSession(null);
      return;
    }
    if (!remoteSynced) return;

    let cancelled = false;
    const clearStaleOwnerKeys = () => {
      try {
        localStorage.removeItem("sofra_active_slug");
        localStorage.removeItem("sofra_active_tenant_slug");
        localStorage.removeItem("sofra_session_role");
        localStorage.removeItem("sofra_os_state_v1");
        localStorage.removeItem("sofra_google_user_v1");
        localStorage.removeItem("sofra_google_access_token");
      } catch {
        // ignore
      }
    };

    let candidateSlug = "";
    try {
      const storedSlug = localStorage.getItem("sofra_active_slug")?.trim() || "";
      const storedRole = localStorage.getItem("sofra_session_role")?.trim() || "";
      if (isAuthenticated && restaurant.slug && restaurant.slug !== "nile-grill") {
        candidateSlug = restaurant.slug;
      } else if (storedSlug && storedSlug !== "nile-grill" && storedRole === "owner") {
        candidateSlug = storedSlug;
      }
    } catch {
      candidateSlug = "";
    }

    if (!candidateSlug) {
      setActiveOwnerSession(null);
      return;
    }

    fetch(`/api/tenant-sync?slug=${encodeURIComponent(candidateSlug)}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.found && data?.authenticated === true && data?.state?.restaurant?.slug) {
          const confirmedSlug = String(data.state.restaurant.slug).trim();
          const confirmedName = String(data.state.restaurant.nameAr || confirmedSlug);
          try {
            localStorage.setItem("sofra_active_slug", confirmedSlug);
            localStorage.setItem("sofra_session_role", "owner");
          } catch {
            // ignore
          }
          setActiveOwnerSession({ slug: confirmedSlug, nameAr: confirmedName });
          if ((safeMobileRedirect || checkInlineActiveNow()) && !mobileUnregisteredEmail) {
            setMobileHandoffBusy(true);
            fetch("/api/auth-restaurant", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "mint-mobile-token", slug: confirmedSlug }),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((minted) => {
                if (cancelled) return;
                if (minted?.ok && minted?.sessionToken && minted?.slug) {
                  performMobileHandoff({
                    token: String(minted.sessionToken),
                    slug: String(minted.slug),
                    name: String(minted.restaurantName || confirmedName),
                    email: String(minted.ownerEmail || ""),
                  });
                }
              })
              .catch(() => {})
              .finally(() => {
                if (!cancelled) setMobileHandoffBusy(false);
              });
          }
        } else {
          clearStaleOwnerKeys();
          setActiveOwnerSession(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActiveOwnerSession(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    fullPage,
    initialStep,
    suppressActiveSessionCard,
    isAuthenticated,
    remoteSynced,
    restaurant.slug,
    safeMobileRedirect,
    checkInlineActiveNow,
    mobileUnregisteredEmail,
    performMobileHandoff,
  ]);

  const [mode, setMode] = useState<"login" | "register">(initialMode);
  const [step, setStep] = useState<"form" | "otp" | "payment" | "forgot">(initialStep);
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap>(DEFAULT_PLATFORM_PLANS);
  const [billing, setBilling] = useState<"monthly" | "yearly">(initialBilling);

  const [nameAr, setNameAr] = useState("");
  const [city, setCity] = useState(restaurant.city || "أسوان");
  const [cityOpen, setCityOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const passwordInputRef = React.useRef<HTMLInputElement | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [dupField, setDupField] = useState<"phone" | "email" | "both" | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);
  const [googleSession, setGoogleSession] = useState<{
    email: string;
    name?: string;
    token?: string;
  } | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);

  // Email OTP Verification State
  const [otpCode, setOtpCode] = useState("");
  const [otpToken, setOtpToken] = useState("");
  const [otpExpiresAt, setOtpExpiresAt] = useState(0);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpDemoHint, setOtpDemoHint] = useState<string | null>(null);
  const [otpSending, setOtpSending] = useState(false);
  const [otpVerifying, setOtpVerifying] = useState(false);
  const [verifiedSlug, setVerifiedSlug] = useState("");

  // Forgot Password State
  const [forgotToken, setForgotToken] = useState("");
  const [forgotExpiresAt, setForgotExpiresAt] = useState(0);
  const [forgotCode, setForgotCode] = useState("");
  const [forgotNewPass, setForgotNewPass] = useState("");
  const [forgotDemoHint, setForgotDemoHint] = useState<string | null>(null);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSuccess, setForgotSuccess] = useState<string | null>(null);
  const [forgotSending, setForgotSending] = useState(false);

  // Payment Step State
  const [payMethod, setPayMethod] = useState<"instapay" | "wallet">("instapay");
  const [txRef, setTxRef] = useState("");
  const [payScreenshot, setPayScreenshot] = useState<string>("");
  const [paySubmitting, setPaySubmitting] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [copiedPayNum, setCopiedPayNum] = useState(false);
  const [signupCouponCode, setSignupCouponCode] = useState("");
  const [signupCouponApplied, setSignupCouponApplied] = useState<{
    code: string;
    discountType: "percent" | "fixed";
    discountPercent: number;
    discountAmountEgp: number;
  } | null>(null);
  const [signupCouponError, setSignupCouponError] = useState<string | null>(null);
  const [signupCouponLoading, setSignupCouponLoading] = useState(false);
  const [platformCfg, setPlatformCfg] = useState({
    instapayNumber: INSTAPAY_NUMBER,
    walletNumber: DEV_WHATSAPP,
    instapayHandle: "",
    paymentName: OWNER_NAME_AR,
    allowRegistrations: true,
  });

  const handleGoogleOwnerLogin = React.useCallback(
    async (tokenOverride?: string) => {
      const token =
        tokenOverride ||
        googleSession?.token ||
        (typeof window !== "undefined" ? localStorage.getItem("sofra_google_access_token") || "" : "");
      if (!token) {
        const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
        if (!supaUrl) {
          setFormError("خدمة Google OAuth غير مهيأة حالياً");
          return;
        }
        const activeMobileTarget =
          safeMobileRedirectRef.current || safeMobileRedirect || readPersistedMobileRedirect();
        const activeInline = checkInlineActiveNow();
        if (activeMobileTarget) {
          persistMobileRedirect(activeMobileTarget);
        }
        if (activeInline) {
          persistMobileInline();
        }
        try {
          sessionStorage.setItem(
            "sofra_auth_draft",
            JSON.stringify({
              mode: "login",
              plan,
              billing,
              autoGoogleLogin: true,
              ...(activeMobileTarget ? { mobileRedirect: activeMobileTarget } : {}),
              ...(activeInline ? { mobileInline: true } : {}),
            })
          );
        } catch {
          // ignore
        }
        const redirectUrlObj = new URL(window.location.pathname, window.location.origin);
        if (window.location.search) {
          redirectUrlObj.search = window.location.search;
        }
        if (activeMobileTarget && !redirectUrlObj.searchParams.get("mobile_redirect")) {
          redirectUrlObj.searchParams.set("mobile_redirect", activeMobileTarget);
        }
        if (activeInline && !redirectUrlObj.searchParams.get("mobile_inline")) {
          redirectUrlObj.searchParams.set("mobile_inline", "1");
        }
        const redirectTo = redirectUrlObj.toString();
        window.location.href = `${supaUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
          redirectTo
        )}`;
        return;
      }

      setGoogleLoading(true);
      setFormError(null);
      setMobileUnregisteredEmail(null);
      try {
        const res = await fetch("/api/auth-restaurant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "google-login", accessToken: token }),
        });
        const data = await res.json();
        if (res.ok && data.ok && data.state) {
          if (
            (checkInlineActiveNow() || safeMobileRedirectRef.current || readPersistedMobileRedirect()) &&
            data.sessionToken &&
            data.slug
          ) {
            performMobileHandoff({
              token: String(data.sessionToken),
              slug: String(data.slug),
              name: String(data.restaurantName || data.state.restaurant?.nameAr || data.slug),
              email: String(data.ownerEmail || data.state.restaurant?.ownerEmail || ""),
            });
            return;
          }
          clearLastGuestMenu();
          rotateDeviceSessionId();
          switchRestaurantState(data.state);
          try {
            writeStaffLock(null);
            localStorage.setItem("sofra_active_slug", data.state.restaurant.slug);
            localStorage.setItem("sofra_session_role", "owner");
            sessionStorage.setItem("sofra_welcome_intro", "1");
            sessionStorage.setItem(JUST_LOGGED_IN_KEY, "1");
            if (data.mustChangePassword) {
              sessionStorage.setItem("sofra_must_change_password", "1");
            } else {
              sessionStorage.removeItem("sofra_must_change_password");
            }
          } catch {
            // ignore
          }
          navigateToDashboard(data.state.restaurant.slug);
          return;
        }
        if (res.status === 401) {
          // Token expired (>1h): clear stale token and seamlessly start fresh Google OAuth
          try {
            localStorage.removeItem("sofra_google_access_token");
          } catch {
            // ignore
          }
          setGoogleSession((prev) => (prev ? { email: prev.email, name: prev.name } : null));
          const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
          if (supaUrl && !tokenOverride) {
            const activeMobileTarget =
              safeMobileRedirectRef.current || safeMobileRedirect || readPersistedMobileRedirect();
            const activeInline = checkInlineActiveNow();
            if (activeMobileTarget) {
              persistMobileRedirect(activeMobileTarget);
            }
            if (activeInline) {
              persistMobileInline();
            }
            try {
              sessionStorage.setItem(
                "sofra_auth_draft",
                JSON.stringify({
                  mode: "login",
                  plan,
                  billing,
                  autoGoogleLogin: true,
                  ...(activeMobileTarget ? { mobileRedirect: activeMobileTarget } : {}),
                  ...(activeInline ? { mobileInline: true } : {}),
                })
              );
            } catch {
              // ignore
            }
            const redirectUrlObj = new URL(window.location.pathname, window.location.origin);
            if (window.location.search) {
              redirectUrlObj.search = window.location.search;
            }
            if (activeMobileTarget && !redirectUrlObj.searchParams.get("mobile_redirect")) {
              redirectUrlObj.searchParams.set("mobile_redirect", activeMobileTarget);
            }
            if (activeInline && !redirectUrlObj.searchParams.get("mobile_inline")) {
              redirectUrlObj.searchParams.set("mobile_inline", "1");
            }
            const redirectTo = redirectUrlObj.toString();
            window.location.href = `${supaUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
              redirectTo
            )}`;
            return;
          }
        }
        if (res.status === 404 && data.notRegistered) {
          if (safeMobileRedirectRef.current || checkInlineActiveNow()) {
            setMobileUnregisteredEmail(String(data.email || "Google"));
            setFormError(null);
            return;
          }
          if (data.email) setEmail(data.email);
          setMode("register");
          setFormError(
            `حساب Google (${data.email || ""}) مش مسجل بمطعم لسه — كمل بيانات مطعمك هنا وإيميلك اتوثق بالفعل!`
          );
          return;
        }
        setFormError(data.error || "تعذر تسجيل الدخول بحساب Google");
      } catch {
        setFormError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
      } finally {
        setGoogleLoading(false);
      }
    },
    [
      billing,
      checkInlineActiveNow,
      googleSession?.token,
      navigateToDashboard,
      performMobileHandoff,
      plan,
      safeMobileRedirect,
      switchRestaurantState,
    ]
  );

  const handleGoogleLoginRef = React.useRef(handleGoogleOwnerLogin);
  handleGoogleLoginRef.current = handleGoogleOwnerLogin;

  const startGoogleRegisterOAuth = () => {
    const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!supaUrl) {
      setFormError("خدمة Google OAuth غير مهيأة حالياً");
      return;
    }
    try {
      sessionStorage.setItem(
        "sofra_auth_draft",
        JSON.stringify({
          mode: "register",
          plan,
          billing,
          nameAr,
          city,
          phone,
          password,
        })
      );
    } catch {
      // ignore
    }
    const redirectTo = window.location.origin + window.location.pathname + window.location.search;
    window.location.href = `${supaUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
      redirectTo
    )}`;
  };

  // Sync browser autofill values into React state so password strength indicators update immediately
  React.useEffect(() => {
    if (!isOpen || step !== "form") return;
    const syncAutofill = () => {
      const val = passwordInputRef.current?.value;
      if (typeof val === "string" && val && val !== password) {
        setPassword(val);
      }
    };
    const t1 = setTimeout(syncAutofill, 150);
    const t2 = setTimeout(syncAutofill, 600);
    const el = passwordInputRef.current;
    el?.addEventListener("animationstart", syncAutofill);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      el?.removeEventListener("animationstart", syncAutofill);
    };
  }, [isOpen, mode, step, password]);

  React.useEffect(() => {
    if (isOpen) {
      let effectiveMode = initialMode;
      setMode(initialMode);
      setPlan(initialPlan);
      setBilling(initialBilling);
      setStep(initialStep);
      setPayError(null);
      setFormError(null);
      setOtpError(null);
      setOtpCode("");
      setOtpDemoHint(null);

      // Restore draft if returning from Google OAuth redirect
      let autoLoginAfterRestore = false;
      try {
        const rawDraft = sessionStorage.getItem("sofra_auth_draft");
        if (rawDraft) {
          const draft = JSON.parse(rawDraft) as {
            mode?: "login" | "register";
            plan?: PlanTier;
            billing?: "monthly" | "yearly";
            nameAr?: string;
            city?: string;
            phone?: string;
            password?: string;
            autoGoogleLogin?: boolean;
            mobileRedirect?: string;
            mobileInline?: boolean;
          };
          if (draft.mode) {
            effectiveMode = draft.mode;
            setMode(draft.mode);
          }
          if (draft.plan) setPlan(draft.plan);
          if (draft.billing) setBilling(draft.billing);
          if (draft.nameAr) setNameAr(draft.nameAr);
          if (draft.city) setCity(draft.city);
          if (draft.phone) setPhone(draft.phone);
          if (draft.password) setPassword(draft.password);
          const restoredMobile =
            sanitizeMobileRedirect(draft.mobileRedirect) || readPersistedMobileRedirect();
          if (restoredMobile) {
            safeMobileRedirectRef.current = restoredMobile;
            setStoredMobileRedirect(restoredMobile);
            persistMobileRedirect(restoredMobile);
          }
          if (draft.mobileInline || readPersistedMobileInline() || hasReactNativeWebView()) {
            isMobileInlineRef.current = true;
            setStoredMobileInline(true);
            persistMobileInline();
          }
          autoLoginAfterRestore = Boolean(draft.autoGoogleLogin);
          sessionStorage.removeItem("sofra_auth_draft");
        }
      } catch {
        // ignore
      }

      // Check URL / localStorage fallback even if sessionStorage was wiped during OAuth redirect
      const fallbackMobile =
        safeMobileRedirectRef.current || readPersistedMobileRedirect();
      if (fallbackMobile && !safeMobileRedirectRef.current) {
        safeMobileRedirectRef.current = fallbackMobile;
        setStoredMobileRedirect(fallbackMobile);
      }
      if ((readPersistedMobileInline() || hasReactNativeWebView()) && !isMobileInlineRef.current) {
        isMobileInlineRef.current = true;
        setStoredMobileInline(true);
      }

      // Check OAuth hash token only when actively returning from Google Sign-In in this session
      const applyGoogleSession = (gEmail: string, gName?: string, gToken?: string) => {
        if (!gEmail) return;
        setGoogleSession({ email: gEmail.toLowerCase(), name: gName, token: gToken });
        if (effectiveMode === "register") {
          setEmail(gEmail.toLowerCase());
        }
        if (autoLoginAfterRestore && gToken) {
          handleGoogleLoginRef.current(gToken);
        } else if (
          (isMobileInlineRef.current ||
            readPersistedMobileInline() ||
            hasReactNativeWebView() ||
            safeMobileRedirectRef.current ||
            readPersistedMobileRedirect()) &&
          gToken &&
          effectiveMode === "login"
        ) {
          handleGoogleLoginRef.current(gToken);
        }
      };

      const hash = window.location.hash;
      const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const supaKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
      if (hash && hash.includes("access_token=") && supaUrl && supaKey) {
        const token = new URLSearchParams(hash.replace(/^#/, "")).get("access_token");
        if (token) {
          fetch(`${supaUrl}/auth/v1/user`, {
            headers: { apikey: supaKey, Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((u) => {
              if (u?.email) {
                const uObj = {
                  email: String(u.email).toLowerCase(),
                  name: u.user_metadata?.full_name || String(u.email).split("@")[0],
                  avatar: u.user_metadata?.avatar_url,
                };
                localStorage.setItem("sofra_google_user_v1", JSON.stringify(uObj));
                localStorage.setItem("sofra_google_access_token", token);
                applyGoogleSession(uObj.email, uObj.name, token);
                window.history.replaceState(null, "", window.location.pathname + window.location.search);
              }
            })
            .catch(() => {});
        }
      }

      fetch("/api/platform-config", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => {
          if (d?.platformPlans) {
            setPlatformPlans({
              free: { ...DEFAULT_PLATFORM_PLANS.free, ...(d.platformPlans.free || {}) },
              growth: { ...DEFAULT_PLATFORM_PLANS.growth, ...(d.platformPlans.growth || {}) },
              business: { ...DEFAULT_PLATFORM_PLANS.business, ...(d.platformPlans.business || {}) },
            });
          }
          if (d?.instapayNumber || d?.walletNumber) {
            setPlatformCfg({
              instapayNumber: d.instapayNumber || INSTAPAY_NUMBER,
              walletNumber: d.walletNumber || DEV_WHATSAPP,
              instapayHandle: d.instapayHandle || "",
              paymentName: d.paymentName || OWNER_NAME_AR,
              allowRegistrations: d.allowRegistrations !== false,
            });
          }
        })
        .catch(() => {});

      const onGoogleLoginEvt = (ev: Event) => {
        const detail = (ev as CustomEvent<{ email?: string; name?: string; token?: string }>).detail;
        if (detail?.email) {
          applyGoogleSession(detail.email, detail.name, detail.token);
        }
      };
      window.addEventListener("sofra:google-login", onGoogleLoginEvt);
      return () => window.removeEventListener("sofra:google-login", onGoogleLoginEvt);
    }
  }, [isOpen, initialMode, initialPlan, initialBilling]);

  const planPrices = {
    free: {
      monthly: platformPlans.free.monthlyPrice,
      yearlyPerMonth: platformPlans.free.yearlyPerMonth,
      yearlyTotal: platformPlans.free.yearlyTotal,
      label: platformPlans.free.label || "Sofra-Starter",
      badge: platformPlans.free.badge || "FREE",
    },
    growth: {
      monthly: platformPlans.growth.monthlyPrice,
      yearlyPerMonth: platformPlans.growth.yearlyPerMonth,
      yearlyTotal: platformPlans.growth.yearlyTotal,
      label: platformPlans.growth.label || "سُفرة PRO",
      badge: platformPlans.growth.badge || "PRO",
    },
    business: {
      monthly: platformPlans.business.monthlyPrice,
      yearlyPerMonth: platformPlans.business.yearlyPerMonth,
      yearlyTotal: platformPlans.business.yearlyTotal,
      label: platformPlans.business.label || "سُفرة ULTRA",
      badge: platformPlans.business.badge || "ULTRA",
    },
  };

  const currentPlanInfo = planPrices[plan];
  const amountDue =
    plan === "free"
      ? 0
      : billing === "monthly"
      ? currentPlanInfo.monthly
      : currentPlanInfo.yearlyTotal;

  const discountedAmountDue = useMemo(() => {
    if (!signupCouponApplied || amountDue <= 0) return amountDue;
    if (
      signupCouponApplied.discountType === "fixed" &&
      signupCouponApplied.discountAmountEgp > 0
    ) {
      return Math.max(0, amountDue - signupCouponApplied.discountAmountEgp);
    }
    return Math.max(
      0,
      Math.round(amountDue * (1 - signupCouponApplied.discountPercent / 100))
    );
  }, [amountDue, signupCouponApplied]);

  const attributeReferralIfPresent = async (slug: string) => {
    try {
      const refCode =
        sessionStorage.getItem("sofra_ref_code")?.trim().toUpperCase() || "";
      if (!refCode || !/^[A-Z0-9_-]{2,32}$/.test(refCode)) return;
      const res = await fetch("/api/platform-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "track-referral",
          code: refCode,
          tenantSlug: slug,
        }),
      });
      if (res.ok) {
        sessionStorage.removeItem("sofra_ref_code");
      }
    } catch {
      // non-blocking referral attribution
    }
  };

  const cleanSlug = useMemo(() => {
    const base = arabicNameToSlug(nameAr);
    if (!TAKEN_SLUGS.has(base)) return base;
    for (let i = 2; i <= 99; i++) {
      const candidate = `${base}-${i}`;
      if (!TAKEN_SLUGS.has(candidate)) return candidate;
    }
    return `${base}-${Math.floor(100 + Math.random() * 900)}`;
  }, [nameAr]);

  const hasUpper = /[A-Z]/.test(password);
  const hasLower = /[a-z]/.test(password);
  const hasDigit = /[0-9]/.test(password);
  const hasMinLen = password.length >= 8;
  const isStrongPassword = hasUpper && hasLower && hasDigit && hasMinLen;

  const filteredGovs = EGYPT_GOVERNORATES.filter((g) => g.includes(citySearch.trim()));

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    setFormError(null);
    setDupField(null);

    if (mode === "login") {
      setLoginLoading(true);
      try {
        const res = await fetch("/api/auth-restaurant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.state) {
          setFormError(data.error || "البريد الإلكتروني أو كلمة المرور غير صحيحة");
          return;
        }
        if (
          (checkInlineActiveNow() ||
            safeMobileRedirect ||
            safeMobileRedirectRef.current ||
            readPersistedMobileRedirect()) &&
          data.sessionToken &&
          data.slug
        ) {
          performMobileHandoff({
            token: String(data.sessionToken),
            slug: String(data.slug),
            name: String(data.restaurantName || data.state.restaurant?.nameAr || data.slug),
            email: String(data.ownerEmail || data.state.restaurant?.ownerEmail || email.trim()),
          });
          return;
        }
        rotateDeviceSessionId();
        switchRestaurantState(data.state);
        try {
          writeStaffLock(null);
          localStorage.setItem("sofra_active_slug", data.state.restaurant.slug);
          localStorage.setItem("sofra_session_role", "owner");
          sessionStorage.setItem("sofra_welcome_intro", "1");
          sessionStorage.setItem(JUST_LOGGED_IN_KEY, "1");
          if (data.mustChangePassword) {
            sessionStorage.setItem("sofra_must_change_password", "1");
          } else {
            sessionStorage.removeItem("sofra_must_change_password");
          }
        } catch {
          // ignore
        }
        navigateToDashboard(data.state.restaurant.slug);
      } catch {
        setFormError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
      } finally {
        setLoginLoading(false);
      }
      return;
    }

    // Registration validations: platform registration toggle + 11-digit Egyptian phone + valid email + strong password + duplicate check
    if (!termsAccepted) {
      setFormError("يرجى الموافقة على الشروط والأحكام وسياسة الخصوصية للمتابعة");
      return;
    }
    if (!platformCfg.allowRegistrations) {
      setFormError("التسجيل للمطاعم الجديدة مغلق مؤقتاً من إدارة المنصة — تواصل مع الإدارة.");
      return;
    }
    const cleanPhoneInput = phone.replace(/\D/g, "");
    if (!/^01[0125]\d{8}$/.test(cleanPhoneInput)) {
      setDupField("phone");
      setFormError("رقم الموبايل غير صحيح — يرجى إدخال 11 رقماً تبدأ بـ 010 أو 011 أو 012 أو 015");
      return;
    }
    const cleanEmailInput = email.trim().toLowerCase();
    if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(cleanEmailInput)) {
      setDupField("email");
      setFormError("البريد الإلكتروني غير صحيح — لازم تكتب الإيميل كامل مثل example@gmail.com");
      return;
    }
    if (!isStrongPassword) {
      setFormError("كلمة المرور لازم تحتوي على 8 أحرف على الأقل: حرف كبير (A-Z) وحرف صغير (a-z) ورقم (0-9)");
      return;
    }

    setLoginLoading(true);
    try {
      const dupRes = await fetch("/api/auth-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "check-duplicate",
          email: email.trim().toLowerCase(),
          phone: phone.trim(),
        }),
      });
      const dupData = await dupRes.json();
      if (!dupRes.ok || !dupData.ok) {
        setDupField(dupData.field || null);
        setFormError(dupData.error || "رقم الموبايل أو البريد الإلكتروني مسجل بالفعل");
        return;
      }
    } catch {
      // proceed if network check fails
    } finally {
      setLoginLoading(false);
    }

    let finalSlug = cleanSlug;
    try {
      const checkRes = await fetch(`/api/tenant-sync?slug=${encodeURIComponent(finalSlug)}`, {
        cache: "no-store",
      });
      const checkData = await checkRes.json();
      if (checkData?.found) {
        finalSlug = `${cleanSlug}-${Math.floor(10 + Math.random() * 89)}`;
      }
    } catch {
      // fallback to cleanSlug
    }

    const isGoogleVerifiedEmail =
      Boolean(googleSession?.email) &&
      cleanEmailInput === googleSession!.email.toLowerCase();

    if (isGoogleVerifiedEmail) {
      const cleanPhone = phone.replace(/\D/g, "").replace(/^0020/, "0").replace(/^20(?=1\d{9}$)/, "0");
      setVerifiedSlug(finalSlug);
      if (plan === "free") {
        const synced = await createNewRestaurant({
          nameAr: nameAr.trim() || "مطعم سُفرة",
          slug: finalSlug,
          city,
          plan: "free",
          ownerEmail: cleanEmailInput,
          ownerPhone: cleanPhone || phone.trim(),
          ownerPassword: password,
        });
        if (!synced) {
          setFormError("تعذر حفظ المطعم على السيرفر — تأكد من الإنترنت وحاول مرة أخرى.");
          return;
        }
        void attributeReferralIfPresent(finalSlug);
        try {
          sessionStorage.setItem("sofra_welcome_intro", "1");
        } catch {
          // ignore
        }
        navigateToDashboard(finalSlug);
      } else {
        setStep("payment");
      }
      return;
    }

    setLoginLoading(true);
    try {
      const otpRes = await fetch("/api/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          email: cleanEmailInput,
          restaurantName: nameAr.trim() || "مطعم سُفرة",
        }),
      });
      const otpData = await otpRes.json();
      if (!otpRes.ok || !otpData.ok) {
        setFormError(otpData.error || "تعذر إرسال كود التحقق للإيميل");
        return;
      }
      setVerifiedSlug(finalSlug);
      setOtpToken(otpData.token);
      setOtpExpiresAt(otpData.expiresAt);
      setOtpDemoHint(otpData.demoCode || null);
      setOtpCode("");
      setOtpError(null);
      setStep("otp");
    } catch {
      setFormError("تعذر الاتصال بخدمة التحقق من البريد الإلكتروني");
    } finally {
      setLoginLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setOtpSending(true);
    setOtpError(null);
    try {
      const otpRes = await fetch("/api/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "send",
          email: email.trim().toLowerCase(),
          restaurantName: nameAr.trim() || "مطعم سُفرة",
        }),
      });
      const otpData = await otpRes.json();
      if (!otpRes.ok || !otpData.ok) {
        setOtpError(otpData.error || "تعذر إعادة إرسال الكود");
        return;
      }
      setOtpToken(otpData.token);
      setOtpExpiresAt(otpData.expiresAt);
      setOtpDemoHint(otpData.demoCode || null);
    } finally {
      setOtpSending(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setOtpError(null);
    setOtpVerifying(true);
    try {
      const res = await fetch("/api/email-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "verify",
          email: email.trim().toLowerCase(),
          code: otpCode.trim(),
          token: otpToken,
          expiresAt: otpExpiresAt,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setOtpError(data.error || "كود التحقق غير صحيح");
        return;
      }

      const cleanPhone = phone.replace(/\D/g, "").replace(/^0020/, "0").replace(/^20(?=1\d{9}$)/, "0");
      const targetSlug = verifiedSlug || cleanSlug;
      if (plan === "free") {
        const synced = await createNewRestaurant({
          nameAr: nameAr.trim() || "مطعم سُفرة",
          slug: targetSlug,
          city,
          plan: "free",
          ownerEmail: email.trim().toLowerCase(),
          ownerPhone: cleanPhone || phone.trim(),
          ownerPassword: password,
        });
        if (!synced) {
          setOtpError("تعذر حفظ المطعم على السيرفر — تأكد من الإنترنت وحاول مرة أخرى.");
          return;
        }
        void attributeReferralIfPresent(targetSlug);
        try {
          sessionStorage.setItem("sofra_welcome_intro", "1");
        } catch {
          // ignore
        }
        navigateToDashboard(targetSlug);
      } else {
        setStep("payment");
      }
    } catch {
      setOtpError("تعذر التحقق من الكود، حاول مرة أخرى");
    } finally {
      setOtpVerifying(false);
    }
  };

  const handleForgotSend = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotSuccess(null);
    setForgotSending(true);
    try {
      const res = await fetch("/api/auth-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "forgot-send", email: email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "تعذر إرسال كود الاسترداد");
        return;
      }
      setForgotToken(data.token);
      setForgotExpiresAt(data.expiresAt);
      setForgotDemoHint(data.demoCode || null);
      setForgotCode("");
      setForgotNewPass("");
    } catch {
      setForgotError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
    } finally {
      setForgotSending(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    const cleanCode = forgotCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setForgotError("يرجى إدخال كود الاسترداد المكون من 6 أرقام.");
      return;
    }
    if (
      forgotNewPass.length < 8 ||
      !/[A-Z]/.test(forgotNewPass) ||
      !/[a-z]/.test(forgotNewPass) ||
      !/[0-9]/.test(forgotNewPass)
    ) {
      setForgotError("كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف على الأقل (حرف كبير + صغير + رقم).");
      return;
    }
    if (!forgotToken || !forgotExpiresAt) {
      setForgotError("انتهت جلسة الاسترداد — اضغط إعادة إرسال الكود.");
      return;
    }
    setForgotSending(true);
    try {
      const res = await fetch("/api/auth-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "forgot-reset",
          email: email.trim().toLowerCase(),
          code: cleanCode,
          token: forgotToken,
          expiresAt: forgotExpiresAt,
          newPassword: forgotNewPass,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "تعذر تحديث كلمة المرور");
        return;
      }
      setPassword(forgotNewPass);
      setForgotToken("");
      setForgotExpiresAt(0);
      setForgotCode("");
      setForgotNewPass("");
      setForgotDemoHint(null);
      setForgotSuccess("تم تحديث كلمة المرور بنجاح ✓ يمكنك تسجيل الدخول الآن");
      setMode("login");
      setStep("form");
    } catch {
      setForgotError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
    } finally {
      setForgotSending(false);
    }
  };

  const handleForgotGoogleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const token =
      googleSession?.token ||
      (typeof window !== "undefined" ? localStorage.getItem("sofra_google_access_token") || "" : "");
    if (!token) {
      setForgotError("يرجى تسجيل الدخول بحساب Google أولاً أو استخدام كود البريد الإلكتروني");
      return;
    }
    if (
      forgotNewPass.length < 8 ||
      !/[A-Z]/.test(forgotNewPass) ||
      !/[a-z]/.test(forgotNewPass) ||
      !/[0-9]/.test(forgotNewPass)
    ) {
      setForgotError("كلمة المرور الجديدة يجب أن تحتوي على 8 أحرف على الأقل (حرف كبير + صغير + رقم).");
      return;
    }
    setForgotError(null);
    setForgotSending(true);
    try {
      const res = await fetch("/api/auth-restaurant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "forgot-reset-google",
          accessToken: token,
          newPassword: forgotNewPass,
        }),
      });
      const data = await res.json();
      if (res.status === 401) {
        try {
          localStorage.removeItem("sofra_google_access_token");
        } catch {
          // ignore
        }
        setGoogleSession((prev) => (prev ? { email: prev.email, name: prev.name } : null));
        setForgotError("انتهت جلسة Google — اضغط «إرسال كود الاسترداد» لاستلام كود على بريدك.");
        return;
      }
      if (!res.ok || !data.ok) {
        setForgotError(data.error || "تعذر تحديث كلمة المرور");
        return;
      }
      if (data.email) setEmail(data.email);
      setPassword(forgotNewPass);
      setForgotNewPass("");
      setForgotSuccess("تم تحديث كلمة المرور عبر Google بنجاح ✓ يمكنك تسجيل الدخول الآن");
      setMode("login");
      setStep("form");
    } catch {
      setForgotError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
    } finally {
      setForgotSending(false);
    }
  };

  const handleConfirmPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (paySubmitting) return;
    if (txRef.trim().length < 4) {
      setPayError("يرجى إدخال رقم العملية / الرقم المحول منه لتسجيل الطلب");
      return;
    }
    setPayError(null);
    setPaySubmitting(true);
    try {
      const restName = nameAr.trim() || "مطعم سُفرة";
      const cleanPhone = phone.replace(/\D/g, "").replace(/^0020/, "0").replace(/^20(?=1\d{9}$)/, "0");
      const targetSlug = verifiedSlug || cleanSlug;

      const synced = await createNewRestaurant({
        nameAr: restName,
        slug: targetSlug,
        city,
        plan: "free",
        ownerEmail: email.trim().toLowerCase(),
        ownerPhone: cleanPhone || phone.trim(),
        ownerPassword: password,
      });
      if (!synced) {
        setPayError("تعذر حفظ حساب المطعم على السيرفر — تأكد من الإنترنت وحاول مرة أخرى.");
        return;
      }
      void attributeReferralIfPresent(targetSlug);

      const billRes = await fetch("/api/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: targetSlug,
          restaurantName: restName,
          ownerEmail: email.trim().toLowerCase(),
          ownerPhone: cleanPhone || phone.trim(),
          targetPlan: plan,
          billingCycle: billing,
          months: billing === "yearly" ? 12 : 1,
          amountEgp: discountedAmountDue,
          couponCode: signupCouponApplied?.code || undefined,
          paymentMethod: payMethod,
          txRef: txRef.trim(),
          screenshotDataUrl: payScreenshot || undefined,
        }),
      });
      const billData = await billRes.json().catch(() => ({}));
      if (!billRes.ok || !billData.ok) {
        setPayError(billData.error || "تعذر تسجيل طلب التحويل على السيرفر — حاول مرة أخرى.");
        return;
      }

      const methodLabel = payMethod === "instapay" ? "إنستاباي (InstaPay)" : "فودافون كاش";
      const waText = `أهلاً إدارة سُفرة، قمت بتحويل اشتراك باقة (${currentPlanInfo.label} - ${
        billing === "yearly" ? "سنوي" : "شهري"
      }) بمبلغ ${discountedAmountDue.toLocaleString()} ج.م عبر ${methodLabel}.\n\nاسم المطعم: ${restName}\nالرابط: /m/${targetSlug}\nرقم الموبايل: ${cleanPhone || phone.trim()}\nرقم المرجع/التحويل: ${txRef.trim()}\n\nتم رفع الطلب بالموقع ومرفق السكرين لتفعيل الباقة.`;
      window.open(`https://wa.me/${DEV_WHATSAPP_INTL}?text=${encodeURIComponent(waText)}`, "_blank");
      try {
        writeStaffLock(null);
        localStorage.setItem("sofra_active_slug", targetSlug);
        localStorage.setItem("sofra_session_role", "owner");
        sessionStorage.setItem("sofra_welcome_intro", "1");
        sessionStorage.setItem(JUST_LOGGED_IN_KEY, "1");
      } catch {
        // ignore
      }
      navigateToDashboard(targetSlug);
    } finally {
      setPaySubmitting(false);
    }
  };

  const cardBody = (
          <motion.div
            initial={{ scale: fullPage ? 0.98 : 0.94, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: fullPage ? 0.98 : 0.94, y: 16, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className={`no-scrollbar relative w-full ${
              mode === "register" ? "max-w-xl" : "max-w-lg"
            } ${
              fullPage
                ? "px-5 sm:px-8 pb-6 sm:pb-8 pt-6 bg-[#0E1016]/90 shadow-[0_30px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)]"
                : "max-h-[92dvh] overflow-y-auto px-4 sm:px-6 pb-4 sm:pb-6 pt-0 bg-[#0E1016]/95 shadow-[0_30px_90px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.1)]"
            } rounded-3xl backdrop-blur-2xl border border-white/15 text-zinc-100`}
          >
            {/* Header & Top Tabs */}
            <div
              className={
                fullPage
                  ? "pb-4 border-b border-white/10 mb-4"
                  : "sticky top-0 z-20 -mx-4 sm:-mx-6 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 bg-[#0E1016]/95 backdrop-blur-xl border-b border-white/10 mb-3"
              }
            >
              {!fullPage && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="absolute top-4 left-4 rounded-full bg-white/10 p-2 text-zinc-400 hover:bg-white/20 hover:text-white transition"
                >
                  <X className="h-4 w-4" />
                </button>
              )}

              {/* Compact Brand Header (in fullPage, top header already renders SofraWordmark) */}
              <div className={`flex items-center gap-3 mb-3 ${fullPage ? "" : "pl-9"}`}>
                {!fullPage && <SofraBrandLogo className="h-10 w-10 sm:h-11 sm:w-11 shrink-0" />}
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-lg font-black text-white truncate">
                    {step === "payment"
                      ? "تأكيد الدفع وتفعيل الاشتراك"
                      : step === "otp"
                      ? "تأكيد البريد الإلكتروني (OTP)"
                      : step === "forgot"
                      ? "استرداد كلمة المرور"
                      : mode === "register"
                      ? "إنشاء حساب مطعم أو كافيه جديد"
                      : "تسجيل الدخول للوحة التحكم"}
                  </h2>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {step === "payment"
                      ? `${currentPlanInfo.label} — ${
                          billing === "yearly" ? "اشتراك سنوي (خصم 20%)" : "اشتراك شهري"
                        }`
                      : "منظومة سُفرة السحابية لإدارة المطاعم والكافيهات"}
                  </p>
                </div>
              </div>

              {step === "form" && (
                <div className="grid grid-cols-2 rounded-xl bg-white/5 p-1 border border-white/10 text-[11px] font-bold">
                  <button
                    type="button"
                    onClick={() => setMode("register")}
                    className={`rounded-lg py-2 transition ${
                      mode === "register"
                        ? "bg-amber-500 text-zinc-950 font-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    مطعم / كافيه جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className={`rounded-lg py-2 transition ${
                      mode === "login"
                        ? "bg-amber-500 text-zinc-950 font-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    دخول المدير
                  </button>
                </div>
              )}
            </div>

            {step === "form" ? (
              <>
                <form onSubmit={handleFormSubmit} autoComplete="off" className="space-y-2.5">
                  {mode === "register" && (
                    <>
                      {/* Compact 3-Square Plan Selector (Always 1 Horizontal Row even on Mobile) */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-zinc-300">اختر الباقة</label>
                          <div className="flex rounded-lg bg-white/5 p-0.5 border border-white/10 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setBilling("monthly")}
                              className={`rounded-md px-2.5 py-0.5 transition ${
                                billing === "monthly" ? "bg-amber-500 text-zinc-950 font-black" : "text-zinc-400"
                              }`}
                            >
                              شهري
                            </button>
                            <button
                              type="button"
                              onClick={() => setBilling("yearly")}
                              className={`rounded-md px-2.5 py-0.5 transition ${
                                billing === "yearly" ? "bg-amber-500 text-zinc-950 font-black" : "text-zinc-400"
                              }`}
                            >
                              سنوي (-20%)
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                          {(["free", "growth", "business"] as PlanTier[]).map((tier) => {
                            const info = planPrices[tier];
                            const selected = plan === tier;
                            const yearlySavings = Math.max(0, info.monthly * 12 - info.yearlyTotal);
                            return (
                              <button
                                key={tier}
                                type="button"
                                onClick={() => setPlan(tier)}
                                className={`relative min-w-0 rounded-xl border p-1.5 sm:p-2.5 text-right transition cursor-pointer select-none flex flex-col justify-between ${
                                  selected
                                    ? tier === "business"
                                      ? "border-emerald-400 bg-emerald-500/15 shadow-[0_0_18px_rgba(16,185,129,0.2)]"
                                      : "border-amber-400 bg-amber-500/15 shadow-[0_0_18px_rgba(245,158,11,0.2)]"
                                    : "border-white/10 bg-white/[0.04] hover:border-white/25"
                                }`}
                              >
                                <div className="flex items-center justify-between gap-0.5 sm:gap-1 mb-1">
                                  <span
                                    className={`rounded px-1 sm:px-1.5 py-0.5 text-[7.5px] sm:text-[9px] font-mono font-black whitespace-nowrap truncate ${
                                      tier === "business"
                                        ? "bg-emerald-500/25 text-emerald-300"
                                        : tier === "growth"
                                        ? "bg-amber-500/25 text-amber-300"
                                        : "bg-white/10 text-zinc-400"
                                    }`}
                                  >
                                    {info.badge}
                                  </span>
                                  {selected ? (
                                    <Check className="h-3 w-3 sm:h-3.5 sm:w-3.5 text-emerald-400 shrink-0" />
                                  ) : null}
                                </div>
                                <p className="text-[10px] sm:text-xs font-extrabold text-white truncate">
                                  {info.label}
                                </p>
                                <div className="mt-1 tabular-nums">
                                  {tier === "free" ? (
                                    <p className="text-[11px] sm:text-sm font-black text-white">0 / مجاناً</p>
                                  ) : billing === "monthly" ? (
                                    <p className="text-[11px] sm:text-sm font-black text-amber-400">
                                      {info.monthly.toLocaleString("en-US")}{" "}
                                      <span className="text-[8px] sm:text-[9px] text-zinc-400 font-bold">ج.م/ش</span>
                                    </p>
                                  ) : (
                                    <div className="space-y-0.5 sm:space-y-1">
                                      <div className="flex items-baseline gap-1 sm:gap-1.5 flex-wrap">
                                        <span className="text-[8.5px] sm:text-[11px] font-bold text-zinc-500 line-through">
                                          {info.monthly.toLocaleString("en-US")}
                                          <span className="hidden sm:inline"> ج.م</span>
                                        </span>
                                        <span className="text-[11px] sm:text-sm font-black text-amber-400 leading-tight">
                                          {info.yearlyPerMonth.toLocaleString("en-US")}{" "}
                                          <span className="text-[8px] sm:text-[9.5px] text-zinc-300 font-bold">ج.م/ش</span>
                                        </span>
                                      </div>
                                      <p className="text-[8px] sm:text-[10px] font-bold text-emerald-400 leading-tight sm:leading-snug">
                                        سنة: {info.yearlyTotal.toLocaleString("en-US")} ج.م
                                        {yearlySavings > 0
                                          ? ` • وفّرت ${yearlySavings.toLocaleString("en-US")}`
                                          : ""}
                                      </p>
                                    </div>
                                  )}
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          اسم المطعم أو الكافيه
                        </label>
                        <div className="relative">
                          <Store className="absolute right-3 top-2.5 h-4 w-4 text-zinc-500" />
                          <input
                            type="text"
                            value={nameAr}
                            onChange={(e) => setNameAr(e.target.value)}
                            required
                            placeholder="مثلاً: مشويات النيل — أسوان"
                            className="w-full h-10 rounded-xl border border-white/15 bg-zinc-900/90 pr-10 pl-3 text-sm text-white focus:border-amber-500 focus:outline-none"
                          />
                        </div>
                        {nameAr.trim().length >= 2 && (
                          <p className="mt-1 text-[10.5px] text-emerald-400 font-mono truncate" dir="ltr">
                            ✓ /m/{cleanSlug}
                          </p>
                        )}
                      </div>

                      {/* Governorate + Phone Side-by-Side */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {/* Custom Dark Governorate Dropdown */}
                        <div className="relative">
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            المحافظة
                          </label>
                          <button
                            type="button"
                            onClick={() => setCityOpen(!cityOpen)}
                            className="w-full h-10 flex items-center justify-between rounded-xl border border-white/15 bg-zinc-900/90 px-3 text-sm text-white hover:border-amber-500/60 transition"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              {city}
                            </span>
                            <ChevronDown className="h-4 w-4 text-zinc-400 shrink-0" />
                          </button>

                          {cityOpen && (
                            <div className="absolute left-0 right-0 top-full mt-1 z-50 rounded-2xl border border-white/15 bg-[#141720] shadow-2xl overflow-hidden">
                              <div className="p-2 border-b border-white/10">
                                <input
                                  type="text"
                                  value={citySearch}
                                  onChange={(e) => setCitySearch(e.target.value)}
                                  placeholder="ابحث عن المحافظة..."
                                  className="w-full rounded-lg bg-zinc-950 border border-white/10 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                              <div className="max-h-40 overflow-y-auto p-1">
                                {filteredGovs.map((gov) => (
                                  <button
                                    key={gov}
                                    type="button"
                                    onClick={() => {
                                      setCity(gov);
                                      setCityOpen(false);
                                      setCitySearch("");
                                    }}
                                    className={`w-full text-right rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                      city === gov
                                        ? "bg-amber-500 text-zinc-950 font-bold"
                                        : "text-zinc-200 hover:bg-white/10"
                                    }`}
                                  >
                                    {gov}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            رقم موبايل المدير (واتساب)
                          </label>
                          <div className="flex items-center gap-1.5" dir="ltr">
                            <span className="shrink-0 h-10 flex items-center rounded-xl border border-amber-400/35 bg-amber-500/10 px-2.5 text-xs font-mono font-black text-amber-300">
                              +20
                            </span>
                            <input
                              type="tel"
                              inputMode="numeric"
                              maxLength={11}
                              value={phone}
                              onChange={(e) => {
                                setDupField(null);
                                setPhone(e.target.value.replace(/\D/g, "").slice(0, 11));
                              }}
                              placeholder="01012345678"
                              required
                              className={`flex-1 h-10 min-w-0 rounded-xl border bg-zinc-900/90 px-3 text-sm font-mono text-white focus:outline-none ${
                                dupField === "phone" || dupField === "both"
                                  ? "border-rose-500 focus:border-rose-400"
                                  : "border-white/15 focus:border-amber-500"
                              }`}
                            />
                          </div>
                          {phone.length > 0 && !/^01[0125]\d{8}$/.test(phone) && (
                            <p className="mt-1 text-[10px] font-bold text-rose-400">
                              أدخل 11 رقماً تبدأ بـ 010 / 011 / 012 / 015 ({phone.length}/11)
                            </p>
                          )}
                        </div>
                      </div>
                    </>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                          البريد الإلكتروني
                        </label>
                        <div className="relative">
                          <input
                            type="email"
                            name="email"
                            inputMode="email"
                            autoComplete="off"
                            dir="ltr"
                            value={email}
                            readOnly={mode === "register" && Boolean(googleSession?.email)}
                            onChange={(e) => {
                              if (mode === "register" && googleSession?.email) return;
                              setDupField(null);
                              setEmail(e.target.value);
                            }}
                            placeholder="owner@gmail.com"
                            required
                            className={`w-full rounded-xl border px-3 py-2 text-sm focus:outline-none ${
                              mode === "register" && googleSession?.email
                                ? "pl-8 bg-emerald-950/25 border-emerald-500/55 text-emerald-100 cursor-not-allowed select-none"
                                : dupField === "email" || dupField === "both"
                                ? "bg-zinc-900/90 border-rose-500 text-white focus:border-rose-400"
                                : "bg-zinc-900/90 border-white/15 text-white focus:border-amber-500"
                            }`}
                          />
                          {mode === "register" && googleSession?.email && (
                            <Lock className="h-3.5 w-3.5 text-emerald-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          )}
                        </div>
                        {mode === "register" && googleSession?.email ? (
                          <div className="mt-2 flex items-center justify-between gap-1.5 text-[10px]">
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 px-2 py-0.5 font-black text-emerald-300 whitespace-nowrap">
                              <Check className="h-2.5 w-2.5" /> موثق عبر Google
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                try {
                                  localStorage.removeItem("sofra_google_user_v1");
                                  localStorage.removeItem("sofra_google_access_token");
                                  window.dispatchEvent(new Event("sofra:google-logout"));
                                } catch {
                                  // ignore
                                }
                                setGoogleSession(null);
                                setEmail("");
                                setDupField(null);
                              }}
                              className="font-bold text-amber-300 hover:text-amber-200 underline underline-offset-2 whitespace-nowrap"
                            >
                              تغيير الحساب / خروج
                            </button>
                          </div>
                        ) : (
                          mode === "register" && (
                            <button
                              type="button"
                              onClick={startGoogleRegisterOAuth}
                              className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:bg-white/10 transition"
                            >
                              <span className="font-black text-amber-400">G</span>
                              <span>توثيق فوري بحساب Google (بدون OTP)</span>
                            </button>
                          )
                        )}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1.5">
                          كلمة المرور
                        </label>
                        <input
                          ref={passwordInputRef}
                          type="password"
                          autoComplete="new-password"
                          dir="ltr"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          onInput={(e) => setPassword((e.target as HTMLInputElement).value)}
                          placeholder="••••••••"
                          required
                          className={`w-full rounded-xl border bg-zinc-900/90 px-3 py-2 text-sm text-white focus:outline-none ${
                            dupField === "email" || dupField === "both"
                              ? "border-rose-500 focus:border-rose-400"
                              : "border-white/15 focus:border-amber-500"
                          }`}
                        />
                        {mode === "register" && googleSession && (
                          <p className="mt-1 text-[10px] text-zinc-400">
                            كلمة مرور احتياطية للدخول بالإيميل أو تأمين حساب المالك.
                          </p>
                        )}
                        {mode === "register" && (
                          <div className="mt-2 flex items-center justify-between gap-1 text-[9.5px] font-bold whitespace-nowrap">
                            <span className={hasMinLen ? "text-emerald-400" : "text-zinc-500"}>
                              {hasMinLen ? "✓" : "•"} 8+ أحرف
                            </span>
                            <span className={hasUpper ? "text-emerald-400" : "text-zinc-500"}>
                              {hasUpper ? "✓" : "•"} كبير A-Z
                            </span>
                            <span className={hasLower ? "text-emerald-400" : "text-zinc-500"}>
                              {hasLower ? "✓" : "•"} صغير a-z
                            </span>
                            <span className={hasDigit ? "text-emerald-400" : "text-zinc-500"}>
                              {hasDigit ? "✓" : "•"} رقم
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                  {forgotSuccess && mode === "login" && (
                    <p className="text-xs font-bold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 rounded-xl p-2.5">
                      {forgotSuccess}
                    </p>
                  )}

                  {formError && (
                    <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2.5">
                      {formError}
                    </p>
                  )}

                  {mode === "login" && (
                    <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setForgotError(null);
                          setForgotSuccess(null);
                          setForgotToken("");
                          setForgotCode("");
                          setForgotNewPass("");
                          setForgotDemoHint(null);
                          if (email && !email.includes("@")) {
                            setEmail("");
                          }
                          setStep("forgot");
                        }}
                        className="text-[11px] font-bold text-amber-400 hover:text-amber-300 transition"
                      >
                        نسيت كلمة السر؟
                      </button>
                      <a
                        href={`https://wa.me/${SUPPORT_WHATSAPP_INTL}?text=${encodeURIComponent(
                          "مرحباً، نسيت الإيميل والباسورد معاً وأحتاج مساعدة لاسترجاع حساب مطعمي على سُفرة"
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[10px] sm:text-[11px] font-bold text-emerald-400 hover:text-emerald-300 hover:bg-emerald-500/15 transition whitespace-nowrap"
                      >
                        استرجاع الحساب المفقود عبر الدعم ({SUPPORT_WHATSAPP})
                      </a>
                    </div>
                  )}

                  {mode === "register" && (
                    <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 cursor-pointer hover:border-amber-400/35 transition select-none">
                      <input
                        type="checkbox"
                        checked={termsAccepted}
                        onChange={(e) => setTermsAccepted(e.target.checked)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                          termsAccepted
                            ? "border-emerald-400 bg-emerald-500 text-zinc-950 shadow-sm shadow-emerald-500/30"
                            : "border-white/25 bg-zinc-950 text-transparent"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                      </span>
                      <span className="text-[11px] sm:text-xs text-zinc-300 leading-relaxed">
                        أوافق على{" "}
                        <a
                          href="/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-amber-300 font-bold underline hover:text-amber-200"
                        >
                          الشروط والأحكام
                        </a>{" "}
                        و{" "}
                        <a
                          href="/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-emerald-300 font-bold underline hover:text-emerald-200"
                        >
                          سياسة الخصوصية
                        </a>
                      </span>
                    </label>
                  )}

                  <button
                    type="submit"
                    disabled={loginLoading || (mode === "register" && !termsAccepted)}
                    className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 py-3 text-sm font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {mode === "login" ? (
                      <>
                        <Lock className="h-4 w-4" />
                        <span>{loginLoading ? "جاري التحقق..." : "تسجيل الدخول"}</span>
                      </>
                    ) : plan === "free" ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>ابدأ مجاناً الآن</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" />
                        <span>
                          متابعة الاشتراك {billing === "yearly" ? "السنوي" : "الشهري"} في{" "}
                          {plan === "business" ? "ULTRA" : "PRO"} (
                          {amountDue.toLocaleString("en-US")} ج.م)
                        </span>
                      </>
                    )}
                  </button>

                  {mode === "login" && (
                    <button
                      type="button"
                      disabled={googleLoading}
                      onClick={() => handleGoogleOwnerLogin()}
                      className="w-full rounded-xl border border-white/15 bg-white text-zinc-950 py-2.5 text-xs font-black hover:bg-zinc-100 transition flex items-center justify-center gap-2 shadow-md disabled:opacity-60"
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
                      <span>
                        {googleLoading
                          ? "جاري الدخول بحساب Google..."
                          : googleSession?.email
                          ? `الدخول السريع بـ Google (${googleSession.email})`
                          : "الدخول السريع بحساب Google"}
                      </span>
                    </button>
                  )}
                </form>
              </>
            ) : step === "forgot" ? (
              /* STEP: FORGOT PASSWORD & RESET IN SAME MODAL (EMAIL OTP OR VERIFIED GOOGLE) */
              <form
                onSubmit={
                  forgotToken
                    ? handleForgotReset
                    : googleSession?.email &&
                      email.trim().toLowerCase() === googleSession.email.toLowerCase() &&
                      googleSession.token
                    ? handleForgotGoogleReset
                    : handleForgotSend
                }
                className="space-y-4"
              >
                <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 p-3.5 text-xs text-zinc-200 leading-relaxed">
                  {forgotToken
                    ? `تم إرسال كود استرداد مكون من 6 أرقام إلى (${email.trim().toLowerCase()}) — صالح لمدة 10 دقائق فقط بدون أي تخزين في قاعدة البيانات.`
                    : googleSession?.email &&
                      email.trim().toLowerCase() === googleSession.email.toLowerCase() &&
                      googleSession.token
                    ? `حسابك موثق حالياً عبر Google (${googleSession.email}) — يمكنك تعيين كلمة مرور جديدة فوراً بدون انتظار كود!`
                    : "أدخل بريدك الإلكتروني المسجل وسنرسل لك كوداً مؤقتاً (10 دقائق) لإعادة تعيين كلمة المرور مباشرة."}
                </div>

                {forgotDemoHint && (
                  <p className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-400/30 rounded-xl p-2 text-center" dir="ltr">
                    Dev Code: {forgotDemoHint}
                  </p>
                )}

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1">
                    البريد الإلكتروني المسجل
                  </label>
                  <input
                    type="email"
                    name="email"
                    inputMode="email"
                    autoComplete="email"
                    dir="ltr"
                    required
                    readOnly={Boolean(forgotToken)}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="owner@gmail.com"
                    className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                  />
                </div>

                {(forgotToken ||
                  (googleSession?.email &&
                    email.trim().toLowerCase() === googleSession.email.toLowerCase() &&
                    googleSession.token)) && (
                  <>
                    {forgotToken && (
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          كود الاسترداد (6 أرقام)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          dir="ltr"
                          required
                          value={forgotCode}
                          onChange={(e) => setForgotCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                          placeholder="••••••"
                          className="w-full rounded-xl border border-white/15 bg-black/60 px-4 py-2.5 text-center font-mono text-xl font-black tracking-[0.4em] text-amber-400 focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1">
                        كلمة المرور الجديدة (8+ أحرف، حرف كبير + صغير + رقم)
                      </label>
                      <input
                        type="password"
                        autoComplete="new-password"
                        dir="ltr"
                        required
                        value={forgotNewPass}
                        onChange={(e) => setForgotNewPass(e.target.value)}
                        placeholder="••••••••"
                        className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2.5 text-sm text-white focus:border-amber-500 focus:outline-none"
                      />
                      <div className="mt-2 flex items-center justify-between gap-1 text-[9.5px] font-bold whitespace-nowrap">
                        <span className={forgotNewPass.length >= 8 ? "text-emerald-400" : "text-zinc-500"}>
                          {forgotNewPass.length >= 8 ? "✓" : "•"} 8+ أحرف
                        </span>
                        <span className={/[A-Z]/.test(forgotNewPass) ? "text-emerald-400" : "text-zinc-500"}>
                          {/[A-Z]/.test(forgotNewPass) ? "✓" : "•"} كبير A-Z
                        </span>
                        <span className={/[a-z]/.test(forgotNewPass) ? "text-emerald-400" : "text-zinc-500"}>
                          {/[a-z]/.test(forgotNewPass) ? "✓" : "•"} صغير a-z
                        </span>
                        <span className={/[0-9]/.test(forgotNewPass) ? "text-emerald-400" : "text-zinc-500"}>
                          {/[0-9]/.test(forgotNewPass) ? "✓" : "•"} رقم
                        </span>
                      </div>
                    </div>
                  </>
                )}

                {forgotToken && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={forgotSending}
                      onClick={(e) => handleForgotSend(e as unknown as React.FormEvent)}
                      className="text-[11px] font-bold text-amber-400 hover:text-amber-300 transition disabled:opacity-50"
                    >
                      إعادة إرسال الكود ↻
                    </button>
                  </div>
                )}

                {forgotError && (
                  <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2.5">
                    {forgotError}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="submit"
                    disabled={forgotSending}
                    className="flex-1 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition disabled:opacity-60"
                  >
                    {forgotSending
                      ? "جاري التنفيذ..."
                      : forgotToken ||
                        (googleSession?.email &&
                          email.trim().toLowerCase() === googleSession.email.toLowerCase() &&
                          googleSession.token)
                      ? "حفظ كلمة المرور الجديدة ✓"
                      : "إرسال كود الاسترداد"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStep("form");
                      setMode("login");
                    }}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-300 hover:text-white"
                  >
                    رجوع
                  </button>
                </div>
              </form>
            ) : step === "otp" ? (
              /* STEP 1.5: EMAIL OTP VERIFICATION */
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-center space-y-1.5">
                  <p className="text-xs font-black text-amber-300">
                    تم إرسال كود تحقق مكون من 6 أرقام إلى بريدك الإلكتروني:
                  </p>
                  <p className="text-xs font-mono font-bold text-white" dir="ltr">
                    {email.trim().toLowerCase()}
                  </p>
                  <p className="text-[11px] text-zinc-300">
                    افتح بريدك (أو مجلد Spam) واكتب الكود لتفعيل الحساب ومنع التسجيلات الوهمية.
                  </p>
                  {otpDemoHint && (
                    <p className="text-[11px] font-mono text-emerald-300 pt-1">
                      كود التجربة (وضع التطوير): {otpDemoHint}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-300 mb-1.5 text-center">
                    أدخل كود التحقق (6 أرقام)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    dir="ltr"
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="••••••"
                    className="w-full rounded-2xl border border-white/15 bg-black/60 px-4 py-3.5 text-center font-mono text-2xl font-black tracking-[0.5em] text-amber-400 focus:border-amber-400 focus:outline-none"
                  />
                </div>

                {otpError && (
                  <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2.5 text-center">
                    {otpError}
                  </p>
                )}

                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => setStep("form")}
                    className="text-zinc-400 hover:text-white font-bold transition"
                  >
                    ← تعديل الإيميل
                  </button>
                  <button
                    type="button"
                    disabled={otpSending}
                    onClick={handleResendOtp}
                    className="text-amber-400 hover:text-amber-300 font-bold transition"
                  >
                    {otpSending ? "جاري الإرسال..." : "إعادة إرسال الكود"}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={otpVerifying || otpCode.length < 6}
                  className="w-full rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 py-3.5 text-sm font-black text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition disabled:opacity-50"
                >
                  {otpVerifying ? "جاري التحقق..." : "تأكيد الكود والمتابعة ✓"}
                </button>
              </form>
            ) : (
              /* STEP 2: CLEAN EXECUTIVE PAYMENT CHECKOUT */
              <form onSubmit={handleConfirmPayment} className="space-y-4">
                {/* Plan Summary Card */}
                <div className="rounded-2xl border border-white/10 border-t-white/20 bg-[#12151E] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-amber-400/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-mono font-black text-amber-300">
                          {currentPlanInfo.badge}
                        </span>
                        <span className="text-sm font-black text-white">{currentPlanInfo.label}</span>
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        {billing === "yearly" ? "اشتراك سنوي كامل (خصم 20%)" : "اشتراك شهري"}
                      </p>
                    </div>
                    <div className="text-left">
                      {signupCouponApplied && discountedAmountDue < amountDue && (
                        <p className="text-[11px] text-zinc-500 line-through tabular-nums">
                          {amountDue.toLocaleString()} ج.م
                        </p>
                      )}
                      <p className="text-xl font-black text-amber-400 tabular-nums">
                        {discountedAmountDue.toLocaleString()} ج.م
                      </p>
                    </div>
                  </div>

                  {/* Coupon Box */}
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    <label className="block text-[11px] font-bold text-zinc-300">
                      لديك كوبون خصم؟
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={signupCouponCode}
                        onChange={(e) => {
                          setSignupCouponCode(e.target.value.toUpperCase());
                          setSignupCouponError(null);
                        }}
                        placeholder="ASWAN20"
                        className="flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs font-mono text-white uppercase focus:border-amber-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={signupCouponLoading || !signupCouponCode.trim()}
                        onClick={async () => {
                          if (!signupCouponCode.trim()) return;
                          setSignupCouponLoading(true);
                          setSignupCouponError(null);
                          try {
                            const r = await fetch("/api/platform-config", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "validate-coupon",
                                code: signupCouponCode.trim(),
                                targetPlan: plan,
                              }),
                            });
                            const d = await r.json();
                            if (!r.ok || !d.ok) {
                              setSignupCouponApplied(null);
                              setSignupCouponError(d.error || "كود الخصم غير صالح");
                              return;
                            }
                            setSignupCouponApplied({
                              code: d.code,
                              discountType: d.discountType || "percent",
                              discountPercent: d.discountPercent || 0,
                              discountAmountEgp: d.discountAmountEgp || 0,
                            });
                          } catch {
                            setSignupCouponError("تعذر التحقق من الكود");
                          } finally {
                            setSignupCouponLoading(false);
                          }
                        }}
                        className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25 disabled:opacity-50"
                      >
                        {signupCouponLoading ? "..." : "تطبيق"}
                      </button>
                    </div>
                    {signupCouponError && (
                      <p className="text-[11px] font-bold text-rose-400">{signupCouponError}</p>
                    )}
                    {signupCouponApplied && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-[11px] text-emerald-300 tabular-nums">
                        <span>
                          ✓ كوبون <b>{signupCouponApplied.code}</b> — خصم{" "}
                          {(amountDue - discountedAmountDue).toLocaleString()} ج.م
                        </span>
                        <span className="font-black">
                          الإجمالي النهائي: {discountedAmountDue.toLocaleString()} ج.م
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Payment Method Switcher */}
                <div className="grid grid-cols-2 gap-2.5 text-xs font-bold">
                  <button
                    type="button"
                    onClick={() => setPayMethod("instapay")}
                    className={`rounded-xl border py-3 px-3 flex items-center justify-center gap-2 transition ${
                      payMethod === "instapay"
                        ? "border-amber-400 bg-amber-400/15 text-amber-300 font-black"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Zap className="h-4 w-4 shrink-0" />
                    <span>إنستاباي (InstaPay)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod("wallet")}
                    className={`rounded-xl border py-3 px-3 flex items-center justify-center gap-2 transition ${
                      payMethod === "wallet"
                        ? "border-amber-400 bg-amber-400/15 text-amber-300 font-black"
                        : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>فودافون / اتصالات كاش</span>
                  </button>
                </div>

                {/* Transfer Details Card */}
                {(() => {
                  const activeNumber =
                    payMethod === "instapay" ? platformCfg.instapayNumber : platformCfg.walletNumber;
                  return (
                    <div className="rounded-2xl border border-white/10 bg-black/50 p-4 space-y-3.5 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <div className="space-y-1">
                          <p className="text-[11px] text-zinc-400 font-bold">
                            {payMethod === "instapay"
                              ? "رقم التحويل عبر إنستاباي:"
                              : "رقم التحويل (فودافون / اتصالات كاش):"}
                          </p>
                          <p className="text-lg font-mono font-black text-white tracking-wider" dir="ltr">
                            {activeNumber}
                          </p>
                          {payMethod === "instapay" && platformCfg.instapayHandle && (
                            <p className="text-[11px] font-mono text-amber-300" dir="ltr">
                              InstaPay: {platformCfg.instapayHandle}
                            </p>
                          )}
                          <p className="text-[11px] text-emerald-400 font-bold">
                            اسم المستلم: {platformCfg.paymentName}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(activeNumber);
                            setCopiedPayNum(true);
                            setTimeout(() => setCopiedPayNum(false), 2000);
                          }}
                          className="shrink-0 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3.5 py-2.5 text-xs font-black text-amber-300 hover:bg-amber-400/25 transition"
                        >
                          {copiedPayNum ? "تم النسخ ✓" : "نسخ الرقم"}
                        </button>
                      </div>

                      <div className="pt-2 border-t border-white/10 space-y-2">
                        <input
                          type="text"
                          value={txRef}
                          onChange={(e) => setTxRef(e.target.value)}
                          placeholder="اكتب رقم العملية (tx_ref) أو الرقم المحول منه"
                          className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                        />
                        <label className="flex items-center justify-between gap-2 rounded-xl border border-dashed border-white/20 bg-zinc-950/70 px-3 py-2 text-[11px] text-zinc-300 cursor-pointer hover:border-amber-400/50 transition">
                          <span>{payScreenshot ? "✓ تم إرفاق سكرين التحويل (سيُرسل لإيميل الإدارة)" : "📎 إرفاق صورة/سكرين التحويل (اختياري)"}</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (ev) => {
                              const file = ev.target.files?.[0];
                              if (!file) return;
                              setPayError(null);
                              try {
                                const outcome = await uploadCompressedImage(file, "sofra/billing");
                                setPayScreenshot(outcome.url);
                                if (outcome.warning) {
                                  setPayError(outcome.warning);
                                }
                              } catch {
                                setPayError("تعذر تجهيز صورة التحويل — جرب صورة أخرى");
                              }
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })()}

                {payError && (
                  <p className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl p-2.5">
                    {payError}
                  </p>
                )}

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep("form")}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-300 hover:text-white flex items-center gap-1.5 transition"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    <span>تعديل البيانات</span>
                  </button>
                  <button
                    type="submit"
                    disabled={paySubmitting}
                    className="flex-1 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-500 py-3 text-xs sm:text-sm font-black text-zinc-950 shadow-lg shadow-emerald-500/20 hover:brightness-110 transition disabled:opacity-50"
                  >
                    {paySubmitting ? "جاري تسجيل الطلب..." : "تأكيد التحويل وإرسال الطلب ✓"}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 pt-3 border-t border-white/10 space-y-2 text-center text-[11px] text-zinc-500">
              <div className="flex items-center justify-center gap-2">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>تشفير كامل وبيانات معزولة لكل مطعم وكافيه</span>
              </div>
              <p className="text-[10px] text-zinc-400">
                باستمرارك في التسجيل أو الدخول فإنك توافق على{" "}
                <a
                  href="/terms"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-amber-300 font-bold underline hover:text-amber-200"
                >
                  الشروط والأحكام
                </a>{" "}
                و{" "}
                <a
                  href="/privacy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-300 font-bold underline hover:text-emerald-200"
                >
                  سياسة الخصوصية
                </a>
                .
              </p>
            </div>
          </motion.div>
  );

  if (fullPage) {
    if (!isOpen) return null;
    return (
      <div
        dir="rtl"
        className="relative min-h-screen w-full flex flex-col bg-[#070709] text-zinc-100 overflow-x-hidden"
      >
        {/* Animated Subtle Ambient Grid & Soft Gold Glow (matches /) */}
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          <div
            className="sofra-grid-drift absolute inset-0"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.065) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.055) 1px, transparent 1px), linear-gradient(to right, rgba(245,158,11,0.075) 1px, transparent 1px)",
              backgroundSize: "48px 48px, 48px 48px, 96px 96px",
            }}
          />
          <div className="absolute -top-44 right-1/4 h-[480px] w-[480px] rounded-full bg-amber-500/12 blur-[140px]" />
          <div className="absolute bottom-0 -left-32 h-[380px] w-[380px] rounded-full bg-emerald-500/8 blur-[140px]" />
        </div>

        <header className="relative z-10 w-full px-3 sm:px-6 pt-4 sm:pt-5 flex justify-center">
          <div className="relative inline-flex w-full max-w-md items-center justify-between gap-3 rounded-full border border-white/10 bg-zinc-950/75 px-3.5 sm:px-4 py-2 backdrop-blur-xl shadow-[0_12px_40px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(251,191,36,0.28)]">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-8 -top-px h-px bg-gradient-to-r from-transparent via-amber-400/70 to-transparent"
            />
            <Link href="/" className="shrink-0">
              <SofraWordmark />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[11px] font-bold text-zinc-200 hover:bg-white/10 hover:text-white transition whitespace-nowrap shrink-0"
            >
              <span>← الرئيسية</span>
            </Link>
          </div>
        </header>

        <main className="relative z-10 flex-1 flex items-center justify-center px-3 sm:px-6 py-8 sm:py-12">
          {mobileUnregisteredEmail ? (
            <div className="w-full max-w-md rounded-3xl border border-amber-400/30 bg-[#0E1016]/95 p-6 sm:p-8 text-center space-y-5 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15">
                <AlertCircle className="h-7 w-7 text-amber-400" />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg font-black text-white">
                  هذا الحساب غير مسجّل بمطعم — أنشئ حسابك من الموقع أولاً
                </h2>
                <p className="text-xs font-mono text-zinc-400" dir="ltr">
                  {mobileUnregisteredEmail}
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                <Link
                  href="/signup"
                  className="block w-full rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                >
                  إنشاء حساب مطعمك على الموقع
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    try {
                      localStorage.removeItem("sofra_google_user_v1");
                      localStorage.removeItem("sofra_google_access_token");
                    } catch {
                      // ignore
                    }
                    setGoogleSession(null);
                    setMobileUnregisteredEmail(null);
                  }}
                  className="w-full rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  تجربة حساب Google آخر
                </button>
                {isMobileInline && (
                  <button
                    type="button"
                    onClick={() => {
                      postNativeAuthMessage({ type: "SOFRA_MOBILE_AUTH_CLOSE" });
                      onClose();
                    }}
                    className="w-full rounded-2xl border border-white/10 bg-transparent py-2.5 text-xs font-bold text-zinc-400 hover:bg-white/5 hover:text-white transition cursor-pointer"
                  >
                    إغلاق
                  </button>
                )}
              </div>
            </div>
          ) : mobileInlinePosting ? (
            <div className="w-full max-w-md rounded-3xl border border-emerald-400/30 bg-[#0E1016]/95 p-6 sm:p-8 text-center space-y-5 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15">
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-white">
                  تم تسجيل الدخول بنجاح ✓
                </h2>
                <p className="text-xs text-zinc-400">
                  جاري فتح لوحة التحكم داخل تطبيق سُفرة المالك...
                </p>
              </div>
            </div>
          ) : mobileHandingOffUrl ? (
            <div className="w-full max-w-md rounded-3xl border border-emerald-400/30 bg-[#0E1016]/95 p-6 sm:p-8 text-center space-y-5 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75)]">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-emerald-400/35 bg-emerald-500/15">
                <CheckCircle2 className="h-7 w-7 text-emerald-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-white">
                  تم تسجيل الدخول بنجاح ✓
                </h2>
                <p className="text-xs text-zinc-400">
                  جاري تحويلك تلقائياً إلى تطبيق سُفرة المالك...
                </p>
              </div>
              <a
                href={mobileHandingOffUrl}
                className="block w-full rounded-2xl bg-gradient-to-r from-emerald-400 to-emerald-500 py-3 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
              >
                فتح التطبيق الآن
              </a>
            </div>
          ) : activeOwnerSession ? (
            <div className="w-full max-w-md rounded-3xl border border-amber-400/25 bg-[#0E1016]/90 p-6 sm:p-8 text-center space-y-5 backdrop-blur-2xl shadow-[0_30px_90px_rgba(0,0,0,0.75),inset_0_1px_0_rgba(255,255,255,0.08)]">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-amber-400/35 bg-amber-500/15">
                <CheckCircle2 className="h-6 w-6 text-amber-400" />
              </div>
              <div className="space-y-1.5">
                <h2 className="text-lg font-black text-white">
                  {safeMobileRedirect || isMobileInline
                    ? "جاري ربط حسابك بتطبيق سُفرة المالك"
                    : "لديك جلسة نشطة — الذهاب للوحة التحكم"}
                </h2>
                <p className="text-xs text-zinc-400">
                  أنت مسجل الدخول حالياً لحساب <strong className="text-amber-300">{activeOwnerSession.nameAr}</strong>
                </p>
              </div>
              <div className="space-y-2.5 pt-1">
                {safeMobileRedirect || isMobileInline ? (
                  <button
                    type="button"
                    disabled={mobileHandoffBusy}
                    onClick={async () => {
                      setMobileHandoffBusy(true);
                      try {
                        const r = await fetch("/api/auth-restaurant", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "mint-mobile-token",
                            slug: activeOwnerSession.slug,
                          }),
                        });
                        const minted = await r.json().catch(() => null);
                        if (minted?.ok && minted?.sessionToken && minted?.slug) {
                          performMobileHandoff({
                            token: String(minted.sessionToken),
                            slug: String(minted.slug),
                            name: String(minted.restaurantName || activeOwnerSession.nameAr),
                            email: String(minted.ownerEmail || ""),
                          });
                        }
                      } finally {
                        setMobileHandoffBusy(false);
                      }
                    }}
                    className="w-full rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition cursor-pointer disabled:opacity-60"
                  >
                    {mobileHandoffBusy ? "جاري التحويل..." : "المتابعة إلى تطبيق سُفرة المالك"}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateToDashboard(activeOwnerSession.slug)}
                    className="w-full rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition cursor-pointer"
                  >
                    الذهاب للوحة التحكم
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    setSuppressActiveSessionCard(true);
                    setActiveOwnerSession(null);
                    setGoogleSession(null);
                    setMode("login");
                    setStep("form");
                    setFormError(null);
                    try {
                      sessionStorage.setItem("sofra_switching_account", "1");
                      sessionStorage.removeItem("sofra_must_change_password");
                      sessionStorage.removeItem("sofra_welcome_intro");
                      sessionStorage.removeItem("sofra_impersonate_slug");
                      localStorage.removeItem("sofra_active_slug");
                      localStorage.removeItem("sofra_active_tenant_slug");
                      localStorage.removeItem("sofra_session_role");
                      localStorage.removeItem("sofra_os_state_v1");
                      localStorage.removeItem("sofra_google_user_v1");
                      localStorage.removeItem("sofra_google_access_token");
                      window.dispatchEvent(new CustomEvent("sofra:google-logout"));
                      await fetch("/api/auth-restaurant", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ action: "logout" }),
                      }).catch(() => {});
                    } catch {
                      // ignore
                    }
                  }}
                  className="w-full rounded-2xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition cursor-pointer"
                >
                  تسجيل الخروج والدخول بحساب آخر
                </button>
              </div>
            </div>
          ) : (
            cardBody
          )}
        </main>
      </div>
    );
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4"
          onClick={onClose}
        >
          {cardBody}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
