/**
 * Lazy singleton loader for the vendored Supabase JS v2 client (PKCE flow).
 * Uses ONLY the browser-safe publishable key — never service_role keys.
 */

import { SUPABASE_CONFIG, isSupabaseConfigured } from '../config/supabase.config.js';
import { resolvePath } from '../config/app.config.js';

let clientInstance = null;
let clientInitPromise = null;
let sdkLoadPromise = null;

function loadSupabaseSdk() {
  if (globalThis.supabase?.createClient) {
    return Promise.resolve(globalThis.supabase);
  }
  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = resolvePath('assets/vendor/supabase/supabase.js');
    script.async = true;
    script.onload = () => {
      if (globalThis.supabase?.createClient) {
        resolve(globalThis.supabase);
      } else {
        reject(new Error('Supabase SDK loaded without createClient export.'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load local Supabase SDK.'));
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

export async function getSupabaseClient() {
  if (!isSupabaseConfigured()) {
    return {
      client: null,
      unconfigured: true,
      error: 'قاعدة البيانات ونظام تسجيل الدخول لسه مش متوصلين بـ Supabase. كمّل ربط المشروع عشان تشتغل بحساب حقيقي.',
    };
  }

  if (clientInstance) {
    return { client: clientInstance, unconfigured: false, error: null };
  }
  if (clientInitPromise) {
    return clientInitPromise;
  }

  clientInitPromise = (async () => {
    try {
      const sdk = await loadSupabaseSdk();
      if (!clientInstance) {
        clientInstance = sdk.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.publishableKey, {
          auth: {
            flowType: SUPABASE_CONFIG.auth.flowType,
            detectSessionInUrl: SUPABASE_CONFIG.auth.detectSessionInUrl,
            persistSession: SUPABASE_CONFIG.auth.persistSession,
            autoRefreshToken: SUPABASE_CONFIG.auth.autoRefreshToken,
          },
        });
      }
      return { client: clientInstance, unconfigured: false, error: null };
    } catch {
      clientInitPromise = null;
      return {
        client: null,
        unconfigured: false,
        error: 'تعذر تحميل مكتبة الاتصال الآمن. جرّب تحدث الصفحة تاني.',
      };
    }
  })();

  return clientInitPromise;
}

export { isSupabaseConfigured };
