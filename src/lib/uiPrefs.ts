"use client";

import { useCallback, useEffect, useState } from "react";

export type SofraUiTheme = "dark" | "light";
export type SofraUiLang = "ar" | "en";

const THEME_KEY = "sofra_ui_theme";
const LANG_KEY = "sofra_ui_lang";
const PREFS_EVENT = "sofra:ui-prefs";

function readTheme(): SofraUiTheme {
  if (typeof window === "undefined") return "dark";
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function readLang(): SofraUiLang {
  if (typeof window === "undefined") return "ar";
  try {
    const val = localStorage.getItem(LANG_KEY);
    return val === "en" ? "en" : "ar";
  } catch {
    return "ar";
  }
}

function applyPrefsToDom(theme: SofraUiTheme, lang: SofraUiLang) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (theme === "light") {
    root.classList.add("sofra-light");
    root.classList.remove("dark");
    root.style.colorScheme = "light";
  } else {
    root.classList.remove("sofra-light");
    root.classList.add("dark");
    root.style.colorScheme = "only dark";
  }
  root.dir = lang === "en" ? "ltr" : "rtl";
  root.lang = lang;
}

export function useUiPrefs() {
  const [theme, setThemeState] = useState<SofraUiTheme>("dark");
  const [lang, setLangState] = useState<SofraUiLang>("ar");

  useEffect(() => {
    const initialTheme = readTheme();
    const initialLang = readLang();
    setThemeState(initialTheme);
    setLangState(initialLang);
    applyPrefsToDom(initialTheme, initialLang);

    const onSync = () => {
      const nextTheme = readTheme();
      const nextLang = readLang();
      setThemeState(nextTheme);
      setLangState(nextLang);
      applyPrefsToDom(nextTheme, nextLang);
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY || e.key === LANG_KEY) onSync();
    };
    window.addEventListener(PREFS_EVENT, onSync);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(PREFS_EVENT, onSync);
      window.removeEventListener("storage", onStorage);
      // Restore default dark RTL when leaving staff screens back to landing/public pages
      if (typeof document !== "undefined") {
        document.documentElement.classList.remove("sofra-light");
        document.documentElement.classList.add("dark");
        document.documentElement.style.colorScheme = "only dark";
      }
    };
  }, []);

  const setTheme = useCallback((next: SofraUiTheme) => {
    setThemeState(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore
    }
    applyPrefsToDom(next, readLang());
    try {
      window.dispatchEvent(new Event(PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);

  const setLang = useCallback((next: SofraUiLang) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_KEY, next);
    } catch {
      // ignore
    }
    applyPrefsToDom(readTheme(), next);
    try {
      window.dispatchEvent(new Event(PREFS_EVENT));
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(readTheme() === "light" ? "dark" : "light");
  }, [setTheme]);

  const toggleLang = useCallback(() => {
    setLang(readLang() === "ar" ? "en" : "ar");
  }, [setLang]);

  return {
    theme,
    lang,
    isLight: theme === "light",
    isEn: lang === "en",
    setTheme,
    setLang,
    toggleTheme,
    toggleLang,
  };
}
