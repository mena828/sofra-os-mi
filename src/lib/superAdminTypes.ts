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
  /** Stored temporarily ONLY while status === "pending"; purged immediately on approve/reject */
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

export interface LandingCmsConfig {
  heroBadge: string;
  announcementText: string;
  announcementType: "feature" | "maintenance";
  showcaseSlugs: string[];
  demoLinksEnabled: boolean;
}

export const DEFAULT_LANDING_CMS: LandingCmsConfig = {
  heroBadge: "منظومة المطاعم الذكية • 0% عمولة",
  announcementText: "",
  announcementType: "feature",
  showcaseSlugs: ["nile-grill"],
  demoLinksEnabled: true,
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
