// Shared PostgREST & Caller Resolution utilities for Hallyu AI Operator Edge Functions.
import { adminClient } from '../supabase.ts';

const restGlobalEnv = typeof Deno !== 'undefined' ? Deno.env : { get: (k: string) => process.env[k] ?? '' };
export const SUPABASE_URL = (restGlobalEnv.get('SUPABASE_URL') ?? '').replace(/\/$/, '');
export const SERVICE_ROLE_KEY = restGlobalEnv.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

export function asArray<T>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function firstRow(data: unknown): Record<string, unknown> | null {
  if (Array.isArray(data)) return (data[0] as Record<string, unknown>) ?? null;
  if (data && typeof data === 'object') return data as Record<string, unknown>;
  return null;
}

export async function restRequest(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  table: string,
  query: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): Promise<{ ok: boolean; status: number; data: unknown; error?: string }> {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    return { ok: false, status: 500, data: null, error: 'SUPABASE_URL or SERVICE_ROLE_KEY missing' };
  }
  const url = `${SUPABASE_URL}/rest/v1/${table}${query ? `?${query}` : ''}`;
  const headers: Record<string, string> = {
    apikey: SERVICE_ROLE_KEY,
    Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
    'x-application-name': 'hallyu-operator',
    Accept: 'application/json',
    ...extraHeaders,
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    if (!headers.Prefer) headers.Prefer = 'return=representation';
  }
  const response = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await response.text().catch(() => '');
  if (!response.ok) {
    return { ok: false, status: response.status, data: null, error: text.slice(0, 400) || `HTTP ${response.status}` };
  }
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { ok: true, status: response.status, data: parsed };
}

export function restSelect(table: string, query: string) {
  return restRequest('GET', table, query);
}

export function restInsert(table: string, values: Record<string, unknown> | Array<Record<string, unknown>>) {
  return restRequest('POST', table, '', values);
}

export function restUpsert(table: string, values: Record<string, unknown> | Array<Record<string, unknown>>, onConflict: string) {
  return restRequest('POST', table, `on_conflict=${encodeURIComponent(onConflict)}`, values, {
    Prefer: 'resolution=merge-duplicates,return=representation',
  });
}

export function restPatch(table: string, query: string, values: Record<string, unknown>) {
  return restRequest('PATCH', table, query, values);
}

export function restDelete(table: string, query: string) {
  return restRequest('DELETE', table, query, undefined, { Prefer: 'return=representation' });
}

export interface CallerIdentity {
  profileId: string;
  role: string;
  handle: string;
  displayName: string;
  accountStatus: string;
}

export async function resolveCallerIdentity(token: string): Promise<CallerIdentity | null> {
  if (!token || !SUPABASE_URL || !SERVICE_ROLE_KEY) return null;
  const admin = adminClient();
  let row: Record<string, unknown> | undefined;

  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_ROLE_KEY, Authorization: `Bearer ${token}` },
  });
  if (userResponse.ok) {
    const user = (await userResponse.json().catch(() => null)) as { id?: string } | null;
    if (user?.id) {
      const profile = await admin
        .from<Record<string, unknown>>('profiles')
        .select('id,role,handle,display_name,account_status')
        .eq('auth_sub', user.id)
        .limit(1);
      row = asArray<Record<string, unknown>>(profile.data)[0];
      if (!row) {
        const link = await admin
          .from<Record<string, unknown>>('profile_auth_links')
          .select('profile_id')
          .eq('auth_user_id', user.id)
          .limit(1);
        const linkedId = asArray<Record<string, unknown>>(link.data)[0]?.profile_id;
        if (typeof linkedId === 'string' && linkedId.length > 0) {
          const linkedProfile = await admin
            .from<Record<string, unknown>>('profiles')
            .select('id,role,handle,display_name,account_status')
            .eq('id', linkedId)
            .limit(1);
          row = asArray<Record<string, unknown>>(linkedProfile.data)[0];
        }
      }
    }
  }

  if (!row) {
    const rpcRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/current_profile_id`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (rpcRes.ok) {
      const profileId = (await rpcRes.json().catch(() => null)) as string | null;
      if (typeof profileId === 'string' && profileId.length > 0) {
        const profile = await admin
          .from<Record<string, unknown>>('profiles')
          .select('id,role,handle,display_name,account_status')
          .eq('id', profileId)
          .limit(1);
        row = asArray<Record<string, unknown>>(profile.data)[0];
      }
    }
  }

  if (!row || row.account_status !== 'active') return null;
  return {
    profileId: String(row.id),
    role: String(row.role ?? 'member'),
    handle: String(row.handle ?? ''),
    displayName: String(row.display_name ?? ''),
    accountStatus: String(row.account_status),
  };
}

export async function resolveAdminCaller(token: string): Promise<CallerIdentity | null> {
  const identity = await resolveCallerIdentity(token);
  if (!identity) return null;
  if (identity.role !== 'admin' && identity.role !== 'ceo') return null;
  return identity;
}
