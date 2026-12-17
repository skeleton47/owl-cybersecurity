/**
 * Form & input validation helpers with Egyptian Arabic error messages.
 */

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email) {
  const clean = String(email || '').trim();
  if (!clean) return 'اكتب البريد الإلكتروني الأول.';
  if (!EMAIL_RE.test(clean)) return 'صيغة البريد الإلكتروني مش مظبوطة، راجعها وحاول تاني.';
  return null;
}

export function validatePassword(password, minLen = 6) {
  const clean = String(password || '');
  if (!clean) return 'اكتب كلمة المرور الأول.';
  if (clean.length < minLen) return `كلمة المرور لازم تكون ${minLen} حروف على الأقل.`;
  return null;
}

export function validateFullName(name) {
  const clean = String(name || '').trim();
  if (clean.length < 3) return 'اكتب اسمك بالكامل (3 حروف على الأقل).';
  return null;
}

export function validateOtpCode(code) {
  const clean = String(code || '').trim();
  if (!/^\d{6}$/.test(clean)) return 'كود التحقق لازم يكون 6 أرقام بالظبط.';
  return null;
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
