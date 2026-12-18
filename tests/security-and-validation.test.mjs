/**
 * Automated unit & security tests for OWL validation, open-redirect defense,
 * and honest unconfigured auth/data behavior (zero fake logins!).
 * Run with: node --test tests/security-and-validation.test.mjs
 */

import assert from 'node:assert/strict';
import test from 'node:test';

// Minimal browser globals for ES module imports in Node 24
globalThis.window = {
  location: { href: 'http://localhost:8080/pages/auth.html', pathname: '/pages/auth.html', search: '' },
  dispatchEvent: () => {},
  addEventListener: () => {},
};
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init) {
    this.type = type;
    this.detail = init?.detail;
  }
};

const {
  validateEmail,
  validatePassword,
  validatePasswordMatch,
  validateFullName,
  validateOrgName,
  validateOrgSlug,
  validateOtpCode,
  sanitizeNextPath,
} = await import('../utils/validation.js');

const { authService } = await import('../services/auth.service.js');
const { dataService } = await import('../services/data.service.js');

test('validateEmail rejects invalid emails and accepts valid ones', () => {
  assert.ok(validateEmail(''));
  assert.ok(validateEmail('not-an-email'));
  assert.ok(validateEmail('a@b'));
  assert.equal(validateEmail('karim@owl.eg'), null);
});

test('validatePassword enforces strong length + letter + digit', () => {
  assert.ok(validatePassword('short1'));
  assert.ok(validatePassword('alllettersonly'));
  assert.ok(validatePassword('12345678901'));
  assert.equal(validatePassword('OwlSecure#2026'), null);
});

test('validatePasswordMatch rejects mismatch', () => {
  assert.ok(validatePasswordMatch('OwlSecure#2026', ''));
  assert.ok(validatePasswordMatch('OwlSecure#2026', 'Different#123'));
  assert.equal(validatePasswordMatch('OwlSecure#2026', 'OwlSecure#2026'), null);
});

test('validateFullName, validateOrgName, validateOrgSlug, validateOtpCode', () => {
  assert.ok(validateFullName('ا'));
  assert.equal(validateFullName('كريم عادل'), null);
  assert.ok(validateOrgName('x'));
  assert.equal(validateOrgName('شركة النيل'), null);
  assert.ok(validateOrgSlug('Bad Slug!'));
  assert.ok(validateOrgSlug('ab'));
  assert.equal(validateOrgSlug('nile-fintech'), null);
  assert.ok(validateOtpCode('12345'));
  assert.ok(validateOtpCode('abcdef'));
  assert.equal(validateOtpCode('482910'), null);
});

test('sanitizeNextPath blocks open redirects and permits safe OWL pages', () => {
  assert.equal(sanitizeNextPath('https://evil.com/steal'), 'pages/dashboard.html');
  assert.equal(sanitizeNextPath('//evil.com'), 'pages/dashboard.html');
  assert.equal(sanitizeNextPath('javascript:alert(1)'), 'pages/dashboard.html');
  assert.equal(sanitizeNextPath('..\\secret.html'), 'pages/dashboard.html');
  assert.equal(sanitizeNextPath('pages/scan-history.html'), 'pages/scan-history.html');
  assert.equal(sanitizeNextPath('/owl-cybersecurity/pages/settings.html'), 'pages/settings.html');
});

test('authService validates terms acceptance and Supabase config strictly', async () => {
  assert.equal(authService.isConfigured(), true);

  const unacceptedTerms = await authService.register({
    accountType: 'individual',
    fullName: 'كريم عادل',
    email: 'test@owl.eg',
    password: 'OwlSecure#2026',
    confirmPassword: 'OwlSecure#2026',
    acceptTerms: false,
  });
  assert.equal(unacceptedTerms.ok, false);
  assert.match(unacceptedTerms.error, /سياسة الخصوصية/);
});

test('dataService refuses unauthenticated DB queries cleanly', async () => {
  const dash = await dataService.getDashboardStats();
  assert.equal(dash.ok, false);
});
