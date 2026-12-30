import { Image } from 'expo-image';
import { VideoView, useVideoPlayer, type VideoPlayer } from 'expo-video';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import type { AVPlaybackStatus } from '../../lib/av';

export type CrossPlatformResizeMode = 'cover' | 'contain' | 'stretch';

export const VideoResizeMode = {
  COVER: 'cover' as CrossPlatformResizeMode,
  CONTAIN: 'contain' as CrossPlatformResizeMode,
  STRETCH: 'stretch' as CrossPlatformResizeMode,
};

export interface CrossPlatformVideoReadyEvent {
  naturalSize?: {
    width: number;
    height: number;
    orientation?: 'portrait' | 'landscape';
  };
}

export interface CrossPlatformVideoHandle {
  setPositionAsync: (positionMillis: number) => Promise<void>;
  setRateAsync: (rate: number, shouldCorrectPitch?: boolean) => Promise<void>;
  playAsync: () => Promise<void>;
  pauseAsync: () => Promise<void>;
  getStatusAsync?: () => Promise<AVPlaybackStatus>;
}

export interface CrossPlatformVideoProps {
  source: { uri: string; headers?: Record<string, string> };
  posterSource?: { uri: string } | number;
  usePoster?: boolean;
  style?: StyleProp<ViewStyle>;
  videoStyle?: StyleProp<ViewStyle>;
  resizeMode?: CrossPlatformResizeMode;
  shouldPlay?: boolean;
  isMuted?: boolean;
  isLooping?: boolean;
  volume?: number;
  rate?: number;
  useNativeControls?: boolean;
  progressUpdateIntervalMillis?: number;
  onPlaybackStatusUpdate?: (status: AVPlaybackStatus) => void;
  onReadyForDisplay?: (event: CrossPlatformVideoReadyEvent) => void;
  onLoad?: (status: AVPlaybackStatus) => void;
  onError?: (error: string) => void;
  accessibilityLabel?: string;
}

function fitFor(mode?: CrossPlatformResizeMode): 'cover' | 'contain' | 'fill' {
  if (mode === 'contain') return 'contain';
  if (mode === 'stretch') return 'fill';
  return 'cover';
}

function statusOf(player: VideoPlayer, extra?: { didJustFinish?: boolean }): AVPlaybackStatus {
  const p: any = player;
  if (p.status !== 'readyToPlay' && !(p.duration > 0)) {
    return p.status === 'error' ? { isLoaded: false, error: 'Video failed to load' } : { isLoaded: false };
  }
  const duration = Number(p.duration ?? 0);
  const buffered = Number(p.bufferedPosition ?? -1);
  return {
    isLoaded: true,
    positionMillis: Math.max(0, Math.round(Number(p.currentTime ?? 0) * 1000)),
    durationMillis: duration > 0 ? Math.round(duration * 1000) : undefined,
    playableDurationMillis: buffered >= 0 ? Math.round(buffered * 1000) : undefined,
    isPlaying: Boolean(p.playing),
    isBuffering: p.status === 'loading',
    didJustFinish: Boolean(extra?.didJustFinish),
    isLooping: Boolean(p.loop),
    isMuted: Boolean(p.muted),
    volume: Number(p.volume ?? 1),
    rate: Number(p.playbackRate ?? 1),
    shouldPlay: Boolean(p.playing),
  };
}

export const CrossPlatformVideo = forwardRef<CrossPlatformVideoHandle, CrossPlatformVideoProps>(
  function CrossPlatformVideo(
    {
      source,
      posterSource,
      usePoster,
      style,
      videoStyle,
      resizeMode = 'cover',
      shouldPlay = false,
      isMuted = false,
      isLooping = false,
      volume = 1,
      rate = 1,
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
    const callbacks = useRef({ onPlaybackStatusUpdate, onReadyForDisplay, onLoad, onError });
    callbacks.current = { onPlaybackStatusUpdate, onReadyForDisplay, onLoad, onError };
    const [firstFrame, setFirstFrame] = useState(false);

    const player = useVideoPlayer(
      source?.uri ? { uri: source.uri, headers: source.headers } : null,
      (p) => {
        p.loop = isLooping;
        p.muted = isMuted;
        p.volume = volume;
        p.timeUpdateEventInterval = Math.max(0.05, progressUpdateIntervalMillis / 1000);
      },
    );

    useEffect(() => {
      setFirstFrame(false);
    }, [source?.uri]);

    useEffect(() => {
      player.loop = isLooping;
    }, [player, isLooping]);
    useEffect(() => {
      player.muted = isMuted;
    }, [player, isMuted]);
    useEffect(() => {
      player.volume = volume;
    }, [player, volume]);
    useEffect(() => {
      if (rate && Number.isFinite(rate)) player.playbackRate = rate;
    }, [player, rate]);
    useEffect(() => {
      if (shouldPlay) player.play();
      else player.pause();
    }, [player, shouldPlay]);

    useEffect(() => {
      let loadedOnce = false;
      const emit = (extra?: { didJustFinish?: boolean }) => {
        callbacks.current.onPlaybackStatusUpdate?.(statusOf(player, extra));
      };
      const subs = [
        player.addListener('timeUpdate', () => emit()),
        player.addListener('playingChange', () => emit()),
        player.addListener('playToEnd', () => emit({ didJustFinish: true })),
        player.addListener('statusChange', ({ status, error }) => {
          if (status === 'error') {
            callbacks.current.onError?.(error?.message || 'Video failed to load');
          } else if (status === 'readyToPlay' && !loadedOnce) {
            loadedOnce = true;
            callbacks.current.onLoad?.(statusOf(player));
          }
          emit();
        }),
        player.addListener('videoTrackChange', ({ videoTrack }) => {
          const size = videoTrack?.size;
          if (size && size.width > 0 && size.height > 0) {
            callbacks.current.onReadyForDisplay?.({
              naturalSize: {
                width: size.width,
                height: size.height,
                orientation: size.height > size.width ? 'portrait' : 'landscape',
              },
            });
          }
        }),
      ];
      return () => subs.forEach((s) => s.remove());
    }, [player]);

    useImperativeHandle(
      ref,
      () => ({
        async setPositionAsync(ms: number) {
          player.currentTime = Math.max(0, ms / 1000);
        },
        async setRateAsync(nextRate: number, shouldCorrectPitch = true) {
          player.preservesPitch = shouldCorrectPitch;
          player.playbackRate = nextRate;
        },
        async playAsync() {
          player.play();
        },
        async pauseAsync() {
          player.pause();
        },
        async getStatusAsync() {
          return statusOf(player);
        },
      }),
      [player],
    );

    const showPoster = Boolean(usePoster && posterSource && !firstFrame);

    return (
      <View style={style} accessibilityLabel={accessibilityLabel}>
        <VideoView
          player={player}
          style={[StyleSheet.absoluteFill, videoStyle]}
          contentFit={fitFor(resizeMode)}
          nativeControls={useNativeControls}
          onFirstFrameRender={() => setFirstFrame(true)}
        />
        {showPoster ? (
          <Image
            source={posterSource as any}
            contentFit={fitFor(resizeMode)}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        ) : null}
      </View>
    );
  },
);

