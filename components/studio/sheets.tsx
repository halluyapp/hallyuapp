import { Ionicons } from '@expo/vector-icons';
import { Audio } from '../../lib/av';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { searchMusicCatalog, type OstTrack } from '../../lib/api/ost';
import {
  EFFECTS,
  ENTRANCES,
  EXITS,
  FILTERS,
  STICKER_BADGES,
  STICKER_EMOJI,
  TEXT_PRESETS,
  TRANSITIONS,
} from '../../lib/studio/catalogs';
import { applyTransitionToAll } from '../../lib/studio/operations';
import {
  buildTimeline,
  SPEEDS,
  uid,
  type ClipModel,
  type OverlayModel,
  type StudioProject,
  type TimelineEffectModel,
} from '../../lib/studio/project';
import { listEffectCategories, listTransitionCategories } from '../../lib/studio/registry';
import { clipThumb } from '../../lib/studio/thumbs';
import { startVoiceover, type VoiceTake } from '../../lib/studio/voiceover';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { AnimatedEffectPreview } from './AnimatedEffectPreview';
import { Slider } from './Slider';

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  selectedClipId?: string | null;
  currentMs?: number;
  selectedEffectId?: string | null;
  onSelectEffect?: (id: string | null) => void;
}

const useClipTarget = (project: StudioProject, selectedClipId?: string | null) => {
  const clip = project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null;
  const apply = (fn: (c: ClipModel) => void, allIfNone = true) => (draft: StudioProject) => {
    const target = draft.clips.find((c) => c.id === (selectedClipId ?? clip?.id));
    if (target) fn(target);
    else if (allIfNone) draft.clips.forEach(fn);
    return draft;
  };
  return { clip, apply };
};

