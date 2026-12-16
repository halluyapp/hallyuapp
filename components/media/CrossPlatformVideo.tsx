import { AVPlaybackStatus, ResizeMode as ExpoResizeMode, Video } from 'expo-av';
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { StyleProp, ViewStyle } from 'react-native';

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
  useNativeControls?: boolean;
  progressUpdateIntervalMillis?: number;
  onPlaybackStatusUpdate?: (status: AVPlaybackStatus) => void;
  onReadyForDisplay?: (event: CrossPlatformVideoReadyEvent) => void;
  onLoad?: (status: AVPlaybackStatus) => void;
  onError?: (error: string) => void;
  accessibilityLabel?: string;
}

function mapResizeMode(mode?: CrossPlatformResizeMode): ExpoResizeMode {
  if (mode === 'contain') return ExpoResizeMode.CONTAIN;
  if (mode === 'stretch') return ExpoResizeMode.STRETCH;
  return ExpoResizeMode.COVER;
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
    const innerRef = useRef<Video>(null);

    useImperativeHandle(ref, () => ({
      async setPositionAsync(ms: number) {
        await innerRef.current?.setPositionAsync(ms);
      },
      async setRateAsync(rate: number, shouldCorrectPitch = true) {
        await innerRef.current?.setRateAsync(rate, shouldCorrectPitch);
      },
      async playAsync() {
        await innerRef.current?.playAsync();
      },
      async pauseAsync() {
        await innerRef.current?.pauseAsync();
      },
    }));

    return (
      <Video
        ref={innerRef}
        source={source}
        posterSource={posterSource}
        usePoster={usePoster}
        style={style}
        videoStyle={videoStyle}
        resizeMode={mapResizeMode(resizeMode)}
        shouldPlay={shouldPlay}
        isMuted={isMuted}
        isLooping={isLooping}
        volume={volume}
        useNativeControls={useNativeControls}
        progressUpdateIntervalMillis={progressUpdateIntervalMillis}
        onPlaybackStatusUpdate={onPlaybackStatusUpdate}
        onReadyForDisplay={
          onReadyForDisplay
            ? (e) => {
                onReadyForDisplay({
                  naturalSize: e?.naturalSize
                    ? {
                        width: e.naturalSize.width,
                        height: e.naturalSize.height,
                        orientation:
                          e.naturalSize.orientation === 'portrait' || e.naturalSize.orientation === 'landscape'
                            ? e.naturalSize.orientation
                            : undefined,
                      }
                    : undefined,
                });
              }
            : undefined
        }
        onLoad={onLoad}
        onError={onError}
        accessibilityLabel={accessibilityLabel}
      />
    );
  },
);
