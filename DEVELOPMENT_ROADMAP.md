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
- [ ] Optional external threat-intelligence feeds (Google Safe Browsing / VirusTotal) wired via server-side Edge Function secrets.
- [x] Edge Function `analyze-voice` v1 deployed (`ACTIVE`, `verify_jwt: true`, `gemini-4-hydrogen`, `store: false`): 12 MB limit, MIME allowlist + magic-byte validation, Egyptian Arabic ASR transcription, structured fraud-intent analysis, honest deepfake confidence caveats, in-memory processing with `auto_deleted_at` timestamp, fail-closed `503` until `GEMINI_API_KEY` secret is configured.
- [ ] Add `GEMINI_API_KEY` in Supabase Edge Function Secrets and run live authenticated audio upload E2E test.

## Milestone 5 — Real AI Assistant & Threat Intelligence
- Edge Function `owl-assistant`: authenticated chat endpoint backed by Gemini API using the user's real DB scan context (respecting privacy & RLS) while keeping the 3D Owl speech bubble UI.
- Real aggregated threat intelligence campaigns table fed from anonymized opted-in high-risk detections.

## Milestone 6 — Enterprise Hardening, MFA & HttpOnly Cookie BFF
- Optional TOTP Multi-Factor Authentication (Supabase Auth MFA).
- Optional thin Node.js/Edge BFF server for `HttpOnly; Secure; SameSite=Lax` cookie-based sessions + CSRF double-submit tokens + centralized rate limiting when deploying beyond static GitHub Pages.
- Automated backups / PITR policy review, dependency audit (`npm audit`), CSP tightening (local Tailwind build instead of Play CDN), monitoring/alerting.
