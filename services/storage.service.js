/**
 * Unified client-side persistence layer (Demo Mode) with safe in-memory fallback.
 */

const STORAGE_KEY = 'owl_platform_state_v2';
const memoryFallback = new Map();

function createDefaultState() {
  const now = Date.now();
  return {
    user: {
      loggedIn: true,
      name: 'أحمد محمود',
      email: 'ahmed@nilefintech.eg',
      accountType: 'enterprise',
      roleLabel: 'حساب مؤسسي',
      language: 'ar-EG',
      verified: true,
    },
    settings: {
      highRiskAlerts: true,
      autoDeleteAudio: true,
      weeklyDigest: true,
    },
    sessions: [
      {
        id: 'sess-current',
        device: 'Chrome على Windows — القاهرة، مصر',
        ip: '197.45.12.88',
        current: true,
        lastActive: 'نشط دلوقتي',
      },
      {
        id: 'sess-mobile',
        device: 'Safari على iPhone — الجيزة، مصر',
        ip: '197.45.94.14',
        current: false,
        lastActive: 'منذ ساعتين',
      },
    ],
    notifications: [
      {
        id: 'notif-1',
        title: 'رصد موجة تصيد جديدة باسم InstaPay',
        body: 'تم اكتشاف 14 دومين مزيف بيستخدم كلمة verify خلال آخر 24 ساعة.',
        level: 'high',
        time: 'منذ 25 دقيقة',
        read: false,
      },
      {
        id: 'notif-2',
        title: 'تحديث التقرير الأسبوعي #W50 جاهز',
        body: 'تقدر تعاينه وتصدره PDF من صفحة التقارير الأمنية.',
        level: 'safe',
        time: 'منذ 3 ساعات',
        read: false,
      },
    ],
    scans: [
      {
        id: 'scan-1',
        category: 'message',
        typeLabel: 'رابط ورسالة',
        target: 'instapay-eg-verify.com',
        snippet: 'تنبيه عاجل من InstaPay: تم إيقاف محفظتك مؤقتاً. حدث بياناتك خلال ساعة عبر الرابط.',
        level: 'high',
        score: 94,
        createdAt: new Date(now - 12 * 60000).toISOString(),
        explanation: 'الدومين بيقلد InstaPay بإضافة verify، مع أسلوب تخويف واستعجال وطلب تسجيل دخول خارج التطبيق الرسمي.',
        reasons: [
          'الدومين مش رسمي وبيستغل اسم InstaPay مع كلمة verify.',
          'أسلوب استعجال وتهديد بإيقاف المحفظة خلال ساعة.',
          'طلب تحديث بيانات بنكية من لينك خارج التطبيق.',
        ],
        advice: 'متفتحش اللينك وماتدخلش أي رقم سري أو OTP. افتح تطبيق InstaPay الرسمي بنفسك.',
      },
      {
        id: 'scan-2',
        category: 'voice',
        typeLabel: 'تسجيل صوتي',
        target: 'مكالمة خدمة عملاء بنك مزعومة.mp3',
        snippet: 'ألو يا فندم معاك خدمة عملاء البنك، حسابك هيتوقف كمان 10 دقايق، ابعتلنا الكود دلوقتي.',
        level: 'warn',
        score: 79,
        createdAt: new Date(now - 60 * 60000).toISOString(),
        explanation: 'رصدنا طلب كود OTP واستعجال بالتحويل خلال 10 دقايق مع ادعاء صفة خدمة عملاء بنك.',
        reasons: [
          'انتحال صفة خدمة عملاء بنك وطلب كود التحقق OTP.',
          'ضغط زمني شديد ("كمان 10 دقايق" / "فوراً").',
          'نسبة التزييف الصوتي (Deepfake) 38% غير حاسمة، لكن نمط الاحتيال واضح.',
        ],
        advice: 'اقفل المكالمة فوراً، مفيش أي بنك بيطلب كود OTP في مكالمة.',
      },
      {
        id: 'scan-3',
        category: 'message',
        typeLabel: 'رسالة SMS',
        target: 'تأكيد شحنة بريد رسمية #4491',
        snippet: 'تم تأكيد طلبك رقم 8492 بنجاح. تقدر تتابع حالة الشحنة من حسابك في التطبيق.',
        level: 'safe',
        score: 12,
        createdAt: new Date(now - 26 * 3600000).toISOString(),
        explanation: 'ملقيناش علامات احتيال واضحة أو روابط مقلدة، بس خليك دايماً حذر قبل إدخال أي بيانات.',
        reasons: [
          'لا يوجد طلب لأكواد سرية أو تحويلات مالية مستعجلة.',
          'لا توجد روابط مشبوهة أو تقليد علامات تجارية.',
        ],
        advice: 'تابع شحناتك دايماً من التطبيق الرسمي للشركة.',
      },
      {
        id: 'scan-4',
        category: 'message',
        typeLabel: 'رابط ورسالة',
        target: 'fawry-cashback-eg.xyz',
        snippet: 'مبروك! كسبت 2500 جنيه كاش باك من فوري، ادخل رقم كارتك لاستلام الجائزة دلوقتي.',
        level: 'high',
        score: 91,
        createdAt: new Date(now - 38 * 3600000).toISOString(),
        explanation: 'عرض جائزة وهمية على دومين .xyz غير رسمي لسرقة بيانات الكارت البنكي.',
        reasons: [
          'استخدام امتداد دومين رخيص (.xyz) مع اسم Fawry.',
          'إغراء بجائزة مالية مقابل إدخال بيانات البطاقة.',
        ],
        advice: 'تجاهل الرسالة وامسحها، فوري مش بتطلب بيانات كارت لاستلام جوائز عبر روابط عشوائية.',
      },
      {
        id: 'scan-5',
        category: 'voice',
        typeLabel: 'تسجيل صوتي',
        target: 'رسالة_صوتية_تحويل_طارئ.wav',
        snippet: 'يا معلم أنا في مشكلة محتاج تحولي 3000 جنيه فودافون كاش حالاً وهردهملك بالليل.',
        level: 'warn',
        score: 74,
        createdAt: new Date(now - 52 * 3600000).toISOString(),
        explanation: 'نغمة استعجال وطلب تحويل مالي عاجل على محفظة إلكترونية مع جودة صوت مضغوطة.',
        reasons: [
          'طلب تحويل فلوس فوري على محفظة إلكترونية دون تحقق.',
          'ضغط عاطفي واستعجال يمنعك من التأكد.',
        ],
        advice: 'اتصل بصاحبك بنفسك على رقمه المسجل عندك قبل ما تحوّل أي جنيه.',
      },
      {
        id: 'scan-6',
        category: 'message',
        typeLabel: 'رابط موقع',
        target: 'myfawry.com/orders',
        snippet: 'رابط متابعة الطلب الرسمي داخل منصة myFawry.',
        level: 'safe',
        score: 8,
        createdAt: new Date(now - 76 * 3600000).toISOString(),
        explanation: 'الدومين يطابق النطاق الرسمي للخدمة ومفيش عبارات تصيد مصاحبة.',
        reasons: [
          'دومين رسمي معروف بدون إضافات مضللة.',
          'اتصال HTTPS مشفر بدون أنماط احتيال.',
        ],
        advice: 'تقدر تكمل بأمان مع التأكد دايماً من شريط العنوان في المتصفح.',
      },
    ],
    teamMembers: [
      { id: 'tm-1', name: 'أحمد محمود', email: 'ahmed@nilefintech.eg', role: 'مدير أمن المعلومات (Admin)', permission: 'صلاحية كاملة', permissionTone: 'primary' },
      { id: 'tm-2', name: 'سارة حسن', email: 'sara@nilefintech.eg', role: 'محلل تهديدات (SOC Analyst)', permission: 'عرض التقارير', permissionTone: 'muted' },
      { id: 'tm-3', name: 'كريم عادل', email: 'karim@nilefintech.eg', role: 'مسؤول التوعية الأمنية', permission: 'إحصائيات مجمعة', permissionTone: 'muted' },
    ],
    chatHistory: [],
    lastScanId: 'scan-1',
  };
}

