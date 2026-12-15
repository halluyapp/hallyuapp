import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { Image as ExpoImage } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { OST_QUICK_MOODS, type OstTrack, searchMusicCatalog } from '../../lib/api/ost';
import { haptic } from '../../lib/hooks';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';

interface OstPickerSheetProps {
  visible: boolean;
  initialQuery?: string;
  selectedId?: string;
  onClose: () => void;
  onSelect: (track: OstTrack) => void;
}

/**
 * Searchable OST & Sound Library backed by official 30-second iTunes previews.
 * Auto-suggests tracks when a drama is tagged and plays instant previews inline.
 */
export function OstPickerSheet({ visible, initialQuery, selectedId, onClose, onSelect }: OstPickerSheetProps) {
  const defaultQuery = initialQuery?.trim() ? `${initialQuery.trim()} OST` : 'Korean Drama OST';
  const [query, setQuery] = useState(defaultQuery);
  const [tracks, setTracks] = useState<OstTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeSoundRef = useRef<Audio.Sound | null>(null);

  const stopAudio = useCallback(async () => {
    setPlayingId(null);
    if (Platform.OS === 'web') {
      if (webAudioRef.current) {
        webAudioRef.current.pause();
        webAudioRef.current.src = '';
        webAudioRef.current = null;
      }
    } else if (nativeSoundRef.current) {
      try {
        await nativeSoundRef.current.stopAsync();
        await nativeSoundRef.current.unloadAsync();
      } catch {
        // ignore unload errors
      }
      nativeSoundRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!visible) {
      void stopAudio();
    } else if (initialQuery?.trim()) {
      setQuery(`${initialQuery.trim()} OST`);
    }
  }, [visible, initialQuery, stopAudio]);

  useEffect(() => {
    if (!visible) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const q = query.trim() || 'Korean Drama OST';
      setLoading(true);
      setError(null);
      try {
        const list = await searchMusicCatalog(q, { mode: 'all', signal: controller.signal });
        if (!controller.signal.aborted) {
          setTracks(list);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load OST previews right now.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, visible]);

  useEffect(() => {
    return () => {
      void stopAudio();
    };
  }, [stopAudio]);

  const togglePreview = async (track: OstTrack) => {
    haptic.select();
    if (playingId === track.id) {
      await stopAudio();
      return;
    }
    await stopAudio();
    setPlayingId(track.id);
    try {
      if (Platform.OS === 'web') {
        const audio = new window.Audio(track.previewUrl);
        audio.onended = () => setPlayingId(null);
        audio.onerror = () => setPlayingId(null);
        webAudioRef.current = audio;
        await audio.play();
      } else {
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.previewUrl },
          { shouldPlay: true },
          (st) => {
            if (st.isLoaded && st.didJustFinish) setPlayingId(null);
          },
        );
        nativeSoundRef.current = sound;
      }
    } catch {
      setPlayingId(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        void stopAudio();
        onClose();
      }}
      title="OST & Sound Library"
      subtitle="Search K-Drama, C-Drama & Anime OSTs · 30s previews"
    >
      <View style={styles.wrap}>
        {/* Search input */}
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textTertiary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search drama OST, artist, or song…"
            placeholderTextColor={colors.textTertiary}
            style={styles.searchInput}
            selectionColor={colors.accent}
            keyboardAppearance="dark"
            accessibilityLabel="Search OST library"
          />
          {query ? (
            <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>

        {/* Quick mood presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
          {OST_QUICK_MOODS.map((m) => (
            <Pressable
              key={m.label}
              onPress={() => {
                haptic.select();
                setQuery(m.query);
              }}
              style={styles.moodBtn}
              accessibilityRole="button"
              accessibilityLabel={`Search ${m.label}`}
            >
              <Text variant="caption" tone="secondary">{m.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Track results */}
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.accent} />
            <Text variant="caption" tone="secondary">Searching official OST library…</Text>
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Ionicons name="musical-notes-outline" size={24} color={colors.textTertiary} />
            <Text variant="caption" tone="secondary">{error}</Text>
          </View>
        ) : tracks.length === 0 ? (
          <View style={styles.centerState}>
            <Ionicons name="musical-notes-outline" size={24} color={colors.textTertiary} />
            <Text variant="caption" tone="secondary">No OST previews found for “{query}”. Try a drama title or singer.</Text>
          </View>
        ) : (
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: space.x4 }}>
            {tracks.map((track) => {
              const isPlaying = playingId === track.id;
              const isSelected = selectedId === track.id;
              return (
                <View key={track.id} style={[styles.row, isSelected && styles.rowSelected]}>
                  <Pressable
                    onPress={() => void togglePreview(track)}
                    style={styles.playThumb}
                    accessibilityRole="button"
                    accessibilityLabel={isPlaying ? `Pause ${track.title}` : `Preview ${track.title}`}
                  >
                    {track.artworkUrl ? (
                      <ExpoImage source={{ uri: track.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : null}
                    <View style={styles.playOverlay}>
                      <Ionicons name={isPlaying ? 'pause' : 'play'} size={16} color="#FFFFFF" />
                    </View>
                  </Pressable>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="label" numberOfLines={1}>
                      {track.title}
                    </Text>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      {track.artist}{track.album ? ` · ${track.album}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      haptic.success();
                      void stopAudio();
                      onSelect(track);
                      onClose();
                    }}
                    style={[styles.useBtn, isSelected && styles.useBtnSelected]}
                    accessibilityRole="button"
                    accessibilityLabel={`Attach ${track.title}`}
                  >
                    <Text variant="caption" style={{ color: isSelected ? colors.onAccent : colors.textPrimary, fontFamily: fonts.bold }}>
                      {isSelected ? 'Added' : 'Add'}
                    </Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: space.x3,
    maxHeight: 520,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    height: 44,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  moodRow: {
    gap: 8,
    paddingVertical: 2,
  },
  moodBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  list: {
    maxHeight: 360,
  },
  centerState: {
    paddingVertical: space.x8,
    alignItems: 'center',
    gap: space.x2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  rowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.surface2,
  },
  playThumb: {
    width: 46,
    height: 46,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.42)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtn: {
    paddingHorizontal: 14,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtnSelected: {
    backgroundColor: colors.accent,
  },
});
