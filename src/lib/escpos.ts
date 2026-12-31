import { Order, RestaurantConfig } from "./types";

export interface ReceiptRenderOptions {
  isDuplicate?: boolean;
  paperWidth?: "58mm" | "80mm";
  copyNumber?: number;
  cashierName?: string;
  kitchenDeltaOnly?: boolean;
}

export function detectPaperWidthFromDeviceName(name?: string | null): {
  width: "58mm" | "80mm";
  matched: boolean;
  reason: string;
} {
  const raw = (name || "").trim();
  const lower = raw.toLowerCase();
  if (!lower) {
    return {
      width: "58mm",
      matched: false,
      reason: "اسم الطابعة غير معروف — تم الضبط الآمن على 58mm (يمكنك الاختبار للتأكد)",
    };
  }
  if (/(80mm|pos-?80|xp-?80|tm-?t88|tm-?t20|\b80\b|802|80c)/i.test(lower)) {
    return {
      width: "80mm",
      matched: true,
      reason: `تم التعرف تلقائياً على طابعة 80mm (${raw})`,
    };
  }
  if (/(58mm|pos-?58|5802|mtp-?ii|mtp-?2|\b58\b)/i.test(lower)) {
    return {
      width: "58mm",
      matched: true,
      reason: `تم التعرف تلقائياً على طابعة 58mm (${raw})`,
    };
  }
  return {
    width: "58mm",
    matched: false,
    reason: `الطابعة (${raw}) غير محددة المقاس — تم الضبط الآمن على 58mm، اختبر مسطرة المقاس للتأكيد`,
  };
}

export interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  writable?: WritableStream<Uint8Array>;
}

export interface UsbDeviceLike {
  opened: boolean;
  open: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
  configuration?: {
    interfaces: Array<{
      interfaceNumber: number;
      alternates: Array<{
        interfaceClass: number;
        endpoints: Array<{ direction: string; endpointNumber: number }>;
      }>;
    }>;
  };
  productName?: string;
}

