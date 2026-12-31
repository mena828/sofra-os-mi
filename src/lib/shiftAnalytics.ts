import { Order, RestaurantConfig, ShiftAnomalyFlag, ShiftExpense, ShiftHandoverRecord } from "./types";

export const EXPENSE_CATEGORIES = [
  "مشتريات",
  "غاز / مرافق",
  "نقل / توصيل",
  "سلفة",
  "نثريات",
  "أخرى",
] as const;

export const VOID_COMP_REASONS = [
  "نفاد صنف",
  "تغيير رأي العميل",
  "خطأ إدخال",
  "طلب مكرر",
  "ضيافة / إكرامية",
  "أخرى",
] as const;

export function normalizeCutoffHour(cutoffHour?: number): number {
  const num = Number(cutoffHour);
  if (!Number.isFinite(num)) return 5;
  return Math.max(0, Math.min(23, Math.floor(num)));
}

export function getBusinessDayKey(ts: number, cutoffHour = 5): string {
  const cutoff = normalizeCutoffHour(cutoffHour);
  const d = new Date(ts);
  const effectiveDate = d.getHours() < cutoff ? new Date(ts - 86400000) : d;
  return `${effectiveDate.getFullYear()}-${String(effectiveDate.getMonth() + 1).padStart(2, "0")}-${String(
    effectiveDate.getDate()
  ).padStart(2, "0")}`;
}

export function getBusinessDayStartMs(nowMs = Date.now(), cutoffHour = 5): number {
  const cutoff = normalizeCutoffHour(cutoffHour);
  const start = new Date(nowMs);
  start.setHours(cutoff, 0, 0, 0);
  if (nowMs < start.getTime()) {
    start.setDate(start.getDate() - 1);
  }
  return start.getTime();
}

export function formatBusinessDayWindow(cutoffHour = 5): string {
  const cutoff = normalizeCutoffHour(cutoffHour);
  const endHour = (cutoff + 23) % 24;
  const fmt = (h: number) => {
    const suffix = h < 12 ? "ص" : "م";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, "0")}:00 ${suffix}`;
  };
  const fmtEnd = (h: number) => {
    const suffix = h < 12 ? "ص" : "م";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${String(h12).padStart(2, "0")}:59 ${suffix}`;
  };
  return `${fmt(cutoff)} – ${fmtEnd(endHour)}`;
}

export interface ShiftMetricsSummary {
  ordersCount: number;
  grossSales: number;
  netSales: number;
  cashSales: number;
  instapaySales: number;
  cardSales: number;
  cashRefunds: number;
  totalExpenses: number;
  expectedCash: number;
  voidsCount: number;
  compsCount: number;
  compsTotal: number;
  reprintsCount: number;
  maxOrderReprints: number;
  topItems: Array<{ nameAr: string; qty: number }>;
}

export function computeShiftMetrics(
  orders: Order[],
  openingCash: number,
  expenses: ShiftExpense[],
  shiftOpenedAt?: number,
  cutoffHour = 5
): ShiftMetricsSummary {
  const todayBizKey = getBusinessDayKey(Date.now(), cutoffHour);
  const shiftOrders = shiftOpenedAt
    ? orders.filter((o) => o.createdAt >= shiftOpenedAt)
    : orders.filter((o) => getBusinessDayKey(o.createdAt, cutoffHour) === todayBizKey);
  const activeOrders = shiftOrders.filter((o) => o.status !== "rejected" && !o.isComp);
  const rejectedOrders = shiftOrders.filter((o) => o.status === "rejected");
  const compOrders = shiftOrders.filter(
    (o) => o.isComp || o.rejectionReason?.includes("ضيافة")
  );

  const grossSales = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const cashSales = activeOrders
    .filter((o) => o.paymentMethod === "cash")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const instapaySales = activeOrders
    .filter((o) => o.paymentMethod === "instapay")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);
  const cardSales = activeOrders
    .filter((o) => o.paymentMethod === "card")
    .reduce((s, o) => s + (Number(o.total) || 0), 0);

  const cashRefunds = rejectedOrders
    .filter((o) => Boolean((o as unknown as { paid?: boolean }).paid) && o.paymentMethod === "cash" && !o.isComp)
    .reduce((s, o) => s + (Number(o.total) || 0), 0);

  const totalExpenses = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const expectedCash = Math.max(
    0,
    (Number(openingCash) || 0) + cashSales - totalExpenses - cashRefunds
  );

  let reprintsCount = 0;
  let maxOrderReprints = 0;
  for (const o of shiftOrders) {
    const r = Number(o.reprintCount) || 0;
    reprintsCount += r;
    if (r > maxOrderReprints) maxOrderReprints = r;
  }

  const itemQty = new Map<string, number>();
  for (const o of activeOrders) {
    for (const it of o.items || []) {
      itemQty.set(it.nameAr, (itemQty.get(it.nameAr) || 0) + (Number(it.quantity) || 1));
    }
  }
  const topItems = Array.from(itemQty.entries())
    .map(([nameAr, qty]) => ({ nameAr, qty }))
    .sort((a, b) => b.qty - a.qty)
    .slice(0, 3);

  const compsTotal = compOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

  return {
    ordersCount: activeOrders.length,
    grossSales,
    netSales: Math.max(0, grossSales - totalExpenses),
    cashSales,
    instapaySales,
    cardSales,
    cashRefunds,
    totalExpenses,
    expectedCash,
    voidsCount: rejectedOrders.length,
    compsCount: compOrders.length,
    compsTotal,
    reprintsCount,
    maxOrderReprints,
    topItems,
  };
}