function readRaw() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore storage restriction
  }
  return memoryFallback.get(STORAGE_KEY) || null;
}

function writeRaw(state) {
  memoryFallback.set(STORAGE_KEY, state);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota/private mode error
  }
}

export const storageService = {
  getState() {
    let state = readRaw();
    if (!state || !Array.isArray(state.scans)) {
      state = createDefaultState();
      writeRaw(state);
    }
    return state;
  },

  update(updater) {
    const current = this.getState();
    const next = typeof updater === 'function' ? updater(structuredClone(current)) : { ...current, ...updater };
    writeRaw(next);
    window.dispatchEvent(new CustomEvent('owl:state-changed', { detail: next }));
    return next;
  },

  addScan(scanEntry) {
    const entry = {
      id: `scan-${Date.now()}`,
      createdAt: new Date().toISOString(),
      ...scanEntry,
    };
    this.update((state) => {
      state.scans.unshift(entry);
      state.lastScanId = entry.id;
      return state;
    });
    return entry;
  },

  deleteScan(id) {
    this.update((state) => {
      state.scans = state.scans.filter((s) => s.id !== id);
      if (state.lastScanId === id) {
        state.lastScanId = state.scans[0]?.id || null;
      }
      return state;
    });
  },

  clearScans() {
    this.update((state) => {
      state.scans = [];
      state.lastScanId = null;
      return state;
    });
  },

  restoreDemoData() {
    const fresh = createDefaultState();
    writeRaw(fresh);
    window.dispatchEvent(new CustomEvent('owl:state-changed', { detail: fresh }));
    return fresh;
  },

  getLastScan() {
    const state = this.getState();
    return state.scans.find((s) => s.id === state.lastScanId) || state.scans[0] || null;
  },

  markAllNotificationsRead() {
    this.update((state) => {
      state.notifications = state.notifications.map((n) => ({ ...n, read: true }));
      return state;
    });
  },

  getChatHistory() {
    return this.getState().chatHistory || [];
  },

  saveChatHistory(messages) {
    this.update((state) => {
      state.chatHistory = messages.slice(-40);
      return state;
    });
  },

  clearChatHistory() {
    this.update((state) => {
      state.chatHistory = [];
      return state;
    });
  },
};
