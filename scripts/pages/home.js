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
  const QUICK_EXAMPLES = {
    phishing: 'تنبيه عاجل من InstaPay: تم إيقاف محفظتك مؤقتاً. حدث بياناتك فوراً عبر https://instapay-eg-verify.com/login',
    prize: 'مبروك! كسبت 2500 جنيه كاش باك من فوري. ادخل رقم كارتك وكود OTP دلوقتي على http://fawry-cashback-eg.xyz/claim',
    safe: 'تم تأكيد طلبك رقم 8492 بنجاح. تقدر تتابع حالة الشحنة من حسابك في التطبيق الرسمي https://myfawry.com/orders',
  };

  const exampleButtons = document.querySelectorAll('[data-quick-example]');
  exampleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = QUICK_EXAMPLES[btn.dataset.quickExample];
      if (!sample) return;
      exampleButtons.forEach((b) => b.classList.remove('border-primary', 'bg-primary/10', 'text-primary'));
      btn.classList.add('border-primary', 'bg-primary/10', 'text-primary');
      quickInput.value = sample;
      quickForm.requestSubmit();
    });
  });

  quickForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const val = quickInput.value.trim();
    if (!val) {
      showToast('اكتب رسالة أو الصق لينك الأول عشان بومه تفحصهولك.', 'warning');
      quickInput.focus();
      return;
    }

    const res = analyzeMessage({ text: val, saveToHistory: false });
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
