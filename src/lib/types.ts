export type FontFamilyKey = "cairo" | "tajawal" | "ibm" | "readex";
export type MenuTemplateKey = "modern-dark" | "classic-light" | "street-fast";
export type KitchenMode = "printer-only" | "kds";
export type OrderType = "dine-in" | "delivery" | "takeaway";
export type OrderStatus = "pending" | "accepted" | "preparing" | "ready" | "completed" | "rejected";
export type PaymentMethod = "cash" | "instapay" | "card";
export type PlanTier = "free" | "growth" | "business";
export type StaffRole = "cashier" | "kitchen" | "manager";

/**
 * Normalizes legacy or display plan identifiers ("ULTRA", "ultra", "business")
 * to the canonical internal/DB PlanTier ("free" | "growth" | "business").
 */
export function normalizePlanTier(raw?: string | null): PlanTier {
  const val = (raw || "").trim().toLowerCase();
  if (val === "ultra" || val === "business" || val === "سُفرة ultra" || val === "سفرة ultra") {
    return "business";
  }
  if (val === "pro" || val === "growth" || val === "سُفرة pro" || val === "سفرة pro") {
    return "growth";
  }
  return "free";
}

/**
 * Returns the unified user-facing plan name ("ULTRA" instead of legacy "business").
 */
export function formatPlanDisplayName(raw?: string | null, withBrand = false): string {
  const tier = normalizePlanTier(raw);
  if (tier === "business") return withBrand ? "سُفرة ULTRA" : "ULTRA";
  if (tier === "growth") return withBrand ? "سُفرة PRO" : "PRO";
  return withBrand ? "Sofra-Starter" : "Starter";
}

export interface StaffPermissions {
  canOpenCloseStore?: boolean;
  canAcceptRejectOrders?: boolean;
  canRefundOrCancel?: boolean;
  canViewZReport?: boolean;
  canEditMenuAvailability?: boolean;
}

export interface StaffAccount {
  id: string;
  name: string;
  username: string;
  password: string;
  role: StaffRole;
  active: boolean;
  isOnline?: boolean;
  permissions?: StaffPermissions;
}

export interface ScreenPins {
  pos: string;
  kds: string;
  queue: string;
}

export interface AddonOption {
  id: string;
  nameAr: string;
  nameEn: string;
  price: number;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  price: number;
  image: string;
  available: boolean;
  isPopular?: boolean;
  isUpsell?: boolean;
  isQuickAddOn?: boolean;
  calories?: number;
  prepMinutes?: number;
  addons: AddonOption[];
}

export interface MenuCategory {
  id: string;
  nameAr: string;
  nameEn: string;
  icon: string;
  active?: boolean;
}

export interface DeliveryZone {
  id: string;
  nameAr: string;
  nameEn: string;
  fee: number;
}

export interface PromoCode {
  code: string;
  discountPercent: number;
  description?: string;
  active: boolean;
}

export interface HourlyRoomConfig {
  id: string;
  nameAr: string;
  nameEn?: string;
  hourlyRate: number;
  active?: boolean;
}

export interface HourlyRoomSession {
  roomId: string;
  roomNameAr: string;
  hourlyRate: number;
  status: "idle" | "running" | "paused";
  startedAt?: number;
  accumulatedMs: number;
  pausedAt?: number;
  linkedOrderId?: string;
}

export interface OrderSplitPayment {
  method: PaymentMethod;
  amount: number;
  label?: string;
}

export interface AuditLogRecord {
  id: string;
  action: "item_void" | "item_edit" | "table_merge" | "bill_split" | "room_settle" | "reprint";
  orderId?: string;
  orderNumber?: number;
  tableNumber?: number;
  itemName?: string;
  detail: string;
  reason: string;
  actorName: string;
  approvedBy: "cashier" | "manager_pin";
  at: number;
}

