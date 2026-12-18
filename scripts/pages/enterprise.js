/**
 * Enterprise Portal controller — backed by REAL PostgreSQL organizations,
 * organization_members, RBAC (`org_admin` / `org_member`), and privacy-safe
 * aggregated `org_department_threat_summary`.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { dataService } from '../../services/data.service.js';
import { el } from '../../utils/dom.js';

const ORG_ROLE_LABELS = {
  org_admin: 'مدير المؤسسة (Admin)',
  org_analyst: 'محلل تهديدات (SOC Analyst)',
  org_member: 'عضو فريق',
};

export function mountPage() {
  initAppShell({
    activePage: 'enterprise',
    pageTitle: 'بوابة المؤسسات وإدارة الفريق',
    pageSubtitle: 'مراقبة التهديدات المجمعة وإدارة أعضاء المؤسسة مع حماية خصوصية الموظفين',
  });
  initOwlAssistant({ pageId: 'enterprise' });

  const deptWrap = document.getElementById('dept-exposure-list');
  const teamWrap = document.getElementById('team-members-list');
  const inviteBtn = document.getElementById('invite-member-btn');

  let activeOrg = null;
  let myOrgRole = null;

  function renderCreateOrgCard() {
    if (deptWrap) {
      deptWrap.innerHTML = '';
      deptWrap.appendChild(
        el('div', { className: 'p-gutter-md rounded bg-surface-container-low border border-outline-variant flex flex-col gap-3' }, [
          el('p', { className: 'font-body text-body-md text-on-surface', text: 'لسه حسابك مش مرتبط بأي مؤسسة. تقدر تنشئ مؤسسة جديدة دلوقتي وتبقى مديرها تلقائياً.' }),
          el('button', {
            type: 'button',
            className: 'self-start px-gutter-md py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-sm hover:bg-primary transition-colors',
            text: '+ إنشاء مؤسسة جديدة',
            onClick: openCreateOrgModal,
          }),
        ])
      );
    }
    if (teamWrap) {
      teamWrap.innerHTML = '';
      teamWrap.appendChild(el('p', { className: 'py-4 font-body text-body-sm text-on-surface-variant', text: 'أنشئ مؤسستك الأول عشان تبدأ تدير أعضاء الفريق والصلاحيات.' }));
    }
    if (inviteBtn) inviteBtn.hidden = true;
  }

  function openCreateOrgModal() {
    const nameInput = el('input', {
      type: 'text',
      placeholder: 'مثال: شركة النيل للتقنية',
      className: 'rounded bg-surface-container-lowest border border-outline-variant text-on-surface px-3 py-2 font-body text-body-md',
    });
    const slugInput = el('input', {
      type: 'text',
      dir: 'ltr',
      placeholder: 'nile-fintech',
      className: 'rounded bg-surface-container-lowest border border-outline-variant text-on-surface px-3 py-2 font-mono text-mono-md',
    });

    openModal({
      title: 'إنشاء مؤسسة جديدة',
      content: el('div', { className: 'flex flex-col gap-3' }, [
        el('label', { className: 'flex flex-col gap-1' }, [
          el('span', { className: 'font-label text-label-sm text-on-surface', text: 'اسم المؤسسة' }),
          nameInput,
        ]),
        el('label', { className: 'flex flex-col gap-1' }, [
          el('span', { className: 'font-label text-label-sm text-on-surface', text: 'المعرّف المختصر (Slug بالإنجليزي)' }),
          slugInput,
        ]),
      ]),
      footerActions: [
        { label: 'إلغاء', variant: 'secondary' },
        {
          label: 'إنشاء المؤسسة',
          variant: 'primary',
          onClick: async (close) => {
            const res = await dataService.createOrganization({
              name: nameInput.value,
              slug: slugInput.value,
            });
            if (!res.ok) {
              showToast(res.error, 'error');
              return;
            }
            close();
            showToast('تم إنشاء المؤسسة بنجاح وتعيينك كمدير ليها.', 'success');
            loadEnterprise();
          },
        },
      ],
    });
  }

  function renderDepartments(departments) {
    if (!deptWrap) return;
    deptWrap.innerHTML = '';
    if (!departments.length) {
      deptWrap.appendChild(
        el('p', {
          className: 'p-gutter-md rounded bg-surface-container-low border border-outline-variant font-body text-body-sm text-on-surface-variant',
          text: 'مفيش إحصائيات مجمعة للأقسام لسه. كل فحص يعمله أعضاء مؤسستك بيتجمع هنا بدون كشف محتوى الرسائل الخاصة.',
        })
      );
      return;
    }

    for (const d of departments) {
      const badgeClass = d.high_risk_scans > 0
        ? 'bg-secondary-container text-on-secondary-container'
        : d.warn_scans > 0
          ? 'bg-tertiary-container text-on-tertiary-container'
          : 'bg-surface-container-high border border-outline-variant';
      deptWrap.appendChild(
        el('div', { className: 'w-full flex items-center justify-between p-gutter-sm rounded bg-surface-container-low border border-outline-variant' }, [
          el('div', {}, [
            el('p', { className: 'font-body text-body-md text-on-surface', text: d.department }),
            el('p', { className: 'font-body text-body-sm text-on-surface-variant', text: `خطورة عالية: ${d.high_risk_scans} • تحذيرات: ${d.warn_scans}` }),
          ]),
          el('span', { className: `px-gutter-sm py-gutter-xs rounded-full font-mono text-label-sm ${badgeClass}`, text: `${d.total_scans} فحص` }),
        ])
      );
    }
  }

  function renderTeam(members, currentUserId) {
    if (!teamWrap) return;
    teamWrap.innerHTML = '';
    const isAdmin = myOrgRole === 'org_admin';

    for (const m of members) {
      const name = m.user_profiles?.full_name || 'عضو فريق';
      const email = m.user_profiles?.email || '';
      const roleLabel = ORG_ROLE_LABELS[m.org_role] || m.org_role;
      const canRemove = isAdmin && m.user_id !== currentUserId;

      teamWrap.appendChild(
        el('div', { className: 'py-gutter-sm flex items-center justify-between gap-2' }, [
          el('div', { className: 'min-w-0' }, [
            el('p', { className: 'font-label text-label-lg text-on-surface truncate', text: name }),
            el('p', { className: 'font-body text-body-sm text-on-surface-variant truncate', text: `${roleLabel} • ${m.department}${email ? ' • ' + email : ''}` }),
          ]),
          el('div', { className: 'flex items-center gap-2 shrink-0' }, [
            el('span', {
              className: `font-label text-label-sm ${m.org_role === 'org_admin' ? 'text-primary' : 'text-on-surface-variant'}`,
              text: m.status === 'active' ? 'نشط' : m.status === 'invited' ? 'مدعو' : 'موقوف',
            }),
            canRemove
              ? el('button', {
                  type: 'button',
                  'aria-label': `إزالة ${name}`,
                  className: 'p-1 rounded text-secondary hover:bg-surface-container-high transition-colors',
                  onClick: async () => {
                    const delRes = await dataService.removeOrgMember(m.id);
                    if (delRes.ok) {
                      showToast(`تم إزالة ${name} من الفريق.`, 'info');
                      loadEnterprise();
                    } else {
                      showToast(delRes.error, 'error');
                    }
                  },
                }, [el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'person_remove' })])
              : null,
          ]),
        ])
      );
    }
  }

  async function loadEnterprise() {
    const identity = await enforceAuthGuard();
    if (!identity.ok || !identity.user) {
      if (deptWrap) deptWrap.innerHTML = '';
      if (teamWrap) teamWrap.innerHTML = '';
      if (inviteBtn) inviteBtn.hidden = true;
      return;
    }

    const orgsRes = await dataService.getMyOrganizations();
    if (!orgsRes.ok) {
      showToast(orgsRes.error, 'error');
      return;
    }

    const firstMembership = orgsRes.memberships?.[0];
    if (!firstMembership?.organizations) {
      renderCreateOrgCard();
      return;
    }

    activeOrg = firstMembership.organizations;
    myOrgRole = firstMembership.org_role;
    const titleEl = document.getElementById('app-header-title');
    if (titleEl) titleEl.textContent = `بوابة المؤسسات — ${activeOrg.name}`;
    if (inviteBtn) {
      inviteBtn.hidden = myOrgRole !== 'org_admin';
      inviteBtn.textContent = 'إدارة الدعوات (قريباً عبر SMTP)';
    }

    const overview = await dataService.getOrgOverview(activeOrg.id);
    if (!overview.ok) {
      showToast(overview.error, 'error');
      return;
    }

    renderDepartments(overview.departments);
    renderTeam(overview.members, identity.user.id);
  }

  inviteBtn?.addEventListener('click', () => {
    if (!activeOrg || myOrgRole !== 'org_admin') {
      showToast('إضافة أو دعوة الأعضاء متاحة لمدير المؤسسة فقط.', 'warning');
      return;
    }
    showToast('إرسال دعوات البريد الحقيقية هيتفعل مباشرة بعد ربط خدمة البريد (Resend SMTP).', 'info');
  });

  loadEnterprise();
  registerPageCleanup(() => {});
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
