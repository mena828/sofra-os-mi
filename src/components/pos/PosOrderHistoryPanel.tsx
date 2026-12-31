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
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#121621] p-4">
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
            className="w-full rounded-xl border border-white/15 bg-zinc-950 pr-9 pl-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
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
            className={`shrink-0 min-h-[42px] rounded-xl px-4 py-2 text-xs font-black transition ${
              filter === tab.id
                ? "bg-amber-500 text-zinc-950 shadow"
                : "border border-white/10 bg-[#121621] text-zinc-300 hover:bg-white/10"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {visibleOrders.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-[#121621]/60 p-8 text-center text-xs text-zinc-400">
          لا توجد فواتير مطابقة للبحث الحالي.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visibleOrders.map((o) => (
            <div
              key={o.id}
              className={`rounded-2xl border p-4 space-y-2.5 ${
                o.status === "rejected"
                  ? "border-rose-500/35 bg-rose-950/15"
                  : "border-white/10 bg-[#121621]"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-black text-white">#{o.orderNumber}</span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      o.status === "rejected"
                        ? "bg-rose-500/20 text-rose-300"
                        : o.status === "completed"
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-amber-500/20 text-amber-300"
                    }`}
                  >
                    {o.status === "rejected"
                      ? "ملغي / مرفوض"
                      : o.status === "completed"
                      ? "مكتمل"
                      : o.status === "ready"
                      ? "جاهز"
                      : "قيد التنفيذ"}
                  </span>
                  {(o.reprintCount || 0) > 0 && (
                    <span className="rounded-full bg-amber-500/15 border border-amber-400/30 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                      أُعيدت {o.reprintCount}×
                    </span>
                  )}
                </div>
                <span className="font-mono text-sm font-black text-amber-400 tabular-nums">
                  {o.total.toFixed(0)} ج.م
                </span>
              </div>

              <p className="text-xs text-zinc-300 leading-relaxed">
                {o.items.map((it) => `${it.quantity}× ${it.nameAr}`).join(" • ")}
              </p>

              {o.status === "rejected" && o.rejectionReason && (
                <p className="text-[11px] font-bold text-rose-300 bg-rose-500/10 rounded-lg px-2.5 py-1.5">
                  سبب الإلغاء: {o.rejectionReason}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-[11px] text-zinc-400 font-mono">
                  {new Date(o.createdAt).toLocaleString("ar-EG", {
                    hour: "2-digit",
                    minute: "2-digit",
                    day: "2-digit",
                    month: "2-digit",
                  })}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onPreviewDuplicate(o)}
                    className="min-h-[38px] flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>معاينة</span>
                  </button>
                  <button
                    type="button"
                    disabled={isDemoMode}
                    onClick={() => onReprint(o)}
                    className="min-h-[38px] flex items-center gap-1.5 rounded-xl bg-amber-500/20 border border-amber-400/45 px-3 py-1.5 text-xs font-black text-amber-300 hover:bg-amber-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span>إعادة طباعة البون</span>
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
