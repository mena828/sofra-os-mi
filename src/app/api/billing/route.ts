import { NextResponse } from "next/server";
import { getRequestAuthContext } from "@/lib/adminAuth";
import {
  createBillingRequestInTable,
  deletePendingBillingRequestFromTable,
  fetchBillingRequestById,
  fetchPendingBillingRequestBySlug,
  fetchTenantState,
  findActiveBillingByTxRef,
  updatePendingBillingProofInTable,
  upsertTenantState,
} from "@/lib/supabaseRest";
import { deleteCloudinaryAsset, extractCloudinaryPublicId } from "@/lib/cloudinary";
import { sendSofraEmail } from "@/lib/mailer";
import {
  BillingRequest,
  DEFAULT_PLATFORM_PLANS,
  KillSwitches,
  PlatformCoupon,
  PlatformPlansMap,
} from "@/lib/superAdminTypes";
import { formatPlanDisplayName, normalizePlanTier, PlanTier } from "@/lib/types";
import { notifyOwnerError } from "@/lib/errorAlert";
import {
  escapeHtml,
  extractRequestTelemetry,
  renderTelemetryEmailBlockHtml,
  RequestTelemetry,
} from "@/lib/requestTelemetry";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminRow {
  alertEmail?: string;
  billingRequests?: BillingRequest[];
  coupons?: PlatformCoupon[];
  platformPlans?: PlatformPlansMap;
  killSwitches?: KillSwitches;
  [key: string]: unknown;
}

function resolveBillingAlertRecipient(adminState: AdminRow): string {
  return (
    adminState.alertEmail ||
    process.env.OWNER_ALERT_EMAIL ||
    process.env.ADMIN_OWNER_EMAIL ||
    process.env.GMAIL_USER ||
    "minaemad4p@gmail.com"
  );
}