export interface RestaurantConfig {
  slug: string;
  nameAr: string;
  nameEn: string;
  taglineAr: string;
  taglineEn: string;
  city: string;
  logoText: string;
  logoUrl?: string;
  bannerUrl: string;
  primaryColor: string;
  fontFamily: FontFamilyKey;
  template: MenuTemplateKey;
  cardStyle?: "glass" | "rounded" | "sharp";
  showCalories?: boolean;
  animatedEmojis?: boolean;
  kitchenMode: KitchenMode;
  operatingMode?: "fast" | "kds";
  autoPrintOnConfirm?: boolean;
  cancellationMode?: "flexible" | "strict";
  auditWatermarkOnReprint?: boolean;
  plan: PlanTier;
  subscriptionMonths?: number;
  subscriptionEndsAt?: number;
  ownerName?: string;
  ownerEmail?: string;
  ownerEmailVerified?: boolean;
  authProvider?: string;
  ownerPhone?: string;
  ownerPassword?: string;
  isSuspended?: boolean;
  featureOverrides?: {
    ai?: boolean;
    receipt?: boolean;
    promos?: boolean;
    delivery?: boolean;
    kds?: boolean;
    queue?: boolean;
    extraTables?: number;
    extraItems?: number;
    overrideExpiresAt?: number;
    [key: string]: unknown;
  };
  /** Grandfathered plan snapshot captured when admin saves plan edits with "new_only" */
  planSnapshot?: {
    plan: PlanTier;
    capturedAt: number;
    rule: Record<string, unknown>;
  };
  /** Bumped when owner revokes all active cashier/device sessions */
  sessionVersion?: number;
  usage?: {
    monthKey: string;
    aiImagesUsed: number;
    aiChatUsed: number;
    otpUsed: number;
    topUpAiImages?: number;
    topUpAiChat?: number;
    topUpOtp?: number;
  };
  directNotice?: {
    message: string;
    createdAt: number;
    read?: boolean;
  };
  referredByCode?: string;
  isOpen: boolean;
  is_demo?: boolean;
  allowCashierStoreToggle?: boolean;
  deliveryPaused?: boolean;
  delivery_paused?: boolean;
  allowCashierDeliveryToggle?: boolean;
  orderDelayAlertMinutes?: number;
  prepSlaMinutes?: number;
  autoCloseWhenShiftClosed?: boolean;
  managerPasscode?: string;
  cancelMode?: string;
  mustChangePassword?: boolean;
  loginMethod?: "google" | "email";
  cashierHeartbeatAt?: number;
  cashierOfflineAt?: number;
  publicPhone?: string;
  googleMapsReviewUrl?: string;
  vatRate: number; // e.g., 14
  vatEnabled?: boolean;
  serviceRate: number; // e.g., 12
  serviceEnabled?: boolean;
  deliveryZonesEnabled?: boolean;
  deliveryDistanceEnabled?: boolean;
  addDeliveryFeeToInvoice?: boolean;
  deliveryBaseFee?: number;
  deliveryPricePerKm?: number;
  tableCount: number;
  // Security settings
  geofencingEnabled: boolean;
  geofenceRadiusMeters: number;
  latitude?: number;
  longitude?: number;
  dailyPin: string;
  pinRequired: boolean;
  rateLimitMaxOrders: number;
  wifiWhitelistEnabled: boolean;
  autoPrintDineIn: boolean;
  deliveryOtpRequired: boolean;
  instapayHandle: string;
  cashWalletNumber?: string;
  cashAccountName?: string;
  paymentWhatsapp?: string;
  acceptCash?: boolean;
  acceptInstapay?: boolean;
  // Working hours
  workingHoursEnabled?: boolean;
  openTime?: string;
  closeTime?: string;
  businessDayCutoffHour?: number; // e.g. 5 for 05:00 AM - 04:59 AM operational day
  // Hourly Rooms (Cafes / Workspaces / PlayStation)
  hourlyRooms?: HourlyRoomConfig[];
  // Free gift progress bar
  freeGiftEnabled?: boolean;
  freeGiftThreshold?: number;
  freeGiftItemId?: string;
  receiptConfig?: {
    paperWidth: "80mm" | "76mm" | "58mm" | "a4";
    headerNote: string;
    footerNote: string;
    printKitchenCopy: boolean;
    showPricesOnCustomerCopy: boolean;
    showLogoOnReceipt?: boolean;
    showQrOnReceipt?: boolean;
    fontSize?: "sm" | "md" | "lg";
  };
  deliveryZones: DeliveryZone[];
  promoCodes: PromoCode[];
  screenPins?: ScreenPins;
  branches?: Array<{
    id: string;
    slug?: string;
    nameAr: string;
    city: string;
    address?: string;
    phone?: string;
    active?: boolean;
  }>;
  activeBranchId?: string;
}

