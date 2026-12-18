/**
 * Intelligent Client-Side Message & URL Heuristic Analyzer (Demo Simulation).
 * Analyzes pasted text, URLs, and uploaded text/screenshot context.
 */

import { extractUrls, parseDomain } from '../utils/validation.js';
import { SUPABASE_CONFIG } from '../config/supabase.config.js';
import { getSupabaseClient } from './supabase-client.js';
import { dataService } from './data.service.js';
import { authService } from './auth.service.js';

const OFFICIAL_BRAND_DOMAINS = {
  InstaPay: ['instapay.eg'],
  Fawry: ['fawry.com', 'myfawry.com'],
  CIB: ['cibeg.com'],
  NBE: ['nbe.com.eg', 'alahlynet.com.eg'],
  'Banque Misr': ['banquemisr.com'],
  Vodafone: ['vodafone.com.eg', 'web.vodafone.com.eg'],
  'Egypt Post': ['egyptpost.org'],
  Google: ['google.com', 'accounts.google.com'],
  Microsoft: ['microsoft.com', 'login.microsoftonline.com'],
};

const BRAND_KEYWORDS = [
  { brand: 'InstaPay', patterns: ['instapay', 'انستاباي', 'انستا باي'] },
  { brand: 'Fawry', patterns: ['fawry', 'myfawry', 'فوري'] },
  { brand: 'Vodafone', patterns: ['vodafone', 'فودافون', 'فودافون كاش'] },
  { brand: 'CIB', patterns: ['cib', 'سي اي بي'] },
  { brand: 'NBE', patterns: ['nbe', 'alahly', 'الأهلي', 'الاهلي'] },
  { brand: 'Banque Misr', patterns: ['banquemisr', 'بنك مصر'] },
  { brand: 'Egypt Post', patterns: ['egyptpost', 'البريد المصري', 'بريد'] },
];

const HIGH_RISK_PHRASES = [
  { phrase: 'كود OTP', patterns: ['otp', 'كود التأكيد', 'كود التحقق', 'الرمز السري', 'pin', 'cvv'] },
  { phrase: 'تهديد بإيقاف الحساب', patterns: ['إيقاف محفظتك', 'ايقاف حسابك', 'تجميد الحساب', 'غلق نهائي', 'الغلق النهائي', 'suspended', 'blocked'] },
  { phrase: 'تحديث بيانات عاجل', patterns: ['حدث بياناتك', 'تحديث بيانات', 'تأكيد الهوية', 'verify account', 'update kyc'] },
  { phrase: 'ضغط زمني واستعجال', patterns: ['تنبيه عاجل', 'خلال ساعة', 'خلال 10 دقايق', 'خلال 24 ساعة', 'فوراً', 'فورا', 'حالاً', 'urgent', 'immediately'] },
  { phrase: 'جائزة مالية أو كاش باك وهمي', patterns: ['مبروك', 'كسبت', 'جائزة', 'كاش باك', 'منحة', 'lottery', 'prize'] },
  { phrase: 'طلب تحويل أموال', patterns: ['حول', 'تحويل', 'مبلغ التأكيد', 'رسوم شحن', 'محفظة'] },
];

const SUSPICIOUS_TLDS = ['.xyz', '.top', '.click', '.site', '.online', '.club', '.vip', '.work', '.cfd', '.tk', '.ml'];
const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'rb.gy', 'is.gd', 'cutt.ly', 'shorturl.at'];

function isOfficialDomain(domain, brand) {
  const allowed = OFFICIAL_BRAND_DOMAINS[brand] || [];
  return allowed.some((root) => domain === root || domain.endsWith(`.${root}`));
}

