import { NextRequest, NextResponse } from "next/server";
import { getGeminiModels } from "@/lib/aiRouter";
import { trackTenantUsage } from "@/lib/usageTracker";
import { insertSecurityEvent } from "@/lib/supabaseRest";
import { getRequestAuthContext } from "@/lib/adminAuth";
import { enforceServerPlanLimit } from "@/lib/planLimits";

interface ParsedDish {
  nameAr: string;
  descAr: string;
  price: number;
  categoryId: string;
  image: string;
}

const CATEGORY_DEFAULT_IMAGES: Record<string, string> = {
  grills: "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=800&q=80",
  sandwiches: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80",
  appetizers: "https://images.unsplash.com/photo-1541529086526-db283c563270?auto=format&fit=crop&w=800&q=80",
  drinks: "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80",
  desserts: "https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=800&q=80",
};
const DEFAULT_FOOD_IMG = CATEGORY_DEFAULT_IMAGES.grills;

function defaultImageForCategory(catId: string): string {
  return CATEGORY_DEFAULT_IMAGES[catId] || DEFAULT_FOOD_IMG;
}

function smartDishImage(nameAr: string, catId: string): string {
  const n = nameAr.toLowerCase();
  if (/برجر|burger|سماش/.test(n))
    return "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=800&q=80";
  if (/بيتزا|pizza|مارجريتا|بيبروني/.test(n))
    return "https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=800&q=80";
  if (/شاورما|shawarma|كريب|سندوتش|فاهيتا/.test(n))
    return "https://images.unsplash.com/photo-1529006557810-274b9b2fc783?auto=format&fit=crop&w=800&q=80";
  if (/كفتة|كباب|مشوي|ميكس|ريش|ستيك|لحم|طاجن/.test(n))
    return "https://images.unsplash.com/photo-1555939594-58d7cb561ad1?auto=format&fit=crop&w=800&q=80";
  if (/فراخ|دجاج|شيش|تندوري|بروست|chicken/.test(n))
    return "https://images.unsplash.com/photo-1598515214211-89d3c73ae83b?auto=format&fit=crop&w=800&q=80";
  if (/سمك|جمبري|سي فود|فيليه|سلمون|fish|shrimp/.test(n))
    return "https://images.unsplash.com/photo-1519708227418-c8fd9a32b7a2?auto=format&fit=crop&w=800&q=80";
  if (/بطاطس|فرايز|fries/.test(n))
    return "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=800&q=80";
  if (/سلطة|حمص|طحينة|بابا غنوج|مقبلات|شوربة/.test(n))
    return "https://images.unsplash.com/photo-1541529086526-db283c563270?auto=format&fit=crop&w=800&q=80";
  if (/قهوة|اسبريسو|لاتيه|كابتشينو|نسكافيه|coffee/.test(n))
    return "https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80";
  if (/شاي|كركديه|نعناع|ليمون|عصير|مانجو|فراولة|موهيتو|بيبسي|كولا/.test(n))
    return "https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80";
  if (/كنافة|أم علي|بسبوسة|كيك|وافل|كريب حلو|تشيز|أيس|حلو/.test(n))
    return "https://images.unsplash.com/photo-1551024506-0bccd828d307?auto=format&fit=crop&w=800&q=80";
  return defaultImageForCategory(catId);
}

function guessCategory(text: string): string {
  const t = text.toLowerCase();
  if (t.includes("مشوي") || t.includes("كفتة") || t.includes("كباب") || t.includes("فراخ") || t.includes("grill")) {
    return "grills";
  }
  if (t.includes("برجر") || t.includes("شاورما") || t.includes("سندوتش") || t.includes("كريب") || t.includes("burger")) {
    return "sandwiches";
  }
  if (t.includes("سلطة") || t.includes("بطاطس") || t.includes("مقبلات") || t.includes("حمص") || t.includes("طحينة")) {
    return "appetizers";
  }
  if (t.includes("عصير") || t.includes("كركديه") || t.includes("بيبسي") || t.includes("شاي") || t.includes("قهوة") || t.includes("ليمون")) {
    return "drinks";
  }
  if (t.includes("حلو") || t.includes("أم علي") || t.includes("كنافة") || t.includes("كيك") || t.includes("أيس")) {
    return "desserts";
  }
  return "grills";
}

function localParseMenuText(rawText: string): ParsedDish[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // Try JSON array first
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      if (Array.isArray(arr)) {
        return arr
          .map((row) => ({
            nameAr: String(row.nameAr || row.name || "صنف جديد"),
            descAr: String(row.descAr || row.description || "محضر طازجاً يومياً"),
            price: Number(row.price) || 100,
            categoryId: row.categoryId || guessCategory(String(row.category || row.nameAr || "")),
            image: String(row.image || DEFAULT_FOOD_IMG),
          }))
          .filter((d) => d.nameAr);
      }
    } catch {
      // fall through to line parser
    }
  }

  // Line-by-line / CSV parser
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 2 && !l.startsWith("name") && !l.startsWith("الاسم"));

  return lines.map((line) => {
    // Check if CSV (comma or semicolon separated)
    if (line.includes(",") || line.includes(";")) {
      const parts = line.split(/[,;]/).map((p) => p.trim());
      const nameAr = parts[0] || "صنف جديد";
      const priceMatch = (parts[1] || "").match(/\d+(\.\d+)?/);
      const price = priceMatch ? Number(priceMatch[0]) : 100;
      const catOrDesc = parts[2] || "";
      const descAr = parts[3] || catOrDesc || "محضر طازجاً يومياً";
      const catId = guessCategory(`${nameAr} ${catOrDesc}`);
      const image =
        parts[4]?.startsWith("http") || parts[4]?.startsWith("/")
          ? parts[4]
          : smartDishImage(nameAr, catId);
      return {
        nameAr,
        descAr,
        price,
        categoryId: catId,
        image,
      };
    }

    // Free-form line e.g. "طاجن لحمة بالبصل 240 ج.م"
    const priceMatch = line.match(/(\d+(?:\.\d+)?)/);
    const price = priceMatch ? Number(priceMatch[1]) : 120;
    const nameAr = line
      .replace(/(\d+(?:\.\d+)?)/g, "")
      .replace(/ج\.?م|egp|جنيه|-|:/gi, "")
      .trim();

    const catId = guessCategory(nameAr);
    return {
      nameAr: nameAr || "صنف مستورد",
      descAr: "تم استيراده تلقائياً — جاهز للتعديل",
      price,
      categoryId: catId,
      image: smartDishImage(nameAr, catId),
    };
  });
}

