/**
 * Production Authentication Page Controller.
 * Connects directly to Supabase Auth (PKCE) with real email verification,
 * password recovery, password reset, open-redirect protection, and honest
 * backend-configuration feedback.
 */

import { APP_CONFIG, resolvePath } from '../../config/app.config.js';
import { initPageTransitions } from '../../animations/page-transitions.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { showToast } from '../../components/toast.js';
import { authService } from '../../services/auth.service.js';
import { sanitizeNextPath } from '../../utils/validation.js';

initPageTransitions();
initOwlAssistant({ pageId: 'auth' });

const switcher = document.getElementById('auth-switcher');
const tabs = document.querySelectorAll('.auth-tab');
const panels = document.querySelectorAll('.auth-panel');
const feedbackBox = document.getElementById('auth-feedback');
const feedbackText = document.getElementById('auth-feedback-text');
const feedbackAction = document.getElementById('auth-feedback-action');
const verifyEmailDisplay = document.getElementById('verify-email-display');
const configBanner = document.getElementById('auth-config-banner');
const configTitle = document.getElementById('auth-config-title');
const configText = document.getElementById('auth-config-text');

const params = new URLSearchParams(window.location.search);
const safeNextRel = sanitizeNextPath(params.get('next'), 'pages/dashboard.html');
const safeNextUrl = resolvePath(safeNextRel);
let pendingVerifyEmail = '';
let pendingMfaFactorId = null;

function showFeedback(ok, text, showDashboardLink = false) {
  if (!feedbackBox || !feedbackText) return;
  feedbackBox.hidden = false;
  feedbackBox.className = ok
    ? 'mt-gutter-md p-gutter-md rounded-md bg-surface-container-high border border-primary text-primary font-body text-body-md flex flex-wrap items-center justify-between gap-2 owl-animate-enter'
    : 'mt-gutter-md p-gutter-md rounded-md bg-surface-container-high border border-secondary-container text-secondary font-body text-body-md flex flex-wrap items-center justify-between gap-2 owl-animate-enter';
  feedbackText.textContent = text;
  if (feedbackAction) {
    feedbackAction.hidden = !(ok && showDashboardLink);
    feedbackAction.href = safeNextUrl;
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

function setSubmitting(button, busy, idleLabel, busyLabel) {
  if (!button) return;
  button.disabled = busy;
  button.textContent = busy ? busyLabel : idleLabel;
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
    const input = document.getElementById(btn.dataset.togglePassword);
    if (!input) return;
    const showing = input.type === 'text';
    input.type = showing ? 'password' : 'text';
    const icon = btn.querySelector('.material-symbols-outlined');
    if (icon) icon.textContent = showing ? 'visibility' : 'visibility_off';
  });
});

// Honest configuration status check
if (!authService.isConfigured() && configBanner && configTitle && configText) {
  configBanner.className = 'bg-surface-container border border-tertiary-container rounded-md p-gutter-md flex flex-col gap-gutter-xs';
  configTitle.className = 'font-label text-label-sm text-tertiary-container';
  configTitle.textContent = 'في انتظار ربط قاعدة البيانات (Supabase)';
  configText.textContent =
    'نظام الدخول الحقيقي جاهز في الكود بس لسه مش متوصل بمشروع Supabase حي. مش هيتم استخدام أي تسجيل دخول وهمي لحد ما يتم توصيل المشروع.';
}

// Login Handler
const loginForm = document.getElementById('panel-login');
const loginBtn = document.getElementById('login-submit-btn');
loginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email')?.value || '';
  const password = document.getElementById('login-password')?.value || '';

  setSubmitting(loginBtn, true, 'ادخل على لوحة التحكم', 'بنتأكد من البيانات...');
  const res = await authService.login({ email, password });
  setSubmitting(loginBtn, false, 'ادخل على لوحة التحكم', 'بنتأكد من البيانات...');

  if (res.ok) {
    if (res.mfaRequired && res.factorId) {
      pendingMfaFactorId = res.factorId;
      switchAuthTab('mfa');
      showFeedback(true, res.message, false);
      showToast(res.message, 'info');
      setTimeout(() => document.getElementById('mfa-login-code')?.focus(), 100);
      return;
    }
    showFeedback(true, res.message, true);
    showToast(res.message, 'success');
    setTimeout(() => {
      window.location.href = safeNextUrl;
    }, 500);
  } else {
    showFeedback(false, res.error, false);
    showToast(res.error, 'error');
    if (res.needsVerification) {
      pendingVerifyEmail = email.trim().toLowerCase();
      if (verifyEmailDisplay) verifyEmailDisplay.textContent = pendingVerifyEmail;
    }
  }
});

// Register Handler
const registerForm = document.getElementById('panel-register');
const regBtn = document.getElementById('reg-submit-btn');
registerForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const accountType = document.querySelector('input[name="account_type"]:checked')?.value || 'individual';
  const fullName = document.getElementById('reg-name')?.value || '';
  const email = document.getElementById('reg-email')?.value || '';
  const password = document.getElementById('reg-password')?.value || '';
  const confirmPassword = document.getElementById('reg-password-confirm')?.value || '';
  const acceptTerms = Boolean(document.getElementById('reg-accept-terms')?.checked);

  setSubmitting(regBtn, true, 'اعمل الحساب وكمّل', 'بننشئ الحساب...');
  const res = await authService.register({ accountType, fullName, email, password, confirmPassword, acceptTerms });
  setSubmitting(regBtn, false, 'اعمل الحساب وكمّل', 'بننشئ الحساب...');

  if (res.ok) {
    pendingVerifyEmail = res.email;
    if (verifyEmailDisplay) verifyEmailDisplay.textContent = res.email;
    if (res.needsVerification) {
      switchAuthTab('verify');
      showFeedback(true, res.message, false);
    } else {
      showFeedback(true, res.message, true);
      setTimeout(() => {
        window.location.href = safeNextUrl;
      }, 600);
    }
    showToast(res.message, 'success');
  } else {
    showFeedback(false, res.error, false);
    showToast(res.error, 'error');
  }
});

