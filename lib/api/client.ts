/**
 * Backend connection layer — one typed Supabase client for the whole app (§6.1 of
 * docs/RORK-CLOUD-CONNECTION-PROMPT.md).
 *
 * When the build carries a backend connection (constants/keys.ts `backendConfigured`), members
 * authenticate via either Rork Auth (Google PKCE in lib/rorkAuth.ts) or Supabase GoTrue
 * (`supabaseAuth` for email/password & Google OAuth). The active Bearer token is supplied to
 * PostgREST via `accessToken`, so Row Level Security resolves the signed-in member on every query.
 *
 * Health follows the exact pattern of lib/catalog.ts's CatalogHealth store: a module-level
 * snapshot, a subscribe function, and a `useSyncExternalStore` hook (lib/hooks.ts
 * `useBackendHealth`). The five gate states:
 *
 *   connecting     first handshake in flight (bounded timeout, then a real state)
 *   connected      the remote path answered: session + an authenticated RPC round trip
 *   unavailable    reachable config, backend error (5xx, RPC error, missing function)
 *   offline        the device has no network
 *   misconfigured  missing URL/key, auth rejects, schema not served, RLS blocking reads
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  MEDIA_BUCKET,
  RORK_APP_KEY,
  RORK_AUTH_URL,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  backendConfigured,
} from '../../constants/keys';

export type ConnectionStatus = 'connecting' | 'connected' | 'unavailable' | 'offline' | 'misconfigured';

/** The private media bucket (migration 17). Signed URLs are how post media renders. */
export const mediaBucket = MEDIA_BUCKET;

let currentToken: string | null = null;
let tokenGeneration = 0;
let rorkTokenRefresher: (() => Promise<string | null>) | null = null;
let refreshPromise: Promise<string | null> | null = null;

/**
 * Database reads and RPCs get a hard deadline. Without one, a request on a weak or dropped
 * connection hangs until the OS gives up (a minute or more), which leaves spinners stuck and taps
 * that seem to do nothing. Only PostgREST calls (/rest/v1/) are bounded: storage uploads, Edge
 * Functions (Nari streams) and auth keep their own timing. A caller-supplied signal wins.
 */
const REST_READ_TIMEOUT_MS = 15_000;
const REST_WRITE_TIMEOUT_MS = 30_000;

function withRestTimeout(input: RequestInfo | URL, init: RequestInit | undefined, method: string): RequestInit | undefined {
  if (init?.signal) return init;
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url;
  if (!url || !url.includes('/rest/v1/')) return init;
  if (typeof AbortController === 'undefined') return init;
  const controller = new AbortController();
  const ms = ['GET', 'HEAD', 'OPTIONS'].includes(method) ? REST_READ_TIMEOUT_MS : REST_WRITE_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(new Error(`Request timed out after ${ms / 1000}s`)), ms);
  // The caller clears the timer once the response arrives so it never fires into a finished request.
  const cleared = { ...init, signal: controller.signal };
  (cleared as RequestInit & { __hallyuTimer?: ReturnType<typeof setTimeout> }).__hallyuTimer = timer;
  return cleared;
}

const client: SupabaseClient | null =
  backendConfigured && SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          storage: AsyncStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
        // Both Rork Auth and Supabase GoTrue hand their active access token to `setBackendAccessToken`,
        // so PostgREST carries the active member's Bearer credential (or anon when signed out).
        accessToken: async () => ensureBackendSessionToken(),
        global: {
          // Only idempotent reads are retried after a 401. Replaying an RPC or mutation could duplicate
          // posts, reactions, uploads, or other writes when the server accepted the first request.
          fetch: async (input, init) => {
            const method = (init?.method ?? (typeof Request !== 'undefined' && input instanceof Request ? input.method : 'GET')).toUpperCase();
            init = withRestTimeout(input, init, method);
            const timer = (init as (RequestInit & { __hallyuTimer?: ReturnType<typeof setTimeout> }) | undefined)?.__hallyuTimer;
            let response: Response;
            try {
              response = await fetch(input, init);
            } finally {
              if (timer) clearTimeout(timer);
            }
            if (response.status !== 401 || !['GET', 'HEAD', 'OPTIONS'].includes(method) || !getBackendAccessToken()) {
              return response;
            }
            const refreshed = await refreshBackendSessionToken(true);
            if (!refreshed) return response;
            const headers = new Headers(init?.headers ?? (typeof Request !== 'undefined' && input instanceof Request ? input.headers : undefined));
            headers.set('Authorization', `Bearer ${refreshed}`);
            return fetch(input, { ...init, headers });
          },
        },
      })
    : null;

/** Dedicated Supabase Auth (GoTrue) client for email/password sign-up, sign-in, verification, and reset. */
const authClient: SupabaseClient | null =
  backendConfigured && SUPABASE_URL && SUPABASE_ANON_KEY
    ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: {
          storage: AsyncStorage,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
        },
      })
    : null;

