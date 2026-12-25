import React from "react";
import Link from "next/link";
import { SofraBrandLogo, SofraWordmark } from "@/components/SofraWordmark";
import { VersionBadge } from "@/components/VersionBadge";
import { ArrowRight, ShieldCheck, Lock, Database, MapPin, Mail, FileText } from "lucide-react";

const PRIVACY_SECTIONS = [
  {
    num: "01",
    icon: ShieldCheck,
    title: "البيانات التي تجمعها المنصة ونطاق استخدامها",
    body: "تجمع منصة «سُفرة | SofraOS» الحد الأدنى من البيانات اللازمة لتشغيل حساب المطعم وتقديم الخدمة بكفاءة: اسم المطعم، اسم المدير المسؤول، رقم الهاتف، البريد الإلكتروني، وإعدادات التشغيل الخاصة بالمنيو والطلبات. عند استخدام تسجيل الدخول عبر Google (OAuth 2.0)، تقتصر الصلاحيات المطلوبة على الاسم الأساسي والبريد الإلكتروني وصورة الملف الشخصي للتحقق من الهوية، حفظ سجل محادثات المساعد الذكي، ومنع الاستخدام العشوائي.",
  },
  {
    num: "02",
    icon: Lock,
    title: "أمان الحسابات وتشفير الجلسات",
    body: "يتم تشفير كلمات مرور أصحاب المطاعم باستخدام خوارزمية scrypt الآمنة مع Salt عشوائي فريد لكل حساب، ولا يتم تخزين كلمات المرور كنص واضح مطلقاً. كما تُؤمّن جلسات الإدارة والمزامنة عبر ملفات تعريف ارتباط موقعة (HttpOnly HMAC-SHA256) وتُرسل أكواد التحقق (OTP) عبر توقيعات زمنية مؤقتة تنتهي صلاحيتها تلقائياً خلال 10 دقائق دون تخزينها في قاعدة البيانات.",
  },
  {
    num: "03",
    icon: Database,
    title: "البنية السحابية ومعالجات البيانات المعتمدون",
    body: "تعتمد المنصة على مزودي بنية تحتية عالميين وفق أعلى معايير الحماية: Supabase لاستضافة قاعدة البيانات والمصادقة، Vercel لتشغيل الخوادم السحابية، Google Gemini API لمعالجة أوامر الذكاء الاصطناعي وتحليل المنيو (دون استخدام بيانات مطعمك لتدريب نماذج عامة)، وBrevo لإرسال إشعارات الأمان ورسائل التحقق.",
  },
  {
    num: "04",
    icon: MapPin,
    title: "بيانات الموقع الجغرافي (GPS) وإشعار دخول الإدارة",
    body: "عند تفعيل المطعم لخاصية التحقق الجغرافي لطلبات الصالة (Geofencing) أو تقدير مسافة التوصيل، تُستخدم إحداثيات الموقع لحظياً داخل المتصفح لحساب المسافة بالمتر أو الكيلومتر فقط، ولا يتم بيعها أو مشاركتها مع أي جهات إعلانية، كما لا تُطبع الإحداثيات على فواتير الكاشير. بالنسبة لحسابات الإدارة العليا (/admin)، يتطلب الدخول تفعيل الموقع الجغرافي (GPS) وملفات تعريف ارتباط الجلسة (HttpOnly Cookies) لحماية المنصة ومنع الدخول غير المصرح به.",
  },
  {
    num: "05",
    icon: Mail,
    title: "الاحتفاظ بإيصالات الدفع وسجلات الـ POS وحقوقك",
    body: "تحتفظ المنصة ببيانات المطعم وسجلات الكاشير (POS) والورديات طوال فترة نشاط الحساب، بينما تُحذف صور إيصالات التحويل المالي تلقائياً بعد انتهاء مدة الاحتفاظ المحددة من الإدارة (افتراضياً 7 إلى 30 يوماً بعد المراجعة) مع الإبقاء على السجل المحاسبي المرجعي. يحق لصاحب المطعم طلب تصدير بياناته أو حذف حسابه عبر واتساب الدعم 01282892924 أو البريد الرسمي.",
  },
  {
    num: "06",
    icon: FileText,
    title: "الطبيعة التشغيلية للإيصالات (غير معتمدة ضريبياً — ETA)",
    body: "الإيصالات والفواتير الصادرة من منصة «سُفرة | SofraOS» هي إيصالات تشغيلية داخلية لخدمة المطعم وعملائه فقط، وليست فاتورة إلكترونية أو إيصالاً إلكترونياً ضريبياً معتمداً من مصلحة الضرائب المصرية (ETA). يظل صاحب المطعم مسؤولاً بشكل منفرد عن التزاماته الضريبية وإصدار الفواتير الضريبية المعتمدة عبر منظومة الضرائب عند خضوعه لها.",
  },
];

