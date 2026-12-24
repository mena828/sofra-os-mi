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
      "سؤال ممتاز! مش لازم تشتري شاشة للمطبخ خالص. سُفرة فيه «وضع الطابعة فقط»: أول ما الكاشير يقبل الأوردر، طابعة الكاشير الـ 80mm بتطبع ورقتين تلقائياً: بون للعميل بالأسعار، وبون للمطبخ بدون أسعار وبخط ضخم للملاحظات!";
  } else if (q.includes("وهمي") || q.includes("حماية") || q.includes("أمان") || q.includes("سبام")) {
    learnedTag = "مهتم بمنظومة الأمان";
    recommendedPlan = "growth";
    reply =
      "دي أهم نقطة عندنا ومأمنينها بـ 3 طبقات: أوردرات الصالة مبتتقبلش غير لو العميل جوه المطعم فعلاً (Geofencing في نطاق 80 متر) + كود جلسة يومي متغير. أما الدليفري فمبيطبعش غير بعد تأكيد الـ OTP وموافقة الكاشير يدوياً.";
  } else if (q.includes("باقة") || q.includes("سعر") || q.includes("نمو") || q.includes("أعمال") || q.includes("فلوس") || q.includes("ألترا") || q.includes("برو") || q.includes("مجاني") || q.includes("ستارتر")) {
    learnedTag = "مقارنة الباقات والأسعار";
    recommendedPlan =
      q.includes("أعمال") || q.includes("ألترا") || q.includes("ultra") || q.includes("كبير") || q.includes("فروع")
        ? "business"
        : q.includes("مجان") || q.includes("ستارتر") || q.includes("تجرب")
        ? "free"
        : "growth";
    reply =
      "عندنا 3 باقات بـ 0% عمولة: البداية (0 ج.م للعرض فقط)، باقة PRO النمو (499 ج.م/شهر — فيها الصالة والدليفري والكاشير والطباعة والحماية)، وباقة ULTRA الأعمال (1,199 ج.م/شهر — بتزود شاشة المطبخ KDS والـ AI وتقارير Z-Report).";
  } else if (q.includes("توفير") || q.includes("تطبيق") || q.includes("عمولة") || q.includes("طلب")) {
    learnedTag = "حساب التوفير ضد تطبيقات التوصيل";
    reply =
      "تطبيقات التوصيل بتاخد من 20% لـ 30% من تعبك! لو مبيعاتك الشهرية 100 ألف جنيه، بتخسر 25 ألف جنيه كل شهر عمولات. مع سُفرة بتدفع اشتراك ثابت بسيط وتاخد 100% من أرباحك وبيانات عملائك.";
  } else if (q.includes("تغيير") || q.includes("أسعار") || q.includes("سعر") || q.includes("تحديث")) {
    learnedTag = "تحديث الأسعار والمنيو لحظياً";
    reply =
      "من موبايلك في 5 ثواني! أي تعديل في السعر أو إخفاء لصنف خلص من المطبخ بيسمّع فوراً قدام كل العملاء في نفس الثانية من غير ما تطبع منيوهات ورق تاني.";
  } else if (q.includes("رفع") || q.includes("import") || q.includes("استيراد") || q.includes("صورة منيو")) {
    learnedTag = "استيراد المنيو بالذكاء الاصطناعي";
    reply =
      "ميزة جبارة في لوحة المدير: تقدر ترفع ملف CSV أو حتى صورة المنيو الورقي القديم بتاعك، والـ AI بيقرأ الأصناف والأسعار ويضيفها أوتوماتيك في ثواني!";
  } else if (q.includes("اخبار") || q.includes("أخبار") || q.includes("ازيك") || q.includes("السلام") || q.includes("اهلا")) {
    reply =
      "كله زي الفل يا ريس! أهلاً بيك في سُفرة. قولي نوع مطعمك أو كافيهك إيه، وأنا أقولك إزاي السيستم يضاعف مبيعاتك ويوفرلك عمولات التوصيل.";
  } else {
    reply =
      "أهلاً بيك! أنا ميلور، مستشارك في سُفرة. أقدر أشرحلك إزاي تشغل المنيو الـ 3D والكاشير بـ 0% عمولة، أو إزاي تطبع للمطبخ من غير شاشة مطبخ، أو أرشحلك أنسب باقة لمطعمك. تحب نبدأ بإيه؟";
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

    const systemInstruction = `أنت "ميلور" (Melor)، مستشار ذكي ودود ومحترف لمنصة "سُفرة" (SofraOS) لإدارة المطاعم والكافيهات في مصر والوطن العربي.
شخصيتك: واثق، عملي، بيتكلم باللهجة المصرية البيزنس الواضحة والمختصرة.
معلومات المنصة:
- 0% عمولة على الأوردرات (بدل 20-30% لتطبيقات التوصيل).
- 3 باقات: البداية 0 ج.م (عرض فقط)، النمو 499 ج.م/شهر (أو 4,788 ج.م سنوياً بخصم 20%)، الأعمال 1,199 ج.م/شهر (أو 11,508 ج.م سنوياً).
- وضع الطابعة فقط 80mm للمطاعم بدون شاشة مطبخ (يطبع بون عميل بالأسعار + بون مطبخ بدون أسعار)، بالإضافة لوضع KDS اختياري.
- حماية ضد الطلبات الوهمية: Geofencing 80 متر + كود يومي + Rate Limit للصالة، وOTP + موافقة الكاشير للدليفري.
- استيراد المنيو بالـ AI من ملفات أو صور.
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
