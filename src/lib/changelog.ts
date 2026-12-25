export interface ChangelogEntry {
  version: string;
  date: string;
  highlights: string[];
}

export const APP_CHANGELOG: ChangelogEntry[] = [
  {
    version: "1.0.0",
    date: "2026-12-25",
    highlights: [
      "نظام الكاشير الأوفلاين: حفظ الطلبات تلقائياً برقم فريد ومزامنتها بالترتيب عند عودة الإنترنت دون فقدان تعديلات المنيو.",
      "رفع الصور السحابي عبر Cloudinary مع ضغط ذكي تلقائي لتقليل استهلاك البيانات.",
      "توجيه ذكي حسب الدور وتفعيل فوري لباقة Starter مع متابعة طلبات الترقية من لوحة التحكم.",
    ],
  },
];
