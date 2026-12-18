/**
 * Threat Intelligence Service.
 * - `fetchLiveThreatIntel`: REAL privacy-safe aggregated feed from PostgreSQL via
 *   `get_threat_intelligence_summary` RPC (zero PII, zero raw user text/URLs).
 * - `queryThreatIntel`: explicit Demo preview dataset used ONLY when user clicks
 *   the Demo preview toggle.
 */

import { getSupabaseClient } from './supabase-client.js';

export async function fetchLiveThreatIntel({ search = '', category = 'all', timeframe = '30d' } = {}) {
  const days = timeframe === '7d' ? 7 : timeframe === '90d' ? 90 : 30;
  const cat = ['phishing', 'voice'].includes(category) ? category : 'all';
  const cleanSearch = String(search || '').trim().slice(0, 64);

  const { client } = await getSupabaseClient();
  if (!client) {
    return { ok: false, error: 'قاعدة البيانات مش متوصلة حالياً.' };
  }

  const { data, error } = await client.rpc('get_threat_intelligence_summary', {
    p_days: days,
    p_category: cat,
    p_search: cleanSearch,
  });

  if (error || !data) {
    return { ok: false, error: 'تعذر تحميل بيانات استخبارات التهديدات الحية حالياً.' };
  }

  const totalCount = Number(data.totalCount || 0);
  const phishingCount = Number(data.phishingCount || 0);
  const voiceCount = Number(data.voiceCount || 0);
  const highCount = Number(data.highCount || 0);
  const brandBreakdown = Array.isArray(data.brandBreakdown) ? data.brandBreakdown : [];
  const keywords = Array.isArray(data.keywords) ? data.keywords : [];
  const campaigns = Array.isArray(data.campaigns)
    ? data.campaigns.map((c) => ({
        brand: String(c.brand || ''),
        category: String(c.category || 'phishing'),
        typeLabel: String(c.typeLabel || ''),
        pattern: String(c.pattern || ''),
        count: Number(c.count || 0),
        severity: c.severity === 'high' ? 'high' : 'warn',
        lastSeen: c.lastSeen || null,
        engines: Array.isArray(c.engines) ? c.engines : [],
        summary: `تم رصد ${Number(c.count || 0)} حالة مجمعة ومجهولة الهوية خلال آخر ${days} يوم.`,
      }))
    : [];

  return {
    ok: true,
    live: true,
    windowDays: days,
    voiceComboPct: Number(data.voiceComboPct || 0),
    campaigns,
    brandBreakdown,
    keywords,
    stats: {
      totalCount,
      phishingCount,
      voiceCount,
      topBrandsLabel: brandBreakdown.slice(0, 3).map((b) => b.brand).join(' / ') || 'لسه مفيش رصد',
      topPattern: campaigns[0]?.pattern || 'لسه مفيش نمط متكرر',
      threatLevel:
        totalCount === 0
          ? 'هادئ — لا توجد تهديدات مسجلة'
          : highCount >= 5
            ? 'مرتفع — نشاط خطير مرصود'
            : highCount > 0
              ? 'متوسط — حالات عالية الخطورة مسجلة'
              : 'منخفض — تحذيرات للمتابعة',
      isHighAlert: highCount >= 5,
    },
  };
}

