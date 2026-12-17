const PROJECT_ROOT = new URL('../', import.meta.url).href;

export function resolvePath(relativePath) {
  return new URL(relativePath.replace(/^\/+/, ''), PROJECT_ROOT).href;
}

export const APP_CONFIG = {
  brandArabic: 'بومه',
  brandEnglish: 'OWL',
  tagline: 'عينك اللي بتشوف الخطر قبل ما تقع فيه',
  demoMode: true,
  demoBadgeText: 'وضع العرض الذكي (Demo)',
  modelUrl: resolvePath('assets/models/owl-robot.glb'),
  fallbackModelUrl: resolvePath('Meshy_AI_Robotic_Owl_Lite_Model_20261216_image-to-3d-texture.glb'),
  routes: {
    home: resolvePath('index.html'),
    auth: resolvePath('pages/auth.html'),
    dashboard: resolvePath('pages/dashboard.html'),
    messageIntel: resolvePath('pages/message-intelligence.html'),
    voiceIntel: resolvePath('pages/voice-intelligence.html'),
    threatIntel: resolvePath('pages/threat-intelligence.html'),
    scanHistory: resolvePath('pages/scan-history.html'),
    reports: resolvePath('pages/reports.html'),
    enterprise: resolvePath('pages/enterprise.html'),
    settings: resolvePath('pages/settings.html'),
  },
  sidebarItems: [
    { id: 'dashboard', label: 'الرئيسية', icon: 'dashboard', href: resolvePath('pages/dashboard.html') },
    { id: 'message-intel', label: 'تحليل الرسائل والروابط', icon: 'mark_email_read', href: resolvePath('pages/message-intelligence.html') },
    { id: 'voice-intel', label: 'تحليل التسجيلات الصوتية', icon: 'graphic_eq', href: resolvePath('pages/voice-intelligence.html') },
    { id: 'threat-intel', label: 'استخبارات التهديدات', icon: 'monitoring', href: resolvePath('pages/threat-intelligence.html') },
    { id: 'scan-history', label: 'سجل الفحوصات', icon: 'history', href: resolvePath('pages/scan-history.html') },
    { id: 'reports', label: 'التقارير', icon: 'description', href: resolvePath('pages/reports.html') },
    { id: 'enterprise', label: 'بوابة المؤسسات', icon: 'apartment', href: resolvePath('pages/enterprise.html') },
    { id: 'settings', label: 'الإعدادات', icon: 'settings', href: resolvePath('pages/settings.html') },
  ],
};
