"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";

function getScreenLabel(pathname: string): { title: string; subtitle: string } {
  if (pathname.startsWith("/pos")) {
    return { title: "شاشة الكاشير السحابي", subtitle: "Cloud POS Terminal" };
  }
  if (pathname.startsWith("/dashboard")) {
    return { title: "لوحة تحكم المدير", subtitle: "Owner Command Center" };
  }
  if (pathname.startsWith("/kds")) {
    return { title: "شاشة المطبخ الذكية", subtitle: "Kitchen Display System" };
  }
  if (pathname.startsWith("/queue")) {
    return { title: "شاشة انتظار العملاء", subtitle: "Live Order Queue TV" };
  }
  if (pathname.startsWith("/m/")) {
    return { title: "المنيو التفاعلي الذكي", subtitle: "3D Smart Digital Menu" };
  }
  if (pathname.startsWith("/auth")) {
    return { title: "بوابة الدخول الآمنة", subtitle: "SofraOS Authentication" };
  }
  return { title: "سُفرة من أسوان", subtitle: "منظومة إدارة المطاعم السحابية" };
}

function SofraRouteTransitionInner() {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [docking, setDocking] = useState(false);
  const [dockTarget, setDockTarget] = useState<{ x: number; y: number }>({ x: 120, y: -260 });

  useEffect(() => {
    if (
      !pathname ||
      pathname.startsWith("/admin") ||
      pathname.startsWith("/gps-sync") ||
      pathname.startsWith("/privacy") ||
      pathname.startsWith("/terms")
    ) {
      prevPathRef.current = pathname;
      return;
    }

    const isInitialEntry = prevPathRef.current === null;
    const isRouteChange = prevPathRef.current !== null && prevPathRef.current !== pathname;
    prevPathRef.current = pathname;

    const shouldShow =
      isRouteChange ||
      (isInitialEntry &&
        (pathname.startsWith("/m/") ||
          pathname.startsWith("/dashboard") ||
          pathname.startsWith("/pos") ||
          pathname.startsWith("/kds") ||
          pathname.startsWith("/queue")));

    if (!shouldShow) return;

    setDocking(false);
    setVisible(true);

    const tDock = window.setTimeout(() => {
      try {
        const headerLogo = document.querySelector("header svg, header img");
        if (headerLogo) {
          const rect = headerLogo.getBoundingClientRect();
          const dx = rect.left + rect.width / 2 - window.innerWidth / 2;
          const dy = rect.top + rect.height / 2 - window.innerHeight / 2;
          setDockTarget({ x: dx, y: dy });
        } else {
          setDockTarget({
            x: window.innerWidth * 0.28,
            y: -(window.innerHeight * 0.4),
          });
        }
      } catch {
        setDockTarget({ x: 120, y: -260 });
      }
      setDocking(true);
    }, 1450);

    const tHide = window.setTimeout(() => {
      setVisible(false);
      setDocking(false);
    }, 2050);

    return () => {
      window.clearTimeout(tDock);
      window.clearTimeout(tHide);
    };
  }, [pathname]);

  const label = getScreenLabel(pathname || "/");

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={pathname}
          initial={{ opacity: 0 }}
          animate={{ opacity: docking ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: docking ? 0.56 : 0.28, ease: "easeInOut" }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#06070B]/96 backdrop-blur-2xl pointer-events-none select-none overflow-hidden"
        >
          {/* Subtle Architectural Grid Backdrop */}
          <div
            className="pointer-events-none absolute inset-0 opacity-15"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)",
              backgroundSize: "48px 48px",
            }}
          />

          {/* Centered Brand Unit -> Shrinks & Glides Smoothly to Header Position */}
          <motion.div
            initial={{ scale: 0.9, opacity: 0, x: 0, y: 0 }}
            animate={
              docking
                ? { scale: 0.34, opacity: 0, x: dockTarget.x, y: dockTarget.y }
                : { scale: 1, opacity: 1, x: 0, y: 0 }
            }
            transition={
              docking
                ? { duration: 0.58, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.32, ease: "easeOut" }
            }
            className="relative flex flex-col items-center gap-4"
          >
            {/* Frameless Large Logo with Perfectly Centered Halo & Calm 2-Beat Pulse */}
            <div className="relative flex items-center justify-center">
              <motion.div
                animate={
                  docking
                    ? { opacity: 0, scale: 0.6 }
                    : { opacity: [0.25, 0.85, 0.35, 0.88, 0.45], scale: [0.9, 1.25, 0.98, 1.22, 1] }
                }
                transition={{ duration: 1.4, times: [0, 0.25, 0.5, 0.75, 1], ease: "easeInOut" }}
                className="pointer-events-none absolute -inset-10 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.36)_0%,rgba(16,185,129,0.14)_48%,transparent_72%)] blur-2xl"
              />

              {!docking && (
                <motion.span
                  initial={{ scale: 0.88, opacity: 0 }}
                  animate={{ scale: [0.88, 1.38, 0.92, 1.35], opacity: [0.45, 0, 0.4, 0] }}
                  transition={{ duration: 1.4, times: [0, 0.45, 0.52, 1], ease: "easeOut" }}
                  className="pointer-events-none absolute inset-0 rounded-full border border-amber-400/40"
                />
              )}

              <motion.div
                animate={
                  docking
                    ? { scale: 1 }
                    : { scale: [0.94, 1.09, 0.98, 1.08, 1] }
                }
                transition={{ duration: 1.4, times: [0, 0.25, 0.5, 0.75, 1], ease: "easeInOut" }}
                className="relative"
              >
                <SofraBrandLogo className="h-28 w-28 sm:h-32 sm:w-32 drop-shadow-[0_0_32px_rgba(245,158,11,0.35)]" />
              </motion.div>
            </div>

            {/* Steady Wordmark Underneath */}
            <SofraWordmark className="text-3xl sm:text-4xl" />

            {/* Clean Target Screen Indicator */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: docking ? 0 : 1, y: 0 }}
              transition={{ duration: 0.28 }}
              className="mt-1 flex flex-col items-center gap-0.5 rounded-full border border-white/15 bg-white/[0.04] px-5 py-1.5 backdrop-blur-md shadow-[0_8px_24px_rgba(0,0,0,0.4)]"
            >
              <span className="text-xs sm:text-sm font-black text-amber-300">{label.title}</span>
              <span className="text-[9.5px] font-mono tracking-wider text-zinc-400 uppercase">
                {label.subtitle}
              </span>
            </motion.div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function SofraRouteTransition() {
  return (
    <Suspense fallback={null}>
      <SofraRouteTransitionInner />
    </Suspense>
  );
}
