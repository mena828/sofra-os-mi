import React from "react";
import Link from "next/link";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import { VersionBadge } from "@/components/VersionBadge";
import { ArrowRight, FileText, Scale, CreditCard, ShieldAlert, Cpu, ShieldCheck } from "lucide-react";

const TERMS_SECTIONS = [
  {
    num: "01",
    icon: FileText,
    title: "نطاق الخدمة والترخيص البرمجي (SaaS)",
    body: "توفر منصة «سُفرة | SofraOS» ترخيص استخدام سحابي غير حصري لإدارة المنيو الرقمي، شاشة الكاشير السحابي (POS)، شاشة المطبخ (KDS)، وشاشة انتظار العملاء بنسبة 0% عمولة على مبيعات المطعم. تظل كافة حقوق الملكية الفكرية، الشيفرة البرمجية، التصميمات، والعلامة التجارية مملوكة بالكامل لمطور ومالك منصة سُفرة.",
  },
  {
    num: "02",
    icon: CreditCard,
    title: "الباقات، الاشتراكات، التجديد والإلغاء",
    body: "تتيح المنصة باقة مجانية (Starter) بحدود تشغيلية معلنة، وباقات مدفوعة (PRO وULTRA) بمزايا متقدمة. يتم تفعيل الاشتراك المدفوع فور تأكيد التحويل المالي للمدة المتفق عليها، ولا تُفرض أي رسوم خفية أو نسب مئوية على الفواتير. يمكن لصاحب المطعم إلغاء التجديد التلقائي في أي وقت قبل نهاية الدورة، وتظل الباقة فعالة حتى نهاية الفترة المدفوعة، ولا تُرد المبالغ بعد التفعيل الفعلي إلا في حال تعذر تقديم الخدمة تقنياً. كما يحق للمنصة تعليق الحساب مؤقتاً عند انتهاء مدة الاشتراك أو مخالفة شروط الاستخدام.",
  },
  {
    num: "03",
    icon: ShieldAlert,
    title: "مسؤولية المطعم وإخلاء المسؤولية التشغيلية",
    body: "يُعد صاحب المطعم (التاجر) المسؤول الوحيد والمباشر أمام عملائه والجهات المختصة عن دقة الأسعار، جودة وسلامة الأغذية والمشروبات، الضرائب والرسوم المطبقة، بيانات التحويل المالي (إنستاباي / المحافظ الإلكترونية)، وتوصيل الطلبات. توفر «سُفرة» البنية التقنية ولا تتحمل أي مسؤولية قانونية أو مالية عن النزاعات التجارية بين المطعم وعملائه، أو عن حسابات التوصيل التقديرية أو انقطاع الإنترنت أو الكهرباء أو أعطال الطابعات لدى المطعم.",
  },
  {
    num: "04",
    icon: Cpu,
    title: "حدود المسؤولية وتوفر الخدمة (SLA & Force Majeure)",
    body: "تُسلم المنصة «كما هي» (AS IS) مع التزامنا المستمر بالصيانة والتحديث. في جميع الأحوال، لا يتجاوز الحد الأقصى لمسؤولية المنصة عن أي مطالبة قيمة آخر اشتراك شهري مدفوع من قِبل المطعم، ولا تتحمل المنصة أي أضرار غير مباشرة أو خسارة أرباح ناتجة عن أعطال مزودي الإنترنت أو الخدمات السحابية الخارجية أو القوة القاهرة.",
  },
  {
    num: "05",
    icon: Scale,
    title: "الاستخدام المقبول وإنهاء الحساب",
    body: "يُحظر استخدام المنصة في أي نشاط مخالف للقانون أو إرسال طلبات وهمية أو محاولة اختراق أو استغلال موارد الذكاء الاصطناعي بشكل آلي (Spam). وتخضع هذه الشروط لقوانين جمهورية مصر العربية، وللمنصة الحق في تحديث هذه البنود مع إشعار المستخدمين عبر لوحة التحكم.",
  },
  {
    num: "06",
    icon: FileText,
    title: "إخلاء المسؤولية الضريبية (إيصالات تشغيلية غير ضريبية — ETA)",
    body: "يُقر صاحب المطعم والمستخدم بأن كافة الإيصالات الصادرة عبر نظام «سُفرة | SofraOS» هي إيصالات تشغيلية داخلية (Internal Operational Receipts) ولا تُعد بأي حال فاتورة إلكترونية أو إيصالاً إلكترونياً ضريبياً معتمداً من مصلحة الضرائب المصرية (ETA)، ويتحمل المطعم وحده مسؤولية التسجيل والربط الضريبي وإصدار الإيصالات الضريبية الرسمية متى انطبقت عليه القوانين الضريبية.",
  },
];

