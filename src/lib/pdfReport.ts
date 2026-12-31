import { Order, RestaurantConfig, ShiftExpense, ShiftHandoverRecord } from "./types";
import { formatBusinessDayWindow, normalizeCutoffHour } from "./shiftAnalytics";

export interface PdfReportParams {
  restaurant: RestaurantConfig;
  periodLabel: string;
  orders: Order[];
  expenses: ShiftExpense[];
  handovers: ShiftHandoverRecord[];
  cashVariance?: number;
  openingCash?: number;
  cashierName?: string;
  businessDayCutoffHour?: number;
  inNativeApp?: boolean;
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function exportCorporatePdfReport(params: PdfReportParams): boolean {
  if (typeof window === "undefined") return false;

  const { restaurant, periodLabel, orders, expenses, handovers } = params;
  const activeOrders = orders.filter((o) => o.status !== "rejected" && !o.isComp);
  const rejectedCount = orders.filter((o) => o.status === "rejected").length;
  const compsCount = orders.filter((o) => o.isComp).length;

  const totalSales = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const cashSales = activeOrders
    .filter((o) => o.paymentMethod === "cash")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const instapaySales = activeOrders
    .filter((o) => o.paymentMethod === "instapay")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const cardSales = activeOrders
    .filter((o) => o.paymentMethod === "card")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);

  const totalExpenses = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const netProfit = totalSales - totalExpenses;
  const totalVariance =
    typeof params.cashVariance === "number"
      ? params.cashVariance
      : handovers.reduce((s, h) => s + (Number(h.cashVariance) || 0), 0);

