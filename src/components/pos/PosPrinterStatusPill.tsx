"use client";

import React from "react";
import { Printer } from "lucide-react";

interface Props {
  isDemoMode: boolean;
  printerConnType: "system-print" | "bluetooth" | "usb-serial" | "rawbt" | "png" | "wifi-note";
  isDirectThermalConnected: boolean;
  paperWidth: "58mm" | "80mm";
  onClick: () => void;
  compact?: boolean;
}

export function PosPrinterStatusPill({
  isDemoMode,
  printerConnType,
  isDirectThermalConnected,
  paperWidth,
  onClick,
  compact = false,
}: Props) {
  const isDirectMode =
    printerConnType === "bluetooth" ||
    printerConnType === "usb-serial" ||
    printerConnType === "rawbt";

  let label = "🖨️ طباعة المتصفح";
  let classes = "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25";

  if (isDemoMode) {
    label = compact ? "ديمو" : "وضع محاكاة (ديمو)";
    classes = "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25";
  } else if (isDirectMode) {
    if (isDirectThermalConnected) {
      label = compact ? "🟢 متصلة" : `🟢 طابعة متصلة (${paperWidth})`;
      classes = "border-emerald-500/45 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25";
    } else {
      label = compact ? "🔴 غير متصلة" : "🔴 الطابعة غير متصلة";
      classes = "border-rose-500/50 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25";
    }
  } else if (printerConnType === "png") {
    label = compact ? "PNG" : "🖼️ حفظ صورة PNG";
    classes = "border-amber-500/35 bg-amber-500/10 text-amber-200 hover:bg-amber-500/20";
  } else if (compact) {
    label = "متصفح";
  }

  return (
    <button
      type="button"
      onClick={onClick}
      title={`حالة الطابعة: ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-black transition shrink-0 min-h-[34px] ${classes}`}
    >
      <Printer className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
