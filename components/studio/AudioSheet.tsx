import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { searchOstLibrary, type OstTrack } from '../../lib/api/ost';
import { syntheticPeaks } from '../../lib/studio/waveform';
import { uid, type StudioProject } from '../../lib/studio/project';
import { startVoiceover, type VoiceTake } from '../../lib/studio/voiceover';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';

interface Props {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  currentMs?: number;
}

type Tab = 'for-you' | 'ost' | 'moods' | 'voice';

const TABS: { key: Tab; label: string }[] = [
  { key: 'for-you', label: 'For you' },
  { key: 'ost', label: 'OST' },
  { key: 'moods', label: 'Moods' },
  { key: 'voice', label: 'Voiceover' },
];

const MOODS: { label: string; query: string }[] = [
  { label: 'Romantic', query: 'romantic korean drama ost' },
  { label: 'Sad', query: 'sad korean drama ost ballad' },
  { label: 'Hype', query: 'kpop hype dance' },
  { label: 'Chill', query: 'lofi chill korean' },
  { label: 'Epic', query: 'korean drama orchestral ost' },
];

const DEFAULT_QUERIES: Record<Exclude<Tab, 'voice'>, string> = {
  'for-you': 'Korean Drama OST',
  ost: 'OST',
  moods: 'romantic korean drama ost',
};

/**
 * "Add sound" from the locked design: search, For you / OST / Moods / Voiceover
 * tabs, artwork rows with mini-waveforms and preview, then Record voiceover / Upload.
 */
