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
import { formatPlanDisplayName, PlanTier } from "@/lib/types";
import { DEFAULT_PLATFORM_PLANS } from "@/lib/superAdminTypes";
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

function ConfirmDeleteModal({
  open,
  title,
  targetName,
  description,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  targetName: string;
  description?: string;
  onCancel: () => void;
  onConfirm: () => void | Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-3xl border border-rose-500/35 bg-[#10131C] p-6 space-y-4 shadow-2xl">
        <h4 className="text-base font-black text-white">{title}</h4>
        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-3.5 space-y-1">
          <p className="text-[11px] text-rose-200 font-bold">العنصر المحدد للحذف:</p>
          <p className="text-sm font-black text-white break-words">{targetName}</p>
        </div>
        {description && <p className="text-xs text-zinc-400">{description}</p>}
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-zinc-300 hover:bg-white/5 disabled:opacity-50"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
            className="rounded-xl bg-rose-500 px-4 py-2 text-xs font-black text-white hover:brightness-110 disabled:opacity-50"
          >
            {busy ? "جارٍ الحذف..." : "تأكيد الحذف نهائياً"}
          </button>
        </div>
      </div>
    </div>
  );
}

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
  const [historySort, setHistorySort] = useState<"newest" | "oldest">("newest");
  const [confirmDecision, setConfirmDecision] = useState<{
    req: BillingRequest;
    approve: boolean;
    rejectReason?: string;
  } | null>(null);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [newDiscountType, setNewDiscountType] = useState<"percent" | "fixed">("percent");
  const [newDiscount, setNewDiscount] = useState(20);
  const [newDiscountAmount, setNewDiscountAmount] = useState(100);
  const [newMaxUses, setNewMaxUses] = useState(50);
  const [newExpiresAt, setNewExpiresAt] = useState("");
  const [newEligiblePlans, setNewEligiblePlans] = useState<PlanTier[]>([]);
  const [newNote, setNewNote] = useState("");
  const [deleteCouponTarget, setDeleteCouponTarget] = useState<PlatformCoupon | null>(null);

  const pendingRequests = billingRequests
    .filter((r) => r.status === "pending")
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  const decidedRequests = billingRequests
    .filter((r) => r.status !== "pending")
    .sort((a, b) => {
      const ta = a.reviewedAt || a.createdAt || 0;
      const tb = b.reviewedAt || b.createdAt || 0;
      return historySort === "newest" ? tb - ta : ta - tb;
    });

  const handleConfirmDecision = async () => {
    if (!confirmDecision || submittingDecision) return;
    setSubmittingDecision(true);
    try {
      await onReviewBilling(
        confirmDecision.req.id,
        confirmDecision.approve,
        confirmDecision.rejectReason
      );
      setConfirmDecision(null);
    } finally {
      setSubmittingDecision(false);
    }
  };

  const addCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newCode.trim().toUpperCase();
    if (!code) return;
    const expiresTs = newExpiresAt ? new Date(`${newExpiresAt}T23:59:59`).getTime() : null;
    const next: PlatformCoupon[] = [
      {
        code,
        discountType: newDiscountType,
        discountPercent: newDiscountType === "percent" ? Math.min(90, Math.max(5, newDiscount)) : 0,
        discountAmountEgp: newDiscountType === "fixed" ? Math.max(10, newDiscountAmount) : undefined,
        maxUses: Math.max(1, newMaxUses),
        usedCount: 0,
        expiresAt: expiresTs && !Number.isNaN(expiresTs) ? expiresTs : null,
        eligiblePlans: newEligiblePlans.length > 0 ? newEligiblePlans : undefined,
        active: true,
        note: newNote.trim() || undefined,
      },
      ...coupons.filter((c) => c.code !== code),
    ];
    await onSaveCoupons(next);
    setNewCode("");
    setNewNote("");
    setNewExpiresAt("");
    setNewEligiblePlans([]);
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

      {/* Pending Billing Requests Queue */}
      <div className="rounded-3xl border border-amber-400/25 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Coins className="h-4 w-4 text-amber-400" />
            طلبات معلّقة
            <span className="rounded-full bg-amber-500/20 border border-amber-400/40 px-2.5 py-0.5 text-xs font-black text-amber-300 tabular-nums">
              {pendingRequests.length}
            </span>
          </h3>
          <span className="text-[11px] text-zinc-400">
            تُحذف صورة التحويل تلقائياً من Cloudinary وقاعدة البيانات فور الاعتماد أو الرفض
          </span>
        </div>

        {pendingRequests.length === 0 ? (
          <p className="text-xs text-zinc-500 py-5 text-center">لا توجد طلبات معلّقة بانتظار المراجعة حالياً.</p>
        ) : (
          <div className="space-y-3">
            {pendingRequests.map((req) => {
              const previewUrl = req.screenshotUrl || req.screenshotTempDataUrl;
              return (
                <div
                  key={req.id}
                  className="rounded-2xl border border-amber-400/20 bg-white/[0.03] p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-black text-white">{req.restaurantName}</span>
                      <span dir="ltr" className="text-xs font-mono text-zinc-400">
                        /{req.tenantSlug}
                      </span>
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-black bg-amber-500/20 text-amber-300">
                        قيد المراجعة
                      </span>
                      {req.isLegacy && (
                        <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-zinc-700/60 text-zinc-300">
                          سجل قديم
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-300">
                      الباقة: <strong className="text-amber-300">{formatPlanDisplayName(req.targetPlan)}</strong> ({req.months || 1} شهر) •
                      المبلغ: <strong className="text-emerald-400">{req.amountEgp} ج.م</strong> •
                      المرجع: <span className="font-mono text-amber-200">{req.txRef}</span>
                      {req.couponCode ? ` • كوبون: ${req.couponCode}` : ""}
                    </p>
                  </div>

                  {previewUrl && (
                    <a
                      href={previewUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="shrink-0"
                    >
                      <img
                        src={previewUrl}
                        alt="إيصال التحويل"
                        className="h-16 w-24 rounded-xl object-cover border border-amber-400/40"
                      />
                    </a>
                  )}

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
                      onClick={() => setConfirmDecision({ req, approve: true })}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      اعتماد وتفعيل
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDecision({
                          req,
                          approve: false,
                          rejectReason: rejectReasons[req.id]?.trim() || undefined,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300 hover:bg-rose-500/25"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      رفض
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Decisions History */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <History className="h-4 w-4 text-sky-400" />
            سجل القرارات
            <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-bold text-zinc-300 tabular-nums">
              {decidedRequests.length}
            </span>
          </h3>
          <button
            type="button"
            onClick={() => setHistorySort((prev) => (prev === "newest" ? "oldest" : "newest"))}
            className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-[11px] font-bold text-zinc-300 hover:border-white/25"
          >
            الترتيب: {historySort === "newest" ? "الأحدث أولاً ↓" : "الأقدم أولاً ↑"}
          </button>
        </div>

        {decidedRequests.length === 0 ? (
          <p className="text-xs text-zinc-500 py-5 text-center">لا توجد قرارات سابقة مسجلة حتى الآن.</p>
        ) : (
          <div className="space-y-2.5">
            {decidedRequests.map((req) => (
              <div
                key={req.id}
                className="rounded-2xl border border-white/10 bg-white/[0.02] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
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
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {req.status === "approved" ? "معتمد ✓" : "مرفوض"}
                    </span>
                    {req.isLegacy && (
                      <span className="rounded-full px-2 py-0.5 text-[10px] font-bold bg-zinc-700/60 text-zinc-300">
                        سجل قديم
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-300">
                    الباقة: <strong className="text-amber-300">{formatPlanDisplayName(req.targetPlan)}</strong> ({req.months || 1} شهر) •
                    المبلغ: <strong className="text-emerald-400">{req.amountEgp} ج.م</strong> •
                    المرجع: <span className="font-mono text-amber-200">{req.txRef}</span>
                    {req.couponCode ? ` • كوبون: ${req.couponCode}` : ""}
                  </p>
                  {req.rejectReason && (
                    <p className="text-[11px] text-rose-300">سبب الرفض: {req.rejectReason}</p>
                  )}
                  <p className="text-[11px] text-zinc-500">
                    تم حذف صورة الإثبات بعد البت في الطلب
                    {req.reviewedAt ? ` • ${new Date(req.reviewedAt).toLocaleString("ar-EG")}` : ""}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Non-overlapping Confirmation Modal */}
      {confirmDecision && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-[#10131C] p-6 space-y-4 shadow-2xl">
            <h4 className="text-base font-black text-white">
              {confirmDecision.approve ? "تأكيد اعتماد طلب الترقية" : "تأكيد رفض طلب الترقية"}
            </h4>
            <div className="rounded-2xl border border-white/10 bg-zinc-950/80 p-4 space-y-2 text-xs text-zinc-300">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-400">المطعم:</span>
                <strong className="text-white">
                  {confirmDecision.req.restaurantName} (/{confirmDecision.req.tenantSlug})
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-400">الباقة المطلوبة:</span>
                <strong className="text-amber-300">
                  {formatPlanDisplayName(confirmDecision.req.targetPlan, true)} ({confirmDecision.req.months || 1} شهر)
                </strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-400">المبلغ:</span>
                <strong className="text-emerald-400">{confirmDecision.req.amountEgp} ج.م</strong>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-400">رقم العملية (tx_ref):</span>
                <strong dir="ltr" className="font-mono text-amber-200">{confirmDecision.req.txRef}</strong>
              </div>
              {!confirmDecision.approve && confirmDecision.rejectReason && (
                <div className="flex justify-between gap-2">
                  <span className="text-zinc-400">سبب الرفض:</span>
                  <strong className="text-rose-300">{confirmDecision.rejectReason}</strong>
                </div>
              )}
            </div>
            <p className="text-[11px] text-zinc-400">
              سيتم حذف صورة إثبات التحويل نهائياً بعد تنفيذ القرار.
            </p>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submittingDecision}
                onClick={() => setConfirmDecision(null)}
                className="rounded-xl border border-white/15 px-4 py-2 text-xs font-bold text-zinc-300 hover:bg-white/5 disabled:opacity-50"
              >
                إلغاء
              </button>
              <button
                type="button"
                disabled={submittingDecision}
                onClick={handleConfirmDecision}
                className={`rounded-xl px-4 py-2 text-xs font-black disabled:opacity-50 ${
                  confirmDecision.approve
                    ? "bg-emerald-500 text-zinc-950 hover:brightness-110"
                    : "bg-rose-500 text-white hover:brightness-110"
                }`}
              >
                {submittingDecision
                  ? "جارٍ التنفيذ..."
                  : confirmDecision.approve
                  ? "تأكيد الاعتماد والتفعيل"
                  : "تأكيد الرفض"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Platform Coupons */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-black text-white flex items-center gap-2">
            <Tag className="h-4 w-4 text-amber-400" />
            كوبونات خصم المنصة (إطلاق أسوان والمندوبين)
          </h3>
          <span className="text-[11px] text-zinc-400">
            يُخصم الاستخدام فقط عند اعتماد طلب الترقية (لا يُحرق الكوبون عند الرفض)
          </span>
        </div>

        <form onSubmit={addCoupon} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <label className="space-y-1">
              <span className="text-[10px] text-zinc-400 block">كود الخصم *</span>
              <input
                type="text"
                dir="ltr"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="ASWAN20"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs font-mono text-white uppercase"
                required
              />
              <span className="text-[10px] text-zinc-500 block">حروف إنجليزية وأرقام بدون مسافات</span>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-zinc-400 block">نوع الخصم</span>
              <select
                value={newDiscountType}
                onChange={(e) => setNewDiscountType(e.target.value as "percent" | "fixed")}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              >
                <option value="percent">نسبة مئوية (%)</option>
                <option value="fixed">مبلغ ثابت (ج.م)</option>
              </select>
              <span className="text-[10px] text-zinc-500 block">اختر نسبة % أو خصم ثابت بالجنيه</span>
            </label>
            {newDiscountType === "percent" ? (
              <label className="space-y-1">
                <span className="text-[10px] text-zinc-400 block">نسبة الخصم %</span>
                <input
                  type="number"
                  min={5}
                  max={90}
                  value={newDiscount}
                  onChange={(e) => setNewDiscount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <span className="text-[10px] text-zinc-500 block">من 5% إلى 90% من قيمة الاشتراك</span>
              </label>
            ) : (
              <label className="space-y-1">
                <span className="text-[10px] text-zinc-400 block">مبلغ الخصم (ج.م)</span>
                <input
                  type="number"
                  min={10}
                  value={newDiscountAmount}
                  onChange={(e) => setNewDiscountAmount(Number(e.target.value))}
                  className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
                />
                <span className="text-[10px] text-zinc-500 block">يُطرح مباشرة من إجمالي الفاتورة</span>
              </label>
            )}
            <label className="space-y-1">
              <span className="text-[10px] text-zinc-400 block">الحد الأقصى للاستخدام</span>
              <input
                type="number"
                min={1}
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(Number(e.target.value))}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">إجمالي مرات الاعتماد المسموحة</span>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-zinc-400 block">تاريخ الانتهاء (اختياري)</span>
              <input
                type="date"
                dir="ltr"
                value={newExpiresAt}
                onChange={(e) => setNewExpiresAt(e.target.value)}
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">اتركه فارغاً لكوبون مفتوح المدة</span>
            </label>
            <label className="space-y-1">
              <span className="text-[10px] text-zinc-400 block">ملاحظة (اختياري)</span>
              <input
                type="text"
                value={newNote}
                onChange={(e) => setNewNote(e.target.value)}
                placeholder="حملة أسوان..."
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">وصف داخلي يظهر للإدارة فقط</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-300">
              <span className="text-zinc-400 font-bold">الباقات المؤهلة (بدون تحديد = الكل):</span>
              {(["growth", "business"] as PlanTier[]).map((tier) => {
                const checked = newEligiblePlans.includes(tier);
                return (
                  <label key={tier} className="inline-flex items-center gap-1.5 cursor-pointer rounded-lg border border-white/10 bg-zinc-950 px-2.5 py-1">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setNewEligiblePlans((prev) =>
                          checked ? prev.filter((p) => p !== tier) : [...prev, tier]
                        )
                      }
                      className="accent-amber-500"
                    />
                    <span>{formatPlanDisplayName(tier)}</span>
                  </label>
                );
              })}
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110"
            >
              <Plus className="h-3.5 w-3.5" />
              إضافة كوبون
            </button>
          </div>
        </form>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {coupons.map((c) => {
            const discountText =
              c.discountType === "fixed" && (c.discountAmountEgp || 0) > 0
                ? `خصم ${c.discountAmountEgp} ج.م`
                : `خصم ${c.discountPercent}%`;
            return (
              <div
                key={c.code}
                className="rounded-xl border border-white/10 bg-white/[0.03] p-3 flex items-center justify-between gap-2"
              >
                <div className="space-y-0.5">
                  <p className="text-xs font-mono font-black text-amber-300">{c.code}</p>
                  <p className="text-[11px] text-zinc-300">
                    {discountText} • استخدام: {c.usedCount}/{c.maxUses}
                  </p>
                  {c.eligiblePlans && c.eligiblePlans.length > 0 && (
                    <p className="text-[10px] text-sky-300">
                      مخصص لـ: {c.eligiblePlans.map((p) => formatPlanDisplayName(p)).join(" + ")}
                    </p>
                  )}
                  {c.expiresAt && (
                    <p className="text-[10px] text-zinc-400">
                      ينتهي: {new Date(c.expiresAt).toLocaleDateString("ar-EG")}
                    </p>
                  )}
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
                    onClick={() => setDeleteCouponTarget(c)}
                    className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                    aria-label={`حذف الكوبون ${c.code}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <ConfirmDeleteModal
        open={Boolean(deleteCouponTarget)}
        title="تأكيد حذف كوبون الخصم"
        targetName={deleteCouponTarget?.code || ""}
        description="سيتم إزالة الكوبون نهائياً ولن يتمكن أي مطعم من استخدامه مستقبلاً."
        onCancel={() => setDeleteCouponTarget(null)}
        onConfirm={async () => {
          if (!deleteCouponTarget) return;
          await onSaveCoupons(coupons.filter((x) => x.code !== deleteCouponTarget.code));
          setDeleteCouponTarget(null);
        }}
      />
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
  const [plansDraft, setPlansDraft] = useState<PlatformPlansMap>(() => ({
    free: {
      ...DEFAULT_PLATFORM_PLANS.free,
      ...(platformPlans.free || {}),
      features: platformPlans.free?.features?.length
        ? platformPlans.free.features
        : DEFAULT_PLATFORM_PLANS.free.features || [],
    },
    growth: {
      ...DEFAULT_PLATFORM_PLANS.growth,
      ...(platformPlans.growth || {}),
      features: platformPlans.growth?.features?.length
        ? platformPlans.growth.features
        : DEFAULT_PLATFORM_PLANS.growth.features || [],
    },
    business: {
      ...DEFAULT_PLATFORM_PLANS.business,
      ...(platformPlans.business || {}),
      features: platformPlans.business?.features?.length
        ? platformPlans.business.features
        : DEFAULT_PLATFORM_PLANS.business.features || [],
    },
  }));
  const [graceDraft, setGraceDraft] = useState<number>(graceDays);
  const [ksDraft, setKsDraft] = useState<KillSwitches>(killSwitches);
  const [newFeatureText, setNewFeatureText] = useState<Record<PlanTier, string>>({
    free: "",
    growth: "",
    business: "",
  });
  const [deleteFeatureTarget, setDeleteFeatureTarget] = useState<{
    tier: PlanTier;
    index: number;
    text: string;
    planLabel: string;
  } | null>(null);

  const updateTier = (tier: PlanTier, field: string, val: number | boolean | string) => {
    setPlansDraft((prev) => ({
      ...prev,
      [tier]: { ...prev[tier], [field]: val },
    }));
  };

  const addPlanFeature = (tier: PlanTier) => {
    const txt = (newFeatureText[tier] || "").trim();
    if (!txt) return;
    setPlansDraft((prev) => ({
      ...prev,
      [tier]: {
        ...prev[tier],
        features: [...(prev[tier].features || []), txt],
      },
    }));
    setNewFeatureText((prev) => ({ ...prev, [tier]: "" }));
  };

  const updatePlanFeature = (tier: PlanTier, idx: number, val: string) => {
    setPlansDraft((prev) => {
      const nextFeatures = [...(prev[tier].features || [])];
      nextFeatures[idx] = val;
      return {
        ...prev,
        [tier]: { ...prev[tier], features: nextFeatures },
      };
    });
  };

  return (
    <div className="space-y-6">
      {/* Dynamic Plans & Grace Period */}
      <div className="rounded-3xl border border-white/10 bg-[#10131C] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-amber-400" />
              التحكم الديناميكي في الباقات والمميزات (مصدر الحقيقة الموحد)
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              أي تعديل هنا ينعكس فوراً على صفحة التسعير الرئيسية ولوحة ترقية المطعم
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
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
              حفظ الباقات والمميزات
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
            const features = p.features || [];
            return (
              <div
                key={tier}
                className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 space-y-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    value={p.label}
                    onChange={(e) => updateTier(tier, "label", e.target.value)}
                    className="font-black text-amber-300 text-sm bg-zinc-950 border border-white/10 rounded-lg px-2.5 py-1 w-full"
                  />
                </div>
                <label className="block space-y-1">
                  <span className="text-[10px] text-zinc-400">الوصف المختصر للباقة</span>
                  <input
                    type="text"
                    value={p.subtitle || ""}
                    onChange={(e) => updateTier(tier, "subtitle", e.target.value)}
                    className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white text-[11px]"
                  />
                </label>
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
                    <span className="text-[10px] text-zinc-400">الشهري بالسنوي (ج.م)</span>
                    <input
                      type="number"
                      value={p.yearlyPerMonth}
                      onChange={(e) => updateTier(tier, "yearlyPerMonth", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">الإجمالي السنوي (ج.م)</span>
                    <input
                      type="number"
                      value={p.yearlyTotal}
                      onChange={(e) => updateTier(tier, "yearlyTotal", Number(e.target.value))}
                      className="w-full rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10px] text-zinc-400">عدد الفروع</span>
                    <input
                      type="number"
                      value={p.maxBranches}
                      onChange={(e) => updateTier(tier, "maxBranches", Number(e.target.value))}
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
                    <span className="text-[10px] text-zinc-400">حصة رسائل AI / OTP</span>
                    <div className="flex gap-1">
                      <input
                        type="number"
                        value={p.aiChatQuota}
                        onChange={(e) => updateTier(tier, "aiChatQuota", Number(e.target.value))}
                        className="w-1/2 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                        title="رسائل AI"
                      />
                      <input
                        type="number"
                        value={p.otpQuota}
                        onChange={(e) => updateTier(tier, "otpQuota", Number(e.target.value))}
                        className="w-1/2 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-white"
                        title="رسائل OTP"
                      />
                    </div>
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

                {/* Plan Features CRUD */}
                <div className="pt-2 border-t border-white/10 space-y-2">
                  <span className="text-[10px] font-bold text-zinc-400 block">
                    مميزات الباقة ({features.length}) — اضغط «حفظ الباقات والمميزات» لاعتمادها:
                  </span>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto pr-0.5">
                    {features.map((feat, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={feat}
                          onChange={(e) => updatePlanFeature(tier, idx, e.target.value)}
                          className="flex-1 rounded-lg border border-white/10 bg-zinc-950 px-2 py-1 text-[11px] text-zinc-200"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteFeatureTarget({
                              tier,
                              index: idx,
                              text: feat,
                              planLabel: p.label,
                            })
                          }
                          className="rounded-lg p-1 text-rose-400 hover:bg-rose-500/15 shrink-0"
                          aria-label="حذف الميزة"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={newFeatureText[tier] || ""}
                      onChange={(e) =>
                        setNewFeatureText((prev) => ({ ...prev, [tier]: e.target.value }))
                      }
                      placeholder="أضف ميزة جديدة للباقة..."
                      className="flex-1 rounded-lg border border-white/15 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-white"
                    />
                    <button
                      type="button"
                      onClick={() => addPlanFeature(tier)}
                      className="rounded-lg bg-emerald-500/20 border border-emerald-400/35 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/30"
                    >
                      + إضافة
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Emergency Kill Switches */}
      <div className="rounded-3xl border border-rose-500/25 bg-[#10131C] p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-sm font-black text-rose-300 flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" />
              مفاتيح الإيقاف الطارئ للميزات (Emergency Kill Switches)
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              إيقاف فوري لأي خدمة وقت الطوارئ — تصفح منيو الديمو (nile-grill) يظل متاحاً دائماً بدون تعطيل
            </p>
          </div>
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
              {
                key: "aiImageImport",
                label: "تحليل صور المنيو بالـ AI",
                hint: "إيقافه يمنع استهلاك رصيد Gemini Vision مؤقتاً",
                inverted: false,
              },
              {
                key: "aiAssistant",
                label: "مساعد الذكاء الاصطناعي (ميلور / سُفرة)",
                hint: "إيقاف الدردشة الذكية ومقترحات العروض",
                inverted: false,
              },
              {
                key: "emailOtp",
                label: "إرسال أكواد OTP بالإيميل",
                hint: "حماية حصة الإرسال عند الضغط العالي",
                inverted: false,
              },
              {
                key: "newRegistrations",
                label: "تسجيل مطاعم جديدة",
                hint: "يوقف إنشاء حسابات جديدة مع بقاء الحالية نشطة",
                inverted: false,
              },
              {
                key: "onlineOrdering",
                label: "استقبال الطلبات الأونلاين",
                hint: "تصفح المنيو (بما فيه الديمو) يبقى متاحاً للزوار",
                inverted: false,
              },
              {
                key: "billingPaused",
                label: "إيقاف طلبات الترقية والدفع",
                hint: "يمنع إرسال طلبات تحويل جديدة من /dashboard مؤقتاً",
                inverted: true,
              },
              {
                key: "maintenanceMode",
                label: "وضع الصيانة العامة",
                hint: "يعرض تنبيه صيانة دون حظر تصفح منيو nile-grill",
                inverted: true,
              },
            ] as const
          ).map((item) => {
            const rawVal = Boolean(ksDraft[item.key]);
            const isHealthy = item.inverted ? !rawVal : rawVal;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setKsDraft((prev) => ({ ...prev, [item.key]: !prev[item.key] }))}
                className={`rounded-2xl border p-3.5 text-right space-y-1 transition ${
                  isHealthy
                    ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-200"
                    : "border-rose-500/50 bg-rose-500/15 text-rose-200"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold">{item.label}</span>
                  <span className="text-[11px] font-black shrink-0">
                    {item.inverted
                      ? rawVal
                        ? "مفعّل ⛔"
                        : "طبيعي ✓"
                      : rawVal
                        ? "شغال ✓"
                        : "موقوف ⛔"}
                  </span>
                </div>
                <p className="text-[10px] text-zinc-400">{item.hint}</p>
              </button>
            );
          })}
        </div>
      </div>

      <ConfirmDeleteModal
        open={Boolean(deleteFeatureTarget)}
        title="تأكيد حذف ميزة الباقة"
        targetName={deleteFeatureTarget ? `${deleteFeatureTarget.planLabel}: ${deleteFeatureTarget.text}` : ""}
        description="سيتم إزالة الميزة من مسودة الباقة (اضغط «حفظ الباقات والمميزات» لاعتماد التعديل)."
        onCancel={() => setDeleteFeatureTarget(null)}
        onConfirm={() => {
          if (!deleteFeatureTarget) return;
          setPlansDraft((prev) => ({
            ...prev,
            [deleteFeatureTarget.tier]: {
              ...prev[deleteFeatureTarget.tier],
              features: (prev[deleteFeatureTarget.tier].features || []).filter(
                (_, i) => i !== deleteFeatureTarget.index
              ),
            },
          }));
          setDeleteFeatureTarget(null);
        }}
      />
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
  const [repCommission, setRepCommission] = useState(15);
  const [deleteAffiliateTarget, setDeleteAffiliateTarget] = useState<AffiliateRep | null>(null);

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
        commissionPercent: Math.min(50, Math.max(1, Number(repCommission) || 15)),
        referredSlugs: [],
        createdAt: Date.now(),
      },
      ...affiliates,
    ];
    await onSaveAffiliates(next);
    setRepName("");
    setRepPhone("");
    setRepCode("");
    setRepCommission(15);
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
            <label className="space-y-0.5">
              <input
                type="text"
                value={repName}
                onChange={(e) => setRepName(e.target.value)}
                placeholder="اسم المندوب / الشريك *"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
                required
              />
              <span className="text-[10px] text-zinc-500 block">الاسم الظاهر في تقارير الشركاء</span>
            </label>
            <label className="space-y-0.5">
              <input
                type="text"
                dir="ltr"
                value={repCode}
                onChange={(e) => setRepCode(e.target.value)}
                placeholder="كود التتبع (ASWAN-01) *"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs font-mono text-white uppercase"
                required
              />
              <span className="text-[10px] text-zinc-500 block">يُستخدم في رابط الإحالة ?ref=CODE</span>
            </label>
            <label className="space-y-0.5">
              <input
                type="text"
                value={repCity}
                onChange={(e) => setRepCity(e.target.value)}
                placeholder="المحافظة"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">نطاق عمل المندوب الجغرافي</span>
            </label>
            <label className="space-y-0.5">
              <input
                type="tel"
                value={repPhone}
                onChange={(e) => setRepPhone(e.target.value)}
                placeholder="رقم الموبايل"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">رقم التواصل أو التحويل للمندوب</span>
            </label>
            <label className="col-span-2 space-y-0.5">
              <input
                type="number"
                min={1}
                max={50}
                value={repCommission}
                onChange={(e) => setRepCommission(Number(e.target.value))}
                placeholder="نسبة العمولة %"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-1.5 text-xs text-white"
              />
              <span className="text-[10px] text-zinc-500 block">نسبة عمولة الشريك (%) من كل اشتراك مدفوع</span>
            </label>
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
                    ?ref={rep.code} • عمولة: {rep.commissionPercent}% • مسجلين: {rep.referredSlugs.length}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDeleteAffiliateTarget(rep)}
                  className="text-rose-400 hover:text-rose-300 p-1 rounded-lg hover:bg-rose-500/15"
                  aria-label={`حذف الشريك ${rep.name}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <ConfirmDeleteModal
            open={Boolean(deleteAffiliateTarget)}
            title="تأكيد حذف رابط الشريك / المندوب"
            targetName={
              deleteAffiliateTarget
                ? `${deleteAffiliateTarget.name} (${deleteAffiliateTarget.code})`
                : ""
            }
            description="سيتم إزالة الشريك ورابط الإحالة الخاص به من القائمة."
            onCancel={() => setDeleteAffiliateTarget(null)}
            onConfirm={async () => {
              if (!deleteAffiliateTarget) return;
              await onSaveAffiliates(affiliates.filter((a) => a.id !== deleteAffiliateTarget.id));
              setDeleteAffiliateTarget(null);
            }}
          />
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
