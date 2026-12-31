import { PlanTier, RestaurantConfig, normalizePlanTier } from "./types";
import {
  DEFAULT_PLAN_FEATURE_FLAGS,
  DEFAULT_PLATFORM_PLANS,
  PLAN_FEATURE_CATALOG,
  PlanFeatureFlags,
  PlanFeatureKey,
  PlanRuleConfig,
  PlatformPlansMap,
} from "./superAdminTypes";
import { evaluateSubscriptionLifecycle, getQuotaStatus } from "./planLifecycle";
import { fetchTenantState } from "./supabaseRest";

export function mergePlanRule(
  tier: PlanTier,
  plansMap?: Partial<PlatformPlansMap> | null
): PlanRuleConfig {
  const base = DEFAULT_PLATFORM_PLANS[tier] || DEFAULT_PLATFORM_PLANS.free;
  const override = plansMap?.[tier];
  const baseFlags = DEFAULT_PLAN_FEATURE_FLAGS[tier] || DEFAULT_PLAN_FEATURE_FLAGS.free;
  return {
    ...base,
    ...(override || {}),
    featureFlags: {
      ...baseFlags,
      ...(base.featureFlags || {}),
      ...(override?.featureFlags || {}),
    },
  };
}

/**
 * Resolves the effective PlanRuleConfig for a restaurant, honoring:
 * 1. Demo sandbox (unlocked for nile-grill / is_demo)
 * 2. Grandfathered `planSnapshot` (when admin chose "new_only" on active paid tenants)
 * 3. Current dynamic `platformPlans` from __sofra_super_admin__
 */
export function resolveEffectivePlanRule(
  restaurant: Pick<RestaurantConfig, "slug" | "plan" | "is_demo" | "subscriptionEndsAt" | "featureOverrides" | "planSnapshot">,
  plansMap?: Partial<PlatformPlansMap> | null,
  graceDays = 3
): {
  effectivePlan: PlanTier;
  rule: PlanRuleConfig;
  grandfathered: boolean;
  isDemo: boolean;
} {
  const isDemo = Boolean(restaurant.is_demo) || restaurant.slug === "nile-grill";
  if (isDemo) {
    const ultra = mergePlanRule("business", plansMap);
    return {
      effectivePlan: "business",
      rule: {
        ...ultra,
        maxItems: -1,
        maxTables: -1,
        maxBranches: -1,
        aiImagesQuota: -1,
        aiChatQuota: -1,
        otpQuota: -1,
        starterWatermark: false,
        featureFlags: { ...DEFAULT_PLAN_FEATURE_FLAGS.business },
      },
      grandfathered: false,
      isDemo: true,
    };
  }

  const lifecycle = evaluateSubscriptionLifecycle(restaurant as RestaurantConfig, graceDays);
  const effectivePlan = normalizePlanTier(lifecycle.effectivePlan);

  const snapshot = restaurant.planSnapshot;
  if (
    effectivePlan !== "free" &&
    snapshot &&
    normalizePlanTier(snapshot.plan) === effectivePlan &&
    snapshot.rule &&
    typeof snapshot.rule === "object"
  ) {
    const base = DEFAULT_PLATFORM_PLANS[effectivePlan];
    const snapRule = snapshot.rule as Partial<PlanRuleConfig>;
    return {
      effectivePlan,
      rule: {
        ...base,
        ...snapRule,
        featureFlags: {
          ...DEFAULT_PLAN_FEATURE_FLAGS[effectivePlan],
          ...(snapRule.featureFlags || {}),
        },
      },
      grandfathered: true,
      isDemo: false,
    };
  }

  const rule = mergePlanRule(effectivePlan, plansMap);
  const overrideExp = Number(restaurant.featureOverrides?.overrideExpiresAt) || 0;
  const overrideValid = !overrideExp || overrideExp > Date.now();
  const extraItems = overrideValid ? Number(restaurant.featureOverrides?.extraItems) || 0 : 0;
  const extraTables = overrideValid ? Number(restaurant.featureOverrides?.extraTables) || 0 : 0;
  if (extraItems > 0 && rule.maxItems !== -1) {
    rule.maxItems += extraItems;
  }
  if (extraTables > 0 && rule.maxTables !== -1) {
    rule.maxTables += extraTables;
  }

  return {
    effectivePlan,
    rule,
    grandfathered: false,
    isDemo: false,
  };
}

export function isPlanFeatureEnabled(
  restaurant: Pick<RestaurantConfig, "slug" | "plan" | "is_demo" | "subscriptionEndsAt" | "featureOverrides" | "planSnapshot">,
  feature: PlanFeatureKey,
  plansMap?: Partial<PlatformPlansMap> | null
): boolean {
  const { rule, isDemo } = resolveEffectivePlanRule(restaurant, plansMap);
  if (isDemo) return true;

  // Check per-tenant admin manual override if active
  const overrideExp = Number(restaurant.featureOverrides?.overrideExpiresAt) || 0;
  const overrideValid = !overrideExp || overrideExp > Date.now();
  if (overrideValid && restaurant.featureOverrides) {
    const ff = restaurant.featureOverrides as Record<string, unknown>;
    if (typeof ff[feature] === "boolean") return ff[feature] as boolean;
    if (feature === "queueScreen" && typeof ff.queue === "boolean") return ff.queue;
    if ((feature === "aiMenuImport" || feature === "aiAssistant" || feature === "aiImageGen") && typeof ff.ai === "boolean") return ff.ai;
    if (feature === "customReceiptBranding" && typeof ff.receipt === "boolean") return ff.receipt;
    if (feature === "couponsPromos" && typeof ff.promos === "boolean") return ff.promos;
    if (feature === "deliveryTakeawayToggle" && typeof ff.delivery === "boolean") return ff.delivery;
  }

  const flags = rule.featureFlags || {};
  return Boolean(flags[feature]);
}

