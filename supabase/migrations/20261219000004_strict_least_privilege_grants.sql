revoke insert, update, delete, truncate on public.user_roles from authenticated;
revoke insert, update, delete, truncate on public.security_audit_logs from authenticated;
revoke insert, update, delete, truncate on public.org_department_metrics from authenticated;
revoke insert, delete, truncate on public.user_profiles from authenticated;
revoke insert, delete, truncate on public.user_settings from authenticated;
revoke insert, truncate on public.notifications from authenticated;
revoke truncate on all tables in schema public from authenticated;
