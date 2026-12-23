"use client";

import React from "react";
import { motion } from "framer-motion";

interface Props {
  variant?: "amber" | "emerald";
  index?: number;
}

export function AnimatedCheck3D({ variant = "emerald", index = 0 }: Props) {
  const styles =
    variant === "amber"
      ? "bg-gradient-to-br from-amber-400/30 to-amber-600/10 border-amber-400/60 text-amber-300 shadow-[0_4px_14px_rgba(245,158,11,0.28),inset_0_1px_1px_rgba(255,255,255,0.35)]"
      : "bg-gradient-to-br from-emerald-400/30 to-emerald-600/10 border-emerald-400/60 text-emerald-300 shadow-[0_4px_14px_rgba(16,185,129,0.28),inset_0_1px_1px_rgba(255,255,255,0.35)]";

  const staggerDelay = index * 0.14;

  return (
    <motion.span
      animate={{ rotate: [0, 0, 12, 0] }}
      transition={{
        duration: 3,
        times: [0, 0.78, 0.88, 1],
        repeat: Infinity,
        delay: staggerDelay,
        ease: "easeInOut",
      }}
      className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${styles}`}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        className="h-3.5 w-3.5"
        stroke="currentColor"
        strokeWidth={2.8}
      >
        <motion.path
          d="M5.5 12.5l4.2 4.2L18.5 7.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          animate={{
            pathLength: [0, 1, 1, 0],
            opacity: [0.3, 1, 1, 0.2],
          }}
          transition={{
            duration: 3,
            times: [0, 0.22, 0.82, 1],
            repeat: Infinity,
            delay: staggerDelay,
            ease: "easeInOut",
          }}
        />
      </svg>
    </motion.span>
  );
}
