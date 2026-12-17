/**
 * Reusable Accessible RTL Modal Component.
 */

import { el } from '../utils/dom.js';

let activeModal = null;

export function closeModal() {
  if (!activeModal) return;
  activeModal.remove();
  activeModal = null;
  document.body.style.overflow = '';
}

export function openModal({ title, content, footerActions = [], maxWidth = 'max-w-lg' }) {
  closeModal();

  const backdrop = el('div', {
    role: 'dialog',
    'aria-modal': 'true',
    className: 'fixed inset-0 z-[65] bg-scrim/80 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6',
  });

  const panel = el('div', {
    className: `owl-animate-enter bg-surface-container border border-outline-variant rounded-lg ${maxWidth} w-full p-6 shadow-2xl flex flex-col gap-4 max-h-[88vh] overflow-y-auto`,
  });

  const header = el('div', { className: 'flex items-center justify-between gap-3 border-b border-outline-variant pb-3' }, [
    el('h2', { className: 'font-headline text-headline-sm text-on-surface', text: title }),
    el('button', {
      type: 'button',
      'aria-label': 'إغلاق النافذة',
      className: 'p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors',
      onClick: closeModal,
    }, [
      el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'close' }),
    ]),
  ]);

  const body = el('div', { className: 'font-body text-body-md text-on-surface-variant flex flex-col gap-3' });
  if (typeof content === 'string') {
    body.textContent = content;
  } else if (content instanceof Node) {
    body.appendChild(content);
  }

  panel.append(header, body);

  if (footerActions.length > 0) {
    const footer = el('div', { className: 'flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-outline-variant' });
    for (const action of footerActions) {
      const btn = el('button', {
        type: 'button',
        dataset: { modalVariant: action.variant || 'secondary' },
        className:
          action.variant === 'primary'
            ? 'px-5 py-2 rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors'
            : action.variant === 'danger'
              ? 'px-5 py-2 rounded bg-secondary-container text-on-secondary-container font-label text-label-lg hover:opacity-90 transition-opacity'
              : 'px-5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-lg hover:border-primary transition-colors',
        text: action.label,
        onClick: () => {
          if (typeof action.onClick === 'function') {
            action.onClick(closeModal);
          } else {
            closeModal();
          }
        },
      });
      footer.appendChild(btn);
    }
    panel.appendChild(footer);
  }

  backdrop.appendChild(panel);
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) closeModal();
  });

  const onKeyDown = (e) => {
    if (e.key === 'Escape') {
      closeModal();
      document.removeEventListener('keydown', onKeyDown);
    }
  };
  document.addEventListener('keydown', onKeyDown);

  document.body.style.overflow = 'hidden';
  document.body.appendChild(backdrop);
  activeModal = backdrop;
  return backdrop;
}
