import { PlanTier } from "./types";

export interface PlanFeatureFlags {
  qrMenu: boolean;
  tableQr: boolean;
  posQuickOrder: boolean;
  kds: boolean;
  queueScreen: boolean;
  emailOtp: boolean;
  aiMenuImport: boolean;
  aiAssistant: boolean;
  aiImageGen: boolean;
  thermalPrint: boolean;
  googleMapsReview: boolean;
  csvJsonExport: boolean;
  multiBranch: boolean;
  noWatermark: boolean;
  customReceiptBranding: boolean;
  deliveryTakeawayToggle: boolean;
  couponsPromos: boolean;
  // Wave 8 audit un-gated governance & real-time features
  webPush: boolean;
  reprintTracking: boolean;
  hospitalityGuard: boolean;
  strictCancelOtp: boolean;
  shiftZReport: boolean;
  // Wave 15 (v2.1.0) feature-gate sync
  hourlyRooms: boolean;
  pdfExport: boolean;
  terminalPairing: boolean;
  deliveryMap: boolean;
  tableSessionLock: boolean;
}

export type PlanFeatureKey = keyof PlanFeatureFlags;

export const PLAN_FEATURE_CATALOG: Array<{
  key: PlanFeatureKey;
  labelAr: string;
  group: "التشغيل والمبيعات" | "الذكاء الاصطناعي" | "الحوكمة والأمان" | "التخصيص والتقارير";
}> = [
  { key: "qrMenu", labelAr: "منيو QR الرقمي 3D", group: "التشغيل والمبيعات" },
  { key: "tableQr", labelAr: "أكواد QR للطاولات", group: "التشغيل والمبيعات" },
  { key: "posQuickOrder", labelAr: "كاشير سحابي والطلب السريع (F2)", group: "التشغيل والمبيعات" },
  { key: "kds", labelAr: "شاشة المطبخ التفاعلية (KDS)", group: "التشغيل والمبيعات" },
  { key: "queueScreen", labelAr: "شاشة انتظار العملاء (Queue TV)", group: "التشغيل والمبيعات" },
  { key: "thermalPrint", labelAr: "الطباعة الحرارية المباشرة / RawBT", group: "التشغيل والمبيعات" },
  { key: "deliveryTakeawayToggle", labelAr: "إيقاف الدليفري / التيك أواي وقت الذروة", group: "التشغيل والمبيعات" },
  { key: "couponsPromos", labelAr: "كوبونات الخصم والعروض", group: "التشغيل والمبيعات" },
  { key: "multiBranch", labelAr: "إدارة الفروع المتعددة", group: "التشغيل والمبيعات" },
  { key: "aiMenuImport", labelAr: "استيراد المنيو بالذكاء الاصطناعي", group: "الذكاء الاصطناعي" },
  { key: "aiAssistant", labelAr: "المساعد الذكي (سُفرة AI / Melor)", group: "الذكاء الاصطناعي" },
  { key: "aiImageGen", labelAr: "توليد وتحسين صور الأصناف بالـ AI", group: "الذكاء الاصطناعي" },
  { key: "webPush", labelAr: "إشعارات الموبايل اللحظية (Web Push)", group: "الحوكمة والأمان" },
  { key: "reprintTracking", labelAr: "تتبع ووسم إعادة الطباعة وتنبيه المالك", group: "الحوكمة والأمان" },
  { key: "hospitalityGuard", labelAr: "حارس تحويل الضيافة", group: "الحوكمة والأمان" },
  { key: "strictCancelOtp", labelAr: "كود الإلغاء 4 أرقام (Strict OTP)", group: "الحوكمة والأمان" },
  { key: "shiftZReport", labelAr: "حوكمة الوردية والمصروفات و Z-Report", group: "الحوكمة والأمان" },
  { key: "emailOtp", labelAr: "تأكيد الدليفري بكود OTP", group: "الحوكمة والأمان" },
  { key: "customReceiptBranding", labelAr: "تخصيص البون (لوجو + QR + مطبخ)", group: "التخصيص والتقارير" },
  { key: "noWatermark", labelAr: "إزالة علامة سُفرة المائية", group: "التخصيص والتقارير" },
  { key: "googleMapsReview", labelAr: "رابط تقييم خرائط جوجل", group: "التخصيص والتقارير" },
  { key: "hourlyRooms", labelAr: "الغرف بالساعة والمؤقت الحي", group: "التشغيل والمبيعات" },
  { key: "terminalPairing", labelAr: "ربط محطات الكاشير (/terminal)", group: "الحوكمة والأمان" },
  { key: "deliveryMap", labelAr: "خريطة التوصيل المجانية (Leaflet/OSM)", group: "التشغيل والمبيعات" },
  { key: "tableSessionLock", labelAr: "قفل جلسة الترابيزة برمز PIN", group: "الحوكمة والأمان" },
  { key: "pdfExport", labelAr: "تصدير تقارير PDF الاحترافية", group: "التخصيص والتقارير" },
  { key: "csvJsonExport", labelAr: "تصدير البيانات والتقارير (CSV/JSON)", group: "التخصيص والتقارير" },
];

