import { NextRequest, NextResponse } from "next/server";
import { MenuItem } from "@/lib/types";
import { runAiWithFailover } from "@/lib/aiRouter";
import { enforceServerPlanLimit } from "@/lib/planLimits";

interface AiRequestBody {
  message: string;
  restaurantName: string;
  tenantSlug?: string;
  menuItems: MenuItem[];
  history?: { role: "user" | "bot"; text: string }[];
}

function localFallbackReply(message: string, menuItems: MenuItem[]) {
  const q = message.toLowerCase().trim();
  const availableItems = menuItems.filter((m) => m.available);
  const unavailableItems = menuItems.filter((m) => !m.available);
  let reply = "";
  let recommendedIds: string[] = [];
  let learnedPref = "";

  const askedUnavailable = unavailableItems.find((m) =>
    q.includes(m.nameAr.toLowerCase()) ||
    m.nameAr
      .toLowerCase()
      .split(/\s+/)
      .some((w) => w.length > 2 && q.includes(w))
  );
  if (askedUnavailable) {
    const alt = availableItems.filter((m) => m.categoryId === askedUnavailable.categoryId).slice(0, 2);
    const fallbackAlt = alt.length > 0 ? alt : availableItems.slice(0, 2);
    return {
      reply: `للأسف «${askedUnavailable.nameAr}» خلصان ومش متاح حالياً في المطبخ 😔 بس رشحتلك بدائل طازة ومتاحة دلوقتي وهتعجبك جداً:`,
      recommendedIds: fallbackAlt.map((m) => m.id),
      learnedPref: "بدائل الأصناف المتاحة",
      source: "local",
    };
  }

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
    recommendedIds = availableItems.filter((m) => m.isPopular).map((m) => m.id);
    if (recommendedIds.length === 0) {
      recommendedIds = availableItems.slice(0, 2).map((m) => m.id);
    }
    reply =
      "لو سألتني عن الأكيلة بياخدوا إيه كل يوم، فدول التوب اللي بيخلصوا أول بأول عندنا — جربهم ومش هتندم 🔥:";
    return { reply, recommendedIds: recommendedIds.slice(0, 2), learnedPref, source: "local" };
  }

  const pickByCategory = (cats: string[], keywords: RegExp) => {
    const matched = availableItems.filter(
      (m) => cats.includes(m.categoryId) || keywords.test(`${m.nameAr} ${m.descAr}`)
    );
    return (matched.length > 0 ? matched : availableItems).slice(0, 2).map((m) => m.id);
  };

  if (q.includes("حرش") || q.includes("سبايسي") || q.includes("شط") || q.includes("مقبلات")) {
    learnedPref = "أكل حرش ومقبلات";
    recommendedIds = pickByCategory(["appetizers", "sandwiches"], /(حرش|سبايسي|هالبينو|شاورما|مقبلات)/i);
    reply =
      "فهمت مزاجك! لو عايز حاجة حرشة وتفتح النفس، رشحتلك أقوى اختيارات متاحة دلوقتي:";
  } else if (q.includes("تبظ") || q.includes("جبن") || q.includes("برجر") || q.includes("بطاطس")) {
    learnedPref = "غرقان جبنة وصوصات";
    recommendedIds = pickByCategory(["sandwiches", "appetizers"], /(جبن|شيدر|برجر|بطاطس|صوص)/i);
    reply =
      "يا سيدي على المزاج العالي! أحلى حاجة بتبظ جبنة سايحة ومتاحة دلوقتي عندنا:";
  } else if (q.includes("مشوي") || q.includes("لحم") || q.includes("فحم") || q.includes("كفتة")) {
    learnedPref = "مشويات على الفحم";
    recommendedIds = pickByCategory(["grills"], /(مشوي|لحم|فحم|كفتة|كباب|فراخ)/i);
    reply = "أصل المشويات في أسوان عندنا! رشحتلك أقوى أطباق الفحم المتاحة حالياً:";
  } else if (q.includes("حلو") || q.includes("تحلي") || q.includes("أم علي")) {
    learnedPref = "حلويات شرقية";
    recommendedIds = pickByCategory(["desserts"], /(حلو|أم علي|كنافة|كيك|طاجن)/i);
    reply = "مفيش أحلى من حاجة حلوة متاحة عندنا تختم بيها الأكلة:";
  } else if (q.includes("عصير") || q.includes("مشروب") || q.includes("منعش") || q.includes("برد")) {
    learnedPref = "مشروبات مثلجة";
    recommendedIds = pickByCategory(["drinks"], /(عصير|كركديه|ليمون|مشروب|مثلج)/i);
    reply = "الجو محتاج حاجة تروّي! دي أحلى مشروبات متاحة دلوقتي:";
  } else if (q.includes("رخيص") || q.includes("اقتصاد") || q.includes("150") || q.includes("100")) {
    learnedPref = "خيارات اقتصادية";
    recommendedIds = availableItems.filter((m) => m.price <= 140).map((m) => m.id);
    if (recommendedIds.length === 0) recommendedIds = availableItems.slice(0, 2).map((m) => m.id);
    reply = "عملتلك اختيارات ممتازة ومتاحة وسعرها حنين جداً:";
  } else {
    recommendedIds = availableItems.filter((m) => m.isPopular).map((m) => m.id);
    if (recommendedIds.length === 0) recommendedIds = availableItems.slice(0, 2).map((m) => m.id);
    reply = "بناءً على طلبات العملاء عندنا، دي أكتر أطباق متاحة وبتتباع النهاردة:";
  }

  return { reply, recommendedIds: recommendedIds.slice(0, 2), learnedPref, source: "local" };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as AiRequestBody;
    const { message, restaurantName, tenantSlug, menuItems, history = [] } = body;

    if (tenantSlug) {
      const limitCheck = await enforceServerPlanLimit({
        slug: tenantSlug,
        feature: "aiAssistant",
        quotaType: "aiChat",
      });
      if (!limitCheck.allowed) {
        return NextResponse.json(
          { reply: limitCheck.error, planLimitExceeded: true, recommendedIds: [] },
          { status: 403 }
        );
      }
    }

    const availableItems = menuItems.filter((m) => m.available);
    const unavailableItems = menuItems.filter((m) => !m.available);
    const availableIdSet = new Set(availableItems.map((m) => m.id));

    const availableMenu = availableItems
      .map(
        (m) =>
          `- ID:${m.id} | ${m.nameAr} (${m.price} ج.م)${m.isPopular ? " [الأكثر طلباً]" : ""}: ${m.descAr}`
      )
      .join("\n");

    const unavailableMenu =
      unavailableItems.length > 0
        ? `\n- أصناف غير متاحة حالياً (ممنوع تقترحها أبداً — ولو العميل طلبها اعتذر له بلطف واقترح بديل متاح شبهها):\n${unavailableItems
            .map((m) => `  * ${m.nameAr}`)
            .join("\n")}`
        : "";

    const systemInstruction = `أنت "سُفرة AI"، المساعد الذكي الودود لزبائن مطعم "${restaurantName}" 🍽️✨.
- تتكلم بالعامية المصرية الجذابة والمختصرة. لو الزبون قال تحية أو كلمة عامة مثل «بقولك»، رد بلطف واختصار واسأله عن ذوقه في الأكل.
- مطور المنصة: مينا عماد (21 سنة، أسوان، الأكاديمية البحرية).
- ممنوع كشف أي أرباح أو بيانات داخلية للمطعم أو مطاعم أخرى. لو سأل عن مبيعات أو أرباح المطعم ارفض بلطف: «معنديش صلاحية أساعدك في الجزء ده — صلاحيتي هنا ترشيح الأطباق من المنيو بس. تحب أرشحلك إيه النهارده؟»
- قائمة الأصناف المتاحة حالياً:
${availableMenu}${unavailableMenu}

رد دائماً بصيغة JSON فقط بدون markdown:
{"reply": "ردك بالعامية المصرية", "recommendedIds": [], "learnedPref": ""}`;

    const routerMessages = [
      ...history.slice(-8).map((h) => ({
        role: (h.role === "user" ? "user" : "assistant") as "user" | "assistant",
        text: h.text,
      })),
      { role: "user" as const, text: message },
    ];

    const aiRes = await runAiWithFailover({
      systemInstruction,
      messages: routerMessages,
      jsonMode: true,
      temperature: 0.75,
    });

    if (!aiRes.ok || !aiRes.text) {
      return NextResponse.json(
        {
          ok: false,
          allFailed: true,
          reply: "في عطل مؤقت في خدمة المساعد، جرّب تاني بعد لحظات.",
          recommendedIds: [],
          attempts: aiRes.attempts,
        },
        { status: 503 }
      );
    }

    const cleanedJson = aiRes.text
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/```$/i, "")
      .trim();
    let parsed: { reply?: string; recommendedIds?: string[]; learnedPref?: string } = {};
    try {
      parsed = JSON.parse(cleanedJson);
    } catch {
      parsed = { reply: cleanedJson, recommendedIds: [] };
    }
    const safeIds = Array.isArray(parsed.recommendedIds)
      ? parsed.recommendedIds.filter((id: string) => availableIdSet.has(id)).slice(0, 2)
      : [];
    return NextResponse.json({
      reply: parsed.reply || "اتفضل ترشيحاتي ليك:",
      recommendedIds: safeIds,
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
