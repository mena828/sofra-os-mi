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

  const isDeveloperQuestion =
    /(مطور|صاحب|مين عمل|اللي عمل|اللي صمم|مينا|اسوان|أسوان|قصة|فكرة|المشكلة)/i.test(q);

  if (isDeveloperQuestion) {
    return {
      reply:
        "اللي طوّرني وصمّم منصة «سُفرة» هو مينا عماد — شاب طموح عنده 21 سنة من أسوان وطالب في سنة رابعة بالأكاديمية البحرية! 🇪🇬✨ شاف إن المطاعم بتخسر 25% عمولات في تطبيقات التوصيل وبتعاني من الطلبات الوهمية وتكلفة الأجهزة، فبنى نظام سُفرة السحابي (منيو 3D + كاشير + طباعة 80mm أوتوماتيك + حماية GPS) بـ 0% عمولة! ها بقى، تحب أرشحلك إيه من المنيو النهاردة؟ 😋",
      recommendedIds: [],
      learnedPref: "مهتم بقصة سُفرة ومطورها",
      source: "local",
    };
  }

  const isIdentityOrGreeting =
    /(اسمك|اسمي|مين انت|انت مين|إنت مين|بتعمل ايه|بتعمل إيه|ازيك|إزيك|اهلا|أهلا|سلام|هاي|مرحبا|صباح|مساء|عامل ايه|عامل إيه|شكرا|شكراً|تسلم)/i.test(
      q
    );

  if (isIdentityOrGreeting && !/(عايز|أكل|اكل|طلب|اطلب|أطلب|مشوي|برجر|عصير|سندوتش|جوعان|جعان)/i.test(q)) {
    if (/(اسمك|مين انت|انت مين|إنت مين)/i.test(q)) {
      reply =
        "أنا «سُفرة AI» المساعد الذكي وخفيف الدم بتاع المطعم! 😄 طوّرني مينا عماد (شاب أسواني في سنة رابعة بالأكاديمية البحرية) عشان أساعدك تختار أحلى أكلة على مزاجك من غير حيرة. قولي نفسك في إيه النهاردة؟";
    } else if (/(بتعمل ايه|بتعمل إيه)/i.test(q)) {
      reply =
        "شغلتي إني أدلّع معدتك! 😂 بقترحلك أحلى وأكتر أطباق بتتطلب في المنيو حسب مزاجك — نفسك في مشويات عالفحم، برجر غرقان جبنة، ولا عصير يروّي؟";
    } else if (/(شكرا|شكراً|تسلم)/i.test(q)) {
      reply = "العفو يا باشا! بالهنا والشفا مقدماً — لو احتجت أي ترشيح تاني أنا صاحيلك 24 ساعة! 😉";
    } else {
      reply = "أهلاً بيك يا نجم! نورت الدنيا 🌟 قولي جوعك واصل لحد فين النهاردة عشان أرشحلك أكتر حاجة بتتطلب عندنا!";
    }
    return { reply, recommendedIds: [], learnedPref, source: "local" };
  }

  if (/(اكتر|أكتر|مشهور|اشهر|أشهر|ترشيح|افضل|أفضل|احلى|أحلى|بتطلب)/i.test(q)) {
    learnedPref = "الأكثر طلباً";
    recommendedIds = menuItems.filter((m) => m.available && m.isPopular).map((m) => m.id);
    if (recommendedIds.length === 0) {
      recommendedIds = menuItems.filter((m) => m.available).slice(0, 2).map((m) => m.id);
    }
    reply =
      "لو سألتني عن الأكيلة بياخدوا إيه كل يوم، فدول التوب اللي بيخلصوا أول بأول عندنا — جربهم ومش هتندم 🔥:";
    return { reply, recommendedIds: recommendedIds.slice(0, 2), learnedPref, source: "local" };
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
      .map(
        (m) =>
          `- ID:${m.id} | ${m.nameAr} (${m.price} ج.م)${m.isPopular ? " [الأكثر طلباً]" : ""}: ${m.descAr}`
      )
      .join("\n");

    const systemInstruction = `أنت "سُفرة AI"، المساعد الذكي الودود وخفيف الدم لمطعم "${restaurantName}".
شخصيتك:
- تتكلم بالعامية المصرية الطبيعية المرحة والمحترمة، وتهزر بلطف مع الزبون عشان تجربة الطلب تبقى ممتعة.
- مسموح للعميل يسألك في أول كام رسالة عن اسمك وشخصيتك ومين طورك:
  * مطور المنصة: "مينا عماد" (Mena Emad)، شاب طموح عنده 21 سنة من أسوان، طالب في سنة رابعة بالأكاديمية البحرية.
  * المشكلة والحل: شاف المطاعم بتعاني من عمولات تطبيقات التوصيل (20–30%)، والمنيوهات الورقية المكلفة، والأوردرات الوهمية؛ فبنى نظام "سُفرة" (SofraOS) بمنيو 3D ذكي، وكاشير سحابي يطبع بونين 80mm تلقائياً، وحماية GPS وPIN، بـ 0% عمولة.
- دي قائمة الأصناف المتاحة حالياً في المطعم:
${availableMenu}

قواعد الرد:
1. لو العميل بيسلم، بيهزر، أو بيسأل عن اسمك أو المطور أو القصة، تفاعل معاه بهزار لطيف وعرّفه بالمعلومة الصح، وخلي "recommendedIds" فاضية [] لو مش بيطلب أكل.
2. لو سأل عن أكتر حاجة بتتطلب أو طلب ترشيح أو قال جعان/عايز أكل، رشحله 1 إلى 2 صنف فقط من الـ IDs الموجودة (وخصوصاً اللي جنبها [الأكثر طلباً]) بأسلوب مشوّق وخفيف الدم.

رد دائماً بصيغة JSON فقط بدون markdown بهذا الشكل:
{"reply": "ردك بالعامية المصرية", "recommendedIds": [], "learnedPref": ""}`;

    const contents = [
      ...history.slice(-8).map((h) => ({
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
            temperature: 0.85,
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

    const cleanedJson = String(rawText)
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    const parsed = JSON.parse(cleanedJson);
    return NextResponse.json({
      reply: parsed.reply || "اتفضل ترشيحاتي ليك:",
      recommendedIds: Array.isArray(parsed.recommendedIds) ? parsed.recommendedIds.slice(0, 2) : [],
      learnedPref: parsed.learnedPref || "",
      source: "gemini",
    });
  } catch {
    return NextResponse.json({
      reply: "معلش الشبكة هنجت ثانية! اسألني تاني وهرد عليك فوراً 😄",
      recommendedIds: [],
      learnedPref: "",
      source: "fallback",
    });
  }
}
