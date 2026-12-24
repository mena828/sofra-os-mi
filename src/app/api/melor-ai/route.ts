import { NextRequest, NextResponse } from "next/server";

interface MelorBody {
  message: string;
  memory?: string[];
  history?: { role: "user" | "bot"; text: string }[];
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
    const { message, memory = [], history = [] } = body;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(melorLocalFallback(message));
    }

    const systemInstruction = `أنت "ميلور" (Melor)، المستشار الذكي الكرييتف ورفيق النجاح لأصحاب المطاعم والكافيهات في منصة "سُفرة" (SofraOS) 🍽️✨.
أسلوبك وشخصيتك:
- بتتكلم باللهجة المصرية الراقية المبهجة والمقنعة (بيزنس ذكي + روح خفيفة وودودة).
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

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          generationConfig: { temperature: 0.7, responseMimeType: "application/json" },
        }),
      }
    );

    if (!res.ok) return NextResponse.json(melorLocalFallback(message));
    const data = await res.json();
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!raw) return NextResponse.json(melorLocalFallback(message));

    const parsed = JSON.parse(raw);
    return NextResponse.json({
      reply: parsed.reply || melorLocalFallback(message).reply,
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
