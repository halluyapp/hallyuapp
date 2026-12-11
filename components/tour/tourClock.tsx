/**
 * Central deterministic timeline engine for the Hallyu cinematic tour.
 *
 * A single requestAnimationFrame loop walks `tourScript.ts` and owns ALL time:
 * scene boundaries, cue flips, camera pushes, caption windows, typing, scrolling.
 * Nothing else in the tour schedules timers, so pause / resume / restart / seek /
 * interrupted playback stay leak-free and reproducible.
 *
 * Subscription model (no per-frame React renders):
 *   • boundary subs — fire only when the scene index or active-cue count changes
 *   • frame subs    — fire every frame with (localMs, sceneIndex, elapsed) for
 *                     imperative Animated.Value drivers (scroll, camera, fades)
 *   • tick subs     — throttled re-renders (typing, progress bar, captions)
 */
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import { useReduceMotion } from '../../lib/hooks';
import {
  cueCountAt,
  sceneIndexAt,
  SCENE_STARTS,
  TOTAL_DURATION_MS,
  TOUR_SCENES,
  TourScene,
} from './tourScript';

export type TourFrameCb = (localMs: number, sceneIndex: number, elapsedMs: number) => void;

export interface TourClockApi {
  /** Current scene index (state — re-renders consumers when it changes). */
  sceneIndex: number;
  /** Monotonic boundary version: bumps on scene change or cue flip. */
  beat: number;
  playing: boolean;
  ended: boolean;
  reduceMotion: boolean;
  scene: TourScene;
  /** Fresh local time — call during render (after a tick/beat re-render). */
  getLocalMs(): number;
  /** Fresh total elapsed time. */
  getElapsedMs(): number;
  /** Whether a cue of the current scene is active. Always reads live clock state. */
  on(cueId: string): boolean;
  /** Per-frame subscription for imperative drivers. Returns an unsubscribe. */
  frame(cb: TourFrameCb): () => void;
  /** Throttled re-render hook support — returns an unsubscribe. */
  subscribeTick(fps: number, cb: () => void): () => void;
  toggle(): void;
  pause(): void;
  resume(): void;
  restart(): void;
  seekScene(index: number): void;
  /** Skip the introduction → jump to the final scene (its CTA stays live). */
  skip(): void;
}

const TourClockContext = createContext<TourClockApi | null>(null);

export function useTourClock(): TourClockApi {
  const ctx = useContext(TourClockContext);
  if (!ctx) throw new Error('useTourClock must be used inside <TourClockProvider>');
  return ctx;
}

/** Re-render at most `fps` times per second while the clock is running. */
export function useTourTick(fps: number): number {
  const clock = useTourClock();
  const [n, setN] = useState(0);
  useEffect(() => clock.subscribeTick(fps, () => setN((v) => v + 1)), [clock, fps]);
  return n;
}

/** Run an imperative driver every frame with the scene's local time. */
export function useTourFrame(cb: TourFrameCb): void {
  const clock = useTourClock();
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => clock.frame((l, s, e) => ref.current(l, s, e)), [clock]);
}

interface Boundary {
  sceneIndex: number;
  beat: number;
}