export const DEFAULT_PLAN_FEATURE_FLAGS: Record<PlanTier, PlanFeatureFlags> = {
  free: {
    qrMenu: true,
    tableQr: true,
    posQuickOrder: true,
    kds: false,
    queueScreen: false,
    emailOtp: false,
    aiMenuImport: false,
    aiAssistant: true,
    aiImageGen: false,
    thermalPrint: true,
    googleMapsReview: true,
    csvJsonExport: false,
    multiBranch: false,
    noWatermark: false,
    customReceiptBranding: false,
    deliveryTakeawayToggle: true,
    couponsPromos: false,
    webPush: false,
    reprintTracking: false,
    hospitalityGuard: false,
    strictCancelOtp: false,
    shiftZReport: true,
    hourlyRooms: false,
    pdfExport: false,
    terminalPairing: false,
    deliveryMap: true,
    tableSessionLock: true,
  },
  growth: {
    qrMenu: true,
    tableQr: true,
    posQuickOrder: true,
    kds: false,
    queueScreen: false,
    emailOtp: true,
    aiMenuImport: true,
    aiAssistant: true,
    aiImageGen: true,
    thermalPrint: true,
    googleMapsReview: true,
    csvJsonExport: true,
    multiBranch: false,
    noWatermark: true,
    customReceiptBranding: true,
    deliveryTakeawayToggle: true,
    couponsPromos: true,
    webPush: true,
    reprintTracking: true,
    hospitalityGuard: true,
    strictCancelOtp: false,
    shiftZReport: true,
    hourlyRooms: true,
    pdfExport: true,
    terminalPairing: true,
    deliveryMap: true,
    tableSessionLock: true,
  },
  business: {
    qrMenu: true,
    tableQr: true,
    posQuickOrder: true,
    kds: true,
    queueScreen: true,
    emailOtp: true,
    aiMenuImport: true,
    aiAssistant: true,
    aiImageGen: true,
    thermalPrint: true,
    googleMapsReview: true,
    csvJsonExport: true,
    multiBranch: true,
    noWatermark: true,
    customReceiptBranding: true,
    deliveryTakeawayToggle: true,
    couponsPromos: true,
    webPush: true,
    reprintTracking: true,
    hospitalityGuard: true,
    strictCancelOtp: true,
    shiftZReport: true,
    hourlyRooms: true,
    pdfExport: true,
    terminalPairing: true,
    deliveryMap: true,
    tableSessionLock: true,
  },
};

export interface PlanRuleConfig {
  label: string;
  subtitle?: string;
  badge?: string;
  highlighted?: boolean;
  monthlyPrice: number;
  yearlyPerMonth: number;
  yearlyTotal: number;
  maxItems: number; // -1 = unlimited
  maxTables: number; // -1 = unlimited
  maxBranches: number;
  aiImagesQuota: number; // monthly quota
  aiChatQuota: number; // monthly quota
  otpQuota: number; // monthly quota
  starterWatermark: boolean;
  featureFlags?: Partial<PlanFeatureFlags>;
  features?: string[];
}

export type PlanApplyMode = "new_only" | "all_subscribers";

export interface VersionControlConfig {
  enabled: boolean;
  versionOverride: string;
  releaseHeadline: string;
  releaseBullets: string[];
  updatedAt?: number;
}

export const DEFAULT_VERSION_CONTROL: VersionControlConfig = {
  enabled: false,
  versionOverride: "",
  releaseHeadline: "",
  releaseBullets: [],
};

export interface MobileAppConfig {
  latestVersion: string;
  minVersion: string;
  apkDownloadUrl: string;
  playStoreUrl: string;
  appAnnouncement: string;
  forceUpdate: boolean;
  ownerAppEnabled: boolean;
  updatedAt?: number;
}

export const DEFAULT_MOBILE_APP_CONFIG: MobileAppConfig = {
  latestVersion: "1.0.0",
  minVersion: "1.0.0",
  apkDownloadUrl: "",
  playStoreUrl: "",
  appAnnouncement: "",
  forceUpdate: false,
  ownerAppEnabled: true,
};

export type PlatformPlansMap = Record<PlanTier, PlanRuleConfig>;

