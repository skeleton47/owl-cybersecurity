/**
 * Production Authentication Service backed by Supabase Auth (PKCE).
 *
 * SECURITY:
 * - Zero fake logins, zero plaintext passwords, zero simulated verification.
 * - Authoritative identity & roles are read from Supabase Auth + PostgreSQL `user_roles`
 *   (NEVER from editable `user_metadata`).
 * - Generic Egyptian Arabic error messages prevent user enumeration and secret leaks.
 */

import { APP_CONFIG } from '../config/app.config.js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase-client.js';
import {
  validateEmail,
  validateFullName,
  validateOtpCode,
  validatePassword,
  validatePasswordMatch,
} from '../utils/validation.js';

let cachedIdentity = null;
let identityPromise = null;
let cachedMfaStatus = null;
let mfaStatusPromise = null;

function clearAuthCaches() {
  cachedIdentity = null;
  identityPromise = null;
  cachedMfaStatus = null;
  mfaStatusPromise = null;
}

function mapAuthErrorToArabic(err) {
  const msg = String(err?.message || '').toLowerCase();
  const status = Number(err?.status || 0);

  if (status === 429 || msg.includes('rate limit') || msg.includes('too many requests')) {
    return 'حصلت محاولات كتير في وقت قصير. استنى دقيقة وحاول تاني عشان نحمي حسابك.';
  }
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return 'بيانات الدخول مش صحيحة، راجع الإيميل وكلمة المرور.';
  }
  if (msg.includes('email not confirmed')) {
    return 'لازم تأكد بريدك الإلكتروني الأول قبل ما تدخل. افتح الرسالة اللي بعتناها لك أو اطلب كود جديد.';
  }
  if (msg.includes('user already registered') || msg.includes('already exists')) {
    return 'البريد الإلكتروني ده مسجل بالفعل. جرّب تسجل دخول أو استخدم "نسيت كلمة المرور؟".';
  }
  if (msg.includes('password should be at least') || msg.includes('weak password')) {
    return 'كلمة المرور ضعيفة، اختار كلمة مرور أطول فيها حروف وأرقام.';
  }
  if (msg.includes('same password') || msg.includes('different from the old')) {
    return 'لازم كلمة المرور الجديدة تكون مختلفة عن الحالية.';
  }
  if (msg.includes('invalid totp') || msg.includes('verification code failed') || msg.includes('invalid mfa')) {
    return 'كود المصادقة (6 أرقام) مش صحيح أو اتغير — اكتب الكود الحالي من التطبيق وحاول تاني.';
  }
  if (msg.includes('token has expired') || msg.includes('otp expired') || msg.includes('invalid token')) {
    return 'الرابط أو الكود انتهت صلاحيته أو اتستخدم قبل كده. اطلب واحد جديد وحاول تاني.';
  }
  if (msg.includes('current password') || msg.includes('reauthentication')) {
    return 'كلمة المرور الحالية مش صحيحة، راجعها وحاول تاني.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network')) {
    return 'مفيش اتصال بالخادم دلوقتي. راجع الإنترنت وحاول تاني.';
  }
  return 'حصلت مشكلة أثناء العملية، جرّب تاني بعد لحظة.';
}

