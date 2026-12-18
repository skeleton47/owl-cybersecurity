create or replace function public._service_list_user_sessions(p_user_id uuid)
returns table (id uuid, created_at timestamptz, updated_at timestamptz, user_agent text, ip text, not_after timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, s.updated_at, s.user_agent, s.ip::text, s.not_after
  from auth.sessions s
  where s.user_id = p_user_id
    and (s.not_after is null or s.not_after > now())
  order by s.updated_at desc
  limit 20;
$$;

create or replace function public._service_revoke_user_session(p_user_id uuid, p_session_id uuid)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_deleted integer;
begin
  delete from auth.sessions
  where id = p_session_id
    and user_id = p_user_id;
  get diagnostics v_deleted = row_count;
  if v_deleted > 0 then
    perform private.write_audit_log(p_user_id, null, 'auth.session_revoked', 'session', p_session_id::text, '{}'::jsonb);
  end if;
  return v_deleted > 0;
end;
$$;

revoke all on function public._service_list_user_sessions(uuid) from public, anon, authenticated;
revoke all on function public._service_revoke_user_session(uuid, uuid) from public, anon, authenticated;
grant execute on function public._service_list_user_sessions(uuid) to service_role;
grant execute on function public._service_revoke_user_session(uuid, uuid) to service_role;