export interface BluetoothCharacteristicLike {
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

export interface PrinterTelemetryEvent {
  transport: "serial" | "usb" | "bluetooth" | "rawbt" | "system-print" | "png";
  message: string;
  at: number;
}

let printerFailListener: ((event: PrinterTelemetryEvent) => void) | null = null;

/**
 * Registers a clean telemetry hook for printer failures (ready for 4B printer_fail).
 */
export function setPrinterFailListener(
  listener: ((event: PrinterTelemetryEvent) => void) | null
): void {
  printerFailListener = listener;
}

export function sanitizePrinterError(
  transport: PrinterTelemetryEvent["transport"],
  err: unknown
): string {
  const raw = err instanceof Error ? err.message : String(err || "");
  const lower = raw.toLowerCase();
  let friendly = "تعذر الاتصال بالطابعة — تأكد من تشغيلها وتوفر الورق.";

  if (lower.includes("unable to claim interface") || lower.includes("claiminterface") || lower.includes("access denied")) {
    friendly = "منفذ USB محجوز بواسطة تعريف الويندوز — استخدم «طباعة المتصفح / النظام» كبديل فوري.";
  } else if (lower.includes("notfounderror") || lower.includes("no device selected") || lower.includes("cancelled")) {
    friendly = "لم يتم اختيار طابعة من القائمة.";
  } else if (lower.includes("networkerror") || lower.includes("disconnected") || lower.includes("gatt")) {
    friendly = "انقطع الاتصال بالطابعة — تأكد من القرب وتشغيل البلوتوث/الكابل.";
  } else if (lower.includes("not supported") || lower.includes("unsupported")) {
    friendly = "المتصفح الحالي لا يدعم هذا البروتوكول المباشر — استخدم طباعة النظام أو RawBT.";
  }

  if (printerFailListener) {
    try {
      printerFailListener({ transport, message: friendly, at: Date.now() });
    } catch {
      // ignore telemetry listener errors
    }
  }
  return friendly;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = words[0];
  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

/**
 * Renders an Arabic RTL thermal receipt onto an HTML5 Canvas (384px for 58mm, 576px for 80mm).
 * Used for both ESC/POS monochrome raster bitmap printing and PNG backup download/share.
 */
export function renderReceiptCanvas(
  order: Order,
  restaurant: RestaurantConfig,
  options: ReceiptRenderOptions = {}
): HTMLCanvasElement {
  const widthSpec =
    options.paperWidth ||
    (restaurant.receiptConfig?.paperWidth === "58mm" ? "58mm" : "80mm");
  const width = widthSpec === "58mm" ? 384 : 576;
  const pad = widthSpec === "58mm" ? 12 : 18;
  const scale = widthSpec === "58mm" ? 0.85 : 1;
  const fontStack = '"Cairo", "Tajawal", "Segoe UI", Tahoma, Arial, sans-serif';
  const rc = restaurant.receiptConfig;
  const showPrices = rc?.showPricesOnCustomerCopy !== false;
  const printKitchen = rc?.printKitchenCopy !== false;
  const alreadyPrinted = Boolean(order.printedAt || (order.printCount || 0) >= 1);
  const isDuplicate = Boolean(options.isDuplicate);
  const showReprintStamp =
    alreadyPrinted ||
    isDuplicate ||
    (typeof options.copyNumber === "number" && options.copyNumber >= 2);
  const copyNumber = showReprintStamp
    ? Math.max(
        2,
        typeof options.copyNumber === "number" && options.copyNumber >= 2
          ? options.copyNumber
          : (order.printCount || order.reprintCount || 1) + 1
      )
    : 1;
  const reprintTimeStr = new Date().toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const isHospitality = Boolean(order.isComp);
  const isRejected = order.status === "rejected" && !isHospitality;
  const isPending = order.status === "pending";
  const statusBannerText = isHospitality
    ? "ضيافة — 0 ج.م على حساب المطعم"
    : isRejected
    ? "ملغي / مرفوض"
    : isPending
    ? "بانتظار القبول — غير مدفوع"
    : null;

  // Measure height in a first pass using a scratch canvas
  const scratch = document.createElement("canvas");
  scratch.width = width;
  scratch.height = 100;
  const mctx = scratch.getContext("2d")!;

  type DrawCmd = (ctx: CanvasRenderingContext2D) => void;
  const cmds: DrawCmd[] = [];
  let y = 16;

  const addSpace = (px: number) => {
    y += Math.round(px * scale);
  };

  const addDivider = (thick = false) => {
    const lineY = y + 4;
    cmds.push((ctx) => {
      ctx.save();
      ctx.strokeStyle = "#000000";
      ctx.lineWidth = thick ? 3 : 1.5;
      if (!thick) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(pad, lineY);
      ctx.lineTo(width - pad, lineY);
      ctx.stroke();
      ctx.restore();
    });
    y += 12;
  };

  const addBanner = (text: string, fontSize = 22) => {
    const sz = Math.round(fontSize * scale);
    const boxH = sz + 14;
    const boxY = y;
    cmds.push((ctx) => {
      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.fillRect(pad, boxY, width - pad * 2, boxH);
      ctx.fillStyle = "#ffffff";
      ctx.font = `900 ${sz}px ${fontStack}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, width / 2, boxY + boxH / 2 + 1);
      ctx.restore();
    });
    y += boxH + 8;
  };

  const addCentered = (text: string, fontSize = 20, bold = true) => {
    const sz = Math.round(fontSize * scale);
    mctx.font = `${bold ? 900 : 600} ${sz}px ${fontStack}`;
    const lines = wrapCanvasText(mctx, text, width - pad * 2);
    for (const line of lines) {
      const drawY = y;
      cmds.push((ctx) => {
        ctx.save();
        ctx.fillStyle = "#000000";
        ctx.font = `${bold ? 900 : 600} ${sz}px ${fontStack}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.direction = "rtl";
        ctx.fillText(line, width / 2, drawY);
        ctx.restore();
      });
      y += sz + 6;
    }
  };

  const addRow = (rightText: string, leftText: string, fontSize = 18, bold = false) => {
    const sz = Math.round(fontSize * scale);
    const drawY = y;
    cmds.push((ctx) => {
      ctx.save();
      ctx.fillStyle = "#000000";
      ctx.font = `${bold ? 900 : 600} ${sz}px ${fontStack}`;
      ctx.textBaseline = "top";
      ctx.direction = "rtl";
      ctx.textAlign = "right";
      ctx.fillText(rightText, width - pad, drawY, width - pad * 2 - (leftText ? 110 : 0));
      if (leftText) {
        ctx.textAlign = "left";
        ctx.fillText(leftText, pad, drawY);
      }
      ctx.restore();
    });
    y += sz + 8;
  };

  const addRight = (text: string, fontSize = 17, bold = false) => {
    const sz = Math.round(fontSize * scale);
    mctx.font = `${bold ? 800 : 600} ${sz}px ${fontStack}`;
    const lines = wrapCanvasText(mctx, text, width - pad * 2);
    for (const line of lines) {
      const drawY = y;
      cmds.push((ctx) => {
        ctx.save();
        ctx.fillStyle = "#000000";
        ctx.font = `${bold ? 800 : 600} ${sz}px ${fontStack}`;
        ctx.textAlign = "right";
        ctx.textBaseline = "top";
        ctx.direction = "rtl";
        ctx.fillText(line, width - pad, drawY);
        ctx.restore();
      });
      y += sz + 6;
    }
  };

  const dateStr = new Date(order.createdAt).toLocaleString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });

  const typeLabel =
    order.type === "dine-in"
      ? `صالة — ترابيزة ${order.tableNumber || "-"}`
      : order.type === "takeaway"
      ? "تيك أواي (استلام)"
      : `دليفري — ${order.deliveryZone || ""}`;

  const isDeltaOnly =
    Boolean(options.kitchenDeltaOnly) &&
    Array.isArray(order.deltaItems) &&
    order.deltaItems.length > 0;

  // ===== DELTA-ONLY KITCHEN TICKET (NEVER RE-COOK EARLIER ITEMS) =====
  if (isDeltaOnly && order.deltaItems) {
    addBanner(`➕ إضافة جديدة — طاولة #${order.tableNumber || "-"}`, 19);
    addCentered(`أوردر #${order.orderNumber}${order.roundNumber ? ` • دفعة ${order.roundNumber}` : ""}`, 28, true);
    addCentered(dateStr, 16, false);
    addDivider(true);
    for (const item of order.deltaItems) {
      addRight(`${item.quantity} × ${item.nameAr}`, 22, true);
      if (item.selectedAddons.length > 0) {
        addRight(`  + ${item.selectedAddons.map((a) => a.nameAr).join("، ")}`, 16, false);
      }
      if (item.notes) {
        addRight(`  ملاحظة: ${item.notes}`, 18, true);
      }
    }
    if (order.generalNotes) {
      addDivider(false);
      addRight(`ملاحظة عامة: ${order.generalNotes}`, 17, true);
    }
    addSpace(20);
    const deltaCanvas = document.createElement("canvas");
    deltaCanvas.width = width;
    deltaCanvas.height = Math.max(180, y);
    const dctx = deltaCanvas.getContext("2d")!;
    dctx.fillStyle = "#ffffff";
    dctx.fillRect(0, 0, deltaCanvas.width, deltaCanvas.height);
    for (const cmd of cmds) cmd(dctx);
    return deltaCanvas;
  }

  // ===== COPY 1: CUSTOMER RECEIPT =====
  if (showReprintStamp) {
    addBanner(`*** إعادة طباعة — نسخة #${copyNumber} ***`, 18);
    addCentered(
      `${reprintTimeStr}${options.cashierName ? ` • الكاشير: ${options.cashierName}` : ""}`,
      15,
      true
    );
  }
  if (statusBannerText) {
    addBanner(statusBannerText, 17);
  }
  addCentered(restaurant.nameAr || "SofraOS", 26, true);
  const rawHeader = (rc?.headerNote || "").trim();
  const restName = (restaurant.nameAr || "").trim();
  const cleanHeader =
    rawHeader && restName && rawHeader.startsWith(restName)
      ? rawHeader.slice(restName.length).replace(/^[\s|\-—:]+/, "").trim()
      : rawHeader;
  if (cleanHeader) {
    addCentered(cleanHeader, 16, false);
  }
  addCentered(`أوردر #${order.orderNumber}`, 30, true);
  addCentered(
    order.isMergedBill && order.mergedFromTables && order.mergedFromTables.length > 0
      ? `${typeLabel} (فاتورة مدمجة: ${order.mergedFromTables.join(" + ")})`
      : typeLabel,
    19,
    true
  );
  if (order.roomName && order.roomElapsedMinutes) {
    addCentered(`${order.roomName} — ${order.roomElapsedMinutes} دقيقة`, 16, true);
  }
  addCentered(dateStr, 16, false);
  addDivider(false);

  if (order.type === "delivery") {
    if (order.customerName) addRight(`العميل: ${order.customerName}`, 17, true);
    if (order.customerPhone) addRight(`موبايل: ${order.customerPhone}`, 17, false);
    if (order.deliveryAddress) addRight(`العنوان: ${order.deliveryAddress}`, 16, false);
    addDivider(false);
  }

  addRow("الصنف", showPrices ? "السعر" : "", 17, true);
  addDivider(true);

  for (const item of order.items) {
    const unitTotal =
      item.unitPrice + item.selectedAddons.reduce((a, b) => a + b.price, 0);
    const priceStr = showPrices ? `${(unitTotal * item.quantity).toFixed(0)} ج.م` : "";
    addRow(`${item.quantity}× ${item.nameAr}`, priceStr, 18, true);
    if (item.selectedAddons.length > 0) {
      addRight(`  + ${item.selectedAddons.map((a) => a.nameAr).join("، ")}`, 15, false);
    }
    if (item.notes) {
      addRight(`  * ${item.notes}`, 15, true);
    }
  }

  if (showPrices) {
    addDivider(false);
    addRow("المجموع الفرعي", `${order.subtotal.toFixed(0)} ج.م`, 17, false);
    if (order.discountAmount > 0) {
      addRow(`خصم (${order.promoCode || ""})`, `-${order.discountAmount.toFixed(0)} ج.م`, 17, true);
    }
    if (order.vatAmount > 0) {
      addRow(`ضريبة (${restaurant.vatRate}%)`, `${order.vatAmount.toFixed(0)} ج.م`, 17, false);
    }
    if (order.serviceAmount > 0) {
      addRow(`خدمة (${restaurant.serviceRate}%)`, `${order.serviceAmount.toFixed(0)} ج.م`, 17, false);
    }
    if (order.deliveryFee > 0) {
      addRow("التوصيل", `${order.deliveryFee.toFixed(0)} ج.م`, 17, false);
    }
    addDivider(true);
    addRow(
      isHospitality ? "الإجمالي (ضيافة)" : "الإجمالي النهائي",
      `${isHospitality ? "0" : order.total.toFixed(0)} ج.م`,
      24,
      true
    );
  }

  addSpace(6);
  if (isHospitality) {
    addCentered("ضيافة — 0 ج.م على حساب المطعم", 16, true);
  } else if (isRejected) {
    addCentered("ملغي / مرفوض", 16, true);
  } else if (isPending) {
    addCentered("بانتظار القبول — غير مدفوع", 16, true);
  } else {
    if (order.splitPayments && order.splitPayments.length > 0) {
      addCentered("تقسيم الدفع:", 16, true);
      for (const sp of order.splitPayments) {
        const lbl =
          sp.method === "cash" ? "كاش" : sp.method === "card" ? "فيزا" : "إنستاباي";
        addRow(sp.label ? `${lbl} (${sp.label})` : lbl, `${sp.amount.toFixed(0)} ج.م`, 16, false);
      }
    } else {
      const payLabel =
        order.paymentMethod === "cash"
          ? "كاش"
          : order.paymentMethod === "card"
          ? "فيزا"
          : "إنستاباي";
      addCentered(`طريقة الدفع: ${payLabel}`, 16, false);
    }
    if (order.splitGuests && order.splitGuests > 1) {
      addCentered(
        `تقسيم بالتساوي: ${order.splitGuests} أفراد (${Math.ceil(order.total / order.splitGuests)} ج.م / فرد)`,
        15,
        true
      );
    }
  }
  if (rc?.footerNote) addCentered(rc.footerNote, 16, false);
  addCentered("إيصال تشغيلي غير ضريبي", 13, false);
  if (showReprintStamp) addCentered(`*** إعادة طباعة — نسخة #${copyNumber} ***`, 16, true);

  // ===== COPY 2: KITCHEN TICKET =====
  if (printKitchen) {
    addSpace(14);
    addDivider(true);
    addSpace(6);
    if (showReprintStamp) {
      addBanner(`إعادة طباعة — نسخة #${copyNumber} (المطبخ)`, 17);
      addCentered(
        `${reprintTimeStr}${options.cashierName ? ` • ${options.cashierName}` : ""}`,
        15,
        true
      );
    } else {
      addBanner("بون المطبخ — KITCHEN", 19);
    }
    if (statusBannerText) {
      addBanner(statusBannerText, 16);
    }
    addCentered(`#${order.orderNumber}`, 36, true);
    addCentered(typeLabel, 20, true);
    addCentered(dateStr, 16, false);
    addDivider(true);
    for (const item of order.items) {
      addRight(`${item.quantity} × ${item.nameAr}`, 22, true);
      if (item.selectedAddons.length > 0) {
        addRight(`  + ${item.selectedAddons.map((a) => a.nameAr).join("، ")}`, 16, false);
      }
      if (item.notes) {
        addRight(`  ملاحظة: ${item.notes}`, 18, true);
      }
    }
    if (order.generalNotes) {
      addDivider(false);
      addRight(`ملاحظة عامة: ${order.generalNotes}`, 18, true);
    }
  }

  addSpace(20);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(200, y);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const cmd of cmds) cmd(ctx);
  return canvas;
}

