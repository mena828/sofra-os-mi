"use client";

import React from "react";

export function LivePulseDot({ size = "md" }: { size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-1.5 w-1.5" : "h-2 w-2";
  return (
    <span className={`relative inline-flex shrink-0 ${dim}`} aria-hidden="true">
      <span
        className={`animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-80`}
      />
      <span
        className={`relative inline-flex rounded-full ${dim} bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]`}
      />
    </span>
  );
}
