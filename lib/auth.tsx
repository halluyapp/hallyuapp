/**
 * Authentication — Dual real backend auth (Google OAuth + Email/Password), with an honest device-local fallback.
 *
 * When the build carries a backend connection (constants/keys.ts `backendConfigured`), Hallyu supports:
 *   1. Google Sign-In through Supabase GoTrue Google PKCE (Rork Auth only when explicitly opted in).
 *   2. Email & Password sign-up / sign-in / password recovery through Supabase GoTrue (`supabaseAuth`).
 * Both paths hand their Bearer token to PostgREST (`accessToken` in lib/api/client.ts) and call the
 * idempotent `register_profile` RPC (migrations 58 & 61) keyed on `auth_sub` — the first registered
 * profile receives the founder/CEO role.
 *
 * When the build has no backend (`!supabase`), the provider falls back to device-local storage in
 * AsyncStorage and email flows report the honest `NO_MAIL` error instead of pretending an email was sent.
 *
 * Screens depend only on the AuthValue contract below.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { performVerifiedAccountDeletion } from './accountDeletion';
import { reportError, track } from './analytics';
import { markBoot } from './boot';
import { provisionWithRetry } from './provisioning';
import { Platform } from 'react-native';
import { getWebAppBaseUrl } from './links';
import { consumeAuthCallback } from './api/authCallback';
import { ensureBackendSessionToken, setBackendAccessToken, setBackendTokenRefresher, supabase, supabaseAuth } from './api/client';
import * as RorkAuth from './rorkAuth';
import { formatProvisioningFailureMessage, isUnrecoverableJwtError } from './authRecovery';

export type AuthStatus = 'loading' | 'signedOut' | 'guest' | 'signedIn' | 'recovery';

/** How this account was established. Both Google (Rork Auth) and Email (Supabase Auth) provision backend profiles. */
export type AuthProviderName = 'email' | 'google';

export interface AuthUser {
  id: string;
  email?: string;
  displayName: string;
  handle: string;
  avatarUrl?: string;
  emailVerified: boolean;
  provider: AuthProviderName;
}

