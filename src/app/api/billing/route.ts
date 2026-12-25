import { NextResponse } from "next/server";
import { fetchTenantState, upsertTenantState } from "@/lib/supabaseRest";
import { sendSofraEmail } from "@/lib/mailer";
import { BillingRequest, PlatformCoupon } from "@/lib/superAdminTypes";
import { PlanTier } from "@/lib/types";
import { notifyOwnerError } from "@/lib/errorAlert";

const ADMIN_ROW_SLUG = "__sofra_super_admin__";

interface AdminRow {
  alertEmail?: string;
  billingRequests?: BillingRequest[];
  coupons?: PlatformCoupon[];
  [key: string]: unknown;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantSlug?: string;
      restaurantName?: string;
      ownerEmail?: string;
      ownerPhone?: string;
      targetPlan?: PlanTier;
      billingCycle?: "monthly" | "yearly";
      months?: number;
      amountEgp?: number;
      paymentMethod?: "instapay" | "wallet";
      txRef?: string;
      couponCode?: string;
      screenshotDataUrl?: string;
    };

    if (!body.tenantSlug || !body.txRef?.trim() || !body.targetPlan) {
      return NextResponse.json(
        { ok: false, error: "يرجى إدخال رقم العملية وبيانات الباقة المطلوبة" },
        { status: 400 }
      );
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existingReqs = Array.isArray(adminState.billingRequests) ? adminState.billingRequests : [];

    const cleanTxRef = body.txRef.trim();
    const dupTx = existingReqs.find(
      (r) => r.txRef.trim().toLowerCase() === cleanTxRef.toLowerCase() && r.status !== "rejected"
    );
    if (dupTx) {
      return NextResponse.json(
        { ok: false, error: "رقم العملية هذا مسجّل بالفعل في طلب سابق قيد المراجعة أو معتمد." },
        { status: 409 }
      );
    }

    const reqId = `bill-${Date.now()}-${Math.floor(100 + Math.random() * 899)}`;
    const newReq: BillingRequest = {
      id: reqId,
      tenantSlug: body.tenantSlug,
      restaurantName: body.restaurantName || body.tenantSlug,
      ownerEmail: body.ownerEmail || "",
      ownerPhone: body.ownerPhone || "",
      targetPlan: body.targetPlan,
      billingCycle: body.billingCycle || "monthly",
      months: body.months || (body.billingCycle === "yearly" ? 12 : 1),
      amountEgp: Number(body.amountEgp) || 0,
      paymentMethod: body.paymentMethod || "instapay",
      txRef: cleanTxRef,
      couponCode: body.couponCode?.trim().toUpperCase() || undefined,
      // Stored temporarily ONLY until reviewed; auto-deleted upon approve/reject
      screenshotTempDataUrl: body.screenshotDataUrl || undefined,
      status: "pending",
      createdAt: Date.now(),
    };

    const nextReqs = [newReq, ...existingReqs].slice(0, 100);
    const saved = await upsertTenantState(ADMIN_ROW_SLUG, {
      ...adminState,
      billingRequests: nextReqs,
    });
    if (!saved) {
      return NextResponse.json(
        { ok: false, error: "تعذر حفظ طلب التحويل على قاعدة البيانات — تأكد من الاتصال وحاول مجدداً." },
        { status: 500 }
      );
    }

    // Immediately email owner's Gmail with transfer details + attached screenshot
    const ownerGmail =
      adminState.alertEmail ||
      process.env.OWNER_ALERT_EMAIL ||
      process.env.GMAIL_USER ||
      "minaemad4p@gmail.com";

    const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<body style="margin:0;padding:24px;background:#07090e;color:#f4f4f5;font-family:Tahoma,Arial,sans-serif;">
  <div style="max-width:560px;margin:0 auto;border-radius:18px;border:1px solid #fbbf24;background:#0f121a;padding:22px;">
    <div style="font-size:12px;font-weight:bold;color:#fbbf24;margin-bottom:6px;">💳 طلب ترقية / تجديد اشتراك — SofraOS</div>
    <h2 style="margin:0 0 12px;color:#fff;font-size:18px;">مطعم: ${newReq.restaurantName}</h2>
    <table style="width:100%;font-size:13px;color:#e4e4e7;border-collapse:collapse;">
      <tr><td style="padding:4px 0;color:#a1a1aa;">الرابط:</td><td><b>/${newReq.tenantSlug}</b></td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">الباقة المطلوبة:</td><td><b>${newReq.targetPlan} (${newReq.billingCycle === "yearly" ? "سنوي" : "شهري"})</b></td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">المبلغ:</td><td><b style="color:#34d399;">${newReq.amountEgp} ج.م</b></td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">وسيلة الدفع:</td><td>${newReq.paymentMethod === "instapay" ? "InstaPay" : "محفظة إلكترونية"}</td></tr>
      <tr><td style="padding:4px 0;color:#a1a1aa;">رقم العملية (Ref):</td><td><b style="color:#fbbf24;">${newReq.txRef}</b></td></tr>
      ${newReq.couponCode ? `<tr><td style="padding:4px 0;color:#a1a1aa;">كود الخصم:</td><td>${newReq.couponCode}</td></tr>` : ""}
      <tr><td style="padding:4px 0;color:#a1a1aa;">التواصل:</td><td>${newReq.ownerPhone} • ${newReq.ownerEmail}</td></tr>
    </table>
    <p style="margin:14px 0 0;font-size:11px;color:#a1a1aa;">
      صورة التحويل مرفقة بهذا الإيميل كأرشيف موثّق. راجع الطلب من تبويب «المالية والتحويلات» في /admin.
    </p>
  </div>
</body>
</html>`;

    await sendSofraEmail({
      to: ownerGmail,
      subject: `💳 طلب اشتراك جديد: ${newReq.restaurantName} (${newReq.amountEgp} ج.م)`,
      html,
      senderName: "SofraOS Billing | سُفرة",
      attachments: body.screenshotDataUrl
        ? [{ filename: `transfer-${newReq.tenantSlug}-${newReq.txRef}.png`, content: body.screenshotDataUrl }]
        : undefined,
    });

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
    const { searchParams } = new URL(req.url);
    const slug = (searchParams.get("slug") || "").trim().toLowerCase();
    if (!slug || slug === "nile-grill") {
      return NextResponse.json({ ok: true, pendingRequest: null });
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existingReqs = Array.isArray(adminState.billingRequests)
      ? adminState.billingRequests
      : [];

    const pending = existingReqs.find(
      (r) => r.tenantSlug?.toLowerCase() === slug && r.status === "pending"
    );

    if (!pending) {
      return NextResponse.json({ ok: true, pendingRequest: null });
    }

    return NextResponse.json({
      ok: true,
      pendingRequest: {
        id: pending.id,
        tenantSlug: pending.tenantSlug,
        targetPlan: pending.targetPlan,
        billingCycle: pending.billingCycle,
        amountEgp: pending.amountEgp,
        paymentMethod: pending.paymentMethod,
        txRef: pending.txRef,
        hasScreenshot: Boolean(pending.screenshotTempDataUrl),
        status: pending.status,
        createdAt: pending.createdAt,
      },
    });
  } catch {
    return NextResponse.json({ ok: false, pendingRequest: null }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      tenantSlug?: string;
      requestId?: string;
      txRef?: string;
      screenshotDataUrl?: string;
    };

    const slug = (body.tenantSlug || "").trim().toLowerCase();
    const requestId = (body.requestId || "").trim();
    if (!slug || !requestId) {
      return NextResponse.json(
        { ok: false, error: "بيانات الطلب غير مكتملة" },
        { status: 400 }
      );
    }

    const remote = await fetchTenantState<AdminRow>(ADMIN_ROW_SLUG);
    const adminState: AdminRow = remote?.state || {};
    const existingReqs = Array.isArray(adminState.billingRequests)
      ? adminState.billingRequests
      : [];

    const targetIdx = existingReqs.findIndex(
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

    const nextTxRef = body.txRef?.trim();
    if (nextTxRef) {
      const dupTx = existingReqs.find(
        (r) =>
          r.id !== requestId &&
          r.txRef.trim().toLowerCase() === nextTxRef.toLowerCase() &&
          r.status !== "rejected"
      );
      if (dupTx) {
        return NextResponse.json(
          { ok: false, error: "رقم العملية هذا مستخدم بالفعل في طلب آخر." },
          { status: 409 }
        );
      }
    }

    const current = existingReqs[targetIdx];
    const updated: BillingRequest = {
      ...current,
      txRef: nextTxRef || current.txRef,
      screenshotTempDataUrl: body.screenshotDataUrl || current.screenshotTempDataUrl,
    };

    const nextReqs = [...existingReqs];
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

    return NextResponse.json({
      ok: true,
      pendingRequest: {
        id: updated.id,
        tenantSlug: updated.tenantSlug,
        targetPlan: updated.targetPlan,
        billingCycle: updated.billingCycle,
        amountEgp: updated.amountEgp,
        paymentMethod: updated.paymentMethod,
        txRef: updated.txRef,
        hasScreenshot: Boolean(updated.screenshotTempDataUrl),
        status: updated.status,
        createdAt: updated.createdAt,
      },
    });
  } catch {
    return NextResponse.json({ ok: false, error: "تعذر تحديث الطلب" }, { status: 500 });
  }
}