function useSampleThumb(visible: boolean, clip: ClipModel | null): string | null {
  const [sample, setSample] = useState<string | null>(null);
  useEffect(() => {
    if (!visible || !clip?.uri) return;
    let alive = true;
    clipThumb(clip.uri, Math.round((clip.inMs + clip.outMs) / 2), clip.still)
      .then((u) => {
        if (alive) setSample(u);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [visible, clip?.id, clip?.uri, clip?.inMs, clip?.outMs, clip?.still]);
  return sample;
}

const Hint = ({ children }: { children: React.ReactNode }) => (
  <Text variant="caption" tone="secondary" style={styles.hint}>
    {children}
  </Text>
);

/* ── Filters (§10 — 25 presets with live thumbnail audition) ─────────────── */

export function FilterSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  useSeasonal();
  const { clip, apply } = useClipTarget(project, selectedClipId);
  const sampleUri = useSampleThumb(visible, clip);
  const [query, setQuery] = useState('');
  const intensity = clip?.filterIntensity ?? 1;

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? FILTERS.filter((f) => f.label.toLowerCase().includes(q)) : FILTERS;
  }, [query]);

  return (
    <Sheet visible={visible} onClose={onClose} title="Filters" subtitle={clip ? 'Live preview on active clip · 25 looks' : 'Applies to every clip'} detent="full" scroll>
      <TextField value={query} onChangeText={setQuery} placeholder="Search 25 film & drama filters…" leading="search" label="" />
      <View style={styles.sliderBlock}>
        <Text variant="label">Filter Intensity · {Math.round(intensity * 100)}%</Text>
        <Slider
          value={intensity}
          min={0}
          max={1}
          step={0.05}
          accessibilityLabel="Filter intensity"
          onChange={(v) => update(apply((c) => { c.filterIntensity = v; }))}
        />
      </View>
      <View style={styles.grid}>
        {items.map((f) => {
          const active = clip ? clip.filterId === f.id : project.clips.every((c) => c.filterId === f.id);
          return (
            <Pressable
              key={f.id}
              onPress={() => update(apply((c) => { c.filterId = f.id; }))}
              style={[styles.gridCard, active && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
              accessibilityRole="button"
              accessibilityLabel={`Filter ${f.label}`}
              accessibilityState={{ selected: active }}
            >
              <AnimatedEffectPreview mode="filter" itemId={f.id} sampleUri={sampleUri} active={visible} width={96} height={58} />
              <Text variant="caption" numberOfLines={1} style={styles.gridLabel}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Hint>Switch clips on the timeline or tap Adjust for 8-channel selective HSL and manual grading.</Hint>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Transitions (§8 & §20 — 46 transitions + animated gallery) ─────────── */

export function TransitionSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  useSeasonal();
  const { clip, apply } = useClipTarget(project, selectedClipId);
  const sampleUri = useSampleThumb(visible, clip);
  const [cat, setCat] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [favs, setFavs] = useState<string[]>([]);
  const categories = useMemo(() => ['All', 'Favorites', ...listTransitionCategories()], []);

  const current = clip?.transitionOut;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return TRANSITIONS.filter((t) => {
      if (cat === 'Favorites' && !favs.includes(t.id)) return false;
      if (cat !== 'All' && cat !== 'Favorites' && t.category !== cat) return false;
      if (q && !t.label.toLowerCase().includes(q) && !t.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cat, favs, query]);

  const toggleFav = (id: string) =>
    setFavs((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Sheet visible={visible} onClose={onClose} title="Transitions" subtitle={clip ? 'Animated A→B cut preview · 46 styles' : 'Select a clip first'} detent="full" scroll>
      <TextField value={query} onChangeText={setQuery} placeholder="Search transitions (iris, whip, glitch…)" leading="search" label="" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {categories.map((c) => (
          <Chip key={c} label={c} selected={cat === c} onPress={() => setCat(c)} />
        ))}
      </ScrollView>

      <View style={styles.animGrid}>
        {filtered.map((t) => {
          const active = current ? current.id === t.id : t.id === 'cut';
          const isFav = favs.includes(t.id);
          const selectTransition = () =>
            update(
              apply((c) => {
                c.transitionOut = t.id === 'cut' ? null : { id: t.id, durationMs: current?.durationMs ?? t.defaultMs ?? 500 };
              }),
            );
          return (
            <View
              key={t.id}
              style={[styles.animCard, active && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
            >
              <Pressable
                onPress={selectTransition}
                style={styles.animPreviewBtn}
                accessibilityRole="button"
                accessibilityLabel={`Transition ${t.label}`}
                accessibilityState={{ selected: active }}
              >
                <AnimatedEffectPreview mode="transition" itemId={t.id} sampleUri={sampleUri} active={visible} width={144} height={82} />
              </Pressable>
              <View style={styles.animCardFoot}>
                <Pressable onPress={selectTransition} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Select transition ${t.label}`}>
                  <Text variant="caption" numberOfLines={1}>{t.label}</Text>
                  <Text variant="caption" tone="tertiary" style={styles.metaText}>
                    {t.exportNative === 'preview-only' ? 'Web full · APK fade' : t.category}
                  </Text>
                </Pressable>
                <Pressable onPress={() => toggleFav(t.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Favorite ${t.label}`}>
                  <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={15} color={isFav ? colors.accent : colors.textTertiary} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      {current ? (
        <View style={styles.sliderBlock}>
          <Text variant="label">Duration · {(current.durationMs / 1000).toFixed(1)}s</Text>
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
          {project.clips.length > 1 ? (
            <Button
              label="Apply Transition to All Cuts"
              variant="secondary"
              size="sm"
              onPress={() => update((d) => applyTransitionToAll(d, current))}
            />
          ) : null}
        </View>
      ) : null}
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Effects (§9 & §20 — 80+ animated effects + parameters + cost badges) ── */

export function EffectsSheet({
  visible,
  onClose,
  project,
  update,
  selectedClipId,
  currentMs = 0,
  selectedEffectId,
  onSelectEffect,
}: SheetProps) {
  useSeasonal();
  const { clip, apply } = useClipTarget(project, selectedClipId);
  const sampleUri = useSampleThumb(visible, clip);
  const [targetMode, setTargetMode] = useState<'timed' | 'clip'>('timed');
  const [anchorMode, setAnchorMode] = useState<'zero' | 'playhead'>('zero');
  const [defaultSpanMs, setDefaultSpanMs] = useState<number>(2500);
  const [cat, setCat] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [favs, setFavs] = useState<string[]>([]);
  const categories = useMemo(() => ['All', 'Favorites', ...listEffectCategories()], []);

  useEffect(() => {
    if (selectedEffectId) setTargetMode('timed');
  }, [selectedEffectId]);

  const timelineTotalMs = useMemo(() => Math.max(1000, buildTimeline(project).totalMs), [project]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EFFECTS.filter((e) => {
      if (cat === 'Favorites' && !favs.includes(e.id)) return false;
      if (cat !== 'All' && cat !== 'Favorites' && e.category !== cat) return false;
      if (q && !e.label.toLowerCase().includes(q) && !e.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [cat, favs, query]);

  const activeClipEffects = clip?.effects ?? [];
  const timedEffects = project.timelineEffects ?? [];

  const addTimedEffect = (effectId: string) => {
    const maxTotal = timelineTotalMs;
    const rawStart = anchorMode === 'zero' ? 0 : Math.max(0, Math.min(maxTotal - 400, Math.round(currentMs)));
    const endMs = Math.min(maxTotal, rawStart + Math.min(defaultSpanMs, Math.max(600, maxTotal - rawStart)));
    const newId = uid('tfx');
    const item: TimelineEffectModel = {
      id: newId,
      effectId,
      startMs: rawStart,
      endMs: Math.max(rawStart + 400, endMs),
      params: { intensity: 0.9, speed: 1 },
    };
    update((d) => ({
      ...d,
      timelineEffects: [...(d.timelineEffects ?? []), item],
    }));
    onSelectEffect?.(newId);
  };

  const updateTimedFx = (id: string, fn: (fx: TimelineEffectModel) => TimelineEffectModel) => {
    update((d) => ({
      ...d,
      timelineEffects: (d.timelineEffects ?? []).map((fx) => (fx.id === id ? fn(fx) : fx)),
    }));
  };

  const deleteTimedFx = (id: string) => {
    update((d) => ({
      ...d,
      timelineEffects: (d.timelineEffects ?? []).filter((fx) => fx.id !== id),
    }));
    if (selectedEffectId === id) onSelectEffect?.(null);
  };

  const toggleClipEffect = (id: string) => {
    update(
      apply((c) => {
        if (c.effects.includes(id)) c.effects = c.effects.filter((x) => x !== id);
        else if (c.effects.length < 3) c.effects = [...c.effects, id];
      }),
    );
  };

  const setClipParam = (id: string, key: 'intensity' | 'speed', val: number) => {
    update(
      apply((c) => {
        c.effectParams = {
          ...(c.effectParams ?? {}),
          [id]: { ...(c.effectParams?.[id] ?? {}), [key]: val },
        };
      }),
    );
  };

  const handleCardPress = (id: string) => {
    if (targetMode === 'timed') addTimedEffect(id);
    else toggleClipEffect(id);
  };

  const focusedTimed =
    (selectedEffectId ? timedEffects.find((f) => f.id === selectedEffectId) : null) ??
    timedEffects[timedEffects.length - 1] ??
    null;

  return (
    <Sheet visible={visible} onClose={onClose} title="Effects Gallery" subtitle="Add timed FX strips (including 0:00 intro) or apply to whole clip" detent="full" scroll>
      <View style={styles.chipWrap}>
        <Chip
          label="Timed FX Track (Intro & Moments)"
          icon="sparkles-outline"
          selected={targetMode === 'timed'}
          onPress={() => setTargetMode('timed')}
        />
        <Chip
          label="Whole Clip Effect"
          icon="film-outline"
          selected={targetMode === 'clip'}
          onPress={() => setTargetMode('clip')}
        />
      </View>

      {targetMode === 'timed' ? (
        <View style={styles.timedPlacementBox}>
          <Text variant="caption" tone="secondary">Placement & Strip Length</Text>
          <View style={styles.chipWrap}>
            <Chip
              label="Place at 0:00 (Intro)"
              size="sm"
              selected={anchorMode === 'zero'}
              onPress={() => setAnchorMode('zero')}
            />
            <Chip
              label={`At Playhead (${(currentMs / 1000).toFixed(1)}s)`}
              size="sm"
              selected={anchorMode === 'playhead'}
              onPress={() => setAnchorMode('playhead')}
            />
            {[1500, 2500, 4000].map((ms) => (
              <Chip
                key={ms}
                label={`${(ms / 1000).toFixed(1)}s`}
                size="sm"
                selected={defaultSpanMs === ms}
                onPress={() => setDefaultSpanMs(ms)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <TextField value={query} onChangeText={setQuery} placeholder="Search 80+ effects (rain, glitch, bokeh, flare…)" leading="search" label="" />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {categories.map((c) => (
          <Chip key={c} label={c} selected={cat === c} onPress={() => setCat(c)} />
        ))}
      </ScrollView>

      {targetMode === 'timed' && timedEffects.length > 0 ? (
        <View style={styles.activeEffectsBox}>
          <Text variant="label">Timed FX Strips on Track ({timedEffects.length})</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {timedEffects.map((fx) => {
              const def = EFFECTS.find((e) => e.id === fx.effectId);
              const isSel = focusedTimed?.id === fx.id;
              return (
                <Chip
                  key={fx.id}
                  label={`${def?.label ?? fx.effectId} · ${(fx.startMs / 1000).toFixed(1)}–${(fx.endMs / 1000).toFixed(1)}s`}
                  size="sm"
                  selected={isSel}
                  onPress={() => onSelectEffect?.(fx.id)}
                />
              );
            })}
          </ScrollView>

          {focusedTimed ? (() => {
            const def = EFFECTS.find((e) => e.id === focusedTimed.effectId);
            const spanMs = Math.max(400, focusedTimed.endMs - focusedTimed.startMs);
            const intensity = focusedTimed.params?.intensity ?? 0.9;
            const speed = focusedTimed.params?.speed ?? 1;
            return (
              <View style={styles.activeEffectItem}>
                <View style={styles.activeEffectHead}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">{def?.label ?? focusedTimed.effectId}</Text>
                    <Text variant="caption" tone="secondary">
                      {(focusedTimed.startMs / 1000).toFixed(2)}s – {(focusedTimed.endMs / 1000).toFixed(2)}s ({(spanMs / 1000).toFixed(1)}s)
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Chip
                      label="Snap 0:00"
                      size="sm"
                      tone="accent"
                      selected={focusedTimed.startMs === 0}
                      onPress={() =>
                        updateTimedFx(focusedTimed.id, (fx) => ({
                          ...fx,
                          startMs: 0,
                          endMs: Math.min(timelineTotalMs, Math.max(400, spanMs)),
                        }))
                      }
                    />
                    <Pressable
                      onPress={() => deleteTimedFx(focusedTimed.id)}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel="Delete FX strip"
                    >
                      <Ionicons name="trash-outline" size={18} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>

                <Text variant="caption" tone="tertiary">
                  Start · {(focusedTimed.startMs / 1000).toFixed(2)}s
                </Text>
                <Slider
                  value={focusedTimed.startMs}
                  min={0}
                  max={Math.max(0, timelineTotalMs - 400)}
                  step={100}
                  accessibilityLabel="FX start time"
                  onChange={(nextStart) =>
                    updateTimedFx(focusedTimed.id, (fx) => {
                      const s = Math.max(0, Math.min(timelineTotalMs - 400, Math.round(nextStart)));
                      return {
                        ...fx,
                        startMs: s,
                        endMs: Math.min(timelineTotalMs, Math.max(s + 400, s + spanMs)),
                      };
                    })
                  }
                />

                <Text variant="caption" tone="tertiary">
                  Duration · {(spanMs / 1000).toFixed(2)}s
                </Text>
                <Slider
                  value={spanMs}
                  min={400}
                  max={Math.max(400, timelineTotalMs - focusedTimed.startMs)}
                  step={100}
                  accessibilityLabel="FX duration"
                  onChange={(nextSpan) =>
                    updateTimedFx(focusedTimed.id, (fx) => ({
                      ...fx,
                      endMs: Math.min(timelineTotalMs, fx.startMs + Math.max(400, Math.round(nextSpan))),
                    }))
                  }
                />

                <Text variant="caption" tone="tertiary">Intensity · {Math.round(intensity * 100)}%</Text>
                <Slider
                  value={intensity}
                  min={0.1}
                  max={1.5}
                  step={0.05}
                  accessibilityLabel="Timed FX intensity"
                  onChange={(v) =>
                    updateTimedFx(focusedTimed.id, (fx) => ({
                      ...fx,
                      params: { ...(fx.params ?? {}), intensity: v },
                    }))
                  }
                />

                <Text variant="caption" tone="tertiary">Motion Speed · {speed.toFixed(2)}×</Text>
                <Slider
                  value={speed}
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  accessibilityLabel="Timed FX speed"
                  onChange={(v) =>
                    updateTimedFx(focusedTimed.id, (fx) => ({
                      ...fx,
                      params: { ...(fx.params ?? {}), speed: v },
                    }))
                  }
                />
              </View>
            );
          })() : null}
        </View>
      ) : null}

      {targetMode === 'clip' && activeClipEffects.length > 0 ? (
        <View style={styles.activeEffectsBox}>
          <Text variant="label">Active on Clip ({activeClipEffects.length}/3)</Text>
          {activeClipEffects.map((fid) => {
            const def = EFFECTS.find((x) => x.id === fid);
            const p = clip?.effectParams?.[fid] ?? {};
            return (
              <View key={fid} style={styles.activeEffectItem}>
                <View style={styles.activeEffectHead}>
                  <Text variant="label">{def?.label ?? fid}</Text>
                  <Pressable onPress={() => toggleClipEffect(fid)} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={colors.danger} />
                  </Pressable>
                </View>
                <Text variant="caption" tone="tertiary">Intensity · {Math.round((p.intensity ?? 0.85) * 100)}%</Text>
                <Slider value={p.intensity ?? 0.85} min={0.1} max={1.5} step={0.05} accessibilityLabel={`${fid} intensity`} onChange={(v) => setClipParam(fid, 'intensity', v)} />
                <Text variant="caption" tone="tertiary">Motion Speed · {(p.speed ?? 1).toFixed(2)}×</Text>
                <Slider value={p.speed ?? 1} min={0.25} max={2.5} step={0.05} accessibilityLabel={`${fid} speed`} onChange={(v) => setClipParam(fid, 'speed', v)} />
              </View>
            );
          })}
        </View>
      ) : null}

      <View style={styles.animGrid}>
        {filtered.map((e) => {
          const active =
            targetMode === 'timed'
              ? timedEffects.some((fx) => fx.effectId === e.id)
              : clip
                ? clip.effects.includes(e.id)
                : project.clips.some((c) => c.effects.includes(e.id));
          const isFav = favs.includes(e.id);
          return (
            <View
              key={e.id}
              style={[styles.animCard, active && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
            >
              <Pressable
                onPress={() => handleCardPress(e.id)}
                style={styles.animPreviewBtn}
                accessibilityRole="button"
                accessibilityLabel={`Effect ${e.label}`}
                accessibilityState={{ selected: active }}
              >
                <AnimatedEffectPreview
                  mode="effect"
                  itemId={e.id}
                  sampleUri={sampleUri}
                  params={clip?.effectParams?.[e.id]}
                  active={visible}
                  width={144}
                  height={82}
                />
              </Pressable>
              <View style={styles.animCardFoot}>
                <Pressable onPress={() => handleCardPress(e.id)} style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`Toggle effect ${e.label}`}>
                  <Text variant="caption" numberOfLines={1}>{e.label}</Text>
                  <Text variant="caption" tone="tertiary" style={styles.metaText}>
                    {e.cost === 'high' ? 'Heavy GPU' : e.cost === 'medium' ? 'Med' : 'Light'}
                    {e.exportNative === 'preview-only' ? ' · Web export' : ''}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setFavs((p) => (p.includes(e.id) ? p.filter((x) => x !== e.id) : [...p, e.id]))}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Favorite ${e.label}`}
                >
                  <Ionicons name={isFav ? 'heart' : 'heart-outline'} size={15} color={isFav ? colors.accent : colors.textTertiary} />
                </Pressable>
              </View>
            </View>
          );
        })}
      </View>

      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Text overlays (§11 & §12) ───────────────────────────────────────────── */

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
    letterSpacing: p.letterSpacing,
    italic: p.italic,
    align: 'center' as const,
  };
};

export function TextSheet({ visible, onClose, project, update, editing, currentMs = 0 }: TextSheetProps) {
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
      const startMs = Math.max(0, Math.min(currentMs, Math.max(0, total - 800)));
      draft.overlays.push({
        id: uid('o'),
        kind: 'text',
        startMs,
        endMs: Math.min(total, startMs + 3200),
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
      <TextField value={text} onChangeText={setText} placeholder="Type title, dialogue, or lyric…" multiline multilineHeight={72} label="Text" />
      <Text variant="label" style={styles.blockLabel}>Style Preset (14 styles)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {TEXT_PRESETS.map((t) => (
          <Chip key={t.id} label={t.label} selected={t.id === presetId} onPress={() => setPresetId(t.id)} />
        ))}
      </ScrollView>
      <Text variant="label" style={styles.blockLabel}>Entrance (13 presets)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {ENTRANCES.map((e) => (
          <Chip key={e.id} label={e.label} selected={entrance === e.id} onPress={() => setEntrance(e.id)} />
        ))}
      </ScrollView>
      <Text variant="label" style={styles.blockLabel}>Exit (11 presets)</Text>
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
          <Text variant="label" style={styles.blockLabel}>Overlays in this cut</Text>
          <View style={styles.list}>
            {project.overlays.map((o) => (
              <View key={o.id} style={styles.row}>
                <Ionicons name={o.kind === 'text' ? 'text' : 'layers-outline'} size={18} color={colors.textSecondary} />
                <View style={styles.rowBody}>
                  <Text variant="label" numberOfLines={1}>{o.text || o.emoji || o.shape || 'Overlay'}</Text>
                  <Text variant="caption" tone="secondary">
                    {(o.startMs / 1000).toFixed(1)}s – {(o.endMs / 1000).toFixed(1)}s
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

/* ── Stickers (§13 — Emoji + Hallyu Badge Packs + Animated Loop) ─────────── */

export function StickerSheet({ visible, onClose, project, update, currentMs = 0 }: SheetProps) {
  void project;
  const [loop, setLoop] = useState<'none' | 'pulse' | 'float' | 'spin'>('pulse');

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
        rotation: emoji.length > 4 ? 0 : -6,
        opacity: 1,
        loop: loop === 'none' ? null : loop,
        entrance: { type: 'pop', durationMs: 300 },
        exit: { type: 'fade', durationMs: 280 },
      });
      return draft;
    });
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Stickers & Hallyu Badges" subtitle="Animated stickers & community reaction packs" scroll>
      <Text variant="label" style={styles.blockLabel}>Loop Motion</Text>
      <View style={styles.chipWrap}>
        {(['none', 'pulse', 'float', 'spin'] as const).map((l) => (
          <Chip key={l} label={l === 'none' ? 'Static' : l[0]!.toUpperCase() + l.slice(1)} selected={loop === l} onPress={() => setLoop(l)} />
        ))}
      </View>

      <Text variant="label" style={styles.blockLabel}>Hallyu Badge Stickers</Text>
      <View style={styles.chipWrap}>
        {STICKER_BADGES.map((b) => (
          <Chip key={b} label={b} onPress={() => add(b)} />
        ))}
      </View>

      <Text variant="label" style={styles.blockLabel}>Reaction Emoji</Text>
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

/* ── Legacy MusicSheet (kept for compatibility) ──────────────────────────── */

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
        /* gone */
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
      searchMusicCatalog(query.trim(), { mode: 'all' })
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
    onClose();
  };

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
              <Text variant="label" numberOfLines={1}>{t.title}</Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>{t.artist}</Text>
            </View>
            <Chip label="Add" tone="accent" size="sm" onPress={() => addTrack(t)} />
          </View>
        ))}
      </View>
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

/* ── Voiceover ───────────────────────────────────────────────────────────── */

export function VoiceSheet({ visible, onClose, update, currentMs = 0 }: SheetProps) {
  useSeasonal();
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
          style={[styles.recBtn, state === 'recording' && { backgroundColor: colors.accent }]}
          accessibilityRole="button"
          accessibilityLabel={state === 'recording' ? 'Stop recording' : 'Start recording'}
        >
          <Ionicons name={state === 'recording' ? 'stop' : 'mic'} size={28} color={state === 'recording' ? '#fff' : colors.accent} />
        </Pressable>
        <View style={styles.recBody}>
          <Text variant="label">{state === 'recording' ? 'Recording… tap to stop' : state === 'error' ? 'Mic permission needed' : 'Tap to record'}</Text>
          <Text variant="caption" tone="secondary">Takes are added at the playhead.</Text>
        </View>
      </View>
      {takes.map((t) => (
        <View key={t.id} style={styles.row}>
          <Ionicons name="play-circle-outline" size={20} color={colors.textSecondary} />
          <View style={styles.rowBody}>
            <Text variant="label">Take</Text>
            <Text variant="caption" tone="secondary">{(t.durationMs / 1000).toFixed(1)}s</Text>
          </View>
          <Chip label="Add" tone="accent" size="sm" onPress={() => addTake(t)} />
        </View>
      ))}
    </Sheet>
  );
}

/* ── Chroma key (§14 — live canvas / Skia shader + edge feather + spill + eyedropper) ── */

export interface ChromaSheetProps extends SheetProps {
  onStartEyedropper?: () => void;
}

export function ChromaSheet({ visible, onClose, project, update, selectedClipId, onStartEyedropper }: ChromaSheetProps) {
  useSeasonal();
  const { clip } = useClipTarget(project, selectedClipId);
  const key = clip?.chromaKey ?? { on: false, color: '#00b140', tolerance: 0.25, edgeSoftness: 35, spill: 40 };

  const patchChroma = (patch: Partial<NonNullable<ClipModel['chromaKey']>>) =>
    update((draft) => {
      const c = draft.clips.find((x) => x.id === selectedClipId) ?? draft.clips[0];
      if (c) {
        c.chromaKey = {
          on: c.chromaKey?.on ?? false,
          color: c.chromaKey?.color ?? '#00b140',
          tolerance: c.chromaKey?.tolerance ?? 0.25,
          edgeSoftness: c.chromaKey?.edgeSoftness ?? 35,
          spill: c.chromaKey?.spill ?? 40,
          ...patch,
        };
      }
      return draft;
    });

  return (
    <Sheet visible={visible} onClose={onClose} title="Chroma key" subtitle={clip ? 'Key out backdrop over Canvas Background' : 'Select a clip'} scroll>
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">Green / blue screen</Text>
          <Text variant="caption" tone="secondary">Keys out sampled color with feather & spill suppression</Text>
        </View>
        <Switch value={key.on} onValueChange={(on) => patchChroma({ on })} trackColor={{ true: colors.accent }} />
      </View>

      <Text variant="label" style={styles.blockLabel}>Key color</Text>
      <View style={styles.chipWrap}>
        {[
          ['#00b140', 'Green'],
          ['#1113ff', 'Blue'],
          ['#ff2ec4', 'Magenta'],
        ].map(([c, label]) => (
          <Chip key={c!} label={label!} selected={(key.color ?? '#00b140').toLowerCase() === c} onPress={() => patchChroma({ color: c! })} />
        ))}
        {onStartEyedropper ? (
          <Chip
            label="Pick on Video"
            icon="eyedrop-outline"
            tone="accent"
            onPress={() => {
              onStartEyedropper();
              onClose();
            }}
          />
        ) : null}
      </View>

      <View style={[styles.row, { marginTop: space.x2 }]}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: key.color ?? '#00b140', borderWidth: 1.5, borderColor: '#fff' }} />
        <View style={styles.rowBody}>
          <Text variant="caption" tone="secondary">Sampled Color</Text>
          <Text variant="label" numeric>{(key.color ?? '#00b140').toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.sliderBlock}>
        <Text variant="label">Tolerance · {Math.round(key.tolerance * 100)}%</Text>
        <Slider value={key.tolerance} min={0.05} max={0.6} step={0.05} accessibilityLabel="Chroma tolerance" onChange={(tolerance) => patchChroma({ tolerance })} />
      </View>

      <View style={styles.sliderBlock}>
        <Text variant="label">Edge Feather · {Math.round(key.edgeSoftness ?? 35)}%</Text>
        <Slider value={key.edgeSoftness ?? 35} min={0} max={100} step={5} accessibilityLabel="Chroma edge feather" onChange={(edgeSoftness) => patchChroma({ edgeSoftness })} />
      </View>

      <View style={styles.sliderBlock}>
        <Text variant="label">Spill Suppression · {Math.round(key.spill ?? 40)}%</Text>
        <Slider value={key.spill ?? 40} min={0} max={100} step={5} accessibilityLabel="Chroma spill suppression" onChange={(spill) => patchChroma({ spill })} />
      </View>

      <Hint>Set a gradient or blur Canvas Background behind your keyed clip, then refine Edge Feather and Spill Suppression.</Hint>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── Watermark & Optional Hallyu Metadata (§23 — Off by default) ────────── */

export function WatermarkSheet({ visible, onClose, project, update }: SheetProps) {
  useSeasonal();
  const meta = project.hallyuMeta ?? {};
  const setMeta = (patch: Partial<NonNullable<StudioProject['hallyuMeta']>>) =>
    update((d) => ({ ...d, hallyuMeta: { ...(d.hallyuMeta ?? {}), ...patch } }));

  return (
    <Sheet visible={visible} onClose={onClose} title="Branding & Hallyu Details" subtitle="Optional — never forced onto general projects" scroll>
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">Hallyu Cut Corner Mark</Text>
          <Text variant="caption" tone="secondary">Off by default — toggle on to include corner badge</Text>
        </View>
        <Switch value={project.watermark} onValueChange={(v) => update((d) => ({ ...d, watermark: v }))} trackColor={{ true: colors.accent }} />
      </View>
      <View style={styles.switchRow}>
        <View style={styles.rowBody}>
          <Text variant="label">Hallyu Outro Card</Text>
          <Text variant="caption" tone="secondary">Optional 0.8s outro card after the final clip</Text>
        </View>
        <Switch value={project.outro} onValueChange={(v) => update((d) => ({ ...d, outro: v }))} trackColor={{ true: colors.accent }} />
      </View>

      <Text variant="label" style={styles.blockLabel}>Optional Drama / Film / Anime Info</Text>
      <View style={{ gap: space.x2 }}>
        <TextField value={meta.dramaTitle ?? ''} onChangeText={(v) => setMeta({ dramaTitle: v })} placeholder="e.g. Queen of Tears" label="Title" />
        <View style={{ flexDirection: 'row', gap: space.x2 }}>
          <View style={{ flex: 1 }}>
            <TextField value={meta.season ?? ''} onChangeText={(v) => setMeta({ season: v })} placeholder="S1" label="Season" />
          </View>
          <View style={{ flex: 1 }}>
            <TextField value={meta.episode ?? ''} onChangeText={(v) => setMeta({ episode: v })} placeholder="Ep 12" label="Episode" />
          </View>
        </View>
        <TextField value={meta.character ?? ''} onChangeText={(v) => setMeta({ character: v })} placeholder="Character or idol focus" label="Character / Artist" />
      </View>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

export { NariCutSheet } from './NariCutSheet';

/* ── shared styles ───────────────────────────────────────────────────────── */

const styles = StyleSheet.create({
  hint: { marginTop: space.x3, textAlign: 'center' },
  doneBtn: { marginTop: space.x5 },
  blockLabel: { marginTop: space.x4, marginBottom: space.x2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x3 },
  gridCard: {
    flexGrow: 1,
    flexBasis: 108,
    maxWidth: 148,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    padding: space.x1 + 2,
    alignItems: 'center',
    gap: 6,
  },
  animGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x2 },
  animCard: {
    flexGrow: 1,
    flexBasis: 160,
    maxWidth: 210,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    padding: space.x2,
    gap: 6,
  },
  animPreviewBtn: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  animCardFoot: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 10 },
  gridLabel: { textAlign: 'center' },
  timedPlacementBox: {
    marginTop: space.x2,
    marginBottom: space.x1,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  activeEffectsBox: {
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: space.x3,
    marginTop: space.x2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  activeEffectItem: { gap: 4, borderTopWidth: 1, borderColor: colors.borderSubtle, paddingTop: space.x2 },
  activeEffectHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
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
  rowBody: { flex: 1, gap: 2 },
  sliderBlock: { marginTop: space.x4, gap: space.x2 },
  chipRow: { gap: space.x2, paddingVertical: space.x2 },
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
