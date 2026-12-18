/**
 * Profile, Password, Sessions & Security Audit Log page controller.
 * Backed directly by Supabase Auth + PostgreSQL RLS tables.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { authService } from '../../services/auth.service.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { dataService } from '../../services/data.service.js';
import { el } from '../../utils/dom.js';
import { formatDateTimeExact } from '../../utils/format.js';

const EVENT_LABELS = {
  'auth.registered': 'إنشاء الحساب',
  'auth.email_verified': 'تأكيد البريد الإلكتروني',
  'scan.created': 'عملية فحص جديدة',
  'scan.deleted': 'حذف سجل فحص',
  'settings.updated': 'تحديث إعدادات الأمان والخصوصية',
  'org.created': 'إنشاء مؤسسة',
  'org.member_added': 'إضافة عضو للفريق',
  'org.member_updated': 'تعديل صلاحية عضو',
  'org.member_removed': 'إزالة عضو من الفريق',
};

const ROLE_LABELS = {
  platform_admin: 'مدير المنصة',
  org_admin: 'مدير مؤسسة',
  org_member: 'عضو مؤسسة',
  individual: 'حساب فردي',
};

export function mountPage() {
  initAppShell({
    activePage: 'settings',
    pageTitle: 'الملف الشخصي والإعدادات',
    pageSubtitle: 'تحكم في بيانات حسابك، كلمة المرور، الجلسات النشطة، وسجل الأمان',
  });
  initOwlAssistant({ pageId: 'settings' });

  const profileForm = document.getElementById('profile-form');
  const passwordForm = document.getElementById('password-form');
  const nameInput = document.getElementById('settings-name');
  const emailInput = document.getElementById('settings-email');
  const langSelect = document.getElementById('settings-lang');
  const rolesBadge = document.getElementById('settings-roles-badge');

  const curPassInput = document.getElementById('settings-current-password');
  const newPassInput = document.getElementById('settings-password');
  const confirmPassInput = document.getElementById('settings-password-confirm');

  const alertCheck = document.getElementById('pref-high-risk-alerts');
  const autoDelCheck = document.getElementById('pref-auto-delete-audio');
  const loginAlertCheck = document.getElementById('pref-login-alerts');
  const sessionsList = document.getElementById('active-sessions-list');
  const auditList = document.getElementById('audit-logs-list');

  const mfaBadge = document.getElementById('mfa-status-badge');
  const mfaFactorsList = document.getElementById('mfa-factors-list');
  const mfaEnrollBtn = document.getElementById('mfa-enroll-btn');
  const mfaEnrollBox = document.getElementById('mfa-enroll-box');
  const mfaQrImg = document.getElementById('mfa-qr-img');
  const mfaSecretCode = document.getElementById('mfa-secret-code');
  const mfaVerifyCode = document.getElementById('mfa-verify-code');
  const mfaVerifyBtn = document.getElementById('mfa-verify-btn');
  const mfaCancelBtn = document.getElementById('mfa-cancel-btn');
  const mfaCopyBtn = document.getElementById('mfa-copy-secret');
  let pendingEnrollFactorId = null;

  async function loadMfaStatus() {
    if (!mfaBadge || !mfaFactorsList) return;
    const mfa = await authService.getMfaStatus();
    if (!mfa.ok) {
      mfaBadge.textContent = 'تعذر التحقق';
      return;
    }
    const verified = mfa.verifiedTotpFactors || [];
    if (verified.length > 0) {
      mfaBadge.textContent = 'مفعّل (AAL2)';
      mfaBadge.className = 'px-gutter-sm py-gutter-xs rounded-full bg-primary/15 border border-primary/40 font-label text-label-sm text-primary';
      if (mfaEnrollBtn) mfaEnrollBtn.hidden = true;
    } else {
      mfaBadge.textContent = 'غير مفعّل';
      mfaBadge.className = 'px-gutter-sm py-gutter-xs rounded-full bg-surface-container-high border border-outline-variant font-label text-label-sm text-on-surface-variant';
      if (mfaEnrollBtn) mfaEnrollBtn.hidden = false;
    }

    mfaFactorsList.innerHTML = '';
    for (const f of verified) {
      mfaFactorsList.appendChild(
        el('div', { className: 'flex flex-wrap items-center justify-between gap-2 p-gutter-sm rounded bg-surface-container-low border border-outline-variant' }, [
          el('div', { className: 'min-w-0' }, [
            el('p', { className: 'font-label text-label-sm text-on-surface truncate', text: f.friendly_name || 'تطبيق المصادقة (TOTP)' }),
            el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: `تم التفعيل: ${formatDateTimeExact(f.updated_at || f.created_at)}` }),
          ]),
          el('button', {
            type: 'button',
            className: 'px-2.5 py-1 rounded bg-surface-container-high border border-secondary-container/60 font-label text-label-sm text-secondary hover:border-secondary transition-colors',
            text: 'إلغاء التفعيل',
            onClick: () => {
              openModal({
                title: 'إلغاء تفعيل التحقق بخطوتين (2FA)',
                content: 'ده هيقلل حماية حسابك ويعتمد على كلمة المرور فقط عند الدخول. تحب نكمل؟',
                footerActions: [
                  { label: 'تراجع', variant: 'secondary' },
                  {
                    label: 'إلغاء التفعيل',
                    variant: 'danger',
                    onClick: async (close) => {
                      const unRes = await authService.unenrollTotp({ factorId: f.id });
                      close();
                      showToast(unRes.ok ? unRes.message : unRes.error, unRes.ok ? 'info' : 'error');
                      if (unRes.ok) loadMfaStatus();
                    },
                  },
                ],
              });
            },
          }),
        ])
      );
    }
  }

  async function loadAll() {
    const identity = await enforceAuthGuard();
    if (!identity.ok || !identity.user) {
      if (sessionsList) sessionsList.innerHTML = '';
      if (auditList) auditList.innerHTML = '';
      return;
    }

    const res = await dataService.getProfileAndSettings();
    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }

    if (nameInput) nameInput.value = res.profile?.full_name || '';
    if (emailInput) emailInput.value = res.profile?.email || identity.user.email || '';
    if (langSelect) langSelect.value = res.profile?.preferred_language || 'ar-EG';
    if (rolesBadge) {
      rolesBadge.textContent = (res.roles || ['individual']).map((r) => ROLE_LABELS[r] || r).join(' • ');
    }

    if (alertCheck) alertCheck.checked = Boolean(res.settings?.high_risk_alerts);
    if (autoDelCheck) autoDelCheck.checked = Boolean(res.settings?.auto_delete_audio);
    if (loginAlertCheck) loginAlertCheck.checked = Boolean(res.settings?.suspicious_login_alerts);

    loadMfaStatus();
    loadSessions();
    loadAuditLogs();
  }

  async function loadSessions() {
    if (!sessionsList) return;
    sessionsList.innerHTML = '';
    sessionsList.appendChild(el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: 'بنحمّل الجلسات النشطة...' }));

    const res = await dataService.getActiveSessions();
    sessionsList.innerHTML = '';
    if (!res.ok) {
      sessionsList.appendChild(el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: res.error }));
      return;
    }
    if (!res.sessions.length) {
      sessionsList.appendChild(el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: 'مفيش جلسات مسجلة حالياً.' }));
      return;
    }

    for (const s of res.sessions) {
      sessionsList.appendChild(
        el('div', { className: 'flex flex-wrap items-center justify-between gap-2 p-gutter-sm rounded bg-surface-container-low border border-outline-variant' }, [
          el('div', { className: 'min-w-0' }, [
            el('p', { className: 'font-label text-label-sm text-on-surface truncate', text: s.user_agent || 'جهاز غير معروف' }),
            el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: `آخر نشاط: ${formatDateTimeExact(s.updated_at || s.created_at)}` }),
          ]),
          el('div', { className: 'flex items-center gap-3 shrink-0' }, [
            el('span', { className: 'font-mono text-body-sm text-on-surface-variant', text: s.ip || '—' }),
            el('button', {
              type: 'button',
              className: 'px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm text-secondary hover:border-secondary transition-colors',
              text: 'إنهاء',
              onClick: async () => {
                const delRes = await dataService.revokeSession(s.id);
                if (delRes.ok) {
                  showToast('تم إنهاء الجلسة بنجاح.', 'info');
                  loadSessions();
                } else {
                  showToast(delRes.error, 'error');
                }
              },
            }),
          ]),
        ])
      );
    }
  }

  async function loadAuditLogs() {
    if (!auditList) return;
    auditList.innerHTML = '';
    const res = await dataService.getMyAuditLogs(12);
    if (!res.ok) {
      auditList.appendChild(el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: res.error }));
      return;
    }
    if (!res.items.length) {
      auditList.appendChild(el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: 'لسه مفيش أحداث مسجلة في سجل الأمان.' }));
      return;
    }
    for (const log of res.items) {
      auditList.appendChild(
        el('div', { className: 'flex flex-wrap items-center justify-between gap-2 p-2.5 rounded bg-surface-container-low border border-outline-variant text-body-sm' }, [
          el('span', { className: 'font-label text-on-surface', text: EVENT_LABELS[log.event_type] || log.event_type }),
          el('span', { className: 'font-mono text-on-surface-variant', text: formatDateTimeExact(log.created_at) }),
        ])
      );
    }
  }

  profileForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await dataService.updateProfile({
      fullName: nameInput?.value,
      preferredLanguage: langSelect?.value,
    });
    showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
    if (res.ok) loadAuditLogs();
  });

  passwordForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await authService.updatePassword({
      currentPassword: curPassInput?.value || '',
      newPassword: newPassInput?.value || '',
      confirmPassword: confirmPassInput?.value || '',
    });
    showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
    if (res.ok) {
      if (curPassInput) curPassInput.value = '';
      if (newPassInput) newPassInput.value = '';
      if (confirmPassInput) confirmPassInput.value = '';
    }
  });

  const saveToggle = async (field, checked, onMsg, offMsg) => {
    const res = await dataService.updateSettings({ [field]: checked });
    if (res.ok) {
      showToast(checked ? onMsg : offMsg, 'info');
      loadAuditLogs();
    } else {
      showToast(res.error, 'error');
    }
  };

  alertCheck?.addEventListener('change', () =>
    saveToggle('high_risk_alerts', alertCheck.checked, 'تم تفعيل تنبيهات الخطورة العالية.', 'تم إيقاف التنبيهات الفورية.')
  );
  autoDelCheck?.addEventListener('change', () =>
    saveToggle('auto_delete_audio', autoDelCheck.checked, 'هيتم مسح التسجيلات تلقائياً بعد الفحص.', 'تم إيقاف المسح التلقائي للتسجيلات.')
  );
  loginAlertCheck?.addEventListener('change', () =>
    saveToggle('suspicious_login_alerts', loginAlertCheck.checked, 'تم تفعيل تنبيهات الأجهزة الجديدة.', 'تم إيقاف تنبيهات الأجهزة الجديدة.')
  );

  document.getElementById('settings-wipe-history')?.addEventListener('click', () => {
    openModal({
      title: 'مسح سجل الفحوصات المحفوظ',
      content: 'هيمسح كل سجل الفحوصات الخاصة بحسابك من العرض. العملية بتتسجل في سجل الأمان. تحب نكمل؟',
      footerActions: [
        { label: 'إلغاء', variant: 'secondary' },
        {
          label: 'امسح السجل',
          variant: 'danger',
          onClick: async (close) => {
            const res = await dataService.wipeMyScans();
            close();
            if (res.ok) {
              showToast('تم مسح سجل الفحوصات بنجاح.', 'success');
              loadAuditLogs();
            } else {
              showToast(res.error, 'error');
            }
          },
        },
      ],
    });
  });

  document.getElementById('settings-logout-all')?.addEventListener('click', () => {
    openModal({
      title: 'تسجيل الخروج من جميع الأجهزة',
      content: 'هيتم إنهاء كل جلسات الدخول النشطة لحسابك على الموبايل والكمبيوتر دلوقتي. تحب نكمل؟',
      footerActions: [
        { label: 'إلغاء', variant: 'secondary' },
        {
          label: 'اخرج من كل الأجهزة',
          variant: 'danger',
          onClick: async (close) => {
            const res = await authService.logout({ allSessions: true });
            close();
            showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
            window.location.href = APP_CONFIG.routes.auth;
          },
        },
      ],
    });
  });

  mfaEnrollBtn?.addEventListener('click', async () => {
    mfaEnrollBtn.disabled = true;
    const res = await authService.enrollTotp();
    mfaEnrollBtn.disabled = false;
    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }
    pendingEnrollFactorId = res.factorId;
    if (mfaQrImg && typeof res.qrCode === 'string') {
      const trimmed = res.qrCode.trim();
      if (trimmed.startsWith('data:image/svg+xml')) {
        mfaQrImg.src = trimmed;
      } else if (trimmed.startsWith('<svg')) {
        mfaQrImg.src = `data:image/svg+xml;utf8,${encodeURIComponent(trimmed)}`;
      }
    }
    if (mfaSecretCode) mfaSecretCode.textContent = res.secret || '';
    if (mfaVerifyCode) mfaVerifyCode.value = '';
    if (mfaEnrollBox) mfaEnrollBox.hidden = false;
    mfaEnrollBtn.hidden = true;
    mfaVerifyCode?.focus();
  });

  mfaCopyBtn?.addEventListener('click', async () => {
    const secret = mfaSecretCode?.textContent || '';
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      showToast('تم نسخ المفتاح السري — الصقه في تطبيق المصادقة.', 'success');
    } catch {
      showToast('انسخ المفتاح يدوياً من المربع.', 'info');
    }
  });

  mfaCancelBtn?.addEventListener('click', async () => {
    if (pendingEnrollFactorId) {
      await authService.unenrollTotp({ factorId: pendingEnrollFactorId }).catch(() => {});
      pendingEnrollFactorId = null;
    }
    if (mfaEnrollBox) mfaEnrollBox.hidden = true;
    loadMfaStatus();
  });

  mfaVerifyBtn?.addEventListener('click', async () => {
    const code = mfaVerifyCode?.value || '';
    mfaVerifyBtn.disabled = true;
    const res = await authService.verifyTotpCode({ factorId: pendingEnrollFactorId, code });
    mfaVerifyBtn.disabled = false;
    showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
    if (res.ok) {
      pendingEnrollFactorId = null;
      if (mfaEnrollBox) mfaEnrollBox.hidden = true;
      loadMfaStatus();
    }
  });

  loadAll();
  registerPageCleanup(() => {});
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
