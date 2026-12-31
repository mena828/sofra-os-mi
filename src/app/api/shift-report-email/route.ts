import { NextResponse } from "next/server";
import { fetchTenantState, isSupabaseConfigured } from "@/lib/supabaseRest";
import { sendSofraEmail } from "@/lib/mailer";
import { verifySessionToken, verifyTerminalToken } from "@/lib/security";
import { isAuthorizedSuperAdmin } from "@/lib/adminAuth";
import { checkMultiWindowRateLimit } from "@/lib/rateLimit";
import { extractRequestTelemetry } from "@/lib/requestTelemetry";
import { PairedTerminalRecord } from "@/lib/terminalPairing";
import { ShiftExpense, ShiftHandoverRecord } from "@/lib/types";

const SLUG_RE = /^[a-z0-9-]{2,64}$/;

interface TenantDoc {
  restaurant?: {
    slug?: string;
    nameAr?: string;
    ownerEmail?: string;
    ownerName?: string;
    sessionVersion?: number;
    is_demo?: boolean;
  };
  pairedTerminals?: PairedTerminalRecord[];
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatArTime(ts?: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleString("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return String(ts);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const slug = String(body?.slug || "").trim().toLowerCase();
    const type = String(body?.type || "").trim();

    if (!SLUG_RE.test(slug)) {
      return NextResponse.json({ ok: false, error: "Invalid slug" }, { status: 400 });
    }

    // Gracefully skip in nile-grill demo mode
    if (slug === "nile-grill") {
      return NextResponse.json({ ok: true, skipped: true, reason: "demo" });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ ok: true, skipped: true, reason: "db_not_configured" });
    }

    if (slug === "__sofra_super_admin__") {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }

