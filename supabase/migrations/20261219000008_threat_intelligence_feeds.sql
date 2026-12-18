-- Migration 008: Privacy-Safe Real Aggregated Threat Intelligence Feeds
-- Zero PII: stores ONLY anonymized generic threat telemetry (no user_id, no org_id, no raw text/URLs).
-- Populated automatically by SECURITY DEFINER trigger on public.scan_history for non-demo warn/high scans.
-- Read exclusively via authenticated SECURITY DEFINER RPC returning aggregated JSON statistics.

create table if not exists public.threat_intelligence_events (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('phishing', 'voice')),
  brand_label text not null check (char_length(brand_label) between 1 and 80),
  pattern_label text not null check (char_length(pattern_label) between 1 and 120),
  keywords text[] not null default '{}',
  risk_level text not null check (risk_level in ('warn', 'high')),
  risk_score smallint not null check (risk_score between 0 and 100),
  source_engine text not null check (char_length(source_engine) between 1 and 80),
  occurred_at timestamptz not null default now()
);

create index if not exists idx_threat_intel_occurred_at
  on public.threat_intelligence_events (occurred_at desc);

create index if not exists idx_threat_intel_category_occurred
  on public.threat_intelligence_events (category, occurred_at desc);

create index if not exists idx_threat_intel_brand
  on public.threat_intelligence_events (brand_label);

alter table public.threat_intelligence_events enable row level security;

-- Lock down direct table access completely (neither anon nor authenticated can read/spoof raw events)
revoke all on table public.threat_intelligence_events from anon, authenticated;

-- Helper: extract anonymized brand & fraud pattern purely from scan metadata (never copies raw user text/URLs)
create or replace function private.classify_threat_event(
  p_scan_type text,
  p_target text,
  p_headline text,
  p_snippet text
)
returns table (
  category text,
  brand_label text,
  pattern_label text,
  keywords text[]
)
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_hay text := lower(coalesce(p_target, '') || ' ' || coalesce(p_headline, '') || ' ' || coalesce(p_snippet, ''));
  v_cat text := case when p_scan_type = 'audio' then 'voice' else 'phishing' end;
  v_brand text := 'عام / غير مصنف';
  v_pattern text := case when p_scan_type = 'audio' then 'احتيال صوتي / هندسة اجتماعية' else 'رابط أو رسالة تصيد' end;
  v_kws text[] := '{}'::text[];
