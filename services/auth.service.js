/**
 * Interactive Demo Authentication Service.
 */

import { storageService } from './storage.service.js';
import { validateEmail, validateFullName, validateOtpCode, validatePassword } from '../utils/validation.js';

export const authService = {
  login({ email, password, remember }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    const passErr = validatePassword(password, 4);
    if (passErr) return { ok: false, error: passErr };

    const cleanEmail = email.trim();
    const state = storageService.getState();
    const existingName = state.user?.email === cleanEmail ? state.user.name : cleanEmail.split('@')[0];

    storageService.update((draft) => {
      draft.user = {
        ...draft.user,
        loggedIn: true,
        email: cleanEmail,
        name: existingName || 'مستخدم بومه',
        remember: Boolean(remember),
      };
      return draft;
    });

    return {
      ok: true,
      message: 'أهلاً بيك تاني! تم تسجيل دخولك في الوضع التجريبي بنجاح.',
    };
  },

  register({ accountType, fullName, email, password }) {
    const nameErr = validateFullName(fullName);
    if (nameErr) return { ok: false, error: nameErr };
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    const passErr = validatePassword(password, 8);
    if (passErr) return { ok: false, error: passErr };

    const isEnterprise = accountType === 'enterprise';
    storageService.update((draft) => {
      draft.user = {
        loggedIn: true,
        name: fullName.trim(),
        email: email.trim(),
        accountType: isEnterprise ? 'enterprise' : 'individual',
        roleLabel: isEnterprise ? 'حساب مؤسسي' : 'حساب فردي',
        language: 'ar-EG',
        verified: false,
      };
      return draft;
    });

    return {
      ok: true,
      email: email.trim(),
      message: `تم إنشاء ${isEnterprise ? 'حساب المؤسسة' : 'حسابك الشخصي'} بنجاح! بعتنالك كود تأكيد على ${email.trim()} (تجريبي).`,
    };
  },

  sendRecoveryCode({ email }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    return {
      ok: true,
      message: `بعتنالك رابط وكود الاستعادة على ${email.trim()} (محاكاة عرض تجريبي).`,
    };
  },

  verifyEmail({ code }) {
    const codeErr = validateOtpCode(code);
    if (codeErr) return { ok: false, error: codeErr };
    storageService.update((draft) => {
      draft.user.verified = true;
      draft.user.loggedIn = true;
      return draft;
    });
    return {
      ok: true,
      message: 'تمام! تم تأكيد بريدك الإلكتروني وتفعيل الحساب بنجاح.',
    };
  },

  logout() {
    storageService.update((draft) => {
      draft.user.loggedIn = false;
      return draft;
    });
  },
};