function buildBillingAlertEmailHtml(opts: {
  billingReq: BillingRequest;
  isUpdate: boolean;
  ownerName?: string;
  telemetry: RequestTelemetry;
}): string {
  const { billingReq, isUpdate, ownerName, telemetry } = opts;
  const screenshot = (billingReq.screenshotUrl || billingReq.screenshotTempDataUrl || "").trim();
  const isHttpsUrl = /^https:\/\/[^\s"'<>]+$/i.test(screenshot);
  const safeScreenshotUrl = isHttpsUrl ? escapeHtml(screenshot) : "";

  const screenshotSection = isHttpsUrl
    ? `<div style="margin-top:14px;padding:12px;border-radius:12px;border:1px solid #27272a;background:#07090e;">
        <div style="font-size:12px;font-weight:bold;color:#34d399;margin-bottom:8px;">📸 صورة إثبات التحويل (Cloudinary)</div>
        <a href="${safeScreenshotUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-bottom:10px;padding:7px 14px;border-radius:8px;background:#1e293b;border:1px solid #38bdf8;color:#7dd3fc;font-size:12px;font-weight:bold;text-decoration:none;">
          فتح صورة التحويل بالحجم الكامل ↗
        </a>
        <div>
          <img src="${safeScreenshotUrl}" alt="إثبات التحويل" style="max-width:100%;max-height:360px;border-radius:10px;border:1px solid #27272a;display:block;" />
        </div>
      </div>`
    : screenshot
      ? `<div style="margin-top:14px;padding:12px;border-radius:12px;border:1px solid #f59e0b;background:#18130a;font-size:12px;color:#fde68a;">
          📸 تم إرفاق صورة التحويل كنسخة احتياطية مضغوطة داخل النظام — يرجى مراجعتها من داخل لوحة <b>/admin</b> (تبويب المالية والتحويلات).
        </div>`
      : `<div style="margin-top:14px;padding:12px;border-radius:12px;border:1px solid #27272a;background:#07090e;font-size:12px;color:#a1a1aa;">
          لم يتم إرفاق صورة تحويل مع هذا الطلب.
        </div>`;

  const badgeText = isUpdate
    ? "🔄 [تحديث إثبات دفع] — طلب ترقية معلق"
    : "💳 طلب ترقية / تجديد اشتراك — SofraOS";
  const badgeColor = isUpdate ? "#38bdf8" : "#fbbf24";
  const applicantDisplay = ownerName?.trim() || billingReq.restaurantName;

  return `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;">
  <div style="max-width:600px;margin:0 auto;border-radius:18px;border:1px solid ${badgeColor};background:#0f121a;padding:22px;">
    <div style="font-size:12px;font-weight:bold;color:${badgeColor};margin-bottom:6px;">${escapeHtml(badgeText)}</div>
    <h2 style="margin:0 0 12px;color:#fff;font-size:18px;">مطعم: ${escapeHtml(billingReq.restaurantName)}</h2>
    <table style="width:100%;font-size:13px;color:#e4e4e7;border-collapse:collapse;">
      <tr><td style="padding:5px 0;color:#a1a1aa;">الرابط (Slug):</td><td><b>/${escapeHtml(billingReq.tenantSlug)}</b></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">مقدّم الطلب / المالك:</td><td><b>${escapeHtml(applicantDisplay)}</b></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">الهاتف / واتساب:</td><td><b>${escapeHtml(billingReq.ownerPhone || "غير مسجل")}</b></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">البريد الإلكتروني:</td><td>${escapeHtml(billingReq.ownerEmail || "غير مسجل")}</td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">الباقة المطلوبة:</td><td><b>${escapeHtml(formatPlanDisplayName(billingReq.targetPlan, true))} (${billingReq.billingCycle === "yearly" ? "سنوي" : "شهري"})</b></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">المبلغ:</td><td><b style="color:#34d399;">${escapeHtml(billingReq.amountEgp)} ج.م</b></td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">وسيلة الدفع:</td><td>${billingReq.paymentMethod === "instapay" ? "InstaPay" : "محفظة إلكترونية"}</td></tr>
      <tr><td style="padding:5px 0;color:#a1a1aa;">رقم العملية (tx_ref):</td><td><b style="color:#fbbf24;">${escapeHtml(billingReq.txRef)}</b></td></tr>
      ${billingReq.couponCode ? `<tr><td style="padding:5px 0;color:#a1a1aa;">كود الخصم:</td><td><b>${escapeHtml(billingReq.couponCode)}</b></td></tr>` : ""}
    </table>
    ${screenshotSection}
    ${renderTelemetryEmailBlockHtml(telemetry)}
    <p style="margin:14px 0 0;font-size:11px;color:#a1a1aa;">
      راجع الطلب واعتمد التفعيل من تبويب «المالية والتحويلات» في /admin.
    </p>
  </div>
</body>
</html>`;
}

export async function POST(req: Request) {
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "يجب تسجيل الدخول أولاً لتسجيل طلب الترقية" },
        { status: 401 }
      );
    }

    const telemetry = extractRequestTelemetry(req, "/api/billing");
    const body = (await req.json()) as {
      tenantSlug?: string;
      restaurantName?: string;
      ownerName?: string;
      ownerEmail?: string;
      ownerPhone?: string;
      targetPlan?: PlanTier | string;
      billingCycle?: "monthly" | "yearly";
      months?: number;
      amountEgp?: number;
      paymentMethod?: "instapay" | "wallet";
      txRef?: string;
      couponCode?: string;
      screenshotDataUrl?: string;
      screenshotPublicId?: string;
    };

    const tenantSlug = (body.tenantSlug || "").trim().toLowerCase();
    const cleanTxRef = (body.txRef || "").trim();
    if (!tenantSlug || !cleanTxRef || !body.targetPlan) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال رقم العملية وبيانات الباقة المطلوبة" },
        { status: 400 }
      );
    }

    if (!isAdmin && sessionSlug !== tenantSlug) {
      return NextResponse.json(
        { ok: false, error: "غير مصرح بتقديم طلب ترقية لمطعم آخر" },
        { status: 403 }
      );
    }

    const normalizedPlan = normalizePlanTier(body.targetPlan);
    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    if (adminState.killSwitches?.billingPaused) {
      return NextResponse.json(
        { ok: false, error: "تم إيقاف استقبال طلبات الترقية والدفع مؤقتاً للصيانة. يرجى المحاولة لاحقاً." },
        { status: 503 }
      );
    }
    const legacyReqs = Array.isArray(adminState.billingRequests) ? adminState.billingRequests : [];

    // Guard 1: Block parallel pending billing requests for the same tenant
    const existingPendingTable = await fetchPendingBillingRequestBySlug(tenantSlug);
    const existingPendingLegacy = legacyReqs.find(
      (r) => r.tenantSlug?.toLowerCase() === tenantSlug.toLowerCase() && r.status === "pending"
    );
    if (existingPendingTable || existingPendingLegacy) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "لديك طلب ترقية معلّق قيد المراجعة بالفعل. يمكنك تعديل بيانات التحويل أو إلغاء الطلب المعلّق أولاً.",
        },
        { status: 409 }
      );
    }

    // Guard 2: Active paid subscription guard (block same/lower tier unless within 14 days of expiry; allow higher-tier upgrade)
    const tenantStateRes = await fetchTenantState<{
      restaurant?: { plan?: string; subscriptionEndsAt?: number };
    }>(tenantSlug);
    const currentRest = tenantStateRes?.state?.restaurant;
    if (currentRest?.plan) {
      const currentPlan = normalizePlanTier(currentRest.plan);
      const endsAt = Number(currentRest.subscriptionEndsAt || 0);
      const isPaidActive =
        (currentPlan === "growth" || currentPlan === "business") && endsAt > Date.now();
      if (isPaidActive) {
        const tierRank: Record<PlanTier, number> = { free: 0, growth: 1, business: 2 };
        const daysLeftMs = endsAt - Date.now();
        if (
          tierRank[normalizedPlan] <= tierRank[currentPlan] &&
          daysLeftMs > 14 * 86400000
        ) {
          return NextResponse.json(
            {
              ok: false,
              error:
                "اشتراكك الحالي سارٍ لأكثر من 14 يوماً. يمكنك الترقية إلى باقة أعلى أو التجديد خلال آخر 14 يوماً قبل الانتهاء.",
            },
            { status: 409 }
          );
        }
      }
    }

    // Validate coupon eligibility, expiry & usage limits (never burn a use here; only on admin approve)
    const cleanCouponCode = body.couponCode?.trim().toUpperCase() || undefined;
    let validatedCoupon: PlatformCoupon | undefined;
    if (cleanCouponCode) {
      const coupons = Array.isArray(adminState.coupons) ? adminState.coupons : [];
      const found = coupons.find((c) => c.code.toUpperCase() === cleanCouponCode && c.active);
      if (!found) {
        return NextResponse.json({ ok: false, error: "كود الخصم غير صالح أو متوقف." }, { status: 400 });
      }
      if (found.expiresAt && Date.now() > found.expiresAt) {
        return NextResponse.json({ ok: false, error: "انتهت صلاحية كود الخصم." }, { status: 400 });
      }
      if (found.maxUses > 0 && found.usedCount >= found.maxUses) {
        return NextResponse.json({ ok: false, error: "تم استنفاد الحد الأقصى لاستخدام كود الخصم." }, { status: 400 });
      }
      if (Array.isArray(found.eligiblePlans) && found.eligiblePlans.length > 0 && !found.eligiblePlans.includes(normalizedPlan)) {
        return NextResponse.json({ ok: false, error: "كود الخصم غير مخصص للباقة المختارة." }, { status: 400 });
      }
      validatedCoupon = found;
    }

    // Check duplicate tx_ref in real table AND legacy adminState fallback
    const dupInTable = await findActiveBillingByTxRef(cleanTxRef);
    const dupInLegacy = legacyReqs.find(
      (r) => r.txRef.trim().toLowerCase() === cleanTxRef.toLowerCase() && r.status !== "rejected"
    );
    if (dupInTable || dupInLegacy) {
      return NextResponse.json(
        { ok: false, error: "رقم العملية هذا مسجّل بالفعل في طلب سابق قيد المراجعة أو معتمد." },
        { status: 409 }
      );
    }

    const reqId = `bill-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
    const screenshotUrl = (body.screenshotDataUrl || "").trim() || undefined;
    const screenshotPublicId =
      (body.screenshotPublicId || "").trim() || extractCloudinaryPublicId(screenshotUrl) || undefined;
    const billingCycle: "monthly" | "yearly" = body.billingCycle === "yearly" ? "yearly" : "monthly";
    const createdAt = Date.now();

    const planCfg = adminState.platformPlans?.[normalizedPlan] || DEFAULT_PLATFORM_PLANS[normalizedPlan];
    const basePlanPrice = billingCycle === "yearly" ? planCfg.yearlyTotal : planCfg.monthlyPrice;
    let computedAmount = basePlanPrice > 0 ? basePlanPrice : Number(body.amountEgp) || 0;
    if (validatedCoupon && computedAmount > 0) {
      if (validatedCoupon.discountType === "fixed" && (validatedCoupon.discountAmountEgp || 0) > 0) {
        computedAmount = Math.max(0, computedAmount - (validatedCoupon.discountAmountEgp || 0));
      } else {
        computedAmount = Math.max(0, Math.round(computedAmount * (1 - validatedCoupon.discountPercent / 100)));
      }
    }

    const newReq: BillingRequest = {
      id: reqId,
      tenantSlug,
      restaurantName: body.restaurantName || tenantSlug,
      ownerEmail: body.ownerEmail || "",
      ownerPhone: body.ownerPhone || "",
      targetPlan: normalizedPlan,
      billingCycle,
      months: billingCycle === "yearly" ? 12 : 1,
      amountEgp: basePlanPrice > 0 ? computedAmount : Math.max(0, Number(body.amountEgp) || 0),
      paymentMethod: body.paymentMethod === "wallet" ? "wallet" : "instapay",
      txRef: cleanTxRef,
      couponCode: cleanCouponCode,
      screenshotUrl,
      screenshotPublicId,
      screenshotTempDataUrl: screenshotUrl,
      status: "pending",
      createdAt,
    };

    const saved = await createBillingRequestInTable({
      id: newReq.id,
      tenantSlug: newReq.tenantSlug,
      restaurantName: newReq.restaurantName,
      targetPlan: newReq.targetPlan,
      billingCycle: newReq.billingCycle,
      amountEgp: newReq.amountEgp,
      paymentMethod: newReq.paymentMethod,
      txRef: newReq.txRef,
      couponCode: newReq.couponCode || null,
      screenshotUrl: screenshotUrl || null,
      screenshotPublicId: screenshotPublicId || null,
      createdAt,
    });

    if (!saved) {
      return NextResponse.json(
        { ok: false, error: "تعذر حفظ طلب التحويل على قاعدة البيانات — تأكد من الاتصال وحاول مجدداً." },
        { status: 500 }
      );
    }

    // Non-blocking email alert with full request telemetry & Cloudinary preview
    try {
      const ownerGmail = resolveBillingAlertRecipient(adminState);
      const html = buildBillingAlertEmailHtml({
        billingReq: newReq,
        isUpdate: false,
        ownerName: body.ownerName,
        telemetry,
      });

      await sendSofraEmail({
        to: ownerGmail,
        subject: `💳 طلب اشتراك جديد: ${newReq.restaurantName} (${newReq.amountEgp} ج.م)`,
        html,
        senderName: "SofraOS Billing | سُفرة",
      });
    } catch {
      // keep billing request saved even if email delivery fails
    }

    return NextResponse.json({ ok: true, id: reqId });
  } catch (err) {
    await notifyOwnerError({
      errorKey: "billing_post_failed",
      area: "API المالية والتحويلات (/api/billing)",
      message: "فشل استقبال طلب ترقية/تحويل جديد",
      details: err instanceof Error ? err.message : String(err),
    });
    return NextResponse.json({ ok: false, error: "تعذر إرسال طلب التحويل" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "يجب تسجيل الدخول أولاً", pendingRequest: null },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(req.url);
    const requestedSlug = (searchParams.get("slug") || "").trim().toLowerCase();
    if (!isAdmin && requestedSlug && requestedSlug !== sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "غير مصرح بالوصول لفواتير مطعم آخر", pendingRequest: null },
        { status: 403 }
      );
    }

    const slug = isAdmin ? requestedSlug : sessionSlug!;
    if (!slug || slug === "nile-grill") {
      return NextResponse.json({ ok: true, pendingRequest: null });
    }

    // 1. Read adminState for recent billing decisions (approved/rejected) + legacy fallback
    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existingReqs = Array.isArray(adminState.billingRequests)
      ? adminState.billingRequests
      : [];

    const recentDecisionRow = existingReqs
      .filter(
        (r) =>
          r.tenantSlug?.toLowerCase() === slug &&
          (r.status === "approved" || r.status === "rejected")
      )
      .sort((a, b) => (b.reviewedAt || b.createdAt) - (a.reviewedAt || a.createdAt))[0];

    const recentDecision = recentDecisionRow
      ? {
          id: recentDecisionRow.id,
          targetPlan: normalizePlanTier(recentDecisionRow.targetPlan),
          billingCycle: recentDecisionRow.billingCycle,
          amountEgp: recentDecisionRow.amountEgp,
          txRef: recentDecisionRow.txRef,
          status: recentDecisionRow.status,
          adminNote: recentDecisionRow.adminNote || null,
          decidedAt: recentDecisionRow.reviewedAt || recentDecisionRow.createdAt,
        }
      : null;

    // 2. Primary read from sofra_billing_requests table
    const tablePending = await fetchPendingBillingRequestBySlug(slug);
    if (tablePending) {
      return NextResponse.json({
        ok: true,
        pendingRequest: {
          id: tablePending.id,
          tenantSlug: tablePending.tenantSlug,
          targetPlan: normalizePlanTier(tablePending.targetPlan),
          billingCycle: tablePending.billingCycle,
          amountEgp: tablePending.amountEgp,
          paymentMethod: tablePending.paymentMethod,
          txRef: tablePending.txRef,
          hasScreenshot: Boolean(tablePending.screenshotUrl || tablePending.screenshotTempDataUrl),
          status: tablePending.status,
          createdAt: tablePending.createdAt,
        },
        recentDecision,
      });
    }

    // 3. Safe read fallback for any legacy rows still sitting inside adminState
    const legacyPending = existingReqs.find(
      (r) => r.tenantSlug?.toLowerCase() === slug && r.status === "pending"
    );

    if (!legacyPending) {
      return NextResponse.json({ ok: true, pendingRequest: null, recentDecision });
    }

    return NextResponse.json({
      ok: true,
      pendingRequest: {
        id: legacyPending.id,
        tenantSlug: legacyPending.tenantSlug,
        targetPlan: normalizePlanTier(legacyPending.targetPlan),
        billingCycle: legacyPending.billingCycle,
        amountEgp: legacyPending.amountEgp,
        paymentMethod: legacyPending.paymentMethod,
        txRef: legacyPending.txRef,
        hasScreenshot: Boolean(legacyPending.screenshotUrl || legacyPending.screenshotTempDataUrl),
        status: legacyPending.status,
        createdAt: legacyPending.createdAt,
        isLegacy: true,
      },
      recentDecision,
    });
  } catch {
    return NextResponse.json({ ok: false, pendingRequest: null }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "يجب تسجيل الدخول أولاً" },
        { status: 401 }
      );
    }

    const telemetry = extractRequestTelemetry(req, "/api/billing");
    const body = (await req.json()) as {
      tenantSlug?: string;
      requestId?: string;
      txRef?: string;
      screenshotDataUrl?: string;
      screenshotPublicId?: string;
    };

    const slug = (body.tenantSlug || "").trim().toLowerCase();
    const requestId = (body.requestId || "").trim();
    if (!slug || slug === "nile-grill" || !requestId) {
      return NextResponse.json(
        { ok: false, error: "بيانات الطلب غير مكتملة" },
        { status: 400 }
      );
    }
    if (!isAdmin && sessionSlug !== slug) {
      return NextResponse.json(
        { ok: false, error: "غير مصرح بتعديل طلب مطعم آخر" },
        { status: 403 }
      );
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const legacyReqs = Array.isArray(adminState.billingRequests)
      ? adminState.billingRequests
      : [];

    const nextTxRef = body.txRef?.trim();
    if (nextTxRef) {
      const dupInTable = await findActiveBillingByTxRef(nextTxRef, requestId);
      const dupInLegacy = legacyReqs.find(
        (r) =>
          r.id !== requestId &&
          r.txRef.trim().toLowerCase() === nextTxRef.toLowerCase() &&
          r.status !== "rejected"
      );
      if (dupInTable || dupInLegacy) {
        return NextResponse.json(
          { ok: false, error: "رقم العملية هذا مستخدم بالفعل في طلب آخر." },
          { status: 409 }
        );
      }
    }

    const nextScreenshotUrl = (body.screenshotDataUrl || "").trim() || undefined;
    const nextPublicId =
      (body.screenshotPublicId || "").trim() ||
      (nextScreenshotUrl ? extractCloudinaryPublicId(nextScreenshotUrl) : null);

    // 1. Check sofra_billing_requests table first (with ownership + pending-only guard)
    const tableRow = await fetchBillingRequestById(requestId);
    let updated: BillingRequest | null = null;
    let isLegacy = false;

    if (tableRow) {
      if (tableRow.tenantSlug.toLowerCase() !== slug || tableRow.status !== "pending") {
        return NextResponse.json(
          { ok: false, error: "لم يتم العثور على طلب معلق لهذا المطعم" },
          { status: 404 }
        );
      }
      updated = await updatePendingBillingProofInTable({
        id: requestId,
        tenantSlug: tableRow.tenantSlug,
        txRef: nextTxRef,
        screenshotUrl: nextScreenshotUrl,
        screenshotPublicId: nextPublicId,
      });
      if (!updated) {
        return NextResponse.json(
          { ok: false, error: "تعذر تحديث طلب الترقية" },
          { status: 500 }
        );
      }
    } else {
      // 2. Fallback for legacy pending row in adminState
      const targetIdx = legacyReqs.findIndex(
        (r) =>
          r.id === requestId &&
          r.tenantSlug?.toLowerCase() === slug &&
          r.status === "pending"
      );
      if (targetIdx === -1) {
        return NextResponse.json(
          { ok: false, error: "لم يتم العثور على طلب معلق لهذا المطعم" },
          { status: 404 }
        );
      }
      const current = legacyReqs[targetIdx];
      updated = {
        ...current,
        targetPlan: normalizePlanTier(current.targetPlan),
        txRef: nextTxRef || current.txRef,
        screenshotUrl: nextScreenshotUrl || current.screenshotUrl,
        screenshotPublicId: nextPublicId || current.screenshotPublicId,
        screenshotTempDataUrl: nextScreenshotUrl || current.screenshotTempDataUrl,
      };
      const nextReqs = [...legacyReqs];
      nextReqs[targetIdx] = updated;
      const saved = await upsertTenantState(ADMIN_ROW_SLUG, {
        ...adminState,
        billingRequests: nextReqs,
      });
      if (!saved) {
        return NextResponse.json(
          { ok: false, error: "تعذر تحديث طلب الترقية" },
          { status: 500 }
        );
      }
      isLegacy = true;
    }

    // Non-blocking email alert on payment proof update
    try {
      const ownerGmail = resolveBillingAlertRecipient(adminState);
      const html = buildBillingAlertEmailHtml({
        billingReq: updated,
        isUpdate: true,
        telemetry,
      });

      await sendSofraEmail({
        to: ownerGmail,
        subject: `💳 [تحديث إثبات دفع] ${updated.restaurantName} (${updated.amountEgp} ج.م)`,
        html,
        senderName: "SofraOS Billing | سُفرة",
      });
    } catch {
      // keep billing update saved even if email delivery fails
    }

    return NextResponse.json({
      ok: true,
      pendingRequest: {
        id: updated.id,
        tenantSlug: updated.tenantSlug,
        targetPlan: normalizePlanTier(updated.targetPlan),
        billingCycle: updated.billingCycle,
        amountEgp: updated.amountEgp,
        paymentMethod: updated.paymentMethod,
        txRef: updated.txRef,
        hasScreenshot: Boolean(updated.screenshotUrl || updated.screenshotTempDataUrl),
        status: updated.status,
        createdAt: updated.createdAt,
        ...(isLegacy ? { isLegacy: true } : {}),
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر تحديث الطلب" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json(
        { ok: false, error: "يجب تسجيل الدخول أولاً" },
        { status: 401 }
      );
    }

    const body = (await req.json().catch(() => ({}))) as {
      tenantSlug?: string;
      requestId?: string;
    };
    const slug = (body.tenantSlug || "").trim().toLowerCase();
    const requestId = (body.requestId || "").trim();
    if (!slug || slug === "nile-grill" || !requestId) {
      return NextResponse.json(
        { ok: false, error: "بيانات الطلب غير مكتملة" },
        { status: 400 }
      );
    }
    if (!isAdmin && sessionSlug !== slug) {
      return NextResponse.json(
        { ok: false, error: "غير مصرح بإلغاء طلب مطعم آخر" },
        { status: 403 }
      );
    }

    const tableRow = await fetchBillingRequestById(requestId);
    if (tableRow) {
      if (tableRow.tenantSlug.toLowerCase() !== slug || tableRow.status !== "pending") {
        return NextResponse.json(
          { ok: false, error: "لا يمكن إلغاء هذا الطلب — تأكد أنه ما زال قيد المراجعة" },
          { status: 404 }
        );
      }
      const deleted = await deletePendingBillingRequestFromTable(
        requestId,
        tableRow.tenantSlug
      );
      if (!deleted) {
        return NextResponse.json(
          { ok: false, error: "تعذر إلغاء الطلب المعلّق" },
          { status: 500 }
        );
      }
      const pubId =
        tableRow.screenshotPublicId ||
        extractCloudinaryPublicId(tableRow.screenshotUrl || tableRow.screenshotTempDataUrl);
      if (pubId) {
        try {
          await deleteCloudinaryAsset(pubId);
        } catch {
          // best-effort cleanup
        }
      }
      return NextResponse.json({ ok: true });
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const legacyReqs = Array.isArray(adminState.billingRequests)
      ? adminState.billingRequests
      : [];
    const target = legacyReqs.find(
      (r) =>
        r.id === requestId &&
        r.tenantSlug?.toLowerCase() === slug &&
        r.status === "pending"
    );
    if (!target) {
      return NextResponse.json(
        { ok: false, error: "لم يتم العثور على طلب معلق لهذا المطعم" },
        { status: 404 }
      );
    }
    const nextReqs = legacyReqs.filter((r) => r.id !== requestId);
    const saved = await upsertTenantState(ADMIN_ROW_SLUG, {
      ...adminState,
      billingRequests: nextReqs,
    });
    if (!saved) {
      return NextResponse.json({ ok: false, error: "تعذر إلغاء الطلب المعلّق" }, { status: 500 });
    }
    const pubId =
      target.screenshotPublicId ||
      extractCloudinaryPublicId(target.screenshotUrl || target.screenshotTempDataUrl);
    if (pubId) {
      try {
        await deleteCloudinaryAsset(pubId);
      } catch {
        // best-effort cleanup
      }
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر إلغاء الطلب" }, { status: 500 });
  }
}