export const DEFAULT_PLATFORM_PLANS: PlatformPlansMap = {
  free: {
    label: "Sofra-Starter",
    subtitle: "فرع واحد — تشغيل كامل للمنيو والكاشير وأوردرات الصالة",
    badge: "مجانية للأبد",
    highlighted: false,
    monthlyPrice: 0,
    yearlyPerMonth: 0,
    yearlyTotal: 0,
    maxItems: 15,
    maxTables: 3,
    maxBranches: 1,
    aiImagesQuota: 2,
    aiChatQuota: 30,
    otpQuota: 10,
    starterWatermark: true,
    featureFlags: DEFAULT_PLAN_FEATURE_FLAGS.free,
    features: [
      "منيو QR 3D (حتى 15 صنف و3 ترابيزات) + 3 قوالب وخطين عربيين",
      "كاشير سحابي (POS) والطلب السريع (F2) بالوضع الأوفلاين + تقفيل الوردية والمصروفات و Z-Report",
      "خريطة التوصيل المجانية (Leaflet/OSM) + إيقاف الدليفري وقت الذروة ومناطق التوصيل",
      "قفل جلسة الترابيزة برمز PIN + حماية GPS + نداء الويتر وتقييم الطلبات",
      "استيراد المنيو بنسخ برومبت Gemini + ضغط تلقائي للصور بدون عمولة",
      "توثيق فوري بحساب Google (بدون OTP) + استرداد كلمة المرور",
    ],
  },
  growth: {
    label: "سُفرة PRO",
    subtitle: "النظام التشغيلي الكامل للمطاعم والكافيهات النشطة",
    badge: "الأكثر طلباً",
    highlighted: true,
    monthlyPrice: 499,
    yearlyPerMonth: 399,
    yearlyTotal: 4788,
    maxItems: -1,
    maxTables: 12,
    maxBranches: 1,
    aiImagesQuota: 30,
    aiChatQuota: 500,
    otpQuota: 250,
    starterWatermark: false,
    featureFlags: DEFAULT_PLAN_FEATURE_FLAGS.growth,
    features: [
      "كل مميزات Starter + أصناف غير محدودة وحتى 12 ترابيزة QR",
      "الغرف بالساعة والمؤقت الحي (كافيهات / مساحات عمل / بلايستيشن)",
      "ربط محطات الكاشير (/terminal) بكود مؤقت + تقسيم ودمج الفواتير",
      "تقارير PDF الاحترافية + تصدير البيانات (CSV/JSON) + مصمم البون الحراري",
      "المساعد الذكي «سُفرة AI» + إشعارات Web Push + كوبونات الخصم + رفع صور بالـ AI",
      "تتبع إعادة الطباعة + حارس الضيافة + الدفع إنستاباي + OTP للدليفري",
    ],
  },
  business: {
    label: "سُفرة ULTRA",
    subtitle: "كل أدوات الذكاء الاصطناعي والمطبخ والشاشات",
    badge: "للسلاسل والفروع",
    highlighted: false,
    monthlyPrice: 1199,
    yearlyPerMonth: 959,
    yearlyTotal: 11508,
    maxItems: -1,
    maxTables: -1,
    maxBranches: 10,
    aiImagesQuota: 150,
    aiChatQuota: 3000,
    otpQuota: 1500,
    starterWatermark: false,
    featureFlags: DEFAULT_PLAN_FEATURE_FLAGS.business,
    features: [
      "فروع متعددة مستقلة (لكل فرع لوحة تحكم ومنيو وبون وتوصيل خاص)",
      "ترابيزات QR غير محدودة ∞ + تبديل الفروع من الهيدر بضغطة واحدة",
      "شاشة المطبخ التفاعلية المباشرة (KDS) بكود PIN ومؤقت التأخير",
      "شاشة انتظار العملاء (Queue TV) للمناداة على الأرقام الجاهزة",
      "الغرف بالساعة + ربط المحطات (/terminal) + تقارير PDF + كود الإلغاء الصارم (4 أرقام)",
      "حوكمة الوردية والمصروفات و Z-Report + كل مميزات سُفرة PRO وأولوية الدعم الفني",
    ],
  },
};

export interface KillSwitches {
  aiImageImport: boolean;
  aiAssistant: boolean;
  emailOtp: boolean;
  newRegistrations: boolean;
  onlineOrdering: boolean;
  deliveryPhoneOtp?: boolean;
  maintenanceMode?: boolean;
  billingPaused?: boolean;
}

export const DEFAULT_KILL_SWITCHES: KillSwitches = {
  aiImageImport: true,
  aiAssistant: true,
  emailOtp: true,
  newRegistrations: true,
  onlineOrdering: true,
  deliveryPhoneOtp: false,
  maintenanceMode: false,
  billingPaused: false,
};

export interface PlatformCoupon {
  code: string;
  discountType?: "percent" | "fixed";
  discountPercent: number;
  discountAmountEgp?: number;
  maxUses: number;
  usedCount: number;
  expiresAt?: number | null;
  eligiblePlans?: PlanTier[];
  active: boolean;
  note?: string;
}

