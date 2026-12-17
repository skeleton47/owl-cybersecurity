/**
 * Interactive 3D OWL (بومة) AI Assistant Widget.
 * Replaces placeholder 2D image with the actual Three.js GLB 3D Robotic Owl,
 * positioned on the left side with smooth procedural states and full Egyptian Arabic chat.
 */

import { Owl3DScene } from '../animations/owl-3d-scene.js';
import { askOwlAssistant, OWL_SUGGESTED_QUESTIONS, OWL_WELCOME_MESSAGE } from '../services/assistant.service.js';
import { storageService } from '../services/storage.service.js';
import { el } from '../utils/dom.js';
import { showToast } from './toast.js';

export function initOwlAssistant({ pageId = 'home' } = {}) {
  if (document.getElementById('owl-ai-widget')) return;

  let isOpen = false;
  let isMaximized = false;
  let isBusy = false;
  let owlScene = null;

  // Root container fixed on bottom-left (dir="ltr" ensures physical left placement of Owl stage + chat beside it)
  const widget = el('div', {
    id: 'owl-ai-widget',
    dir: 'ltr',
    className: 'fixed bottom-3 left-3 sm:bottom-5 sm:left-5 z-50 flex flex-col-reverse sm:flex-row items-start sm:items-end gap-3 pointer-events-none max-w-[calc(100vw-1.5rem)]',
  });

  // --- 1. 3D Owl Stage Card (Always visible on the left side as launcher & living companion) ---
  const owlTriggerBtn = el('button', {
    id: 'owl-ai-toggle',
    type: 'button',
    'aria-label': 'افتح مساعد بومة OWL الذكي ثلاثي الأبعاد',
    'aria-expanded': 'false',
    className:
      'pointer-events-auto group relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl owl-stage-shell border border-cyber-blue/50 hover:border-primary transition-all duration-200 flex items-center justify-center overflow-visible focus:outline-none focus:ring-2 focus:ring-cyber-blue cursor-pointer shrink-0',
  });

  // Rotating subtle cyber-blue halo behind canvas
  const haloBack = el('span', {
    id: 'owl-halo-ring',
    'aria-hidden': 'true',
    className: 'owl-halo-ring owl-stage-halo absolute inset-0 rounded-2xl opacity-45 group-hover:opacity-85 blur-[2px] pointer-events-none transition-opacity',
  });

  const canvasMask = el('div', {
    className: 'relative z-10 w-full h-full rounded-2xl overflow-hidden bg-surface-container-lowest/80 flex items-center justify-center',
  });

  const canvasHost = el('div', {
    id: 'owl-3d-canvas-host',
    className: 'w-full h-full flex items-center justify-center',
  });

  // Initial lightweight loader shimmer while GLB streams lazily
  const loadingIndicator = el('div', {
    id: 'owl-3d-loading',
    className: 'flex flex-col items-center justify-center gap-1 text-cyber-blue',
  }, [
    el('span', { className: 'material-symbols-outlined text-2xl animate-pulse', 'aria-hidden': 'true', text: 'visibility' }),
    el('span', { className: 'font-mono text-[10px]', text: 'OWL 3D' }),
  ]);
  canvasHost.appendChild(loadingIndicator);
  canvasMask.appendChild(canvasHost);

  // Live state pill & greeting badge
  const statusPill = el('span', {
    id: 'owl-stage-badge',
    dir: 'rtl',
    className: 'absolute -top-2.5 left-1/2 -translate-x-1/2 z-20 px-2.5 py-0.5 rounded-full bg-surface-container-lowest border border-cyber-blue/70 text-cyber-blue font-label text-[11px] shadow-md whitespace-nowrap flex items-center gap-1',
  }, [
    el('span', { className: 'w-1.5 h-1.5 rounded-full bg-primary animate-pulse' }),
    el('span', { text: 'اسأل بومة OWL' }),
  ]);

  owlTriggerBtn.append(haloBack, canvasMask, statusPill);

  // --- 2. Modern Chat Panel Beside the 3D Owl ---
  const modal = el('section', {
    id: 'owl-ai-modal',
    dir: 'rtl',
    hidden: true,
    'aria-label': 'مساعد بومة OWL الذكي',
    className:
      'pointer-events-auto owl-animate-enter w-[calc(100vw-1.5rem)] sm:w-[390px] max-h-[64vh] sm:max-h-[540px] bg-surface-container border border-cyber-blue/60 rounded-2xl shadow-2xl flex flex-col overflow-hidden transition-all duration-200',
  });

  const modalStatusText = el('span', {
    id: 'owl-ai-status-text',
    className: 'font-body text-body-sm text-cyber-blue',
    text: 'متصلة دلوقتي (Demo)',
  });

  const maximizeBtn = el('button', {
    id: 'owl-ai-maximize',
    type: 'button',
    title: 'تكبير أو تصغير النافذة',
    'aria-label': 'تكبير النافذة',
    className: 'p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-primary transition-colors',
  }, [
    el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'open_in_full' }),
  ]);

  const clearBtn = el('button', {
    id: 'owl-ai-clear',
    type: 'button',
    title: 'مسح المحادثة',
    'aria-label': 'مسح المحادثة',
    className: 'p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-secondary transition-colors',
  }, [
    el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'delete_sweep' }),
  ]);

  const minimizeBtn = el('button', {
    id: 'owl-ai-close',
    type: 'button',
    title: 'تصغير الشات',
    'aria-label': 'تصغير الشات',
    className: 'p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors',
  }, [
    el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'remove' }),
  ]);

  const modalHeader = el('div', {
    className: 'bg-surface-container-lowest border-b border-outline-variant px-4 py-3 flex items-center justify-between gap-2',
  }, [
    el('div', { className: 'flex items-center gap-2.5 min-w-0' }, [
      el('div', {
        className: 'w-9 h-9 rounded-xl bg-cyber-blue/15 border border-cyber-blue/50 flex items-center justify-center text-cyber-blue shrink-0',
      }, [
        el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'shield_with_heart' }),
      ]),
      el('div', { className: 'min-w-0' }, [
        el('p', { className: 'font-headline text-label-lg text-on-surface leading-tight truncate', text: 'مساعد بومة OWL الذكي' }),
        modalStatusText,
      ]),
    ]),
    el('div', { className: 'flex items-center gap-1 shrink-0' }, [clearBtn, maximizeBtn, minimizeBtn]),
  ]);

  // Suggested quick questions bar
  const chipsBar = el('div', {
    className: 'px-3 py-2 bg-surface-container-low border-b border-outline-variant flex gap-1.5 overflow-x-auto',
  });
  for (const question of OWL_SUGGESTED_QUESTIONS) {
    const chip = el('button', {
      type: 'button',
      className:
        'owl-ai-chip shrink-0 px-2.5 py-1 rounded-full bg-surface-container-high border border-outline-variant font-body text-[12px] text-on-surface hover:border-cyber-blue hover:text-cyber-blue transition-colors',
      text: question,
    });
    chip.addEventListener('click', () => handleSend(question));
    chipsBar.appendChild(chip);
  }

  // Messages thread
  const messagesBox = el('div', {
    id: 'owl-ai-messages',
    className: 'flex-1 p-3.5 flex flex-col gap-2.5 overflow-y-auto bg-surface min-h-[200px]',
  });

  // Typing indicator row
  const typingRow = el('div', {
    id: 'owl-ai-typing',
    hidden: true,
    className: 'self-start bg-surface-container-high border border-cyber-blue/40 rounded-lg px-3 py-2 flex items-center gap-2',
  }, [
    el('span', { className: 'font-body text-[12px] text-cyber-blue', text: 'بومة بتفكر' }),
    el('span', { className: 'flex items-center gap-1', 'aria-hidden': 'true' }, [
      el('span', { className: 'owl-typing-dot' }),
      el('span', { className: 'owl-typing-dot' }),
      el('span', { className: 'owl-typing-dot' }),
    ]),
  ]);

  // Input form
  const input = el('input', {
    id: 'owl-ai-input',
    type: 'text',
    autocomplete: 'off',
    placeholder: 'اسألني أو الصق لينك / رسالة مشبوهة...',
    className:
      'flex-1 rounded-lg bg-surface-container border border-outline-variant text-on-surface placeholder-outline px-3 py-2 font-body text-body-sm focus:border-cyber-blue focus:ring-1 focus:ring-cyber-blue',
  });

  const sendBtn = el('button', {
    id: 'owl-ai-send',
    type: 'submit',
    className:
      'px-3.5 py-2 rounded-lg bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary transition-colors flex items-center gap-1 shrink-0',
  }, [
    el('span', { text: 'ابعت' }),
    el('span', { className: 'material-symbols-outlined text-[16px]', 'aria-hidden': 'true', text: 'send' }),
  ]);

  const form = el('form', {
    id: 'owl-ai-form',
    className: 'p-3 bg-surface-container-lowest border-t border-outline-variant flex items-center gap-2',
  }, [input, sendBtn]);

  modal.append(modalHeader, chipsBar, messagesBox, form);
  // In LTR row on bottom-left: Owl trigger sits on far left, Chat modal sits right beside it!
  widget.append(owlTriggerBtn, modal);
  document.body.appendChild(widget);

  // --- Helper functions ---
  function appendBubble(role, text, action = null) {
    const isUser = role === 'user';
    const bubble = el('div', {
      className: isUser
        ? 'self-end max-w-[85%] bg-primary-container text-on-primary-container rounded-xl rounded-bl-xs px-3 py-2 font-body text-body-sm whitespace-pre-line shadow-sm'
        : 'self-start max-w-[88%] bg-surface-container-high border border-outline-variant rounded-xl rounded-br-xs px-3 py-2.5 font-body text-body-sm text-on-surface whitespace-pre-line leading-relaxed',
    });

    bubble.appendChild(document.createTextNode(text));

    if (action && action.href && action.label) {
      const link = el('a', {
        href: action.href,
        className: 'mt-2 inline-flex items-center gap-1 text-cyber-blue hover:text-primary font-label text-label-sm underline',
      }, [
        el('span', { text: action.label }),
        el('span', { className: 'material-symbols-outlined text-[15px]', 'aria-hidden': 'true', text: 'arrow_back' }),
      ]);
      bubble.appendChild(el('div', {}, [link]));
    }

    messagesBox.appendChild(bubble);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function renderHistory() {
    messagesBox.innerHTML = '';
    const history = storageService.getChatHistory();
    if (!history.length) {
      appendBubble('assistant', OWL_WELCOME_MESSAGE);
    } else {
      for (const msg of history) {
        appendBubble(msg.role, msg.text, msg.action || null);
      }
    }
    messagesBox.appendChild(typingRow);
    messagesBox.scrollTop = messagesBox.scrollHeight;
  }

  function persistMessage(role, text, action = null) {
    const history = storageService.getChatHistory();
    if (history.length === 0) {
      history.push({ role: 'assistant', text: OWL_WELCOME_MESSAGE });
    }
    history.push({ role, text, action });
    storageService.saveChatHistory(history);
  }

  function setOpenState(open) {
    isOpen = open;
    modal.hidden = !open;
    statusPill.hidden = open;
    owlTriggerBtn.setAttribute('aria-expanded', String(open));

    // Scale up 3D Owl stage cleanly beside chat on desktop when open
    if (open) {
      if (isMaximized) {
        owlTriggerBtn.classList.remove('w-20', 'h-20', 'sm:w-24', 'sm:h-24', 'sm:w-32', 'sm:h-32');
        owlTriggerBtn.classList.add('w-20', 'h-20', 'sm:w-36', 'sm:h-36');
      } else {
        owlTriggerBtn.classList.remove('w-20', 'h-20', 'sm:w-24', 'sm:h-24', 'sm:w-36', 'sm:h-36');
        owlTriggerBtn.classList.add('w-20', 'h-20', 'sm:w-32', 'sm:h-32');
      }
      owlScene?.setState('greeting');
      setTimeout(() => owlScene?.resize(), 50);
      setTimeout(() => input.focus(), 80);
    } else {
      owlTriggerBtn.classList.remove('sm:w-32', 'sm:h-32', 'sm:w-36', 'sm:h-36');
      owlTriggerBtn.classList.add('w-20', 'h-20', 'sm:w-24', 'sm:h-24');
      setTimeout(() => owlScene?.resize(), 50);
    }
  }

  function toggleMaximize() {
    isMaximized = !isMaximized;
    const icon = maximizeBtn.querySelector('.material-symbols-outlined');
    if (isMaximized) {
      modal.classList.remove('sm:w-[390px]', 'sm:max-h-[540px]');
      modal.classList.add('sm:w-[520px]', 'max-h-[82vh]', 'sm:h-[600px]');
      owlTriggerBtn.classList.remove('sm:w-32', 'sm:h-32');
      owlTriggerBtn.classList.add('sm:w-36', 'sm:h-36');
      if (icon) icon.textContent = 'close_fullscreen';
      maximizeBtn.setAttribute('aria-label', 'تصغير النافذة');
    } else {
      modal.classList.remove('sm:w-[520px]', 'max-h-[82vh]', 'sm:h-[600px]');
      modal.classList.add('sm:w-[390px]', 'sm:max-h-[540px]');
      owlTriggerBtn.classList.remove('sm:w-36', 'sm:h-36');
      owlTriggerBtn.classList.add('sm:w-32', 'sm:h-32');
      if (icon) icon.textContent = 'open_in_full';
      maximizeBtn.setAttribute('aria-label', 'تكبير النافذة');
    }
    setTimeout(() => owlScene?.resize(), 60);
  }

  async function handleSend(rawText) {
    const text = String(rawText || '').trim();
    if (!text || isBusy) return;

    isBusy = true;
    sendBtn.disabled = true;
    appendBubble('user', text);
    persistMessage('user', text);

    // Move typing indicator to bottom & activate Thinking state
    typingRow.hidden = false;
    messagesBox.appendChild(typingRow);
    messagesBox.scrollTop = messagesBox.scrollHeight;

    modalStatusText.textContent = 'بومة بتحلل كلامك...';
    haloBack.classList.add('owl-halo-thinking');
    owlScene?.setState('thinking');

    try {
      const reply = await askOwlAssistant(text, { pageId });
      typingRow.hidden = true;
      appendBubble('assistant', reply.text, reply.action || null);
      persistMessage('assistant', reply.text, reply.action || null);

      haloBack.classList.remove('owl-halo-thinking');
      modalStatusText.textContent = 'متصلة دلوقتي (Demo)';
      owlScene?.setState('speaking');
      setTimeout(() => {
        if (isOpen && !isBusy) owlScene?.setState('idle');
      }, 2200);
    } finally {
      isBusy = false;
      sendBtn.disabled = false;
    }
  }

  // --- Event wiring ---
  renderHistory();

  owlTriggerBtn.addEventListener('click', () => {
    owlScene?.triggerInteraction();
    setOpenState(!isOpen);
  });

  owlTriggerBtn.addEventListener('mouseenter', () => owlScene?.setHovered(true));
  owlTriggerBtn.addEventListener('mouseleave', () => owlScene?.setHovered(false));

  minimizeBtn.addEventListener('click', () => setOpenState(false));
  maximizeBtn.addEventListener('click', toggleMaximize);

  clearBtn.addEventListener('click', () => {
    storageService.clearChatHistory();
    renderHistory();
    owlScene?.setState('greeting');
    showToast('تم مسح سجل المحادثة مع بومة.', 'info');
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = input.value;
    input.value = '';
    handleSend(val);
  });

  // Smooth global pointer tracking toward the 3D Owl
  let lastPointerTick = 0;
  document.addEventListener('pointermove', (e) => {
    const now = performance.now();
    if (now - lastPointerTick < 24) return;
    lastPointerTick = now;

    const rect = owlTriggerBtn.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const nx = (e.clientX - cx) / Math.max(window.innerWidth * 0.45, 220);
    const ny = (e.clientY - cy) / Math.max(window.innerHeight * 0.45, 220);
    owlScene?.setPointer(nx, ny);
  }, { passive: true });

  // Mount lazy WebGL 3D scene with clean fallback if WebGL is unavailable
  owlScene = new Owl3DScene(canvasHost, {
    onReady: () => {
      owlScene.setState('idle');
    },
    onFallback: () => {
      canvasHost.innerHTML = '';
      const fallbackSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      fallbackSvg.setAttribute('viewBox', '0 0 80 80');
      fallbackSvg.setAttribute('class', 'w-16 h-16 owl-pulse-glow');
      fallbackSvg.innerHTML = `
        <circle cx="40" cy="40" r="34" fill="#0F244D" stroke="#38BDF8" stroke-width="2.5"/>
        <circle cx="29" cy="36" r="9" fill="#09152E" stroke="#6EFFCE" stroke-width="2"/>
        <circle cx="51" cy="36" r="9" fill="#09152E" stroke="#6EFFCE" stroke-width="2"/>
        <circle cx="29" cy="36" r="4" fill="#38BDF8"/>
        <circle cx="51" cy="36" r="4" fill="#38BDF8"/>
        <polygon points="40,42 35,50 45,50" fill="#38BDF8"/>
      `;
      canvasHost.appendChild(fallbackSvg);
    },
  });
  owlScene.initLazy();

  // Expose lightweight global hook so pages can trigger Owl reactions after scans
  window.owlAssistant = {
    open: () => setOpenState(true),
    close: () => setOpenState(false),
    notifyScanComplete: (scan) => {
      owlScene?.triggerInteraction();
      if (scan?.level === 'high') {
        statusPill.lastElementChild.textContent = 'خلي بالك! رصدنا خطر';
        owlScene?.setState('speaking');
        setTimeout(() => {
          statusPill.lastElementChild.textContent = 'اسأل بومة OWL';
        }, 4500);
      }
    },
  };
}
