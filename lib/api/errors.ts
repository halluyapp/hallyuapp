export type BackendReadErrorKind = 'signed_out' | 'offline' | 'api_error' | 'malformed';

/**
 * Typed read error distinguishing signed-out, offline/network, backend API/RPC errors,
 * and malformed server payloads from a valid empty result (`[]` or `null`).
 */
export class BackendReadError extends Error {
  readonly kind: BackendReadErrorKind;
  readonly code?: string;

  constructor(kind: BackendReadErrorKind, message: string, code?: string) {
    super(message);
    this.name = 'BackendReadError';
    this.kind = kind;
    this.code = code;
  }
}

export function isOfflineLikeError(err: unknown): boolean {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  return /network|fetch|timeout|timed out|offline|failed to fetch|econnrefused|econnreset|connection reset|enotfound/i.test(msg);
}

export function classifyReadError(err: unknown): BackendReadErrorKind {
  if (err instanceof BackendReadError) return err.kind;
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? '')
        : String(err ?? '');
  if (isOfflineLikeError(err)) return 'offline';
  if (/jwt|not authenticated|sign in|auth/i.test(msg)) return 'signed_out';
  return 'api_error';
}

export function toUiErrorKind(err: unknown): 'network' | 'forbidden' | 'server' | 'unknown' {
  if (err instanceof BackendReadError) {
    if (err.kind === 'offline') return 'network';
    if (err.kind === 'signed_out') return 'forbidden';
    return 'server';
  }
  if (isOfflineLikeError(err)) return 'network';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/permission|forbidden|unauthorized|staff|401|403/i.test(msg)) return 'forbidden';
  if (/5\d\d|rpc|schema|malformed/i.test(msg)) return 'server';
  return 'unknown';
}