/**
 * Converts an HTML5 Canvas to monochrome ESC/POS GS v 0 raster bitmap bytes
 * with safe initialize, feed, and partial cut commands.
 */
export function canvasToEscPosRaster(canvas: HTMLCanvasElement): Uint8Array {
  const ctx = canvas.getContext("2d");
  if (!ctx) return new Uint8Array(0);
  const { width, height } = canvas;
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const widthBytes = Math.ceil(width / 8);
  const raster = new Uint8Array(widthBytes * height);

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const idx = (row * width + col) * 4;
      const lum = 0.299 * imgData[idx] + 0.587 * imgData[idx + 1] + 0.114 * imgData[idx + 2];
      const alpha = imgData[idx + 3];
      if (alpha > 128 && lum < 165) {
        raster[row * widthBytes + (col >> 3)] |= 0x80 >> (col & 7);
      }
    }
  }

  const xL = widthBytes & 0xff;
  const xH = (widthBytes >> 8) & 0xff;
  const yL = height & 0xff;
  const yH = (height >> 8) & 0xff;

  const header = new Uint8Array([
    0x1b, 0x40, // ESC @ initialize
    0x1d, 0x76, 0x30, 0x00, xL, xH, yL, yH, // GS v 0 m=0
  ]);
  const footer = new Uint8Array([
    0x1b, 0x64, 0x04, // ESC d 4 (feed 4 lines)
    0x1d, 0x56, 0x41, 0x00, // GS V 65 0 (partial cut)
  ]);

  const out = new Uint8Array(header.length + raster.length + footer.length);
  out.set(header, 0);
  out.set(raster, header.length);
  out.set(footer, header.length + raster.length);
  return out;
}

