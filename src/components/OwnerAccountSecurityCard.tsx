"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";

interface OwnerAccountSecurityCardProps {
  slug: string;
  initialEmail?: string;
  initialVerified?: boolean;
  isDemoMode?: boolean;
  onEmailUpdated?: (nextEmail: string, verified: boolean) => void;
}

export function OwnerAccountSecurityCard({
  slug,
  initialEmail = "",
  initialVerified = false,
  isDemoMode = false,
  onEmailUpdated,
}: OwnerAccountSecurityCardProps) {
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [ownerEmail, setOwnerEmail] = useState(initialEmail);
  const [emailVerified, setEmailVerified] = useState(initialVerified);
  const [hasPassword, setHasPassword] = useState(true);
  const [authProvider, setAuthProvider] = useState("password");

  // 1. Verify current email state
  const [verifyStep, setVerifyStep] = useState<"idle" | "otp">("idle");
  const [verifyCode, setVerifyCode] = useState("");
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyCooldown, setVerifyCooldown] = useState(0);
  const [verifyMsg, setVerifyMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // 2. Change email state
  const [changeEmailOpen, setChangeEmailOpen] = useState(false);
  const [changeEmailMethod, setChangeEmailMethod] = useState<"password" | "otp">("password");
  const [ceCurrentPassword, setCeCurrentPassword] = useState("");
  const [ceCurrentOtpSent, setCeCurrentOtpSent] = useState(false);
  const [ceCurrentOtpCode, setCeCurrentOtpCode] = useState("");
  const [ceCurrentCooldown, setCeCurrentCooldown] = useState(0);
  const [ceNewEmail, setCeNewEmail] = useState("");
  const [ceStep, setCeStep] = useState<"form" | "confirm">("form");
  const [ceNewCode, setCeNewCode] = useState("");
  const [ceNewCooldown, setCeNewCooldown] = useState(0);
  const [ceBusy, setCeBusy] = useState(false);
  const [ceMsg, setCeMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // 3. Change password state
  const [changePwOpen, setChangePwOpen] = useState(false);
  const [pwMethod, setPwMethod] = useState<"password" | "otp">("password");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwOtpSent, setPwOtpSent] = useState(false);
  const [pwOtpCode, setPwOtpCode] = useState("");
  const [pwCooldown, setPwCooldown] = useState(0);
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    setOwnerEmail(initialEmail);
  }, [initialEmail]);

  useEffect(() => {
    setEmailVerified(initialVerified);
  }, [initialVerified]);

  useEffect(() => {
    if (!slug || isDemoMode) return;
    let active = true;
    setLoadingStatus(true);
    fetch(`/api/owner-account?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.ok) return;
        if (typeof data.ownerEmail === "string") setOwnerEmail(data.ownerEmail);
        setEmailVerified(Boolean(data.ownerEmailVerified));
        setHasPassword(Boolean(data.hasPassword));
        setAuthProvider(data.authProvider || "password");
        if (!data.hasPassword) {
          setChangeEmailMethod("otp");
          setPwMethod("otp");
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [slug, isDemoMode]);

  useEffect(() => {
    const timer = setInterval(() => {
      setVerifyCooldown((c) => (c > 0 ? c - 1 : 0));
      setCeCurrentCooldown((c) => (c > 0 ? c - 1 : 0));
      setCeNewCooldown((c) => (c > 0 ? c - 1 : 0));
      setPwCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const handleSendVerifyOtp = async () => {
    setVerifyBusy(true);
    setVerifyMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify-email-send", slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setVerifyMsg({ type: "err", text: data.error || "تعذر إرسال كود التحقق" });
      } else {
        setVerifyStep("otp");
        setVerifyCooldown(45);
        setVerifyMsg({
          type: "ok",
          text: data.demoCode
            ? `تم إرسال الكود (تطوير: ${data.demoCode})`
            : "تم إرسال كود التحقق إلى بريدك الإلكتروني (صالح 5 دقائق)",
        });
      }
    } catch {
      setVerifyMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleConfirmVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyBusy(true);
    setVerifyMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify-email-confirm", slug, code: verifyCode }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setVerifyMsg({ type: "err", text: data.error || "كود التحقق غير صحيح" });
      } else {
        setEmailVerified(true);
        setVerifyStep("idle");
        setVerifyCode("");
        setVerifyMsg({ type: "ok", text: "تم توثيق البريد الإلكتروني بنجاح ✓" });
        onEmailUpdated?.(ownerEmail, true);
      }
    } catch {
      setVerifyMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleSendCurrentEmailOtp = async () => {
    setCeBusy(true);
    setCeMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change-email-send-current-otp", slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCeMsg({ type: "err", text: data.error || "تعذر إرسال كود البريد الحالي" });
      } else {
        setCeCurrentOtpSent(true);
        setCeCurrentCooldown(45);
        setCeMsg({
          type: "ok",
          text: data.demoCode
            ? `تم إرسال كود البريد الحالي (تطوير: ${data.demoCode})`
            : "تم إرسال كود التأكيد إلى بريدك الحالي",
        });
      }
    } catch {
      setCeMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setCeBusy(false);
    }
  };

  const handleSendNewEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setCeBusy(true);
    setCeMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-email-send-otp",
          slug,
          newEmail: ceNewEmail,
          ...(changeEmailMethod === "password"
            ? { currentPassword: ceCurrentPassword }
            : { currentEmailOtpCode: ceCurrentOtpCode }),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCeMsg({ type: "err", text: data.error || "تعذر إرسال كود البريد الجديد" });
      } else {
        setCeStep("confirm");
        setCeNewCooldown(45);
        setCeMsg({
          type: "ok",
          text: data.demoCode
            ? `تم إرسال كود البريد الجديد (تطوير: ${data.demoCode})`
            : `تم إرسال كود التحقق إلى ${ceNewEmail.trim().toLowerCase()}`,
        });
      }
    } catch {
      setCeMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setCeBusy(false);
    }
  };

  const handleConfirmNewEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setCeBusy(true);
    setCeMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-email-confirm",
          slug,
          newEmail: ceNewEmail,
          code: ceNewCode,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setCeMsg({ type: "err", text: data.error || "كود التحقق غير صحيح" });
      } else {
        const nextEmail = data.ownerEmail || ceNewEmail.trim().toLowerCase();
        setOwnerEmail(nextEmail);
        setEmailVerified(true);
        setCeStep("form");
        setCeCurrentPassword("");
        setCeCurrentOtpCode("");
        setCeCurrentOtpSent(false);
        setCeNewEmail("");
        setCeNewCode("");
        setChangeEmailOpen(false);
        setCeMsg({ type: "ok", text: "تم تغيير وتوثيق البريد الإلكتروني بنجاح ✓" });
        onEmailUpdated?.(nextEmail, true);
      }
    } catch {
      setCeMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setCeBusy(false);
    }
  };

  const handleSendPwOtp = async () => {
    setPwBusy(true);
    setPwMsg(null);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "change-password-send-otp", slug }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setPwMsg({ type: "err", text: data.error || "تعذر إرسال كود تغيير كلمة المرور" });
      } else {
        setPwOtpSent(true);
        setPwCooldown(45);
        setPwMsg({
          type: "ok",
          text: data.demoCode
            ? `تم إرسال الكود (تطوير: ${data.demoCode})`
            : "تم إرسال كود تغيير كلمة المرور إلى بريدك الإلكتروني",
        });
      }
    } catch {
      setPwMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setPwBusy(false);
    }
  };

  const pwChecks = {
    len: pwNew.length >= 8,
    upper: /[A-Z]/.test(pwNew),
    lower: /[a-z]/.test(pwNew),
    digit: /[0-9]/.test(pwNew),
    match: pwNew.length > 0 && pwNew === pwConfirm,
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwBusy) return;
    setPwMsg(null);
    if (pwMethod === "password" && hasPassword) {
      if (!pwCurrent) {
        setPwMsg({ type: "err", text: "أدخل كلمة المرور الحالية أولاً" });
        return;
      }
      if (pwNew && pwNew === pwCurrent) {
        setPwMsg({
          type: "err",
          text: "كلمة السر الجديدة هي نفس كلمة السر الحالية — أدخل كلمة سر جديدة",
        });
        return;
      }
    } else if (pwOtpCode.trim().length !== 6) {
      setPwMsg({ type: "err", text: "أدخل كود التحقق المكون من 6 أرقام أولاً" });
      return;
    }
    if (!pwChecks.len || !pwChecks.upper || !pwChecks.lower || !pwChecks.digit) {
      setPwMsg({
        type: "err",
        text: "كلمة المرور الجديدة يجب أن تستوفي جميع الشروط (8+ أحرف، حرف كبير، حرف صغير، رقم)",
      });
      return;
    }
    if (!pwChecks.match) {
      setPwMsg({ type: "err", text: "كلمتا المرور غير متطابقتين" });
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/owner-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-password",
          slug,
          newPassword: pwNew,
          ...(pwMethod === "password" ? { currentPassword: pwCurrent } : { otpCode: pwOtpCode }),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setPwMsg({ type: "err", text: data.error || "تعذر تغيير كلمة المرور" });
      } else {
        setHasPassword(true);
        setPwCurrent("");
        setPwOtpCode("");
        setPwOtpSent(false);
        setPwNew("");
        setPwConfirm("");
        setChangePwOpen(false);
        setPwMsg({ type: "ok", text: "تم تحديث كلمة المرور بنجاح ✓" });
      }
    } catch {
      setPwMsg({ type: "err", text: "تعذر الاتصال بالخادم" });
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="space-y-4 border-t border-white/10 pt-5 text-sm">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <h3 className="font-extrabold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-400 shrink-0" />
            <span>حساب المدير والأمان</span>
          </h3>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            توثيق بريد الدخول، تغيير الإيميل، أو تحديث كلمة المرور عبر كود تحقق لمرة واحدة (OTP)
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-black shrink-0 ${
            emailVerified
              ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
              : "border-amber-500/40 bg-amber-500/15 text-amber-300"
          }`}
        >
          {emailVerified ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" />
              <span>موثّق</span>
            </>
          ) : (
            <>
              <ShieldAlert className="h-3.5 w-3.5" />
              <span>غير موثّق</span>
            </>
          )}
        </span>
      </div>

      {isDemoMode && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          أنت في وضع الديمو — سجّل بحساب مطعمك لتعديل البريد الإلكتروني أو كلمة المرور.
        </div>
      )}

      {/* Current Email Summary + Verify Action */}
      <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[11px] text-zinc-400 flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span>البريد الإلكتروني المسجل</span>
              {authProvider === "google" && (
                <span className="rounded-full bg-sky-500/15 border border-sky-400/30 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                  Google
                </span>
              )}
            </p>
            <p className="text-xs font-mono font-bold text-white truncate mt-1" dir="ltr">
              {loadingStatus ? "..." : ownerEmail || "غير محدد"}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {!emailVerified && !isDemoMode && ownerEmail && (
              <button
                type="button"
                disabled={verifyBusy || verifyCooldown > 0}
                onClick={handleSendVerifyOtp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50 transition"
              >
                {verifyBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>
                  {verifyCooldown > 0 ? `إعادة الإرسال (${verifyCooldown}ث)` : "تأكيد الإيميل"}
                </span>
              </button>
            )}
            <button
              type="button"
              disabled={isDemoMode}
              onClick={() => {
                setChangeEmailOpen((v) => !v);
                setChangePwOpen(false);
                setCeMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/10 disabled:opacity-50 transition"
            >
              <Mail className="h-3.5 w-3.5 text-sky-300" />
              <span>تغيير الإيميل</span>
            </button>
            <button
              type="button"
              disabled={isDemoMode}
              onClick={() => {
                setChangePwOpen((v) => !v);
                setChangeEmailOpen(false);
                setPwMsg(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white hover:bg-white/10 disabled:opacity-50 transition"
            >
              <KeyRound className="h-3.5 w-3.5 text-amber-300" />
              <span>تغيير كلمة المرور</span>
            </button>
          </div>
        </div>

        {/* Verify Current Email OTP Box */}
        {verifyStep === "otp" && (
          <form onSubmit={handleConfirmVerifyOtp} className="pt-2 border-t border-white/10 space-y-2.5">
            <label className="block text-[11px] font-bold text-zinc-300">
              أدخل كود التحقق المكون من 6 أرقام
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                value={verifyCode}
                onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="flex-1 rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-center font-mono text-sm tracking-[0.35em] text-amber-300"
              />
              <button
                type="submit"
                disabled={verifyBusy || verifyCode.length !== 6}
                className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50 transition"
              >
                {verifyBusy ? "جاري التأكيد..." : "تأكيد الكود ✓"}
              </button>
            </div>
          </form>
        )}

        {verifyMsg && (
          <p
            className={`text-[11px] font-bold ${
              verifyMsg.type === "ok" ? "text-emerald-400" : "text-rose-400"
            }`}
          >
            {verifyMsg.text}
          </p>
        )}
      </div>

      {/* Change Email Panel */}
      {changeEmailOpen && !isDemoMode && (
        <div className="rounded-2xl border border-sky-500/30 bg-sky-500/[0.04] p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="font-black text-sky-300">تغيير البريد الإلكتروني للدخول</p>
            {hasPassword && (
              <div className="flex rounded-lg border border-white/10 bg-zinc-950 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setChangeEmailMethod("password")}
                  className={`rounded-md px-2 py-1 font-bold transition ${
                    changeEmailMethod === "password" ? "bg-sky-500 text-zinc-950" : "text-zinc-400"
                  }`}
                >
                  بكلمة المرور
                </button>
                <button
                  type="button"
                  onClick={() => setChangeEmailMethod("otp")}
                  className={`rounded-md px-2 py-1 font-bold transition ${
                    changeEmailMethod === "otp" ? "bg-sky-500 text-zinc-950" : "text-zinc-400"
                  }`}
                >
                  بكود الإيميل الحالي
                </button>
              </div>
            )}
          </div>

          {ceStep === "form" ? (
            <form onSubmit={handleSendNewEmailOtp} className="space-y-3">
              {changeEmailMethod === "password" && hasPassword ? (
                <div>
                  <label className="block text-[11px] text-zinc-400 mb-1">كلمة المرور الحالية</label>
                  <input
                    type="password"
                    required
                    dir="ltr"
                    value={ceCurrentPassword}
                    onChange={(e) => setCeCurrentPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                  />
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] text-zinc-300">تأكيد البريد الحالي عبر OTP</span>
                    <button
                      type="button"
                      disabled={ceBusy || ceCurrentCooldown > 0}
                      onClick={handleSendCurrentEmailOtp}
                      className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-bold text-sky-200 disabled:opacity-50"
                    >
                      {ceCurrentCooldown > 0
                        ? `إعادة الإرسال (${ceCurrentCooldown}ث)`
                        : ceCurrentOtpSent
                        ? "إعادة إرسال الكود"
                        : "إرسال كود للبريد الحالي"}
                    </button>
                  </div>
                  <input
                    type="text"
                    inputMode="numeric"
                    dir="ltr"
                    maxLength={6}
                    required
                    value={ceCurrentOtpCode}
                    onChange={(e) =>
                      setCeCurrentOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    placeholder="كود البريد الحالي (6 أرقام)"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-white"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] text-zinc-400 mb-1">البريد الإلكتروني الجديد</label>
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={ceNewEmail}
                  onChange={(e) => setCeNewEmail(e.target.value)}
                  placeholder="owner@restaurant.com"
                  className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
                />
              </div>

              <button
                type="submit"
                disabled={ceBusy}
                className="w-full rounded-xl bg-sky-500 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50 transition"
              >
                {ceBusy ? "جاري الإرسال..." : "إرسال كود التأكيد للبريد الجديد"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleConfirmNewEmail} className="space-y-3">
              <p className="text-[11px] text-zinc-300">
                أدخل كود التحقق المرسل إلى <span className="font-mono text-sky-300" dir="ltr">{ceNewEmail}</span>
              </p>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                required
                value={ceNewCode}
                onChange={(e) => setCeNewCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="123456"
                className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-center font-mono text-sm tracking-[0.35em] text-amber-300"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={ceBusy || ceNewCooldown > 0}
                  onClick={handleSendNewEmailOtp}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-[11px] font-bold text-zinc-200 disabled:opacity-50"
                >
                  <RefreshCw className="h-3 w-3" />
                  <span>{ceNewCooldown > 0 ? `${ceNewCooldown}ث` : "إعادة إرسال"}</span>
                </button>
                <button
                  type="submit"
                  disabled={ceBusy || ceNewCode.length !== 6}
                  className="flex-1 rounded-xl bg-emerald-500 py-2 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50 transition"
                >
                  {ceBusy ? "جاري التحديث..." : "تأكيد وحفظ الإيميل الجديد ✓"}
                </button>
              </div>
            </form>
          )}

          {ceMsg && (
            <p className={`text-[11px] font-bold ${ceMsg.type === "ok" ? "text-emerald-400" : "text-rose-400"}`}>
              {ceMsg.text}
            </p>
          )}
        </div>
      )}

      {/* Change Password Panel */}
      {changePwOpen && !isDemoMode && (
        <form
          noValidate
          onSubmit={handleChangePassword}
          className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.04] p-4 space-y-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="font-black text-amber-300">تحديث كلمة المرور</p>
            {hasPassword && (
              <div className="flex rounded-lg border border-white/10 bg-zinc-950 p-0.5 text-[10px]">
                <button
                  type="button"
                  onClick={() => setPwMethod("password")}
                  className={`rounded-md px-2 py-1 font-bold transition ${
                    pwMethod === "password" ? "bg-amber-500 text-zinc-950" : "text-zinc-400"
                  }`}
                >
                  كلمة المرور الحالية
                </button>
                <button
                  type="button"
                  onClick={() => setPwMethod("otp")}
                  className={`rounded-md px-2 py-1 font-bold transition ${
                    pwMethod === "otp" ? "bg-amber-500 text-zinc-950" : "text-zinc-400"
                  }`}
                >
                  عبر Email OTP
                </button>
              </div>
            )}
          </div>

          {pwMethod === "password" && hasPassword ? (
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">كلمة المرور الحالية</label>
              <input
                type="password"
                required
                dir="ltr"
                value={pwCurrent}
                onChange={(e) => setPwCurrent(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
              />
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] text-zinc-300">تأكيد الهوية عبر كود الإيميل</span>
                <button
                  type="button"
                  disabled={pwBusy || pwCooldown > 0}
                  onClick={handleSendPwOtp}
                  className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-200 disabled:opacity-50"
                >
                  {pwCooldown > 0
                    ? `إعادة الإرسال (${pwCooldown}ث)`
                    : pwOtpSent
                    ? "إعادة إرسال الكود"
                    : "إرسال كود للإيميل"}
                </button>
              </div>
              <input
                type="text"
                inputMode="numeric"
                dir="ltr"
                maxLength={6}
                required
                value={pwOtpCode}
                onChange={(e) => setPwOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="كود التحقق (6 أرقام)"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 font-mono text-white"
              />
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">كلمة المرور الجديدة</label>
              <input
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={pwNew}
                onChange={(e) => setPwNew(e.target.value)}
                placeholder="8+ أحرف (A-z + 0-9)"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
              />
            </div>
            <div>
              <label className="block text-[11px] text-zinc-400 mb-1">تأكيد كلمة المرور الجديدة</label>
              <input
                type="password"
                dir="ltr"
                autoComplete="new-password"
                value={pwConfirm}
                onChange={(e) => setPwConfirm(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-zinc-950/70 p-2.5 text-[11px]">
            {[
              { ok: pwChecks.len, label: "8 أحرف على الأقل" },
              { ok: pwChecks.upper, label: "حرف كبير (A-Z)" },
              { ok: pwChecks.lower, label: "حرف صغير (a-z)" },
              { ok: pwChecks.digit, label: "رقم واحد (0-9)" },
              { ok: pwChecks.match, label: "تطابق كلمتي المرور" },
            ].map((rule) => (
              <div
                key={rule.label}
                className={`flex items-center gap-1.5 font-bold transition-colors ${
                  rule.ok ? "text-emerald-400" : "text-zinc-500"
                }`}
              >
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{rule.label}</span>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={pwBusy}
            className="w-full rounded-xl bg-amber-500 py-2.5 text-xs font-black text-zinc-950 hover:brightness-110 disabled:opacity-50 transition"
          >
            {pwBusy ? "جاري الحفظ..." : "حفظ كلمة المرور الجديدة ✓"}
          </button>

          {pwMsg && (
            <p className={`text-[11px] font-bold ${pwMsg.type === "ok" ? "text-emerald-400" : "text-rose-400"}`}>
              {pwMsg.text}
            </p>
          )}
        </form>
      )}
      {!changePwOpen && pwMsg?.type === "ok" && (
        <p className="text-[11px] font-bold text-emerald-400 flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>{pwMsg.text}</span>
        </p>
      )}
    </div>
  );
}
