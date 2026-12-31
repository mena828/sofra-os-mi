"use client";

import React, { useMemo, useState } from "react";
import { MenuCategory, MenuItem } from "@/lib/types";
import { Plus, Zap, Ban } from "lucide-react";

interface Props {
  categories: MenuCategory[];
  menuItems: MenuItem[];
  shiftIsOpen: boolean;
  onQuickAddModal: () => void;
  onFastTapItem: (item: MenuItem) => void;
}

export function PosCashierGrid({
  categories,
  menuItems,
  shiftIsOpen,
  onQuickAddModal,
  onFastTapItem,
}: Props) {
  const [selectedCatId, setSelectedCatId] = useState<string>("all");

  const visibleItems = useMemo(() => {
    const list =
      selectedCatId === "all"
        ? menuItems
        : menuItems.filter((m) => m.categoryId === selectedCatId);
    return list;
  }, [menuItems, selectedCatId]);

  return (
    <div className="rounded-2xl border border-white/10 bg-[#11141B] p-3 sm:p-4 pb-20 sm:pb-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-black text-white">شبكة الكاشير السريعة</h2>
          <p className="text-[11px] text-zinc-400">اضغط على أي صنف لفتح الطلب السريع أو إضافته فوراً</p>
        </div>
        <button
          type="button"
          disabled={!shiftIsOpen}
          onClick={onQuickAddModal}
          className="min-h-[44px] flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-black text-zinc-950 shadow-sm hover:bg-amber-400 transition disabled:opacity-40"
        >
          <Zap className="h-4 w-4" />
          <span>طلب سريع (F2)</span>
        </button>
      </div>

      {/* High-contrast Category Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedCatId("all")}
          className={`shrink-0 min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-black transition ${
            selectedCatId === "all"
              ? "bg-amber-500 text-zinc-950 shadow-sm"
              : "border border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-amber-400/40 hover:text-white"
          }`}
        >
          الكل ({menuItems.length})
        </button>
        {categories.map((cat) => {
          const count = menuItems.filter((m) => m.categoryId === cat.id).length;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCatId(cat.id)}
              className={`shrink-0 min-h-[40px] rounded-xl px-3.5 py-2 text-xs font-black transition ${
                selectedCatId === cat.id
                  ? "bg-amber-500 text-zinc-950 shadow-sm"
                  : "border border-white/10 bg-[#0B0D12] text-zinc-300 hover:border-amber-400/40 hover:text-white"
              }`}
            >
              {cat.nameAr} ({count})
            </button>
          );
        })}
      </div>

      {/* Big Touch-Friendly Item Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5 max-h-[320px] overflow-y-auto pr-0.5">
        {visibleItems.map((item) => {
          const outOfStock = item.available === false;
          return (
            <button
              key={item.id}
              type="button"
              disabled={!shiftIsOpen || outOfStock}
              onClick={() => onFastTapItem(item)}
              className={`min-h-[76px] rounded-2xl border p-3 text-right flex flex-col justify-between gap-1.5 transition active:scale-[0.98] ${
                outOfStock
                  ? "border-rose-500/30 bg-rose-950/15 opacity-60 cursor-not-allowed"
                  : "border-white/10 bg-[#0B0D12] hover:border-amber-400/50 hover:bg-white/[0.04]"
              }`}
            >
              <div className="flex items-start justify-between gap-1.5">
                <span className="text-xs font-extrabold text-white line-clamp-2 leading-snug">
                  {item.nameAr}
                </span>
                {outOfStock ? (
                  <Ban className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                ) : (
                  <Plus className="h-4 w-4 text-amber-400 shrink-0" />
                )}
              </div>
              <div className="flex items-center justify-between gap-1">
                <span className="font-mono text-xs font-black text-emerald-300 tabular-nums">
                  {item.price.toFixed(0)} ج.م
                </span>
                {outOfStock && (
                  <span className="text-[10px] font-bold text-rose-300">نفد</span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
