export interface WebVersionManifest {
  app?: string;
  version?: string;
  commit?: string;
  commitShort?: string;
  builtAt?: string;
  swBuildId?: string;
  entryBundles?: string[];
}

export interface WebBuildFingerprint {
  version?: string | null;
  commit?: string | null;
  builtAt?: string | null;
  swBuildId?: string | null;
  entryBundles?: string[];
}

export const WEB_POLL_INTERVAL_MS = 5 * 60_000;
export const ANDROID_CHECK_INTERVAL_MS = 15 * 60_000;
export const MIN_RELOAD_COOLDOWN_MS = 30_000;

/**
 * Pure comparator: returns true when `remote` describes a newer/different deployed web build than `current`.
 * Never returns true on missing/unparseable metadata so offline fallback never causes spurious reloads.
 */
export function isNewerWebVersion(
  current: WebBuildFingerprint | null | undefined,
  remote: WebVersionManifest | null | undefined,
): boolean {
  if (!current || !remote) return false;

  const curSw = (current.swBuildId ?? '').trim();
  const remSw = (remote.swBuildId ?? '').trim();
  if (curSw && remSw && curSw !== 'unknown' && remSw !== 'unknown' && curSw !== remSw) {
    return true;
  }

  const curCommit = (current.commit ?? '').trim();
  const remCommit = (remote.commit ?? '').trim();
  if (
    curCommit &&
    remCommit &&
    curCommit !== 'unknown' &&
    remCommit !== 'unknown' &&
    curCommit !== remCommit
  ) {
    return true;
  }

  const curBuilt = (current.builtAt ?? '').trim();
  const remBuilt = (remote.builtAt ?? '').trim();
  if (curBuilt && remBuilt) {
    const curMs = Date.parse(curBuilt);
    const remMs = Date.parse(remBuilt);
    if (Number.isFinite(curMs) && Number.isFinite(remMs) && remMs > curMs + 1000) {
      return true;
    }
  }

  const curBundles = (current.entryBundles ?? []).filter(Boolean);
  const remBundles = (remote.entryBundles ?? []).filter(Boolean);
  if (curBundles.length > 0 && remBundles.length > 0) {
    const curSet = new Set(curBundles);
    const changed = remBundles.some((b) => !curSet.has(b));
    if (changed) return true;
  }

  return false;
}

/**
 * Pure safety gate: avoids interrupting active video exports/uploads and prevents reload loops.
 */
export function shouldDeferAutoReload(opts: {
  isBusy: boolean;
  nowMs: number;
  lastReloadAttemptMs: number;
  minCooldownMs?: number;
}): boolean {
  if (opts.isBusy) return true;
  const cooldown = opts.minCooldownMs ?? MIN_RELOAD_COOLDOWN_MS;
  if (opts.lastReloadAttemptMs > 0 && opts.nowMs - opts.lastReloadAttemptMs < cooldown) {
    return true;
  }
  return false;
}

/**
 * Pure throttle check for automatic background Android APK checks.
 */
export function shouldRunAndroidAutoCheck(opts: {
  nowMs: number;
  lastCheckMs: number;
  isMandatory?: boolean;
  minIntervalMs?: number;
}): boolean {
  if (opts.isMandatory) return true;
  if (!opts.lastCheckMs || opts.lastCheckMs <= 0) return true;
  const interval = opts.minIntervalMs ?? ANDROID_CHECK_INTERVAL_MS;
  return opts.nowMs - opts.lastCheckMs >= interval;
}

export const OTA_RESUME_MIN_BACKGROUND_MS = 10_000;
export const OTA_RELOAD_COOLDOWN_MS = 60_000;

/**
 * Pure safety gate: auto-applies a staged native OTA update silently when the user returns to
 * the app after leaving it in the background long enough, without interrupting active tasks or
 * ever looping reloads.
 */
export function shouldAutoApplyOtaOnResume(opts: {
  pendingRestart: boolean;
  autoUpdateEnabled: boolean;
  isBusy: boolean;
  backgroundDurationMs: number;
  nowMs: number;
  lastReloadAttemptMs: number;
  minBackgroundMs?: number;
  minCooldownMs?: number;
}): boolean {
  if (!opts.pendingRestart || !opts.autoUpdateEnabled) return false;
  if (opts.backgroundDurationMs < (opts.minBackgroundMs ?? OTA_RESUME_MIN_BACKGROUND_MS)) {
    return false;
  }
  return !shouldDeferAutoReload({
    isBusy: opts.isBusy,
    nowMs: opts.nowMs,
    lastReloadAttemptMs: opts.lastReloadAttemptMs,
    minCooldownMs: opts.minCooldownMs ?? OTA_RELOAD_COOLDOWN_MS,
  });
}
