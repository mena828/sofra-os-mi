import { NextResponse } from "next/server";
import { fetchTenantState } from "@/lib/supabaseRest";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const slug = (searchParams.get("slug") || "").trim();
  const screen = (searchParams.get("screen") || "").trim();

  let name = "سُفرة | SofraOS";
  let shortName = "SofraOS";
  let startUrl = "/";
  let scope = "/";
  let id = "/";

  if (slug) {
    startUrl = `/m/${encodeURIComponent(slug)}`;
    scope = `/m/${encodeURIComponent(slug)}`;
    id = `/m/${encodeURIComponent(slug)}`;
    const tenant = await fetchTenantState<{ restaurant?: { nameAr?: string } }>(slug);
    const restName = tenant?.state?.restaurant?.nameAr;
    if (restName) {
      name = `${restName} — منيو سُفرة`;
      shortName = restName.slice(0, 14);
    } else {
      name = `منيو ${slug} — سُفرة`;
      shortName = slug.slice(0, 14);
    }
  } else if (screen === "pos") {
    name = "سُفرة POS — الكاشير السحابي";
    shortName = "سُفرة POS";
    startUrl = "/pos";
    scope = "/pos";
    id = "/pos";
  } else if (screen === "dashboard") {
    name = "سُفرة — لوحة تحكم المدير";
    shortName = "إدارة سُفرة";
    startUrl = "/dashboard";
    scope = "/dashboard";
    id = "/dashboard";
  } else if (screen === "kds") {
    name = "سُفرة KDS — شاشة المطبخ";
    shortName = "مطبخ سُفرة";
    startUrl = "/kds";
    scope = "/kds";
    id = "/kds";
  } else if (screen === "queue") {
    name = "سُفرة Queue — شاشة الانتظار";
    shortName = "انتظار سُفرة";
    startUrl = "/queue";
    scope = "/queue";
    id = "/queue";
  } else if (screen === "admin") {
    name = "سُفرة — لوحة تحكم المطور";
    shortName = "Sofra Admin";
    startUrl = "/admin";
    scope = "/";
    id = "/admin";
  }

  const manifest = {
    id,
    name,
    short_name: shortName,
    description: "نظام إدارة المطاعم والكافيهات والمنيو الذكي — سُفرة SofraOS",
    start_url: startUrl,
    scope,
    display: "standalone",
    orientation: "any",
    background_color: "#09090b",
    theme_color: "#09090b",
    dir: "rtl",
    lang: "ar",
    icons: [
      {
        src: "/icons/icon-192.png?v=2",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png?v=2",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return NextResponse.json(manifest, {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