export class AuthError extends Error {
  code: 'network' | 'credentials' | 'exists' | 'unverified' | 'weak_password' | 'rate_limit' | 'cancelled' | 'unknown';
  constructor(code: AuthError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

interface AuthValue {
  status: AuthStatus;
  user: AuthUser | null;
  recoveryPending: boolean;
  /** Sign-in succeeded, but the application profile still needs a safe retry. */
  provisioningError: string | null;
  retryProfileProvisioning: () => Promise<void>;
  restoreSession: () => Promise<boolean>;
  signInWithGoogle: (preferredName?: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, displayName: string) => Promise<'signedIn' | 'verify'>;
  sendReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  resendVerification: (email: string) => Promise<void>;
  continueAsGuest: () => void;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  clearRecovery: () => void;
}

const Ctx = createContext<AuthValue | null>(null);
const GUEST_KEY = 'hallyu.auth.guest';
const ACCOUNT_KEY = 'hallyu.auth.account.v1';

const MIN_PASSWORD = 6;

/** Honest message for the flows that need an email service when no backend is configured. */
const NO_MAIL = 'Email isn’t available in this build — no backend is configured.';

function authRedirectUrl(): string {
  if (Platform.OS === 'web') {
    const base =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : getWebAppBaseUrl();
    return `${base.replace(/\/$/, '')}/auth/callback`;
  }
  return 'hallyu://auth/callback';
}

function handleFrom(email?: string, name?: string): string {
  const base =
    (name ?? email?.split('@')[0] ?? 'member')
      .toLowerCase()
      .replace(/[^a-z0-9_.]/g, '')
      .slice(0, 20) || 'member';
  return base;
}

const SUPABASE_PENDING_KEY = 'hallyu.supabase.pending_oauth.v1';
const SUPABASE_CALLBACK_CHANNEL = 'hallyu_supabase_auth_callback';
const SUPABASE_CALLBACK_STORAGE = 'hallyu.supabase.auth_callback_url.v1';

function detectSupabaseProvider(user: {
  app_metadata?: Record<string, unknown>;
  identities?: { provider?: string }[];
} | null | undefined): AuthProviderName {
  if (!user) return 'email';
  if (user.app_metadata?.provider === 'google') return 'google';
  if (Array.isArray(user.identities) && user.identities.some((i) => i?.provider === 'google')) return 'google';
  return 'email';
}

function supabaseIdentityFromUser(user: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
}): { identity: RorkAuth.RorkIdentity; preferredName?: string } {
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name =
    (typeof meta.display_name === 'string' && meta.display_name) ||
    (typeof meta.full_name === 'string' && meta.full_name) ||
    (typeof meta.name === 'string' && meta.name) ||
    undefined;
  const picture =
    (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
    (typeof meta.picture === 'string' && meta.picture) ||
    undefined;
  return {
    identity: { sub: user.id, email: user.email ?? '', name, picture },
    preferredName: name,
  };
}

async function startSupabaseGoogleSignIn(): Promise<{ identity: RorkAuth.RorkIdentity; accessToken: string; preferredName?: string }> {
  if (!supabaseAuth) {
    throw new AuthError('unknown', 'Google sign-in is unavailable in this build. Try Gmail login.');
  }
  const redirectTo = authRedirectUrl();
  const { data, error } = await supabaseAuth.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      queryParams: { prompt: 'select_account' },
    },
  });
  if (error || !data?.url) {
    const raw = error?.message ?? 'Could not start Google sign-in.';
    const friendly = /provider is not enabled|unsupported provider|client_id/i.test(raw)
      ? 'Google OAuth is not configured on this backend yet (missing Google Client ID/Secret). Use Email sign-in or reset your password below.'
      : `${raw} Try Gmail login or sign in with your email.`;
    throw new AuthError('unknown', friendly);
  }

  let callbackUrl: string | null = null;

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(SUPABASE_PENDING_KEY, String(Date.now()));
    } catch {
      // Ignore storage failures
    }
    const popup = window.open(data.url, '_blank', 'width=500,height=650');
    if (!popup) {
      try {
        window.localStorage?.removeItem(SUPABASE_PENDING_KEY);
      } catch {
        // Ignore
      }
      // Popup blocked (common on mobile browsers & strict iframes) — navigate in-tab cleanly.
      window.location.assign(data.url);
      return await new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new AuthError('unknown', 'Google sign-in redirect did not leave this page. Allow popups or try Gmail login.'));
        }, 8000);
      });
    }

    try {
      callbackUrl = await new Promise<string>((resolve, reject) => {
        let settled = false;
        let channel: BroadcastChannel | null = null;
        const cleanup = () => {
          window.removeEventListener('message', onMessage);
          window.removeEventListener('storage', onStorage);
          if (channel) {
            try {
              channel.close();
            } catch {
              // Ignore
            }
            channel = null;
          }
          clearInterval(poll);
          clearTimeout(timeout);
        };
        const succeed = (url: string) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(url);
        };
        const fail = (err: Error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(err);
        };
        const onMessage = (event: MessageEvent) => {
          if (window.location?.origin && event.origin !== window.location.origin) return;
          if (event.data?.type === 'supabase_auth_callback' && typeof event.data.url === 'string') {
            succeed(event.data.url);
          }
        };
        const onStorage = (event: StorageEvent) => {
          if (event.key !== SUPABASE_CALLBACK_STORAGE || !event.newValue) return;
          try {
            const parsed = JSON.parse(event.newValue) as { url?: unknown };
            if (typeof parsed.url === 'string' && parsed.url) {
              window.localStorage?.removeItem(SUPABASE_CALLBACK_STORAGE);
              succeed(parsed.url);
            }
          } catch {
            // Ignore
          }
        };
        try {
          if (typeof BroadcastChannel === 'function') {
            channel = new BroadcastChannel(SUPABASE_CALLBACK_CHANNEL);
            channel.onmessage = (event) => {
              if (event.data?.type === 'supabase_auth_callback' && typeof event.data.url === 'string') {
                succeed(event.data.url);
              }
            };
          }
        } catch {
          // Ignore
        }
        const poll = setInterval(() => {
          try {
            const href = popup.location?.href;
            if (href && window.location?.origin && href.startsWith(window.location.origin) && /\/auth\/callback/i.test(href)) {
              try {
                popup.close();
              } catch {
                // Ignore
              }
              succeed(href);
              return;
            }
          } catch {
            // Cross-origin while user is on accounts.google.com — expected.
          }
          if (popup.closed) {
            fail(new Error('cancelled'));
          }
        }, 250);
        const timeout = setTimeout(() => {
          try {
            popup.close();
          } catch {
            // Ignore
          }
          fail(new Error('Google sign-in timed out. Try Gmail login.'));
        }, 120_000);
        window.addEventListener('message', onMessage);
        window.addEventListener('storage', onStorage);
      });
    } finally {
      try {
        window.localStorage?.removeItem(SUPABASE_PENDING_KEY);
        window.localStorage?.removeItem(SUPABASE_CALLBACK_STORAGE);
      } catch {
        // Ignore
      }
    }
  } else {
    const res = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (res.type !== 'success' || !res.url) {
      throw new AuthError('cancelled', 'cancelled');
    }
    callbackUrl = res.url;
  }

  const consumed = await consumeAuthCallback(callbackUrl, { allowPopupHandoff: false });
  if (!consumed.ok) {
    throw new AuthError('unknown', consumed.message);
  }
  const { data: sessionData } = await supabaseAuth.auth.getSession();
  const session = sessionData.session;
  if (!session?.access_token || !session.user?.id) {
    throw new AuthError('unknown', 'Google sign-in did not establish an active session. Try Gmail login.');
  }
  const { identity, preferredName } = supabaseIdentityFromUser(session.user);
  return { identity, accessToken: session.access_token, preferredName };
}

