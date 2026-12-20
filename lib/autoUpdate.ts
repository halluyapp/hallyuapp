import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import {
  checkForAppUpdate,
  preDownloadAndVerifyApk,
  type UpdateCheckResult,
} from './appUpdater';
import {
  isNewerWebVersion,
  shouldAutoApplyOtaOnResume,
  shouldDeferAutoReload,
  shouldRunAndroidAutoCheck,
  WEB_POLL_INTERVAL_MS,
  type WebBuildFingerprint,
  type WebVersionManifest,
} from './autoUpdateLogic';

export {
  isNewerWebVersion,
  shouldDeferAutoReload,
  shouldRunAndroidAutoCheck,
  type WebBuildFingerprint,
  type WebVersionManifest,
};

export interface WebUpdateStatus {
  checking: boolean;
  hasUpdate: boolean;
  pendingReload: boolean;
  current: WebBuildFingerprint;
  remote: WebVersionManifest | null;
  lastCheckedAt: number | null;
}

const WEB_RELOAD_GUARD_KEY = 'hallyu.web.lastAutoReloadAt';
const ANDROID_LAST_AUTO_CHECK_KEY = 'hallyu.android.lastAutoCheckAt.v1';

// ---------- Busy registry (prevents mid-export / mid-upload web reloads) ----------

const busyScopes = new Set<string>();
const busyListeners = new Set<() => void>();

