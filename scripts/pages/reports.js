/**
 * Security Reports page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { REPORTS_CATALOG } from '../../services/reports.service.js';
import { el } from '../../utils/dom.js';
import { copyText, downloadBlob } from '../../utils/export.js';

export function mountPage() {
  initAppShell({
    activePage: 'reports',
    pageTitle: 'التقارير الأمنية',
    pageSubtitle: 'وثائق أمنية جاهزة للمعاينة، الطباعة، التصدير، والمشاركة (عرض تجريبي)',
  });
  initOwlAssistant({ pageId: 'reports' });
  enforceAuthGuard();

  const cardsGrid = document.getElementById('reports-grid');
  let selectedReport = REPORTS_CATALOG[0];
  let printTimer = null;

  function renderCards() {
  if (!cardsGrid) return;
  cardsGrid.innerHTML = '';

  for (const report of REPORTS_CATALOG) {
    const isSelected = report.id === selectedReport.id;
    const card = el('article', {
      className: `owl-card bg-surface-container border ${isSelected ? 'border-primary ring-1 ring-primary/40' : 'border-outline-variant'} rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md transition-all`,
    }, [
      el('div', { className: 'cursor-pointer', onClick: () => selectReport(report.id) }, [
        el('div', { className: 'flex items-center justify-between gap-2' }, [
          el('span', { className: `px-gutter-sm py-gutter-xs rounded bg-surface-container-high font-label text-label-sm ${report.badgeClass}`, text: report.badge }),
          el('span', { className: 'font-mono text-[11px] text-on-surface-variant', text: report.docId }),
        ]),
        el('h2', { className: 'font-headline text-headline-sm text-on-surface mt-gutter-sm', text: report.title }),
        el('p', { className: 'font-body text-body-md text-on-surface-variant mt-gutter-xs', text: report.description }),
      ]),
      el('div', { className: 'flex items-center gap-gutter-sm pt-gutter-md border-t border-outline-variant' }, [
        el('button', {
          type: 'button',
          className: 'flex-1 py-gutter-xs rounded bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary transition-colors',
          text: 'معاينة وتصدير PDF',
          onClick: () => {
            selectReport(report.id);
            exportReportPrintable(report);
          },
        }),
        el('button', {
          type: 'button',
          className: 'px-gutter-md py-gutter-xs rounded bg-surface-container-high border border-outline-variant font-label text-label-sm hover:border-primary transition-colors',
          text: 'مشاركة',
          onClick: () => shareReport(report),
        }),
      ]),
    ]);

    cardsGrid.appendChild(card);
  }
}

function selectReport(id) {
  const found = REPORTS_CATALOG.find((r) => r.id === id);
  if (!found) return;
  selectedReport = found;
  renderCards();
  renderPreview();
}

function renderPreview() {
  const r = selectedReport;
  setText('preview-doc-id', `DOC-ID: ${r.docId}`);
  setText('preview-title', `معاينة الوثيقة الأمنية — ${r.title}`);
  setText('preview-a-label', r.periodA.label);
  setText('preview-a-value', r.periodA.value);
  setText('preview-b-label', r.periodB.label);
  const bVal = document.getElementById('preview-b-value');
  if (bVal) {
    bVal.textContent = r.periodB.value;
    bVal.className = `font-mono text-headline-md tabular-nums ${r.periodB.highlight || 'text-secondary'}`;
  }
  setText('preview-rate-label', r.responseRate.label);
  setText('preview-rate-value', r.responseRate.value);

  const list = document.getElementById('preview-highlights');
  if (list) {
    list.innerHTML = '';
    for (const h of r.highlights) {
      list.appendChild(el('li', { text: h }));
    }
  }
}

function setText(id, val) {
  const node = document.getElementById(id);
  if (node) node.textContent = val;
}

  function exportReportPrintable(report) {
    showToast(`تم تجهيز التقرير (${report.docId}) للطباعة أو الحفظ بصيغة PDF.`, 'info');
    if (printTimer) clearTimeout(printTimer);
    printTimer = setTimeout(() => window.print(), 250);
  }

  async function shareReport(report) {
    const summary =
      `تقرير منصة بومه (OWL) الأمني — ${report.title}\n` +
      `رقم الوثيقة: ${report.docId}\n` +
      `${report.description}\n` +
      `رابط المعاينة: ${window.location.href.split('#')[0]}#${report.id}`;
    try {
      await copyText(summary);
      showToast('تم نسخ ملخص التقرير ورابط المشاركة بنجاح!', 'success');
    } catch {
      showToast('تعذر النسخ التلقائي — تقدر تطبع التقرير أو تحمله.', 'warning');
    }
  }

  document.getElementById('preview-print-btn')?.addEventListener('click', () => exportReportPrintable(selectedReport));
  document.getElementById('preview-download-btn')?.addEventListener('click', () => {
    const r = selectedReport;
    const text = [
      `منصة بومه (OWL) للأمن السيبراني — وثيقة رسمية (عرض تجريبي)`,
      `DOC-ID: ${r.docId}`,
      `العنوان: ${r.title}`,
      `الوصف: ${r.description}`,
      ``,
      `المؤشرات:`,
      `- ${r.periodA.label}: ${r.periodA.value}`,
      `- ${r.periodB.label}: ${r.periodB.value}`,
      `- ${r.responseRate.label}: ${r.responseRate.value}`,
      ``,
      `أهم النقاط:`,
      ...r.highlights.map((h, i) => `${i + 1}. ${h}`),
    ].join('\n');
    downloadBlob(text, `${r.id}-summary.txt`, 'text/plain;charset=utf-8');
    showToast('تم تنزيل نسخة نصية من التقرير.', 'success');
  });

  renderCards();
  renderPreview();

  registerPageCleanup(() => {
    if (printTimer) clearTimeout(printTimer);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
