"use client";

import React from "react";

export function LivePulseDot({ size = "md" }: { size?: "sm" | "md" | "lg" }) {
  const dim =
    size === "sm" ? "h-2 w-2" : size === "lg" ? "h-3 w-3" : "h-2.5 w-2.5";
  return (
    <span
      className={`relative inline-flex items-center justify-center shrink-0 ${dim}`}
      aria-hidden="true"
    >
      <span className="sofra-live-ring absolute inset-0 rounded-full bg-emerald-400/80" />
      <span
        className={`sofra-live-core relative inline-flex rounded-full ${dim} bg-gradient-to-tr from-emerald-500 via-emerald-400 to-teal-200 ring-1 ring-white/40`}
      />
    </span>
  );
}
