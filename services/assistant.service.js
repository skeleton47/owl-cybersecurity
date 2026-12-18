/**
 * OWL (بومة) Egyptian Arabic AI Assistant Service.
 * - Authenticated users: REAL server-side Gemini AI (`owl-assistant` Edge Function, `gemini-3.5-flash-lite`, `store: false`)
 *   with live RLS-enforced context from the caller's latest PostgreSQL scans.
 * - Guests (signed out on public homepage): transparent local helper with clear sign-in guidance.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { SUPABASE_CONFIG } from '../config/supabase.config.js';
import { getSupabaseClient } from './supabase-client.js';
import { analyzeMessage } from './message-analyzer.service.js';
import { extractUrls } from '../utils/validation.js';
import { getRiskMeta } from '../utils/format.js';

const ROUTE_ACTIONS = {
  messageIntel: { label: 'افتح تحليل الرسائل والروابط', href: APP_CONFIG.routes.messageIntel },
  voiceIntel: { label: 'افتح تحليل التسجيلات الصوتية', href: APP_CONFIG.routes.voiceIntel },
  scanHistory: { label: 'اعرض سجل الفحوصات كله', href: APP_CONFIG.routes.scanHistory },
  dashboard: { label: 'افتح لوحة التحكم', href: APP_CONFIG.routes.dashboard },
  threatIntel: { label: 'افتح استخبارات التهديدات', href: APP_CONFIG.routes.threatIntel },
  settings: { label: 'افتح الإعدادات', href: APP_CONFIG.routes.settings },
};

export async function isOwlAiLiveAvailable() {
  try {
    const { client } = await getSupabaseClient();
    if (!client) return false;
    const { data } = await client.auth.getSession();
    return Boolean(data?.session?.access_token);
  } catch {
    return false;
  }
}

export const OWL_WELCOME_MESSAGE =
  'أهلاً بيك! أنا بومة OWL 🦉\nموجودة هنا عشان أساعدك تكتشف أي محاولة نصب أو احتيال.\nتحب نبدأ بفحص رسالة ولا تسجيل صوتي؟';

export const OWL_SUGGESTED_QUESTIONS = [
  'إزاي أستخدم منصة بومه؟',
  'إزاي أعرف اللينك المزيف؟',
  'حد طلب مني كود OTP في مكالمة',
  'اشرحلي آخر نتيجة فحص عندي',
  'هل علامة القفل SSL معناها أمان؟',
  'إزاي أفحص فويس نوت مشبوه؟',
];

export async function askOwlAssistant(query, { pageId = 'home', history = [] } = {}) {
  const clean = String(query || '').trim();
  const q = clean.toLowerCase();

  // Try REAL server-side Gemini AI when the user has an active Supabase session
  try {
    const { client } = await getSupabaseClient();
    const { data: sessData } = client ? await client.auth.getSession() : { data: null };
    const token = sessData?.session?.access_token;

    if (token) {
      const safeHistory = Array.isArray(history)
        ? history.slice(-8).map((h) => ({
            role: h?.role === 'user' ? 'user' : 'assistant',
            text: String(h?.text || '').slice(0, 700),
          }))
        : [];

      const res = await fetch(`${SUPABASE_CONFIG.url}/functions/v1/owl-assistant`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: clean.slice(0, 2000),
          pageId,
          history: safeHistory,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json?.ok || !json?.reply) {
        return {
          text: json?.error || 'تعذر الوصول لمساعد بومة الذكي حالياً. جرّب تاني بعد لحظات.',
          mood: 'alert',
          engine: 'error',
          live: false,
        };
      }
      return {
        text: String(json.reply),
        action: ROUTE_ACTIONS[json.suggested_route] || null,
        mood: json.mood === 'alert' ? 'alert' : 'speaking',
        engine: String(json.engine || 'gemini-3.5-flash-lite'),
        live: true,
      };
    }
  } catch {
    return {
      text: 'تعذر الاتصال بخدمة المساعد الذكي على السيرفر. راجع الإنترنت وجرّب تاني.',
      mood: 'alert',
      engine: 'error',
      live: false,
    };
  }

  // Signed-out guest mode (public homepage): transparent local helper
  const delayMs = 350 + Math.min(350, clean.length * 8);
  await new Promise((resolve) => setTimeout(resolve, delayMs));

  // 1. Check if guest pasted a URL or long suspicious SMS directly into the chat
  const urls = extractUrls(clean);
  const looksLikeMessageScan =
    urls.length > 0 ||
    (clean.length > 28 && /(instapay|fawry|كود|محفظة|حسابك|اتوقف|إيقاف|مبروك|جائزة|حدث بياناتك|تحويل)/i.test(clean));

  if (looksLikeMessageScan && !q.includes('إزاي') && !q.includes('ازاي') && !q.includes('اشرح')) {
    const analysis = analyzeMessage({ text: clean, url: urls[0] || '', saveToHistory: false });
    const risk = getRiskMeta(analysis.level);
    return {
      text:
        `فحصتلك الكلام ده مبدئياً (وضع زائر محلي — سجل دخولك للتحليل الكامل بـ Gemini وفحص DNS):\n` +
        `• التقييم: ${risk.label} (نسبة اشتباه ${analysis.score}%)\n` +
        `• السبب الرئيسي: ${analysis.reasons[0]}\n` +
        `• نصيحتي ليك: ${analysis.advice}`,
      action: { label: 'سجل دخولك عشان تفحص كامل', href: APP_CONFIG.routes.auth },
      mood: analysis.level === 'high' ? 'alert' : 'speaking',
      live: false,
    };
  }

  // 2. Guests have no scan history yet — guide them straight to sign in
  if (q.includes('آخر') || q.includes('اخر') || q.includes('نتيجة') || q.includes('تحليل') || q.includes('فحص عندي')) {
    return {
      text: 'سجّل دخولك الأول عشان بومة تقدر تشوف آخر فحوصات حسابك الحقيقية وتشرحهالك بالذكاء الاصطناعي (Gemini)!',
      action: { label: 'تسجيل الدخول / إنشاء حساب', href: APP_CONFIG.routes.auth },
      mood: 'speaking',
      live: false,
    };
  }

  // 3. How to use OWL platform
  if (q.includes('استخدم') || q.includes('أستخدم') || q.includes('ازاي') || q.includes('إزاي') && (q.includes('بومه') || q.includes('الموقع') || q.includes('المنصة'))) {
    return {
      text:
        'الاستخدام سهل جداً ومش محتاج خبرة تقنية:\n' +
        '1️⃣ لو معاك رسالة SMS، واتساب، أو لينك شاكك فيه: ادخل على "تحليل الرسائل والروابط" والصقه أو ارفع سكرين شوت.\n' +
        '2️⃣ لو معاك فويس نوت أو مكالمة متسجلة: ادخل على "تحليل التسجيلات الصوتية" وارفع الملف عشان نفرّغ الكلام ونكشف ضغط الفلوس.\n' +
        '3️⃣ تقدر كمان تبعتلي الرسالة أو اللينك هنا في الشات وأنا هساعدك فوراً!',
      action: { label: 'جرّب تحليل الرسائل دلوقتي', href: APP_CONFIG.routes.messageIntel },
      mood: 'speaking',
    };
  }

  // 4. Voice analysis guide
  if (q.includes('صوت') || q.includes('فويس') || q.includes('تسجيل') || q.includes('deepfake')) {
    return {
      text:
        'في صفحة تحليل التسجيلات الصوتية بنعمل حاجتين مهمين:\n' +
        '• بنفرّغ الكلام بالعامية المصرية ونرصد علامات الاستعجال، انتحال صفة البنوك، أو طلب تحويل فلوس.\n' +
        '• بنفحص مؤشرات التزييف الصوتي (Deepfake) مع توضيح نسبة الثقة وحدود النموذج بكل صراحة.\n' +
        'تحب نروح ترفع التسجيل دلوقتي؟',
      action: { label: 'افتح تحليل التسجيلات الصوتية', href: APP_CONFIG.routes.voiceIntel },
      mood: 'speaking',
    };
  }

  // 5. OTP / Bank Call Scam
  if (q.includes('otp') || q.includes('كود') || q.includes('مكالمة') || q.includes('اتصل') || q.includes('بنك')) {
    return {
      text:
        'خلي بالك جداً! مفيش أي بنك أو خدمة عملاء في مصر بتطلب منك كود OTP أو الرقم السري أو تحويل فلوس في مكالمة.\n' +
        'لو حد طلب منك كده اقفل السكة فوراً، ولو سجلت المكالمة ارفعها في صفحة تحليل الصوت.',
      action: { label: 'افحص تسجيل صوتي', href: APP_CONFIG.routes.voiceIntel },
      mood: 'alert',
    };
  }

  // 6. SSL misconception
  if (q.includes('ssl') || q.includes('القفل') || q.includes('https')) {
    return {
      text:
        'لأ خالص، علامة القفل (HTTPS/SSL) مش معناها إن الموقع موثوق! معناها بس إن الاتصال بينك وبين الموقع مشفر.\n' +
        'النصابين دلوقتي بيطلعوا شهادات SSL مجانية في دقايق. الأهم تبص على اسم الدومين الحقيقي وتقليد العلامات التجارية.',
      action: { label: 'افحص رابط مشبوه', href: APP_CONFIG.routes.messageIntel },
      mood: 'speaking',
    };
  }

  // 7. Fake links / Phishing
  if (q.includes('لينك') || q.includes('رابط') || q.includes('المزيف') || q.includes('نصب') || q.includes('تصيد')) {
    return {
      text:
        'عشان تكشف اللينك المزيف بسهولة:\n' +
        '• بص دايماً على الجزء اللي قبل `.com` أو `.eg` مباشرة (مثلاً `instapay-eg-verify.com` ده مش `instapay.eg`!).\n' +
        '• احذر من الروابط المختصرة أو الامتدادات الغريبة زي `.xyz` و`.top`.\n' +
        '• تقدر تلصق أي لينك هنا في الشات أو في صفحة تحليل الرسائل وهقولك تقييمه!',
      action: { label: 'افحص لينك دلوقتي', href: APP_CONFIG.routes.messageIntel },
      mood: 'speaking',
    };
  }

  // 8. General cybersecurity questions (passwords, 2FA, WhatsApp)
  if (q.includes('باسورد') || q.includes('كلمة المرور') || q.includes('حماية') || q.includes('واتساب') || q.includes('تأمين')) {
    return {
      text:
        'أهم 3 خطوات تحمي بيهم نفسك يومياً:\n' +
        '1. فعّل التحقق بخطوتين (2FA) على الواتساب والإيميل.\n' +
        '2. ماتستخدمش نفس كلمة المرور في أكتر من حساب مهم.\n' +
        '3. عمرك ما تفتح لينك جاي في SMS بيقولك "حسابك اتوقف" — افتح التطبيق الرسمي بنفسك.',
      mood: 'speaking',
    };
  }

  // Default contextual Egyptian Arabic guidance
  const pageHint =
    pageId === 'voice-intel'
      ? 'إحنا دلوقتي في صفحة تحليل التسجيلات الصوتية — تقدر تختار عينة أو ترفع تسجيل وأنا هساعدك تفهم النتيجة.'
      : pageId === 'message-intel'
        ? 'إحنا دلوقتي في صفحة تحليل الرسائل — الصق الرسالة أو اللينك، ولو عايز تلصقه هنا في الشات أنا جاهزة!'
        : 'ممكن تلصقلي هنا أي رسالة أو لينك شاكك فيه، أو تسألني عن الفحص الصوتي، أو تقولي أشرحلك آخر فحص عندك.';

  return {
    text: `أنا في وضع الزائر المحلي دلوقتي. ${pageHint} وسجّل دخولك عشان تتكلم مع الذكاء الاصطناعي الحقيقي (Gemini) ويفهم سجل فحوصاتك.`,
    action: { label: 'سجّل دخولك للـ AI الحقيقي', href: APP_CONFIG.routes.auth },
    mood: 'speaking',
    live: false,
  };
}
