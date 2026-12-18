create index if not exists idx_org_members_invited_by on public.organization_members (invited_by) where invited_by is not null;
create index if not exists idx_user_roles_granted_by on public.user_roles (granted_by) where granted_by is not null;

drop policy if exists "profiles_select_own_or_admin" on public.user_profiles;
drop policy if exists "profiles_select_same_org_admin" on public.user_profiles;

create policy "profiles_select_authorized" on public.user_profiles for select to authenticated
  using (
    id = (select auth.uid())
    or private.is_platform_admin((select auth.uid()))
    or exists (
      select 1
      from public.organization_members target_om
      where target_om.user_id = public.user_profiles.id
        and private.is_org_admin(target_om.organization_id, (select auth.uid()))
    )
  );
