import { NextResponse } from "next/server";
import { BillingRequest } from "./superAdminTypes";
import { normalizePlanTier } from "./types";

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").trim();
const SUPABASE_SERVICE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

let loggedMissingServiceRole = false;

export const MISSING_SERVICE_ROLE_ERROR = {
  ok: false,
  error: "خطأ في إعدادات السيرفر: مفتاح قاعدة البيانات (SUPABASE_SERVICE_ROLE_KEY) غير مضبوط.",
} as const;

export function missingServiceRoleResponse(status = 500): NextResponse {
  return NextResponse.json(MISSING_SERVICE_ROLE_ERROR, { status });
}

function logMissingServiceRole(context: string): void {
  if (!loggedMissingServiceRole) {
    loggedMissingServiceRole = true;
    console.error(
      `[SofraOS][supabaseRest] SUPABASE_SERVICE_ROLE_KEY is missing; server-only operation "${context}" aborted.`
    );
  }
}

export function isSupabaseConfigured(): boolean {
  if (!SUPABASE_SERVICE_KEY && !loggedMissingServiceRole) {
    logMissingServiceRole("isSupabaseConfigured");
  }
  return Boolean(SUPABASE_URL && SUPABASE_SERVICE_KEY);
}

export function isServiceRoleConfigured(): boolean {
  return Boolean(SUPABASE_SERVICE_KEY);
}

function getHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = {
    apikey: SUPABASE_SERVICE_KEY,
    "Content-Type": "application/json",
    ...extra,
  };
  // Legacy JWT service_role keys (eyJ...) require Authorization: Bearer; new sb_secret_ keys use apikey only.
  if (SUPABASE_SERVICE_KEY.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${SUPABASE_SERVICE_KEY}`;
  }
  return headers;
}

export async function fetchTenantState<T>(slug: string): Promise<{ state: T; updatedAt: string } | null> {
  if (!isSupabaseConfigured() || !slug) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_tenants?slug=eq.${encodeURIComponent(slug)}&select=state,updated_at`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ state: T; updated_at: string }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return { state: rows[0].state, updatedAt: rows[0].updated_at };
  } catch {
    return null;
  }
}

export async function upsertTenantState<T>(
  slug: string,
  state: T,
  expectedUpdatedAt?: string
): Promise<boolean> {
  if (!isSupabaseConfigured() || !slug) return false;
  try {
    const nowIso = new Date().toISOString();
    const rest = (state as {
      restaurant?: {
        plan?: string;
        subscriptionEndsAt?: number;
        isSuspended?: boolean;
        isOpen?: boolean;
        deliveryPaused?: boolean;
        referredByCode?: string;
      };
    })?.restaurant;

    const payload: Record<string, unknown> = {
      slug,
      state,
      updated_at: nowIso,
      ...(rest
        ? {
            plan: rest.plan || "free",
            plan_expires_at: rest.subscriptionEndsAt
              ? new Date(rest.subscriptionEndsAt).toISOString()
              : null,
            is_suspended: Boolean(rest.isSuspended),
            referral_code: rest.referredByCode || null,
          }
        : {}),
    };

    // Optimistic locking when expectedUpdatedAt is supplied (mitigates Last-Write-Wins)
    if (expectedUpdatedAt) {
      const patchRes = await fetch(
        `${SUPABASE_URL}/rest/v1/sofra_tenants?slug=eq.${encodeURIComponent(
          slug
        )}&updated_at=eq.${encodeURIComponent(expectedUpdatedAt)}`,
        {
          method: "PATCH",
          headers: getHeaders({ Prefer: "return=representation" }),
          body: JSON.stringify(payload),
        }
      );
      if (patchRes.ok) {
        const updated = (await patchRes.json()) as unknown[];
        if (Array.isArray(updated) && updated.length > 0) {
          if (slug !== "__sofra_super_admin__" && rest) {
            fetch(`${SUPABASE_URL}/rest/v1/sofra_public_pulse`, {
              method: "POST",
              headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
              body: JSON.stringify({
                slug,
                is_open: rest.isOpen !== false,
                delivery_paused: Boolean(rest.deliveryPaused),
                updated_at: nowIso,
              }),
            }).catch(() => {});
          }
          return true;
        }
      }
    }

    const res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_tenants`, {
      method: "POST",
      headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(payload),
    });
    if (res.ok && slug !== "__sofra_super_admin__" && rest) {
      fetch(`${SUPABASE_URL}/rest/v1/sofra_public_pulse`, {
        method: "POST",
        headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
        body: JSON.stringify({
          slug,
          is_open: rest.isOpen !== false,
          delivery_paused: Boolean(rest.deliveryPaused),
          updated_at: nowIso,
        }),
      }).catch(() => {});
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchAllTenants<T>(): Promise<
  Array<{ slug: string; state: T; updated_at: string }>
> {
  if (!isSupabaseConfigured()) return [];
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_tenants?select=slug,state,updated_at&order=updated_at.desc`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ slug: string; state: T; updated_at: string }>;
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export function normalizeEgyptPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("0020")) return "0" + digits.slice(4);
  if (digits.startsWith("20") && digits.length >= 12) return "0" + digits.slice(2);
  return digits;
}

