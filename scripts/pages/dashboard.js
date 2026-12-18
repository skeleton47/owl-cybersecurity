/**
 * Dashboard page controller — backed by REAL PostgreSQL queries per authenticated user.
 * Zero hardcoded demo KPIs or fabricated scan records.
 */

import { APP_CONFIG } from '../../config/app.config.js';
import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { dataService } from '../../services/data.service.js';
import { el } from '../../utils/dom.js';
import { formatTimestamp, getRiskMeta } from '../../utils/format.js';

const DAY_NAMES = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

function setText(id, value) {
  const node = document.getElementById(id);
  if (node) node.textContent = value;
}

function updateBar(prefix, pct) {
  const label = document.getElementById(`${prefix}-pct`);
  const fill = document.getElementById(`${prefix}-bar`);
  if (label) label.textContent = `${pct}%`;
  if (fill) fill.style.width = `${pct}%`;
}

function buildWeeklyBuckets(scans) {
  const now = new Date();
  const buckets = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(now.getDate() - i);
    buckets.push({
      key: d.toISOString().slice(0, 10),
      day: DAY_NAMES[d.getDay()],
      count: 0,
      highCount: 0,
    });
  }
  const map = new Map(buckets.map((b) => [b.key, b]));
  for (const s of scans) {
    const k = String(s.created_at || '').slice(0, 10);
    const b = map.get(k);
    if (b) {
      b.count++;
      if (s.risk_level === 'high') b.highCount++;
    }
  }
  const max = Math.max(1, ...buckets.map((b) => b.count));
  return buckets.map((b) => ({
    ...b,
    pct: b.count > 0 ? Math.max(12, Math.round((b.count / max) * 100)) : 4,
    color: b.highCount > 0 ? 'bg-secondary-container' : b.count > 0 ? 'bg-primary-container' : 'bg-surface-container-high',
    note: b.count === 0
      ? `يوم ${b.day}: مفيش عمليات فحص مسجلة.`
      : `يوم ${b.day}: ${b.count} عملية فحص (${b.highCount} خطورة عالية).`,
  }));
}