begin
  -- Safe generic brand classification
  if v_hay ~ '(instapay|instapey|انستاباي|انستا باي|إنستاباي|إنستا باي)' then
    v_brand := 'InstaPay';
  elsif v_hay ~ '(fawry|myfawry|فوري)' then
    v_brand := 'Fawry';
  elsif v_hay ~ '(vodafone|فودافون)' then
    v_brand := 'Vodafone Cash';
  elsif v_hay ~ '(orange|اورنج|أورنج)' then
    v_brand := 'Orange';
  elsif v_hay ~ '(etisalat|اتصالات|eand)' then
    v_brand := 'Etisalat';
  elsif v_hay ~ '(cib|سي اي بي|nbe|alahly|الأهلي|الاهلي|banquemisr|بنك مصر|بنك)' then
    v_brand := 'بنوك محلية';
  elsif v_hay ~ '(egyptpost|البريد|شحن|جمرك|أوردر)' then
    v_brand := 'شركات شحن وبريد';
  end if;

  -- Generic fraud pattern classification
  if v_hay ~ '(safe browsing|virustotal|برمجية ضارة|malware)' then
    v_pattern := 'رابط ضار مرصود عالمياً';
  elsif v_hay ~ '(typosquat|تقليد|homograph|مموهة|xn--)' then
    v_pattern := 'انتحال دومين علامة تجارية';
  elsif v_hay ~ '(كاش باك|جائزة|مبروك|كسبت|prize|cashback)' then
    v_pattern := 'جائزة كاش باك وهمية';
  elsif v_hay ~ '(otp|كود التحقق|كود التأكيد|الرمز السري|pin|cvv)' then
    v_pattern := 'سرقة كود OTP / بيانات سرية';
  elsif v_hay ~ '(إيقاف|ايقاف|تجميد|غلق|suspended|تحديث بيانات|حدث بياناتك)' then
    v_pattern := 'تهديد بإيقاف الحساب وتحديث بيانات';
  elsif v_hay ~ '(رسوم شحن|تحويل|محفظة|مبلغ التأكيد)' then
    v_pattern := 'طلب تحويل مالي عاجل';
  elsif v_cat = 'voice' then
    v_pattern := 'انتحال خدمة عملاء / ضغط صوتي';
  end if;

  -- Generic indicator tags ONLY (no raw sentences or domains)
  if v_hay ~ '(otp|كود التحقق|كود التأكيد|الرمز السري|pin|cvv)' then
    v_kws := array_append(v_kws, 'كود التأكيد OTP');
  end if;
  if v_hay ~ '(إيقاف|ايقاف|تجميد|غلق|suspended)' then
    v_kws := array_append(v_kws, 'إيقاف الحساب');
  end if;
  if v_hay ~ '(عاجل|ساعة|دقايق|دقائق|فوراً|فورا|حالاً|حالا|urgent|immediately)' then
    v_kws := array_append(v_kws, 'ضغط زمني واستعجال');
  end if;
  if v_hay ~ '(تحديث بيانات|حدث بياناتك|تأكيد الهوية|verify)' then
    v_kws := array_append(v_kws, 'تحديث بيانات فوري');
  end if;
  if v_hay ~ '(تحويل|حول|محفظة|رسوم)' then
    v_kws := array_append(v_kws, 'تحويل مالي');
  end if;
  if v_hay ~ '(جائزة|مبروك|كاش باك|كسبت|prize)' then
    v_kws := array_append(v_kws, 'جائزة مالية وهمية');
  end if;
  if v_hay ~ '(typosquat|تقليد|homograph|xn--)' then
    v_kws := array_append(v_kws, 'انتحال علامة تجارية');
  end if;

  if array_length(v_kws, 1) is null then
    v_kws := array['مؤشر احتيال عام'];
  end if;

  return query select v_cat, v_brand, v_pattern, v_kws;
end;
$$;

revoke all on function private.classify_threat_event(text, text, text, text) from public, anon, authenticated;

-- Trigger function: automatically publishes anonymized telemetry for real warn/high scans
create or replace function private.tg_publish_anonymized_threat_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cls record;
begin
  if coalesce(new.is_demo_sample, false) = true then
    return new;
  end if;
  if new.deleted_at is not null then
    return new;
  end if;
  if new.risk_level not in ('warn', 'high') then
    return new;
  end if;

  select * into v_cls
  from private.classify_threat_event(new.scan_type, new.target_summary, new.headline, new.snippet);

  insert into public.threat_intelligence_events (
    category, brand_label, pattern_label, keywords, risk_level, risk_score, source_engine, occurred_at
  ) values (
    v_cls.category,
    v_cls.brand_label,
    v_cls.pattern_label,
    v_cls.keywords,
    new.risk_level,
    new.risk_score,
    left(coalesce(new.analysis_engine, 'unknown'), 80),
    coalesce(new.created_at, now())
  );

  return new;
end;
$$;

revoke all on function private.tg_publish_anonymized_threat_event() from public, anon, authenticated;

drop trigger if exists trg_publish_anonymized_threat_event on public.scan_history;
create trigger trg_publish_anonymized_threat_event
  after insert on public.scan_history
  for each row
  execute function private.tg_publish_anonymized_threat_event();

-- Backfill existing real warn/high non-demo scans (strictly anonymized)
insert into public.threat_intelligence_events (
  category, brand_label, pattern_label, keywords, risk_level, risk_score, source_engine, occurred_at
)
select
  c.category,
  c.brand_label,
  c.pattern_label,
  c.keywords,
  s.risk_level,
  s.risk_score,
  left(coalesce(s.analysis_engine, 'unknown'), 80),
  s.created_at
from public.scan_history s
cross join lateral private.classify_threat_event(s.scan_type, s.target_summary, s.headline, s.snippet) c
where s.is_demo_sample = false
  and s.deleted_at is null
  and s.risk_level in ('warn', 'high')
  and not exists (select 1 from public.threat_intelligence_events);