export function computeShiftAnomalies(params: {
  totalShiftOrders: number;
  voidsCount: number;
  compsCount: number;
  compsTotal: number;
  grossSales: number;
  reprintsCount: number;
  maxOrderReprints: number;
  cashVariance: number;
  printerFailCount: number;
  shortageThresholdEgp?: number;
}): ShiftAnomalyFlag[] {
  const flags: ShiftAnomalyFlag[] = [];
  const shortageLimit = params.shortageThresholdEgp ?? 20;

  if (params.totalShiftOrders >= 3) {
    const voidRatio = params.voidsCount / params.totalShiftOrders;
    if (voidRatio >= 0.15) {
      flags.push({
        code: "void_spike",
        label: "ارتفاع نسبة الإلغاء",
        detail: `${params.voidsCount} ملغي من ${params.totalShiftOrders} (${Math.round(voidRatio * 100)}%)`,
        severity: voidRatio >= 0.3 ? "high" : "warning",
      });
    }
  }

  if (params.maxOrderReprints >= 2 || params.reprintsCount >= 5) {
    flags.push({
      code: "reprint_spike",
      label: "تكرار طباعة نسخة مكررة",
      detail: `إجمالي إعادة الطباعة: ${params.reprintsCount} (أقصى تكرار لطلب: ${params.maxOrderReprints})`,
      severity: params.reprintsCount >= 8 ? "high" : "warning",
    });
  }

  if (params.cashVariance <= -Math.abs(shortageLimit)) {
    flags.push({
      code: "cash_shortage",
      label: "عجز نقدي بالدرج",
      detail: `عجز بمقدار ${Math.abs(params.cashVariance).toFixed(0)} ج.م`,
      severity: Math.abs(params.cashVariance) >= 100 ? "high" : "warning",
    });
  }

  if (
    params.compsCount >= 3 ||
    (params.grossSales > 0 && params.compsTotal / params.grossSales >= 0.15)
  ) {
    flags.push({
      code: "comp_spike",
      label: "زيادة طلبات الضيافة / الإكراميات",
      detail: `${params.compsCount} طلب بقيمة ${params.compsTotal.toFixed(0)} ج.م`,
      severity: "warning",
    });
  }

  if (params.printerFailCount >= 3) {
    flags.push({
      code: "printer_fail_spike",
      label: "أعطال متكررة في الطابعة",
      detail: `${params.printerFailCount} محاولات طباعة فاشلة خلال الوردية`,
      severity: "warning",
    });
  }

  return flags;
}

export function normalizeEgyptWhatsappPhone(raw?: string | null): string {
  const digits = (raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0020")) return digits.slice(2);
  if (digits.startsWith("20")) return digits;
  if (digits.startsWith("0") && digits.length >= 10) return `20${digits.slice(1)}`;
  return digits;
}

export function formatWhatsAppShiftSummary(params: {
  restaurant: RestaurantConfig;
  handover: ShiftHandoverRecord;
  topItems: Array<{ nameAr: string; qty: number }>;
}): string {
  const { restaurant, handover, topItems } = params;
  const dateStr = new Date(handover.closedAt).toLocaleString("ar-EG", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const varianceText =
    Math.abs(handover.cashVariance) < 0.5
      ? "مطابق (0 ج.م)"
      : handover.cashVariance < 0
      ? `عجز ${Math.abs(handover.cashVariance).toFixed(0)} ج.م`
      : `زيادة +${handover.cashVariance.toFixed(0)} ج.م`;

  const netAfterExpenses = Math.max(0, handover.shiftRevenue - handover.totalExpenses);
  const topLines =
    topItems.length > 0
      ? topItems.map((it, idx) => `${idx + 1}. ${it.nameAr} (${it.qty})`).join("\n")
      : "لا توجد مبيعات مسجلة";

  return [
    `📊 *ملخص الوردية اليومي — ${restaurant.nameAr}*`,
    `📅 التاريخ: ${dateStr}`,
    `👤 الكاشير: ${handover.fromCashier}${handover.toCashier && handover.toCashier !== handover.fromCashier ? ` ← ${handover.toCashier}` : ""}`,
    `🧾 عدد الطلبات: ${handover.ordersCount}`,
    `💰 إجمالي المبيعات: ${handover.shiftRevenue.toFixed(0)} ج.م`,
    `📉 الصافي بعد المصروفات: ${netAfterExpenses.toFixed(0)} ج.م`,
    `💵 كاش: ${handover.cashSales.toFixed(0)} ج.م | ⚡ إنستاباي: ${handover.instapaySales.toFixed(0)} ج.م`,
    `💸 المصروفات: ${handover.totalExpenses.toFixed(0)} ج.م`,
    `🧮 جرد الدرج: المتوقع ${handover.expectedCash.toFixed(0)} | المعدود ${handover.countedCash.toFixed(0)} (${varianceText})`,
    `⚠️ الإلغاء: ${handover.voidsCount} | الضيافة: ${handover.compsCount}`,
    `🔥 الأكثر طلباً:`,
    topLines,
  ].join("\n");
}

export function buildWhatsAppUrl(phoneRaw: string | undefined | null, text: string): string {
  const norm = normalizeEgyptWhatsappPhone(phoneRaw);
  const encoded = encodeURIComponent(text);
  return norm ? `https://wa.me/${norm}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
}
