import { NextResponse } from "next/server";
import {
  deleteTenantState,
  fetchAllTenants,
  fetchTenantState,
  isSupabaseConfigured,
  purgeStaleGpsPairs,
  purgeStaleSecurityEvents,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { deleteCloudinaryAsset, extractCloudinaryPublicId } from "@/lib/cloudinary";
import { safeTimingEqual } from "@/lib/security";
import { BillingRequest, BillingRequestMeta } from "@/lib/superAdminTypes";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminMaintenanceRow {
  billingRequests?: BillingRequest[];
  billingMeta?: Record<string, BillingRequestMeta>;
  updatedAt?: number;
}

export async function GET(req: Request) {
  const cronSecret = (process.env.CRON_SECRET || "").trim();
  if (!cronSecret) {
    return NextResponse.json(
      { ok: false, configured: false, error: "CRON_SECRET not configured" },
      { status: 503 }
    );
  }
  const authHeader = req.headers.get("authorization") || "";
  if (!safeTimingEqual(authHeader, `Bearer ${cronSecret}`)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Supabase not configured" }, { status: 503 });
  }

  let deletedCorrupt = 0;
  let trimmedTenants = 0;
  let proofsCleaned = 0;
  let staleAuditCleaned = false;

  try {
    await purgeStaleGpsPairs();
    staleAuditCleaned = await purgeStaleSecurityEvents(7);
    const rows = await fetchAllTenants<{
      restaurant?: unknown;
      orders?: Array<{ status?: string }>;
      waiterCalls?: Array<{ resolved?: boolean }>;
    }>();

    for (const r of rows) {
      if (r.slug === ADMIN_ROW_SLUG) continue;
      if (!r.state?.restaurant) {
        await deleteTenantState(r.slug);
        deletedCorrupt++;
        continue;
      }
      const orders = r.state.orders || [];
      const active = orders.filter((o) => o.status !== "completed" && o.status !== "rejected");
      const archived = orders.filter((o) => o.status === "completed" || o.status === "rejected");
      const calls = r.state.waiterCalls || [];
      const unresolvedCalls = calls.filter((c) => !c.resolved);
      const resolvedCalls = calls.filter((c) => c.resolved);

      if (archived.length > 80 || resolvedCalls.length > 5) {
        await upsertTenantState(r.slug, {
          ...r.state,
          orders: [...active, ...archived.slice(0, 80)],
          waiterCalls: [...unresolvedCalls, ...resolvedCalls.slice(0, 5)],
        });
        trimmedTenants++;
      }
    }

    const adminRow = await fetchTenantState<AdminMaintenanceRow>(ADMIN_ROW_SLUG);
    if (adminRow?.state) {
      const now = Date.now();
      const metaMap = { ...(adminRow.state.billingMeta || {}) };
      const reqs = adminRow.state.billingRequests || [];
      const nextReqs: BillingRequest[] = [];
      for (const item of reqs) {
        const m = metaMap[item.id];
        const delMs = m?.proofDeleteAfterIso ? Date.parse(m.proofDeleteAfterIso) : NaN;
        if (Number.isFinite(delMs) && delMs <= now) {
          const pubId =
            item.screenshotPublicId ||
            (item.screenshotUrl ? extractCloudinaryPublicId(item.screenshotUrl) : null);
          if (pubId) {
            await deleteCloudinaryAsset(pubId).catch(() => {});
          }
          const cleaned = { ...item };
          delete cleaned.screenshotTempDataUrl;
          delete cleaned.screenshotUrl;
          delete cleaned.screenshotPublicId;
          metaMap[item.id] = { ...m, proofDeleteAfterIso: null, proofCleanedAt: now };
          proofsCleaned++;
          nextReqs.push(cleaned);
        } else {
          nextReqs.push(item);
        }
      }
      if (proofsCleaned > 0) {
        await upsertTenantState(ADMIN_ROW_SLUG, {
          ...adminRow.state,
          billingRequests: nextReqs,
          billingMeta: metaMap,
          updatedAt: now,
        });
      }
    }
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Maintenance error" },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    stats: { deletedCorrupt, trimmedTenants, proofsCleaned, staleAuditCleaned },
  });
}
