import { NextResponse } from "next/server";
import { fetchTenantState, isSupabaseConfigured, upsertTenantState } from "@/lib/supabaseRest";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") || "nile-grill";
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, found: false });
  }
  const remote = await fetchTenantState(slug);
  if (!remote) {
    return NextResponse.json({ configured: true, found: false });
  }
  return NextResponse.json({
    configured: true,
    found: true,
    state: remote.state,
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
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ configured: false, ok: false });
    }
    const ok = await upsertTenantState(slug, state);
    return NextResponse.json({ configured: true, ok });
  } catch {
    return NextResponse.json({ error: "Failed to sync tenant state" }, { status: 500 });
  }
}
