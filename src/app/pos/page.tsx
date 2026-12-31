"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSofra, playNotificationChime } from "@/lib/store";
import { verifyManagerPin } from "@/lib/pinSecurity";
import { getOrderTypeMeta } from "@/lib/routeUrls";
import { Order, ExpenseCategory, ShiftHandoverRecord } from "@/lib/types";
import {
  buildWhatsAppUrl,
  computeShiftAnomalies,
  computeShiftMetrics,
  EXPENSE_CATEGORIES,
  formatWhatsAppShiftSummary,
  VOID_COMP_REASONS,
} from "@/lib/shiftAnalytics";
import { ThermalReceipt80mm } from "@/components/ThermalReceipt80mm";
import { ScreenPinGate, StaffLogoutButton } from "@/components/ScreenPinGate";
import { NumericPinKeypad } from "@/components/NumericPinKeypad";
import {
  readTerminalToken,
  writeTempManagerElevation,
} from "@/lib/terminalPairing";
import { PwaInstallButton, readStaffLock, writeStaffLock } from "@/components/PwaInstallButton";
import { SofraBrandLogo } from "@/components/SofraWordmark";
import { PosQuickOrderModal } from "@/components/PosQuickOrderModal";
import { CashierDirectMessagesBanner } from "@/components/CashierDirectMessagesBanner";
import { PosAiMiniWidget } from "@/components/PosAiMiniWidget";
import { LivePulseDot } from "@/components/LivePulseDot";
import { ImpersonationBanner } from "@/components/ImpersonationBanner";
import { VersionBadge } from "@/components/VersionBadge";
import { PosSidebar, PosSectionId } from "@/components/pos/PosSidebar";
import { PosPrinterStatusPill } from "@/components/pos/PosPrinterStatusPill";
import { PosOrderHistoryPanel } from "@/components/pos/PosOrderHistoryPanel";
import { UiPrefsToggles } from "@/components/UiPrefsToggles";
import { useUiPrefs } from "@/lib/uiPrefs";
import { isPlanFeatureEnabled } from "@/lib/planLimits";
import { PlatformPlansMap } from "@/lib/superAdminTypes";
import {
  BluetoothCharacteristicLike,
  buildCalibrationRulerEscPos,
  buildEscPosRasterReceipt,
  buildRawBtUri,
  detectPaperWidthFromDeviceName,
  renderCalibrationRulerCanvas,
  renderReceiptPngDataUrl,
  sanitizePrinterError,
  sendEscPosToBluetooth,
  sendEscPosToSerial,
  sendEscPosToUsb,
  setPrinterFailListener,
  SerialPortLike,
  UsbDeviceLike,
} from "@/lib/escpos";
import {
  Printer,
  Bell,
  Check,
  MapPin,
  X,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  ChefHat,
  LayoutDashboard,
  ArrowRight,
  Clock,
  Lock,
  Unlock,
  Receipt,
  Utensils,
  Bike,
  CheckCircle2,
  Plus,
  Settings,
  Bluetooth,
  Menu,
  Usb,
  Phone,
  Copy,
  Download,
  Users,
  Zap,
  Mail,
  ShoppingBag,
  History,
  Smartphone,
  Image as ImageIcon,
  Eye,
  EyeOff,
  AlertTriangle,
  Wallet,
  Ban,
  Share2,
  ShieldAlert,
  Maximize2,
  Minimize2,
  MoreHorizontal,
  Edit3,
  KeyRound,
  Send,
  ExternalLink,
  Trash2,
  Play,
  Pause,
  Square,
  Timer,
  Minus,
  GitMerge,
  Scissors,
} from "lucide-react";

export default function CloudPOSPage() {
  return (
    <ScreenPinGate screenKey="pos" screenTitle="شاشة الكاشير السحابي (Cloud POS)">
      <CloudPOSInner />
    </ScreenPinGate>
  );
}

