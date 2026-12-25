import { NextResponse } from "next/server";
import { DEV_WHATSAPP, INSTAPAY_NUMBER, OWNER_NAME_AR } from "@/lib/contacts";
import { fetchTenantState } from "@/lib/supabaseRest";
import { normalizePlanTier } from "@/lib/types";
import {
  DEFAULT_KILL_SWITCHES,
  DEFAULT_LANDING_CMS,
  DEFAULT_PLATFORM_PLANS,
  KillSwitches,
  LandingCmsConfig,
  PlatformCoupon,
  PlatformPlansMap,
} from "@/lib/superAdminTypes";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminPlatformRow {
  paymentNumber?: string;
  walletNumber?: string;
  instapayHandle?: string;
  paymentName?: string;
  allowRegistrations?: boolean;
  platformAnnouncement?: string;
  announcementType?: "feature" | "maintenance";
  graceDays?: number;
  platformPlans?: PlatformPlansMap;
  killSwitches?: KillSwitches;
  landingCms?: LandingCmsConfig;
  coupons?: PlatformCoupon[];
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
  return NextResponse.json(
    {
      instapayNumber: s?.paymentNumber || INSTAPAY_NUMBER,
      walletNumber: s?.walletNumber || DEV_WHATSAPP,
      instapayHandle: s?.instapayHandle || "",
      paymentName: s?.paymentName || OWNER_NAME_AR,
      allowRegistrations: s?.allowRegistrations !== false && killSwitches.newRegistrations !== false,
      platformAnnouncement: s?.platformAnnouncement || "",
      announcementType: s?.announcementType || "feature",
      graceDays: typeof s?.graceDays === "number" ? s.graceDays : 3,
      platformPlans: mergedPlans,
      killSwitches,
      landingCms: { ...DEFAULT_LANDING_CMS, ...(s?.landingCms || {}) },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { action?: string; code?: string; targetPlan?: string };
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