export function markAutoUpdateBusy(scope: string, busy: boolean): void {
  const prev = busyScopes.size;
  if (busy) busyScopes.add(scope);
  else busyScopes.delete(scope);
  if (busyScopes.size !== prev) {
    for (const fn of busyListeners) {
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }
}

export function isAutoUpdateBusy(): boolean {
  return busyScopes.size > 0;
}

export function subscribeAutoUpdateBusy(listener: () => void): () => void {
  busyListeners.add(listener);
  return () => {
    busyListeners.delete(listener);
  };
}

// ---------- Web Auto-Update Controller ----------

function resolveWebBasePath(): string {
  const rawBasePath = (process.env.EXPO_PUBLIC_BASE_PATH ?? '').trim().replace(/\/$/, '');
  return rawBasePath.startsWith('/') ? rawBasePath : '';
}

function readMetaContent(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const el = document.querySelector(`meta[name="${name}"]`);
  const val = el?.getAttribute('content')?.trim();
  return val || null;
}

function readLoadedEntryBundles(): string[] {
  if (typeof document === 'undefined') return [];
  const scripts = Array.from(document.querySelectorAll('script[src]'));
  const names: string[] = [];
  for (const s of scripts) {
    const src = s.getAttribute('src') ?? '';
    const match = src.match(/\/_expo\/static\/js\/web\/([^/?#]+\.js)/);
    if (match?.[1]) names.push(match[1]);
  }
  return names;
}

export function getBundledWebFingerprint(): WebBuildFingerprint {
  return {
    version:
      readMetaContent('hallyu-version') ??
      ((process.env.EXPO_PUBLIC_APP_VERSION ?? '').trim() || null),
    commit:
      readMetaContent('hallyu-commit') ??
      ((process.env.EXPO_PUBLIC_GIT_COMMIT ?? '').trim() || null),
    builtAt:
      readMetaContent('hallyu-built-at') ??
      ((process.env.EXPO_PUBLIC_BUILT_AT ?? '').trim() || null),
    swBuildId: null,
    entryBundles: readLoadedEntryBundles(),
  };
}

export async function fetchLiveWebVersionJson(): Promise<WebVersionManifest | null> {
  if (Platform.OS !== 'web' || typeof fetch !== 'function') return null;
  const basePath = resolveWebBasePath();
  try {
    const res = await fetch(`${basePath}/version.json?t=${Date.now()}`, {
      cache: 'no-store',
      headers: { 'Cache-Control': 'no-cache' },
    });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('json') && !ct.includes('text/plain')) {
      // SPA fallback can return index.html (text/html) if version.json does not exist in dev
      const txt = await res.text();
      if (txt.trim().startsWith('<')) return null;
      return JSON.parse(txt) as WebVersionManifest;
    }
    return (await res.json()) as WebVersionManifest;
  } catch {
    return null;
  }
}

let webStatus: WebUpdateStatus = {
  checking: false,
  hasUpdate: false,
  pendingReload: false,
  current: {},
  remote: null,
  lastCheckedAt: null,
};

const webStatusListeners = new Set<(st: WebUpdateStatus) => void>();

function emitWebStatus(patch: Partial<WebUpdateStatus>): void {
  webStatus = { ...webStatus, ...patch };
  for (const fn of webStatusListeners) {
    try {
      fn(webStatus);
    } catch {
      /* ignore */
    }
  }
}

export function getWebUpdateStatus(): WebUpdateStatus {
  return webStatus;
}

export function subscribeWebUpdateStatus(listener: (st: WebUpdateStatus) => void): () => void {
  webStatusListeners.add(listener);
  listener(webStatus);
  return () => {
    webStatusListeners.delete(listener);
  };
}

function getLastReloadAttemptMs(): number {
  try {
    if (typeof sessionStorage === 'undefined') return 0;
    return Number(sessionStorage.getItem(WEB_RELOAD_GUARD_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}

export async function applyWebUpdateReload(): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  const now = Date.now();
  if (
    shouldDeferAutoReload({
      isBusy: isAutoUpdateBusy(),
      nowMs: now,
      lastReloadAttemptMs: getLastReloadAttemptMs(),
    })
  ) {
    return false;
  }

  try {
    sessionStorage.setItem(WEB_RELOAD_GUARD_KEY, String(now));
  } catch {
    /* ignore */
  }

  // Ask any waiting Service Worker to take control cleanly and clear old asset caches.
  try {
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    }
    if (typeof caches !== 'undefined') {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith('hallyu-assets-')).map((k) => caches.delete(k)),
      );
    }
  } catch {
    /* ignore */
  }

  window.location.reload();
  return true;
}

let activeRegistration: ServiceWorkerRegistration | null = null;
let baselineFingerprint: WebBuildFingerprint | null = null;
let reloadingScheduled = false;

function initBaselineIfNeeded(remote: WebVersionManifest | null): WebBuildFingerprint {
  if (!baselineFingerprint) {
    const bundled = getBundledWebFingerprint();
    baselineFingerprint = {
      version: bundled.version ?? remote?.version ?? null,
      commit: bundled.commit ?? remote?.commit ?? null,
      builtAt: bundled.builtAt ?? remote?.builtAt ?? null,
      swBuildId: bundled.swBuildId ?? remote?.swBuildId ?? null,
      entryBundles:
        bundled.entryBundles && bundled.entryBundles.length > 0
          ? bundled.entryBundles
          : remote?.entryBundles ?? [],
    };
  }
  return baselineFingerprint;
}

export async function checkForWebUpdate(): Promise<WebUpdateStatus> {
  if (Platform.OS !== 'web') return webStatus;
  emitWebStatus({ checking: true });
  try {
    if (activeRegistration) {
      await activeRegistration.update().catch(() => {});
    }
    const remote = await fetchLiveWebVersionJson();
    const base = initBaselineIfNeeded(remote);
    const hasUpdate =
      webStatus.hasUpdate || isNewerWebVersion(base, remote) || Boolean(activeRegistration?.waiting);
    emitWebStatus({
      checking: false,
      hasUpdate,
      current: base,
      remote: remote ?? webStatus.remote,
      lastCheckedAt: Date.now(),
    });
  } catch {
    emitWebStatus({ checking: false, lastCheckedAt: Date.now() });
  }
  return webStatus;
}

export function startWebAutoUpdater(opts: {
  isDev: boolean;
  getAutoUpdateEnabled: () => boolean;
  notifyUpdating: (onManualAction: () => void, autoApplying: boolean) => void;
}): () => void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return () => {};

  let disposed = false;
  let reloadTimer: ReturnType<typeof setTimeout> | null = null;

  const triggerUpdateFlow = () => {
    if (disposed || reloadingScheduled) return;
    emitWebStatus({ hasUpdate: true, pendingReload: true });

    const autoEnabled = opts.getAutoUpdateEnabled();
    if (!autoEnabled) {
      opts.notifyUpdating(() => {
        void applyWebUpdateReload();
      }, false);
      return;
    }

    if (
      shouldDeferAutoReload({
        isBusy: isAutoUpdateBusy(),
        nowMs: Date.now(),
        lastReloadAttemptMs: getLastReloadAttemptMs(),
      })
    ) {
      // If a user is currently exporting a video / rendering, wait cleanly for busy=false.
      return;
    }

    reloadingScheduled = true;
    opts.notifyUpdating(() => {
      void applyWebUpdateReload();
    }, true);
    reloadTimer = setTimeout(() => {
      if (!disposed) {
        void applyWebUpdateReload();
      }
    }, 850);
  };

  const runCheck = async () => {
    if (disposed) return;
    const res = await checkForWebUpdate();
    if (res.hasUpdate && !disposed) {
      triggerUpdateFlow();
    }
  };

  // Service worker lifecycle (production builds only; unregister in dev)
  let onControllerChange: (() => void) | null = null;
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    if (opts.isDev) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => {});
    } else {
      const basePath = resolveWebBasePath();
      const swUrl = `${basePath}/sw.js`;
      const hadControllerAtBoot = Boolean(navigator.serviceWorker.controller);

      onControllerChange = () => {
        if (disposed || !hadControllerAtBoot) return;
        triggerUpdateFlow();
      };
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

      navigator.serviceWorker
        .register(swUrl, { scope: `${basePath}/`, updateViaCache: 'none' })
        .then((reg) => {
          if (disposed) return;
          activeRegistration = reg;

          if (reg.waiting && hadControllerAtBoot) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }

          reg.addEventListener('updatefound', () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener('statechange', () => {
              if (installing.state === 'installed' && navigator.serviceWorker.controller) {
                installing.postMessage({ type: 'SKIP_WAITING' });
              }
            });
          });

          void reg.update().catch(() => {});
        })
        .catch(() => {});
    }
  }

  // Initial check + foreground visibility / focus + periodic background check
  const bootTimer = setTimeout(() => void runCheck(), 1500);
  const pollTimer = setInterval(() => void runCheck(), WEB_POLL_INTERVAL_MS);

  const onVisibility = () => {
    if (document.visibilityState === 'visible') {
      void runCheck();
    }
  };
  const onFocus = () => {
    void runCheck();
  };

  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('focus', onFocus);

  const unsubBusy = subscribeAutoUpdateBusy(() => {
    if (!isAutoUpdateBusy() && webStatus.pendingReload && opts.getAutoUpdateEnabled()) {
      triggerUpdateFlow();
    }
  });

  return () => {
    disposed = true;
    clearTimeout(bootTimer);
    clearInterval(pollTimer);
    if (reloadTimer) clearTimeout(reloadTimer);
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('focus', onFocus);
    unsubBusy();
    if (onControllerChange && typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
    }
  };
}