/** Deterministic id for the device-local account: the same email always maps to the same account. */
function idFor(email: string): string {
  return `local-${handleFrom(email)}`;
}

function displayNameFor(email: string): string {
  const local = email.split('@')[0] ?? 'Member';
  return local.charAt(0).toUpperCase() + local.slice(1);
}

async function readLocalAccount(): Promise<AuthUser | null> {
  try {
    const raw = await AsyncStorage.getItem(ACCOUNT_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  } catch {
    return null;
  }
}

async function writeLocalAccount(user: AuthUser): Promise<void> {
  await AsyncStorage.setItem(ACCOUNT_KEY, JSON.stringify(user)).catch(() => {});
}

/**
 * Registers (or resumes) the backend profile for a signed-in identity (Google or Email). `register_profile`
 * (migration 58) is an idempotent upsert keyed on `auth_sub`, so it is safe to call on every
 * sign-in; the first profile ever created is promoted to the founder/CEO role by the database.
 */
async function registerBackendProfile(
  identity: RorkAuth.RorkIdentity,
  preferredName?: string,
  provider: AuthProviderName = 'google',
): Promise<AuthUser | null> {
  if (!supabase) return null;
  if (!identity.sub.trim()) throw new AuthError('credentials', 'Sign-in returned an invalid identity. Try Gmail login.');
  const displayName = (preferredName?.trim() || identity.name?.trim() || displayNameFor(identity.email || 'Member')).slice(0, 40);
  const handle = handleFrom(identity.email || identity.name, displayName);
  try {
    const { data, error } = await supabase.rpc('register_profile', { p_handle: handle, p_display_name: displayName });
    if (error) throw error;
    const returned = typeof data === 'string' ? data : (data as { id?: unknown } | null)?.id;
    const id = typeof returned === 'string' ? returned : '';
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
      throw new Error('register_profile returned no valid application profile UUID');
    }

    // A UUID alone is not proof of a usable account. Read the provisioned row back through RLS and
    // use its persisted naming rather than inventing client-side profile state from identity.sub.
    const { data: directProfile, error: directError } = await supabase
      .from('profiles')
      .select('id, auth_sub, handle, display_name, account_status')
      .eq('id', id)
      .eq('auth_sub', identity.sub)
      .maybeSingle();
    if (directError) throw directError;

    let profile = directProfile;
    if (!profile) {
      const { data: link, error: linkError } = await supabase
        .from('profile_auth_links')
        .select('profile_id, auth_sub')
        .eq('profile_id', id)
        .eq('auth_sub', identity.sub)
        .maybeSingle();
      if (linkError) throw linkError;
      if (!link || link.profile_id !== id || link.auth_sub !== identity.sub) {
        throw new Error('the signed-in identity is not linked to the provisioned profile');
      }
      const { data: linkedProfile, error: linkedError } = await supabase
        .from('profiles')
        .select('id, auth_sub, handle, display_name, account_status')
        .eq('id', id)
        .single();
      if (linkedError) throw linkedError;
      profile = linkedProfile;
    }

    if (!profile || profile.id !== id || profile.account_status !== 'active') {
      throw new Error('the provisioned application profile is not active');
    }
    return {
      id: profile.id,
      email: identity.email || undefined,
      displayName: profile.display_name,
      handle: profile.handle,
      avatarUrl: identity.picture,
      emailVerified: true,
      provider,
    };
  } catch (e) {
    reportError('auth.register_profile', e);
    const browserOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    const failure = formatProvisioningFailureMessage(e, provider, browserOnline);
    throw new AuthError(failure.code, failure.message);
  }
}

function mapSupabaseEmailError(err: { message?: string; status?: number }): AuthError {
  const msg = err.message ?? 'Authentication failed.';
  if (/invalid login credentials/i.test(msg)) {
    return new AuthError('credentials', 'Incorrect email or password.');
  }
  if (/email not confirmed/i.test(msg)) {
    return new AuthError('unverified', 'Check your inbox to verify your email address first, or try Gmail login.');
  }
  if (/already registered|user already exists/i.test(msg)) {
    return new AuthError('exists', 'An account with that email already exists. Sign in instead.');
  }
  if (/rate limit|too many requests/i.test(msg)) {
    return new AuthError('rate_limit', 'Too many attempts. Wait a moment before trying again.');
  }
  if (/password.*least|weak/i.test(msg)) {
    return new AuthError('weak_password', msg);
  }
  if (/network|fetch|timeout|timed out|offline/i.test(msg)) {
    return new AuthError('network', 'Could not reach the authentication server. Check your connection.');
  }
  return new AuthError('unknown', msg);
}

