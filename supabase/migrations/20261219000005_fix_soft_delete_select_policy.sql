drop policy if exists "scans_select_own" on public.scan_history;
create policy "scans_select_own" on public.scan_history
  for select to authenticated
  using (user_id = (select auth.uid()));
