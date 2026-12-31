"use client";

import React, { useCallback, useEffect } from "react";
import { Delete, RotateCcw } from "lucide-react";

export interface NumericPinKeypadProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit?: () => void;
  maxLength?: number;
  minLength?: number;
  masked?: boolean;
  label?: string;
  hint?: string;
  error?: string | null;
  disabled?: boolean;
  submitLabel?: string;
  loading?: boolean;
  accent?: "amber" | "emerald" | "rose";
  enableKeyboard?: boolean;
  showSlots?: boolean;
  className?: string;
}

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function NumericPinKeypad({
  value,
  onChange,
  onSubmit,
  maxLength = 6,
  minLength = 1,
  masked = true,
  label,
  hint,
  error,
  disabled = false,
  submitLabel,
  loading = false,
  accent = "amber",
  enableKeyboard = true,
  showSlots = true,
  className = "",
}: NumericPinKeypadProps) {
  const appendDigit = useCallback(
    (d: string) => {
      if (disabled || loading) return;
      if (value.length >= maxLength) return;
      onChange(`${value}${d}`);
    },
    [disabled, loading, value, maxLength, onChange]
  );

  const backspace = useCallback(() => {
    if (disabled || loading) return;
    if (!value.length) return;
    onChange(value.slice(0, -1));
  }, [disabled, loading, value, onChange]);

  const clearAll = useCallback(() => {
    if (disabled || loading) return;
    if (!value.length) return;
    onChange("");
  }, [disabled, loading, value, onChange]);

  useEffect(() => {
    if (!enableKeyboard || disabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || target?.isContentEditable) {
        return;
      }
      if (/^[0-9]$/.test(e.key)) {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        backspace();
      } else if (e.key === "Delete") {
        e.preventDefault();
        clearAll();
      } else if (e.key === "Enter" && onSubmit && value.length >= minLength && !loading) {
        e.preventDefault();
        onSubmit();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [enableKeyboard, disabled, appendDigit, backspace, clearAll, onSubmit, value.length, minLength, loading]);

  const accentClasses =
    accent === "emerald"
      ? {
          dotActive: "bg-emerald-400 border-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.45)]",
          text: "text-emerald-300",
          btn: "bg-gradient-to-r from-emerald-400 to-emerald-500 text-zinc-950 shadow-emerald-500/20",
          ring: "border-emerald-400/35",
        }
      : accent === "rose"
      ? {
          dotActive: "bg-rose-400 border-rose-300 shadow-[0_0_12px_rgba(251,113,133,0.45)]",
          text: "text-rose-300",
          btn: "bg-gradient-to-r from-rose-500 to-rose-600 text-white shadow-rose-500/20",
          ring: "border-rose-400/35",
        }
      : {
          dotActive: "bg-amber-400 border-amber-300 shadow-[0_0_12px_rgba(251,191,36,0.45)]",
          text: "text-amber-300",
          btn: "bg-gradient-to-r from-amber-400 to-amber-500 text-zinc-950 shadow-amber-500/20",
          ring: "border-amber-400/35",
        };

  const canSubmit = !disabled && !loading && value.length >= minLength;

  return (
    <div className={`w-full space-y-3 select-none ${className}`} dir="ltr">
      {label && (
        <div className="text-center space-y-0.5" dir="rtl">
          <p className="text-xs font-black text-zinc-200">{label}</p>
          {hint && <p className="text-[11px] text-zinc-400">{hint}</p>}
        </div>
      )}

      {/* Masked PIN Display — ZERO <input type="password"> so browsers never prompt to save */}
      <div
        role="status"
        aria-live="polite"
        aria-label={`تم إدخال ${value.length} من ${maxLength} أرقام`}
        className={`w-full rounded-2xl border bg-[#07090D] px-4 py-3.5 flex items-center justify-center gap-2.5 min-h-[54px] transition ${
          error ? "border-rose-500/60" : accentClasses.ring
        }`}
      >
        {showSlots ? (
          Array.from({ length: maxLength }).map((_, idx) => {
            const filled = idx < value.length;
            const char = value[idx];
            return (
              <span
                key={idx}
                className={`flex items-center justify-center transition-all duration-150 ${
                  masked
                    ? `h-3.5 w-3.5 rounded-full border ${
                        filled
                          ? accentClasses.dotActive
                          : "border-white/20 bg-white/[0.04]"
                      }`
                    : `h-9 w-8 sm:w-9 rounded-lg border font-mono text-lg font-black ${
                        filled
                          ? `${accentClasses.ring} bg-white/[0.06] ${accentClasses.text}`
                          : "border-white/10 bg-white/[0.02] text-zinc-600"
                      }`
                }`}
              >
                {masked ? "" : filled ? char : "•"}
              </span>
            );
          })
        ) : (
          <span
            className={`font-mono text-xl font-black tracking-[0.45em] min-h-[28px] ${accentClasses.text}`}
          >
            {value.length
              ? masked
                ? "•".repeat(value.length)
                : value
              : "••••"}
          </span>
        )}
      </div>

      {error && (
        <p dir="rtl" className="text-center text-xs font-bold text-rose-400">
          {error}
        </p>
      )}

      {/* Touch-friendly 3x4 Numeric Keypad */}
      <div className="grid grid-cols-3 gap-2">
        {DIGITS.map((d) => (
          <button
            key={d}
            type="button"
            disabled={disabled || loading || value.length >= maxLength}
            onClick={() => appendDigit(d)}
            className="h-12 sm:h-13 rounded-xl border border-white/10 bg-white/[0.05] text-lg font-mono font-black text-white hover:bg-white/[0.11] hover:border-white/20 active:scale-[0.96] transition disabled:opacity-40 cursor-pointer"
          >
            {d}
          </button>
        ))}

        <button
          type="button"
          disabled={disabled || loading || value.length === 0}
          onClick={clearAll}
          aria-label="مسح الكل"
          title="مسح الكل"
          className="h-12 sm:h-13 rounded-xl border border-white/10 bg-white/[0.03] text-zinc-400 hover:bg-rose-500/15 hover:border-rose-500/35 hover:text-rose-300 active:scale-[0.96] transition flex items-center justify-center gap-1 text-[11px] font-bold disabled:opacity-35 cursor-pointer"
        >
          <RotateCcw className="h-4 w-4" />
          <span dir="rtl" className="text-[10px]">مسح</span>
        </button>

        <button
          key="0"
          type="button"
          disabled={disabled || loading || value.length >= maxLength}
          onClick={() => appendDigit("0")}
          className="h-12 sm:h-13 rounded-xl border border-white/10 bg-white/[0.05] text-lg font-mono font-black text-white hover:bg-white/[0.11] hover:border-white/20 active:scale-[0.96] transition disabled:opacity-40 cursor-pointer"
        >
          0
        </button>

        <button
          type="button"
          disabled={disabled || loading || value.length === 0}
          onClick={backspace}
          aria-label="حذف آخر رقم"
          title="حذف آخر رقم"
          className="h-12 sm:h-13 rounded-xl border border-white/10 bg-white/[0.03] text-zinc-300 hover:bg-amber-500/15 hover:border-amber-500/35 hover:text-amber-300 active:scale-[0.96] transition flex items-center justify-center disabled:opacity-35 cursor-pointer"
        >
          <Delete className="h-5 w-5" />
        </button>
      </div>

      {onSubmit && submitLabel && (
        <button
          type="button"
          dir="rtl"
          disabled={!canSubmit}
          onClick={onSubmit}
          className={`w-full rounded-xl py-3 text-xs sm:text-sm font-black shadow-lg hover:brightness-110 active:scale-[0.99] transition disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${accentClasses.btn}`}
        >
          {loading ? "جاري التحقق..." : submitLabel}
        </button>
      )}
    </div>
  );
}
