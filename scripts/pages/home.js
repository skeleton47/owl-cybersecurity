/**
 * Homepage (index.html) controller.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initPublicNavigation } from '../../components/public-header.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { showToast } from '../../components/toast.js';
import { analyzeMessage } from '../../services/message-analyzer.service.js';
import { getRiskMeta } from '../../utils/format.js';

initPublicNavigation();
initOwlAssistant({ pageId: 'home' });

const quickForm = document.getElementById('quick-scan-form');
const quickInput = document.getElementById('quick-scan-input');
const quickResult = document.getElementById('quick-scan-result');
const quickMsg = document.getElementById('quick-scan-msg');
const quickBadge = document.getElementById('quick-scan-badge');
const quickLink = document.getElementById('quick-scan-link');

if (quickForm && quickInput && quickResult && quickMsg) {
  quickForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = quickInput.value.trim();
    if (!val) {
      showToast('اكتب رسالة أو الصق لينك الأول عشان بومه تفحصهولك.', 'warning');
      quickInput.focus();
      return;
    }

    const res = analyzeMessage({ text: val, saveToHistory: true });
    const risk = getRiskMeta(res.level);

    quickResult.hidden = false;
    quickResult.className = `w-full max-w-2xl p-gutter-md rounded-md bg-surface-container border ${risk.borderClass} text-body-md text-on-surface flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md text-right owl-animate-enter`;

    if (quickBadge) {
      quickBadge.className = `inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${risk.badgeClass}`;
      quickBadge.textContent = `${risk.label} (${res.score}%)`;
    }

    quickMsg.textContent = `${res.headline} — ${res.reasons[0]}`;

    if (quickLink) {
      quickLink.href = `${APP_CONFIG.routes.messageIntel}?q=${encodeURIComponent(val)}`;
    }

    window.owlAssistant?.notifyScanComplete({ level: res.level });
  });
}

// Open assistant button in hero/FAQ if present
document.querySelectorAll('[data-open-owl-chat]').forEach((btn) => {
  btn.addEventListener('click', () => window.owlAssistant?.open());
});
