import { NextResponse } from "next/server";
import { checkDuplicateOwner, findTenantByEmailOrSlug } from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface TenantPersisted {
  restaurant: RestaurantConfig;
  [key: string]: unknown;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: string;
      email?: string;
      phone?: string;
      password?: string;
    };

    if (body.action === "check-duplicate") {
      const { duplicateEmail, duplicatePhone } = await checkDuplicateOwner(
        body.email || "",
        body.phone || ""
      );
      if (duplicateEmail && duplicatePhone) {
        return NextResponse.json(
          {
            ok: false,
            field: "both",
            error: "رقم الموبايل والبريد الإلكتروني مسجلين بحساب مطعم تاني بالفعل — استخدم بيانات جديدة أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      if (duplicatePhone) {
        return NextResponse.json(
          {
            ok: false,
            field: "phone",
            error: "رقم الموبايل ده مربوط بحساب مطعم تاني بالفعل — جرب رقم تاني أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      if (duplicateEmail) {
        return NextResponse.json(
          {
            ok: false,
            field: "email",
            error: "البريد الإلكتروني ده مسجل بحساب مطعم تاني بالفعل — جرب إيميل تاني أو سجل دخول!",
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ ok: true });
    }

    const { email, password } = body;
    const cleanEmail = (email || "").trim().toLowerCase();
    const cleanPass = password || "";

    if (!cleanEmail || !cleanPass) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال البريد الإلكتروني وكلمة المرور" },
        { status: 400 }
      );
    }

    const match = await findTenantByEmailOrSlug<TenantPersisted>(cleanEmail);
    if (!match || match.slug === ADMIN_ROW_SLUG || !match.state?.restaurant) {
      return NextResponse.json(
        { ok: false, error: "البريد الإلكتروني أو كلمة المرور غير صحيحة" },
        { status: 401 }
      );
    }

    const restPass = match.state.restaurant.ownerPassword || "";
    if (restPass !== cleanPass) {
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
