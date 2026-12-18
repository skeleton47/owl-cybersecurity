/**
 * Interactive Voice Intelligence Demo Analyzer & Web Audio Synthesizer.
 * Supports real uploaded audio playback AND built-in Egyptian fraud scenario samples.
 */

import { SUPABASE_CONFIG } from '../config/supabase.config.js';
import { getSupabaseClient } from './supabase-client.js';
import { dataService } from './data.service.js';
import { authService } from './auth.service.js';

export const VOICE_SAMPLES = {
  scam_bank: {
    id: 'scam_bank',
    filename: 'مكالمة_خدمة_عملاء_مزعومة.mp3',
    meta: '00:42 • 1.4 MB • 16kHz Mono (عينة تجريبية)',
    level: 'high',
    badgeText: 'نمط احتيال واضح',
    transcriptHtml:
      '«ألو يا فندم معاك خدمة عملاء البنك، <mark class="bg-secondary-container text-on-secondary-container px-1 rounded">حسابك هيتوقف كمان 10 دقايق</mark> عشان في تحديث أمني. محتاج تبعتلنا <mark class="bg-secondary-container text-on-secondary-container px-1 rounded">الكود اللي وصلك في رسالة دلوقتي فوراً</mark> أو تحول مبلغ التأكيد على المحفظة.»',
    indicators: [
      { label: 'طلبات تحويل أموال / أكواد', value: 'مرصود (طلب OTP وتحويل)', tone: 'secondary' },
      { label: 'علامات الاستعجال والضغط', value: 'عالية ("كمان 10 دقايق" / "فوراً")', tone: 'tertiary-container' },
      { label: 'مؤشرات انتحال الشخصية', value: 'ادعاء صفة خدمة عملاء بنك', tone: 'secondary' },
      { label: 'تقييم المحتوى الكلامي', value: 'محاولة هندسة اجتماعية', tone: 'primary' },
    ],
    deepfakeScore: '38% — غير حاسم',
    deepfakeNote:
      'مستوى الثقة متوسط بسبب ضغط الصوت في ملفات الواتساب. بومه مش بيدّعي إن الصوت مزيف بالذكاء الاصطناعي لمجرد إن الشخص بيطلب فلوس أو صوته متغير.',
    limits: [
      'الخطر الأساسي هنا في <strong class="text-on-surface">أسلوب الكلام والهندسة الاجتماعية</strong> (طلب OTP وتهديد بإيقاف الحساب)، مش شرط يكون الصوت مستنسخ.',
      'النتائج المعروضة حالياً هي محاكاة توضيحية، والكشف التقني الدقيق للـ Deepfake بيتطلب تسجيل نقي بدون ضوضاء خلفية عالية.',
    ],
    conclusion: 'اقفل المكالمة فوراً، وماتشاركش أي كود OTP مع أي شخص حتى لو قال إنه من البنك.',
    snippet: 'مكالمة بتدعي إنها خدمة عملاء بنك وبتطلب كود OTP خلال 10 دقايق.',
    score: 88,
  },
  scam_wallet: {
    id: 'scam_wallet',
    filename: 'فويس_نوت_طلب_تحويل_طارئ.ogg',
    meta: '00:28 • 680 KB • WhatsApp Opus (عينة تجريبية)',
    level: 'warn',
    badgeText: 'ضغط مالي عاجل',
    transcriptHtml:
      '«الحقني يا صاحبي موبايلي هيفصل وأنا في موقف محرج، <mark class="bg-tertiary-container text-on-tertiary-container px-1 rounded">محتاج تحولي 3500 جنيه فودافون كاش حالاً</mark> على الرقم ده وبكره الصبح هردهملك، <mark class="bg-secondary-container text-on-secondary-container px-1 rounded">بس بالله عليك متتأخرش</mark>.»',
    indicators: [
      { label: 'طلبات تحويل أموال', value: 'مرصود (3500 جنيه فودافون كاش)', tone: 'secondary' },
      { label: 'علامات الاستعجال والضغط', value: 'مرتفعة ("حالاً" / "متتأخرش")', tone: 'tertiary-container' },
      { label: 'مؤشرات انتحال الشخصية', value: 'اشتباه انتحال صوت أو حساب مخترق', tone: 'tertiary-container' },
      { label: 'تقييم المحتوى الكلامي', value: 'استغلال عاطفي واستعجال', tone: 'primary' },
    ],
    deepfakeScore: '64% — اشتباه تزييف متوسط',
    deepfakeNote:
      'رصدنا تذبذب طفيف في نبرة الصوت مع ضغط ملفات واتساب، لكن الأهم هو وجود طلب تحويل فوري دون تحقق ثنائي.',
    limits: [
      'النصابين بيستنسخوا أحياناً مقاطع قصيرة من صوت القريب أو يبعتوا من حساب واتساب مسروق.',
      'دايماً لازم تتأكد بمكالمة هاتفية عادية على الرقم الحقيقي المسجل عندك.',
    ],
    conclusion: 'متحولش أي فلوس قبل ما تتكلم مع الشخص نفسه صوتياً على رقمه الأصلي أو تسأله حاجة شخصية بينكم.',
    snippet: 'فويس نوت بيطلب تحويل 3500 جنيه فودافون كاش بشكل عاجل.',
    score: 76,
  },
  safe_delivery: {
    id: 'safe_delivery',
    filename: 'تأكيد_مندوب_شحن_عادي.m4a',
    meta: '00:19 • 420 KB • 16kHz (عينة تجريبية)',
    level: 'safe',
    badgeText: 'مفيش علامات احتيال واضحة',
    transcriptHtml:
      '«مساء الخير يا فندم، معاك مندوب شركة الشحن بخصوص الأوردر بتاع حضرتك. لو متاح النهارده الساعة 5 هوصل لحضرتك العنوان، والدفع عند الاستلام زي ما حضرتك اخترت.»',
    indicators: [
      { label: 'طلبات تحويل أموال / أكواد', value: 'غير مرصود (دفع عند الاستلام)', tone: 'primary' },
      { label: 'علامات الاستعجال والضغط', value: 'منخفضة / نبرة طبيعية', tone: 'primary' },
      { label: 'مؤشرات انتحال الشخصية', value: 'لا توجد مؤشرات خداع', tone: 'primary' },
      { label: 'تقييم المحتوى الكلامي', value: 'محادثة لوجستية عادية', tone: 'primary' },
    ],
    deepfakeScore: '9% — طبيعي غالباً',
    deepfakeNote:
      'ملقيناش مؤشرات اصطناع صوتي أو ضغط مالي في العينة دي، لكن خليك فاكر إن ده تحليل تجريبي.',
    limits: [
      'لو المندوب طلب منك كود OTP أو تحويل مسبق لم يتم الاتفاق عليه، وقف التعامل فوراً.',
    ],
    conclusion: 'ملقيناش علامات احتيال واضحة في التسجيل، اتأكد بس من قيمة الفاتورة والطرود وقت الاستلام.',
    snippet: 'مكالمة مندوب شحن لتأكيد ميعاد التوصيل والدفع عند الاستلام.',
    score: 14,
  },
};

