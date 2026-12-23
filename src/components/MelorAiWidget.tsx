"use client";

import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Send, X, Sparkles, Loader2 } from "lucide-react";
import { SofraBrandLogo } from "@/components/SofraWordmark";

interface ChatMsg {
  id: string;
  role: "user" | "bot";
  text: string;
}

const MEMORY_KEY = "sofra_melor_memory_v1";

export function MelorAiWidget({
  orbBottomClass = "bottom-6",
  windowBottomClass = "bottom-28",
}: {
  orbBottomClass?: string;
  windowBottomClass?: string;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [memory, setMemory] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      role: "bot",
      text: "أهلاً بيك! أنا «ميلور» مستشارك في سُفرة 👋 اسألني عن التوفير ضد تطبيقات التوصيل، إزاي يشتغل بدون شاشة مطبخ، أو أنسب باقة لمكانك.",
    },
  ]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(MEMORY_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) setMemory(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  const handleAsk = async (customText?: string) => {
    const query = (customText ?? input).trim();
    if (!query || loading) return;

    setMessages((prev) => [...prev, { id: `u-${Date.now()}`, role: "user", text: query }]);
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
        }),
      });
      const data = await res.json();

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
        { id: `b-${Date.now() + 1}`, role: "bot", text: data.reply },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        { id: `err-${Date.now()}`, role: "bot", text: "حصلت مشكلة بسيطة، جرب تسألني تاني!" },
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
            initial={{ opacity: 0, y: 16, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 340, damping: 28 }}
            className={`fixed ${windowBottomClass} left-4 z-50 w-[calc(100vw-2rem)] max-w-[370px] h-[440px] rounded-3xl bg-[#0B0D13]/90 backdrop-blur-2xl border border-white/20 border-t-white/35 text-zinc-100 flex flex-col shadow-[0_30px_80px_rgba(0,0,0,0.9),0_0_40px_rgba(245,158,11,0.12),inset_0_1px_0_rgba(255,255,255,0.2)] overflow-hidden`}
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
                      ميلور — مستشار سُفرة
                    </span>
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  </h3>
                  <p className="text-[10px] text-emerald-400/90 truncate">
                    {memory.length > 0 ? `الذاكرة: ${memory[memory.length - 1]}` : "متاح 24/7 للرد على استفساراتك"}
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

            {/* Quick Owner Questions (Swipeable, Zero Scrollbar) */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 py-2.5 border-b border-white/10 bg-black/30">
              {[
                "بدون شاشة مطبخ؟",
                "إزاي بتمنعوا الطلبات الوهمية؟",
                "الفرق بين الباقات؟",
                "التوفير ضد التطبيقات؟",
                "إزاي بتطبع 80mm تلقائي؟",
                "تحديث الأسعار بيسمع إمتى؟",
                "إزاي أرفع المنيو بالـ AI؟",
              ].map((chip) => (
                <button
                  key={chip}
                  onClick={() => handleAsk(chip)}
                  className="shrink-0 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-[10px] font-bold text-zinc-200 hover:border-amber-400/50 hover:bg-amber-500/15 transition"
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
                    className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-[11.5px] leading-relaxed backdrop-blur-xl transition ${
                      m.role === "user"
                        ? "bg-gradient-to-br from-amber-500/25 via-amber-500/15 to-amber-600/10 border border-amber-400/40 border-t-amber-300/60 text-amber-50 font-semibold shadow-[0_8px_24px_rgba(245,158,11,0.18),inset_0_1px_0_rgba(255,255,255,0.25)]"
                        : "bg-gradient-to-br from-white/[0.1] via-white/[0.05] to-transparent border border-white/15 border-t-white/30 text-zinc-100 shadow-[0_10px_25px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.18)]"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex justify-end">
                  <div className="flex items-center gap-1.5 rounded-2xl bg-white/[0.06] px-3 py-2 text-[11px] text-zinc-400">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>ميلور بيكتب...</span>
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAsk();
              }}
              className="p-2.5 border-t border-white/10 bg-white/[0.03] flex gap-1.5"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اسأل ميلور أي سؤال عن السيستم..."
                className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-[11px] text-white placeholder:text-zinc-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading}
                className="rounded-xl bg-amber-500 px-3 py-2 text-zinc-950 font-bold disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3D Concave Rotating Glass Orb Button for Melor */}
      <button
        onClick={() => setOpen((v) => !v)}
        className={`fixed ${orbBottomClass} left-4 z-40 group flex flex-col items-center gap-1.5 focus:outline-none`}
      >
        <div className="relative flex items-center justify-center transition-transform duration-300 group-hover:scale-105 group-active:scale-95">
          {/* Ambient Back Glow */}
          <span className="pointer-events-none absolute -inset-2.5 rounded-full bg-gradient-to-tr from-amber-500/45 via-amber-400/15 to-emerald-400/40 blur-lg opacity-75 group-hover:opacity-100 transition duration-300 animate-pulse" />
          {/* Rotating Conic Halo Ring */}
          <span className="pointer-events-none absolute -inset-[2px] rounded-full bg-[conic-gradient(from_0deg,rgba(251,191,36,0.9),rgba(16,185,129,0.75),transparent_50%,rgba(251,191,36,0.9))] animate-[spin_5s_linear_infinite] opacity-85" />
          {/* Concave 3D Glass Sphere Body */}
          <div className="relative h-14 w-14 rounded-full bg-gradient-to-b from-[#06080C] via-[#10141F] to-[#1A2030] backdrop-blur-2xl border border-white/20 border-b-white/40 p-2 shadow-[inset_0_7px_14px_rgba(0,0,0,0.92),inset_0_-3px_8px_rgba(251,191,36,0.28),0_12px_28px_rgba(0,0,0,0.88)] flex items-center justify-center overflow-hidden">
            {/* Curved Inner Glass Reflection */}
            <span className="pointer-events-none absolute inset-x-2 top-1 h-4 rounded-full bg-gradient-to-b from-white/25 to-transparent blur-[1px]" />
            <SofraBrandLogo className="relative h-9 w-9" />
          </div>
          <span className="absolute -top-0.5 -right-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-zinc-950 shadow-md ring-2 ring-zinc-950">
            <Sparkles className="h-3 w-3" />
          </span>
        </div>
        <span className="rounded-full bg-[#0B0D13]/90 backdrop-blur-xl border border-amber-400/30 px-2.5 py-0.5 text-[10px] font-extrabold text-white shadow-lg">
          اسأل ميلور
        </span>
      </button>
    </>
  );
}
