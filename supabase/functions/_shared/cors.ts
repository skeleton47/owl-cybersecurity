/**
 * Shared CORS + security headers for OWL Supabase Edge Functions.
 * Restricts origins via ALLOWED_ORIGINS secret in production.
 */

const DEFAULT_ORIGINS = [
  'https://skeleton47.github.io',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
];

export function buildCorsHeaders(req: Request): Record<string, string> {
  const configured = (Deno.env.get('OWL_ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowList = configured.length ? configured : DEFAULT_ORIGINS;
  const origin = req.headers.get('origin') || '';
  const allowOrigin = allowList.includes(origin) ? origin : allowList[0];

  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Cache-Control': 'no-store',
  };
}
