"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ChefHat,
  Check,
  Clock,
  Copy,
  KeyRound,
  Monitor,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Tv,
  ExternalLink,
} from "lucide-react";
import type { TerminalScreen } from "@/lib/terminalPairing";

interface ActiveCodeItem {
  id: string;
  label: string;
  allowedScreens: TerminalScreen[];
  expiresAt: number;
  createdAt: number;
}

interface PairedTerminalItem {
  id: string;
  label: string;
  allowedScreens: TerminalScreen[];
  deviceLabel?: string;
  pairedAt: number;
  lastSeenAt: number;
  revoked?: boolean;
  revokedAt?: number;
}

const SCREEN_META: Record<
  TerminalScreen,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  pos: { label: "الكاشير POS", icon: Monitor },
  kds: { label: "المطبخ KDS", icon: ChefHat },
  queue: { label: "شاشة النداء TV", icon: Tv },
};

export function TerminalPairingSection({
  slug,
  plan,
  isDemoMode,
  baseUrl,
}: {
  slug: string;
  plan?: string;
  isDemoMode: boolean;
  baseUrl: string;
}) {
  const [label, setLabel] = useState("جهاز الكاشير الرئيسي");
  const [selectedScreens, setSelectedScreens] = useState<TerminalScreen[]>(["pos"]);
  const [generating, setGenerating] = useState(false);
  const [loadingList, setLoadingList] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generatedCode, setGeneratedCode] = useState<{
    id: string;
    code: string;
    label: string;
    allowedScreens: TerminalScreen[];
    expiresAt: number;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [activeCodes, setActiveCodes] = useState<ActiveCodeItem[]>([]);
  const [terminals, setTerminals] = useState<PairedTerminalItem[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const loadList = useCallback(async () => {
    if (!slug || isDemoMode) return;
    setLoadingList(true);
    try {
      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list", slug }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        activeCodes?: ActiveCodeItem[];
        terminals?: PairedTerminalItem[];
      } | null;
      if (res.ok && data?.ok) {
        setActiveCodes(Array.isArray(data.activeCodes) ? data.activeCodes : []);
        setTerminals(Array.isArray(data.terminals) ? data.terminals : []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingList(false);
    }
  }, [slug, isDemoMode]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const toggleScreen = (scr: TerminalScreen) => {
    if ((scr === "kds" || scr === "queue") && plan !== "business" && !isDemoMode) return;
    setSelectedScreens((prev) => {
      if (prev.includes(scr)) {
        return prev.length > 1 ? prev.filter((s) => s !== scr) : prev;
      }
      return [...prev, scr];
    });
  };

  const handleGenerate = async () => {
    if (isDemoMode) {
      setError("وضع التجربة (nile-grill) يعمل مباشرة بدون ربط أجهزة.");
      return;
    }
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate-code",
          slug,
          label: label.trim() || "محطة كاشير",
          allowedScreens: selectedScreens,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        code?: string;
        label?: string;
        allowedScreens?: TerminalScreen[];
        expiresAt?: number;
        error?: string;
      } | null;
      if (!res.ok || !data?.ok || !data.code) {
        setError(data?.error || "تعذر توليد كود الربط");
        return;
      }
      setGeneratedCode({
        id: data.id || "",
        code: data.code,
        label: data.label || label,
        allowedScreens: data.allowedScreens || selectedScreens,
        expiresAt: data.expiresAt || Date.now() + 10 * 60 * 1000,
      });
      setCopiedCode(false);
      void loadList();
    } catch {
      setError("تعذر الاتصال بالسيرفر");
    } finally {
      setGenerating(false);
    }
  };

  const handleRevoke = async (opts: { terminalId?: string; codeId?: string }) => {
    try {
      const res = await fetch("/api/terminal-pairing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "revoke", slug, ...opts }),
      });
      if (res.ok) {
        if (opts.codeId && generatedCode?.id === opts.codeId) {
          setGeneratedCode(null);
        }
        void loadList();
      }
    } catch {
      // ignore
    }
  };

  const formatRemaining = (expiresAt: number) => {
    const diff = Math.max(0, Math.floor((expiresAt - now) / 1000));
    const m = Math.floor(diff / 60);
    const s = diff % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  };

  const activeTerminals = terminals.filter((t) => !t.revoked);
  const revokedTerminals = terminals.filter((t) => t.revoked).slice(0, 5);

  return (
    <div className="rounded-2xl border border-amber-500/25 border-t-amber-400/50 bg-[#0E1117] p-5 sm:p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-emerald-400" />
            <span>ربط أجهزة الكاشير والشاشات (/terminal)</span>
          </h2>
          <p className="text-xs text-zinc-400 leading-relaxed max-w-2xl">
            اربط كمبيوتر الكاشير أو تابلت المطبخ أو شاشة النداء بكود مؤقت من 6 أرقام (لمرة واحدة — صالح 10 دقائق) بدون تسجيل دخول حساب المالك على جهاز الموظفين.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/terminal"
            target="_blank"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
          >
            <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
            <span>فتح /terminal</span>
          </Link>
          {!isDemoMode && (
            <button
              type="button"
              onClick={() => void loadList()}
              disabled={loadingList}
              aria-label="تحديث الأجهزة"
              className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 p-2 text-zinc-300 hover:text-white transition"
            >
              <RefreshCw className={`h-4 w-4 ${loadingList ? "animate-spin" : ""}`} />
            </button>
          )}
        </div>
      </div>

      {/* Generator Card */}
      <div className="rounded-2xl border border-white/10 bg-[#13161F] p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div>
            <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
              اسم المحطة / الجهاز
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="مثال: كاشير الصالة الرئيسي"
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-[11px] font-bold text-zinc-300 mb-1.5">
              الشاشات المسموح فتحها على هذا الجهاز
            </label>
            <div className="flex flex-wrap gap-2">
              {(["pos", "kds", "queue"] as TerminalScreen[]).map((scr) => {
                const Meta = SCREEN_META[scr];
                const Icon = Meta.icon;
                const active = selectedScreens.includes(scr);
                const locked = (scr === "kds" || scr === "queue") && plan !== "business" && !isDemoMode;
                return (
                  <button
                    key={scr}
                    type="button"
                    disabled={locked}
                    onClick={() => toggleScreen(scr)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-[11px] font-bold transition ${
                      active
                        ? "border-amber-400 bg-amber-500/20 text-amber-200"
                        : locked
                        ? "border-white/5 bg-white/[0.02] text-zinc-500 cursor-not-allowed"
                        : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{Meta.label}</span>
                    {locked && <span className="text-[9px] text-amber-400">(ULTRA)</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-zinc-400">
            الرابط على جهاز الكاشير:{" "}
            <span dir="ltr" className="font-mono text-emerald-300 font-bold">
              {baseUrl}/terminal
            </span>
          </p>
          <button
            type="button"
            disabled={generating || isDemoMode}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{generating ? "جاري التوليد..." : "توليد كود ربط (6 أرقام)"}</span>
          </button>
        </div>

        {error && <p className="text-xs font-bold text-rose-400">{error}</p>}

        {generatedCode && generatedCode.expiresAt > now && (
          <div className="rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs font-black text-emerald-300 flex items-center gap-1.5">
                <KeyRound className="h-4 w-4" />
                <span>كود ربط مؤقت جاهز لمرة واحدة — {generatedCode.label}</span>
              </p>
              <p className="text-[11px] text-zinc-300">
                افتح <strong dir="ltr" className="font-mono text-white">/terminal</strong> على جهاز الكاشير وأدخل الكود خلال{" "}
                <strong dir="ltr" className="font-mono text-amber-300">
                  {formatRemaining(generatedCode.expiresAt)}
                </strong>
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <span
                dir="ltr"
                className="rounded-xl border border-amber-400/50 bg-[#07090D] px-4 py-2 font-mono text-2xl font-black tracking-[0.35em] text-amber-300"
              >
                {generatedCode.code}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(generatedCode.code);
                  setCopiedCode(true);
                  setTimeout(() => setCopiedCode(false), 2000);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/15 transition"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedCode ? "تم النسخ" : "نسخ"}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Pending Active Codes */}
      {!isDemoMode && activeCodes.filter((c) => c.expiresAt > now).length > 0 && (
        <div className="space-y-2">
          <h3 className="text-xs font-black text-zinc-300 flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-amber-400" />
            <span>أكواد ربط فعالة بانتظار الاستخدام</span>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {activeCodes
              .filter((c) => c.expiresAt > now)
              .map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-white/10 bg-[#13161F] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-white truncate">{c.label}</p>
                    <p className="text-[10px] text-zinc-400">
                      الشاشات: {c.allowedScreens.map((s) => SCREEN_META[s].label).join(" • ")} • ينتهي خلال{" "}
                      <span dir="ltr" className="font-mono text-amber-300">
                        {formatRemaining(c.expiresAt)}
                      </span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRevoke({ codeId: c.id })}
                    className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20 shrink-0"
                    title="إلغاء الكود"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Paired Terminals List */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-black text-zinc-300">
            الأجهزة المربوطة حالياً ({activeTerminals.length})
          </h3>
        </div>
        {isDemoMode ? (
          <p className="rounded-xl border border-white/10 bg-[#13161F] p-3 text-xs text-zinc-400">
            في وضع التجربة (nile-grill) يمكنك فتح شاشات POS / KDS / Queue مباشرة بدون ربط أجهزة.
          </p>
        ) : activeTerminals.length === 0 ? (
          <p className="rounded-xl border border-white/10 bg-[#13161F] p-3 text-xs text-zinc-400">
            لا توجد أجهزة مربوطة حتى الآن — ولّد كود ربط من 6 أرقام لربط أول جهاز كاشير.
          </p>
        ) : (
          <div className="space-y-2">
            {activeTerminals.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-emerald-500/25 bg-[#13161F] px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                    <span className="font-black text-white">{t.label}</span>
                    {t.deviceLabel && (
                      <span className="text-[10px] text-zinc-400 font-mono" dir="ltr">
                        ({t.deviceLabel})
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                    {t.allowedScreens.map((s) => (
                      <span
                        key={s}
                        className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 font-bold text-amber-300"
                      >
                        {SCREEN_META[s].label}
                      </span>
                    ))}
                    <span className="text-zinc-500">
                      • تم الربط:{" "}
                      {new Date(t.pairedAt).toLocaleString("ar-EG", {
                        dateStyle: "short",
                        timeStyle: "short",
                      })}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRevoke({ terminalId: t.id })}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/15 px-3 py-2 text-[11px] font-black text-rose-300 hover:bg-rose-500/25 transition shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>إلغاء الربط</span>
                </button>
              </div>
            ))}
          </div>
        )}

        {revokedTerminals.length > 0 && (
          <div className="pt-2 space-y-1.5">
            <p className="text-[10px] font-bold text-zinc-500">أجهزة تم فصلها مؤخراً:</p>
            {revokedTerminals.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 flex items-center justify-between text-[11px] text-zinc-500"
              >
                <span className="truncate">{t.label}</span>
                <span className="text-rose-400/80 font-bold shrink-0">ملغى الربط</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
