"use client";

import React, { useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { useSofra } from "@/lib/store";
import { PlanTier } from "@/lib/types";
import {
  X,
  Store,
  MapPin,
  ChevronDown,
  ShieldCheck,
  CreditCard,
  Smartphone,
  Zap,
  CheckCircle2,
  ArrowRight,
  Lock,
  Check,
  AlertCircle,
} from "lucide-react";

const EGYPT_GOVERNORATES = [
  "أسوان",
  "الأقصر",
  "قنا",
  "سوهاج",
  "أسيوط",
  "المنيا",
  "بني سويف",
  "الفيوم",
  "القاهرة",
  "الجيزة",
  "الإسكندرية",
  "القليوبية",
  "الشرقية",
  "الدقهلية",
  "الغربية",
  "المنوفية",
  "البحيرة",
  "كفر الشيخ",
  "دمياط",
  "بورسعيد",
  "الإسماعيلية",
  "السويس",
  "البحر الأحمر",
  "مطروح",
  "شمال سيناء",
  "جنوب سيناء",
  "الوادي الجديد",
];

// Simulated existing restaurant slugs in database
const TAKEN_SLUGS = new Set([
  "nile-grill",
  "sofra-demo",
  "aswan-cafe",
  "cairo-burger",
  "el-hati",
]);

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialMode?: "login" | "register";
  initialPlan?: PlanTier;
  initialBilling?: "monthly" | "yearly";
}

