"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, X, Sparkles, LogOut } from "lucide-react";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { AiTypingDots } from "@/components/AiTypingDots";

interface ChatMsg {
  id: string;
  role: "user" | "bot";
  text: string;
  createdAt?: string;
  recommendedPlan?: "free" | "growth" | "business";
  isError?: boolean;
  retryPrompt?: string;
}

function formatChatTime(iso?: string, isAr = true): string {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat(isAr ? "ar-EG" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
      day: "numeric",
      month: "short",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

interface GoogleUser {
  email: string;
  name: string;
  avatar?: string;
}

const MEMORY_KEY = "sofra_melor_memory_v1";
const GOOGLE_USER_KEY = "sofra_google_user_v1";
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export function MelorAiWidget({
  orbBottomClass = "bottom-3 sm:bottom-4",
  windowBottomClass = "bottom-20 sm:bottom-24",
  context = "melor",
  lang = "ar",
  activeSection,
  tenantSlug,
  authenticatedOwner,
  restaurantSnapshot,
}: {
  orbBottomClass?: string;
  windowBottomClass?: string;
  context?: "melor" | "dashboard";
  lang?: "ar" | "en";
  activeSection?: string;
  tenantSlug?: string;
  authenticatedOwner?: {
    email: string;
    name: string;
    avatar?: string;
  } | null;
  restaurantSnapshot?: {
    name?: string;
    plan?: string;
    itemsCount?: number;
    ordersCount?: number;
    todaySales?: number;
    totalSales?: number;
    avgTicket?: number;
    topItems?: Array<{ name: string; qty: number }>;
    isOpen?: boolean;
    deliveryPaused?: boolean;
  };
}) {
  const isAr = lang === "ar";
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [memory, setMemory] = useState<string[]>([]);
  const [googleUser, setGoogleUser] = useState<GoogleUser | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const isDashboard = context === "dashboard";
  const effectiveUser: GoogleUser | null =
    isDashboard && authenticatedOwner?.email
      ? authenticatedOwner
      : googleUser;
  const getWelcomeText = (arabic: boolean) =>
    isDashboard
      ? arabic
        ? `أهلاً بيك في لوحة تحكم «${restaurantSnapshot?.name || "مطعمك"}» 📊\nأنا مساعدك الإداري — اسألني عن مبيعاتك اليومية، أكتر صنف مطلوب، أو أي قسم مفتوح قدامك.`
        : `Welcome to the "${restaurantSnapshot?.name || "your restaurant"}" dashboard 📊\nI'm your management assistant — ask me about daily sales, top items, or the active section.`
      : arabic
        ? "أهلاً بيك! أنا «ميلور» مستشارك الذكي في سُفرة ✨\nقولي نوع مكانك إيه (مطعم، كافيه، مشويات، فاست فود) وأنا أرشحلك الأنسب ليك."
        : "Welcome! I'm Melor, your smart SofraOS advisor ✨\nTell me your venue type (restaurant, cafe, grill, fast food) and I'll recommend the best setup.";
  const [messages, setMessages] = useState<ChatMsg[]>(() => [
    {
      id: "welcome",
      role: "bot",
      text: getWelcomeText(isAr),
    },
  ]);

  useEffect(() => {
    setMessages((prev) =>
      prev.map((m) => (m.id === "welcome" ? { ...m, text: getWelcomeText(isAr) } : m))
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAr, isDashboard]);

  useEffect(() => {
    setMounted(true);
    setMessages((prev) =>
      prev.map((m) => (m.id === "welcome" && !m.createdAt ? { ...m, createdAt: new Date().toISOString() } : m))
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 40);
    return () => window.clearTimeout(id);
  }, [open, messages, loading]);

  // Restore saved Google session & handle Supabase OAuth redirect hash (#access_token=...)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const rawUser = localStorage.getItem(GOOGLE_USER_KEY);
      if (rawUser) {
        const parsed = JSON.parse(rawUser) as GoogleUser;
        if (parsed?.email) {
          setGoogleUser(parsed);
          const savedChat = localStorage.getItem(`sofra_melor_chat_${parsed.email}`);
          if (savedChat) {
            const parsedChat = JSON.parse(savedChat);
            if (Array.isArray(parsedChat) && parsedChat.length > 0) {
              setMessages(parsedChat);
            }
          }
        }
      }
      const saved = localStorage.getItem(MEMORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setMemory(parsed);
      }
    } catch {
      // ignore
    }

    const hash = window.location.hash;
    if (hash && hash.includes("access_token=") && SUPABASE_URL && SUPABASE_ANON_KEY) {
      const params = new URLSearchParams(hash.replace(/^#/, ""));
      const token = params.get("access_token");
      if (token) {
        fetch(`${SUPABASE_URL}/auth/v1/user`, {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${token}`,
          },
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((u) => {
            if (u?.email) {
              const userObj: GoogleUser = {
                email: u.email,
                name: u.user_metadata?.full_name || u.email.split("@")[0],
                avatar: u.user_metadata?.avatar_url,
              };
              setGoogleUser(userObj);
              localStorage.setItem(GOOGLE_USER_KEY, JSON.stringify(userObj));
              localStorage.setItem("sofra_google_access_token", token);
              window.dispatchEvent(
                new CustomEvent("sofra:google-login", {
                  detail: { email: userObj.email, name: userObj.name, token },
                })
              );
              const fromMelor = sessionStorage.getItem("sofra_melor_oauth") === "1";
              sessionStorage.removeItem("sofra_melor_oauth");
              if (fromMelor && !sessionStorage.getItem("sofra_auth_draft")) {
                setOpen(true);
              }
              window.history.replaceState(null, "", window.location.pathname + window.location.search);
            }
          })
          .catch(() => {});
      }
    }
    const handleSyncLogout = () => setGoogleUser(null);
    window.addEventListener("sofra:google-logout", handleSyncLogout);
    return () => window.removeEventListener("sofra:google-logout", handleSyncLogout);
  }, []);

  // Auto-hydrate saved chat when authenticatedOwner is provided inside /dashboard
  useEffect(() => {
    if (!isDashboard || !authenticatedOwner?.email) return;
    if (typeof window === "undefined") return;
    try {
      const savedChat = localStorage.getItem(`sofra_melor_chat_${authenticatedOwner.email}`);
      if (savedChat) {
        const parsedChat = JSON.parse(savedChat);
        if (Array.isArray(parsedChat) && parsedChat.length > 0) {
          setMessages(parsedChat);
        }
      }
    } catch {
      // ignore
    }
  }, [isDashboard, authenticatedOwner?.email]);

  useEffect(() => {
    if (!effectiveUser?.email) return;
    try {
      localStorage.setItem(`sofra_melor_chat_${effectiveUser.email}`, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore
    }
  }, [messages, effectiveUser]);

  const handleGoogleLogin = () => {
    if (isDashboard && authenticatedOwner?.email) return;
    setAuthError(null);
    if (!SUPABASE_URL) {
      setAuthError(
        isAr
          ? "خدمة Google OAuth غير مهيأة حالياً — تأكد من إعداد Supabase."
          : "Google OAuth is not configured right now — please check Supabase settings."
      );
      return;
    }
    try {
      sessionStorage.setItem("sofra_melor_oauth", "1");
    } catch {
      // ignore
    }
    const redirectTo = window.location.origin + window.location.pathname + window.location.search;
    window.location.href = `${SUPABASE_URL}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
      redirectTo
    )}`;
  };

  const handleAsk = async (customText?: string) => {
    const query = (customText ?? input).trim();
    if (!query || loading) return;

    setMessages((prev) => [
      ...prev,
      { id: `u-${Date.now()}`, role: "user", text: query, createdAt: new Date().toISOString() },
    ]);
    if (!customText) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/melor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          memory,
          history: messages,
          context,
          lang,
          activeSection,
          tenantSlug,
          restaurantSnapshot,
        }),
      });
      const data = await res.json();

      if (!res.ok || data.allFailed) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "bot",
            text:
              data.reply ||
              (isAr
                ? "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات."
                : "Assistant is temporarily unavailable — please try again in a moment."),
            createdAt: new Date().toISOString(),
            isError: true,
            retryPrompt: query,
          },
        ]);
        return;
      }

      if (data.learnedTag && !memory.includes(data.learnedTag)) {
        const nextMem = [...memory, data.learnedTag].slice(-5);
        setMemory(nextMem);
        try {
          localStorage.setItem(MEMORY_KEY, JSON.stringify(nextMem));
        } catch {
          // ignore
        }
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now() + 1}`,
          role: "bot",
          text: data.reply,
          createdAt: new Date().toISOString(),
          recommendedPlan:
            data.recommendedPlan === "free" ||
            data.recommendedPlan === "growth" ||
            data.recommendedPlan === "business"
              ? data.recommendedPlan
              : undefined,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "bot",
          text: isAr
            ? "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات."
            : "Assistant is temporarily unavailable — please try again in a moment.",
          createdAt: new Date().toISOString(),
          isError: true,
          retryPrompt: query,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {/* Floating Glassmorphic Rectangle Above Melor Orb */}
      <AnimatePresence>
        {open && (
          <motion.div
            dir={isAr ? "rtl" : "ltr"}
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className={`fixed ${windowBottomClass} left-3 sm:left-4 z-[85] w-[calc(100vw-1.5rem)] max-w-[370px] h-[440px] max-h-[72dvh] rounded-3xl bg-slate-950/95 backdrop-blur-xl border border-white/20 border-t-white/35 text-zinc-100 flex flex-col shadow-[0_30px_80px_rgba(0,0,0,0.92),0_0_40px_rgba(245,158,11,0.12),inset_0_1px_0_rgba(255,255,255,0.2)] overflow-hidden`}
          >
            {/* Header with 3D Glowing Glass Logo */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-gradient-to-l from-white/[0.06] to-transparent">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <span className="absolute -inset-1 rounded-xl bg-amber-500/40 blur-md" />
                  <div className="relative h-9 w-9 rounded-xl border border-amber-400/60 bg-zinc-950 p-0.5 shadow-[0_6px_18px_rgba(245,158,11,0.35),inset_0_1px_1px_rgba(255,255,255,0.3)] overflow-hidden flex items-center justify-center">
                    <SofraBrandLogo className="h-full w-full" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-black flex items-center gap-1.5">
                    <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
                      {isAr ? "ميلور — مستشار سُفرة" : "Melor — Sofra Advisor"}
                    </span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  </h3>
                  <p className="text-[10px] text-emerald-400/90 truncate">
                    {memory.length > 0
                      ? isAr
                        ? `الذاكرة: ${memory[memory.length - 1]}`
                        : `Memory: ${memory[memory.length - 1]}`
                      : isAr
                        ? "متاح 24/7 للرد على استفساراتك"
                        : "Available 24/7 to answer your questions"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                {googleUser && !(isDashboard && authenticatedOwner?.email) && (
                  <button
                    type="button"
                    onClick={() => {
                      localStorage.removeItem(GOOGLE_USER_KEY);
                      localStorage.removeItem("sofra_google_access_token");
                      setGoogleUser(null);
                    }}
                    title={isAr ? `تسجيل خروج (${googleUser.email})` : `Sign out (${googleUser.email})`}
                    className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-300 transition"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  aria-label={isAr ? "إغلاق" : "Close"}
                  className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:bg-white/20 hover:text-white transition"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {!effectiveUser ? (
              <div className="flex-1 flex flex-col items-center justify-center p-5 text-center space-y-4 bg-gradient-to-b from-amber-500/[0.04] via-transparent to-emerald-500/[0.04]">
                <div className="relative">
                  <div className="absolute -inset-3 rounded-full bg-amber-400/20 blur-xl" />
                  <div className="relative rounded-2xl border border-amber-400/30 bg-white/[0.06] p-3 shadow-[inset_0_1px_0_rgba(255,255,255,0.2)]">
                    <SofraBrandLogo className="h-12 w-12" />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <h4 className="text-sm font-black text-white">
                    {isAr ? (
                      <>
                        افتح مستشار <span className="text-amber-400">«ميلور AI»</span> بحساب Google
                      </>
                    ) : (
                      <>
                        Open <span className="text-amber-400">Melor AI</span> with Google
                      </>
                    )}
                  </h4>
                  <p className="text-[11px] text-zinc-400 leading-relaxed max-w-[270px] mx-auto">
                    {isAr
                      ? "تصفح الموقع والمنيو مفتوح للجميع؛ وبمجرد دخولك بـ Google بتستفيد من:"
                      : "Browsing the site and menu is open to everyone. Sign in with Google to unlock:"}
                  </p>
                </div>
                <div className="w-full space-y-1.5 text-start">
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                    <span>
                      {isAr
                        ? "حفظ محادثاتك وتوصيات الباقات لمشروعك تلقائياً"
                        : "Automatically save your chats and plan recommendations"}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-zinc-200">
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 shrink-0" />
                    <span>
                      {isAr
                        ? "ربط فوري لتسجيل مطعمك بدون انتظار كود OTP"
                        : "Instant link for restaurant signup without waiting for OTP"}
                    </span>
                  </div>
                </div>
                {authError && (
                  <p className="text-[11px] text-rose-400 font-bold">{authError}</p>
                )}
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-b from-white to-zinc-100 hover:to-white py-3 px-4 text-xs font-black text-zinc-950 shadow-[0_10px_30px_rgba(255,255,255,0.16)] ring-1 ring-white/40 transition active:scale-[0.98] cursor-pointer"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
                    <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
                    <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
                  </svg>
                  <span>{isAr ? "المتابعة بحساب Google" : "Continue with Google"}</span>
                </button>
              </div>
            ) : (
              <>

            {/* Context-Aware Quick Questions (Wrapped, Unclipped) */}
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 border-b border-white/10 bg-black/30">
              {(isDashboard
                ? isAr
                  ? [
                      "مبيعاتي كام النهارده؟",
                      "إيه أكتر صنف مطلوب؟",
                      "إزاي أزود أوردرات الدليفري؟",
                      "اشرحلي القسم المفتوح ده",
                    ]
                  : [
                      "What are my sales today?",
                      "Top-selling item?",
                      "How to grow delivery orders?",
                      "Explain this section",
                    ]
                : isAr
                  ? [
                      "بدون شاشة مطبخ؟",
                      "إزاي بتمنعوا الطلبات الوهمية؟",
                      "الفرق بين الباقات؟",
                      "التوفير ضد التطبيقات؟",
                      "إزاي بتطبع 80mm تلقائي؟",
                      "تحديث الأسعار بيسمع إمتى؟",
                      "إزاي أرفع المنيو بالـ AI؟",
                    ]
                  : [
                      "No kitchen screen?",
                      "Block fake orders?",
                      "Compare plans?",
                      "Savings vs apps?",
                      "Auto 80mm print?",
                      "Live price sync?",
                      "Import menu with AI?",
                    ]
              ).map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={loading}
                  onClick={() => handleAsk(chip)}
                  className="rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/50 hover:bg-amber-500/15 disabled:opacity-50 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Chat Messages with Distinct 3D Glass Bubbles */}
            <div className="no-scrollbar flex-1 overflow-y-auto p-3.5 space-y-3">
              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex flex-col ${m.role === "user" ? "items-start" : "items-end"}`}
                >
                  <div
                    className={`w-fit max-w-[82%] whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-[11.5px] leading-relaxed backdrop-blur-xl transition ${
                      m.role === "user"
                        ? "bg-gradient-to-br from-amber-500/25 via-amber-500/15 to-amber-600/10 border border-amber-400/40 border-t-amber-300/60 text-amber-50 font-semibold shadow-[0_8px_24px_rgba(245,158,11,0.18),inset_0_1px_0_rgba(255,255,255,0.25)]"
                        : m.isError
                        ? "bg-rose-500/10 border border-rose-400/35 text-rose-100 shadow-[0_10px_25px_rgba(0,0,0,0.45)]"
                        : "bg-gradient-to-br from-white/[0.1] via-white/[0.05] to-transparent border border-white/15 border-t-white/30 text-zinc-100 shadow-[0_10px_25px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]"
                    }`}
                  >
                    <div>{m.text}</div>
                    {m.isError && m.retryPrompt && (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => handleAsk(m.retryPrompt)}
                        className="mt-2 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2.5 py-1 text-[10px] font-black text-rose-200 hover:bg-rose-500/25 disabled:opacity-50 transition"
                      >
                        {isAr ? "إعادة المحاولة ↻" : "Retry ↻"}
                      </button>
                    )}
                    {m.recommendedPlan && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          window.dispatchEvent(
                            new CustomEvent("sofra:open-auth", {
                              detail: { mode: "register", plan: m.recommendedPlan },
                            })
                          );
                        }}
                        className="mt-2.5 w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 shadow-md hover:brightness-110 transition flex items-center justify-center gap-1.5"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        <span>
                          {m.recommendedPlan === "free"
                            ? isAr
                              ? "افتح التسجيل على باقة ستارتر المجانية ←"
                              : "Start Free with Sofra Starter →"
                            : m.recommendedPlan === "business"
                              ? isAr
                                ? "افتح التسجيل على باقة سُفرة ULTRA ←"
                                : "Sign up for Sofra ULTRA →"
                              : isAr
                                ? "افتح التسجيل على باقة سُفرة PRO ←"
                                : "Sign up for Sofra PRO →"}
                        </span>
                      </button>
                    )}
                    {mounted && m.createdAt && (
                      <div className="mt-1 text-[9.5px] text-zinc-400/80 tabular-nums text-end">
                        {formatChatTime(m.createdAt, isAr)}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex justify-end">
                  <AiTypingDots
                    label={
                      isAr
                        ? context === "dashboard"
                          ? "سُفرة يكتب"
                          : "ميلور يكتب"
                        : context === "dashboard"
                          ? "Sofra is typing"
                          : "Melor is typing"
                    }
                  />
                </div>
              )}
              <div ref={bottomRef} />
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="p-2.5 border-t border-white/10 bg-white/[0.03] flex items-end gap-1.5"
            >
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleAsk();
                  }
                }}
                placeholder={isAr ? "اسأل ميلور أي سؤال عن السيستم..." : "Ask Melor anything about SofraOS..."}
                className="flex-1 resize-none max-h-24 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-[11px] text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || loading}
                className="rounded-xl bg-amber-500 px-3 py-2 text-zinc-950 font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3D Concave Rotating Glass Orb Button for Melor */}
      <button
        type="button"
        aria-label={isAr ? "اسأل ميلور" : "Ask Melor"}
        onClick={() => setOpen((v) => !v)}
        className={`fixed ${orbBottomClass} left-3 sm:left-4 z-40 group flex flex-col items-center gap-1 sm:gap-1.5 focus:outline-none`}
      >
        <div className="relative flex items-center justify-center transition-transform duration-300 group-hover:scale-105 group-active:scale-95">
          {/* Ambient Back Glow */}
          <span className="pointer-events-none absolute -inset-2.5 rounded-full bg-gradient-to-tr from-amber-500/45 via-amber-400/15 to-emerald-400/40 blur-lg opacity-75 group-hover:opacity-100 transition duration-300 animate-pulse" />
          {/* Rotating Conic Halo Ring */}
          <span className="pointer-events-none absolute -inset-[2px] rounded-full bg-[conic-gradient(from_0deg,rgba(251,191,36,0.9),rgba(16,185,129,0.75),transparent_50%,rgba(251,191,36,0.9))] animate-[spin_5s_linear_infinite] opacity-85" />
          {/* Concave 3D Glass Sphere Body */}
          <div
            className="relative rounded-full bg-gradient-to-b from-[#06080C] via-[#10141F] to-[#1A2030] backdrop-blur-2xl border border-white/20 border-b-white/40 shadow-[inset_0_7px_14px_rgba(0,0,0,0.92),inset_0_-3px_8px_rgba(251,191,36,0.28),0_12px_28px_rgba(0,0,0,0.88)] flex items-center justify-center overflow-hidden h-11 w-11 p-1.5 sm:h-14 sm:w-14 sm:p-2"
          >
            {/* Curved Inner Glass Reflection */}
            <span className="pointer-events-none absolute inset-x-2 top-1 h-4 rounded-full bg-gradient-to-b from-white/25 to-transparent blur-[1px]" />
            <SofraBrandLogo className="relative h-7 w-7 sm:h-9 sm:w-9" />
          </div>
          <span
            className="absolute -top-0.5 -right-0.5 flex items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-zinc-950 shadow-md ring-2 ring-zinc-950 h-4 w-4 sm:h-5 sm:w-5"
          >
            <Sparkles className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          </span>
        </div>
        <span
          className="hidden sm:inline-flex rounded-full bg-[#0B0D13]/90 backdrop-blur-xl border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-lg"
        >
          {isAr ? "اسأل ميلور" : "Ask Melor"}
        </span>
      </button>
    </>
  );
}