// ---------- Native Android Background Auto-Check & Stage ----------

let androidCheckInFlight = false;
let notifiedVersionCodeThisSession = 0;

export async function runAndroidAutoUpdateCycle(opts: {
  autoUpdateEnabled: boolean;
  dataSaver: boolean;
  force?: boolean;
  onUpdateReady: (info: UpdateCheckResult, cachedReady: boolean) => void;
}): Promise<UpdateCheckResult | null> {
  if (Platform.OS !== 'android' || androidCheckInFlight) return null;
  if (!opts.autoUpdateEnabled && !opts.force) return null;

  androidCheckInFlight = true;
  try {
    const rawLast = await AsyncStorage.getItem(ANDROID_LAST_AUTO_CHECK_KEY).catch(() => null);
    const lastCheckMs = rawLast ? Number(rawLast) || 0 : 0;
    const nowMs = Date.now();

    if (
      !opts.force &&
      !shouldRunAndroidAutoCheck({
        nowMs,
        lastCheckMs,
      })
    ) {
      return null;
    }

    await AsyncStorage.setItem(ANDROID_LAST_AUTO_CHECK_KEY, String(nowMs)).catch(() => {});
    const res = await checkForAppUpdate();
    if (!res.hasUpdate || !res.selectedArtifact.ok) {
      return res;
    }

    let cachedReady = res.cachedApkReady;
    if (opts.autoUpdateEnabled && !opts.dataSaver && !cachedReady) {
      const staged = await preDownloadAndVerifyApk(res.latest).catch(() => null);
      if (staged && (staged.status === 'ready' || staged.status === 'already_cached')) {
        cachedReady = true;
      }
    }

    if (res.isMandatory || notifiedVersionCodeThisSession < res.latest.versionCode) {
      notifiedVersionCodeThisSession = res.latest.versionCode;
      opts.onUpdateReady(res, cachedReady);
    }

    return res;
  } catch {
    return null;
  } finally {
    androidCheckInFlight = false;
  }
}

