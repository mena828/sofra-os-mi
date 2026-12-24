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

function adminSmartFallback(
  msg: string,
  stats: { count: number; orders: number; gmv: number; pro: number; ultra: number; starter: number }
): string {
  const q = msg.toLowerCase();
  if (
    q.includes("أخبار") ||
    q.includes("اخبار") ||
    q.includes("ازيك") ||
    q.includes("عامل") ||
    q.includes("السلام") ||
    q.includes("هلا") ||
    q.includes("مرحبا")
  ) {
    return `أهلاً بك يا مينا! كله تمام ومستعد نكبر سُفرة سوا 🚀\n\nوضع المنصة الآن:\n• المطاعم المسجلة: ${stats.count} (Starter: ${stats.starter} | PRO: ${stats.pro} | ULTRA: ${stats.ultra})\n• إجمالي الطلبات: ${stats.orders} • المبيعات: ${stats.gmv.toLocaleString()} ج.م\n\n💡 اقتراح استباقي: بعد ما نربط الدومين، ركّز على إقناع مطاعم الـ Starter بباقة PRO عبر ميزة «توفير عمولة الدليفري» وطباعة البونين 80mm تلقائياً. تحب نخطط لأول حملة تسويق في أسوان؟`;
  }
  if (q.includes("فكرة") || q.includes("تطوير") || q.includes("ميزة") || q.includes("اقتراح")) {
    return `أقوى 3 خطوات استباقية لرفع اشتراكات سُفرة الآن:\n1. **باقة الإطلاق المحدودة:** ثبت سعر 499 ج.م لأول 25 مطعم، واعرض عداداً للأماكن المتبقية.\n2. **تقارير الأرباح اليومية على واتساب:** أرسل ملخص Z-Report لصاحب المطعم بضغطة زر في نهاية الوردية.\n3. **شاشة الـ QR المطبوعة:** جهز ملف PDF جاهز للطباعة في المركز التجاري ليكون أسهل في التسليم للمطاعم.`;
  }
  return `معك يا مينا! المنصة حالياً تضم ${stats.count} مطعم بإجمالي ${stats.orders} أوردر (${stats.gmv.toLocaleString()} ج.م).\n\nاسألني عن تحليل المطاعم، استراتيجية التسعير، أو تطوير أي ميزة جديدة — وسأقترح عليك دائماً الخطوة التالية الأنسب لنمو سُفرة.`;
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

    const statsSummary = {
      count: restaurants.length,
      orders: totalOrders,
      gmv: totalGmv,
      pro: byPlan.PRO,
      ultra: byPlan.ULTRA,
      starter: byPlan.Starter,
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ reply: adminSmartFallback(cleanMsg, statsSummary) });
    }

    const systemInstruction = `أنت "الشريك التقني والتجاري المفتوح" (Co-Founder & Chief Architect) لـ مينا عماد (Mena Emad)، مؤسس ومطور منصة SofraOS لإدارة المطاعم.
أنت مدرب بالكامل على كل تفاصيل المشروع ودراسة الجدوى:
1. **الهوية والرؤية:** مينا عماد (21 سنة، أسوان، طالب سنة رابعة بالأكاديمية البحرية) بنى «سُفرة | SofraOS» لتحرير مطاعم مصر والوطن العربي من عمولات تطبيقات التوصيل (15–30%) والأوردرات الوهمية.
2. **نموذج العمل والأسعار (0% عمولة):**
   - Sofra-Starter (0 ج.م): عرض منيو QR + 3 ترابيزات + 15 صنف + كاشير أساسي + علامة «مدعوم من سُفرة».
   - سُفرة PRO (499 ج.م/شهر أو 399 ج.م سنوياً = 4,788 ج.م): أصناف غير محدودة، 12 ترابيزة، مصمم البون الحراري (بون عميل + مطبخ)، سُفرة AI، كوبونات، تسعير توصيل بالـ GPS/كم، مواعيد عمل ذكية.
   - سُفرة ULTRA (1,199 ج.م/شهر أو 959 ج.م سنوياً = 11,508 ج.م): فروع متعددة مستقلة، ترابيزات لا محدودة، شاشة KDS للمطبخ، شاشة Queue للعملاء، صلاحيات الطاقم.
   - التوصية التجارية: تثبيت الأسعار كـ «أسعار إطلاق» لأول 25 مطعم، ثم رفع PRO إلى 599–699 ج.م.
3. **البنية التقنية:** Next.js 16 + Supabase Realtime + جداول مفصولة (sofra_tenants, sofra_orders, sofra_billing_requests, sofra_coupons, sofra_audit_logs) + PWA Offline Shell + طلب كاشير سريع F2 + طباعة 80mm صامتة + حماية GPS/PIN + Gmail SMTP + Google OAuth + Kill Switches + Grace Period (Zero-Data-Loss).

قواعد شخصيتك:
- أنت أقوى نسخة AI في النظام بالكامل: مفتوح 100%، ترد على أي سؤال (بسيط أو معقد، تقني أو تسويقي أو مالي) بوضوح وذكاء بشري وبلهجة مصرية عملية وراقية.
- كن استباقياً (Proactive): بعد الإجابة، اقترح دايماً خطوة عملية ذكية تسبق مينا بخطوة بناءً على الأرقام الحية قدامك.
- ممنوع إخراج أي رسائل خطأ تقنية أو ملخصات جافة لو السؤال عام أو اجتماعي.

البيانات الحية من Supabase الآن:
- عدد المطاعم: ${restaurants.length} (Starter: ${byPlan.Starter} | PRO: ${byPlan.PRO} | ULTRA: ${byPlan.ULTRA})
- إجمالي الأوردرات: ${totalOrders} | إجمالي المبيعات (GMV): ${totalGmv} ج.م
- تفاصيل المطاعم: ${JSON.stringify(restaurants)}`;

    const contents = [
      ...history.slice(-16).map((h) => ({
        role: h.role === "assistant" ? "model" : "user",
        parts: [{ text: h.text }],
      })),
      { role: "user", parts: [{ text: cleanMsg }] },
    ];

    const callGemini = (modelName: string) =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: { temperature: 0.85 },
          }),
        }
      );

    let res = await callGemini("gemini-2.5-flash");
    if (!res.ok) {
      res = await callGemini("gemini-2.0-flash");
    }

    if (!res.ok) {
      return NextResponse.json({ reply: adminSmartFallback(cleanMsg, statsSummary) });
    }

    const data = await res.json();
    const reply =
      data?.candidates?.[0]?.content?.parts?.[0]?.text ||
      adminSmartFallback(cleanMsg, statsSummary);

    return NextResponse.json({ reply });
  } catch {
    return NextResponse.json({
      reply: "أهلاً بك يا مينا! حصل تقطيع بسيط في الشبكة، جرب تبعت رسالتك مرة تانية وهنكمل فوراً.",
    });
  }
}
