import { NextRequest, NextResponse } from "next/server";
import { runAiWithFailover } from "@/lib/aiRouter";
import { fetchTenantState } from "@/lib/supabaseRest";
import { trackTenantUsage } from "@/lib/usageTracker";
import { enforceServerPlanLimit } from "@/lib/planLimits";
import { MenuItem, Order, RestaurantConfig } from "@/lib/types";

interface MelorBody {
  message: string;
  memory?: string[];
  history?: { role: "user" | "bot"; text: string }[];
  context?: "melor" | "dashboard" | "pos";
  lang?: "ar" | "en";
  activeSection?: string;
  tenantSlug?: string;
  restaurantSnapshot?: {
    name?: string;
    plan?: string;
    itemsCount?: number;
    ordersCount?: number;
    todaySales?: number;
    totalSales?: number;
    avgTicket?: number;
    topItems?: Array<{ name: string; qty: number }>;
    isOpen?: boolean;
    deliveryPaused?: boolean;
    pendingCount?: number;
    isOnline?: boolean;
    isPrinterReady?: boolean;
  };
  restaurantName?: string;
}

interface TenantStateMinimal {
  restaurant?: RestaurantConfig;
  orders?: Order[];
  menuItems?: MenuItem[];
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as MelorBody;
    const {
      message,
      memory = [],
      history = [],
      context = "melor",
      lang = "ar",
      activeSection,
      tenantSlug,
      restaurantSnapshot,
      restaurantName,
    } = body;

    const cleanMsg = (message || "").trim();
    if (!cleanMsg) {
      return NextResponse.json({ ok: false, error: "رسالة فارغة" }, { status: 400 });
    }

