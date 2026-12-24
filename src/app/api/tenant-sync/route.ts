import { NextResponse } from "next/server";
import {
  fetchTenantState,
  isSupabaseConfigured,
  upsertOrdersBatch,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { sanitizeTenantState, verifySessionToken } from "@/lib/security";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") || "nile-grill";
  const since = searchParams.get("since") || "";

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, found: false });
  }
  const remote = await fetchTenantState(slug);
  if (!remote) {
    return NextResponse.json({ configured: true, found: false });
  }
  // Bandwidth saver: if client already has this exact updatedAt, return 17-byte response
  if (since && remote.updatedAt === since) {
    return NextResponse.json({
      configured: true,
      found: true,
      changed: false,
      updatedAt: remote.updatedAt,
    });
  }
  const isOwner = verifySessionToken(req.headers.get("cookie"), slug);
  return NextResponse.json({
    configured: true,
    found: true,
    changed: true,
    state: sanitizeTenantState(remote.state as Record<string, unknown>, isOwner),
    updatedAt: remote.updatedAt,
  });
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { slug, state } = body as { slug?: string; state?: unknown };
    if (!slug || !state) {
      return NextResponse.json({ error: "Missing slug or state" }, { status: 400 });
    }
    // Never allow public tenant-sync to overwrite the shared demo or super-admin row
    if (slug === "nile-grill" || slug === "__sofra_super_admin__") {
      return NextResponse.json({ configured: true, ok: false, protected: true }, { status: 403 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ configured: false, ok: false });
    }
    const ok = await upsertTenantState(slug, state);
    if (ok && typeof state === "object" && state !== null && Array.isArray((state as { orders?: unknown[] }).orders)) {
      const orders = (state as { orders: Parameters<typeof upsertOrdersBatch>[1] }).orders;
      upsertOrdersBatch(slug, orders).catch(() => {});
    }
    return NextResponse.json({ configured: true, ok });
  } catch {
    return NextResponse.json({ error: "Failed to sync tenant state" }, { status: 500 });
  }
}
