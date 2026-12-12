/**
 * Central deterministic timeline engine for the Hallyu cinematic tour.
 *
 * A single requestAnimationFrame loop walks the chosen chapter list and owns ALL time:
 * scene boundaries, cue flips, camera pushes, caption windows, typing, scrolling.
 * Nothing else in the tour schedules timers, so pause / resume / restart / seek /
 * interrupted playback stay leak-free and reproducible.
 *
 * Quality tiers change two things and nothing else:
 *   • which chapters play (lite / standard / full);
 *   • how fast the clock walks the script (`speed`). Cue times stay in script time, so every
 *     scene shows exactly the same moments — a weak phone simply reaches them sooner.
 *
 * Subscription model (no per-frame React renders):
 *   • boundary subs — state updates only when the scene index or active-cue count changes
 *   • frame subs    — every frame with (scriptLocalMs, sceneIndex, elapsedMs)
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
  realDurationMs,
  realStartsFor,
  realTotalMs,
  tourScenesFor,
  TourQuality,
  TourScene,
} from './tourScript';

export type TourFrameCb = (localMs: number, sceneIndex: number, elapsedMs: number) => void;

export interface TourClockApi {
  /** Current scene index inside the active chapter list. */
  sceneIndex: number;
  /** Monotonic boundary version: bumps on scene change or cue flip. */
  beat: number;
  playing: boolean;
  ended: boolean;
  reduceMotion: boolean;
  scene: TourScene;
  /** The chapters actually playing, in order. */
  scenes: readonly TourScene[];
  quality: TourQuality;
  setQuality(next: TourQuality): void;
  /** Fresh script-local time — call during render (after a tick/beat re-render). */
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

/** Run an imperative driver every frame with the scene's local (script) time. */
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

export function TourClockProvider({
  children,
  quality: initialQuality = 'standard',
}: {
  children: React.ReactNode;
  quality?: TourQuality;
}) {
  const reduceMotion = useReduceMotion();

  const [quality, setQualityState] = useState<TourQuality>(initialQuality);
  const scenes = useMemo(() => tourScenesFor(quality), [quality]);
  const realStarts = useMemo(() => realStartsFor(scenes), [scenes]);
  const totalReal = useMemo(() => realTotalMs(scenes), [scenes]);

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

  /** Map a real elapsed time onto the current chapter and its script-local time. */
  const readLocal = useCallback(
    (elapsedMs: number) => {
      let idx = 0;
      for (let i = realStarts.length - 1; i >= 0; i -= 1) {
        if (elapsedMs >= realStarts[i]!) {
          idx = i;
          break;
        }
      }
      const scene = scenes[idx]!;
      const local = Math.max(0, (elapsedMs - realStarts[idx]!) * (scene.speed ?? 1));
      return { idx, scene, local };
    },
    [realStarts, scenes],
  );

  /** Recompute scene/cue boundary; returns true when something changed. */
  const syncBoundary = useCallback(
    (elapsedMs: number) => {
      const { idx, scene, local } = readLocal(elapsedMs);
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
    [readLocal, st],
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
    if (e >= totalReal) {
      e = totalReal;
      st.accMs = e;
      st.playing = false;
      st.ended = true;
      syncBoundary(e);
      const { idx, local } = readLocal(e);
      for (const cb of frameSubs) cb(local, idx, e);
      setPlayingState(false);
      setEndedState(true);
      forceRender((v) => v + 1);
      rafRef.current = null;
      return;
    }
    syncBoundary(e);
    const { idx, local } = readLocal(e);
    for (const cb of frameSubs) cb(local, idx, e);
    const tMs = t;
    for (const sub of tickSubs) {
      if (tMs - sub.last >= 1000 / sub.fps) {
        sub.last = tMs;
        sub.cb();
      }
    }
    rafRef.current = requestAnimationFrame(loop);
  }, [frameSubs, now, readLocal, st, syncBoundary, tickSubs, totalReal]);

  const startLoop = useCallback(() => {
    stopLoop();
    st.runStart = now();
    rafRef.current = requestAnimationFrame(loop);
  }, [loop, now, st, stopLoop]);

  // Playback starts on mount and restarts whenever the chapter list changes (quality switch).
  // The cleanup stops the frame loop and clears subscribers, so a closed tour cannot keep
  // animating in the background — the main memory-pressure source on weak phones.
  useEffect(() => {
    st.accMs = 0;
    st.ended = false;
    st.sceneIndex = -1;
    st.cueCount = -1;
    st.playing = true;
    st.beat += 1;
    syncBoundary(0);
    setBoundary({ sceneIndex: 0, beat: st.beat });
    setPlayingState(true);
    setEndedState(false);
    startLoop();
    return () => {
      stopLoop();
      frameSubs.clear();
      tickSubs.clear();
      st.playing = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality]);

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
      const i = Math.max(0, Math.min(scenes.length - 1, index));
      st.accMs = realStarts[i] ?? 0;
      st.ended = false;
      st.sceneIndex = -1;
      st.cueCount = -1;
      syncBoundary(st.accMs);
      setBoundary({ sceneIndex: i, beat: ++st.beat });
      setEndedState(false);
      if (!st.playing) {
        st.playing = true;
        setPlayingState(true);
      }
      startLoop();
      forceRender((v) => v + 1);
    },
    [realStarts, scenes.length, st, startLoop, syncBoundary],
  );

  const setQuality = useCallback((next: TourQuality) => {
    setQualityState(next);
  }, []);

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
      scenes,
      quality,
      setQuality,
      get scene() {
        return scenes[st.sceneIndex] ?? scenes[0]!;
      },
      getLocalMs() {
        return readLocal(elapsed()).local;
      },
      getElapsedMs: elapsed,
      on(cueId: string) {
        const { scene, local } = readLocal(elapsed());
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
        seekScene(scenes.length - 1);
      },
    };
    return value;
  }, [
    boundary,
    elapsed,
    frameSubs,
    pause,
    playingState,
    endedState,
    quality,
    readLocal,
    reduceMotion,
    resume,
    restart,
    scenes,
    seekScene,
    setQuality,
    st,
    tickSubs,
  ]);

  const apiRef = useRef(api);
  apiRef.current = api;

  return <TourClockContext.Provider value={api}>{children}</TourClockContext.Provider>;
}