const THREAT_CAMPAIGNS = [
  {
    id: 'camp-1',
    brand: 'InstaPay',
    category: 'phishing',
    typeLabel: 'تصيد إلكتروني (Phishing)',
    pattern: 'تحديث بيانات المحفظة',
    timeframe: '7d',
    count: 540,
    severity: 'high',
    summary: 'موجة SMS بتدعي إيقاف محفظة InstaPay خلال ساعة عبر دومينات بتنتهي بـ verify.',
    keywords: ['إيقاف الحساب', 'تحديث فوري', 'خلال ساعة'],
  },
  {
    id: 'camp-2',
    brand: 'Fawry',
    category: 'phishing',
    typeLabel: 'تصيد إلكتروني (Phishing)',
    pattern: 'جائزة كاش باك وهمية',
    timeframe: '30d',
    count: 420,
    severity: 'high',
    summary: 'رسائل واتساب فيها روابط .xyz بتوعد بجائزة مالية مقابل إدخال رقم الكارت.',
    keywords: ['جائزة مالية', 'كود التأكيد OTP'],
  },
  {
    id: 'camp-3',
    brand: 'بنوك محلية',
    category: 'voice',
    typeLabel: 'احتيال صوتي',
    pattern: 'انتحال خدمة عملاء البنك',
    timeframe: '7d',
    count: 295,
    severity: 'high',
    summary: 'مكالمات صوتية بتستعجل الضحية يبعت كود OTP لتفادي إيقاف الحساب البنكي.',
    keywords: ['كود التأكيد OTP', 'إيقاف الحساب'],
  },
  {
    id: 'camp-4',
    brand: 'Vodafone Cash',
    category: 'voice',
    typeLabel: 'احتيال صوتي',
    pattern: 'تحويل طارئ على محفظة',
    timeframe: '30d',
    count: 233,
    severity: 'warn',
    summary: 'فويس نوت قصيرة بتطلب تحويل مبالغ سريعة بانتحال شخصية قريب أو زميل عمل.',
    keywords: ['تحويل فوري', 'خلال 24 ساعة'],
  },
  {
    id: 'camp-5',
    brand: 'شركات شحن وبريد',
    category: 'phishing',
    typeLabel: 'تصيد إلكتروني (Phishing)',
    pattern: 'رسوم شحن جمركية وهمية',
    timeframe: '90d',
    count: 930,
    severity: 'warn',
    summary: 'روابط دفع مزيفة بتطلب 35 جنيه رسوم توصيل لسرقة بيانات الفيزا.',
    keywords: ['تحديث فوري', 'رسوم شحن'],
  },
];

const TIMEFRAME_MULTIPLIER = {
  '7d': 0.35,
  '30d': 1,
  '90d': 2.35,
};

export function queryThreatIntel({ search = '', category = 'all', timeframe = '30d' } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const mult = TIMEFRAME_MULTIPLIER[timeframe] || 1;

  const filtered = THREAT_CAMPAIGNS.filter((c) => {
    const matchCat = category === 'all' || c.category === category;
    const matchTf =
      timeframe === '90d' ||
      (timeframe === '30d' && (c.timeframe === '7d' || c.timeframe === '30d')) ||
      (timeframe === '7d' && c.timeframe === '7d');
    const matchSearch =
      !q ||
      c.brand.toLowerCase().includes(q) ||
      c.pattern.toLowerCase().includes(q) ||
      c.summary.toLowerCase().includes(q) ||
      c.typeLabel.toLowerCase().includes(q);
    return matchCat && matchTf && matchSearch;
  });

  const phishingCount = Math.round(
    filtered.filter((c) => c.category === 'phishing').reduce((acc, c) => acc + c.count * mult, 0)
  );
  const voiceCount = Math.round(
    filtered.filter((c) => c.category === 'voice').reduce((acc, c) => acc + c.count * mult, 0)
  );
  const totalCount = phishingCount + voiceCount;

  const brandTotals = new Map();
  for (const item of filtered) {
    brandTotals.set(item.brand, (brandTotals.get(item.brand) || 0) + item.count * mult);
  }
  const brandBreakdown = Array.from(brandTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([brand, val]) => ({
      brand,
      count: Math.round(val),
      pct: totalCount > 0 ? Math.max(4, Math.round((val / totalCount) * 100)) : 0,
    }));

  const topBrand = brandBreakdown[0]?.brand || 'لا توجد بيانات مطابقة';
  const topPattern = filtered[0]?.pattern || 'غير محدد';

  const keywordMap = new Map();
  for (const item of filtered) {
    for (const kw of item.keywords) {
      keywordMap.set(kw, (keywordMap.get(kw) || 0) + Math.round(item.count * mult * 0.42));
    }
  }
  const keywords = Array.from(keywordMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([word, count]) => ({ word, count }));

  return {
    campaigns: filtered,
    stats: {
      totalCount,
      phishingCount,
      voiceCount,
      topBrandsLabel: brandBreakdown.slice(0, 3).map((b) => b.brand).join(' / ') || topBrand,
      topPattern,
      threatLevel: totalCount > 1200 ? 'مرتفع — موجة SMS نشطة' : totalCount > 0 ? 'متوسط — متابعة مستمرة' : 'مفيش نتائج مطابقة للبحث',
      isHighAlert: totalCount > 1200,
    },
    brandBreakdown,
    keywords,
  };
}