export function analyzeVoiceInput({ sampleId = 'scam_bank', customFile = null, saveToHistory = true } = {}) {
  const base = VOICE_SAMPLES[sampleId] || VOICE_SAMPLES.scam_bank;
  const result = structuredClone(base);

  if (customFile) {
    const nameLower = customFile.name.toLowerCase();
    const looksScam = /(scam|fraud|bank|otp|urgent|نصب|بنك|كود|تحويل|محفظة)/.test(nameLower);
    const chosen = looksScam ? VOICE_SAMPLES.scam_bank : VOICE_SAMPLES.scam_wallet;
    Object.assign(result, structuredClone(chosen));
    result.filename = customFile.name;
    result.meta = `${(customFile.size / 1024).toFixed(1)} KB • ملف مرفوع (معاينة محاكاة Demo)`;
    result.deepfakeNote =
      'ملحوظة بشفافية: التشغيل الفعلي للصوت شغال من جهازك، لكن التفريغ الصوتي وتقييم الـ Deepfake هنا بيعرض محاكاة توضيحية لحد ما يتم الربط بمحرك ASR الصوتي في السيرفر.';
  }

  if (saveToHistory && authService.isConfigured()) {
    const parsedScoreMatch = String(result.deepfakeScore || '').match(/(\d+)/);
    const deepfakeNum = parsedScoreMatch ? Number(parsedScoreMatch[1]) : null;
    dataService.createScanWithDetails({
      scan: {
        scanType: 'audio',
        typeLabel: 'تسجيل صوتي',
        targetSummary: result.filename,
        snippet: result.snippet,
        riskLevel: result.level,
        riskScore: result.score,
        headline: result.conclusion,
        advice: result.conclusion,
        analysisEngine: 'heuristic_v1',
        isDemoSample: !customFile,
      },
      audioDetail: {
        filename: result.filename,
        mimeType: customFile?.type || null,
        fileSizeBytes: customFile?.size ?? null,
        durationSeconds: null,
        transcript: result.snippet,
        indicators: result.indicators,
        deepfakeScore: deepfakeNum,
        deepfakeConfidence: result.deepfakeScore,
        deepfakeNote: result.deepfakeNote,
      },
    }).catch(() => {});
  }

  return result;
}

/**
 * Real Server-Side Voice ASR & Egyptian Arabic Fraud Analysis via
 * Supabase Edge Function (`analyze-voice`) backed by `gemini-4-hydrogen`.
 * Zero audio persistence: audio bytes are discarded immediately after inference.
 * NEVER fakes a real transcript if unconfigured or unreachable!
 */
export async function analyzeVoiceServer({ file, saveToHistory = true } = {}) {
  if (!file) {
    return { ok: false, error: 'اختار ملف صوتي الأول قبل ما تدوس تحليل.' };
  }
  if (file.size > 12 * 1024 * 1024) {
    return { ok: false, error: 'حجم التسجيل أكبر من 12MB — اختار ملف أصغر أو مضغوط.' };
  }

  const { client } = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'قاعدة البيانات مش متوصلة حالياً.' };
  }
  const { data: sessData } = await client.auth.getSession();
  const token = sessData?.session?.access_token;
  if (!token) {
    return { ok: false, error: 'لازم تسجل دخولك الأول عشان تستخدم تحليل الصوت الحقيقي.' };
  }

  const form = new FormData();
  form.append('audio', file);
  form.append('saveToHistory', saveToHistory ? 'true' : 'false');

  try {
    const res = await fetch(`${SUPABASE_CONFIG.url}/functions/v1/analyze-voice`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
    const json = await res.json();
    if (!res.ok || !json?.ok || !json?.result) {
      return {
        ok: false,
        unconfigured: Boolean(json?.unconfigured),
        error: json?.error || 'تعذر تحليل التسجيل الصوتي حالياً.',
      };
    }
    if (saveToHistory && json.scanId) {
      window.dispatchEvent(new CustomEvent('owl:state-changed', { detail: { scanId: json.scanId } }));
    }
    return { ok: true, scanId: json.scanId, result: json.result };
  } catch {
    return { ok: false, error: 'تعذر الاتصال بخدمة تحليل الصوت على السيرفر. راجع الإنترنت وحاول تاني.' };
  }
}
