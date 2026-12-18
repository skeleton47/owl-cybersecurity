/**
 * Public Header / Navigation Helper for Homepage & Auth pages.
 * Checks real Supabase Auth session (never fakes a logged-in user).
 */

import { APP_CONFIG } from '../config/app.config.js';
import { authService } from '../services/auth.service.js';
import { initPageTransitions } from '../animations/page-transitions.js';

export function initPublicNavigation() {
  initPageTransitions();
  const mobileBtn = document.getElementById('mobile-nav-btn');
  const mobileDrawer = document.getElementById('mobile-nav-drawer');

  if (mobileBtn && mobileDrawer) {
    mobileBtn.addEventListener('click', () => {
      const opening = mobileDrawer.hidden;
      mobileDrawer.hidden = !opening;
      mobileBtn.setAttribute('aria-expanded', String(opening));
    });

    mobileDrawer.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileDrawer.hidden = true;
        mobileBtn.setAttribute('aria-expanded', 'false');
      });
    });
  }

  // Hydrate auth CTA only if a real server-verified session exists
  const authLink = document.getElementById('public-auth-link');
  if (authLink && authService.isConfigured()) {
    authService.getCurrentIdentity().then((identity) => {
      if (identity.ok && identity.user) {
        const displayName = (identity.profile?.full_name || identity.user.email || '').split(' ')[0];
        authLink.textContent = displayName ? `أهلاً، ${displayName}` : 'لوحة التحكم';
        authLink.href = APP_CONFIG.routes.dashboard;
      }
    }).catch(() => {});
  }
}
