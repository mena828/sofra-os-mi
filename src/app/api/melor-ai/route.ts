import { NextRequest, NextResponse } from "next/server";

interface MelorBody {
  message: string;
  memory?: string[];
  history?: { role: "user" | "bot"; text: string }[];
  context?: "melor" | "dashboard" | "pos";
  activeSection?: string;
  restaurantSnapshot?: {
    name?: string;
    plan?: string;
    itemsCount?: number;
    ordersCount?: number;
    isOpen?: boolean;
    deliveryPaused?: boolean;
    pendingCount?: number;
    isOnline?: boolean;
    isPrinterReady?: boolean;
  };
  restaurantName?: string;
}

function posLocalFallback(message: string) {
  const q = message.toLowerCase();
  if (q.includes("طابعة") || q.includes("بون") || q.includes("طباعة")) {
    return {
      reply:
        "لحل مشكلة الطابعة: 1) اضغط «ربط الطابعة» بالأعلى وتأكد من ظهور النقطة الخضراء. 2) لو تستخدم طابعة USB تأكد من اختيار المنفذ في Chrome/Edge، أو اختر «متصفح النظام (Kiosk)» للطباعة عبر النظام.",
      source: "local",
    };
  }
  if (q.includes("أوفلاين") || q.includes("نت") || q.includes("سريع") || q.includes("f2")) {
    return {
      reply:
        "في وضع الأوفلاين: اضغط زر «⚡ طلب سريع (F2)» بالأعلى لإدخال الأصناف والترابيزة والطباعة فوراً. سيُحفظ الطلب محلياً ويرتفع تلقائياً للسحابة فور عودة الإنترنت.",
      source: "local",
    };
  }
  if (q.includes("دليفري") || q.includes("ذروة") || q.includes("مغلق")) {
    return {
      reply:
        "لإيقاف الدليفري وقت الضغط: اضغط زر «الدليفري متاح» بالأعلى ليتحول إلى «متوقف» ويمنع طلبات التوصيل فوراً عند العملاء مع بقاء الصالة مفتوحة.",
      source: "local",
    };
  }
  return {
    reply:
      "أنا مساعد الكاشير المختصر. اسألني عن ربط الطابعة، الطلب السريع (F2)، وضع الأوفلاين، إيقاف الدليفري، أو تسليم الوردية Z-Report.",
    source: "local",
  };
}

