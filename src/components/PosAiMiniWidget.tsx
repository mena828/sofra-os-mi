"use client";

import React, { useEffect, useState } from "react";
import { Sparkles, Send, X, ShieldAlert } from "lucide-react";
import { AiTypingDots } from "@/components/AiTypingDots";

const MAX_MESSAGES = 10;
const WINDOW_MS = 30 * 60 * 1000; // 30 minutes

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
}

export function PosAiMiniWidget({
  restaurantSlug,
  restaurantName,
  posSnapshot,
}: PosAiMiniWidgetProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [timestamps, setTimestamps] = useState<number[]>([]);
  const [messages, setMessages] = useState<
    Array<{ id: string; role: "user" | "bot"; text: string; isError?: boolean; retryPrompt?: string }>
  >([
    {
      id: "pos-welcome",
      role: "bot",
      text: "أهلاً بك في مساعد الكاشير. اسألني في أمور الشغل فقط (الطابعة، الطلب السريع F2، الأوفلاين، الوردية). الحد الأقصى: 10 رسائل كل 30 دقيقة.",
    },
  ]);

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

    const userMsg = { id: `u-${Date.now()}`, role: "user" as const, text: q };
    setMessages((prev) => [...prev, userMsg]);
    if (!custom) setInput("");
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
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `b-${Date.now()}`,
          role: "bot",
          text: "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
          isError: true,
          retryPrompt: q,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="no-print fixed bottom-12 right-3 z-30">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          title="مساعد الكاشير الذكي (10 رسائل / 30 دقيقة)"
          className="flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-[#12151E]/90 backdrop-blur-xl px-3 py-1.5 text-[11px] font-black text-amber-300 shadow-lg hover:bg-amber-500/15 hover:border-amber-400/60 transition"
        >
          <Sparkles className="h-3.5 w-3.5 text-amber-400" />
          <span>مساعد الكاشير</span>
        </button>
      ) : (
        <div className="w-[310px] sm:w-[340px] rounded-2xl border border-white/15 bg-[#0D1017]/95 backdrop-blur-2xl shadow-[0_24px_70px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-white/10 bg-white/[0.03]">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <div>
                <p className="text-xs font-black text-white">مساعد الكاشير</p>
                <p className="text-[10px] text-zinc-400">
                  متبقي{" "}
                  <span className={remaining <= 2 ? "text-rose-400 font-bold" : "text-emerald-400 font-bold"}>
                    {remaining}/{MAX_MESSAGES}
                  </span>{" "}
                  رسائل (كل 30 د)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Quick POS Chips */}
          <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 py-2 border-b border-white/10 bg-black/25">
            {["الطابعة لا تطبع", "كيف أعمل طلب أوفلاين؟", "إيقاف الدليفري مؤقتاً"].map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={remaining === 0 || loading}
                onClick={() => sendMessage(chip)}
                className="shrink-0 rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/40 disabled:opacity-40"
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
                className={`rounded-xl px-3 py-2 leading-relaxed ${
                  m.role === "user"
                    ? "bg-amber-500/20 border border-amber-400/30 text-amber-100 mr-6"
                    : "bg-white/[0.05] border border-white/10 text-zinc-200 ml-4"
                }`}
              >
                <p>{m.text}</p>
                {m.isError && m.retryPrompt && (
                  <button
                    type="button"
                    onClick={() => sendMessage(m.retryPrompt)}
                    className="mt-1.5 rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 text-[10px] font-black text-rose-200 hover:bg-rose-500/25"
                  >
                    إعادة المحاولة ↻
                  </button>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex justify-end">
                <AiTypingDots label="يكتب الآن" />
              </div>
            )}
          </div>

          {/* Input or Quota Lock */}
          <div className="p-2.5 border-t border-white/10 bg-black/40">
            {remaining === 0 ? (
              <div className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-[11px] font-bold text-rose-300">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>انتهى الحد (10 رسائل). يتجدد تلقائياً خلال {resetMinutes} دقيقة.</span>
              </div>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="اسأل في شغل الكاشير..."
                  className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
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
      )}
    </div>
  );
}
