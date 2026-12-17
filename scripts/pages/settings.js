/**
 * Profile & Settings page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { storageService } from '../../services/storage.service.js';
import { el } from '../../utils/dom.js';
import { validateEmail, validateFullName, validatePassword } from '../../utils/validation.js';

export function mountPage() {
  initAppShell({
    activePage: 'settings',
    pageTitle: 'الملف الشخصي والإعدادات',
    pageSubtitle: 'تحكم في بيانات حسابك، الأمان، التنبيهات، والخصوصية',
  });
  initOwlAssistant({ pageId: 'settings' });

  const form = document.getElementById('profile-form');
  const nameInput = document.getElementById('settings-name');
  const emailInput = document.getElementById('settings-email');
  const langSelect = document.getElementById('settings-lang');
  const passInput = document.getElementById('settings-password');

  const alertCheck = document.getElementById('pref-high-risk-alerts');
  const autoDelCheck = document.getElementById('pref-auto-delete-audio');
  const sessionsList = document.getElementById('active-sessions-list');

  function loadSettingsIntoUi() {
  const { user, settings, sessions } = storageService.getState();
  if (nameInput) nameInput.value = user.name || '';
  if (emailInput) emailInput.value = user.email || '';
  if (langSelect) langSelect.value = user.language || 'ar-EG';

  if (alertCheck) alertCheck.checked = Boolean(settings.highRiskAlerts);
  if (autoDelCheck) autoDelCheck.checked = Boolean(settings.autoDeleteAudio);

  renderSessions(sessions);
}

function renderSessions(sessions) {
  if (!sessionsList) return;
  sessionsList.innerHTML = '';

  for (const s of sessions) {
    const row = el('div', { className: 'flex flex-wrap items-center justify-between gap-2 p-gutter-sm rounded bg-surface-container-low border border-outline-variant' }, [
      el('div', {}, [
        el('p', { className: 'font-label text-label-lg text-on-surface', text: s.device }),
        el('p', { className: `font-body text-body-sm ${s.current ? 'text-primary' : 'text-on-surface-variant'}`, text: s.current ? 'الجلسة الحالية' : `آخر نشاط: ${s.lastActive}` }),
      ]),
      el('div', { className: 'flex items-center gap-3' }, [
        el('span', { className: 'font-mono text-body-sm text-on-surface-variant', text: s.ip }),
        !s.current
          ? el('button', {
              type: 'button',
              className: 'px-2.5 py-1 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm text-secondary hover:border-secondary transition-colors',
              text: 'إنهاء الجلسة',
              onClick: () => {
                storageService.update((draft) => {
                  draft.sessions = draft.sessions.filter((item) => item.id !== s.id);
                  return draft;
                });
                loadSettingsIntoUi();
                showToast('تم إنهاء الجلسة البعيدة بنجاح.', 'info');
              },
            })
          : null,
      ]),
    ]);
    sessionsList.appendChild(row);
  }
}

form?.addEventListener('submit', (e) => {
  e.preventDefault();
  const nameErr = validateFullName(nameInput?.value);
  if (nameErr) {
    showToast(nameErr, 'error');
    return;
  }
  const emailErr = validateEmail(emailInput?.value);
  if (emailErr) {
    showToast(emailErr, 'error');
    return;
  }
  if (passInput?.value) {
    const passErr = validatePassword(passInput.value, 8);
    if (passErr) {
      showToast(passErr, 'error');
      return;
    }
  }

  storageService.update((draft) => {
    draft.user.name = nameInput.value.trim();
    draft.user.email = emailInput.value.trim();
    draft.user.language = langSelect?.value || 'ar-EG';
    return draft;
  });

  if (passInput) passInput.value = '';
  showToast('تمام! تم حفظ تعديلات حسابك بنجاح.', 'success');
});

alertCheck?.addEventListener('change', () => {
  storageService.update((draft) => {
    draft.settings.highRiskAlerts = alertCheck.checked;
    return draft;
  });
  showToast(alertCheck.checked ? 'تم تفعيل تنبيهات الخطورة العالية.' : 'تم إيقاف التنبيهات الفورية.', 'info');
});

autoDelCheck?.addEventListener('change', () => {
  storageService.update((draft) => {
    draft.settings.autoDeleteAudio = autoDelCheck.checked;
    return draft;
  });
  showToast(autoDelCheck.checked ? 'هيتم مسح التسجيلات تلقائياً بعد الفحص.' : 'تم إيقاف المسح التلقائي للتسجيلات.', 'info');
});

document.getElementById('settings-wipe-history')?.addEventListener('click', () => {
  openModal({
    title: 'مسح سجل الفحوصات والبيانات المحلية',
    content: 'هيمسح كل سجل الفحوصات والمحادثات المحفوظة في المتصفح دلوقتي. تحب نكمل؟',
    footerActions: [
      { label: 'إلغاء', variant: 'secondary' },
      {
        label: 'امسح السجل',
        variant: 'danger',
        onClick: (close) => {
          storageService.clearScans();
          storageService.clearChatHistory();
          close();
          showToast('تم مسح سجل الفحوصات ومحادثات المساعد بنجاح.', 'success');
        },
      },
    ],
  });
});

  document.getElementById('settings-restore-demo')?.addEventListener('click', () => {
    storageService.restoreDemoData();
    loadSettingsIntoUi();
    showToast('تم استرجاع جميع بيانات العرض التجريبية الافتراضية.', 'success');
  });

  loadSettingsIntoUi();
  registerPageCleanup(() => {});
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
