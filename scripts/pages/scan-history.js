/**
 * Scan History page controller — backed by REAL PostgreSQL queries with RLS,
 * server-side filtering/sorting/pagination, child detail inspection, soft delete, and CSV export.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { dataService } from '../../services/data.service.js';
import { el } from '../../utils/dom.js';
import { exportCsv } from '../../utils/export.js';
import { formatDateTimeExact, getRiskMeta } from '../../utils/format.js';

const PAGE_SIZE = 8;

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
    pageSubtitle: 'سجل فحوصاتك المحفوظة في قاعدة البيانات — بحث، فلترة، ترتيب، وتصدير.',
    headerExtra: exportBtn,
  });
  initOwlAssistant({ pageId: 'scan-history' });

  const searchEl = document.getElementById('history-search');
  const filterEl = document.getElementById('history-filter');
  const sortEl = document.getElementById('history-sort');
  const clearAllBtn = document.getElementById('history-clear-all');
  const restoreBtn = document.getElementById('history-restore-demo');
  if (restoreBtn) restoreBtn.hidden = true; // Never inject fake demo rows into a real user database

  const tbody = document.getElementById('history-tbody');
  const emptyState = document.getElementById('empty-state');
  const paginationInfo = document.getElementById('pagination-info');
  const paginationControls = document.getElementById('pagination-controls');

  let currentPage = 1;
  let lastItems = [];

  async function renderTable() {
    const identity = await enforceAuthGuard();
    if (!identity.ok || !identity.user) {
      if (tbody) tbody.innerHTML = '';
      if (emptyState) emptyState.hidden = false;
      if (paginationInfo) paginationInfo.textContent = 'عرض 0 من 0 سجلات';
      if (paginationControls) paginationControls.innerHTML = '';
      return;
    }

    const res = await dataService.getScans({
      search: searchEl?.value || '',
      level: filterEl?.value || 'all',
      sort: sortEl?.value || 'newest',
      page: currentPage,
      pageSize: PAGE_SIZE,
    });

    if (!res.ok) {
      showToast(res.error, 'error');
      return;
    }

    lastItems = res.items;
    const total = res.total;
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    if (currentPage > totalPages) currentPage = totalPages;

    if (tbody) tbody.innerHTML = '';
    if (total === 0) {
      if (emptyState) emptyState.hidden = false;
    } else {
      if (emptyState) emptyState.hidden = true;
      for (const scan of res.items) {
        const risk = getRiskMeta(scan.risk_level);
        tbody?.appendChild(
          el('tr', { className: 'history-row hover:bg-surface-container-high transition-colors' }, [
            el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md whitespace-nowrap', text: scan.type_label }),
            el('td', { className: 'px-gutter-md py-gutter-md font-mono text-mono-md text-on-surface-variant whitespace-nowrap', text: formatDateTimeExact(scan.created_at) }),
            el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md max-w-[260px] truncate', text: scan.target_summary }),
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
                  onClick: async () => {
                    const delRes = await dataService.softDeleteScan(scan.id);
                    if (delRes.ok) {
                      showToast('تم مسح السجل بنجاح.', 'info');
                      renderTable();
                    } else {
                      showToast(delRes.error, 'error');
                    }
                  },
                }),
              ]),
            ]),
          ])
        );
      }
    }

    if (paginationInfo) {
      const start = (currentPage - 1) * PAGE_SIZE;
      paginationInfo.textContent = total === 0
        ? 'عرض 0 من 0 سجلات'
        : `عرض ${start + 1} إلى ${Math.min(start + res.items.length, total)} من ${total} سجلات`;
    }

    if (paginationControls) {
      paginationControls.innerHTML = '';
      paginationControls.appendChild(el('button', {
        type: 'button',
        disabled: currentPage <= 1,
        className: 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant disabled:opacity-40 hover:border-primary',
        text: 'السابق',
        onClick: () => { if (currentPage > 1) { currentPage--; renderTable(); } },
      }));

      for (let p = 1; p <= Math.min(totalPages, 7); p++) {
        paginationControls.appendChild(el('button', {
          type: 'button',
          className: p === currentPage
            ? 'px-gutter-sm py-gutter-xs rounded bg-primary-container text-on-primary-container font-label'
            : 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant hover:border-primary',
          text: String(p),
          onClick: () => { currentPage = p; renderTable(); },
        }));
      }

      paginationControls.appendChild(el('button', {
        type: 'button',
        disabled: currentPage >= totalPages,
        className: 'px-gutter-sm py-gutter-xs rounded bg-surface-container-high border border-outline-variant disabled:opacity-40 hover:border-primary',
        text: 'التالي',
        onClick: () => { if (currentPage < totalPages) { currentPage++; renderTable(); } },
      }));
    }
  }

  async function openScanDetail(scan) {
    const risk = getRiskMeta(scan.risk_level);
    const details = await dataService.getScanDetails(scan.id);
    const reasons = details.messageDetail?.reasons || [];

    const body = el('div', { className: 'flex flex-col gap-3' }, [
      el('div', { className: 'flex items-center justify-between gap-2' }, [
        el('span', { className: `px-3 py-1 rounded-full font-label text-label-sm ${risk.badgeClass}`, text: `${risk.label} (${scan.risk_score}%)` }),
        el('span', { className: 'font-mono text-body-sm text-on-surface-variant', text: formatDateTimeExact(scan.created_at) }),
      ]),
      scan.snippet
        ? el('div', { className: 'p-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface', text: scan.snippet })
        : null,
      el('p', { className: 'font-body text-body-md text-on-surface', text: scan.headline }),
      details.urlDetail
        ? el('div', { className: 'p-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-sm text-on-surface-variant', text: `الدومين: ${details.urlDetail.normalized_domain} • ${details.urlDetail.ssl_status || ''}` })
        : null,
      reasons.length
        ? el('ul', { className: 'list-disc list-inside flex flex-col gap-1 font-body text-body-sm text-on-surface-variant' },
            reasons.map((r) => el('li', { text: r }))
          )
        : null,
      scan.advice
        ? el('div', { className: 'p-3 rounded bg-surface-container-low border border-primary/40 font-body text-body-sm text-on-surface' }, [
            el('strong', { className: 'text-primary', text: 'نصيحة بومه: ' }),
            scan.advice,
          ])
        : null,
    ]);

    openModal({
      title: scan.target_summary,
      content: body,
      footerActions: [{ label: 'إغلاق', variant: 'primary' }],
    });
  }

  let searchTimer = null;
  searchEl?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      currentPage = 1;
      renderTable();
    }, 220);
  });
  filterEl?.addEventListener('change', () => { currentPage = 1; renderTable(); });
  sortEl?.addEventListener('change', () => { currentPage = 1; renderTable(); });

  clearAllBtn?.addEventListener('click', () => {
    openModal({
      title: 'تأكيد مسح سجل الفحوصات',
      content: 'متأكد إنك عايز تمسح كل عمليات الفحص المحفوظة لحسابك؟ العملية بتتسجل في سجل الأمان.',
      footerActions: [
        { label: 'إلغاء', variant: 'secondary' },
        {
          label: 'امسح السجل كله',
          variant: 'danger',
          onClick: async (close) => {
            const res = await dataService.wipeMyScans();
            close();
            if (res.ok) {
              currentPage = 1;
              renderTable();
              showToast('تم مسح سجل الفحوصات بنجاح.', 'info');
            } else {
              showToast(res.error, 'error');
            }
          },
        },
      ],
    });
  });

  const emptyNewScan = document.getElementById('empty-new-scan-link');
  if (emptyNewScan) emptyNewScan.href = APP_CONFIG.routes.messageIntel;

  exportBtn.addEventListener('click', () => {
    if (!lastItems.length) {
      showToast('مفيش سجلات حالياً للتصدير — اعمل فحص جديد الأول.', 'warning');
      return;
    }
    const rows = lastItems.map((s) => [
      s.type_label,
      formatDateTimeExact(s.created_at),
      s.target_summary,
      getRiskMeta(s.risk_level).label,
      `${s.risk_score ?? 0}%`,
      s.headline || '',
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
    clearTimeout(searchTimer);
    window.removeEventListener('owl:state-changed', renderTable);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