export interface OrderItem {
  menuItemId: string;
  nameAr: string;
  nameEn: string;
  unitPrice: number;
  quantity: number;
  selectedAddons: AddonOption[];
  notes?: string;
  printedToKitchen?: boolean;
  addedAt?: number;
  isDeltaAddOn?: boolean;
}

export interface Order {
  id: string;
  client_order_id?: string;
  orderNumber: number;
  createdAt: number;
  type: OrderType;
  tableNumber?: number;
  tableSessionId?: string;
  tableSessionPin?: string;
  roundNumber?: number;
  parentOrderId?: string;
  isAddOnRound?: boolean;
  deltaItems?: OrderItem[];
  lastAddOnAt?: number;
  isMergedBill?: boolean;
  mergedFromTables?: number[];
  roomId?: string;
  roomName?: string;
  roomElapsedMinutes?: number;
  roomChargeAmount?: number;
  splitPayments?: OrderSplitPayment[];
  splitGuests?: number;
  kitchenAlertNote?: string;
  kitchenAlertAt?: number;
  status: OrderStatus;
  items: OrderItem[];
  subtotal: number;
  discountAmount: number;
  promoCode?: string;
  vatAmount: number;
  serviceAmount: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  customerName?: string;
  customerPhone?: string;
  deliveryZone?: string;
  deliveryAddress?: string;
  deliveryFloor?: string;
  deliveryApartment?: string;
  deliveryLandmark?: string;
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryMapUrl?: string;
  generalNotes?: string;
  securityVerified: {
    geofencePassed?: boolean;
    pinPassed?: boolean;
    otpPassed?: boolean;
  };
  rating?: number;
  feedbackText?: string;
  printedAt?: number;
  printStatus?: "printed" | "not_printed";
  reprintCount?: number;
  printCount?: number;
  kitchenPrintCount?: number;
  printHistory?: Array<{
    copyType: "customer" | "kitchen" | "both";
    copyNumber: number;
    at: number;
    actorName?: string;
    transport?: string;
  }>;
  acceptedAt?: number;
  readyAt?: number;
  completedAt?: number;
  isComp?: boolean;
  hospitalityReason?: string;
  hospitalityNote?: string;
  hospitalityBy?: string;
  hospitalityAt?: number;
  cancelledByCustomer?: boolean;
  rejectionReason?: string;
}

export type ExpenseCategory =
  | "مشتريات"
  | "غاز / مرافق"
  | "نقل / توصيل"
  | "سلفة"
  | "نثريات"
  | "أخرى";

export interface ShiftExpense {
  id: string;
  shiftId?: string;
  category: ExpenseCategory;
  amount: number;
  note?: string;
  cashierName: string;
  createdAt: number;
}

export interface ShiftAnomalyFlag {
  code:
    | "void_spike"
    | "reprint_spike"
    | "cash_shortage"
    | "comp_spike"
    | "printer_fail_spike";
  label: string;
  detail: string;
  severity: "warning" | "high";
}

export interface ShiftHandoverRecord {
  id: string;
  fromCashier: string;
  toCashier: string;
  openedAt?: number;
  closedAt: number;
  shiftRevenue: number;
  cashSales: number;
  instapaySales: number;
  cardSales?: number;
  ordersCount: number;
  openingCash: number;
  totalExpenses: number;
  expectedCash: number;
  countedCash: number;
  cashVariance: number;
  voidsCount: number;
  compsCount: number;
  reprintsCount: number;
  printerFailCount: number;
  varianceNote?: string;
  anomalies: ShiftAnomalyFlag[];
}

export type WaiterCallKind = "service" | "paid_addon" | "check_request";
export type WaiterCallReason =
  | "waiter"
  | "bill"
  | "water"
  | "tissues"
  | "cleaning"
  | "cutlery"
  | "charcoal"
  | "general"
  | "paid_addon"
  | "check_request";

export interface WaiterCallAddOnItem {
  menuItemId: string;
  nameAr: string;
  nameEn: string;
  unitPrice: number;
  quantity: number;
}

