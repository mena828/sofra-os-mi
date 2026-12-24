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
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/gps-sync")) {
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
      // Measure real header logo position so the brand unit docks accurately on mobile & desktop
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
    }, 760);

    const tHide = window.setTimeout(() => {
      setVisible(false);
      setDocking(false);
    }, 1220);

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
          initial={{ opacity: 1 }}
          animate={{ opacity: docking ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.44, ease: "easeInOut" }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#06070B]/96 backdrop-blur-2xl pointer-events-none select-none overflow-hidden"
        >
          {/* Subtle Architectural Grid Backdrop */}
          <div
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                "linear-gradient(to right, rgba(255,255,255,0.05) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.05) 1px, transparent 1px)",
              backgroundSize: "44px 44px",
            }}
          />

          {/* Dual-Pulse Ambient Gold + Emerald Glow */}
          <motion.div
            animate={
              docking
                ? { opacity: 0, scale: 0.5 }
                : { opacity: [0.3, 0.9, 0.4, 0.95, 0.55], scale: [0.85, 1.22, 0.95, 1.18, 1] }
            }
            transition={{ duration: 0.74, times: [0, 0.28, 0.52, 0.78, 1], ease: "easeInOut" }}
            className="pointer-events-none absolute h-72 w-72 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.38)_0%,rgba(16,185,129,0.16)_45%,transparent_72%)] blur-2xl"
          />

          {/* Expanding Shockwave Halo on Pulse */}
          {!docking && (
            <motion.span
              initial={{ scale: 0.85, opacity: 0.65 }}
              animate={{ scale: [0.85, 1.65, 0.9, 1.7], opacity: [0.6, 0, 0.55, 0] }}
              transition={{ duration: 0.75, ease: "easeOut" }}
              className="pointer-events-none absolute h-28 w-28 rounded-full border border-amber-400/50"
            />
          )}

          {/* Centered Brand Unit -> Shrinks & Glides to Real Header Position */}
          <motion.div
            initial={{ scale: 0.86, opacity: 0, x: 0, y: 0 }}
            animate={
              docking
                ? { scale: 0.36, opacity: 0, x: dockTarget.x, y: dockTarget.y }
                : { scale: 1, opacity: 1, x: 0, y: 0 }
            }
            transition={
              docking
                ? { duration: 0.44, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.24, ease: "easeOut" }
            }
            className="relative flex flex-col items-center gap-3.5"
          >
            {/* Pulsing Logo Crest */}
            <motion.div
              animate={
                docking
                  ? { scale: 1 }
                  : { scale: [0.92, 1.13, 0.97, 1.11, 1] }
              }
              transition={{ duration: 0.72, times: [0, 0.28, 0.52, 0.78, 1], ease: "easeInOut" }}
              className="relative rounded-3xl border border-amber-400/40 bg-gradient-to-br from-white/[0.07] to-white/[0.02] p-4 shadow-[0_0_50px_rgba(245,158,11,0.32),inset_0_1px_0_rgba(255,255,255,0.25)]"
            >
              <SofraBrandLogo className="h-20 w-20 sm:h-24 sm:w-24" />
            </motion.div>

            {/* Steady Wordmark Underneath */}
            <SofraWordmark className="text-3xl sm:text-4xl" />

            {/* Target Screen Indicator Pill */}
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: docking ? 0 : 1, y: 0 }}
              transition={{ duration: 0.22 }}
              className="mt-1 flex flex-col items-center gap-0.5 rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 backdrop-blur-md"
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
