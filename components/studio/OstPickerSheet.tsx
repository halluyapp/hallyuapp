import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import { Image as ExpoImage } from 'expo-image';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import {
  clampTrimWindow,
  formatTrackDuration,
  getCustomUploadedTracks,
  getFavoriteTracks,
  MUSIC_GENRES,
  type MusicGenre,
  OST_QUICK_MOODS,
  type OstTrack,
  saveCustomUploadedTrack,
  searchOstLibrary,
  toggleFavoriteTrack,
} from '../../lib/api/ost';
import { haptic } from '../../lib/hooks';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

interface OstPickerSheetProps {
  visible: boolean;
  initialQuery?: string;
  selectedId?: string;
  onClose: () => void;
  onSelect: (track: OstTrack) => void;
}

/**
 * Full Music & Sound Library:
 * - Full-length tracks (2–5+ min via Audius) alongside Pop, K-Pop, Afrobeats, R&B, Hip-Hop & Drama OSTs
 * - Inline start/end trim selector for cutting any slice of a track
 * - Custom MP3/M4A/WAV audio upload on web + persistent Favorites
 */
const GENRE_DEFAULT_QUERY: Record<MusicGenre, string> = {
  All: 'Korean Drama OST',
  'Full Tracks': 'Afrobeats Pop K-Pop',
  'K-Drama OST': 'Korean Drama OST',
  'K-Pop': 'K-Pop',
  Pop: 'Pop',
  Afrobeats: 'Afrobeats',
  'R&B': 'R&B',
  'Hip-Hop': 'Hip-Hop',
  Indie: 'Indie',
  'Lo-Fi': 'Lo-Fi beats',
  'C-Drama OST': 'Chinese Drama OST',
  'Anime OST': 'Anime OST',
  Favorites: '',
};

