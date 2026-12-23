"use client";

import React from "react";

/**
 * Switch to "classic" to immediately restore the original plain "سُفرة" wordmark.
 */
export const SOFRA_WORDMARK_VARIANT: "aswan" | "classic" = "aswan";

interface SofraWordmarkProps {
  className?: string;
  variant?: "aswan" | "classic";
}

export function SofraWordmark({
  className = "text-lg",
  variant = SOFRA_WORDMARK_VARIANT,
}: SofraWordmarkProps) {
  if (variant === "classic") {
    return (
      <span
        className={`font-black tracking-tight bg-gradient-to-l from-white via-zinc-100 to-amber-200 bg-clip-text text-transparent ${className}`}
      >
        سُفرة
      </span>
    );
  }

  return (
    <span
      dir="rtl"
      aria-label="سُفرة من أسوان"
      className={`relative inline-block font-black tracking-tight leading-[1.35] select-none ${className}`}
    >
      {/* Main "سُفرة" wordmark — exact original font, size, weight, spacing & gradient */}
      <span className="block bg-gradient-to-l from-white via-zinc-100 to-amber-200 bg-clip-text text-transparent">
        سُفرة
      </span>

      {/* Integrated "أسوان" spanning from right edge of "س" right up to before "ر" */}
      <span
        aria-hidden="true"
        style={{ right: "0%", width: "54%", bottom: "0.05em" }}
        className="pointer-events-none absolute flex items-end justify-start leading-none"
      >
        <span
          style={{ fontSize: "0.31em", lineHeight: 1 }}
          className="font-black text-white whitespace-nowrap tracking-normal"
        >
          أســــوان
        </span>
      </span>

      {/* Integrated "من" centered strictly between "ر" and left edge of "ة" */}
      <span
        aria-hidden="true"
        style={{ left: "1%", width: "25%", bottom: "0.05em" }}
        className="pointer-events-none absolute flex items-end justify-center leading-none"
      >
        <span
          style={{ fontSize: "0.31em", lineHeight: 1 }}
          className="font-black text-amber-200 whitespace-nowrap"
        >
          من
        </span>
      </span>
    </span>
  );
}
