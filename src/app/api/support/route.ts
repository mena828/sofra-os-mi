import { NextResponse } from "next/server";
import { fetchTenantState, upsertTenantState } from "@/lib/supabaseRest";
import { SupportTicket } from "@/lib/superAdminTypes";
import { PlanTier } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminRow {
  supportTickets?: SupportTicket[];
  [key: string]: unknown;
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = searchParams.get("slug") || "";
  if (!slug) return NextResponse.json({ tickets: [] });

  const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
  const all = Array.isArray(remote?.state?.supportTickets) ? remote!.state.supportTickets! : [];
  return NextResponse.json({
    tickets: all.filter((t) => t.tenantSlug === slug).slice(0, 20),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantSlug?: string;
      restaurantName?: string;
      plan?: PlanTier;
      subject?: string;
      message?: string;
    };
    if (!body.tenantSlug || !body.subject?.trim() || !body.message?.trim()) {
      return NextResponse.json(
        { ok: false, error: "يرجى كتابة عنوان التذكرة وتفاصيل المشكلة" },
        { status: 400 }
      );
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existing = Array.isArray(adminState.supportTickets) ? adminState.supportTickets : [];

    const ticket: SupportTicket = {
      id: `tkt-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`,
      tenantSlug: body.tenantSlug,
      restaurantName: body.restaurantName || body.tenantSlug,
      plan: body.plan || "free",
      subject: body.subject.trim(),
      message: body.message.trim(),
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
