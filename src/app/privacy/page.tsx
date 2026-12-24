import React from "react";
import Link from "next/link";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import { ArrowRight, ShieldCheck } from "lucide-react";

export default function PrivacyPolicyPage() {
  return (
    <div className="min-h-screen bg-[#07080B] text-zinc-100 py-10 px-4 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-8">
        <header className="flex items-center justify-between gap-4 border-b border-white/10 pb-5">
          <Link href="/" className="flex items-center gap-3">
            <SofraBrandLogo className="h-10 w-10" />
            <SofraWordmark className="text-xl" />
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:bg-white/10 transition"
          >
            <ArrowRight className="h-3.5 w-3.5" />
            العودة للرئيسية
          </Link>
        </header>

        <main className="rounded-3xl border border-white/10 bg-[#0E1117] p-6 sm:p-8 space-y-6 leading-relaxed">
          <div className="flex items-center gap-2.5 text-amber-400">
            <ShieldCheck className="h-6 w-6 shrink-0" />
            <h1 className="text-2xl font-black text-white">سياسة الخصوصية — سُفرة | SofraOS</h1>
          </div>
          <p className="text-xs text-zinc-400">آخر تحديث: ديسمبر 2026</p>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">1. البيانات التي نجمعها</h2>
            <p>
              عند تسجيل حساب مطعم أو استخدام المساعد الذكي «ميلور» عبر Google OAuth، نستخدم البريد الإلكتروني والاسم وصورة الملف الشخصي فقط للتحقق من الهوية، ربط حساب المطعم، وحفظ سجل محادثات المساعد الذكي ومنع الاستخدام العشوائي.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">2. استخدام الموقع الجغرافي (GPS)</h2>
            <p>
              في حال تفعيل المطعم لميزة التحقق الجغرافي لطلبات الصالة (Geofencing) أو حساب مسافة التوصيل التقريبية، يتم استخدام إحداثيات الموقع لحظياً داخل المتصفح لحساب المسافة فقط دون بيع أو مشاركة موقعك مع أي طرف ثالث.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">3. أمان البيانات وتشفير كلمات المرور</h2>
            <p>
              يتم تشفير كلمات مرور أصحاب المطاعم باستخدام خوارزمية <code className="text-amber-300">scrypt</code> وتأمين جلسات الدخول عبر توقيعات مشفرة، كما يتم حفظ البيانات سحابياً على خوادم Supabase المؤمنة.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">4. التواصل وحذف البيانات</h2>
            <p>
              يمكنك طلب تعديل أو حذف بيانات حسابك في أي وقت عبر التواصل مع إدارة المنصة على البريد الرسمي:{" "}
              <a href="mailto:sofraos.support@gmail.com" className="text-amber-400 underline" dir="ltr">
                sofraos.support@gmail.com
              </a>
            </p>
          </section>
        </main>
      </div>
    </div>
  );
}
