/**
 * Dashboard page controller.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { storageService } from '../../services/storage.service.js';
import { el } from '../../utils/dom.js';
import { formatTimestamp, getRiskMeta } from '../../utils/format.js';

const WEEKLY_DATA = [
  { day: 'السبت', count: 142, pct: 55, color: 'bg-primary-container', note: 'نشاط مستقر: 142 عملية فحص معظمها رسائل شحن وتأكيد طلبات.' },
  { day: 'الأحد', count: 186, pct: 72, color: 'bg-primary-container', note: 'يوم الأحد سجل 186 فحص مع بداية ارتفاع رسائل البنوك الوهمية.' },
  { day: 'الاتنين', count: 234, pct: 90, color: 'bg-secondary-container', note: 'يوم الاتنين سجل أعلى موجة محاولات تصيد باسم خدمة عملاء البنوك (234 فحص).' },
  { day: 'التلات', count: 165, pct: 64, color: 'bg-primary-container', note: 'يوم التلات تراجعت المحاولات لـ 165 فحص بعد حظر النطاقات المبلّغ عنها.' },
  { day: 'الأربع', count: 201, pct: 78, color: 'bg-tertiary-container', note: 'يوم الأربعاء رصدنا موجة فويس نوت بتطلب تحويلات طارئة (201 فحص).' },
  { day: 'الخميس', count: 124, pct: 48, color: 'bg-primary-container', note: 'يوم الخميس 124 عملية فحص بمعدل خطورة متوسط.' },
  { day: 'الجمعة', count: 94, pct: 36, color: 'bg-primary-container', note: 'يوم الجمعة أقل معدل فحوصات خلال الأسبوع (94 عملية).' },
];

function renderDashboard() {
  const { scans } = storageService.getState();

  // Combine baseline monthly demo stats with user's live scans added beyond initial seed
  const extraScans = Math.max(0, scans.length - 6);
  const totalScans = 1284 + extraScans;
  const suspiciousMessages = 140 + scans.filter((s) => s.category === 'message' && s.level !== 'safe').length;
  const voiceScans = 87 + scans.filter((s) => s.category === 'voice').length;
  const highRisk = 32 + scans.filter((s) => s.level === 'high').length;

  setText('kpi-total-scans', totalScans.toLocaleString('en-US'));
  setText('kpi-suspicious-msgs', suspiciousMessages.toLocaleString('en-US'));
  setText('kpi-voice-scans', voiceScans.toLocaleString('en-US'));
  setText('kpi-high-risk', highRisk.toLocaleString('en-US'));

  renderRiskBars(scans);
  renderRecentScans(scans);
}

function setText(id, value) {
  const node = document.getElementById(id);
  if (node) node.textContent = value;
}

function renderWeeklyChart() {
  const chart = document.getElementById('weekly-bar-chart');
  const noteEl = document.getElementById('weekly-chart-note');
  if (!chart) return;
  chart.innerHTML = '';

  WEEKLY_DATA.forEach((item, index) => {
    const col = el('button', {
      type: 'button',
      className: 'group flex flex-col items-center gap-gutter-xs h-full justify-end focus:outline-none',
      title: `${item.day}: ${item.count} فحص`,
      onClick: () => {
        if (noteEl) noteEl.textContent = item.note;
        chart.querySelectorAll('[data-bar-box]').forEach((b) => b.classList.remove('ring-2', 'ring-primary'));
        bar.classList.add('ring-2', 'ring-primary');
      },
    });

    const bar = el('div', {
      'data-bar-box': 'true',
      className: `w-full ${item.color} rounded-t transition-all duration-200 group-hover:opacity-90 ${index === 2 ? 'ring-2 ring-primary' : ''}`,
      style: `height: ${item.pct}%`,
    });

    const countTag = el('span', {
      className: 'font-mono text-[10px] text-on-surface-variant opacity-0 group-hover:opacity-100 transition-opacity tabular-nums',
      text: String(item.count),
    });

    const label = el('span', { className: 'font-body text-body-sm text-on-surface-variant', text: item.day });
    col.append(countTag, bar, label);
    chart.appendChild(col);
  });
}

function renderRiskBars(scans) {
  const total = Math.max(1, scans.length);
  const safeCount = scans.filter((s) => s.level === 'safe').length;
  const warnCount = scans.filter((s) => s.level === 'warn').length;
  const highCount = scans.filter((s) => s.level === 'high').length;

  // Blend with monthly baseline so dashboard looks rich while responding to user scans
  const baseSafe = 60 + safeCount * 2;
  const baseWarn = 16 + warnCount * 2;
  const baseSuspicious = 10 + warnCount;
  const baseHigh = 6 + highCount * 2;
  const sum = baseSafe + baseWarn + baseSuspicious + baseHigh;

  const pSafe = Math.round((baseSafe / sum) * 100);
  const pWarn = Math.round((baseWarn / sum) * 100);
  const pSusp = Math.round((baseSuspicious / sum) * 100);
  const pHigh = Math.max(1, 100 - pSafe - pWarn - pSusp);

  updateBar('risk-safe', pSafe);
  updateBar('risk-warn', pWarn);
  updateBar('risk-suspicious', pSusp);
  updateBar('risk-high', pHigh);
  void total;
}

function updateBar(prefix, pct) {
  const label = document.getElementById(`${prefix}-pct`);
  const fill = document.getElementById(`${prefix}-bar`);
  if (label) label.textContent = `${pct}%`;
  if (fill) fill.style.width = `${pct}%`;
}

function renderRecentScans(scans) {
  const tbody = document.getElementById('dashboard-recent-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const recent = scans.slice(0, 5);
  if (recent.length === 0) {
    tbody.appendChild(
      el('tr', {}, [
        el('td', { colspan: '4', className: 'px-gutter-md py-8 text-center font-body text-body-md text-on-surface-variant' }, [
          'لسه مفيش عمليات فحص مسجلة. ',
          el('a', { href: APP_CONFIG.routes.messageIntel, className: 'text-primary underline', text: 'ابدأ أول فحص دلوقتي' }),
        ]),
      ])
    );
    return;
  }

  for (const scan of recent) {
    const risk = getRiskMeta(scan.level);
    const row = el('tr', {
      className: 'hover:bg-surface-container-high cursor-pointer transition-colors',
      onClick: () => openScanDetailModal(scan),
    }, [
      el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md', text: scan.typeLabel }),
      el('td', { className: 'px-gutter-md py-gutter-md font-mono text-mono-md text-on-surface-variant max-w-[260px] truncate', text: scan.target }),
      el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-sm text-on-surface-variant', text: formatTimestamp(scan.createdAt) }),
      el('td', { className: 'px-gutter-md py-gutter-md' }, [
        el('span', { className: `px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${risk.badgeClass}`, text: risk.label }),
      ]),
    ]);
    tbody.appendChild(row);
  }
}

function openScanDetailModal(scan) {
  const risk = getRiskMeta(scan.level);
  const content = el('div', { className: 'flex flex-col gap-3' }, [
    el('div', { className: 'flex items-center justify-between gap-2' }, [
      el('span', { className: `px-3 py-1 rounded-full font-label text-label-sm ${risk.badgeClass}`, text: `${risk.label} (${scan.score}%)` }),
      el('span', { className: 'font-body text-body-sm text-on-surface-variant', text: formatTimestamp(scan.createdAt) }),
    ]),
    el('p', { className: 'font-body text-body-md text-on-surface', text: scan.explanation }),
    el('div', { className: 'p-3 rounded bg-surface-container-low border border-primary/40 font-body text-body-sm text-on-surface' }, [
      el('strong', { className: 'text-primary', text: 'نصيحة بومه: ' }),
      scan.advice,
    ]),
  ]);

  openModal({
    title: scan.target,
    content,
    footerActions: [
      {
        label: 'عرض السجل كله',
        variant: 'secondary',
        onClick: () => {
          const navLink = document.querySelector('[data-nav-id="scan-history"]');
          if (navLink) navLink.click();
          else window.location.href = APP_CONFIG.routes.scanHistory;
        },
      },
      { label: 'تمام', variant: 'primary' },
    ],
  });
}

export function mountPage() {
  initAppShell({
    activePage: 'dashboard',
    pageTitle: 'لوحة التحكم الرئيسية',
    pageSubtitle: 'ملخص النشاط الأمني لآخر 30 يوم',
  });
  initOwlAssistant({ pageId: 'dashboard' });

  renderWeeklyChart();
  renderDashboard();
  window.addEventListener('owl:state-changed', renderDashboard);
  registerPageCleanup(() => {
    window.removeEventListener('owl:state-changed', renderDashboard);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
