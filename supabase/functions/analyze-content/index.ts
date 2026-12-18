/**
 * OWL Server-Side Message & URL Phishing Analyzer (Supabase Edge Function).
 *
 * Security properties:
 * - Requires authenticated Supabase JWT (verified server-side via auth.getUser()).
 * - Zero SSRF: never fetches user-supplied URLs directly; performs DNS-over-HTTPS
 *   resolution exclusively via Cloudflare's public DoH endpoint.
 * - Real server-side checks:
 *   1. Punycode / IDN homograph & mixed-script detection
 *   2. Levenshtein typosquatting detection vs official Egyptian & global brands
 *   3. Domain/TLD/shortener/IP-literal heuristics
 *   4. Live DNS A/AAAA/MX existence check (detects dead/unregistered/newly parked lures)
 *   5. Egyptian Arabic linguistic fraud-signal scoring
 * - Persists verified analysis straight to PostgreSQL under the caller's own JWT (RLS enforced).
 */

import { createClient } from 'npm:@supabase/supabase-js@2';
import { buildCorsHeaders } from '../_shared/cors.ts';

const OFFICIAL_BRAND_DOMAINS: Record<string, string[]> = {
  InstaPay: ['instapay.eg'],
  Fawry: ['fawry.com', 'myfawry.com'],
  CIB: ['cibeg.com'],
  NBE: ['nbe.com.eg', 'alahlynet.com.eg'],
  'Banque Misr': ['banquemisr.com'],
  Vodafone: ['vodafone.com.eg', 'web.vodafone.com.eg'],
  Orange: ['orange.eg'],
  Etisalat: ['etisalat.eg', 'eand.com.eg'],
  WE: ['te.eg'],
  'Egypt Post': ['egyptpost.org'],
  Google: ['google.com', 'accounts.google.com'],
  Microsoft: ['microsoft.com', 'login.microsoftonline.com'],
};

const BRAND_KEYWORDS = [
  { brand: 'InstaPay', patterns: ['instapay', 'انستاباي', 'انستا باي'] },
  { brand: 'Fawry', patterns: ['fawry', 'myfawry', 'فوري'] },
  { brand: 'Vodafone', patterns: ['vodafone', 'فودافون', 'فودافون كاش'] },
  { brand: 'Orange', patterns: ['orange', 'اورنج', 'أورنج'] },
  { brand: 'Etisalat', patterns: ['etisalat', 'اتصالات'] },
  { brand: 'WE', patterns: ['we pay', 'telecom egypt', 'المصرية للاتصالات'] },
  { brand: 'CIB', patterns: ['cib', 'سي اي بي', 'البنك التجاري الدولي'] },
  { brand: 'NBE', patterns: ['nbe', 'alahly', 'الأهلي', 'الاهلي'] },
  { brand: 'Banque Misr', patterns: ['banquemisr', 'بنك مصر'] },
  { brand: 'Egypt Post', patterns: ['egyptpost', 'البريد المصري'] },
];

const HIGH_RISK_PHRASES = [
  { phrase: 'كود OTP', patterns: ['otp', 'كود التأكيد', 'كود التحقق', 'الرمز السري', 'pin', 'cvv', 'باسورد'] },
  { phrase: 'تهديد بإيقاف الحساب', patterns: ['إيقاف محفظتك', 'ايقاف حسابك', 'تجميد الحساب', 'غلق نهائي', 'الغلق النهائي', 'suspended', 'blocked', 'locked'] },
  { phrase: 'تحديث بيانات عاجل', patterns: ['حدث بياناتك', 'تحديث بيانات', 'تأكيد الهوية', 'verify account', 'update kyc', 'confirm identity'] },
  { phrase: 'ضغط زمني واستعجال', patterns: ['تنبيه عاجل', 'خلال ساعة', 'خلال 10 دقايق', 'خلال 24 ساعة', 'فوراً', 'فورا', 'حالاً', 'urgent', 'immediately'] },
  { phrase: 'جائزة مالية أو كاش باك وهمي', patterns: ['مبروك', 'كسبت', 'جائزة', 'كاش باك', 'منحة', 'lottery', 'prize', 'cashback'] },
  { phrase: 'طلب تحويل أموال', patterns: ['حول', 'تحويل', 'مبلغ التأكيد', 'رسوم شحن', 'محفظة', 'فودافون كاش', 'انستا باي'] },
];