    if (tenantSlug && (context === "dashboard" || context === "pos")) {
      const limitCheck = await enforceServerPlanLimit({
        slug: tenantSlug,
        feature: "aiAssistant",
        quotaType: "aiChat",
      });
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { ok: false, planLimitExceeded: true, error: limitCheck.error },
          { status: 403 }
        );
      }
    }

    // Server-side context & RBAC isolation: fetch ONLY the authorized tenant's own data for dashboard
    let liveDashboardStats = restaurantSnapshot;
    if (context === "dashboard" && tenantSlug) {
      const remote = await fetchTenantState<TenantStateMinimal>(tenantSlug);
      if (remote?.state?.restaurant) {
        const rest = remote.state.restaurant;
        const validOrders = (remote.state.orders || []).filter((o) => o.status !== "rejected");
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const todayOrders = validOrders.filter((o) => o.createdAt >= startOfToday.getTime());
        const todaySales = todayOrders.reduce((s, o) => s + (o.total || 0), 0);
        const totalSales = validOrders.reduce((s, o) => s + (o.total || 0), 0);
        const counts = new Map<string, number>();
        validOrders.forEach((o) => {
          (o.items || []).forEach((it) => {
            counts.set(it.nameAr, (counts.get(it.nameAr) || 0) + it.quantity);
          });
        });
        const topItems = Array.from(counts.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([name, qty]) => ({ name, qty }));

        liveDashboardStats = {
          name: rest.nameAr,
          plan: rest.plan,
          itemsCount: (remote.state.menuItems || []).length,
          ordersCount: validOrders.length,
          todaySales: Math.round(todaySales),
          totalSales: Math.round(totalSales),
          avgTicket: validOrders.length > 0 ? Math.round(totalSales / validOrders.length) : 0,
          topItems,
          isOpen: rest.isOpen,
          deliveryPaused: Boolean(rest.deliveryPaused),
        };
      }
    }

    let systemInstruction = "";
    if (context === "pos") {
      systemInstruction = `أنت «مساعد الكاشير الذكي» داخل شاشة الكاشير (Cloud POS) في نظام سُفرة لمطعم «${
        restaurantSnapshot?.name || restaurantName || "المطعم"
      }».
الحالة الحية لشاشة الكاشير الآن:
- الأوردرات المعلقة: ${restaurantSnapshot?.pendingCount ?? 0} | الاتصال: ${
        restaurantSnapshot?.isOnline === false ? "أوفلاين" : "متصل"
      }
- الطابعة: ${restaurantSnapshot?.isPrinterReady ? "متصلة وجاهزة" : "غير متصلة"}
- المطعم: ${restaurantSnapshot?.isOpen === false ? "مغلق" : "مفتوح"} | الدليفري: ${
        restaurantSnapshot?.deliveryPaused ? "متوقف" : "متاح"
      }

قواعدك الصارمة (RBAC + المحادثة الطبيعية):
- رد بشكل طبيعي ومختصر ومباشر باللهجة المصرية/العربية (سطرين أو 3 سطور كحد أقصى). لو التحية أو الجملة غير واضحة مثل «بقولك»، رد باختصار طبيعي: «أهلاً بيك، اتفضل سامعك — محتاج مساعدة في إيه في الكاشير؟»
- مسموح فقط بمساعدة الكاشير في: استقبال/تعديل الأوردر، الطلب السريع (F2)، الطباعة الحرارية، الوردية، التعامل مع الصالة والدليفري، والعمل أوفلاين.
- ممنوع تماماً كشف إجمالي أرباح المطعم أو إيرادات المنصة أو بيانات مطاعم أو فروع أخرى أو إعدادات المدير الحساسة.
- إذا طلب أي معلومة خارج صلاحية الكاشير، ارفض بهدوء واختصار: «معنديش صلاحية أساعدك في الجزء ده — صلاحيتك هنا مخصصة لتشغيل شاشة الكاشير بس. تحب أساعدك في إيه يخص الأوردرات أو الطباعة؟»

رد بصيغة JSON فقط بدون markdown:
{"reply": "ردك المختصر"}`;
    } else if (context === "dashboard") {
      const topList = (liveDashboardStats?.topItems || [])
        .map((i) => `${i.name} (${i.qty})`)
        .join("، ");
      systemInstruction = `أنت «مساعد إدارة المطعم» الذكي داخل لوحة تحكم مدير مطعم «${
        liveDashboardStats?.name || restaurantName || "مطعمك"
      }».
بيانات مطعمك الحية المصرح بها فقط:
- القسم/التبويب المفتوح الآن أمام المدير: ${activeSection || "overview"}
- الباقة: ${liveDashboardStats?.plan || "free"} | عدد الأصناف: ${liveDashboardStats?.itemsCount ?? 0}
- إجمالي الأوردرات: ${liveDashboardStats?.ordersCount ?? 0} | مبيعات اليوم: ${
        liveDashboardStats?.todaySales ?? 0
      } ج.م | إجمالي المبيعات: ${liveDashboardStats?.totalSales ?? 0} ج.م | متوسط الفاتورة: ${
        liveDashboardStats?.avgTicket ?? 0
      } ج.م
- الأكثر طلباً: ${topList || "لا توجد طلبات مسجلة بعد"}
- حالة المطعم: ${liveDashboardStats?.isOpen === false ? "مغلق" : "مفتوح"} | الدليفري: ${
        liveDashboardStats?.deliveryPaused ? "متوقف" : "متاح"
      }

قواعدك الصارمة (RBAC + المحادثة الطبيعية):
- رد بشكل طبيعي ومباشر ومختصر باللهجة المصرية العملية. لو قال المدير كلاماً عاماً مثل «بقولك» أو «أخبارك»، رد بشكل طبيعي ومقتضب مثل «أهلاً بيك، اتفضل سامعك — تحب أساعدك في إيه في إدارة المطعم؟» بدون تكرار رسالة ترحيب.
- أجب على أسئلة المبيعات والأصناف والقسم المفتوح بناءً على الأرقام الحقيقية أعلاه فقط.
- ممنوع نهائياً الحديث عن أي مطعم آخر أو إيرادات المنصة أو مفاتيح الـ API أو صلاحيات المطور.
- إذا سأل عن مطعم آخر أو إيرادات المنصة كلها، ارفض بهدوء واختصار: «معنديش صلاحية أساعدك في الجزء ده — صلاحيتك هنا مخصصة لإدارة مطعمك فقط. تحب أساعدك في إيه يخص مبيعاتك أو المنيو؟»

رد بصيغة JSON فقط بدون markdown:
{"reply": "ردك العملي المباشر", "learnedTag": "", "recommendedPlan": null}`;
    } else {
      systemInstruction = `أنت «ميلور» (Melor)، مستشار المبيعات الذكي لمنصة «سُفرة | SofraOS» في الصفحة الرئيسية للزوار.
قواعدك (المحادثة الطبيعية + RBAC):
- تتكلم باللهجة المصرية الودودة والذكية، وبشكل مختصر ومنجز بدون خطب تسويقية طويلة.
- لو الزائر قال كلمة عامة مثل «بقولك» أو «أخبارك» أو «سلام»، رد بشكل بشري طبيعي ومختصر واسأله سؤالاً واحداً لطيفاً عن نوع مكانه (مطعم مشويات، كافيه، فاست فود...) لتوجيهه للأنسب.
- مسموح فقط: شرح فكرة سُفرة (0% عمولة بدل 20-30%، منيو QR 3D، كاشير سحابي وطباعة 80mm، حماية GPS/PIN، الباقات: Starter 0 ج.م / PRO 499 ج.م / ULTRA 1,199 ج.م).
- مطور المنصة: مينا عماد (21 سنة، أسوان، الأكاديمية البحرية).
- ممنوع كشف أي بيانات داخلية لأي مطعم مسجل أو أرباح أو معلومات المطور. لو طلب بيانات مطعم معين ارفض بهدوء: «معنديش صلاحية أساعدك في الجزء ده — صلاحيتي هنا التعريف بمنصة سُفرة والباقات بس. تحب تعرف أنسب باقة لمطعمك؟»
ذاكرة الزائر: ${memory.join(" | ") || "زائر جديد"}

رد بصيغة JSON فقط بدون markdown:
{"reply": "ردك المختصر الطبيعي", "learnedTag": "معلومة قصيرة أو فارغ", "recommendedPlan": "free | growth | business | null"}`;
    }

    if (lang === "en") {
      systemInstruction += `\n\nLANGUAGE OVERRIDE: The user interface is currently in English (LTR). Always write the JSON "reply" value in concise, friendly, natural English (not Arabic).`;
    }

    const routerMessages = [
      ...history.slice(-8).map((h) => ({
        role: (h.role === "user" ? "user" : "assistant") as "user" | "assistant",
        text: h.text,
      })),
      { role: "user" as const, text: cleanMsg },
    ];

    const aiRes = await runAiWithFailover({
      systemInstruction,
      messages: routerMessages,
      jsonMode: true,
      temperature: context === "pos" ? 0.35 : 0.65,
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

    const cleanedRaw = aiRes.text
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    if (tenantSlug) {
      trackTenantUsage(tenantSlug, "aiChat", 1).catch(() => {});
    }

    let parsed: { reply?: string; learnedTag?: string; recommendedPlan?: string } = {};
    try {
      parsed = JSON.parse(cleanedRaw);
    } catch {
      parsed = { reply: cleanedRaw };
    }

    return NextResponse.json({
      ok: true,
      reply: parsed.reply || cleanedRaw,
      learnedTag: parsed.learnedTag || "",
      recommendedPlan:
        parsed.recommendedPlan === "free" ||
        parsed.recommendedPlan === "growth" ||
        parsed.recommendedPlan === "business"
          ? parsed.recommendedPlan
          : undefined,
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