export async function checkDuplicateOwner(
  email: string,
  phone: string
): Promise<{ duplicateEmail: boolean; duplicatePhone: boolean }> {
  if (!isSupabaseConfigured()) return { duplicateEmail: false, duplicatePhone: false };
  try {
    const cleanEmail = email.trim().toLowerCase();
    const normPhone = normalizeEgyptPhone(phone);
    const filters: string[] = [];
    if (cleanEmail) filters.push(`state->restaurant->>ownerEmail.ilike.${encodeURIComponent(cleanEmail)}`);
    if (normPhone) {
      filters.push(`state->restaurant->>ownerPhone.eq.${encodeURIComponent(normPhone)}`);
      if (phone.trim() !== normPhone) {
        filters.push(`state->restaurant->>ownerPhone.eq.${encodeURIComponent(phone.trim())}`);
      }
    }
    if (filters.length === 0) return { duplicateEmail: false, duplicatePhone: false };

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_tenants?or=(${filters.join(",")})&select=slug,restaurant:state->restaurant&limit=5`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return { duplicateEmail: false, duplicatePhone: false };
    const rows = (await res.json()) as Array<{
      slug: string;
      restaurant?: { ownerEmail?: string; ownerPhone?: string };
    }>;
    if (!Array.isArray(rows)) return { duplicateEmail: false, duplicatePhone: false };
    const duplicateEmail = Boolean(
      cleanEmail &&
        rows.some((r) => (r.restaurant?.ownerEmail || "").trim().toLowerCase() === cleanEmail)
    );
    const duplicatePhone = Boolean(
      normPhone &&
        rows.some((r) => normalizeEgyptPhone(r.restaurant?.ownerPhone || "") === normPhone)
    );
    return { duplicateEmail, duplicatePhone };
  } catch {
    return { duplicateEmail: false, duplicatePhone: false };
  }
}

export async function findTenantByEmailOrSlug<T>(
  identifier: string
): Promise<{ slug: string; state: T; updatedAt: string } | null> {
  if (!isSupabaseConfigured() || !identifier) return null;
  try {
    const clean = identifier.trim().toLowerCase();
    const enc = encodeURIComponent(clean);
    const digits = normalizeEgyptPhone(identifier);
    const filters = [
      `slug.eq.${enc}`,
      `state->restaurant->>ownerEmail.ilike.${enc}`,
    ];
    if (digits.length >= 10) {
      filters.push(`state->restaurant->>ownerPhone.eq.${encodeURIComponent(digits)}`);
    }
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_tenants?or=(${filters.join(",")})&select=slug,state,updated_at&limit=1`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ slug: string; state: T; updated_at: string }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return { slug: rows[0].slug, state: rows[0].state, updatedAt: rows[0].updated_at };
  } catch {
    return null;
  }
}

