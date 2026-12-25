import { NextResponse } from "next/server";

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
