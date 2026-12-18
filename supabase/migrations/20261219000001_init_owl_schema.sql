-- =============================================================================
-- OWL (بومه) Cybersecurity Platform — Initial Production Schema (PostgreSQL 17)
-- Covers all 12 core entities + privacy-safe org department metrics + RLS + RBAC
-- + non-exposed private schema for SECURITY DEFINER helpers + immutable audit log.
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 0. Non-exposed private schema for privileged helper functions & triggers
-- -----------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- -----------------------------------------------------------------------------
-- 1. User Profiles (1:1 with auth.users — no passwords stored here!)
-- -----------------------------------------------------------------------------
create table public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null check (char_length(trim(full_name)) >= 2 and char_length(full_name) <= 120),
  avatar_url text check (avatar_url is null or char_length(avatar_url) <= 500),
  preferred_language text not null default 'ar-EG' check (preferred_language in ('ar-EG', 'en')),
  account_type text not null default 'individual' check (account_type in ('individual', 'enterprise')),
  email_verified boolean not null default false,
  privacy_accepted_at timestamptz,
  terms_accepted_at timestamptz,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_user_profiles_email on public.user_profiles (lower(email));

-- -----------------------------------------------------------------------------
-- 2. User Settings (1:1 with auth.users)
-- -----------------------------------------------------------------------------
create table public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  high_risk_alerts boolean not null default true,
  auto_delete_audio boolean not null default true,
  weekly_digest boolean not null default true,
  suspicious_login_alerts boolean not null default true,
  theme_density text not null default 'comfortable' check (theme_density in ('comfortable', 'compact')),
  updated_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- 3. Authoritative User Roles (global RBAC — NEVER client-writable!)
-- -----------------------------------------------------------------------------
create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('individual', 'org_member', 'org_admin', 'platform_admin')),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

create index idx_user_roles_user_id on public.user_roles (user_id);

-- -----------------------------------------------------------------------------
-- 4. Organizations
-- -----------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) >= 2 and char_length(name) <= 120),
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,62}[a-z0-9]$'),
  owner_id uuid not null references auth.users(id) on delete restrict,
  plan text not null default 'free' check (plan in ('free', 'team', 'enterprise')),
  privacy_mode text not null default 'aggregated_only' check (privacy_mode in ('aggregated_only', 'dual_control')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_organizations_owner_id on public.organizations (owner_id);

-- -----------------------------------------------------------------------------
-- 5. Organization Members
-- -----------------------------------------------------------------------------
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  department text not null default 'عام' check (char_length(trim(department)) >= 1 and char_length(department) <= 80),
  org_role text not null default 'org_member' check (org_role in ('org_admin', 'org_analyst', 'org_member')),
  status text not null default 'active' check (status in ('invited', 'active', 'suspended')),
  invited_by uuid references auth.users(id) on delete set null,
  joined_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (organization_id, user_id)
);

create index idx_org_members_org_id on public.organization_members (organization_id);
create index idx_org_members_user_id on public.organization_members (user_id);

-- -----------------------------------------------------------------------------
-- 6. Scan History (unified parent record with soft-delete support)
-- -----------------------------------------------------------------------------
create table public.scan_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  scan_type text not null check (scan_type in ('message', 'url', 'audio')),
  source text not null default 'web' check (source in ('web', 'assistant', 'api')),
  type_label text not null check (char_length(type_label) <= 60),
  target_summary text not null check (char_length(target_summary) <= 240),
  snippet text check (snippet is null or char_length(snippet) <= 2000),
  risk_level text not null check (risk_level in ('safe', 'warn', 'high')),
  risk_score smallint not null check (risk_score >= 0 and risk_score <= 100),
  headline text not null check (char_length(headline) <= 400),
  advice text check (advice is null or char_length(advice) <= 800),
  analysis_engine text not null default 'heuristic_v1' check (char_length(analysis_engine) <= 40),
  is_demo_sample boolean not null default false,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index idx_scan_history_user_recent on public.scan_history (user_id, created_at desc) where deleted_at is null;
create index idx_scan_history_org_id on public.scan_history (organization_id) where organization_id is not null;
create index idx_scan_history_risk_level on public.scan_history (user_id, risk_level) where deleted_at is null;

