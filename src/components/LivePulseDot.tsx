"use client";

import React from "react";

export function LivePulseDot({ size = "md" }: { size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-2 w-2" : "h-2.5 w-2.5";
  return (
    <span className={`relative inline-flex items-center justify-center shrink-0 ${dim}`} aria-hidden="true">
      <span className="sofra-live-ring absolute inset-0 rounded-full bg-emerald-400" />
      <span className={`sofra-live-core relative inline-flex rounded-full ${dim} bg-emerald-400`} />
    </span>
  );
}
