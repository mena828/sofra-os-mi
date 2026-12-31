"use client";

import React from "react";
import { Sun, Moon, Globe } from "lucide-react";
import type { SofraUiLang, SofraUiTheme } from "@/lib/uiPrefs";

interface UiPrefsTogglesProps {
  theme: SofraUiTheme;
  lang: SofraUiLang;
  onToggleTheme: () => void;
  onToggleLang: () => void;
  compact?: boolean;
  className?: string;
}

export function UiPrefsToggles({
  theme,
  lang,
  onToggleTheme,
  onToggleLang,
  compact = false,
  className = "",
}: UiPrefsTogglesProps) {
  const isLight = theme === "light";
  const isEn = lang === "en";

  if (compact) {
    return (
      <div className={`flex items-center gap-1.5 ${className}`}>
        <button
          type="button"
          onClick={onToggleTheme}
          title={
            isEn
              ? isLight
                ? "Switch to Dark Mode"
                : "Switch to Calm Light Mode"
              : isLight
              ? "التبديل للوضع الداكن"
              : "الوضع الفاتح الهادي"
          }
          aria-label={
            isEn
              ? isLight
                ? "Switch to Dark Mode"
                : "Switch to Calm Light Mode"
              : isLight
              ? "التبديل للوضع الداكن"
              : "الوضع الفاتح الهادي"
          }
          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
        >
          {isLight ? (
            <Moon className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          )}
          <span className="truncate">{isLight ? (isEn ? "Dark" : "داكن") : (isEn ? "Light" : "فاتح")}</span>
        </button>
        <button
          type="button"
          onClick={onToggleLang}
          title={isEn ? "التبديل للعربية" : "Switch to English"}
          aria-label={isEn ? "Switch language to Arabic" : "Switch language to English"}
          className="flex h-8 items-center justify-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-black text-zinc-200 hover:bg-white/10 hover:text-white transition shrink-0"
        >
          <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>{isEn ? "AR" : "EN"}</span>
        </button>
      </div>
    );
  }

  return (
    <div className={`space-y-1.5 ${className}`}>
      <button
        type="button"
        onClick={onToggleTheme}
        data-ui-theme-toggle="1"
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
      >
        <span className="flex items-center gap-2 min-w-0">
          {isLight ? (
            <Moon className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          ) : (
            <Sun className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          )}
          <span className="truncate">
            {isLight
              ? isEn
                ? "Dark Mode"
                : "الوضع الداكن"
              : isEn
              ? "Calm Light Mode"
              : "الوضع الفاتح الهادي"}
          </span>
        </span>
        <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[9.5px] font-black text-zinc-200 shrink-0">
          {isLight ? (isEn ? "Light" : "فاتح") : (isEn ? "Dark" : "داكن")}
        </span>
      </button>

      <button
        type="button"
        onClick={onToggleLang}
        data-ui-lang-toggle="1"
        className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] font-bold text-zinc-300 hover:bg-white/10 hover:text-white transition"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span className="truncate">{isEn ? "Language" : "اللغة"}</span>
        </span>
        <span className="rounded-md border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[9.5px] font-black text-emerald-300 shrink-0">
          {isEn ? "EN / عربي" : "AR / EN"}
        </span>
      </button>
    </div>
  );
}