export interface BillingRequestMeta {
  archived?: boolean;
  archivedAt?: number;
  archivedBy?: string;
  previousStatus?: "pending" | "approved" | "rejected";
  proofDeleteAfterIso?: string | null;
  proofCleanedAt?: number | null;
  preApprovalSnapshot?: {
    plan: PlanTier;
    subscriptionEndsAt?: number;
    subscriptionMonths?: number;
    couponCode?: string;
  };
  undoneAt?: number;
  undoneBy?: string;
}

export interface BillingRequest {
  id: string;
  tenantSlug: string;
  restaurantName: string;
  ownerEmail: string;
  ownerPhone: string;
  targetPlan: PlanTier;
  billingCycle: "monthly" | "yearly";
  months: number;
  amountEgp: number;
  paymentMethod: "instapay" | "wallet";
  txRef: string;
  couponCode?: string;
  /** Stored temporarily while pending or within configured proof retention window */
  screenshotTempDataUrl?: string;
  screenshotUrl?: string;
  screenshotPublicId?: string;
  status: "pending" | "approved" | "rejected";
  rejectReason?: string;
  reviewedBy?: string;
  adminNote?: string;
  isLegacy?: boolean;
  createdAt: number;
  reviewedAt?: number;
  /** Hydrated from adminState.billingMeta (no SQL schema changes) */
  archived?: boolean;
  archivedAt?: number;
  proofDeleteAfterIso?: string | null;
  proofCleanedAt?: number | null;
  hasPreApprovalSnapshot?: boolean;
  undoneAt?: number;
}

export interface SupportTicket {
  id: string;
  tenantSlug: string;
  restaurantName: string;
  plan: PlanTier;
  subject: string;
  message: string;
  status: "open" | "replied" | "closed";
  adminReply?: string;
  createdAt: number;
  repliedAt?: number;
}

export interface AffiliateRep {
  id: string;
  name: string;
  code: string;
  city: string;
  phone: string;
  commissionPercent: number;
  referredSlugs: string[];
  payoutStatus?: "pending" | "paid";
  /** Dynamically computed in /api/admin from approved non-demo paid invoices */
  approvedConversions?: number;
  earnedCommissionEgp?: number;
  createdAt: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actor: string;
  action: string;
  targetSlug?: string;
  details: string;
}

export interface AbuseLogEntry {
  id: string;
  timestamp: number;
  tenantSlug: string;
  type: "gps_rejected" | "rate_limit" | "spam";
  details: string;
}

export type BroadcastType = "feature" | "maintenance" | "alert";
export type BroadcastAudience = "managers" | "cashiers" | "all";

export interface PlatformBroadcast {
  id: string;
  message: string;
  type: BroadcastType;
  audience: BroadcastAudience;
  createdAt: number;
  expiresAtIso: string | null;
  createdBy?: string;
}

export type LandingSectionId = "demo" | "features" | "comparison" | "pricing" | "faq";

export interface LandingCmsConfig {
  heroBadge: string;
  announcementText: string;
  announcementType: "feature" | "maintenance";
  seasonalPromoText?: string;
  seasonalPromoExpiresAt?: string;
  showcaseSlugs: string[];
  demoLinksEnabled: boolean;
  hiddenSections?: LandingSectionId[];
  sectionOrder?: LandingSectionId[];
  seoTitle?: string;
  seoDescription?: string;
  ogImageUrl?: string;
  updatedAt?: number;
}

export const DEFAULT_LANDING_CMS: LandingCmsConfig = {
  heroBadge: "منظومة سُفرة السحابية للمطاعم والكافيهات • 0% عمولة على الطلبات",
  announcementText: "",
  announcementType: "feature",
  seasonalPromoText: "",
  seasonalPromoExpiresAt: "",
  showcaseSlugs: ["nile-grill"],
  demoLinksEnabled: true,
  hiddenSections: [],
  sectionOrder: ["demo", "features", "comparison", "pricing"],
  seoTitle: "سُفرة من أسوان | نظام تشغيل المطاعم والكافيهات",
  seoDescription: "نظام تشغيل المطاعم والكافيهات — منيو QR، كاشير، شاشة مطبخ / بار، طابور انتظار، وتنبيهات لحظية",
  ogImageUrl: "",
};

export interface TenantUsageCounters {
  monthKey: string;
  aiImagesUsed: number;
  aiChatUsed: number;
  otpUsed: number;
  topUpAiImages?: number;
  topUpAiChat?: number;
  topUpOtp?: number;
}

export interface TenantArchiveEntry {
  slug: string;
  nameAr: string;
  plan: PlanTier;
  state: Record<string, unknown>;
  deletedAt: number;
  expiresAt: number;
  deletedBy: string;
}