function authFailure(e: unknown, isGoogle = false): AuthError {
  if (e instanceof AuthError) return e;
  if (e instanceof Error && e.message === 'cancelled') return new AuthError('cancelled', 'cancelled');
  const rawMessage = e instanceof Error ? e.message : String(e);
  const hint = isGoogle && !/try gmail login/i.test(rawMessage) ? ' Try Gmail login.' : '';
  if (e instanceof Error && /network|fetch|timeout|timed out|offline/i.test(e.message)) {
    const browserOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
    return new AuthError(
      'network',
      browserOnline
        ? `You’re online, but Hallyu’s sign-in service refused the connection from this browser.${hint || ' Try the email sign-in below.'}`
        : `You appear to be offline — try again.${hint}`,
    );
  }
  return new AuthError('unknown', `${rawMessage}${hint}`);
}

/**
 * The last account this device finished provisioning, keyed by the identity's `sub`. Cold start
 * uses it to open the app instantly for a returning member while `register_profile` re-confirms
 * the account in the background — instead of holding the splash for that round trip (which on a
 * weak connection took up to a minute, and offline ended in the recovery screen).
 */
const LAST_USER_KEY = 'hallyu.auth.lastUser.v1';

async function readCachedUser(sub: string): Promise<AuthUser | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { sub?: string; user?: AuthUser };
    if (parsed?.sub !== sub || !parsed.user?.id) return null;
    return parsed.user;
  } catch {
    return null;
  }
}

function writeCachedUser(sub: string, user: AuthUser): void {
  void AsyncStorage.setItem(LAST_USER_KEY, JSON.stringify({ sub, user })).catch(() => {});
}

