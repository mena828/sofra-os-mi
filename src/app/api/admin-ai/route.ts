import { NextResponse } from "next/server";
import { fetchAllTenants, fetchTenantState } from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";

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

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({
        reply: `أهلاً يا مينا! حالياً عندك ${restaurants.length} مطعم مسجل على سُفرة بإجمالي ${totalOrders} أوردر ومبيعات ${totalGmv} ج.م (Starter: ${byPlan.Starter} | PRO: ${byPlan.PRO} | ULTRA: ${byPlan.ULTRA}).\n\n⚠️ تنبيه: مفتاح GEMINI_API_KEY غير مضاف في البيئة الحالية، عشان كده أنا في الوضع المختصر. أضف GEMINI_API_KEY في .env.local أو Vercel وهشتغل معاك كـ AI مفتوح بالكامل!`,
      });
    }

    const systemInstruction = `أنت "مستشار سُفرة المفتوح" — الشريك الذكي والحصري لـ مينا عماد (Mena Emad)، مالك ومطور منصة SofraOS لإدارة المطاعم.
أسلوبك:
- مفتوح ومرن 100%: تتكلم مع مينا في أي موضوع يطلبه (إدارة المنصة، تحليل المبيعات، أفكار تسويق ومبيعات في مصر وأسوان، تطوير الكود، حلول مشاكل المطاعم، أو أي نقاش عام وحر) بدون قيود جامدة.
- اللهجة: مصرية ذكية، عملية، صريحة، ومحفزة كشريك تقني وتجاري حقيقي.
- تذكر سياق المحادثة السابقة وتابع معاه خطوة بخطوة.

البيانات الحية الآن من قاعدة بيانات Supabase:
- عدد المطاعم المسجلة: ${restaurants.length}
- توزيع الباقات: Starter (${byPlan.Starter}) | PRO (${byPlan.PRO}) | ULTRA (${byPlan.ULTRA})
- إجمالي الطلبات: ${totalOrders}
- إجمالي المبيعات (GMV): ${totalGmv} ج.م
- تفاصيل المطاعم: ${JSON.stringify(restaurants)}
- بنية المنصة: Next.js 16 + Supabase Realtime + طباعة 80mm/58mm صامتة نسختين + حماية GPS/PIN + PWA مستقل لكل مطعم + Brevo/Resend OTP + Gemini AI.`;

    const contents = [
      ...history.slice(-16).map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.text }],
      })),
      { role: "user", parts: [{ text: cleanMsg }] },
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.9 },
        }),
      }
    );

    const data = await res.json();
    if (!res.ok) {
      const apiErr = data?.error?.message || `HTTP ${res.status}`;
      return NextResponse.json({
        reply: `⚠️ تعذر الاتصال بمحرك Gemini AI حالياً (${apiErr}).\nملخص المنصة الحالي: ${restaurants.length} مطعم، ${totalOrders} أوردر، مبيعات ${totalGmv} ج.م.`,
      });
    }

    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      `أنا معاك يا مينا! المنصة فيها ${restaurants.length} مطعم حالياً بإجمالي ${totalGmv} ج.م مبيعات. تحب نتكلم في إيه دلوقتي؟`;

    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({ error: "Founder AI error" }, { status: 500 });
  }
}