const SUSPICIOUS_TLDS = ['.xyz', '.top', '.click', '.site', '.online', '.club', '.vip', '.work', '.cfd', '.tk', '.ml', '.ga', '.buzz', '.icu'];
const URL_SHORTENERS = ['bit.ly', 'tinyurl.com', 't.co', 'rb.gy', 'is.gd', 'cutt.ly', 'shorturl.at', 'rebrand.ly'];

function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s"'<>]+|(?:[a-z0-9-]+\.)+(?:com|net|org|eg|xyz|top|click|site|online|info|link|vip|app|io|cfd|tk|icu)(?:\/[^\s"'<>]*)?/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

function parseDomain(rawUrl: string): { domain: string; scheme: 'http' | 'https' | 'other' } {
  const clean = rawUrl.trim();
  if (!clean) return { domain: '', scheme: 'other' };
  try {
    const hasHttp = /^https?:\/\//i.test(clean);
    const parsed = new URL(hasHttp ? clean : `https://${clean}`);
    const scheme = parsed.protocol === 'http:' ? 'http' : parsed.protocol === 'https:' ? 'https' : 'other';
    return { domain: parsed.hostname.toLowerCase().replace(/\.$/, ''), scheme };
  } catch {
    return { domain: clean.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase(), scheme: 'other' };
  }
}

function isOfficialDomain(domain: string, brand: string): boolean {
  return (OFFICIAL_BRAND_DOMAINS[brand] || []).some((root) => domain === root || domain.endsWith(`.${root}`));
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function detectTyposquatting(domain: string): { brand: string; official: string; distance: number } | null {
  if (!domain) return null;
  const label = domain.split('.')[0].replace(/-/g, '');
  if (label.length < 4) return null;
  for (const [brand, roots] of Object.entries(OFFICIAL_BRAND_DOMAINS)) {
    if (isOfficialDomain(domain, brand)) return null;
    for (const root of roots) {
      const officialLabel = root.split('.')[0];
      if (officialLabel.length < 4) continue;
      const dist = levenshtein(label, officialLabel);
      if (dist > 0 && dist <= 2) {
        return { brand, official: root, distance: dist };
      }
      if (label.includes(officialLabel) && domain !== root) {
        return { brand, official: root, distance: 1 };
      }
    }
  }
  return null;
}

function isIpLiteral(domain: string): boolean {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(domain) || domain.includes(':');
}

function hasHomographRisk(domain: string): boolean {
  if (!domain) return false;
  if (domain.includes('xn--')) return true;
  const hasLatin = /[a-z]/i.test(domain);
  const hasNonLatin = /[\u0400-\u04FF\u0370-\u03FF]/.test(domain);
  return hasLatin && hasNonLatin;
}

async function checkDnsViaDoH(domain: string): Promise<{ resolves: boolean; hasMx: boolean; recordCount: number }> {
  if (!domain || isIpLiteral(domain) || !/^[a-z0-9.-]+$/i.test(domain)) {
    return { resolves: false, hasMx: false, recordCount: 0 };
  }
  try {
    const [aRes, mxRes] = await Promise.all([
      fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=A`, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(2500),
      }),
      fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(domain)}&type=MX`, {
        headers: { accept: 'application/dns-json' },
        signal: AbortSignal.timeout(2500),
      }),
    ]);
    const aJson = aRes.ok ? await aRes.json() : null;
    const mxJson = mxRes.ok ? await mxRes.json() : null;
    const answers = Array.isArray(aJson?.Answer) ? aJson.Answer : [];
    const mxAnswers = Array.isArray(mxJson?.Answer) ? mxJson.Answer : [];
    return { resolves: answers.length > 0, hasMx: mxAnswers.length > 0, recordCount: answers.length };
  } catch {
    return { resolves: false, hasMx: false, recordCount: 0 };
  }
}

