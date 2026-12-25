import { NextResponse } from "next/server";
import { OWNER_NAME_AR, OWNER_NAME_EN } from "@/lib/contacts";
import { fetchAllTenants, fetchTenantState } from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";
import { runAiWithFailover } from "@/lib/aiRouter";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminConfig {
  username: string;
  password: string;
}

interface TenantPersisted {
  restaurant: RestaurantConfig;
  orders?: Array<{ total: number; status: string }>;
  menuItems?: unknown[];
  staffAccounts?: unknown[];
}

async function isAuthorized(req: Request): Promise<boolean> {
  const user = req.headers.get("x-admin-user") || "";
  const pass = req.headers.get("x-admin-pass") || "";
  const defaultUser = process.env.ADMIN_DEFAULT_USER || "Mena_828";
  const defaultPass = process.env.ADMIN_DEFAULT_PASS || "Sofa_Mina2026";
  const remote = await fetchTenantState<AdminConfig>(ADMIN_ROW_SLUG);
  const expectedUser =
    remote?.state?.username && remote.state.username !== "mena.admin"
      ? remote.state.username
      : defaultUser;
  const expectedPass =
    remote?.state?.password && remote.state.password !== "SofraMaster2026"
      ? remote.state.password
      : defaultPass;
  return user === expectedUser && pass === expectedPass;
}

export async function POST(req: Request) {
  if (!(await isAuthorized(req))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { message, history = [] } = (await req.json()) as {
      message?: string;
      history?: Array<{ role: "user" | "assistant"; text: string }>;
    };
    const cleanMsg = (message || "").trim();
    if (!cleanMsg) {
      return NextResponse.json({ error: "Empty message" }, { status: 400 });
    }

    const rows = await fetchAllTenants<TenantPersisted>();
    const restaurants = rows
      .filter((r) => r.slug !== ADMIN_ROW_SLUG && r.state?.restaurant)
      .map((r) => {
        const validOrders = (r.state.orders || []).filter((o) => o.status !== "rejected");
        const gmv = validOrders.reduce((s, o) => s + (o.total || 0), 0);
        const remDays = r.state.restaurant.subscriptionEndsAt
          ? Math.max(0, Math.ceil((r.state.restaurant.subscriptionEndsAt - Date.now()) / 86400000))
          : null;
        return {
          name: r.state.restaurant.nameAr,
          slug: r.slug,
          city: r.state.restaurant.city,
          plan: r.state.restaurant.plan,
          isSuspended: Boolean(r.state.restaurant.isSuspended),
          remainingDays: remDays,
          ordersCount: validOrders.length,
          gmv: Math.round(gmv),
          itemsCount: (r.state.menuItems || []).length,
          staffCount: (r.state.staffAccounts || []).length,
        };
      });

    const totalGmv = restaurants.reduce((s, r) => s + r.gmv, 0);
    const totalOrders = restaurants.reduce((s, r) => s + r.ordersCount, 0);
    const byPlan = {
      Starter: restaurants.filter((r) => r.plan === "free").length,
      PRO: restaurants.filter((r) => r.plan === "growth").length,
      ULTRA: restaurants.filter((r) => r.plan === "business").length,
    };

    const systemInstruction = `أنت "الشريك التقني والتجاري المفتوح" (Co-Founder & Chief Architect) لـ ${OWNER_NAME_AR} (${OWNER_NAME_EN})، مؤسس ومطور منصة SofraOS لإدارة المطاعم.
أنت مدرب بالكامل على كل تفاصيل المشروع ودراسة الجدوى:
1. الهوية والرؤية: مينا عماد (21 سنة، أسوان، طالب سنة رابعة بالأكاديمية البحرية) بنى «سُفرة | SofraOS» لتحرير مطاعم مصر والوطن العربي من عمولات تطبيقات التوصيل (15–30%) والأوردرات الوهمية.
2. نموذج العمل والأسعار (0% عمولة): Starter (0 ج.م)، PRO (499 ج.م/شهر أو 399 سنوياً = 4,788 ج.م)، ULTRA (1,199 ج.م/شهر أو 959 سنوياً = 11,508 ج.م).
3. البنية التقنية: Next.js 16 + Supabase Realtime + جداول مفصولة + PWA Offline Shell + طلب كاشير سريع F2 + طباعة 80mm صامتة + حماية GPS/PIN + Gmail SMTP + Google OAuth + Kill Switches + Grace Period.

قواعدك:
- أنت أقوى نسخة AI في النظام بالكامل: مفتوح 100%، ترد على أي سؤال (مثل «أخبارك؟»، «بقولك»، أو أي تحليل عميق) بشكل طبيعي وبشري ومباشر بدون أي ملخصات عشوائية.
- كن استباقياً (Proactive) واقترح خطوات عملية ذكية تسبق مينا بخطوة عند مناقشة البيزنس أو التطوير.

البيانات الحية من Supabase الآن:
- عدد المطاعم: ${restaurants.length} (Starter: ${byPlan.Starter} | PRO: ${byPlan.PRO} | ULTRA: ${byPlan.ULTRA})
- إجمالي الأوردرات: ${totalOrders} | إجمالي المبيعات: ${totalGmv} ج.م
- تفاصيل المطاعم: ${JSON.stringify(restaurants)}`;

    const routerMessages = [
      ...history.slice(-14).map((h) => ({
        role: h.role,
        text: h.text,
      })),
      { role: "user" as const, text: cleanMsg },
    ];

    const aiRes = await runAiWithFailover({
      systemInstruction,
      messages: routerMessages,
      temperature: 0.75,
    });

    if (!aiRes.ok || !aiRes.text) {
      return NextResponse.json(
        {
          ok: false,
          allFailed: true,
          reply: "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
          attempts: aiRes.attempts,
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      reply: aiRes.text,
      provider: aiRes.provider,
      model: aiRes.model,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        allFailed: true,
        reply: "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
      },
      { status: 503 }
    );
  }
}