export function TourClockProvider({ children }: { children: React.ReactNode }) {
  const reduceMotion = useReduceMotion();

  const [, forceRender] = useState(0);
  const [boundary, setBoundary] = useState<Boundary>({ sceneIndex: 0, beat: 0 });
  const [playingState, setPlayingState] = useState(true);
  const [endedState, setEndedState] = useState(false);

  const st = useRef({
    accMs: 0,
    runStart: 0,
    playing: true,
    ended: false,
    sceneIndex: 0,
    cueCount: 0,
    beat: 0,
    autoPaused: false,
  }).current;

  const rafRef = useRef<number | null>(null);
  const frameSubs = useRef(new Set<TourFrameCb>()).current;
  const tickSubs = useRef(new Set<{ fps: number; last: number; cb: () => void }>()).current;

  const elapsed = useCallback(() => {
    if (!st.playing) return st.accMs;
    return st.accMs + (Platform.OS === 'web' ? performance.now() : Date.now()) - st.runStart;
  }, [st]);

  const now = useCallback(() => (Platform.OS === 'web' ? performance.now() : Date.now()), []);

  /** Recompute scene/cue boundary; returns true when something changed. */
  const syncBoundary = useCallback(
    (elapsedMs: number) => {
      const idx = sceneIndexAt(elapsedMs);
      const scene = TOUR_SCENES[idx]!;
      const local = elapsedMs - SCENE_STARTS[idx]!;
      const count = cueCountAt(scene, local);
      if (idx !== st.sceneIndex || count !== st.cueCount) {
        st.sceneIndex = idx;
        st.cueCount = count;
        st.beat += 1;
        setBoundary({ sceneIndex: idx, beat: st.beat });
        return true;
      }
      return false;
    },
    [st],
  );

  const stopLoop = useCallback(() => {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const loop = useCallback(() => {
    if (!st.playing) return;
    const t = now();
    let e = st.accMs + (t - st.runStart);
    if (e >= TOTAL_DURATION_MS) {
      e = TOTAL_DURATION_MS;
      st.accMs = e;
      st.playing = false;
      st.ended = true;
      syncBoundary(e);
      for (const cb of frameSubs) {
        const idx = sceneIndexAt(e);
        cb(e - SCENE_STARTS[idx]!, idx, e);
      }
      setPlayingState(false);
      setEndedState(true);
      forceRender((v) => v + 1);
      rafRef.current = null;
      return;
    }
    syncBoundary(e);
    const idx = st.sceneIndex;
    const local = e - SCENE_STARTS[idx]!;
    for (const cb of frameSubs) cb(local, idx, e);
    const tMs = t;
    for (const sub of tickSubs) {
      if (tMs - sub.last >= 1000 / sub.fps) {
        sub.last = tMs;
        sub.cb();
      }
    }
    rafRef.current = requestAnimationFrame(loop);
  }, [frameSubs, now, st, syncBoundary, tickSubs]);

  const startLoop = useCallback(() => {
    stopLoop();
    st.runStart = now();
    rafRef.current = requestAnimationFrame(loop);
  }, [loop, now, st, stopLoop]);

  // Kick off playback on mount.
  useEffect(() => {
    syncBoundary(0);
    startLoop();
    return () => {
      stopLoop();
      frameSubs.clear();
      tickSubs.clear();
      st.playing = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Backgrounding pauses safely; returning resumes only if we auto-paused.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (s: AppStateStatus) => {
      if (s === 'background' || s === 'inactive') {
        if (st.playing) {
          st.autoPaused = true;
          apiRef.current?.pause();
        }
      } else if (s === 'active' && st.autoPaused) {
        st.autoPaused = false;
        apiRef.current?.resume();
      }
    });
    return () => sub.remove();
  }, [st]);

  const pause = useCallback(() => {
    if (!st.playing) return;
    st.accMs = elapsed();
    st.playing = false;
    stopLoop();
    setPlayingState(false);
    forceRender((v) => v + 1);
  }, [elapsed, st, stopLoop]);

  const resume = useCallback(() => {
    if (st.playing) return;
    if (st.ended) {
      // Resume from the end restarts the film.
      st.accMs = 0;
      st.ended = false;
      setEndedState(false);
      st.sceneIndex = -1;
      st.cueCount = -1;
      syncBoundary(0);
      setBoundary({ sceneIndex: 0, beat: ++st.beat });
      forceRender((v) => v + 1);
    }
    st.playing = true;
    setPlayingState(true);
    startLoop();
  }, [st, startLoop, syncBoundary]);

  const restart = useCallback(() => {
    st.accMs = 0;
    st.ended = false;
    st.sceneIndex = -1;
    st.cueCount = -1;
    syncBoundary(0);
    setBoundary({ sceneIndex: 0, beat: ++st.beat });
    setEndedState(false);
    if (!st.playing) {
      st.playing = true;
      setPlayingState(true);
    }
    startLoop();
    forceRender((v) => v + 1);
  }, [st, startLoop, syncBoundary]);

  const seekScene = useCallback(
    (index: number) => {
      const i = Math.max(0, Math.min(TOUR_SCENES.length - 1, index));
      st.accMs = SCENE_STARTS[i]!;
      st.ended = false;
      st.sceneIndex = -1;
      st.cueCount = -1;
      syncBoundary(st.accMs);
      setBoundary({ sceneIndex: i, beat: ++st.beat });
      setEndedState(false);
      if (st.playing) {
        startLoop();
      } else {
        st.playing = true;
        setPlayingState(true);
        startLoop();
      }
      forceRender((v) => v + 1);
    },
    [st, startLoop, syncBoundary],
  );

  const api = useMemo<TourClockApi>(() => {
    const value: TourClockApi = {
      get sceneIndex() {
        return boundary.sceneIndex;
      },
      get beat() {
        return boundary.beat;
      },
      get playing() {
        return playingState;
      },
      get ended() {
        return endedState;
      },
      reduceMotion,
      get scene() {
        return TOUR_SCENES[st.sceneIndex] ?? TOUR_SCENES[0]!;
      },
      getLocalMs() {
        const e = elapsed();
        return e - SCENE_STARTS[sceneIndexAt(e)]!;
      },
      getElapsedMs: elapsed,
      on(cueId: string) {
        const e = elapsed();
        const idx = sceneIndexAt(e);
        const scene = TOUR_SCENES[idx]!;
        const local = e - SCENE_STARTS[idx]!;
        return scene.cues.some((c) => c.id === cueId && c.at <= local);
      },
      frame(cb) {
        frameSubs.add(cb);
        return () => frameSubs.delete(cb);
      },
      subscribeTick(fps, cb) {
        const sub = { fps, last: 0, cb };
        tickSubs.add(sub);
        return () => tickSubs.delete(sub);
      },
      toggle() {
        if (st.playing) pause();
        else resume();
      },
      pause,
      resume,
      restart,
      seekScene,
      skip() {
        seekScene(TOUR_SCENES.length - 1);
      },
    };
    return value;
  }, [boundary, elapsed, frameSubs, pause, playingState, endedState, reduceMotion, resume, restart, seekScene, st, tickSubs]);

  const apiRef = useRef(api);
  apiRef.current = api;

  return <TourClockContext.Provider value={api}>{children}</TourClockContext.Provider>;
}
