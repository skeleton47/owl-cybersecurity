/**
 * Shared Authenticated App Shell:
 * Renders consistent RTL Sidebar, Mobile Drawer + Backdrop, Top Bar with Notifications & User Badge.
 * Supports instant soft-navigation updates without rebuilding the sidebar or 3D Owl.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { storageService } from '../services/storage.service.js';
import { authService } from '../services/auth.service.js';
import { el } from '../utils/dom.js';
import { showToast } from './toast.js';
import { initPageTransitions } from '../animations/page-transitions.js';

const ACTIVE_NAV_CLASS =
  'flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md bg-primary-container text-on-primary-container font-label text-label-lg shadow-sm transition-all duration-150';
const IDLE_NAV_CLASS =
  'flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded-md text-on-surface-variant hover:bg-surface-container hover:text-on-surface font-label text-label-lg transition-all duration-150';

export function initAppShell({
  activePage,
  pageTitle,
  pageSubtitle = '',
  headerExtra = null,
} = {}) {
  initPageTransitions();

  const sidebarMount = document.getElementById('app-sidebar-mount');
  const headerMount = document.getElementById('app-header-mount');

  if (sidebarMount) {
    renderSidebar(sidebarMount, activePage);
  } else {
    updateSidebarActive(activePage);
  }

  if (headerMount) {
    renderTopHeader(headerMount, { pageTitle, pageSubtitle, headerExtra });
  } else {
    updateTopHeader({ pageTitle, pageSubtitle, headerExtra });
  }

  if (!window.__owlShellStateWired) {
    window.__owlShellStateWired = true;
    window.addEventListener('owl:state-changed', () => {
      updateUserBadge();
      updateNotifBadge();
    });
  }
}

function updateSidebarActive(activePage) {
  const links = document.querySelectorAll('#app-sidebar [data-nav-id]');
  links.forEach((link) => {
    const isActive = link.dataset.navId === activePage;
    link.className = isActive ? ACTIVE_NAV_CLASS : IDLE_NAV_CLASS;
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });
}

function updateTopHeader({ pageTitle, pageSubtitle, headerExtra }) {
  const titleEl = document.getElementById('app-header-title');
  const subEl = document.getElementById('app-header-subtitle');
  const extraSlot = document.getElementById('app-header-extra');

  if (titleEl) titleEl.textContent = pageTitle || '';
  if (subEl) {
    subEl.textContent = pageSubtitle || '';
    subEl.hidden = !pageSubtitle;
  }
  if (extraSlot) {
    extraSlot.innerHTML = '';
    if (headerExtra instanceof Node) {
      extraSlot.appendChild(headerExtra);
    }
  }
}

function renderSidebar(mount, activePage) {
  const backdrop = el('div', {
    id: 'sidebar-backdrop',
    hidden: true,
    className: 'fixed inset-0 z-40 bg-scrim/70 backdrop-blur-xs lg:hidden',
  });

  const navItems = APP_CONFIG.sidebarItems.map((item) => {
    const isActive = item.id === activePage;
    return el('a', {
      href: item.href,
      dataset: { navId: item.id },
      'aria-current': isActive ? 'page' : null,
      className: isActive ? ACTIVE_NAV_CLASS : IDLE_NAV_CLASS,
    }, [
      el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: item.icon }),
      el('span', { text: item.label }),
    ]);
  });

  const closeMobileBtn = el('button', {
    id: 'sidebar-close-btn',
    type: 'button',
    'aria-label': 'إغلاق القائمة',
    className: 'lg:hidden p-1.5 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface',
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'close' }),
  ]);

  const brandRow = el('div', { className: 'flex items-center justify-between px-gutter-sm py-gutter-xs' }, [
    el('a', { href: APP_CONFIG.routes.home, className: 'flex items-center gap-2.5 group' }, [
      el('span', { className: 'font-brand text-brand-logo text-primary leading-none', text: 'بومه' }),
    ]),
    closeMobileBtn,
  ]);

  const logoutLink = el('a', {
    href: APP_CONFIG.routes.auth,
    className: 'flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded text-secondary hover:bg-surface-container font-label text-label-lg transition-colors',
    onClick: () => {
      authService.logout();
    },
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'logout' }),
    el('span', { text: 'تسجيل الخروج' }),
  ]);

  const sidebar = el('aside', {
    id: 'app-sidebar',
    className: 'hidden lg:flex lg:w-64 shrink-0 bg-surface-container-lowest border-l border-outline-variant min-h-screen flex-col justify-between p-gutter-md',
  }, [
    el('div', { className: 'flex flex-col gap-gutter-lg' }, [
      brandRow,
      el('nav', { 'aria-label': 'القائمة الرئيسية', className: 'flex flex-col gap-gutter-xs' }, navItems),
    ]),
    el('div', { className: 'pt-gutter-md border-t border-outline-variant flex flex-col gap-2' }, [
      el('a', {
        href: APP_CONFIG.routes.home,
        className: 'flex items-center gap-gutter-sm px-gutter-md py-gutter-xs rounded text-on-surface-variant hover:text-primary font-body text-body-sm transition-colors',
      }, [
        el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'home' }),
        el('span', { text: 'الصفحة الرئيسية للمنصة' }),
      ]),
      logoutLink,
    ]),
  ]);

  mount.replaceWith(backdrop, sidebar);

  const toggleDrawer = (forceOpen) => {
    const open = typeof forceOpen === 'boolean' ? forceOpen : sidebar.classList.contains('hidden');
    if (open) {
      sidebar.classList.remove('hidden');
      sidebar.classList.add('fixed', 'inset-y-0', 'right-0', 'z-50', 'w-72', 'flex', 'shadow-2xl');
      backdrop.hidden = false;
    } else {
      sidebar.classList.add('hidden');
      sidebar.classList.remove('fixed', 'inset-y-0', 'right-0', 'z-50', 'w-72', 'flex', 'shadow-2xl');
      backdrop.hidden = true;
    }
  };

  window.__owlToggleSidebar = toggleDrawer;
  backdrop.addEventListener('click', () => toggleDrawer(false));
  closeMobileBtn.addEventListener('click', () => toggleDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !backdrop.hidden) toggleDrawer(false);
  });
}

function renderTopHeader(mount, { pageTitle, pageSubtitle, headerExtra }) {
  const state = storageService.getState();
  const unreadCount = (state.notifications || []).filter((n) => !n.read).length;

  const menuBtn = el('button', {
    id: 'sidebar-toggle',
    type: 'button',
    'aria-label': 'فتح القائمة',
    className: 'lg:hidden p-gutter-sm rounded bg-surface-container border border-outline-variant text-on-surface hover:border-primary transition-colors',
    onClick: () => window.__owlToggleSidebar?.(),
  }, [
    el('span', { className: 'material-symbols-outlined', 'aria-hidden': 'true', text: 'menu' }),
  ]);

  const titleBlock = el('div', { className: 'min-w-0' }, [
    el('h1', { id: 'app-header-title', className: 'font-headline text-headline-sm sm:text-headline-md text-on-surface truncate', text: pageTitle }),
    el('p', {
      id: 'app-header-subtitle',
      hidden: !pageSubtitle,
      className: 'font-body text-body-sm text-on-surface-variant truncate',
      text: pageSubtitle || '',
    }),
  ]);

  const notifBtn = el('button', {
    id: 'header-notif-btn',
    type: 'button',
    'aria-label': 'التنبيهات',
    className: 'relative p-2 rounded bg-surface-container border border-outline-variant text-on-surface-variant hover:text-primary hover:border-primary transition-colors',
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'notifications' }),
    el('span', {
      id: 'header-notif-dot',
      hidden: unreadCount === 0,
      className: 'absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-secondary-container text-on-secondary-container font-mono text-[10px] flex items-center justify-center',
      text: String(unreadCount),
    }),
  ]);

  const notifDropdown = el('div', {
    id: 'header-notif-menu',
    hidden: true,
    className: 'absolute left-0 mt-2 w-80 bg-surface-container border border-outline-variant rounded-lg shadow-2xl p-3 z-50 flex flex-col gap-2',
  });

  const notifWrap = el('div', { className: 'relative' }, [notifBtn, notifDropdown]);

  notifBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const opening = notifDropdown.hidden;
    if (opening) {
      populateNotifications(notifDropdown);
    }
    notifDropdown.hidden = !opening;
  });

  document.addEventListener('click', (e) => {
    if (!notifWrap.contains(e.target)) {
      notifDropdown.hidden = true;
    }
  });

  const quickScanBtn = el('a', {
    href: APP_CONFIG.routes.messageIntel,
    className: 'hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors shrink-0',
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'add' }),
    el('span', { text: 'فحص جديد' }),
  ]);

  const userInitial = (state.user?.name || 'أ').trim().charAt(0);
  const userBadge = el('a', {
    href: APP_CONFIG.routes.settings,
    id: 'header-user-badge',
    className: 'hidden md:flex items-center gap-2.5 pr-3 border-r border-outline-variant hover:opacity-90 transition-opacity shrink-0',
  }, [
    el('div', {
      'data-user-avatar': 'true',
      className: 'w-9 h-9 rounded-full bg-surface-container-high border border-primary flex items-center justify-center font-headline text-label-lg text-primary',
      text: userInitial,
    }),
    el('div', { className: 'flex flex-col' }, [
      el('span', { 'data-user-name': 'true', className: 'font-label text-label-sm text-on-surface', text: state.user?.name || 'أحمد محمود' }),
      el('span', { 'data-user-role': 'true', className: 'font-body text-body-sm text-on-surface-variant', text: state.user?.roleLabel || 'حساب مؤسسي' }),
    ]),
  ]);

  const extraSlot = el('div', { id: 'app-header-extra', className: 'flex items-center' });
  if (headerExtra instanceof Node) {
    extraSlot.appendChild(headerExtra);
  }

  const rightGroup = el('div', { className: 'flex items-center gap-2.5 shrink-0' }, [
    extraSlot,
    notifWrap,
    quickScanBtn,
    userBadge,
  ]);

  const header = el('header', {
    id: 'app-header',
    className: 'sticky top-0 z-30 bg-surface-container-low/95 backdrop-blur border-b border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md',
  }, [
    el('div', { className: 'flex items-center gap-gutter-md min-w-0' }, [menuBtn, titleBlock]),
    rightGroup,
  ]);

  mount.replaceWith(header);
}

function populateNotifications(dropdown) {
  const { notifications } = storageService.getState();
  dropdown.innerHTML = '';

  const head = el('div', { className: 'flex items-center justify-between border-b border-outline-variant pb-2' }, [
    el('span', { className: 'font-headline text-label-lg text-on-surface', text: 'التنبيهات الأمنية' }),
    el('button', {
      type: 'button',
      className: 'font-label text-label-sm text-primary hover:underline',
      text: 'تحديد الكل كمقروء',
      onClick: () => {
        storageService.markAllNotificationsRead();
        populateNotifications(dropdown);
        showToast('تمام، علمنا على كل التنبيهات كمقروءة.', 'success');
      },
    }),
  ]);
  dropdown.appendChild(head);

  if (!notifications.length) {
    dropdown.appendChild(el('p', { className: 'py-4 text-center font-body text-body-sm text-on-surface-variant', text: 'مفيش تنبيهات جديدة دلوقتي.' }));
    return;
  }

  for (const n of notifications) {
    const item = el('div', {
      className: `p-2.5 rounded border ${n.read ? 'border-outline-variant bg-surface-container-low' : 'border-primary/50 bg-surface-container-high'} flex flex-col gap-1`,
    }, [
      el('div', { className: 'flex items-center justify-between gap-2' }, [
        el('span', { className: 'font-label text-label-sm text-on-surface', text: n.title }),
        el('span', { className: 'font-body text-[11px] text-on-surface-variant shrink-0', text: n.time }),
      ]),
      el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: n.body }),
    ]);
    dropdown.appendChild(item);
  }
}

function updateUserBadge() {
  const { user } = storageService.getState();
  const av = document.querySelector('[data-user-avatar]');
  const nm = document.querySelector('[data-user-name]');
  const rl = document.querySelector('[data-user-role]');
  if (av && user?.name) av.textContent = user.name.trim().charAt(0);
  if (nm && user?.name) nm.textContent = user.name;
  if (rl && user?.roleLabel) rl.textContent = user.roleLabel;
}

function updateNotifBadge() {
  const { notifications } = storageService.getState();
  const unreadCount = (notifications || []).filter((n) => !n.read).length;
  const dot = document.getElementById('header-notif-dot');
  if (dot) {
    dot.textContent = String(unreadCount);
    dot.hidden = unreadCount === 0;
  }
}
