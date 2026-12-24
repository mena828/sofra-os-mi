"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";

function SofraRouteTransitionInner() {
  const pathname = usePathname();
  const prevPathRef = useRef<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [docking, setDocking] = useState(false);

  useEffect(() => {
    if (!pathname || pathname.startsWith("/admin") || pathname.startsWith("/gps-sync")) {
      prevPathRef.current = pathname;
      return;
    }

    const isInitialEntry = prevPathRef.current === null;
    const isRouteChange = prevPathRef.current !== null && prevPathRef.current !== pathname;
    prevPathRef.current = pathname;

    // Show on every screen navigation, and on initial entry to app/menu screens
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

    const tDock = window.setTimeout(() => setDocking(true), 700);
    const tHide = window.setTimeout(() => {
      setVisible(false);
      setDocking(false);
    }, 1150);

    return () => {
      window.clearTimeout(tDock);
      window.clearTimeout(tHide);
    };
  }, [pathname]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key={pathname}
          initial={{ opacity: 1 }}
          animate={{ opacity: docking ? 0 : 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.42, ease: "easeInOut" }}
          className="fixed inset-0 z-[120] flex flex-col items-center justify-center bg-[#06070B]/95 backdrop-blur-xl pointer-events-none select-none overflow-hidden"
        >
          {/* Ambient Gold + Emerald Glow */}
          <motion.div
            animate={
              docking
                ? { opacity: 0, scale: 0.6 }
                : { opacity: [0.35, 0.85, 0.45, 0.9, 0.5], scale: [0.9, 1.15, 0.98, 1.12, 1] }
            }
            transition={{ duration: 0.7, ease: "easeInOut" }}
            className="pointer-events-none absolute h-64 w-64 rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.35)_0%,rgba(16,185,129,0.14)_45%,transparent_72%)] blur-2xl"
          />

          {/* Centered Brand Unit -> Shrinks & Glides to Top-Right Header */}
          <motion.div
            initial={{ scale: 0.88, opacity: 0, x: 0, y: 0 }}
            animate={
              docking
                ? { scale: 0.42, opacity: 0, x: "28vw", y: "-38vh" }
                : { scale: 1, opacity: 1, x: 0, y: 0 }
            }
            transition={
              docking
                ? { duration: 0.42, ease: [0.22, 1, 0.36, 1] }
                : { duration: 0.25, ease: "easeOut" }
            }
            className="relative flex flex-col items-center gap-3"
          >
            <motion.div
              animate={
                docking
                  ? { scale: 1 }
                  : { scale: [0.92, 1.12, 0.97, 1.1, 1] }
              }
              transition={{ duration: 0.68, times: [0, 0.28, 0.52, 0.78, 1], ease: "easeInOut" }}
              className="relative rounded-3xl border border-amber-400/35 bg-white/[0.04] p-4 shadow-[0_0_45px_rgba(245,158,11,0.3)]"
            >
              <SofraBrandLogo className="h-20 w-20 sm:h-24 sm:w-24" />
            </motion.div>

            <SofraWordmark className="text-3xl sm:text-4xl" />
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
