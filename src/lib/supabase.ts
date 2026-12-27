import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function isPublicSupabaseAnonKey(key: string): boolean {
  const trimmed = (key || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return false;
  if (trimmed.startsWith('sb_publishable_')) return true;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))
    ) as { role?: string };
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

export function getPublicSupabaseClient(config?: {
  url?: string;
  anonKey?: string;
}): SupabaseClient | null {
  const url = (config?.url || import.meta.env.VITE_SUPABASE_URL || '').trim();
  const anonKey = (config?.anonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

  if (!url || !isPublicSupabaseAnonKey(anonKey)) {
    return null;
  }

  const cacheSignature = `${url}::${anonKey}`;
  if (cachedClient && cachedKey === cacheSignature) {
    return cachedClient;
  }

  cachedClient = createClient(url, anonKey, {
    auth: {
      flowType: 'pkce',
      detectSessionInUrl: false,
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  cachedKey = cacheSignature;
  return cachedClient;
}

export const OAUTH_INTENDED_ROLE_KEY = 'nearnest_oauth_intended_role';

export function saveOAuthIntendedRole(role: 'customer' | 'vendor'): void {
  try {
    window.sessionStorage.setItem(OAUTH_INTENDED_ROLE_KEY, role);
  } catch {
    // ignore storage errors
  }
}

export function readAndClearOAuthIntendedRole(): 'customer' | 'vendor' | null {
  try {
    const val = window.sessionStorage.getItem(OAUTH_INTENDED_ROLE_KEY);
    window.sessionStorage.removeItem(OAUTH_INTENDED_ROLE_KEY);
    return val === 'vendor' || val === 'customer' ? val : null;
  } catch {
    return null;
  }
}
