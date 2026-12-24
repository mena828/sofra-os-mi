import { Order, RestaurantConfig } from "./types";

/**
 * Generates raw ESC/POS thermal printer bytes (80mm / 58mm)
 * with TWO separate cut copies:
 * 1) Customer Receipt (with totals & discounts)
 * 2) Kitchen Preparation Ticket (large text, notes, no prices)
 */
export function buildEscPosReceipt(order: Order, restaurant: RestaurantConfig): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const chunks: number[] = [];

  const is58mm = restaurant.receiptConfig?.paperWidth === "58mm";
  const lineWidth = is58mm ? 32 : 42;
  const divider = "-".repeat(lineWidth);

  const pushBytes = (bytes: number[]) => chunks.push(...bytes);
  const pushText = (text: string) => {
    const encoded = new TextEncoder().encode(text + "\n");
    encoded.forEach((b) => chunks.push(b));
  };

  // ===== COPY 1: CUSTOMER RECEIPT =====
  pushBytes([ESC, 0x40]); // Initialize printer
  pushBytes([ESC, 0x61, 0x01]); // Center align
  pushBytes([GS, 0x21, 0x11]); // Double height/width
  pushText(`ORDER #${order.orderNumber}`);
  pushBytes([GS, 0x21, 0x00]); // Normal size

  pushText(restaurant.nameEn || "SofraOS Restaurant");
  pushText(
    order.type === "dine-in"
      ? `DINE-IN - TABLE ${order.tableNumber || "-"}`
      : `DELIVERY - ${order.customerPhone || ""}`
  );
  pushText(divider);

  // Left align items
  pushBytes([ESC, 0x61, 0x00]);
  order.items.forEach((item) => {
    const lineTotal = (
      (item.unitPrice + item.selectedAddons.reduce((a, b) => a + b.price, 0)) *
      item.quantity
    ).toFixed(0);
    const label = `${item.quantity}x ${item.nameEn}`;
    const maxLabel = lineWidth - lineTotal.length - 6;
    const trimmed = label.length > maxLabel ? label.slice(0, Math.max(8, maxLabel - 1)) + "." : label;
    pushText(`${trimmed}  ${lineTotal} EGP`);
    if (item.notes) {
      pushText(`  * ${item.notes}`);
    }
  });

  pushText(divider);
  pushBytes([ESC, 0x61, 0x02]); // Right align totals
  if (order.discountAmount > 0) {
    pushText(`DISCOUNT: -${order.discountAmount.toFixed(0)} EGP`);
  }
  if (order.deliveryFee > 0) {
    pushText(`DELIVERY: ${order.deliveryFee.toFixed(0)} EGP`);
  }
  pushBytes([GS, 0x21, 0x01]); // Bold/tall total
  pushText(`TOTAL: ${order.total.toFixed(0)} EGP`);
  pushBytes([GS, 0x21, 0x00]);

  pushBytes([ESC, 0x61, 0x01]);
  pushText("CUSTOMER COPY - Thank you!");
  pushBytes([ESC, 0x64, 0x04]); // Feed
  pushBytes([GS, 0x56, 0x41, 0x00]); // Partial cut

  // ===== COPY 2: KITCHEN PREPARATION TICKET (printed right below on the same single printer) =====
  if (restaurant.receiptConfig?.printKitchenCopy !== false) {
    pushBytes([ESC, 0x40]);
    pushBytes([ESC, 0x61, 0x01]);
    pushText(divider);
    pushBytes([GS, 0x21, 0x11]);
    pushText(`KITCHEN #${order.orderNumber}`);
    pushBytes([GS, 0x21, 0x00]);
    pushText(
      order.type === "dine-in"
        ? `TABLE ${order.tableNumber || "-"}`
        : `DELIVERY ORDER`
    );
    pushText(divider);

    pushBytes([ESC, 0x61, 0x00]);
    order.items.forEach((item) => {
      pushBytes([GS, 0x21, 0x01]); // Tall text for kitchen readability
      pushText(`${item.quantity}x ${item.nameEn}`);
      pushBytes([GS, 0x21, 0x00]);
      if (item.selectedAddons.length > 0) {
        pushText(`  + ${item.selectedAddons.map((a) => a.nameAr).join(", ")}`);
      }
      if (item.notes) {
        pushText(`  NOTE: ${item.notes}`);
      }
    });

    pushText(divider);
    pushBytes([ESC, 0x61, 0x01]);
    pushText("KITCHEN COPY");
    pushBytes([ESC, 0x64, 0x04]);
    pushBytes([GS, 0x56, 0x41, 0x00]);
  }

  return new Uint8Array(chunks);
}

export interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  writable?: WritableStream<Uint8Array>;
}

export async function sendSilentEscPos(
  port: SerialPortLike,
  order: Order,
  restaurant: RestaurantConfig
): Promise<boolean> {
  try {
    if (!port.writable) {
      try {
        await port.open({ baudRate: 9600 });
      } catch {
        await port.open({ baudRate: 115200 });
      }
    }
    if (!port.writable) return false;
    const writer = port.writable.getWriter();
    await writer.write(buildEscPosReceipt(order, restaurant));
    writer.releaseLock();
    return true;
  } catch {
    return false;
  }
}
