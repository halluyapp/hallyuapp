import type { AVPlaybackStatus } from '../../lib/av';
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import type {
  CrossPlatformResizeMode,
  CrossPlatformVideoHandle,
  CrossPlatformVideoProps,
} from './CrossPlatformVideo';

export const VideoResizeMode = {
  COVER: 'cover' as CrossPlatformResizeMode,
  CONTAIN: 'contain' as CrossPlatformResizeMode,
  STRETCH: 'stretch' as CrossPlatformResizeMode,
};

function resolvePosterUri(posterSource: CrossPlatformVideoProps['posterSource']): string | undefined {
  if (!posterSource) return undefined;
  if (typeof posterSource === 'number') return undefined;
  return posterSource.uri || undefined;
}

/**
 * Pure Web HTML5 `<video>` implementation without React `findDOMNode`, eliminating React 18/19
 * deprecation warnings while preserving full `AVPlaybackStatus` telemetry and controls parity.
 */
export const CrossPlatformVideo = forwardRef<CrossPlatformVideoHandle, CrossPlatformVideoProps>(
  function CrossPlatformVideoWeb(
    {
      source,
      posterSource,
      usePoster,
      style,
      resizeMode = 'cover',
      shouldPlay = false,
      isMuted = false,
      isLooping = false,
      volume = 1,
      useNativeControls = false,
      progressUpdateIntervalMillis = 250,
      onPlaybackStatusUpdate,
      onReadyForDisplay,
      onLoad,
      onError,
      accessibilityLabel,
    },
    ref,
  ) {
    const elRef = useRef<HTMLVideoElement | null>(null);
    const statusCbRef = useRef(onPlaybackStatusUpdate);
    const readyCbRef = useRef(onReadyForDisplay);
    const loadCbRef = useRef(onLoad);
    const errorCbRef = useRef(onError);
    statusCbRef.current = onPlaybackStatusUpdate;
    readyCbRef.current = onReadyForDisplay;
    loadCbRef.current = onLoad;
    errorCbRef.current = onError;

    const buildStatus = (el: HTMLVideoElement, buffering = false): AVPlaybackStatus => {
      const durationMs =
        Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : 0;
      const positionMs =
        Number.isFinite(el.currentTime) && el.currentTime >= 0
          ? Math.round(el.currentTime * 1000)
          : 0;
      const isPlaying = !el.paused && !el.ended && el.readyState >= 2;
      return {
        isLoaded: true,
        uri: source.uri,
        progressUpdateIntervalMillis,
        durationMillis: durationMs || undefined,
        positionMillis: positionMs,
        playableDurationMillis: durationMs || undefined,
        shouldPlay,
        isPlaying,
        isBuffering: buffering,
        rate: el.playbackRate || 1,
        shouldCorrectPitch: false,
        volume: el.volume,
        isMuted: el.muted,
        isLooping: el.loop,
        didJustFinish: el.ended,
        audioPan: 0,
      };
    };

    useImperativeHandle(ref, () => ({
      async setPositionAsync(ms: number) {
        const el = elRef.current;
        if (!el) return;
        const sec = Math.max(0, ms / 1000);
        if (Number.isFinite(el.duration) && el.duration > 0) {
          el.currentTime = Math.min(el.duration, sec);
        } else {
          el.currentTime = sec;
        }
      },
      async setRateAsync(rate: number) {
        const el = elRef.current;
        if (!el) return;
        el.playbackRate = Math.max(0.25, Math.min(4, rate));
      },
      async playAsync() {
        const el = elRef.current;
        if (!el) return;
        await el.play().catch(() => {});
      },
      async pauseAsync() {
        const el = elRef.current;
        if (!el) return;
        el.pause();
      },
    }));

    useEffect(() => {
      const el = elRef.current;
      if (!el) return;
      el.muted = isMuted;
      el.loop = isLooping;
      el.volume = Math.max(0, Math.min(1, volume));
      el.controls = useNativeControls;
    }, [isMuted, isLooping, volume, useNativeControls]);

    useEffect(() => {
      const el = elRef.current;
      if (!el) return;
      if (shouldPlay) {
        const p = el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            // Browser autoplay policy fallback when unmuted before user gesture
            if (!el.muted) {
              el.muted = true;
              el.play().catch(() => {});
            }
          });
        }
      } else {
        el.pause();
      }
    }, [shouldPlay, source.uri]);

    useEffect(() => {
      const el = elRef.current;
      if (!el) return;
      const emit = (buffering = false) => {
        statusCbRef.current?.(buildStatus(el, buffering));
      };
      const onCanPlay = () => {
        const w = el.videoWidth || 0;
        const h = el.videoHeight || 0;
        readyCbRef.current?.({
          naturalSize: w && h ? { width: w, height: h, orientation: h > w ? 'portrait' : 'landscape' } : undefined,
        });
        const st = buildStatus(el, false);
        loadCbRef.current?.(st);
        statusCbRef.current?.(st);
      };
      const onWaiting = () => emit(true);
      const onPlaying = () => emit(false);
      const onPause = () => emit(false);
      const onEnded = () => emit(false);
      const onTimeUpdate = () => emit(false);
      const onErr = () => {
        const msg = el.error?.message || 'Could not play video';
        errorCbRef.current?.(msg);
      };

      el.addEventListener('canplay', onCanPlay);
      el.addEventListener('loadeddata', onCanPlay);
      el.addEventListener('waiting', onWaiting);
      el.addEventListener('playing', onPlaying);
      el.addEventListener('pause', onPause);
      el.addEventListener('ended', onEnded);
      el.addEventListener('timeupdate', onTimeUpdate);
      el.addEventListener('error', onErr);

      const interval = setInterval(() => {
        if (!el.paused) emit(false);
      }, Math.max(100, progressUpdateIntervalMillis));

      return () => {
        clearInterval(interval);
        el.removeEventListener('canplay', onCanPlay);
        el.removeEventListener('loadeddata', onCanPlay);
        el.removeEventListener('waiting', onWaiting);
        el.removeEventListener('playing', onPlaying);
        el.removeEventListener('pause', onPause);
        el.removeEventListener('ended', onEnded);
        el.removeEventListener('timeupdate', onTimeUpdate);
        el.removeEventListener('error', onErr);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [source.uri, progressUpdateIntervalMillis]);

    const poster = usePoster ? resolvePosterUri(posterSource) : undefined;
    const objectFit: 'cover' | 'contain' | 'fill' =
      resizeMode === 'contain' ? 'contain' : resizeMode === 'stretch' ? 'fill' : 'cover';

    return (
      <View style={[styles.wrap, style]}>
        {React.createElement('video', {
          ref: elRef,
          src: source.uri,
          poster,
          playsInline: true,
          muted: isMuted,
          loop: isLooping,
          controls: useNativeControls,
          preload: 'metadata',
          'aria-label': accessibilityLabel,
          style: {
            width: '100%',
            height: '100%',
            objectFit,
            display: 'block',
            backgroundColor: 'transparent',
          },
        })}
      </View>
    );
  },
);

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
  },
});
