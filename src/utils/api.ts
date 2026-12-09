import { ensureSupabaseClient, getSupabaseClient } from '../lib/supabase';

const LOCAL_AUTH_TOKEN_KEY = 'venuza_local_auth_token';

export function getStoredLocalToken(): string | null {
  try {
    return window.localStorage.getItem(LOCAL_AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredLocalToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(LOCAL_AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(LOCAL_AUTH_TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors in restricted iframes
  }
}

export async function getActiveAccessToken(): Promise<string | null> {
  const client = getSupabaseClient() ?? (await ensureSupabaseClient());
  if (client) {
    const { data, error } = await client.auth.getSession();
    if (!error && data.session?.access_token) {
      return data.session.access_token;
    }
  }
  return getStoredLocalToken();
}

export async function apiFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = await getActiveAccessToken();
  if (!token) throw new Error('Sign in to continue.');

  return fetch(input, {
    ...init,
    headers: {
      ...Object.fromEntries(new Headers(init.headers).entries()),
      Authorization: `Bearer ${token}`,
    },
  });
}
