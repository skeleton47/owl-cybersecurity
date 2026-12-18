/**
 * Real Route Protection & Email-Verification Banner Guard.
 * Runs on every authenticated workspace page.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { authService } from './auth.service.js';
import { el } from '../utils/dom.js';
import { showToast } from '../components/toast.js';

function getSafeCurrentPath() {
  const path = window.location.pathname;
  const idx = path.indexOf('/pages/');
  if (idx === -1) return 'pages/dashboard.html';
  return path.slice(idx + 1) + (window.location.search || '');
}

function renderBanner(id, toneClass, message, actionBtn = null) {
  const existing = document.getElementById(id);
  if (existing) existing.remove();
  const main = document.querySelector('main');
  if (!main) return;

  const children = [el('p', { className: 'font-body text-body-sm flex-1', text: message })];
  if (actionBtn) children.push(actionBtn);

  const banner = el('div', {
    id,
    role: 'status',
    className: `p-gutter-md rounded-md border flex flex-wrap items-center justify-between gap-3 ${toneClass}`,
  }, children);
  main.prepend(banner);
}

/**
 * Protects a workspace page using the real Supabase session.
 * - If backend is NOT configured yet: redirects to auth page showing setup state (NEVER fakes login).
 * - If unauthenticated: redirects to auth page with safe `?next=` return path.
 * - If authenticated with unverified email: displays clear warning + resend button.
 */
export async function enforceAuthGuard({ requireRoles = [] } = {}) {
  const identity = await authService.getCurrentIdentity();

  if (identity.unconfigured) {
    renderBanner(
      'owl-setup-banner',
      'bg-surface-container-high border-tertiary-container text-on-surface',
      'تنبيه: قاعدة البيانات ونظام تسجيل الدخول الحقيقي لسه مش متوصلين بـ Supabase. مش هيتم استخدام أي دخول وهمي — كمّل ربط مشروع Supabase لتفعيل الحسابات والبيانات الفعلية.',
      el('a', {
        href: APP_CONFIG.routes.auth,
        className: 'px-3 py-1.5 rounded bg-primary-container text-on-primary-container font-label text-label-sm shrink-0 hover:bg-primary transition-colors',
        text: 'صفحة الدخول والإعداد',
      })
    );
    return identity;
  }

  if (!identity.ok || !identity.user) {
    const next = encodeURIComponent(getSafeCurrentPath());
    window.location.replace(`${APP_CONFIG.routes.auth}?next=${next}&reason=auth_required`);
    return identity;
  }

  // Enforce TOTP MFA (AAL2) when the user has enabled a verified Authenticator factor
  const mfa = await authService.getMfaStatus();
  if (mfa.ok && mfa.mfaRequired) {
    const next = encodeURIComponent(getSafeCurrentPath());
    window.location.replace(`${APP_CONFIG.routes.auth}?mode=mfa&next=${next}`);
    return { ...identity, ok: false, mfaRequired: true };
  }

  if (!identity.emailVerified) {
    renderBanner(
      'owl-verify-banner',
      'bg-surface-container-high border-secondary-container text-on-surface',
      'حسابك لسه مش متأكد. افتح بريدك الإلكتروني ودوس على رابط التفعيل عشان تحمي حسابك.',
      el('button', {
        type: 'button',
        className: 'px-3 py-1.5 rounded bg-secondary-container text-on-secondary-container font-label text-label-sm shrink-0 hover:opacity-90 transition-opacity',
        text: 'ابعت رابط التأكيد تاني',
        onClick: async () => {
          const res = await authService.resendVerificationEmail({ email: identity.user.email });
          showToast(res.ok ? res.message : res.error, res.ok ? 'success' : 'error');
        },
      })
    );
  }

  if (requireRoles.length > 0 && !authService.hasRole(identity, requireRoles)) {
    renderBanner(
      'owl-rbac-banner',
      'bg-surface-container-high border-secondary text-secondary',
      'معندكش صلاحية الوصول للجزء ده من المنصة. الصلاحيات مفروضة من السيرفر وقاعدة البيانات.'
    );
  }

  return identity;
}
