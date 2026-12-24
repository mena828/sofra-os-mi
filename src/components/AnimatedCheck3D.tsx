"use client";

import React from "react";
import { motion } from "framer-motion";

interface Props {
  variant?: "amber" | "emerald";
  index?: number;
}

export function AnimatedCheck3D({ variant = "emerald", index = 0 }: Props) {
  const isAmber = variant === "amber";
  const styles = isAmber
    ? "bg-gradient-to-br from-amber-300/35 via-amber-500/20 to-amber-900/30 border-amber-400/80 text-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.42),inset_0_1px_1px_rgba(255,255,255,0.45)]"
    : "bg-gradient-to-br from-emerald-400/35 via-emerald-500/20 to-emerald-900/30 border-emerald-400/80 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.45),inset_0_1px_1px_rgba(255,255,255,0.45)]";

  const glowFilter = isAmber
    ? "drop-shadow(0 0 5px rgba(251, 191, 36, 0.9))"
    : "drop-shadow(0 0 5px rgba(52, 211, 153, 0.95))";

  const staggerDelay = index * 0.12;

  return (
    <motion.span
      animate={{ scale: [1, 1.1, 1, 1] }}
      transition={{
        duration: 3.4,
        times: [0, 0.24, 0.36, 1],
        repeat: Infinity,
        delay: staggerDelay,
        ease: "easeOut",
      }}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border backdrop-blur-sm ${styles}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-3.5 w-3.5"
        style={{ filter: glowFilter }}
        stroke="currentColor"
        strokeWidth={3}
      >
        <motion.path
          d="M5.5 12.5l4.2 4.2L18.5 7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{
            pathLength: [0, 1, 1, 0, 0],
            opacity: [0, 1, 1, 0, 0],
          }}
          transition={{
            duration: 3.4,
            times: [0, 0.22, 0.84, 0.93, 1],
            repeat: Infinity,
            delay: staggerDelay,
            ease: "easeOut",
          }}
        />
      </svg>
    </motion.span>
  );
}
