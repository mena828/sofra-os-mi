import { NextResponse } from "next/server";
import { fetchTenantState } from "@/lib/supabaseRest";
import {
  DEFAULT_MOBILE_APP_CONFIG,
  MobileAppConfig,
} from "@/lib/superAdminTypes";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminMobileConfigRow {
  mobileAppConfig?: Partial<MobileAppConfig>;
}

const CORS_HEADERS = {
  "Cache-Control": "no-store",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  const remote = await fetchTenantState<AdminMobileConfigRow>(ADMIN_ROW_SLUG);
  const raw = remote?.state?.mobileAppConfig || {};
  const config: MobileAppConfig = {
    latestVersion: String(raw.latestVersion || DEFAULT_MOBILE_APP_CONFIG.latestVersion).trim(),
    minVersion: String(raw.minVersion || DEFAULT_MOBILE_APP_CONFIG.minVersion).trim(),
    apkDownloadUrl: String(raw.apkDownloadUrl || "").trim(),
    playStoreUrl: String(raw.playStoreUrl || "").trim(),
    appAnnouncement: String(raw.appAnnouncement || "").trim(),
    forceUpdate: Boolean(raw.forceUpdate),
    ownerAppEnabled: raw.ownerAppEnabled !== false,
    ...(typeof raw.updatedAt === "number" ? { updatedAt: raw.updatedAt } : {}),
  };

  return NextResponse.json(
    {
      ok: true,
      ...config,
      mobileAppConfig: config,
    },
    { headers: CORS_HEADERS }
  );
}
