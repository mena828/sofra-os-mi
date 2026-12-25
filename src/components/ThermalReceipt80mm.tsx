"use client";

import React from "react";
import { Order, RestaurantConfig } from "@/lib/types";

interface Props {
  order: Order | null;
  restaurant: RestaurantConfig;
  isDuplicate?: boolean;
}

export function ThermalReceipt80mm({ order, restaurant, isDuplicate = false }: Props) {
  if (!order) return null;

  const rc = restaurant.receiptConfig || {
    paperWidth: "80mm",
    headerNote: restaurant.nameAr,
    footerNote: `شكراً لزيارتكم — ${restaurant.nameAr}`,
    printKitchenCopy: true,
    showPricesOnCustomerCopy: true,
    showLogoOnReceipt: true,
    showQrOnReceipt: false,
    fontSize: "md",
  };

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

  return (
    <div
      className="print-only-80mm"
      dir="rtl"
      style={{ width: widthStyle, margin: "0 auto", fontSize: baseFontSize }}
    >
      {/* COPY 1: CUSTOMER / CASHIER RECEIPT */}
      <div className={rc.printKitchenCopy ? "print-page-break" : ""}>
        {isDuplicate && (
          <div
            style={{
              background: "#000",
              color: "#fff",
              textAlign: "center",
              fontWeight: 900,
              fontSize: "13px",
              padding: "3px 6px",
              marginBottom: "6px",
            }}
          >
            *** نسخة مكررة — DUPLICATE ***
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
                filter: "grayscale(100%) contrast(140%)",
              }}
            />
          )}
          <div style={{ fontSize: "16px", fontWeight: 900 }}>{restaurant.nameAr}</div>
          <div style={{ fontSize: "10px" }}>{rc.headerNote}</div>
          <div style={{ fontSize: "20px", fontWeight: 900, marginTop: "4px" }}>
            أوردر #{order.orderNumber}
          </div>
          <div style={{ fontSize: "12px", fontWeight: 700 }}>
            {order.type === "dine-in"
              ? `صالة — ترابيزة ${order.tableNumber}`
              : `دليفري — ${order.deliveryZone || ""}`}
          </div>
          <div style={{ fontSize: "10px" }}>{dateStr}</div>
        </div>

        {order.type === "delivery" && (
          <div style={{ borderBottom: "1px dashed #000", padding: "5px 0", fontSize: "11px" }}>
            <div>العميل: {order.customerName}</div>
            <div>موبايل: {order.customerPhone}</div>
            <div>العنوان: {order.deliveryAddress}</div>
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
                  <td style={{ textAlign: "center", fontWeight: 700 }}>{item.quantity}</td>
                  {rc.showPricesOnCustomerCopy && (
                    <td style={{ textAlign: "left", fontWeight: 700 }}>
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
              <span>{order.subtotal.toFixed(0)} ج.م</span>
            </div>
            {order.discountAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>خصم ({order.promoCode}):</span>
                <span>-{order.discountAmount.toFixed(0)} ج.م</span>
              </div>
            )}
            {order.vatAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>ضريبة ({restaurant.vatRate}%):</span>
                <span>{order.vatAmount.toFixed(0)} ج.م</span>
              </div>
            )}
            {order.serviceAmount > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>خدمة ({restaurant.serviceRate}%):</span>
                <span>{order.serviceAmount.toFixed(0)} ج.م</span>
              </div>
            )}
            {order.deliveryFee > 0 && (
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>التوصيل:</span>
                <span>{order.deliveryFee.toFixed(0)} ج.م</span>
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
              <span>الإجمالي:</span>
              <span>{order.total.toFixed(0)} ج.م</span>
            </div>
          </div>
        )}

        <div style={{ textAlign: "center", marginTop: "6px", fontSize: "10px" }}>
          الدفع:{" "}
          {order.paymentMethod === "cash"
            ? "كاش"
            : order.paymentMethod === "card"
            ? "فيزا"
            : "إنستاباي"}
          <br />
          {rc.footerNote}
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
          {isDuplicate && (
            <div
              style={{
                background: "#000",
                color: "#fff",
                textAlign: "center",
                fontWeight: 900,
                fontSize: "12px",
                padding: "3px 6px",
                marginBottom: "4px",
              }}
            >
              *** نسخة مكررة — المطبخ ***
            </div>
          )}
          <div style={{ textAlign: "center", borderBottom: "2px solid #000", paddingBottom: "6px" }}>
            <div style={{ fontSize: "12px", fontWeight: 700 }}>*** بون المطبخ (KITCHEN) ***</div>
            <div style={{ fontSize: "28px", fontWeight: 900, lineHeight: 1.1 }}>
              #{order.orderNumber}
            </div>
            <div style={{ fontSize: "14px", fontWeight: 900, marginTop: "2px" }}>
              {order.type === "dine-in" ? `صالة — ترابيزة ${order.tableNumber}` : "دليفري"}
            </div>
            <div style={{ fontSize: "11px" }}>{dateStr}</div>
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
                  {item.quantity} × {item.nameAr}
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