// ---------- Native Expo OTA Update Controller (`expo-updates`) ----------

export interface NativeOtaResult {
  enabled: boolean;
  checked: boolean;
  fetched: boolean;
  applied: boolean;
  deferredBusy: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  reason?: string;
}

let otaCheckInFlight = false;
let otaPendingRestart = false;
let lastOtaReloadAttemptMs = 0;

interface ExpoUpdatesLike {
  isEnabled?: boolean;
  channel?: string | null;
  runtimeVersion?: string | null;
  updateId?: string | null;
  isEmbeddedLaunch?: boolean;
  checkForUpdateAsync?: () => Promise<{ isAvailable?: boolean }>;
  fetchUpdateAsync?: () => Promise<{ isNew?: boolean; manifest?: { id?: string } }>;
  reloadAsync?: () => Promise<void>;
}

export interface NativeOtaInfo {
  enabled: boolean;
  channel: string | null;
  runtimeVersion: string | null;
  updateId: string | null;
  isEmbeddedLaunch: boolean | null;
  pendingRestart: boolean;
}

function loadExpoUpdates(): ExpoUpdatesLike | null {
  if (Platform.OS === 'web') return null;
  try {
    // Guarded require so web builds, Node tests, and older APKs without the native module never crash.
    const mod = require('expo-updates') as ExpoUpdatesLike;
    return mod ?? null;
  } catch {
    return null;
  }
}

export function getNativeOtaInfo(): NativeOtaInfo {
  const Updates = loadExpoUpdates();
  if (!Updates?.isEnabled) {
    return {
      enabled: false,
      channel: null,
      runtimeVersion: null,
      updateId: null,
      isEmbeddedLaunch: null,
      pendingRestart: false,
    };
  }
  return {
    enabled: true,
    channel: Updates.channel ?? null,
    runtimeVersion: Updates.runtimeVersion ?? null,
    updateId: Updates.updateId ?? null,
    isEmbeddedLaunch: typeof Updates.isEmbeddedLaunch === 'boolean' ? Updates.isEmbeddedLaunch : null,
    pendingRestart: otaPendingRestart,
  };
}

export function isOtaUpdatePendingRestart(): boolean {
  return otaPendingRestart;
}

export async function applyPendingOtaUpdate(): Promise<boolean> {
  if (Platform.OS === 'web' || isAutoUpdateBusy()) return false;
  const Updates = loadExpoUpdates();
  if (!Updates?.isEnabled || typeof Updates.reloadAsync !== 'function') return false;
  lastOtaReloadAttemptMs = Date.now();
  try {
    await Updates.reloadAsync();
    otaPendingRestart = false;
    return true;
  } catch {
    return false;
  }
}

