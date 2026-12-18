/**
 * OWL (بومة) Egyptian Arabic AI Assistant Service (Demo Layer).
 * Clearly marked as an interactive local simulation with zero fake remote claims.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { analyzeMessage } from './message-analyzer.service.js';
import { dataService } from './data.service.js';
import { authService } from './auth.service.js';
import { extractUrls } from '../utils/validation.js';
import { getRiskMeta } from '../utils/format.js';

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

export async function askOwlAssistant(query, { pageId = 'home' } = {}) {
  const clean = String(query || '').trim();
  const q = clean.toLowerCase();

  // Simulated natural thinking delay
  const delayMs = 650 + Math.min(600, clean.length * 12);
  await new Promise((resolve) => setTimeout(resolve, delayMs));

  // 1. Check if user pasted a URL or long suspicious SMS directly into the chat
  const urls = extractUrls(clean);
  const looksLikeMessageScan =
    urls.length > 0 ||
    (clean.length > 28 && /(instapay|fawry|كود|محفظة|حسابك|اتوقف|إيقاف|مبروك|جائزة|حدث بياناتك|تحويل)/i.test(clean));

  if (looksLikeMessageScan && !q.includes('إزاي') && !q.includes('ازاي') && !q.includes('اشرح')) {
    const analysis = analyzeMessage({ text: clean, url: urls[0] || '', saveToHistory: false });
    const risk = getRiskMeta(analysis.level);
    return {
      text:
        `فحصتلك الكلام ده سريعاً (محاكاة ذكية):\n` +
        `• التقييم: ${risk.label} (نسبة اشتباه ${analysis.score}%)\n` +
        `• السبب الرئيسي: ${analysis.reasons[0]}\n` +
        `• نصيحتي ليك: ${analysis.advice}`,
      action: { label: 'افتح صفحة فحص الرسائل للتفاصيل الكاملة', href: APP_CONFIG.routes.messageIntel },
      mood: analysis.level === 'high' ? 'alert' : 'speaking',
    };
  }

  // 2. Explain user's latest REAL scan result from PostgreSQL
  if (q.includes('آخر') || q.includes('اخر') || q.includes('نتيجة') || q.includes('تحليل') || q.includes('فحص عندي')) {
    if (!authService.isConfigured()) {
      return {
        text: 'قاعدة البيانات لسه مش متوصلة بحسابك الحقيقي، فمفيش سجل فحوصات محفوظ دلوقتي. الصقلي نص أي رسالة أو لينك هنا وهفحصهولك فوراً!',
        mood: 'speaking',
      };
    }
    const scanRes = await dataService.getScans({ page: 1, pageSize: 1 });
    const last = scanRes.ok ? scanRes.items?.[0] : null;
    if (!last) {
      return {
        text: 'لسه مفيش عمليات فحص مسجلة في حسابك! ابعتلي نص رسالة أو جرّب تفحص لينك أو فويس نوت وهشرحلك النتيجة فوراً.',
        action: { label: 'ابدأ فحص رسالة دلوقتي', href: APP_CONFIG.routes.messageIntel },
        mood: 'speaking',
      };
    }
    const risk = getRiskMeta(last.risk_level);
    return {
      text:
        `بص يا سيدي، آخر فحص في حسابك كان (${last.type_label}) لـ "${last.target_summary}":\n` +
        `• النتيجة: ${risk.label} (${last.risk_score}%)\n` +
        `• ليه صنفناه كده: ${last.headline}\n` +
        `• التصرف الصح: ${last.advice || ''}`,
      action: { label: 'اعرض سجل الفحوصات كله', href: APP_CONFIG.routes.scanHistory },
      mood: 'speaking',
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
    text: `أنا معاك (وضع العرض التجريبي Demo). ${pageHint}`,
    mood: 'speaking',
  };
}