/** The shared Supabase client (Data/RPC/Realtime), or null when this build has no backend connection. */
export const supabase = client;

/** The Supabase GoTrue client for email/password auth flows. */
export const supabaseAuth = authClient;

/** True when the build carries a backend connection. */
export function isBackendConfigured(): boolean {
  return backendConfigured;
}

// ── Access-token plumbing ─────────────────────────────────────────────────────────────────────
// lib/auth.tsx keeps the session (persisted by supabase-js into AsyncStorage) and mirrors the
// access token here so server paths that do not go through supabase-js (the Rork OAuth exchange,
// future signed fetches) present the same credential.

/** Called by lib/auth.tsx on every session change. */
export function setBackendAccessToken(token: string | null): void {
  // Clearing an already-empty token still invalidates an in-flight refresh during logout.
  if (currentToken === token && token !== null) return;
  currentToken = token;
  tokenGeneration += 1;
}

const TOKEN_EXPIRY_LEEWAY_MS = 60_000;

/** Returns the JWT expiry without trusting it for authorization (PostgREST verifies the token). */
export function tokenExpiryMs(token: string): number | null {
  try {
    const part = token.split('.')[1];
    if (!part || typeof atob !== 'function') return null;
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    const payload = JSON.parse(new TextDecoder().decode(bytes)) as { exp?: unknown };
    return typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

function tokenUsable(token: string | null): token is string {
  if (!token) return false;
  const expiry = tokenExpiryMs(token);
  return expiry !== null && expiry > Date.now() + TOKEN_EXPIRY_LEEWAY_MS;
}

/** The current unexpired member access token, or null when signed out/expired. */
export function getBackendAccessToken(): string | null {
  return tokenUsable(currentToken) ? currentToken : null;
}

/** Wired once by lib/auth.tsx: recovers a lapsed token via the Rork or GoTrue refresh flow. */
export function setBackendTokenRefresher(fn: (() => Promise<string | null>) | null): void {
  rorkTokenRefresher = fn;
}

async function refreshBackendSessionToken(force = false): Promise<string | null> {
  if (!backendConfigured || !rorkTokenRefresher) return null;
  if (!force && tokenUsable(currentToken)) return currentToken;
  if (refreshPromise) return refreshPromise;

  const generation = tokenGeneration;
  const run = (async () => {
    const refreshed = await rorkTokenRefresher!().catch(() => null);
    // A sign-out/account switch while the refresh was in flight must not resurrect the old session.
    if (!refreshed || !tokenUsable(refreshed) || generation !== tokenGeneration) return null;
    currentToken = refreshed;
    return refreshed;
  })();
  refreshPromise = run;
  try {
    return await run;
  } finally {
    if (refreshPromise === run) refreshPromise = null;
  }
}

/**
 * Returns a currently valid Rork or GoTrue token, refreshing expired/missing tokens exactly once
 * across all simultaneous callers.
 */
export async function ensureBackendSessionToken(): Promise<string | null> {
  const usable = getBackendAccessToken();
  if (usable) return usable;
  if (!backendConfigured) return null;
  return refreshBackendSessionToken();
}

/**
 * Repairs any relative Supabase Storage path (such as `/object/sign/media/...` returned by
 * `row.signedURL` in older `@supabase/storage-js` shapes) into a full `https://` URL so native
 * Android/iOS decoders (`expo-image` / `expo-av`) never treat signed URLs as local disk paths.
 */
export function normalizeMediaUrl(url?: string | null): string | undefined {
  if (!url || typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  if (/^https?:\/\//i.test(trimmed) || /^(file:|content:|blob:|ph:|data:|assets-library:)/i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/storage/v1/') && SUPABASE_URL) {
    return `${SUPABASE_URL.replace(/\/$/, '')}${trimmed}`;
  }
  if (trimmed.startsWith('/object/') && SUPABASE_URL) {
    return `${SUPABASE_URL.replace(/\/$/, '')}/storage/v1${trimmed}`;
  }
  return trimmed;
}

// ── Health store (CatalogHealth pattern) ──────────────────────────────────────────────────────

export interface BackendHealth {
  status: ConnectionStatus;
  message?: string;
  /** True when the failure was Supabase switching the project off for exceeded quota (HTTP 402). */
  restricted?: boolean;
  at: number;
}

let health: BackendHealth = {
  status: backendConfigured ? 'connecting' : 'misconfigured',
  message: backendConfigured ? undefined : 'No backend configured — running in local mode.',
  at: 0,
};

const listeners = new Set<() => void>();

export function getBackendHealth(): BackendHealth {
  return health;
}

export function subscribeBackendHealth(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** Internal: publish a new health snapshot (no-op when nothing changed). */
function publish(next: BackendHealth): void {
  if (health.status === next.status && health.message === next.message) return;
  health = next;
  for (const fn of Array.from(listeners)) fn();
}

// ── Classification ────────────────────────────────────────────────────────────────────────────

/**
 * Failure text for any thrown value.
 *
 * Supabase's clients reject with plain objects (`{ message, code, hint }`) rather than `Error`
 * instances, so `String(error)` on a failed RPC renders "[object Object]" — which is exactly what
 * the startup screen printed instead of the real reason. Anything carrying a string `message` wins.
 */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object') {
    const e = error as { message?: unknown; code?: unknown };
    if (typeof e.message === 'string' && e.message) {
      return typeof e.code === 'string' && e.code ? `${e.message} (${e.code})` : e.message;
    }
  }
  return String(error ?? '');
}

/** True for the HTTP 402 Supabase answers with once a project exceeds its egress/storage quota. */
function isQuotaRestriction(message: string): boolean {
  return /exceed_[a-z_]*quota|restricted due to the following violations/i.test(message);
}

/** Classify any failure into exactly one of the five gate states. */
export function classifyBackendError(error: unknown, online = true): ConnectionStatus {
  if (!backendConfigured) return 'misconfigured';
  // The browser's own verdict is the only trustworthy offline signal on web: a refused or
  // origin-blocked request throws the SAME "Failed to fetch" a dead network does, and mapping
  // that to "offline" told a member on a working connection that their device was the problem.
  // When the browser says it is online (or on native, where NetInfo already decided), a
  // transport failure means the backend path could not be reached — a different, actionable state.
  const browserOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
  if (!online || !browserOnline) return 'offline';
  const message = errorMessage(error);
  if (/timeout|timed out|abort/i.test(message)) return 'unavailable';
  if (/network|fetch|connect|socket|offline/i.test(message)) return 'unavailable';
  if (/schema cache|could not find the (function|table)|relation .* does not exist|invalid api key|invalid jwt|row-level|permission denied|jwt/i.test(message)) {
    return 'misconfigured';
  }
  return 'unavailable';
}

/** Bounded wait: rejects with a timeout Error so classifyBackendError can map it. Accepts any
 *  thenable (PostgREST builders are thenable, not Promises). */
async function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`backend probe timed out after ${ms}ms`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The real connection probe (§7): an RPC round trip against the Rork-hosted database —
 * `get_bootstrap()` for a signed-in member, the anonymous `handle_is_available()` otherwise — not
 * a TCP ping. Bounded by `timeoutMs`; always resolves to a real state and publishes it.
 */
export async function probeBackend(timeoutMs = 10000, online = true): Promise<ConnectionStatus> {
  if (!supabase) {
    publish({ status: 'misconfigured', message: 'No backend configured — running in local mode.', at: Date.now() });
    return 'misconfigured';
  }

  publish({ status: 'connecting', at: Date.now() });
  try {
    // Rork owns the session; supabase.auth.getSession() is a different, normally-empty session
    // store. Probe the same bearer credential used by PostgREST so "connected" covers the member's
    // authenticated bootstrap rather than merely proving that an anonymous RPC answers.
    let signedIn = false;
    try {
      signedIn = Boolean(await withTimeout(ensureBackendSessionToken(), Math.min(2000, timeoutMs)));
    } catch {
      signedIn = false;
    }
    const probe = signedIn
      ? supabase.rpc('get_bootstrap')
      : supabase.rpc('handle_is_available', { p_handle: 'hallyu-probe' });
    const { error } = await withTimeout(probe, timeoutMs);
    if (error) throw error;
    publish({ status: 'connected', at: Date.now() });
    return 'connected';
  } catch (e) {
    const status = classifyBackendError(e, online);
    const message = errorMessage(e);
    publish({ status, message, restricted: isQuotaRestriction(message), at: Date.now() });
    return status;
  }
}

/**
 * Rork Auth token exchange (§1.6 of the connection contract): a Rork refresh token is traded for
 * an access token whose `sub` is the database user id. The caller presents that token to
 * PostgREST as `Authorization: Bearer …` (see `authorizedFetch`).
 */
export async function exchangeRorkToken(refreshToken: string): Promise<string> {
  const brokerUrl =
    typeof window !== 'undefined' && SUPABASE_URL
      ? `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/auth-broker/refresh`
      : null;
  if (!RORK_APP_KEY && !brokerUrl) {
    throw new Error('Rork Auth is not configured in this build (missing EXPO_PUBLIC_RORK_APP_KEY).');
  }
  const targetUrl = brokerUrl || `${RORK_AUTH_URL}/oauth/refresh`;
  const body = RORK_APP_KEY
    ? { app_key: RORK_APP_KEY, refresh_token: refreshToken }
    : { refresh_token: refreshToken };
  const res = await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Rork Auth rejected the token exchange (HTTP ${res.status}).`);
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) throw new Error('Rork Auth returned no access token.');
  return data.access_token;
}



