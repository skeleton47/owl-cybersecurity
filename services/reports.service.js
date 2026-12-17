/**
 * Security Reports Service (Demo Report Previews & Export).
 */

export const REPORTS_CATALOG = [
  {
    id: 'rep-w50',
    docId: 'بومه-2026-W50',
    badge: 'تقرير أسبوعي',
    badgeClass: 'text-primary',
    title: 'ملخص التهديدات الأسبوعي #W50',
    description: 'مقارنة بين محاولات التصيد والاحتيال الصوتي مقارنة بالأسبوع اللي فات (+14% تصيد).',
    periodA: { label: 'نوفمبر 2026', value: '112 تهديد' },
    periodB: { label: 'ديسمبر 2026 (حتى الآن)', value: '146 تهديد', highlight: 'text-secondary' },
    responseRate: { label: 'نسبة الاستجابة الوقائية', value: '96.4%' },
    highlights: [
      'رصد 42 دومين جديد بيحاول يقلد InstaPay وFawry باستخدام SSL مجاني.',
      'انخفاض وقت التنبيه للموظفين لمتوسط 4 دقائق من لحظة البلاغ.',
      'توصية الأسبوع: تفعيل تنبيهات الروابط المختصرة لكل فرق المالية والدعم.',
    ],
  },
  {
    id: 'rep-phishing',
    docId: 'بومه-2026-MSG42',
    badge: 'تحليل الرسائل',
    badgeClass: 'text-secondary',
    title: 'تقرير حملات تقليد InstaPay وFawry',
    description: 'تحليل تقني لـ 42 دومين مزيف وعبارات الاستعجال المستخدمة في الرسائل.',
    periodA: { label: 'دومينات متصلة بـ SSL مجاني', value: '39 من 42' },
    periodB: { label: 'محاولات سرقة OTP', value: '84 حالة', highlight: 'text-secondary' },
    responseRate: { label: 'نسبة الاكتشاف المسبق', value: '94.8%' },
    highlights: [
      'أكتر الكلمات المستغلة: "إيقاف محفظتك مؤقتاً" و"حدث بياناتك خلال ساعة".',
      'معظم الروابط استضافتها عمرها أقل من 7 أيام وبتنتهي بـ .com أو .xyz.',
      'كل العلامات التجارية المتأثرة تم توثيقها وتحديث قائمة الفحص الفوري.',
    ],
  },
  {
    id: 'rep-voice',
    docId: 'بومه-2026-VOC19',
    badge: 'تحليل الصوت',
    badgeClass: 'text-tertiary-container',
    title: 'التقرير الشهري للاحتيال الصوتي',
    description: 'تفصيل لأنماط انتحال خدمة العملاء وحدود كشف التزييف الصوتي.',
    periodA: { label: 'فويس نوت ومكالمات مفحوصة', value: '89 تسجيل' },
    periodB: { label: 'حالات ضغط مالي / OTP', value: '19 حالة', highlight: 'text-tertiary-container' },
    responseRate: { label: 'دقة رصد النمط الكلامي', value: '91.2%' },
    highlights: [
      '54% من التسجيلات المشبوهة بتجمع بين انتحال خدمة العملاء وطلب تحويل سريع.',
      'نوضح بشفافية حدود نماذج Deepfake عند التعامل مع صوت مضغوط عبر واتساب.',
      'توعية الفرق بقاعدة ذهبية: مفيش أي بنك بيطلب OTP في مكالمة.',
    ],
  },
];