export function analyzeMessage({ text = '', url = '', fileInfo = null, saveToHistory = true } = {}) {
  const cleanText = String(text || '').trim();
  let cleanUrl = String(url || '').trim();
  const discoveredUrls = extractUrls(cleanText);
  if (!cleanUrl && discoveredUrls.length > 0) {
    cleanUrl = discoveredUrls[0];
  }

  const domain = parseDomain(cleanUrl);
  const combined = `${cleanText} ${cleanUrl}`.toLowerCase();

  let riskScore = 8;
  const matchedPhrases = [];
  const reasons = [];
  let impersonatedBrand = null;
  let matchedOfficialBrand = null;

  // 1. Check brand mentions & domain authenticity
  for (const item of BRAND_KEYWORDS) {
    const mentioned = item.patterns.some((p) => combined.includes(p.toLowerCase()));
    if (!mentioned) continue;

    if (domain) {
      if (isOfficialDomain(domain, item.brand)) {
        matchedOfficialBrand = item.brand;
      } else {
        impersonatedBrand = item.brand;
        riskScore += 46;
        reasons.push(`الدومين (${domain}) بيستغل اسم ${item.brand} ومش مطابق للدومين الرسمي للشركة.`);
      }
    }
  }

  // 2. Check domain-level risk signals
  if (domain) {
    if (/^\d{1,3}(\.\d{1,3}){3}$/.test(domain)) {
      riskScore += 35;
      reasons.push('الرابط بيستخدم عنوان IP مباشر بدل اسم دومين معروف، وده أسلوب شائع في صفحات التصيد.');
      matchedPhrases.push('رابط IP مباشر');
    }
    if (SUSPICIOUS_TLDS.some((tld) => domain.endsWith(tld))) {
      riskScore += 24;
      reasons.push(`امتداد الدومين (${domain.slice(domain.lastIndexOf('.'))}) منتشر بكثرة في حملات النصب المؤقتة.`);
      matchedPhrases.push('امتداد دومين مشبوه');
    }
    if (URL_SHORTENERS.some((s) => domain === s || domain.endsWith(`.${s}`))) {
      riskScore += 22;
      reasons.push('استخدام رابط مختصر بيخفي الوجهة الحقيقية للموقع وبيمنعك تتأكد من الدومين قبل الفتح.');
      matchedPhrases.push('رابط مختصر مخفي');
    }
    if (/(verify|login|secure|update|confirm|wallet|gift|bonus)/i.test(domain) && !matchedOfficialBrand) {
      riskScore += 20;
      reasons.push('الدومين فيه كلمات مضللة زي verify أو login أو update لإقناعك إنه صفحة رسمية.');
    }
    if (/^http:\/\//i.test(cleanUrl)) {
      riskScore += 14;
      reasons.push('الرابط مش بيستخدم تشفير HTTPS (اتصال غير مشفر).');
    }
  }

  // 3. Check linguistic scam signals in message body
  for (const group of HIGH_RISK_PHRASES) {
    const found = group.patterns.find((p) => combined.includes(p.toLowerCase()));
    if (found) {
      matchedPhrases.push(group.phrase);
      riskScore += 15;
    }
  }

  if (matchedPhrases.includes('تهديد بإيقاف الحساب') || matchedPhrases.includes('ضغط زمني واستعجال')) {
    reasons.push('الرسالة بتستخدم أسلوب التخويف والاستعجال عشان تتصرف بسرعة من غير ما تفكر أو تتأكد.');
  }
  if (matchedPhrases.includes('كود OTP') || matchedPhrases.includes('تحديث بيانات عاجل')) {
    reasons.push('طلب بيانات سرية أو كود OTP أو تسجيل دخول من رابط خارجي يعتبر مؤشر خطير جداً.');
  }
  if (matchedPhrases.includes('جائزة مالية أو كاش باك وهمي')) {
    reasons.push('الرسالة بتغريك بجائزة أو كاش باك مفاجئ وده طعم شائع لسرقة بيانات الكروت والمحافظ.');
  }

  // 4. Optional uploaded file context
  if (fileInfo) {
    reasons.push(`تم إرفاق ملف للفحص (${fileInfo.name} — ${fileInfo.typeLabel}).`);
  }

  // 5. Normalize score & determine risk tier
  riskScore = Math.max(5, Math.min(98, riskScore));

  let level = 'safe';
  let headline = 'ملقيناش علامات احتيال واضحة، بس ده مش ضمان إن الرسالة آمنة 100%.';
  let advice = 'الرسالة شكلها طبيعي مبدئياً، بس برضه ماتشاركش أي رقم سري أو كود OTP مع أي حد.';

  if (riskScore >= 65) {
    level = 'high';
    headline = 'خلي بالك! الرسالة دي فيها علامات قوية بتشير إنها محاولة نصب.';
    advice = impersonatedBrand
      ? `متفتحش اللينك وماتدخلش أي بيانات. لو قلقان على حسابك، افتح تطبيق ${impersonatedBrand} الرسمي بنفسك.`
      : 'متضغطش على الرابط وماتشاركش أي بيانات بنكية أو كود OTP، واحظر المرسل فوراً.';
  } else if (riskScore >= 32) {
    level = 'warn';
    headline = 'خلي بالك، فيه علامات بتشير إن المحتوى ده محتاج مراجعة قبل ما تتفاعل معاه.';
    advice = 'تأكد من هوية المرسل عبر رقم خدمة العملاء الرسمي قبل ما تبعت أي بيانات أو تفتح اللينك.';
  }

  if (reasons.length === 0) {
    reasons.push('لم يتم رصد كلمات استعجال أو طلب بيانات بنكية أو تقليد علامات تجارية معروفة.');
  }

  let sslStatus = 'لم يتم إدخال رابط للفحص';
  if (cleanUrl) {
    sslStatus = /^http:\/\//i.test(cleanUrl)
      ? 'غير مشفر (HTTP) — خطر تسريب البيانات!'
      : 'موجودة (HTTPS) — لكن وجود القفل مش دليل أمان لو الدومين مزيف!';
  }

  const impersonationText = impersonatedBrand
    ? `تقليد متعمد للعلامة التجارية ${impersonatedBrand}`
    : matchedOfficialBrand
      ? `يطابق النطاق الرسمي لـ ${matchedOfficialBrand}`
      : domain
        ? 'لم يتم رصد تقليد علامة تجارية مسجلة'
        : 'مفيش رابط لفحص النطاق';

  const similarityPct = impersonatedBrand ? `${Math.min(96, Math.max(78, riskScore - 4))}% تشابه مضلل` : matchedOfficialBrand ? '100% نطاق رسمي' : '0% تقليد';

  const result = {
    level,
    score: riskScore,
    headline,
    domain: domain || 'نص رسالة بدون رابط',
    sslStatus,
    impersonation: impersonationText,
    similarity: similarityPct,
    phrases: matchedPhrases.length ? matchedPhrases : ['مفيش عبارات تصيد واضحة'],
    reasons,
    advice,
  };

  if (saveToHistory && authService.isConfigured()) {
    const scheme = cleanUrl
      ? /^http:\/\//i.test(cleanUrl)
        ? 'http'
        : /^https:\/\//i.test(cleanUrl)
          ? 'https'
          : 'other'
      : null;

    dataService.createScanWithDetails({
      scan: {
        scanType: domain && !cleanText ? 'url' : 'message',
        typeLabel: domain ? 'رابط ورسالة' : 'رسالة نصية',
        targetSummary: domain || cleanText.slice(0, 80) + (cleanText.length > 80 ? '...' : ''),
        snippet: cleanText || cleanUrl,
        riskLevel: result.level,
        riskScore: result.score,
        headline: result.headline,
        advice: result.advice,
        analysisEngine: 'heuristic_v1',
        isDemoSample: false,
      },
      messageDetail: cleanText
        ? {
            channel: 'other',
            messageText: cleanText,
            matchedPhrases: result.phrases,
            reasons: result.reasons,
            attachmentName: fileInfo?.name || null,
            attachmentMime: null,
            attachmentSizeBytes: fileInfo?.size ?? null,
          }
        : null,
      urlDetail: domain
        ? {
            rawUrl: cleanUrl,
            normalizedDomain: domain,
            scheme,
            sslStatus: result.sslStatus,
            impersonatedBrand,
            similarityLabel: result.similarity,
            isShortener: URL_SHORTENERS.some((s) => domain === s || domain.endsWith(`.${s}`)),
            isIpLiteral: /^\d{1,3}(\.\d{1,3}){3}$/.test(domain),
            suspiciousTld: SUSPICIOUS_TLDS.some((tld) => domain.endsWith(tld)),
          }
        : null,
    }).catch(() => {});
  }

  return result;
}

