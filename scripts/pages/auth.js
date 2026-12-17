/**
 * Authentication page controller.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initPageTransitions } from '../../animations/page-transitions.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { showToast } from '../../components/toast.js';
import { authService } from '../../services/auth.service.js';
import { storageService } from '../../services/storage.service.js';

initPageTransitions();
initOwlAssistant({ pageId: 'auth' });

const switcher = document.getElementById('auth-switcher');
const tabs = document.querySelectorAll('.auth-tab');
const panels = document.querySelectorAll('.auth-panel');
const feedbackBox = document.getElementById('auth-feedback');
const feedbackText = document.getElementById('auth-feedback-text');
const feedbackAction = document.getElementById('auth-feedback-action');
const verifyEmailDisplay = document.getElementById('verify-email-display');

function showFeedback(ok, text, showDashboardLink = true) {
  if (!feedbackBox || !feedbackText) return;
  feedbackBox.hidden = false;
  feedbackBox.className = ok
    ? 'mt-gutter-md p-gutter-md rounded-md bg-surface-container-high border border-primary text-primary font-body text-body-md flex flex-wrap items-center justify-between gap-2 owl-animate-enter'
    : 'mt-gutter-md p-gutter-md rounded-md bg-surface-container-high border border-secondary-container text-secondary font-body text-body-md flex flex-wrap items-center justify-between gap-2 owl-animate-enter';
  feedbackText.textContent = text;
  if (feedbackAction) {
    feedbackAction.hidden = !(ok && showDashboardLink);
    feedbackAction.href = APP_CONFIG.routes.dashboard;
  }
}

export function switchAuthTab(name) {
  const isPrimaryTab = name === 'login' || name === 'register';
  if (switcher) switcher.hidden = !isPrimaryTab;

  panels.forEach((p) => {
    p.hidden = p.id !== `panel-${name}`;
  });
  tabs.forEach((btn) => {
    const active = btn.dataset.authTab === name;
    btn.className = active
      ? 'auth-tab py-gutter-sm px-gutter-xs rounded bg-primary-container text-on-primary-container font-label text-label-lg transition-colors'
      : 'auth-tab py-gutter-sm px-gutter-xs rounded text-on-surface-variant font-label text-label-lg hover:text-on-surface transition-colors';
  });
  if (feedbackBox) feedbackBox.hidden = true;
}

tabs.forEach((btn) => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.authTab));
});

document.querySelectorAll('[data-switch-tab]').forEach((btn) => {
  btn.addEventListener('click', () => switchAuthTab(btn.dataset.switchTab));
});

// Highlight Individual vs Enterprise radio card
const accountTypeInputs = document.querySelectorAll('input[name="account_type"]');
function syncAccountTypeCards() {
  accountTypeInputs.forEach((radio) => {
    const label = radio.closest('label');
    if (!label) return;
    if (radio.checked) {
      label.classList.add('border-primary', 'bg-surface-container-high');
      label.classList.remove('border-outline-variant', 'bg-surface-container-lowest');
    } else {
      label.classList.remove('border-primary', 'bg-surface-container-high');
      label.classList.add('border-outline-variant', 'bg-surface-container-lowest');
    }
  });
}
accountTypeInputs.forEach((radio) => radio.addEventListener('change', syncAccountTypeCards));
syncAccountTypeCards();

// Password visibility toggles
document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const targetId = btn.dataset.togglePassword;
    const input = document.getElementById(targetId);
    if (!input) return;
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    const icon = btn.querySelector('.material-symbols-outlined');
    if (icon) icon.textContent = showing ? 'visibility' : 'visibility_off';
  });
});

// Form handlers
const loginForm = document.getElementById('panel-login');
loginForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const res = authService.login({
    email: document.getElementById('login-email')?.value,
    password: document.getElementById('login-password')?.value,
    remember: document.getElementById('login-remember')?.checked,
  });
  showFeedback(res.ok, res.ok ? res.message : res.error, true);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
});

const registerForm = document.getElementById('panel-register');
registerForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const accountType = document.querySelector('input[name="account_type"]:checked')?.value || 'individual';
  const res = authService.register({
    accountType,
    fullName: document.getElementById('reg-name')?.value,
    email: document.getElementById('reg-email')?.value,
    password: document.getElementById('reg-password')?.value,
  });
  if (res.ok) {
    if (verifyEmailDisplay) verifyEmailDisplay.textContent = res.email;
    switchAuthTab('verify');
    showToast(res.message, 'success');
  } else {
    showFeedback(false, res.error, false);
    showToast(res.error, 'error');
  }
});

document.getElementById('resend-verify-code')?.addEventListener('click', () => {
  showToast('بعتنالك كود تحقق جديد على بريدك الإلكتروني (عرض تجريبي).', 'info');
});

const forgotForm = document.getElementById('panel-forgot');
forgotForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const res = authService.sendRecoveryCode({
    email: document.getElementById('forgot-email')?.value,
  });
  showFeedback(res.ok, res.ok ? res.message : res.error, false);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
});

const verifyForm = document.getElementById('panel-verify');
verifyForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const res = authService.verifyEmail({
    code: document.getElementById('verify-code')?.value,
  });
  showFeedback(res.ok, res.ok ? res.message : res.error, true);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
});

// Sync initial email display
const { user } = storageService.getState();
if (verifyEmailDisplay && user?.email) {
  verifyEmailDisplay.textContent = user.email;
}
