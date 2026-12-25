import type { Metadata } from "next";
import { fetchTenantState } from "@/lib/supabaseRest";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const tenant = await fetchTenantState<{
    restaurant?: {
      nameAr?: string;
      taglineAr?: string;
      bannerUrl?: string;
      logoUrl?: string;
    };
  }>(slug).catch(() => null);

  const rest = tenant?.state?.restaurant;
  const title = rest?.nameAr ? `${rest.nameAr} — منيو سُفرة` : `منيو ${slug} — سُفرة`;
  const description =
    rest?.taglineAr || "تصفح المنيو واطلب مباشرة بـ 0% عمولة عبر منصة سُفرة";
  const customImage = rest?.bannerUrl || rest?.logoUrl;
  const ogImage = customImage || "/og-image.jpg?v=3";

  return {
    title,
    description,
    manifest: `/api/manifest?slug=${encodeURIComponent(slug)}`,
    openGraph: {
      title,
      description,
      type: "website",
      locale: "ar_EG",
      images: [{ url: ogImage }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [ogImage],
    },
  };
}

export default function MenuSlugLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
