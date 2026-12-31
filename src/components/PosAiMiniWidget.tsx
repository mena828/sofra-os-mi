"use client";

import React, { useEffect, useRef, useState } from "react";
import { Sparkles, Send, X, ShieldAlert } from "lucide-react";
import { AiTypingDots } from "@/components/AiTypingDots";

const MAX_MESSAGES = 10;
const WINDOW_MS = 30 * 60 * 1000; // 30 minutes

function formatChatTime(iso?: string): string {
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
}

interface PosAiMiniWidgetProps {
  restaurantSlug: string;
  restaurantName: string;
  posSnapshot?: {
    pendingCount: number;
    isOnline: boolean;
    isPrinterReady: boolean;
    deliveryPaused: boolean;
    isOpen: boolean;
  };
  allowDeliveryToggle?: boolean;
  onToggleDelivery?: (paused: boolean) => void;
  variant?: "floating" | "topbar";
  lang?: "ar" | "en";
}

export function PosAiMiniWidget({
  restaurantSlug,
  restaurantName,
  posSnapshot,
  allowDeliveryToggle = true,
  onToggleDelivery,
  variant = "floating",
  lang = "ar",
}: PosAiMiniWidgetProps) {
  const isEn = lang === "en";
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [timestamps, setTimestamps] = useState<number[]>([]);
  const [messages, setMessages] = useState<
    Array<{
      id: string;
      role: "user" | "bot";
      text: string;
      createdAt?: string;
      isError?: boolean;
      retryPrompt?: string;
    }>
  >([
    {
      id: "pos-welcome",
      role: "bot",
      text: "أهلاً بك في مساعد الكاشير. اسألني في أمور الشغل فقط (الطابعة، الطلب السريع F2، الأوفلاين، الوردية). الحد الأقصى: 10 رسائل كل 30 دقيقة.",
    },
  ]);

  useEffect(() => {
    setMounted(true);
    setMessages((prev) =>
      prev.map((m) => (m.id === "pos-welcome" && !m.createdAt ? { ...m, createdAt: new Date().toISOString() } : m))
    );
  }, []);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 40);
    return () => window.clearTimeout(id);
  }, [open, messages, loading]);

  const storageKey = `sofra_pos_ai_quota_${restaurantSlug}`;

  const pruneTimestamps = (list: number[]) => {
    const cutoff = Date.now() - WINDOW_MS;
    return list.filter((t) => t > cutoff);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as number[];
        if (Array.isArray(parsed)) {
          const valid = pruneTimestamps(parsed);
          setTimestamps(valid);
          localStorage.setItem(storageKey, JSON.stringify(valid));
        }
      }
    } catch {
      // ignore
    }
  }, [storageKey]);

  const activeTimestamps = pruneTimestamps(timestamps);
  const remaining = Math.max(0, MAX_MESSAGES - activeTimestamps.length);
  const oldestActive = activeTimestamps[0];
  const resetMinutes = oldestActive
    ? Math.max(1, Math.ceil((oldestActive + WINDOW_MS - Date.now()) / 60000))
    : 0;

  const sendMessage = async (custom?: string) => {
    const q = (custom ?? input).trim();
    if (!q || loading) return;

    const currentValid = pruneTimestamps(timestamps);
    if (currentValid.length >= MAX_MESSAGES) {
      setTimestamps(currentValid);
      return;
    }

    const nextStamps = [...currentValid, Date.now()];
    setTimestamps(nextStamps);
    try {
      localStorage.setItem(storageKey, JSON.stringify(nextStamps));
    } catch {
      // ignore
    }

    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user" as const,
      text: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!custom) setInput("");

    // Direct local POS action: pause or resume delivery immediately
    const wantsPause = /إيقاف\s*الدليفري|اوقف\s*الدليفري|وقف\s*الدليفري|pause\s*delivery/i.test(q);
    const wantsResume = /تشغيل\s*الدليفري|شغل\s*الدليفري|فتح\s*الدليفري|resume\s*delivery/i.test(q);
    if ((wantsPause || wantsResume) && onToggleDelivery) {
      if (!allowDeliveryToggle) {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: "bot",
            text: "تعديل حالة الدليفري مقفول حالياً من إعدادات المدير 🔒",
            createdAt: new Date().toISOString(),
          },
        ]);
        return;
      }
      const nextPaused = wantsPause ? true : false;
      onToggleDelivery(nextPaused);
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: "bot",
          text: nextPaused
            ? "✓ تم إيقاف الدليفري مؤقتاً الآن — تم تحديث الشريط العلوي ومنيو الأونلاين إلى «الدليفري متوقف»."
            : "✓ تم تشغيل الدليفري الآن — المنيو أونلاين والكاشير جاهزان لاستقبال طلبات الدليفري.",
          createdAt: new Date().toISOString(),
        },
      ]);
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/melor-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: q,
          context: "pos",
          restaurantName,
          restaurantSnapshot: {
            name: restaurantName,
            ...posSnapshot,
          },
          history: messages.slice(-4),
        }),
      });
      const data = await res.json();
      if (!res.ok || data.allFailed) {
        setMessages((prev) => [
          ...prev,
          {
            id: `b-${Date.now()}`,
            role: "bot",
            text: data.reply || "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
            createdAt: new Date().toISOString(),
            isError: true,
            retryPrompt: q,
          },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: "bot",
          text: data.reply || "حدث خطأ بسيط، حاول مرة أخرى.",
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: "bot",
          text: "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
          createdAt: new Date().toISOString(),
          isError: true,
          retryPrompt: q,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const triggerButton =
    variant === "topbar" ? (
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={isEn ? "Cashier AI Assistant (10 msgs / 30 min)" : "مساعد الكاشير الذكي (10 رسائل / 30 دقيقة)"}
        className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition shrink-0 ${
          open
            ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
            : "border-amber-400/35 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 hover:border-amber-400/60"
        }`}
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
        <span>{isEn ? "Cashier AI" : "مساعد الكاشير"}</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={isEn ? "Cashier AI Assistant (10 msgs / 30 min)" : "مساعد الكاشير الذكي (10 رسائل / 30 دقيقة)"}
        className="flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-[#12151E]/90 backdrop-blur-xl px-3 py-1.5 text-[11px] font-black text-amber-300 shadow-lg hover:bg-amber-500/15 hover:border-amber-400/60 transition"
      >
        <Sparkles className="h-3.5 w-3.5 text-amber-400" />
        <span>{isEn ? "Cashier AI" : "مساعد الكاشير"}</span>
      </button>
    );

  const drawerContent = (
    <div className="w-[310px] sm:w-[360px] max-w-[calc(100vw-24px)] rounded-2xl border border-white/20 bg-slate-950/95 backdrop-blur-xl shadow-[0_24px_70px_rgba(0,0,0,0.92)] overflow-hidden flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10 bg-white/[0.03]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <div>
                <p className="text-xs font-black text-white">
                  {isEn ? "Cashier AI Assistant" : "مساعد الكاشير"}
                </p>
                <p className="text-[10px] text-zinc-400">
                  {isEn ? "Remaining " : "متبقي "}
                  <span className={remaining <= 2 ? "text-rose-400 font-bold" : "text-emerald-400 font-bold"}>
                    {remaining}/{MAX_MESSAGES}
                  </span>{" "}
                  {isEn ? "msgs (per 30m)" : "رسائل (كل 30 د)"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={isEn ? "Close assistant" : "إغلاق المساعد"}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick POS Chips */}
          <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-white/10 bg-black/25">
            {(isEn
              ? [
                  "Printer not printing",
                  "How to create offline order?",
                  posSnapshot?.deliveryPaused ? "تشغيل الدليفري" : "إيقاف الدليفري مؤقتاً",
                ]
              : [
                  "الطابعة لا تطبع",
                  "كيف أعمل طلب أوفلاين؟",
                  posSnapshot?.deliveryPaused ? "تشغيل الدليفري" : "إيقاف الدليفري مؤقتاً",
                ]
            ).map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={remaining === 0 || loading}
                onClick={() => sendMessage(chip)}
                className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/40 disabled:opacity-40"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Messages */}
          <div className="max-h-56 overflow-y-auto p-3 space-y-2 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-start" : "items-end"}`}
              >
                <div
                  className={`w-fit max-w-[82%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 leading-relaxed ${
                    m.role === "user"
                      ? "bg-amber-500/20 border border-amber-400/30 text-amber-100"
                      : m.isError
                      ? "bg-rose-500/10 border border-rose-400/35 text-rose-100"
                      : "bg-white/[0.06] border border-white/10 text-zinc-200"
                  }`}
                >
                  <p>{m.text}</p>
                  {m.isError && m.retryPrompt && (
                    <button
                      type="button"
                      disabled={loading || remaining === 0}
                      onClick={() => sendMessage(m.retryPrompt)}
                      className="mt-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-200 hover:bg-rose-500/25 disabled:opacity-40"
                    >
                      {isEn ? "Retry ↻" : "إعادة المحاولة ↻"}
                    </button>
                  )}
                  {mounted && m.createdAt && (
                    <div className="mt-1 text-[9.5px] text-zinc-400/80 tabular-nums text-left">
                      {formatChatTime(m.createdAt)}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="flex justify-end">
                <AiTypingDots label={isEn ? "Typing" : "يكتب الآن"} />
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input or Quota Lock */}
          <div className="p-2.5 border-t border-white/10 bg-black/40">
            {remaining === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-bold text-rose-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>
                  {isEn
                    ? `Limit reached (10 msgs). Resets in ${resetMinutes} min.`
                    : `انتهى الحد (10 رسائل). يتجدد تلقائياً خلال ${resetMinutes} دقيقة.`}
                </span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-end gap-1.5"
              >
                <textarea
                  rows={1}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      sendMessage();
                    }
                  }}
                  placeholder={isEn ? "Ask about POS operations..." : "اسأل في شغل الكاشير..."}
                  className="flex-1 resize-none max-h-24 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!input.trim() || loading}
                  className="rounded-xl bg-amber-500 p-2 text-zinc-950 hover:brightness-110 disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        </div>
  );

  if (variant === "topbar") {
    return (
      <div className="relative print:hidden no-print shrink-0">
        {triggerButton}
        {open && (
          <>
            <div
              className="fixed inset-0 z-[80]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              className={`fixed top-16 sm:top-[6.25rem] ${
                isEn ? "right-3 sm:right-4" : "left-3 sm:left-4"
              } z-[85]`}
            >
              {drawerContent}
            </div>
          </>
        )}
      </div>
    );
  }

  return (
    <div className={`print:hidden no-print fixed bottom-3 left-3 ${open ? "z-[85]" : "z-30"}`}>
      {!open ? triggerButton : drawerContent}
    </div>
  );
}
