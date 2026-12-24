import { PlanTier, RestaurantConfig } from "./types";
import { DEFAULT_PLATFORM_PLANS, PlatformPlansMap, TenantUsageCounters } from "./superAdminTypes";

export interface SubscriptionLifecycleStatus {
  effectivePlan: PlanTier;
  daysRemaining: number | null;
  inGracePeriod: boolean;
  graceDaysLeft: number;
  isExpiredDowngraded: boolean;
  expiringSoon: boolean;
}

/**
 * Evaluates subscription lifecycle with Grace Period + Zero-Data-Loss Downgrade.
 * Never deletes menu items, photos, tables, or settings when downgrading.
 */
export function evaluateSubscriptionLifecycle(
  restaurant: RestaurantConfig,
  graceDays = 3,
  nowTs = Date.now()
): SubscriptionLifecycleStatus {
  if (restaurant.plan === "free" || !restaurant.subscriptionEndsAt) {
    return {
      effectivePlan: restaurant.plan,
      daysRemaining: null,
      inGracePeriod: false,
      graceDaysLeft: 0,
      isExpiredDowngraded: false,
      expiringSoon: false,
    };
  }

  const msLeft = restaurant.subscriptionEndsAt - nowTs;
  const daysRemaining = Math.ceil(msLeft / 86400000);

  if (msLeft >= 0) {
    return {
      effectivePlan: restaurant.plan,
      daysRemaining,
      inGracePeriod: false,
      graceDaysLeft: graceDays,
      isExpiredDowngraded: false,
      expiringSoon: daysRemaining <= 7,
    };
  }

  const graceEnd = restaurant.subscriptionEndsAt + graceDays * 86400000;
  if (nowTs <= graceEnd) {
    const graceDaysLeft = Math.max(1, Math.ceil((graceEnd - nowTs) / 86400000));
    return {
      effectivePlan: restaurant.plan,
      daysRemaining: 0,
      inGracePeriod: true,
      graceDaysLeft,
      isExpiredDowngraded: false,
      expiringSoon: true,
    };
  }

  // Grace period ended -> downgrade effective plan to Starter without erasing any data
  return {
    effectivePlan: "free",
    daysRemaining: 0,
    inGracePeriod: false,
    graceDaysLeft: 0,
    isExpiredDowngraded: true,
    expiringSoon: false,
  };
}

export function getQuotaStatus(
  plan: PlanTier,
  usage?: TenantUsageCounters,
  plansMap: PlatformPlansMap = DEFAULT_PLATFORM_PLANS
) {
  const rule = plansMap[plan] || DEFAULT_PLATFORM_PLANS.free;
  const maxImages = rule.aiImagesQuota + (usage?.topUpAiImages || 0);
  const maxChat = rule.aiChatQuota + (usage?.topUpAiChat || 0);
  const maxOtp = rule.otpQuota + (usage?.topUpOtp || 0);

  const usedImages = usage?.aiImagesUsed || 0;
  const usedChat = usage?.aiChatUsed || 0;
  const usedOtp = usage?.otpUsed || 0;

  const imgPct = maxImages > 0 ? Math.round((usedImages / maxImages) * 100) : 0;
  const chatPct = maxChat > 0 ? Math.round((usedChat / maxChat) * 100) : 0;
  const otpPct = maxOtp > 0 ? Math.round((usedOtp / maxOtp) * 100) : 0;

  return {
    usedImages,
    maxImages,
    imgPct,
    usedChat,
    maxChat,
    chatPct,
    usedOtp,
    maxOtp,
    otpPct,
    at80Percent: imgPct >= 80 || chatPct >= 80 || otpPct >= 80,
  };
}