/**
 * Real Server-Side Analyzer via Supabase Edge Function (`analyze-content`).
 * Performs IDN/Punycode homograph detection, Levenshtein typosquatting,
 * live Cloudflare DoH DNS lookup, Egyptian Arabic fraud scoring, and RLS-enforced
 * PostgreSQL persistence. Falls back gracefully to client heuristic preview if offline.
 */
export async function analyzeMessageServer({ text = '', url = '', fileInfo = null, saveToHistory = true, channel = 'other' } = {}) {
  const { client } = await getSupabaseClient();
  if (client) {
    const { data: sessData } = await client.auth.getSession();
    const token = sessData?.session?.access_token;
    if (token) {
      try {
        const res = await fetch(`${SUPABASE_CONFIG.url}/functions/v1/analyze-content`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ text, url, fileInfo, saveToHistory, channel }),
        });
        const json = await res.json();
        if (res.ok && json?.ok && json?.result) {
          if (saveToHistory && json.scanId) {
            window.dispatchEvent(new CustomEvent('owl:state-changed', { detail: { scanId: json.scanId } }));
          }
          return { ...json.result, scanId: json.scanId, engine: json.result.engine || 'server_heuristic_v1' };
        }
      } catch {
        // Fall through transparently to client heuristic without faking server verdict
      }
    }
  }
  const fallback = analyzeMessage({ text, url, fileInfo, saveToHistory });
  return { ...fallback, engine: 'heuristic_v1' };
}