    const ip = extractRequestTelemetry(req).ip || "unknown";
    const rl = checkMultiWindowRateLimit([
      { key: `shift-mail:ip:${ip}`, windowMs: 15 * 60_000, maxRequests: 15 },
      { key: `shift-mail:slug:${slug}`, windowMs: 15 * 60_000, maxRequests: 10 },
    ]);
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "تم تجاوز الحد المسموح لإرسال التقارير" },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const tenant = await fetchTenantState<TenantDoc>(slug);
    const rest = tenant?.state?.restaurant;
    if (!rest || rest.is_demo) {
      return NextResponse.json({ ok: true, skipped: true, reason: "demo_or_missing" });
    }

    const cookieHeader = req.headers.get("cookie");
    const serverVer = Number(rest.sessionVersion) || 1;
    const isOwner = verifySessionToken(cookieHeader, slug, serverVer);
    const isAdmin = isOwner ? false : await isAuthorizedSuperAdmin(cookieHeader);
    const termToken = req.headers.get("x-sofra-terminal-token");
    const verifiedTerm = !isOwner && !isAdmin ? verifyTerminalToken(termToken, slug) : null;
    const pairedList = Array.isArray(tenant?.state?.pairedTerminals)
      ? tenant!.state.pairedTerminals!
      : [];
    const isActiveTerminal = Boolean(
      verifiedTerm && pairedList.some((t) => t.id === verifiedTerm.terminalId && !t.revoked)
    );
    if (!isOwner && !isAdmin && !isActiveTerminal) {
      return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    }

    const toEmail = String(rest.ownerEmail || "").trim();
    if (!toEmail || !toEmail.includes("@")) {
      return NextResponse.json({ ok: true, skipped: true, reason: "no_owner_email" });
    }

    const restaurantName = escapeHtml(rest.nameAr || slug);

    if (type === "z_report") {
      const handover = body?.handover as ShiftHandoverRecord | undefined;
      const expenses = Array.isArray(body?.expenses) ? (body.expenses as ShiftExpense[]) : [];
      const netSales = Number(body?.netSales ?? (handover ? handover.shiftRevenue - handover.totalExpenses : 0));

      if (!handover) {
        return NextResponse.json({ ok: false, error: "Missing handover payload" }, { status: 400 });
      }

      const varianceLabel =
        Math.abs(handover.cashVariance) < 0.5
          ? "مطابق تماماً (0 ج.م)"
          : handover.cashVariance < 0
          ? `عجز (${Math.abs(handover.cashVariance).toFixed(0)} ج.م)`
          : `زيادة (+${handover.cashVariance.toFixed(0)} ج.م)`;

      const varianceColor =
        Math.abs(handover.cashVariance) < 0.5
          ? "#10b981"
          : handover.cashVariance < 0
          ? "#f43f5e"
          : "#38bdf8";

      const expenseRowsHtml =
        expenses.length > 0
          ? expenses
              .map(
                (ex) => `
                  <tr>
                    <td style="padding:8px 10px;border-bottom:1px solid #27272a;color:#e4e4e7;">${escapeHtml(ex.category)}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #27272a;color:#a1a1aa;">${escapeHtml(ex.note || "—")}</td>
                    <td style="padding:8px 10px;border-bottom:1px solid #27272a;color:#fbbf24;font-weight:700;text-align:left;" dir="ltr">${Number(ex.amount || 0).toFixed(0)} ج.م</td>
                  </tr>`
              )
              .join("")
          : `<tr><td colspan="3" style="padding:10px;text-align:center;color:#71717a;">لا توجد مصروفات مسجلة في هذه الوردية</td></tr>`;

      const html = `
        <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#090b10;color:#f4f4f5;padding:24px;border-radius:16px;max-width:640px;margin:0 auto;border:1px solid #27272a;">
          <div style="border-bottom:1px solid #27272a;padding-bottom:14px;margin-bottom:18px;">
            <h1 style="margin:0;font-size:20px;color:#fbbf24;">تقرير إغلاق الوردية (Z-Report) — ${restaurantName}</h1>
            <p style="margin:6px 0 0;font-size:12px;color:#a1a1aa;">الكاشير: <strong>${escapeHtml(handover.fromCashier)}</strong> • إغلاق: ${escapeHtml(formatArTime(handover.closedAt))}</p>
          </div>

          <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:18px;">
            <tr><td style="padding:8px 0;color:#a1a1aa;">العهدة الافتتاحية</td><td style="text-align:left;font-weight:700;" dir="ltr">${handover.openingCash.toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;color:#a1a1aa;">مبيعات الكاش</td><td style="text-align:left;font-weight:700;color:#34d399;" dir="ltr">${handover.cashSales.toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;color:#a1a1aa;">مبيعات الفيزا / البطاقة</td><td style="text-align:left;font-weight:700;" dir="ltr">${(handover.cardSales || 0).toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;color:#a1a1aa;">مبيعات إنستاباي</td><td style="text-align:left;font-weight:700;" dir="ltr">${handover.instapaySales.toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;color:#a1a1aa;">إجمالي مصروفات الدرج</td><td style="text-align:left;font-weight:700;color:#fbbf24;" dir="ltr">- ${handover.totalExpenses.toFixed(0)} ج.م</td></tr>
            <tr style="border-top:1px solid #27272a;"><td style="padding:10px 0;font-weight:700;">المتوقع بالدرج</td><td style="text-align:left;font-weight:700;" dir="ltr">${handover.expectedCash.toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;font-weight:700;">المعدود فعلياً</td><td style="text-align:left;font-weight:700;color:#fbbf24;" dir="ltr">${handover.countedCash.toFixed(0)} ج.م</td></tr>
            <tr><td style="padding:8px 0;font-weight:700;">حالة الجرد (الفرق)</td><td style="text-align:left;font-weight:800;color:${varianceColor};">${escapeHtml(varianceLabel)}</td></tr>
            ${handover.varianceNote ? `<tr><td style="padding:6px 0;color:#fda4af;">ملاحظة الفرق</td><td style="text-align:left;color:#fda4af;">${escapeHtml(handover.varianceNote)}</td></tr>` : ""}
            <tr style="border-top:1px solid #27272a;"><td style="padding:10px 0;color:#a1a1aa;">عدد الإلغاءات / الضيافة / إعادة الطباعة</td><td style="text-align:left;font-weight:700;">${handover.voidsCount} إلغاء • ${handover.compsCount} ضيافة • ${handover.reprintsCount} إعادة طباعة</td></tr>
            <tr style="background:#10b9811a;"><td style="padding:12px 10px;font-weight:800;color:#34d399;">صافي الوردية (بعد المصروفات)</td><td style="padding:12px 10px;text-align:left;font-size:16px;font-weight:900;color:#34d399;" dir="ltr">${netSales.toFixed(0)} ج.م</td></tr>
          </table>

          <h3 style="margin:0 0 8px;font-size:14px;color:#fbbf24;">تفاصيل مصروفات الدرج (${expenses.length})</h3>
          <table style="width:100%;border-collapse:collapse;font-size:12px;background:#111520;border-radius:10px;overflow:hidden;">
            <thead>
              <tr style="background:#181d2c;color:#a1a1aa;">
                <th style="padding:8px 10px;text-align:right;">البند</th>
                <th style="padding:8px 10px;text-align:right;">ملاحظة</th>
                <th style="padding:8px 10px;text-align:left;">المبلغ</th>
              </tr>
            </thead>
            <tbody>${expenseRowsHtml}</tbody>
          </table>
        </div>
      `;

      const sent = await sendSofraEmail({
        to: toEmail,
        subject: `تقرير إغلاق الوردية (Z-Report) — ${rest.nameAr || slug}`,
        html,
      });

      return NextResponse.json({ ok: true, sent });
    }

    if (type === "security_alert") {
      const eventTitle = escapeHtml(String(body?.eventTitle || "تنبيه أمني من الكاشير"));
      const details = escapeHtml(String(body?.details || ""));
      const cashierName = escapeHtml(String(body?.cashierName || "الكاشير"));
      const orderNumber = body?.orderNumber ? `#${escapeHtml(String(body.orderNumber))}` : "";
      const amount = Number(body?.amount || 0);

      const html = `
        <div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#120a0d;color:#f4f4f5;padding:24px;border-radius:16px;max-width:560px;margin:0 auto;border:1px solid #f43f5e66;">
          <h2 style="margin:0 0 10px;font-size:18px;color:#fb7185;">⚠️ ${eventTitle} — ${restaurantName}</h2>
          <p style="margin:0 0 12px;font-size:13px;color:#e4e4e7;line-height:1.6;">${details}</p>
          <div style="background:#1b1015;border-radius:10px;padding:12px;font-size:12px;color:#d4d4d8;line-height:1.8;">
            ${orderNumber ? `<div>رقم الطلب: <strong dir="ltr">${orderNumber}</strong></div>` : ""}
            ${amount > 0 ? `<div>القيمة: <strong dir="ltr">${amount.toFixed(0)} ج.م</strong></div>` : ""}
            <div>بواسطة: <strong>${cashierName}</strong></div>
            <div>الوقت: <strong>${escapeHtml(formatArTime(Date.now()))}</strong></div>
          </div>
        </div>
      `;

      const sent = await sendSofraEmail({
        to: toEmail,
        subject: `⚠️ تنبيه أمني (${rest.nameAr || slug}): ${String(body?.eventTitle || "إجراء حساس")}`,
        html,
      });

      return NextResponse.json({ ok: true, sent });
    }

    return NextResponse.json({ ok: false, error: "Unsupported report type" }, { status: 400 });
  } catch (err) {
    console.error("[ShiftReportEmail] Error:", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ ok: false, error: "Internal error" }, { status: 500 });
  }
}