export default function PrivacyPolicyPage() {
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
      <div className="pointer-events-none fixed top-0 right-1/4 h-80 w-80 rounded-full bg-emerald-500/10 blur-[120px]" />

      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#08090D]/90 backdrop-blur-2xl">
        <div className="mx-auto max-w-5xl px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3">
            <SofraBrandLogo className="h-9 w-9" />
            <SofraWordmark className="text-lg" />
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/terms"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-bold text-zinc-300 hover:text-white transition"
            >
              <FileText className="h-3.5 w-3.5 text-amber-400" />
              الشروط والأحكام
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
        <div className="rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-emerald-500/[0.08] via-[#0D1017] to-[#08090D] p-6 sm:p-10 space-y-4 shadow-[0_24px_60px_rgba(0,0,0,0.6)]">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-black text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            وثيقة الخصوصية وحماية البيانات
          </span>
          <h1 className="text-2xl sm:text-4xl font-black text-white">
            سياسة الخصوصية — سُفرة | SofraOS
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 max-w-2xl leading-relaxed">
            تلتزم منصة «سُفرة | SofraOS» بحماية خصوصية أصحاب المطاعم وعملائهم وفق أعلى معايير الأمان السحابي والشفافية الكاملة في جمع البيانات ومعالجتها.
          </p>
          <p className="text-[11px] font-mono text-zinc-500">
            Effective Date: December 2026 • Contact: sofraos.support@gmail.com
          </p>
        </div>

        <div className="grid gap-4">
          {PRIVACY_SECTIONS.map((sec) => {
            const Icon = sec.icon;
            return (
              <section
                key={sec.num}
                className="rounded-2xl border border-white/10 bg-[#0D1017]/90 p-5 sm:p-6 space-y-2.5 hover:border-emerald-500/30 transition"
              >
                <div className="flex items-center gap-3">
                  <span className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-xs font-black text-emerald-300">
                    {sec.num}
                  </span>
                  <Icon className="h-4 w-4 text-emerald-400 shrink-0" />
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
              للاستفسار عن الخصوصية أو طلب حذف البيانات — واتساب الدعم:{" "}
              <a
                href="https://wa.me/201282892924"
                target="_blank"
                rel="noopener noreferrer"
                className="text-emerald-300 font-bold underline"
                dir="ltr"
              >
                01282892924
              </a>{" "}
              •{" "}
              <a href="mailto:sofraos.support@gmail.com" className="text-emerald-300 font-bold underline" dir="ltr">
                sofraos.support@gmail.com
              </a>
            </span>
            <Link href="/terms" className="text-amber-300 font-bold hover:underline">
              الانتقال إلى الشروط والأحكام ←
            </Link>
            <VersionBadge inline />
          </div>
          <p className="text-[11px] text-amber-300/80 border-t border-white/10 pt-2.5">
            ملاحظة تشغيلية: هذه الوثيقة مخصصة للمراجعة النهائية من المالك والمستشار القانوني قبل التأسيس الرسمي للشركة.
          </p>
        </footer>
      </main>
    </div>
  );
}