export async function buildEscPosRasterReceipt(
  order: Order,
  restaurant: RestaurantConfig,
  options: ReceiptRenderOptions = {}
): Promise<Uint8Array> {
  const canvas = renderReceiptCanvas(order, restaurant, options);
  return canvasToEscPosRaster(canvas);
}

/**
 * Renders a 1-click Paper-Width Calibration Ruler test slip (58mm vs 80mm).
 */
export function renderCalibrationRulerCanvas(
  paperWidth: "58mm" | "80mm" = "80mm"
): HTMLCanvasElement {
  const width = paperWidth === "58mm" ? 384 : 576;
  const height = 250;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = "#000000";
  ctx.textAlign = "center";
  ctx.font = '900 22px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText("اختبار مقاس الورق — SofraOS", width / 2, 34);

  ctx.font = '700 15px "Cairo", "Segoe UI", Arial, sans-serif';
  ctx.fillText("اختر الزر المطابق لأطول خط ظهر كاملاً بدون قص:", width / 2, 66);

  // 58mm ruler line (360px inside 384px)
  ctx.strokeStyle = "#000000";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(8, 105);
  ctx.lineTo(Math.min(width - 8, 372), 105);
  ctx.stroke();
  ctx.font = '900 16px "Cairo", Arial, sans-serif';
  ctx.fillText("◄─── 58mm (الخط الأول) ───►", Math.min(width / 2, 190), 130);

  // 80mm ruler line (560px)
  if (width >= 576) {
    ctx.beginPath();
    ctx.moveTo(8, 170);
    ctx.lineTo(width - 8, 170);
    ctx.stroke();
    ctx.fillText("◄────── 80mm (الخط الثاني) ──────►", width / 2, 195);
  } else {
    ctx.font = '700 14px "Cairo", Arial, sans-serif';
    ctx.fillText("الورق مضبوط على 58mm — إذا ظهر فراغ يمينه اختر 80mm", width / 2, 185);
  }

  return canvas;
}

