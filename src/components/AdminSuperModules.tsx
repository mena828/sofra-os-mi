"use client";

import React, { useState } from "react";
import {
  AffiliateRep,
  AuditLogEntry,
  BillingRequest,
  KillSwitches,
  LandingCmsConfig,
  PlatformCoupon,
  PlatformPlansMap,
  SupportTicket,
  TenantArchiveEntry,
} from "@/lib/superAdminTypes";
import { PlanTier } from "@/lib/types";
import {
  CheckCircle2,
  XCircle,
  Tag,
  Plus,
  Trash2,
  ShieldAlert,
  RotateCcw,
  Megaphone,
  MessageSquare,
  Users,
  Globe,
  Activity,
  History,
  Coins,
  Sliders,
} from "lucide-react";

interface FinanceTabProps {
  finance: {
    mrr: number;
    totalRevenueApproved: number;
    pendingBillingCount: number;
    expiringSoonCount: number;
    inGraceCount: number;
  };
  billingRequests: BillingRequest[];
  coupons: PlatformCoupon[];
  onReviewBilling: (id: string, approve: boolean, rejectReason?: string) => Promise<void>;
  onSaveCoupons: (coupons: PlatformCoupon[]) => Promise<void>;
}

export function AdminFinanceTab({
  finance,
  billingRequests,
  coupons,
  onReviewBilling,
  onSaveCoupons,
}: FinanceTabProps) {
  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [newCode, setNewCode] = useState("");
  const [newDiscount, setNewDiscount] = useState(20);
  const [newMaxUses, setNewMaxUses] = useState(50);
  const [newNote, setNewNote] = useState("");

  const addCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newCode.trim().toUpperCase();
    if (!code) return;
    const next: PlatformCoupon[] = [
      {
        code,
        discountPercent: Math.min(90, Math.max(5, newDiscount)),
        maxUses: Math.max(1, newMaxUses),
        usedCount: 0,
        active: true,
        note: newNote.trim() || undefined,
      },
      ...coupons.filter((c) => c.code !== code),
    ];
    await onSaveCoupons(next);
    setNewCode("");
    setNewNote("");
  };

  return (
    <div className="space-y-6">
      {/* Revenue KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4">
          <p className="text-[11px] font-bold text-emerald-300">الدخل الشهري المتكرر (MRR)</p>
          <p className="text-2xl font-black text-white mt-1 tabular-nums">
            {finance.mrr.toLocaleString()} ج.م
          </p>
        </div>
        <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4">
          <p className="text-[11px] font-bold text-amber-300">إجمالي التحويلات المعتمدة</p>
          <p className="text-2xl font-black text-white mt-1 tabular-nums">
            {finance.totalRevenueApproved.toLocaleString()} ج.م
          </p>
        </div>
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4">
          <p className="text-[11px] font-bold text-rose-300">طلبات بانتظار المراجعة</p>
          <p className="text-2xl font-black text-white mt-1 tabular-nums">
            {finance.pendingBillingCount}
          </p>
        </div>
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4">
          <p className="text-[11px] font-bold text-sky-300">ينتهي خلال 7 أيام / سماح</p>
          <p className="text-2xl font-black text-white mt-1 tabular-nums">
            {finance.expiringSoonCount} / {finance.inGraceCount}
          </p>
        </div>
      </div>

      {/* Billing Requests Queue */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Coins className="h-4 w-4 text-amber-400" />
            طابور مراجعة التحويلات (إنستاباي / فودافون كاش)
          </h3>
          <span className="text-[11px] text-zinc-400">
            تُحذف صورة التحويل تلقائياً من قاعدة البيانات فور الاعتماد أو الرفض (النسخة الدائمة في Gmail)
          </span>
        </div>

        {billingRequests.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">لا توجد طلبات تحويل مسجلة حالياً.</p>
        ) : (
          <div className="space-y-3">
            {billingRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-black text-white">{req.restaurantName}</span>
                    <span dir="ltr" className="text-xs font-mono text-zinc-400">
                      /{req.tenantSlug}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        req.status === "approved"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : req.status === "rejected"
                          ? "bg-rose-500/20 text-rose-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {req.status === "approved"
                        ? "معتمد ✓"
                        : req.status === "rejected"
                        ? "مرفوض"
                        : "قيد المراجعة"}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-300">
                    الباقة: <strong className="text-amber-300">{req.targetPlan}</strong> ({req.months} شهر) •
                    المبلغ: <strong className="text-emerald-400">{req.amountEgp} ج.م</strong> •
                    المرجع: <span className="font-mono text-amber-200">{req.txRef}</span>
                    {req.couponCode ? ` • كوبون: ${req.couponCode}` : ""}
                  </p>
                  {req.rejectReason && (
                    <p className="text-[11px] text-rose-300">سبب الرفض: {req.rejectReason}</p>
                  )}
                </div>

                {req.screenshotTempDataUrl && req.status === "pending" && (
                  <a
                    href={req.screenshotTempDataUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="shrink-0"
                  >
                    <img
                      src={req.screenshotTempDataUrl}
                      alt="إيصال التحويل"
                      className="h-16 w-24 rounded-xl object-cover border border-amber-400/40"
                    />
                  </a>
                )}

                {req.status === "pending" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={rejectReasons[req.id] || ""}
                      onChange={(e) =>
                        setRejectReasons((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="سبب الرفض (إن وجد)"
                      className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onReviewBilling(req.id, true)}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      اعتماد وتفعيل
                    </button>
                    <button
                      type="button"
                      onClick={() => onReviewBilling(req.id, false, rejectReasons[req.id])}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      رفض
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Platform Coupons */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <Tag className="h-4 w-4 text-amber-400" />
          كوبونات خصم المنصة (إطلاق أسوان والمندوبين)
        </h3>

        <form onSubmit={addCoupon} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
          <input
            type="text"
            dir="ltr"
            value={newCode}
            onChange={(e) => setNewCode(e.target.value)}
            placeholder="ASWAN20"
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-white uppercase"
            required
          />
          <input
            type="number"
            min={5}
            max={90}
            value={newDiscount}
            onChange={(e) => setNewDiscount(Number(e.target.value))}
            placeholder="الخصم %"
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
          />
          <input
            type="number"
            min={1}
            value={newMaxUses}
            onChange={(e) => setNewMaxUses(Number(e.target.value))}
            placeholder="الحد الأقصى"
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
          />
          <input
            type="text"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            placeholder="ملاحظة (اختياري)"
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
          />
          <button
            type="submit"
            className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
          >
            <Plus className="h-3.5 w-3.5" />
            إضافة كوبون
          </button>
        </form>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((c) => (
            <div
              key={c.code}
              className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-xs font-mono font-black text-amber-300">{c.code}</p>
                <p className="text-[11px] text-zinc-300">
                  خصم {c.discountPercent}% • استخدام: {c.usedCount}/{c.maxUses}
                </p>
                {c.note && <p className="text-[10px] text-zinc-500">{c.note}</p>}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onSaveCoupons(
                      coupons.map((x) => (x.code === c.code ? { ...x, active: !x.active } : x))
                    )
                  }
                  className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                    c.active ? "bg-emerald-500/20 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {c.active ? "مفعّل" : "موقوف"}
                </button>
                <button
                  type="button"
                  onClick={() => onSaveCoupons(coupons.filter((x) => x.code !== c.code))}
                  className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

interface PlansTabProps {
  platformPlans: PlatformPlansMap;
  killSwitches: KillSwitches;
  graceDays: number;
  onSavePlans: (plans: PlatformPlansMap, graceDays: number) => Promise<void>;
  onSaveKillSwitches: (ks: KillSwitches) => Promise<void>;
  onRunLifecycleSweep: () => Promise<void>;
}

export function AdminPlansTab({
  platformPlans,
  killSwitches,
  graceDays,
  onSavePlans,
  onSaveKillSwitches,
  onRunLifecycleSweep,
}: PlansTabProps) {
  const [plansDraft, setPlansDraft] = useState<PlatformPlansMap>(platformPlans);
  const [graceDraft, setGraceDraft] = useState<number>(graceDays);
  const [ksDraft, setKsDraft] = useState<KillSwitches>(killSwitches);

  const updateTier = (tier: PlanTier, field: string, val: number | boolean) => {
    setPlansDraft((prev) => ({
      ...prev,
      [tier]: { ...prev[tier], [field]: val },
    }));
  };

  return (
    <div className="space-y-6">
      {/* Dynamic Plans & Grace Period */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Sliders className="h-4 w-4 text-amber-400" />
            التحكم الديناميكي في الباقات والحصص الشهرية (بدون تعديل كود)
          </h3>
          <div className="flex items-center gap-2">
            <label className="text-xs text-zinc-300 font-bold">فترة السماح (أيام):</label>
            <input
              type="number"
              min={0}
              max={30}
              value={graceDraft}
              onChange={(e) => setGraceDraft(Number(e.target.value))}
              className="w-16 rounded-xl border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-xs font-black text-amber-400 text-center"
            />
            <button
              type="button"
              onClick={() => onSavePlans(plansDraft, graceDraft)}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
            >
              حفظ الباقات
            </button>
            <button
              type="button"
              onClick={onRunLifecycleSweep}
              className="rounded-xl border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
            >
              فحص انتهاء الاشتراكات (Zero-Data-Loss)
            </button>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {(["free", "growth", "business"] as PlanTier[]).map((tier) => {
            const p = plansDraft[tier];
            return (
              <div
                key={tier}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-2.5 text-xs"
              >
                <div className="font-black text-amber-300 text-sm">{p.label}</div>
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">السعر الشهري (ج.م)</span>
                    <input
                      type="number"
                      value={p.monthlyPrice}
                      onChange={(e) => updateTier(tier, "monthlyPrice", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">سقف الأصناف (-1 لا محدود)</span>
                    <input
                      type="number"
                      value={p.maxItems}
                      onChange={(e) => updateTier(tier, "maxItems", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">سقف الترابيزات (-1 لا محدود)</span>
                    <input
                      type="number"
                      value={p.maxTables}
                      onChange={(e) => updateTier(tier, "maxTables", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">حصة صور AI شهرياً</span>
                    <input
                      type="number"
                      value={p.aiImagesQuota}
                      onChange={(e) => updateTier(tier, "aiImagesQuota", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">حصة رسائل AI</span>
                    <input
                      type="number"
                      value={p.aiChatQuota}
                      onChange={(e) => updateTier(tier, "aiChatQuota", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">حصة رسائل OTP</span>
                    <input
                      type="number"
                      value={p.otpQuota}
                      onChange={(e) => updateTier(tier, "otpQuota", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                </div>
                <label className="flex items-center gap-2 pt-1 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={p.starterWatermark}
                    onChange={(e) => updateTier(tier, "starterWatermark", e.target.checked)}
                    className="accent-amber-500"
                  />
                  إظهار علامة «مدعوم من سُفرة» في هذه الباقة
                </label>
              </div>
            );
          })}
        </div>
      </div>

      {/* Emergency Kill Switches */}
      <div className="rounded-3xl border border-rose-500/25 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-rose-300 flex items-center gap-2">
            <ShieldAlert className="h-4 w-4" />
            مفاتيح الإيقاف الطارئ للميزات (Emergency Kill Switches)
          </h3>
          <button
            type="button"
            onClick={() => onSaveKillSwitches(ksDraft)}
            className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-black text-white hover:brightness-110"
          >
            تطبيق مفاتيح الطوارئ
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {(
            [
              { key: "aiImageImport", label: "تحليل صور المنيو بالـ AI" },
              { key: "aiAssistant", label: "مساعد الذكاء الاصطناعي (ميلور / سُفرة)" },
              { key: "emailOtp", label: "إرسال أكواد OTP بالإيميل" },
              { key: "newRegistrations", label: "تسجيل مطاعم جديدة" },
              { key: "onlineOrdering", label: "استقبال الطلبات الأونلاين" },
            ] as const
          ).map((item) => {
            const active = ksDraft[item.key];
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setKsDraft((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`rounded-2xl border p-3.5 text-right flex items-center justify-between transition ${
                  active
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/50 bg-rose-500/15 text-rose-200"
                }`}
              >
                <span className="text-xs font-bold">{item.label}</span>
                <span className="text-[11px] font-black">
                  {active ? "شغال ✓" : "موقوف ⛔"}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface SupportTabProps {
  tickets: SupportTicket[];
  affiliates: AffiliateRep[];
  landingCms: LandingCmsConfig;
  announcement: string;
  announcementType: "feature" | "maintenance";
  onReplyTicket: (id: string, reply: string, close?: boolean) => Promise<void>;
  onSendBroadcast: (text: string, type: "feature" | "maintenance") => Promise<void>;
  onSaveCms: (cms: LandingCmsConfig) => Promise<void>;
  onSaveAffiliates: (reps: AffiliateRep[]) => Promise<void>;
}

export function AdminSupportGrowthTab({
  tickets,
  affiliates,
  landingCms,
  announcement,
  announcementType,
  onReplyTicket,
  onSendBroadcast,
  onSaveCms,
  onSaveAffiliates,
}: SupportTabProps) {
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [broadcastMsg, setBroadcastMsg] = useState(announcement);
  const [broadcastKind, setBroadcastKind] = useState<"feature" | "maintenance">(announcementType);
  const [cmsDraft, setCmsDraft] = useState<LandingCmsConfig>(landingCms);

  const [repName, setRepName] = useState("");
  const [repCity, setRepCity] = useState("أسوان");
  const [repPhone, setRepPhone] = useState("");
  const [repCode, setRepCode] = useState("");

  const addAffiliate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repName.trim() || !repCode.trim()) return;
    const next: AffiliateRep[] = [
      {
        id: `rep-${Date.now()}`,
        name: repName.trim(),
        city: repCity.trim() || "أسوان",
        phone: repPhone.trim(),
        code: repCode.trim().toUpperCase(),
        commissionPercent: 15,
        referredSlugs: [],
        createdAt: Date.now(),
      },
      ...affiliates,
    ];
    await onSaveAffiliates(next);
    setRepName("");
    setRepPhone("");
    setRepCode("");
  };

  return (
    <div className="space-y-6">
      {/* Role-Separated Broadcast */}
      <div className="rounded-3xl border border-amber-500/25 bg-[#10131C] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <Megaphone className="h-4 w-4 text-amber-400" />
          البث العام الذكي (رسالة كاملة للمدير / تنبيه هادئ للكاشير)
        </h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setBroadcastKind("feature")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
              broadcastKind === "feature"
                ? "border-amber-400 bg-amber-500/20 text-amber-300"
                : "border-white/10 bg-white/5 text-zinc-400"
            }`}
          >
            إعلان ميزة جديدة (يظهر للمدير فقط + رسالة هادئة للكاشير بإبلاغ المدير)
          </button>
          <button
            type="button"
            onClick={() => setBroadcastKind("maintenance")}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold border ${
              broadcastKind === "maintenance"
                ? "border-rose-400 bg-rose-500/20 text-rose-300"
                : "border-white/10 bg-white/5 text-zinc-400"
            }`}
          >
            تنويه صيانة طارئ (يظهر للجميع باختصار)
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={broadcastMsg}
            onChange={(e) => setBroadcastMsg(e.target.value)}
            placeholder="اكتب رسالة البث العام..."
            className="flex-1 min-w-[240px] rounded-xl border border-white/15 bg-zinc-950 px-3.5 py-2 text-xs text-white"
          />
          <button
            type="button"
            onClick={() => onSendBroadcast(broadcastMsg, broadcastKind)}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950"
          >
            نشر البث
          </button>
          {broadcastMsg && (
            <button
              type="button"
              onClick={() => {
                setBroadcastMsg("");
                onSendBroadcast("", broadcastKind);
              }}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-zinc-300"
            >
              مسح
            </button>
          )}
        </div>
      </div>

      {/* Priority Support Tickets */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-amber-400" />
          تذاكر الدعم الفني (مرتبة تلقائياً: ULTRA أولاً ثم PRO ثم Starter)
        </h3>
        {tickets.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">لا توجد تذاكر دعم مفتوحة.</p>
        ) : (
          <div className="space-y-3">
            {tickets.map((t) => (
              <div
                key={t.id}
                className={`rounded-2xl border p-4 space-y-2 ${
                  t.plan === "business"
                    ? "border-amber-400/50 bg-amber-500/[0.06]"
                    : "border-white/10 bg-white/[0.03]"
                }`}
              >
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded px-2 py-0.5 text-[10px] font-black bg-white/10 text-amber-300">
                      {t.plan === "business" ? "ULTRA أولوية قصوى" : t.plan === "growth" ? "PRO" : "Starter"}
                    </span>
                    <span className="text-xs font-black text-white">{t.restaurantName}</span>
                    <span className="text-xs font-bold text-zinc-300">— {t.subject}</span>
                  </div>
                  <span className="text-[10px] text-zinc-400">{t.status}</span>
                </div>
                <p className="text-xs text-zinc-300">{t.message}</p>
                {t.adminReply && (
                  <p className="text-[11px] text-emerald-300 bg-emerald-500/10 rounded-lg px-2.5 py-1">
                    ردك: {t.adminReply}
                  </p>
                )}
                {t.status !== "closed" && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={replies[t.id] || ""}
                      onChange={(e) => setReplies((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="اكتب ردك للمطعم..."
                      className="flex-1 rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => onReplyTicket(t.id, replies[t.id] || "", false)}
                      className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-black text-zinc-950"
                    >
                      إرسال رد
                    </button>
                    <button
                      type="button"
                      onClick={() => onReplyTicket(t.id, replies[t.id] || "", true)}
                      className="rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-zinc-300"
                    >
                      إغلاق
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Affiliates + Landing CMS */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-emerald-400" />
            شركاء النجاح والمندوبين (أسوان والمحافظات)
          </h3>
          <form onSubmit={addAffiliate} className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={repName}
              onChange={(e) => setRepName(e.target.value)}
              placeholder="اسم المندوب"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
              required
            />
            <input
              type="text"
              dir="ltr"
              value={repCode}
              onChange={(e) => setRepCode(e.target.value)}
              placeholder="كود التتبع (ASWAN-01)"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs font-mono text-white uppercase"
              required
            />
            <input
              type="text"
              value={repCity}
              onChange={(e) => setRepCity(e.target.value)}
              placeholder="المحافظة"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
            />
            <input
              type="tel"
              value={repPhone}
              onChange={(e) => setRepPhone(e.target.value)}
              placeholder="رقم الموبايل"
              className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
            />
            <button
              type="submit"
              className="col-span-2 rounded-xl bg-emerald-500 py-2 text-xs font-black text-zinc-950"
            >
              + إضافة مندوب
            </button>
          </form>
          <div className="space-y-2 max-h-48 overflow-y-auto">
            {affiliates.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 flex items-center justify-between text-xs"
              >
                <div>
                  <span className="font-bold text-white">{rep.name}</span>{" "}
                  <span className="text-zinc-400">({rep.city})</span>
                  <div className="text-[10px] font-mono text-amber-300">
                    ?ref={rep.code} • مسجلين: {rep.referredSlugs.length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSaveAffiliates(affiliates.filter((a) => a.id !== rep.id))}
                  className="text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-sky-400" />
            إدارة محتوى الصفحة الرئيسية (Landing CMS)
          </h3>
          <label className="block space-y-1 text-xs">
            <span className="text-zinc-400">شارة البطل (Hero Badge)</span>
            <input
              type="text"
              value={cmsDraft.heroBadge}
              onChange={(e) => setCmsDraft((p) => ({ ...p, heroBadge: e.target.value }))}
              className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
            />
          </label>
          <label className="flex items-center gap-2 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={cmsDraft.demoLinksEnabled}
              onChange={(e) => setCmsDraft((p) => ({ ...p, demoLinksEnabled: e.target.checked }))}
              className="accent-amber-500"
            />
            إظهار قسم «جرّب الـ 5 شاشات لايف» في الصفحة الرئيسية
          </label>
          <button
            type="button"
            onClick={() => onSaveCms(cmsDraft)}
            className="w-full rounded-xl bg-sky-500 py-2 text-xs font-black text-zinc-950"
          >
            حفظ محتوى الرئيسية
          </button>
        </div>
      </div>
    </div>
  );
}

interface ArchiveAuditTabProps {
  archivedTenants: TenantArchiveEntry[];
  auditLogs: AuditLogEntry[];
  abuseLogs?: Array<{ id: string; timestamp: number; tenantSlug: string; type: string; details: string }>;
  onRestoreTenant: (slug: string) => Promise<void>;
  onHardDeleteTenant: (slug: string, confirmName: string) => Promise<void>;
}

export function AdminArchiveAuditTab({
  archivedTenants,
  auditLogs,
  abuseLogs = [],
  onRestoreTenant,
  onHardDeleteTenant,
}: ArchiveAuditTabProps) {
  const [confirmInputs, setConfirmInputs] = useState<Record<string, string>>({});

  return (
    <div className="space-y-6">
      {/* 30-Day Soft Delete Archive */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <RotateCcw className="h-4 w-4 text-amber-400" />
          سلة المحذوفات الآمنة (أرشيف 30 يوماً — استرجاع بضغطة زر)
        </h3>
        {archivedTenants.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">الأرشيف فارغ حالياً.</p>
        ) : (
          <div className="space-y-2.5">
            {archivedTenants.map((item) => {
              const daysLeft = Math.max(0, Math.ceil((item.expiresAt - Date.now()) / 86400000));
              return (
                <div
                  key={item.slug}
                  className="rounded-2xl border border-white/10 bg-white/[0.03] p-3.5 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-xs font-black text-white">
                      {item.nameAr}{" "}
                      <span dir="ltr" className="font-mono text-zinc-400">
                        /{item.slug}
                      </span>
                    </p>
                    <p className="text-[11px] text-amber-300">متبقي {daysLeft} يوم قبل الحذف النهائي</p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onRestoreTenant(item.slug)}
                      className="rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-black text-zinc-950"
                    >
                      استرجاع ↺
                    </button>
                    <input
                      type="text"
                      value={confirmInputs[item.slug] || ""}
                      onChange={(e) =>
                        setConfirmInputs((p) => ({ ...p, [item.slug]: e.target.value }))
                      }
                      placeholder={`اكتب "${item.nameAr}" للحذف`}
                      className="rounded-xl border border-rose-500/30 bg-zinc-950 px-2.5 py-1.5 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => onHardDeleteTenant(item.slug, confirmInputs[item.slug] || "")}
                      className="rounded-xl border border-rose-500/40 bg-rose-500/20 px-3 py-1.5 text-xs font-bold text-rose-300"
                    >
                      حذف نهائي
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* GPS / Rate-Limit Abuse Logs */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-rose-400" />
          سجل مكافحة الإساءة (رفض GPS / Rate-Limit)
        </h3>
        {abuseLogs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">لا توجد محاولات مرفوضة مسجلة حالياً.</p>
        ) : (
          <div className="space-y-1.5 max-h-56 overflow-y-auto">
            {abuseLogs.map((ab) => (
              <div
                key={ab.id}
                className="rounded-xl border border-rose-500/20 bg-rose-500/[0.04] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span dir="ltr" className="font-mono text-amber-300 text-[10px] ml-2">/{ab.tenantSlug}</span>
                  <span className="text-zinc-200">{ab.details}</span>
                </div>
                <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">
                  {new Date(ab.timestamp).toLocaleString("ar-EG")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-3">
        <h3 className="text-sm font-black text-white flex items-center gap-2">
          <History className="h-4 w-4 text-sky-400" />
          سجل التدقيق (Audit Log)
        </h3>
        {auditLogs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-4 text-center">لا توجد عمليات مسجلة بعد.</p>
        ) : (
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="rounded-xl border border-white/5 bg-white/[0.02] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <span className="font-mono text-amber-300 text-[10px] ml-2">[{log.action}]</span>
                  <span className="text-zinc-200">{log.details}</span>
                </div>
                <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">
                  {new Date(log.timestamp).toLocaleString("ar-EG")}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
