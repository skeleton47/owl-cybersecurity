# OWL (بومه) — Current Status

Last updated: `2026-12-19`

## Overall Stage
**Milestone 2 (Real Supabase PostgreSQL 17 + Real Auth + RLS + Edge Functions) LIVE & VERIFIED!** Moving next to **Milestone 3 (Custom SMTP via Resend for external real email delivery & Auth Redirect URLs)**.

## Completed & Verified Live
- [x] Full UI/UX platform in authentic Egyptian Arabic (`عامية مصرية`) with complete RTL layout across 10 pages + 3D Robotic Owl (`assets/models/owl-robot.glb`) + smooth PJAX soft navigation.
- [x] Dedicated free (`$0/month`) Supabase project **`owl-cybersecurity`** (`psvgodgdpijktwygspnr`) provisioned in `skeleton47's Org` (`eu-central-1`, PostgreSQL `17.12.0`). Unrelated project `icpchue_live` untouched.
- [x] 5 PostgreSQL migrations applied cleanly & synced locally in `supabase/migrations/`:
  - `20261219000001_init_owl_schema.sql` (all 12 core entities + `org_department_metrics` + privacy-safe `org_department_threat_summary` view + `private` schema helpers + triggers + audit logs)
  - `20261219000002_harden_indexes_and_profile_policy.sql` (covering FK indexes + consolidated `profiles_select_authorized` policy)
  - `20261219000003_strict_profile_column_grants.sql` (column-level `UPDATE` allowlist blocking `email`/`email_verified`/`account_type` mutation)
  - `20261219000004_strict_least_privilege_grants.sql` (revoked default Supabase write/truncate grants on `user_roles`, `security_audit_logs`, `org_department_metrics`, `notifications`)
  - `20261219000005_fix_soft_delete_select_policy.sql` (fixed RLS soft-delete `UPDATE ... SET deleted_at = now()` visibility check)
  - `20261219000006_fix_org_cascade_audit_trigger.sql` (fixed `ON DELETE CASCADE` audit FK on org deletion)
- [x] Supabase Security Advisor: **`0` issues (`lints: []`)**. Performance Advisor: **`0` warnings** (only `unused_index` INFO on brand-new 0-row DB).
- [x] Edge Function **`sessions`** deployed (`ACTIVE`, `verify_jwt: true`, `version: 1`) for listing/revoking caller's own active sessions.
- [x] Live DB/HTTP/Browser Verification Passed:
  - Anon HTTP `401` blocked on `scan_history`, `user_profiles`, `security_audit_logs`, `organizations`, `user_roles`.
  - Unauthenticated Edge Function `/functions/v1/sessions` blocked (`401`).
  - Invalid login blocked (`400`) and displays Egyptian Arabic error in live Chrome (`بيانات الدخول مش صحيحة، راجع الإيميل وكلمة المرور.`).
  - Protected route guard redirects logged-out visitor from `dashboard.html` -> `auth.html?next=pages%2Fdashboard.html&reason=auth_required`.
  - Full PostgreSQL RLS/RBAC/org-isolation test suite PASSED (`ALL_LIVE_RLS_RBAC_ORG_ISOLATION_TESTS_PASSED`) with `0` leftover synthetic rows.
- [x] Frontend wired with **modern publishable key** (`sb_publishable_...`) and local vendored `@supabase/supabase-js v2.120.1` (`assets/vendor/supabase/supabase.js`).

## Pending Next Steps (1-by-1 with User)
- [ ] **NEXT REQUIREMENT**: Set Auth `Site URL` + `Redirect URLs` in Supabase Dashboard and connect **Resend** (free tier: 3,000 emails/month) custom SMTP so verification & password-reset emails deliver to any external user email (currently Supabase built-in SMTP only sends to org-team addresses).
- [ ] Complete live external-email signup -> verification link -> login -> reset password -> change password roundtrip once Resend/Redirect URLs are set.
- [ ] Milestone 4: Real server-side URL/Message/Voice analyzers (Safe Browsing/VirusTotal, ASR, Gemini assistant).
- [ ] Milestone 6: Optional TOTP MFA + HttpOnly cookie BFF deployment option.
