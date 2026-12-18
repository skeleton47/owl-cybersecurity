/**
 * Threat Intelligence page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { fetchLiveThreatIntel, queryThreatIntel } from '../../services/threat-intel.service.js';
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
    pageSubtitle: 'إحصائيات حية ومجمعة ومجهولة الهوية من الفحوصات الحقيقية (بدون أي بيانات شخصية أو نصوص رسائل)',
    headerExtra: exportBtn,
  });
  initOwlAssistant({ pageId: 'threat-intel' });
  enforceAuthGuard();

  const searchEl = document.getElementById('threat-search');
  const catEl = document.getElementById('threat-category');
  const tfEl = document.getElementById('threat-timeframe');
  const sourceBadge = document.getElementById('threat-source-badge');
  const demoToggle = document.getElementById('threat-demo-toggle');

  let currentResult = null;
  let useDemoPreview = false;
  let searchTimer = null;
  let requestSeq = 0;
  let unmounted = false;

  async function renderThreatIntel() {
    const seq = ++requestSeq;
    const params = {
      search: searchEl?.value || '',
      category: catEl?.value || 'all',
      timeframe: tfEl?.value || '30d',
    };

    if (sourceBadge) {
      sourceBadge.textContent = useDemoPreview
        ? 'معاينة عرض تجريبية (Demo)'
        : 'بيانات حية مجمعة (PostgreSQL)';
      sourceBadge.className = useDemoPreview
        ? 'px-gutter-sm py-gutter-xs rounded-full bg-tertiary-container/20 border border-tertiary-container/50 text-tertiary-container font-label text-label-sm'
        : 'px-gutter-sm py-gutter-xs rounded-full bg-primary/15 border border-primary/40 text-primary font-label text-label-sm';
    }
    if (demoToggle) {
      demoToggle.textContent = useDemoPreview ? 'العودة للبيانات الحية' : 'معاينة بيانات عرض (Demo)';
    }

    if (useDemoPreview) {
      currentResult = { ...queryThreatIntel(params), live: false, voiceComboPct: 54 };
    } else {
      const liveRes = await fetchLiveThreatIntel(params);
      if (unmounted || seq !== requestSeq) return;
      if (!liveRes.ok) {
        setText('stat-threat-level', 'تعذر تحميل البيانات الحية');
        showToast(liveRes.error, 'error');
        return;
      }
      currentResult = liveRes;
    }

    const { stats, brandBreakdown, keywords, campaigns, voiceComboPct = 0, live } = currentResult;

    setText('stat-total', stats.totalCount.toLocaleString('en-US'));
    setText('stat-phishing', stats.phishingCount.toLocaleString('en-US'));
    setText('stat-voice', stats.voiceCount.toLocaleString('en-US'));
    setText('stat-top-brands', stats.topBrandsLabel);
    setText('stat-top-pattern', stats.topPattern);
    setText('stat-threat-level', stats.threatLevel);
    setText(
      'threat-voice-insight',
      stats.voiceCount > 0
        ? `${voiceComboPct}% من حالات الاحتيال الصوتي المرصودة جمعت بين طلب كود OTP أو تحويل مالي عاجل.`
        : live
          ? 'لسه مفيش حالات احتيال صوتي فعلية مسجلة في المدة دي.'
          : 'مفيش بيانات صوتية مطابقة للفلاتر الحالية.'
    );

    const brandsContainer = document.getElementById('threat-brands-list');
    if (brandsContainer) {
      brandsContainer.innerHTML = '';
      if (!brandBreakdown.length) {
        brandsContainer.appendChild(el('p', {
          className: 'font-body text-body-md text-on-surface-variant py-4',
          text: live
            ? 'لسه مفيش تهديدات فعلية مسجلة في الفترة دي. أول ما تفحص رسائل أو تسجيلات مشبوهة هتظهر الإحصائيات المجمعة هنا تلقائياً.'
            : 'مفيش حملات مطابقة للفلاتر الحالية.',
        }));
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
        kwWrap.appendChild(el('span', { className: 'font-body text-body-sm text-on-surface-variant', text: 'لا توجد عبارات مرصودة في الفترة الحالية.' }));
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
        campaignsWrap.appendChild(el('p', {
          className: 'font-body text-body-md text-on-surface-variant',
          text: live
            ? 'مفيش حملات فعلية مطابقة للبحث دلوقتي — تقدر تفحص رسالة/تسجيل مشبوه أو تضغط "معاينة بيانات عرض (Demo)" للتجربة البصرية.'
            : 'جرّب تغيّر كلمات البحث أو المدة الزمنية.',
        }));
      } else {
        for (const camp of campaigns) {
          campaignsWrap.appendChild(
            el('div', { className: 'p-gutter-md rounded bg-surface-container-low border border-outline-variant flex flex-col sm:flex-row sm:items-center justify-between gap-2' }, [
              el('div', {}, [
                el('div', { className: 'flex flex-wrap items-center gap-2 mb-1' }, [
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

  searchEl?.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(renderThreatIntel, 220);
  });
  catEl?.addEventListener('change', renderThreatIntel);
  tfEl?.addEventListener('change', renderThreatIntel);
  demoToggle?.addEventListener('click', () => {
    useDemoPreview = !useDemoPreview;
    renderThreatIntel();
  });

  exportBtn.addEventListener('click', () => {
    const rows = (currentResult?.campaigns || []).map((c) => [c.brand, c.typeLabel, c.pattern, c.count, c.summary]);
    if (!rows.length) {
      showToast('مفيش بيانات حالياً للتصدير — غيّر الفلتر الأول.', 'warning');
      return;
    }
    exportCsv(
      rows,
      ['العلامة التجارية', 'التصنيف', 'نمط الاحتيال', 'عدد البلاغات', 'الملخص'],
      useDemoPreview ? 'owl-threat-intelligence-demo.csv' : 'owl-threat-intelligence-live.csv'
    );
    showToast('تم تحميل ملف CSV لاستخبارات التهديدات بنجاح.', 'success');
  });

  renderThreatIntel();
  registerPageCleanup(() => {
    unmounted = true;
    clearTimeout(searchTimer);
  });
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