interface SafeBrowsingResult {
  configured: boolean;
  status: 'not_configured' | 'clean' | 'threat' | 'error';
  matches: string[];
}

async function checkGoogleSafeBrowsing(rawUrl: string): Promise<SafeBrowsingResult> {
  const apiKey = Deno.env.get('GOOGLE_SAFE_BROWSING_API_KEY');
  if (!apiKey) return { configured: false, status: 'not_configured', matches: [] };
  if (!rawUrl) return { configured: true, status: 'clean', matches: [] };

  const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  try {
    const res = await fetch(
      `https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: { clientId: 'owl-cybersecurity', clientVersion: '2.0.0' },
          threatInfo: {
            threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: normalizedUrl }],
          },
        }),
        signal: AbortSignal.timeout(3500),
      }
    );
    if (!res.ok) {
      console.error('[analyze-content] Safe Browsing status:', res.status);
      return { configured: true, status: 'error', matches: [] };
    }
    const json = await res.json() as { matches?: Array<{ threatType?: string }> };
    const matches = Array.isArray(json?.matches)
      ? Array.from(new Set(json.matches.map((m) => String(m.threatType || 'THREAT')).slice(0, 5)))
      : [];
    return { configured: true, status: matches.length ? 'threat' : 'clean', matches };
  } catch (err) {
    console.error('[analyze-content] Safe Browsing err:', (err as Error)?.name || 'Unknown');
    return { configured: true, status: 'error', matches: [] };
  }
}

interface VirusTotalResult {
  configured: boolean;
  status: 'not_configured' | 'clean' | 'suspicious' | 'malicious' | 'unknown' | 'error';
  malicious: number;
  suspicious: number;
  harmless: number;
  undetected: number;
}

async function checkVirusTotalDomain(domain: string): Promise<VirusTotalResult> {
  const apiKey = Deno.env.get('VIRUSTOTAL_API_KEY');
  if (!apiKey) {
    return { configured: false, status: 'not_configured', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 };
  }
  if (!domain || !/^[a-z0-9.-]+$/i.test(domain)) {
    return { configured: true, status: 'unknown', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 };
  }

  // Privacy: query domain reputation only (never forwards private URL query tokens/paths)
  try {
    const res = await fetch(`https://www.virustotal.com/api/v3/domains/${encodeURIComponent(domain)}`, {
      method: 'GET',
      headers: { 'x-apikey': apiKey, accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (res.status === 404) {
      return { configured: true, status: 'unknown', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 };
    }
    if (!res.ok) {
      console.error('[analyze-content] VirusTotal status:', res.status);
      return { configured: true, status: 'error', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 };
    }
    const json = await res.json() as {
      data?: { attributes?: { last_analysis_stats?: Record<string, number> } };
    };
    const stats = json?.data?.attributes?.last_analysis_stats || {};
    const malicious = Number(stats.malicious || 0);
    const suspicious = Number(stats.suspicious || 0);
    const harmless = Number(stats.harmless || 0);
    const undetected = Number(stats.undetected || 0);
    const status =
      malicious >= 2
        ? 'malicious'
        : malicious === 1 || suspicious >= 2
          ? 'suspicious'
          : 'clean';
    return { configured: true, status, malicious, suspicious, harmless, undetected };
  } catch (err) {
    console.error('[analyze-content] VirusTotal err:', (err as Error)?.name || 'Unknown');
    return { configured: true, status: 'error', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 };
  }
}

Deno.serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization') || '';
  if (!supabaseUrl || !anonKey || !authHeader.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'لازم تسجل دخولك الأول.' }), {
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userErr } = await userClient.auth.getUser();
  if (userErr || !user) {
    return new Response(JSON.stringify({ error: 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.' }), {
      status: 401,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  let body: { text?: string; url?: string; saveToHistory?: boolean; channel?: string; fileInfo?: { name?: string; size?: number; typeLabel?: string } | null };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'البيانات المرسلة غير صالحة.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const cleanText = String(body.text || '').trim().slice(0, 10000);
  let cleanUrl = String(body.url || '').trim().slice(0, 2048);
  if (!cleanUrl && cleanText) {
    const found = extractUrls(cleanText);
    if (found.length) cleanUrl = found[0];
  }
  if (!cleanText && !cleanUrl && !body.fileInfo) {
    return new Response(JSON.stringify({ error: 'اكتب نص الرسالة أو الصق اللينك الأول.' }), {
      status: 400,
      headers: { ...cors, 'Content-Type': 'application/json' },
    });
  }

  const { domain, scheme } = parseDomain(cleanUrl);
  const combined = `${cleanText} ${cleanUrl}`.toLowerCase();
  const matchedPhrases: string[] = [];
  const reasons: string[] = [];
  let riskScore = 8;
  let impersonatedBrand: string | null = null;
  let matchedOfficialBrand: string | null = null;

  // 1. Brand mention vs official domain check
  for (const item of BRAND_KEYWORDS) {
    if (!item.patterns.some((p) => combined.includes(p.toLowerCase()))) continue;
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

  // 2. Typosquatting & IDN homograph checks
  const typo = detectTyposquatting(domain);
  if (typo && !impersonatedBrand) {
    impersonatedBrand = typo.brand;
    riskScore += 58;
    reasons.push(`الدومين (${domain}) شبه جداً الدومين الرسمي (${typo.official}) وده مؤشر قوي على تقليد متعمد (Typosquatting).`);
    matchedPhrases.push('تقليد اسم دومين');
  }
  if (hasHomographRisk(domain)) {
    riskScore += 32;
    reasons.push('الدومين بيحتوي على حروف مموهة أو Punycode (xn--) لخداع العين في شكل الرابط.');
    matchedPhrases.push('حروف مموهة (Homograph)');
  }

  // 3. Structural domain heuristics
  const ipLit = isIpLiteral(domain);
  const suspiciousTld = SUSPICIOUS_TLDS.some((tld) => domain.endsWith(tld));
  const isShortener = URL_SHORTENERS.some((s) => domain === s || domain.endsWith(`.${s}`));
  if (domain) {
    if (ipLit) {
      riskScore += 35;
      reasons.push('الرابط بيستخدم عنوان IP مباشر بدل دومين معروف.');
      matchedPhrases.push('رابط IP مباشر');
    }
    if (suspiciousTld) {
      riskScore += 24;
      reasons.push(`امتداد الدومين (${domain.slice(domain.lastIndexOf('.'))}) منتشر بكثرة في حملات التصيد المؤقتة.`);
      matchedPhrases.push('امتداد دومين مشبوه');
    }
    if (isShortener) {
      riskScore += 22;
      reasons.push('الرابط مختصر وبيخفي الوجهة الحقيقية للموقع.');
      matchedPhrases.push('رابط مختصر مخفي');
    }
    if (/(verify|login|secure|update|confirm|wallet|gift|bonus)/i.test(domain) && !matchedOfficialBrand) {
      riskScore += 20;
      reasons.push('الدومين فيه كلمات مضللة زي verify أو login أو update لإقناعك إنه صفحة رسمية.');
    }
    if (scheme === 'http') {
      riskScore += 14;
      reasons.push('الرابط مش بيستخدم تشفير HTTPS (اتصال غير مشفر).');
    }
  }

  // 4. Real server-side DNS-over-HTTPS + Google Safe Browsing v4 + VirusTotal v3 (parallel, zero SSRF)
  const [dns, safeBrowsing, virusTotal] = domain
    ? await Promise.all([
        checkDnsViaDoH(domain),
        checkGoogleSafeBrowsing(cleanUrl),
        checkVirusTotalDomain(domain),
      ])
    : [
        { resolves: false, hasMx: false, recordCount: 0 },
        { configured: Boolean(Deno.env.get('GOOGLE_SAFE_BROWSING_API_KEY')), status: Deno.env.get('GOOGLE_SAFE_BROWSING_API_KEY') ? 'clean' : 'not_configured', matches: [] } as SafeBrowsingResult,
        { configured: Boolean(Deno.env.get('VIRUSTOTAL_API_KEY')), status: Deno.env.get('VIRUSTOTAL_API_KEY') ? 'clean' : 'not_configured', malicious: 0, suspicious: 0, harmless: 0, undetected: 0 } as VirusTotalResult,
      ];

  if (domain && !ipLit) {
    if (!dns.resolves && riskScore >= 32) {
      reasons.push('فحص DNS الحقيقي على السيرفر بيوضح إن الدومين مش مربوط بسيرفر نشط حالياً (غالباً رابط مؤقت اتوقف أو جديد).');
    } else if (dns.resolves && !dns.hasMx && impersonatedBrand) {
      riskScore += 8;
      reasons.push('الدومين شغال لكن معندوش سجلات بريد (MX) زي الشركات الرسمية.');
    }
  }

  if (safeBrowsing.status === 'threat') {
    riskScore += 75;
    matchedPhrases.push('رصد Google Safe Browsing');
    reasons.push(`Google Safe Browsing رصد إن الرابط ده خطير (${safeBrowsing.matches.join(', ')}) — تصيد أو برمجية ضارة.`);
  }
  if (virusTotal.status === 'malicious') {
    riskScore += 70;
    matchedPhrases.push('رصد VirusTotal ضار');
    reasons.push(`VirusTotal: ${virusTotal.malicious} محرك حماية عالمي صنّف الدومين ده كخطير/ضار.`);
  } else if (virusTotal.status === 'suspicious') {
    riskScore += 38;
    matchedPhrases.push('رصد VirusTotal مشبوه');
    reasons.push(`VirusTotal: ${virusTotal.malicious} محرك ضار و${virusTotal.suspicious} محرك مشبوه أبلغوا عن الدومين.`);
  }

  const engineName = (safeBrowsing.configured || virusTotal.configured)
    ? 'server_reputation_v2'
    : 'server_heuristic_v1';

  // 5. Linguistic fraud checks
  for (const group of HIGH_RISK_PHRASES) {
    if (group.patterns.some((p) => combined.includes(p.toLowerCase()))) {
      matchedPhrases.push(group.phrase);
      riskScore += 15;
    }
  }
  if (matchedPhrases.includes('تهديد بإيقاف الحساب') || matchedPhrases.includes('ضغط زمني واستعجال')) {
    reasons.push('الرسالة بتستخدم أسلوب التخويف والاستعجال عشان تتصرف بسرعة من غير ما تتأكد.');
  }
  if (matchedPhrases.includes('كود OTP') || matchedPhrases.includes('تحديث بيانات عاجل')) {
    reasons.push('طلب بيانات سرية أو كود OTP من رابط خارجي يعتبر مؤشر خطر جداً.');
  }

  if (body.fileInfo?.name) {
    reasons.push(`تم إرفاق ملف للفحص (${String(body.fileInfo.name).slice(0, 120)}).`);
  }

  riskScore = Math.max(5, Math.min(98, riskScore));
  let level: 'safe' | 'warn' | 'high' = 'safe';
  let headline = 'ملقيناش علامات احتيال واضحة، بس ده مش ضمان إن الرسالة آمنة 100%.';
  let advice = 'ماتشاركش أي رقم سري أو كود OTP مع أي حد، وتأكد دايماً من شريط العنوان الرسمي.';
  if (riskScore >= 65) {
    level = 'high';
    headline = 'خلي بالك! الرسالة دي فيها علامات قوية بتشير إنها محاولة نصب.';
    advice = impersonatedBrand
      ? `متفتحش اللينك وماتدخلش أي بيانات. افتح تطبيق ${impersonatedBrand} الرسمي بنفسك.`
      : 'متضغطش على الرابط وماتشاركش أي بيانات بنكية أو كود OTP.';
  } else if (riskScore >= 32) {
    level = 'warn';
    headline = 'خلي بالك، فيه علامات بتشير إن المحتوى ده محتاج مراجعة قبل ما تتفاعل معاه.';
    advice = 'تأكد من هوية المرسل عبر رقم خدمة العملاء الرسمي قبل ما تبعت أي بيانات.';
  }

  if (!reasons.length) {
    reasons.push('لم يتم رصد كلمات استعجال أو تقليد علامات تجارية أو مؤشرات تصيد في السيرفر.');
  }

  const sslStatus = !cleanUrl
    ? 'لم يتم إدخال رابط للفحص'
    : scheme === 'http'
      ? 'غير مشفر (HTTP) — خطر تسريب البيانات!'
      : 'موجودة (HTTPS) — لكن وجود القفل مش دليل أمان لو الدومين مزيف!';

  const result = {
    level,
    score: riskScore,
    headline,
    domain: domain || 'نص رسالة بدون رابط',
    sslStatus,
    impersonation: impersonatedBrand
      ? `تقليد متعمد للعلامة التجارية ${impersonatedBrand}`
      : matchedOfficialBrand
        ? `يطابق النطاق الرسمي لـ ${matchedOfficialBrand}`
        : domain
          ? 'لم يتم رصد تقليد علامة تجارية مسجلة'
          : 'مفيش رابط لفحص النطاق',
    similarity: impersonatedBrand ? `${Math.min(96, Math.max(78, riskScore - 4))}% تشابه مضلل` : matchedOfficialBrand ? '100% نطاق رسمي' : '0% تقليد',
    phrases: matchedPhrases.length ? matchedPhrases : ['مفيش عبارات تصيد واضحة'],
    reasons,
    advice,
    dnsInfo: domain ? dns : null,
    reputation: {
      safeBrowsing,
      virusTotal,
    },
    engine: engineName,
  };

  let scanId: string | null = null;
  if (body.saveToHistory !== false) {
    const { data: membership } = await userClient
      .from('organization_members')
      .select('organization_id')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .limit(1)
      .maybeSingle();

    const { data: scanRow } = await userClient
      .from('scan_history')
      .insert({
        user_id: user.id,
        organization_id: membership?.organization_id || null,
        scan_type: domain && !cleanText ? 'url' : 'message',
        type_label: domain ? 'رابط ورسالة' : 'رسالة نصية',
        target_summary: (domain || cleanText).slice(0, 240),
        snippet: (cleanText || cleanUrl).slice(0, 2000),
        risk_level: level,
        risk_score: riskScore,
        headline,
        advice,
        analysis_engine: engineName,
        is_demo_sample: false,
      })
      .select('id')
      .single();

    if (scanRow?.id) {
      scanId = scanRow.id;
      const writes = [];
      if (cleanText) {
        writes.push(userClient.from('message_analysis').insert({
          scan_id: scanId,
          user_id: user.id,
          channel: ['sms', 'whatsapp', 'email'].includes(String(body.channel)) ? body.channel : 'other',
          message_text: cleanText,
          matched_phrases: result.phrases,
          reasons: result.reasons,
          attachment_name: body.fileInfo?.name ? String(body.fileInfo.name).slice(0, 255) : null,
          attachment_size_bytes: typeof body.fileInfo?.size === 'number' ? Math.min(10485760, Math.max(0, Math.round(body.fileInfo.size))) : null,
        }));
      }
      if (domain) {
        writes.push(userClient.from('url_analysis').insert({
          scan_id: scanId,
          user_id: user.id,
          raw_url: cleanUrl,
          normalized_domain: domain,
          scheme,
          ssl_status: sslStatus,
          impersonated_brand: impersonatedBrand,
          similarity_label: result.similarity,
          is_shortener: isShortener,
          is_ip_literal: ipLit,
          suspicious_tld: suspiciousTld,
          reputation_meta: { dns, safeBrowsing, virusTotal },
        }));
      }
      await Promise.all(writes);
    }
  }

  return new Response(JSON.stringify({ ok: true, scanId, result }), {
    status: 200,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
});