  const dishTotals = new Map<string, { qty: number; revenue: number }>();
  for (const o of activeOrders) {
    for (const item of o.items || []) {
      const key = item.nameAr || item.nameEn || "صنف";
      const cur = dishTotals.get(key) || { qty: 0, revenue: 0 };
      const qty = Math.max(1, Number(item.quantity) || 1);
      const addons = (item.selectedAddons || []).reduce((a, b) => a + (Number(b.price) || 0), 0);
      cur.qty += qty;
      cur.revenue += ((Number(item.unitPrice) || 0) + addons) * qty;
      dishTotals.set(key, cur);
    }
  }
  const topDishes = Array.from(dishTotals.entries())
    .map(([name, val]) => ({ name, ...val }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 12);

  const generatedAt = new Date().toLocaleString("ar-EG", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const cutoffHour = normalizeCutoffHour(
    params.businessDayCutoffHour ?? restaurant.businessDayCutoffHour ?? 5
  );
  const businessDayWindow = formatBusinessDayWindow(cutoffHour);

  const varianceColor =
    Math.abs(totalVariance) < 0.5 ? "#047857" : totalVariance < 0 ? "#b91c1c" : "#b45309";
  const varianceLabel =
    Math.abs(totalVariance) < 0.5
      ? "مطابق (0 ج.م)"
      : totalVariance < 0
      ? `عجز ${Math.abs(totalVariance).toFixed(0)} ج.م`
      : `زيادة +${totalVariance.toFixed(0)} ج.م`;

  const expensesRows =
    expenses.length > 0
      ? expenses
          .map(
            (e) => `
          <tr>
            <td>${escapeHtml(new Date(e.createdAt).toLocaleString("ar-EG", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</td>
            <td>${escapeHtml(e.category)}</td>
            <td>${escapeHtml(e.note || "—")}</td>
            <td>${escapeHtml(e.cashierName || "كاشير")}</td>
            <td class="num">${(Number(e.amount) || 0).toFixed(0)} ج.م</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="5" style="text-align:center;color:#6b7280;padding:12px;">لا توجد مصروفات مسجلة في هذه الفترة</td></tr>`;

  const topDishesRows =
    topDishes.length > 0
      ? topDishes
          .map(
            (d, i) => `
          <tr>
            <td class="num">${i + 1}</td>
            <td>${escapeHtml(d.name)}</td>
            <td class="num">${d.qty}</td>
            <td class="num">${d.revenue.toFixed(0)} ج.م</td>
          </tr>`
          )
          .join("")
      : `<tr><td colspan="4" style="text-align:center;color:#6b7280;padding:12px;">لا توجد أصناف مباعة في هذه الفترة</td></tr>`;

  const shiftRows =
    handovers.length > 0
      ? handovers
          .map((h) => {
            const hv = Math.round(Number(h.cashVariance) || 0);
            const hvText =
              hv === 0 ? "مطابق" : hv < 0 ? `عجز ${Math.abs(hv)} ج.م` : `زيادة +${hv} ج.م`;
            return `
          <tr>
            <td>${escapeHtml(new Date(h.closedAt).toLocaleString("ar-EG", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}</td>
            <td>${escapeHtml(h.fromCashier || "كاشير")}</td>
            <td class="num">${h.ordersCount}</td>
            <td class="num">${(h.shiftRevenue || 0).toFixed(0)} ج.م</td>
            <td class="num">${(h.totalExpenses || 0).toFixed(0)} ج.م</td>
            <td class="num">${(h.expectedCash || 0).toFixed(0)} / ${(h.countedCash || 0).toFixed(0)}</td>
            <td style="font-weight:700;color:${hv === 0 ? "#047857" : hv < 0 ? "#b91c1c" : "#b45309"}">${escapeHtml(hvText)}</td>
          </tr>`;
          })
          .join("")
      : "";

  const reportTitle = `تقرير مالي — ${restaurant.nameAr} (${periodLabel})`;

  const html = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(reportTitle)}</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      font-family: "Cairo", "Segoe UI", Tahoma, Arial, sans-serif;
      direction: rtl;
      background: #ffffff;
      color: #111827;
      margin: 0;
      padding: 0;
      font-size: 12px;
      line-height: 1.5;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 3px solid #d97706;
      background: #0b0d12;
      color: #f8fafc;
      padding: 16px 20px;
      border-radius: 10px;
      margin-bottom: 16px;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .brand {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .brand h1 { margin: 0; font-size: 20px; color: #f59e0b; }
    .brand p { margin: 0; font-size: 11px; color: #cbd5e1; }
    .meta { text-align: left; font-size: 11px; color: #e2e8f0; }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      margin-bottom: 16px;
    }
    .kpi {
      border: 1px solid #e5e7eb;
      border-top: 3px solid #10b981;
      border-radius: 8px;
      padding: 10px 12px;
      background: #f9fafb;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .kpi.gold { border-top-color: #d97706; }
    .kpi.rose { border-top-color: #e11d48; }
    .kpi .label { font-size: 10px; color: #4b5563; font-weight: 700; }
    .kpi .value { font-size: 17px; font-weight: 900; margin-top: 3px; color: #0f172a; }
    .split {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 16px;
    }
    .pill {
      border: 1px solid #d1d5db;
      border-radius: 8px;
      padding: 8px 12px;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
    }
    h2 {
      font-size: 13px;
      margin: 16px 0 8px;
      padding-bottom: 4px;
      border-bottom: 1px solid #d1d5db;
      color: #0f172a;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
      font-size: 11px;
    }
    th, td {
      border: 1px solid #e5e7eb;
      padding: 6px 8px;
      text-align: right;
    }
    th {
      background: #f3f4f6;
      color: #111827;
      font-weight: 800;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .num { font-variant-numeric: tabular-nums; direction: ltr; text-align: left; font-weight: 700; }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px dashed #9ca3af;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #6b7280;
    }
    @media print {
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      <h1>${escapeHtml(restaurant.nameAr)}</h1>
      <p>تقرير الأداء المالي والورديات (Z-Report) — ${escapeHtml(periodLabel)}</p>
    </div>
    <div class="meta">
      <div>تاريخ الإصدار: <span dir="ltr">${escapeHtml(generatedAt)}</span></div>
      <div>اليوم التشغيلي: ${escapeHtml(businessDayWindow)}</div>
      <div>عدد الطلبات: ${activeOrders.length} (ملغي: ${rejectedCount} | ضيافة: ${compsCount})</div>
      ${params.cashierName ? `<div>الكاشير: ${escapeHtml(params.cashierName)}</div>` : ""}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi gold">
      <div class="label">إجمالي المبيعات</div>
      <div class="value">${totalSales.toFixed(0)} ج.م</div>
    </div>
    <div class="kpi rose">
      <div class="label">مصروفات الدرج</div>
      <div class="value">${totalExpenses.toFixed(0)} ج.م</div>
    </div>
    <div class="kpi">
      <div class="label">صافي الربح التشغيلي</div>
      <div class="value" style="color:${netProfit >= 0 ? "#047857" : "#b91c1c"}">${netProfit.toFixed(0)} ج.م</div>
    </div>
    <div class="kpi">
      <div class="label">فرق الجرد (عجز / زيادة)</div>
      <div class="value" style="font-size:14px;color:${varianceColor}">${escapeHtml(varianceLabel)}</div>
    </div>
  </div>

  <div class="split">
    <div class="pill"><span>مبيعات الكاش</span><strong class="num">${cashSales.toFixed(0)} ج.م</strong></div>
    <div class="pill"><span>إنستاباي (InstaPay)</span><strong class="num">${instapaySales.toFixed(0)} ج.م</strong></div>
    <div class="pill"><span>فيزا / كارت</span><strong class="num">${cardSales.toFixed(0)} ج.م</strong></div>
  </div>

  <h2>1. أكثر الأصناف مبيعاً</h2>
  <table>
    <thead>
      <tr>
        <th style="width:40px;">#</th>
        <th>الصنف</th>
        <th style="width:90px;">الكمية</th>
        <th style="width:120px;">الإيراد</th>
      </tr>
    </thead>
    <tbody>${topDishesRows}</tbody>
  </table>

  <h2>2. تفاصيل مصروفات الدرج</h2>
  <table>
    <thead>
      <tr>
        <th style="width:110px;">التوقيت</th>
        <th style="width:110px;">البند</th>
        <th>البيان</th>
        <th style="width:110px;">المسؤول</th>
        <th style="width:95px;">المبلغ</th>
      </tr>
    </thead>
    <tbody>${expensesRows}</tbody>
  </table>

  ${
    shiftRows
      ? `<h2>3. سجل الورديات والجرد الأعمى</h2>
  <table>
    <thead>
      <tr>
        <th>تاريخ الإغلاق</th>
        <th>الكاشير</th>
        <th>الأوردرات</th>
        <th>المبيعات</th>
        <th>المصروفات</th>
        <th>المتوقع / الفعلي</th>
        <th>الفارق</th>
      </tr>
    </thead>
    <tbody>${shiftRows}</tbody>
  </table>`
      : ""
  }

  <div class="footer">
    <span>تم إنشاء هذا التقرير عبر منصة سُفرة | SofraOS</span>
    <span>تقرير إداري داخلي — يُحفظ قبل انتهاء فترة الاحتفاظ بالطلبات التفصيلية</span>
  </div>

  <div class="no-print" style="text-align:center;margin:20px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
    <button type="button" onclick="window.print()" style="background:#d97706;color:#09090b;font-weight:900;border:none;padding:10px 24px;border-radius:8px;cursor:pointer;font-size:14px;">
      طباعة / حفظ كـ PDF
    </button>
    <button type="button" onclick="try{window.close();}catch(_){} if(window.history.length>1){window.history.back();}" style="background:#18181b;color:#f4f4f5;font-weight:700;border:1px solid #3f3f46;padding:10px 20px;border-radius:8px;cursor:pointer;font-size:13px;">
      العودة للوحة التحكم
    </button>
  </div>
</body>
</html>`;

  const rn = (window as unknown as {
    ReactNativeWebView?: { postMessage?: (msg: string) => void };
  }).ReactNativeWebView;
  if (rn && typeof rn.postMessage === "function") {
    try {
      rn.postMessage(
        JSON.stringify({
          type: "SOFRA_PRINT_HTML",
          html,
          title: reportTitle,
        })
      );
      return true;
    } catch {
      return false;
    }
  }
  if (params.inNativeApp) {
    return false;
  }

  const printWin = window.open("", "_blank", "width=900,height=720");
  if (!printWin) {
    // Popup-blocked fallback: hidden iframe
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow?.document;
    if (!doc) {
      document.body.removeChild(iframe);
      return false;
    }
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => {
        if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
      }, 2000);
    }, 300);
    return true;
  }

  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  setTimeout(() => {
    try {
      printWin.print();
    } catch {
      // user can click button inside window
    }
  }, 350);
  return true;
}