export async function maybeAutoApplyPendingOtaOnResume(opts: {
  autoUpdateEnabled: boolean;
  backgroundDurationMs: number;
  nowMs?: number;
}): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  const shouldApply = shouldAutoApplyOtaOnResume({
    pendingRestart: otaPendingRestart,
    autoUpdateEnabled: opts.autoUpdateEnabled,
    isBusy: isAutoUpdateBusy(),
    backgroundDurationMs: opts.backgroundDurationMs,
    nowMs: opts.nowMs ?? Date.now(),
    lastReloadAttemptMs: lastOtaReloadAttemptMs,
  });
  if (!shouldApply) return false;
  return applyPendingOtaUpdate();
}

export async function runNativeOtaUpdateCycle(opts: {
  autoUpdateEnabled: boolean;
  dataSaver: boolean;
  force?: boolean;
  onOtaReady?: (info: { updateId: string | null; applyNow: () => Promise<boolean> }) => void;
}): Promise<NativeOtaResult> {
  const base: NativeOtaResult = {
    enabled: false,
    checked: false,
    fetched: false,
    applied: false,
    deferredBusy: false,
    channel: null,
    runtimeVersion: null,
    updateId: null,
  };
  if (Platform.OS === 'web') {
    return { ...base, reason: 'web_platform' };
  }
  if (otaCheckInFlight) {
    return { ...base, reason: 'in_flight' };
  }
  if (!opts.autoUpdateEnabled && !opts.force) {
    return { ...base, reason: 'disabled_by_user' };
  }

  const Updates = loadExpoUpdates();
  if (!Updates?.isEnabled || typeof Updates.checkForUpdateAsync !== 'function') {
    return { ...base, reason: 'ota_not_configured' };
  }

  otaCheckInFlight = true;
  try {
    const channel = Updates.channel ?? null;
    const runtimeVersion = Updates.runtimeVersion ?? null;
    const check = await Updates.checkForUpdateAsync();
    if (!check?.isAvailable) {
      return {
        ...base,
        enabled: true,
        checked: true,
        channel,
        runtimeVersion,
        reason: 'up_to_date',
      };
    }

    if (opts.dataSaver && !opts.force) {
      return {
        ...base,
        enabled: true,
        checked: true,
        channel,
        runtimeVersion,
        reason: 'deferred_data_saver',
      };
    }

    if (typeof Updates.fetchUpdateAsync !== 'function') {
      return { ...base, enabled: true, checked: true, channel, runtimeVersion, reason: 'fetch_unavailable' };
    }

    const fetched = await Updates.fetchUpdateAsync();
    if (!fetched?.isNew) {
      return {
        ...base,
        enabled: true,
        checked: true,
        channel,
        runtimeVersion,
        reason: 'already_staged',
      };
    }

    const updateId = fetched.manifest?.id ?? null;
    otaPendingRestart = true;
    // Never reload mid-compose, mid-edit, mid-upload, mid-export, or mid-DM.
    // Downloaded OTA bundles automatically activate on the next cold launch as well.
    const deferredBusy = isAutoUpdateBusy();
    opts.onOtaReady?.({
      updateId,
      applyNow: applyPendingOtaUpdate,
    });

    return {
      ...base,
      enabled: true,
      checked: true,
      fetched: true,
      applied: false,
      deferredBusy,
      channel,
      runtimeVersion,
      updateId,
      reason: deferredBusy ? 'staged_waiting_idle' : 'staged_ready_to_apply',
    };
  } catch (err) {
    return {
      ...base,
      enabled: true,
      checked: true,
      reason: err instanceof Error ? err.message.slice(0, 120) : 'ota_check_failed',
    };
  } finally {
    otaCheckInFlight = false;
  }
}
