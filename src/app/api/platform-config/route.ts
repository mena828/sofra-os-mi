import { NextResponse } from "next/server";
import { DEV_WHATSAPP, INSTAPAY_NUMBER, OWNER_NAME_AR } from "@/lib/contacts";
import { fetchTenantState, upsertTenantState } from "@/lib/supabaseRest";
import { normalizePlanTier } from "@/lib/types";
import {
  AffiliateRep,
  DEFAULT_KILL_SWITCHES,
  DEFAULT_LANDING_CMS,
  DEFAULT_PLATFORM_PLANS,
  DEFAULT_VERSION_CONTROL,
  KillSwitches,
  LandingCmsConfig,
  PlatformBroadcast,
  PlatformCoupon,
  PlatformPlansMap,
  VersionControlConfig,
} from "@/lib/superAdminTypes";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";
const REFERRAL_IP_COOLDOWN_MS = 15_000;
const referralIpLastHit = new Map<string, number>();

interface AdminPlatformRow {
  paymentNumber?: string;
  walletNumber?: string;
  instapayHandle?: string;
  paymentName?: string;
  allowRegistrations?: boolean;
  platformAnnouncement?: string;
  announcementType?: "feature" | "maintenance";
  broadcasts?: PlatformBroadcast[];
  graceDays?: number;
  platformPlans?: PlatformPlansMap;
  killSwitches?: KillSwitches;
  landingCms?: LandingCmsConfig;
  coupons?: PlatformCoupon[];
  affiliates?: AffiliateRep[];
  versionControl?: VersionControlConfig;
}

function filterActiveBroadcasts(list?: PlatformBroadcast[]): PlatformBroadcast[] {
  if (!Array.isArray(list)) return [];
  const now = Date.now();
  return list.filter((b) => {
    if (!b || !b.message?.trim()) return false;
    if (!b.expiresAtIso) return true;
    const exp = Date.parse(b.expiresAtIso);
    return Number.isFinite(exp) && exp > now;
  });
}

