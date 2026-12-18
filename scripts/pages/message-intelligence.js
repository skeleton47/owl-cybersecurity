/**
 * Message & URL Intelligence page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { analyzeMessage, analyzeMessageServer } from '../../services/message-analyzer.service.js';
import { getRiskMeta, formatFileSize } from '../../utils/format.js';
import { el } from '../../utils/dom.js';

const SAMPLES = {
  phishing: {
    msg: 'تنبيه عاجل من InstaPay: تم إيقاف محفظتك مؤقتاً. لتجنب الغلق النهائي حدث بياناتك خلال ساعة عبر الرابط: https://instapay-eg-verify.com/login',
    url: 'https://instapay-eg-verify.com/login',
  },
  prize: {
    msg: 'مبروك! كسبت 2500 جنيه كاش باك من فوري. ادخل رقم كارتك وكود OTP دلوقتي لاستلام الجائزة فوراً: http://fawry-cashback-eg.xyz/claim',
    url: 'http://fawry-cashback-eg.xyz/claim',
  },
  safe: {
    msg: 'تم تأكيد طلبك رقم 8492 بنجاح. تقدر تتابع حالة الشحنة من حسابك في التطبيق الرسمي.',
    url: 'https://myfawry.com/orders',
  },
};

export function mountPage() {
  initAppShell({
    activePage: 'message-intel',
    pageTitle: 'بومه Message Intelligence — تحليل الرسائل والروابط',
    pageSubtitle: 'ابعتلنا الرسالة أو اللينك اللي شاكك فيه، وإحنا هنفحصهولك بالتفصيل.',
  });
  initOwlAssistant({ pageId: 'message-intel' });
  enforceAuthGuard();

  const msgInput = document.getElementById('msg-input');
  const urlInput = document.getElementById('url-input');
  const fileInput = document.getElementById('file-upload');
  const dropzone = document.getElementById('msg-dropzone');
  const filePreview = document.getElementById('msg-file-preview');
  const analyzeBtn = document.getElementById('analyze-btn');
  const scanProgress = document.getElementById('scan-progress');
  const scanPercent = document.getElementById('scan-percent');
  const scanProgressBar = document.getElementById('scan-progress-bar');
  const scanSteps = document.querySelectorAll('.scan-step');

  let uploadedFileInfo = null;
  let previewObjectUrl = null;
  let scanning = false;
  let activeTimer = null;
  let activeDoneTimeout = null;
  let unmounted = false;

  const revokePreviewUrl = () => {
    if (previewObjectUrl) {
      URL.revokeObjectURL(previewObjectUrl);
      previewObjectUrl = null;
    }
  };

  function handleFileSelection(file) {
    if (!file) return;
    const maxBytes = 10 * 1024 * 1024;
    if (file.size > maxBytes) {
      showToast('حجم الملف كبير شوية، الحد الأقصى 10MB.', 'error');
      return;
    }

    revokePreviewUrl();
    const isText = file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt');
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(file.name);
    uploadedFileInfo = {
      name: file.name,
      size: file.size,
      typeLabel: isText ? 'ملف نصي TXT' : 'صورة سكرين شوت',
    };

    if (filePreview) {
      filePreview.hidden = false;
      filePreview.innerHTML = '';

      const leftGroup = el('div', { className: 'flex items-center gap-2 min-w-0' });
      if (isImage) {
        previewObjectUrl = URL.createObjectURL(file);
        leftGroup.appendChild(
          el('img', {
            src: previewObjectUrl,
            alt: file.name,
            className: 'w-10 h-10 rounded object-cover border border-outline-variant shrink-0 bg-surface-container-lowest',
          })
        );
      }
      leftGroup.appendChild(
        el('span', { className: 'font-label text-label-sm text-primary truncate', text: `${file.name} (${formatFileSize(file.size)})` })
      );

      filePreview.append(
        leftGroup,
        el('button', {
          type: 'button',
          className: 'text-secondary font-label text-label-sm hover:underline shrink-0',
          text: 'إزالة',
          onClick: () => {
            revokePreviewUrl();
            uploadedFileInfo = null;
            if (fileInput) fileInput.value = '';
            filePreview.hidden = true;
          },
        })
      );
    }

    if (isText) {
      const reader = new FileReader();
      reader.onload = () => {
        if (!unmounted && msgInput && typeof reader.result === 'string') {
          msgInput.value = reader.result.slice(0, 4000);
          showToast('تم قراءة نص الملف وحطه في خانة الفحص.', 'success');
        }
      };
      reader.readAsText(file, 'utf-8');
    } else {
      showToast('تم إرفاق السكرين شوت. اضغط "حلل المحتوى" لتشغيل المحاكاة.', 'info');
    }
  }

  function runAnalysis({ saveToHistory = true } = {}) {
    if (scanning || unmounted) return;
    const text = (msgInput?.value || '').trim();
    const url = (urlInput?.value || '').trim();

    if (!text && !url && !uploadedFileInfo) {
      showToast('اكتب نص الرسالة أو الصق اللينك الأول عشان نبدأ الفحص.', 'warning');
      msgInput?.focus();
      return;
    }

    scanning = true;
    if (analyzeBtn) analyzeBtn.disabled = true;
    if (scanProgress) scanProgress.hidden = false;
    if (scanPercent) scanPercent.textContent = '0%';
    if (scanProgressBar) scanProgressBar.style.width = '0%';

    scanSteps.forEach((s) => {
      s.className = 'scan-step p-gutter-xs rounded bg-surface-container text-body-sm text-on-surface-variant transition-colors';
    });

    let idx = 0;
    activeTimer = setInterval(() => {
      if (unmounted) {
        clearInterval(activeTimer);
        return;
      }
      if (idx < scanSteps.length) {
        scanSteps[idx].className = 'scan-step p-gutter-xs rounded bg-primary-container text-on-primary-container font-label text-label-sm transition-colors';
        const pct = (idx + 1) * 20;
        if (scanPercent) scanPercent.textContent = `${pct}%`;
        if (scanProgressBar) scanProgressBar.style.width = `${pct}%`;
        idx++;
      } else {
        clearInterval(activeTimer);
        activeTimer = null;
        activeDoneTimeout = setTimeout(async () => {
          if (unmounted) return;
          const result = await analyzeMessageServer({ text, url, fileInfo: uploadedFileInfo, saveToHistory });
          if (unmounted) return;
          if (scanProgress) scanProgress.hidden = true;
          applyResultToView(result);
          const engineBadge = document.getElementById('risk-engine-badge');
          if (engineBadge) {
            engineBadge.textContent = result.engine === 'server_reputation_v2'
              ? 'تحليل خادم + قواعد سمعة عالمية'
              : result.engine === 'server_heuristic_v1'
                ? 'تحليل خادم فعلي (DNS + Typosquatting)'
                : 'تحليل محلي (محاكاة ذكية)';
          }
          scanning = false;
          if (analyzeBtn) analyzeBtn.disabled = false;
          showToast(
            (result.engine === 'server_reputation_v2' || result.engine === 'server_heuristic_v1') && saveToHistory
              ? 'تم التحليل على السيرفر وحفظه في قاعدة البيانات!'
              : 'تم التحليل بنجاح.',
            'success'
          );
          window.owlAssistant?.notifyScanComplete({ level: result.level });
        }, 120);
      }
    }, 210);
  }

  const sampleButtons = document.querySelectorAll('[data-load-sample]');
  sampleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const sample = SAMPLES[btn.dataset.loadSample];
      if (!sample) return;
      sampleButtons.forEach((b) => {
        b.classList.remove('border-primary', 'bg-primary/10', 'text-primary');
      });
      btn.classList.add('border-primary', 'bg-primary/10', 'text-primary');
      if (msgInput) msgInput.value = sample.msg;
      if (urlInput) urlInput.value = sample.url;
      runAnalysis({ saveToHistory: false });
    });
  });

  analyzeBtn?.addEventListener('click', () => runAnalysis({ saveToHistory: true }));

  fileInput?.addEventListener('change', () => {
    if (fileInput.files?.[0]) handleFileSelection(fileInput.files[0]);
  });

  if (dropzone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('owl-dropzone-active');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('owl-dropzone-active');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleFileSelection(file);
    });
  }

  const queryText = new URLSearchParams(window.location.search).get('q');
  if (queryText && msgInput) {
    msgInput.value = queryText;
    if (urlInput) urlInput.value = '';
    const initialRes = analyzeMessage({ text: queryText, saveToHistory: false });
    applyResultToView(initialRes);
  } else {
    const initialRes = analyzeMessage({
      text: msgInput?.value || '',
      url: urlInput?.value || '',
      saveToHistory: false,
    });
    applyResultToView(initialRes);
  }

  registerPageCleanup(() => {
    unmounted = true;
    if (activeTimer) clearInterval(activeTimer);
    if (activeDoneTimeout) clearTimeout(activeDoneTimeout);
    revokePreviewUrl();
  });
}

function applyResultToView(res) {
  const risk = getRiskMeta(res.level);
  const banner = document.getElementById('risk-banner');
  const badge = document.getElementById('risk-badge');
  const headline = document.getElementById('risk-headline');
  const score = document.getElementById('risk-score');
  const riskIcon = document.getElementById('risk-icon');

  if (banner) {
    banner.className = `bg-surface-container border-2 ${risk.borderClass} rounded-lg p-gutter-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-gutter-md owl-animate-enter`;
  }
  if (badge) {
    badge.className = `px-gutter-md py-gutter-xs rounded-full font-label text-label-sm ${risk.badgeClass}`;
    badge.textContent = risk.label;
  }
  if (riskIcon) {
    riskIcon.textContent = risk.icon;
    riskIcon.className = `material-symbols-outlined text-display-lg-mobile ${risk.textClass}`;
  }
  if (headline) headline.textContent = res.headline;
  if (score) {
    score.textContent = `${res.score}%`;
    score.className = `font-mono text-headline-lg tabular-nums ${risk.textClass}`;
  }

  setText('res-domain', res.domain);
  setText('res-ssl', res.sslStatus);
  setText('res-impersonation', res.impersonation);
  setText('res-similarity', res.similarity);

  const repRow = document.getElementById('res-reputation-row');
  if (repRow) {
    repRow.innerHTML = '';
    const makeBadge = (label, tone) =>
      el('span', {
        className:
          tone === 'danger'
            ? 'px-2 py-0.5 rounded bg-secondary-container text-on-secondary-container font-label text-[11px]'
            : tone === 'warn'
              ? 'px-2 py-0.5 rounded bg-tertiary-container text-on-tertiary-container font-label text-[11px]'
              : tone === 'ok'
                ? 'px-2 py-0.5 rounded bg-primary/15 border border-primary/40 text-primary font-label text-[11px]'
                : 'px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-[11px]',
        text: label,
      });

    if (res.dnsInfo) {
      repRow.appendChild(
        makeBadge(
          res.dnsInfo.resolves ? (res.dnsInfo.hasMx ? 'DNS: نشط (A + MX)' : 'DNS: نشط (بدون MX)') : 'DNS: غير نشط',
          res.dnsInfo.resolves ? 'ok' : 'warn'
        )
      );
    }
    const gsb = res.reputation?.safeBrowsing;
    if (gsb) {
      if (!gsb.configured) repRow.appendChild(makeBadge('Safe Browsing: غير مفعّل (ناقص مفتاح)', 'muted'));
      else if (gsb.status === 'threat') repRow.appendChild(makeBadge('Safe Browsing: تهديد مرصود!', 'danger'));
      else if (gsb.status === 'clean') repRow.appendChild(makeBadge('Safe Browsing: لم يُرصد خطر', 'ok'));
      else repRow.appendChild(makeBadge('Safe Browsing: خطأ مؤقت', 'warn'));
    }
    const vt = res.reputation?.virusTotal;
    if (vt) {
      if (!vt.configured) repRow.appendChild(makeBadge('VirusTotal: غير مفعّل (ناقص مفتاح)', 'muted'));
      else if (vt.status === 'malicious') repRow.appendChild(makeBadge(`VirusTotal: ${vt.malicious} محرك ضار!`, 'danger'));
      else if (vt.status === 'suspicious') repRow.appendChild(makeBadge(`VirusTotal: ${vt.suspicious} مشبوه`, 'warn'));
      else if (vt.status === 'clean') repRow.appendChild(makeBadge('VirusTotal: نظيف', 'ok'));
      else if (vt.status === 'unknown') repRow.appendChild(makeBadge('VirusTotal: دومين غير مفحوص سابقاً', 'muted'));
      else repRow.appendChild(makeBadge('VirusTotal: خطأ مؤقت', 'warn'));
    }
    if (!res.dnsInfo && !gsb && !vt) {
      repRow.appendChild(makeBadge('اضغط «حلل المحتوى» لتفعيل الفحص على السيرفر', 'muted'));
    }
  }

  const phrasesWrap = document.getElementById('res-phrases');
  if (phrasesWrap) {
    phrasesWrap.innerHTML = '';
    for (const phrase of res.phrases) {
      const chipCls =
        res.level === 'high'
          ? 'px-gutter-sm py-gutter-xs rounded bg-secondary-container text-on-secondary-container font-label text-label-sm'
          : res.level === 'warn'
            ? 'px-gutter-sm py-gutter-xs rounded bg-tertiary-container text-on-tertiary-container font-label text-label-sm'
            : 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-primary/50 text-primary font-label text-label-sm';
      phrasesWrap.appendChild(el('span', { className: chipCls, text: phrase }));
    }
  }

  const reasonsList = document.getElementById('res-reasons');
  if (reasonsList) {
    reasonsList.innerHTML = '';
    for (const reason of res.reasons) {
      reasonsList.appendChild(el('li', { text: reason }));
    }
  }

  const adviceEl = document.getElementById('res-advice');
  if (adviceEl) adviceEl.textContent = res.advice;
}

function setText(id, val) {
  const node = document.getElementById(id);
  if (node) node.textContent = val;
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
