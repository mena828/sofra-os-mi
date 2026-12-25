import { PlanTier } from "./types";

export interface PlanRuleConfig {
  label: string;
  subtitle?: string;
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
  features?: string[];
}

export type PlatformPlansMap = Record<PlanTier, PlanRuleConfig>;

export const DEFAULT_PLATFORM_PLANS: PlatformPlansMap = {
  free: {
    label: "Sofra-Starter",
    subtitle: "فرع واحد — تشغيل كامل للمنيو والكاشير وأوردرات الصالة",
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
    features: [
      "منيو QR 3D (حتى 15 صنف و3 ترابيزات) + 3 قوالب وخطين عربيين",
      "كاشير سحابي (POS) بالوضع الأوفلاين + تبديل الكاشير وترقيم يومي من #1",
      "البون الحراري الأساسي + إيقاف الدليفري وقت الذروة + مناطق التوصيل اليدوية",
      "حماية الصالة بالـ GPS + نداء الويتر وتقييم الطلبات + تقارير Z-Report",
      "استيراد المنيو بنسخ برومبت Gemini + ضغط تلقائي للصور بدون عمولة",
      "توثيق فوري بحساب Google (بدون OTP) + استرداد كلمة المرور",
    ],
  },
  growth: {
    label: "سُفرة PRO",
    subtitle: "النظام التشغيلي الكامل للمطاعم والكافيهات النشطة",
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
    features: [
      "كل مميزات Starter + أصناف غير محدودة وحتى 12 ترابيزة QR",
      "الـ 4 خطوط العربية + تعديل الأصناف وترتيب الأقسام + رفع صور المنيو بالـ AI مباشرة",
      "مصمم البون الحراري الاحترافي (لوجو + QR + بون مطبخ تلقائي بدون أسعار)",
      "المساعد الذكي «سُفرة AI» بالمخزون اللحظي + كوبونات الخصم وإعلانات Gemini",
      "التسعير التلقائي بالمسافة (GPS/كم) + مواعيد العمل الذكية وتنبيه تأخر الأوردر",
      "الدفع كاش وإنستاباي + OTP للدليفري + هدية الفاتورة وإذن الكاشير",
    ],
  },
  business: {
    label: "سُفرة ULTRA",
    subtitle: "كل أدوات الذكاء الاصطناعي والمطبخ والشاشات",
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
    features: [
      "فروع متعددة مستقلة (لكل فرع لوحة تحكم ومنيو وبون وتوصيل خاص)",
      "ترابيزات QR غير محدودة ∞ + تبديل الفروع من الهيدر بضغطة واحدة",
      "شاشة المطبخ التفاعلية المباشرة (KDS) بكود PIN ومؤقت التأخير",
      "شاشة انتظار العملاء (Queue TV) للمناداة على الأرقام الجاهزة",
      "صلاحيات دقيقة للطاقم والمطبخ + كل مميزات سُفرة PRO بالكامل",
      "أولوية الدعم الفني المباشر وتحديثات المنصة اللحظية",
    ],
  },
};

export interface KillSwitches {
  aiImageImport: boolean;
  aiAssistant: boolean;
  emailOtp: boolean;
  newRegistrations: boolean;
  onlineOrdering: boolean;
  maintenanceMode?: boolean;
  billingPaused?: boolean;
}

export const DEFAULT_KILL_SWITCHES: KillSwitches = {
  aiImageImport: true,
  aiAssistant: true,
  emailOtp: true,
  newRegistrations: true,
  onlineOrdering: true,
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
  heroBadge: "منظومة المطاعم الذكية • 0% عمولة",
  announcementText: "",
  announcementType: "feature",
  seasonalPromoText: "",
  seasonalPromoExpiresAt: "",
  showcaseSlugs: ["nile-grill"],
  demoLinksEnabled: true,
  hiddenSections: [],
  sectionOrder: ["demo", "features", "comparison", "pricing", "faq"],
  seoTitle: "سُفرة OS — منظومة المطاعم الذكية بدون عمولة",
  seoDescription: "منيو QR 3D، كاشير سحابي، شاشة مطبخ KDS، وطلبات أونلاين بـ 0% عمولة.",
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
