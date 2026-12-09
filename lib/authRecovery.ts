/**
 * Pure classification helpers for backend profile provisioning & OAuth recovery.
 * Zero React Native side effects — unit-testable with `node:test`.
 */

const JWT_REJECTION_RE =
  /pgrst301|no suitable key|wrong key type|invalid jwt|jwt expired|jwks|signature verification|bad_jwt|active authenticated profile required|401/i;

const NETWORK_ERROR_RE = /network|fetch|timeout|timed out|offline|failed to fetch|connection refused/i;

export function errorTextOf(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object') {
    const rec = err as { message?: unknown; code?: unknown; details?: unknown };
    const parts = [rec.code, rec.message, rec.details].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    if (parts.length > 0) return parts.join(' ');
  }
  return String(err ?? '');
}

/**
 * True when PostgREST/Supabase rejected the caller's token itself (e.g. Rork RSA token sent to
 * a Supabase project expecting its own ES256 JWKS). Retrying the same token will never succeed.
 */
export function isUnrecoverableJwtError(err: unknown): boolean {
  return JWT_REJECTION_RE.test(errorTextOf(err));
}

export function isTransientNetworkError(err: unknown): boolean {
  return NETWORK_ERROR_RE.test(errorTextOf(err));
}

export function formatProvisioningFailureMessage(err: unknown, provider: 'google' | 'email', browserOnline = true): {
  code: 'credentials' | 'network' | 'unknown';
  message: string;
} {
  if (isUnrecoverableJwtError(err)) {
    if (provider === 'google') {
      return {
        code: 'credentials',
        message:
          'Google sign-in returned a token that this database does not accept yet. Sign in with your email and password below.',
      };
    }
    return {
      code: 'credentials',
      message: 'Your sign-in session could not be verified. Sign in again with your email and password.',
    };
  }

  if (isTransientNetworkError(err)) {
    return {
      code: 'network',
      message: browserOnline
        ? 'Sign-in succeeded, but Hallyu could not reach the database from this browser. Retry setup or sign in with email.'
        : 'Sign-in succeeded, but Hallyu could not finish your account setup while offline. Retry when you are back online.',
    };
  }

  return {
    code: 'unknown',
    message: 'Sign-in succeeded, but Hallyu could not finish your account setup. Retry setup or sign in with email below.',
  };
}
