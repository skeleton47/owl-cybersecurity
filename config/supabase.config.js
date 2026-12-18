/**
 * Browser-safe Supabase client configuration.
 *
 * SECURITY:
 * - Contains ONLY the public project URL and modern publishable key (`sb_publishable_...`).
 * - NEVER place `service_role`, secret keys, SMTP passwords, or API keys in frontend code!
 * - All database access is enforced strictly by PostgreSQL Row Level Security (RLS).
 */

export const SUPABASE_CONFIG = {
  url: 'https://psvgodgdpijktwygspnr.supabase.co',
  publishableKey: 'sb_publishable_cbmJScMQmGfymTcegqj8Mw_i0KqNbYD',
  auth: {
    flowType: 'pkce',
    detectSessionInUrl: true,
    persistSession: true,
    autoRefreshToken: true,
  },
};

export function isSupabaseConfigured() {
  return Boolean(
    SUPABASE_CONFIG.url &&
    SUPABASE_CONFIG.publishableKey &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(SUPABASE_CONFIG.url) &&
    !SUPABASE_CONFIG.publishableKey.includes('YOUR_KEY')
  );
}
