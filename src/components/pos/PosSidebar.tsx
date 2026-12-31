"use client";

import React, { useEffect } from "react";
import {
  LayoutGrid,
  BellRing,
  Utensils,
  Bike,
  Wallet,
  Clock,
  History,
  Printer,
  Bell,
  Lock,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { UiPrefsToggles } from "@/components/UiPrefsToggles";
import type { SofraUiLang, SofraUiTheme } from "@/lib/uiPrefs";

export type PosSectionId =
  | "cashier"
  | "incoming"
  | "tables"
  | "delivery"
  | "drawer"
  | "rooms"
  | "history"
  | "printer"
  | "notifications"
  | "admin";

export interface PosSidebarCounts {
  pendingCount: number;
  openTablesCount: number;
  deliveryCount: number;
  expensesCount: number;
  activeRoomsCount?: number;
  historyCount: number;
  unreadNotificationsCount?: number;
}

interface Props {
  activeSection: PosSectionId;
  onSelectSection: (section: PosSectionId) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  counts: PosSidebarCounts;
  isPrinterConnected: boolean;
  isSystemPrintMode: boolean;
  showHourlyRooms?: boolean;
  theme?: SofraUiTheme;
  lang?: SofraUiLang;
  onToggleTheme?: () => void;
  onToggleLang?: () => void;
}

const NAV_ITEMS: Array<{
  id: PosSectionId;
  labelAr: string;
  labelEn: string;
  icon: React.ComponentType<{ className?: string }>;
  shortcut?: string;
}> = [
  { id: "cashier", labelAr: "الكاشير", labelEn: "Cashier", icon: LayoutGrid, shortcut: "F2" },
  { id: "incoming", labelAr: "الطلبات الواردة", labelEn: "Incoming", icon: BellRing, shortcut: "F4" },
  { id: "tables", labelAr: "الطاولات", labelEn: "Tables", icon: Utensils, shortcut: "F6" },
  { id: "delivery", labelAr: "الدليفري", labelEn: "Delivery", icon: Bike },
  { id: "drawer", labelAr: "الصندوق والمصروفات", labelEn: "Drawer & Expenses", icon: Wallet },
  { id: "rooms", labelAr: "الغرف بالساعة", labelEn: "Hourly Rooms", icon: Clock },
  { id: "history", labelAr: "سجل الفواتير", labelEn: "Orders History", icon: History },
  { id: "printer", labelAr: "الطابعة والربط", labelEn: "Printer Setup", icon: Printer },
  { id: "notifications", labelAr: "الإشعارات", labelEn: "Notifications", icon: Bell },
  { id: "admin", labelAr: "الإدارة 🔒", labelEn: "Manager 🔒", icon: Lock },
];

export function PosSidebar({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
  collapsed,
  onToggleCollapse,
  counts,
  isPrinterConnected,
  isSystemPrintMode,
  showHourlyRooms = false,
  theme = "dark",
  lang = "ar",
  onToggleTheme,
  onToggleLang,
}: Props) {
  const isEn = lang === "en";
  const visibleItems = NAV_ITEMS.filter((item) =>
    item.id === "rooms" ? showHourlyRooms : true
  );

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen, onCloseMobile]);

  const getBadge = (id: PosSectionId): { text: string; tone: string } | null => {
    if (id === "incoming" && counts.pendingCount > 0) {
      return {
        text: String(counts.pendingCount),
        tone: "bg-amber-400 text-zinc-950 animate-pulse",
      };
    }
    if (id === "tables" && counts.openTablesCount > 0) {
      return {
        text: String(counts.openTablesCount),
        tone: "bg-white/10 text-zinc-200 border border-white/10",
      };
    }
    if (id === "delivery" && counts.deliveryCount > 0) {
      return {
        text: String(counts.deliveryCount),
        tone: "bg-white/10 text-zinc-200 border border-white/10",
      };
    }
    if (id === "drawer" && counts.expensesCount > 0) {
      return {
        text: String(counts.expensesCount),
        tone: "bg-white/10 text-zinc-200",
      };
    }
    if (id === "rooms" && (counts.activeRoomsCount || 0) > 0) {
      return {
        text: String(counts.activeRoomsCount),
        tone: "bg-emerald-500/25 text-emerald-300 border border-emerald-400/40",
      };
    }
    if (id === "history" && counts.historyCount > 0) {
      return {
        text: String(counts.historyCount),
        tone: "bg-white/10 text-zinc-300",
      };
    }
    if (id === "notifications" && (counts.unreadNotificationsCount || 0) > 0) {
      return {
        text: String(counts.unreadNotificationsCount),
        tone: "bg-amber-500 text-zinc-950 font-black",
      };
    }
    if (id === "printer") {
      if (isSystemPrintMode) {
        return { text: isEn ? "Browser" : "متصفح", tone: "bg-white/10 text-zinc-200" };
      }
      return isPrinterConnected
        ? { text: isEn ? "Ready" : "متصل", tone: "bg-emerald-500/20 text-emerald-300" }
        : { text: isEn ? "Offline" : "غير متصل", tone: "bg-rose-500/20 text-rose-300" };
    }
    return null;
  };

  const renderNavList = (isMobileDrawer: boolean) => (
    <nav
      aria-label={isEn ? "POS Sections" : "أقسام الكاشير"}
      className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1.5"
    >
      {visibleItems.map((item) => {
        const Icon = item.icon;
        const isActive = activeSection === item.id;
        const badge = getBadge(item.id);
        const showLabel = isMobileDrawer || !collapsed;
        const label = isEn ? item.labelEn : item.labelAr;

        return (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              onSelectSection(item.id);
              if (isMobileDrawer) onCloseMobile();
            }}
            title={label}
            aria-current={isActive ? "page" : undefined}
            className={`group relative w-full min-h-[46px] flex items-center gap-3 rounded-xl px-3 py-2.5 ${
              isEn ? "text-left" : "text-right"
            } transition ${
              isActive
                ? "bg-gradient-to-l from-amber-500/25 to-amber-500/10 border border-amber-400/50 text-amber-200 shadow-lg shadow-amber-500/10"
                : "border border-transparent text-zinc-300 hover:bg-white/[0.06] hover:text-white"
            } ${!showLabel ? "justify-center px-2" : ""}`}
          >
            <Icon
              className={`h-5 w-5 shrink-0 transition ${
                isActive ? "text-amber-400" : "text-zinc-400 group-hover:text-amber-300"
              }`}
              aria-hidden="true"
            />
            {showLabel && (
              <span className="flex-1 text-xs font-extrabold truncate">{label}</span>
            )}
            {item.shortcut && !isMobileDrawer && !collapsed && (
              <kbd className="hidden md:inline-flex shrink-0 items-center rounded border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[9px] font-bold text-zinc-400">
                {item.shortcut}
              </kbd>
            )}
            {badge && showLabel && (
              <span
                className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black tabular-nums ${badge.tone}`}
              >
                {badge.text}
              </span>
            )}
            {badge && !showLabel && (item.id === "incoming" || item.id === "notifications") && (
              <span className="absolute top-1.5 left-1.5 h-2.5 w-2.5 rounded-full bg-amber-400 animate-ping" />
            )}
            {!showLabel && (
              <span
                role="tooltip"
                className={`pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-150 absolute ${
                  isEn ? "left-full ml-2.5" : "right-full mr-2.5"
                } top-1/2 -translate-y-1/2 z-50 whitespace-nowrap rounded-lg border border-white/15 bg-[#11141B] px-2.5 py-1.5 text-[11px] font-bold text-white shadow-xl`}
              >
                {label}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );

  const renderPrefsFooter = (isMobileDrawer: boolean) => {
    const showFull = isMobileDrawer || !collapsed;
    return (
      <div className="border-t border-white/10 p-2.5 space-y-2">
        {!isMobileDrawer && !collapsed && (
          <p className="hidden md:block text-center text-[10px] font-bold text-zinc-400 tracking-tight">
            {isEn ? "Nav: ↑ ↓ | Search: Ctrl+K" : "تنقل: ↑ ↓ | بحث: Ctrl+K"}
          </p>
        )}
        {onToggleTheme && onToggleLang && (showFull ? (
          <UiPrefsToggles
            theme={theme}
            lang={lang}
            onToggleTheme={onToggleTheme}
            onToggleLang={onToggleLang}
            compact
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              title={isEn ? "Toggle Light/Dark" : "تبديل الفاتح / الداكن"}
              aria-label={isEn ? "Toggle Light/Dark" : "تبديل الفاتح / الداكن"}
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-amber-400 hover:bg-white/10 transition text-xs font-bold"
            >
              {theme === "light" ? "☾" : "☀"}
            </button>
            <button
              type="button"
              onClick={onToggleLang}
              title={isEn ? "Switch to Arabic" : "Switch to English"}
              aria-label={isEn ? "Switch to Arabic" : "Switch to English"}
              className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-emerald-400 hover:bg-white/10 transition text-[10px] font-black"
            >
              {isEn ? "AR" : "EN"}
            </button>
          </div>
        ))}
      </div>
    );
  };

  return (
    <>
      {/* Fixed Sidebar (Tablet & Desktop >= md) */}
      <aside
        dir={isEn ? "ltr" : "rtl"}
        className={`no-print print:hidden hidden md:flex flex-col fixed top-0 ${
          isEn ? "left-0 border-r" : "right-0 border-l"
        } bottom-0 z-30 border-white/10 bg-[#0B0D12]/95 backdrop-blur-xl transition-all duration-200 ${
          collapsed ? "w-[72px]" : "w-[240px]"
        }`}
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3 py-3 min-h-[58px]">
          {!collapsed && (
            <div className="min-w-0">
              <p className="text-xs font-black text-amber-400 truncate">
                {isEn ? "Sofra POS" : "سُفرة POS"}
              </p>
              <p className="text-[10px] text-zinc-400 truncate">
                {isEn ? "Quick Operations" : "قائمة التشغيل السريع"}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={
              collapsed
                ? isEn
                  ? "Expand sidebar"
                  : "توسيع القائمة الجانبية"
                : isEn
                ? "Collapse sidebar"
                : "طي القائمة الجانبية"
            }
            className="mx-auto md:mx-0 flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white transition"
          >
            {collapsed ? (
              isEn ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />
            ) : isEn ? (
              <ChevronLeft className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>

        {renderNavList(false)}
        {renderPrefsFooter(false)}
      </aside>

      {/* Mobile Collapsible Glassmorphic Drawer (< md) */}
      <div
        dir={isEn ? "ltr" : "rtl"}
        role={mobileOpen ? "dialog" : undefined}
        aria-modal={mobileOpen ? true : undefined}
        aria-hidden={!mobileOpen}
        aria-label={isEn ? "POS Sections" : "قائمة أقسام الكاشير"}
        className={`no-print print:hidden fixed inset-0 z-[90] md:hidden flex justify-start bg-black/50 backdrop-blur-sm transition-opacity duration-300 ${
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={onCloseMobile}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-[min(270px,82vw)] max-w-[270px] h-[100svh] bg-[#0B0D12]/80 backdrop-blur-2xl ${
            isEn ? "border-r rounded-r-3xl" : "border-l rounded-l-3xl"
          } border-white/15 flex flex-col shadow-2xl transition-transform duration-300 ease-out ${
            mobileOpen
              ? "translate-x-0"
              : isEn
              ? "-translate-x-full"
              : "translate-x-full"
          }`}
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
            <div>
              <p className="text-sm font-black text-amber-400">
                {isEn ? "POS Sections" : "أقسام الكاشير"}
              </p>
              <p className="text-[11px] text-zinc-400">
                {isEn ? "One-tap navigation" : "تنقل سريع بضغطة واحدة"}
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label={isEn ? "Close menu" : "إغلاق القائمة"}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {renderNavList(true)}
          {renderPrefsFooter(true)}
        </div>
      </div>
    </>
  );
}
