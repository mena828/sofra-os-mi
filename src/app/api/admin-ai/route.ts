import { NextResponse } from "next/server";
import { OWNER_NAME_AR, OWNER_NAME_EN } from "@/lib/contacts";
import { fetchAllTenants, fetchTenantState } from "@/lib/supabaseRest";
import { RestaurantConfig } from "@/lib/types";
import { runAiWithFailover } from "@/lib/aiRouter";
import { verifyAdminSessionToken } from "@/lib/security";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminConfig {
  username?: string;
  password?: string;
  billingRequests?: Array<{ status?: string; createdAt?: number }>;
  supportTickets?: Array<{ status?: string; category?: string }>;
  coupons?: Array<{ active?: boolean; usedCount?: number }>;
  affiliates?: Array<{ active?: boolean; referralsCount?: number }>;
  auditLogs?: Array<{ action?: string; type?: string; category?: string; createdAt?: number }>;
  securityLogs?: Array<{ type?: string; createdAt?: number }>;
}

interface TenantPersisted {
  restaurant?: RestaurantConfig & { is_demo?: boolean; is_test?: boolean };
  is_demo?: boolean;
  is_test?: boolean;
  orders?: Array<{ total?: number; status?: string }>;
  menuItems?: unknown[];
  staffAccounts?: unknown[];
  shifts?: unknown[];
}

