/**
 * Narration asset loading for the cinematic tour.
 *
 * The film's voiceover is delivered as one bundled audio clip per scene, registered below.
 * When clips exist they are preloaded, played in sync with the scene's narration window,
 * and muted/unmuted with the chrome control. When they are absent — or fail to load, or
 * autoplay is blocked by the platform — the experience degrades cleanly to the synchronized
 * caption track (./TourCaptions.tsx), which always renders the same narration text.
 *
 * To ship the voiceover: drop MP3s into `assets/narration/` (s01…s11) and register them:
 *   s01: require('../../assets/narration/s01.mp3'),
 * Nothing else changes — the controller picks them up automatically.
 */
import { Audio, AVPlaybackStatus, InterruptionModeAndroid, InterruptionModeIOS } from '../../lib/av';
import { useEffect, useRef, useState } from 'react';

export type NarrationStatus = 'captions' | 'loading' | 'ready' | 'error';

/** Scene id → bundled clip. Empty until voiceover assets are registered. */
export const NARRATION_CLIPS: Partial<Record<string, number>> = {};

interface UseNarrationOptions {
  sceneId: string;
  /** Narration window in ms (scene-local). */
  fromMs: number;
  toMs: number;
  playing: boolean;
  muted: boolean;
}

export interface NarrationController {
  status: NarrationStatus;
  /** True when a real clip is driving this scene's voiceover. */
  hasClip: boolean;
}

let audioModeSet = false;
async function ensureAudioMode() {
  if (audioModeSet) return;
  audioModeSet = true;
  try {
    await Audio.setAudioModeAsync({
      staysActiveInBackground: false,
      playsInSilentModeIOS: true,
      interruptionModeIOS: InterruptionModeIOS.DoNotMix,
      interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
      shouldDuckAndroid: true,
    });
  } catch {
    audioModeSet = false; // retry next time
  }
}

/**
 * Loads and synchronizes the narration clip for the active scene.
 * Never throws and never blocks playback: any failure falls back to captions.
 */
export function useNarration({ sceneId, fromMs, toMs, playing, muted }: UseNarrationOptions): NarrationController {
  const source = NARRATION_CLIPS[sceneId];
  const [status, setStatus] = useState<NarrationStatus>(source ? 'loading' : 'captions');
  const soundRef = useRef<Audio.Sound | null>(null);
  const aliveRef = useRef(true);

  // Load/unload the clip when the scene changes.
  useEffect(() => {
    aliveRef.current = true;
    if (!source) {
      setStatus('captions');
      return;
    }
    let cancelled = false;
    setStatus('loading');
    (async () => {
      try {
        await ensureAudioMode();
        const { sound } = await Audio.Sound.createAsync(source, { shouldPlay: false, volume: 1 });
        if (cancelled || !aliveRef.current) {
          await sound.unloadAsync().catch(() => {});
          return;
        }
        soundRef.current = sound;
        setStatus('ready');
      } catch {
        if (!cancelled) setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
      const s = soundRef.current;
      soundRef.current = null;
      if (s) void s.unloadAsync().catch(() => {});
    };
  }, [source, sceneId]);

  // Play within the narration window; freeze on pause; silence when muted.
  useEffect(() => {
    const s = soundRef.current;
    if (!s || status !== 'ready') return;
    let cancelled = false;

    const sync = async () => {
      try {
        const statusNow = (await s.getStatusAsync()) as AVPlaybackStatus;
        if (!statusNow.isLoaded || cancelled) return;
        const pos = statusNow.positionMillis;
        const target = Math.max(0, fromMs);
        if (muted || !playing) {
          await s.pauseAsync();
          return;
        }
        if (pos < target - 120 || pos > toMs + 120) {
          await s.setPositionAsync(target);
        }
        await s.setVolumeAsync(1);
        await s.playAsync();
      } catch {
        /* captions remain the source of truth */
      }
    };
    void sync();

    return () => {
      cancelled = true;
    };
  }, [status, playing, muted, fromMs, toMs, sceneId]);

  // Stop dead air after the window.
  useEffect(() => {
    if (status !== 'ready') return;
    const s = soundRef.current;
    if (!s) return;
    const check = setInterval(() => {
      if (!playing || muted) return;
      void s.getStatusAsync().then((st) => {
        if (st.isLoaded && st.positionMillis > toMs + 400) void s.pauseAsync().catch(() => {});
      });
    }, 500);
    return () => clearInterval(check);
  }, [status, playing, muted, toMs, sceneId]);

  useEffect(() => {
    aliveRef.current = false;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  return { status, hasClip: !!source && status === 'ready' };
}
