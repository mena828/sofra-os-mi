import { NextRequest, NextResponse } from "next/server";
import {
  fetchTenantState,
  insertExpenseInTable,
  isSupabaseConfigured,
  listExpensesFromTable,
} from "@/lib/supabaseRest";
import { verifySessionToken, verifyTerminalToken } from "@/lib/security";
import { isAuthorizedSuperAdmin } from "@/lib/adminAuth";
import { PairedTerminalRecord } from "@/lib/terminalPairing";

const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface TenantExpenseAuthState {
  restaurant?: { is_demo?: boolean; sessionVersion?: number };
  pairedTerminals?: PairedTerminalRecord[];
}

async function authorizeTenantExpenseCaller(
  req: NextRequest,
  slug: string,
  state?: TenantExpenseAuthState | null
): Promise<boolean> {
  const cookieHeader = req.headers.get("cookie");
  const serverVer = Number(state?.restaurant?.sessionVersion) || 1;
  if (verifySessionToken(cookieHeader, slug, serverVer)) return true;
  if (await isAuthorizedSuperAdmin(cookieHeader)) return true;
  const termToken = req.headers.get("x-sofra-terminal-token");
  const verifiedTerm = verifyTerminalToken(termToken, slug);
  if (verifiedTerm && state) {
    const pairedList = Array.isArray(state.pairedTerminals) ? state.pairedTerminals : [];
    if (pairedList.some((t) => t.id === verifiedTerm.terminalId && !t.revoked)) {
      return true;
    }
  }
  return false;
}

export async function GET(req: NextRequest) {
  const slug = (req.nextUrl.searchParams.get("slug") || "").trim().toLowerCase();
  if (!slug || slug === "nile-grill") {
    return NextResponse.json({ ok: true, items: [], demo: slug === "nile-grill" });
  }
  if (!SLUG_RE.test(slug) || slug === "__sofra_super_admin__") {
    return NextResponse.json({ ok: false, items: [], error: "Invalid tenant slug" }, { status: 400 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, items: [] });
  }
  const tenant = await fetchTenantState<TenantExpenseAuthState>(slug);
  if (!tenant?.state?.restaurant || tenant.state.restaurant.is_demo) {
    return NextResponse.json({ ok: true, items: [], demo: Boolean(tenant?.state?.restaurant?.is_demo) });
  }
  if (!(await authorizeTenantExpenseCaller(req, slug, tenant.state))) {
    return NextResponse.json({ ok: false, items: [], error: "Unauthorized" }, { status: 401 });
  }
  const items = await listExpensesFromTable(slug, 100);
  return NextResponse.json({ ok: true, items });
}

export async function POST(req: NextRequest) {
  try {
    const rawText = await req.text();
    if (rawText.length > 8192) {
      return NextResponse.json({ ok: false, error: "Payload too large" }, { status: 413 });
    }
    const body = JSON.parse(rawText) as {
      id?: string;
      tenantSlug?: string;
      isDemo?: boolean;
      shiftId?: string | null;
      amount?: number;
      category?: string;
      note?: string;
      cashierName?: string;
      createdAt?: number;
    };

    const slug = (body.tenantSlug || "").trim().toLowerCase();
    if (!slug || body.isDemo || slug === "nile-grill") {
      return NextResponse.json({ ok: true, skippedDemo: true });
    }
    if (!SLUG_RE.test(slug) || slug === "__sofra_super_admin__") {
      return NextResponse.json({ ok: false, error: "معرف المطعم غير صالح." }, { status: 400 });
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      return NextResponse.json({ ok: false, error: "المبلغ يجب أن يكون بين 1 و 1,000,000 ج.م." }, { status: 400 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: false, configured: false });
    }

    const tenant = await fetchTenantState<TenantExpenseAuthState>(slug);
    if (!tenant?.state?.restaurant || tenant.state.restaurant.is_demo) {
      return NextResponse.json({ ok: true, skippedDemo: true });
    }
    if (!(await authorizeTenantExpenseCaller(req, slug, tenant.state))) {
      return NextResponse.json({ ok: false, error: "غير مصرح لهذا المطعم." }, { status: 401 });
    }

    const ok = await insertExpenseInTable({
      id: (body.id ? String(body.id).slice(0, 64) : "") || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantSlug: slug,
      shiftId: body.shiftId ? String(body.shiftId).slice(0, 64) : null,
      amountEgp: Math.round(amount * 100) / 100,
      category: (body.category || "أخرى").slice(0, 60),
      note: body.note ? String(body.note).slice(0, 500) : null,
      recordedBy: (body.cashierName || "كاشير").slice(0, 80),
      createdAt: Number.isFinite(Number(body.createdAt)) ? Number(body.createdAt) : Date.now(),
    });

    return NextResponse.json({ ok });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
