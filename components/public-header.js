/**
 * Public Header / Navigation Helper for Homepage & Auth pages.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { storageService } from '../services/storage.service.js';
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

  // Update auth CTA text if already logged in
  const { user } = storageService.getState();
  const authLink = document.getElementById('public-auth-link');
  if (authLink && user?.loggedIn) {
    authLink.textContent = `أهلاً، ${user.name.split(' ')[0]}`;
    authLink.href = APP_CONFIG.routes.dashboard;
  }
}
