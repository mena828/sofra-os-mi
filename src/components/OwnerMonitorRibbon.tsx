"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useSofra } from "@/lib/store";
import { readTerminalToken } from "@/lib/terminalPairing";
import { readStaffLock } from "@/components/PwaInstallButton";

interface OwnerMonitorRibbonProps {
  isPairedTerminal?: boolean;
  isPinAccess?: boolean;
  isDemoMode?: boolean;
}

export function OwnerMonitorRibbon({
  isPairedTerminal = false,
  isPinAccess = false,
  isDemoMode = false,
}: OwnerMonitorRibbonProps) {
  const { isAuthenticated, restaurant } = useSofra();
  const [mounted, setMounted] = useState(false);
  const [isPairedLocal, setIsPairedLocal] = useState(false);
  const [isStaffLocked, setIsStaffLocked] = useState(false);

  useEffect(() => {
    setMounted(true);
    setIsPairedLocal(Boolean(readTerminalToken()));
    setIsStaffLocked(Boolean(readStaffLock()));
  }, []);

  if (!mounted) return null;
  if (!isAuthenticated) return null;
  if (isPairedTerminal || isPairedLocal) return null;
  if (isPinAccess || isStaffLocked) return null;

  const isDemo = isDemoMode || restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const dashboardHref = isDemo ? "/dashboard?slug=nile-grill&demo=1" : "/dashboard";

  return (
    <div
      dir="rtl"
      className="no-print w-full border-b border-amber-400/35 bg-gradient-to-l from-amber-500/20 via-[#151822] to-amber-500/15 px-3 py-1.5 text-[11px] sm:text-xs text-amber-100 shadow-sm"
    >
      <div className="mx-auto max-w-[1600px] flex flex-wrap items-center justify-between gap-2">
        <p className="font-bold leading-snug min-w-0 flex-1">
          <span>
            👁️ أنت الآن في وضع متابعة الإدارة (من حساب المطعم) — لتشغيل جهاز موظف فعلي استخدم كود الربط
          </span>
        </p>
        <Link
          href={dashboardHref}
          className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition whitespace-nowrap shadow-sm"
        >
          <ArrowRight className="h-3 w-3 shrink-0" />
          <span>العودة للإدارة</span>
        </Link>
      </div>
    </div>
  );
}
