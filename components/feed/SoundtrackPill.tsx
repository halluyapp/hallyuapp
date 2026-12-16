import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { Image as ExpoImage } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import {
  clampTrimWindow,
  formatTrackDuration,
  type OstTrack,
  serializeOstParam,
} from '../../lib/api/ost';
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
 * Compact playable sound strip shown on posts, sound pages, and inside Hallyu Studio / Composer.
 * Supports full-length songs, trimmed windows, OST previews, and links to the Sound Page (`/sound/[id]`).
 */
export function SoundtrackPill({ track, compact = false, onRemove }: SoundtrackPillProps) {
  const router = useRouter();
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeSoundRef = useRef<Audio.Sound | null>(null);

  const hasTrim = typeof track.trimStartSec === 'number' || typeof track.trimEndSec === 'number';
  const trimBounds = clampTrimWindow(track.durationSec, track.trimStartSec, track.trimEndSec);
  const subtitleText = hasTrim
    ? `${track.artist} · ${formatTrackDuration(trimBounds.startSec)}–${formatTrackDuration(trimBounds.endSec)}`
    : track.fullLength
      ? `${track.artist} · Full track (${formatTrackDuration(track.durationSec)})`
      : `${track.artist} · ${track.genre || 'Sound'}`;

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
        audio.onloadedmetadata = () => {
          if (trimBounds.startSec > 0 && Number.isFinite(audio.duration) && trimBounds.startSec < audio.duration) {
            audio.currentTime = trimBounds.startSec;
          }
        };
        audio.ontimeupdate = () => {
          const span = Math.max(1, trimBounds.endSec - trimBounds.startSec);
          const rel = Math.max(0, audio.currentTime - trimBounds.startSec);
          if (hasTrim && audio.currentTime >= trimBounds.endSec) {
            stop();
            return;
          }
          const total = hasTrim ? span : audio.duration || span;
          if (total > 0) setProgress(Math.min(1, (hasTrim ? rel : audio.currentTime) / total));
        };
        audio.onended = () => stop();
        audio.onerror = () => stop();
        webAudioRef.current = audio;
        await audio.play();
      } else {
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.previewUrl },
          { shouldPlay: true, positionMillis: trimBounds.startSec * 1000 },
          (st) => {
            if (!st.isLoaded) return;
            if (hasTrim && st.positionMillis >= trimBounds.endSec * 1000) {
              stop();
              return;
            }
            const spanMs = Math.max(1000, trimBounds.clipDurationSec * 1000);
            const posMs = hasTrim ? Math.max(0, st.positionMillis - trimBounds.startSec * 1000) : st.positionMillis;
            const totalMs = hasTrim ? spanMs : st.durationMillis || spanMs;
            setProgress(Math.min(1, posMs / totalMs));
            if (st.didJustFinish) stop();
          },
        );
        nativeSoundRef.current = sound;
      }
    } catch {
      stop();
    }
  };

  const openSoundPage = () => {
    haptic.select();
    stop();
    router.push({
      pathname: '/sound/[id]',
      params: { id: track.id, ost: serializeOstParam(track) },
    });
  };

  return (
    <View style={styles.card}>
      <Pressable
        onPress={() => void toggle()}
        style={styles.playWrap}
        accessibilityRole="button"
        accessibilityLabel={playing ? `Pause ${track.title}` : `Play ${track.title}`}
      >
        {track.artworkUrl ? (
          <ExpoImage source={{ uri: track.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
        ) : null}
        <View style={styles.playTint}>
          <Ionicons name={playing ? 'pause' : 'play'} size={15} color="#FFFFFF" />
        </View>
      </Pressable>

      <Pressable onPress={openSoundPage} style={{ flex: 1, gap: 3 }} accessibilityRole="link" accessibilityLabel={`Open sound page for ${track.title}`}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Ionicons name="musical-notes" size={12} color={colors.accent} />
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {track.title}
          </Text>
        </View>
        <Text variant="caption" tone="secondary" numberOfLines={1}>
          {subtitleText}
        </Text>
        {playing ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.max(4, Math.round(progress * 100))}%` }]} />
          </View>
        ) : null}
      </Pressable>

      {onRemove ? (
        <Pressable onPress={onRemove} hitSlop={8} style={styles.iconAction} accessibilityRole="button" accessibilityLabel="Remove sound">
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
