import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-av';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { searchOstLibrary, type OstTrack } from '../../lib/api/ost';
import { EFFECTS, ENTRANCES, EXITS, FILTERS, STICKER_EMOJI, TEXT_PRESETS, TRANSITIONS, type FilterDef } from '../../lib/studio/catalogs';
import { generateNariCut } from '../../lib/studio/nariCut';
import { SPEEDS, uid, type ClipModel, type OverlayModel, type StudioProject } from '../../lib/studio/project';
import { startVoiceover, type VoiceTake } from '../../lib/studio/voiceover';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { Slider } from './Slider';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  selectedClipId?: string | null;
  currentMs?: number;
}

const useClipTarget = (project: StudioProject, selectedClipId?: string | null) => {
  const clip = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const apply = (fn: (c: ClipModel) => void, allIfNone = true) => (draft: StudioProject) => {
    const target = draft.clips.find((c) => c.id === selectedClipId);
    if (target) fn(target);
    else if (allIfNone) draft.clips.forEach(fn);
    return draft;
  };
  return { clip, apply };
};

const Hint = ({ children }: { children: React.ReactNode }) => (
  <Text variant="caption" tone="secondary" style={styles.hint}>
    {children}
  </Text>
);

/** Representative swatch color for a filter grade (purely cosmetic, deterministic). */
const swatchFor = (f: FilterDef): string => {
  if (f.id === 'none') return colors.surface3;
  const g = f.grade;
  if (g.saturation <= -80) return '#8A8A93';
  if (g.temperature >= 25) return '#FFB36B';
  if (g.temperature <= -25) return '#7AA7FF';
  if (g.tint >= 10) return '#FF9EC6';
  if (g.tint <= -10) return '#8FE3B8';
  if (g.fade >= 25) return '#E7D9BE';
  if (g.saturation >= 30) return '#FF6FB5';
  if (g.contrast >= 20) return '#9AA7C7';
  return '#B9A7E8';
};

/* ── Filters ─────────────────────────────────────────────────────────────── */

