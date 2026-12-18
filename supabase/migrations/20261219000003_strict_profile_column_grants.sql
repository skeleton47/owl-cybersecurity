revoke update on public.user_profiles from authenticated;
grant update (full_name, avatar_url, preferred_language, privacy_accepted_at, terms_accepted_at, onboarding_completed)
  on public.user_profiles to authenticated;
