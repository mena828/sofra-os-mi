"use client";

import React from "react";

/**
 * Switch between:
 * - 2: Metallic Gold Crest + Metallic Gold "سُفرة من أسوان" (Design #2)
 * - 1: Ivory-to-Gold "سُفرة من أسوان" with original logo (Design #1)
 * - "classic": Original plain "سُفرة" wordmark
 */
export const SOFRA_WORDMARK_VARIANT: 1 | 2 | "classic" = 2;

export function SofraCrestIcon({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <div className={`relative shrink-0 ${className}`}>
      {/* Subtle warm gold & emerald ambient glow behind crest */}
      <span className="pointer-events-none absolute -inset-1.5 rounded-full bg-gradient-to-tr from-amber-500/25 via-amber-300/10 to-emerald-500/15 blur-md" />
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative h-full w-full drop-shadow-[0_2px_10px_rgba(229,184,91,0.38)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="sofraGoldMain" x1="15" y1="10" x2="105" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF0B8" />
            <stop offset="35%" stopColor="#E6B95C" />
            <stop offset="70%" stopColor="#C88E2E" />
            <stop offset="100%" stopColor="#946218" />
          </linearGradient>
          <linearGradient id="sofraGoldLight" x1="30" y1="20" x2="90" y2="95" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF6D1" />
            <stop offset="50%" stopColor="#E8BE63" />
            <stop offset="100%" stopColor="#B87E24" />
          </linearGradient>
        </defs>

        {/* Outer ring & inner ring */}
        <circle cx="60" cy="60" r="54" stroke="url(#sofraGoldMain)" strokeWidth="2.4" />
        <circle cx="60" cy="60" r="44" stroke="url(#sofraGoldMain)" strokeWidth="1.4" opacity="0.9" />

        {/* Top Crown / Star Accent */}
        <path
          d="M60 3 L63.5 11 L60 15.5 L56.5 11 Z"
          fill="url(#sofraGoldLight)"
        />
        {/* Left & Right Diamond Accents */}
        <path d="M5 60 L12 56 L16 60 L12 64 Z" fill="url(#sofraGoldLight)" />
        <path d="M115 60 L108 56 L104 60 L108 64 Z" fill="url(#sofraGoldLight)" />

        {/* Decorative Top Braided Arcs (Right & Left) */}
        <path
          d="M18 48 C22 30, 36 16, 52 13 M16 54 C24 38, 36 24, 54 19"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.3"
          strokeLinecap="round"
          opacity="0.85"
        />
        <path
          d="M102 48 C98 30, 84 16, 68 13 M104 54 C96 38, 84 24, 66 19"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.3"
          strokeLinecap="round"
          opacity="0.85"
        />

        {/* Sunburst Rays behind Cloche */}
        <g stroke="url(#sofraGoldLight)" strokeWidth="1.7" strokeLinecap="round" opacity="0.92">
          <line x1="60" y1="24" x2="60" y2="33" />
          <line x1="48" y1="26" x2="51" y2="35" />
          <line x1="72" y1="26" x2="69" y2="35" />
          <line x1="37" y1="32" x2="43" y2="39" />
          <line x1="83" y1="32" x2="77" y2="39" />
          <line x1="29" y1="41" x2="37" y2="46" />
          <line x1="91" y1="41" x2="83" y2="46" />
        </g>

        {/* Cloche Handle */}
        <circle cx="60" cy="39" r="3.4" fill="url(#sofraGoldLight)" />

        {/* Cloche Dome with metallic highlight curve */}
        <path
          d="M32 61 C32 46, 44.5 40, 60 40 C75.5 40, 88 46, 88 61 Z"
          fill="url(#sofraGoldMain)"
        />
        <path
          d="M39 58 C40 49, 47 45, 56 44"
          stroke="#FFF7D6"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.7"
        />

        {/* Serving Platter Base */}
        <path
          d="M23 63.5 H97 C95 67, 91 68.5, 86 68.5 H34 C29 68.5, 25 67, 23 63.5 Z"
          fill="url(#sofraGoldLight)"
        />

        {/* Stylized Nile Waves / Lotus Underneath */}
        <path
          d="M36 74 Q48 72 60 83 Q72 72 84 74"
          stroke="url(#sofraGoldMain)"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
        <path
          d="M41 79 Q51 77.5 60 87 Q69 77.5 79 79"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.8"
          strokeLinecap="round"
          opacity="0.9"
        />
        <path
          d="M47 84 Q54 83.5 60 90 Q66 83.5 73 84"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.4"
          strokeLinecap="round"
          opacity="0.8"
        />

        {/* Lower Laurel / Olive Wreath Branches */}
        <path
          d="M56 104 C38 102, 23 90, 18 72"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M64 104 C82 102, 97 90, 102 72"
          stroke="url(#sofraGoldMain)"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        {/* Left Leaves */}
        <g fill="url(#sofraGoldLight)">
          <ellipse cx="47" cy="100" rx="3.2" ry="1.6" transform="rotate(-20 47 100)" />
          <ellipse cx="38" cy="96" rx="3.2" ry="1.6" transform="rotate(-35 38 96)" />
          <ellipse cx="30" cy="90" rx="3.2" ry="1.6" transform="rotate(-50 30 90)" />
          <ellipse cx="24" cy="82" rx="3" ry="1.5" transform="rotate(-65 24 82)" />
        </g>
        {/* Right Leaves */}
        <g fill="url(#sofraGoldLight)">
          <ellipse cx="73" cy="100" rx="3.2" ry="1.6" transform="rotate(20 73 100)" />
          <ellipse cx="82" cy="96" rx="3.2" ry="1.6" transform="rotate(35 82 96)" />
          <ellipse cx="90" cy="90" rx="3.2" ry="1.6" transform="rotate(50 90 90)" />
          <ellipse cx="96" cy="82" rx="3" ry="1.5" transform="rotate(65 96 82)" />
        </g>
      </svg>
    </div>
  );
}

export function SofraBrandLogo({
  className = "h-10 w-10",
  variant = SOFRA_WORDMARK_VARIANT,
}: {
  className?: string;
  variant?: 1 | 2 | "classic";
}) {
  if (variant === 2) {
    return <SofraCrestIcon className={className} />;
  }
  return (
    <div className={`relative shrink-0 ${className}`}>
      <span className="absolute -inset-1 rounded-full bg-amber-500/20 blur-md" />
      <img
        src="/images/logo.jpg"
        alt="SofraOS Logo"
        className="relative h-full w-full object-cover scale-125 [mask-image:radial-gradient(circle,black_46%,transparent_72%)] drop-shadow-[0_0_12px_rgba(245,158,11,0.45)]"
      />
    </div>
  );
}

interface SofraWordmarkProps {
  className?: string;
  variant?: 1 | 2 | "classic";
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

  const isDesign2 = variant === 2;

  return (
    <span
      dir="rtl"
      aria-label="سُفرة من أسوان"
      className={`relative inline-block font-black tracking-tight leading-[1.35] select-none ${
        isDesign2 ? "drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" : ""
      } ${className}`}
    >
      {/* Main "سُفرة" wordmark */}
      <span
        className={
          isDesign2
            ? "block bg-gradient-to-b from-[#FFF3C4] via-[#E5B85B] to-[#A6701A] bg-clip-text text-transparent"
            : "block bg-gradient-to-l from-white via-zinc-100 to-amber-200 bg-clip-text text-transparent"
        }
      >
        سُفرة
      </span>

      {/* Integrated "أسوان" spanning from right edge of "س" right up to before "ر" */}
      <span
        aria-hidden="true"
        style={{ right: "0%", width: "54%", bottom: "-0.08em" }}
        className="pointer-events-none absolute flex items-end justify-start leading-none"
      >
        <span
          style={{ fontSize: "0.31em", lineHeight: 1.55 }}
          className={
            isDesign2
              ? "inline-block pb-[0.18em] font-black whitespace-nowrap tracking-normal bg-gradient-to-b from-[#FFF1BD] via-[#E2B252] to-[#A36D18] bg-clip-text text-transparent"
              : "inline-block pb-[0.18em] font-black text-white whitespace-nowrap tracking-normal"
          }
        >
          أســــوان
        </span>
      </span>

      {/* Integrated "من" starting near "ر" and stretching left to the end of "ة" */}
      <span
        aria-hidden="true"
        style={{ left: "0%", width: "28%", bottom: "-0.08em" }}
        className="pointer-events-none absolute flex items-end justify-center leading-none"
      >
        <span
          style={{ fontSize: "0.31em", lineHeight: 1.55 }}
          className={
            isDesign2
              ? "inline-block pb-[0.18em] font-black whitespace-nowrap bg-gradient-to-b from-[#FFF1BD] via-[#E2B252] to-[#A36D18] bg-clip-text text-transparent"
              : "inline-block pb-[0.18em] font-black text-amber-200 whitespace-nowrap"
          }
        >
          مـــن
        </span>
      </span>
    </span>
  );
}