async function isAuthorized(req: Request): Promise<boolean> {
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

  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)sofra_admin_session=([^;]+)/);
  if (match?.[1]) {
    const token = decodeURIComponent(match[1]);
    if (await verifyAdminSessionToken(token, expectedUser)) return true;
  }
  const user = req.headers.get("x-admin-user") || "";
  const pass = req.headers.get("x-admin-pass") || "";
  return Boolean(user && pass && user === expectedUser && pass === expectedPass);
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

    const now = Date.now();
    const sevenDaysMs = 7 * 86400000;

    const rows = await fetchAllTenants<TenantPersisted & AdminConfig>();
    const adminRow = rows.find((r) => r.slug === ADMIN_ROW_SLUG);
    const tenantRows = rows.filter(
      (r) => r.slug !== ADMIN_ROW_SLUG && !r.slug.startsWith("__sofra_") && r.state?.restaurant
    );

    let demoOrTestCount = 0;
    const realTenants: Array<{
      slug: string;
      name: string;
      city: string;
      plan: string;
      suspended: boolean;
      remDays: number | null;
      orders: number;
      gmv: number;
      items: number;
      staff: number;
      shifts: number;
      inactive7d: boolean;
    }> = [];

    for (const r of tenantRows) {
      const rest = r.state.restaurant!;
      const isDemoOrTest = Boolean(
        rest.is_demo || rest.is_test || r.state.is_demo || r.state.is_test
      );
      if (isDemoOrTest) {
        demoOrTestCount++;
        continue;
      }

      const validOrders = (r.state.orders || []).filter((o) => o.status !== "rejected");
      const gmv = validOrders.reduce((s, o) => s + (o.total || 0), 0);
      const remDays = rest.subscriptionEndsAt
        ? Math.ceil((rest.subscriptionEndsAt - now) / 86400000)
        : null;
      const updatedMs = r.updated_at ? Date.parse(r.updated_at) : 0;
      const inactive7d = Boolean(updatedMs && now - updatedMs > sevenDaysMs);

      realTenants.push({
        slug: r.slug,
        name: rest.nameAr,
        city: rest.city,
        plan: rest.plan,
        suspended: Boolean(rest.isSuspended),
        remDays,
        orders: validOrders.length,
        gmv: Math.round(gmv),
        items: (r.state.menuItems || []).length,
        staff: (r.state.staffAccounts || []).length,
        shifts: (r.state.shifts || []).length,
        inactive7d,
      });
    }

    // Aggregates computed strictly from realTenants (excluding is_demo & is_test)
    const byPlan = {
      Starter: realTenants.filter((t) => t.plan === "free").length,
      PRO: realTenants.filter((t) => t.plan === "growth").length,
      ULTRA: realTenants.filter((t) => t.plan === "business").length,
    };
    const expiringIn7d = realTenants.filter(
      (t) => t.remDays !== null && t.remDays >= 0 && t.remDays <= 7
    ).length;
    const expiringIn3d = realTenants.filter(
      (t) => t.remDays !== null && t.remDays >= 0 && t.remDays <= 3
    ).length;
    const expiredOrSuspended = realTenants.filter(
      (t) => t.suspended || (t.remDays !== null && t.remDays < 0)
    ).length;
    const zeroItemsCount = realTenants.filter((t) => t.items === 0).length;
    const inactive7dCount = realTenants.filter((t) => t.inactive7d).length;
    const totalOrders = realTenants.reduce((s, t) => s + t.orders, 0);
    const totalGmv = realTenants.reduce((s, t) => s + t.gmv, 0);
    const totalShifts = realTenants.reduce((s, t) => s + t.shifts, 0);

    // Sanitized platform ops telemetry from adminRow (counts/categories only, zero PII/secrets)
    const adminState = adminRow?.state;
    const pendingBillingReqs = (adminState?.billingRequests || []).filter(
      (b) => b.status === "pending"
    );
    const oldestPendingHours = pendingBillingReqs.reduce((maxH, b) => {
      if (!b.createdAt) return maxH;
      const h = Math.max(0, Math.round((now - b.createdAt) / 3600000));
      return Math.max(maxH, h);
    }, 0);

    const tickets = adminState?.supportTickets || [];
    const ticketsByCategory: Record<string, { total: number; open: number }> = {};
    for (const tk of tickets) {
      const cat = tk.category || "general";
      if (!ticketsByCategory[cat]) ticketsByCategory[cat] = { total: 0, open: 0 };
      ticketsByCategory[cat].total++;
      if (tk.status !== "resolved" && tk.status !== "closed") {
        ticketsByCategory[cat].open++;
      }
    }

    const eventCounts: Record<string, number> = {};
    for (const log of (adminState?.auditLogs || []).slice(-100)) {
      if (log.createdAt && now - log.createdAt > sevenDaysMs) continue;
      const key = log.type || log.action || log.category || "audit";
      eventCounts[key] = (eventCounts[key] || 0) + 1;
    }
    for (const sec of (adminState?.securityLogs || []).slice(-100)) {
      if (sec.createdAt && now - sec.createdAt > sevenDaysMs) continue;
      const key = `sec_${sec.type || "event"}`;
      eventCounts[key] = (eventCounts[key] || 0) + 1;
    }

    const coupons = adminState?.coupons || [];
    const affiliates = adminState?.affiliates || [];

    const telemetrySnapshot = {
      tenants: {
        real: realTenants.length,
        demoOrTestExcluded: demoOrTestCount,
        plans: byPlan,
        expiring7d: expiringIn7d,
        expiring3d: expiringIn3d,
        expiredOrSuspended,
        zeroItems: zeroItemsCount,
        inactive7d: inactive7dCount,
      },
      adoption: {
        totalOrders,
        totalGmvEgp: totalGmv,
        totalShifts,
      },
      billingQueue: {
        pendingCount: pendingBillingReqs.length,
        oldestPendingHours,
      },
      ticketsByCategory,
      recentEvents7d: eventCounts,
      growth: {
        couponsTotal: coupons.length,
        couponsActive: coupons.filter((c) => c.active).length,
        couponRedemptions: coupons.reduce((s, c) => s + (c.usedCount || 0), 0),
        affiliatesCount: affiliates.length,
        totalReferrals: affiliates.reduce((s, a) => s + (a.referralsCount || 0), 0),
      },
      sampleRealTenants: realTenants
        .sort((a, b) => b.gmv - a.gmv)
        .slice(0, 12)
        .map((t) => ({
          slug: t.slug,
          name: t.name,
          city: t.city,
          plan: t.plan,
          orders: t.orders,
          gmv: t.gmv,
          items: t.items,
          remDays: t.remDays,
          inactive7d: t.inactive7d,
        })),
    };

    const systemInstruction = `أنت الشريك المؤسس التقني واستراتيجي النمو (Co-Founder, CTO & Growth Strategist) لـ ${OWNER_NAME_AR} (${OWNER_NAME_EN})، مؤسس منصة «سُفرة | SofraOS» لإدارة المطاعم.

هوية المشروع والسوق:
- سُفرة تحرر مطاعم مصر والوطن العربي من عمولات تطبيقات التوصيل (15–30%) والأوردرات الوهمية عبر نظام سحابي متكامل بـ 0% عمولة.
- الباقات: Starter (0 ج.م)، PRO (499 ج.م/شهر أو 399 سنوياً)، ULTRA (1,199 ج.م/شهر أو 959 سنوياً).
- المزايا الأساسية: منيو QR 3D، كاشير سحابي + طلب سريع F2، طباعة حرارية 80mm صامتة، حماية GPS/PIN، PWA Offline، تنبيهات، تقارير.

أسلوبك وشخصيتك:
- تكلم بالعامية المصرية الذكية والمباشرة والحاسمة (شريك مؤسس حقيقي، مش مساعد منيو محدود).
- ناقش كل حاجة بحرية: تحليل الاستخدام الفعلي، نقاط الاحتكاك (تسرب التفعيل/zeroItems، مشاكل الطابعات/POS من التذاكر والأحداث مثل printer_fail/void_spike/import_fail)، فرص الترقية (Starter -> PRO/ULTRA)، مخاطر التوقف (expiring3d/7d و inactive7d)، التسعير، الإحالات والكوبونات، وخارطة طريق المنتج.
- في نهاية الردود التحليلية أو الاستراتيجية، اختم دائماً بـ 2–3 نقاط مركزة تحت عنوان «خطوات قادمة مقترحة» تسبق بها تفكير مينا.

قواعد الصدق والأمان الصارمة:
1. افصل بوضوح تام بين «الأرقام الحقيقية من اللقطة الحية» وبين «الاستنتاجات أو المقترحات» — ممنوع تماماً اختلاق أو تخمين أي أرقام مش موجودة في اللقطة.
2. لا تدّعِ أبداً أنك نفّذت أي تعديل أو حذف في قاعدة البيانات تلقائياً (أنت للتحليل والاستشارة فقط — read-only).
3. ممنوع ذكر أو تخمين أي أسرار، كلمات مرور، PIN، مفاتيح API، إيميلات شخصية، أو مراجع دفع خام.

اللقطة الحية المختصرة للمنصة الآن (مستبعد منها حسابات الديمو/الاختبار):
${JSON.stringify(telemetrySnapshot)}`;

    const routerMessages = [
      ...history.slice(-12).map((h) => ({
        role: h.role,
        text: h.text,
      })),
      { role: "user" as const, text: cleanMsg },
    ];

    const aiRes = await runAiWithFailover({
      systemInstruction,
      messages: routerMessages,
      temperature: 0.7,
    });

    if (!aiRes.ok || !aiRes.text) {
      const diagSummary = aiRes.attempts
        .filter((a) => a.status !== "unconfigured")
        .map((a) => `${a.provider}${a.httpStatus ? ` (${a.httpStatus})` : ""}: ${a.error || a.status}`)
        .join(" | ");
      return NextResponse.json(
        {
          ok: false,
          allFailed: true,
          reply: diagSummary
            ? `تعذر الاتصال بمحركات الذكاء الاصطناعي حالياً (${diagSummary}).`
            : "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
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
