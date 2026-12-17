/**
 * Scan History page controller with search, filter, sort, real pagination, and deletion.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { storageService } from '../../services/storage.service.js';
import { el } from '../../utils/dom.js';
import { exportCsv } from '../../utils/export.js';
import { formatDateTimeExact, getRiskMeta } from '../../utils/format.js';

const PAGE_SIZE = 4;

export function mountPage() {
  const exportBtn = el('button', {
    id: 'history-export-csv',
    type: 'button',
    className: 'px-gutter-md py-gutter-sm rounded bg-surface-container-high border border-outline-variant font-label text-label-lg text-primary hover:border-primary transition-colors flex items-center gap-1.5',
  }, [
    el('span', { className: 'material-symbols-outlined text-title-md', 'aria-hidden': 'true', text: 'download' }),
    el('span', { text: 'تصدير CSV' }),
  ]);

  initAppShell({
    activePage: 'scan-history',
    pageTitle: 'سجل الفحوصات',
    pageSubtitle: 'كل عمليات الفحص السابقة — تقدر تبحث، تفلتر، ترتب، أو تمسح أي سجل.',
    headerExtra: exportBtn,
  });
  initOwlAssistant({ pageId: 'scan-history' });

  const searchEl = document.getElementById('history-search');
  const filterEl = document.getElementById('history-filter');
  const sortEl = document.getElementById('history-sort');
  const clearAllBtn = document.getElementById('history-clear-all');
  const restoreBtn = document.getElementById('history-restore-demo');
  const tbody = document.getElementById('history-tbody');
  const emptyState = document.getElementById('empty-state');
  const paginationInfo = document.getElementById('pagination-info');
  const paginationControls = document.getElementById('pagination-controls');

  let currentPage = 1;

  function getFilteredSortedScans() {
  const { scans } = storageService.getState();
  const q = (searchEl?.value || '').trim().toLowerCase();
  const level = filterEl?.value || 'all';
  const sortMode = sortEl?.value || 'newest';

  const filtered = scans.filter((s) => {
    const matchLevel = level === 'all' || s.level === level;
    const matchQ =
      !q ||
      s.target.toLowerCase().includes(q) ||
      s.typeLabel.toLowerCase().includes(q) ||
      (s.snippet || '').toLowerCase().includes(q) ||
      (s.explanation || '').toLowerCase().includes(q);
    return matchLevel && matchQ;
  });

  filtered.sort((a, b) => {
    if (sortMode === 'oldest') return new Date(a.createdAt) - new Date(b.createdAt);
    if (sortMode === 'risk-desc') return (b.score || 0) - (a.score || 0);
    return new Date(b.createdAt) - new Date(a.createdAt);
  });

  return filtered;
}

function renderTable() {
  const all = getFilteredSortedScans();
  const total = all.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;

  const start = (currentPage - 1) * PAGE_SIZE;
  const slice = all.slice(start, start + PAGE_SIZE);

  if (tbody) tbody.innerHTML = '';

  if (total === 0) {
    if (emptyState) emptyState.hidden = false;
  } else {
    if (emptyState) emptyState.hidden = true;
    for (const scan of slice) {
      const risk = getRiskMeta(scan.level);
      const row = el('tr', { className: 'history-row hover:bg-surface-container-high transition-colors' }, [
        el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md whitespace-nowrap', text: scan.typeLabel }),
        el('td', { className: 'px-gutter-md py-gutter-md font-mono text-mono-md text-on-surface-variant whitespace-nowrap', text: formatDateTimeExact(scan.createdAt) }),
        el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md max-w-[260px] truncate', text: scan.target }),
        el('td', { className: 'px-gutter-md py-gutter-md whitespace-nowrap' }, [
          el('span', { className: `px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${risk.badgeClass}`, text: risk.label }),
        ]),
        el('td', { className: 'px-gutter-md py-gutter-md whitespace-nowrap' }, [
          el('div', { className: 'flex items-center gap-gutter-sm' }, [
            el('button', {
              type: 'button',
              className: 'font-label text-label-sm text-primary hover:underline',
              text: 'التفاصيل',
              onClick: () => openScanDetail(scan),
            }),
            el('button', {
              type: 'button',
              className: 'font-label text-label-sm text-secondary hover:underline',
              text: 'مسح',
              onClick: () => {
                storageService.deleteScan(scan.id);
                showToast('تم مسح السجل بنجاح.', 'info');
                renderTable();
              },
            }),
          ]),
        ]),
      ]);
      tbody?.appendChild(row);
    }
  }

  // Update pagination info & buttons
  if (paginationInfo) {
    if (total === 0) {
      paginationInfo.textContent = 'عرض 0 من 0 سجلات';
    } else {
      paginationInfo.textContent = `عرض ${start + 1} إلى ${Math.min(start + PAGE_SIZE, total)} من ${total} سجلات`;
    }
  }

  if (paginationControls) {
    paginationControls.innerHTML = '';
    const prevBtn = el('button', {
      type: 'button',
      disabled: currentPage <= 1,
      className: 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant disabled:opacity-40 hover:border-primary',
      text: 'السابق',
      onClick: () => {
        if (currentPage > 1) {
          currentPage--;
          renderTable();
        }
      },
    });
    paginationControls.appendChild(prevBtn);

    for (let p = 1; p <= totalPages; p++) {
      const pageBtn = el('button', {
        type: 'button',
        className:
          p === currentPage
            ? 'px-gutter-sm py-gutter-xs rounded bg-primary-container text-on-primary-container font-label'
            : 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant hover:border-primary',
        text: String(p),
        onClick: () => {
          currentPage = p;
          renderTable();
        },
      });
      paginationControls.appendChild(pageBtn);
    }

    const nextBtn = el('button', {
      type: 'button',
      disabled: currentPage >= totalPages,
      className: 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant disabled:opacity-40 hover:border-primary',
      text: 'التالي',
      onClick: () => {
        if (currentPage < totalPages) {
          currentPage++;
          renderTable();
        }
      },
    });
    paginationControls.appendChild(nextBtn);
  }
}

function openScanDetail(scan) {
  const risk = getRiskMeta(scan.level);
  const body = el('div', { className: 'flex flex-col gap-3' }, [
    el('div', { className: 'flex items-center justify-between gap-2' }, [
      el('span', { className: `px-3 py-1 rounded-full font-label text-label-sm ${risk.badgeClass}`, text: `${risk.label} (${scan.score}%)` }),
      el('span', { className: 'font-mono text-body-sm text-on-surface-variant', text: formatDateTimeExact(scan.createdAt) }),
    ]),
    scan.snippet
      ? el('div', { className: 'p-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface', text: scan.snippet })
      : null,
    el('p', { className: 'font-body text-body-md text-on-surface', text: scan.explanation }),
    scan.reasons?.length
      ? el('ul', { className: 'list-disc list-inside flex flex-col gap-1 font-body text-body-sm text-on-surface-variant' },
          scan.reasons.map((r) => el('li', { text: r }))
        )
      : null,
    el('div', { className: 'p-3 rounded bg-surface-container-low border border-primary/40 font-body text-body-sm text-on-surface' }, [
      el('strong', { className: 'text-primary', text: 'نصيحة بومه: ' }),
      scan.advice,
    ]),
  ]);

  openModal({
    title: scan.target,
    content: body,
    footerActions: [
      { label: 'إغلاق', variant: 'primary' },
    ],
  });
}

searchEl?.addEventListener('input', () => {
  currentPage = 1;
  renderTable();
});
filterEl?.addEventListener('change', () => {
  currentPage = 1;
  renderTable();
});
sortEl?.addEventListener('change', () => {
  currentPage = 1;
  renderTable();
});

clearAllBtn?.addEventListener('click', () => {
  openModal({
    title: 'تأكيد مسح سجل الفحوصات',
    content: 'متأكد إنك عايز تمسح كل عمليات الفحص المحفوظة من السجل؟ تقدر ترجع بيانات العرض التجريبية في أي وقت.',
    footerActions: [
      { label: 'إلغاء', variant: 'secondary' },
      {
        label: 'امسح السجل كله',
        variant: 'danger',
        onClick: (close) => {
          storageService.clearScans();
          close();
          renderTable();
          showToast('تم مسح سجل الفحوصات بالكامل.', 'info');
        },
      },
    ],
  });
});

restoreBtn?.addEventListener('click', () => {
  storageService.restoreDemoData();
  currentPage = 1;
  renderTable();
  showToast('تم استرجاع بيانات العرض التجريبية بنجاح.', 'success');
});

  const emptyNewScan = document.getElementById('empty-new-scan-link');
  if (emptyNewScan) emptyNewScan.href = APP_CONFIG.routes.messageIntel;

  exportBtn.addEventListener('click', () => {
    const items = getFilteredSortedScans();
    if (!items.length) {
      showToast('مفيش سجلات حالياً للتصدير — غيّر الفلتر أو اعمل فحص جديد.', 'warning');
      return;
    }
    const rows = items.map((s) => [
      s.typeLabel,
      formatDateTimeExact(s.createdAt),
      s.target,
      getRiskMeta(s.level).label,
      `${s.score ?? 0}%`,
      s.explanation || '',
    ]);
    exportCsv(
      rows,
      ['النوع', 'التوقيت', 'المحتوى المفحوص', 'الحالة', 'نسبة الخطورة', 'الشرح'],
      'owl-scan-history.csv'
    );
    showToast('تم تحميل ملف CSV لسجل الفحوصات بنجاح.', 'success');
  });

  renderTable();
  window.addEventListener('owl:state-changed', renderTable);
  registerPageCleanup(() => {
    window.removeEventListener('owl:state-changed', renderTable);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
