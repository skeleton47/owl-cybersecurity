# OWL (بومه) — Development Roadmap

## Milestone 1 — Foundation, Audit & Security Design *(Done)*
- Full codebase audit (HTML, CSS, Vanilla ES Modules, Three.js 3D Owl, fake demo services).
- Managed platform selection: Supabase (PostgreSQL 17 + Supabase Auth + RLS + Edge Functions + Resend SMTP).
- Living architecture, security, and status docs.
- `.env.example` & secret-hygiene `.gitignore`.

## Milestone 2 — PostgreSQL Database & Real Authentication *(Done — Pending External Email SMTP)*
- [x] Provision dedicated `$0/month` Supabase project (`owl-cybersecurity`) in `eu-central-1`.
- [x] Run migrations (`20261219000001`–`20261219000006`) covering all 12 core entities, strict column grants, and RLS.
- [x] Replace fake `localStorage` auth with real Supabase Auth (PKCE, registration, verification, login, forgot/reset password, change password, logout, global logout).
- [x] Enforce protected-route guards and RBAC (`individual`, `org_member`, `org_admin`, `platform_admin`).
- [x] Connect `dashboard`, `message-intelligence`, `voice-intelligence`, `scan-history`, `settings`, `enterprise`, and `owl-assistant` to real PostgreSQL queries per authenticated user.
- [x] Deploy `sessions` Edge Function (`ACTIVE`, `verify_jwt: true`).
- [x] Run Supabase Security & Performance Advisors (`0` security lints, `0` warnings) + live RLS/RBAC/org-isolation/cascade-delete test suite.
- [ ] External email verification & recovery roundtrip test after configuring Resend SMTP + Redirect URLs.

## Milestone 3 — Real Transactional Email Service (Resend)
- Configure Resend SMTP / `send-email` Edge Function Auth Hook with verified sending domain (`SPF`, `DKIM`, `DMARC`).
- Upload branded Egyptian Arabic HTML templates (Signup Confirmation, Password Recovery, Security Notifications, Org Invite).
- Verify real email delivery to external addresses and password-reset roundtrip.

## Milestone 4 — Server-Side Cybersecurity Engines (Making Analysis Real) *(In Progress)*
- [x] Edge Function `analyze-content`: SSRF-safe Cloudflare DoH DNS A/MX check, IDN/Punycode homograph detection, Levenshtein typosquatting against Egyptian brand domains, Egyptian Arabic fraud scoring, and RLS-enforced persistence.
- [x] Edge Function `analyze-content` v4 upgraded with **Google Safe Browsing v4** (`GOOGLE_SAFE_BROWSING_API_KEY`) and **VirusTotal v3** domain reputation (`VIRUSTOTAL_API_KEY`) in parallel with Cloudflare DoH DNS; persists `reputation_meta` and transparently reports `not_configured` until optional keys are added.
- [x] Edge Function `analyze-voice` v5 upgraded & **verified live E2E** (`ACTIVE`, `verify_jwt: true`, `gemini-3.5-flash-lite`, `thinking_level: 'minimal'`, `store: false`): **~13x–18x speedup** (`58.9s` → `3.2–4.6s` on Egyptian Arabic WAVs), 12 MB limit, MIME allowlist + magic-byte validation, verbatim Arabic ASR transcription (`scam_instapay_ar.wav` = `95 high`, `safe_delivery_ar.wav` = `10 safe`), honest deepfake caveat, PostgreSQL persistence + `auto_deleted_at`.

## Milestone 5 — Real AI Assistant & Threat Intelligence *(Done)*
- [x] Edge Function `owl-assistant` v1 deployed & **verified live E2E** (`ACTIVE`, `verify_jwt: true`, `gemini-3.5-flash-lite`, `thinking_level: 'minimal'`, `store: false`): authenticated Egyptian Arabic chat (`1.1–1.8s` latency), RLS-enforced latest-5 scan context from PostgreSQL, prompt-injection defense, allowlisted `suggested_route` links, XSS-safe rendering, transparent signed-out guest mode on `index.html`.
- [x] Privacy-safe real aggregated Threat Intelligence feeds (Migrations `008`–`009`): `threat_intelligence_events` (zero PII, hour-truncated timestamps, read-only `authenticated` RLS) + automatic trigger from non-demo `warn`/`high` scans + `SECURITY INVOKER` `get_threat_intelligence_summary` RPC + live UI with optional Demo preview toggle.

## Milestone 6 — Enterprise Hardening, MFA & HttpOnly Cookie BFF *(In Progress)*
- [x] Real TOTP Multi-Factor Authentication (`2FA / AAL2`) in Settings & Auth Login + `auth-guard` enforcement (verified live with RFC 6238 TOTP code: enroll `200`, bad code `422`, verify `aal2`, unenroll `200`).
- Optional thin Node.js/Edge BFF server for `HttpOnly; Secure; SameSite=Lax` cookie-based sessions + CSRF double-submit tokens + centralized rate limiting when deploying beyond static GitHub Pages.
- Automated backups / PITR policy review, dependency audit (`npm audit`), CSP tightening (local Tailwind build instead of Play CDN), monitoring/alerting.
