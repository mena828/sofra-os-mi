# Domain Launch & SEO Scaling Checklist (SofraOS)

هذا الملف مرجع دائم لخطوات ربط الدومين الخاص والتوسع لأكتر من 20 مطعم/كافيه بدون خسارة أرشفة جوجل أو كسر روابط الـ QR المطبوعة.

---

## 1. الإعدادات الموجودة حالياً في الكود
- `src/app/layout.tsx`:
  - يقرأ رابط الموقع من `NEXT_PUBLIC_SITE_URL` (والافتراضي حالياً `https://sofra-os-mi.vercel.app`).
  - يحتوي على `SOFRA_JSON_LD` (`SoftwareApplication` + `alternateName` بكل صيغ الاسم: سفرة، سُفرة، سفرة أو إس، سوفرا او اس، سفرة أو إس مي، سوفرا او اس مي، SofraOS، SofraOS MI).
  - يدعم كود التحقق من جوجل عبر `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`.
- `src/app/robots.ts`:
  - يسمح بأرشفة `/` و `/m/`.
  - يمنع أرشفة صفحات التشغيل الداخلية: `/dashboard`, `/pos`, `/kds`, `/queue`, `/admin`, `/api/`.
- `src/app/sitemap.ts`:
  - يولّد `sitemap.xml` لرابط `NEXT_PUBLIC_SITE_URL`.

---

## 2. خطوات عند شراء الدومين الخاص (مثل `sofraos.com`)

### أ. في Vercel Dashboard
- [ ] إضافة الدومين الجديد في **Project Settings -> Domains** وتعيينه كـ **Primary Domain**.
- [ ] تفعيل **Redirect** من `sofra-os-mi.vercel.app` إلى الدومين الجديد (301/308) — **ممنوع حذف** `sofra-os-mi.vercel.app` من المشروع لو في أي QR Code مطبوع كان بيستخدمه.
- [ ] إضافة/تحديث المتغير في **Environment Variables**:
  - `NEXT_PUBLIC_SITE_URL=https://yourdomain.com` (بدون `/` في الآخر).
- [ ] عمل **Redeploy** للمشروع عشان `layout.tsx` و `robots.ts` و `sitemap.ts` ياخدوا الرابط الجديد.

### ب. في الكود (اختياري لكن مستحب)
- [ ] تحديث القيمة الافتراضية (Fallback) من `https://sofra-os-mi.vercel.app` إلى الدومين الجديد في:
  - `src/app/layout.tsx`
  - `src/app/robots.ts`
  - `src/app/sitemap.ts`
  - وأي أماكن أخرى ثابتة للرابط في المشروع (مثل `manifest.json` أو روابط المشاركة إن وجدت).

### ج. في Google Search Console
- [ ] إضافة الدومين الجديد كـ **Domain property** (أو URL prefix) وإثبات الملكية عبر DNS أو `NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION`.
- [ ] إرسال `https://yourdomain.com/sitemap.xml` في قسم **Sitemaps**.
- [ ] لو كان رابط `.vercel.app` متأرشف فعلاً، استخدام أداة **Change of Address** في Search Console لربط القديم بالجديد.

---

## 3. خطوات عند التوسع لـ +20 مطعم وكافيه
- [ ] **QR Codes الطاولات:** التأكد إن طباعة الـ QR لأي مطعم بتستخدم الدومين الرسمي النهائي (أو أن `.vercel.app` معمول له Redirect دائم).
- [ ] **Sitemap ديناميكي لصفحات المنيو:** تحديث `src/app/sitemap.ts` ليقرأ `slug` المطاعم النشطة من قاعدة البيانات ويضيف روابط `/m/[slug]` تلقائياً لو حابب منيوهات المطاعم تظهر في بحث جوجل.
- [ ] **Metadata مخصصة لكل مطعم:** التأكد إن `src/app/m/[slug]/layout.tsx` يولّد `title` و `description` باسم كل مطعم على حدة.
