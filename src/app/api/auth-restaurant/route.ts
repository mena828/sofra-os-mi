import { NextResponse } from "next/server";
import { fetchAllTenants } from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface TenantPersisted {
  restaurant: RestaurantConfig;
  [key: string]: unknown;
}

export async function POST(req: Request) {
  try {
    const { email, password } = (await req.json()) as { email?: string; password?: string };
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPass = password || "";

    if (!cleanEmail || !cleanPass) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال البريد الإلكتروني وكلمة المرور" },
        { status: 400 }
      );
    }

    const rows = await fetchAllTenants<TenantPersisted>();
    const match = rows.find((r) => {
      if (r.slug === ADMIN_ROW_SLUG || !r.state?.restaurant) return false;
      const restEmail = (r.state.restaurant.ownerEmail || "").trim().toLowerCase();
      const restSlug = r.slug.toLowerCase();
      const restPass = r.state.restaurant.ownerPassword || "";
      const emailMatches = restEmail === cleanEmail || restSlug === cleanEmail;
      return emailMatches && restPass === cleanPass;
    });

    if (!match) {
      return NextResponse.json(
        { ok: false, error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    return NextResponse.json({ ok: true, state: match.state });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر التحقق من الحساب" }, { status: 500 });
  }
}
