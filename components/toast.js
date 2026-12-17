/**
 * Non-blocking Egyptian Arabic Toast Notification System.
 */

import { el } from '../utils/dom.js';

let container = null;

function ensureContainer() {
  if (container && document.body.contains(container)) return container;
  container = el('div', {
    id: 'owl-toast-container',
    'aria-live': 'polite',
    className: 'fixed top-20 left-4 right-4 sm:right-auto sm:left-6 sm:w-96 z-[70] flex flex-col gap-2 pointer-events-none',
  });
  document.body.appendChild(container);
  return container;
}

const TONE_MAP = {
  success: {
    border: 'border-primary',
    icon: 'check_circle',
    iconColor: 'text-primary',
  },
  info: {
    border: 'border-cyber-blue',
    icon: 'info',
    iconColor: 'text-cyber-blue',
  },
  warning: {
    border: 'border-tertiary-container',
    icon: 'warning',
    iconColor: 'text-tertiary-container',
  },
  error: {
    border: 'border-secondary-container',
    icon: 'error',
    iconColor: 'text-secondary',
  },
};

export function showToast(message, type = 'info', duration = 3600) {
  const root = ensureContainer();
  const tone = TONE_MAP[type] || TONE_MAP.info;

  const toast = el('div', {
    role: 'status',
    className: `pointer-events-auto owl-animate-enter bg-surface-container-low border ${tone.border} rounded-lg px-4 py-3 shadow-2xl flex items-start justify-between gap-3`,
  });

  const left = el('div', { className: 'flex items-start gap-2.5' }, [
    el('span', { className: `material-symbols-outlined text-title-md ${tone.iconColor}`, 'aria-hidden': 'true', text: tone.icon }),
    el('p', { className: 'font-body text-body-sm text-on-surface leading-relaxed', text: message }),
  ]);

  const closeBtn = el('button', {
    type: 'button',
    'aria-label': 'إغلاق الإشعار',
    className: 'text-on-surface-variant hover:text-on-surface p-0.5 rounded',
  }, [
    el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'close' }),
  ]);

  const dismiss = () => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(-6px)';
    toast.style.transition = 'opacity 150ms ease-out, transform 150ms ease-out';
    setTimeout(() => toast.remove(), 160);
  };

  closeBtn.addEventListener('click', dismiss);
  toast.append(left, closeBtn);
  root.appendChild(toast);

  if (duration > 0) {
    setTimeout(dismiss, duration);
  }
}
