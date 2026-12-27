/**
 * Offline outbox — keeps taps instant on weak or dropped connections.
 *
 * Every store write is already applied to the screen first (optimistic) and mirrored to the
 * backend by lib/sync.ts. Before this outbox, a write sent while the network was down waited for
 * its request deadline (15–30s), then rolled the change back with a "not saved" toast — so a like,
 * follow or comment on a bad connection looked broken.
 *
 * Now a write that fails because of the network is parked here instead of rolled back. The outbox
 * replays it as soon as the device is back online (and on a gentle backoff while it is not), in the
 * order the member made the changes. Only network failures are parked: a real server rejection
 * still rolls back immediately, so the screen never claims something the server refused.
 *
 * Replays are safe: reactions, saves, follows, watchlist, preferences and memberships are explicit
 * "set to this value" writes, and posts/comments carry a client-generated id, so a replay of a
 * request the server already accepted ends in a duplicate-key answer, which counts as delivered.
 */
import NetInfo from '@react-native-community/netinfo';
import { AppState as RNAppState, Platform } from 'react-native';
import { isOfflineLikeError } from './api/errors';

export interface OutboxEntry {
  /** Coalescing key: a newer write for the same key replaces the older one (e.g. like → unlike). */
  key: string;
  scope: string;
  run: () => Promise<unknown>;
  /** Called when the entry finally fails for a non-network reason (or ages out). */
  onGiveUp: (error: unknown) => void;
  attempts: number;
  queuedAt: number;
}

const MAX_AGE_MS = 6 * 60 * 60 * 1000;
const MAX_ATTEMPTS = 12;

let online = true;
let queue: OutboxEntry[] = [];
let flushing = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;
const listeners = new Set<() => void>();

function notify(): void {
  for (const fn of Array.from(listeners)) fn();
}

export function subscribeOutbox(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function outboxSize(): number {
  return queue.length;
}

/** Best current knowledge of connectivity (NetInfo on native, navigator.onLine on web). */
export function isDeviceOnline(): boolean {
  return online;
}

function install(): void {
  if (installed) return;
  installed = true;
  try {
    NetInfo.addEventListener((st) => {
      const reachable = Platform.OS === 'web' ? true : st.isInternetReachable !== false;
      const next = st.isConnected !== false && reachable;
      const cameBack = next && !online;
      online = next;
      if (cameBack) scheduleFlush(250);
    });
  } catch {
    /* NetInfo unavailable (tests): stay optimistic */
  }
  try {
    RNAppState.addEventListener('change', (s) => {
      if (s === 'active') scheduleFlush(500);
    });
  } catch {
    /* ignore */
  }
}

function scheduleFlush(ms: number): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, ms);
}

function isDuplicate(e: unknown): boolean {
  const msg = e instanceof Error ? e.message : String((e as { message?: unknown } | null)?.message ?? e ?? '');
  return /duplicate key|23505|already exists/i.test(msg);
}

/** True when a failure should be parked for replay rather than rolled back. */
export function isRetryableNetworkFailure(e: unknown): boolean {
  return !online || isOfflineLikeError(e);
}

/** Park a write for replay. A newer write with the same key replaces the queued one. */
export function enqueue(entry: Omit<OutboxEntry, 'attempts' | 'queuedAt'>): void {
  install();
  queue = queue.filter((q) => q.key !== entry.key);
  queue.push({ ...entry, attempts: 0, queuedAt: Date.now() });
  notify();
  scheduleFlush(online ? 2000 : 15000);
}

/** Drop any queued write for this key (a newer write is being sent directly). */
export function supersede(key: string): void {
  const before = queue.length;
  queue = queue.filter((q) => q.key !== key);
  if (queue.length !== before) notify();
}

export async function flush(): Promise<void> {
  install();
  if (flushing || queue.length === 0) return;
  flushing = true;
  try {
    while (queue.length) {
      const entry = queue[0]!;
      if (Date.now() - entry.queuedAt > MAX_AGE_MS || entry.attempts >= MAX_ATTEMPTS) {
        queue.shift();
        entry.onGiveUp(new Error('Could not send this change after several tries'));
        notify();
        continue;
      }
      try {
        entry.attempts += 1;
        await entry.run();
        queue.shift();
        notify();
      } catch (e) {
        if (isDuplicate(e)) {
          queue.shift();
          notify();
          continue;
        }
        if (isRetryableNetworkFailure(e)) {
          // Still offline: back off (5s, 10s, 20s … capped at 2 min) and keep the order.
          scheduleFlush(Math.min(120_000, 5000 * 2 ** Math.min(entry.attempts - 1, 5)));
          return;
        }
        queue.shift();
        entry.onGiveUp(e);
        notify();
      }
    }
  } finally {
    flushing = false;
  }
}

install();