export interface WaiterCall {
  id: string;
  tableNumber: number;
  reason: WaiterCallReason;
  kind?: WaiterCallKind;
  paymentPreference?: PaymentMethod;
  status?: "pending" | "approved" | "done" | "rejected";
  tableSessionId?: string;
  addOnItems?: WaiterCallAddOnItem[];
  addOnTotal?: number;
  approvedOrderId?: string;
  note?: string;
  createdAt: number;
  resolved: boolean;
}

/**
 * Validates that a Google Maps review URL uses HTTPS and targets a Google Maps domain.
 */
export function validateGoogleMapsUrl(raw?: string | null): boolean {
  const trimmed = (raw || "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();
    if (host === "g.page" || host.endsWith(".g.page")) return true;
    if (host === "maps.app.goo.gl") return true;
    if (host === "goo.gl" && path.startsWith("/maps")) return true;
    if (host.startsWith("maps.google.")) return true;
    if ((host === "google.com" || host === "www.google.com" || host.startsWith("www.google.")) && path.startsWith("/maps")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export interface CancellationRequest {
  id: string;
  orderId: string;
  orderNumber: number;
  actionType: "cancel" | "comp";
  reason: string;
  customerPhone?: string;
  requestedBy: string;
  requestedAt: number;
  status: "pending" | "approved" | "rejected";
  resolvedBy?: string;
  resolvedAt?: number;
}

export interface ShiftTimelineEvent {
  id: string;
  action:
    | "cancel_pending"
    | "cancel_after_prep"
    | "comp"
    | "discount"
    | "customer_cancel"
    | "cancel_request"
    | "cancel_approved"
    | "cancel_rejected"
    | "shift_closed"
    | "expense_deleted"
    | "item_void"
    | "item_edit"
    | "table_merge"
    | "bill_split"
    | "room_settle";
  orderId: string;
  orderNumber?: number;
  reason: string;
  customerPhone?: string;
  approvedBy: "cashier" | "manager_pin" | "one_time_code" | "manager_remote" | "customer";
  actorName?: string;
  atIso: string;
  needsReview?: boolean;
}

export interface CashierDirectMessage {
  id: string;
  title?: string;
  message: string;
  kind: "notice" | "approval_code";
  approvalCode?: string;
  expiresAt?: number;
  targetScope: "current_branch" | "all_branches";
  targetBranchSlugs?: string[];
  senderName: string;
  createdAt: number;
  deliveredAt?: number;
  readAt?: number;
  readBy?: string;
}

export interface ConnectedDeviceSession {
  sessionId: string;
  deviceLabel: string;
  role: "owner" | "cashier" | "kitchen" | "queue";
  sessionVersion: number;
  lastSeenAt: number;
  revoked?: boolean;
  revokedAt?: number;
}

export interface PosApprovalCodeRecord {
  id: string;
  salt: string;
  hash: string;
  expiresAt: number;
  used: boolean;
  createdAt: number;
  createdBy?: string;
  usedAt?: number;
  usedForAction?: string;
  usedForOrderId?: string;
}

export interface PushSubscriptionRecord {
  id: string;
  deviceLabel: string;
  endpoint: string;
  keys: { p256dh: string; auth: string };
  createdAt: number;
  lastSeenAt: number;
}

export interface DailyShiftSummary {
  dateKey: string; // YYYY-MM-DD
  ordersCount: number;
  grossSales: number;
  cashSales: number;
  instapaySales: number;
  cardSales: number;
  totalExpenses: number;
  netProfit: number;
  cashVariance: number;
  voidsCount: number;
  updatedAt: number;
}

export interface TableSessionRecord {
  tableNumber: number;
  tableSessionId: string;
  sessionPin: string;
  status: "occupied" | "closed";
  openedAt: number;
  approvedAt: number;
  closedAt?: number;
  rootOrderId?: string;
}

export interface ShiftState {
  id?: string;
  isOpen: boolean;
  openedAt?: number;
  cashierName: string;
  openingCash: number;
  expenses?: ShiftExpense[];
  printerFailCount?: number;
  lastHandover?: ShiftHandoverRecord;
  shiftHistory?: ShiftHandoverRecord[];
}