export default function TermsOfServicePage() {
  return (
    <div className="min-h-screen bg-[#06070B] text-zinc-100 relative overflow-x-clip">
      <div
        className="pointer-events-none fixed inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.04) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.04) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div className="pointer-events-none fixed top-0 left-1/4 h-80 w-80 rounded-full bg-amber-500/10 blur-[120px]" />

      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08090D]/90 backdrop-blur-2xl">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3">
            <SofraBrandLogo className="h-9 w-9" />
            <SofraWordmark className="text-lg" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/privacy"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-zinc-300 hover:text-white transition"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
              سياسة الخصوصية
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-zinc-950 hover:brightness-110 transition"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              الرئيسية
            </Link>
          </div>
        </div>
      </header>

      <main className="relative mx-auto max-w-5xl px-4 sm:px-6 py-10 sm:py-14 space-y-8">
        <div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-amber-500/[0.08] via-[#0D1017] to-[#08090D] p-6 sm:p-10 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/15 px-3 py-1 text-[11px] font-black text-amber-300">
            <Scale className="h-3.5 w-3.5" />
            اتفاقية الاستخدام وإخلاء المسؤولية التجارية
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-white">
            الشروط والأحكام — سُفرة | SofraOS
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
            تنظم هذه الاتفاقية العلاقة القانونية والتجارية بين منصة «سُفرة | SofraOS» وأصحاب المطاعم والمستخدمين بما يضمن حقوق المنصة ويحدد مسؤوليات كل طرف بوضوح تام.
          </p>
          <p className="text-[11px] font-mono text-zinc-500">
            Effective Date: December 2026 • Jurisdiction: Arab Republic of Egypt
          </p>
        </div>

        <div className="grid gap-4">
          {TERMS_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <section
                key={sec.num}
                className="rounded-2xl border border-white/10 bg-[#0D1017]/90 p-5 sm:p-6 space-y-2.5 hover:border-amber-500/30 transition"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-2.5 py-1 font-mono text-xs font-black text-amber-300">
                    {sec.num}
                  </span>
                  <Icon className="h-4 w-4 text-amber-400 shrink-0" />
                  <h2 className="text-sm sm:text-base font-black text-white">{sec.title}</h2>
                </div>
                <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed pr-1">{sec.body}</p>
              </section>
            );
          })}
        </div>

        <footer className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 flex flex-col gap-3 text-xs text-zinc-400">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            <span>
              للاستفسارات القانونية أو الدعم التجاري — واتساب الدعم:{" "}
              <a
                href="https://wa.me/201282892924"
                target="_blank"
                rel="noopener noreferrer"
                className="text-amber-300 font-bold underline"
                dir="ltr"
              >
                01282892924
              </a>{" "}
              •{" "}
              <a href="mailto:sofraos.support@gmail.com" className="text-amber-300 font-bold underline" dir="ltr">
                sofraos.support@gmail.com
              </a>
            </span>
            <Link href="/privacy" className="text-emerald-300 font-bold hover:underline">
              الانتقال إلى سياسة الخصوصية ←
            </Link>
            <VersionBadge inline />
          </div>
          <p className="text-[11px] text-amber-300/80 border-t border-white/10 pt-2.5">
            ملاحظة تشغيلية: هذه البنود مخصصة للمراجعة النهائية من المالك والمستشار القانوني قبل التأسيس الرسمي للشركة.
          </p>
        </footer>
      </main>
    </div>
  );
}