-- -----------------------------------------------------------------------------
-- 7. Message Analysis (child of scan_history)
-- -----------------------------------------------------------------------------
create table public.message_analysis (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null unique references public.scan_history(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'other' check (channel in ('sms', 'whatsapp', 'email', 'other')),
  message_text text not null check (char_length(message_text) <= 10000),
  matched_phrases jsonb not null default '[]'::jsonb,
  reasons jsonb not null default '[]'::jsonb,
  attachment_name text check (attachment_name is null or char_length(attachment_name) <= 255),
  attachment_mime text check (attachment_mime is null or char_length(attachment_mime) <= 100),
  attachment_size_bytes integer check (attachment_size_bytes is null or (attachment_size_bytes >= 0 and attachment_size_bytes <= 10485760)),
  created_at timestamptz not null default now()
);

create index idx_message_analysis_user_id on public.message_analysis (user_id);

-- -----------------------------------------------------------------------------
-- 8. URL Analysis (child of scan_history)
-- -----------------------------------------------------------------------------
create table public.url_analysis (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scan_history(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  raw_url text not null check (char_length(raw_url) <= 2048),
  normalized_domain text not null check (char_length(normalized_domain) <= 255),
  scheme text check (scheme is null or scheme in ('http', 'https', 'other')),
  ssl_status text check (ssl_status is null or char_length(ssl_status) <= 200),
  impersonated_brand text check (impersonated_brand is null or char_length(impersonated_brand) <= 100),
  similarity_label text check (similarity_label is null or char_length(similarity_label) <= 120),
  is_shortener boolean not null default false,
  is_ip_literal boolean not null default false,
  suspicious_tld boolean not null default false,
  reputation_meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index idx_url_analysis_scan_id on public.url_analysis (scan_id);
create index idx_url_analysis_user_id on public.url_analysis (user_id);
create index idx_url_analysis_domain on public.url_analysis (normalized_domain);

-- -----------------------------------------------------------------------------
-- 9. Audio Analysis (child of scan_history)
-- -----------------------------------------------------------------------------
create table public.audio_analysis (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null unique references public.scan_history(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  filename text not null check (char_length(filename) <= 255),
  mime_type text check (mime_type is null or char_length(mime_type) <= 100),
  file_size_bytes integer check (file_size_bytes is null or (file_size_bytes >= 0 and file_size_bytes <= 26214400)),
  duration_seconds numeric(8,2) check (duration_seconds is null or duration_seconds >= 0),
  transcript text check (transcript is null or char_length(transcript) <= 20000),
  indicators jsonb not null default '[]'::jsonb,
  deepfake_score smallint check (deepfake_score is null or (deepfake_score >= 0 and deepfake_score <= 100)),
  deepfake_confidence text check (deepfake_confidence is null or char_length(deepfake_confidence) <= 100),
  deepfake_note text check (deepfake_note is null or char_length(deepfake_note) <= 1000),
  auto_deleted_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_audio_analysis_user_id on public.audio_analysis (user_id);

-- -----------------------------------------------------------------------------
-- 10. Notifications (user-scoped)
-- -----------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  organization_id uuid references public.organizations(id) on delete set null,
  title text not null check (char_length(title) <= 160),
  body text not null check (char_length(body) <= 1000),
  severity text not null default 'info' check (severity in ('info', 'safe', 'warn', 'high')),
  category text not null default 'security' check (category in ('security', 'auth', 'scan', 'system', 'org')),
  action_url text check (action_url is null or char_length(action_url) <= 300),
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index idx_notifications_user_unread on public.notifications (user_id, created_at desc) where read_at is null;
create index idx_notifications_org_id on public.notifications (organization_id) where organization_id is not null;

-- -----------------------------------------------------------------------------
-- 11. Security Audit Logs (immutable append-only)
-- -----------------------------------------------------------------------------
create table public.security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  organization_id uuid references public.organizations(id) on delete set null,
  event_type text not null check (char_length(event_type) <= 80),
  resource_type text check (resource_type is null or char_length(resource_type) <= 60),
  resource_id text check (resource_id is null or char_length(resource_id) <= 120),
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  user_agent text check (user_agent is null or char_length(user_agent) <= 512),
  created_at timestamptz not null default now()
);

create index idx_audit_logs_actor_time on public.security_audit_logs (actor_user_id, created_at desc);
create index idx_audit_logs_org_time on public.security_audit_logs (organization_id, created_at desc) where organization_id is not null;
create index idx_audit_logs_event_type on public.security_audit_logs (event_type, created_at desc);

-- -----------------------------------------------------------------------------
-- 12. Anonymized Organization Department Metrics (privacy-safe aggregates)
-- -----------------------------------------------------------------------------
create table public.org_department_metrics (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  department text not null,
  metric_date date not null,
  scan_type text not null check (scan_type in ('message', 'url', 'audio')),
  risk_level text not null check (risk_level in ('safe', 'warn', 'high')),
  scan_count integer not null default 0 check (scan_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, department, metric_date, scan_type, risk_level)
);

create index idx_org_dept_metrics_org_date on public.org_department_metrics (organization_id, metric_date desc);

-- =============================================================================
-- PRIVATE SECURITY DEFINER HELPERS (NEVER exposed in public schema)
-- =============================================================================

create or replace function private.has_role(p_user_id uuid, p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = p_user_id
      and ur.role = p_role
  );
$$;

create or replace function private.is_platform_admin(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role(p_user_id, 'platform_admin');
$$;

create or replace function private.is_org_member(p_org_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_org_id
      and om.user_id = p_user_id
      and om.status = 'active'
  );
$$;

create or replace function private.is_org_admin(p_org_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members om
    where om.organization_id = p_org_id
      and om.user_id = p_user_id
      and om.org_role = 'org_admin'
      and om.status = 'active'
  );
$$;

revoke all on function private.has_role(uuid, text) from public, anon;
revoke all on function private.is_platform_admin(uuid) from public, anon;
revoke all on function private.is_org_member(uuid, uuid) from public, anon;
revoke all on function private.is_org_admin(uuid, uuid) from public, anon;
grant execute on function private.has_role(uuid, text) to authenticated;
grant execute on function private.is_platform_admin(uuid) to authenticated;
grant execute on function private.is_org_member(uuid, uuid) to authenticated;
grant execute on function private.is_org_admin(uuid, uuid) to authenticated;

-- Safe internal audit writer (not executable by client roles)
create or replace function private.write_audit_log(
  p_actor_user_id uuid,
  p_organization_id uuid,
  p_event_type text,
  p_resource_type text,
  p_resource_id text,
  p_metadata jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.security_audit_logs (
    actor_user_id, organization_id, event_type, resource_type, resource_id, metadata
  ) values (
    p_actor_user_id, p_organization_id, p_event_type, p_resource_type, p_resource_id, coalesce(p_metadata, '{}'::jsonb)
  );
end;
$$;

revoke all on function private.write_audit_log(uuid, uuid, text, text, text, jsonb) from public, anon, authenticated;

-- Generic updated_at stamper
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger trg_user_profiles_updated_at before update on public.user_profiles for each row execute function private.set_updated_at();
create trigger trg_user_settings_updated_at before update on public.user_settings for each row execute function private.set_updated_at();
create trigger trg_organizations_updated_at before update on public.organizations for each row execute function private.set_updated_at();
create trigger trg_scan_history_updated_at before update on public.scan_history for each row execute function private.set_updated_at();

-- Prevent client mutation of authoritative identity columns in user_profiles
create or replace function private.protect_user_profile_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('role', true) = 'authenticated' then
    new.id := old.id;
    new.email := old.email;
    new.email_verified := old.email_verified;
    new.account_type := old.account_type;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create trigger trg_protect_user_profile before update on public.user_profiles
  for each row execute function private.protect_user_profile_fields();

-- Prevent invited org admins from reassigning organization owner_id
create or replace function private.protect_org_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('role', true) = 'authenticated' and new.owner_id is distinct from old.owner_id then
    if not private.is_platform_admin((select auth.uid())) then
      new.owner_id := old.owner_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger trg_protect_org_owner before update on public.organizations
  for each row execute function private.protect_org_owner();

-- Provision profile, settings, welcome notification, and default role on signup
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_full_name text;
  v_account_type text;
  v_accepted_at timestamptz;
begin
  v_full_name := coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1), 'مستخدم بومه');
  v_full_name := left(v_full_name, 120);

  -- Only allow individual/enterprise account preference from signup; NEVER grant admin roles from user_metadata!
  v_account_type := case
    when new.raw_user_meta_data ->> 'account_type' = 'enterprise' then 'enterprise'
    else 'individual'
  end;

  if (new.raw_user_meta_data ->> 'accepted_terms') = 'true' then
    v_accepted_at := now();
  end if;

  insert into public.user_profiles (
    id, email, full_name, account_type, email_verified, privacy_accepted_at, terms_accepted_at
  ) values (
    new.id, new.email, v_full_name, v_account_type, (new.email_confirmed_at is not null), v_accepted_at, v_accepted_at
  )
  on conflict (id) do nothing;

  insert into public.user_settings (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.user_roles (user_id, role)
  values (new.id, 'individual')
  on conflict (user_id, role) do nothing;

  insert into public.notifications (user_id, title, body, severity, category)
  values (
    new.id,
    'أهلاً بيك في بومه (OWL)',
    'حسابك اتجهز بنجاح. ابدأ بفحص أي رسالة، رابط، أو تسجيل صوتي مشبوه من لوحة التحكم.',
    'info',
    'auth'
  );

  perform private.write_audit_log(
    new.id,
    null,
    'auth.registered',
    'user',
    new.id::text,
    jsonb_build_object('account_type', v_account_type)
  );

  return new;
end;
$$;

-- Keep email and email_verified synced authoritatively from auth.users
create or replace function private.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.user_profiles
     set email = new.email,
         email_verified = (new.email_confirmed_at is not null),
         updated_at = now()
   where id = new.id;

  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    perform private.write_audit_log(
      new.id, null, 'auth.email_verified', 'user', new.id::text, '{}'::jsonb
    );
  end if;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;
revoke all on function private.handle_auth_user_updated() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_updated
  after update of email, email_confirmed_at on auth.users
  for each row execute function private.handle_auth_user_updated();

-- Auto-enroll creator as org_admin on organization creation
create or replace function private.handle_new_organization()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_members (organization_id, user_id, department, org_role, status, invited_by)
  values (new.id, new.owner_id, 'إدارة أمن المعلومات', 'org_admin', 'active', new.owner_id)
  on conflict (organization_id, user_id) do nothing;

  insert into public.user_roles (user_id, role, granted_by)
  values (new.owner_id, 'org_admin', new.owner_id)
  on conflict (user_id, role) do nothing;

  perform private.write_audit_log(
    new.owner_id,
    new.id,
    'org.created',
    'organization',
    new.id::text,
    jsonb_build_object('slug', new.slug)
  );
  return new;
end;
$$;

revoke all on function private.handle_new_organization() from public, anon, authenticated;

create trigger on_organization_created
  after insert on public.organizations
  for each row execute function private.handle_new_organization();

-- Privacy-safe org metric aggregation + audit triggers on scan_history
create or replace function private.handle_scan_audit_and_metrics()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_dept text;
begin
  if tg_op = 'INSERT' then
    perform private.write_audit_log(
      new.user_id,
      new.organization_id,
      'scan.created',
      'scan',
      new.id::text,
      jsonb_build_object('scan_type', new.scan_type, 'risk_level', new.risk_level, 'risk_score', new.risk_score)
    );

    if new.organization_id is not null and not new.is_demo_sample then
      select om.department into v_dept
      from public.organization_members om
      where om.organization_id = new.organization_id
        and om.user_id = new.user_id
        and om.status = 'active'
      limit 1;

      if v_dept is not null then
        insert into public.org_department_metrics (
          organization_id, department, metric_date, scan_type, risk_level, scan_count
        ) values (
          new.organization_id, v_dept, (new.created_at at time zone 'utc')::date, new.scan_type, new.risk_level, 1
        )
        on conflict (organization_id, department, metric_date, scan_type, risk_level)
        do update set scan_count = public.org_department_metrics.scan_count + 1, updated_at = now();
      end if;
    end if;

    if new.risk_level = 'high' then
      insert into public.notifications (user_id, organization_id, title, body, severity, category, action_url)
      select
        new.user_id,
        new.organization_id,
        'تنبيه خطورة عالية: ' || left(new.target_summary, 80),
        left(new.headline, 300),
        'high',
        'scan',
        'pages/scan-history.html'
      from public.user_settings us
      where us.user_id = new.user_id and us.high_risk_alerts = true;
    end if;
  elsif tg_op = 'UPDATE' and old.deleted_at is null and new.deleted_at is not null then
    perform private.write_audit_log(
      new.user_id,
      new.organization_id,
      'scan.deleted',
      'scan',
      new.id::text,
      jsonb_build_object('scan_type', new.scan_type)
    );
  end if;
  return new;
end;
$$;

revoke all on function private.handle_scan_audit_and_metrics() from public, anon, authenticated;

create trigger on_scan_history_audit_metrics
  after insert or update of deleted_at on public.scan_history
  for each row execute function private.handle_scan_audit_and_metrics();

create or replace function private.handle_settings_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.write_audit_log(
    new.user_id,
    null,
    'settings.updated',
    'user_settings',
    new.user_id::text,
    jsonb_build_object(
      'high_risk_alerts', new.high_risk_alerts,
      'auto_delete_audio', new.auto_delete_audio,
      'weekly_digest', new.weekly_digest,
      'suspicious_login_alerts', new.suspicious_login_alerts
    )
  );
  return new;
end;
$$;

revoke all on function private.handle_settings_audit() from public, anon, authenticated;

create trigger on_user_settings_updated_audit
  after update on public.user_settings
  for each row execute function private.handle_settings_audit();

create or replace function private.handle_org_member_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.write_audit_log(
      coalesce(auth.uid(), new.invited_by),
      new.organization_id,
      'org.member_added',
      'organization_member',
      new.id::text,
      jsonb_build_object('org_role', new.org_role, 'department', new.department, 'status', new.status)
    );
  elsif tg_op = 'UPDATE' then
    perform private.write_audit_log(
      auth.uid(),
      new.organization_id,
      'org.member_updated',
      'organization_member',
      new.id::text,
      jsonb_build_object('org_role', new.org_role, 'status', new.status)
    );
  elsif tg_op = 'DELETE' then
    perform private.write_audit_log(
      auth.uid(),
      old.organization_id,
      'org.member_removed',
      'organization_member',
      old.id::text,
      jsonb_build_object('org_role', old.org_role)
    );
  end if;
  return coalesce(new, old);
end;
$$;

revoke all on function private.handle_org_member_audit() from public, anon, authenticated;

create trigger on_org_member_audit
  after insert or update or delete on public.organization_members
  for each row execute function private.handle_org_member_audit();

-- =============================================================================
-- PRIVACY-SAFE AGGREGATED VIEW (WITH security_invoker = true)
-- =============================================================================
create or replace view public.org_department_threat_summary
with (security_invoker = true)
as
select
  m.organization_id,
  m.department,
  sum(m.scan_count)::integer as total_scans,
  sum(case when m.risk_level = 'high' then m.scan_count else 0 end)::integer as high_risk_scans,
  sum(case when m.risk_level = 'warn' then m.scan_count else 0 end)::integer as warn_scans,
  max(m.metric_date) as last_activity_date
from public.org_department_metrics m
group by m.organization_id, m.department;

-- =============================================================================
-- ROW LEVEL SECURITY (RLS) — DEFAULT DENY ON EVERY EXPOSED TABLE
-- =============================================================================

alter table public.user_profiles enable row level security;
alter table public.user_settings enable row level security;
alter table public.user_roles enable row level security;
alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.scan_history enable row level security;
alter table public.message_analysis enable row level security;
alter table public.url_analysis enable row level security;
alter table public.audio_analysis enable row level security;
alter table public.notifications enable row level security;
alter table public.security_audit_logs enable row level security;
alter table public.org_department_metrics enable row level security;

-- Revoke anon access explicitly across all private tables
revoke all on all tables in schema public from anon;
revoke all on public.org_department_threat_summary from anon;

grant select, update on public.user_profiles to authenticated;
revoke update (id, email, email_verified, account_type, created_at) on public.user_profiles from authenticated;
grant select, update on public.user_settings to authenticated;
grant select on public.user_roles to authenticated;
grant select, insert, update, delete on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;
grant select, insert, update, delete on public.scan_history to authenticated;
grant select, insert, delete on public.message_analysis to authenticated;
grant select, insert, delete on public.url_analysis to authenticated;
grant select, insert, delete on public.audio_analysis to authenticated;
grant select, update, delete on public.notifications to authenticated;
grant select on public.security_audit_logs to authenticated;
grant select on public.org_department_metrics to authenticated;
grant select on public.org_department_threat_summary to authenticated;

-- 1. user_profiles
create policy "profiles_select_own_or_admin"
  on public.user_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or private.is_platform_admin((select auth.uid()))
  );

create policy "profiles_select_same_org_admin"
  on public.user_profiles for select to authenticated
  using (
    exists (
      select 1
      from public.organization_members target_om
      where target_om.user_id = public.user_profiles.id
        and private.is_org_admin(target_om.organization_id, (select auth.uid()))
    )
  );

create policy "profiles_update_own"
  on public.user_profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 2. user_settings
create policy "settings_select_own"
  on public.user_settings for select to authenticated
  using (user_id = (select auth.uid()));

create policy "settings_update_own"
  on public.user_settings for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- 3. user_roles (READ-ONLY to clients — modified only by triggers / service_role)
create policy "roles_select_own_or_platform_admin"
  on public.user_roles for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_platform_admin((select auth.uid()))
  );

-- 4. organizations
create policy "orgs_select_member_or_platform_admin"
  on public.organizations for select to authenticated
  using (
    private.is_org_member(id, (select auth.uid()))
    or owner_id = (select auth.uid())
    or private.is_platform_admin((select auth.uid()))
  );

create policy "orgs_insert_owner"
  on public.organizations for insert to authenticated
  with check (owner_id = (select auth.uid()));

create policy "orgs_update_admin"
  on public.organizations for update to authenticated
  using (
    private.is_org_admin(id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  )
  with check (
    private.is_org_admin(id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  );

create policy "orgs_delete_owner_or_platform_admin"
  on public.organizations for delete to authenticated
  using (
    owner_id = (select auth.uid())
    or private.is_platform_admin((select auth.uid()))
  );

-- 5. organization_members
create policy "org_members_select_same_org"
  on public.organization_members for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.is_org_member(organization_id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  );

create policy "org_members_insert_admin"
  on public.organization_members for insert to authenticated
  with check (
    private.is_org_admin(organization_id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  );

create policy "org_members_update_admin"
  on public.organization_members for update to authenticated
  using (
    private.is_org_admin(organization_id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  )
  with check (
    private.is_org_admin(organization_id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  );

create policy "org_members_delete_admin_or_leave"
  on public.organization_members for delete to authenticated
  using (
    private.is_org_admin(organization_id, (select auth.uid()))
    or (user_id = (select auth.uid()) and org_role <> 'org_admin')
    or private.is_platform_admin((select auth.uid()))
  );

-- 6. scan_history (strict personal isolation — admins see ONLY aggregated org_department_metrics!)
create policy "scans_select_own"
  on public.scan_history for select to authenticated
  using (
    user_id = (select auth.uid())
    and deleted_at is null
  );

create policy "scans_insert_own_and_valid_org"
  on public.scan_history for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and (
      organization_id is null
      or private.is_org_member(organization_id, (select auth.uid()))
    )
  );

create policy "scans_update_own_soft_delete"
  on public.scan_history for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (
      organization_id is null
      or private.is_org_member(organization_id, (select auth.uid()))
    )
  );

create policy "scans_delete_own"
  on public.scan_history for delete to authenticated
  using (user_id = (select auth.uid()));

-- 7. message_analysis
create policy "msg_analysis_select_own"
  on public.message_analysis for select to authenticated
  using (user_id = (select auth.uid()));

create policy "msg_analysis_insert_own"
  on public.message_analysis for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.scan_history sh
      where sh.id = scan_id and sh.user_id = (select auth.uid())
    )
  );

create policy "msg_analysis_delete_own"
  on public.message_analysis for delete to authenticated
  using (user_id = (select auth.uid()));

-- 8. url_analysis
create policy "url_analysis_select_own"
  on public.url_analysis for select to authenticated
  using (user_id = (select auth.uid()));

create policy "url_analysis_insert_own"
  on public.url_analysis for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.scan_history sh
      where sh.id = scan_id and sh.user_id = (select auth.uid())
    )
  );

create policy "url_analysis_delete_own"
  on public.url_analysis for delete to authenticated
  using (user_id = (select auth.uid()));

-- 9. audio_analysis
create policy "audio_analysis_select_own"
  on public.audio_analysis for select to authenticated
  using (user_id = (select auth.uid()));

create policy "audio_analysis_insert_own"
  on public.audio_analysis for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.scan_history sh
      where sh.id = scan_id and sh.user_id = (select auth.uid())
    )
  );

create policy "audio_analysis_delete_own"
  on public.audio_analysis for delete to authenticated
  using (user_id = (select auth.uid()));

-- 10. notifications
create policy "notifications_select_own"
  on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications_update_own"
  on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "notifications_delete_own"
  on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- 11. security_audit_logs (append-only, read scoped by role)
create policy "audit_logs_select_scoped"
  on public.security_audit_logs for select to authenticated
  using (
    actor_user_id = (select auth.uid())
    or (organization_id is not null and private.is_org_admin(organization_id, (select auth.uid())))
    or private.is_platform_admin((select auth.uid()))
  );

-- 12. org_department_metrics (privacy-safe aggregates only)
create policy "org_metrics_select_member_or_admin"
  on public.org_department_metrics for select to authenticated
  using (
    private.is_org_member(organization_id, (select auth.uid()))
    or private.is_platform_admin((select auth.uid()))
  );
