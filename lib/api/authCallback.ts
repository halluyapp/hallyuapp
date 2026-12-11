/**
 * The signup-verification deep link.
 *
 * Supabase emails a link to `hallyu://auth/callback`. The app is opened by that link — cold start
 * (the app is not running) or warm start (it is) — and the tokens in the URL are the ONLY thing
 * that turns "account created, check your email" into a real session.
 *
 * The client is built with `detectSessionInUrl: false` (lib/api/client.ts), which is correct for a
 * native app: supabase-js's own URL parsing is web-shaped and cannot be relied on here. That also
 * means nothing consumes the URL unless this module does, and a callback route that just redirects
 * home silently drops the session — which is exactly the "dead page after verification" failure.
 * So the URL is parsed here, explicitly, for both shapes Supabase can send:
 *
 *   PKCE      hallyu://auth/callback?code=…            → exchangeCodeForSession
 *   implicit  hallyu://auth/callback#access_token=…    → setSession
 *
 * Both cold start (the route mounts with the URL already in it) and warm start (expo-router pushes
 * the route when the link arrives) go through this same path.
 */
import { setBackendAccessToken, supabaseAuth } from './client';
import { completePendingRorkRedirect, hasPendingRorkRedirect, readStoredTokens } from '../rorkAuth';
import { parseAuthCallback, type CallbackKind, type ParsedCallback } from '../authCallbackParse';

export { parseAuthCallback, type CallbackKind, type ParsedCallback };

export type CallbackResult =
  | { ok: true; recovery: boolean; provider: 'email' | 'google'; closePopup?: boolean }
  | { ok: false; message: string };

const SUPABASE_PENDING_KEY = 'hallyu.supabase.pending_oauth.v1';
const SUPABASE_CALLBACK_CHANNEL = 'hallyu_supabase_auth_callback';
const SUPABASE_CALLBACK_STORAGE = 'hallyu.supabase.auth_callback_url.v1';

function detectSupabaseProvider(user: {
  app_metadata?: Record<string, unknown>;
  identities?: { provider?: string }[];
} | null | undefined): 'email' | 'google' {
  if (!user) return 'email';
  if (user.app_metadata?.provider === 'google') return 'google';
  if (Array.isArray(user.identities) && user.identities.some((i) => i?.provider === 'google')) return 'google';
  return 'email';
}

function hasPendingSupabasePopupOAuth(): boolean {
  try {
    if (typeof window === 'undefined' || !window.opener || window.opener === window) return false;
    const raw = window.localStorage?.getItem(SUPABASE_PENDING_KEY);
    if (!raw) return false;
    const at = Number(raw);
    return Number.isFinite(at) && Date.now() - at < 10 * 60_000;
  } catch {
    return false;
  }
}

function handoffSupabasePopupToOpener(url: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.opener?.postMessage({ type: 'supabase_auth_callback', url }, window.location?.origin || '*');
  } catch {
    // Ignore cross-origin opener restriction
  }
  try {
    if (typeof BroadcastChannel === 'function') {
      const ch = new BroadcastChannel(SUPABASE_CALLBACK_CHANNEL);
      ch.postMessage({ type: 'supabase_auth_callback', url });
      ch.close();
    }
  } catch {
    // Ignore
  }
  try {
    window.localStorage?.setItem(SUPABASE_CALLBACK_STORAGE, JSON.stringify({ url, at: Date.now() }));
  } catch {
    // Ignore
  }
}

/**
 * Consume the callback URL and establish the session (for either Google OAuth or Email sign-up/reset).
 */
export async function consumeAuthCallback(
  url: string,
  options: { allowPopupHandoff?: boolean } = {},
): Promise<CallbackResult> {
  if (!supabaseAuth) return { ok: false, message: 'This build has no backend, so there is no session to restore.' };
  const parsed = parseAuthCallback(url);
  if (!parsed) return { ok: false, message: 'That link is not a Hallyu sign-in link.' };
  if (parsed.kind === 'unsupported') {
    if (parsed.error === 'no_tokens') {
      return { ok: false, message: `${parsed.errorDescription ?? 'That link is missing its session information.'} Try Gmail login.` };
    }
    if (parsed.recovery && parsed.error === 'recovery_link_expired') {
      return { ok: false, message: 'That password-reset link has expired. Ask for a new one.' };
    }
    return {
      ok: false,
      message: `${parsed.errorDescription ?? `The link could not be used (${parsed.error}).`} Try Gmail login.`,
    };
  }

  // Handle Google OAuth redirect (custom rork- scheme, pending Rork PKCE, or Rork popup callback under partitioned storage).
  const isPopupWindow = typeof window !== 'undefined' && Boolean(window.opener && window.opener !== window);
  const isRorkCallbackCode = Boolean(
    parsed.code &&
    !parsed.recovery &&
    (parsed.isRorkScheme ||
      hasPendingRorkRedirect() ||
      (options.allowPopupHandoff !== false && isPopupWindow && !hasPendingSupabasePopupOAuth())),
  );
  if (parsed.code && isRorkCallbackCode) {
    try {
      const identity = await completePendingRorkRedirect(parsed.code);
      if (identity) {
        const tokens = await readStoredTokens();
        if (tokens?.accessToken) {
          setBackendAccessToken(tokens.accessToken);
        }
      }
      return { ok: true, recovery: false, provider: 'google', closePopup: isPopupWindow };
    } catch (e) {
      return {
        ok: false,
        message: e instanceof Error ? e.message : 'Google sign-in redirect failed. Try Gmail login.',
      };
    }
  }

  // If this callback landed inside a Supabase Google OAuth popup opened by our main tab,
  // hand the raw PKCE callback URL back to the opener that owns the code verifier.
  if (options.allowPopupHandoff !== false && !parsed.recovery && hasPendingSupabasePopupOAuth()) {
    handoffSupabasePopupToOpener(url);
    return { ok: true, recovery: false, provider: 'google', closePopup: true };
  }

  // Handle Supabase GoTrue OAuth, Email verification, or Password recovery callback.
  try {
    const { error } = parsed.code
      ? await supabaseAuth.auth.exchangeCodeForSession(parsed.code)
      : await supabaseAuth.auth.setSession({ access_token: parsed.accessToken!, refresh_token: parsed.refreshToken! });
    if (error) return { ok: false, message: `${error.message}. Try Gmail login.` };
    const { data } = await supabaseAuth.auth.getSession();
    if (!data.session) return { ok: false, message: 'The link was accepted but no session was created. Sign in to continue or try Gmail login.' };
    setBackendAccessToken(data.session.access_token);
    const provider = detectSupabaseProvider(data.session.user as { app_metadata?: Record<string, unknown>; identities?: { provider?: string }[] });
    return { ok: true, recovery: Boolean(parsed.recovery), provider };
  } catch (e) {
    return { ok: false, message: e instanceof Error ? e.message : 'The sign-in link could not be completed. Try Gmail login.' };
  }
}