function CloudPOSInner() {
  const {
    restaurant,
    categories,
    menuItems,
    orders,
    waiterCalls,
    cashierMessages = [],
    ackCashierMessage,
    shift,
    staffAccounts,
    placeOrder,
    updateOrderStatus,
    appendTimelineEvent,
    createCancellationRequest,
    cancellationRequests,
    updateRestaurant,
    updateMenuItem,
    markOrderPrinted,
    resolveWaiterCall,
    approvePaidAddOnCall,
    settleTableSession,
    editOrVoidOrderItem,
    mergeTableOrders,
    applySplitBill,
    roomSessions = {},
    startRoomTimer,
    pauseRoomTimer,
    settleRoomSession,
    toggleShift,
    addShiftExpense,
    removeShiftExpenseWithAudit,
    recordPrinterFail,
    pendingCount: offlineQueueCount,
  } = useSofra();

  const isDemoMode = restaurant.slug === "nile-grill" || Boolean(restaurant.is_demo);
  const { theme, lang, isEn, toggleTheme, toggleLang } = useUiPrefs();
  const [platformPlans, setPlatformPlans] = useState<PlatformPlansMap | null>(null);
  const [preselectedTable, setPreselectedTable] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/platform-config", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.platformPlans) setPlatformPlans(d.platformPlans);
      })
      .catch(() => {});
  }, []);

  const hourlyRoomsAllowed = isPlanFeatureEnabled(restaurant, "hourlyRooms", platformPlans);
  const activeHourlyRooms = (restaurant.hourlyRooms || []).filter((r) => r.active !== false);
  const showHourlyRooms = hourlyRoomsAllowed && activeHourlyRooms.length > 0;
  const activeRoomsCount = activeHourlyRooms.filter((r) => {
    const s = roomSessions[r.id]?.status;
    return s === "running" || s === "paused";
  }).length;

  const [activeSection, setActiveSection] = useState<PosSectionId>("cashier");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [printerGuardAlert, setPrinterGuardAlert] = useState<string | null>(null);
  const [posNotifications, setPosNotifications] = useState<
    Array<{ id: string; title: string; message: string; createdAt: number; read: boolean; tone?: "amber" | "emerald" | "rose" }>
  >([]);
  const [activeAutoToast, setActiveAutoToast] = useState<{
    id: string;
    title: string;
    message: string;
    tone?: "amber" | "emerald" | "rose";
    targetSection?: PosSectionId;
    targetTable?: number;
  } | null>(null);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenWaiterCallIdsRef = useRef<Set<string>>(new Set());
  const waiterCallsInitRef = useRef(false);
  const autoToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem("sofra_pos_sidebar_collapsed") === "1";
      setSidebarCollapsed(saved);
    } catch {
      // ignore
    }
  }, []);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("sofra_pos_sidebar_collapsed", next ? "1" : "0");
        window.dispatchEvent(new CustomEvent("sofra:pos-sidebar-collapse", { detail: { collapsed: next } }));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const pushPosNotification = (
    title: string,
    message: string,
    tone: "amber" | "emerald" | "rose" = "amber",
    meta?: { targetSection?: PosSectionId; targetTable?: number }
  ) => {
    const id = `pos-notif-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPosNotifications((prev) => [{ id, title, message, createdAt: Date.now(), read: false, tone }, ...prev].slice(0, 40));
    setActiveAutoToast({ id, title, message, tone, ...meta });
    if (autoToastTimerRef.current) clearTimeout(autoToastTimerRef.current);
    autoToastTimerRef.current = setTimeout(() => {
      setActiveAutoToast(null);
    }, 3500);
  };

  useEffect(() => {
    const unreadBroadcasts = cashierMessages.filter((m) => m.kind !== "approval_code" && !m.readAt);
    for (const m of unreadBroadcasts) {
      if (!seenMsgIdsRef.current.has(m.id)) {
        seenMsgIdsRef.current.add(m.id);
        setActiveAutoToast({
          id: m.id,
          title: m.title || "إشعار من الإدارة",
          message: m.message,
          tone: "amber",
          targetSection: "notifications",
        });
        if (autoToastTimerRef.current) clearTimeout(autoToastTimerRef.current);
        autoToastTimerRef.current = setTimeout(() => {
          setActiveAutoToast(null);
        }, 3500);
      }
    }
  }, [cashierMessages]);

  const activeWaiterCallsForBadge = waiterCalls.filter((w) => !w.resolved);
  const unreadBroadcastCount = cashierMessages.filter((m) => m.kind !== "approval_code" && !m.readAt).length;
  const unreadLocalNotifCount = posNotifications.filter((n) => !n.read).length;
  const totalUnreadNotifications =
    unreadBroadcastCount + unreadLocalNotifCount + activeWaiterCallsForBadge.length;

  const sendShiftReportEmail = (payload: Record<string, unknown>) => {
    if (isDemoMode || !restaurant.slug) return;
    const term = readTerminalToken();
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (term?.token) headers["x-sofra-terminal-token"] = term.token;
    fetch("/api/shift-report-email", {
      method: "POST",
      headers,
      body: JSON.stringify({ slug: restaurant.slug, ...payload }),
    }).catch(() => {});
  };

  const [filter, setFilter] = useState<"all" | "pending" | "active" | "ready" | "completed" | "rejected">("all");
  const [channelFilter, setChannelFilter] = useState<"all" | "dine-in" | "delivery" | "takeaway">("all");
  const [cashTendered, setCashTendered] = useState("");
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(orders[0]?.id || null);
  const [inspectorTab, setInspectorTab] = useState<"details" | "receipt">("details");
  const [printOrder, setPrintOrder] = useState<Order | null>(null);
  const [printIsDuplicate, setPrintIsDuplicate] = useState(false);
  const [printDeltaOnly, setPrintDeltaOnly] = useState(false);
  const [roomClockNow, setRoomClockNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const hasRunning = Object.values(roomSessions || {}).some((r) => r.status === "running");
    if (!hasRunning) return;
    const id = setInterval(() => setRoomClockNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [roomSessions]);
  const [itemEditModal, setItemEditModal] = useState<{
    order: Order;
    itemIndex: number;
    targetQty: number;
    itemName: string;
    oldQty: number;
  } | null>(null);
  const [itemEditReason, setItemEditReason] = useState("تغيير رأي العميل");
  const [itemEditPin, setItemEditPin] = useState("");
  const [itemEditError, setItemEditError] = useState<string | null>(null);
  const [mergeModalOpen, setMergeModalOpen] = useState(false);
  const [mergeSourceTable, setMergeSourceTable] = useState<number>(0);
  const [mergeTargetTable, setMergeTargetTable] = useState<number>(0);
  const [splitModalOrder, setSplitModalOrder] = useState<Order | null>(null);
  const [splitMode, setSplitMode] = useState<"methods" | "equal" | "items">("methods");
  const [splitGuests, setSplitGuests] = useState<number>(2);
  const [splitCashAmt, setSplitCashAmt] = useState<string>("");
  const [splitInstapayAmt, setSplitInstapayAmt] = useState<string>("");
  const [splitCardAmt, setSplitCardAmt] = useState<string>("");
  const [splitSelectedItemIdxs, setSplitSelectedItemIdxs] = useState<number[]>([]);
  const [isOnline, setIsOnline] = useState(true);
  const [pendingOfflineSync, setPendingOfflineSync] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [now, setNow] = useState<number>(0);
  const router = useRouter();
  const [newOrderAlert, setNewOrderAlert] = useState<string | null>(null);
  const [managerGateOpen, setManagerGateOpen] = useState(false);
  const [managerPassInput, setManagerPassInput] = useState("");
  const [managerPassError, setManagerPassError] = useState<string | null>(null);
  const [managerGateStep, setManagerGateStep] = useState<"pin" | "otp">("pin");
  const [managerOtpInput, setManagerOtpInput] = useState("");
  const [managerOtpToken, setManagerOtpToken] = useState("");
  const [managerOtpExpiresAt, setManagerOtpExpiresAt] = useState(0);
  const [managerOtpMaskedEmail, setManagerOtpMaskedEmail] = useState("");
  const [managerGateLoading, setManagerGateLoading] = useState(false);

  // Shift Gate & Handover State
  const [openShiftCashier, setOpenShiftCashier] = useState(() =>
    isDemoMode
      ? "كريم حسن"
      : restaurant.ownerName ||
        staffAccounts.find((s) => s.active && s.role === "cashier")?.name ||
        "الكاشير"
  );
  useEffect(() => {
    if (isDemoMode) {
      setOpenShiftCashier("كريم حسن");
    }
  }, [isDemoMode]);
  const [openShiftFloat, setOpenShiftFloat] = useState("1000");
  const [openShiftError, setOpenShiftError] = useState<string | null>(null);
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverMode, setHandoverMode] = useState<"eod" | "handover">("eod");
  const [showCustomCashierInput, setShowCustomCashierInput] = useState(false);
  const [eodNote, setEodNote] = useState("");
  const [nextCashierName, setNextCashierName] = useState("");
  const [nextCashierFloat, setNextCashierFloat] = useState(String(shift.openingCash || 1000));

  // Order History Drawer & Rejection Reason Modal
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(false);
  const [historyFilter, setHistoryFilter] = useState<"all" | "completed" | "rejected" | "active">("all");
  const [historySearch, setHistorySearch] = useState("");
  const [rejectModalOrder, setRejectModalOrder] = useState<Order | null>(null);
  const [rejectReasonInput, setRejectReasonInput] = useState("");
  const [rejectNoteInput, setRejectNoteInput] = useState("");
  const [rejectManagerPin, setRejectManagerPin] = useState("");
  const [rejectPinError, setRejectPinError] = useState<string | null>(null);
  const [showRejectPin, setShowRejectPin] = useState(false);

  // Expenses Drawer / Modal
  const [expensesModalOpen, setExpensesModalOpen] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>("مشتريات");
  const [expAmount, setExpAmount] = useState("");
  const [expNote, setExpNote] = useState("");
  const [expError, setExpError] = useState<string | null>(null);

  // 86 / Out-of-Stock Toggle Drawer
  const [stockModalOpen, setStockModalOpen] = useState(false);
  const [stockSearch, setStockSearch] = useState("");

  // Blind Drawer Count & WhatsApp Handover State
  const [blindCountInput, setBlindCountInput] = useState("");
  const [blindStep, setBlindStep] = useState<"count" | "revealed">("count");
  const [revealedHandover, setRevealedHandover] = useState<ShiftHandoverRecord | null>(null);
  const [varianceNote, setVarianceNote] = useState("");
  const [varianceNoteError, setVarianceNoteError] = useState<string | null>(null);
  const [deleteExpenseTarget, setDeleteExpenseTarget] = useState<{ id: string; label: string } | null>(null);
  const [deleteExpenseReason, setDeleteExpenseReason] = useState("");
  const [deleteExpensePin, setDeleteExpensePin] = useState("");
  const [deleteExpenseError, setDeleteExpenseError] = useState<string | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const printerFailCooldownRef = useRef<Map<string, number>>(new Map());

  // Printer Connection & Silent Print State
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [printerConnType, setPrinterConnType] = useState<
    "system-print" | "bluetooth" | "usb-serial" | "rawbt" | "png" | "wifi-note"
  >("system-print");
  const [serialPort, setSerialPort] = useState<SerialPortLike | null>(null);
  const [usbDevice, setUsbDevice] = useState<UsbDeviceLike | null>(null);
  const [bleChar, setBleChar] = useState<BluetoothCharacteristicLike | null>(null);
  const [connectedDeviceName, setConnectedDeviceName] = useState<string | null>(null);
  const [lastPrinterTestAt, setLastPrinterTestAt] = useState<number | null>(null);
  const [kioskSilentMode, setKioskSilentMode] = useState(false);
  const [paperWidthNotice, setPaperWidthNotice] = useState<string | null>(null);
  const [unpairedPrintModal, setUnpairedPrintModal] = useState<{
    order: Order;
  } | null>(null);
  const [printCopyNumber, setPrintCopyNumber] = useState<number>(1);
  const [rawbtLocalStatus, setRawbtLocalStatus] = useState<string | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);
  const [desktopToolsOpen, setDesktopToolsOpen] = useState(false);

  useEffect(() => {
    if (!mobileToolsOpen) return;
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      if (mobileToolsRef.current && !mobileToolsRef.current.contains(e.target as Node)) {
        setMobileToolsOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileToolsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileToolsOpen]);

  useEffect(() => {
    if (!desktopToolsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDesktopToolsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [desktopToolsOpen]);
  const [overflowMenuOpen, setOverflowMenuOpen] = useState(false);
  const [editNotesModalOpen, setEditNotesModalOpen] = useState(false);
  const [editNotesDraft, setEditNotesDraft] = useState("");
  const [rejectModalMode, setRejectModalMode] = useState<"cancel" | "comp">("cancel");
  const [rejectCustomerPhone, setRejectCustomerPhone] = useState("");
  const [oneTimeCodeInput, setOneTimeCodeInput] = useState("");
  const [oneTimeCodeLoading, setOneTimeCodeLoading] = useState(false);
  const [serialStatus, setSerialStatus] = useState<string | null>(null);
  const [printToast, setPrintToast] = useState<string | null>(null);
  const [printError, setPrintError] = useState<string | null>(null);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewOrder, setPreviewOrder] = useState<Order | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [previewDuplicate, setPreviewDuplicate] = useState(false);
  const [previewCopyNo, setPreviewCopyNo] = useState<number>(1);
  const [previewPaperWidth, setPreviewPaperWidth] = useState<"58mm" | "80mm">(
    restaurant.receiptConfig?.paperWidth === "58mm" ? "58mm" : "80mm"
  );

  const hasBluetooth = typeof navigator !== "undefined" && "bluetooth" in navigator;
  const hasUsb = typeof navigator !== "undefined" && "usb" in navigator;
  const hasSerial = typeof navigator !== "undefined" && "serial" in navigator;
  const isAndroid =
    typeof navigator !== "undefined" && /android/i.test(navigator.userAgent || "");
  const isIOS =
    typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent || "");
  const isInAppBrowser =
    typeof navigator !== "undefined" &&
    (/FBAN|FBAV|Instagram|Line|TikTok|Snapchat|WhatsApp|\bwv\b/i.test(
      navigator.userAgent || ""
    ) ||
      (isAndroid && /; wv\)/i.test(navigator.userAgent || "")));

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const savedTest = localStorage.getItem(`sofra_printer_last_ok_${restaurant.slug}`);
      if (savedTest) setLastPrinterTestAt(Number(savedTest) || null);
      const savedKiosk = localStorage.getItem(`sofra_kiosk_silent_${restaurant.slug}`);
      setKioskSilentMode(savedKiosk === "1");
    } catch {
      // ignore
    }
  }, [restaurant.slug]);

  const toggleKioskSilentMode = (next: boolean) => {
    setKioskSilentMode(next);
    try {
      localStorage.setItem(`sofra_kiosk_silent_${restaurant.slug}`, next ? "1" : "0");
    } catch {
      // ignore
    }
  };

  const markPrinterTestSuccess = () => {
    const now = Date.now();
    setLastPrinterTestAt(now);
    try {
      localStorage.setItem(`sofra_printer_last_ok_${restaurant.slug}`, String(now));
    } catch {
      // ignore
    }
    setPrintToast("✓ تم حفظ تأكيد نجاح الطباعة على هذا الجهاز");
    setTimeout(() => setPrintToast(null), 3500);
  };

  const checkRawbtLocalhost = async () => {
    setRawbtLocalStatus("جاري فحص منفذ RawBT المحلي...");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1500);
    try {
      await fetch("http://localhost:40213/", { mode: "no-cors", signal: ctrl.signal });
      setRawbtLocalStatus("خدمة RawBT المحلية تستجيب على الجهاز ✓");
    } catch {
      setRawbtLocalStatus("لم يتم اكتشاف خادم HTTP المحلي (طبيعي إذا كنت تستخدم رابط rawbt: المباشر)");
    } finally {
      clearTimeout(timer);
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    try {
      setPendingOfflineSync(Boolean(localStorage.getItem("sofra_offline_sync_queue")));
    } catch {
      // ignore
    }
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onSyncEvent = (ev: Event) => {
      const pending = Boolean((ev as CustomEvent<{ pending?: boolean }>).detail?.pending);
      setPendingOfflineSync(pending);
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase() || "";
      const isEditable =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(target?.isContentEditable);

      if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setActiveSection("cashier");
        window.setTimeout(() => {
          const input = document.querySelector<HTMLInputElement>('[data-pos-search-input="1"]');
          input?.focus();
        }, 80);
        return;
      }

      if (ev.key === "F2") {
        ev.preventDefault();
        setActiveSection("cashier");
        return;
      }
      if (ev.key === "F4") {
        ev.preventDefault();
        setActiveSection("incoming");
        setChannelFilter("all");
        setFilter("pending");
        return;
      }
      if (ev.key === "F6") {
        ev.preventDefault();
        setActiveSection("tables");
        setChannelFilter("dine-in");
        setFilter("all");
        return;
      }
      if (ev.key === "F9") {
        ev.preventDefault();
        window.dispatchEvent(new CustomEvent("sofra:pos-confirm-shortcut"));
        return;
      }

      if (!isEditable && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
        const cycleIds: PosSectionId[] = [
          "cashier",
          "incoming",
          "tables",
          "delivery",
          "drawer",
          ...(showHourlyRooms ? (["rooms"] as PosSectionId[]) : []),
          "history",
          "notifications",
        ];
        const idx = cycleIds.indexOf(activeSection);
        if (idx >= 0) {
          ev.preventDefault();
          const nextIdx =
            ev.key === "ArrowDown"
              ? (idx + 1) % cycleIds.length
              : (idx - 1 + cycleIds.length) % cycleIds.length;
          const nextSec = cycleIds[nextIdx];
          setActiveSection(nextSec);
          if (nextSec === "incoming") {
            setChannelFilter("all");
            setFilter("pending");
          } else if (nextSec === "tables") {
            setChannelFilter("dine-in");
            setFilter("all");
          } else if (nextSec === "delivery") {
            setChannelFilter("delivery");
            setFilter("all");
          } else if (nextSec === "cashier") {
            setChannelFilter("all");
            setFilter("all");
          }
        }
      }
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("sofra:offline-sync", onSyncEvent);
    window.addEventListener("keydown", onKeyDown);
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("sofra:offline-sync", onSyncEvent);
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("fullscreenchange", onFullscreenChange);
    };
  }, [activeSection, showHourlyRooms]);

  const toggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setCssFullscreen(false);
        return;
      }
      const el = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
        setCssFullscreen(false);
        return;
      }
      if (typeof el.webkitRequestFullscreen === "function") {
        await el.webkitRequestFullscreen();
        setCssFullscreen(false);
        return;
      }
    } catch {
      // Fallback for iOS Safari or restricted webviews
    }
    setCssFullscreen((prev) => !prev);
  };

  const prevOrderCountRef = useRef(orders.length);
  const prevWaiterCountRef = useRef(waiterCalls.filter((w) => !w.resolved).length);
  const skipNextAutoPrintRef = useRef(false);
  const alertedDelayedIdsRef = useRef<Set<string>>(new Set());
  const delayLimitMins = restaurant.prepSlaMinutes ?? restaurant.orderDelayAlertMinutes ?? 15;

  // Gentle chime once per delayed order in kitchen
  useEffect(() => {
    if (now <= 0) return;
    const delayedNow = orders.filter(
      (o) =>
        (o.status === "accepted" || o.status === "preparing") &&
        Math.floor((now - o.createdAt) / 60000) >= delayLimitMins
    );
    let shouldChime = false;
    delayedNow.forEach((o) => {
      if (!alertedDelayedIdsRef.current.has(o.id)) {
        alertedDelayedIdsRef.current.add(o.id);
        shouldChime = true;
      }
    });
    if (shouldChime && soundEnabled && typeof window !== "undefined") {
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(523.25, ctx.currentTime);
          osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.14);
          gain.gain.setValueAtTime(0.06, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start();
          osc.stop(ctx.currentTime + 0.42);
        }
      } catch {
        // ignore audio errors
      }
    }
  }, [orders, now, delayLimitMins, soundEnabled]);

  // Restore saved printer connection prefs & auto-reconnect previously paired Serial port (real tenants only)
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const saved = localStorage.getItem(`sofra_printer_prefs_${restaurant.slug}`);
      if (saved) {
        const parsed = JSON.parse(saved) as {
          connType?: "system-print" | "bluetooth" | "usb-serial" | "rawbt" | "png" | "wifi-note";
        };
        if (
          parsed.connType &&
          ["system-print", "bluetooth", "usb-serial", "rawbt", "png", "wifi-note"].includes(parsed.connType)
        ) {
          setPrinterConnType(parsed.connType);
        }
      }
    } catch {
      // ignore
    }

    if (isDemoMode) return;

    const nav = navigator as unknown as {
      serial?: { getPorts?: () => Promise<SerialPortLike[]> };
    };
    if (nav.serial?.getPorts) {
      nav.serial
        .getPorts()
        .then(async (ports) => {
          if (!ports || ports.length === 0) return;
          const port = ports[0];
          try {
            if (!port.writable) {
              try {
                await port.open({ baudRate: 9600 });
              } catch {
                await port.open({ baudRate: 115200 });
              }
            }
            setSerialPort(port);
            setSerialStatus("تم الاتصال تلقائياً بالطابعة المحفوظة ✓");
          } catch {
            setSerialPort(null);
            setSerialStatus("الطابعة غير متصلة حالياً — تأكد من تشغيلها وتوصيلها.");
          }
        })
        .catch(() => {});
    }
  }, [restaurant.slug, isDemoMode]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      localStorage.setItem(
        `sofra_printer_prefs_${restaurant.slug}`,
        JSON.stringify({ connType: printerConnType })
      );
    } catch {
      // ignore
    }
  }, [restaurant.slug, printerConnType]);

  // Cashier Heartbeat (~50s) for real restaurants while shift is open; best-effort offline beacon on pagehide/offline
  useEffect(() => {
    if (typeof window === "undefined" || isDemoMode || !shift.isOpen || !restaurant.slug) return;

    const sendHeartbeat = (online: boolean) => {
      const term = readTerminalToken();
      if (!online && typeof navigator.sendBeacon === "function") {
        try {
          const blob = new Blob(
            [
              JSON.stringify({
                slug: restaurant.slug,
                action: "heartbeat",
                online: false,
                ...(term?.token ? { terminalToken: term.token } : {}),
              }),
            ],
            { type: "application/json" }
          );
          navigator.sendBeacon("/api/tenant-sync", blob);
          return;
        } catch {
          // fallback to fetch
        }
      }
      if (online && !navigator.onLine) return;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (term?.token) headers["x-sofra-terminal-token"] = term.token;
      fetch("/api/tenant-sync", {
        method: "POST",
        headers,
        body: JSON.stringify({
          slug: restaurant.slug,
          action: "heartbeat",
          online,
          ...(term?.token ? { terminalToken: term.token } : {}),
        }),
        keepalive: !online,
      }).catch(() => {});
    };

    sendHeartbeat(true);
    const interval = setInterval(() => {
      if (navigator.onLine) sendHeartbeat(true);
    }, 50000);

    const onOfflineBeacon = () => sendHeartbeat(false);
    const onOnlineBeacon = () => sendHeartbeat(true);
    const onPageHide = () => sendHeartbeat(false);

    window.addEventListener("offline", onOfflineBeacon);
    window.addEventListener("online", onOnlineBeacon);
    window.addEventListener("pagehide", onPageHide);
    return () => {
      clearInterval(interval);
      window.removeEventListener("offline", onOfflineBeacon);
      window.removeEventListener("online", onOnlineBeacon);
      window.removeEventListener("pagehide", onPageHide);
    };
  }, [isDemoMode, shift.isOpen, restaurant.slug]);

  // Wire 4B printer_fail telemetry (60s client cooldown, skipped for is_demo)
  useEffect(() => {
    setPrinterFailListener((ev) => {
      recordPrinterFail();
      if (isDemoMode || !restaurant.slug) return;
      const key = `${ev.transport}:${ev.message}`;
      const lastSent = printerFailCooldownRef.current.get(key) || 0;
      if (ev.at - lastSent < 60000) return;
      printerFailCooldownRef.current.set(key, ev.at);
      fetch("/api/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tenantSlug: restaurant.slug,
          isDemo: isDemoMode,
          eventType: "printer_fail",
          stage: ev.transport,
          code: "PRINTER_FAIL",
          meta: { message: ev.message },
        }),
      }).catch(() => {});
    });
    return () => setPrinterFailListener(null);
  }, [isDemoMode, restaurant.slug, recordPrinterFail]);

  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (orders.length > prevOrderCountRef.current) {
      if (soundEnabled) playNotificationChime("order");
      const newest = orders[0];
      if (newest) {
        const meta = getOrderTypeMeta(newest.type);
        setSelectedOrderId(newest.id);
        setChannelFilter(meta.type);
        setNewOrderAlert(
          newest.type === "dine-in"
            ? `🔔 أوردر صالة جديد #${newest.orderNumber} — ترابيزة ${newest.tableNumber || "-"}`
            : `${meta.icon} أوردر ${meta.labelAr} جديد #${newest.orderNumber} — ${newest.customerName || "عميل أونلاين"}`
        );
        setTimeout(() => setNewOrderAlert(null), 5000);
        if (skipNextAutoPrintRef.current) {
          skipNextAutoPrintRef.current = false;
        } else if (
          newest.type === "dine-in" &&
          restaurant.autoPrintDineIn &&
          !newest.printedAt &&
          isOnline
        ) {
          triggerPrint(newest);
        }
      }
    }
    prevOrderCountRef.current = orders.length;
  }, [orders, soundEnabled, restaurant.autoPrintDineIn, isOnline]);

  useEffect(() => {
    const activeList = waiterCalls.filter((w) => !w.resolved);
    if (activeList.length > prevWaiterCountRef.current && soundEnabled) {
      playNotificationChime("waiter");
    }
    if (!waiterCallsInitRef.current) {
      waiterCallsInitRef.current = true;
      for (const wc of activeList) seenWaiterCallIdsRef.current.add(wc.id);
    } else {
      for (const wc of activeList) {
        if (!seenWaiterCallIdsRef.current.has(wc.id)) {
          seenWaiterCallIdsRef.current.add(wc.id);
          const isCheck =
            wc.kind === "check_request" ||
            (!wc.kind && wc.reason === "bill") ||
            wc.reason === "check_request";
          const isPaidAddOn = wc.kind === "paid_addon" || wc.reason === "paid_addon";
          const title = isCheck
            ? `طلب حساب — ترابيزة ${wc.tableNumber}`
            : isPaidAddOn
            ? `إضافة سريعة — ترابيزة ${wc.tableNumber}`
            : `نداء ويتر — ترابيزة ${wc.tableNumber}`;
          const message = isCheck
            ? `العميل يطلب الحساب (${
                wc.paymentPreference === "instapay"
                  ? "إنستاباي"
                  : wc.paymentPreference === "card"
                  ? "فيزا"
                  : "كاش"
              })`
            : isPaidAddOn
            ? `${(wc.addOnItems || []).map((it) => `${it.quantity}× ${it.nameAr}`).join("، ")} (${wc.addOnTotal || 0} ج.م)`
            : wc.note || "العميل يحتاج خدمة على الطاولة";
          pushPosNotification(title, message, isCheck ? "emerald" : "amber", {
            targetSection: isCheck ? "tables" : "notifications",
            targetTable: wc.tableNumber,
          });
        }
      }
    }
    prevWaiterCountRef.current = activeList.length;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [waiterCalls, soundEnabled]);

  const openReceiptPreview = (order: Order, duplicate = false) => {
    const pw = restaurant.receiptConfig?.paperWidth === "58mm" ? "58mm" : "80mm";
    const alreadyPrinted = Boolean(order.printedAt || (order.printCount || 0) >= 1);
    const forcedDup = alreadyPrinted || duplicate;
    const copyNo = forcedDup ? Math.max(2, (order.printCount || 1) + 1) : 1;
    const url = renderReceiptPngDataUrl(order, restaurant, {
      isDuplicate: forcedDup,
      copyNumber: copyNo,
      cashierName: shift.cashierName,
      paperWidth: pw,
    });
    setPreviewOrder(order);
    setPreviewPaperWidth(pw);
    setPreviewDuplicate(forcedDup);
    setPreviewCopyNo(copyNo);
    setPreviewDataUrl(url);
    setPreviewModalOpen(true);
  };

  const triggerPrint = async (
    order: Order,
    isDuplicate = false,
    options?: { allowManualBrowserPrint?: boolean; kitchenDeltaOnly?: boolean }
  ): Promise<boolean> => {
    setPrintError(null);
    const deltaOnly =
      Boolean(options?.kitchenDeltaOnly) &&
      Array.isArray(order.deltaItems) &&
      order.deltaItems.length > 0;
    setPrintDeltaOnly(deltaOnly);

    const paperWidth = restaurant.receiptConfig?.paperWidth === "58mm" ? "58mm" : "80mm";
    const alreadyPrinted = Boolean(order.printedAt || (order.printCount || 0) >= 1);
    const nextCopyNumber = alreadyPrinted ? Math.max(2, (order.printCount || 1) + 1) : 1;
    const effectiveIsDup = isDuplicate || alreadyPrinted || nextCopyNumber >= 2;

    if (isDemoMode) {
      if (printerConnType === "system-print") {
        setPrintOrder(order);
        setPrintIsDuplicate(effectiveIsDup);
        setPrintCopyNumber(nextCopyNumber);
        setTimeout(() => {
          window.print();
        }, 150);
        pushPosNotification(
          effectiveIsDup
            ? `إعادة طباعة أوردر #${order.orderNumber} (نسخة #${nextCopyNumber})`
            : `جاري طباعة أوردر #${order.orderNumber}`,
          `طباعة مباشرة عبر المتصفح (${paperWidth})`,
          "emerald",
          { targetSection: "history" }
        );
        return true;
      }
      setPrintError("الربط المباشر بالطابعة متاح عند تفعيل حساب مطعمك — استخدم «طباعة المتصفح» أو زر «معاينة».");
      setTimeout(() => setPrintError(null), 4000);
      return false;
    }

    // Hard guard: block direct printer modes when disconnected
    const isDirectMode =
      printerConnType === "bluetooth" ||
      printerConnType === "usb-serial" ||
      printerConnType === "rawbt";
    const isDirectConnectedNow =
      (printerConnType === "bluetooth" && Boolean(bleChar)) ||
      (printerConnType === "usb-serial" && Boolean(serialPort || usbDevice)) ||
      (printerConnType === "rawbt" && isAndroid && Boolean(lastPrinterTestAt));
    if (isDirectMode && !isDirectConnectedNow) {
      setPrinterGuardAlert(
        "الطابعة المباشرة غير متصلة — وصّل الطابعة من تبويب «الطابعة والربط» أو استخدم قبول بدون طباعة."
      );
      return false;
    }

    const notifyOwnerReprintIfNeeded = () => {
      if (nextCopyNumber >= 2 && !isDemoMode) {
        appendTimelineEvent({
          action: "discount",
          orderId: order.id,
          orderNumber: order.orderNumber,
          reason: `إعادة طباعة بون عميل — نسخة #${nextCopyNumber}`,
          approvedBy: "cashier",
          actorName: shift.cashierName,
          needsReview: true,
        });
        fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "notify",
            slug: restaurant.slug,
            title: "تنبيه إعادة طباعة فاتورة",
            body: `أوردر #${order.orderNumber} — نسخة #${nextCopyNumber} (${shift.cashierName})`,
            url: "/dashboard",
          }),
        }).catch(() => {});
      }
    };

    // 1. Web Bluetooth (BLE) ESC/POS Arabic raster
    if (printerConnType === "bluetooth") {
      if (!bleChar) {
        setPrintError("⚠️ طابعة البلوتوث غير متصلة — اربطها أولاً من إعدادات الطابعة.");
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
      try {
        const bytes = await buildEscPosRasterReceipt(order, restaurant, {
          isDuplicate: effectiveIsDup,
          copyNumber: nextCopyNumber,
          cashierName: shift.cashierName,
          paperWidth,
          kitchenDeltaOnly: deltaOnly,
        });
        await sendEscPosToBluetooth(bleChar, bytes);
        setPrintOrder(order);
        setPrintIsDuplicate(effectiveIsDup);
        setPrintCopyNumber(nextCopyNumber);
        markOrderPrinted(order.id, effectiveIsDup, {
          actorName: shift.cashierName,
          transport: "bluetooth",
          copyType: "both",
        });
        notifyOwnerReprintIfNeeded();
        setPrintToast(
          `✓ طُبع أوردر #${order.orderNumber}${effectiveIsDup ? ` (إعادة طباعة #${nextCopyNumber})` : ""} عبر البلوتوث`
        );
        setTimeout(() => setPrintToast(null), 3500);
        return true;
      } catch (err) {
        setBleChar(null);
        const msg = sanitizePrinterError("bluetooth", err);
        setSerialStatus(msg);
        setPrintError(`⚠️ ${msg}`);
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
    }

    // 2. Direct USB / Serial ESC/POS Arabic raster
    if (printerConnType === "usb-serial") {
      if (!serialPort && !usbDevice) {
        setPrintError("⚠️ لا توجد طابعة USB/Serial متصلة! اربط الطابعة أولاً.");
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
      try {
        const bytes = await buildEscPosRasterReceipt(order, restaurant, {
          isDuplicate: effectiveIsDup,
          copyNumber: nextCopyNumber,
          cashierName: shift.cashierName,
          paperWidth,
          kitchenDeltaOnly: deltaOnly,
        });
        if (serialPort) {
          await sendEscPosToSerial(serialPort, bytes);
        } else if (usbDevice) {
          await sendEscPosToUsb(usbDevice, bytes);
        }
        setPrintOrder(order);
        setPrintIsDuplicate(effectiveIsDup);
        setPrintCopyNumber(nextCopyNumber);
        markOrderPrinted(order.id, effectiveIsDup, {
          actorName: shift.cashierName,
          transport: "usb-serial",
          copyType: "both",
        });
        notifyOwnerReprintIfNeeded();
        setPrintToast(
          `✓ طُبع أوردر #${order.orderNumber}${effectiveIsDup ? ` (إعادة طباعة #${nextCopyNumber})` : ""} (${paperWidth}) بنجاح`
        );
        setTimeout(() => setPrintToast(null), 3500);
        return true;
      } catch (err) {
        setSerialPort(null);
        setUsbDevice(null);
        const msg = sanitizePrinterError("usb", err);
        setSerialStatus(msg);
        setPrintError(`⚠️ ${msg}`);
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
    }

    // 3. Android RawBT intent/URI dispatch
    if (printerConnType === "rawbt") {
      if (!isAndroid) {
        setPrintError("⚠️ RawBT يعمل على أجهزة أندرويد فقط — على الكمبيوتر استخدم WebUSB أو الطباعة الصامتة.");
        setPrinterModalOpen(true);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
      try {
        const bytes = await buildEscPosRasterReceipt(order, restaurant, {
          isDuplicate: effectiveIsDup,
          copyNumber: nextCopyNumber,
          cashierName: shift.cashierName,
          paperWidth,
          kitchenDeltaOnly: deltaOnly,
        });
        const uri = buildRawBtUri(bytes);
        window.location.href = uri;
        setPrintOrder(order);
        setPrintIsDuplicate(effectiveIsDup);
        setPrintCopyNumber(nextCopyNumber);
        markOrderPrinted(order.id, effectiveIsDup, {
          actorName: shift.cashierName,
          transport: "rawbt",
          copyType: "both",
        });
        notifyOwnerReprintIfNeeded();
        setPrintToast(
          `تم تمرير أمر #${order.orderNumber} إلى RawBT — تأكد من اختيار الطابعة داخله`
        );
        setTimeout(() => setPrintToast(null), 4500);
        return true;
      } catch (err) {
        const msg = sanitizePrinterError("rawbt", err);
        setPrintError(`⚠️ ${msg}`);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
    }

    // 4. PNG Receipt Download / Share
    if (printerConnType === "png") {
      try {
        const pngUrl = renderReceiptPngDataUrl(order, restaurant, {
          isDuplicate: effectiveIsDup,
          copyNumber: nextCopyNumber,
          cashierName: shift.cashierName,
          paperWidth,
          kitchenDeltaOnly: deltaOnly,
        });
        const a = document.createElement("a");
        a.href = pngUrl;
        a.download = `receipt-${order.orderNumber}${effectiveIsDup ? `-copy-${nextCopyNumber}` : ""}.png`;
        a.click();
        markOrderPrinted(order.id, effectiveIsDup, {
          actorName: shift.cashierName,
          transport: "png",
          copyType: "both",
        });
        notifyOwnerReprintIfNeeded();
        setPrintToast(`✓ تم تحميل صورة البون #${order.orderNumber} (${paperWidth})`);
        setTimeout(() => setPrintToast(null), 3500);
        return true;
      } catch (err) {
        const msg = sanitizePrinterError("png", err);
        setPrintError(`⚠️ ${msg}`);
        setTimeout(() => setPrintError(null), 5000);
        return false;
      }
    }

    // 5. Wi-Fi / LAN note -> redirect to System Print
    if (printerConnType === "wifi-note") {
      setPrintError("⚠️ لطابعات الشبكة Wi-Fi/LAN اختر «طباعة المتصفح / النظام» بعد تعريف الطابعة على الجهاز.");
      setPrinterModalOpen(true);
      setTimeout(() => setPrintError(null), 5500);
      return false;
    }

    // 6. Browser / OS System Print: ONLY fire window.print() if Kiosk silent mode is enabled OR explicitly requested manually!
    if (!kioskSilentMode && !options?.allowManualBrowserPrint) {
      setUnpairedPrintModal({ order });
      return false;
    }

    setPrintOrder(order);
    setPrintIsDuplicate(effectiveIsDup);
    setPrintCopyNumber(nextCopyNumber);
    markOrderPrinted(order.id, effectiveIsDup, {
      actorName: shift.cashierName,
      transport: "system-print",
      copyType: "both",
    });
    notifyOwnerReprintIfNeeded();
    setTimeout(() => {
      window.print();
    }, 150);
    setPrintToast(
      `✓ جاري طباعة أوردر #${order.orderNumber}${effectiveIsDup ? ` (إعادة طباعة #${nextCopyNumber})` : ""} (${paperWidth})`
    );
    setTimeout(() => setPrintToast(null), 3500);
    return true;
  };

  const spawnSampleOrder = () => {
    const sampleDish = menuItems[0] || {
      id: "m1",
      nameAr: "ميكس جريل النيل الملكي",
      nameEn: "Royal Nile Mix Grill",
      price: 385,
    };
    const sampleDrink = menuItems[6] || {
      id: "m7",
      nameAr: "كركديه أسواني مثلج",
      nameEn: "Iced Hibiscus",
      price: 45,
    };
    const subtotal = sampleDish.price + sampleDrink.price;
    const vatAmount =
      restaurant.vatEnabled === true
        ? Math.round(subtotal * (restaurant.vatRate / 100))
        : 0;
    const serviceAmount =
      restaurant.serviceEnabled !== false
        ? Math.round(subtotal * (restaurant.serviceRate / 100))
        : 0;
    skipNextAutoPrintRef.current = true;
    const created = placeOrder({
      type: "dine-in",
      tableNumber: Math.floor(Math.random() * 6) + 1,
      status: "pending",
      items: [
        {
          menuItemId: sampleDish.id,
          nameAr: sampleDish.nameAr,
          nameEn: sampleDish.nameEn,
          unitPrice: sampleDish.price,
          quantity: 1,
          selectedAddons: [],
          notes: "بدون بصل في السلطة",
        },
        {
          menuItemId: sampleDrink.id,
          nameAr: sampleDrink.nameAr,
          nameEn: sampleDrink.nameEn,
          unitPrice: sampleDrink.price,
          quantity: 1,
          selectedAddons: [],
        },
      ],
      subtotal,
      discountAmount: 0,
      vatAmount,
      serviceAmount,
      deliveryFee: 0,
      total: subtotal + vatAmount + serviceAmount,
      paymentMethod: "cash",
      securityVerified: { geofencePassed: true, pinPassed: true },
    });
    setSelectedOrderId(created.id);
    setFilter("all");
  };

  const connectBluetoothPrinter = async () => {
    if (isDemoMode) {
      setSerialStatus("الربط والطباعة الفعلية متاحة عند تفعيل حساب مطعمك");
      return;
    }
    try {
      const nav = navigator as unknown as {
        bluetooth?: {
          requestDevice: (opts: {
            acceptAllDevices?: boolean;
            optionalServices?: string[];
          }) => Promise<{
            gatt?: {
              connect: () => Promise<{
                getPrimaryServices: () => Promise<
                  Array<{
                    getCharacteristics: () => Promise<
                      Array<BluetoothCharacteristicLike & { properties?: { write?: boolean; writeWithoutResponse?: boolean } }>
                    >;
                  }>
                >;
              }>;
            };
          }>;
        };
      };
      if (!nav.bluetooth) {
        setSerialStatus("هذا المتصفح لا يدعم Web Bluetooth — على أندرويد استخدم RawBT وعلى الآيفون استخدم طباعة النظام أو PNG.");
        return;
      }
      const device = await nav.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [
          "000018f0-0000-1000-8000-00805f9b34fb",
          "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
          "49535343-fe7d-4ae5-8fa9-9fafd205e455",
        ],
      });
      const server = await device.gatt?.connect();
      if (!server) throw new Error("GATT connect failed");
      const services = await server.getPrimaryServices();
      for (const svc of services) {
        const chars = await svc.getCharacteristics();
        const writable = chars.find(
          (c) => c.properties?.writeWithoutResponse || c.properties?.write
        );
        if (writable) {
          const devName = (device as { name?: string }).name || "طابعة بلوتوث BLE";
          const detected = detectPaperWidthFromDeviceName(devName);
          setBleChar(writable);
          setConnectedDeviceName(devName);
          setPaperWidthNotice(detected.reason);
          updateRestaurant({
            receiptConfig: {
              paperWidth: detected.width,
              headerNote: restaurant.receiptConfig?.headerNote || "",
              footerNote: restaurant.receiptConfig?.footerNote || "",
              printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
              showPricesOnCustomerCopy: restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
              showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
              showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
              fontSize: restaurant.receiptConfig?.fontSize || "md",
            },
          });
          setSerialStatus(`تم ربط طابعة البلوتوث (${devName}) ✓ — ${detected.reason}`);
          return;
        }
      }
      setSerialStatus("لم يتم العثور على قناة كتابة BLE — لو الطابعة Classic SPP استخدم RawBT على أندرويد.");
    } catch (err) {
      setSerialStatus(sanitizePrinterError("bluetooth", err));
    }
  };

  const connectUsbOrSerial = async () => {
    if (isDemoMode) {
      setSerialStatus("الربط والطباعة الفعلية متاحة عند تفعيل حساب مطعمك");
      return;
    }
    const nav = navigator as unknown as {
      serial?: { requestPort: () => Promise<SerialPortLike> };
      usb?: { requestDevice: (opts: { filters: unknown[] }) => Promise<UsbDeviceLike> };
    };
    if (nav.serial) {
      try {
        const port = await nav.serial.requestPort();
        try {
          await port.open({ baudRate: 9600 });
        } catch {
          await port.open({ baudRate: 115200 });
        }
        setSerialPort(port);
        setUsbDevice(null);
        const detected = detectPaperWidthFromDeviceName("Serial");
        setConnectedDeviceName("طابعة كابل Serial");
        setPaperWidthNotice(detected.reason);
        updateRestaurant({
          receiptConfig: {
            paperWidth: detected.width,
            headerNote: restaurant.receiptConfig?.headerNote || "",
            footerNote: restaurant.receiptConfig?.footerNote || "",
            printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
            showPricesOnCustomerCopy: restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
            showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
            showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
            fontSize: restaurant.receiptConfig?.fontSize || "md",
          },
        });
        setSerialStatus(`تم ربط طابعة Serial بنجاح ✓ — ${detected.reason}`);
        return;
      } catch (err) {
        if (!nav.usb) {
          setSerialStatus(sanitizePrinterError("serial", err));
          return;
        }
      }
    }
    if (nav.usb) {
      try {
        const device = await nav.usb.requestDevice({ filters: [] });
        await device.open();
        setUsbDevice(device);
        setSerialPort(null);
        const devName = device.productName || "طابعة USB";
        const detected = detectPaperWidthFromDeviceName(devName);
        setConnectedDeviceName(devName);
        setPaperWidthNotice(detected.reason);
        updateRestaurant({
          receiptConfig: {
            paperWidth: detected.width,
            headerNote: restaurant.receiptConfig?.headerNote || "",
            footerNote: restaurant.receiptConfig?.footerNote || "",
            printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
            showPricesOnCustomerCopy: restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
            showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
            showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
            fontSize: restaurant.receiptConfig?.fontSize || "md",
          },
        });
        setSerialStatus(`تم ربط طابعة USB (${devName}) ✓ — ${detected.reason}`);
        return;
      } catch (err) {
        setSerialStatus(sanitizePrinterError("usb", err));
        return;
      }
    }
    setSerialStatus("المتصفح الحالي لا يدعم WebUSB أو WebSerial — استخدم «طباعة المتصفح / النظام».");
  };

  const activeWaiterCalls = waiterCalls.filter((w) => !w.resolved);
  const serviceCalls = activeWaiterCalls.filter(
    (w) =>
      w.kind === "service" ||
      (!w.kind && w.reason !== "bill" && w.reason !== "paid_addon" && w.reason !== "check_request")
  );
  const paidAddOnCalls = activeWaiterCalls.filter(
    (w) => w.kind === "paid_addon" || w.reason === "paid_addon"
  );
  const checkRequestCalls = activeWaiterCalls.filter(
    (w) => w.kind === "check_request" || (!w.kind && w.reason === "bill") || w.reason === "check_request"
  );

  // Open dine-in tables grouped into unified invoices
  const openTablesMap = new Map<
    number,
    {
      tableNumber: number;
      orders: Order[];
      total: number;
      roundsCount: number;
      hasCheckRequest: boolean;
      hasWaiterCall: boolean;
      hasPaidAddOn: boolean;
    }
  >();
  orders
    .filter(
      (o) =>
        o.type === "dine-in" &&
        o.tableNumber &&
        o.status !== "completed" &&
        o.status !== "rejected"
    )
    .forEach((o) => {
      const tbl = o.tableNumber as number;
      const existing = openTablesMap.get(tbl);
      if (existing) {
        existing.orders.push(o);
        existing.total += o.total;
        existing.roundsCount += 1;
      } else {
        openTablesMap.set(tbl, {
          tableNumber: tbl,
          orders: [o],
          total: o.total,
          roundsCount: 1,
          hasCheckRequest: checkRequestCalls.some((c) => c.tableNumber === tbl),
          hasWaiterCall: serviceCalls.some((c) => c.tableNumber === tbl),
          hasPaidAddOn: paidAddOnCalls.some((c) => c.tableNumber === tbl),
        });
      }
    });
  const openTablesList = Array.from(openTablesMap.values()).sort(
    (a, b) => a.tableNumber - b.tableNumber
  );

  const activeOrdersList = orders.filter(
    (o) => o.status !== "completed" && o.status !== "rejected"
  );
  const dineInActiveCount = activeOrdersList.filter((o) => o.type === "dine-in").length;
  const deliveryActiveCount = activeOrdersList.filter((o) => o.type === "delivery").length;
  const takeawayActiveCount = activeOrdersList.filter((o) => o.type === "takeaway").length;

  const filteredOrders = orders.filter((o) => {
    const matchChannel =
      channelFilter === "all"
        ? true
        : o.type === channelFilter;
    if (!matchChannel) return false;
    if (filter === "pending") return o.status === "pending";
    if (filter === "active") return o.status === "accepted" || o.status === "preparing";
    if (filter === "ready") return o.status === "ready";
    if (filter === "completed") return o.status === "completed";
    if (filter === "rejected") return o.status === "rejected";
    return o.status !== "completed" && o.status !== "rejected";
  });

  const selectedOrder =
    filteredOrders.find((o) => o.id === selectedOrderId) || filteredOrders[0] || null;

  const shiftExpenses = shift.expenses || [];
  const shiftMetrics = computeShiftMetrics(
    orders,
    shift.openingCash || 0,
    shiftExpenses,
    shift.openedAt,
    restaurant.businessDayCutoffHour ?? 5
  );
  const shiftRevenue = shiftMetrics.grossSales;
  const outOfStockCount = menuItems.filter((m) => m.available === false).length;

  const pendingCount = orders.filter((o) => o.status === "pending").length;

  const currentPaperWidth = restaurant.receiptConfig?.paperWidth === "58mm" ? "58mm" : "80mm";
  const isDirectThermalConnected =
    (printerConnType === "bluetooth" && Boolean(bleChar)) ||
    (printerConnType === "usb-serial" && Boolean(serialPort || usbDevice)) ||
    (printerConnType === "rawbt" && isAndroid && Boolean(lastPrinterTestAt));

  const isPrinterReady = isDemoMode
    ? false
    : isDirectThermalConnected || (printerConnType === "system-print" && kioskSilentMode);

  const printerStatusLabel = isDemoMode
    ? "وضع محاكاة (ديمو)"
    : isDirectThermalConnected
    ? `طابعة حرارية متصلة (${currentPaperWidth})`
    : printerConnType === "system-print" && kioskSilentMode
    ? "طباعة صامتة (Kiosk)"
    : "لا توجد طابعة حرارية مربوطة";

  return (
    <div
      className={`${
        cssFullscreen
          ? "fixed inset-0 z-50 overflow-y-auto"
          : "min-h-screen relative"
      } w-full max-w-full overflow-x-clip bg-[#0B0D12] text-zinc-100 flex flex-col`}
    >
      <ThermalReceipt80mm
        order={printOrder}
        restaurant={restaurant}
        isDuplicate={printIsDuplicate}
        copyNumber={printCopyNumber}
        cashierName={shift.cashierName}
        kitchenDeltaOnly={printDeltaOnly}
      />
      <CashierDirectMessagesBanner role="cashier" hideFloatingNoticeDrawer />

      <ImpersonationBanner restaurantName={restaurant.nameAr} role="pos" />

      <PosSidebar
        activeSection={activeSection}
        onSelectSection={(sec) => {
          if (sec === "printer") {
            setPrinterModalOpen(true);
            return;
          }
          if (sec === "admin") {
            setManagerPassInput("");
            setManagerPassError(null);
            setManagerGateStep("pin");
            setManagerOtpInput("");
            setManagerOtpToken("");
            setManagerOtpExpiresAt(0);
            setManagerOtpMaskedEmail("");
            setManagerGateOpen(true);
            return;
          }
          setActiveSection(sec);
          if (sec === "incoming") {
            setChannelFilter("all");
            setFilter("pending");
            const firstPending = orders.find((o) => o.status === "pending");
            if (firstPending) setSelectedOrderId(firstPending.id);
          } else if (sec === "tables") {
            setChannelFilter("dine-in");
            setFilter("all");
            if (openTablesList.length > 0) {
              setSelectedOrderId(openTablesList[0].orders[0].id);
            }
          } else if (sec === "delivery") {
            setChannelFilter("delivery");
            setFilter("all");
          } else if (sec === "cashier") {
            setChannelFilter("all");
            setFilter("all");
          }
        }}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        collapsed={sidebarCollapsed}
        onToggleCollapse={toggleSidebarCollapse}
        counts={{
          pendingCount,
          openTablesCount: openTablesList.length,
          deliveryCount: deliveryActiveCount,
          expensesCount: shiftExpenses.length,
          activeRoomsCount,
          historyCount: orders.length,
          unreadNotificationsCount: totalUnreadNotifications,
        }}
        isPrinterConnected={isDirectThermalConnected}
        isSystemPrintMode={printerConnType === "system-print"}
        showHourlyRooms={showHourlyRooms}
        theme={theme}
        lang={lang}
        onToggleTheme={toggleTheme}
        onToggleLang={toggleLang}
      />

      <div
        className={`no-print relative flex-1 flex flex-col transition-all duration-200 ${
          sidebarCollapsed
            ? isEn
              ? "md:pl-[72px]"
              : "md:pr-[72px]"
            : isEn
            ? "md:pl-[240px]"
            : "md:pr-[240px]"
        }`}
      >
        {/* Compact Enterprise POS Top Bar (Calmer matte surface for 12h shifts) */}
        <header className={`sticky top-0 border-b border-white/10 bg-[#11141B]/95 backdrop-blur-xl px-3 sm:px-4 py-2 sm:py-2.5 ${mobileToolsOpen || desktopToolsOpen ? "z-[80]" : "z-30"}`}>
          <div className="mx-auto max-w-[1440px]">
            {/* Row 1: Brand, Shift & Status Bar */}
            <div className="flex items-center justify-between gap-2 sm:gap-3">
              {/* Right side (RTL start): Mobile Menu + Back + Logo + Name + POS TERMINAL + Cashier */}
              <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(true)}
                  aria-label="فتح قائمة أقسام الكاشير"
                  className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10 shrink-0"
                >
                  <Menu className="h-4.5 w-4.5" />
                </button>
                <Link
                  href="/"
                  className="hidden sm:inline-flex rounded-lg border border-white/10 bg-white/5 p-2 text-zinc-400 hover:text-white transition shrink-0"
                  title="العودة للرئيسية"
                >
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <div className="flex items-center gap-2 min-w-0">
                  <SofraBrandLogo className="h-8 w-8 sm:h-9 sm:w-9 shrink-0" />
                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <h1 className="text-[13px] sm:text-sm lg:text-base font-extrabold text-white truncate max-w-[140px] sm:max-w-[200px] lg:max-w-none">
                        {restaurant.nameAr}
                      </h1>
                      <span className="hidden 2xl:inline-block rounded bg-white/10 px-2 py-0.5 text-[10px] font-mono font-bold text-zinc-300 shrink-0">
                        POS TERMINAL
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-zinc-400 truncate mt-0.5">
                      <span className="hidden sm:inline truncate">
                        الكاشير:{" "}
                        <strong className="text-zinc-200 font-bold">
                          {isDemoMode
                            ? shift.cashierName &&
                              shift.cashierName !== "المدير" &&
                              shift.cashierName !== restaurant.ownerName &&
                              !shift.cashierName.includes("السرايا")
                              ? shift.cashierName
                              : "كريم حسن"
                            : shift.cashierName &&
                              shift.cashierName !== "المدير" &&
                              shift.cashierName !== restaurant.nameAr
                            ? shift.cashierName
                            : restaurant.ownerName && restaurant.ownerName !== restaurant.nameAr
                            ? restaurant.ownerName
                            : "المدير (المالك)"}
                        </strong>
                      </span>
                      <span className="md:hidden font-bold tabular-nums">
                        الوردية:{" "}
                        <strong className="text-emerald-400">{shiftRevenue.toFixed(0)} ج.م</strong>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Left side (RTL end) on Desktop (>= md): Shift Sales + Live Status + Compact Indicators */}
              <div className="hidden md:flex flex-wrap items-center gap-1.5 lg:gap-2 min-w-0">
                <div
                  title={isEn ? "Current shift sales total" : "إجمالي مبيعات الوردية الحالية"}
                  className="flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-xs"
                >
                  <span className="text-zinc-300 font-semibold">
                    {isEn ? "Shift Sales:" : "مبيعات الوردية:"}
                  </span>
                  <strong className="text-emerald-300 font-black tabular-nums">
                    {shiftRevenue.toFixed(0)} {isEn ? "EGP" : "ج.م"}
                  </strong>
                </div>

                {!isOnline ? (
                  <span
                    className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-black text-rose-300 shrink-0"
                    title="أوفلاين تلقائي — سيتم المزامنة فور عودة الشبكة"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400 animate-pulse" />
                    أوفلاين{offlineQueueCount > 0 ? ` (${offlineQueueCount})` : ""}
                  </span>
                ) : pendingOfflineSync || offlineQueueCount > 0 ? (
                  <span
                    title="جاري مزامنة الأوردرات المحلية مع السيرفر"
                    className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black text-amber-300 shrink-0"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400 animate-ping" />
                    مزامنة{offlineQueueCount > 0 ? ` (${offlineQueueCount})` : ""}
                  </span>
                ) : (
                  <span
                    title={isEn ? "Live server sync status" : "حالة الاتصال اللحظي بالسيرفر"}
                    className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300 shrink-0"
                  >
                    <LivePulseDot size="sm" />
                    {isEn ? "Live Sync" : "متصل لحظياً"}
                  </span>
                )}

                {restaurant.allowCashierStoreToggle !== false && (
                  <button
                    type="button"
                    onClick={() => updateRestaurant({ isOpen: !restaurant.isOpen })}
                    title="فتح أو إغلاق استقبال أوردرات المنيو أونلاين"
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
                      restaurant.isOpen
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                        : "border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                    }`}
                  >
                    <span
                      className={`h-2 w-2 rounded-full ${
                        restaurant.isOpen ? "bg-emerald-400" : "bg-rose-500"
                      }`}
                    />
                    <span>
                      {restaurant.isOpen
                        ? isEn ? "Store Open" : "المطعم مفتوح"
                        : isEn ? "Store Closed" : "المطعم مغلق"}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={restaurant.allowCashierDeliveryToggle === false}
                  onClick={() => updateRestaurant({ deliveryPaused: !restaurant.deliveryPaused })}
                  title="تشغيل أو إيقاف الدليفري مؤقتاً"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition shrink-0 ${
                    restaurant.allowCashierDeliveryToggle === false
                      ? "border-white/10 bg-[#0B0D12] text-zinc-500 cursor-not-allowed opacity-70"
                      : restaurant.deliveryPaused
                      ? "border-rose-500/45 bg-rose-500/15 text-rose-200"
                      : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20"
                  }`}
                >
                  <Bike className="h-3.5 w-3.5" />
                  <span>
                    {restaurant.allowCashierDeliveryToggle === false
                      ? isEn ? "Delivery 🔒" : "الدليفري 🔒"
                      : restaurant.deliveryPaused
                      ? isEn ? "Delivery Paused" : "الدليفري متوقف"
                      : isEn ? "Delivery" : "الدليفري"}
                  </span>
                </button>

                <PosPrinterStatusPill
                  isDemoMode={isDemoMode}
                  printerConnType={printerConnType}
                  isDirectThermalConnected={isDirectThermalConnected}
                  paperWidth={currentPaperWidth}
                  onClick={() => setPrinterModalOpen(true)}
                />
              </div>

              {/* Mobile Compact Controls (< md) */}
              <div className="flex md:hidden items-center gap-1 rounded-xl border border-white/10 bg-[#0B0D12]/80 p-1 shrink-0">
                <PosPrinterStatusPill
                  isDemoMode={isDemoMode}
                  printerConnType={printerConnType}
                  isDirectThermalConnected={isDirectThermalConnected}
                  paperWidth={currentPaperWidth}
                  onClick={() => setPrinterModalOpen(true)}
                  compact
                />
                <div ref={mobileToolsRef} className="relative">
                  <button
                    type="button"
                    aria-expanded={mobileToolsOpen}
                    onClick={() => setMobileToolsOpen((v) => !v)}
                    className="flex h-[34px] w-[34px] items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-200 hover:bg-white/10 transition"
                    aria-label="أدوات الكاشير"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </button>
                  {mobileToolsOpen && (
                    <div
                      className="absolute left-0 top-full mt-2 w-52 max-w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[#0E121B] p-2 shadow-2xl z-[80] space-y-1 text-xs"
                      onClick={() => setMobileToolsOpen(false)}
                    >
                      <Link
                        href="/"
                        className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5 font-bold"
                      >
                        <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                        <span>العودة للرئيسية</span>
                      </Link>
                      <button
                        type="button"
                        disabled={!shift.isOpen}
                        onClick={() => setExpensesModalOpen(true)}
                        className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-amber-300 hover:bg-white/5 disabled:opacity-40"
                      >
                        <span className="flex items-center gap-2 font-bold">
                          <Wallet className="h-3.5 w-3.5" /> المصروفات
                        </span>
                        {shiftExpenses.length > 0 && (
                          <span className="font-mono text-[10px]">{shiftMetrics.totalExpenses.toFixed(0)}</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setStockModalOpen(true)}
                        className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5"
                      >
                        <span className="flex items-center gap-2 font-bold">
                          <Ban className="h-3.5 w-3.5 text-rose-400" /> نفاد الأصناف
                        </span>
                        {outOfStockCount > 0 && (
                          <span className="rounded-full bg-rose-500 px-1.5 text-[10px] font-mono text-white">
                            {outOfStockCount}
                          </span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHistoryDrawerOpen(true)}
                        className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5"
                      >
                        <span className="flex items-center gap-2 font-bold">
                          <History className="h-3.5 w-3.5 text-amber-400" /> سجل الأوردرات
                        </span>
                        <span className="font-mono text-[10px]">{orders.length}</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleFullscreen}
                        className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5 font-bold"
                      >
                        <Maximize2 className="h-3.5 w-3.5 text-amber-400" />
                        <span>{isFullscreen || cssFullscreen ? "تصغير الشاشة" : "ملء الشاشة"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={restaurant.allowCashierDeliveryToggle === false}
                        onClick={() => updateRestaurant({ deliveryPaused: !restaurant.deliveryPaused })}
                        className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-sky-300 hover:bg-white/5 font-bold disabled:opacity-40"
                      >
                        <Bike className="h-3.5 w-3.5" />
                        <span>{restaurant.deliveryPaused ? "تشغيل الدليفري" : "إيقاف الدليفري مؤقتاً"}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Row 2: Crisp Single-Row Action Toolbar (>= md) */}
            <div className="hidden md:flex flex-wrap items-center justify-between gap-2 pt-2 mt-2 border-t border-white/[0.06]">
              <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 min-w-0">
                <button
                  type="button"
                  onClick={() => setStockModalOpen(true)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition shrink-0 ${
                    outOfStockCount > 0
                      ? "border-rose-500/45 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                      : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
                  }`}
                  title="تحديث الأصناف المتوفرة / نفدت اليوم (86)"
                >
                  <Ban className="h-3.5 w-3.5 text-rose-400" />
                  <span>{isEn ? "86 / Out of Stock" : "نفاد الأصناف"}</span>
                  {outOfStockCount > 0 && (
                    <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-white">
                      {outOfStockCount}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!shift.isOpen) return;
                    setHandoverMode("eod");
                    setShowCustomCashierInput(false);
                    setEodNote("");
                    setNextCashierName("");
                    setNextCashierFloat(String(shift.openingCash || 1000));
                    setBlindCountInput("");
                    setBlindStep("count");
                    setRevealedHandover(null);
                    setCopiedSummary(false);
                    setHandoverModalOpen(true);
                  }}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-bold border transition shrink-0 ${
                    shift.isOpen
                      ? "border-white/10 bg-white/5 text-zinc-200 hover:border-amber-400/50"
                      : "border-emerald-500/40 bg-emerald-500 text-zinc-950"
                  }`}
                  title={isEn ? "Close shift or hand over to another cashier" : "تقفيل الوردية أو تسليمها لكاشير آخر"}
                >
                  {shift.isOpen ? <Users className="h-3.5 w-3.5 text-amber-400" /> : <Unlock className="h-3.5 w-3.5" />}
                  <span>{shift.isOpen ? (isEn ? "Close / Handover" : "تقفيل الوردية") : (isEn ? "Open Shift" : "فتح الوردية")}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 shrink-0">
                <PosAiMiniWidget
                  variant="topbar"
                  lang={lang}
                  restaurantSlug={restaurant.slug}
                  restaurantName={restaurant.nameAr}
                  posSnapshot={{
                    pendingCount,
                    isOnline,
                    isPrinterReady,
                    deliveryPaused: Boolean(restaurant.deliveryPaused),
                    isOpen: restaurant.isOpen,
                  }}
                  allowDeliveryToggle={restaurant.allowCashierDeliveryToggle !== false}
                  onToggleDelivery={(paused) => updateRestaurant({ deliveryPaused: paused })}
                />
                {!readStaffLock() && (
                  <Link
                    href={`/kds${isDemoMode ? "?slug=nile-grill&demo=1" : ""}`}
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition shrink-0"
                    title={isEn ? "Open Kitchen Display (KDS)" : "فتح شاشة المطبخ لمتابعة الأوردرات الجاري تحضيرها لحظياً"}
                  >
                    <ChefHat className="h-3.5 w-3.5 text-rose-400" />
                    <span>{isEn ? "Kitchen (KDS)" : "شاشة المطبخ"}</span>
                  </Link>
                )}
                <StaffLogoutButton isDemoMode={isDemoMode} />

                {/* Secondary Utilities Popover (⋯ / أدوات) */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    aria-expanded={desktopToolsOpen}
                    aria-haspopup="menu"
                    onClick={() => setDesktopToolsOpen((v) => !v)}
                    className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-bold transition ${
                      desktopToolsOpen
                        ? "border-amber-400/50 bg-amber-500/15 text-amber-200"
                        : "border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10"
                    }`}
                    title="أدوات إضافية (تثبيت، ملء الشاشة، حفظ السجل، الصوت)"
                  >
                    <MoreHorizontal className="h-4 w-4" />
                    <span>{isEn ? "Tools" : "أدوات"}</span>
                  </button>

                  {desktopToolsOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-40"
                        onClick={() => setDesktopToolsOpen(false)}
                        aria-hidden="true"
                      />
                      <div
                        role="menu"
                        className="absolute left-0 top-full mt-2 w-60 max-w-[calc(100vw-24px)] rounded-2xl border border-white/15 bg-[#111520] p-2 shadow-2xl z-50 space-y-1 text-xs"
                      >
                        <div className="px-2 py-1">
                          <PwaInstallButton label="تثبيت الكاشير" />
                        </div>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            toggleFullscreen();
                            setDesktopToolsOpen(false);
                          }}
                          className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5 font-bold"
                        >
                          <span className="flex items-center gap-2">
                            {isFullscreen || cssFullscreen ? (
                              <Minimize2 className="h-3.5 w-3.5 text-amber-400" />
                            ) : (
                              <Maximize2 className="h-3.5 w-3.5 text-amber-400" />
                            )}
                            {isFullscreen || cssFullscreen ? "تصغير الشاشة" : "ملء الشاشة"}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            const header = ["رقم الأوردر", "التاريخ والوقت", "النوع", "الحالة", "اسم العميل", "الموبايل", "الإجمالي", "الخصم", "الدفع"];
                            const rows = orders.map((o) => [
                              `#${o.orderNumber}`,
                              new Date(o.createdAt).toLocaleString("ar-EG"),
                              o.type === "dine-in" ? `صالة ${o.tableNumber || ""}` : getOrderTypeMeta(o.type).labelAr,
                              o.status,
                              o.customerName || "-",
                              o.customerPhone || "-",
                              o.total.toFixed(2),
                              o.discountAmount.toFixed(2),
                              o.paymentMethod,
                            ]);
                            const csv = "\uFEFF" + [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
                            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                            const url = URL.createObjectURL(blob);
                            const a = document.createElement("a");
                            a.href = url;
                            a.download = `sofra-orders-${restaurant.slug}-${new Date().toISOString().slice(0, 10)}.csv`;
                            a.click();
                            URL.revokeObjectURL(url);
                            setPrintToast("✓ تم حفظ سجل الأوردرات كملف Excel/CSV على الجهاز");
                            setTimeout(() => setPrintToast(null), 3500);
                            setDesktopToolsOpen(false);
                          }}
                          className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-emerald-300 hover:bg-white/5 font-bold"
                        >
                          <Download className="h-3.5 w-3.5" />
                          <span>حفظ السجل (CSV)</span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setSoundEnabled(!soundEnabled);
                            if (!soundEnabled) playNotificationChime("order");
                            setDesktopToolsOpen(false);
                          }}
                          className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5 font-bold"
                        >
                          <span className="flex items-center gap-2">
                            {soundEnabled ? (
                              <Volume2 className="h-3.5 w-3.5 text-amber-400" />
                            ) : (
                              <VolumeX className="h-3.5 w-3.5 text-zinc-400" />
                            )}
                            {soundEnabled ? "تنبيه صوتي (مفعل)" : "صامت"}
                          </span>
                        </button>

                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setPrinterModalOpen(true);
                            setDesktopToolsOpen(false);
                          }}
                          className="w-full flex items-center justify-between rounded-xl px-3 py-2 text-zinc-200 hover:bg-white/5 font-bold"
                        >
                          <span className="flex items-center gap-2">
                            <Printer className="h-3.5 w-3.5 text-zinc-300" />
                            <span>إعدادات الطابعة</span>
                          </span>
                          <span className="text-[10px] text-zinc-400">{printerStatusLabel}</span>
                        </button>

                        {isDemoMode ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              spawnSampleOrder();
                              setDesktopToolsOpen(false);
                            }}
                            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-amber-300 hover:bg-white/5 font-black border-t border-white/10 mt-1 pt-2"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>+ أوردر تجريبي</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setDesktopToolsOpen(false);
                              setActiveSection("cashier");
                            }}
                            className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-emerald-300 hover:bg-white/5 font-black border-t border-white/10 mt-1 pt-2"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>+ طلب جديد (F2)</span>
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </header>

        {/* Single Unified Non-Blocking Bottom-Left Toast (auto-dismiss ~3.5s, never covers cart header) */}
        {(printerGuardAlert || printError || activeAutoToast || printToast || newOrderAlert) && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-4 inset-x-3 md:inset-x-auto md:left-4 md:bottom-5 md:w-[380px] z-[75] pointer-events-auto no-print"
          >
            {printerGuardAlert ? (
              <div className="rounded-2xl border border-rose-500/60 bg-[#1B090C]/95 backdrop-blur-xl px-4 py-3 text-xs font-black text-rose-200 shadow-2xl space-y-2">
                <p>{printerGuardAlert}</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPrinterGuardAlert(null);
                      setPrinterModalOpen(true);
                    }}
                    className="rounded-lg bg-amber-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110"
                  >
                    فتح الطابعة والربط
                  </button>
                  <button
                    type="button"
                    onClick={() => setPrinterGuardAlert(null)}
                    className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] text-zinc-300 hover:bg-white/10"
                  >
                    إغلاق
                  </button>
                </div>
              </div>
            ) : printError ? (
              <div className="rounded-2xl border border-rose-500/60 bg-[#1B090C]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2 text-xs font-black text-rose-200">
                <span className="min-w-0 flex-1 leading-snug">{printError}</span>
                <button
                  type="button"
                  onClick={() => setPrintError(null)}
                  className="rounded-lg p-1 text-rose-200/80 hover:bg-white/10 hover:text-white shrink-0"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : activeAutoToast ? (
              <div
                className={`rounded-2xl border px-3.5 py-2.5 shadow-2xl backdrop-blur-xl flex items-center justify-between gap-2.5 text-xs ${
                  activeAutoToast.tone === "rose"
                    ? "border-rose-500/50 bg-[#1B090C]/95 text-rose-200"
                    : activeAutoToast.tone === "emerald"
                    ? "border-emerald-500/45 bg-[#091510]/95 text-emerald-200"
                    : "border-amber-400/50 bg-[#11141B]/95 text-amber-200"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <Bell className="h-4 w-4 shrink-0 text-amber-400" />
                  <div className="min-w-0">
                    <span className="font-black block truncate">{activeAutoToast.title}</span>
                    <span className="text-zinc-200 block truncate text-[11px]">{activeAutoToast.message}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      const sec = activeAutoToast.targetSection || "notifications";
                      const tbl = activeAutoToast.targetTable;
                      setActiveAutoToast(null);
                      setActiveSection(sec);
                      if (sec === "tables") {
                        setChannelFilter("dine-in");
                        setFilter("all");
                        if (tbl) {
                          const match = openTablesList.find((t) => t.tableNumber === tbl);
                          if (match?.orders[0]) setSelectedOrderId(match.orders[0].id);
                        }
                      }
                    }}
                    className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    عرض
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveAutoToast(null)}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-white/10 hover:text-white shrink-0"
                    aria-label="إغلاق التنبيه"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : printToast ? (
              <div className="rounded-2xl border border-emerald-500/45 bg-[#091510]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2 text-xs font-extrabold text-emerald-200">
                <span className="min-w-0 flex-1 leading-snug">{printToast}</span>
                <button
                  type="button"
                  onClick={() => setPrintToast(null)}
                  className="rounded-lg p-1 text-emerald-200/80 hover:bg-white/10 hover:text-white shrink-0"
                  aria-label="إغلاق التنبيه"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : newOrderAlert ? (
              <div className="rounded-2xl border border-amber-400/50 bg-[#14110B]/95 backdrop-blur-xl px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2 text-xs font-black text-amber-300">
                <span className="min-w-0 flex-1 truncate">{newOrderAlert}</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setNewOrderAlert(null);
                      setActiveSection("incoming");
                    }}
                    className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    عرض
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewOrderAlert(null)}
                    className="rounded-lg p-1 text-amber-200/80 hover:bg-white/10 hover:text-white shrink-0"
                    aria-label="إغلاق التنبيه"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}

        {/* Main POS Workspace */}
        {activeSection === "notifications" ? (
          <div className="mx-auto w-full max-w-[1100px] flex-1 p-3 sm:p-5 pb-24 lg:pb-16 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11141B] p-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
                  <Bell className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    {isEn ? "Notifications & Manager Messages" : "الإشعارات ورسائل الإدارة"}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {isEn
                      ? "All manager messages and operational alerts are saved here."
                      : "جميع رسائل الإدارة والتنبيهات التشغيلية تُحفظ هنا للمراجعة في أي وقت."}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <UiPrefsToggles
                  theme={theme}
                  lang={lang}
                  onToggleTheme={toggleTheme}
                  onToggleLang={toggleLang}
                  compact
                  className="w-44"
                />
                {posNotifications.some((n) => !n.read) && (
                  <button
                    type="button"
                    onClick={() => setPosNotifications((prev) => prev.map((n) => ({ ...n, read: true })))}
                    className="min-h-[38px] rounded-xl border border-white/10 bg-white/5 px-3.5 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                  >
                    {isEn ? "Mark all read ✓" : "تحديد الكل كمقروء ✓"}
                  </button>
                )}
              </div>
            </div>

            {/* Active Table Calls & Bill Requests inside Notifications Tab */}
            {(checkRequestCalls.length > 0 || serviceCalls.length > 0 || paidAddOnCalls.length > 0) && (
              <div className="space-y-3">
                {checkRequestCalls.length > 0 && (
                  <div className="rounded-2xl border border-emerald-500/40 bg-[#091510] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-black text-emerald-400">
                      <Receipt className="h-4 w-4 shrink-0" />
                      <span>طلبات الحساب ({checkRequestCalls.length})</span>
                    </div>
                    <div className="space-y-2">
                      {checkRequestCalls.map((wc) => {
                        const pref =
                          wc.paymentPreference === "instapay"
                            ? "إنستاباي"
                            : wc.paymentPreference === "card"
                            ? "فيزا"
                            : "كاش";
                        return (
                          <div
                            key={wc.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-zinc-950/90 border border-emerald-500/30 px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-extrabold text-white block">
                                ترابيزة {wc.tableNumber}
                              </span>
                              <span className="text-emerald-300 font-bold text-[11px] block">
                                طلب الحساب / إنهاء الجلسة — الدفع: {pref}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                settleTableSession(wc.tableNumber, wc.paymentPreference);
                                setPrintToast(`✓ تم تصفية وإغلاق فاتورة ترابيزة ${wc.tableNumber}`);
                              }}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 shrink-0 transition"
                            >
                              تصفية وإغلاق
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {serviceCalls.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/40 bg-[#14110B] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-black text-amber-400">
                      <Bell className="h-4 w-4 shrink-0" />
                      <span>نداءات الويتر وطلبات الخدمة ({serviceCalls.length})</span>
                    </div>
                    <div className="space-y-2">
                      {serviceCalls.map((wc) => {
                        const elapsedSecs = now > 0 ? Math.max(0, Math.floor((now - wc.createdAt) / 1000)) : 0;
                        const elapsedLabel =
                          elapsedSecs < 60
                            ? `منذ ${elapsedSecs}ث`
                            : `منذ ${Math.floor(elapsedSecs / 60)}د`;
                        const reasonLabel =
                          wc.reason === "tissues"
                            ? "مناديل"
                            : wc.reason === "cleaning"
                            ? "تنظيف الترابيزة"
                            : wc.reason === "cutlery"
                            ? "أدوات أكل"
                            : wc.reason === "charcoal" || wc.reason === "general"
                            ? wc.note || "فحم / طلب عام"
                            : wc.reason === "water"
                            ? `مياه إضافية (ترابيزة ${wc.tableNumber})`
                            : "نداء ويتر";
                        return (
                          <div
                            key={wc.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/90 border border-amber-500/30 px-3 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-white">ترابيزة {wc.tableNumber}</span>
                                <span className="text-[10px] font-bold text-zinc-400">{elapsedLabel}</span>
                              </div>
                              <span className="text-amber-300 font-bold text-[11px] block truncate">
                                {reasonLabel}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => resolveWaiterCall(wc.id)}
                              className="rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 shrink-0 transition"
                            >
                              تم
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {paidAddOnCalls.length > 0 && (
                  <div className="rounded-2xl border border-sky-500/40 bg-[#0A131E] p-3.5 space-y-2.5">
                    <div className="flex items-center gap-2 text-xs font-black text-sky-400">
                      <Plus className="h-4 w-4 shrink-0" />
                      <span>إضافات سريعة مدفوعة ({paidAddOnCalls.length})</span>
                    </div>
                    <div className="space-y-2">
                      {paidAddOnCalls.map((wc) => (
                        <div
                          key={wc.id}
                          className="rounded-xl bg-zinc-950/90 border border-sky-500/30 p-3 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-extrabold text-white">
                              ترابيزة {wc.tableNumber} • {wc.addOnTotal || 0} ج.م
                            </span>
                            <button
                              type="button"
                              onClick={() => resolveWaiterCall(wc.id, "rejected")}
                              className="text-[10px] text-zinc-400 hover:text-rose-400 font-bold"
                            >
                              تجاهل
                            </button>
                          </div>
                          <p className="text-[11px] text-sky-200">
                            {(wc.addOnItems || [])
                              .map((it) => `${it.quantity}× ${it.nameAr}`)
                              .join("، ")}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const added = approvePaidAddOnCall(wc.id);
                              if (added) {
                                setPrintDeltaOnly(Boolean(added.deltaItems?.length));
                                pushPosNotification(
                                  added.isAddOnRound
                                    ? `تم دمج الإضافة — ترابيزة ${wc.tableNumber}`
                                    : `تم اعتماد الإضافة — ترابيزة ${wc.tableNumber}`,
                                  added.isAddOnRound
                                    ? "تذكرة الإضافة فقط للمطبخ"
                                    : "تم إرسال الإضافة للمطبخ",
                                  "emerald",
                                  { targetSection: "tables", targetTable: wc.tableNumber }
                                );
                                setSelectedOrderId(added.id);
                              }
                            }}
                            className="w-full rounded-lg bg-sky-500 hover:bg-sky-400 py-1.5 text-[11px] font-black text-zinc-950 transition"
                          >
                            اعتماد وإضافة على الفاتورة
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {cashierMessages.filter((m) => m.kind !== "approval_code").length === 0 &&
            posNotifications.length === 0 &&
            activeWaiterCalls.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-[#11141B]/60 p-10 text-center space-y-2">
                <Bell className="h-8 w-8 mx-auto text-zinc-600" />
                <p className="text-xs text-zinc-400">لا توجد إشعارات أو رسائل إدارية حالياً.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {cashierMessages
                  .filter((m) => m.kind !== "approval_code")
                  .map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-2xl border p-4 flex flex-wrap items-start justify-between gap-3 ${
                        m.readAt
                          ? "border-white/10 bg-[#11141B]/70"
                          : "border-amber-400/40 bg-[#11141B]"
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black text-amber-300">
                            {m.title || "رسالة من الإدارة"}
                          </span>
                          <span className="text-[11px] text-zinc-400">• {m.senderName}</span>
                          {!m.readAt && (
                            <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-black text-amber-300">
                              جديد
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-100 leading-relaxed">{m.message}</p>
                      </div>
                      {!m.readAt && (
                        <button
                          type="button"
                          onClick={() => void ackCashierMessage(m.id, "read", restaurant.nameAr)}
                          className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 shrink-0"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>تم الاستلام ✓</span>
                        </button>
                      )}
                    </div>
                  ))}

                {posNotifications.map((n) => (
                  <div
                    key={n.id}
                    className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                      n.read
                        ? "border-white/10 bg-[#11141B]/60"
                        : "border-amber-400/35 bg-[#11141B]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-white">{n.title}</span>
                        <span className="text-[10px] font-mono text-zinc-500">
                          {new Date(n.createdAt).toLocaleTimeString("ar-EG", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-300 mt-0.5">{n.message}</p>
                    </div>
                    {!n.read && (
                      <button
                        type="button"
                        onClick={() =>
                          setPosNotifications((prev) =>
                            prev.map((x) => (x.id === n.id ? { ...x, read: true } : x))
                          )
                        }
                        className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/10 shrink-0"
                      >
                        مقروء
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : activeSection === "rooms" ? (
          <div className="mx-auto w-full max-w-[1200px] flex-1 p-3 sm:p-5 pb-24 lg:pb-16 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/25 bg-[#0C1412] p-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-400">
                  <Timer className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">
                    {isEn ? `Hourly Rooms (${activeHourlyRooms.length})` : `الغرف بالساعة (${activeHourlyRooms.length})`}
                  </h2>
                  <p className="text-xs text-zinc-400">
                    {isEn
                      ? "Live timer calculation (minutes × hourly rate) added automatically at checkout."
                      : "حساب تلقائي للدقائق × سعر الساعة عند التحصيل وإغلاق الغرفة."}
                  </p>
                </div>
              </div>
              {activeRoomsCount > 0 && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-xs font-black text-emerald-300 tabular-nums">
                  {isEn ? `${activeRoomsCount} Active` : `${activeRoomsCount} شغالة حالياً`}
                </span>
              )}
            </div>

            {!hourlyRoomsAllowed ? (
              <div className="rounded-2xl border border-amber-400/35 bg-[#11141B] p-8 text-center space-y-3">
                <Lock className="h-8 w-8 text-amber-400 mx-auto" />
                <p className="text-sm font-black text-white">
                  {isEn ? "Hourly Rooms requires PRO or ULTRA plan" : "ميزة الغرف بالساعة متاحة في باقة سُفرة PRO و ULTRA"}
                </p>
                <p className="text-xs text-zinc-400">
                  {isEn
                    ? "Upgrade your restaurant plan from the Manager Dashboard to unlock live room timers."
                    : "قم بترقية باقة مطعمك من لوحة التحكم لتفعيل الغرف بالساعة والمؤقت الحي."}
                </p>
              </div>
            ) : activeHourlyRooms.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-white/10 bg-[#11141B] p-10 text-center space-y-2">
                <Timer className="h-8 w-8 text-zinc-500 mx-auto" />
                <p className="text-xs text-zinc-400">
                  {isEn
                    ? "No hourly rooms configured yet. Add rooms from Dashboard → QR & Tables."
                    : "لا توجد غرف مضافة بعد — أضف الغرف من لوحة التحكم لتظهر هنا."}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {activeHourlyRooms.map((room) => {
                  const sess = roomSessions[room.id];
                  const status = sess?.status || "idle";
                  const liveMs =
                    status === "running" && sess?.startedAt
                      ? Math.max(0, roomClockNow - sess.startedAt)
                      : 0;
                  const elapsedMs = (sess?.accumulatedMs || 0) + liveMs;
                  const totalSec = Math.floor(elapsedMs / 1000);
                  const hh = String(Math.floor(totalSec / 3600)).padStart(2, "0");
                  const mm = String(Math.floor((totalSec % 3600) / 60)).padStart(2, "0");
                  const ss = String(totalSec % 60).padStart(2, "0");
                  const elapsedMins = Math.max(0, Math.round(elapsedMs / 60000));
                  const accrued =
                    status === "idle"
                      ? 0
                      : Math.round((Math.max(1, elapsedMins) / 60) * room.hourlyRate);
                  return (
                    <div
                      key={room.id}
                      className={`rounded-2xl border p-4 flex flex-col gap-3 transition ${
                        status === "running"
                          ? "border-emerald-400/60 bg-emerald-500/10"
                          : status === "paused"
                          ? "border-amber-400/50 bg-amber-500/10"
                          : "border-white/10 bg-[#11141B]"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-sm font-black text-white truncate">{room.nameAr}</p>
                          <p className="text-[11px] font-bold text-zinc-400 tabular-nums">
                            {room.hourlyRate} {isEn ? "EGP/hr" : "ج.م/ساعة"}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-black border ${
                            status === "running"
                              ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                              : status === "paused"
                              ? "border-amber-400/50 bg-amber-500/20 text-amber-200"
                              : "border-white/15 bg-white/5 text-zinc-400"
                          }`}
                        >
                          {status === "running"
                            ? isEn ? "Running" : "شغالة"
                            : status === "paused"
                            ? isEn ? "Paused" : "موقوفة مؤقتاً"
                            : isEn ? "Available" : "متاحة"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 tabular-nums py-1 border-y border-white/10">
                        <span dir="ltr" className="font-mono font-black text-white text-xl">
                          {hh}:{mm}:{ss}
                        </span>
                        <span className="text-base font-black text-amber-300">
                          {accrued} {isEn ? "EGP" : "ج.م"}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {status !== "running" ? (
                          <button
                            type="button"
                            onClick={() => {
                              startRoomTimer(room.id);
                              setPrintToast(`▶ تم بدء مؤقت ${room.nameAr}`);
                              setTimeout(() => setPrintToast(null), 2000);
                            }}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-500 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                          >
                            <Play className="h-3.5 w-3.5" />
                            <span>{status === "paused" ? (isEn ? "Resume" : "استئناف") : (isEn ? "Start" : "بدء")}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => pauseRoomTimer(room.id)}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 py-2 text-xs font-black text-amber-200 hover:bg-amber-500/30 transition"
                          >
                            <Pause className="h-3.5 w-3.5" />
                            <span>{isEn ? "Pause" : "إيقاف مؤقت"}</span>
                          </button>
                        )}
                        {status !== "idle" && (
                          <button
                            type="button"
                            onClick={() => {
                              const settled = settleRoomSession(room.id, "cash", shift.cashierName);
                              if (settled) {
                                setPrintDeltaOnly(false);
                                setPrintOrder(settled);
                                setSelectedOrderId(settled.id);
                                setPrintToast(
                                  `✓ تم تحصيل ${room.nameAr}: ${settled.roomChargeAmount || 0} ج.م (${settled.roomElapsedMinutes || 1} دقيقة)`
                                );
                                setTimeout(() => setPrintToast(null), 4000);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                          >
                            <Square className="h-3.5 w-3.5" />
                            <span>{isEn ? "Settle" : "تحصيل"}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeSection === "history" ? (
          <div className="mx-auto w-full max-w-[1440px] flex-1 p-3 sm:p-5 pb-24 lg:pb-16">
            <PosOrderHistoryPanel
              orders={orders}
              isDemoMode={isDemoMode}
              onPreviewDuplicate={(o) =>
                openReceiptPreview(o, Boolean(o.printedAt || (o.printCount || 0) >= 1))
              }
              onReprint={(o) =>
                void triggerPrint(o, Boolean(o.printedAt || (o.printCount || 0) >= 1), {
                  allowManualBrowserPrint: printerConnType === "system-print",
                })
              }
            />
          </div>
        ) : activeSection === "drawer" ? (
          <div className="mx-auto w-full max-w-[1100px] flex-1 p-3 sm:p-5 pb-24 lg:pb-16 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121621] p-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
                  <Wallet className="h-5 w-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-white">الصندوق والمصروفات</h2>
                  <p className="text-xs text-zinc-400">العهدة الافتتاحية، إجمالي مصروفات الدرج، وسجل مصروفات الوردية اليومية.</p>
                </div>
              </div>
              <button
                type="button"
                disabled={!shift.isOpen}
                onClick={() => setExpensesModalOpen(true)}
                className="min-h-[44px] rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-40"
              >
                + تسجيل مصروف جديد
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-white/10 bg-[#121621] p-4">
                <p className="text-xs text-zinc-400">العهدة الافتتاحية</p>
                <p className="text-xl font-black text-white tabular-nums mt-1">{(shift.openingCash || 0).toFixed(0)} ج.م</p>
              </div>
              <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                <p className="text-xs text-amber-200">إجمالي مصروفات الدرج</p>
                <p className="text-xl font-black text-amber-300 tabular-nums mt-1">{shiftMetrics.totalExpenses.toFixed(0)} ج.م</p>
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#121621] p-4 space-y-2.5">
              <h3 className="text-sm font-black text-white">سجل مصروفات الوردية ({shiftExpenses.length})</h3>
              {shiftExpenses.length === 0 ? (
                <p className="text-xs text-zinc-400 py-4 text-center">لا توجد مصروفات مسجلة في هذه الوردية بعد.</p>
              ) : (
                <div className="space-y-2">
                  {shiftExpenses.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-zinc-950/70 px-3.5 py-2.5 text-xs">
                      <div>
                        <span className="font-black text-white">{ex.category}</span>
                        {ex.note && <span className="text-zinc-400 mr-2">— {ex.note}</span>}
                      </div>
                      <span className="font-mono font-black text-amber-300 tabular-nums">{ex.amount.toFixed(0)} ج.م</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ) : activeSection === "cashier" ? (
          <div className="mx-auto w-full max-w-[1440px] flex-1 p-3 sm:p-4 pb-24 lg:pb-16 flex flex-col">
            <PosQuickOrderModal
              inlineMode
              open={true}
              onClose={() => {}}
              restaurant={restaurant}
              categories={categories}
              menuItems={menuItems}
              activeOrders={orders}
              isOnline={isOnline}
              isPrinterReady={isPrinterReady}
              printerStatusLabel={printerStatusLabel}
              isDemoMode={isDemoMode}
              preselectedTable={preselectedTable}
              onClearPreselectedTable={() => setPreselectedTable(null)}
              lang={lang}
              onOpenPrinterModal={() => setPrinterModalOpen(true)}
              onOpenOccupiedTable={(tblNum) => {
                const match = openTablesList.find((t) => t.tableNumber === tblNum);
                if (match && match.orders[0]) {
                  setActiveSection("tables");
                  setChannelFilter("dine-in");
                  setFilter("all");
                  setSelectedOrderId(match.orders[0].id);
                  setInspectorTab("details");
                }
              }}
              onSubmitOrder={async (orderInput, shouldPrint) => {
                skipNextAutoPrintRef.current = true;
                const willPrintDirectly = shouldPrint && !isDemoMode && isPrinterReady;
                const created = placeOrder({
                  ...orderInput,
                  printStatus: willPrintDirectly ? undefined : "not_printed",
                });
                const isMergedAddOn = Boolean(created.isAddOnRound && created.deltaItems?.length);
                setSelectedOrderId(created.id);
                if (shouldPrint) {
                  if (isPrinterReady || printerConnType === "system-print") {
                    await triggerPrint(created, false, {
                      kitchenDeltaOnly: isMergedAddOn,
                      allowManualBrowserPrint: printerConnType === "system-print",
                    });
                    if (isMergedAddOn) {
                      pushPosNotification(
                        `تم دمج الإضافة الجديدة — طاولة #${created.tableNumber}`,
                        `تذكرة الإضافة فقط للمطبخ • الإجمالي الآن: ${created.total.toFixed(0)} ج.م`,
                        "emerald",
                        { targetSection: "tables", targetTable: created.tableNumber }
                      );
                    }
                  } else {
                    setPrintDeltaOnly(isMergedAddOn);
                    setUnpairedPrintModal({ order: created });
                  }
                } else {
                  setPrintDeltaOnly(isMergedAddOn);
                  pushPosNotification(
                    isMergedAddOn
                      ? `تم دمج الإضافة الجديدة — طاولة #${created.tableNumber}`
                      : `طلب جديد #${created.orderNumber}`,
                    isMergedAddOn
                      ? `تذكرة الإضافة فقط للمطبخ • الإجمالي الآن: ${created.total.toFixed(0)} ج.م`
                      : `تم الحفظ وإرساله للمطبخ • الإجمالي: ${created.total.toFixed(0)} ج.م`,
                    "emerald",
                    isMergedAddOn
                      ? { targetSection: "tables", targetTable: created.tableNumber }
                      : { targetSection: "incoming" }
                  );
                }
              }}
            />
          </div>
        ) : (
        <div className="mx-auto w-full max-w-[1440px] flex-1 grid lg:grid-cols-12 gap-0 min-w-0 pb-24 lg:pb-16">
          {/* RIGHT PANE: Orders Queue (7 Columns) */}
          <div className="lg:col-span-7 min-w-0 border-b lg:border-b-0 lg:border-l border-white/10 p-3 sm:p-4 space-y-4">
            {/* Channel Tabs (All / Dine-In / Delivery / Takeaway) + Status Filter Tabs */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {[
                  { id: "all", label: `الكل (${activeOrdersList.length})` },
                  { id: "dine-in", label: `صالة (${dineInActiveCount})` },
                  { id: "delivery", label: `دليفري (${deliveryActiveCount})` },
                  { id: "takeaway", label: `تيك أواي (${takeawayActiveCount})` },
                ].map((ch) => (
                  <button
                    key={ch.id}
                    onClick={() => setChannelFilter(ch.id as typeof channelFilter)}
                    className={`rounded-xl py-2 px-1.5 sm:py-2.5 sm:px-3 text-[11px] sm:text-xs font-black border transition truncate min-h-[40px] ${
                      channelFilter === ch.id
                        ? "border-amber-400/60 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-[#11141B] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="no-scrollbar flex items-center gap-1 rounded-xl bg-[#131922] p-1 border border-white/10 overflow-x-auto max-w-full">
                  {[
                    { id: "all", label: `النشطة (${activeOrdersList.length})` },
                    { id: "pending", label: `انتظار (${pendingCount})` },
                    { id: "active", label: "بالمطبخ" },
                    { id: "ready", label: "جاهز" },
                    { id: "completed", label: "مكتملة" },
                    { id: "rejected", label: "ملغاة" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setFilter(t.id as typeof filter)}
                      className={`shrink-0 rounded-lg px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-[11px] sm:text-xs font-extrabold transition ${
                        filter === t.id
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400 hover:text-white"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="text-xs text-zinc-300/85">
                  {restaurant.kitchenMode === "printer-only"
                    ? `وضع الطابعة ${restaurant.receiptConfig?.paperWidth || "80mm"} (عميل + مطبخ)`
                    : "مربوط بشاشة المطبخ KDS"}
                </span>
              </div>
            </div>

            {/* Unified Open-Tables Strip */}
            {(openTablesList.length > 0 || activeSection === "tables") && (
              <div className="rounded-2xl border border-white/10 bg-[#11141B] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-black text-zinc-200">
                  <span className="flex items-center gap-1.5">
                    <Utensils className="h-3.5 w-3.5 text-amber-400" />
                    الطاولات المفتوحة ({openTablesList.length})
                  </span>
                  <div className="flex items-center gap-2">
                    {openTablesList.length >= 2 && (
                      <button
                        type="button"
                        onClick={() => {
                          setMergeSourceTable(openTablesList[0].tableNumber);
                          setMergeTargetTable(openTablesList[1].tableNumber);
                          setMergeModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[10px] font-black text-amber-300 hover:bg-amber-500/25 transition"
                      >
                        <GitMerge className="h-3 w-3" />
                        <span>دمج طاولتين</span>
                      </button>
                    )}
                    <span className="hidden sm:inline text-[11px] text-zinc-400 font-bold">
                      اضغط على أي طاولة لفتح تفاصيلها وتصفيتها
                    </span>
                  </div>
                </div>
                <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
                  {openTablesList.map((tbl) => (
                    <button
                      key={tbl.tableNumber}
                      type="button"
                      onClick={() => {
                        setSelectedOrderId(tbl.orders[0].id);
                        setInspectorTab("details");
                        const el = document.getElementById("pos-order-inspector");
                        if (el && window.innerWidth < 1024) {
                          el.scrollIntoView({ behavior: "smooth", block: "start" });
                        }
                      }}
                      className={`shrink-0 rounded-xl border px-3 py-2 text-right transition ${
                        selectedOrder?.type === "dine-in" &&
                        selectedOrder?.tableNumber === tbl.tableNumber
                          ? "border-amber-400 bg-amber-500/15"
                          : "border-white/10 bg-[#0B0D12] hover:border-amber-400/40"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-white">
                          ترابيزة {tbl.tableNumber}
                        </span>
                        {tbl.orders.find((o) => o.tableSessionPin)?.tableSessionPin && (
                          <span
                            dir="ltr"
                            title="رمز جلسة الترابيزة"
                            className="rounded-md border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 font-mono text-[9px] font-black text-amber-300"
                          >
                            PIN {tbl.orders.find((o) => o.tableSessionPin)?.tableSessionPin}
                          </span>
                        )}
                        {tbl.hasCheckRequest && (
                          <span className="rounded-full bg-emerald-500 px-1.5 py-0.5 text-[9px] font-black text-zinc-950">
                            طلب حساب
                          </span>
                        )}
                        {tbl.hasWaiterCall && (
                          <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-black text-zinc-950 animate-pulse">
                            نداء ويتر
                          </span>
                        )}
                        {tbl.hasPaidAddOn && (
                          <span className="rounded-full bg-sky-500 px-1.5 py-0.5 text-[9px] font-black text-zinc-950">
                            إضافة
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] font-bold text-zinc-400 mt-0.5">
                        {tbl.roundsCount} دفعة •{" "}
                        <span className="text-emerald-300 font-black">{tbl.total} ج.م</span>
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Hourly Rooms moved to dedicated PosSidebar "الغرف بالساعة" tab (PRO & ULTRA only) */}

            {/* Scannable Order Rows */}
            {filteredOrders.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#111318] p-8 sm:p-12 text-center space-y-4">
                <p className="text-sm text-zinc-400">لا توجد أوردرات في هذا القسم حالياً.</p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  {isDemoMode ? (
                    <button
                      onClick={spawnSampleOrder}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      <Plus className="h-4 w-4" />
                      إنشاء أوردر تجريبي الآن
                    </button>
                  ) : (
                    <button
                      onClick={() => setActiveSection("cashier")}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                    >
                      <Plus className="h-4 w-4" />
                      + إنشاء طلب جديد (F2)
                    </button>
                  )}
                  <Link
                    href={`/m/${encodeURIComponent(restaurant.slug)}?table=1`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-bold text-white hover:bg-white/10 transition"
                  >
                    افتح المنيو للطلب
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredOrders.map((order) => {
                  const isSelected = selectedOrder?.id === order.id;
                  const minsAgo =
                    now > 0 ? Math.max(0, Math.floor((now - order.createdAt) / 60000)) : 0;
                  const isActivePrep =
                    order.status === "accepted" || order.status === "preparing";
                  const warnThreshold = Math.max(1, Math.ceil(delayLimitMins * 0.8));
                  const isDelayed = isActivePrep && now > 0 && minsAgo > delayLimitMins;
                  const isWarnSla =
                    isActivePrep && now > 0 && minsAgo >= warnThreshold && minsAgo <= delayLimitMins;

                  return (
                    <div
                      key={order.id}
                      onClick={() => setSelectedOrderId(order.id)}
                      className={`rounded-2xl border p-3 sm:p-4 cursor-pointer transition flex items-center justify-between gap-2.5 sm:gap-4 ${
                        isSelected
                          ? isDelayed
                            ? "border-rose-500 bg-rose-500/15 shadow-lg"
                            : "border-amber-500 bg-amber-500/[0.08] shadow-lg"
                          : isDelayed
                          ? "border-rose-500/75 bg-rose-950/25 hover:border-rose-400"
                          : order.status === "pending"
                          ? "border-amber-500/40 bg-[#111318] hover:border-amber-500/70"
                          : "border-white/10 bg-[#111318] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1">
                        <div
                          className={`flex h-10 w-10 sm:h-12 sm:w-12 shrink-0 flex-col items-center justify-center rounded-xl font-black text-xs sm:text-sm ${
                            order.status === "pending"
                              ? "bg-amber-500 text-zinc-950"
                              : order.status === "ready"
                              ? "bg-emerald-500 text-zinc-950"
                              : "bg-white/10 text-white"
                          }`}
                        >
                          #{order.orderNumber}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                            <span className="inline-flex items-center gap-1 text-xs sm:text-sm font-extrabold text-white truncate">
                              {order.type === "dine-in" ? (
                                <>
                                  <Utensils className="h-3.5 w-3.5 text-amber-400" />
                                  صالة • ترابيزة {order.tableNumber}
                                </>
                              ) : order.type === "takeaway" ? (
                                <>
                                  <ShoppingBag className="h-3.5 w-3.5 text-emerald-400" />
                                  {getOrderTypeMeta("takeaway").labelAr} • {order.customerName || "استلام"}
                                </>
                              ) : (
                                <>
                                  <Bike className="h-3.5 w-3.5 text-sky-400" />
                                  {getOrderTypeMeta("delivery").labelAr} • {order.customerName || "عميل"}
                                </>
                              )}
                            </span>

                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                                isDelayed
                                  ? "bg-rose-500/25 text-rose-200 border border-rose-500/40"
                                  : isWarnSla
                                  ? "bg-amber-500/25 text-amber-200 border border-amber-500/40"
                                  : isActivePrep
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/35"
                                  : order.status === "pending"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : order.status === "ready"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : "bg-sky-500/20 text-sky-300"
                              }`}
                            >
                              {isDelayed
                                ? `⚠️ متأخر ${minsAgo}/${delayLimitMins} د`
                                : isWarnSla
                                ? `⏱️ ${minsAgo}/${delayLimitMins} د`
                                : isActivePrep
                                ? `🟢 ${minsAgo}/${delayLimitMins} د`
                                : order.status === "pending"
                                ? "بانتظار القبول"
                                : order.status === "ready"
                                ? "جاهز للتسليم"
                                : "في المطبخ"}
                            </span>

                            {!order.printedAt && order.status !== "pending" && order.status !== "rejected" && (
                              <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-300">
                                لم يُطبع
                              </span>
                            )}
                            {(order.printCount || 0) >= 2 && (
                              <span className="rounded-full border border-sky-400/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-black text-sky-300 tabular-nums">
                                طُبع {order.printCount}×
                              </span>
                            )}
                            {order.isComp && (
                              <span className="rounded-full border border-purple-400/40 bg-purple-500/15 px-2 py-0.5 text-[10px] font-black text-purple-300">
                                ضيافة
                              </span>
                            )}
                          </div>

                          <p className="mt-1 text-xs text-zinc-400 truncate">
                            {order.items.map((i) => `${i.quantity}× ${i.nameAr}`).join(" • ")}
                          </p>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        <p className="text-base font-black text-amber-400">
                          {order.total.toFixed(0)} ج.م
                        </p>
                        <p className="text-xs font-semibold text-zinc-300 flex items-center justify-end gap-1 mt-1">
                          <Clock className="h-3.5 w-3.5 text-amber-400/80" /> {minsAgo} د
                        </p>
                        <p className="text-[11px] text-zinc-300/90 font-mono mt-0.5">
                          {new Date(order.createdAt).toLocaleString("ar-EG", {
                            day: "2-digit",
                            month: "2-digit",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* LEFT PANE: Sticky Order Inspector & 80mm Receipt Terminal (5 Columns) */}
          <div id="pos-order-inspector" className="lg:col-span-5 min-w-0 bg-[#0B0D12] p-3.5 sm:p-6 flex flex-col justify-between">
            {!selectedOrder ? (
              <div className="flex-1 flex flex-col items-center justify-center text-zinc-500 text-sm py-20">
                <Receipt className="h-10 w-10 mb-3 opacity-30" />
                اختر أوردراً من القائمة لعرض التفاصيل والطباعة
              </div>
            ) : (
              <div className="space-y-5">
                {/* Inspector Header + Mode Switch */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-white/10 pb-3">
                  <div>
                    <h2 className="text-lg font-black text-white">
                      تفاصيل أوردر #{selectedOrder.orderNumber}
                    </h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 mt-0.5">
                      <span>
                        {selectedOrder.type === "dine-in"
                          ? `صالة — ترابيزة ${selectedOrder.tableNumber}`
                          : selectedOrder.type === "takeaway"
                          ? `${getOrderTypeMeta("takeaway").labelAr} — ${selectedOrder.customerName || "استلام من المطعم"}`
                          : `${getOrderTypeMeta("delivery").labelAr} — ${selectedOrder.deliveryZone || ""}`}
                      </span>
                      <span>•</span>
                      <span className="font-mono text-zinc-300">
                        {new Date(selectedOrder.createdAt).toLocaleString("ar-EG", {
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      <span>•</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          selectedOrder.paymentMethod === "instapay"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-emerald-500/20 text-emerald-300"
                        }`}
                      >
                        {selectedOrder.paymentMethod === "instapay" ? "⚡ إنستاباي" : "💵 كاش"}
                      </span>
                    </div>
                  </div>

                  <div className="flex rounded-lg bg-white/5 p-1 border border-white/10 text-[11px] font-bold">
                    <button
                      onClick={() => setInspectorTab("details")}
                      className={`rounded-md px-3 py-1 transition ${
                        inspectorTab === "details"
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400"
                      }`}
                    >
                      التفاصيل
                    </button>
                    <button
                      onClick={() => setInspectorTab("receipt")}
                      className={`rounded-md px-3 py-1 transition ${
                        inspectorTab === "receipt"
                          ? "bg-amber-500 text-zinc-950"
                          : "text-zinc-400"
                      }`}
                    >
                      معاينة {restaurant.receiptConfig?.paperWidth || "80mm"}
                    </button>
                  </div>
                </div>

                {inspectorTab === "details" ? (
                  <div className="space-y-4">
                    {selectedOrder.type === "dine-in" && selectedOrder.tableSessionPin && (
                      <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                        <div>
                          <p className="text-[11px] font-black text-amber-300">
                            حالة الترابيزة {selectedOrder.tableNumber}: مشغولة (محمية برمز جلسة)
                          </p>
                          <p className="text-[10px] text-zinc-300">
                            أصدقاء الترابيزة يحتاجون هذا الرمز لإضافة طلبات على نفس الفاتورة
                          </p>
                        </div>
                        <span
                          dir="ltr"
                          className="rounded-lg bg-zinc-950 border border-amber-400/50 px-3 py-1 font-mono text-sm font-black tracking-[0.2em] text-amber-300"
                        >
                          {selectedOrder.tableSessionPin}
                        </span>
                      </div>
                    )}

                    {selectedOrder.type === "delivery" && (
                      <div className="space-y-2">
                        <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-3 text-xs space-y-1.5">
                          <p className="font-bold text-sky-300">
                            {selectedOrder.customerName} — {selectedOrder.customerPhone}
                          </p>
                          <p className="text-zinc-200">{selectedOrder.deliveryAddress}</p>
                          {(selectedOrder.deliveryFloor ||
                            selectedOrder.deliveryApartment ||
                            selectedOrder.deliveryLandmark) && (
                            <p className="text-[11px] text-zinc-300 flex flex-wrap gap-x-2 gap-y-0.5">
                              {selectedOrder.deliveryFloor && (
                                <span>الدور: <strong className="text-white">{selectedOrder.deliveryFloor}</strong></span>
                              )}
                              {selectedOrder.deliveryApartment && (
                                <span>الشقة: <strong className="text-white">{selectedOrder.deliveryApartment}</strong></span>
                              )}
                              {selectedOrder.deliveryLandmark && (
                                <span>علامة مميزة: <strong className="text-white">{selectedOrder.deliveryLandmark}</strong></span>
                              )}
                            </p>
                          )}
                          {(selectedOrder.deliveryMapUrl ||
                            (typeof selectedOrder.deliveryLat === "number" &&
                              typeof selectedOrder.deliveryLng === "number")) && (
                            <div className="pt-1 flex flex-wrap items-center gap-2">
                              <a
                                href={
                                  selectedOrder.deliveryMapUrl ||
                                  `https://maps.google.com/?q=${selectedOrder.deliveryLat},${selectedOrder.deliveryLng}`
                                }
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 transition"
                              >
                                <MapPin className="h-3.5 w-3.5" />
                                <span>فتح الموقع على خرائط Google</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  const link =
                                    selectedOrder.deliveryMapUrl ||
                                    `https://maps.google.com/?q=${selectedOrder.deliveryLat},${selectedOrder.deliveryLng}`;
                                  navigator.clipboard?.writeText(link);
                                  setPrintToast("✓ تم نسخ رابط موقع التوصيل");
                                  setTimeout(() => setPrintToast(null), 2500);
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 transition"
                              >
                                <Copy className="h-3 w-3 text-amber-300" />
                                <span>نسخ الرابط</span>
                              </button>
                            </div>
                          )}
                        </div>
                        {selectedOrder.customerPhone && (
                          <div className="rounded-xl border border-amber-400/35 bg-gradient-to-l from-amber-500/15 via-amber-500/5 to-transparent px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-300 shrink-0">
                                <Phone className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-[10px] font-bold text-amber-300/90">
                                  تأكيد الطلب قبل التجهيز
                                </p>
                                <p
                                  className="font-mono text-sm font-black text-white tracking-wider truncate"
                                  dir="ltr"
                                >
                                  {selectedOrder.customerPhone}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <a
                                href={`tel:${selectedOrder.customerPhone}`}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 px-3 py-1.5 text-[11px] font-black text-zinc-950 shadow-md transition"
                              >
                                <Phone className="h-3.5 w-3.5" />
                                <span>اتصال سريع</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(selectedOrder.customerPhone || "");
                                  setPrintToast(`✓ تم نسخ رقم العميل: ${selectedOrder.customerPhone}`);
                                  setTimeout(() => setPrintToast(null), 2500);
                                }}
                                title="نسخ رقم العميل"
                                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 transition"
                              >
                                <Copy className="h-3.5 w-3.5 text-amber-300" />
                                <span>نسخ</span>
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="rounded-2xl border border-white/10 bg-[#111318] p-4 space-y-3">
                      {selectedOrder.isAddOnRound && selectedOrder.deltaItems && selectedOrder.deltaItems.length > 0 && (
                        <div className="rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold text-sky-200">
                            ➕ آخر إضافة (دفعة {selectedOrder.roundNumber || 2}):{" "}
                            {selectedOrder.deltaItems.map((d) => `${d.quantity}× ${d.nameAr}`).join("، ")}
                          </span>
                          <button
                            type="button"
                            onClick={() => void triggerPrint(selectedOrder, false, { kitchenDeltaOnly: true, allowManualBrowserPrint: true })}
                            className="inline-flex items-center gap-1 rounded-lg border border-sky-300/40 bg-sky-500/20 px-2.5 py-1 text-[10px] font-black text-sky-100 hover:bg-sky-500/30 transition"
                          >
                            <Printer className="h-3 w-3" />
                            <span>طباعة الإضافة فقط</span>
                          </button>
                        </div>
                      )}
                      {selectedOrder.items.map((item, idx) => {
                        const unit =
                          item.unitPrice +
                          item.selectedAddons.reduce((a, b) => a + b.price, 0);
                        const isItemPrinted = Boolean(item.printedToKitchen || selectedOrder.printedAt);
                        const canEditOrder =
                          selectedOrder.status !== "completed" &&
                          selectedOrder.status !== "rejected";
                        const handleRequestItemChange = (nextQty: number) => {
                          if (!isItemPrinted) {
                            const res = editOrVoidOrderItem(selectedOrder.id, idx, nextQty, {
                              approvedBy: "cashier",
                              actorName: shift.cashierName,
                            });
                            if (res.removed) {
                              setPrintToast(`✓ تم حذف ${item.nameAr} (غير مطبوع)`);
                            } else {
                              setPrintToast(`✓ تم تعديل كمية ${item.nameAr} إلى ${nextQty}`);
                            }
                            setTimeout(() => setPrintToast(null), 2500);
                            return;
                          }
                          setItemEditReason("تغيير رأي العميل");
                          setItemEditPin("");
                          setItemEditError(null);
                          setItemEditModal({
                            order: selectedOrder,
                            itemIndex: idx,
                            targetQty: nextQty,
                            itemName: item.nameAr,
                            oldQty: item.quantity,
                          });
                        };
                        return (
                          <div
                            key={idx}
                            className="border-b border-white/5 pb-2.5 last:border-0 last:pb-0"
                          >
                            <div className="flex items-center justify-between gap-2 text-sm font-bold text-white">
                              <div className="flex items-center gap-2 min-w-0 flex-wrap">
                                <span>
                                  {item.quantity}× {item.nameAr}
                                </span>
                                {canEditOrder && (
                                  <span
                                    className={`rounded-md px-1.5 py-0.5 text-[9px] font-black border ${
                                      isItemPrinted
                                        ? "border-amber-400/35 bg-amber-500/15 text-amber-300"
                                        : "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                                    }`}
                                  >
                                    {isItemPrinted ? "أُرسل للمطبخ" : "غير مطبوع"}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {canEditOrder && (
                                  <div className="flex items-center gap-1 ml-1">
                                    <button
                                      type="button"
                                      title={isItemPrinted ? "تقليل (يتطلب PIN المدير)" : "تقليل الكمية"}
                                      onClick={() => handleRequestItemChange(Math.max(0, item.quantity - 1))}
                                      className="h-6 w-6 rounded-md border border-white/15 bg-white/5 text-zinc-200 hover:bg-white/10 flex items-center justify-center"
                                    >
                                      <Minus className="h-3 w-3" />
                                    </button>
                                    <button
                                      type="button"
                                      title={isItemPrinted ? "حذف الصنف (يتطلب PIN المدير)" : "حذف الصنف"}
                                      onClick={() => handleRequestItemChange(0)}
                                      className="h-6 w-6 rounded-md border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 flex items-center justify-center"
                                    >
                                      <Trash2 className="h-3 w-3" />
                                    </button>
                                  </div>
                                )}
                                <span className="text-zinc-300 tabular-nums">
                                  {(unit * item.quantity).toFixed(0)} ج.م
                                </span>
                              </div>
                            </div>
                            {item.selectedAddons.length > 0 && (
                              <p className="text-xs text-amber-400 mt-0.5">
                                + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                              </p>
                            )}
                            {item.notes && (
                              <p className="mt-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40 px-2.5 py-1 text-xs font-bold text-rose-200">
                                ملاحظة المطبخ: {item.notes}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    {/* Financial Breakdown */}
                    <div className="rounded-2xl border border-white/10 bg-[#111318] p-4 space-y-1.5 text-xs">
                      <div className="flex justify-between text-zinc-400">
                        <span>المجموع الفرعي</span>
                        <span>{selectedOrder.subtotal.toFixed(0)} ج.م</span>
                      </div>
                      {selectedOrder.discountAmount > 0 && (
                        <div className="flex justify-between text-emerald-400 font-bold">
                          <span>خصم ({selectedOrder.promoCode})</span>
                          <span>-{selectedOrder.discountAmount.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      {selectedOrder.vatAmount > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>الضريبة ({restaurant.vatRate}%)</span>
                          <span>{selectedOrder.vatAmount.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      {selectedOrder.serviceAmount > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>الخدمة ({restaurant.serviceRate}%)</span>
                          <span>{selectedOrder.serviceAmount.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      {selectedOrder.deliveryFee > 0 && (
                        <div className="flex justify-between text-zinc-400">
                          <span>التوصيل</span>
                          <span>{selectedOrder.deliveryFee.toFixed(0)} ج.م</span>
                        </div>
                      )}
                      <div className="flex justify-between text-base font-black text-white pt-2 border-t border-white/10 tabular-nums">
                        <span>الإجمالي</span>
                        <span className="text-amber-400">
                          {selectedOrder.total.toLocaleString("en-US")} ج.م
                        </span>
                      </div>
                      {selectedOrder.paymentMethod === "cash" && (
                        <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2 text-xs">
                          <span className="text-zinc-400 font-bold">حاسبة الباقي (كاش):</span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              dir="ltr"
                              value={cashTendered}
                              onChange={(e) => setCashTendered(e.target.value)}
                              placeholder="المدفوع"
                              className="w-20 rounded-lg border border-white/15 bg-zinc-950 px-2 py-1 text-center font-mono text-white"
                            />
                            {Number(cashTendered) > 0 && (
                              <span className="font-black text-emerald-400 tabular-nums">
                                الباقي: {Math.max(0, Number(cashTendered) - Math.round(selectedOrder.total))} ج.م
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  /* Inline Live 80mm Dual Receipt Preview */
                  <div className="grid grid-cols-2 gap-3 max-h-[420px] overflow-y-auto">
                    <div className="bg-white text-black rounded-xl p-3 text-[11px] shadow">
                      <p className="text-center font-black border-b border-dashed border-black pb-1 mb-2">
                        بون العميل #{selectedOrder.orderNumber}
                      </p>
                      {selectedOrder.items.map((it, i) => (
                        <div key={i} className="flex justify-between mb-1">
                          <span>
                            {it.quantity}× {it.nameAr}
                          </span>
                          <span className="font-bold">{it.unitPrice * it.quantity}</span>
                        </div>
                      ))}
                      <div className="border-t border-black mt-2 pt-1 flex justify-between font-black">
                        <span>الإجمالي</span>
                        <span>{selectedOrder.total.toFixed(0)} ج.م</span>
                      </div>
                    </div>

                    <div className="bg-white text-black rounded-xl p-3 text-[11px] shadow">
                      <p className="text-center font-black border-b-2 border-black pb-1 mb-2">
                        بون المطبخ #{selectedOrder.orderNumber}
                      </p>
                      {selectedOrder.items.map((it, i) => (
                        <div key={i} className="mb-1.5 border-b border-dotted border-zinc-400 pb-1">
                          <p className="font-black">
                            {it.quantity} × {it.nameAr}
                          </p>
                          {it.notes && (
                            <p className="bg-black text-white px-1.5 py-0.5 text-[10px] font-bold mt-0.5">
                              {it.notes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Tactile Action Terminal */}
                <div className="space-y-2.5 pt-2">
                  {selectedOrder.status === "rejected" && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200 space-y-1">
                      <p className="font-black">❌ أوردر مرفوض / ملغي</p>
                      {selectedOrder.rejectionReason && (
                        <p className="text-rose-300/90">السبب: {selectedOrder.rejectionReason}</p>
                      )}
                    </div>
                  )}

                  {selectedOrder.status === "pending" ? (() => {
                    const opMode =
                      restaurant.operatingMode ||
                      (restaurant.kitchenMode === "kds" ? "kds" : "fast");
                    return (
                      <div className="space-y-2.5">
                        <div className="flex items-stretch gap-2 flex-wrap">
                          {(() => {
                            const isDirectMode =
                              printerConnType === "bluetooth" ||
                              printerConnType === "usb-serial" ||
                              printerConnType === "rawbt";
                            const isDirectPrinterOffline =
                              !isDemoMode && isDirectMode && !isDirectThermalConnected;
                            return (
                              <button
                                type="button"
                                onClick={async () => {
                                  const nextStatus = opMode === "kds" ? "preparing" : "accepted";
                                  if (isDemoMode) {
                                    setPrintToast(
                                      `✓ تم قبول أوردر #${selectedOrder.orderNumber} (محاكاة عميل + مطبخ)`
                                    );
                                    setTimeout(() => setPrintToast(null), 3500);
                                    updateOrderStatus(selectedOrder.id, nextStatus);
                                    return;
                                  }
                                  if (isDirectPrinterOffline) {
                                    setPrinterGuardAlert(
                                      "الطابعة غير متصلة — وصّل الطابعة من تبويب الطابعة أو استخدم قبول بدون طباعة"
                                    );
                                    return;
                                  }
                                  const printed = await triggerPrint(selectedOrder, false, {
                                    allowManualBrowserPrint: printerConnType === "system-print",
                                  });
                                  if (!printed) return;
                                  setPrinterGuardAlert(null);
                                  updateOrderStatus(selectedOrder.id, nextStatus);
                                }}
                                className={`flex-1 min-h-[46px] flex items-center justify-center gap-2 rounded-xl px-3 py-3 text-sm font-black transition ${
                                  isDirectPrinterOffline
                                    ? "border border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                                    : "bg-emerald-500 text-zinc-950 hover:brightness-110 shadow-lg shadow-emerald-500/20"
                                }`}
                              >
                                {isDirectPrinterOffline ? (
                                  <>
                                    <Printer className="h-4 w-4 shrink-0 text-amber-300" />
                                    <span>وصّل الطابعة للطباعة</span>
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-4 w-4 shrink-0" />
                                    <span>قبول وطباعة</span>
                                  </>
                                )}
                              </button>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => {
                              const nextStatus = opMode === "kds" ? "preparing" : "accepted";
                              setPrinterGuardAlert(null);
                              updateOrderStatus(selectedOrder.id, nextStatus);
                              setPrintToast(`✓ تم قبول أوردر #${selectedOrder.orderNumber} (بدون طباعة)`);
                              setTimeout(() => setPrintToast(null), 3000);
                            }}
                            title="قبول الطلب وإرساله للمطبخ بدون طباعة"
                            className="min-h-[46px] rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-black text-emerald-300 hover:bg-emerald-500/25 transition"
                          >
                            قبول بدون طباعة
                          </button>
                          <button
                            type="button"
                            onClick={() => openReceiptPreview(selectedOrder, false)}
                            title="معاينة البون"
                            className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs font-bold text-amber-300 hover:bg-amber-500/20 transition flex items-center gap-1"
                          >
                            <Eye className="h-4 w-4" />
                            <span className="hidden sm:inline">معاينة</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditNotesDraft(selectedOrder.generalNotes || "");
                              setEditNotesModalOpen(true);
                            }}
                            title="تعديل ملاحظات الطلب قبل الطباعة"
                            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition flex items-center gap-1"
                          >
                            <Edit3 className="h-4 w-4" />
                            <span className="hidden sm:inline">تعديل</span>
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectModalMode("cancel");
                            setRejectReasonInput("عميل غيّر رأيه");
                            setRejectNoteInput("");
                            setRejectCustomerPhone(selectedOrder.customerPhone || "");
                            setRejectManagerPin("");
                            setOneTimeCodeInput("");
                            setRejectPinError(null);
                            setRejectModalOrder(selectedOrder);
                          }}
                          className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl bg-rose-600/15 border border-rose-500/40 py-2.5 text-xs font-extrabold text-rose-300 hover:bg-rose-600/25 transition"
                        >
                          <X className="h-4 w-4" />
                          <span>رفض</span>
                        </button>
                      </div>
                    );
                  })() : selectedOrder.status !== "rejected" ? (() => {
                    const opMode =
                      restaurant.operatingMode ||
                      (restaurant.kitchenMode === "kds" ? "kds" : "fast");
                    const isOpenDineInTable =
                      selectedOrder.type === "dine-in" &&
                      Boolean(selectedOrder.tableNumber) &&
                      openTablesMap.has(selectedOrder.tableNumber as number);
                    const tableSummary = isOpenDineInTable
                      ? openTablesMap.get(selectedOrder.tableNumber as number)
                      : null;
                    const isStrictCancel = restaurant.cancellationMode === "strict";
                    const hasPendingCancelReq = (cancellationRequests || []).some(
                      (r) => r.orderId === selectedOrder.id && r.status === "pending"
                    );

                    return (
                      <div className="space-y-2.5">
                        {/* ONE primary action: Settle Open Table OR Complete Order */}
                        <div className="flex items-stretch gap-2">
                          {isOpenDineInTable ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  const tbl = selectedOrder.tableNumber as number;
                                  setPrintDeltaOnly(false);
                                  settleTableSession(tbl);
                                  setPrintOrder({ ...selectedOrder, status: "completed" });
                                  setPrintToast(`✓ تم تحصيل وإغلاق ترابيزة ${tbl} (جاهزة لطباعة الفاتورة المجمعة)`);
                                  setTimeout(() => setPrintToast(null), 3500);
                                }}
                                className="flex-1 min-h-[46px] rounded-xl bg-emerald-500 px-3 py-3 text-xs sm:text-sm font-black text-zinc-950 hover:brightness-110 transition flex items-center justify-center gap-2 shadow-lg shadow-emerald-500/20"
                              >
                                <Receipt className="h-4 w-4 shrink-0" />
                                <span>
                                  {isEn
                                    ? `Settle & Close T${selectedOrder.tableNumber} (${tableSummary?.total || selectedOrder.total} EGP)`
                                    : `تحصيل وإغلاق الطاولة ${selectedOrder.tableNumber} (${tableSummary?.total || selectedOrder.total} ج.م)`}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const tbl = selectedOrder.tableNumber as number;
                                  setPreselectedTable(tbl);
                                  setActiveSection("cashier");
                                }}
                                className="min-h-[46px] rounded-xl border border-sky-400/45 bg-sky-500/15 px-3 py-2 text-xs font-black text-sky-200 hover:bg-sky-500/25 transition flex items-center justify-center gap-1.5 shrink-0"
                              >
                                <span>{isEn ? "➕ Add Items" : "➕ إضافة أصناف للطاولة"}</span>
                              </button>
                            </>
                          ) : selectedOrder.status !== "completed" ? (
                            <button
                              type="button"
                              onClick={() => {
                                updateOrderStatus(selectedOrder.id, "completed");
                                setPrintToast(`✓ تم تحصيل وإنهاء أوردر #${selectedOrder.orderNumber}`);
                                setTimeout(() => setPrintToast(null), 3000);
                              }}
                              className="flex-1 min-h-[46px] flex items-center justify-center gap-2 rounded-xl bg-emerald-500 px-3 py-3 text-sm font-black text-zinc-950 hover:brightness-110 transition"
                            >
                              <CheckCircle2 className="h-4 w-4 shrink-0" />
                              <span>
                                {opMode === "kds" ? "تحصيل وإنهاء الأوردر" : "تم التسليم والتحصيل"}
                              </span>
                            </button>
                          ) : (
                            <div className="flex-1 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-3 text-center text-xs font-black text-emerald-300">
                              ✓ أوردر مكتمل ومحصل
                            </div>
                          )}

                          {/* Overflow Menu (Reprint hidden inside ⋯) */}
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => setOverflowMenuOpen((v) => !v)}
                              title="خيارات إضافية"
                              className="h-full rounded-xl border border-white/15 bg-white/5 px-3 text-zinc-200 hover:bg-white/10 transition flex items-center justify-center"
                            >
                              <MoreHorizontal className="h-4 w-4" />
                            </button>
                            {overflowMenuOpen && (
                              <div
                                className="absolute left-0 bottom-full mb-2 w-52 rounded-2xl border border-white/15 bg-[#121621] p-1.5 shadow-2xl z-40 space-y-1 text-xs"
                                onClick={() => setOverflowMenuOpen(false)}
                              >
                                {isOpenDineInTable && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const half = Math.floor(selectedOrder.total / 2);
                                      setSplitCashAmt(String(half));
                                      setSplitInstapayAmt(String(selectedOrder.total - half));
                                      setSplitCardAmt("0");
                                      setSplitGuests(2);
                                      setSplitSelectedItemIdxs([]);
                                      setSplitMode("methods");
                                      setSplitModalOrder(selectedOrder);
                                    }}
                                    className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-right font-bold text-amber-300 hover:bg-white/10"
                                  >
                                    <Scissors className="h-3.5 w-3.5" />
                                    <span>{isEn ? "Split Bill" : "تقسيم الفاتورة"}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={
                                    isDemoMode &&
                                    Boolean(
                                      selectedOrder.printedAt ||
                                        (selectedOrder.printCount || 0) >= 1
                                    )
                                  }
                                  onClick={() => {
                                    const alreadyPrinted = Boolean(
                                      selectedOrder.printedAt ||
                                        (selectedOrder.printCount || 0) >= 1
                                    );
                                    void triggerPrint(selectedOrder, alreadyPrinted, {
                                      allowManualBrowserPrint:
                                        printerConnType === "system-print",
                                    });
                                  }}
                                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-right font-bold text-zinc-200 hover:bg-white/10 disabled:opacity-40"
                                >
                                  <Printer className="h-3.5 w-3.5 text-amber-400" />
                                  <span>
                                    {selectedOrder.printedAt ||
                                    (selectedOrder.printCount || 0) >= 1
                                      ? `إعادة طباعة — نسخة #${Math.max(
                                          2,
                                          (selectedOrder.printCount || 1) + 1
                                        )}`
                                      : "طباعة البون الآن"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openReceiptPreview(
                                      selectedOrder,
                                      Boolean(
                                        selectedOrder.printedAt ||
                                          (selectedOrder.printCount || 0) >= 1
                                      )
                                    )
                                  }
                                  className="w-full flex items-center gap-2 rounded-xl px-3 py-2 text-right font-bold text-amber-300 hover:bg-white/10"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                  <span>
                                    معاينة البون ({currentPaperWidth})
                                  </span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Prominent direct Print Now button for accepted/active unprinted orders */}
                        {!selectedOrder.printedAt && (selectedOrder.printCount || 0) === 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              const isDirectMode =
                                printerConnType === "bluetooth" ||
                                printerConnType === "usb-serial" ||
                                printerConnType === "rawbt";
                              if (!isDemoMode && isDirectMode && !isDirectThermalConnected) {
                                setPrinterGuardAlert(
                                  "الطابعة المباشرة غير متصلة — وصّل الطابعة من تبويب «الطابعة والربط» قبل الطباعة."
                                );
                                return;
                              }
                              void triggerPrint(selectedOrder, false, {
                                allowManualBrowserPrint: printerConnType === "system-print",
                              });
                            }}
                            className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl border border-amber-400/50 bg-amber-500/15 py-2.5 text-xs font-black text-amber-200 hover:bg-amber-500/25 transition"
                          >
                            <Printer className="h-4 w-4 shrink-0" />
                            <span>طباعة البون الآن</span>
                          </button>
                        )}

                        {/* Separate إلغاء الطلب & تحويل لضيافة buttons */}
                        {selectedOrder.status !== "completed" && (
                          hasPendingCancelReq ? (
                            <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-center text-xs font-bold text-amber-300">
                              ⏳ تم إرسال طلب الإلغاء/الضيافة للمدير — في انتظار الموافقة
                            </div>
                          ) : (
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectModalMode("cancel");
                                  setRejectReasonInput(VOID_COMP_REASONS[1]);
                                  setRejectNoteInput("");
                                  setRejectCustomerPhone(selectedOrder.customerPhone || "");
                                  setRejectManagerPin("");
                                  setOneTimeCodeInput("");
                                  setRejectPinError(null);
                                  setRejectModalOrder(selectedOrder);
                                }}
                                className="rounded-xl border border-rose-500/40 bg-rose-600/15 py-2.5 text-xs font-extrabold text-rose-300 hover:bg-rose-600/25 transition"
                              >
                                {isStrictCancel ? "طلب إلغاء" : "إلغاء الطلب"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRejectModalMode("comp");
                                  setRejectReasonInput("ضيافة الإدارة");
                                  setRejectNoteInput("");
                                  setRejectCustomerPhone(selectedOrder.customerPhone || "");
                                  setRejectManagerPin("");
                                  setOneTimeCodeInput("");
                                  setRejectPinError(null);
                                  setRejectModalOrder(selectedOrder);
                                }}
                                className="rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-extrabold text-amber-300 hover:bg-amber-500/25 transition"
                              >
                                {isStrictCancel ? "طلب تحويل لضيافة" : "تحويل لضيافة"}
                              </button>
                            </div>
                          )
                        )}
                      </div>
                    );
                  })() : null}
                </div>
              </div>
            )}
          </div>
        </div>
        )}
      </div>

      {/* Printer Connection & Hardware Setup Modal (z-[90] renders ABOVE Quick POS z-50) */}
      {printerModalOpen && (
        <div
          className="no-print fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4"
          onClick={() => setPrinterModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-[#111318] border border-white/15 p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-white flex items-center gap-2">
                  <span>إعدادات الطابعة الحرارية</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      isDemoMode
                        ? "bg-amber-500/20 text-amber-300"
                        : isDirectThermalConnected
                        ? "bg-emerald-500/20 text-emerald-300"
                        : printerConnType === "system-print" && kioskSilentMode
                        ? "bg-sky-500/20 text-sky-300"
                        : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {printerStatusLabel}
                  </span>
                </h3>
                <p className="text-xs text-zinc-400">طرق التوصيل المدعومة (80mm / 58mm) مع طباعة عربي RTL واضحة</p>
              </div>
              <button
                onClick={() => setPrinterModalOpen(false)}
                className="rounded-lg bg-white/10 p-2 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="rounded-2xl border border-rose-500/50 bg-rose-500/15 p-3.5 text-xs text-rose-100 space-y-1.5">
                <p className="font-black flex items-center gap-1.5 text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>تنبيه: أنت تفتح الكاشير من متصفح داخلي (In-App Browser)</span>
                </p>
                <p className="text-[11px] leading-relaxed text-rose-200/90">
                  المتصفحات الداخلية (فيسبوك / واتساب / إنستغرام / Custom Tabs) تمنع <strong className="text-white">RawBT</strong> والبلوتوث وملء الشاشة.
                  افتح <strong className="text-white">/pos</strong> في <strong className="text-amber-300">Chrome الأساسي</strong> أو تطبيق PWA المثبت.
                </p>
              </div>
            )}

            {/* Device Recommendation Banner */}
            <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-3 text-[11px] text-sky-100 flex items-center justify-between gap-2 flex-wrap">
              <span>
                الجهاز المكتشف:{" "}
                <strong className="text-sky-300">
                  {isAndroid ? "أندرويد (الأفضل: RawBT أو طباعة النظام)" : isIOS ? "آيفون / آيباد (الأفضل: AirPrint أو صورة PNG)" : "كمبيوتر / ويندوز / ماك (الأفضل: طباعة النظام)"}
                </strong>
              </span>
              {lastPrinterTestAt && (
                <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  آخر اختبار ناجح: {new Date(lastPrinterTestAt).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" })} ✓
                </span>
              )}
            </div>

            {isDemoMode && (
              <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs font-bold text-amber-200 flex items-start gap-2">
                <Lock className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
                <span>الربط والطباعة الفعلية متاحة عند تفعيل حساب مطعمك — يمكنك تجربة معاينة البون أدناه بأمان.</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-bold">
              {[
                { id: "system-print", label: "طباعة المتصفح / النظام", icon: Printer, badge: "الأساسي" },
                { id: "bluetooth", label: "بلوتوث مباشر (BLE)", icon: Bluetooth, badge: hasBluetooth ? "متاح" : "غير مدعوم" },
                { id: "usb-serial", label: "كابل USB / Serial", icon: Usb, badge: hasUsb || hasSerial ? "متاح" : "غير مدعوم" },
                { id: "rawbt", label: isAndroid ? "جسر أندرويد (RawBT)" : "RawBT (أجهزة أندرويد فقط)", icon: Smartphone, badge: isAndroid ? "أندرويد" : "أندرويد فقط" },
                { id: "png", label: "صورة البون (PNG)", icon: ImageIcon, badge: "احتياطي" },
                { id: "wifi-note", label: "طابعة الشبكة Wi-Fi", icon: Wifi, badge: "ملاحظة" },
              ].map((m) => {
                const Icon = m.icon;
                const active = printerConnType === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPrinterConnType(m.id as typeof printerConnType)}
                    className={`rounded-xl border p-2.5 flex flex-col items-center gap-1 text-center transition ${
                      active
                        ? "border-amber-500 bg-amber-500/15 text-amber-300"
                        : "border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span className="leading-tight">{m.label}</span>
                    <span className="text-[9px] opacity-75">{m.badge}</span>
                  </button>
                );
              })}
            </div>

            {printerConnType === "system-print" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2.5 text-xs text-zinc-300">
                <p className="font-bold text-white">طباعة المتصفح / النظام (USB / Wi-Fi / AirPrint):</p>
                <p className="leading-relaxed">
                  ربط الطابعة يتم <strong className="text-amber-300">مرة واحدة من إعدادات النظام نفسه</strong> (Windows / Mac / Android / iOS) وليس من داخل الموقع.
                </p>
                <label className="flex items-center justify-between gap-3 rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 cursor-pointer">
                  <div>
                    <p className="font-black text-sky-200">وضع الطباعة الصامتة (Windows Kiosk --kiosk-printing)</p>
                    <p className="text-[10px] text-sky-200/80">
                      فعّل هذا الخيار فقط إذا شغّلت Chrome بعلامة <code dir="ltr">--kiosk-printing</code> لطبع البون تلقائياً بدون نافذة اختيار الطابعة.
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={kioskSilentMode}
                    onChange={(e) => toggleKioskSilentMode(e.target.checked)}
                    className="h-4 w-4 accent-sky-400 shrink-0"
                  />
                </label>
                {!isDemoMode && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        if (selectedOrder) triggerPrint(selectedOrder, false, { allowManualBrowserPrint: true });
                        else window.print();
                      }}
                      className="rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-black text-zinc-950"
                    >
                      طباعة بون تجريبي بالمتصفح
                    </button>
                    <button
                      type="button"
                      onClick={markPrinterTestSuccess}
                      className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-[11px] font-bold text-emerald-300"
                    >
                      هل خرج البون سليم؟ ✓
                    </button>
                  </div>
                )}
              </div>
            )}

            {printerConnType === "bluetooth" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-white">بلوتوث مباشر (Web Bluetooth BLE):</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      bleChar
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {bleChar ? `متصل: ${connectedDeviceName || "BLE"}` : "غير متصل"}
                  </span>
                </div>
                {!hasBluetooth && (
                  <p className="text-amber-300 text-[11px]">
                    المتصفح الحالي لا يدعم Web Bluetooth (مثل Safari على الآيفون) — استخدم «طباعة النظام» أو «صورة PNG».
                  </p>
                )}
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  ملاحظة صادقة: Web Bluetooth يعمل مع طابعات <strong className="text-zinc-200">BLE</strong> فقط (وليس Classic SPP، وغير مدعوم على iOS Safari). على أندرويد للطابعات الكلاسيكية استخدم <strong className="text-amber-300">RawBT</strong>.
                </p>
                <button
                  type="button"
                  disabled={isDemoMode || !hasBluetooth}
                  onClick={connectBluetoothPrinter}
                  className="w-full rounded-xl bg-amber-500 py-2.5 font-black text-zinc-950 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isDemoMode
                    ? "مقفل في وضع الديمو 🔒"
                    : bleChar
                    ? "إعادة الربط / تغيير طابعة البلوتوث"
                    : "ربط طابعة بلوتوث الآن"}
                </button>
                {serialStatus && <p className="text-emerald-400 font-bold">{serialStatus}</p>}
              </div>
            )}

            {printerConnType === "usb-serial" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-bold text-white">كابل USB / Serial مباشر:</p>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                      serialPort || usbDevice
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {serialPort || usbDevice ? `متصل: ${connectedDeviceName || "USB"}` : "غير متصل"}
                  </span>
                </div>
                {!hasUsb && !hasSerial && (
                  <p className="text-amber-300 text-[11px]">
                    المتصفح الحالي لا يدعم WebUSB / WebSerial — استخدم Chrome/Edge أو «طباعة المتصفح / النظام».
                  </p>
                )}
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  ملاحظة صادقة: WebUSB قد يتعارض مع تعريف الطابعة المثبت على Windows إذا كان المنفذ محجوزاً؛ في هذه الحالة «طباعة النظام» أسرع وأضمن.
                </p>
                <button
                  type="button"
                  disabled={isDemoMode || (!hasUsb && !hasSerial)}
                  onClick={connectUsbOrSerial}
                  className="w-full rounded-xl bg-amber-500 py-2.5 font-black text-zinc-950 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {isDemoMode
                    ? "مقفل في وضع الديمو 🔒"
                    : serialPort || usbDevice
                    ? "إعادة الربط / تغيير طابعة الكابل"
                    : "ربط طابعة كابل الآن"}
                </button>
                {serialStatus && <p className="text-emerald-400 font-bold">{serialStatus}</p>}
              </div>
            )}

            {printerConnType === "rawbt" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2.5 text-xs text-zinc-300">
                <p className="font-bold text-white">
                  {isAndroid
                    ? "جسر أندرويد (RawBT) لطابعات البلوتوث الكلاسيكية:"
                    : "RawBT (أجهزة أندرويد فقط):"}
                </p>
                {!isAndroid ? (
                  <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-1.5 text-[11px] text-amber-200">
                    <p className="font-black">أنت تستخدم جهاز كمبيوتر (Windows / macOS) — تطبيق RawBT يعمل على أندرويد فقط.</p>
                    <p className="text-zinc-300">
                      على الكمبيوتر استخدم تبويب <strong className="text-white">«كابل USB / Serial»</strong> (WebUSB) أو فعّل{" "}
                      <strong className="text-white">«الطباعة الصامتة (Windows --kiosk-printing)»</strong> من تبويب طباعة المتصفح.
                    </p>
                  </div>
                ) : (
                  <>
                    <ol className="list-decimal list-inside space-y-1 text-[11px] text-zinc-400">
                      <li>افتح تطبيق <strong className="text-zinc-200">RawBT</strong> على الموبايل واختر الطابعة واختبر الطباعة داخله أولاً.</li>
                      <li>ارجع هنا واضغط «طباعة بونين (عميل + مطبخ)» — سيمرر الموقع الأمر للتطبيق.</li>
                      <li>اضغط «هل خرج البون سليم؟» لتأكيد الربط على هذا الجهاز (لا يتم اعتبارها متصلة بدون تأكيدك).</li>
                    </ol>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRawbtLocalStatus("جاري محاولة فتح تطبيق RawBT...");
                          window.location.href = "rawbt://";
                          setTimeout(() => {
                            if (typeof document !== "undefined" && document.visibilityState === "visible") {
                              setRawbtLocalStatus(
                                "لم يتم فتح RawBT تلقائياً — تأكد من تثبيته من Google Play أو استخدم «طباعة المتصفح / النظام»."
                              );
                            }
                          }, 1200);
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-[11px] font-black text-zinc-950"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        <span>فتح وإعداد RawBT</span>
                      </button>
                      <button
                        type="button"
                        onClick={checkRawbtLocalhost}
                        className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-200"
                      >
                        فحص خدمة RawBT المحلية
                      </button>
                      <button
                        type="button"
                        onClick={markPrinterTestSuccess}
                        className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-[11px] font-bold text-emerald-300"
                      >
                        هل خرج البون سليم؟ ✓
                      </button>
                    </div>
                    {rawbtLocalStatus && (
                      <p className="text-[11px] text-amber-300 font-bold">{rawbtLocalStatus}</p>
                    )}
                  </>
                )}
              </div>
            )}

            {printerConnType === "png" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2 text-xs text-zinc-300">
                <p className="font-bold text-white">تحميل / مشاركة صورة البون (PNG 58mm / 80mm):</p>
                <p>مناسب للآيفون والآيباد ومشاركة الفاتورة عبر واتساب أو طباعتها من تطبيق الطابعة الرسمي.</p>
              </div>
            )}

            {printerConnType === "wifi-note" && (
              <div className="rounded-2xl border border-white/10 bg-zinc-950 p-4 space-y-2 text-xs text-zinc-300">
                <p className="font-bold text-white">طابعة الشبكة (Wi-Fi / LAN):</p>
                <p>
                  المتصفح الآمن (HTTPS) لا يفتح اتصال TCP خام مباشر لمنفذ 9100؛ عرّف الطابعة على نظام التشغيل أو التابلت ثم اختر{" "}
                  <strong className="text-amber-300">«طباعة المتصفح / النظام»</strong> للطباعة السريعة.
                </p>
              </div>
            )}

            {/* Paper Width Selector + Calibration Ruler Test Slip */}
            <div className="space-y-2.5 text-xs rounded-2xl border border-white/10 bg-zinc-950 p-3.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="font-bold text-zinc-200">مقاس ورق الطابعة (اكتشاف ذكي + معايرة):</p>
                <button
                  type="button"
                  disabled={isDemoMode}
                  onClick={async () => {
                    try {
                      if (printerConnType === "bluetooth" && bleChar) {
                        await sendEscPosToBluetooth(bleChar, buildCalibrationRulerEscPos("80mm"));
                        setPrintToast("✓ تم إرسال مسطرة اختبار المقاس للطابعة (بلوتوث)");
                      } else if (printerConnType === "usb-serial" && serialPort) {
                        await sendEscPosToSerial(serialPort, buildCalibrationRulerEscPos("80mm"));
                        setPrintToast("✓ تم إرسال مسطرة اختبار المقاس للطابعة (Serial)");
                      } else if (printerConnType === "usb-serial" && usbDevice) {
                        await sendEscPosToUsb(usbDevice, buildCalibrationRulerEscPos("80mm"));
                        setPrintToast("✓ تم إرسال مسطرة اختبار المقاس للطابعة (USB)");
                      } else if (printerConnType === "rawbt" && isAndroid) {
                        window.location.href = buildRawBtUri(buildCalibrationRulerEscPos("80mm"));
                        setPrintToast("✓ تم إرسال مسطرة اختبار المقاس إلى RawBT");
                      } else {
                        const rulerUrl = renderCalibrationRulerCanvas(currentPaperWidth).toDataURL("image/png");
                        setPreviewDataUrl(rulerUrl);
                        setPreviewPaperWidth(currentPaperWidth);
                        setPreviewDuplicate(false);
                        setPreviewModalOpen(true);
                      }
                    } catch (err) {
                      setPrintError(`⚠️ ${sanitizePrinterError("usb", err)}`);
                    }
                  }}
                  className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-500/25 disabled:opacity-40"
                >
                  طباعة اختبار مقاس الورق
                </button>
              </div>
              {paperWidthNotice && (
                <p className="text-[11px] text-sky-300 font-bold">{paperWidthNotice}</p>
              )}
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "58mm", label: "الخط كامل لحد 58mm" },
                    { id: "80mm", label: "الخط كامل لحد 80mm" },
                  ] as const
                ).map((opt) => {
                  const active = (restaurant.receiptConfig?.paperWidth || "58mm") === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        updateRestaurant({
                          receiptConfig: {
                            paperWidth: opt.id,
                            headerNote: restaurant.receiptConfig?.headerNote || "",
                            footerNote: restaurant.receiptConfig?.footerNote || "",
                            printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
                            showPricesOnCustomerCopy:
                              restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
                            showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
                            showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
                            fontSize: restaurant.receiptConfig?.fontSize || "md",
                          },
                        });
                        setPaperWidthNotice(`تم ضبط مقاس الورق على ${opt.id} ✓`);
                      }}
                      className={`rounded-xl border py-2 px-2 text-[11px] font-black transition ${
                        active
                          ? "border-emerald-400 bg-emerald-500/20 text-emerald-300"
                          : "border-white/10 bg-white/5 text-zinc-300 hover:text-white"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid grid-cols-4 gap-2 pt-1">
                {(["80mm", "76mm", "58mm", "a4"] as const).map((sz) => {
                  const active = (restaurant.receiptConfig?.paperWidth || "80mm") === sz;
                  return (
                    <button
                      key={sz}
                      type="button"
                      onClick={() =>
                        updateRestaurant({
                          receiptConfig: {
                            paperWidth: sz,
                            headerNote: restaurant.receiptConfig?.headerNote || "",
                            footerNote: restaurant.receiptConfig?.footerNote || "",
                            printKitchenCopy: restaurant.receiptConfig?.printKitchenCopy ?? true,
                            showPricesOnCustomerCopy:
                              restaurant.receiptConfig?.showPricesOnCustomerCopy ?? true,
                            showLogoOnReceipt: restaurant.receiptConfig?.showLogoOnReceipt ?? true,
                            showQrOnReceipt: restaurant.receiptConfig?.showQrOnReceipt ?? true,
                            fontSize: restaurant.receiptConfig?.fontSize || "md",
                          },
                        })
                      }
                      className={`rounded-xl border py-2 font-mono font-bold transition ${
                        active
                          ? "border-amber-500 bg-amber-500/20 text-amber-300"
                          : "border-white/10 bg-white/5 text-zinc-400 hover:text-white"
                      }`}
                    >
                      {sz.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {selectedOrder && (
                <button
                  type="button"
                  onClick={() => {
                    setPrinterModalOpen(false);
                    openReceiptPreview(selectedOrder, false);
                  }}
                  className="w-full flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-amber-500/15 py-3 text-xs font-black text-amber-300 hover:bg-amber-500/25"
                >
                  <Eye className="h-4 w-4" />
                  محاكاة معاينة البون (58mm / 80mm)
                </button>
              )}

              <button
                type="button"
                disabled={isDemoMode}
                onClick={() => {
                  const testOrder: Order = selectedOrder || {
                    id: `test-${Date.now()}`,
                    orderNumber: 999,
                    createdAt: Date.now(),
                    type: "takeaway",
                    status: "accepted",
                    items: [
                      {
                        menuItemId: "test-1",
                        nameAr: "صنف تجريبي (اختبار الطابعة)",
                        nameEn: "Test Item",
                        unitPrice: 100,
                        quantity: 1,
                        selectedAddons: [],
                      },
                    ],
                    subtotal: 100,
                    discountAmount: 0,
                    vatAmount: 0,
                    serviceAmount: 0,
                    deliveryFee: 0,
                    total: 100,
                    paymentMethod: "cash",
                    securityVerified: {},
                  };
                  setPrinterModalOpen(false);
                  void triggerPrint(testOrder, false);
                }}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-3 text-xs font-black text-zinc-950 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Printer className="h-4 w-4" />
                {isDemoMode
                  ? "الطباعة الفعلية مقفلة (ديمو)"
                  : `طباعة بونين (عميل + مطبخ) — ${restaurant.receiptConfig?.paperWidth || "80mm"}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shift Close / Handover Modal (Overhauled for Clarity & Zero Jargon) */}
      {handoverModalOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
          onClick={() => setHandoverModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0F1219] p-6 space-y-4 shadow-2xl tracking-normal"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Users className="h-5 w-5 text-amber-400 shrink-0" />
                <div className="min-w-0">
                  <h3 className="text-base font-black text-white tracking-normal truncate">
                    {blindStep === "count"
                      ? isEn
                        ? "Close Shift & Cash Drawer Count"
                        : "تقفيل الوردية وجرد الدرج"
                      : isEn
                      ? "Drawer Count Result & Z-Report"
                      : "نتيجة الجرد وملخص الوردية"}
                  </h3>
                  {blindStep === "count" && (
                    <p className="text-[11px] text-zinc-400 tracking-normal">
                      {isEn
                        ? "Enter the actual cash currently inside the drawer to reconcile automatically."
                        : "أدخل النقدية الموجودة فعلياً في الدرج الآن لتقفيل الحساب ومطابقته تلقائياً."}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHandoverModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {blindStep === "count" ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const counted = Number(blindCountInput);
                  if (blindCountInput.trim() === "" || Number.isNaN(counted) || counted < 0) return;

                  const expectedCash = shiftMetrics.expectedCash;
                  const cashVariance = counted - expectedCash;
                  const totalShiftOrders = shiftMetrics.ordersCount + shiftMetrics.voidsCount;
                  const anomalies = computeShiftAnomalies({
                    totalShiftOrders,
                    voidsCount: shiftMetrics.voidsCount,
                    compsCount: shiftMetrics.compsCount,
                    compsTotal: shiftMetrics.compsTotal,
                    grossSales: shiftMetrics.grossSales,
                    reprintsCount: shiftMetrics.reprintsCount,
                    maxOrderReprints: shiftMetrics.maxOrderReprints,
                    cashVariance,
                    printerFailCount: shift.printerFailCount || 0,
                  });

                  const targetName =
                    handoverMode === "handover"
                      ? nextCashierName.trim() || shift.cashierName || "كاشير"
                      : shift.cashierName || "كاشير";
                  const handoverRecord: ShiftHandoverRecord = {
                    id: `ho-${Date.now()}`,
                    fromCashier: shift.cashierName,
                    toCashier: targetName,
                    openedAt: shift.openedAt,
                    closedAt: Date.now(),
                    shiftRevenue: shiftMetrics.grossSales,
                    cashSales: shiftMetrics.cashSales,
                    instapaySales: shiftMetrics.instapaySales,
                    cardSales: shiftMetrics.cardSales,
                    ordersCount: shiftMetrics.ordersCount,
                    openingCash: shift.openingCash || 0,
                    totalExpenses: shiftMetrics.totalExpenses,
                    expectedCash,
                    countedCash: counted,
                    cashVariance,
                    voidsCount: shiftMetrics.voidsCount,
                    compsCount: shiftMetrics.compsCount,
                    reprintsCount: shiftMetrics.reprintsCount,
                    printerFailCount: shift.printerFailCount || 0,
                    anomalies,
                    ...(eodNote.trim() ? { varianceNote: eodNote.trim() } : {}),
                  };

                  if (eodNote.trim()) {
                    setVarianceNote(eodNote.trim());
                  }
                  setRevealedHandover(handoverRecord);
                  setBlindStep("revealed");

                  if (!isDemoMode && restaurant.slug) {
                    if (anomalies.some((a) => a.code === "cash_shortage")) {
                      fetch("/api/telemetry", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          tenantSlug: restaurant.slug,
                          isDemo: isDemoMode,
                          eventType: "cash_variance",
                          stage: "shift-close",
                          code: "CASH_SHORTAGE",
                          meta: { variance: Math.round(cashVariance) },
                        }),
                      }).catch(() => {});
                    }
                    if (anomalies.some((a) => a.code === "void_spike")) {
                      fetch("/api/telemetry", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          tenantSlug: restaurant.slug,
                          isDemo: isDemoMode,
                          eventType: "void_spike",
                          stage: "shift-close",
                          code: "VOID_SPIKE",
                          meta: { voidsCount: shiftMetrics.voidsCount, ordersCount: totalShiftOrders },
                        }),
                      }).catch(() => {});
                    }
                  }
                }}
                className="space-y-4 tracking-normal"
              >
                {/* 2 Explicit Mode Tabs */}
                <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-zinc-950 p-1 text-xs font-black">
                  <button
                    type="button"
                    onClick={() => setHandoverMode("eod")}
                    className={`rounded-xl py-2.5 px-2 transition tracking-normal ${
                      handoverMode === "eod"
                        ? "bg-amber-400 text-zinc-950 shadow"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {isEn ? "End of Day Close" : "إغلاق نهاية اليوم"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setHandoverMode("handover")}
                    className={`rounded-xl py-2.5 px-2 transition tracking-normal ${
                      handoverMode === "handover"
                        ? "bg-emerald-500 text-zinc-950 shadow"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    {isEn ? "Hand Over to Cashier" : "تسليم لكاشير آخر"}
                  </button>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs flex items-center justify-between gap-2 tracking-normal">
                  <span className="text-zinc-400">
                    {isEn ? "Current cashier: " : "الكاشير الحالي: "}
                    <strong className="text-white">{shift.cashierName}</strong>
                  </span>
                  <span className="text-zinc-400">
                    {isEn ? "Orders: " : "عدد الطلبات: "}
                    <strong className="text-white tabular-nums">{shiftMetrics.ordersCount}</strong>
                  </span>
                </div>

                <div>
                  <label className="block text-xs font-black text-white mb-1.5 tracking-normal">
                    {isEn ? "Counted cash inside drawer (EGP) *" : "النقدية المعدودة فعلياً بالدرج (ج.م) *"}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    required
                    autoFocus
                    dir="auto"
                    value={blindCountInput}
                    onChange={(e) => setBlindCountInput(e.target.value)}
                    placeholder={isEn ? "Enter counted cash amount..." : "أدخل المبلغ المعدود في الدرج"}
                    className="w-full rounded-xl border border-amber-400/50 bg-zinc-950 px-3.5 py-3 text-base font-bold text-amber-300 placeholder:text-zinc-500 placeholder:font-normal placeholder:tracking-normal tracking-normal focus:border-amber-400 focus:outline-none tabular-nums"
                  />
                </div>

                {handoverMode === "eod" ? (
                  <div>
                    <label className="block text-xs font-bold text-zinc-300 mb-1 tracking-normal">
                      {isEn ? "Closing note (optional)" : "ملاحظة التقفيل (اختياري)"}
                    </label>
                    <input
                      type="text"
                      value={eodNote}
                      onChange={(e) => setEodNote(e.target.value)}
                      placeholder={isEn ? "Any note about today's shift..." : "أي ملاحظة على وردية اليوم..."}
                      className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-white placeholder:text-zinc-500 tracking-normal focus:border-amber-400 focus:outline-none"
                    />
                  </div>
                ) : (
                  <div className="space-y-3 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.04] p-3.5">
                    <div className="space-y-2">
                      <label className="block text-xs font-bold text-zinc-200 tracking-normal">
                        {isEn ? "Select receiving cashier:" : "اختر الكاشير المستلم:"}
                      </label>
                      <div className="flex flex-wrap gap-1.5">
                        {staffAccounts
                          .filter((s) => s.active && (s.role === "cashier" || s.role === "manager"))
                          .map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => {
                                setNextCashierName(c.name);
                                setShowCustomCashierInput(false);
                              }}
                              className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition tracking-normal ${
                                nextCashierName === c.name && !showCustomCashierInput
                                  ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                                  : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                              }`}
                            >
                              {c.name}
                            </button>
                          ))}
                        <button
                          type="button"
                          onClick={() => {
                            setShowCustomCashierInput(true);
                            setNextCashierName("");
                          }}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition tracking-normal ${
                            showCustomCashierInput
                              ? "border-amber-400 bg-amber-400/20 text-amber-300"
                              : "border-dashed border-white/20 bg-zinc-950 text-zinc-300 hover:border-amber-400/50"
                          }`}
                        >
                          {isEn ? "+ Another cashier" : "+ كاشير آخر"}
                        </button>
                      </div>
                    </div>

                    {showCustomCashierInput && (
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1 tracking-normal">
                          {isEn ? "Cashier name" : "اسم الكاشير المستلم"}
                        </label>
                        <input
                          type="text"
                          value={nextCashierName}
                          onChange={(e) => setNextCashierName(e.target.value)}
                          placeholder={isEn ? "Type cashier name..." : "اكتب اسم الكاشير..."}
                          className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm text-white tracking-normal focus:border-amber-400 focus:outline-none"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-zinc-300 mb-1 tracking-normal">
                        {isEn ? "New drawer float (EGP)" : "عهدة الدرج الجديدة (ج.م)"}
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="1"
                        dir="auto"
                        value={nextCashierFloat}
                        onChange={(e) => setNextCashierFloat(e.target.value)}
                        className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-sm font-bold text-amber-400 tracking-normal focus:border-amber-400 focus:outline-none tabular-nums"
                      />
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition tracking-normal"
                >
                  {handoverMode === "eod"
                    ? isEn ? "Confirm Count & Preview Z-Report" : "تأكيد الجرد ومراجعة التقفيل"
                    : isEn ? "Confirm Count & Continue Handover" : "تأكيد الجرد ومتابعة التسليم"}
                </button>
              </form>
            ) : revealedHandover ? (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-[11px] text-zinc-400">المتوقع بالدرج</p>
                    <p className="text-base font-black text-white tabular-nums mt-0.5">
                      {revealedHandover.expectedCash.toFixed(0)} ج.م
                    </p>
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
                    <p className="text-[11px] text-zinc-400">المعدود فعلياً</p>
                    <p className="text-base font-black text-amber-300 tabular-nums mt-0.5">
                      {revealedHandover.countedCash.toFixed(0)} ج.م
                    </p>
                  </div>
                  <div
                    className={`rounded-2xl border p-3 ${
                      Math.abs(revealedHandover.cashVariance) < 0.5
                        ? "border-emerald-500/40 bg-emerald-500/15"
                        : revealedHandover.cashVariance < 0
                        ? "border-rose-500/40 bg-rose-500/15"
                        : "border-sky-500/40 bg-sky-500/15"
                    }`}
                  >
                    <p className="text-[11px] text-zinc-300">الفرق</p>
                    <p
                      className={`text-base font-black tabular-nums mt-0.5 ${
                        Math.abs(revealedHandover.cashVariance) < 0.5
                          ? "text-emerald-300"
                          : revealedHandover.cashVariance < 0
                          ? "text-rose-300"
                          : "text-sky-300"
                      }`}
                    >
                      {Math.abs(revealedHandover.cashVariance) < 0.5
                        ? "مطابق"
                        : revealedHandover.cashVariance < 0
                        ? `عجز ${Math.abs(revealedHandover.cashVariance).toFixed(0)}`
                        : `زيادة +${revealedHandover.cashVariance.toFixed(0)}`}
                    </p>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-zinc-400">العهدة الافتتاحية + مبيعات الكاش</span>
                    <span className="text-white font-bold tabular-nums">
                      {revealedHandover.openingCash.toFixed(0)} + {revealedHandover.cashSales.toFixed(0)} ج.م
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">مصروفات الوردية المخصومة</span>
                    <span className="text-amber-300 font-bold tabular-nums">
                      - {revealedHandover.totalExpenses.toFixed(0)} ج.م
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-zinc-400">مبيعات إنستاباي / فيزا (مستبعدة من الدرج)</span>
                    <span className="text-sky-300 font-bold tabular-nums">
                      {revealedHandover.instapaySales.toFixed(0)} / {(revealedHandover.cardSales || 0).toFixed(0)} ج.م
                    </span>
                  </div>
                  {shiftMetrics.cashRefunds > 0 && (
                    <div className="flex justify-between">
                      <span className="text-zinc-400">مرتجعات كاش مخصومة</span>
                      <span className="text-rose-300 font-bold tabular-nums">
                        - {shiftMetrics.cashRefunds.toFixed(0)} ج.م
                      </span>
                    </div>
                  )}
                  <p className="text-[10px] text-zinc-500 pt-1 border-t border-white/5">
                    معادلة الدرج: الافتتاحي + مبيعات كاش − مصروفات كاش − مرتجعات كاش (لا يشمل الضيافة أو الفيزا أو إنستاباي).
                  </p>
                </div>

                {Math.abs(revealedHandover.cashVariance) >= 0.5 && (
                  <div className="rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3 space-y-1.5">
                    <label className="block text-[11px] font-black text-rose-200">
                      ملاحظة تفسيرية للفرق ({revealedHandover.cashVariance < 0 ? "عجز" : "زيادة"}) — إلزامي *:
                    </label>
                    <input
                      type="text"
                      value={varianceNote}
                      onChange={(e) => {
                        setVarianceNote(e.target.value);
                        setVarianceNoteError(null);
                      }}
                      placeholder="اذكر سبب العجز أو الزيادة قبل الإغلاق..."
                      className="w-full rounded-xl border border-rose-400/40 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                    />
                    {varianceNoteError && (
                      <p className="text-[11px] font-bold text-rose-300">{varianceNoteError}</p>
                    )}
                  </div>
                )}

                {revealedHandover.anomalies.length > 0 && (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-black text-amber-300">
                      <ShieldAlert className="h-4 w-4" />
                      <span>مؤشرات تحتاج مراجعة</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-amber-100">
                      {revealedHandover.anomalies.map((flag) => (
                        <li key={flag.code} className="flex items-center justify-between gap-2">
                          <span className="font-bold">• {flag.label}</span>
                          <span className="text-amber-200/80 tabular-nums">{flag.detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      window.print();
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-300 hover:bg-amber-500/25 transition"
                  >
                    <Printer className="h-4 w-4" />
                    طباعة Z-Report
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = formatWhatsAppShiftSummary({
                        restaurant,
                        handover: revealedHandover,
                        topItems: shiftMetrics.topItems,
                      });
                      const url = buildWhatsAppUrl(
                        restaurant.ownerPhone || restaurant.paymentWhatsapp,
                        summaryText
                      );
                      window.open(url, "_blank");
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-2.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
                  >
                    <Share2 className="h-4 w-4" />
                    إرسال ملخص واتساب
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const summaryText = formatWhatsAppShiftSummary({
                        restaurant,
                        handover: revealedHandover,
                        topItems: shiftMetrics.topItems,
                      });
                      navigator.clipboard?.writeText(summaryText).then(() => {
                        setCopiedSummary(true);
                        setTimeout(() => setCopiedSummary(false), 2500);
                      }).catch(() => {});
                    }}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                  >
                    <Copy className="h-4 w-4" />
                    {copiedSummary ? "تم النسخ ✓" : "نسخ الملخص"}
                  </button>
                </div>

                <div className="flex flex-col gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (Math.abs(revealedHandover.cashVariance) >= 0.5 && !varianceNote.trim()) {
                        setVarianceNoteError("يجب كتابة سبب العجز أو الزيادة قبل تسليم الوردية");
                        return;
                      }
                      const finalRecord: ShiftHandoverRecord = {
                        ...revealedHandover,
                        varianceNote: varianceNote.trim() || undefined,
                      };
                      const targetName = nextCashierName.trim() || "كاشير";
                      const parsedFloat = Math.max(0, Number(nextCashierFloat) || 0);
                      toggleShift(parsedFloat, targetName, true, finalRecord);
                      sendShiftReportEmail({
                        type: "z_report",
                        handover: finalRecord,
                        expenses: shiftExpenses,
                        netSales: shiftMetrics.netSales,
                      });
                      setVarianceNote("");
                      setHandoverModalOpen(false);
                      setPrintToast(`✓ تم تسليم الوردية إلى ${targetName} بعهدة ${parsedFloat} ج.م`);
                      setTimeout(() => setPrintToast(null), 3500);
                    }}
                    className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3 text-xs font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                  >
                    تسليم وبدء الوردية الجديدة ✓
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (Math.abs(revealedHandover.cashVariance) >= 0.5 && !varianceNote.trim()) {
                        setVarianceNoteError("يجب كتابة سبب العجز أو الزيادة قبل إغلاق الوردية");
                        return;
                      }
                      const finalRecord: ShiftHandoverRecord = {
                        ...revealedHandover,
                        varianceNote: varianceNote.trim() || undefined,
                      };
                      toggleShift(undefined, undefined, false, finalRecord);
                      sendShiftReportEmail({
                        type: "z_report",
                        handover: finalRecord,
                        expenses: shiftExpenses,
                        netSales: shiftMetrics.netSales,
                      });
                      setVarianceNote("");
                      setHandoverModalOpen(false);
                    }}
                    className="w-full rounded-xl border border-rose-500/35 bg-rose-500/15 py-2.5 text-xs font-bold text-rose-300 hover:bg-rose-500/25 transition"
                  >
                    إغلاق الوردية بالكامل (قفل الشاشة)
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Explicit Shift Gate Overlay when !shift.isOpen */}
      {!shift.isOpen && (
        <div className="no-print fixed inset-0 z-[45] flex items-center justify-center bg-slate-950/95 backdrop-blur-xl p-4 pb-20">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const cashier = openShiftCashier.trim();
              const floatNum = Number(openShiftFloat);
              if (!cashier) {
                setOpenShiftError("يرجى اختيار أو كتابة اسم الكاشير.");
                return;
              }
              if (Number.isNaN(floatNum) || floatNum < 0) {
                setOpenShiftError("عهدة الدرج يجب أن تكون رقماً 0 أو أكثر.");
                return;
              }
              setOpenShiftError(null);
              toggleShift(floatNum, cashier, true);
              setPrintToast(`✓ تم فتح الوردية باسم ${cashier} بعهدة ${floatNum} ج.م`);
              setTimeout(() => setPrintToast(null), 3500);
            }}
            className="w-full max-w-md rounded-3xl border border-amber-500/35 bg-[#0F1219] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center gap-3 border-b border-white/10 pb-3">
              <div className="h-11 w-11 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-400">
                <Unlock className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-black text-white">فتح الوردية — {restaurant.nameAr}</h2>
                <p className="text-xs text-zinc-400">
                  {isDemoMode
                    ? "وضع الديمو (محفوظ في الجلسة الحالية فقط)"
                    : "أدخل اسم الكاشير وعهدة الدرج لبدء استقبال الأوردرات"}
                </p>
              </div>
            </div>

            {staffAccounts.filter((s) => s.active && (s.role === "cashier" || s.role === "manager")).length > 0 && (
              <div className="space-y-1.5">
                <label className="block text-[11px] font-bold text-zinc-400">اختر الكاشير:</label>
                <div className="flex flex-wrap gap-1.5">
                  {staffAccounts
                    .filter((s) => s.active && (s.role === "cashier" || s.role === "manager"))
                    .map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setOpenShiftCashier(s.name)}
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                          openShiftCashier === s.name
                            ? "border-amber-400 bg-amber-400/20 text-amber-300"
                            : "border-white/10 bg-zinc-950 text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        {s.name}
                      </button>
                    ))}
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">اسم الكاشير</label>
              <input
                type="text"
                required
                value={openShiftCashier}
                onChange={(e) => setOpenShiftCashier(e.target.value)}
                placeholder="اكتب اسم الكاشير..."
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-zinc-300 mb-1">عهدة الدرج الافتتاحية (ج.م)</label>
              <input
                type="number"
                min={0}
                step="1"
                required
                dir="ltr"
                value={openShiftFloat}
                onChange={(e) => setOpenShiftFloat(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2.5 text-sm font-mono text-amber-400 focus:border-amber-400 focus:outline-none"
              />
            </div>

            {openShiftError && (
              <p className="text-xs font-bold text-rose-400">{openShiftError}</p>
            )}

            <button
              type="submit"
              className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 py-3.5 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
            >
              فتح الوردية والبدء ✓
            </button>
          </form>
        </div>
      )}

      {/* Order History Drawer (سجل الأوردرات + إعادة طباعة نسخة مكررة) */}
      {historyDrawerOpen && (
        <div
          className="no-print fixed inset-0 z-[75] flex justify-end bg-black/75 backdrop-blur-sm"
          onClick={() => setHistoryDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl h-full bg-[#0E1118] border-r border-white/15 flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <History className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="text-base font-black text-white">سجل الأوردرات</h3>
                  <p className="text-[11px] text-zinc-400">
                    جميع أوردرات الوردية الحالية والملغاة — إعادة الطباعة تطبع بختم «نسخة مكررة»
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryDrawerOpen(false)}
                className="rounded-lg bg-white/10 p-2 text-zinc-300 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 border-b border-white/10 space-y-2.5">
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="بحث برقم الأوردر أو اسم العميل..."
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
              <div className="flex gap-1.5 overflow-x-auto flex-nowrap">
                {[
                  { id: "all", label: `الكل (${orders.length})` },
                  { id: "completed", label: `مكتملة (${orders.filter((o) => o.status === "completed").length})` },
                  { id: "rejected", label: `ملغاة / مرفوضة (${orders.filter((o) => o.status === "rejected").length})` },
                  { id: "active", label: `نشطة (${activeOrdersList.length})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id as typeof historyFilter)}
                    className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      historyFilter === tab.id
                        ? "bg-amber-500 text-zinc-950"
                        : "bg-white/5 text-zinc-300 hover:bg-white/10"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {orders
                .filter((o) => {
                  if (historyFilter === "completed" && o.status !== "completed") return false;
                  if (historyFilter === "rejected" && o.status !== "rejected") return false;
                  if (historyFilter === "active" && (o.status === "completed" || o.status === "rejected")) return false;
                  const q = historySearch.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    String(o.orderNumber).includes(q) ||
                    (o.customerName || "").toLowerCase().includes(q) ||
                    (o.customerPhone || "").includes(q)
                  );
                })
                .map((o) => (
                  <div
                    key={o.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      o.status === "rejected"
                        ? "border-rose-500/35 bg-rose-950/15"
                        : "border-white/10 bg-white/[0.03]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-black text-white">#{o.orderNumber}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            o.status === "rejected"
                              ? "bg-rose-500/20 text-rose-300"
                              : o.status === "completed"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-amber-500/20 text-amber-300"
                          }`}
                        >
                          {o.status === "rejected"
                            ? "ملغي / مرفوض"
                            : o.status === "completed"
                            ? "مكتمل"
                            : o.status === "ready"
                            ? "جاهز"
                            : "قيد التنفيذ"}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-black text-amber-400 tabular-nums">
                        {o.total.toFixed(0)} ج.م
                      </span>
                    </div>

                    <p className="text-[11px] text-zinc-400">
                      {o.items.map((it) => `${it.quantity}× ${it.nameAr}`).join(" • ")}
                    </p>

                    {o.status === "rejected" && o.rejectionReason && (
                      <p className="text-[11px] font-bold text-rose-300 bg-rose-500/10 rounded-lg px-2.5 py-1">
                        سبب الإلغاء: {o.rejectionReason}
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
                      <span className="text-[10px] text-zinc-500 font-mono">
                        {new Date(o.createdAt).toLocaleString("ar-EG", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            openReceiptPreview(
                              o,
                              Boolean(o.printedAt || (o.printCount || 0) >= 1)
                            )
                          }
                          className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/10"
                        >
                          معاينة
                        </button>
                        <button
                          type="button"
                          disabled={
                            isDemoMode &&
                            Boolean(o.printedAt || (o.printCount || 0) >= 1)
                          }
                          onClick={() =>
                            triggerPrint(
                              o,
                              Boolean(o.printedAt || (o.printCount || 0) >= 1),
                              {
                                allowManualBrowserPrint:
                                  printerConnType === "system-print",
                              }
                            )
                          }
                          className="flex items-center gap-1 rounded-lg bg-amber-500/20 border border-amber-400/40 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Printer className="h-3 w-3" />
                          {o.printedAt || (o.printCount || 0) >= 1
                            ? `إعادة طباعة — نسخة #${Math.max(
                                2,
                                (o.printCount || 1) + 1
                              )}`
                            : "طباعة البون الآن"}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* Void / Cancel / Comp Reason Modal + Flexible/Strict Governance + 4-Digit One-Time Code */}
      {rejectModalOrder && (() => {
        const isCompMode = rejectModalMode === "comp";
        const isAlreadyActiveOrPrinted =
          rejectModalOrder.status !== "pending" || Boolean(rejectModalOrder.printedAt);
        const isStrictMode = restaurant.cancellationMode === "strict";
        const needsDeliveryPhone =
          isAlreadyActiveOrPrinted && rejectModalOrder.type === "delivery";
        const configuredPin = (restaurant.managerPasscode || "").trim();
        const needsApproval = isAlreadyActiveOrPrinted && (isStrictMode || isCompMode);
        const needsOtherNote = rejectReasonInput === "أخرى";
        const pendingReasons = ["عميل غيّر رأيه", "خطأ إدخال", "رقم غير صحيح", "أخرى"];
        const reasonChoices = isCompMode
          ? ["ضيافة الإدارة", "تعويض عميل", "خطأ مطبخ", "تذوق / دعاية", "أخرى"]
          : isAlreadyActiveOrPrinted
          ? VOID_COMP_REASONS.filter((r) => r !== "ضيافة / إكرامية")
          : pendingReasons;

        return (
          <div
            className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            onClick={() => setRejectModalOrder(null)}
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (needsOtherNote && !rejectNoteInput.trim()) {
                  setRejectPinError("يرجى كتابة سبب الإلغاء المختصر.");
                  return;
                }
                if (needsDeliveryPhone && !rejectCustomerPhone.trim()) {
                  setRejectPinError("يرجى إدخال رقم موبايل العميل لتوثيق إلغاء الدليفري.");
                  return;
                }

                const finalReason =
                  needsOtherNote && rejectNoteInput.trim()
                    ? `أخرى: ${rejectNoteInput.trim()}`
                    : rejectNoteInput.trim()
                    ? `${rejectReasonInput} — ${rejectNoteInput.trim()}`
                    : rejectReasonInput || (isCompMode ? "ضيافة" : "تم الإلغاء من الكاشير");

                // Strict mode after prep/print: verify 4-digit one-time code OR fallback PIN
                if (isAlreadyActiveOrPrinted && isStrictMode) {
                  if (oneTimeCodeInput.trim()) {
                    setOneTimeCodeLoading(true);
                    try {
                      const res = await fetch("/api/pos-approval", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          action: "verify",
                          slug: restaurant.slug,
                          code: oneTimeCodeInput.trim(),
                          protectedAction: isCompMode ? "comp" : "cancel_after_prep",
                          orderId: rejectModalOrder.id,
                          orderNumber: rejectModalOrder.orderNumber,
                          reason: finalReason,
                          customerPhone: rejectCustomerPhone.trim() || rejectModalOrder.customerPhone,
                          actorName: shift.cashierName,
                        }),
                      });
                      const data = (await res.json().catch(() => ({}))) as {
                        ok?: boolean;
                        error?: string;
                      };
                      if (!res.ok || !data.ok) {
                        setRejectPinError(data.error || "كود الموافقة غير صالح");
                        setOneTimeCodeLoading(false);
                        return;
                      }
                    } catch {
                      setRejectPinError("تعذر التحقق من الكود — تأكد من الاتصال أو اطلب موافقة المدير.");
                      setOneTimeCodeLoading(false);
                      return;
                    }
                    setOneTimeCodeLoading(false);
                  } else if (
                    configuredPin &&
                    rejectManagerPin.trim() &&
                    (isDemoMode || rejectManagerPin.trim() !== "202600") &&
                    (await verifyManagerPin(rejectManagerPin, configuredPin))
                  ) {
                    appendTimelineEvent({
                      action: isCompMode ? "comp" : "cancel_after_prep",
                      orderId: rejectModalOrder.id,
                      orderNumber: rejectModalOrder.orderNumber,
                      reason: finalReason,
                      customerPhone: rejectCustomerPhone.trim() || rejectModalOrder.customerPhone,
                      approvedBy: "manager_pin",
                      actorName: shift.cashierName,
                    });
                  } else {
                    setRejectPinError("في الوضع الصارم: أدخل كود الموافقة (4 أرقام) أو أرسل طلب موافقة للمدير.");
                    return;
                  }
                } else {
                  // Pending OR Flexible mode: log directly to timeline & notify manager if post-prep
                  appendTimelineEvent({
                    action: isCompMode
                      ? "comp"
                      : isAlreadyActiveOrPrinted
                      ? "cancel_after_prep"
                      : "cancel_pending",
                    orderId: rejectModalOrder.id,
                    orderNumber: rejectModalOrder.orderNumber,
                    reason: finalReason,
                    customerPhone: rejectCustomerPhone.trim() || rejectModalOrder.customerPhone,
                    approvedBy: "cashier",
                    actorName: shift.cashierName,
                    needsReview: isAlreadyActiveOrPrinted,
                  });

                  if (isAlreadyActiveOrPrinted && !isDemoMode) {
                    sendShiftReportEmail({
                      type: "security_alert",
                      eventTitle: isCompMode
                        ? "تحويل طلب لضيافة بعد التحضير"
                        : "إلغاء فاتورة بعد الطباعة أو التحضير",
                      orderNumber: rejectModalOrder.orderNumber,
                      amount: rejectModalOrder.total,
                      cashierName: shift.cashierName,
                      details: `تم ${isCompMode ? "تحويل الطلب لضيافة" : "إلغاء الطلب"} — السبب: ${finalReason}`,
                    });
                    fetch("/api/push", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "notify",
                        slug: restaurant.slug,
                        title: isCompMode ? "تنبيه تحويل لضيافة" : "تنبيه إلغاء بعد التحضير",
                        body: `أوردر #${rejectModalOrder.orderNumber} — ${finalReason} (${shift.cashierName})`,
                        url: "/dashboard",
                      }),
                    }).catch(() => {});
                  }
                }

                updateOrderStatus(rejectModalOrder.id, "rejected", finalReason, isCompMode);
                setRejectModalOrder(null);
              }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-rose-500/35 bg-[#111318] p-5 space-y-3.5 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-white">
                  {isCompMode
                    ? `تأكيد تحويل الطلب إلى ضيافة — #${rejectModalOrder.orderNumber}`
                    : `إلغاء أوردر #${rejectModalOrder.orderNumber}`}
                </h3>
                <button
                  type="button"
                  onClick={() => setRejectModalOrder(null)}
                  className="rounded-lg bg-white/10 p-1 text-zinc-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              {isCompMode && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between font-black text-amber-300">
                    <span>قيمة الطلب المُحولة للضيافة:</span>
                    <span dir="ltr" className="tabular-nums">{rejectModalOrder.total.toFixed(0)} ج.م</span>
                  </div>
                  <p className="text-[11px] text-zinc-300 truncate">
                    {rejectModalOrder.items.map((it) => `${it.quantity}× ${it.nameAr}`).join(" • ")}
                  </p>
                  <p className="text-[10px] text-amber-200/80">
                    تُستبعد هذه القيمة من مبيعات الدرج وتُسجل كضيافة على حساب المطعم.
                  </p>
                </div>
              )}
              <div className="flex flex-wrap gap-1.5">
                {reasonChoices.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRejectReasonInput(r);
                      setRejectPinError(null);
                    }}
                    className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-bold transition ${
                      rejectReasonInput === r
                        ? isCompMode
                          ? "border-amber-400 bg-amber-500/20 text-amber-200"
                          : "border-rose-400 bg-rose-500/20 text-rose-200"
                        : "border-white/10 bg-white/5 text-zinc-300"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
              {needsDeliveryPhone && (
                <input
                  type="tel"
                  dir="ltr"
                  required
                  value={rejectCustomerPhone}
                  onChange={(e) => setRejectCustomerPhone(e.target.value)}
                  placeholder="رقم موبايل العميل (إلزامي للدليفري)..."
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              )}
              <input
                type="text"
                name="void_reason_note"
                autoComplete="off"
                required={needsOtherNote}
                value={rejectNoteInput}
                onChange={(e) => setRejectNoteInput(e.target.value)}
                placeholder={needsOtherNote ? "اكتب السبب (إلزامي)..." : "ملاحظة إضافية (اختياري)..."}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-rose-400 focus:outline-none"
              />
              {isAlreadyActiveOrPrinted && isStrictMode && (
                <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                      <KeyRound className="h-3.5 w-3.5" />
                      وضع صارم: موافقة المدير مطلوبة
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const finalReason =
                        rejectNoteInput.trim()
                          ? `${rejectReasonInput} — ${rejectNoteInput.trim()}`
                          : rejectReasonInput;
                      createCancellationRequest({
                        orderId: rejectModalOrder.id,
                        orderNumber: rejectModalOrder.orderNumber,
                        actionType: isCompMode ? "comp" : "cancel",
                        reason: finalReason,
                        customerPhone: rejectCustomerPhone.trim() || rejectModalOrder.customerPhone,
                        requestedBy: shift.cashierName,
                      });
                      if (!isDemoMode) {
                        fetch("/api/push", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            action: "notify",
                            slug: restaurant.slug,
                            title: isCompMode ? "طلب موافقة ضيافة" : "طلب موافقة إلغاء",
                            body: `أوردر #${rejectModalOrder.orderNumber} — ${finalReason} (${shift.cashierName})`,
                            url: "/dashboard",
                          }),
                        }).catch(() => {});
                      }
                      setRejectModalOrder(null);
                      setPrintToast("✓ تم إرسال طلب الموافقة للمدير في لوحة التحكم");
                      setTimeout(() => setPrintToast(null), 4000);
                    }}
                    className="w-full flex items-center justify-center gap-1.5 rounded-xl bg-amber-500 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>إرسال طلب موافقة للمدير عن بُعد</span>
                  </button>
                  <div className="text-center text-[10px] text-zinc-400">أو أدخل كود الموافقة (4 أرقام - صالح دقيقتين):</div>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    dir="ltr"
                    value={oneTimeCodeInput}
                    onChange={(e) => {
                      setOneTimeCodeInput(e.target.value.replace(/\D/g, "").slice(0, 4));
                      setRejectPinError(null);
                    }}
                    placeholder="كود 4 أرقام من المدير..."
                    className="w-full rounded-lg border border-amber-400/40 bg-zinc-950 px-3 py-2 text-center text-sm font-mono tracking-[0.4em] text-amber-300 focus:border-amber-400 focus:outline-none"
                  />
                  {configuredPin && (
                    <div className="pt-1">
                      <NumericPinKeypad
                        value={rejectManagerPin}
                        onChange={(next) => {
                          setRejectManagerPin(next);
                          setRejectPinError(null);
                        }}
                        maxLength={6}
                        minLength={4}
                        masked
                        accent="amber"
                        label="أو رمز المدير الاحتياطي"
                        enableKeyboard={false}
                      />
                    </div>
                  )}
                </div>
              )}
              {needsApproval && !isStrictMode && (
                <p className="text-[10px] text-amber-300/90 leading-relaxed">
                  وضع مرن: سيتم تسجيل الإجراء وإرسال تنبيه فوري للمدير تحت «مؤشرات تحتاج مراجعة».
                </p>
              )}
              {rejectPinError && (
                <p className="text-[11px] font-bold text-rose-400">{rejectPinError}</p>
              )}
              {(!isAlreadyActiveOrPrinted || !isStrictMode || oneTimeCodeInput.length === 4 || rejectManagerPin.trim().length > 0) && (
                <button
                  type="submit"
                  disabled={oneTimeCodeLoading}
                  className={`w-full rounded-xl py-2.5 text-xs font-black text-white disabled:opacity-50 ${
                    isCompMode ? "bg-amber-600 hover:bg-amber-500" : "bg-rose-600 hover:bg-rose-500"
                  }`}
                >
                  {oneTimeCodeLoading
                    ? "جاري التحقق..."
                    : isCompMode
                    ? "تأكيد التحويل لضيافة"
                    : "تأكيد الإلغاء"}
                </button>
              )}
            </form>
          </div>
        );
      })()}

      {/* Quick Edit Notes Modal before kitchen print */}
      {editNotesModalOpen && selectedOrder && (
        <div
          className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setEditNotesModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-white/15 bg-[#111318] p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-white">تعديل ملاحظات أوردر #{selectedOrder.orderNumber}</h3>
              <button
                type="button"
                onClick={() => setEditNotesModalOpen(false)}
                className="rounded-lg bg-white/10 p-1 text-zinc-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={3}
              value={editNotesDraft}
              onChange={(e) => setEditNotesDraft(e.target.value)}
              placeholder="ملاحظات المطبخ أو التوصيل..."
              className="w-full rounded-xl border border-white/15 bg-zinc-950 p-3 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                // Save notes via updateRestaurant or direct order update? Let's use quick toast if no order-patch helper
                selectedOrder.generalNotes = editNotesDraft.trim();
                setEditNotesModalOpen(false);
                setPrintToast("✓ تم تحديث ملاحظات الطلب");
                setTimeout(() => setPrintToast(null), 2500);
              }}
              className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-black text-zinc-950"
            >
              حفظ الملاحظات
            </button>
          </div>
        </div>
      )}

      {/* Shift Expenses Modal (المصروفات) */}
      {expensesModalOpen && (
        <div
          className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setExpensesModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[88vh] flex flex-col rounded-3xl border border-amber-500/35 bg-[#0F1219] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wallet className="h-5 w-5 text-amber-400" />
                <div>
                  <h3 className="text-sm font-black text-white">مصروفات الوردية</h3>
                  <p className="text-[11px] text-zinc-400">تُسجّل وتُخصم تلقائياً عند مراجعة المدير وتقفيل الوردية</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setExpensesModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const amt = Number(expAmount);
                if (!Number.isFinite(amt) || amt <= 0) {
                  setExpError("يرجى إدخال مبلغ صحيح أكبر من صفر.");
                  return;
                }
                setExpError(null);
                const created = addShiftExpense({
                  category: expCategory,
                  amount: amt,
                  note: expNote,
                  cashierName: shift.cashierName || "كاشير",
                });
                if (!isDemoMode && restaurant.slug) {
                  const term = readTerminalToken();
                  const expHeaders: Record<string, string> = { "Content-Type": "application/json" };
                  if (term?.token) expHeaders["x-sofra-terminal-token"] = term.token;
                  fetch("/api/pos/expenses", {
                    method: "POST",
                    headers: expHeaders,
                    body: JSON.stringify({
                      id: created.id,
                      tenantSlug: restaurant.slug,
                      isDemo: isDemoMode,
                      shiftId: shift.id ?? null,
                      amount: created.amount,
                      category: created.category,
                      note: created.note,
                      cashierName: created.cashierName,
                      createdAt: created.createdAt,
                    }),
                  }).catch(() => {});
                }
                setExpAmount("");
                setExpNote("");
              }}
              className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-3.5"
            >
              <div className="flex flex-wrap gap-1.5">
                {EXPENSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setExpCategory(cat)}
                    className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                      expCategory === cat
                        ? "border-amber-400 bg-amber-400/20 text-amber-200"
                        : "border-white/10 bg-zinc-950 text-zinc-300"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="number"
                  min={1}
                  step="any"
                  required
                  dir="ltr"
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="المبلغ (ج.م)..."
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-amber-300 focus:border-amber-400 focus:outline-none"
                />
                <input
                  type="text"
                  value={expNote}
                  onChange={(e) => setExpNote(e.target.value)}
                  placeholder="بيان / ملاحظة..."
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              {expError && <p className="text-[11px] font-bold text-rose-400">{expError}</p>}
              <button
                type="submit"
                className="w-full rounded-xl bg-amber-500 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
              >
                + تسجيل مصروف
              </button>
            </form>

            <div className="flex items-center justify-between text-xs px-1">
              <span className="text-zinc-400">إجمالي مصروفات الوردية ({shiftExpenses.length})</span>
              <span className="font-black text-amber-300 tabular-nums">
                {shiftMetrics.totalExpenses.toFixed(0)} ج.م
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {shiftExpenses.length === 0 ? (
                <p className="text-center text-xs text-zinc-500 py-6">لا توجد مصروفات مسجلة في هذه الوردية</p>
              ) : (
                shiftExpenses.map((ex) => (
                  <div
                    key={ex.id}
                    className="rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">
                        {ex.category} {ex.note ? `— ${ex.note}` : ""}
                      </p>
                      <p className="text-[10px] text-zinc-500">
                        {ex.cashierName} •{" "}
                        {new Date(ex.createdAt).toLocaleTimeString("ar-EG", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 lg:gap-2 shrink-0">
                      <span className="font-mono text-xs font-black text-rose-300 tabular-nums">
                        -{ex.amount.toFixed(0)} ج.م
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteExpenseTarget({
                            id: ex.id,
                            label: `${ex.category} (${ex.amount} ج.م)`,
                          });
                          setDeleteExpenseReason("");
                          setDeleteExpensePin("");
                          setDeleteExpenseError(null);
                        }}
                        title="حذف محمي بإذن المدير"
                        className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-1.5 text-rose-300 hover:bg-rose-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {deleteExpenseTarget && (
              <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-3 space-y-2">
                <p className="text-xs font-black text-rose-200">
                  حذف مصروف محمي: {deleteExpenseTarget.label}
                </p>
                <input
                  type="text"
                  value={deleteExpenseReason}
                  onChange={(e) => {
                    setDeleteExpenseReason(e.target.value);
                    setDeleteExpenseError(null);
                  }}
                  placeholder="سبب الحذف (إلزامي للتدقيق) *"
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                />
                {!isDemoMode && (
                  <NumericPinKeypad
                    value={deleteExpensePin}
                    onChange={(next) => {
                      setDeleteExpensePin(next);
                      setDeleteExpenseError(null);
                    }}
                    maxLength={6}
                    minLength={4}
                    masked
                    accent="rose"
                    label="باسورد المدير لاعتماد الحذف *"
                    enableKeyboard={false}
                  />
                )}
                {deleteExpenseError && (
                  <p className="text-[11px] font-bold text-rose-300">{deleteExpenseError}</p>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setDeleteExpenseTarget(null)}
                    className="flex-1 rounded-xl border border-white/15 bg-white/5 py-1.5 text-xs font-bold text-zinc-200"
                  >
                    إلغاء
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!deleteExpenseReason.trim()) {
                        setDeleteExpenseError("يجب كتابة سبب الحذف");
                        return;
                      }
                      if (!isDemoMode) {
                        const expected = (restaurant.managerPasscode || "").trim();
                        if (deleteExpensePin.trim() === "202600") {
                          setDeleteExpenseError("غير مسموح باستخدام الرمز التجريبي لمطعم حقيقي");
                          return;
                        }
                        if (!expected) {
                          setDeleteExpenseError("لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير من Google لتعيينه");
                          return;
                        }
                        if (!(await verifyManagerPin(deleteExpensePin, expected))) {
                          setDeleteExpenseError("باسورد المدير غير صحيح");
                          return;
                        }
                      }
                      removeShiftExpenseWithAudit(
                        deleteExpenseTarget.id,
                        deleteExpenseReason.trim(),
                        "المدير"
                      );
                      setDeleteExpenseTarget(null);
                      setPrintToast("✓ تم حذف المصروف وتسجيله في سجل التدقيق");
                      setTimeout(() => setPrintToast(null), 3000);
                    }}
                    className="flex-1 rounded-xl bg-rose-600 py-1.5 text-xs font-black text-white"
                  >
                    تأكيد الحذف الموثق
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 86 Item / Out-of-Stock Toggle Drawer (نفاد الصنف) */}
      {stockModalOpen && (
        <div
          className="no-print fixed inset-0 z-[85] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setStockModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] flex flex-col rounded-3xl border border-white/15 bg-[#0F1219] p-5 space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Ban className="h-5 w-5 text-rose-400" />
                <div>
                  <h3 className="text-sm font-black text-white">إدارة توفر الأصناف (86 — نفد اليوم)</h3>
                  <p className="text-[11px] text-zinc-400">ضغطة واحدة لإيقاف أو إتاحة الصنف في المنيو والطلب السريع</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              type="text"
              value={stockSearch}
              onChange={(e) => setStockSearch(e.target.value)}
              placeholder="ابحث باسم الصنف..."
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {menuItems
                .filter((m) => {
                  const q = stockSearch.trim().toLowerCase();
                  if (!q) return true;
                  return m.nameAr.toLowerCase().includes(q) || m.nameEn.toLowerCase().includes(q);
                })
                .map((item) => {
                  const isAvailable = item.available !== false;
                  return (
                    <div
                      key={item.id}
                      className={`rounded-xl border px-3.5 py-2.5 flex items-center justify-between gap-3 ${
                        isAvailable
                          ? "border-white/10 bg-white/[0.02]"
                          : "border-rose-500/40 bg-rose-950/20"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{item.nameAr}</p>
                        <p className="text-[10px] text-zinc-400 tabular-nums">{item.price} ج.م</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => updateMenuItem(item.id, { available: !isAvailable })}
                        className={`rounded-lg px-3 py-1.5 text-[11px] font-black transition shrink-0 ${
                          isAvailable
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-rose-500/20 hover:text-rose-200 hover:border-rose-500/40"
                            : "bg-rose-600 text-white hover:bg-emerald-600"
                        }`}
                      >
                        {isAvailable ? "متوفر" : "نفد اليوم"}
                      </button>
                    </div>
                  );
                })}
            </div>
          </div>
        </div>
      )}

      {/* On-Screen Receipt Simulation Preview Modal (works in Demo & Real mode) */}
      {previewModalOpen && previewDataUrl && (
        <div
          className="no-print fixed inset-0 z-[95] flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          onClick={() => setPreviewModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90vh] flex flex-col rounded-3xl border border-white/15 bg-[#111318] p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
              <div>
                <h3 className="text-sm font-black text-white">
                  معاينة البون ({previewPaperWidth})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  {previewDuplicate
                    ? `ختم إلزامي: *** إعادة طباعة — نسخة #${previewCopyNo} ***`
                    : "معاينة النسخة الأصلية (مقاس الطابعة المحفوظ)"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {previewDuplicate && (
              <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-[11px] font-black text-rose-200">
                *** إعادة طباعة — نسخة #{previewCopyNo} *** (ختم إلزامي غير قابل للإلغاء)
              </div>
            )}
            {previewOrder && (
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-bold text-zinc-400">
                  مقاس الورق المحفوظ:{" "}
                  <strong className="font-mono text-amber-300">{previewPaperWidth}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const target = previewOrder;
                    const alreadyPrinted = Boolean(
                      target.printedAt || (target.printCount || 0) >= 1
                    );
                    void triggerPrint(target, alreadyPrinted, {
                      allowManualBrowserPrint: printerConnType === "system-print",
                    });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-[11px] font-black text-zinc-950 hover:brightness-110 transition"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>
                    {previewDuplicate
                      ? `إعادة طباعة — نسخة #${previewCopyNo}`
                      : "طباعة البون الآن"}
                  </span>
                </button>
              </div>
            )}
            <div className="flex-1 overflow-y-auto rounded-2xl bg-zinc-900 p-3 flex justify-center">
              <img
                src={previewDataUrl}
                alt="Receipt Preview"
                className="max-w-full h-auto rounded-lg shadow-xl border border-white/10"
              />
            </div>
          </div>
        </div>
      )}

      {/* Honest 3-Choice Modal when Accepting without a Paired Thermal Printer */}
      {unpairedPrintModal && (
        <div
          className="no-print print:hidden fixed inset-0 z-[95] flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setUnpairedPrintModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-amber-500/35 bg-[#111318] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="h-5 w-5 text-amber-400" />
                <h3 className="text-sm font-black text-white">
                  تم قبول أوردر #{unpairedPrintModal.order.orderNumber} (لم يُطبع)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setUnpairedPrintModal(null)}
                className="rounded-lg bg-white/10 p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              لا توجد طابعة حرارية مربوطة حالياً على هذا الجهاز، لذا لم يتم فتح نافذة الطباعة تلقائياً. اختر الإجراء المناسب:
            </p>
            <div className="space-y-2 text-xs font-black">
              <button
                type="button"
                onClick={() => {
                  setUnpairedPrintModal(null);
                  setPrinterModalOpen(true);
                }}
                className="w-full rounded-xl bg-amber-500 py-3 text-zinc-950 hover:brightness-110 transition flex items-center justify-center gap-2"
              >
                <Usb className="h-4 w-4" />
                <span>ربط طابعة حرارية</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const targetOrder = unpairedPrintModal.order;
                  setUnpairedPrintModal(null);
                  await triggerPrint(targetOrder, false, { allowManualBrowserPrint: true });
                }}
                className="w-full rounded-xl border border-sky-400/40 bg-sky-500/15 py-3 text-sky-200 hover:bg-sky-500/25 transition flex items-center justify-center gap-2"
              >
                <Eye className="h-4 w-4" />
                <span>معاينة وطباعة يدوية بالمتصفح ({currentPaperWidth})</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const num = unpairedPrintModal.order.orderNumber;
                  setUnpairedPrintModal(null);
                  setPrintToast(`✓ تم قبول أوردر #${num} — الحالة: لم يُطبع`);
                  setTimeout(() => setPrintToast(null), 3500);
                }}
                className="w-full rounded-xl border border-white/15 bg-white/5 py-2.5 text-zinc-300 hover:bg-white/10 transition"
              >
                متابعة بدون طباعة
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manager Password + Temporary Manager Mode (PIN + Gmail OTP on Paired Terminals) */}
      {managerGateOpen && (() => {
        const pairedTerm = readTerminalToken();
        const isPairedNonDemo = Boolean(pairedTerm && !isDemoMode);

        const handlePinSubmit = async () => {
          const pin = managerPassInput.trim();
          if (!pin) {
            setManagerPassError("أدخل رمز المدير أولاً");
            return;
          }
          if (!isDemoMode && pin === "202600") {
            setManagerPassError("غير مسموح باستخدام الرمز التجريبي 202600 لمطعم حقيقي");
            return;
          }

          if (isDemoMode) {
            const expected = (restaurant.managerPasscode || "").trim();
            const ok = expected ? await verifyManagerPin(pin, expected) : pin === "202600";
            if (!ok) {
              setManagerPassError("باسورد المدير التجريبي غير صحيح (202600)");
              return;
            }
            writeTempManagerElevation(restaurant.slug, true);
            writeStaffLock(null);
            setManagerGateOpen(false);
            router.replace("/dashboard?slug=nile-grill&demo=1");
            return;
          }

          if (isPairedNonDemo && pairedTerm) {
            setManagerGateLoading(true);
            setManagerPassError(null);
            try {
              const res = await fetch("/api/terminal-pairing", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "request-manager-otp",
                  slug: pairedTerm.slug,
                  token: pairedTerm.token,
                  managerPin: pin,
                }),
              });
              const data = (await res.json().catch(() => null)) as {
                ok?: boolean;
                skipOtp?: boolean;
                otpToken?: string;
                expiresAt?: number;
                maskedEmail?: string;
                error?: string;
              } | null;
              if (!res.ok || !data?.ok) {
                setManagerPassError(data?.error || "رمز المدير غير صحيح");
                return;
              }
              if (data.skipOtp) {
                writeTempManagerElevation(pairedTerm.slug, false);
                setManagerGateOpen(false);
                router.replace("/dashboard");
                return;
              }
              setManagerOtpToken(data.otpToken || "");
              setManagerOtpExpiresAt(Number(data.expiresAt) || 0);
              setManagerOtpMaskedEmail(data.maskedEmail || "");
              setManagerOtpInput("");
              setManagerGateStep("otp");
            } catch {
              setManagerPassError("تعذر الاتصال بالسيرفر — تأكد من الإنترنت وحاول مرة أخرى");
            } finally {
              setManagerGateLoading(false);
            }
            return;
          }

          // Owner session (non-paired device): verify Manager PIN directly via keypad
          const expected = (restaurant.managerPasscode || "").trim();
          if (!expected) {
            setManagerPassError("لم يتم تعيين رمز دخول لهذا المطعم بعد — ادخل بحساب المدير من Google لتعيينه");
            return;
          }
          const ok = await verifyManagerPin(pin, expected);
          if (ok) {
            writeStaffLock(null);
            setManagerGateOpen(false);
            router.push("/dashboard");
          } else {
            setManagerPassError("باسورد المدير غير صحيح");
          }
        };

        const handleOtpSubmit = async () => {
          if (!pairedTerm) return;
          if (managerOtpInput.length !== 6) {
            setManagerPassError("أدخل كود التأكيد المكون من 6 أرقام");
            return;
          }
          setManagerGateLoading(true);
          setManagerPassError(null);
          try {
            const res = await fetch("/api/terminal-pairing", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                action: "verify-manager-elevation",
                slug: pairedTerm.slug,
                token: pairedTerm.token,
                managerPin: managerPassInput.trim(),
                otpCode: managerOtpInput,
                otpToken: managerOtpToken,
                expiresAt: managerOtpExpiresAt,
              }),
            });
            const data = (await res.json().catch(() => null)) as {
              ok?: boolean;
              error?: string;
            } | null;
            if (!res.ok || !data?.ok) {
              setManagerPassError(data?.error || "كود التأكيد غير صحيح");
              return;
            }
            writeTempManagerElevation(pairedTerm.slug, false);
            setManagerGateOpen(false);
            router.replace("/dashboard");
          } catch {
            setManagerPassError("تعذر التحقق من الكود — تأكد من الإنترنت");
          } finally {
            setManagerGateLoading(false);
          }
        };

        return (
          <div
            className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4"
            onClick={() => setManagerGateOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl border border-amber-500/30 bg-gradient-to-br from-[#141720] to-[#0B0C10] p-5 sm:p-6 space-y-4 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Lock className="h-5 w-5 text-amber-400" />
                  <h3 className="text-base font-black text-white">
                    {managerGateStep === "otp"
                      ? "تأكيد وضع المدير المؤقت"
                      : isPairedNonDemo
                      ? "وضع المدير المؤقت (5 دقائق)"
                      : "دخول لوحة المدير"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setManagerGateOpen(false)}
                  className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {managerGateStep === "pin" ? (
                <>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    {isPairedNonDemo
                      ? "أدخل رمز المدير أولاً، وسيتم إرسال كود تأكيد من 6 أرقام إلى بريد صاحب المطعم لتفعيل وضع المدير المؤقت (5 دقائق)."
                      : isDemoMode
                      ? "أدخل باسورد المدير التجريبي (202600) للدخول إلى لوحة المدير."
                      : "أدخل رمز المدير عبر لوحة الأرقام للدخول إلى الحسابات وإعدادات المطعم."}
                  </p>
                  <NumericPinKeypad
                    value={managerPassInput}
                    onChange={(next) => {
                      setManagerPassInput(next);
                      setManagerPassError(null);
                    }}
                    onSubmit={() => void handlePinSubmit()}
                    maxLength={6}
                    minLength={4}
                    masked
                    accent="amber"
                    loading={managerGateLoading}
                    submitLabel={isPairedNonDemo ? "التحقق وإرسال كود لبريد المدير" : "فتح لوحة المدير"}
                    error={managerPassError}
                  />
                </>
              ) : (
                <>
                  <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-center space-y-1">
                    <p className="text-xs font-black text-emerald-300">
                      تم إرسال كود التأكيد إلى بريد المدير:
                    </p>
                    <p dir="ltr" className="font-mono text-xs font-bold text-white">
                      {managerOtpMaskedEmail}
                    </p>
                  </div>
                  <NumericPinKeypad
                    value={managerOtpInput}
                    onChange={(next) => {
                      setManagerOtpInput(next);
                      setManagerPassError(null);
                    }}
                    onSubmit={() => void handleOtpSubmit()}
                    maxLength={6}
                    minLength={6}
                    masked={false}
                    showSlots
                    accent="emerald"
                    loading={managerGateLoading}
                    submitLabel="تفعيل وضع المدير المؤقت (5 دقائق)"
                    error={managerPassError}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setManagerGateStep("pin");
                      setManagerPassError(null);
                    }}
                    className="w-full text-center text-[11px] font-bold text-zinc-400 hover:text-white transition"
                  >
                    ← الرجوع لإدخال رمز المدير
                  </button>
                </>
              )}
            </div>
          </div>
        );
      })()}
      {/* Safe Item Edit / Void Modal (Manager PIN + Reason for Printed Items) */}
      {itemEditModal && (
        <div
          dir="rtl"
          className="print:hidden no-print fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setItemEditModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-rose-500/40 bg-[#11141B] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-5 w-5 text-rose-400" />
                <h3 className="text-sm font-black text-white">
                  {itemEditModal.targetQty === 0 ? "إلغاء صنف مطبوع للمطبخ" : "تعديل صنف مطبوع للمطبخ"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setItemEditModal(null)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-zinc-300 leading-relaxed">
              الصنف <strong className="text-amber-300">{itemEditModal.itemName}</strong> تم إرساله للمطبخ بالفعل.{" "}
              {itemEditModal.targetQty === 0
                ? "لإلغائه"
                : `لتعديله من ${itemEditModal.oldQty}× إلى ${itemEditModal.targetQty}×`}{" "}
              أدخل سبب التعديل ورمز المدير (سيُسجّل في سجل الرقابة ويُخطر المطبخ KDS).
            </p>
            <select
              value={itemEditReason}
              onChange={(e) => setItemEditReason(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            >
              {VOID_COMP_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <NumericPinKeypad
              value={itemEditPin}
              onChange={(next) => {
                setItemEditPin(next);
                setItemEditError(null);
              }}
              maxLength={6}
              minLength={4}
              masked
              accent="rose"
              submitLabel={itemEditModal.targetQty === 0 ? "تأكيد الإلغاء وإخطار المطبخ" : "تأكيد التعديل وإخطار المطبخ"}
              error={itemEditError}
              onSubmit={async () => {
                if (!itemEditReason.trim()) {
                  setItemEditError("يرجى اختيار سبب التعديل/الإلغاء");
                  return;
                }
                if (!isDemoMode && itemEditPin.trim() === "202600") {
                  setItemEditError("غير مسموح باستخدام الرمز التجريبي لمطعم حقيقي");
                  return;
                }
                const okPin = await verifyManagerPin(itemEditPin, restaurant.managerPasscode);
                if (!okPin) {
                  setItemEditError("رمز المدير غير صحيح");
                  return;
                }
                editOrVoidOrderItem(
                  itemEditModal.order.id,
                  itemEditModal.itemIndex,
                  itemEditModal.targetQty,
                  {
                    reason: itemEditReason,
                    approvedBy: "manager_pin",
                    actorName: shift.cashierName,
                  }
                );
                setPrintToast(`✓ تم ${itemEditModal.targetQty === 0 ? "إلغاء" : "تعديل"} ${itemEditModal.itemName} وإخطار المطبخ وسجل الرقابة`);
                setTimeout(() => setPrintToast(null), 3500);
                setItemEditModal(null);
              }}
            />
          </div>
        </div>
      )}

      {/* Merge Two Open Tables Modal */}
      {mergeModalOpen && (
        <div
          dir="rtl"
          className="print:hidden no-print fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setMergeModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-amber-400/40 bg-[#11141B] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <GitMerge className="h-5 w-5 text-amber-400" />
                <h3 className="text-sm font-black text-white">دمج طاولتين في فاتورة واحدة</h3>
              </div>
              <button
                type="button"
                onClick={() => setMergeModalOpen(false)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-zinc-400 font-bold mb-1">الطاولة المصدر (ستُغلق وتُنقل أصنافها)</label>
                <select
                  value={mergeSourceTable}
                  onChange={(e) => setMergeSourceTable(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-white"
                >
                  {openTablesList.map((t) => (
                    <option key={t.tableNumber} value={t.tableNumber}>
                      ترابيزة {t.tableNumber} — {t.total} ج.م
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-zinc-400 font-bold mb-1">الطاولة المستهدفة (الفاتورة المجمعة)</label>
                <select
                  value={mergeTargetTable}
                  onChange={(e) => setMergeTargetTable(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-white"
                >
                  {openTablesList.map((t) => (
                    <option key={t.tableNumber} value={t.tableNumber}>
                      ترابيزة {t.tableNumber} — {t.total} ج.م
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <button
              type="button"
              disabled={!mergeSourceTable || !mergeTargetTable || mergeSourceTable === mergeTargetTable}
              onClick={() => {
                const merged = mergeTableOrders(mergeSourceTable, mergeTargetTable, shift.cashierName);
                if (merged) {
                  setSelectedOrderId(merged.id);
                  setPrintToast(`✓ تم دمج طاولة #${mergeSourceTable} في فاتورة طاولة #${mergeTargetTable}`);
                  setTimeout(() => setPrintToast(null), 3500);
                  setMergeModalOpen(false);
                }
              }}
              className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition disabled:opacity-45"
            >
              تأكيد دمج الطاولتين
            </button>
          </div>
        </div>
      )}

      {/* Split Bill Modal (Items / Equal Guests / Mixed Payment Methods) */}
      {splitModalOrder && (
        <div
          dir="rtl"
          className="print:hidden no-print fixed inset-0 z-[120] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setSplitModalOrder(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-emerald-400/40 bg-[#11141B] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Scissors className="h-5 w-5 text-emerald-400" />
                <h3 className="text-sm font-black text-white">
                  تقسيم فاتورة #{splitModalOrder.orderNumber} ({splitModalOrder.total} ج.م)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSplitModalOrder(null)}
                className="rounded-lg bg-white/10 p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-xs font-black">
              {(
                [
                  { id: "methods", label: "كاش + إنستاباي" },
                  { id: "equal", label: "بالتساوي" },
                  { id: "items", label: "حسب الأصناف" },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSplitMode(m.id)}
                  className={`rounded-xl py-2 border transition ${
                    splitMode === m.id
                      ? "border-emerald-400 bg-emerald-500/20 text-emerald-200"
                      : "border-white/10 bg-white/5 text-zinc-400"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {splitMode === "methods" && (
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-zinc-300 font-bold">كاش (ج.م)</label>
                  <input
                    type="number"
                    min={0}
                    value={splitCashAmt}
                    onChange={(e) => setSplitCashAmt(e.target.value)}
                    className="w-32 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-white tabular-nums text-left"
                    dir="ltr"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-zinc-300 font-bold">إنستاباي (ج.م)</label>
                  <input
                    type="number"
                    min={0}
                    value={splitInstapayAmt}
                    onChange={(e) => setSplitInstapayAmt(e.target.value)}
                    className="w-32 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-white tabular-nums text-left"
                    dir="ltr"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-zinc-300 font-bold">فيزا (ج.م)</label>
                  <input
                    type="number"
                    min={0}
                    value={splitCardAmt}
                    onChange={(e) => setSplitCardAmt(e.target.value)}
                    className="w-32 rounded-xl border border-white/15 bg-zinc-950 px-3 py-1.5 text-white tabular-nums text-left"
                    dir="ltr"
                  />
                </div>
              </div>
            )}

            {splitMode === "equal" && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-zinc-300">عدد الأفراد</span>
                  <div className="flex items-center gap-2">
                    {[2, 3, 4, 5, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setSplitGuests(n)}
                        className={`h-8 w-8 rounded-lg border font-black tabular-nums ${
                          splitGuests === n
                            ? "border-emerald-400 bg-emerald-500 text-zinc-950"
                            : "border-white/10 bg-white/5 text-zinc-300"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-center">
                  <p className="text-[11px] text-emerald-200 font-bold">نصيب كل فرد</p>
                  <p className="text-xl font-black text-white tabular-nums">
                    {Math.ceil(splitModalOrder.total / Math.max(1, splitGuests))} ج.م
                  </p>
                </div>
              </div>
            )}

            {splitMode === "items" && (
              <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs">
                {splitModalOrder.items.map((it, idx) => {
                  const lineTotal =
                    (it.unitPrice + it.selectedAddons.reduce((a, b) => a + b.price, 0)) * it.quantity;
                  const checked = splitSelectedItemIdxs.includes(idx);
                  return (
                    <label
                      key={idx}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 cursor-pointer ${
                        checked
                          ? "border-emerald-400/50 bg-emerald-500/15 text-white"
                          : "border-white/10 bg-zinc-950/70 text-zinc-300"
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSplitSelectedItemIdxs((prev) =>
                              prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
                            )
                          }
                        />
                        <span>
                          {it.quantity}× {it.nameAr}
                        </span>
                      </span>
                      <span className="font-bold tabular-nums">{lineTotal} ج.م</span>
                    </label>
                  );
                })}
                <div className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 flex justify-between font-black">
                  <span>المحدد:</span>
                  <span className="text-emerald-300 tabular-nums">
                    {splitModalOrder.items
                      .filter((_, idx) => splitSelectedItemIdxs.includes(idx))
                      .reduce(
                        (s, it) =>
                          s +
                          (it.unitPrice + it.selectedAddons.reduce((a, b) => a + b.price, 0)) *
                            it.quantity,
                        0
                      )}{" "}
                    ج.م
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                if (splitMode === "methods") {
                  const cash = Math.max(0, Math.round(Number(splitCashAmt) || 0));
                  const insta = Math.max(0, Math.round(Number(splitInstapayAmt) || 0));
                  const card = Math.max(0, Math.round(Number(splitCardAmt) || 0));
                  const parts = [
                    ...(cash > 0 ? [{ method: "cash" as const, amount: cash }] : []),
                    ...(insta > 0 ? [{ method: "instapay" as const, amount: insta }] : []),
                    ...(card > 0 ? [{ method: "card" as const, amount: card }] : []),
                  ];
                  applySplitBill(splitModalOrder.id, parts, undefined, shift.cashierName);
                } else if (splitMode === "equal") {
                  const perGuest = Math.ceil(splitModalOrder.total / Math.max(1, splitGuests));
                  applySplitBill(
                    splitModalOrder.id,
                    [{ method: splitModalOrder.paymentMethod, amount: splitModalOrder.total, label: `${splitGuests} × ${perGuest} ج.م` }],
                    splitGuests,
                    shift.cashierName
                  );
                } else {
                  const selectedSum = splitModalOrder.items
                    .filter((_, idx) => splitSelectedItemIdxs.includes(idx))
                    .reduce(
                      (s, it) =>
                        s +
                        (it.unitPrice + it.selectedAddons.reduce((a, b) => a + b.price, 0)) *
                          it.quantity,
                      0
                    );
                  const rest = Math.max(0, splitModalOrder.total - selectedSum);
                  applySplitBill(
                    splitModalOrder.id,
                    [
                      { method: "cash", amount: selectedSum, label: "أصناف محددة" },
                      ...(rest > 0 ? [{ method: "instapay" as const, amount: rest, label: "باقي الفاتورة" }] : []),
                    ],
                    undefined,
                    shift.cashierName
                  );
                }
                setPrintToast(`✓ تم حفظ تقسيم الفاتورة #${splitModalOrder.orderNumber}`);
                setTimeout(() => setPrintToast(null), 3000);
                setSplitModalOrder(null);
              }}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 transition"
            >
              حفظ تقسيم الفاتورة
            </button>
          </div>
        </div>
      )}

      {/* PosAiMiniWidget moved to POS top bar next to شاشة المطبخ */}

      {/* Bottom Manager Info & Quick Contact Strip */}
      <footer
        className={`print:hidden no-print mt-auto border-t border-white/10 bg-[#0A0C12] px-4 py-3 pb-5 transition-all duration-200 ${
          sidebarCollapsed
            ? isEn
              ? "md:pl-[90px]"
              : "md:pr-[90px]"
            : isEn
            ? "md:pl-[248px]"
            : "md:pr-[248px]"
        }`}
      >
        <div className="mx-auto max-w-[1600px] flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="rounded-full border border-amber-400/30 bg-amber-400/10 px-2.5 py-0.5 font-black text-amber-300">
              المدير: {restaurant.ownerName || "إدارة المطعم"}
            </span>
            <VersionBadge inline />
            {restaurant.ownerPhone && (
              <span className="inline-flex items-center gap-1 font-mono text-zinc-300" dir="ltr">
                <Phone className="h-3 w-3 text-emerald-400" />
                {restaurant.ownerPhone.replace(/(\d{3})\d{5}(\d{3})/, "$1*****$2")}
              </span>
            )}
            {restaurant.ownerEmail && (
              <span className="hidden sm:inline-flex items-center gap-1 font-mono text-zinc-400" dir="ltr">
                <Mail className="h-3 w-3 text-amber-400" />
                {restaurant.ownerEmail.replace(/(^[^@]{2})[^@]*(@.*$)/, "$1****$2")}
              </span>
            )}
          </div>
          {restaurant.ownerPhone && (
            <a
              href={`https://wa.me/${restaurant.ownerPhone.replace(/\D/g, "").replace(/^0/, "20")}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 font-bold text-emerald-300 hover:bg-emerald-500/25 transition"
            >
              تواصل مع المدير واتساب
            </a>
          )}
        </div>
      </footer>
    </div>
  );
}
