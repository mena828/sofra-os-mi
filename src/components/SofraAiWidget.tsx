"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { MenuItem } from "@/lib/types";
import { Send, X, Plus, Sparkles } from "lucide-react";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { AiTypingDots } from "@/components/AiTypingDots";

interface Props {
  restaurantName: string;
  menuItems: MenuItem[];
  primaryColor: string;
  onAddToCart: (item: MenuItem) => void;
}

interface ChatMsg {
  id: string;
  role: "user" | "bot";
  text: string;
  createdAt?: string;
  recommendations?: MenuItem[];
  isError?: boolean;
  retryPrompt?: string;
}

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

export function SofraAiWidget({ restaurantName, menuItems, primaryColor, onAddToCart }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [learnedPrefs, setLearnedPrefs] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      role: "bot",
      text: "أهلاً بك! أنا «سُفرة AI» مساعدك الذكي لاختيار وجبتك ✨🍽️\nأخبرني بما تشتهيه اليوم: مشويات على الفحم 🔥، برجر بالجبنة 🧀، أم مشروبات منعشة 🥤؟",
    },
  ]);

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

  const handleAsk = async (customText?: string) => {
    const query = (customText ?? input).trim();
    if (!query || loading) return;

    const userMsg: ChatMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: query,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!customText) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/sofra-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: query,
          restaurantName,
          menuItems,
          history: messages.map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.reply) {
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "bot",
            text: data?.reply || "حصلت مشكلة في الاتصال، جرب تاني!",
            createdAt: new Date().toISOString(),
            isError: true,
            retryPrompt: query,
          },
        ]);
        return;
      }
      const recs = menuItems.filter(
        (m) => Array.isArray(data.recommendedIds) && data.recommendedIds.includes(m.id)
      );

      if (data.learnedPref && !learnedPrefs.includes(data.learnedPref)) {
        setLearnedPrefs((prev) => [...prev, data.learnedPref]);
      }

      const botMsg: ChatMsg = {
        id: `b-${Date.now() + 1}`,
        role: "bot",
        text: data.reply,
        createdAt: new Date().toISOString(),
        recommendations: recs,
      };
      setMessages((prev) => [...prev, botMsg]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "bot",
          text: "حصلت مشكلة في الاتصال، جرب تاني!",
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
      {/* Compact Floating Glassmorphic Rectangle Directly Above the 3D Orb */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className="fixed bottom-[148px] left-3 md:bottom-24 md:left-6 z-[85] w-[calc(100vw-1.5rem)] max-w-[370px] h-[440px] max-h-[68dvh] rounded-3xl bg-slate-950/95 backdrop-blur-xl border border-white/20 border-t-white/35 text-zinc-100 flex flex-col shadow-[0_30px_80px_rgba(0,0,0,0.92),0_0_40px_rgba(245,158,11,0.12),inset_0_1px_0_rgba(255,255,255,0.2)] overflow-hidden"
          >
            {/* Header with 3D Glowing Glass Logo (Unified with Melor AI) */}
            <div className="flex items-center justify-between px-4 py-3 border-b border-white/10 bg-gradient-to-l from-white/[0.06] to-transparent">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative shrink-0">
                  <span className="absolute -inset-1 rounded-xl bg-amber-500/40 blur-md" />
                  <div
                    style={{ borderColor: primaryColor }}
                    className="relative h-9 w-9 rounded-xl border bg-zinc-950 p-0.5 shadow-[0_6px_18px_rgba(245,158,11,0.35),inset_0_1px_1px_rgba(255,255,255,0.3)] overflow-hidden flex items-center justify-center"
                  >
                    <SofraBrandLogo className="h-full w-full" />
                  </div>
                </div>
                <div className="min-w-0">
                  <h3 className="text-xs font-black flex items-center gap-1.5">
                    <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-emerald-300 bg-clip-text text-transparent">
                      سُفرة AI — مستشار المنيو
                    </span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  </h3>
                  <p className="text-[10px] text-emerald-400/90 truncate">
                    {learnedPrefs.length > 0
                      ? `ذوقك: ${learnedPrefs.join(" • ")}`
                      : "متصل بالمنيو — اسألني أي حاجة"}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-full bg-white/10 p-1.5 text-zinc-300 hover:bg-white/20 hover:text-white transition"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Quick Mood Chips */}
            <div className="flex flex-wrap items-center gap-1.5 px-3 py-2.5 border-b border-white/10 bg-black/30">
              {["حاجة حرشة 🔥", "بتبظ جبنة 🧀", "مشويات 🍖", "عصير منعش 🍹"].map((chip) => (
                <button
                  key={chip}
                  type="button"
                  disabled={loading}
                  onClick={() => handleAsk(chip)}
                  className="rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/50 hover:bg-amber-500/15 disabled:opacity-50 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Messages */}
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
                        إعادة المحاولة ↻
                      </button>
                    )}
                    {mounted && m.createdAt && (
                      <div className="mt-1 text-[9.5px] text-zinc-400/80 tabular-nums text-left">
                        {formatChatTime(m.createdAt)}
                      </div>
                    )}
                  </div>

                  {m.recommendations && m.recommendations.length > 0 && (
                    <div className="mt-1.5 w-full space-y-1.5">
                      {m.recommendations.map((rec) => (
                        <div
                          key={rec.id}
                          className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.06] p-2"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <img
                              src={rec.image}
                              alt={rec.nameAr}
                              className="h-9 w-9 rounded-lg object-cover shrink-0"
                            />
                            <div className="min-w-0">
                              <p className="text-[11px] font-bold text-white truncate">{rec.nameAr}</p>
                              <p style={{ color: primaryColor }} className="text-[11px] font-extrabold">
                                {rec.price} ج.م
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => onAddToCart(rec)}
                            style={{ backgroundColor: primaryColor }}
                            className="shrink-0 flex items-center gap-0.5 rounded-lg px-2 py-1 text-[10px] font-black text-zinc-950"
                          >
                            <Plus className="h-3 w-3" />
                            أضف
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="flex justify-end">
                  <AiTypingDots label="سُفرة يكتب" />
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
                placeholder="اكتب مزاجك هنا..."
                className="flex-1 resize-none max-h-24 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-[11px] text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!input.trim() || loading}
                style={{ backgroundColor: primaryColor }}
                className="rounded-xl px-3 py-2 text-zinc-950 font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3D Concave Rotating Glass Orb Button for Sofra AI */}
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="اسأل سُفرة"
        className="fixed bottom-[88px] left-3 md:bottom-6 md:left-6 z-40 group flex flex-col items-center gap-1 focus:outline-none"
      >
        <div className="relative flex items-center justify-center transition-transform duration-300 group-hover:scale-105 group-active:scale-95">
          {/* Ambient Back Glow */}
          <span
            style={{ backgroundColor: primaryColor }}
            className="pointer-events-none absolute -inset-2 rounded-full opacity-35 blur-lg group-hover:opacity-75 transition duration-300 animate-pulse"
          />
          {/* Rotating Conic Halo Ring */}
          <span className="pointer-events-none absolute -inset-[2px] rounded-full bg-[conic-gradient(from_0deg,rgba(251,191,36,0.9),rgba(16,185,129,0.75),transparent_50%,rgba(251,191,36,0.9))] animate-[spin_5s_linear_infinite] opacity-85" />
          {/* Concave 3D Glass Sphere Body */}
          <div className="relative h-11 w-11 sm:h-14 sm:w-14 rounded-full bg-gradient-to-b from-[#06080C] via-[#10141F] to-[#1A2030] backdrop-blur-2xl border border-white/20 border-b-white/40 p-1.5 sm:p-2 shadow-[inset_0_7px_14px_rgba(0,0,0,0.92),inset_0_-3px_8px_rgba(251,191,36,0.28),0_12px_28px_rgba(0,0,0,0.88)] flex items-center justify-center overflow-hidden">
            <span className="pointer-events-none absolute inset-x-2 top-1 h-3 sm:h-4 rounded-full bg-gradient-to-b from-white/25 to-transparent blur-[1px]" />
            <SofraBrandLogo className="relative h-7 w-7 sm:h-9 sm:w-9" />
          </div>
          <span
            style={{ backgroundColor: primaryColor }}
            className="absolute -top-0.5 -right-0.5 flex h-4 w-4 sm:h-5 sm:w-5 items-center justify-center rounded-full text-zinc-950 shadow-md ring-2 ring-zinc-950"
          >
            <Sparkles className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          </span>
        </div>
        <span className="hidden sm:inline-block rounded-full bg-[#0B0D13]/90 backdrop-blur-xl border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-lg">
          اسأل سُفرة
        </span>
      </button>
    </>
  );
}
