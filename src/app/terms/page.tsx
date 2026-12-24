import React from "react";
import Link from "next/link";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import { ArrowRight, FileText } from "lucide-react";

export default function TermsOfServicePage() {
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
            <FileText className="h-6 w-6 shrink-0" />
            <h1 className="text-2xl font-black text-white">الشروط والأحكام — سُفرة | SofraOS</h1>
          </div>
          <p className="text-xs text-zinc-400">آخر تحديث: ديسمبر 2026</p>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">1. طبيعة الخدمة</h2>
            <p>
              منصة «سُفرة | SofraOS» هي نظام سحابي لإدارة المطاعم والكافيهات يشمل المنيو الرقمي، شاشة الكاشير السحابي (POS)، شاشة المطبخ (KDS)، وإدارة الطلبات بنسبة 0% عمولة على مبيعات المطعم.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">2. الاشتراكات والباقات</h2>
            <p>
              تتوفر باقة مجانية (Starter) وباقات مدفوعة (PRO وULTRA) بخصائص إضافية محددة. يتم تفعيل الاشتراكات المدفوعة لمدة متفق عليها ويمكن للإدارة تجديدها أو تعديلها حسب رغبة صاحب المطعم.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">3. مسؤولية المحتوى والطلبات</h2>
            <p>
              يتحمل صاحب المطعم المسؤولية الكاملة عن دقة الأسعار، الأصناف، بيانات التحويل المالي (إنستاباي / المحافظ الإلكترونية)، وتنفيذ طلبات عملائه وجودتها.
            </p>
          </section>

          <section className="space-y-2 text-sm text-zinc-300">
            <h2 className="text-base font-extrabold text-amber-300">4. الدعم الفني والتواصل</h2>
            <p>
              لأي استفسار تجاري أو تقني، يرجى التواصل عبر البريد الرسمي:{" "}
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
