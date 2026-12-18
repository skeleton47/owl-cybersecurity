/**
 * Threat Intelligence page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { queryThreatIntel } from '../../services/threat-intel.service.js';
import { el } from '../../utils/dom.js';
import { exportCsv } from '../../utils/export.js';

export function mountPage() {
  const exportBtn = el('button', {
    id: 'export-csv-btn',
    type: 'button',
    className: 'px-gutter-md py-gutter-sm rounded bg-surface-container-high border border-outline-variant font-label text-label-lg text-primary hover:border-primary transition-colors flex items-center gap-1.5',
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'download' }),
    el('span', { text: 'تصدير CSV' }),
  ]);

  initAppShell({
    activePage: 'threat-intel',
    pageTitle: 'بومه Threat Intelligence — استخبارات التهديدات',
    pageSubtitle: 'تحليلات متقدمة لحملات التصيد والاحتيال الصوتي (بيانات عرض تجريبية)',
    headerExtra: exportBtn,
  });
  initOwlAssistant({ pageId: 'threat-intel' });
  enforceAuthGuard();

  const searchEl = document.getElementById('threat-search');
  const catEl = document.getElementById('threat-category');
  const tfEl = document.getElementById('threat-timeframe');

  let currentResult = null;

  function renderThreatIntel() {
    currentResult = queryThreatIntel({
      search: searchEl?.value || '',
      category: catEl?.value || 'all',
      timeframe: tfEl?.value || '30d',
    });

  const { stats, brandBreakdown, keywords, campaigns } = currentResult;

  setText('stat-total', stats.totalCount.toLocaleString('en-US'));
  setText('stat-phishing', stats.phishingCount.toLocaleString('en-US'));
  setText('stat-voice', stats.voiceCount.toLocaleString('en-US'));
  setText('stat-top-brands', stats.topBrandsLabel);
  setText('stat-top-pattern', stats.topPattern);
  setText('stat-threat-level', stats.threatLevel);

  const brandsContainer = document.getElementById('threat-brands-list');
  if (brandsContainer) {
    brandsContainer.innerHTML = '';
    if (!brandBreakdown.length) {
      brandsContainer.appendChild(el('p', { className: 'font-body text-body-md text-on-surface-variant py-4', text: 'مفيش حملات مطابقة للفلاتر الحالية.' }));
    } else {
      const barColors = ['bg-secondary-container text-secondary', 'bg-tertiary-container text-tertiary-container', 'bg-primary-container text-primary', 'bg-outline text-on-surface-variant'];
      brandBreakdown.forEach((b, idx) => {
        const pair = (barColors[idx] || barColors[3]).split(' ');
        const fillColor = pair[0];
        const textColor = pair[1];
        brandsContainer.appendChild(
          el('div', {}, [
            el('div', { className: 'flex justify-between font-body text-body-sm mb-1' }, [
              el('span', { text: `${b.brand} (${b.count} حالة)` }),
              el('span', { className: `font-mono tabular-nums ${textColor}`, text: `${b.pct}%` }),
            ]),
            el('div', { className: 'h-2.5 bg-surface-container-lowest rounded-full overflow-hidden' }, [
              el('div', { className: `h-full ${fillColor} rounded-full transition-all duration-300`, style: `width: ${b.pct}%` }),
            ]),
          ])
        );
      });
    }
  }

  const kwWrap = document.getElementById('threat-keywords-list');
  if (kwWrap) {
    kwWrap.innerHTML = '';
    if (!keywords.length) {
      kwWrap.appendChild(el('span', { className: 'font-body text-body-sm text-on-surface-variant', text: 'لا توجد عبارات مطابقة.' }));
    } else {
      keywords.forEach((k, idx) => {
        const cls =
          idx === 0
            ? 'px-gutter-md py-gutter-xs rounded-full bg-secondary-container text-on-secondary-container font-label text-label-sm'
            : idx === 1
              ? 'px-gutter-md py-gutter-xs rounded-full bg-tertiary-container text-on-tertiary-container font-label text-label-sm'
              : 'px-gutter-md py-gutter-xs rounded-full bg-surface-container-high border border-outline-variant font-label text-label-sm';
        kwWrap.appendChild(el('span', { className: cls, text: `${k.word} (${k.count})` }));
      });
    }
  }

  const campaignsWrap = document.getElementById('threat-campaigns-list');
  if (campaignsWrap) {
    campaignsWrap.innerHTML = '';
    if (!campaigns.length) {
      campaignsWrap.appendChild(el('p', { className: 'font-body text-body-md text-on-surface-variant', text: 'جرّب تغيّر كلمات البحث أو المدة الزمنية.' }));
    } else {
      for (const camp of campaigns) {
        campaignsWrap.appendChild(
          el('div', { className: 'p-gutter-md rounded bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2' }, [
            el('div', {}, [
              el('div', { className: 'flex items-center gap-2 mb-1' }, [
                el('span', { className: 'font-headline text-label-lg text-on-surface', text: `${camp.brand} — ${camp.pattern}` }),
                el('span', { className: 'px-2 py-0.5 rounded bg-surface-container-high font-label text-[11px] text-primary', text: camp.typeLabel }),
              ]),
              el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: camp.summary }),
            ]),
            el('span', { className: 'font-mono text-title-md text-secondary shrink-0 tabular-nums', text: `${camp.count} بلاغ` }),
          ])
        );
      }
    }
  }
}

  function setText(id, val) {
    const node = document.getElementById(id);
    if (node) node.textContent = val;
  }

  searchEl?.addEventListener('input', renderThreatIntel);
  catEl?.addEventListener('change', renderThreatIntel);
  tfEl?.addEventListener('change', renderThreatIntel);

  exportBtn.addEventListener('click', () => {
    const rows = (currentResult?.campaigns || []).map((c) => [c.brand, c.typeLabel, c.pattern, c.count, c.summary]);
    if (!rows.length) {
      showToast('مفيش بيانات حالياً للتصدير — غيّر الفلتر الأول.', 'warning');
      return;
    }
    exportCsv(
      rows,
      ['العلامة التجارية', 'التصنيف', 'نمط الاحتيال', 'عدد البلاغات', 'الملخص'],
      'owl-threat-intelligence-demo.csv'
    );
    showToast('تم تحميل ملف CSV لاستخبارات التهديدات بنجاح.', 'success');
  });

  renderThreatIntel();
  registerPageCleanup(() => {});
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
