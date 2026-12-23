import { NextRequest, NextResponse } from "next/server";
import { MenuItem } from "@/lib/types";

interface AiRequestBody {
  message: string;
  restaurantName: string;
  menuItems: MenuItem[];
  history?: { role: "user" | "bot"; text: string }[];
}

function localFallbackReply(message: string, menuItems: MenuItem[]) {
  const q = message.toLowerCase().trim();
  let reply = "";
  let recommendedIds: string[] = [];
  let learnedPref = "";

  const isIdentityOrGreeting =
    /(اسمك|اسمي|مين انت|انت مين|إنت مين|بتعمل ايه|بتعمل إيه|ازيك|إزيك|اهلا|أهلا|سلام|هاي|مرحبا|صباح|مساء|عامل ايه|عامل إيه|شكرا|شكراً|تسلم)/i.test(
      q
    );

  if (isIdentityOrGreeting && !/(عايز|أكل|اكل|طلب|اطلب|أطلب|مشوي|برجر|عصير|سندوتش|جوعان|جعان)/i.test(q)) {
    if (/(اسمك|مين انت|انت مين|إنت مين)/i.test(q)) {
      reply =
        "أنا «سُفرة AI» المساعد الذكي للمطعم! موجود هنا عشان أساعدك تختار أحلى أكل من المنيو على ذوقك. تحب تاكل أو تشرب إيه النهاردة؟";
    } else if (/(بتعمل ايه|بتعمل إيه)/i.test(q)) {
      reply =
        "بساعدك تلاقي أسرع وأحلى ترشيحات من المنيو على حسب مزاجك — قولي نفسك في مشويات، برجر، حاجة سبايسي، ولا عصير منعش؟";
    } else if (/(شكرا|شكراً|تسلم)/i.test(q)) {
      reply = "العفو يا فندم! تحت أمرك في أي وقت — لو احتجت أي ترشيح من المنيو قولي فوراً.";
    } else {
      reply = "أهلاً بيك يا فندم! نورتنا. قولي نفسك في إيه النهاردة (مشويات، سبايسي، جبنة، أو عصير) وأنا أرشحلك أحلى حاجة.";
    }
    return { reply, recommendedIds: [], learnedPref, source: "local" };
  }

  if (q.includes("حرش") || q.includes("سبايسي") || q.includes("شط") || q.includes("مقبلات")) {
    learnedPref = "أكل حرش ومقبلات";
    recommendedIds = ["m4", "m5", "m6"];
    reply =
      "فهمت مزاجك! لو عايز حاجة حرشة وتفتح النفس، أنصحك بشاورما اللحم عالفحم مع المخلل أو بطاطس الهالبينو والجبنة، ومعاهم طبق المقبلات الشرقي:";
  } else if (q.includes("تبظ") || q.includes("جبن") || q.includes("برجر") || q.includes("بطاطس")) {
    learnedPref = "غرقان جبنة وصوصات";
    recommendedIds = ["m3", "m5"];
    reply =
      "يا سيدي على المزاج العالي! أحلى حاجة بتبظ جبنة سايحة عندنا هي السماش برجر دبل شيدر وبطاطس سُفرة بالجبنة والهالبينو:";
  } else if (q.includes("مشوي") || q.includes("لحم") || q.includes("فحم") || q.includes("كفتة")) {
    learnedPref = "مشويات على الفحم";
    recommendedIds = ["m1", "m2"];
    reply = "أصل المشويات في أسوان عندنا! رشحتلك أقوى أطباق الفحم الطازة:";
  } else if (q.includes("حلو") || q.includes("تحلي") || q.includes("أم علي")) {
    learnedPref = "حلويات شرقية";
    recommendedIds = ["m9"];
    reply = "مفيش أحلى من طاجن أم علي الساخن بالمكسرات والقشطة يختم الأكلة:";
  } else if (q.includes("عصير") || q.includes("مشروب") || q.includes("منعش") || q.includes("برد")) {
    learnedPref = "مشروبات مثلجة";
    recommendedIds = ["m7", "m8"];
    reply = "الجو محتاج حاجة تروّي! جرب الكركديه الأسواني المثلج أو الليمون نعناع الفريش:";
  } else if (q.includes("رخيص") || q.includes("اقتصاد") || q.includes("150") || q.includes("100")) {
    learnedPref = "خيارات اقتصادية";
    recommendedIds = menuItems.filter((m) => m.available && m.price <= 140).map((m) => m.id);
    reply = "عملتلك اختيارات ممتازة وسعرها حنين جداً:";
  } else {
    recommendedIds = menuItems.filter((m) => m.available && m.isPopular).map((m) => m.id);
    reply = "بناءً على طلبات العملاء عندنا، دي أكتر أطباق بتتشكر وبتتباع النهاردة:";
  }

  return { reply, recommendedIds: recommendedIds.slice(0, 2), learnedPref, source: "local" };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AiRequestBody;
    const { message, restaurantName, menuItems, history = [] } = body;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(localFallbackReply(message, menuItems));
    }

    const availableMenu = menuItems
      .filter((m) => m.available)
      .map((m) => `- ID:${m.id} | ${m.nameAr} (${m.price} ج.م): ${m.descAr}`)
      .join("\n");

    const systemInstruction = `أنت "سُفرة AI" المساعد الذكي الودود لمطعم "${restaurantName}".
تتكلم باللهجة المصرية العامية الذكية والمختصرة والطبيعية.
دي قائمة الأصناف المتاحة حالياً:
${availableMenu}

قواعد مهمة:
1. لو العميل بيسأل سؤال عام أو بيسلم أو بيسأل عن اسمك أو وظيفتك (مثل: "انت اسمك ايه"، "انت مين"، "ازيك"، "بتعمل ايه")، رد عليه بلطف وذكاء بالعامية المصرية وعرّفه بنفسك كـ "سُفرة AI" مساعد المطعم، وخلي "recommendedIds" فاضية [] ومتعرضش أطباق غصب عنه.
2. لو العميل بيسأل عن أكل أو شرب أو بيطلب ترشيح، اختار 1 إلى 2 صنف فقط من الـ IDs الموجودة في القائمة تناسب طلبه.

رد دائماً بصيغة JSON فقط بدون markdown بهذا الشكل:
{"reply": "ردك بالعامية المصرية", "recommendedIds": [], "learnedPref": ""}`;

    const contents = [
      ...history.slice(-6).map((h) => ({
        role: h.role === "user" ? "user" : "model",
        parts: [{ text: h.text }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: {
            temperature: 0.7,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json(localFallbackReply(message, menuItems));
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return NextResponse.json(localFallbackReply(message, menuItems));
    }

    const parsed = JSON.parse(rawText);
    return NextResponse.json({
      reply: parsed.reply || "اتفضل ترشيحاتي ليك:",
      recommendedIds: Array.isArray(parsed.recommendedIds) ? parsed.recommendedIds.slice(0, 2) : [],
      learnedPref: parsed.learnedPref || "",
      source: "gemini",
    });
  } catch {
    return NextResponse.json({
      reply: "حصلت مشكلة بسيطة، جرب تسألني تاني!",
      recommendedIds: [],
      learnedPref: "",
      source: "fallback",
    });
  }
}