export function buildCalibrationRulerEscPos(
  paperWidth: "58mm" | "80mm" = "80mm"
): Uint8Array {
  return canvasToEscPosRaster(renderCalibrationRulerCanvas(paperWidth));
}

export function renderReceiptPngDataUrl(
  order: Order,
  restaurant: RestaurantConfig,
  options: ReceiptRenderOptions = {}
): string {
  const canvas = renderReceiptCanvas(order, restaurant, options);
  return canvas.toDataURL("image/png");
}

export async function sendEscPosToSerial(
  port: SerialPortLike,
  bytes: Uint8Array
): Promise<void> {
  if (!port.writable) {
    try {
      await port.open({ baudRate: 9600 });
    } catch {
      await port.open({ baudRate: 115200 });
    }
  }
  if (!port.writable) {
    throw new Error("Serial port not writable");
  }
  const writer = port.writable.getWriter();
  try {
    const chunkSize = 4096;
    for (let i = 0; i < bytes.length; i += chunkSize) {
      await writer.write(bytes.slice(i, i + chunkSize));
    }
  } finally {
    writer.releaseLock();
  }
}

export async function sendEscPosToUsb(
  device: UsbDeviceLike,
  bytes: Uint8Array
): Promise<void> {
  if (!device.opened) {
    await device.open();
  }
  if (!device.configuration) {
    await device.selectConfiguration(1);
  }
  const iface =
    device.configuration?.interfaces.find((i) =>
      i.alternates.some((a) => a.interfaceClass === 7 || a.endpoints.some((e) => e.direction === "out"))
    ) || device.configuration?.interfaces[0];
  if (!iface) throw new Error("No USB printer interface found");

  await device.claimInterface(iface.interfaceNumber);
  const outEp = iface.alternates
    .flatMap((a) => a.endpoints)
    .find((e) => e.direction === "out");
  if (!outEp) throw new Error("No USB OUT endpoint found");

  const chunkSize = 4096;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    await device.transferOut(outEp.endpointNumber, bytes.slice(i, i + chunkSize));
  }
}

export async function sendEscPosToBluetooth(
  characteristic: BluetoothCharacteristicLike,
  bytes: Uint8Array
): Promise<void> {
  const chunkSize = 100;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.slice(i, i + chunkSize);
    if (characteristic.writeValueWithoutResponse) {
      await characteristic.writeValueWithoutResponse(slice);
    } else if (characteristic.writeValue) {
      await characteristic.writeValue(slice);
    } else {
      throw new Error("Bluetooth characteristic not writable");
    }
  }
}

export function buildRawBtUri(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  const b64 = btoa(binary);
  return `rawbt:base64,${b64}`;
}

/**
 * Legacy-compatible helper now backed by Arabic RTL ESC/POS raster bitmap.
 */
export async function sendSilentEscPos(
  port: SerialPortLike,
  order: Order,
  restaurant: RestaurantConfig,
  options: ReceiptRenderOptions = {}
): Promise<boolean> {
  try {
    const bytes = await buildEscPosRasterReceipt(order, restaurant, options);
    await sendEscPosToSerial(port, bytes);
    return true;
  } catch (err) {
    sanitizePrinterError("serial", err);
    return false;
  }
}
