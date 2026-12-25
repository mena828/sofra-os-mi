"use client";

import React from "react";

/**
 * Switch between:
 * - 3: Glassmorphic Cloche + Aswan Felucca Boat + Gold/Emerald Nile Waves (Design #3)
 * - 2: Metallic Gold Crest + Metallic Gold "سُفرة من أسوان" (Design #2)
 * - 1: Ivory-to-Gold "سُفرة من أسوان" with original logo (Design #1)
 * - "classic": Original plain "سُفرة" wordmark
 */
export const SOFRA_WORDMARK_VARIANT: 1 | 2 | 3 | "classic" = 3;

export function SofraGlassCrest({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <div className={`relative shrink-0 ${className}`}>
      {/* Emerald + warm gold ambient glow behind glass cloche (no outer frame) */}
      <span className="pointer-events-none absolute -inset-1.5 rounded-full bg-gradient-to-tr from-emerald-500/30 via-emerald-400/15 to-amber-500/25 blur-md" />
      <svg
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative h-full w-full translate-y-[2.5px] drop-shadow-[0_4px_12px_rgba(245,158,11,0.35)]"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="glassDomeFill" x1="28" y1="26" x2="96" y2="84" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.22" />
            <stop offset="45%" stopColor="#E5B85B" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#09090B" stopOpacity="0.45" />
          </linearGradient>
          <linearGradient id="glassGoldStroke" x1="20" y1="12" x2="100" y2="92" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FFF4C2" />
            <stop offset="45%" stopColor="#E8B954" />
            <stop offset="100%" stopColor="#A66D19" />
          </linearGradient>
          <linearGradient id="nileEmeraldWave" x1="16" y1="92" x2="104" y2="98" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#6EE7B7" />
            <stop offset="50%" stopColor="#10B981" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
        </defs>

        {/* Top 3D Faceted Diamond Knob */}
        <path d="M60 11 L70 21 L60 31 L50 21 Z" fill="url(#glassGoldStroke)" stroke="#FFF7D6" strokeWidth="1" />
        <path d="M60 11 L65 21 L60 31 L55 21 Z" fill="#FFF4C4" opacity="0.55" />

        {/* Glass Cloche Dome */}
        <path
          d="M21 77 C21 48, 38 31, 60 31 C82 31, 99 48, 99 77 Q78 82, 60 80 Q40 78, 21 77 Z"
          fill="url(#glassDomeFill)"
          stroke="url(#glassGoldStroke)"
          strokeWidth="2.1"
        />
        {/* Specular Glass Highlight Curve on Left */}
        <path
          d="M28 70 C29 50, 41 38, 56 36"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          opacity="0.5"
        />

        {/* Aswan Felucca Sailboat inside Cloche */}
        {/* Main Right Sail */}
        <path
          d="M57 38 C69 47, 74 58, 72 68 C66 67, 61 68, 57 69 Z"
          fill="#F59E0B"
          fillOpacity="0.14"
          stroke="url(#glassGoldStroke)"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
        {/* Left Sail */}
        <path
          d="M54 44 C47 54, 42 62, 39 68 C45 67, 50 67, 54 68 Z"
          fill="#FFFFFF"
          fillOpacity="0.1"
          stroke="url(#glassGoldStroke)"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        {/* Boat Hull */}
        <path
          d="M35 72 Q56 70, 79 70 C76 76, 68 78, 56 78 C45 78, 38 76, 35 72 Z"
          fill="url(#glassGoldStroke)"
          fillOpacity="0.22"
          stroke="url(#glassGoldStroke)"
          strokeWidth="1.6"
        />

        {/* Upper Gold Nile Wave */}
        <path
          d="M15 86 Q39 78, 63 85 T106 83"
          stroke="url(#glassGoldStroke)"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
        {/* Lower Emerald Nile Wave */}
        <path
          d="M16 95 Q40 87, 64 94 T105 92"
          stroke="url(#nileEmeraldWave)"
          strokeWidth="2.6"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}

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
        <g stroke="url(#sofraGoldLight)" strokeWidth="1.5" strokeLinecap="round" opacity="0.82">
          <line x1="60" y1="22" x2="60" y2="30" />
          <line x1="47" y1="24" x2="50" y2="32" />
          <line x1="73" y1="24" x2="70" y2="32" />
          <line x1="35" y1="30" x2="41" y2="37" />
          <line x1="85" y1="30" x2="79" y2="37" />
          <line x1="27" y1="40" x2="34" y2="45" />
          <line x1="93" y1="40" x2="86" y2="45" />
        </g>

        {/* Cloche Handle (Prominent) */}
        <circle cx="60" cy="36.5" r="4" fill="url(#sofraGoldLight)" stroke="#FFF8DC" strokeWidth="0.8" />

        {/* Cloche Dome (Larger & Bolder 3D Metallic) */}
        <path
          d="M27 61 C27 43.5, 41.5 37.5, 60 37.5 C78.5 37.5, 93 43.5, 93 61 Z"
          fill="url(#sofraGoldMain)"
          stroke="#FFF5CC"
          strokeWidth="0.9"
        />
        <path
          d="M34 57 C36 47, 44 42.5, 55 41.5"
          stroke="#FFFBE6"
          strokeWidth="2.3"
          strokeLinecap="round"
          opacity="0.85"
        />

        {/* Serving Platter Base (Wider & Stronger Separation) */}
        <path
          d="M17 64 H103 C100.5 68.5, 95.5 70, 89.5 70 H30.5 C24.5 70, 19.5 68.5, 17 64 Z"
          fill="url(#sofraGoldLight)"
          stroke="#FFF5CC"
          strokeWidth="0.7"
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
  variant?: 1 | 2 | 3 | "classic";
}) {
  if (variant === 3) {
    return <SofraGlassCrest className={className} />;
  }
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

// @LOCKED-TEMPLATE: سُفرة من أسوان (Approved Wave 7V/7W — DO NOT modify internal offsets, sizes, scaleY, or split into separate words)
function SofraArabicLockup({
  isDesign2,
  className = "",
}: {
  isDesign2: boolean;
  className?: string;
}) {
  return (
    <span
      dir="rtl"
      aria-label="سُفرة من أسوان"
      className={`inline-block leading-none overflow-visible shrink-0 select-none whitespace-nowrap ${
        isDesign2 ? "drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" : ""
      } ${className}`}
    >
      <span className="relative inline-block font-black tracking-tight leading-[1.6] pt-[0.18em]">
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

        {/* Integrated "أسوان": single unsplit Arabic word so hamza & ligatures render crisply at 1x and 2x */}
        <span
          aria-hidden="true"
          style={{ right: "2%", width: "54%", bottom: "0em" }}
          className="pointer-events-none absolute flex items-end justify-start leading-none"
        >
          <span
            style={{ fontSize: "0.26em", lineHeight: 1.65 }}
            className={
              isDesign2
                ? "inline-block pb-[0.12em] font-black whitespace-nowrap tracking-normal bg-gradient-to-b from-[#FFF1BD] via-[#E2B252] to-[#A36D18] bg-clip-text text-transparent"
                : "inline-block pb-[0.12em] font-black text-white whitespace-nowrap tracking-normal"
            }
          >
            <span
              className={
                isDesign2
                  ? "inline-block origin-bottom scale-y-[0.83] bg-gradient-to-b from-[#FFF1BD] via-[#E2B252] to-[#A36D18] bg-clip-text text-transparent"
                  : "inline-block origin-bottom scale-y-[0.83]"
              }
            >
              أ
            </span>
            ســـوان
          </span>
        </span>

        {/* Integrated "من": starts right under "ة" baseline, strictly inside "ة" width, zero overlap */}
        <span
          aria-hidden="true"
          style={{ left: "0%", width: "21%", bottom: "0.02em" }}
          className="pointer-events-none absolute flex items-end justify-center leading-none"
        >
          <span
            style={{ fontSize: "0.25em", lineHeight: 1.65 }}
            className={
              isDesign2
                ? "inline-block pb-[0.12em] font-black whitespace-nowrap bg-gradient-to-b from-[#FFF1BD] via-[#E2B252] to-[#A36D18] bg-clip-text text-transparent"
                : "inline-block pb-[0.12em] font-black text-amber-200 whitespace-nowrap"
            }
          >
            مــن
          </span>
        </span>
      </span>
    </span>
  );
}

interface SofraWordmarkProps {
  className?: string;
  variant?: 1 | 2 | 3 | "classic";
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

  const isDesign2 = variant === 2 || variant === 3;

  return <SofraArabicLockup isDesign2={isDesign2} className={`-translate-y-[0.21em] sm:-translate-y-[0.05em] ${className}`} />;
}
