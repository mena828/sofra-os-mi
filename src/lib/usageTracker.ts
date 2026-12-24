import { fetchTenantState, isSupabaseConfigured, upsertTenantState } from "./supabaseRest";
import { RestaurantConfig } from "./types";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const SUPABASE_SERVICE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export type UsageMetric = "aiImages" | "aiChat" | "otp";

/**
 * Increments monthly usage counter for a restaurant inside `sofra_tenants` and `sofra_usage_monthly`.
 */
export async function trackTenantUsage(
  slug: string | undefined,
  metric: UsageMetric,
  delta = 1
): Promise<void> {
  if (!slug || slug === "nile-grill" || slug === "__sofra_super_admin__" || !isSupabaseConfigured()) {
    return;
  }
  const monthKey = new Date().toISOString().slice(0, 7);
  try {
    const existing = await fetchTenantState<{ restaurant?: RestaurantConfig }>(slug);
    if (existing?.state?.restaurant) {
      const rest = existing.state.restaurant;
      const prev = rest.usage?.monthKey === monthKey
        ? rest.usage
        : {
            monthKey,
            aiImagesUsed: 0,
            aiChatUsed: 0,
            otpUsed: 0,
            topUpAiImages: rest.usage?.topUpAiImages || 0,
            topUpAiChat: rest.usage?.topUpAiChat || 0,
            topUpOtp: rest.usage?.topUpOtp || 0,
          };
      const nextUsage = {
        ...prev,
        aiImagesUsed: prev.aiImagesUsed + (metric === "aiImages" ? delta : 0),
        aiChatUsed: prev.aiChatUsed + (metric === "aiChat" ? delta : 0),
        otpUsed: prev.otpUsed + (metric === "otp" ? delta : 0),
      };
      await upsertTenantState(slug, {
        ...existing.state,
        restaurant: { ...rest, usage: nextUsage },
      });

      // Also sync normalized sofra_usage_monthly row
      const headers: Record<string, string> = {
        apikey: SUPABASE_SERVICE_KEY,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      };
      if (SUPABASE_SERVICE_KEY.startsWith("eyJ")) {
        headers.Authorization = `Bearer ${SUPABASE_SERVICE_KEY}`;
      }
      fetch(`${SUPABASE_URL}/rest/v1/sofra_usage_monthly`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          tenant_slug: slug,
          month_key: monthKey,
          ai_images_count: nextUsage.aiImagesUsed,
          ai_chat_count: nextUsage.aiChatUsed,
          otp_sent_count: nextUsage.otpUsed,
          topup_ai_images: nextUsage.topUpAiImages || 0,
          topup_ai_chat: nextUsage.topUpAiChat || 0,
          topup_otp: nextUsage.topUpOtp || 0,
          updated_at: new Date().toISOString(),
        }),
      }).catch(() => {});
    }
  } catch {
    // non-blocking telemetry
  }
}