export function getRequiredPlanForFeature(
  feature: PlanFeatureKey,
  plansMap?: Partial<PlatformPlansMap> | null
): PlanTier {
  if (mergePlanRule("free", plansMap).featureFlags?.[feature]) return "free";
  if (mergePlanRule("growth", plansMap).featureFlags?.[feature]) return "growth";
  return "business";
}

export function getFeatureLabelAr(feature: PlanFeatureKey): string {
  return PLAN_FEATURE_CATALOG.find((f) => f.key === feature)?.labelAr || feature;
}

export async function loadPlatformPlansForServer(): Promise<{
  plansMap: PlatformPlansMap;
  graceDays: number;
}> {
  try {
    const adminRow = await fetchTenantState<{
      platformPlans?: PlatformPlansMap;
      graceDays?: number;
    }>("__sofra_super_admin__");
    const s = adminRow?.state;
    const plansMap: PlatformPlansMap = {
      free: mergePlanRule("free", s?.platformPlans),
      growth: mergePlanRule("growth", s?.platformPlans),
      business: mergePlanRule("business", s?.platformPlans),
    };
    const graceDays = typeof s?.graceDays === "number" ? s.graceDays : 3;
    return { plansMap, graceDays };
  } catch {
    return { plansMap: DEFAULT_PLATFORM_PLANS, graceDays: 3 };
  }
}

export async function enforceServerPlanLimit(params: {
  slug: string;
  restaurant?: RestaurantConfig;
  feature?: PlanFeatureKey;
  quotaType?: "aiImages" | "aiChat" | "otp";
  itemsCount?: number;
  prevItemsCount?: number;
  tablesCount?: number;
  prevTablesCount?: number;
  branchesCount?: number;
  prevBranchesCount?: number;
}): Promise<{ allowed: true } | { allowed: false; status: 403; error: string }> {
  if (!params.slug || params.slug === "nile-grill" || params.slug === "__sofra_super_admin__") {
    return { allowed: true };
  }

  let restaurant = params.restaurant;
  if (!restaurant) {
    const remote = await fetchTenantState<{ restaurant?: RestaurantConfig }>(params.slug);
    restaurant = remote?.state?.restaurant;
  }
  if (!restaurant || restaurant.is_demo) {
    return { allowed: true };
  }

  const { plansMap, graceDays } = await loadPlatformPlansForServer();
  const { rule, isDemo } = resolveEffectivePlanRule(restaurant, plansMap, graceDays);
  if (isDemo) return { allowed: true };

  if (params.feature && !isPlanFeatureEnabled(restaurant, params.feature, plansMap)) {
    const label = getFeatureLabelAr(params.feature);
    return {
      allowed: false,
      status: 403,
      error: `ميزة «${label}» غير متاحة في باقتك الحالية — قم بترقية الباقة للاستخدام.`,
    };
  }

  if (
    typeof params.itemsCount === "number" &&
    rule.maxItems !== -1 &&
    params.itemsCount > rule.maxItems &&
    params.itemsCount > (params.prevItemsCount ?? 0)
  ) {
    return {
      allowed: false,
      status: 403,
      error: `تجاوزت الحد الأقصى للأصناف في باقتك (${rule.maxItems} صنف) — قم بترقية الباقة لإضافة المزيد.`,
    };
  }

  if (
    typeof params.tablesCount === "number" &&
    rule.maxTables !== -1 &&
    params.tablesCount > rule.maxTables &&
    params.tablesCount > (params.prevTablesCount ?? 0)
  ) {
    return {
      allowed: false,
      status: 403,
      error: `تجاوزت الحد الأقصى للترابيزات في باقتك (${rule.maxTables} ترابيزة) — قم بترقية الباقة لإضافة المزيد.`,
    };
  }

  if (
    typeof params.branchesCount === "number" &&
    rule.maxBranches !== -1 &&
    params.branchesCount > rule.maxBranches &&
    params.branchesCount > (params.prevBranchesCount ?? 1)
  ) {
    return {
      allowed: false,
      status: 403,
      error: `تجاوزت الحد الأقصى للفروع في باقتك (${rule.maxBranches} فرع) — قم بالترقية إلى سُفرة ULTRA.`,
    };
  }

  if (params.quotaType) {
    const qs = getQuotaStatus(
      normalizePlanTier(restaurant.plan),
      restaurant.usage,
      { ...DEFAULT_PLATFORM_PLANS, ...plansMap, [normalizePlanTier(restaurant.plan)]: rule }
    );
    if (params.quotaType === "aiImages" && qs.maxImages !== -1 && qs.usedImages >= qs.maxImages) {
      return {
        allowed: false,
        status: 403,
        error: `استهلكت رصيد صور الـ AI الشهري (${qs.usedImages}/${qs.maxImages}) — قم بترقية الباقة أو انتظار الشهر الجديد.`,
      };
    }
    if (params.quotaType === "aiChat" && qs.maxChat !== -1 && qs.usedChat >= qs.maxChat) {
      return {
        allowed: false,
        status: 403,
        error: `استهلكت رصيد محادثات الذكاء الاصطناعي الشهري (${qs.usedChat}/${qs.maxChat}) — قم بترقية الباقة.`,
      };
    }
    if (params.quotaType === "otp" && qs.maxOtp !== -1 && qs.usedOtp >= qs.maxOtp) {
      return {
        allowed: false,
        status: 403,
        error: `استهلكت رصيد رسائل OTP الشهري (${qs.usedOtp}/${qs.maxOtp}) — قم بترقية الباقة.`,
      };
    }
  }

  return { allowed: true };
}
