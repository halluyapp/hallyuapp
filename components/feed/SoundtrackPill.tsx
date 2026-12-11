import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { Image as ExpoImage } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { type OstTrack, serializeOstParam } from '../../lib/api/ost';
import { haptic } from '../../lib/hooks';
import { Text } from '../ui/Text';

// Ensure only one feed soundtrack plays at a time across the timeline.
const stopListeners = new Set<() => void>();
function stopAllOtherSoundtracks(except: () => void) {
  for (const fn of stopListeners) {
    if (fn !== except) fn();
  }
}

interface SoundtrackPillProps {
  track: OstTrack;
  compact?: boolean;
  onRemove?: () => void;
}

/**
 * Compact playable OST strip shown on posts (and inside the composer).
 * Plays official 30-second audio previews and offers a one-tap "Use sound" remix shortcut.
 */
export function SoundtrackPill({ track, compact = false, onRemove }: SoundtrackPillProps) {
  const router = useRouter();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeSoundRef = useRef<Audio.Sound | null>(null);

  const stop = useCallback(() => {
    setPlaying(false);
    setProgress(0);
    if (Platform.OS === 'web') {
      if (webAudioRef.current) {
        webAudioRef.current.pause();
        webAudioRef.current.src = '';
        webAudioRef.current = null;
      }
    } else if (nativeSoundRef.current) {
      const s = nativeSoundRef.current;
      nativeSoundRef.current = null;
      void s.stopAsync().then(() => s.unloadAsync()).catch(() => {});
    }
  }, []);

  useEffect(() => {
    stopListeners.add(stop);
    return () => {
      stopListeners.delete(stop);
      stop();
    };
  }, [stop]);

  const toggle = async () => {
    haptic.select();
    if (playing) {
      stop();
      return;
    }
    stopAllOtherSoundtracks(stop);
    setPlaying(true);
    try {
      if (Platform.OS === 'web') {
        const audio = new window.Audio(track.previewUrl);
        audio.ontimeupdate = () => {
          if (audio.duration > 0) {
            setProgress(Math.min(1, audio.currentTime / audio.duration));
          }
        };
        audio.onended = () => stop();
        audio.onerror = () => stop();
        webAudioRef.current = audio;
        await audio.play();
      } else {
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.previewUrl },
          { shouldPlay: true },
          (st) => {
            if (!st.isLoaded) return;
            if (st.durationMillis && st.durationMillis > 0) {
              setProgress(Math.min(1, st.positionMillis / st.durationMillis));
            }
            if (st.didJustFinish) stop();
          },
        );
        nativeSoundRef.current = sound;
      }
    } catch {
      stop();
    }
  };

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => void toggle()}
        style={styles.playWrap}
        accessibilityRole="button"
        accessibilityLabel={playing ? `Pause ${track.title}` : `Play ${track.title} OST preview`}
      >
        {track.artworkUrl ? (
          <ExpoImage source={{ uri: track.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <View style={styles.playTint}>
          <Ionicons name={playing ? 'pause' : 'play'} size={15} color="#FFFFFF" />
        </View>
      </Pressable>

      <View style={{ flex: 1, gap: 3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="musical-notes" size={12} color={colors.accent} />
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {track.title}
          </Text>
        </View>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {track.artist} · OST Preview
        </Text>
        {playing ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
          </View>
        ) : null}
      </View>

      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} style={styles.iconAction} accessibilityRole="button" accessibilityLabel="Remove OST">
          <Ionicons name="close" size={16} color={colors.textSecondary} />
        </Pressable>
      ) : !compact ? (
        <Pressable
          onPress={() => {
            haptic.select();
            stop();
            router.push({
              pathname: '/create/[type]',
              params: { type: 'post', ost: serializeOstParam(track) },
            });
          }}
          style={styles.useSoundBtn}
          accessibilityRole="button"
          accessibilityLabel={`Use sound ${track.title}`}
        >
          <Text variant="caption" style={{ color: colors.textPrimary, fontFamily: fonts.bold }}>
            Use sound
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  playWrap: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playTint: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.44)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    height: 3,
    borderRadius: 2,
    backgroundColor: colors.surface3,
    overflow: 'hidden',
    marginTop: 2,
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
  },
  useSoundBtn: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconAction: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
