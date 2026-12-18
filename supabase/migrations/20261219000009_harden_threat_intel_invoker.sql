-- Migration 009: Privacy & Security Advisor Hardening for Threat Intelligence
-- 1. Truncate occurred_at to the hour so anonymized threat events cannot be timestamp-correlated to user scans.
-- 2. Allow read-only SELECT for authenticated users on strictly anonymized telemetry + switch RPC to SECURITY INVOKER
--    (eliminates both `rls_enabled_no_policy` INFO and `authenticated_security_definer_function_executable` WARN).
--    INSERT/UPDATE/DELETE/TRUNCATE remain strictly revoked from anon & authenticated.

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
    date_trunc('hour', coalesce(new.created_at, now()))
  );

  return new;
end;
$$;

revoke all on table public.threat_intelligence_events from anon, authenticated;
grant select on table public.threat_intelligence_events to authenticated;

drop policy if exists "authenticated_read_anonymized_threat_events" on public.threat_intelligence_events;
create policy "authenticated_read_anonymized_threat_events"
  on public.threat_intelligence_events
  for select
  to authenticated
  using (true);

create or replace function public.get_threat_intelligence_summary(
  p_days integer default 30,
  p_category text default 'all',
  p_search text default ''
)
returns jsonb
language plpgsql
security invoker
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