export function AudioSheet({ visible, onClose, project, update, currentMs = 0 }: Props) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>('for-you');
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState<string | null>(null);
  const [results, setResults] = useState<OstTrack[]>([]);
  const [busy, setBusy] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

  // voiceover state
  const [recording, setRecording] = useState(false);
  const [takes, setTakes] = useState<(VoiceTake & { id: string })[]>([]);
  const recRef = useRef<Awaited<ReturnType<typeof startVoiceover>> | null>(null);

  const stopPreview = async () => {
    const s = soundRef.current;
    soundRef.current = null;
    setPlayingId(null);
    if (s) {
      try {
        await s.unloadAsync();
      } catch {
        /* gone */
      }
    }
  };

  useEffect(() => {
    if (!visible) {
      void stopPreview();
      setTab('for-you');
      setQuery('');
      setMood(null);
    }
    return () => {
      void stopPreview();
    };
  }, [visible]);

  // Search per tab.
  useEffect(() => {
    if (!visible || tab === 'voice') return;
    const effective = query.trim().length >= 2 ? query.trim() : mood ?? DEFAULT_QUERIES[tab];
    const t = setTimeout(() => {
      setBusy(true);
      searchOstLibrary(effective)
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setBusy(false));
    }, 300);
    return () => clearTimeout(t);
  }, [query, tab, mood, visible]);

  const preview = async (track: OstTrack) => {
    if (playingId === track.id) {
      await stopPreview();
      return;
    }
    await stopPreview();
    try {
      const { sound } = await Audio.Sound.createAsync({ uri: track.previewUrl }, { shouldPlay: true, volume: 0.9 });
      soundRef.current = sound;
      setPlayingId(track.id);
    } catch {
      toast.show({ message: 'Could not play this preview', tone: 'danger' });
    }
  };

  const isAdded = (t: OstTrack) => project.audio.some((a) => a.kind === 'music' && a.uri === t.previewUrl);

  const addTrack = (track: OstTrack) => {
    update((draft) => {
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
      if (draft.audio.some((a) => a.kind === 'music' && a.uri === track.previewUrl)) return draft;
      draft.audio = draft.audio.filter((a) => a.kind !== 'music');
      draft.audio.push({
        id: uid('a'),
        kind: 'music',
        uri: track.previewUrl,
        label: `${track.title} · ${track.artist}`.slice(0, 60),
        startMs: 0,
        sourceDurationMs: (track.durationSec ?? 30) * 1000,
        durationMs: Math.max(1000, total),
        volume: 0.9,
        fadeInMs: 400,
        fadeOutMs: 800,
        loop: true,
      });
      return draft;
    });
    void stopPreview();
    toast.show({ message: `“${track.title}” added to the cut`, icon: 'musical-notes', tone: 'success' });
    onClose();
  };

  const removeMusic = () =>
    update((draft) => {
      draft.audio = draft.audio.filter((a) => a.kind !== 'music');
      return draft;
    });

  const startRec = async () => {
    try {
      recRef.current = await startVoiceover();
      setRecording(true);
    } catch {
      toast.show({ message: 'Mic permission is needed to record', tone: 'danger' });
    }
  };
  const stopRec = async () => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    const take = await rec.stop();
    setRecording(false);
    if (take) setTakes((t) => [{ ...take, id: uid('v') }, ...t]);
  };
  const addTake = (take: VoiceTake & { id: string }) => {
    update((draft) => {
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
      draft.audio.push({
        id: uid('a'),
        kind: 'voice',
        uri: take.uri,
        label: 'Voiceover',
        startMs: Math.max(0, Math.min(currentMs, Math.max(0, total - 500))),
        sourceDurationMs: take.durationMs,
        durationMs: take.durationMs,
        volume: 1,
        fadeInMs: 0,
        fadeOutMs: 200,
        loop: false,
      });
      return draft;
    });
    onClose();
  };

  const uploadAudio = () => {
    if (Platform.OS !== 'web') {
      toast.show({ message: 'Audio upload lands in the next build — record a voiceover meanwhile', tone: 'default' });
      return;
    }
    try {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'audio/*';
      input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        const uri = URL.createObjectURL(file);
        update((draft) => {
          const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
          draft.audio = draft.audio.filter((a) => a.kind !== 'music');
          draft.audio.push({
            id: uid('a'),
            kind: 'music',
            uri,
            label: file.name.slice(0, 60),
            startMs: 0,
            sourceDurationMs: 30_000,
            durationMs: Math.max(1000, total),
            volume: 0.9,
            fadeInMs: 300,
            fadeOutMs: 600,
            loop: true,
          });
          return draft;
        });
        toast.show({ message: 'Sound uploaded', icon: 'checkmark-circle', tone: 'success' });
        onClose();
      };
      input.click();
    } catch {
      toast.show({ message: 'That file could not be read', tone: 'danger' });
    }
  };

  const musicTrack = project.audio.find((a) => a.kind === 'music');

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Add sound"
      detent="full"
      scroll={false}
      footer={
        <View style={styles.footer}>
          <Pressable
            onPress={() => (tab === 'voice' ? (recording ? void stopRec() : void startRec()) : setTab('voice'))}
            style={[styles.recordBtn, recording && styles.recordBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop voiceover' : 'Record voiceover'}
          >
            <Ionicons name={recording ? 'stop' : 'mic'} size={18} color="#fff" />
            <Text variant="label" tone="onAccent">
              {recording ? 'Stop recording' : 'Record voiceover'}
            </Text>
          </Pressable>
          <Pressable onPress={uploadAudio} style={styles.uploadBtn} accessibilityRole="button" accessibilityLabel="Upload audio file">
            <Text variant="label">Upload</Text>
          </Pressable>
        </View>
      }
    >
      <View style={styles.body}>
        <TextField value={query} onChangeText={setQuery} placeholder="Search OST, songs, moods" leading="search" label="" />

        {/* Tabs */}
        <View style={styles.tabs}>
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  setTab(t.key);
                  setMood(null);
                }}
                style={[styles.tab, active && styles.tabActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text variant="label" tone={active ? 'primary' : 'tertiary'}>
                  {t.label}
                </Text>
                {active ? <View style={styles.tabUnderline} /> : null}
              </Pressable>
            );
          })}
        </View>

        {tab === 'voice' ? (
          <ScrollView contentContainerStyle={styles.listBody}>
            <View style={styles.recRow}>
              <Pressable
                onPress={recording ? () => void stopRec() : () => void startRec()}
                style={[styles.recBig, recording && styles.recordBtnActive]}
                accessibilityRole="button"
                accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
              >
                <Ionicons name={recording ? 'stop' : 'mic'} size={30} color={recording ? '#fff' : colors.accent} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text variant="label">{recording ? 'Recording… tap to stop' : 'Tap to record a voiceover'}</Text>
                <Text variant="caption" tone="secondary">
                  Added at the playhead — no length limit.
                </Text>
              </View>
            </View>
            {takes.map((t) => (
              <View key={t.id} style={styles.row}>
                <View style={[styles.art, styles.artFallback]}>
                  <Ionicons name="mic" size={18} color={colors.accent} />
                </View>
                <View style={styles.rowBody}>
                  <Text variant="label">Take</Text>
                  <Text variant="caption" tone="secondary">
                    {(t.durationMs / 1000).toFixed(1)}s
                  </Text>
                </View>
                <Chip label="Add" tone="accent" size="sm" onPress={() => addTake(t)} />
              </View>
            ))}
            {!takes.length && !recording ? (
              <Text variant="caption" tone="tertiary" style={styles.empty}>
                Takes stack up here until you add one to the cut.
              </Text>
            ) : null}
          </ScrollView>
        ) : (
          <ScrollView contentContainerStyle={styles.listBody} keyboardShouldPersistTaps="handled">
            {tab === 'moods' ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
                {MOODS.map((m) => (
                  <Chip
                    key={m.label}
                    label={m.label}
                    selected={mood === m.query}
                    onPress={() => {
                      setMood(mood === m.query ? null : m.query);
                      setQuery('');
                    }}
                  />
                ))}
              </ScrollView>
            ) : null}

            {busy ? (
              <Text variant="caption" tone="tertiary" style={styles.empty}>
                Searching…
              </Text>
            ) : null}

            {results.map((t) => {
              const added = isAdded(t);
              const playing = playingId === t.id;
              return (
                <View key={t.id} style={[styles.row, added && styles.rowSelected]}>
                  <Pressable onPress={() => void preview(t)} accessibilityLabel={`Preview ${t.title}`}>
                    {t.artworkUrl ? (
                      <Image source={{ uri: t.artworkUrl }} style={styles.art} />
                    ) : (
                      <View style={[styles.art, styles.artFallback]}>
                        <Ionicons name="musical-notes" size={18} color={colors.accent} />
                      </View>
                    )}
                  </Pressable>
                  <Pressable onPress={() => void preview(t)} style={styles.rowBody} accessibilityLabel={`Preview ${t.title}`}>
                    <Text variant="label" numberOfLines={1}>
                      {t.title}
                    </Text>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      {t.artist}
                      {t.durationSec ? ` · ${Math.floor(t.durationSec / 60)}:${String(t.durationSec % 60).padStart(2, '0')}` : ''}
                    </Text>
                  </Pressable>
                  <View style={[styles.miniWave, added && styles.miniWaveActive]}>
                    {syntheticPeaks(t.id, 14).map((v, i) => (
                      <View
                        key={i}
                        style={[
                          styles.miniBar,
                          {
                            height: Math.max(3, v * 22),
                            backgroundColor: added ? colors.accent : colors.textTertiary,
                          },
                        ]}
                      />
                    ))}
                  </View>
                  <Pressable
                    onPress={() => (added ? removeMusic() : addTrack(t))}
                    style={[styles.rowAction, added && styles.rowActionAdded]}
                    accessibilityRole="button"
                    accessibilityLabel={added ? `Remove ${t.title}` : `Add ${t.title}`}
                  >
                    <Ionicons
                      name={added ? 'checkmark' : playing ? 'pause' : 'play'}
                      size={16}
                      color={added ? '#fff' : colors.textPrimary}
                    />
                  </Pressable>
                </View>
              );
            })}
            {!results.length && !busy ? (
              <Text variant="caption" tone="tertiary" style={styles.empty}>
                Try “Queen of Tears”, “Stay With Me”, or a mood above.
              </Text>
            ) : null}

            {musicTrack ? (
              <View style={styles.currentWrap}>
                <Text variant="caption" tone="secondary">
                  In this cut: {musicTrack.label}
                </Text>
                <Chip label="Remove" tone="warm" size="sm" onPress={removeMusic} />
              </View>
            ) : null}
          </ScrollView>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.x3, paddingTop: space.x1 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.borderSubtle },
  tab: { flex: 1, alignItems: 'center', paddingVertical: space.x3, gap: 4 },
  tabActive: {},
  tabUnderline: { position: 'absolute', bottom: -1, height: 2.5, width: '55%', backgroundColor: colors.accent, borderRadius: 2 },
  listBody: { gap: space.x2, paddingBottom: space.x4 },
  moodRow: { gap: space.x2, paddingVertical: space.x1 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x2,
    borderWidth: 1.5,
    borderColor: 'transparent',
  },
  rowSelected: { borderColor: colors.accent, backgroundColor: 'rgba(225,29,72,0.10)' },
  art: { width: 48, height: 48, borderRadius: radius.xs, backgroundColor: colors.surface3 },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  miniWave: { flexDirection: 'row', alignItems: 'center', gap: 1.5, height: 24 },
  miniWaveActive: {},
  miniBar: { width: 2, borderRadius: 1 },
  rowAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowActionAdded: { backgroundColor: colors.accent },
  empty: { textAlign: 'center', paddingVertical: space.x4 },
  currentWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x3,
    marginTop: space.x2,
    paddingTop: space.x3,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
  },
  footer: { flexDirection: 'row', gap: space.x3, alignItems: 'center' },
  recordBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingVertical: space.x4,
  },
  recordBtnActive: { backgroundColor: '#B01038' },
  uploadBtn: {
    paddingHorizontal: space.x5,
    paddingVertical: space.x4,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface2,
  },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: space.x4, paddingVertical: space.x3 },
  recBig: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