function renderWeeklyChart(scans) {
  const chart = document.getElementById('weekly-bar-chart');
  const noteEl = document.getElementById('weekly-chart-note');
  if (!chart) return;
  chart.innerHTML = '';

  const buckets = buildWeeklyBuckets(scans);
  if (noteEl) {
    const total7 = buckets.reduce((a, b) => a + b.count, 0);
    noteEl.textContent = total7 === 0
      ? 'ابدأ أول فحص عشان يظهر نشاط حسابك خلال آخر 7 أيام.'
      : `إجمالي نشاطك خلال آخر 7 أيام: ${total7} عملية فحص. اضغط على أي يوم للتفاصيل.`;
  }

  buckets.forEach((item, index) => {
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
      className: `w-full ${item.color} rounded-t transition-all duration-200 group-hover:opacity-90 ${index === buckets.length - 1 ? 'ring-2 ring-primary' : ''}`,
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

function renderRiskBars(stats) {
  const total = stats.totalScans;
  if (total === 0) {
    updateBar('risk-safe', 0);
    updateBar('risk-warn', 0);
    updateBar('risk-suspicious', 0);
    updateBar('risk-high', 0);
    return;
  }
  const pSafe = Math.round((stats.safeCount / total) * 100);
  const pWarn = Math.round((stats.warnCount / total) * 100);
  const pHigh = Math.round((stats.highRisk / total) * 100);
  const pSusp = Math.max(0, 100 - pSafe - pWarn - pHigh);

  updateBar('risk-safe', pSafe);
  updateBar('risk-warn', pWarn);
  updateBar('risk-suspicious', pSusp);
  updateBar('risk-high', pHigh);
}

function openScanDetailModal(scan) {
  const risk = getRiskMeta(scan.risk_level);
  const content = el('div', { className: 'flex flex-col gap-3' }, [
    el('div', { className: 'flex items-center justify-between gap-2' }, [
      el('span', { className: `px-3 py-1 rounded-full font-label text-label-sm ${risk.badgeClass}`, text: `${risk.label} (${scan.risk_score}%)` }),
      el('span', { className: 'font-body text-body-sm text-on-surface-variant', text: formatTimestamp(scan.created_at) }),
    ]),
    el('p', { className: 'font-body text-body-md text-on-surface', text: scan.headline }),
    scan.advice
      ? el('div', { className: 'p-3 rounded bg-surface-container-low border border-primary/40 font-body text-body-sm text-on-surface' }, [
          el('strong', { className: 'text-primary', text: 'نصيحة بومه: ' }),
          scan.advice,
        ])
      : null,
  ]);

  openModal({
    title: scan.target_summary,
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

function renderRecentScans(scans, emptyMessage = 'لسه مفيش عمليات فحص مسجلة لحسابك.') {
  const tbody = document.getElementById('dashboard-recent-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  const recent = scans.slice(0, 6);
  if (recent.length === 0) {
    tbody.appendChild(
      el('tr', {}, [
        el('td', { colspan: '4', className: 'px-gutter-md py-8 text-center font-body text-body-md text-on-surface-variant' }, [
          `${emptyMessage} `,
          el('a', { href: APP_CONFIG.routes.messageIntel, className: 'text-primary underline', text: 'ابدأ أول فحص دلوقتي' }),
        ]),
      ])
    );
    return;
  }

  for (const scan of recent) {
    const risk = getRiskMeta(scan.risk_level);
    tbody.appendChild(
      el('tr', {
        className: 'hover:bg-surface-container-high cursor-pointer transition-colors',
        onClick: () => openScanDetailModal(scan),
      }, [
        el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-md', text: scan.type_label }),
        el('td', { className: 'px-gutter-md py-gutter-md font-mono text-mono-md text-on-surface-variant max-w-[260px] truncate', text: scan.target_summary }),
        el('td', { className: 'px-gutter-md py-gutter-md font-body text-body-sm text-on-surface-variant', text: formatTimestamp(scan.created_at) }),
        el('td', { className: 'px-gutter-md py-gutter-md' }, [
          el('span', { className: `px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${risk.badgeClass}`, text: risk.label }),
        ]),
      ])
    );
  }
}

export function mountPage() {
  initAppShell({
    activePage: 'dashboard',
    pageTitle: 'لوحة التحكم الرئيسية',
    pageSubtitle: 'إحصائيات حقيقية من سجل فحوصات حسابك',
  });
  initOwlAssistant({ pageId: 'dashboard' });

  const renderEmpty = (msg) => {
    setText('kpi-total-scans', '0');
    setText('kpi-suspicious-msgs', '0');
    setText('kpi-voice-scans', '0');
    setText('kpi-high-risk', '0');
    renderRiskBars({ totalScans: 0 });
    renderWeeklyChart([]);
    renderRecentScans([], msg);
  };

  const loadDashboard = async () => {
    const identity = await enforceAuthGuard();
    if (!identity.ok || !identity.user) {
      renderEmpty('سجّل دخولك بعد ربط قاعدة البيانات عشان تشوف إحصائياتك الحقيقية.');
      return;
    }

    const res = await dataService.getDashboardStats();
    if (!res.ok) {
      renderEmpty(res.error || 'تعذر تحميل الإحصائيات حالياً.');
      return;
    }

    setText('kpi-total-scans', res.stats.totalScans.toLocaleString('en-US'));
    setText('kpi-suspicious-msgs', res.stats.suspiciousMessages.toLocaleString('en-US'));
    setText('kpi-voice-scans', res.stats.voiceScans.toLocaleString('en-US'));
    setText('kpi-high-risk', res.stats.highRisk.toLocaleString('en-US'));

    renderRiskBars(res.stats);
    renderWeeklyChart(res.scans);
    renderRecentScans(res.scans);
  };

  loadDashboard();
  window.addEventListener('owl:state-changed', loadDashboard);
  registerPageCleanup(() => {
    window.removeEventListener('owl:state-changed', loadDashboard);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