export async function GET() {
  const remote = await fetchTenantState<AdminPlatformRow>(ADMIN_ROW_SLUG);
  const s = remote?.state;
  const killSwitches = { ...DEFAULT_KILL_SWITCHES, ...(s?.killSwitches || {}) };
  const mergedPlans: PlatformPlansMap = {
    free: { ...DEFAULT_PLATFORM_PLANS.free, ...(s?.platformPlans?.free || {}) },
    growth: { ...DEFAULT_PLATFORM_PLANS.growth, ...(s?.platformPlans?.growth || {}) },
    business: { ...DEFAULT_PLATFORM_PLANS.business, ...(s?.platformPlans?.business || {}) },
  };
  const activeBroadcasts = filterActiveBroadcasts(s?.broadcasts);
  const fallbackLegacyAnnouncement =
    !Array.isArray(s?.broadcasts) && s?.platformAnnouncement ? s.platformAnnouncement : "";
  const latestBroadcast = activeBroadcasts[0];
  return NextResponse.json(
    {
      instapayNumber: s?.paymentNumber || INSTAPAY_NUMBER,
      walletNumber: s?.walletNumber || DEV_WHATSAPP,
      instapayHandle: s?.instapayHandle || "",
      paymentName: s?.paymentName || OWNER_NAME_AR,
      allowRegistrations: s?.allowRegistrations !== false && killSwitches.newRegistrations !== false,
      platformAnnouncement: latestBroadcast ? latestBroadcast.message : fallbackLegacyAnnouncement,
      announcementType:
        latestBroadcast?.type === "maintenance"
          ? "maintenance"
          : s?.announcementType || "feature",
      broadcasts: activeBroadcasts,
      graceDays: typeof s?.graceDays === "number" ? s.graceDays : 3,
      platformPlans: mergedPlans,
      killSwitches,
      landingCms: { ...DEFAULT_LANDING_CMS, ...(s?.landingCms || {}) },
      versionControl: {
        ...DEFAULT_VERSION_CONTROL,
        ...(s?.versionControl || {}),
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      code?: string;
      targetPlan?: string;
      tenantSlug?: string;
    };
    if (body.action === "track-referral") {
      const ip = extractRequestTelemetry(req).ip || "unknown";
      const now = Date.now();
      const lastHit = referralIpLastHit.get(ip) || 0;
      if (now - lastHit < REFERRAL_IP_COOLDOWN_MS) {
        return NextResponse.json({ ok: false, error: "Too many requests" }, { status: 429 });
      }
      const cleanCode = (body.code || "").trim().toUpperCase();
      const cleanSlug = (body.tenantSlug || "").trim().toLowerCase();
      if (
        !/^[A-Z0-9_-]{2,32}$/.test(cleanCode) ||
        !/^[a-z0-9-]{2,64}$/.test(cleanSlug) ||
        cleanSlug === "nile-grill" ||
        cleanSlug === ADMIN_ROW_SLUG
      ) {
        return NextResponse.json({ ok: false }, { status: 400 });
      }
      referralIpLastHit.set(ip, now);
      if (referralIpLastHit.size > 500) {
        const cutoff = now - REFERRAL_IP_COOLDOWN_MS;
        for (const [k, ts] of referralIpLastHit.entries()) {
          if (ts < cutoff) referralIpLastHit.delete(k);
        }
      }
      const remote = await fetchTenantState<AdminPlatformRow>(ADMIN_ROW_SLUG);
      if (!remote?.state) return NextResponse.json({ ok: false });
      const affiliates = Array.isArray(remote.state.affiliates)
        ? remote.state.affiliates
        : [];
      const idx = affiliates.findIndex((a) => a.code.toUpperCase() === cleanCode);
      if (idx === -1) return NextResponse.json({ ok: false });
      const target = affiliates[idx];
      const prevSlugs = Array.isArray(target.referredSlugs) ? target.referredSlugs : [];
      if (!prevSlugs.includes(cleanSlug)) {
        const nextAffiliates = [...affiliates];
        nextAffiliates[idx] = {
          ...target,
          referredSlugs: [...prevSlugs, cleanSlug],
        };
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...remote.state,
          affiliates: nextAffiliates,
        });
      }
      return NextResponse.json({ ok: true, code: cleanCode });
    }
    if (body.action === "validate-coupon") {
      const code = (body.code || "").trim().toUpperCase();
      if (!code) {
        return NextResponse.json({ ok: false, error: "أدخل كود الخصم" }, { status: 400 });
      }
      const remote = await fetchTenantState<AdminPlatformRow>(ADMIN_ROW_SLUG);
      const coupons = remote?.state?.coupons || [];
      const found = coupons.find((c) => c.code.toUpperCase() === code && c.active);
      if (!found) {
        return NextResponse.json({ ok: false, error: "كود الخصم غير صالح أو متوقف" }, { status: 404 });
      }
      if (found.expiresAt && Date.now() > found.expiresAt) {
        return NextResponse.json({ ok: false, error: "انتهت صلاحية هذا الكوبون" }, { status: 400 });
      }
      if (found.maxUses > 0 && found.usedCount >= found.maxUses) {
        return NextResponse.json({ ok: false, error: "تم استنفاد الحد الأقصى لاستخدام الكوبون" }, { status: 400 });
      }
      if (body.targetPlan && Array.isArray(found.eligiblePlans) && found.eligiblePlans.length > 0) {
        const normPlan = normalizePlanTier(body.targetPlan);
        if (!found.eligiblePlans.includes(normPlan)) {
          return NextResponse.json(
            { ok: false, error: "هذا الكوبون غير مخصص للباقة المختارة" },
            { status: 400 }
          );
        }
      }
      return NextResponse.json({
        ok: true,
        code: found.code,
        discountType: found.discountType || "percent",
        discountPercent: found.discountPercent,
        discountAmountEgp: found.discountAmountEgp || 0,
        eligiblePlans: found.eligiblePlans || [],
        note: found.note || "",
      });
    }
    return NextResponse.json({ ok: false }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
