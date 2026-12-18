create or replace function private.handle_org_member_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_org_id uuid;
begin
  if tg_op = 'INSERT' then
    perform private.write_audit_log(coalesce(auth.uid(), new.invited_by), new.organization_id, 'org.member_added', 'organization_member', new.id::text,
      jsonb_build_object('org_role', new.org_role, 'department', new.department, 'status', new.status));
  elsif tg_op = 'UPDATE' then
    perform private.write_audit_log(auth.uid(), new.organization_id, 'org.member_updated', 'organization_member', new.id::text,
      jsonb_build_object('org_role', new.org_role, 'status', new.status));
  elsif tg_op = 'DELETE' then
    select o.id into v_org_id from public.organizations o where o.id = old.organization_id;
    perform private.write_audit_log(auth.uid(), v_org_id, 'org.member_removed', 'organization_member', old.id::text,
      jsonb_build_object('org_role', old.org_role, 'former_organization_id', old.organization_id));
  end if;
  return coalesce(new, old);
end;
$$;
