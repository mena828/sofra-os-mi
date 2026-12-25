import { NextResponse } from "next/server";
import { fetchTenantState, upsertTenantState } from "@/lib/supabaseRest";
import { getRequestAuthContext } from "@/lib/adminAuth";
import { SupportTicket } from "@/lib/superAdminTypes";
import { PlanTier } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminRow {
  supportTickets?: SupportTicket[];
  [key: string]: unknown;
}

export async function GET(req: Request) {
  const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
  if (!isAdmin && !sessionSlug) {
    return NextResponse.json({ ok: false, error: "يجب تسجيل الدخول أولاً", tickets: [] }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const requestedSlug = (searchParams.get("slug") || "").trim().toLowerCase();

  if (!isAdmin && requestedSlug && requestedSlug !== sessionSlug) {
    return NextResponse.json({ ok: false, error: "غير مصرح بالوصول لتذاكر مطعم آخر", tickets: [] }, { status: 403 });
  }

  const targetSlug = isAdmin ? requestedSlug : sessionSlug!;
  const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
  const all = Array.isArray(remote?.state?.supportTickets) ? remote!.state.supportTickets! : [];

  if (isAdmin && !targetSlug) {
    return NextResponse.json({ ok: true, tickets: all.slice(0, 50) });
  }

  return NextResponse.json({
    ok: true,
    tickets: all.filter((t) => t.tenantSlug?.toLowerCase() === targetSlug).slice(0, 20),
  });
}

export async function POST(req: Request) {
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json({ ok: false, error: "يجب تسجيل الدخول أولاً" }, { status: 401 });
    }

    const body = (await req.json()) as {
      tenantSlug?: string;
      restaurantName?: string;
      plan?: PlanTier;
      subject?: string;
      message?: string;
    };
    const requestedSlug = (body.tenantSlug || "").trim().toLowerCase();
    if (!requestedSlug || !body.subject?.trim() || !body.message?.trim()) {
      return NextResponse.json(
        { ok: false, error: "يرجى كتابة عنوان التذكرة وتفاصيل المشكلة" },
        { status: 400 }
      );
    }

    if (!isAdmin && requestedSlug !== sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "غير مصرح بإرسال تذكرة باسم مطعم آخر" },
        { status: 403 }
      );
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existing = Array.isArray(adminState.supportTickets) ? adminState.supportTickets : [];

    const ticket: SupportTicket = {
      id: `tkt-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      tenantSlug: requestedSlug,
      restaurantName: body.restaurantName || requestedSlug,
      plan: body.plan || "free",
      subject: body.subject.trim().slice(0, 160),
      message: body.message.trim().slice(0, 2000),
      status: "open",
      createdAt: Date.now(),
    };

    await upsertTenantState(ADMIN_ROW_SLUG, {
      ...adminState,
      supportTickets: [ticket, ...existing].slice(0, 150),
    });

    return NextResponse.json({ ok: true, ticket });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر إرسال التذكرة" }, { status: 500 });
  }
}