export function FilterSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  const { clip, apply } = useClipTarget(project, selectedClipId);
  return (
    <Sheet visible={visible} onClose={onClose} title="Filters" subtitle={clip ? 'This clip' : 'Applies to every clip'} scroll>
      <View style={styles.grid}>
        {FILTERS.map((f) => {
          const active = clip ? clip.filterId === f.id : project.clips.every((c) => c.filterId === f.id);
          return (
            <Pressable
              key={f.id}
              onPress={() => update(apply((c) => (c.filterId = f.id)))}
              style={[styles.gridCard, active && styles.gridCardActive]}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${f.label}`}
              accessibilityState={{ selected: active }}
            >
              <View style={[styles.swatch, { backgroundColor: swatchFor(f) }]} />
              <Text variant="caption" numberOfLines={1} style={styles.gridLabel}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Hint>Filters preview live on the stage above.</Hint>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Transitions ─────────────────────────────────────────────────────────── */

export function TransitionSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  const { clip, apply } = useClipTarget(project, selectedClipId);
  const current = clip?.transitionOut;
  return (
    <Sheet visible={visible} onClose={onClose} title="Transition" subtitle={clip ? 'Joins this clip to the next' : 'Select a clip first'} scroll>
      <View style={styles.list}>
        {TRANSITIONS.map((t) => {
          const active = current ? current.id === t.id : t.id === 'cut';
          return (
            <Pressable
              key={t.id}
              onPress={() =>
                update(
                  apply((c) => {
                    c.transitionOut = t.id === 'cut' ? null : { id: t.id, durationMs: current?.durationMs ?? t.defaultMs ?? 500 };
                  }),
                )
              }
              style={[styles.row, active && styles.rowActive]}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={t.icon as keyof typeof Ionicons.glyphMap} size={20} color={active ? colors.accent : colors.textSecondary} />
              <View style={styles.rowBody}>
                <Text variant="label">{t.label}</Text>
                <Text variant="caption" tone="secondary">
                  {t.id === 'cut' ? 'Hard cut, no overlap' : `~${Math.round(t.defaultMs / 100) / 10}s default`}
                </Text>
              </View>
              {active ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
            </Pressable>
          );
        })}
      </View>
      {current ? (
        <View style={styles.sliderBlock}>
          <Text variant="label">Duration · {Math.round(current.durationMs / 100) / 10}s</Text>
          <Slider
            value={current.durationMs}
            min={200}
            max={1500}
            step={100}
            accessibilityLabel="Transition duration"
            onChange={(v) =>
              update(
                apply((c) => {
                  if (c.transitionOut) c.transitionOut.durationMs = v;
                }),
              )
            }
          />
        </View>
      ) : null}
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Text overlays (+ keyframe controls) ────────────────────────────────── */

interface TextSheetProps extends SheetProps {
  editing?: OverlayModel | null;
}

const presetStyleOf = (presetId: string) => {
  const p = TEXT_PRESETS.find((t) => t.id === presetId) ?? TEXT_PRESETS[0]!;
  return {
    color: p.color,
    fontSize: p.fontSize,
    weight: p.weight,
    stroke: p.stroke,
    strokeWidth: p.strokeWidth,
    shadow: p.shadow,
    boxColor: p.boxColor ?? null,
    align: 'center' as const,
  };
};

export function TextSheet({ visible, onClose, project, update, editing }: TextSheetProps) {
  const [text, setText] = useState('');
  const [presetId, setPresetId] = useState(TEXT_PRESETS[0]!.id);
  const [entrance, setEntrance] = useState('pop');
  const [exit, setExit] = useState('fade');
  const [opacity, setOpacity] = useState(1);

  useEffect(() => {
    if (!visible) return;
    if (editing) {
      setText(editing.text ?? '');
      setEntrance(editing.entrance?.type ?? 'fade');
      setExit(editing.exit?.type ?? 'fade');
      setOpacity(editing.opacity ?? 1);
      const p = TEXT_PRESETS.find((t) => t.color === editing.style?.color && t.fontSize === editing.style?.fontSize);
      setPresetId(p?.id ?? TEXT_PRESETS[0]!.id);
    } else {
      setText('');
      setEntrance('pop');
      setExit('fade');
      setOpacity(1);
    }
  }, [visible, editing]);

  const save = () => {
    if (!text.trim()) return;
    update((draft) => {
      if (editing) {
        const o = draft.overlays.find((x) => x.id === editing.id);
        if (o) {
          o.text = text;
          o.style = presetStyleOf(presetId);
          o.entrance = { type: entrance, durationMs: 350 };
          o.exit = { type: exit, durationMs: 350 };
          o.opacity = opacity;
        }
        return draft;
      }
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0) || 3000;
      const preset = TEXT_PRESETS.find((t) => t.id === presetId) ?? TEXT_PRESETS[0]!;
      draft.overlays.push({
        id: uid('o'),
        kind: 'text',
        startMs: 0,
        endMs: Math.min(4000, Math.max(1200, total * 0.6)),
        x: 0.5,
        y: preset.y,
        scale: 1,
        rotation: 0,
        opacity,
        text,
        style: presetStyleOf(presetId),
        entrance: { type: entrance, durationMs: 350 },
        exit: { type: exit, durationMs: 350 },
      });
      return draft;
    });
    onClose();
  };

  const removeOverlay = (id: string) =>
    update((draft) => {
      draft.overlays = draft.overlays.filter((o) => o.id !== id);
      return draft;
    });

  return (
    <Sheet visible={visible} onClose={onClose} title={editing ? 'Edit text' : 'Add text'} scroll>
      <TextField value={text} onChangeText={setText} placeholder="Type a caption…" multiline multilineHeight={72} label="Text" />
      <Text variant="label" style={styles.blockLabel}>
        Style
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {TEXT_PRESETS.map((t) => (
          <Chip key={t.id} label={t.label} selected={t.id === presetId} onPress={() => setPresetId(t.id)} />
        ))}
      </ScrollView>
      <Text variant="label" style={styles.blockLabel}>
        Entrance
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {ENTRANCES.map((e) => (
          <Chip key={e.id} label={e.label} selected={entrance === e.id} onPress={() => setEntrance(e.id)} />
        ))}
      </ScrollView>
      <Text variant="label" style={styles.blockLabel}>
        Exit
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {EXITS.map((e) => (
          <Chip key={e.id} label={e.label} selected={exit === e.id} onPress={() => setExit(e.id)} />
        ))}
      </ScrollView>
      <View style={styles.sliderBlock}>
        <Text variant="label">Opacity · {Math.round(opacity * 100)}%</Text>
        <Slider value={opacity} min={0.1} max={1} step={0.05} accessibilityLabel="Overlay opacity" onChange={setOpacity} />
      </View>
      <Button label={editing ? 'Save text' : 'Add to cut'} block size="lg" icon="text" onPress={save} disabled={!text.trim()} style={styles.doneBtn} />

      {project.overlays.length ? (
        <>
          <Text variant="label" style={styles.blockLabel}>
            Overlays in this cut
          </Text>
          <View style={styles.list}>
            {project.overlays.map((o) => (
              <View key={o.id} style={styles.row}>
                <Ionicons name={o.kind === 'text' ? 'text' : 'happy-outline'} size={18} color={colors.textSecondary} />
                <View style={styles.rowBody}>
                  <Text variant="label" numberOfLines={1}>
                    {o.kind === 'text' ? o.text : o.emoji}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {Math.round(o.startMs / 100) / 10}s – {Math.round(o.endMs / 100) / 10}s
                  </Text>
                </View>
                <Pressable onPress={() => removeOverlay(o.id)} accessibilityLabel="Delete overlay" hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

/* ── Stickers ────────────────────────────────────────────────────────────── */

export function StickerSheet({ visible, onClose, project, update, currentMs = 0 }: SheetProps) {
  void project;
  const add = (emoji: string) => {
    update((draft) => {
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
      const start = Math.max(0, Math.min(currentMs, Math.max(0, total - 800)));
      draft.overlays.push({
        id: uid('o'),
        kind: 'sticker',
        emoji,
        startMs: start,
        endMs: start + 2400,
        x: 0.5,
        y: 0.4,
        scale: 1,
        rotation: -8,
        opacity: 1,
        entrance: { type: 'pop', durationMs: 300 },
        exit: { type: 'pop', durationMs: 300 },
      });
      return draft;
    });
    onClose();
  };
  return (
    <Sheet visible={visible} onClose={onClose} title="Stickers" subtitle="Drama-emoji, no assets to ship" scroll>
      <View style={styles.emojiGrid}>
        {STICKER_EMOJI.map((e) => (
          <Pressable key={e} onPress={() => add(e)} style={styles.emojiCell} accessibilityLabel={`Sticker ${e}`} accessibilityRole="button">
            <Text style={styles.emoji}>{e}</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

/* ── Music / OST ─────────────────────────────────────────────────────────── */

export function MusicSheet({ visible, onClose, project, update }: SheetProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<OstTrack[]>([]);
  const [busy, setBusy] = useState(false);
  const soundRef = useRef<Audio.Sound | null>(null);

  const stopPreview = async () => {
    const s = soundRef.current;
    soundRef.current = null;
    if (s) {
      try {
        await s.unloadAsync();
      } catch {
        /* already gone */
      }
    }
  };

  useEffect(() => {
    if (!visible) void stopPreview();
    return () => {
      void stopPreview();
    };
  }, [visible]);

  useEffect(() => {
    if (!visible || query.trim().length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(() => {
      setBusy(true);
      searchOstLibrary(query.trim())
        .then(setResults)
        .catch(() => setResults([]))
        .finally(() => setBusy(false));
    }, 350);
    return () => clearTimeout(t);
  }, [query, visible]);

  const preview = async (track: OstTrack) => {
    await stopPreview();
    if (!track.previewUrl) return;
    const { sound } = await Audio.Sound.createAsync({ uri: track.previewUrl }, { shouldPlay: true, volume: 0.9 });
    soundRef.current = sound;
  };

  const addTrack = (track: OstTrack) => {
    update((draft) => {
      const total = draft.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
      draft.audio.push({
        id: uid('a'),
        kind: 'music',
        uri: track.previewUrl ?? '',
        label: `${track.title} · ${track.artist}`.slice(0, 60),
        startMs: 0,
        sourceDurationMs: 30_000,
        durationMs: Math.max(1000, total),
        volume: 0.9,
        fadeInMs: 400,
        fadeOutMs: 800,
        loop: true,
      });
      return draft;
    });
    void stopPreview();
    onClose();
  };

  const removeTrack = (id: string) =>
    update((draft) => {
      draft.audio = draft.audio.filter((a) => a.id !== id);
      return draft;
    });

  return (
    <Sheet visible={visible} onClose={onClose} title="Music" subtitle="OST previews · 30s licensed clips" scroll>
      <TextField value={query} onChangeText={setQuery} placeholder="Search OST, K-pop, dramas…" leading="search" label="Search" />
      {busy ? <Hint>Searching…</Hint> : null}
      <View style={styles.list}>
        {results.map((t) => (
          <View key={t.id} style={styles.row}>
            <Pressable onPress={() => void preview(t)} accessibilityLabel={`Preview ${t.title}`} style={styles.previewBtn}>
              <Ionicons name="play" size={16} color={colors.accent} />
            </Pressable>
            <View style={styles.rowBody}>
              <Text variant="label" numberOfLines={1}>
                {t.title}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {t.artist}
              </Text>
            </View>
            <Chip label="Add" tone="accent" size="sm" onPress={() => addTrack(t)} />
          </View>
        ))}
        {!results.length && !busy ? <Hint>Try “Queen of Tears”, “Dynamics”, or an artist you love.</Hint> : null}
      </View>

      {project.audio.length ? (
        <>
          <Text variant="label" style={styles.blockLabel}>
            In this cut
          </Text>
          <View style={styles.list}>
            {project.audio.map((a) => (
              <View key={a.id} style={styles.row}>
                <Ionicons name={a.kind === 'voice' ? 'mic-outline' : 'musical-notes-outline'} size={18} color={colors.textSecondary} />
                <View style={styles.rowBody}>
                  <Text variant="label" numberOfLines={1}>
                    {a.label}
                  </Text>
                  <Text variant="caption" tone="secondary">
                    {Math.round(a.durationMs / 100) / 10}s
                  </Text>
                </View>
                <Pressable onPress={() => removeTrack(a.id)} accessibilityLabel="Remove track" hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={colors.danger} />
                </Pressable>
              </View>
            ))}
          </View>
        </>
      ) : null}
    </Sheet>
  );
}

/* ── Speed ───────────────────────────────────────────────────────────────── */

export function SpeedSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  const { clip, apply } = useClipTarget(project, selectedClipId);
  const labels: Record<number, string> = { 0.25: '0.25×', 0.5: '0.5×', 0.75: '0.75×', 1: '1×', 1.5: '1.5×', 2: '2×', 3: '3×', 4: '4×' };
  return (
    <Sheet visible={visible} onClose={onClose} title="Speed" subtitle={clip ? 'This clip' : 'Applies to every clip'}>
      <View style={styles.chipWrap}>
        {SPEEDS.map((s) => (
          <Chip
            key={s}
            label={labels[s] ?? `${s}×`}
            selected={clip ? clip.speed === s : project.clips.every((c) => c.speed === s)}
            onPress={() => update(apply((c) => (c.speed = s)))}
          />
        ))}
      </View>
      <Hint>The timeline retimes instantly — total length follows.</Hint>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Effects ─────────────────────────────────────────────────────────────── */

export function EffectsSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  const { clip, apply } = useClipTarget(project, selectedClipId);
  return (
    <Sheet visible={visible} onClose={onClose} title="Effects" subtitle={clip ? 'This clip · max 3' : 'Applies to every clip'} scroll>
      <View style={styles.chipWrap}>
        {EFFECTS.map((e) => {
          const active = clip ? clip.effects.includes(e.id) : project.clips.some((c) => c.effects.includes(e.id));
          return (
            <Chip
              key={e.id}
              label={e.label}
              selected={active}
              onPress={() =>
                update(
                  apply((c) => {
                    if (c.effects.includes(e.id)) c.effects = c.effects.filter((x) => x !== e.id);
                    else if (c.effects.length < 3) c.effects = [...c.effects, e.id];
                  }),
                )
              }
            />
          );
        })}
      </View>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Voiceover ───────────────────────────────────────────────────────────── */

export function VoiceSheet({ visible, onClose, update, currentMs = 0 }: SheetProps) {
  const [state, setState] = useState<'idle' | 'recording' | 'error'>('idle');
  const [takes, setTakes] = useState<(VoiceTake & { id: string })[]>([]);
  const recRef = useRef<Awaited<ReturnType<typeof startVoiceover>> | null>(null);

  const start = async () => {
    try {
      recRef.current = await startVoiceover();
      setState('recording');
    } catch {
      setState('error');
    }
  };
  const stop = async () => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    const take = await rec.stop();
    setState('idle');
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

  return (
    <Sheet visible={visible} onClose={onClose} title="Voiceover" subtitle="Record over the cut — no length limit">
      <View style={styles.recRow}>
        <Pressable
          onPress={state === 'recording' ? () => void stop() : () => void start()}
          style={[styles.recBtn, state === 'recording' && styles.recBtnActive]}
          accessibilityRole="button"
          accessibilityLabel={state === 'recording' ? 'Stop recording' : 'Start recording'}
        >
          <Ionicons name={state === 'recording' ? 'stop' : 'mic'} size={28} color={state === 'recording' ? '#fff' : colors.accent} />
        </Pressable>
        <View style={styles.recBody}>
          <Text variant="label">{state === 'recording' ? 'Recording… tap to stop' : state === 'error' ? 'Mic permission needed' : 'Tap to record'}</Text>
          <Text variant="caption" tone="secondary">
            Takes are added at the playhead.
          </Text>
        </View>
      </View>
      {takes.map((t) => (
        <View key={t.id} style={styles.row}>
          <Ionicons name="play-circle-outline" size={20} color={colors.textSecondary} />
          <View style={styles.rowBody}>
            <Text variant="label">Take</Text>
            <Text variant="caption" tone="secondary">
              {Math.round(t.durationMs / 100) / 10}s
            </Text>
          </View>
          <Chip label="Add" tone="accent" size="sm" onPress={() => addTake(t)} />
        </View>
      ))}
    </Sheet>
  );
}

/* ── Chroma key ──────────────────────────────────────────────────────────── */

export function ChromaSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  const { clip } = useClipTarget(project, selectedClipId);
  const key = clip?.chromaKey ?? { on: false, color: '#00b140', tolerance: 0.25 };
  const setColor = (color: string) =>
    update((draft) => {
      const c = draft.clips.find((x) => x.id === selectedClipId);
      if (c) c.chromaKey = { ...(c.chromaKey ?? { on: false, tolerance: 0.25 }), on: c.chromaKey?.on ?? false, color, tolerance: c.chromaKey?.tolerance ?? 0.25 };
      else draft.clips.forEach((x) => (x.chromaKey = { ...(x.chromaKey ?? { on: false, tolerance: 0.25 }), on: x.chromaKey?.on ?? false, color, tolerance: x.chromaKey?.tolerance ?? 0.25 }));
      return draft;
    });
  const setOn = (on: boolean) =>
    update((draft) => {
      const c = draft.clips.find((x) => x.id === selectedClipId);
      const next = { ...(c?.chromaKey ?? key), on };
      if (c) c.chromaKey = next;
      else draft.clips.forEach((x) => (x.chromaKey = next));
      return draft;
    });
  const setTolerance = (tolerance: number) =>
    update((draft) => {
      const c = draft.clips.find((x) => x.id === selectedClipId);
      if (c) c.chromaKey = { ...(c.chromaKey ?? { on: false, color: '#00b140' }), on: c.chromaKey?.on ?? false, tolerance };
      else draft.clips.forEach((x) => (x.chromaKey = { ...(x.chromaKey ?? { on: false, color: '#00b140' }), on: x.chromaKey?.on ?? false, tolerance }));
      return draft;
    });

  return (
    <Sheet visible={visible} onClose={onClose} title="Chroma key" subtitle={clip ? 'This clip' : 'Applies to every clip'}>
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">Green / blue screen</Text>
          <Text variant="caption" tone="secondary">
            Punch out the keyed color behind a subject.
          </Text>
        </View>
        <Switch value={key.on} onValueChange={setOn} trackColor={{ true: colors.accent }} />
      </View>
      <Text variant="label" style={styles.blockLabel}>
        Key color
      </Text>
      <View style={styles.chipWrap}>
        {[
          ['#00b140', 'Green'],
          ['#1113ff', 'Blue'],
          ['#ff2ec4', 'Magenta'],
        ].map(([c, label]) => (
          <Chip key={c!} label={label!} selected={(key.color ?? '#00b140') === c} onPress={() => setColor(c!)} />
        ))}
      </View>
      <View style={styles.sliderBlock}>
        <Text variant="label">Tolerance · {Math.round(key.tolerance * 100)}%</Text>
        <Slider value={key.tolerance} min={0.05} max={0.6} step={0.05} accessibilityLabel="Chroma tolerance" onChange={setTolerance} />
      </View>
      <Hint>Exported on native via ffmpeg. The web preview keeps the keyed area visible until the native engine lands.</Hint>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Watermark ───────────────────────────────────────────────────────────── */

export function WatermarkSheet({ visible, onClose, project, update }: SheetProps) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Hallyu watermark" subtitle="On by default, like CapCut">
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">Corner mark</Text>
          <Text variant="caption" tone="secondary">
            “Hallyu Cut” pill burned into preview and export.
          </Text>
        </View>
        <Switch
          value={project.watermark}
          onValueChange={(v) =>
            update((d) => {
              d.watermark = v;
              return d;
            })
          }
          trackColor={{ true: colors.accent }}
        />
      </View>
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">End card</Text>
          <Text variant="caption" tone="secondary">
            0.8s Hallyu “CUT IT. SHARE IT.” card after the last clip.
          </Text>
        </View>
        <Switch
          value={project.outro}
          onValueChange={(v) =>
            update((d) => {
              d.outro = v;
              return d;
            })
          }
          trackColor={{ true: colors.accent }}
        />
      </View>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Nari Cut ────────────────────────────────────────────────────────────── */

interface NariProps extends SheetProps {
  onGenerated: (p: StudioProject) => void;
}

export function NariCutSheet({ visible, onClose, project, onGenerated }: NariProps) {
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await generateNariCut({ prompt, base: project });
      onGenerated(next);
      onClose();
      setPrompt('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Nari could not plan that edit.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Nari Cut" subtitle="Nari edits it — you keep the final call">
      <TextField value={prompt} onChangeText={setPrompt} placeholder="Fast punchy fan edit with neon captions…" multiline multilineHeight={96} label="Describe the cut" />
      <View style={styles.chipWrap}>
        {['Punchy reaction edit', 'Slow romantic montage', 'Neon dance hype', 'Tear-jerker trailer'].map((q) => (
          <Chip key={q} label={q} onPress={() => setPrompt(q)} />
        ))}
      </View>
      {error ? (
        <Text variant="caption" tone="danger" style={styles.hint}>
          {error}
        </Text>
      ) : null}
      <Button
        label={busy ? 'Nari is cutting…' : 'Nari, cut it'}
        block
        size="lg"
        icon="sparkles"
        loading={busy}
        disabled={!prompt.trim()}
        onPress={() => void run()}
        style={styles.doneBtn}
      />
      <Hint>Nari only sees clip lengths and your prompt — never the video bytes. Every decision lands as a normal edit you can tweak.</Hint>
    </Sheet>
  );
}

/* ── shared styles ───────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  hint: { marginTop: space.x3, textAlign: 'center' },
  doneBtn: { marginTop: space.x5 },
  blockLabel: { marginTop: space.x4, marginBottom: space.x2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  gridCard: {
    width: '31%',
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    padding: space.x2,
    alignItems: 'center',
    gap: 6,
  },
  gridCardActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  swatch: { width: '100%', height: 40, borderRadius: radius.xs },
  gridLabel: { textAlign: 'center' },
  list: { gap: space.x2, marginTop: space.x3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
  },
  rowActive: { borderWidth: 1.5, borderColor: colors.accent },
  rowBody: { flex: 1, gap: 2 },
  sliderBlock: { marginTop: space.x4, gap: space.x2 },
  chipRow: { gap: space.x2, paddingVertical: space.x1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x2 },
  emojiGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  emojiCell: {
    width: '18%',
    aspectRatio: 1,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 30 },
  previewBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: space.x4, marginBottom: space.x3 },
  recBtn: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.accentSoft,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recBtnActive: { backgroundColor: colors.accent },
  recBody: { flex: 1, gap: 2 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    marginTop: space.x2,
  },
});