function melorLocalFallback(message: string) {
  const q = message.toLowerCase();
  let reply = "";
  let learnedTag = "";
  let recommendedPlan: "free" | "growth" | "business" | undefined;

  if (q.includes("شاشة") || q.includes("مطبخ") || q.includes("طابعة") || q.includes("80mm")) {
    learnedTag = "مهتم بوضع الطابعة بدون شاشة مطبخ";
    recommendedPlan = "growth";
    reply =
      "يا سلام على التوفير الذكي! 🖨️✨ مش محتاج تشتري شاشة للمطبخ ولا أجهزة غالية خالص. في سُفرة عندنا «وضع الطابعة فقط»: أول ما الكاشير يقبل الأوردر، طابعة الـ 80mm بتطبعلك بونين أوتوماتيك في ثانية:\n🧾 بون شيك للعميل بالأسعار\n🔥 وبون للمطبخ بدون أسعار وبخط ضخم للملاحظات عشان الشيف ينفذ فوراً بدون ولا غلطة!";
  } else if (q.includes("وهمي") || q.includes("حماية") || q.includes("أمان") || q.includes("سبام")) {
    learnedTag = "مهتم بمنظومة الأمان";
    recommendedPlan = "growth";
    reply =
      "الأمان عندنا خط أحمر! 🛡️🔥 مأمنين مطعمك بـ 3 دروع حقيقية:\n📍 الصالة: الأوردر مبيتقبلش غير لو العميل جوه المطعم فعلاً (GPS في نطاق 80 متر) + كود يومي متغير.\n📱 الدليفري: تأكيد برقم موبايل مصري حقيقي وموافقة الكاشير قبل ما الطابعة تتحرك.\nيعني وداعاً لأي أوردر وهمي أو مقالب! 😎";
  } else if (q.includes("باقة") || q.includes("سعر") || q.includes("نمو") || q.includes("أعمال") || q.includes("فلوس") || q.includes("ألترا") || q.includes("برو") || q.includes("مجاني") || q.includes("ستارتر")) {
    learnedTag = "مقارنة الباقات والأسعار";
    recommendedPlan =
      q.includes("أعمال") || q.includes("ألترا") || q.includes("ultra") || q.includes("كبير") || q.includes("فروع")
        ? "business"
        : q.includes("مجان") || q.includes("ستارتر") || q.includes("تجرب")
        ? "free"
        : "growth";
    reply =
      "باقات سُفرة متفصلة على مقاس مطعمك وبـ 0% عمولة على مبيعاتك! 💎🚀\n✨ ستارتر (0 ج.م): منيو QR شيك للعرض والتجربة.\n🔥 سُفرة PRO (499 ج.م/شهر): المنيو التفاعلي + كاشير سحابي + طباعة بونين 80mm + مصمم البون + حماية GPS وكوبونات الخصم (الأكثر طلباً!).\n👑 سُفرة ULTRA (1,199 ج.م/شهر): كل ده + شاشة المطبخ KDS + شاشة الانتظار + ذكاء اصطناعي وتقارير Z-Report كاملة!";
  } else if (q.includes("توفير") || q.includes("تطبيق") || q.includes("عمولة") || q.includes("طلب")) {
    learnedTag = "حساب التوفير ضد تطبيقات التوصيل";
    reply =
      "احسبها معايا بالورقة والقلم 💰📊: تطبيقات التوصيل بتاخد من 20% لـ 30% من تعبك! لو بتبيع بـ 100 ألف جنيه في الشهر، بتدفع 25 ألف جنيه عمولات كل شهر.\nمع سُفرة بتدفع اشتراك ثابت بسيط وتخلي الـ 100% من أرباحك وبيانات عملائك في جيبك من أول يوم! 🚀";
  } else if (q.includes("تغيير") || q.includes("أسعار") || q.includes("سعر") || q.includes("تحديث")) {
    learnedTag = "تحديث الأسعار والمنيو لحظياً";
    reply =
      "تحديث في 5 ثواني من موبايلك وأنت قاعد مكانك! ⚡📱 أي سعر تغيّره أو أكلة تقفلها من لوحة المدير بتسمّع لحظياً قدام كل العملاء وفي شاشة الكاشير — وداعاً لطباعة المنيو الورقي كل شوية! 🌿";
  } else if (q.includes("رفع") || q.includes("import") || q.includes("استيراد") || q.includes("صورة منيو")) {
    learnedTag = "استيراد المنيو بالذكاء الاصطناعي";
    reply =
      "دي أسرع ميزة هتوفر وقتك! ✨📸 صوّر المنيو الورقي بتاعك وارفعه جوه لوحة المدير، والذكاء الاصطناعي (Gemini Vision) هيقرأ كل الأصناف والأقسام والأسعار ويجهزهالك في ثواني بضغطة واحدة!";
  } else if (q.includes("اخبار") || q.includes("أخبار") || q.includes("ازيك") || q.includes("السلام") || q.includes("اهلا")) {
    reply =
      "أهلاً وسهلاً يا ريس! نورت منظومة سُفرة 🌟😊 قولي نوع مطعمك أو كافيهك إيه، وأنا أقولك إزاي تخلي تجربة عملائك عالمية وتوفر آلاف الجنيهات كل شهر! 🚀";
  } else {
    reply =
      "أهلاً بيك! أنا «ميلور» مستشارك الذكي في سُفرة ✨🤖\nأقدر أساعدك تعرف إزاي تشغل المنيو الـ 3D والكاشير بـ 0% عمولة 💰، أو إزاي تطبع للمطبخ بدون شاشة مطبخ 🖨️، أو أرشحلك أنسب باقة لمكانك. تحب نبدأ بإيه؟";
  }

  return { reply, learnedTag, recommendedPlan, source: "local" };
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as MelorBody;
    const {
      message,
      memory = [],
      history = [],
      context = "melor",
      activeSection,
      restaurantSnapshot,
      restaurantName,
    } = body;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        context === "pos" ? posLocalFallback(message) : melorLocalFallback(message)
      );
    }

    const systemInstruction =
      context === "pos"
        ? `أنت «مساعد الكاشير الذكي» داخل شاشة الكاشير (Cloud POS) في نظام سُفرة لمطعم «${
            restaurantSnapshot?.name || restaurantName || "المطعم"
          }».
الحالة الحية لشاشة الكاشير الآن:
- الأوردرات المعلقة: ${restaurantSnapshot?.pendingCount ?? 0} | حالة الاتصال: ${
            restaurantSnapshot?.isOnline === false ? "أوفلاين" : "متصل"
          }
- الطابعة: ${restaurantSnapshot?.isPrinterReady ? "متصلة وجاهزة" : "غير متصلة"}
- حالة المطعم: ${restaurantSnapshot?.isOpen === false ? "مغلق" : "مفتوح"} | الدليفري: ${
            restaurantSnapshot?.deliveryPaused ? "متوقف" : "متاح"
          }

مهمتك الوحيدة مساعدة الكاشير بسرعة واحترافية وبإجابات قصيرة جداً (سطرين أو 3 سطور كحد أقصى) في أمور العمل فقط:
- ربط الطابعة الحرارية (USB / متصفح النظام Kiosk) وطباعة بون العميل والمطبخ.
- استخدام «طلب كاشير سريع (F2)» والعمل في وضع الأوفلاين والمزامنة التلقائية.
- إيقاف الدليفري وقت الذروة أو إغلاق/فتح المطعم أو تسليم الوردية (Z-Report).
ممنوع تماماً الدخول في دردشة جانبية أو أسئلة خارج شغل الكاشير — لو سأل سؤالاً خارج العمل اعتذر بأدب واطلب منه التركيز على الشغل.

رد بصيغة JSON فقط بدون markdown:
{"reply": "إجابتك المختصرة المباشرة"}`
        : context === "dashboard"
        ? `أنت «سُفرة AI — مستشار مدير المطعم» داخل لوحة التحكم الخاصة بمطعم «${
            restaurantSnapshot?.name || restaurantName || "مطعمك"
          }».
أنت واعي تماماً بمكان المدير الآن:
- القسم المفتوح حالياً أمام المدير: **${activeSection || "نظرة عامة"}**
- باقة المطعم الحالية: ${restaurantSnapshot?.plan || "free"} | عدد الأصناف: ${
            restaurantSnapshot?.itemsCount ?? 0
          } | عدد الأوردرات: ${restaurantSnapshot?.ordersCount ?? 0}
- حالة المطعم: ${restaurantSnapshot?.isOpen === false ? "مغلق" : "مفتوح"} | الدليفري: ${
            restaurantSnapshot?.deliveryPaused ? "متوقف" : "متاح"
          }

قواعدك:
- أجب على أي سؤال يخص القسم الذي يقف فيه المدير أو بيانات مطعمه المعروضة أمامه بدقة وبلهجة مصرية راقية واحترافية.
- قدّم خطوات عملية واضحة تساعده في إدارة المنيو، البون، الطاقم، الـ QR، التسعير، أو الترقية لو سأل عن ميزة مدفوعة.

رد بصيغة JSON فقط بدون markdown:
{"reply": "ردك الواضح والمباشر للمدير", "learnedTag": "", "recommendedPlan": null}`
        : `أنت "ميلور" (Melor)، المستشار الذكي الكرييتف ورفيق النجاح لأصحاب المطاعم والكافيهات في منصة "سُفرة" (SofraOS) 🍽️✨.
أسلوبك وشخصيتك:
- بتتكلم باللهجة المصرية الراقية المبهجة والمقنعة (بيزنس ذكي + روح خفيفة وودودة).
- تفاعل مع الزائر واسأله عن نوع مشروعه (مطعم مشويات، كافيه، فاست فود، حلويات، أم سلسلة فروع؟) عشان ترشحله أنسب باقة ومزايا لمكانه.
- استخدم إيموجيز معبرة ومرتبة (✨🚀💰🔥🍽️🖨️🛡️) تخلي الرسالة مريحة للعين وممتعة في القراءة، مع تقسيم الأفكار في سطور قصيرة واضحة.
- لو العميل سألك عن مطور المنصة: هو مينا عماد (Mena Emad)، شاب طموح من أسوان (21 سنة، طالب سنة رابعة بالأكاديمية البحرية) بنى سُفرة عشان يحمي المطاعم من عمولات التطبيقات (20-30%) والطلبات الوهمية.
معلومات المنصة:
- 0% عمولة على الأوردرات (بدل 20-30% لتطبيقات التوصيل).
- 3 باقات: ستارتر 0 ج.م (عرض فقط)، سُفرة PRO بـ 499 ج.م/شهر (أو 4,788 ج.م سنوياً بخصم 20%)، سُفرة ULTRA بـ 1,199 ج.م/شهر (أو 11,508 ج.م سنوياً).
- وضع الطابعة فقط 80mm للمطاعم بدون شاشة مطبخ (يطبع بون عميل بالأسعار + بون مطبخ بدون أسعار)، بالإضافة لوضع KDS اختياري.
- حماية ضد الطلبات الوهمية: Geofencing 80 متر + كود يومي + Rate Limit للصالة، وموافقة الكاشير للدليفري.
- استيراد المنيو بالـ AI من ملفات أو صور مباشرة.
ذاكرة العميل الحالية: ${memory.join(" | ") || "زائر جديد"}

رد بصيغة JSON فقط بدون markdown:
{"reply": "ردك بالعامية المصرية", "learnedTag": "معلومة مختصرة اتعلمتها عن اهتمام العميل أو فارغ", "recommendedPlan": "free | growth | business | null (اكتب اسم الباقة لو العميل بيسأل عن باقة أو رشحتله باقة، غير كده null)"}`;

    const contents = [
      ...history.slice(-6).map((h) => ({
        role: h.role === "user" ? "user" : "model",
        parts: [{ text: h.text }],
      })),
      { role: "user", parts: [{ text: message }] },
    ];

    const callGemini = (modelName: string) =>
      fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemInstruction }] },
            contents,
            generationConfig: {
              temperature: context === "pos" ? 0.35 : 0.7,
              responseMimeType: "application/json",
            },
          }),
        }
      );

    let res = await callGemini("gemini-2.5-flash");
    if (!res.ok) {
      res = await callGemini("gemini-2.0-flash");
    }

    if (!res.ok) {
      return NextResponse.json(
        context === "pos" ? posLocalFallback(message) : melorLocalFallback(message)
      );
    }
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) {
      return NextResponse.json(
        context === "pos" ? posLocalFallback(message) : melorLocalFallback(message)
      );
    }

    const cleanedRaw = String(raw)
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();

    let parsed: { reply?: string; learnedTag?: string; recommendedPlan?: string } = {};
    try {
      parsed = JSON.parse(cleanedRaw);
    } catch {
      parsed = { reply: cleanedRaw };
    }

    return NextResponse.json({
      reply:
        parsed.reply ||
        (context === "pos" ? posLocalFallback(message).reply : melorLocalFallback(message).reply),
      learnedTag: parsed.learnedTag || "",
      recommendedPlan:
        parsed.recommendedPlan === "free" ||
        parsed.recommendedPlan === "growth" ||
        parsed.recommendedPlan === "business"
          ? parsed.recommendedPlan
          : undefined,
      source: "gemini",
    });
  } catch {
    return NextResponse.json(melorLocalFallback(""));
  }
}
