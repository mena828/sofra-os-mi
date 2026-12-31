"use client";

import React from "react";
import { Order, RestaurantConfig } from "@/lib/types";

interface Props {
  order: Order | null;
  restaurant: RestaurantConfig;
  isDuplicate?: boolean;
  copyNumber?: number;
  cashierName?: string;
  kitchenDeltaOnly?: boolean;
}

function getCleanHeaderNote(headerNote: string | undefined, restaurantName: string): string {
  const raw = (headerNote || "").trim();
  const name = (restaurantName || "").trim();
  if (!raw || !name) return raw;
  if (raw === name) return "";
  if (raw.startsWith(name)) {
    return raw.slice(name.length).replace(/^[\s|\-—:]+/, "").trim();
  }
  return raw;
}

export function ThermalReceipt80mm({
  order,
  restaurant,
  isDuplicate = false,
  copyNumber,
  cashierName,
  kitchenDeltaOnly = false,
}: Props) {
  if (!order) return null;

  const rc = restaurant.receiptConfig || {
    paperWidth: "80mm",
    headerNote: "",
    footerNote: `شكراً لزيارتكم — ${restaurant.nameAr}`,
    printKitchenCopy: true,
    showPricesOnCustomerCopy: true,
    showLogoOnReceipt: true,
    showQrOnReceipt: false,
    fontSize: "md",
  };

  const pageWidthCss =
    rc.paperWidth === "58mm"
      ? "58mm"
      : rc.paperWidth === "76mm"
      ? "76mm"
      : rc.paperWidth === "a4"
      ? "210mm"
      : "80mm";

  const widthStyle =
    rc.paperWidth === "58mm"
      ? "54mm"
      : rc.paperWidth === "76mm"
      ? "72mm"
      : rc.paperWidth === "a4"
      ? "180mm"
      : "76mm";
  const baseFontSize = rc.fontSize === "lg" ? "13px" : rc.fontSize === "sm" ? "10px" : "11px";

  const dateStr = new Date(order.createdAt).toLocaleString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit",
  });

  const alreadyPrinted = Boolean(order.printedAt || (order.printCount || 0) >= 1);
  const showReprintStamp =
    alreadyPrinted || isDuplicate || (typeof copyNumber === "number" && copyNumber >= 2);
  const effectiveCopyNo = showReprintStamp
    ? Math.max(
        2,
        typeof copyNumber === "number" && copyNumber >= 2
          ? copyNumber
          : (order.printCount || order.reprintCount || 1) + 1
      )
    : 1;
  const reprintTimeStr = new Date().toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const cleanHeaderNote = getCleanHeaderNote(rc.headerNote, restaurant.nameAr);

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

  const isDeltaOnly =
    kitchenDeltaOnly && Array.isArray(order.deltaItems) && order.deltaItems.length > 0;

  if (isDeltaOnly && order.deltaItems) {
    return (
      <div
        className="print-only-80mm"
        dir="rtl"
        style={{ width: widthStyle, margin: "0 auto", fontSize: baseFontSize, background: "#fff", color: "#000" }}
      >
        <style>{`@media print { @page { size: ${pageWidthCss} auto; margin: 0; } }`}</style>
        <div
          style={{
            background: "#000",
            color: "#fff",
            textAlign: "center",
            fontWeight: 900,
            fontSize: "14px",
            padding: "6px",
            marginBottom: "6px",
          }}
        >
          ➕ إضافة جديدة — طاولة #{order.tableNumber || "-"}
        </div>
        <div style={{ textAlign: "center", borderBottom: "2px solid #000", paddingBottom: "6px" }}>
          <div
            dir="ltr"
            style={{ fontSize: "26px", fontWeight: 900, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}
          >
            #{order.orderNumber}
          </div>
          {order.roundNumber && (
            <div style={{ fontSize: "12px", fontWeight: 800 }}>دفعة إضافة رقم {order.roundNumber}</div>
          )}
          <div dir="ltr" style={{ fontSize: "11px", fontVariantNumeric: "tabular-nums" }}>
            {dateStr}
          </div>
        </div>
        <div style={{ marginTop: "8px" }}>
          {order.deltaItems.map((item, idx) => (
            <div
              key={idx}
              style={{
                borderBottom: "1px dashed #000",
                paddingBottom: "6px",
                marginBottom: "6px",
              }}
            >
              <div style={{ fontSize: "16px", fontWeight: 900 }}>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>{item.quantity}</span> × {item.nameAr}
              </div>
              {item.selectedAddons.length > 0 && (
                <div style={{ fontSize: "12px", fontWeight: 700, paddingRight: "10px" }}>
                  + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                </div>
              )}
              {item.notes && (
                <div
                  style={{
                    marginTop: "3px",
                    background: "#000",
                    color: "#fff",
                    padding: "3px 6px",
                    fontSize: "12px",
                    fontWeight: 900,
                  }}
                >
                  ملاحظة: {item.notes}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className="print-only-80mm"
      dir="rtl"
      style={{ width: widthStyle, margin: "0 auto", fontSize: baseFontSize, background: "#fff", color: "#000" }}
    >
      <style>{`@media print { @page { size: ${pageWidthCss} auto; margin: 0; } }`}</style>

      {/* COPY 1: CUSTOMER / CASHIER RECEIPT */}
      <div className={rc.printKitchenCopy ? "print-page-break" : ""}>
        {showReprintStamp && (
          <div
            style={{
              background: "#000",
              color: "#fff",
              textAlign: "center",
              fontWeight: 900,
              fontSize: "12px",
              padding: "4px 6px",
              marginBottom: "6px",
            }}
          >
            <div>*** إعادة طباعة — نسخة #{effectiveCopyNo} ***</div>
            <div style={{ fontSize: "10px", fontWeight: 700, marginTop: "2px" }}>
              <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>{reprintTimeStr}</span>
              {cashierName ? ` • الكاشير: ${cashierName}` : ""}
            </div>
          </div>
        )}

        {statusBannerText && (
          <div
            style={{
              border: "2px solid #000",
              background: "#fff",
              color: "#000",
              textAlign: "center",
              fontWeight: 900,
              fontSize: "12px",
              padding: "4px 6px",
              marginBottom: "6px",
            }}
          >
            {statusBannerText}
          </div>
        )}

        <div style={{ textAlign: "center", borderBottom: "1px dashed #000", paddingBottom: "6px" }}>
          {rc.showLogoOnReceipt !== false && restaurant.logoUrl && (
            <img
              src={restaurant.logoUrl}
              alt={restaurant.nameAr}
              style={{
                width: "44px",
                height: "44px",
                objectFit: "contain",
                margin: "0 auto 4px",
                background: "#ffffff",
                padding: "2px",
                borderRadius: "4px",
                filter: "grayscale(1) contrast(1.4)",
              }}
            />
          )}
          <div style={{ fontSize: "16px", fontWeight: 900 }}>{restaurant.nameAr}</div>
          {cleanHeaderNote && (
            <div style={{ fontSize: "10px", whiteSpace: "pre-line" }}>{cleanHeaderNote}</div>
          )}
          <div style={{ fontSize: "20px", fontWeight: 900, marginTop: "4px" }}>
            أوردر{" "}
            <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums", display: "inline-block" }}>
              #{order.orderNumber}
            </span>
          </div>
          <div style={{ fontSize: "12px", fontWeight: 700 }}>
            {order.type === "dine-in"
              ? `صالة — ترابيزة ${order.tableNumber}${
                  order.isMergedBill && order.mergedFromTables?.length
                    ? ` (مدمجة: ${order.mergedFromTables.join(" + ")})`
                    : ""
                }`
              : order.type === "takeaway"
              ? "تيك أواي (استلام)"
              : `دليفري — ${order.deliveryZone || ""}`}
          </div>
          {order.roomName && order.roomElapsedMinutes ? (
            <div style={{ fontSize: "11px", fontWeight: 800 }}>
              {order.roomName} — {order.roomElapsedMinutes} دقيقة
            </div>
          ) : null}
          <div dir="ltr" style={{ fontSize: "10px", fontVariantNumeric: "tabular-nums" }}>
            {dateStr}
          </div>
        </div>

        {order.type === "dine-in" && order.tableSessionPin && (
          <div
            style={{
              margin: "5px 0",
              border: "1px dashed #000",
              padding: "4px 6px",
              textAlign: "center",
              fontSize: "11px",
              fontWeight: 900,
            }}
          >
            رمز جلسة الترابيزة (لإضافة طلبات):{" "}
            <span dir="ltr" style={{ fontFamily: "monospace", letterSpacing: "2px", fontSize: "13px" }}>
              {order.tableSessionPin}
            </span>
          </div>
        )}

        {order.type === "delivery" && (
          <div style={{ borderBottom: "1px dashed #000", padding: "5px 0", fontSize: "11px" }}>
            <div>العميل: {order.customerName}</div>
            <div>
              موبايل:{" "}
              <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                {order.customerPhone}
              </span>
            </div>
            <div>العنوان: {order.deliveryAddress}</div>
            {(order.deliveryFloor || order.deliveryApartment || order.deliveryLandmark) && (
              <div>
                {order.deliveryFloor ? `الدور: ${order.deliveryFloor}` : ""}
                {order.deliveryFloor && order.deliveryApartment ? " • " : ""}
                {order.deliveryApartment ? `الشقة: ${order.deliveryApartment}` : ""}
                {(order.deliveryFloor || order.deliveryApartment) && order.deliveryLandmark ? " • " : ""}
                {order.deliveryLandmark ? `علامة: ${order.deliveryLandmark}` : ""}
              </div>
            )}
            {order.deliveryMapUrl && (
              <div style={{ fontSize: "9px", wordBreak: "break-all", marginTop: "2px" }}>
                الموقع: <span dir="ltr">{order.deliveryMapUrl}</span>
              </div>
            )}
          </div>
        )}

        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: "6px", fontSize: "11px" }}>
          <thead>
            <tr style={{ borderBottom: "1px solid #000" }}>
              <th style={{ textAlign: "right", paddingBottom: "3px" }}>الصنف</th>
              <th style={{ textAlign: "center", paddingBottom: "3px" }}>كمية</th>
              {rc.showPricesOnCustomerCopy && (
                <th style={{ textAlign: "left", paddingBottom: "3px" }}>السعر</th>
              )}
            </tr>
          </thead>
          <tbody>
            {order.items.map((item, idx) => {
              const unitTotal =
                item.unitPrice + item.selectedAddons.reduce((a, b) => a + b.price, 0);
              return (
                <tr key={idx} style={{ borderBottom: "1px dotted #ccc" }}>
                  <td style={{ padding: "4px 0" }}>
                    <div style={{ fontWeight: 700 }}>{item.nameAr}</div>
                    {item.selectedAddons.length > 0 && (
                      <div style={{ fontSize: "10px" }}>
                        + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                      </div>
                    )}
                    {item.notes && <div style={{ fontSize: "10px" }}>* {item.notes}</div>}
                  </td>
                  <td
                    dir="ltr"
                    style={{ textAlign: "center", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
                  >
                    {item.quantity}
                  </td>
                  {rc.showPricesOnCustomerCopy && (
                    <td
                      dir="ltr"
                      style={{ textAlign: "left", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}
                    >
                      {(unitTotal * item.quantity).toFixed(0)}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>

        {rc.showPricesOnCustomerCopy && (
          <div style={{ borderTop: "1px dashed #000", marginTop: "6px", paddingTop: "5px", fontSize: "11px" }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <span>المجموع الفرعي:</span>
              <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                {order.subtotal.toFixed(0)} ج.م
              </span>
            </div>
            {order.discountAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>خصم ({order.promoCode}):</span>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                  -{order.discountAmount.toFixed(0)} ج.م
                </span>
              </div>
            )}
            {order.vatAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>ضريبة ({restaurant.vatRate}%):</span>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {order.vatAmount.toFixed(0)} ج.م
                </span>
              </div>
            )}
            {order.serviceAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>خدمة ({restaurant.serviceRate}%):</span>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {order.serviceAmount.toFixed(0)} ج.م
                </span>
              </div>
            )}
            {order.deliveryFee > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>التوصيل:</span>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                  {order.deliveryFee.toFixed(0)} ج.م
                </span>
              </div>
            )}
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "15px",
                fontWeight: 900,
                borderTop: "1px solid #000",
                marginTop: "4px",
                paddingTop: "4px",
              }}
            >
              <span>{isHospitality ? "الإجمالي (ضيافة):" : "الإجمالي:"}</span>
              <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>
                {isHospitality ? "0" : order.total.toFixed(0)} ج.م
              </span>
            </div>
          </div>
        )}

        <div style={{ textAlign: "center", marginTop: "6px", fontSize: "10px" }}>
          {isHospitality ? (
            <strong>ضيافة — 0 ج.م على حساب المطعم</strong>
          ) : isRejected ? (
            <strong>ملغي / مرفوض</strong>
          ) : isPending ? (
            <strong>بانتظار القبول — غير مدفوع</strong>
          ) : (
            <>
              {order.splitPayments && order.splitPayments.length > 0 ? (
                <div style={{ borderTop: "1px dashed #000", paddingTop: "4px", marginBottom: "4px", textAlign: "right" }}>
                  <div style={{ fontWeight: 900, marginBottom: "2px", textAlign: "center" }}>تقسيم الدفع:</div>
                  {order.splitPayments.map((sp, i) => (
                    <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: "10px" }}>
                      <span>
                        {sp.method === "cash" ? "كاش" : sp.method === "card" ? "فيزا" : "إنستاباي"}
                        {sp.label ? ` (${sp.label})` : ""}
                      </span>
                      <span dir="ltr" style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums" }}>
                        {sp.amount.toFixed(0)} ج.م
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <>
                  الدفع:{" "}
                  {order.paymentMethod === "cash"
                    ? "كاش"
                    : order.paymentMethod === "card"
                    ? "فيزا"
                    : "إنستاباي"}
                </>
              )}
              {order.splitGuests && order.splitGuests > 1 && (
                <div style={{ fontWeight: 800, marginTop: "2px" }}>
                  تقسيم بالتساوي: {order.splitGuests} أفراد ({Math.ceil(order.total / order.splitGuests)} ج.م / فرد)
                </div>
              )}
            </>
          )}
          <br />
          {rc.footerNote}
          <div style={{ marginTop: "3px", fontSize: "9px", fontWeight: 600 }}>
            إيصال تشغيلي غير ضريبي
          </div>
          {restaurant.plan === "free" && (
            <div style={{ marginTop: "4px", fontSize: "9px", fontWeight: 700 }}>
              مدعوم من سُفرة | SofraOS
            </div>
          )}
        </div>
      </div>

      {/* COPY 2: KITCHEN TICKET (NO PRICES — LARGE ORDER # & BOLD NOTES) */}
      {rc.printKitchenCopy && (
        <div>
          {showReprintStamp && (
            <div
              style={{
                background: "#000",
                color: "#fff",
                textAlign: "center",
                fontWeight: 900,
                fontSize: "12px",
                padding: "4px 6px",
                marginBottom: "4px",
              }}
            >
              <div>*** إعادة طباعة — نسخة #{effectiveCopyNo} (المطبخ) ***</div>
              <div style={{ fontSize: "10px", fontWeight: 700 }}>
                <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>{reprintTimeStr}</span>
                {cashierName ? ` • ${cashierName}` : ""}
              </div>
            </div>
          )}
          {statusBannerText && (
            <div
              style={{
                border: "2px solid #000",
                textAlign: "center",
                fontWeight: 900,
                fontSize: "11px",
                padding: "3px 5px",
                marginBottom: "4px",
              }}
            >
              {statusBannerText}
            </div>
          )}
          <div style={{ textAlign: "center", borderBottom: "2px solid #000", paddingBottom: "6px" }}>
            <div style={{ fontSize: "12px", fontWeight: 700 }}>*** بون المطبخ (KITCHEN) ***</div>
            <div
              dir="ltr"
              style={{ fontSize: "28px", fontWeight: 900, lineHeight: 1.1, fontVariantNumeric: "tabular-nums" }}
            >
              #{order.orderNumber}
            </div>
            <div style={{ fontSize: "14px", fontWeight: 900, marginTop: "2px" }}>
              {order.type === "dine-in"
                ? `صالة — ترابيزة ${order.tableNumber}`
                : order.type === "takeaway"
                ? "تيك أواي"
                : "دليفري"}
            </div>
            <div dir="ltr" style={{ fontSize: "11px", fontVariantNumeric: "tabular-nums" }}>
              {dateStr}
            </div>
          </div>

          <div style={{ marginTop: "8px" }}>
            {order.items.map((item, idx) => (
              <div
                key={idx}
                style={{
                  borderBottom: "1px dashed #000",
                  paddingBottom: "6px",
                  marginBottom: "6px",
                }}
              >
                <div style={{ fontSize: "15px", fontWeight: 900 }}>
                  <span dir="ltr" style={{ fontVariantNumeric: "tabular-nums" }}>{item.quantity}</span> × {item.nameAr}
                </div>
                {item.selectedAddons.length > 0 && (
                  <div style={{ fontSize: "12px", fontWeight: 700, paddingRight: "10px" }}>
                    + {item.selectedAddons.map((a) => a.nameAr).join("، ")}
                  </div>
                )}
                {item.notes && (
                  <div
                    style={{
                      marginTop: "3px",
                      background: "#000",
                      color: "#fff",
                      padding: "3px 6px",
                      fontSize: "12px",
                      fontWeight: 900,
                    }}
                  >
                    ملاحظة: {item.notes}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
