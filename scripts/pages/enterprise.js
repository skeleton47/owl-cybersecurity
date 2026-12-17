/**
 * Enterprise Portal page controller.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { openModal } from '../../components/modal.js';
import { showToast } from '../../components/toast.js';
import { storageService } from '../../services/storage.service.js';
import { el } from '../../utils/dom.js';
import { validateEmail, validateFullName } from '../../utils/validation.js';

const DEPARTMENTS = [
  {
    id: 'finance',
    name: 'قسم المالية والحسابات',
    attempts: 28,
    badgeClass: 'bg-secondary-container text-on-secondary-container',
    note: 'معظم المحاولات كانت رسائل فواتير وتحويلات مزيفة باسم موردين.',
  },
  {
    id: 'support',
    name: 'خدمة العملاء والدعم',
    attempts: 19,
    badgeClass: 'bg-tertiary-container text-on-tertiary-container',
    note: 'روابط تصيد وصلت من خلال تذاكر دعم خارجية ومكالمات انتحال.',
  },
  {
    id: 'hr',
    name: 'الموارد البشرية (HR)',
    attempts: 9,
    badgeClass: 'bg-surface-container-high border border-outline-variant',
    note: 'ملفات سيرة ذاتية مشبوهة وروابط تحديث بيانات موظفين.',
  },
];

function renderDepartments() {
  const wrap = document.getElementById('dept-exposure-list');
  if (!wrap) return;
  wrap.innerHTML = '';

  for (const d of DEPARTMENTS) {
    const row = el('button', {
      type: 'button',
      className: 'w-full text-right flex items-center justify-between p-gutter-sm rounded bg-surface-container-low border border-transparent hover:border-primary/50 transition-colors',
      onClick: () => {
        openModal({
          title: d.name,
          content: el('div', { className: 'flex flex-col gap-3' }, [
            el('p', { className: 'font-body text-body-md text-on-surface', text: d.note }),
            el('div', { className: 'p-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface-variant', text: 'تذكير الخصوصية: دي إحصائيات مجمعة على مستوى القسم بس، ومفيش كشف لمحتوى رسائل أي موظف بعينه.' }),
          ]),
          footerActions: [{ label: 'تمام', variant: 'primary' }],
        });
      },
    }, [
      el('span', { className: 'font-body text-body-md text-on-surface', text: d.name }),
      el('span', { className: `px-gutter-sm py-gutter-xs rounded-full font-mono text-label-sm ${d.badgeClass}`, text: `${d.attempts} محاولة` }),
    ]);
    wrap.appendChild(row);
  }
}

function renderTeam() {
  const wrap = document.getElementById('team-members-list');
  if (!wrap) return;
  const { teamMembers } = storageService.getState();
  wrap.innerHTML = '';

  for (const member of teamMembers) {
    const row = el('div', { className: 'py-gutter-sm flex items-center justify-between gap-2' }, [
      el('div', { className: 'min-w-0' }, [
        el('p', { className: 'font-label text-label-lg text-on-surface truncate', text: member.name }),
        el('p', { className: 'font-body text-body-sm text-on-surface-variant truncate', text: `${member.role}${member.email ? ' • ' + member.email : ''}` }),
      ]),
      el('div', { className: 'flex items-center gap-2 shrink-0' }, [
        el('span', {
          className: `font-label text-label-sm ${member.permissionTone === 'primary' ? 'text-primary' : 'text-on-surface-variant'}`,
          text: member.permission,
        }),
        member.id !== 'tm-1'
          ? el('button', {
              type: 'button',
              'aria-label': `إزالة ${member.name}`,
              className: 'p-1 rounded text-secondary hover:bg-surface-container-high transition-colors',
              onClick: () => {
                storageService.update((draft) => {
                  draft.teamMembers = draft.teamMembers.filter((m) => m.id !== member.id);
                  return draft;
                });
                showToast(`تم إزالة ${member.name} من الفريق.`, 'info');
                renderTeam();
              },
            }, [el('span', { className: 'material-symbols-outlined text-[18px]', 'aria-hidden': 'true', text: 'person_remove' })])
          : null,
      ]),
    ]);
    wrap.appendChild(row);
  }
}

export function mountPage() {
  initAppShell({
    activePage: 'enterprise',
    pageTitle: 'بوابة المؤسسات — شركة النيل للتقنية المالية',
    pageSubtitle: 'مراقبة التهديدات المجمعة وإدارة الفريق مع حماية خصوصية الموظفين',
  });
  initOwlAssistant({ pageId: 'enterprise' });

  document.getElementById('invite-member-btn')?.addEventListener('click', () => {
    const nameInput = el('input', {
      type: 'text',
      placeholder: 'مثال: ندى سامي',
      className: 'rounded bg-surface-container-lowest border border-outline-variant text-on-surface px-3 py-2 font-body text-body-md',
    });
    const emailInput = el('input', {
      type: 'email',
      placeholder: 'nada@nilefintech.eg',
      className: 'rounded bg-surface-container-lowest border border-outline-variant text-on-surface px-3 py-2 font-mono text-mono-md',
    });
    const roleSelect = el('select', {
      className: 'rounded bg-surface-container-lowest border border-outline-variant text-on-surface px-3 py-2 font-body text-body-md',
    }, [
      el('option', { value: 'محلل تهديدات (SOC Analyst)|عرض التقارير', text: 'محلل تهديدات (SOC Analyst) — عرض التقارير' }),
      el('option', { value: 'مسؤول التوعية الأمنية|إحصائيات مجمعة', text: 'مسؤول التوعية الأمنية — إحصائيات مجمعة' }),
      el('option', { value: 'مدير أمن معلومات|صلاحية كاملة', text: 'مدير أمن معلومات — صلاحية كاملة' }),
    ]);

    const formContent = el('div', { className: 'flex flex-col gap-3' }, [
      el('label', { className: 'flex flex-col gap-1' }, [
        el('span', { className: 'font-label text-label-sm text-on-surface', text: 'اسم العضو' }),
        nameInput,
      ]),
      el('label', { className: 'flex flex-col gap-1' }, [
        el('span', { className: 'font-label text-label-sm text-on-surface', text: 'البريد المؤسسي' }),
        emailInput,
      ]),
      el('label', { className: 'flex flex-col gap-1' }, [
        el('span', { className: 'font-label text-label-sm text-on-surface', text: 'الدور والصلاحية' }),
        roleSelect,
      ]),
    ]);

    openModal({
      title: 'دعوة عضو جديد للفريق',
      content: formContent,
      footerActions: [
        { label: 'إلغاء', variant: 'secondary' },
        {
          label: 'ابعت الدعوة وأضف العضو',
          variant: 'primary',
          onClick: (close) => {
            const nameErr = validateFullName(nameInput.value);
            if (nameErr) {
              showToast(nameErr, 'error');
              return;
            }
            const emailErr = validateEmail(emailInput.value);
            if (emailErr) {
              showToast(emailErr, 'error');
              return;
            }
            const [role, permission] = roleSelect.value.split('|');
            storageService.update((draft) => {
              draft.teamMembers.push({
                id: `tm-${Date.now()}`,
                name: nameInput.value.trim(),
                email: emailInput.value.trim(),
                role,
                permission,
                permissionTone: permission === 'صلاحية كاملة' ? 'primary' : 'muted',
              });
              return draft;
            });
            close();
            renderTeam();
            showToast(`تمت إضافة ${nameInput.value.trim()} للفريق بنجاح (وضع تجريبي).`, 'success');
          },
        },
      ],
    });
  });

  renderDepartments();
  renderTeam();
  registerPageCleanup(() => {});
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
