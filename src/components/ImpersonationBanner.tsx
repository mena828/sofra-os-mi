"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { ShieldAlert, ArrowRight, Megaphone, Bell } from "lucide-react";
import { subscribeRealtimeConfig } from "@/lib/realtimeBus";

interface ImpersonationBannerProps {
  restaurantName: string;
  role: "owner" | "pos";
  directNotice?: { message: string; createdAt: number; read?: boolean } | null;
}

export function ImpersonationBanner({
  restaurantName,
  role,
  directNotice,
}: ImpersonationBannerProps) {
  const [impersonatedSlug, setImpersonatedSlug] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [announcementType, setAnnouncementType] = useState<"feature" | "maintenance">("feature");

  const fetchPlatformBanner = useCallback(() => {
    fetch("/api/platform-config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (typeof d?.platformAnnouncement === "string") {
          setAnnouncement(d.platformAnnouncement);
          setAnnouncementType(d.announcementType === "maintenance" ? "maintenance" : "feature");
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const imp = params.get("impersonate");
    if (imp) {
      setImpersonatedSlug(imp);
      try {
        sessionStorage.setItem("sofra_impersonate_slug", imp);
      } catch {
        // ignore
      }
    } else {
      try {
        const storedImp = sessionStorage.getItem("sofra_impersonate_slug");
        if (storedImp) setImpersonatedSlug(storedImp);
      } catch {
        // ignore
      }
    }

    fetchPlatformBanner();
    const unsub = subscribeRealtimeConfig(
      () => {
        fetchPlatformBanner();
      },
      { topics: ["broadcasts", "maintenance", "direct_notice"] }
    );
    return () => unsub();
  }, [fetchPlatformBanner]);

  const clearImpersonation = () => {
    try {
      sessionStorage.removeItem("sofra_impersonate_slug");
    } catch {
      // ignore
    }
    setImpersonatedSlug(null);
  };

  return (
    <div className="no-print space-y-0">
      {impersonatedSlug && (
        <div className="sticky top-0 z-50 border-b border-amber-400/40 bg-amber-500 text-zinc-950 px-3 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-xs font-black shadow-lg">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span className="truncate">أنت تتصفح بحساب «{restaurantName}» — وضع دعم فني (Impersonation)</span>
          </div>
          <Link
            href="/admin"
            onClick={clearImpersonation}
            className="inline-flex items-center gap-1 rounded-lg bg-zinc-950 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-zinc-900 shrink-0 whitespace-nowrap"
          >
            <ArrowRight className="h-3 w-3 shrink-0" />
            العودة للوحة المطور
          </Link>
        </div>
      )}

      {/* Role-separated Global Broadcast */}
      {announcement && role === "owner" && (
        <div
          className={`px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 border-b ${
            announcementType === "maintenance"
              ? "bg-rose-500/15 border-rose-500/30 text-rose-200"
              : "bg-amber-500/15 border-amber-400/30 text-amber-200"
          }`}
        >
          <Megaphone className="h-3.5 w-3.5 shrink-0" />
          <span>{announcement}</span>
        </div>
      )}

      {announcement && role === "pos" && (
        <div className="px-4 py-1.5 text-[11px] font-semibold flex items-center justify-center gap-2 border-b border-white/10 bg-white/[0.03] text-zinc-300">
          <Bell className="h-3 w-3 text-amber-400 shrink-0" />
          <span>
            {announcementType === "maintenance"
              ? `تنويه صيانة: ${announcement}`
              : "يوجد تحديث/ميزة جديدة في منصة سُفرة — يُرجى إبلاغ المدير للاطلاع عليها."}
          </span>
        </div>
      )}

      {/* Direct Admin Notice (Owner only) */}
      {role === "owner" && directNotice?.message && (
        <div className="px-4 py-2 text-xs font-bold flex items-center justify-center gap-2 border-b border-sky-500/30 bg-sky-500/15 text-sky-200">
          <Bell className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span>رسالة من إدارة سُفرة: {directNotice.message}</span>
        </div>
      )}
    </div>
  );
}
