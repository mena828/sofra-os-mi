import { NextRequest, NextResponse } from "next/server";
import { insertExpenseInTable, isSupabaseConfigured, listExpensesFromTable } from "@/lib/supabaseRest";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug") || "";
  if (!slug || slug === "nile-grill") {
    return NextResponse.json({ ok: true, items: [], demo: slug === "nile-grill" });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, items: [] });
  }
  const items = await listExpensesFromTable(slug, 100);
  return NextResponse.json({ ok: true, items });
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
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

    const slug = (body.tenantSlug || "").trim();
    if (!slug || body.isDemo || slug === "nile-grill") {
      return NextResponse.json({ ok: true, skippedDemo: true });
    }
    const amount = Number(body.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json({ ok: false, error: "المبلغ يجب أن يكون أكبر من صفر." }, { status: 400 });
    }
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: false, configured: false });
    }

    const ok = await insertExpenseInTable({
      id: body.id || `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantSlug: slug,
      shiftId: body.shiftId ?? null,
      amountEgp: amount,
      category: (body.category || "أخرى").slice(0, 60),
      note: body.note ? String(body.note).slice(0, 500) : null,
      recordedBy: (body.cashierName || "كاشير").slice(0, 80),
      createdAt: body.createdAt || Date.now(),
    });

    return NextResponse.json({ ok });
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
}