export const authService = {
  isConfigured() {
    return isSupabaseConfigured();
  },

  getCachedIdentity() {
    return cachedIdentity;
  },

  async getSession() {
    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { session: null, unconfigured, error };
    const { data, error: sessErr } = await client.auth.getSession();
    if (sessErr) return { session: null, unconfigured: false, error: mapAuthErrorToArabic(sessErr) };
    return { session: data?.session || null, unconfigured: false, error: null };
  },

  /**
   * Server-verified authenticated user + PostgreSQL profile, roles, and active org memberships.
   */
  async getCurrentIdentity({ forceRefresh = false } = {}) {
    if (cachedIdentity && !forceRefresh) return cachedIdentity;
    if (identityPromise && !forceRefresh) return identityPromise;

    const currentReq = (async () => {
      const { client, unconfigured, error } = await getSupabaseClient();
      if (!client) {
        cachedIdentity = null;
        return { ok: false, unconfigured, user: null, profile: null, roles: [], memberships: [], error };
      }

      const { data: userData, error: userErr } = await client.auth.getUser();
      if (userErr || !userData?.user) {
        cachedIdentity = null;
        return { ok: false, unconfigured: false, user: null, profile: null, roles: [], memberships: [], error: null };
      }

      const user = userData.user;
      const [profileRes, rolesRes, orgRes] = await Promise.all([
        client.from('user_profiles').select('id, email, full_name, avatar_url, preferred_language, account_type, email_verified, onboarding_completed').eq('id', user.id).maybeSingle(),
        client.from('user_roles').select('role').eq('user_id', user.id),
        client.from('organization_members').select('organization_id, department, org_role, status, organizations(id, name, slug, plan)').eq('user_id', user.id).eq('status', 'active'),
      ]);

      const identity = {
        ok: true,
        unconfigured: false,
        user,
        profile: profileRes.data || null,
        roles: (rolesRes.data || []).map((r) => r.role),
        memberships: orgRes.data || [],
        emailVerified: Boolean(user.email_confirmed_at),
        error: null,
      };

      cachedIdentity = identity;
      return identity;
    })();

    identityPromise = currentReq;
    try {
      return await currentReq;
    } finally {
      if (identityPromise === currentReq) identityPromise = null;
    }
  },

  hasRole(identity, allowedRoles = []) {
    if (!identity?.ok || !Array.isArray(identity.roles)) return false;
    return allowedRoles.some((role) => identity.roles.includes(role));
  },

  async login({ email, password }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    const passErr = validatePassword(password, 1);
    if (passErr) return { ok: false, error: 'اكتب كلمة المرور الأول.' };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { data, error: signInErr } = await client.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });

    if (signInErr) {
      return {
        ok: false,
        error: mapAuthErrorToArabic(signInErr),
        needsVerification: String(signInErr.message || '').toLowerCase().includes('email not confirmed'),
      };
    }

    clearAuthCaches();
    await this.getCurrentIdentity({ forceRefresh: true });

    const mfa = await this.getMfaStatus({ forceRefresh: true });
    if (mfa.ok && mfa.mfaRequired && mfa.verifiedTotpFactors.length > 0) {
      return {
        ok: true,
        mfaRequired: true,
        factorId: mfa.verifiedTotpFactors[0].id,
        user: data.user,
        message: 'فاضل خطوة واحدة! اكتب كود الـ 6 أرقام من تطبيق المصادقة (Authenticator).',
      };
    }

    window.dispatchEvent(new CustomEvent('owl:auth-changed', { detail: { user: data.user } }));

    return {
      ok: true,
      mfaRequired: false,
      user: data.user,
      message: 'أهلاً بيك في OWL. تم تسجيل دخولك بنجاح.',
    };
  },

  async getMfaStatus({ forceRefresh = false } = {}) {
    if (cachedMfaStatus && !forceRefresh) return cachedMfaStatus;
    if (mfaStatusPromise && !forceRefresh) return mfaStatusPromise;

    const req = (async () => {
      const { client, unconfigured, error } = await getSupabaseClient();
      if (!client) return { ok: false, unconfigured, error, currentLevel: null, nextLevel: null, verifiedTotpFactors: [], mfaRequired: false };

      const [aalRes, factorsRes] = await Promise.all([
        client.auth.mfa.getAuthenticatorAssuranceLevel(),
        client.auth.mfa.listFactors(),
      ]);
      if (aalRes.error || factorsRes.error) {
        return { ok: false, error: mapAuthErrorToArabic(aalRes.error || factorsRes.error), verifiedTotpFactors: [], mfaRequired: false };
      }

      const currentLevel = aalRes.data?.currentLevel || 'aal1';
      const nextLevel = aalRes.data?.nextLevel || 'aal1';
      const totpFactors = factorsRes.data?.totp || [];
      const verifiedTotpFactors = totpFactors.filter((f) => f.status === 'verified');
      const mfaRequired = nextLevel === 'aal2' && currentLevel !== 'aal2' && verifiedTotpFactors.length > 0;

      const status = {
        ok: true,
        currentLevel,
        nextLevel,
        factors: totpFactors,
        verifiedTotpFactors,
        mfaRequired,
      };
      cachedMfaStatus = status;
      return status;
    })();

    mfaStatusPromise = req;
    try {
      return await req;
    } finally {
      if (mfaStatusPromise === req) mfaStatusPromise = null;
    }
  },

  async enrollTotp({ friendlyName = 'OWL Authenticator' } = {}) {
    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    // Clean up any stale unverified TOTP factors so retries always succeed cleanly
    const existing = await client.auth.mfa.listFactors();
    const unverified = (existing.data?.totp || []).filter((f) => f.status === 'unverified');
    for (const f of unverified) {
      await client.auth.mfa.unenroll({ factorId: f.id }).catch(() => {});
    }

    const { data, error: enrollErr } = await client.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `${friendlyName} (${new Date().toISOString().slice(0, 10)})`,
    });
    if (enrollErr || !data?.totp) {
      return { ok: false, error: mapAuthErrorToArabic(enrollErr) };
    }
    cachedMfaStatus = null;
    mfaStatusPromise = null;

    return {
      ok: true,
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
      uri: data.totp.uri,
    };
  },

  async verifyTotpCode({ factorId, code }) {
    const codeErr = validateOtpCode(code);
    if (codeErr) return { ok: false, error: codeErr };
    if (!factorId) return { ok: false, error: 'تعذر العثور على عامل المصادقة. حاول تاني.' };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { error: verifyErr } = await client.auth.mfa.challengeAndVerify({
      factorId,
      code: String(code).trim(),
    });
    if (verifyErr) {
      return { ok: false, error: mapAuthErrorToArabic(verifyErr) };
    }

    clearAuthCaches();
    await this.getCurrentIdentity({ forceRefresh: true });
    window.dispatchEvent(new CustomEvent('owl:auth-changed', { detail: { mfaVerified: true } }));

    return { ok: true, message: 'تمام! تم تأكيد كود التحقق بخطوتين (2FA) بنجاح.' };
  },

  async unenrollTotp({ factorId }) {
    if (!factorId) return { ok: false, error: 'معرف عامل المصادقة غير صالح.' };
    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { error: unErr } = await client.auth.mfa.unenroll({ factorId });
    if (unErr) return { ok: false, error: mapAuthErrorToArabic(unErr) };

    clearAuthCaches();
    await this.getCurrentIdentity({ forceRefresh: true });
    return { ok: true, message: 'تم إلغاء تفعيل التحقق بخطوتين.' };
  },

  async register({ accountType, fullName, email, password, confirmPassword, acceptTerms }) {
    const nameErr = validateFullName(fullName);
    if (nameErr) return { ok: false, error: nameErr };
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    const passErr = validatePassword(password, 10);
    if (passErr) return { ok: false, error: passErr };
    const matchErr = validatePasswordMatch(password, confirmPassword);
    if (matchErr) return { ok: false, error: matchErr };
    if (!acceptTerms) {
      return { ok: false, error: 'لازم توافق على سياسة الخصوصية وشروط الاستخدام الأول.' };
    }

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const cleanEmail = email.trim().toLowerCase();
    const isEnterprise = accountType === 'enterprise';
    const redirectTo = `${APP_CONFIG.routes.auth}?mode=verified`;

    const { data, error: signUpErr } = await client.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: redirectTo,
        data: {
          full_name: fullName.trim(),
          account_type: isEnterprise ? 'enterprise' : 'individual',
          accepted_terms: 'true',
        },
      },
    });

    if (signUpErr) {
      return { ok: false, error: mapAuthErrorToArabic(signUpErr) };
    }

    // Supabase returns an obfuscated user with empty identities when email already exists
    if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      return {
        ok: false,
        error: 'البريد الإلكتروني ده مسجل بالفعل. جرّب تسجل دخول أو استخدم "نسيت كلمة المرور؟".',
      };
    }

    cachedIdentity = null;
    const needsVerification = !data?.session;

    return {
      ok: true,
      email: cleanEmail,
      needsVerification,
      message: needsVerification
        ? 'حسابك اتعمل بنجاح. فاضل بس تأكد بريدك الإلكتروني.'
        : 'حسابك اتعمل واتفعّل بنجاح! أهلاً بيك في OWL.',
    };
  },

  async resendVerificationEmail({ email }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { error: resendErr } = await client.auth.resend({
      type: 'signup',
      email: email.trim().toLowerCase(),
      options: { emailRedirectTo: `${APP_CONFIG.routes.auth}?mode=verified` },
    });

    if (resendErr) return { ok: false, error: mapAuthErrorToArabic(resendErr) };
    return { ok: true, message: 'بعتنالك رسالة تأكيد جديدة على بريدك الإلكتروني.' };
  },

  async verifyEmailOtp({ email, code }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };
    const codeErr = validateOtpCode(code);
    if (codeErr) return { ok: false, error: codeErr };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { error: verifyErr } = await client.auth.verifyOtp({
      email: email.trim().toLowerCase(),
      token: String(code).trim(),
      type: 'signup',
    });

    if (verifyErr) return { ok: false, error: mapAuthErrorToArabic(verifyErr) };

    cachedIdentity = null;
    identityPromise = null;
    await this.getCurrentIdentity({ forceRefresh: true });
    window.dispatchEvent(new CustomEvent('owl:auth-changed', { detail: { verified: true } }));

    return { ok: true, message: 'تمام! بريدك الإلكتروني اتأكد وتقدر تدخل لوحة التحكم دلوقتي.' };
  },

  async sendPasswordReset({ email }) {
    const emailErr = validateEmail(email);
    if (emailErr) return { ok: false, error: emailErr };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const { error: resetErr } = await client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: `${APP_CONFIG.routes.auth}?mode=reset` }
    );

    if (resetErr) return { ok: false, error: mapAuthErrorToArabic(resetErr) };

    // Generic message to prevent account enumeration
    return {
      ok: true,
      message: 'بعتنالك رسالة عشان تعيد تعيين كلمة المرور (لو البريد ده مسجل عندنا).',
    };
  },

  async updatePassword({ currentPassword = '', newPassword, confirmPassword }) {
    const passErr = validatePassword(newPassword, 10);
    if (passErr) return { ok: false, error: passErr };
    const matchErr = validatePasswordMatch(newPassword, confirmPassword);
    if (matchErr) return { ok: false, error: matchErr };

    const { client, unconfigured, error } = await getSupabaseClient();
    if (!client) return { ok: false, unconfigured, error };

    const payload = { password: newPassword };
    if (currentPassword) {
      payload.currentPassword = currentPassword;
    }

    const { error: updErr } = await client.auth.updateUser(payload);
    if (updErr) return { ok: false, error: mapAuthErrorToArabic(updErr) };

    return { ok: true, message: 'تمام! تم تحديث كلمة المرور بنجاح.' };
  },

  async logout({ allSessions = false } = {}) {
    clearAuthCaches();
    const { client } = await getSupabaseClient();
    if (client) {
      const { error } = await client.auth.signOut({ scope: allSessions ? 'global' : 'local' });
      if (error) return { ok: false, error: mapAuthErrorToArabic(error) };
    }
    window.dispatchEvent(new CustomEvent('owl:auth-changed', { detail: { user: null } }));
    return {
      ok: true,
      message: allSessions
        ? 'تم تسجيل خروجك من جميع الأجهزة بنجاح.'
        : 'تم تسجيل خروجك بنجاح.',
    };
  },

  async subscribeAuthChanges(callback) {
    const { client } = await getSupabaseClient();
    if (!client) return () => {};
    const { data } = client.auth.onAuthStateChange((event, session) => {
      clearAuthCaches();
      callback(event, session);
    });
    return () => data?.subscription?.unsubscribe?.();
  },
};
