/**
 * Hallyu Cut playback clock.
 *
 * The render engine (web canvas or phone WebView) is the source of truth for time while
 * playing; it reports back here. The editor UI reads time three ways:
 *  - `playheadSV`: a Reanimated shared value the timeline reads on the UI thread (60fps,
 *    no React renders),
 *  - `useTimeMs(fps)`: throttled React state for labels / overlay chrome,
 *  - `usePlaying()`.
 * Commands (play / pause / seek) go to whichever stage is attached.
 */

import { useEffect, useState } from 'react';
import { makeMutable } from 'react-native-reanimated';

export interface StageController {
  play(): void;
  pause(): void;
  seek(ms: number): void;
  setMuted(muted: boolean): void;
  setSplitCompare(on: boolean): void;
}

type Listener = () => void;

export const playheadSV = makeMutable(0);
/** True while the user's finger is moving the timeline — engine reports don't move it then. */
export const scrubbingSV = makeMutable(false);

let ms = 0;
let playing = false;
let durationMs = 0;
let muted = false;
let controller: StageController | null = null;
const listeners = new Set<Listener>();

function emit() {
  for (const l of listeners) l();
}

export const playback = {
  get ms() {
    return ms;
  },
  get playing() {
    return playing;
  },
  get durationMs() {
    return durationMs;
  },
  get muted() {
    return muted;
  },
  attach(c: StageController) {
    controller = c;
    c.setMuted(muted);
    c.seek(ms);
  },
  detach(c: StageController) {
    if (controller === c) controller = null;
  },
  setDuration(d: number) {
    durationMs = Math.max(0, d);
    if (ms > durationMs) {
      ms = durationMs;
      playheadSV.value = ms;
      emit();
    }
  },
  play() {
    if (!controller) return;
    if (ms >= durationMs - 5) playback.seek(0);
    playing = true;
    controller.play();
    emit();
  },
  pause() {
    playing = false;
    controller?.pause();
    emit();
  },
  toggle() {
    if (playing) playback.pause();
    else playback.play();
  },
  seek(next: number, opts: { keepPlaying?: boolean } = {}) {
    if (playing && !opts.keepPlaying) {
      playing = false;
      controller?.pause();
    }
    ms = Math.max(0, Math.min(durationMs || next, next));
    if (!scrubbingSV.value) playheadSV.value = ms;
    controller?.seek(ms);
    emit();
  },
  setMuted(next: boolean) {
    muted = next;
    controller?.setMuted(next);
    emit();
  },
  setSplitCompare(on: boolean) {
    controller?.setSplitCompare(on);
  },
  /** Called by the stage engine. */
  report(nextMs: number, nextPlaying: boolean) {
    ms = nextMs;
    playing = nextPlaying;
    if (!scrubbingSV.value) playheadSV.value = nextMs;
    emit();
  },
  reset() {
    ms = 0;
    playing = false;
    playheadSV.value = 0;
    emit();
  },
  subscribe(fn: Listener) {
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  },
};

/** Throttled React view of the clock (default ~15 updates/s). */
export function useTimeMs(fps = 15): number {
  const [t, setT] = useState(ms);
  useEffect(() => {
    let last = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const gap = 1000 / fps;
    const unsub = playback.subscribe(() => {
      const now = Date.now();
      if (now - last >= gap || !playing) {
        last = now;
        setT(ms);
      } else if (!timer) {
        timer = setTimeout(() => {
          timer = null;
          last = Date.now();
          setT(ms);
        }, gap);
      }
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, [fps]);
  return t;
}

export function usePlaying(): boolean {
  const [p, setP] = useState(playing);
  useEffect(() => playback.subscribe(() => setP(playing)), []);
  return p;
}

export function useMuted(): boolean {
  const [m, setM] = useState(muted);
  useEffect(() => playback.subscribe(() => setM(muted)), []);
  return m;
}
