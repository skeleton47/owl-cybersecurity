# OWL (بومه) — System Architecture

## Overview
OWL preserves its lightweight, fast, plain HTML/CSS/Vanilla ES Modules frontend + Three.js 3D Owl and connects it to a production-grade **Supabase** backend (**PostgreSQL 17**, **Supabase Auth**, **Row Level Security**, **Edge Functions**, and **Resend** email delivery).

```mermaid
flowchart LR
  subgraph Client["Browser Client (RTL Egyptian Arabic + 3D Owl)"]
    UI["HTML Pages + Tailwind + ES Modules"]
    SDK["Supabase JS Client (PKCE, Publishable Key)"]
    OWL3D["Three.js WebGL 3D Owl (Client Only)"]
  end

  subgraph Supabase["Supabase Cloud (PostgreSQL 17 + Managed Services)"]
    AUTH["Supabase Auth (bcrypt/Argon2, JWT, Rotating Refresh, Rate Limits)"]
    DB["PostgreSQL 17 (12 Entities + Strict RLS + Audit Logs)"]
    PRIV["private schema (SECURITY DEFINER auth helpers)"]
    FN["Edge Functions (sessions, send-email, future analyzers)"]
  end

  subgraph Email["Transactional Email"]
    RESEND["Resend (Custom SMTP / Send Email Hook)"]
  end

  UI --> SDK
  UI --> OWL3D
  SDK -->|"HTTPS / TLS + PKCE"| AUTH
  SDK -->|"HTTPS / JWT + RLS"| DB
  DB --> PRIV
  SDK -->|"HTTPS / Bearer JWT"| FN
  AUTH -->|"SMTP / Signed Webhook"| RESEND
  FN -->|"Service Role (Server Only)"| AUTH
```

## Key Architectural Decisions

### 1. Why Supabase instead of custom password auth?
- **No custom cryptography or password database bugs**: Supabase Auth handles salted strong password hashing, expiring single-use verification/recovery tokens, rate limiting, refresh-token rotation, and optional TOTP MFA out of the box.
- **Database-enforced security**: PostgreSQL Row Level Security (RLS) isolates every row at the SQL engine layer — even if a client script is tampered with, users cannot read or alter another user's or another organization's rows.
- **Fits existing static architecture**: Works directly with OWL's existing HTML/ES-Module frontend hosted on GitHub Pages, with zero unnecessary migration to React/Next.js.

### 2. Frontend Session Model vs. BFF Cookie Option
- **Static GitHub Pages hosting** cannot set `HttpOnly` response cookies directly. Therefore, static deployments use Supabase's official **PKCE flow (`flowType: 'pkce'`)** with a **publishable key (`sb_publishable_...`)**, short-lived JWT access tokens, rotating refresh tokens, and strict `detectSessionInUrl: true`.
- **Optional Server BFF Deployment (`server/` planned in Milestone 6)**: When moving frontend hosting to a server-capable platform (Node.js/Cloudflare/Vercel), switch session storage to `HttpOnly; Secure; SameSite=Lax` cookies + CSRF token validation using `@supabase/ssr` or our Node 24 server.

### 3. Database Schema (12 Core Entities + Privacy View)
- `auth.users` (Supabase managed users & credentials)
- `public.user_profiles` (1:1 profile, language, account type, synced email & verification status)
- `public.user_settings` (1:1 alert/privacy preferences)
- `public.user_roles` (authoritative global RBAC roles — never user-writable!)
- `public.organizations` (enterprise workspaces)
- `public.organization_members` (org memberships, departments, org-level roles)
- `public.scan_history` (parent persistent record for every message/URL/audio scan, soft-delete ready)
- `public.message_analysis` (message body, channel, matched phrases, reasons, optional file metadata)
- `public.url_analysis` (raw URL, domain, SSL status, impersonated brand, risk indicators)
- `public.audio_analysis` (metadata, transcript, indicators, deepfake confidence, auto-deletion timestamp)
- `public.notifications` (user-scoped security & system notifications)
- `public.security_audit_logs` (immutable append-only event audit trail)
- `public.org_department_threat_summary` (view `WITH (security_invoker = true)` exposing aggregated department stats only)

### 4. Separation of Demo Samples vs Real Records
- `services/storage.service.js` is replaced as the primary data store by `services/data.service.js` (real PostgreSQL queries).
- Optional sample payloads (e.g., `"مثال نصب InstaPay"`) live solely in `services/demo-samples.js` to help users test the analyzer form. They are **never** seeded as fake user dashboard KPIs, fake logins, or fake scan history unless the user explicitly runs an analysis (`is_demo_sample = false`, `analysis_engine = 'heuristic_v1'`).
- Existing `localStorage` usage is limited to non-sensitive UI preferences (e.g., temporary draft chat or unsaved theme prefs) and PKCE/auth adapter when running on static hosting.
