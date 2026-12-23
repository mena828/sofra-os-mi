import { Order, RestaurantConfig } from "./types";

/**
 * Generates raw ESC/POS thermal printer bytes (80mm / 58mm)
 * for direct silent printing via WebSerial / USB / Bluetooth without browser dialogs.
 */
export function buildEscPosReceipt(order: Order, restaurant: RestaurantConfig): Uint8Array {
  const ESC = 0x1b;
  const GS = 0x1d;
  const chunks: number[] = [];

  const pushBytes = (bytes: number[]) => chunks.push(...bytes);
  const pushText = (text: string) => {
    const encoded = new TextEncoder().encode(text + "\n");
    encoded.forEach((b) => chunks.push(b));
  };

  // Initialize printer
  pushBytes([ESC, 0x40]);
  // Center align
  pushBytes([ESC, 0x61, 0x01]);
  // Double height/width for Order #
  pushBytes([GS, 0x21, 0x11]);
  pushText(`ORDER #${order.orderNumber}`);
  pushBytes([GS, 0x21, 0x00]);

  pushText(restaurant.nameEn || "SofraOS Restaurant");
  pushText(
    order.type === "dine-in"
      ? `DINE-IN - TABLE ${order.tableNumber}`
      : `DELIVERY - ${order.customerPhone || ""}`
  );
  pushText("--------------------------------");

  // Left align items
  pushBytes([ESC, 0x61, 0x00]);
  order.items.forEach((item) => {
    pushText(`${item.quantity}x ${item.nameEn} - ${(item.unitPrice * item.quantity).toFixed(0)} EGP`);
    if (item.notes) {
      pushText(`   NOTE: ${item.notes}`);
    }
  });

  pushText("--------------------------------");
  pushBytes([ESC, 0x61, 0x02]);
  pushText(`TOTAL: ${order.total.toFixed(0)} EGP`);
  pushBytes([ESC, 0x61, 0x01]);
  pushText("Thank you!");
  // Feed & Cut
  pushBytes([ESC, 0x64, 0x04]);
  pushBytes([GS, 0x56, 0x41, 0x00]);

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
      await port.open({ baudRate: 9600 });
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
