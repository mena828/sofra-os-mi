"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeft, Sparkles } from "lucide-react";
import { useSofra } from "@/lib/store";

const INTERNAL_OR_MENU_PREFIXES = ["/pos", "/dashboard", "/kds", "/queue", "/m/"];

export function DemoActiveSessionBanner() {
  const pathname = usePathname() || "/";
  const { restaurant } = useSofra();
  const [activeSession, setActiveSession] = useState<{
    slug: string;
    nameAr: string;
    href: string;
  } | null>(null);
  const [posSidebarCollapsed, setPosSidebarCollapsed] = useState(false);

  const isDemoRoute = INTERNAL_OR_MENU_PREFIXES.some((p) => pathname.startsWith(p));
  const isDemo = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      setPosSidebarCollapsed(localStorage.getItem("sofra_pos_sidebar_collapsed") === "1");
    } catch {
      // ignore
    }
    const onCollapse = (ev: Event) => {
      const collapsed = Boolean((ev as CustomEvent<{ collapsed?: boolean }>).detail?.collapsed);
      setPosSidebarCollapsed(collapsed);
    };
    window.addEventListener("sofra:pos-sidebar-collapse", onCollapse);
    return () => window.removeEventListener("sofra:pos-sidebar-collapse", onCollapse);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sync = () => {
      try {
        const activeSlug = (localStorage.getItem("sofra_active_slug") || "").trim();
        if (!activeSlug || activeSlug === "nile-grill") {
          setActiveSession(null);
          return;
        }
        let nameAr = activeSlug;
        const raw = localStorage.getItem("sofra_os_state_v1");
        if (raw) {
          const parsed = JSON.parse(raw) as { restaurant?: { slug?: string; nameAr?: string } };
          if (parsed?.restaurant?.slug === activeSlug && parsed.restaurant.nameAr) {
            nameAr = parsed.restaurant.nameAr;
          }
        }
        const role = localStorage.getItem("sofra_session_role") || "owner";
        const targetBase =
          role === "kitchen" ? "/kds" : role === "cashier" ? "/pos" : "/dashboard";
        setActiveSession({
          slug: activeSlug,
          nameAr,
          href: `${targetBase}?slug=${encodeURIComponent(activeSlug)}`,
        });
      } catch {
        setActiveSession(null);
      }
    };
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("sofra:google-logout", sync);
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        bc = new BroadcastChannel("sofra_auth_sync");
        bc.onmessage = () => sync();
      }
    } catch {
      // ignore
    }
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("sofra:google-logout", sync);
      bc?.close();
    };
  }, [pathname, restaurant.slug]);

  if (!isDemoRoute || !isDemo || !activeSession) return null;

  const isPosRoute = pathname.startsWith("/pos");

  return (
    <div
      dir="rtl"
      className={`print:hidden no-print border-b border-amber-400/25 bg-amber-500/15 backdrop-blur-md px-3 py-1 sm:py-1.5 text-[11px] font-bold text-amber-200 transition-all duration-200 ${
        isPosRoute ? (posSidebarCollapsed ? "md:pr-[72px]" : "md:pr-[240px]") : ""
      }`}
    >
      <div className="mx-auto max-w-[1600px] flex flex-nowrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
          <span className="sm:hidden truncate">
            تجربة (نايل جريل) • {activeSession.nameAr}
          </span>
          <span className="hidden sm:inline truncate">
            أنت تتصفح وضع التجربة (نايل جريل) — معك حساب نشط ({activeSession.nameAr})
          </span>
        </div>
        <Link
          href={activeSession.href}
          className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2 py-0.5 sm:px-2.5 sm:py-1 text-[10px] font-black text-zinc-950 hover:brightness-110 transition shrink-0 whitespace-nowrap"
        >
          <span>لحسابي</span>
          <span className="hidden sm:inline">• العودة</span>
          <ArrowLeft className="h-3 w-3" />
        </Link>
      </div>
    </div>
  );
}