export function AuthSubscriptionModal({
  isOpen,
  onClose,
  initialMode = "register",
  initialPlan = "growth",
  initialBilling = "monthly",
}: Props) {
  const router = useRouter();
  const { restaurant, staffAccounts, createNewRestaurant, switchRestaurantState, toggleShift } = useSofra();

  const [mode, setMode] = useState<"login" | "register" | "staff">(initialMode);
  const [step, setStep] = useState<"form" | "payment">("form");
  const [plan, setPlan] = useState<PlanTier>(initialPlan);
  const [billing, setBilling] = useState<"monthly" | "yearly">(initialBilling);

  const [staffUser, setStaffUser] = useState("");
  const [staffPass, setStaffPass] = useState("");

  const [nameAr, setNameAr] = useState("");
  const [slug, setSlug] = useState("aswan-grill-1");
  const [city, setCity] = useState(restaurant.city || "أسوان");
  const [cityOpen, setCityOpen] = useState(false);
  const [citySearch, setCitySearch] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  // Payment Step State
  const [payMethod, setPayMethod] = useState<"instapay" | "wallet" | "card">("instapay");
  const [txRef, setTxRef] = useState("");
  const [payError, setPayError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setPlan(initialPlan);
      setBilling(initialBilling);
      setStep("form");
      setPayError(null);
      setFormError(null);
    }
  }, [isOpen, initialMode, initialPlan, initialBilling]);

  const planPrices = {
    free: { monthly: 0, yearlyPerMonth: 0, yearlyTotal: 0, label: "ستارتر", badge: "FREE" },
    growth: { monthly: 499, yearlyPerMonth: 399, yearlyTotal: 4788, label: "سُفرة PRO", badge: "PRO" },
    business: { monthly: 1199, yearlyPerMonth: 959, yearlyTotal: 11508, label: "سُفرة ULTRA", badge: "ULTRA" },
  };

  const currentPlanInfo = planPrices[plan];
  const amountDue =
    plan === "free"
      ? 0
      : billing === "monthly"
      ? currentPlanInfo.monthly
      : currentPlanInfo.yearlyTotal;

  const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9-]/g, "");
  const isSlugValid = cleanSlug.length >= 3;
  const isSlugTaken = TAKEN_SLUGS.has(cleanSlug);
  const slugSuggestions = useMemo(() => {
    if (!cleanSlug) return [];
    return [`${cleanSlug}-2`, `${cleanSlug}-3`, `${cleanSlug}-eg`].filter(
      (s) => !TAKEN_SLUGS.has(s)
    );
  }, [cleanSlug]);

  const filteredGovs = EGYPT_GOVERNORATES.filter((g) => g.includes(citySearch.trim()));

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    setFormError(null);

    if (mode === "login") {
      setLoginLoading(true);
      try {
        const res = await fetch("/api/auth-restaurant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email: email.trim(), password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok || !data.state) {
          setFormError(data.error || "البريد الإلكتروني أو كلمة المرور غير صحيحة");
          return;
        }
        switchRestaurantState(data.state);
        onClose();
        router.push("/dashboard");
      } catch {
        setFormError("تعذر الاتصال بالسيرفر، حاول مرة أخرى");
      } finally {
        setLoginLoading(false);
      }
      return;
    }

    if (mode === "staff") {
      const found = staffAccounts.find(
        (s) =>
          s.active &&
          s.username.toLowerCase() === staffUser.trim().toLowerCase() &&
          s.password === staffPass.trim()
      );
      if (!found) {
        setFormError(
          "بيانات الموظف غير صحيحة أو الحساب موقوف (جرب: kareem / 1234 للكاشير أو chef / 1234 للمطبخ)"
        );
        return;
      }
      if (found.role === "cashier") {
        toggleShift(1000, found.name);
      }
      onClose();
      if (found.role === "kitchen") {
        router.push("/kds");
      } else if (found.role === "manager") {
        router.push("/dashboard");
      } else {
        router.push("/pos");
      }
      return;
    }

    if (!isSlugValid) {
      setFormError("الرابط المختصر لازم يكون 3 حروف إنجليزية على الأقل");
      return;
    }
    if (isSlugTaken) {
      setFormError("الرابط المختصر ده متاخد لمطعم تاني — اختار واحد من الاقتراحات أو عدّله");
      return;
    }

    if (plan === "free") {
      createNewRestaurant({
        nameAr: nameAr.trim() || "مطعم سُفرة",
        slug: cleanSlug,
        city,
        plan: "free",
        ownerEmail: email.trim().toLowerCase(),
        ownerPassword: password,
      });
      onClose();
      router.push("/dashboard");
    } else {
      setStep("payment");
    }
  };

  const handleConfirmPayment = (e: React.FormEvent) => {
    e.preventDefault();
    if ((payMethod === "instapay" || payMethod === "wallet") && txRef.trim().length < 4) {
      setPayError("يرجى إدخال رقم العملية / المرجع لتأكيد التحويل وتفعيل الباقة");
      return;
    }
    createNewRestaurant({
      nameAr: nameAr.trim() || "مطعم سُفرة",
      slug: cleanSlug,
      city,
      plan,
      ownerEmail: email.trim().toLowerCase(),
      ownerPassword: password,
    });
    onClose();
    router.push("/dashboard");
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-3 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.94, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.94, y: 16, opacity: 0 }}
            transition={{ type: "spring", stiffness: 320, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
            className="no-scrollbar relative w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-3xl bg-[#0E1016]/95 backdrop-blur-2xl border border-white/15 p-5 sm:p-6 text-zinc-100 shadow-[0_30px_90px_rgba(0,0,0,0.9),inset_0_1px_0_rgba(255,255,255,0.1)]"
          >
            {/* Close Button */}
            <button
              onClick={onClose}
              className="absolute top-4 left-4 rounded-full bg-white/10 p-2 text-zinc-400 hover:bg-white/20 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>

            {/* Compact Brand Header */}
            <div className="flex items-center gap-3 mb-4">
              <img
                src="/images/logo.jpg"
                alt="SofraOS"
                className="h-10 w-10 rounded-xl object-cover ring-1 ring-amber-500/40 shadow-lg"
              />
              <div>
                <h2 className="text-base sm:text-lg font-black text-white">
                  {step === "payment"
                    ? "تأكيد الدفع وتفعيل الاشتراك"
                    : mode === "register"
                    ? "إنشاء حساب مطعم جديد"
                    : "تسجيل الدخول للوحة التحكم"}
                </h2>
                <p className="text-[11px] text-zinc-400">
                  {step === "payment"
                    ? `${currentPlanInfo.label} — ${
                        billing === "yearly" ? "اشتراك سنوي (خصم 20%)" : "اشتراك شهري"
                      }`
                    : "منظومة سُفرة السحابية لإدارة المطاعم"}
                </p>
              </div>
            </div>

            {step === "form" ? (
              <>
                {/* Login / Register / Staff Toggle */}
                <div className="grid grid-cols-3 rounded-xl bg-white/5 p-1 border border-white/10 text-[11px] font-bold mb-4">
                  <button
                    type="button"
                    onClick={() => setMode("register")}
                    className={`rounded-lg py-2 transition ${
                      mode === "register"
                        ? "bg-amber-500 text-zinc-950 font-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    مطعم جديد
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("login")}
                    className={`rounded-lg py-2 transition ${
                      mode === "login"
                        ? "bg-amber-500 text-zinc-950 font-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    دخول المدير
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("staff")}
                    className={`rounded-lg py-2 transition ${
                      mode === "staff"
                        ? "bg-emerald-500 text-zinc-950 font-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    دخول كاشير/مطبخ
                  </button>
                </div>

                <form onSubmit={handleFormSubmit} className="space-y-3.5">
                  {mode === "register" && (
                    <>
                      {/* Sleek Plan & Billing Selector Cards */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-xs font-bold text-zinc-300">اختر الباقة</label>
                          <div className="flex rounded-lg bg-white/5 p-0.5 border border-white/10 text-[10px] font-bold">
                            <button
                              type="button"
                              onClick={() => setBilling("monthly")}
                              className={`rounded-md px-2.5 py-1 transition ${
                                billing === "monthly" ? "bg-amber-500 text-zinc-950" : "text-zinc-400"
                              }`}
                            >
                              شهري
                            </button>
                            <button
                              type="button"
                              onClick={() => setBilling("yearly")}
                              className={`rounded-md px-2.5 py-1 transition ${
                                billing === "yearly" ? "bg-amber-500 text-zinc-950" : "text-zinc-400"
                              }`}
                            >
                              سنوي (-20%)
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2">
                          {(["free", "growth", "business"] as PlanTier[]).map((tier) => {
                            const info = planPrices[tier];
                            const selected = plan === tier;
                            return (
                              <button
                                key={tier}
                                type="button"
                                onClick={() => setPlan(tier)}
                                className={`relative rounded-2xl border p-2.5 text-right transition ${
                                  selected
                                    ? "border-amber-400 bg-gradient-to-b from-amber-500/20 to-amber-500/5 shadow-[0_0_20px_rgba(245,158,11,0.15)]"
                                    : "border-white/10 bg-white/[0.04] hover:border-white/25"
                                }`}
                              >
                                <span
                                  className={`inline-block rounded px-1.5 py-0.5 text-[9px] font-mono font-black mb-1 ${
                                    tier === "business"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : tier === "growth"
                                      ? "bg-amber-500/20 text-amber-300"
                                      : "bg-white/10 text-zinc-400"
                                  }`}
                                >
                                  {info.badge}
                                </span>
                                <p className="text-xs font-extrabold text-white">{info.label}</p>
                                {tier === "free" ? (
                                  <p className="text-xs font-black text-zinc-300 mt-1 tabular-nums">0 ج.م</p>
                                ) : billing === "monthly" ? (
                                  <p className="text-xs font-black text-amber-400 mt-1 tabular-nums">
                                    {info.monthly.toLocaleString()} ج.م
                                  </p>
                                ) : (
                                  <div className="mt-1 space-y-0.5">
                                    <div className="flex items-center gap-1.5 text-[11px] tabular-nums">
                                      <span className="line-through text-zinc-500">{info.monthly}</span>
                                      <span className="font-black text-amber-400">
                                        {info.yearlyPerMonth} ج.م
                                      </span>
                                    </div>
                                    <p className="text-[10px] font-bold text-emerald-400 tabular-nums">
                                      {info.yearlyTotal.toLocaleString()} ج.م سنوياً
                                    </p>
                                  </div>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          اسم المطعم أو الكافيه
                        </label>
                        <div className="relative">
                          <Store className="absolute right-3 top-2.5 h-4 w-4 text-zinc-500" />
                          <input
                            type="text"
                            value={nameAr}
                            onChange={(e) => setNameAr(e.target.value)}
                            required
                            placeholder="مثلاً: مشويات النيل — أسوان"
                            className="w-full rounded-xl border border-white/15 bg-zinc-900/90 pr-10 pl-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Slug Input with Real-Time Availability Check */}
                        <div>
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            الرابط المختصر للمنيو (Slug)
                          </label>
                          <div className="relative">
                            <input
                              type="text"
                              dir="ltr"
                              value={slug}
                              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                              placeholder="aswan-grill"
                              className={`w-full rounded-xl border bg-zinc-900/90 pl-8 pr-3 py-2 text-xs text-amber-400 font-mono focus:outline-none ${
                                !isSlugValid
                                  ? "border-white/15"
                                  : isSlugTaken
                                  ? "border-rose-500/60"
                                  : "border-emerald-500/60"
                              }`}
                            />
                            {isSlugValid && (
                              <span
                                className={`absolute left-2.5 top-2 flex h-5 w-5 items-center justify-center rounded-full ${
                                  isSlugTaken
                                    ? "bg-rose-500/20 text-rose-400"
                                    : "bg-emerald-500/20 text-emerald-400"
                                }`}
                              >
                                {isSlugTaken ? (
                                  <AlertCircle className="h-3.5 w-3.5" />
                                ) : (
                                  <Check className="h-3.5 w-3.5" />
                                )}
                              </span>
                            )}
                          </div>
                          {isSlugValid && !isSlugTaken && (
                            <p className="mt-1 text-[10px] text-emerald-400 font-mono truncate" dir="ltr">
                              ✓ sofraos.com/m/{cleanSlug}
                            </p>
                          )}
                          {isSlugTaken && (
                            <div className="mt-1.5 space-y-1">
                              <p className="text-[10px] text-rose-300">
                                الاسم ده مستخدم! جرب تزود رقم أو تغيّر الاسم:
                              </p>
                              <div className="flex flex-wrap gap-1">
                                {slugSuggestions.map((s) => (
                                  <button
                                    key={s}
                                    type="button"
                                    onClick={() => setSlug(s)}
                                    className="rounded-md bg-white/10 px-2 py-0.5 text-[10px] font-mono text-amber-300 hover:bg-amber-500 hover:text-zinc-950 transition"
                                  >
                                    {s}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Custom Dark Governorate Dropdown */}
                        <div className="relative">
                          <label className="block text-xs font-bold text-zinc-300 mb-1">
                            المحافظة
                          </label>
                          <button
                            type="button"
                            onClick={() => setCityOpen(!cityOpen)}
                            className="w-full flex items-center justify-between rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white hover:border-amber-500/60 transition"
                          >
                            <span className="flex items-center gap-1.5 truncate">
                              <MapPin className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                              {city}
                            </span>
                            <ChevronDown className="h-4 w-4 text-zinc-400 shrink-0" />
                          </button>

                          {cityOpen && (
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-2xl border border-white/15 bg-[#141720] shadow-2xl overflow-hidden">
                              <div className="p-2 border-b border-white/10">
                                <input
                                  type="text"
                                  value={citySearch}
                                  onChange={(e) => setCitySearch(e.target.value)}
                                  placeholder="ابحث عن المحافظة..."
                                  className="w-full rounded-lg bg-zinc-950 border border-white/10 px-2.5 py-1.5 text-xs text-white focus:border-amber-500 focus:outline-none"
                                />
                              </div>
                              <div className="max-h-40 overflow-y-auto p-1">
                                {filteredGovs.map((gov) => (
                                  <button
                                    key={gov}
                                    type="button"
                                    onClick={() => {
                                      setCity(gov);
                                      setCityOpen(false);
                                      setCitySearch("");
                                    }}
                                    className={`w-full text-right rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                                      city === gov
                                        ? "bg-amber-500 text-zinc-950 font-bold"
                                        : "text-zinc-200 hover:bg-white/10"
                                    }`}
                                  >
                                    {gov}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          رقم موبايل المدير (واتساب)
                        </label>
                        <input
                          type="tel"
                          dir="ltr"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          placeholder="01012345678"
                          required
                          className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    </>
                  )}

                  {mode === "staff" ? (
                    <div className="space-y-3">
                      <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-[11px] text-emerald-200">
                        حسابات تجريبية جاهزة: كاشير (<span className="font-mono font-bold">kareem / 1234</span>) — مطبخ (<span className="font-mono font-bold">chef / 1234</span>)
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          اسم المستخدم (Username)
                        </label>
                        <input
                          type="text"
                          dir="ltr"
                          value={staffUser}
                          onChange={(e) => setStaffUser(e.target.value)}
                          placeholder="kareem"
                          required
                          className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white font-mono focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          كلمة المرور
                        </label>
                        <input
                          type="password"
                          dir="ltr"
                          value={staffPass}
                          onChange={(e) => setStaffPass(e.target.value)}
                          placeholder="••••"
                          required
                          className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white font-mono focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                      <p className="text-[11px] text-zinc-400">
                        سيتم توجيهك تلقائياً إلى الشاشة المصرح بها من المدير حسب حسابك.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          البريد الإلكتروني
                        </label>
                        <input
                          type="email"
                          dir="ltr"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="owner@restaurant.eg"
                          required
                          className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-300 mb-1">
                          كلمة المرور
                        </label>
                        <input
                          type="password"
                          dir="ltr"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          required
                          className="w-full rounded-xl border border-white/15 bg-zinc-900/90 px-3 py-2 text-sm text-white focus:border-amber-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {formError && (
                    <p className="text-xs font-bold text-rose-300 bg-rose-500/15 border border-rose-500/30 rounded-xl p-2.5">
                      {formError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 py-3 text-sm font-black text-zinc-950 shadow-lg shadow-amber-500/20 hover:brightness-110 transition flex items-center justify-center gap-2"
                  >
                    {mode === "login" || mode === "staff" ? (
                      <>
                        <Lock className="h-4 w-4" />
                        <span>{mode === "staff" ? "دخول الموظف للشاشة" : "تسجيل الدخول"}</span>
                      </>
                    ) : plan === "free" ? (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        <span>تفعيل باقة ستارتر المجانية والبدء</span>
                      </>
                    ) : (
                      <>
                        <CreditCard className="h-4 w-4" />
                        <span>المتابعة لإتمام الاشتراك ({amountDue.toLocaleString()} ج.م)</span>
                      </>
                    )}
                  </button>
                </form>
              </>
            ) : (
              /* STEP 2: PAYMENT & ACTIVATION GATE */
              <form onSubmit={handleConfirmPayment} className="space-y-4">
                <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-bold text-amber-300">{currentPlanInfo.label}</p>
                    <p className="text-[11px] text-zinc-300">
                      {billing === "yearly" ? "اشتراك سنوي كامل (وفر 20%)" : "اشتراك شهري"}
                    </p>
                  </div>
                  <div className="text-left">
                    <p className="text-xl font-black text-white">{amountDue.toLocaleString()} ج.م</p>
                    <button
                      type="button"
                      onClick={() => setStep("form")}
                      className="text-[11px] text-amber-400 underline"
                    >
                      تعديل البيانات
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-300">اختر وسيلة الدفع:</label>
                  <div className="grid grid-cols-3 gap-2 text-xs font-bold">
                    <button
                      type="button"
                      onClick={() => setPayMethod("instapay")}
                      className={`rounded-xl border py-2.5 flex flex-col items-center gap-1 transition ${
                        payMethod === "instapay"
                          ? "border-amber-500 bg-amber-500/15 text-amber-400"
                          : "border-white/10 bg-white/5 text-zinc-300"
                      }`}
                    >
                      <Zap className="h-4 w-4" />
                      <span>إنستاباي</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMethod("wallet")}
                      className={`rounded-xl border py-2.5 flex flex-col items-center gap-1 transition ${
                        payMethod === "wallet"
                          ? "border-amber-500 bg-amber-500/15 text-amber-400"
                          : "border-white/10 bg-white/5 text-zinc-300"
                      }`}
                    >
                      <Smartphone className="h-4 w-4" />
                      <span>فودافون كاش</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPayMethod("card")}
                      className={`rounded-xl border py-2.5 flex flex-col items-center gap-1 transition ${
                        payMethod === "card"
                          ? "border-amber-500 bg-amber-500/15 text-amber-400"
                          : "border-white/10 bg-white/5 text-zinc-300"
                      }`}
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>فيزا / ماستر</span>
                    </button>
                  </div>
                </div>

                {payMethod === "instapay" && (
                  <div className="rounded-xl border border-white/10 bg-zinc-900/90 p-3.5 space-y-2 text-xs">
                    <p className="text-zinc-300">
                      حوّل المبلغ على حساب إنستاباي الرسمي:{" "}
                      <strong className="font-mono text-amber-400">sofraos@instapay</strong>
                    </p>
                    <input
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="اكتب رقم المرجع / العملية (مثال: IPN-84920)"
                      className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}

                {payMethod === "wallet" && (
                  <div className="rounded-xl border border-white/10 bg-zinc-900/90 p-3.5 space-y-2 text-xs">
                    <p className="text-zinc-300">
                      حوّل المبلغ على محفظة فودافون كاش:{" "}
                      <strong className="font-mono text-amber-400">01000000000</strong>
                    </p>
                    <input
                      type="text"
                      value={txRef}
                      onChange={(e) => setTxRef(e.target.value)}
                      placeholder="اكتب الرقم المحول منه أو رقم العملية"
                      className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white focus:border-amber-500 focus:outline-none"
                    />
                  </div>
                )}

                {payMethod === "card" && (
                  <div className="rounded-xl border border-white/10 bg-zinc-900/90 p-3.5 space-y-2.5 text-xs">
                    <input
                      type="text"
                      dir="ltr"
                      placeholder="Card Number (4532 •••• •••• ••••)"
                      required
                      className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white font-mono"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="MM / YY"
                        required
                        className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white font-mono"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        placeholder="CVV"
                        required
                        className="rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-white font-mono"
                      />
                    </div>
                  </div>
                )}

                {payError && (
                  <p className="text-xs font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-lg p-2.5">
                    {payError}
                  </p>
                )}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setStep("form")}
                    className="rounded-xl border border-white/15 bg-white/5 px-4 py-3 text-xs font-bold text-zinc-300 flex items-center gap-1"
                  >
                    <ArrowRight className="h-3.5 w-3.5" />
                    رجوع
                  </button>
                  <button
                    type="submit"
                    className="flex-1 rounded-xl bg-gradient-to-r from-emerald-400 to-emerald-600 py-3 text-sm font-black text-zinc-950 shadow-lg hover:brightness-110 transition"
                  >
                    تأكيد الدفع وتفعيل الاشتراك ✓
                  </button>
                </div>
              </form>
            )}

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-center gap-2 text-[11px] text-zinc-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              <span>تشفير كامل وبيانات معزولة لكل مطعم</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
