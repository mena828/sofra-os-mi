"use client";

import React, { useState } from "react";
import { Order } from "@/lib/types";
import { History, Printer, Eye, Search } from "lucide-react";

interface Props {
  orders: Order[];
  isDemoMode: boolean;
  onPreviewDuplicate: (order: Order) => void;
  onReprint: (order: Order) => void;
}

export function PosOrderHistoryPanel({
  orders,
  isDemoMode,
  onPreviewDuplicate,
  onReprint,
}: Props) {
  const [filter, setFilter] = useState<"all" | "completed" | "rejected" | "active">("all");
  const [search, setSearch] = useState("");

  const activeCount = orders.filter(
    (o) => o.status !== "completed" && o.status !== "rejected"
  ).length;
  const completedCount = orders.filter((o) => o.status === "completed").length;
  const rejectedCount = orders.filter((o) => o.status === "rejected").length;

  const visibleOrders = orders.filter((o) => {
    if (filter === "completed" && o.status !== "completed") return false;
    if (filter === "rejected" && o.status !== "rejected") return false;
    if (filter === "active" && (o.status === "completed" || o.status === "rejected")) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      String(o.orderNumber).includes(q) ||
      (o.customerName || "").toLowerCase().includes(q) ||
      (o.customerPhone || "").includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#11141B] p-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-400">
            <History className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-white">سجل الفواتير وإعادة الطباعة</h2>
            <p className="text-xs text-zinc-400">
              أي إعادة طباعة تطبع بختم «*** إعادة طباعة — نسخة #X ***» وتُسجّل في سجل التدقيق.
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-64">
          <Search className="h-4 w-4 text-zinc-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="بحث برقم الفاتورة أو العميل..."
            className="w-full rounded-xl border border-white/10 bg-[#0B0D12] pr-9 pl-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {[
          { id: "all", label: `الكل (${orders.length})` },
          { id: "completed", label: `مكتملة (${completedCount})` },
          { id: "rejected", label: `ملغاة / مرفوضة (${rejectedCount})` },
          { id: "active", label: `نشطة (${activeCount})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id as typeof filter)}
            className={`shrink-0 min-h-[40px] rounded-xl px-4 py-2 text-xs font-black transition ${
              filter === tab.id
                ? "bg-amber-500 text-zinc-950 shadow-sm"
                : "border border-white/10 bg-[#11141B] text-zinc-300 hover:bg-white/5"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 bg-[#11141B]/60 p-8 text-center text-xs text-zinc-400">
          لا توجد فواتير مطابقة للبحث الحالي.
        </div>
      ) : (
        <div className="rounded-2xl border border-white/10 bg-[#11141B] overflow-hidden">
          {/* Desktop / Tablet Scannable Enterprise Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-white/10 bg-[#0B0D12] text-[11px] font-black text-zinc-400">
                  <th className="py-3 px-3.5 whitespace-nowrap">رقم الفاتورة</th>
                  <th className="py-3 px-3 whitespace-nowrap">الوقت</th>
                  <th className="py-3 px-3 whitespace-nowrap">النوع</th>
                  <th className="py-3 px-3">الأصناف</th>
                  <th className="py-3 px-3 whitespace-nowrap">الإجمالي</th>
                  <th className="py-3 px-3 whitespace-nowrap">الحالة</th>
                  <th className="py-3 px-3.5 text-left whitespace-nowrap">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {visibleOrders.map((o) => {
                  const typeLabel =
                    o.type === "dine-in"
                      ? `صالة • ط${o.tableNumber || "-"}`
                      : o.type === "delivery"
                      ? "دليفري"
                      : "تيك أواي";
                  const timeStr = new Date(o.createdAt).toLocaleString("ar-EG", {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "2-digit",
                    month: "2-digit",
                  });
                  return (
                    <tr
                      key={o.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => onPreviewDuplicate(o)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onPreviewDuplicate(o);
                        }
                      }}
                      title="اضغط لعرض تفاصيل الفاتورة والمعاينة"
                      className={`cursor-pointer transition hover:bg-white/[0.06] active:bg-white/[0.08] focus:outline-none focus:bg-white/[0.06] ${
                        o.status === "rejected" ? "bg-rose-950/10 hover:bg-rose-950/20" : ""
                      }`}
                    >
                      <td className="py-3 px-3.5 font-mono font-black text-white whitespace-nowrap">
                        #{o.orderNumber}
                        {(o.reprintCount || 0) > 0 && (
                          <span className="mr-1.5 rounded bg-amber-500/15 border border-amber-400/30 px-1.5 py-0.5 text-[9px] font-bold text-amber-300">
                            {o.reprintCount}×
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {timeStr}
                      </td>
                      <td className="py-3 px-3 font-bold text-zinc-200 whitespace-nowrap">
                        {typeLabel}
                      </td>
                      <td className="py-3 px-2.5 text-zinc-300 max-w-[200px] lg:max-w-[240px]">
                        <p className="truncate">
                          {o.items.map((it) => `${it.quantity}× ${it.nameAr}`).join(" • ")}
                        </p>
                        {o.status === "rejected" && o.rejectionReason && (
                          <p className="text-[10px] font-bold text-rose-300 truncate mt-0.5">
                            سبب الإلغاء: {o.rejectionReason}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono font-black text-amber-400 tabular-nums whitespace-nowrap">
                        {o.total.toFixed(0)} ج.م
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                            o.status === "rejected"
                              ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                              : o.status === "completed"
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                              : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          }`}
                        >
                          {o.status === "rejected"
                            ? "ملغي"
                            : o.status === "completed"
                            ? "مكتمل"
                            : o.status === "ready"
                            ? "جاهز"
                            : "قيد التنفيذ"}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div
                          className="flex items-center justify-end gap-1.5"
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onPreviewDuplicate(o);
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/10 transition"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            <span>معاينة</span>
                          </button>
                          <button
                            type="button"
                            disabled={
                              isDemoMode &&
                              Boolean(o.printedAt || (o.printCount || 0) >= 1)
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              onReprint(o);
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 text-[11px] font-black text-amber-300 hover:bg-amber-500/25 disabled:opacity-40 disabled:cursor-not-allowed transition"
                          >
                            <Printer className="h-3.5 w-3.5" />
                            <span>
                              {o.printedAt || (o.printCount || 0) >= 1
                                ? `إعادة طباعة #${Math.max(2, (o.printCount || 1) + 1)}`
                                : "طباعة البون الآن"}
                            </span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Compact List (< md) */}
          <div className="md:hidden divide-y divide-white/[0.08]">
            {visibleOrders.map((o) => {
              const typeLabel =
                o.type === "dine-in"
                  ? `صالة • ط${o.tableNumber || "-"}`
                  : o.type === "delivery"
                  ? "دليفري"
                  : "تيك أواي";
              return (
                <div
                  key={o.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => onPreviewDuplicate(o)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onPreviewDuplicate(o);
                    }
                  }}
                  className="p-3 space-y-2 cursor-pointer transition hover:bg-white/[0.05] active:bg-white/[0.08] focus:outline-none focus:bg-white/[0.05]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-black text-white">#{o.orderNumber}</span>
                      <span className="text-[11px] text-zinc-400">{typeLabel}</span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          o.status === "rejected"
                            ? "bg-rose-500/15 text-rose-300"
                            : o.status === "completed"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {o.status === "rejected"
                          ? "ملغي"
                          : o.status === "completed"
                          ? "مكتمل"
                          : o.status === "ready"
                          ? "جاهز"
                          : "قيد التنفيذ"}
                      </span>
                    </div>
                    <span className="font-mono text-xs font-black text-amber-400 tabular-nums">
                      {o.total.toFixed(0)} ج.م
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-300 truncate">
                    {o.items.map((it) => `${it.quantity}× ${it.nameAr}`).join(" • ")}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10px] text-zinc-500 font-mono">
                      {new Date(o.createdAt).toLocaleString("ar-EG", {
                        hour: "2-digit",
                        minute: "2-digit",
                        day: "2-digit",
                        month: "2-digit",
                      })}
                    </span>
                    <div
                      className="flex items-center gap-1.5"
                      onClick={(e) => e.stopPropagation()}
                      onKeyDown={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onPreviewDuplicate(o);
                        }}
                        className="min-h-[34px] flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-zinc-200 hover:bg-white/10 transition"
                      >
                        <Eye className="h-3 w-3" />
                        <span>معاينة</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          isDemoMode &&
                          Boolean(o.printedAt || (o.printCount || 0) >= 1)
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onReprint(o);
                        }}
                        className="min-h-[34px] flex items-center gap-1 rounded-lg bg-amber-500/15 border border-amber-400/40 px-2.5 py-1 text-[11px] font-black text-amber-300 disabled:opacity-40 hover:bg-amber-500/25 transition"
                      >
                        <Printer className="h-3 w-3" />
                        <span>
                          {o.printedAt || (o.printCount || 0) >= 1
                            ? `إعادة #${Math.max(2, (o.printCount || 1) + 1)}`
                            : "طباعة البون الآن"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
