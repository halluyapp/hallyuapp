import { Ionicons } from '@expo/vector-icons';
import { Audio } from '../../lib/av';
import React, { useEffect, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { searchMusicCatalog, type OstTrack } from '../../lib/api/ost';
import { probeAudioDurationMs } from '../../lib/studio/probe';
import { SFX_CATEGORIES } from '../../lib/studio/catalogs';
import {
  autoCutClipToBeats,
  detectBeatMarkersMs,
  duplicateAudioTrack,
  extractAudioFromClip,
  splitAudioTrackAt,
} from '../../lib/studio/operations';
import { uid, type StudioProject } from '../../lib/studio/project';
import { startVoiceover, type VoiceTake } from '../../lib/studio/voiceover';
import { syntheticPeaks, waveformPeaks } from '../../lib/studio/waveform';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { Slider } from './Slider';

interface Props {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  selectedClipId?: string | null;
  currentMs?: number;
  initialTab?: Tab;
}

type Tab = 'for-you' | 'ost' | 'moods' | 'sfx' | 'voice' | 'mixer';

const TABS: { key: Tab; label: string }[] = [
  { key: 'for-you', label: 'For you' },
  { key: 'ost', label: 'OST' },
  { key: 'moods', label: 'Moods' },
  { key: 'sfx', label: 'SFX' },
  { key: 'voice', label: 'Voice' },
  { key: 'mixer', label: 'Tracks' },
];

const MOODS: { label: string; query: string }[] = [
  { label: 'Romantic', query: 'romantic korean drama ost' },
  { label: 'Sad', query: 'sad korean drama ost ballad' },
  { label: 'Hype', query: 'kpop hype dance' },
  { label: 'Chill', query: 'lofi chill korean' },
  { label: 'Epic', query: 'korean drama orchestral ost' },
];

const SFX_LIBRARY: { id: string; label: string; category: typeof SFX_CATEGORIES[number]; durationMs: number; freq: number }[] = [
  { id: 'sfx-whoosh', label: 'Cinematic Whoosh', category: 'Transition', durationMs: 650, freq: 260 },
  { id: 'sfx-boom', label: 'Bass Impact Boom', category: 'Impact', durationMs: 1100, freq: 85 },
  { id: 'sfx-ding', label: 'Variety Pop Ding', category: 'UI & Variety', durationMs: 500, freq: 880 },
  { id: 'sfx-camera', label: 'Camera Shutter', category: 'UI & Variety', durationMs: 400, freq: 620 },
  { id: 'sfx-riser', label: 'Tension Riser', category: 'Transition', durationMs: 1800, freq: 440 },
  { id: 'sfx-heart', label: 'Heartbeat Thump', category: 'Atmosphere', durationMs: 900, freq: 65 },
  { id: 'sfx-vinyl', label: 'Record Scratch', category: 'Comedy', durationMs: 550, freq: 340 },
];

function createSynthSfxWavDataUrl(freq: number, durationMs: number): string {
  // Generates a real, playable 16-bit PCM WAV envelope for offline/client SFX without fake asset placeholders
  const sampleRate = 22050;
  const numSamples = Math.max(1000, Math.round((durationMs / 1000) * sampleRate));
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples;
    const env = Math.pow(1 - t, 1.8) * Math.min(1, t * 25);
    const f = freq * (1 - t * 0.35);
    const s = Math.sin(2 * Math.PI * f * (i / sampleRate)) * env * 0.65;
    view.setInt16(44 + i * 2, Math.max(-32767, Math.min(32767, Math.round(s * 32767))), true);
  }
  if (typeof btoa === 'undefined') return '';
  const bytes = new Uint8Array(buffer);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

const DEFAULT_QUERIES: Record<'for-you' | 'ost' | 'moods', string> = {
  'for-you': 'Korean Drama OST',
  ost: 'OST',
  moods: 'romantic korean drama ost',
};

export function AudioSheet({ visible, onClose, project, update, selectedClipId, currentMs = 0, initialTab }: Props) {
  useSeasonal();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>(initialTab ?? 'for-you');
  useEffect(() => {
    if (visible && initialTab) setTab(initialTab);
  }, [visible, initialTab]);
  const [catalogMode, setCatalogMode] = useState<'all' | 'full' | 'previews'>('all');
  const [query, setQuery] = useState('');
  const [mood, setMood] = useState<string | null>(null);
  const [sfxCat, setSfxCat] = useState<string>('All');
  const [results, setResults] = useState<OstTrack[]>([]);
  const [busy, setBusy] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);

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
      setQuery('');
      setMood(null);
    }
    return () => {
      void stopPreview();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || tab === 'voice' || tab === 'sfx' || tab === 'mixer') return;
    const effective = query.trim().length >= 2 ? query.trim() : mood ?? DEFAULT_QUERIES[tab];
    const controller = new AbortController();
    const t = setTimeout(() => {
      setBusy(true);
      searchMusicCatalog(effective, { mode: catalogMode, signal: controller.signal })
        .then((res) => {
          if (!controller.signal.aborted) setResults(res);
        })
        .catch(() => {
          if (!controller.signal.aborted) setResults([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setBusy(false);
        });
    }, 300);
    return () => {
      clearTimeout(t);
      controller.abort();
    };
  }, [query, tab, mood, visible, catalogMode]);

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
      const dur = Math.max(1000, total || 8000);
      const peaks = syntheticPeaks(track.id, 64);
      const beats = detectBeatMarkersMs(peaks, dur);
      draft.audio.push({
        id: uid('a'),
        kind: 'music',
        uri: track.previewUrl,
        label: `${track.title} · ${track.artist}`.slice(0, 60),
        startMs: 0,
        sourceDurationMs: (track.durationSec ?? 30) * 1000,
        durationMs: dur,
        volume: 0.85,
        fadeInMs: 400,
        fadeOutMs: 800,
        loop: true,
        ducking: true,
        beatMarkersMs: beats,
        sourceAttrib: 'iTunes 30s Preview (licensed preview URL)',
      });
      return draft;
    });
    void stopPreview();
    toast.show({ message: `“${track.title}” added with ${Math.max(1, Math.round(project.clips.length))} track layer(s)`, icon: 'musical-notes', tone: 'success' });
    onClose();
  };

  const addSfx = (sfx: typeof SFX_LIBRARY[number]) => {
    const uri = createSynthSfxWavDataUrl(sfx.freq, sfx.durationMs);
    if (!uri) {
      toast.show({ message: 'Could not generate WAV SFX on this runtime', tone: 'danger' });
      return;
    }
    update((draft) => {
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0) || 4000;
      draft.audio.push({
        id: uid('sfx'),
        kind: 'sfx',
        uri,
        label: sfx.label,
        sfxCategory: sfx.category,
        startMs: Math.max(0, Math.min(currentMs, Math.max(0, total - 300))),
        sourceDurationMs: sfx.durationMs,
        durationMs: sfx.durationMs,
        volume: 0.9,
        fadeInMs: 10,
        fadeOutMs: 120,
        loop: false,
      });
      return draft;
    });
    toast.show({ message: `${sfx.label} placed at ${(currentMs / 1000).toFixed(1)}s`, tone: 'success' });
  };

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

  const uploadAudio = (kind: 'music' | 'sfx' = 'music') => {
    if (Platform.OS !== 'web') {
      toast.show({ message: 'Local file audio import is available on Web — record a voiceover on mobile meanwhile', tone: 'default' });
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
        void (async () => {
          const sourceDurMs = await probeAudioDurationMs(uri, 30_000);
          const peaks = await waveformPeaks(uri, 64);
          const beats = detectBeatMarkersMs(peaks, sourceDurMs);
          update((draft) => {
            const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0) || 8000;
            const dur = kind === 'sfx' ? Math.min(sourceDurMs, 3000) : Math.max(sourceDurMs, total);
            draft.audio.push({
              id: uid('a'),
              kind,
              uri,
              label: file.name.slice(0, 60),
              startMs: kind === 'sfx' ? currentMs : 0,
              sourceDurationMs: sourceDurMs,
              durationMs: dur,
              volume: 0.9,
              fadeInMs: 200,
              fadeOutMs: 400,
              loop: kind === 'music',
              beatMarkersMs: beats,
              sourceAttrib: 'User imported audio file',
            });
            return draft;
          });
          toast.show({ message: `${kind === 'sfx' ? 'SFX' : 'Music'} imported (${(sourceDurMs / 1000).toFixed(1)}s)`, icon: 'checkmark-circle', tone: 'success' });
          setTab('mixer');
        })();
      };
      input.click();
    } catch {
      toast.show({ message: 'That audio file could not be read', tone: 'danger' });
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Audio Studio"
      subtitle="Multi-track music, SFX, voiceover, beats & fades"
      detent="full"
      scroll={false}
      footer={
        <View style={styles.footer}>
          <Pressable
            onPress={() => (tab === 'voice' ? (recording ? void stopRec() : void startRec()) : setTab('voice'))}
            style={[styles.recordBtn, { backgroundColor: recording ? colors.danger : colors.accent }]}
            accessibilityRole="button"
            accessibilityLabel={recording ? 'Stop voiceover' : 'Record voiceover'}
          >
            <Ionicons name={recording ? 'stop' : 'mic'} size={18} color="#fff" />
            <Text variant="label" tone="onAccent">
              {recording ? 'Stop recording' : 'Voiceover'}
            </Text>
          </Pressable>
          <Pressable onPress={() => uploadAudio(tab === 'sfx' ? 'sfx' : 'music')} style={styles.uploadBtn} accessibilityRole="button" accessibilityLabel="Import local audio">
            <Text variant="label">Import Audio</Text>
          </Pressable>
        </View>
      }
    >
      <View style={styles.body}>
        {tab !== 'sfx' && tab !== 'voice' && tab !== 'mixer' ? (
          <View style={{ gap: space.x2 }}>
            <TextField value={query} onChangeText={setQuery} placeholder="Search OST, K-pop, moods…" leading="search" label="" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
              {(
                [
                  { key: 'all', label: 'All Catalog' },
                  { key: 'full', label: 'Full Tracks (Audius)' },
                  { key: 'previews', label: '30s Previews (OST)' },
                ] as const
              ).map((m) => (
                <Chip key={m.key} label={m.label} selected={catalogMode === m.key} onPress={() => setCatalogMode(m.key)} />
              ))}
            </ScrollView>
          </View>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
          {TABS.map((t) => {
            const active = tab === t.key;
            return (
              <Pressable
                key={t.key}
                onPress={() => {
                  setTab(t.key);
                  setMood(null);
                }}
                style={styles.tab}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text variant="label" tone={active ? 'primary' : 'tertiary'}>
                  {t.key === 'mixer' ? `${t.label} (${project.audio.length})` : t.label}
                </Text>
                {active ? <View style={[styles.tabUnderline, { backgroundColor: colors.accent }]} /> : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {tab === 'mixer' ? (
          <ScrollView contentContainerStyle={styles.listBody}>
            {(() => {
              const targetClip = project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null;
              if (!targetClip) return null;
              if (targetClip.still) {
                return (
                  <View style={styles.mixerCard}>
                    <View style={styles.mixerHead}>
                      <Ionicons name="image-outline" size={18} color={colors.textSecondary} />
                      <View style={{ flex: 1 }}>
                        <Text variant="label" numberOfLines={1}>{targetClip.label || 'Still Clip'} · No Embedded Audio</Text>
                        <Text variant="caption" tone="tertiary">
                          Photo & scene card clips are silent. Add music, SFX, or voiceover to mix tracks.
                        </Text>
                      </View>
                    </View>
                    <View style={styles.mixerActions}>
                      <Chip label="Browse OST" tone="accent" size="sm" onPress={() => setTab('ost')} />
                      <Chip label="Add SFX" size="sm" onPress={() => setTab('sfx')} />
                      <Chip label="Voiceover" size="sm" onPress={() => setTab('voice')} />
                    </View>
                  </View>
                );
              }
              return (
                <View style={styles.mixerCard}>
                  <View style={styles.mixerHead}>
                    <Ionicons name="film-outline" size={18} color={colors.accent} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" numberOfLines={1}>Video Clip Audio · {Math.round((targetClip.volume ?? 1) * 100)}%</Text>
                      <Text variant="caption" tone="tertiary">
                        Adjust original video gain (up to 200%) or detach into an editable track
                      </Text>
                    </View>
                    <Chip
                      label={targetClip.muted ? 'Muted' : 'Mute'}
                      selected={Boolean(targetClip.muted)}
                      size="sm"
                      onPress={() =>
                        update((d) => ({
                          ...d,
                          clips: d.clips.map((c) => (c.id === targetClip.id ? { ...c, muted: !c.muted } : c)),
                        }))
                      }
                    />
                    <Chip
                      label="Extract"
                      tone="accent"
                      size="sm"
                      onPress={() => {
                        let extracted = false;
                        update((d) => {
                          const res = extractAudioFromClip(d, targetClip.id);
                          extracted = !!res.audioTrackId;
                          return res.project;
                        });
                        toast.show({
                          message: extracted ? 'Extracted clip audio to timeline' : 'Clip has no extractable audio',
                          tone: extracted ? 'success' : 'default',
                        });
                      }}
                    />
                  </View>
                  <Slider
                    value={targetClip.volume ?? 1}
                    min={0}
                    max={2}
                    step={0.05}
                    accessibilityLabel="Clip audio volume"
                    onChange={(v) =>
                      update((d) => ({
                        ...d,
                        clips: d.clips.map((c) => (c.id === targetClip.id ? { ...c, volume: v } : c)),
                      }))
                    }
                  />
                </View>
              );
            })()}
            {!project.audio.length ? (
              <Text variant="caption" tone="tertiary" style={styles.empty}>No music, SFX or voiceover added yet.</Text>
            ) : (
              project.audio.map((track) => {
                const pitchVal = track.pitch ?? 1;
                const beatCount = track.beatMarkersMs?.length ?? 0;
                const targetClip = project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null;
                return (
                  <View key={track.id} style={styles.mixerCard}>
                    <View style={styles.mixerHead}>
                      <Ionicons
                        name={track.kind === 'voice' ? 'mic-outline' : track.kind === 'sfx' ? 'flash-outline' : 'musical-notes-outline'}
                        size={18}
                        color={colors.accent}
                      />
                      <View style={{ flex: 1 }}>
                        <Text variant="label" numberOfLines={1}>{track.label}</Text>
                        <Text variant="caption" tone="tertiary">
                          {(track.startMs / 1000).toFixed(1)}s · {(track.durationMs / 1000).toFixed(1)}s
                          {beatCount ? ` · ${beatCount} beats` : ''}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => update((d) => ({ ...d, audio: d.audio.filter((x) => x.id !== track.id) }))}
                        hitSlop={8}
                        accessibilityLabel={`Remove ${track.label}`}
                      >
                        <Ionicons name="trash-outline" size={18} color={colors.danger} />
                      </Pressable>
                    </View>

                    <Text variant="caption" tone="secondary">Volume · {Math.round(track.volume * 100)}%</Text>
                    <Slider
                      value={track.volume}
                      min={0}
                      max={2}
                      step={0.05}
                      accessibilityLabel={`${track.label} volume`}
                      onChange={(v) =>
                        update((d) => ({
                          ...d,
                          audio: d.audio.map((x) => (x.id === track.id ? { ...x, volume: v } : x)),
                        }))
                      }
                    />

                    <Text variant="caption" tone="secondary">Pitch / Speed · {pitchVal.toFixed(2)}×</Text>
                    <Slider
                      value={pitchVal}
                      min={0.75}
                      max={1.5}
                      step={0.05}
                      accessibilityLabel={`${track.label} pitch`}
                      onChange={(v) =>
                        update((d) => ({
                          ...d,
                          audio: d.audio.map((x) => (x.id === track.id ? { ...x, pitch: v } : x)),
                        }))
                      }
                    />

                    <View style={styles.mixerActions}>
                      <Chip
                        label={track.muted ? 'Muted' : 'Mute'}
                        selected={Boolean(track.muted)}
                        size="sm"
                        onPress={() =>
                          update((d) => ({
                            ...d,
                            audio: d.audio.map((x) => (x.id === track.id ? { ...x, muted: !x.muted } : x)),
                          }))
                        }
                      />
                      <Chip
                        label="Auto-Duck"
                        selected={Boolean(track.ducking)}
                        size="sm"
                        onPress={() =>
                          update((d) => ({
                            ...d,
                            audio: d.audio.map((x) => (x.id === track.id ? { ...x, ducking: !x.ducking } : x)),
                          }))
                        }
                      />
                      {pitchVal !== 1 ? (
                        <Chip
                          label="Reset 1×"
                          size="sm"
                          onPress={() =>
                            update((d) => ({
                              ...d,
                              audio: d.audio.map((x) => (x.id === track.id ? { ...x, pitch: 1 } : x)),
                            }))
                          }
                        />
                      ) : null}
                      {beatCount > 0 && targetClip ? (
                        <Chip
                          label="Auto-Cut to Beats"
                          tone="accent"
                          size="sm"
                          onPress={() => {
                            let cuts = 0;
                            const absBeats = (track.beatMarkersMs ?? []).map((b) => track.startMs + b);
                            update((d) => {
                              const res = autoCutClipToBeats(d, targetClip.id, absBeats);
                              cuts = res.splitCount;
                              return res.project;
                            });
                            toast.show({
                              message:
                                cuts > 0
                                  ? `Auto-cut clip at ${cuts} beat${cuts === 1 ? '' : 's'}`
                                  : 'No interior beats fell cleanly inside the selected clip',
                              tone: cuts > 0 ? 'success' : 'default',
                            });
                          }}
                        />
                      ) : null}
                      <Chip
                        label="Split Here"
                        size="sm"
                        onPress={() => update((d) => splitAudioTrackAt(d, track.id, currentMs))}
                      />
                      <Chip
                        label="Duplicate"
                        size="sm"
                        onPress={() => update((d) => duplicateAudioTrack(d, track.id))}
                      />
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>
        ) : tab === 'sfx' ? (
          <ScrollView contentContainerStyle={styles.listBody}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
              {['All', ...SFX_CATEGORIES].map((c) => (
                <Chip key={c} label={c} selected={sfxCat === c} onPress={() => setSfxCat(c)} />
              ))}
            </ScrollView>
            {SFX_LIBRARY.filter((s) => sfxCat === 'All' || s.category === sfxCat).map((sfx) => (
              <View key={sfx.id} style={styles.row}>
                <View style={[styles.art, styles.artFallback]}>
                  <Ionicons name="flash" size={18} color={colors.accent} />
                </View>
                <View style={styles.rowBody}>
                  <Text variant="label">{sfx.label}</Text>
                  <Text variant="caption" tone="secondary">{sfx.category} · {(sfx.durationMs / 1000).toFixed(1)}s</Text>
                </View>
                <Chip label="Add" tone="accent" size="sm" onPress={() => addSfx(sfx)} />
              </View>
            ))}
          </ScrollView>
        ) : tab === 'voice' ? (
          <ScrollView contentContainerStyle={styles.listBody}>
            <View style={styles.recRow}>
              <Pressable
                onPress={recording ? () => void stopRec() : () => void startRec()}
                style={[styles.recBig, { borderColor: colors.accent, backgroundColor: recording ? colors.danger : colors.accentSoft }]}
                accessibilityRole="button"
                accessibilityLabel={recording ? 'Stop recording' : 'Start recording'}
              >
                <Ionicons name={recording ? 'stop' : 'mic'} size={30} color={recording ? '#fff' : colors.accent} />
              </Pressable>
              <View style={{ flex: 1 }}>
                <Text variant="label">{recording ? 'Recording… tap to stop' : 'Tap to record a voiceover'}</Text>
                <Text variant="caption" tone="secondary">Inserted at playhead with retake list below.</Text>
              </View>
            </View>
            {takes.map((t) => (
              <View key={t.id} style={styles.row}>
                <View style={[styles.art, styles.artFallback]}>
                  <Ionicons name="mic" size={18} color={colors.accent} />
                </View>
                <View style={styles.rowBody}>
                  <Text variant="label">Take</Text>
                  <Text variant="caption" tone="secondary">{(t.durationMs / 1000).toFixed(1)}s</Text>
                </View>
                <Chip label="Add" tone="accent" size="sm" onPress={() => addTake(t)} />
              </View>
            ))}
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

            {busy ? <Text variant="caption" tone="tertiary" style={styles.empty}>Searching…</Text> : null}

            {results.map((t) => {
              const added = isAdded(t);
              const playing = playingId === t.id;
              return (
                <View key={t.id} style={[styles.row, added && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
                  <Pressable onPress={() => void preview(t)} accessibilityLabel={`Preview ${t.title}`}>
                    {t.artworkUrl ? (
                      <Image source={{ uri: t.artworkUrl }} style={styles.art} />
                    ) : (
                      <View style={[styles.art, styles.artFallback]}>
                        <Ionicons name="musical-notes" size={18} color={colors.accent} />
                      </View>
                    )}
                  </Pressable>
                  <Pressable onPress={() => void preview(t)} style={styles.rowBody}>
                    <Text variant="label" numberOfLines={1}>{t.title}</Text>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      {t.artist} · 30s preview
                    </Text>
                  </Pressable>
                  <View style={styles.miniWave}>
                    {syntheticPeaks(t.id, 12).map((v, i) => (
                      <View key={i} style={[styles.miniBar, { height: Math.max(3, v * 22), backgroundColor: added ? colors.accent : colors.textTertiary }]} />
                    ))}
                  </View>
                  <Pressable
                    onPress={() => (added ? setTab('mixer') : addTrack(t))}
                    style={[styles.rowAction, added && { backgroundColor: colors.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel={added ? `Configure ${t.title}` : `Add ${t.title}`}
                  >
                    <Ionicons name={added ? 'options-outline' : playing ? 'pause' : 'add'} size={16} color={added ? '#fff' : colors.textPrimary} />
                  </Pressable>
                </View>
              );
            })}
            {!results.length && !busy ? (
              <Text variant="caption" tone="tertiary" style={styles.empty}>
                Search licensed OST previews or import your own audio file below.
              </Text>
            ) : null}
          </ScrollView>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.x3, paddingTop: space.x1 },
  tabs: { flexDirection: 'row', gap: space.x4, borderBottomWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: space.x1 },
  tab: { alignItems: 'center', paddingVertical: space.x3, gap: 4 },
  tabUnderline: { position: 'absolute', bottom: -1, height: 2.5, width: '100%', borderRadius: 2 },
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
  art: { width: 48, height: 48, borderRadius: radius.xs, backgroundColor: colors.surface3 },
  artFallback: { alignItems: 'center', justifyContent: 'center' },
  rowBody: { flex: 1, gap: 2 },
  miniWave: { flexDirection: 'row', alignItems: 'center', gap: 1.5, height: 24 },
  miniBar: { width: 2, borderRadius: 1 },
  rowAction: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { textAlign: 'center', paddingVertical: space.x4 },
  mixerCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: space.x2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  mixerHead: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  mixerActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x1 },
  footer: { flexDirection: 'row', gap: space.x3, alignItems: 'center' },
  recordBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    borderRadius: radius.full,
    paddingVertical: space.x4,
  },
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
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