// Resend Verification Email
document.getElementById('resend-verify-code')?.addEventListener('click', async () => {
  const email = pendingVerifyEmail || document.getElementById('reg-email')?.value || document.getElementById('login-email')?.value || '';
  const res = await authService.resendVerificationEmail({ email });
  showFeedback(res.ok, res.ok ? res.message : res.error, false);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
});

// Verify Email OTP
const verifyForm = document.getElementById('panel-verify');
const verifyBtn = document.getElementById('verify-submit-btn');
verifyForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = pendingVerifyEmail || document.getElementById('reg-email')?.value || document.getElementById('login-email')?.value || '';
  const code = document.getElementById('verify-code')?.value || '';

  setSubmitting(verifyBtn, true, 'أكد البريد وافتح الحساب', 'بنتأكد من الكود...');
  const res = await authService.verifyEmailOtp({ email, code });
  setSubmitting(verifyBtn, false, 'أكد البريد وافتح الحساب', 'بنتأكد من الكود...');

  showFeedback(res.ok, res.ok ? res.message : res.error, res.ok);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
  if (res.ok) {
    setTimeout(() => {
      window.location.href = safeNextUrl;
    }, 600);
  }
});

// Forgot Password Handler
const forgotForm = document.getElementById('panel-forgot');
const forgotBtn = document.getElementById('forgot-submit-btn');
forgotForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('forgot-email')?.value || '';
  setSubmitting(forgotBtn, true, 'ابعت رابط الاستعادة', 'بنبعت الرسالة...');
  const res = await authService.sendPasswordReset({ email });
  setSubmitting(forgotBtn, false, 'ابعت رابط الاستعادة', 'بنبعت الرسالة...');

  showFeedback(res.ok, res.ok ? res.message : res.error, false);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
});

// Reset Password Handler (after clicking recovery link)
const resetForm = document.getElementById('panel-reset');
const resetBtn = document.getElementById('reset-submit-btn');
resetForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const newPassword = document.getElementById('reset-password')?.value || '';
  const confirmPassword = document.getElementById('reset-password-confirm')?.value || '';

  setSubmitting(resetBtn, true, 'حفظ كلمة المرور الجديدة', 'بنحفظ كلمة المرور...');
  const res = await authService.updatePassword({ newPassword, confirmPassword });
  setSubmitting(resetBtn, false, 'حفظ كلمة المرور الجديدة', 'بنحفظ كلمة المرور...');

  showFeedback(res.ok, res.ok ? res.message : res.error, res.ok);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
  if (res.ok) {
    setTimeout(() => {
      window.location.href = APP_CONFIG.routes.dashboard;
    }, 800);
  }
});

// TOTP MFA Login Challenge Handler
const mfaForm = document.getElementById('panel-mfa');
const mfaSubmitBtn = document.getElementById('mfa-login-submit-btn');
mfaForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('mfa-login-code')?.value || '';
  if (!pendingMfaFactorId) {
    const mfa = await authService.getMfaStatus();
    pendingMfaFactorId = mfa.verifiedTotpFactors?.[0]?.id || null;
  }
  setSubmitting(mfaSubmitBtn, true, 'تحقق وادخل الحساب', 'بنتأكد من الكود...');
  const res = await authService.verifyTotpCode({ factorId: pendingMfaFactorId, code });
  setSubmitting(mfaSubmitBtn, false, 'تحقق وادخل الحساب', 'بنتأكد من الكود...');
  showFeedback(res.ok, res.ok ? res.message : res.error, res.ok);
  showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
  if (res.ok) {
    setTimeout(() => {
      window.location.href = safeNextUrl;
    }, 450);
  }
});

document.getElementById('mfa-login-cancel-btn')?.addEventListener('click', async () => {
  await authService.logout();
  pendingMfaFactorId = null;
  switchAuthTab('login');
  showFeedback(true, 'تم إلغاء المحاولة وتسجيل الخروج.', false);
});

// Initialize mode / URL query feedback + real auth listener
async function initAuthPageState() {
  const mode = params.get('mode');
  const reason = params.get('reason');

  if (mode === 'reset') {
    switchAuthTab('reset');
  } else if (mode === 'mfa') {
    switchAuthTab('mfa');
  } else if (mode === 'verified') {
    switchAuthTab('login');
    showFeedback(true, 'تمام! تم تأكيد بريدك الإلكتروني بنجاح. تقدر تدخل دلوقتي.', false);
  } else if (reason === 'auth_required') {
    showFeedback(false, 'لازم تسجل دخولك الأول عشان تفتح الصفحة دي.', false);
  } else if (reason === 'session_expired') {
    showFeedback(false, 'انتهت جلسة تسجيل الدخول. سجل دخولك تاني.', false);
  }

  await authService.subscribeAuthChanges((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      switchAuthTab('reset');
    }
  });

  // Redirect already authenticated user away from login/register (except password reset or required MFA)
  if (mode !== 'reset' && authService.isConfigured()) {
    const identity = await authService.getCurrentIdentity();
    if (identity.ok && identity.user && identity.emailVerified) {
      const mfa = await authService.getMfaStatus();
      if (mfa.ok && mfa.mfaRequired) {
        pendingMfaFactorId = mfa.verifiedTotpFactors?.[0]?.id || null;
        switchAuthTab('mfa');
        return;
      }
      if (mode !== 'mfa') {
        window.location.replace(safeNextUrl);
      }
    }
  }
}

initAuthPageState();
