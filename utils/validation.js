/**
 * Form, password, redirect & input validation helpers with Egyptian Arabic error messages.
 * Shared on the client AND mirrored in PostgreSQL constraints / Edge Functions.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$/;

export function validateEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return 'اكتب البريد الإلكتروني الأول.';
  if (clean.length > 254) return 'البريد الإلكتروني طويل أكتر من اللازم.';
  if (!EMAIL_RE.test(clean)) return 'صيغة البريد الإلكتروني مش مظبوطة، راجعها وحاول تاني.';
  return null;
}

export function validatePassword(password, minLen = 10) {
  const clean = String(password || '');
  if (!clean) return 'اكتب كلمة المرور الأول.';
  if (clean.length < minLen) return `كلمة المرور لازم تكون ${minLen} حروف على الأقل.`;
  if (clean.length > 128) return 'كلمة المرور طويلة أكتر من اللازم (الحد الأقصى 128 حرف).';
  if (minLen >= 10) {
    const hasLetter = /[A-Za-z\u0600-\u06FF]/.test(clean);
    const hasNumber = /\d/.test(clean);
    if (!hasLetter || !hasNumber) {
      return 'اختار كلمة مرور أقوى فيها حروف وأرقام مع بعض.';
    }
  }
  return null;
}

export function validatePasswordMatch(password, confirmPassword) {
  if (!String(confirmPassword || '')) return 'أكّد كلمة المرور في الخانة التانية.';
  if (String(password || '') !== String(confirmPassword || '')) {
    return 'كلمتين المرور مش متطابقين، راجعهم وحاول تاني.';
  }
  return null;
}

export function validateFullName(name) {
  const clean = String(name || '').trim();
  if (clean.length < 2) return 'اكتب اسمك بالكامل (حرفين على الأقل).';
  if (clean.length > 120) return 'الاسم طويل أكتر من اللازم.';
  return null;
}

export function validateOrgName(name) {
  const clean = String(name || '').trim();
  if (clean.length < 2) return 'اكتب اسم المؤسسة (حرفين على الأقل).';
  if (clean.length > 120) return 'اسم المؤسسة طويل أكتر من اللازم.';
  return null;
}

export function validateOrgSlug(slug) {
  const clean = String(slug || '').trim().toLowerCase();
  if (!SLUG_RE.test(clean)) {
    return 'معرّف المؤسسة (Slug) لازم يكون حروف إنجليزية صغيرة وأرقام وشرطات بس (3 إلى 64 حرف).';
  }
  return null;
}

export function validateOtpCode(code) {
  const clean = String(code || '').trim();
  if (!/^\d{6}$/.test(clean)) return 'كود التحقق لازم يكون 6 أرقام بالظبط.';
  return null;
}

/**
 * Prevents Open Redirect vulnerabilities when handling `?next=` return URLs.
 * Only permits relative paths pointing to OWL HTML pages on the same origin.
 */
export function sanitizeNextPath(rawNext, fallback = 'pages/dashboard.html') {
  const raw = String(rawNext || '').trim();
  if (!raw || raw.startsWith('//') || raw.includes('\\') || /^[a-z]+:/i.test(raw)) {
    return fallback;
  }
  const clean = raw.replace(/^\/+/, '');
  if (!/^(?:owl-cybersecurity\/)?pages\/[a-z0-9-]+\.html(?:\?[a-z0-9_=&%-]*)?$/i.test(clean)) {
    return fallback;
  }
  return clean.replace(/^owl-cybersecurity\//i, '');
}

export function extractUrls(text) {
  const matches = String(text || '').match(/https?:\/\/[^\s"'<>]+|(?:[a-z0-9-]+\.)+(?:com|net|org|eg|xyz|top|click|site|online|info|link|vip|app|io)(?:\/[^\s"'<>]*)?/gi);
  return matches ? Array.from(new Set(matches)) : [];
}

export function parseDomain(urlInput) {
  const raw = String(urlInput || '').trim();
  if (!raw) return '';
  try {
    const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    return new URL(withProto).hostname.toLowerCase();
  } catch {
    return raw.replace(/^https?:\/\//i, '').split('/')[0].toLowerCase();
  }
}
