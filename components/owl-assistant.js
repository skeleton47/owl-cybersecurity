/**
 * Interactive 3D OWL (بومة) AI Assistant Widget.
 * Free-floating backgroundless 3D Robotic Owl on the bottom-left with a speech-bubble chat UI.
 */

import { Owl3DScene } from '../animations/owl-3d-scene.js';
import { askOwlAssistant, isOwlAiLiveAvailable, OWL_SUGGESTED_QUESTIONS, OWL_WELCOME_MESSAGE } from '../services/assistant.service.js';
import { storageService } from '../services/storage.service.js';
import { el } from '../utils/dom.js';
import { showToast } from './toast.js';

export function initOwlAssistant({ pageId = 'home' } = {}) {
  if (document.getElementById('owl-ai-widget')) {
    window.owlAssistant?.setPageId?.(pageId);
    return;
  }

  let currentPageId = pageId;
  let isOpen = false;
  let isMaximized = false;
  let isBusy = false;
  let owlScene = null;

  // Root container fixed on bottom-left (dir="ltr" places free-floating 3D Owl on far left + speech bubble beside/above her)
  const widget = el('div', {
    id: 'owl-ai-widget',
    dir: 'ltr',
    className: 'fixed bottom-3 left-3 sm:bottom-5 sm:left-5 z-50 flex flex-col-reverse sm:flex-row items-start sm:items-end gap-3 pointer-events-none max-w-[calc(100vw-1.5rem)]',
  });

  // --- 1. Free-Floating Backgroundless 3D Owl (Compact, no text, no box, no glow/halo) ---
  const owlTriggerBtn = el('button', {
    id: 'owl-ai-toggle',
    type: 'button',
    'aria-label': 'افتح مساعد بومة OWL الذكي ثلاثي الأبعاد',
    'aria-expanded': 'false',
    className:
      'pointer-events-auto relative w-20 h-20 sm:w-24 sm:h-24 bg-transparent border-0 p-0 shadow-none transition-transform duration-200 hover:scale-105 active:scale-95 flex items-center justify-center overflow-visible focus:outline-none focus-visible:ring-2 focus-visible:ring-cyber-blue/60 rounded-full cursor-pointer shrink-0',
  });

  const canvasHost = el('div', {
    id: 'owl-3d-canvas-host',
    className: 'w-full h-full flex items-center justify-center bg-transparent',
  });

  owlTriggerBtn.appendChild(canvasHost);

  // --- 2. Speech-Bubble Chat Container Coming Out of the 3D Owl ---
  const modal = el('section', {
    id: 'owl-ai-modal',
    dir: 'rtl',
    hidden: true,
    'aria-label': 'مساعد بومة OWL الذكي',
    className:
      'relative pointer-events-auto owl-speech-bubble w-[calc(100vw-1.5rem)] sm:w-[375px] sm:mb-6 overflow-visible',
  });

  const bubbleCard = el('div', {
    id: 'owl-bubble-card',
    className:
      'w-full max-h-[60vh] sm:max-h-[500px] bg-surface-container/95 backdrop-blur-md border border-cyber-blue/60 rounded-3xl shadow-[0_24px_60px_-15px_rgba(14,165,233,0.38)] flex flex-col overflow-hidden',
  });

  // Desktop speech-bubble pointer pointing left toward the 3D Owl's head
  const tailDesktop = el('span', {
    'aria-hidden': 'true',
    className: 'hidden sm:block absolute -left-2 bottom-6 w-4 h-4 bg-surface-container-lowest border-b border-l border-cyber-blue/60 rotate-45 pointer-events-none',
  });

  // Mobile speech-bubble pointer pointing down toward the 3D Owl below
  const tailMobile = el('span', {
    'aria-hidden': 'true',
    className: 'sm:hidden absolute -bottom-2 left-8 w-4 h-4 bg-surface-container-lowest border-b border-r border-cyber-blue/60 rotate-45 pointer-events-none',
  });

  const modalStatusText = el('span', {
    id: 'owl-ai-status-text',
    className: 'font-body text-body-sm text-cyber-blue',
    text: 'جاري التحقق من الاتصال...',
  });

  async function refreshAiStatusLabel() {
    const isLive = await isOwlAiLiveAvailable();
    if (!isBusy) {
      modalStatusText.textContent = isLive
        ? 'بتتكلم معاك فعلياً (Gemini)'
        : 'وضع الزائر — سجل دخولك للـ AI';
    }
    return isLive;
  }

  const maximizeBtn = el('button', {
    id: 'owl-ai-maximize',
    type: 'button',
    title: 'تكبير أو تصغير الفقاعة',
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
    title: 'إغلاق الشات',
    'aria-label': 'إغلاق الشات',
    className: 'p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors',
  }, [
    el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'close' }),
  ]);

  const modalHeader = el('div', {
    className: 'bg-surface-container-lowest border-b border-outline-variant px-4 py-3 flex items-center justify-between gap-2',
  }, [
    el('div', { className: 'flex items-center gap-2.5 min-w-0' }, [
      el('div', {
        className: 'w-8 h-8 rounded-full bg-surface-container-high border border-cyber-blue/50 flex items-center justify-center text-cyber-blue shrink-0',
      }, [
        el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'chat_bubble' }),
      ]),
      el('div', { className: 'min-w-0' }, [
        el('p', { className: 'font-headline text-label-lg text-on-surface leading-tight truncate', text: 'بومة OWL' }),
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
    className: 'flex-1 p-3.5 flex flex-col gap-2.5 overflow-y-auto bg-surface min-h-[190px]',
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

  bubbleCard.append(modalHeader, chipsBar, messagesBox, form);
  modal.append(bubbleCard, tailDesktop, tailMobile);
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
      let safeHref = null;
      try {
        const parsed = new URL(action.href, window.location.href);
        if (parsed.origin === window.location.origin && (parsed.protocol === 'https:' || parsed.protocol === 'http:')) {
          safeHref = parsed.href;
        }
      } catch {
        safeHref = null;
      }
      if (safeHref) {
        const link = el('a', {
          href: safeHref,
          className: 'mt-2 inline-flex items-center gap-1 text-cyber-blue hover:text-primary font-label text-label-sm underline',
        }, [
          el('span', { text: action.label }),
          el('span', { className: 'material-symbols-outlined text-[15px]', 'aria-hidden': 'true', text: 'arrow_back' }),
        ]);
        bubble.appendChild(el('div', {}, [link]));
      }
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

  let closeTimer = null;

  function setOpenState(open) {
    isOpen = open;
    owlTriggerBtn.setAttribute('aria-expanded', String(open));
    if (closeTimer) {
      clearTimeout(closeTimer);
      closeTimer = null;
    }

    if (open) {
      modal.hidden = false;
      refreshAiStatusLabel();
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          modal.classList.add('is-visible');
        });
      });
      owlTriggerBtn.classList.remove('w-20', 'h-20', 'sm:w-24', 'sm:h-24');
      owlTriggerBtn.classList.add('w-20', 'h-20', 'sm:w-28', 'sm:h-28');
      owlScene?.setState('greeting');
      setTimeout(() => owlScene?.resize(), 50);
      setTimeout(() => input.focus(), 140);
    } else {
      modal.classList.remove('is-visible');
      owlTriggerBtn.classList.remove('sm:w-28', 'sm:h-28');
      owlTriggerBtn.classList.add('w-20', 'h-20', 'sm:w-24', 'sm:h-24');
      closeTimer = setTimeout(() => {
        if (!isOpen) modal.hidden = true;
        owlScene?.resize();
      }, 280);
    }
  }

  function toggleMaximize() {
    isMaximized = !isMaximized;
    const icon = maximizeBtn.querySelector('.material-symbols-outlined');
    if (isMaximized) {
      modal.classList.remove('sm:w-[375px]');
      modal.classList.add('sm:w-[500px]');
      bubbleCard.classList.remove('sm:max-h-[500px]');
      bubbleCard.classList.add('max-h-[76vh]', 'sm:h-[560px]');
      if (icon) icon.textContent = 'close_fullscreen';
      maximizeBtn.setAttribute('aria-label', 'تصغير النافذة');
    } else {
      modal.classList.remove('sm:w-[500px]');
      modal.classList.add('sm:w-[375px]');
      bubbleCard.classList.remove('max-h-[76vh]', 'sm:h-[560px]');
      bubbleCard.classList.add('sm:max-h-[500px]');
      if (icon) icon.textContent = 'open_in_full';
      maximizeBtn.setAttribute('aria-label', 'تكبير النافذة');
    }
    setTimeout(() => owlScene?.resize(), 60);
  }

  async function handleSend(rawText) {
    const text = String(rawText || '').trim();
    if (!text || isBusy) return;

    const priorHistory = storageService.getChatHistory().slice(-8);
    isBusy = true;
    sendBtn.disabled = true;
    appendBubble('user', text);
    persistMessage('user', text);

    typingRow.hidden = false;
    messagesBox.appendChild(typingRow);
    messagesBox.scrollTop = messagesBox.scrollHeight;

    modalStatusText.textContent = 'بومة بتفكر...';
    owlScene?.setState('thinking');

    try {
      const reply = await askOwlAssistant(text, { pageId: currentPageId, history: priorHistory });
      typingRow.hidden = true;
      appendBubble('assistant', reply.text, reply.action || null);
      if (reply.engine !== 'error') {
        persistMessage('assistant', reply.text, reply.action || null);
      }

      modalStatusText.textContent = reply.live
        ? 'بتتكلم معاك فعلياً (Gemini)'
        : reply.engine === 'error'
          ? 'حصل خطأ مؤقت'
          : 'وضع الزائر — سجل دخولك للـ AI';
      if (reply.mood === 'alert') {
        owlScene?.triggerInteraction();
      }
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
  refreshAiStatusLabel();

  owlTriggerBtn.addEventListener('click', () => {
    owlScene?.triggerInteraction();
    setOpenState(!isOpen);
  });

  owlTriggerBtn.addEventListener('mouseenter', () => owlScene?.setHovered(true));
  owlTriggerBtn.addEventListener('mouseleave', () => owlScene?.setHovered(false));

  minimizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpenState(false);
  });
  maximizeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleMaximize();
  });

  clearBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    storageService.clearChatHistory();
    renderHistory();
    owlScene?.setState('greeting');
    showToast('تم مسح سجل المحادثة مع بومة.', 'info');
  });

  // Close smoothly when clicking the chat header bar, outside the chat bubble, or pressing Escape
  modalHeader.addEventListener('click', () => setOpenState(false));
  document.addEventListener('click', (e) => {
    if (!isOpen) return;
    if (!modal.contains(e.target) && !owlTriggerBtn.contains(e.target)) {
      setOpenState(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      setOpenState(false);
    }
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
      fallbackSvg.setAttribute('class', 'w-20 h-20');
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

  // Expose lightweight global hook so pages can trigger Owl reactions & update context
  window.owlAssistant = {
    open: () => setOpenState(true),
    close: () => setOpenState(false),
    setPageId: (nextId) => {
      currentPageId = nextId || 'home';
    },
    notifyScanComplete: (scan) => {
      owlScene?.triggerInteraction();
      if (scan?.level === 'high') {
        owlScene?.setState('speaking');
      }
    },
  };
}
