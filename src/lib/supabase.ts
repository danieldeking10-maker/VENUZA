import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const buildUrl = import.meta.env.VITE_SUPABASE_URL || '';
const buildKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  '';

export interface PublicAuthConfig {
  authMode: 'supabase' | 'local';
  paystackConfigured: boolean;
  googleConfigured?: boolean;
  googleClientId?: string | null;
  supabaseUrl: string | null;
  supabasePublishableKey: string | null;
}

function buildClient(url: string, key: string): SupabaseClient {
  return createClient(url, key, {
    auth: {
      autoRefreshToken: true,
      detectSessionInUrl: true,
      persistSession: true,
    },
  });
}

let activeClient: SupabaseClient | null =
  buildUrl && buildKey ? buildClient(buildUrl, buildKey) : null;

let configPromise: Promise<PublicAuthConfig | null> | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  return activeClient;
}

export async function fetchPublicAuthConfig(): Promise<PublicAuthConfig | null> {
  if (!configPromise) {
    configPromise = fetch('/api/auth/config')
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as PublicAuthConfig;
      })
      .catch(() => null);
  }
  const cfg = await configPromise;
  if (!cfg) {
    configPromise = null;
    return null;
  }
  if (!activeClient && cfg.supabaseUrl && cfg.supabasePublishableKey) {
    activeClient = buildClient(cfg.supabaseUrl, cfg.supabasePublishableKey);
  }
  return cfg;
}

export async function ensureSupabaseClient(): Promise<SupabaseClient | null> {
  if (activeClient) return activeClient;
  await fetchPublicAuthConfig();
  return activeClient;
}