export async function POST(req: NextRequest) {
  let tenantSlugForLog: string | null = null;
  try {
    const { isAdmin, sessionSlug } = await getRequestAuthContext(req.headers.get("cookie"));
    if (!isAdmin && !sessionSlug) {
      return NextResponse.json(
        { items: [], message: "يجب تسجيل الدخول أولاً لاستخدام استيراد المنيو" },
        { status: 401 }
      );
    }

    const body = await req.json();
    const { rawText = "", imageBase64 = "", mimeType = "image/jpeg", tenantSlug } = body as {
      rawText?: string;
      imageBase64?: string;
      mimeType?: string;
      tenantSlug?: string;
    };
    const requestedSlug = tenantSlug ? String(tenantSlug).trim().toLowerCase() : null;
    if (!isAdmin && requestedSlug && requestedSlug !== sessionSlug) {
      return NextResponse.json(
        { items: [], message: "غير مصرح باستيراد منيو لمطعم آخر" },
        { status: 403 }
      );
    }
    tenantSlugForLog = requestedSlug || sessionSlug;

    if (!isAdmin && tenantSlugForLog) {
      const limitCheck = await enforceServerPlanLimit({
        slug: tenantSlugForLog,
        feature: "aiMenuImport",
        quotaType: "aiChat",
      });
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { items: [], planLimitExceeded: true, message: limitCheck.error },
          { status: 403 }
        );
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      if (imageBase64 && !rawText) {
        return NextResponse.json({
          items: [],
          needsApiKey: true,
          message:
            "لتحليل صور المنيو أو ملفات PDF تلقائياً، أضف GEMINI_API_KEY في .env.local — أو انسخ البرومبت الجاهز واستخرجه من ChatGPT/Gemini والصق النتيجة هنا!",
          source: "needs-key",
        });
      }
      return NextResponse.json({
        items: localParseMenuText(rawText),
        source: "local",
      });
    }

    const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [
      {
        text: `استخرج جميع أصناف الطعام والمشروبات من المدخلات التالية بصيغة JSON array فقط بدون markdown.
كل عنصر لازم يكون فيه:
{"nameAr": "اسم الصنف بالعربي", "descAr": "وصف مختصر", "price": 150, "categoryId": "grills|sandwiches|appetizers|drinks|desserts", "image": "رابط الصورة إن وجد أو فارغ"}`,
      },
    ];

    if (rawText) parts.push({ text: rawText });
    if (imageBase64) {
      parts.push({
        inlineData: {
          mimeType,
          data: imageBase64.replace(/^data:[^;]+;base64,/, ""),
        },
      });
    }

    let data: { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null = null;
    for (const model of getGeminiModels()) {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: "user", parts }],
            generationConfig: { responseMimeType: "application/json" },
          }),
        }
      );
      if (res.ok) {
        data = await res.json();
        break;
      }
      if (res.status === 401 || res.status === 403) break;
    }

    if (!data) {
      return NextResponse.json({ items: localParseMenuText(rawText), source: "local" });
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      return NextResponse.json({ items: localParseMenuText(rawText), source: "local" });
    }
    const parsed = JSON.parse(text);
    const items: ParsedDish[] = (Array.isArray(parsed) ? parsed : []).map((d) => {
      const nameAr = String(d.nameAr || "صنف جديد");
      const catId = d.categoryId || guessCategory(nameAr);
      return {
        nameAr,
        descAr: String(d.descAr || "محضر طازجاً"),
        price: Number(d.price) || 100,
        categoryId: catId,
        image:
          d.image && String(d.image).startsWith("http")
            ? String(d.image)
            : smartDishImage(nameAr, catId),
      };
    });

    if (body?.tenantSlug) {
      trackTenantUsage(String(body.tenantSlug), "aiImages", 1).catch(() => {});
    }
    return NextResponse.json({ items, source: "gemini" });
  } catch (err) {
    if (tenantSlugForLog !== "nile-grill") {
      try {
        await insertSecurityEvent({
          id: `tel-import_fail-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          tenantSlug: tenantSlugForLog,
          eventType: "import_fail",
          details: JSON.stringify({
            stage: "import-menu",
            code: err instanceof Error ? err.name : "IMPORT_ERROR",
            ts: Date.now(),
          }),
        });
      } catch {
        // non-blocking telemetry
      }
    }
    return NextResponse.json({ items: [], source: "error" }, { status: 400 });
  }
}