function clearCachedUser(): void {
  void AsyncStorage.removeItem(LAST_USER_KEY).catch(() => {});
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const [provisioningError, setProvisioningError] = useState<string | null>(null);
  const provisioning = useRef<{ key: string; run: Promise<AuthUser | null> } | null>(null);
  const sessionGeneration = useRef(0);
  const booted = useRef(false);

  const completeBackendProvisioning = useCallback(
    async (identity: RorkAuth.RorkIdentity, preferredName?: string, provider: AuthProviderName = 'google', instant = false) => {
      const generation = sessionGeneration.current;
      const key = `${generation}:${identity.sub}`;
      // Returning member on cold start: open with the cached account now, confirm in the background.
      if (instant) {
        const cached = await readCachedUser(identity.sub);
        if (cached && generation === sessionGeneration.current) {
          setProvisioningError(null);
          setUser(cached);
          setStatus('signedIn');
          markBoot(`auth:instant:${cached.id}`);
          void (async () => {
            try {
              const run = provisionWithRetry(
                () => registerBackendProfile(identity, preferredName, provider),
                () => generation === sessionGeneration.current,
              );
              const next = await run;
              if (generation !== sessionGeneration.current || !next) return;
              writeCachedUser(identity.sub, next);
              setUser((cur) => (cur && cur.id === next.id && cur.handle === next.handle && cur.displayName === next.displayName && cur.avatarUrl === next.avatarUrl ? cur : next));
            } catch (e) {
              if (generation !== sessionGeneration.current) return;
              if ((e instanceof AuthError && e.code === 'credentials') || isUnrecoverableJwtError(e)) {
                // The server no longer accepts this session: sign out for real.
                sessionGeneration.current += 1;
                clearCachedUser();
                if (provider === 'google') await RorkAuth.clearStoredTokens().catch(() => {});
                setBackendAccessToken(null);
                setUser(null);
                setProvisioningError(authFailure(e, provider === 'google').message);
                setStatus('signedOut');
                return;
              }
              // Network trouble: stay in the app on cached data; the next launch or refresh retries.
              reportError('auth.instant.confirm', e);
            }
          })();
          return cached;
        }
      }
      try {
        let run = provisioning.current?.key === key ? provisioning.current.run : null;
        if (!run) {
          // register_profile is idempotent, so transient edge/network failures are safe to retry in
          // the original action.
          const provisionFn = () => registerBackendProfile(identity, preferredName, provider);
          run = provisionWithRetry(
            provisionFn,
            () => generation === sessionGeneration.current,
          );
          provisioning.current = { key, run };
          const clear = () => {
            if (provisioning.current?.run === run) provisioning.current = null;
          };
          void run.then(clear, clear);
        }
        const next = await run;
        if (generation !== sessionGeneration.current) throw new AuthError('cancelled', 'cancelled');
        if (!next) throw new AuthError('unknown', 'Account setup is unavailable in this build.');
        setProvisioningError(null);
        setUser(next);
        setStatus('signedIn');
        writeCachedUser(identity.sub, next);
        markBoot(`auth:profile-ready:${next.id}`);
        return next;
      } catch (e) {
        if (generation !== sessionGeneration.current) throw new AuthError('cancelled', 'cancelled');
        const failure = authFailure(e, provider === 'google');
        setUser(null);
        if (failure.code === 'credentials' || isUnrecoverableJwtError(e)) {
          if (provider === 'google') {
            await RorkAuth.clearStoredTokens().catch(() => {});
          }
          setBackendAccessToken(null);
          setProvisioningError(failure.message);
          setStatus('signedOut');
          throw failure;
        }
        setProvisioningError(failure.message);
        setStatus('recovery');
        throw failure;
      }
    },
    [],
  );

  const restoreSession = useCallback(async (): Promise<boolean> => {
    if (!supabase) return false;
    try {
      // 1. Check Rork Auth tokens (Google)
      const stored = await RorkAuth.readStoredTokens();
      let tokens = stored;
      if (tokens && !RorkAuth.identityFromAccessToken(tokens.accessToken)) {
        tokens = await RorkAuth.refreshAccessToken();
      }
      if (tokens) {
        const identity = RorkAuth.identityFromAccessToken(tokens.accessToken);
        if (identity) {
          try {
            setBackendAccessToken(tokens.accessToken);
            await completeBackendProvisioning(identity, undefined, 'google');
            return true;
          } catch (err) {
            if (isUnrecoverableJwtError(err) || (err instanceof AuthError && err.code === 'credentials')) {
              await RorkAuth.clearStoredTokens().catch(() => {});
              setBackendAccessToken(null);
              setProvisioningError(null);
            } else {
              throw err;
            }
          }
        }
      }

      // 2. Check Supabase GoTrue session (Email/Password or Supabase Google OAuth)
      if (supabaseAuth) {
        const { data } = await supabaseAuth.auth.getSession();
        const session = data.session;
        if (session?.access_token && session.user?.id) {
          setBackendAccessToken(session.access_token);
          const { identity, preferredName } = supabaseIdentityFromUser(session.user);
          const provider = detectSupabaseProvider(session.user as { app_metadata?: Record<string, unknown>; identities?: { provider?: string }[] });
          await completeBackendProvisioning(identity, preferredName, provider);
          return true;
        }
      }
      return false;
    } catch {
      return false;
    }
  }, [completeBackendProvisioning]);

  // Boot: restore Rork Google session OR Supabase Email session; fallback to device-local if no backend.
  useEffect(() => {
    if (booted.current) return;
    booted.current = true;

    // Keep lib/api/client.ts's ensureBackendSessionToken able to recover a lapsed Rork OR GoTrue token.
    setBackendTokenRefresher(async () => {
      const next = await RorkAuth.refreshAccessToken();
      if (next) return next.accessToken;

      const rorkStored = await RorkAuth.readStoredTokens();
      if (supabaseAuth && !rorkStored) {
        const { data, error } = await supabaseAuth.auth
          .refreshSession()
          .catch(() => ({ data: { session: null }, error: { message: 'network error' } }));
        if (data.session?.access_token) return data.session.access_token;

        // Preserve signedIn state if a GoTrue session exists and failure was transient offline/network.
        const current = await supabaseAuth.auth.getSession().catch(() => ({ data: { session: null } }));
        const hasSupabaseSession = Boolean(current.data.session?.user?.id);
        const transientOffline = Boolean(
          error && /network|fetch|timeout|timed out|offline|failed to fetch/i.test(error.message ?? ''),
        );
        if (hasSupabaseSession && transientOffline) {
          return null;
        }
      }

      if (!rorkStored) {
        sessionGeneration.current += 1;
        setBackendAccessToken(null);
        setUser(null);
        setStatus((current) => (current === 'guest' ? current : 'signedOut'));
      }
      return null;
    });

    if (!supabase) {
      (async () => {
        try {
          const local = await readLocalAccount();
          if (local) {
            setUser(local);
            setStatus('signedIn');
            markBoot('auth:local-account');
            return;
          }
          setStatus((await AsyncStorage.getItem(GUEST_KEY)) === '1' ? 'guest' : 'signedOut');
          markBoot('auth:no-session');
        } catch (e) {
          reportError('auth.boot', e);
          markBoot('auth:boot-failed');
          setStatus('signedOut');
        }
      })();
      return;
    }

    void (async () => {
      try {
        const stored = await RorkAuth.readStoredTokens();
        let tokens = stored;
        if (tokens && !RorkAuth.identityFromAccessToken(tokens.accessToken)) {
          tokens = await RorkAuth.refreshAccessToken();
        }
        if (tokens) {
          const identity = RorkAuth.identityFromAccessToken(tokens.accessToken);
          if (!identity) {
            await RorkAuth.clearStoredTokens();
          } else {
            try {
              setBackendAccessToken(tokens.accessToken);
              await completeBackendProvisioning(identity, undefined, 'google', true);
              markBoot('auth:session-restored');
              return;
            } catch (err) {
              if (isUnrecoverableJwtError(err) || (err instanceof AuthError && err.code === 'credentials')) {
                await RorkAuth.clearStoredTokens().catch(() => {});
                setBackendAccessToken(null);
                setProvisioningError(null);
              } else {
                throw err;
              }
            }
          }
        } else if (stored) {
          // Stale expired Rork tokens should not trap an email member in recovery; clear if online.
          const browserOnline = typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean' ? navigator.onLine : true;
          if (!browserOnline) {
            setProvisioningError('Your saved session could not be refreshed. Retry when you are back online.');
            setStatus('recovery');
            markBoot('auth:session-refresh-pending');
            return;
          }
          await RorkAuth.clearStoredTokens().catch(() => {});
        }

        // No Rork session — check Supabase GoTrue session (Email/Password or Google OAuth).
        if (supabaseAuth) {
          const { data } = await supabaseAuth.auth.getSession();
          const session = data.session;
          if (session?.access_token && session.user?.id) {
            setBackendAccessToken(session.access_token);
            const { identity, preferredName } = supabaseIdentityFromUser(session.user);
            const provider = detectSupabaseProvider(session.user as { app_metadata?: Record<string, unknown>; identities?: { provider?: string }[] });
            await completeBackendProvisioning(identity, preferredName, provider, true);
            markBoot(provider === 'google' ? 'auth:google-session-restored' : 'auth:email-session-restored');
            return;
          }
        }

        setStatus((await AsyncStorage.getItem(GUEST_KEY)) === '1' ? 'guest' : 'signedOut');
        markBoot('auth:no-session');
      } catch (e) {
        reportError('auth.boot.session', e);
        markBoot('auth:boot-failed');
        const failure = authFailure(e, true);
        if (failure.code === 'network') {
          setProvisioningError('Your saved session could not be restored while offline. Retry when you are back online.');
          setStatus('recovery');
        } else if (failure.code === 'unknown') {
          setProvisioningError(failure.message);
          setStatus('recovery');
        } else {
          setProvisioningError(null);
          setStatus('signedOut');
        }
      }
    })();

    // Keep GoTrue email sessions synced on token refresh or password recovery events.
    const sub = supabaseAuth?.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryPending(true);
      }
      if (session?.access_token && (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')) {
        setBackendAccessToken(session.access_token);
      }
    });
    return () => {
      sub?.data.subscription.unsubscribe();
    };
  }, [completeBackendProvisioning]);

  const signInWithGoogle = useCallback(async (preferredName?: string) => {
    setProvisioningError(null);
    try {
      // Google sign-in goes through Supabase Auth so every account lives in the Supabase
      // project (visible under Authentication → Users). Rork Auth is only used when a build
      // explicitly opts back in with EXPO_PUBLIC_GOOGLE_AUTH_PROVIDER=rork, or when this build
      // has no Supabase client at all.
      const preferRork = process.env.EXPO_PUBLIC_GOOGLE_AUTH_PROVIDER === 'rork' || !supabaseAuth;
      if (preferRork && RorkAuth.rorkAuthConfigured()) {
        const identity = await RorkAuth.startGoogleSignIn();
        sessionGeneration.current += 1;
        setBackendAccessToken((await RorkAuth.readStoredTokens())?.accessToken ?? null);
        await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
        await completeBackendProvisioning(identity, preferredName, 'google');
        track('auth.signin', { provider: 'google' });
        return;
      }

      const { identity, accessToken, preferredName: metaName } = await startSupabaseGoogleSignIn();
      await RorkAuth.clearStoredTokens().catch(() => {});
      sessionGeneration.current += 1;
      setBackendAccessToken(accessToken);
      await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
      await completeBackendProvisioning(identity, preferredName || metaName, 'google');
      track('auth.signin', { provider: 'google' });
    } catch (e) {
      throw authFailure(e, true);
    }
  }, [completeBackendProvisioning]);

  const retryProfileProvisioning = useCallback(async () => {
    try {
      const stored = await RorkAuth.readStoredTokens();
      let tokens = stored;
      if (tokens && !RorkAuth.identityFromAccessToken(tokens.accessToken)) {
        tokens = await RorkAuth.refreshAccessToken();
      }
      if (tokens) {
        const identity = RorkAuth.identityFromAccessToken(tokens.accessToken);
        if (!identity) {
          await RorkAuth.clearStoredTokens();
          setBackendAccessToken(null);
          setUser(null);
          setStatus('signedOut');
          throw new AuthError('credentials', 'Your saved Google session is invalid. Try Gmail login or email sign-in.');
        }
        setBackendAccessToken(tokens.accessToken);
        await completeBackendProvisioning(identity, undefined, 'google');
        markBoot('auth:provision-retried');
        return;
      }

      if (supabaseAuth) {
        const { data } = await supabaseAuth.auth.getSession();
        if (data.session?.access_token && data.session.user?.id) {
          setBackendAccessToken(data.session.access_token);
          const { identity, preferredName } = supabaseIdentityFromUser(data.session.user);
          const provider = detectSupabaseProvider(data.session.user as { app_metadata?: Record<string, unknown>; identities?: { provider?: string }[] });
          await completeBackendProvisioning(identity, preferredName, provider);
          markBoot('auth:provision-retried');
          return;
        }
      }

      if (stored) {
        setStatus('recovery');
        throw new AuthError('network', 'Your session could not be refreshed. Check your connection and retry account setup.');
      }
      sessionGeneration.current += 1;
      setBackendAccessToken(null);
      setUser(null);
      setStatus('signedOut');
      throw new AuthError('credentials', 'Your session has expired. Try Gmail login or sign in with email.');
    } catch (e) {
      throw authFailure(e, true);
    }
  }, [completeBackendProvisioning]);

  const signIn = useCallback(async (email: string, password: string) => {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) throw new AuthError('credentials', 'Enter the email address you signed up with.');
    if (password.length < MIN_PASSWORD) throw new AuthError('credentials', 'Your password is at least 6 characters.');

    setProvisioningError(null);
    await RorkAuth.clearStoredTokens().catch(() => {});

    if (!supabase || !supabaseAuth) {
      // Device-local fallback (no backend in this build).
      const stored = await readLocalAccount();
      const next: AuthUser =
        stored && stored.email === address && stored.provider === 'email'
          ? stored
          : { id: idFor(address), email: address, displayName: displayNameFor(address), handle: handleFrom(address), emailVerified: true, provider: 'email' };
      await writeLocalAccount(next);
      await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
      setUser(next);
      setStatus('signedIn');
      track('auth.signin', { provider: next.provider });
      return;
    }

    const { data, error } = await supabaseAuth.auth.signInWithPassword({ email: address, password });
    if (error) throw mapSupabaseEmailError(error);
    const session = data.session;
    const authUser = data.user ?? session?.user;
    if (!session?.access_token || !authUser?.id) {
      throw new AuthError('credentials', 'No active session returned. Sign in with your email and password.');
    }

    sessionGeneration.current += 1;
    setBackendAccessToken(session.access_token);
    await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
    const meta = (authUser.user_metadata ?? {}) as Record<string, unknown>;
    const metaName =
      (typeof meta.display_name === 'string' && meta.display_name) ||
      (typeof meta.full_name === 'string' && meta.full_name) ||
      undefined;
    await completeBackendProvisioning(
      { sub: authUser.id, email: authUser.email ?? address, name: metaName },
      metaName,
      'email',
    );
    track('auth.signin', { provider: 'email' });
  }, [completeBackendProvisioning]);

  const signUp = useCallback(async (email: string, password: string, displayName: string) => {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) throw new AuthError('unknown', 'That email address does not look right.');
    if (password.length < MIN_PASSWORD) throw new AuthError('weak_password', 'Use at least 6 characters.');
    const name = displayName.trim() || displayNameFor(address);

    setProvisioningError(null);
    await RorkAuth.clearStoredTokens().catch(() => {});

    if (!supabase || !supabaseAuth) {
      const handle = handleFrom(address, name);
      const next: AuthUser = { id: idFor(address), email: address, displayName: name, handle, emailVerified: true, provider: 'email' };
      await writeLocalAccount(next);
      await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
      setUser(next);
      setStatus('signedIn');
      track('auth.signup', { provider: 'email' });
      return 'signedIn' as const;
    }

    const { data, error } = await supabaseAuth.auth.signUp({
      email: address,
      password,
      options: {
        data: { display_name: name, full_name: name },
        emailRedirectTo: authRedirectUrl(),
      },
    });
    if (error) throw mapSupabaseEmailError(error);

    if (data.session?.access_token && data.user?.id) {
      sessionGeneration.current += 1;
      setBackendAccessToken(data.session.access_token);
      await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
      await completeBackendProvisioning(
        { sub: data.user.id, email: data.user.email ?? address, name },
        name,
        'email',
      );
      track('auth.signup', { provider: 'email' });
      return 'signedIn' as const;
    }

    track('auth.signup', { provider: 'email', verify: true });
    return 'verify' as const;
  }, [completeBackendProvisioning]);

  const sendReset = useCallback(async (email: string) => {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) throw new AuthError('unknown', 'That email address does not look right.');
    if (!supabase || !supabaseAuth) throw new AuthError('unknown', NO_MAIL);
    const { error } = await supabaseAuth.auth.resetPasswordForEmail(address, {
      redirectTo: authRedirectUrl(),
    });
    if (error) throw mapSupabaseEmailError(error);
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (password.length < MIN_PASSWORD) throw new AuthError('weak_password', 'Use at least 6 characters.');
    if (!supabase || !supabaseAuth) throw new AuthError('unknown', 'Password changes aren’t available yet — this account is stored on this device only.');
    const { error } = await supabaseAuth.auth.updateUser({ password });
    if (error) throw mapSupabaseEmailError(error);
    setRecoveryPending(false);
  }, []);

  const resendVerification = useCallback(async (email: string) => {
    const address = email.trim().toLowerCase();
    if (!address.includes('@')) throw new AuthError('unknown', 'That email address does not look right.');
    if (!supabase || !supabaseAuth) throw new AuthError('unknown', NO_MAIL);
    const { error } = await supabaseAuth.auth.resend({
      type: 'signup',
      email: address,
      options: { emailRedirectTo: authRedirectUrl() },
    });
    if (error) throw mapSupabaseEmailError(error);
  }, []);

  const continueAsGuest = useCallback(() => {
    sessionGeneration.current += 1;
    if (supabase) {
      setBackendAccessToken(null);
      void RorkAuth.clearStoredTokens();
      void supabaseAuth?.auth.signOut({ scope: 'local' }).catch(() => {});
    }
    setProvisioningError(null);
    AsyncStorage.setItem(GUEST_KEY, '1').catch(() => {});
    setUser(null);
    setStatus('guest');
    track('auth.guest');
  }, []);

  const signOut = useCallback(async () => {
    sessionGeneration.current += 1;
    if (supabase) {
      await RorkAuth.clearStoredTokens().catch((e) => reportError('auth.signOut', e));
      await supabaseAuth?.auth.signOut({ scope: 'local' }).catch((e) => reportError('auth.signOut', e));
      setBackendAccessToken(null);
    }
    await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
    await AsyncStorage.removeItem(ACCOUNT_KEY).catch(() => {});
    clearCachedUser();
    setUser(null);
    setRecoveryPending(false);
    setProvisioningError(null);
    setStatus('signedOut');
  }, []);

  const deleteAccount = useCallback(async () => {
    await performVerifiedAccountDeletion({
      hasRemoteBackend: Boolean(supabase),
      ensureSessionToken: () => ensureBackendSessionToken(),
      rpcDeleteAccount: async () => {
        const res = await supabase!.rpc('delete_account');
        return {
          data: (res.data as { deleted?: boolean } | null) ?? null,
          error: res.error ? { message: res.error.message, code: res.error.code } : null,
        };
      },
      signOutRemote: async () => {
        setBackendAccessToken(null);
        await RorkAuth.clearStoredTokens();
        await supabaseAuth?.auth.signOut({ scope: 'local' }).catch(() => {});
      },
      clearLocalAccountStorage: async () => {
        await AsyncStorage.removeItem(ACCOUNT_KEY).catch(() => {});
        await AsyncStorage.removeItem(GUEST_KEY).catch(() => {});
        clearCachedUser();
      },
      clearLocalSessionState: () => {
        setBackendAccessToken(null);
        setUser(null);
        setStatus('signedOut');
      },
      recordDiagnosticError: (scope, summary) => {
        reportError(scope, new Error(summary));
      },
    });
  }, []);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      recoveryPending,
      provisioningError,
      retryProfileProvisioning,
      restoreSession,
      signInWithGoogle,
      signIn,
      signUp,
      sendReset,
      updatePassword,
      resendVerification,
      continueAsGuest,
      signOut,
      deleteAccount,
      clearRecovery: () => setRecoveryPending(false),
    }),
    [status, user, recoveryPending, provisioningError, retryProfileProvisioning, restoreSession, signInWithGoogle, signIn, signUp, sendReset, updatePassword, resendVerification, continueAsGuest, signOut, deleteAccount],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside AuthProvider');
  return v;
}


