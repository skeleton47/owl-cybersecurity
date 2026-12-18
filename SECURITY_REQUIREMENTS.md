# OWL (بومه) — Security Requirements & Checklist

Aligned with **OWASP Top 10 / ASVS** and **Supabase Product Security Guidance**.

## 1. Authentication & Session Security
- [x] Real provider-backed auth (Supabase Auth); **zero** fake logins or simulated password checks.
- [x] **No** plaintext passwords ever stored or logged.
- [x] Registration enforces full name, valid email, password policy (min 10 chars, upper/lower/digit or strong passphrase guidance), password confirmation, privacy/terms acceptance timestamps, and real email verification before workspace access.
- [x] **Never** use `user_metadata` / `raw_user_meta_data` for authorization decisions — roles live exclusively in `public.user_roles` and `public.organization_members` (non-user-writable) and are evaluated inside `private` schema helpers.
- [x] Support PKCE flow (`flowType: 'pkce'`), automatic token refresh, single-use expiring recovery tokens, current-password confirmation on password change, local sign-out, and global sign-out (`scope: 'global'`).
- [x] Built-in rate limiting on auth endpoints (Supabase Auth) + strict redirect URL allowlist.
- [ ] Optional TOTP MFA enrollment (Milestone 6).
- [ ] Custom `HttpOnly; Secure; SameSite=Lax` cookie BFF when deploying beyond static GitHub Pages (Milestone 6).

## 2. Database & Access Control (RLS + RBAC)
- [x] RLS enabled on **100%** of tables in `public`.
- [x] Default-deny posture: no table grants broad `anon` read/write to private data.
- [x] `SECURITY DEFINER` authorization helpers isolated inside non-exposed `private` schema (`SET search_path = ''`, `REVOKE ALL ON SCHEMA private FROM public, anon, authenticated`).
- [x] All `UPDATE` policies paired with `SELECT` policies (avoiding silent 0-row bugs).
- [x] All views created `WITH (security_invoker = true)`.
- [x] Individual user isolation: `user_id = (select auth.uid())`.
- [x] Organization isolation: `organization_id` inserts and reads verified through `private.is_org_member` / `private.is_org_admin`.
- [x] Privilege escalation prevention: users cannot insert/update/delete `public.user_roles`, cannot self-promote inside `public.organization_members`, cannot spoof `email`/`email_verified` in `public.user_profiles`, and cannot modify/delete `public.security_audit_logs`.
- [x] Roles supported: `individual`, `org_member`, `org_admin`, `platform_admin` (zero default admin passwords or hardcoded admin accounts).
- [x] Soft delete (`deleted_at`) supported on `scan_history` + safe explicit account/history wipe procedure audited in `security_audit_logs`.

## 3. API Keys, Secrets & Frontend Hardening
- [x] Only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`) appear in frontend config.
- [x] `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `SEND_EMAIL_HOOK_SECRET`, SMTP passwords, and future AI keys live strictly in `.env` (gitignored) or Supabase Edge Function secrets.
- [x] XSS prevention: user-supplied data rendered with `textContent` / `el()` safe DOM creation (`utils/dom.js`) — never raw unescaped `innerHTML` with untrusted content.
- [x] Open-redirect prevention: `next` / redirect URLs validated against same-origin relative `/pages/` paths before redirecting.
- [x] File upload validation (client + future server): strict MIME/extension allowlist and size caps (10 MB images/txt, 25 MB audio).
- [x] Zero sensitive info in logs: no passwords, access tokens, refresh tokens, OTP codes, or API keys written to `console.log` or `security_audit_logs.metadata`.
- [x] Strict security headers (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`) documented for Edge Functions & hosting/BFF deployment.

## 4. Email Security & Anti-Abuse
- [ ] Custom SMTP / Resend Send Email Auth Hook using a verified domain with **SPF, DKIM, and DMARC**.
- [ ] Separate Auth email domain/sender (`no-reply@auth.<domain>`) from marketing emails.
- [ ] Enable CAPTCHA (Cloudflare Turnstile / hCaptcha) in Supabase Auth before wide public launch to stop bot signup/email-bombing abuse.

## 5. Backups & Disaster Recovery
- Supabase managed daily backups enabled (Pro plan offers 7-day daily backups & optional Point-in-Time Recovery); for Free tier, schedule weekly encrypted `pg_dump` exports via secure CI runner (`GITHUB_SECRET` -> encrypted artifact/bucket) to maintain independent offsite backups.
