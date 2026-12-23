"use client";

import React, { useEffect, useState } from "react";
import { Download, Share, PlusSquare, MonitorSmartphone, X } from "lucide-react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export function PwaInstallButton({ className = "" }: { className?: string }) {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState(true);
  const [isIOS, setIsIOS] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsStandalone(standalone);

    const ios = /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    setIsIOS(ios);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setShowHelpModal(false);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  if (isStandalone) return null;

  const handleClick = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === "accepted") {
        setDeferredPrompt(null);
      }
      return;
    }
    setShowHelpModal(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="تثبيت الشاشة كتطبيق مستقل على الجهاز"
        aria-label="تثبيت التطبيق"
        className={`flex items-center gap-1.5 px-2 sm:px-3 py-2 sm:py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold transition-all cursor-pointer shrink-0 ${className}`}
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">تثبيت التطبيق</span>
      </button>

      {showHelpModal && (
        <div
          dir="rtl"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 backdrop-blur-md p-4"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-zinc-900/95 border border-amber-500/30 p-5 shadow-2xl text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-base">
                <MonitorSmartphone className="w-5 h-5" />
                <span>تثبيت سُفرة كتطبيق مستقل</span>
              </div>
              <button
                type="button"
                onClick={() => setShowHelpModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400 text-xs">
                  لتثبيت هذه الشاشة على الآيفون أو الآيباد من متصفح Safari:
                </p>
                <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                  <Share className="w-5 h-5 text-amber-400 shrink-0" />
                  <span>
                    1. اضغط على زر <strong>المشاركة (Share)</strong> أسفل المتصفح.
                  </span>
                </div>
                <div className="flex items-center gap-3 p-3 rounded-xl bg-zinc-950/70 border border-zinc-800">
                  <PlusSquare className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span>
                    2. اختر <strong>إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.
                  </span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-zinc-300">
                <p className="text-zinc-400 text-xs">
                  يمكنك تثبيت هذه الشاشة على الكمبيوتر أو الأندرويد في خطوة واحدة:
                </p>
                <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 leading-relaxed">
                  افتح قائمة المتصفح (<strong>⋮</strong>) أو اضغط على أيقونة التثبيت في شريط العنوان بالأعلى، ثم اختر{" "}
                  <strong className="text-amber-400">تثبيت التطبيق / Install SofraOS</strong>.
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="mt-4 w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-bold text-sm transition-colors cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
}