export async function deleteTenantState(slug: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !slug) return false;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_tenants?slug=eq.${encodeURIComponent(slug)}`,
      {
        method: "DELETE",
        headers: getHeaders({ Prefer: "return=minimal" }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function purgeStaleGpsPairs(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_gps_pairs?created_at=lt.${encodeURIComponent(oneHourAgo)}`,
      {
        method: "DELETE",
        headers: getHeaders({ Prefer: "return=minimal" }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function saveGpsPairToSupabase(
  pairId: string,
  lat: number,
  lng: number,
  accuracy: number
): Promise<boolean> {
  if (!isSupabaseConfigured() || !pairId) return false;
  try {
    // Opportunistic cleanup: remove ephemeral GPS pairs older than 1 hour
    const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
    fetch(`${SUPABASE_URL}/rest/v1/sofra_gps_pairs?created_at=lt.${encodeURIComponent(oneHourAgo)}`, {
      method: "DELETE",
      headers: getHeaders({ Prefer: "return=minimal" }),
    }).catch(() => {});

    const res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_gps_pairs`, {
      method: "POST",
      headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify({
        pair_id: pairId,
        lat,
        lng,
        accuracy,
        created_at: new Date().toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchGpsPairFromSupabase(
  pairId: string
): Promise<{ lat: number; lng: number; accuracy: number; createdAt: string } | null> {
  if (!isSupabaseConfigured() || !pairId) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_gps_pairs?pair_id=eq.${encodeURIComponent(pairId)}&select=lat,lng,accuracy,created_at`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{
      lat: number;
      lng: number;
      accuracy: number;
      created_at: string;
    }>;
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return {
      lat: rows[0].lat,
      lng: rows[0].lng,
      accuracy: rows[0].accuracy,
      createdAt: rows[0].created_at,
    };
  } catch {
    return null;
  }
}

export async function upsertOrdersBatch(
  tenantSlug: string,
  orders: Array<{
    id: string;
    orderNumber: number;
    type: string;
    status: string;
    total: number;
    paymentMethod: string;
    tableNumber?: number;
    customerName?: string;
    customerPhone?: string;
    createdAt: number;
  }>
): Promise<boolean> {
  if (!isSupabaseConfigured() || !tenantSlug || !Array.isArray(orders) || orders.length === 0) {
    return false;
  }
  try {
    const rows = orders.slice(0, 50).map((o) => ({
      id: `${tenantSlug}__${o.id}`,
      tenant_slug: tenantSlug,
      order_number: Number(o.orderNumber) || 0,
      order_type: String(o.type || "dine-in"),
      status: String(o.status || "pending"),
      total: Number(o.total) || 0,
      payment_method: String(o.paymentMethod || "cash"),
      table_number: typeof o.tableNumber === "number" ? o.tableNumber : null,
      customer_name: o.customerName ? String(o.customerName) : null,
      customer_phone: o.customerPhone ? String(o.customerPhone) : null,
      payload: o,
      created_at: new Date(o.createdAt || Date.now()).toISOString(),
      updated_at: new Date().toISOString(),
    }));
    const res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_orders`, {
      method: "POST",
      headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(rows),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchOrdersFromTable<T = Record<string, unknown>>(
  tenantSlug: string,
  limit = 500
): Promise<T[]> {
  if (!isSupabaseConfigured() || !tenantSlug) return [];
  try {
    const safeLimit = Math.min(Math.max(1, limit), 1000);
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_orders?tenant_slug=eq.${encodeURIComponent(tenantSlug)}&select=payload&order=created_at.desc&limit=${safeLimit}`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as Array<{ payload?: T }>;
    return rows.map((r) => r.payload).filter((p): p is T => Boolean(p && typeof p === "object"));
  } catch {
    return [];
  }
}

export async function findSiblingBranchSlugsByEmail(ownerEmail: string): Promise<string[]> {
  const clean = (ownerEmail || "").trim().toLowerCase();
  if (!isSupabaseConfigured() || !clean) return [];
  try {
    const all = await fetchAllTenants<{ restaurant?: { ownerEmail?: string; is_demo?: boolean } }>();
    return all
      .filter(
        (t) =>
          t.slug &&
          t.slug !== "nile-grill" &&
          t.slug !== "__sofra_super_admin__" &&
          !t.state?.restaurant?.is_demo &&
          (t.state?.restaurant?.ownerEmail || "").trim().toLowerCase() === clean
      )
      .map((t) => t.slug);
  } catch {
    return [];
  }
}

export async function insertSecurityEvent(params: {
  id: string;
  tenantSlug?: string | null;
  eventType: string;
  details: string;
  createdAt?: number;
}): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_security_events`, {
      method: "POST",
      headers: getHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: params.id,
        tenant_slug: params.tenantSlug ?? null,
        event_type: params.eventType,
        details: params.details.slice(0, 4000),
        created_at: new Date(params.createdAt || Date.now()).toISOString(),
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface SofraSecurityEventRow {
  id: string;
  tenant_slug: string | null;
  event_type: string;
  details: string | null;
  created_at: string;
}

export async function purgeStaleSecurityEvents(days = 7): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const cutoffIso = new Date(Date.now() - days * 86400000).toISOString();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_security_events?created_at=lt.${encodeURIComponent(cutoffIso)}`,
      {
        method: "DELETE",
        headers: getHeaders({ Prefer: "return=minimal" }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function purgeOldOrdersFromTable(
  tenantSlug: string,
  cutoffIso: string
): Promise<boolean> {
  if (!isSupabaseConfigured() || !tenantSlug || !cutoffIso) return false;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_orders?tenant_slug=eq.${encodeURIComponent(
        tenantSlug
      )}&created_at=lt.${encodeURIComponent(cutoffIso)}`,
      {
        method: "DELETE",
        headers: getHeaders({ Prefer: "return=minimal" }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function upsertDailyShiftSummariesTable(
  tenantSlug: string,
  summaries: Array<{
    dateKey: string;
    ordersCount: number;
    grossSales: number;
    cashSales: number;
    instapaySales: number;
    cardSales: number;
    totalExpenses: number;
    netProfit: number;
    cashVariance: number;
    voidsCount: number;
    updatedAt: number;
  }>
): Promise<boolean> {
  if (!isSupabaseConfigured() || !tenantSlug || summaries.length === 0) return false;
  try {
    const rows = summaries.map((s) => ({
      id: `${tenantSlug}__${s.dateKey}`,
      tenant_slug: tenantSlug,
      date_key: s.dateKey,
      orders_count: s.ordersCount,
      gross_sales: s.grossSales,
      cash_sales: s.cashSales,
      instapay_sales: s.instapaySales,
      card_sales: s.cardSales,
      total_expenses: s.totalExpenses,
      net_profit: s.netProfit,
      cash_variance: s.cashVariance,
      voids_count: s.voidsCount,
      updated_at: new Date(s.updatedAt || Date.now()).toISOString(),
    }));
    const res = await fetch(`${SUPABASE_URL}/rest/v1/daily_shift_summaries`, {
      method: "POST",
      headers: getHeaders({ Prefer: "resolution=merge-duplicates,return=minimal" }),
      body: JSON.stringify(rows),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listSecurityEvents(params?: {
  limit?: number;
  eventType?: string;
}): Promise<SofraSecurityEventRow[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const limit = Math.min(Math.max(params?.limit || 120, 1), 300);
    const typeFilter =
      params?.eventType && params.eventType !== "all"
        ? `&event_type=eq.${encodeURIComponent(params.eventType)}`
        : "";
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_security_events?select=id,tenant_slug,event_type,details,created_at${typeFilter}&order=created_at.desc&limit=${limit}`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as SofraSecurityEventRow[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

export async function countRecentFailedAdminLogins(
  ip: string,
  windowMs: number
): Promise<number> {
  if (!isSupabaseConfigured() || !ip || ip === "unknown") return 0;
  try {
    const sinceIso = new Date(Date.now() - windowMs).toISOString();
    const safeIp = ip.replace(/[^a-zA-Z0-9.:_-]/g, "");
    if (!safeIp) return 0;
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_security_events?event_type=in.(admin_login_failed,admin_google_login_failed)&created_at=gte.${encodeURIComponent(
        sinceIso
      )}&details=ilike.*${encodeURIComponent(safeIp)}*&select=id&limit=20`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return 0;
    const rows = (await res.json()) as Array<{ id: string }>;
    return Array.isArray(rows) ? rows.length : 0;
  } catch {
    return 0;
  }
}

export interface SofraExpenseRow {
  id: string;
  tenant_slug: string;
  shift_id: string | null;
  amount_egp: number | string;
  category: string;
  note: string | null;
  recorded_by: string;
  created_at: string;
}

export async function insertExpenseInTable(params: {
  id: string;
  tenantSlug: string;
  shiftId?: string | null;
  amountEgp: number;
  category: string;
  note?: string | null;
  recordedBy: string;
  createdAt?: number;
}): Promise<boolean> {
  if (!isSupabaseConfigured() || !params.id || !params.tenantSlug) return false;
  const payload = {
    id: params.id,
    tenant_slug: params.tenantSlug,
    shift_id: params.shiftId ?? null,
    amount_egp: Math.max(0, Number(params.amountEgp) || 0),
    category: params.category || "أخرى",
    note: params.note ? params.note.slice(0, 500) : null,
    recorded_by: params.recordedBy || "كاشير",
    created_at: new Date(params.createdAt || Date.now()).toISOString(),
  };
  try {
    let res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_expenses`, {
      method: "POST",
      headers: getHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify(payload),
    });
    // If shift_id isn't registered in sofra_shifts yet, retry cleanly with shift_id: null
    if (!res.ok && payload.shift_id) {
      res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_expenses`, {
        method: "POST",
        headers: getHeaders({ Prefer: "return=minimal" }),
        body: JSON.stringify({ ...payload, shift_id: null }),
      });
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function listExpensesFromTable(
  tenantSlug: string,
  limit = 100
): Promise<SofraExpenseRow[]> {
  if (!isSupabaseConfigured() || !tenantSlug) return [];
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_expenses?tenant_slug=eq.${encodeURIComponent(
        tenantSlug
      )}&select=*&order=created_at.desc&limit=${Math.max(1, Math.min(200, limit))}`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as SofraExpenseRow[];
    return Array.isArray(rows) ? rows : [];
  } catch {
    return [];
  }
}

// ============================================================================
// Billing Requests Table CRUD (public.sofra_billing_requests)
// ============================================================================

export interface SofraBillingRequestRow {
  id: string;
  tenant_slug: string | null;
  target_plan: string;
  billing_cycle: string;
  amount_egp: number | string;
  payment_method: string;
  tx_ref: string;
  coupon_code: string | null;
  status: string;
  reject_reason: string | null;
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
  screenshot_public_id: string | null;
  screenshot_url: string | null;
  previous_plan: string | null;
  previous_plan_expires_at: string | null;
  is_test: boolean;
  admin_note: string | null;
  tenant_slug_snapshot: string | null;
  tenant_name_snapshot: string | null;
  updated_at: string;
}

export function mapBillingRowToDomain(row: SofraBillingRequestRow): BillingRequest {
  const slug = row.tenant_slug || row.tenant_slug_snapshot || "";
  const cycle = row.billing_cycle === "yearly" ? "yearly" : "monthly";
  const status: BillingRequest["status"] =
    row.status === "approved" || row.status === "rejected" ? row.status : "pending";
  const screenshotUrl = row.screenshot_url || undefined;

  return {
    id: row.id,
    tenantSlug: slug,
    restaurantName: row.tenant_name_snapshot || slug,
    ownerEmail: "",
    ownerPhone: "",
    targetPlan: normalizePlanTier(row.target_plan),
    billingCycle: cycle,
    months: cycle === "yearly" ? 12 : 1,
    amountEgp: Number(row.amount_egp) || 0,
    paymentMethod: row.payment_method === "wallet" ? "wallet" : "instapay",
    txRef: row.tx_ref,
    couponCode: row.coupon_code || undefined,
    screenshotUrl,
    screenshotPublicId: row.screenshot_public_id || undefined,
    screenshotTempDataUrl: status === "pending" ? screenshotUrl : undefined,
    status,
    rejectReason: row.reject_reason || undefined,
    reviewedBy: row.reviewed_by || undefined,
    adminNote: row.admin_note || undefined,
    isLegacy: false,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : Date.now(),
    reviewedAt: row.reviewed_at ? new Date(row.reviewed_at).getTime() : undefined,
  };
}

export async function listBillingRequestsFromTable(limit = 100): Promise<BillingRequest[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?select=*&order=created_at.desc&limit=${Math.max(1, Math.min(200, limit))}`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return [];
    const rows = (await res.json()) as SofraBillingRequestRow[];
    return Array.isArray(rows) ? rows.map(mapBillingRowToDomain) : [];
  } catch {
    return [];
  }
}

export async function fetchBillingRequestById(id: string): Promise<BillingRequest | null> {
  if (!isSupabaseConfigured() || !id) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(id)}&select=*&limit=1`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return mapBillingRowToDomain(rows[0]);
  } catch {
    return null;
  }
}

export async function fetchPendingBillingRequestBySlug(slug: string): Promise<BillingRequest | null> {
  if (!isSupabaseConfigured() || !slug) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?tenant_slug=eq.${encodeURIComponent(slug)}&status=eq.pending&select=*&order=created_at.desc&limit=1`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return mapBillingRowToDomain(rows[0]);
  } catch {
    return null;
  }
}

export async function findActiveBillingByTxRef(
  txRef: string,
  excludeId?: string
): Promise<BillingRequest | null> {
  if (!isSupabaseConfigured() || !txRef.trim()) return null;
  try {
    const clean = txRef.trim();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?tx_ref=ilike.${encodeURIComponent(clean)}&status=neq.rejected&select=*&limit=5`,
      { headers: getHeaders(), cache: "no-store" }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    if (!Array.isArray(rows)) return null;
    const match = rows.find(
      (r) => r.tx_ref.trim().toLowerCase() === clean.toLowerCase() && (!excludeId || r.id !== excludeId)
    );
    return match ? mapBillingRowToDomain(match) : null;
  } catch {
    return null;
  }
}

export async function createBillingRequestInTable(params: {
  id: string;
  tenantSlug: string;
  restaurantName: string;
  targetPlan: string;
  billingCycle: "monthly" | "yearly";
  amountEgp: number;
  paymentMethod: "instapay" | "wallet";
  txRef: string;
  couponCode?: string | null;
  screenshotUrl?: string | null;
  screenshotPublicId?: string | null;
  createdAt?: number;
}): Promise<boolean> {
  if (!isSupabaseConfigured() || !params.id || !params.tenantSlug) return false;
  try {
    const nowIso = new Date(params.createdAt || Date.now()).toISOString();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/sofra_billing_requests`, {
      method: "POST",
      headers: getHeaders({ Prefer: "return=minimal" }),
      body: JSON.stringify({
        id: params.id,
        tenant_slug: params.tenantSlug,
        tenant_slug_snapshot: params.tenantSlug,
        tenant_name_snapshot: params.restaurantName || params.tenantSlug,
        target_plan: normalizePlanTier(params.targetPlan),
        billing_cycle: params.billingCycle === "yearly" ? "yearly" : "monthly",
        amount_egp: Number(params.amountEgp) || 0,
        payment_method: params.paymentMethod === "wallet" ? "wallet" : "instapay",
        tx_ref: params.txRef.trim(),
        coupon_code: params.couponCode?.trim().toUpperCase() || null,
        status: "pending",
        screenshot_url: params.screenshotUrl || null,
        screenshot_public_id: params.screenshotPublicId || null,
        created_at: nowIso,
        updated_at: nowIso,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function updatePendingBillingProofInTable(params: {
  id: string;
  tenantSlug: string;
  txRef?: string;
  screenshotUrl?: string;
  screenshotPublicId?: string | null;
}): Promise<BillingRequest | null> {
  if (!isSupabaseConfigured() || !params.id || !params.tenantSlug) return null;
  try {
    const patch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (params.txRef?.trim()) patch.tx_ref = params.txRef.trim();
    if (params.screenshotUrl) {
      patch.screenshot_url = params.screenshotUrl;
      patch.screenshot_public_id = params.screenshotPublicId ?? null;
    }

    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(
        params.id
      )}&tenant_slug=eq.${encodeURIComponent(params.tenantSlug)}&status=eq.pending`,
      {
        method: "PATCH",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify(patch),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    if (!Array.isArray(rows) || rows.length === 0) return null;
    return mapBillingRowToDomain(rows[0]);
  } catch {
    return null;
  }
}

export async function decideBillingRequestInTable(params: {
  id: string;
  status: "approved" | "rejected";
  rejectReason?: string | null;
  reviewedBy: string;
  adminNote?: string | null;
  preserveProof?: boolean;
}): Promise<boolean> {
  if (!isSupabaseConfigured() || !params.id) return false;
  try {
    const nowIso = new Date().toISOString();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(
        params.id
      )}&status=eq.pending`,
      {
        method: "PATCH",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify({
          status: params.status,
          reject_reason: params.status === "rejected" ? params.rejectReason || null : null,
          reviewed_by: params.reviewedBy,
          reviewed_at: nowIso,
          updated_at: nowIso,
          ...(params.preserveProof ? {} : { screenshot_url: null, screenshot_public_id: null }),
          ...(params.adminNote !== undefined ? { admin_note: params.adminNote } : {}),
        }),
      }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

export async function undoBillingApprovalInTable(id: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !id) return false;
  try {
    const nowIso = new Date().toISOString();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(
        id
      )}&status=eq.approved`,
      {
        method: "PATCH",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify({
          status: "pending",
          reviewed_by: null,
          reviewed_at: null,
          reject_reason: null,
          updated_at: nowIso,
        }),
      }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

export async function clearBillingProofInTable(id: string): Promise<boolean> {
  if (!isSupabaseConfigured() || !id) return false;
  try {
    const nowIso = new Date().toISOString();
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: getHeaders({ Prefer: "return=representation" }),
        body: JSON.stringify({
          screenshot_url: null,
          screenshot_public_id: null,
          updated_at: nowIso,
        }),
      }
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function deletePendingBillingRequestFromTable(
  id: string,
  tenantSlug: string
): Promise<boolean> {
  if (!isSupabaseConfigured() || !id || !tenantSlug) return false;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/sofra_billing_requests?id=eq.${encodeURIComponent(
        id
      )}&tenant_slug=eq.${encodeURIComponent(tenantSlug)}&status=eq.pending`,
      {
        method: "DELETE",
        headers: getHeaders({ Prefer: "return=representation" }),
      }
    );
    if (!res.ok) return false;
    const rows = (await res.json()) as SofraBillingRequestRow[];
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}
