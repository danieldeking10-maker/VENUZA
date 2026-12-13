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

export async function parseJsonSafe<T = Record<string, unknown>>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function extractApiError(res: Response, payload: unknown, fallback: string): string {
  if (
    payload &&
    typeof payload === 'object' &&
    'error' in payload &&
    typeof (payload as { error?: unknown }).error === 'string' &&
    (payload as { error: string }).error.trim()
  ) {
    return (payload as { error: string }).error;
  }
  return res.status ? `${fallback} (HTTP ${res.status})` : fallback;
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