export function OstPickerSheet({ visible, initialQuery, selectedId, onClose, onSelect }: OstPickerSheetProps) {
  const toast = useToast();
  const defaultQuery = initialQuery?.trim() ? `${initialQuery.trim()} OST` : 'Korean Drama OST';
  const [query, setQuery] = useState(defaultQuery);
  const [genre, setGenre] = useState<MusicGenre>('All');
  const [tracks, setTracks] = useState<OstTrack[]>([]);
  const [favorites, setFavorites] = useState<OstTrack[]>([]);
  const [uploads, setUploads] = useState<OstTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [trimTrackId, setTrimTrackId] = useState<string | null>(null);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(30);

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeSoundRef = useRef<Audio.Sound | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
      setTrimTrackId(null);
    } else {
      if (initialQuery?.trim()) {
        setQuery(`${initialQuery.trim()} OST`);
      }
      void Promise.all([getFavoriteTracks(), getCustomUploadedTracks()]).then(([favs, ups]) => {
        setFavorites(favs);
        setUploads(ups);
      });
    }
  }, [visible, initialQuery, stopAudio]);

  useEffect(() => {
    if (!visible) return;
    if (genre === 'Favorites') {
      setTracks([...uploads, ...favorites]);
      setLoading(false);
      setError(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const q = query.trim() || (genre === 'All' || genre === 'Full Tracks' ? 'Korean Drama OST' : genre);
      setLoading(true);
      setError(null);
      try {
        const list = await searchOstLibrary(q, controller.signal, { genre, includeFullLength: true });
        if (!controller.signal.aborted) {
          setTracks(list);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Could not load tracks right now.');
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, genre, visible, favorites, uploads]);

  useEffect(() => {
    return () => {
      void stopAudio();
    };
  }, [stopAudio]);

  const togglePreview = async (track: OstTrack, bounds?: { startSec: number; endSec: number }) => {
    haptic.select();
    if (playingId === track.id && !bounds) {
      await stopAudio();
      return;
    }
    await stopAudio();
    setPlayingId(track.id);
    const startSec = bounds?.startSec ?? track.trimStartSec ?? 0;
    const endSec = bounds?.endSec ?? track.trimEndSec;
    try {
      if (Platform.OS === 'web') {
        const audio = new window.Audio(track.previewUrl);
        audio.onloadedmetadata = () => {
          if (startSec > 0 && Number.isFinite(audio.duration) && startSec < audio.duration) {
            audio.currentTime = startSec;
          }
        };
        audio.ontimeupdate = () => {
          if (endSec && audio.currentTime >= endSec) {
            void stopAudio();
          }
        };
        audio.onended = () => setPlayingId(null);
        audio.onerror = () => setPlayingId(null);
        webAudioRef.current = audio;
        await audio.play();
      } else {
        const { sound } = await Audio.Sound.createAsync(
          { uri: track.previewUrl },
          { shouldPlay: true, positionMillis: startSec * 1000 },
          (st) => {
            if (!st.isLoaded) return;
            if (endSec && st.positionMillis >= endSec * 1000) {
              void stopAudio();
              return;
            }
            if (st.didJustFinish) setPlayingId(null);
          },
        );
        nativeSoundRef.current = sound;
      }
    } catch {
      setPlayingId(null);
    }
  };

  const openTrimFor = (track: OstTrack) => {
    haptic.select();
    if (trimTrackId === track.id) {
      setTrimTrackId(null);
      return;
    }
    const { startSec, endSec } = clampTrimWindow(track.durationSec, track.trimStartSec, track.trimEndSec);
    setTrimTrackId(track.id);
    setTrimStart(startSec);
    setTrimEnd(endSec);
  };

  const handleToggleFav = async (track: OstTrack) => {
    haptic.select();
    const next = await toggleFavoriteTrack(track);
    setFavorites(next);
  };

  const handleWebAudioUpload = async (file: File) => {
    const objectUrl = URL.createObjectURL(file);
    let dur = 180;
    try {
      dur = await new Promise<number>((resolve) => {
        const probe = new window.Audio(objectUrl);
        probe.onloadedmetadata = () => resolve(Number.isFinite(probe.duration) && probe.duration > 0 ? Math.round(probe.duration) : 180);
        probe.onerror = () => resolve(180);
        setTimeout(() => resolve(180), 2500);
      });
    } catch {
      dur = 180;
    }
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Uploaded Sound';
    const custom: OstTrack = {
      id: `upload_${Date.now()}`,
      title: cleanName,
      artist: 'My Audio Upload',
      previewUrl: objectUrl,
      durationSec: dur,
      source: 'upload',
      genre: 'Custom Upload',
      fullLength: true,
    };
    const nextUploads = await saveCustomUploadedTrack(custom);
    setUploads(nextUploads);
    toast.show({ message: `Added "${cleanName}" (${formatTrackDuration(dur)})`, icon: 'musical-notes', tone: 'success' });
    void stopAudio();
    onSelect(custom);
    onClose();
  };

  const favIds = new Set(favorites.map((f) => f.id));

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        void stopAudio();
        onClose();
      }}
      title="Music & Sound Library"
      subtitle="Full tracks, Pop, K-Pop, Afrobeats, R&B & Drama OSTs · Trim any section"
    >
      <View style={styles.wrap}>
        {Platform.OS === 'web'
          ? React.createElement('input', {
              ref: fileInputRef,
              type: 'file',
              accept: 'audio/*,.mp3,.m4a,.wav',
              style: { display: 'none' },
              onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file) void handleWebAudioUpload(file);
              },
            })
          : null}

        {/* Search + Upload row */}
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Ionicons name="search" size={16} color={colors.textTertiary} />
            <TextInput
              value={query}
              onChangeText={(t) => {
                if (genre === 'Favorites') setGenre('All');
                setQuery(t);
              }}
              placeholder="Search songs, artists, Pop, Afrobeats, OST…"
              placeholderTextColor={colors.textTertiary}
              style={styles.searchInput}
              selectionColor={colors.accent}
              keyboardAppearance="dark"
              accessibilityLabel="Search music library"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={colors.textTertiary} />
              </Pressable>
            ) : null}
          </View>
          {Platform.OS === 'web' ? (
            <Pressable
              onPress={() => fileInputRef.current?.click()}
              style={styles.uploadBtn}
              accessibilityRole="button"
              accessibilityLabel="Upload audio track from device"
            >
              <Ionicons name="cloud-upload-outline" size={16} color={colors.textPrimary} />
              <Text variant="caption" style={{ fontFamily: fonts.bold }}>Upload</Text>
            </Pressable>
          ) : null}
        </View>

        {/* Genre strip */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
          {MUSIC_GENRES.map((g) => {
            const active = genre === g;
            return (
              <Pressable
                key={g}
                onPress={() => {
                  haptic.select();
                  setGenre(g);
                  if (g !== 'Favorites') {
                    const isDefaultOrPreset =
                      !query.trim() ||
                      query === defaultQuery ||
                      Object.values(GENRE_DEFAULT_QUERY).includes(query) ||
                      OST_QUICK_MOODS.some((m) => m.query === query);
                    if (isDefaultOrPreset) {
                      setQuery(GENRE_DEFAULT_QUERY[g] || defaultQuery);
                    }
                  }
                }}
                style={[styles.moodBtn, active && styles.moodBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={`Filter genre ${g}`}
              >
                <Text variant="caption" style={{ color: active ? colors.onAccent : colors.textSecondary, fontFamily: active ? fonts.bold : fonts.medium }}>
                  {g}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {/* Quick mood presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
          {OST_QUICK_MOODS.map((m) => (
            <Pressable
              key={m.label}
              onPress={() => {
                haptic.select();
                if (m.genre) setGenre(m.genre);
                setQuery(m.query);
              }}
              style={styles.presetBtn}
              accessibilityRole="button"
              accessibilityLabel={`Preset ${m.label}`}
            >
              <Text variant="caption" tone="tertiary">{m.label}</Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Track results */}
        {loading ? (
          <View style={styles.centerState}>
            <ActivityIndicator color={colors.accent} />
            <Text variant="caption" tone="secondary">Searching full tracks & songs…</Text>
          </View>
        ) : error ? (
          <View style={styles.centerState}>
            <Ionicons name="musical-notes-outline" size={24} color={colors.textTertiary} />
            <Text variant="caption" tone="secondary">{error}</Text>
          </View>
        ) : tracks.length === 0 ? (
          <View style={styles.centerState}>
            <Ionicons name="musical-notes-outline" size={24} color={colors.textTertiary} />
            <Text variant="caption" tone="secondary">
              {genre === 'Favorites'
                ? 'Tap the heart on any song or upload your own audio to save it here.'
                : `No tracks found for “${query}”. Try another song or artist.`}
            </Text>
          </View>
        ) : (
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: space.x4 }}>
            {tracks.map((track) => {
              const isPlaying = playingId === track.id;
              const isSelected = selectedId === track.id;
              const isTrimOpen = trimTrackId === track.id;
              const isFav = favIds.has(track.id);
              const durLabel = formatTrackDuration(track.durationSec ?? 30);
              const totalDur = Math.max(5, Math.round(track.durationSec ?? 30));

              return (
                <View key={track.id} style={[styles.rowWrap, isSelected && styles.rowSelected]}>
                  <View style={styles.row}>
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
                      <View style={styles.titleRow}>
                        <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                          {track.title}
                        </Text>
                        <Text
                          variant="caption"
                          style={{
                            color: track.fullLength ? colors.accentText : colors.textTertiary,
                            fontFamily: fonts.bold,
                            fontSize: 11,
                          }}
                        >
                          {track.fullLength ? `FULL · ${durLabel}` : durLabel}
                        </Text>
                      </View>
                      <Text variant="caption" tone="secondary" numberOfLines={1}>
                        {track.artist}{track.genre ? ` · ${track.genre}` : track.album ? ` · ${track.album}` : ''}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() => void handleToggleFav(track)}
                      hitSlop={8}
                      style={styles.iconBtn}
                      accessibilityRole="button"
                      accessibilityLabel={isFav ? `Remove ${track.title} from favorites` : `Save ${track.title} to favorites`}
                    >
                      <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={17} color={isFav ? colors.accent : colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => openTrimFor(track)}
                      style={[styles.trimToggleBtn, isTrimOpen && styles.trimToggleBtnActive]}
                      accessibilityRole="button"
                      accessibilityLabel={`Trim ${track.title}`}
                    >
                      <Ionicons name="cut-outline" size={14} color={isTrimOpen ? colors.accent : colors.textSecondary} />
                    </Pressable>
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

                  {isTrimOpen ? (
                    <View style={styles.trimBox}>
                      <View style={styles.trimHeader}>
                        <Text variant="caption" tone="secondary" numeric>
                          Clip: {formatTrackDuration(trimStart)} – {formatTrackDuration(trimEnd)} ({formatTrackDuration(trimEnd - trimStart)})
                        </Text>
                        <Pressable
                          onPress={() => void togglePreview(track, { startSec: trimStart, endSec: trimEnd })}
                          style={styles.trimPreviewBtn}
                        >
                          <Ionicons name="play" size={11} color={colors.accent} />
                          <Text variant="caption" style={{ color: colors.accentText, fontFamily: fonts.bold }}>
                            Test clip
                          </Text>
                        </Pressable>
                      </View>
                      <View style={styles.trimControls}>
                        <View style={styles.trimGroup}>
                          <Text variant="caption" tone="tertiary">Start</Text>
                          <Pressable onPress={() => setTrimStart((s) => Math.max(0, s - 5))} style={styles.stepBtn}>
                            <Text variant="caption">-5s</Text>
                          </Pressable>
                          <Pressable onPress={() => setTrimStart((s) => Math.min(trimEnd - 3, s + 5))} style={styles.stepBtn}>
                            <Text variant="caption">+5s</Text>
                          </Pressable>
                        </View>
                        <View style={styles.trimGroup}>
                          <Text variant="caption" tone="tertiary">End</Text>
                          <Pressable onPress={() => setTrimEnd((e) => Math.max(trimStart + 3, e - 5))} style={styles.stepBtn}>
                            <Text variant="caption">-5s</Text>
                          </Pressable>
                          <Pressable onPress={() => setTrimEnd((e) => Math.min(totalDur, e + 5))} style={styles.stepBtn}>
                            <Text variant="caption">+5s</Text>
                          </Pressable>
                        </View>
                        <Pressable
                          onPress={() => {
                            haptic.success();
                            void stopAudio();
                            onSelect({ ...track, trimStartSec: trimStart, trimEndSec: trimEnd });
                            onClose();
                          }}
                          style={styles.applyTrimBtn}
                        >
                          <Text variant="caption" style={{ color: colors.onAccent, fontFamily: fonts.bold }}>
                            Use {formatTrackDuration(trimEnd - trimStart)}
                          </Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : null}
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
    gap: space.x2,
    maxHeight: 560,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
  },
  searchBox: {
    flex: 1,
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
  uploadBtn: {
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  moodRow: {
    gap: 6,
    paddingVertical: 2,
  },
  moodBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  moodBtnActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  presetBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  list: {
    maxHeight: 360,
  },
  centerState: {
    paddingVertical: space.x8,
    alignItems: 'center',
    gap: space.x2,
  },
  rowWrap: {
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x2,
  },
  rowSelected: {
    borderColor: colors.accent,
    backgroundColor: colors.surface2,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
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
  iconBtn: {
    width: 32,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimToggleBtn: {
    width: 32,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trimToggleBtnActive: {
    backgroundColor: colors.accentSoft,
  },
  useBtn: {
    paddingHorizontal: 12,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  useBtnSelected: {
    backgroundColor: colors.accent,
  },
  trimBox: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    backgroundColor: colors.surface2,
    gap: 8,
  },
  trimHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  trimPreviewBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surface3,
  },
  trimControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  trimGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  stepBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surface3,
  },
  applyTrimBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
});