-- Authenticated-only aggregated RPC (returns strictly anonymized statistics & campaign groups)
create or replace function public.get_threat_intelligence_summary(
  p_days integer default 30,
  p_category text default 'all',
  p_search text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_days integer := case when p_days in (7, 30, 90) then p_days else 30 end;
  v_cat text := case when p_category in ('phishing', 'voice') then p_category else 'all' end;
  v_search text := lower(btrim(left(coalesce(p_search, ''), 64)));
  v_since timestamptz := now() - make_interval(days => v_days);
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  with filtered as (
    select
      e.category,
      e.brand_label,
      e.pattern_label,
      e.keywords,
      e.risk_level,
      e.risk_score,
      e.source_engine,
      e.occurred_at
    from public.threat_intelligence_events e
    where e.occurred_at >= v_since
      and (v_cat = 'all' or e.category = v_cat)
      and (
        v_search = ''
        or lower(e.brand_label) like '%' || v_search || '%'
        or lower(e.pattern_label) like '%' || v_search || '%'
        or exists (
          select 1 from unnest(e.keywords) kw
          where lower(kw) like '%' || v_search || '%'
        )
      )
  ),
  totals as (
    select
      count(*)::int as total_count,
      count(*) filter (where category = 'phishing')::int as phishing_count,
      count(*) filter (where category = 'voice')::int as voice_count,
      count(*) filter (where risk_level = 'high')::int as high_count,
      count(*) filter (
        where category = 'voice'
          and ('كود التأكيد OTP' = any(keywords) or 'تحويل مالي' = any(keywords))
      )::int as voice_combo_count
    from filtered
  ),
  brands as (
    select
      brand_label as brand,
      count(*)::int as count
    from filtered
    group by brand_label
    order by count desc, brand_label asc
    limit 6
  ),
  kws as (
    select
      kw as word,
      count(*)::int as count
    from filtered, unnest(keywords) kw
    group by kw
    order by count desc, kw asc
    limit 8
  ),
  camps as (
    select
      brand_label as brand,
      category,
      case when category = 'voice' then 'احتيال صوتي' else 'تصيد إلكتروني (Phishing)' end as type_label,
      pattern_label as pattern,
      count(*)::int as count,
      case when bool_or(risk_level = 'high') then 'high' else 'warn' end as severity,
      max(occurred_at) as last_seen,
      (array_agg(distinct source_engine))[1:3] as engines
    from filtered
    group by brand_label, category, pattern_label
    order by count desc, last_seen desc
    limit 12
  )
  select jsonb_build_object(
    'windowDays', v_days,
    'totalCount', t.total_count,
    'phishingCount', t.phishing_count,
    'voiceCount', t.voice_count,
    'highCount', t.high_count,
    'voiceComboPct', case when t.voice_count > 0 then round((t.voice_combo_count::numeric / t.voice_count::numeric) * 100)::int else 0 end,
    'brandBreakdown', coalesce((
      select jsonb_agg(jsonb_build_object(
        'brand', b.brand,
        'count', b.count,
        'pct', case when t.total_count > 0 then greatest(4, round((b.count::numeric / t.total_count::numeric) * 100)::int) else 0 end
      )) from brands b
    ), '[]'::jsonb),
    'keywords', coalesce((
      select jsonb_agg(jsonb_build_object('word', k.word, 'count', k.count)) from kws k
    ), '[]'::jsonb),
    'campaigns', coalesce((
      select jsonb_agg(jsonb_build_object(
        'brand', c.brand,
        'category', c.category,
        'typeLabel', c.type_label,
        'pattern', c.pattern,
        'count', c.count,
        'severity', c.severity,
        'lastSeen', c.last_seen,
        'engines', c.engines
      )) from camps c
    ), '[]'::jsonb)
  )
  into v_result
  from totals t;

  return v_result;
end;
$$;

revoke all on function public.get_threat_intelligence_summary(integer, text, text) from public, anon;
grant execute on function public.get_threat_intelligence_summary(integer, text, text) to authenticated;
