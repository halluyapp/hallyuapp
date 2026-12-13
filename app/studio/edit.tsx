import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { CompositionStage } from '../../components/studio/CompositionStage';
import { InspectorSheet } from '../../components/studio/InspectorSheet';
import { AudioSheet } from '../../components/studio/AudioSheet';
import { Timeline } from '../../components/studio/Timeline';
import {
  ChromaSheet,
  EffectsSheet,
  FilterSheet,
  NariCutSheet,
  SpeedSheet,
  StickerSheet,
  TransitionSheet,
  WatermarkSheet,
} from '../../components/studio/sheets';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { TextField } from '../../components/ui/TextField';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { useToast } from '../../components/ui/Toast';
import { OUTRO_MS } from '../../lib/studio/render/frame';
import {
  buildTimeline,
  cloneProject,
  emptyProject,
  uid,
  type OverlayModel,
  type StudioProject,
  type StudioRatio,
} from '../../lib/studio/project';
import { getStudioProject, updateStudioProject, useStudioProject } from '../../lib/studio/session';

type SheetKey = 'filters' | 'transitions' | 'speed' | 'audio' | 'stickers' | 'effects' | 'chroma' | 'mark' | 'nari' | 'inspector';

const RATIOS: StudioRatio[] = ['9:16', '1:1', '4:5', '16:9'];
const RATIO_LABEL: Record<StudioRatio, string> = { '9:16': '9:16 vertical', '1:1': '1:1 square', '4:5': '4:5 feed', '16:9': '16:9 wide' };

const TABS: { key: string; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { key: 'text', icon: 'text', label: 'Text' },
  { key: 'stickers', icon: 'happy-outline', label: 'Stickers' },
  { key: 'filters', icon: 'color-filter-outline', label: 'Filters' },
  { key: 'transitions', icon: 'swap-horizontal', label: 'Transitions' },
  { key: 'speed', icon: 'speedometer-outline', label: 'Speed' },
  { key: 'audio', icon: 'musical-notes-outline', label: 'Audio' },
  { key: 'keyframes', icon: 'diamond-outline', label: 'Keyframes' },
  { key: 'effects', icon: 'sparkles-outline', label: 'Effects' },
  { key: 'chroma', icon: 'contrast-outline', label: 'Chroma' },
  { key: 'ratio', icon: 'phone-portrait-outline', label: 'Ratio' },
  { key: 'mark', icon: 'shield-checkmark-outline', label: 'Mark' },
  { key: 'nari', icon: 'sparkles', label: 'Nari Cut' },
];

const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * The editor, rebuilt to the locked mockup: dismiss header with cut name + Next,
 * preview, undo/play/redo/fulltime transport, ruler + filmstrip timeline with the
 * waveform OST lane, play/scrub row, and the design's tool tab rail.
 */
export default function StudioEdit() {
  const router = useRouter();
  const toast = useToast();
  const project = useStudioProject();

  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [stageFull, setStageFull] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'text' | 'keyframes'>('text');
  const cutName = project?.name ?? 'Untitled Cut';
  const setCutName = (name: string) => updateStudioProject((p) => ({ ...p, name }));
  const [, setHistTick] = useState(0);

  const undoStack = useRef<StudioProject[]>([]);
  const redoStack = useRef<StudioProject[]>([]);

  const timeline = useMemo(() => buildTimeline(project ?? emptyProject()), [project]);
  const total = timeline.totalMs;
  const maxMs = total + (project?.outro ? OUTRO_MS : 0);

  useEffect(() => {
    if (!project) router.replace('/studio');
  }, [project, router]);

  // Playback clock.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    let last = performance.now();
    const tick = () => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setTimeMs((t) => {
        const nt = t + dt;
        if (nt >= maxMs) {
          setPlaying(false);
          return maxMs;
        }
        return nt;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, maxMs]);

  useEffect(() => {
    setTimeMs((t) => Math.min(t, maxMs));
  }, [maxMs]);

  const pushUndo = useCallback(() => {
    const cur = getStudioProject();
    if (!cur) return;
    undoStack.current.push(cloneProject(cur));
    if (undoStack.current.length > 40) undoStack.current.shift();
    redoStack.current = [];
    setHistTick((t) => t + 1);
  }, []);

  /** Mutations that should be undoable (split, delete, trim start, Nari, text add). */
  const commit = useCallback(
    (fn: (draft: StudioProject) => StudioProject) => {
      pushUndo();
      updateStudioProject(fn);
    },
    [pushUndo],
  );

  /** Inspector/sheet tweaks — live, without stacking history per slider tick. */
  const update = useCallback((fn: (draft: StudioProject) => StudioProject) => updateStudioProject(fn), []);

  const undo = () => {
    const prev = undoStack.current.pop();
    const cur = getStudioProject();
    if (!prev || !cur) return;
    redoStack.current.push(cloneProject(cur));
    updateStudioProject(() => prev);
    setHistTick((t) => t + 1);
  };
  const redo = () => {
    const next = redoStack.current.pop();
    const cur = getStudioProject();
    if (!next || !cur) return;
    undoStack.current.push(cloneProject(cur));
    updateStudioProject(() => next);
    setHistTick((t) => t + 1);
  };

  if (!project) return null;

  const clips = project.clips;
  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedOverlay = project.overlays.find((o) => o.id === selectedOverlayId) ?? null;

  const seek = (ms: number) => {
    setPlaying(false);
    setTimeMs(Math.max(0, Math.min(maxMs, ms)));
  };

  const togglePlay = () => {
    if (timeMs >= maxMs - 1) setTimeMs(0);
    setPlaying((p) => !p);
  };

  const splitAtPlayhead = () => {
    const w = timeline.windows.find((x) => timeMs >= x.startMs && timeMs < x.startMs + x.durationMs);
    if (!w) {
      toast.show({ message: 'Move the playhead over a clip to split it', tone: 'default' });
      return;
    }
    const offset = timeMs - w.startMs;
    const srcSplit = Math.round(w.clip.inMs + offset * w.clip.speed);
    if (srcSplit < w.clip.inMs + 150 || srcSplit > w.clip.outMs - 150) {
      toast.show({ message: 'Nudge the playhead away from the very edge first', tone: 'default' });
      return;
    }
    commit((draft) => {
      const idx = draft.clips.findIndex((c) => c.id === w.clip.id);
      if (idx < 0) return draft;
      const a = { ...draft.clips[idx]!, outMs: srcSplit, transitionOut: null };
      const b = { ...draft.clips[idx]!, id: uid('c'), inMs: srcSplit };
      draft.clips.splice(idx + 1, 0, b);
      draft.clips[idx] = a;
      return draft;
    });
    toast.show({ message: 'Split at playhead', icon: 'cut-outline', tone: 'success' });
  };

  const deleteSelectedClip = () => {
    if (!selectedClip) {
      toast.show({ message: 'Tap a clip first', tone: 'default' });
      return;
    }
    commit((draft) => ({ ...draft, clips: draft.clips.filter((c) => c.id !== selectedClip.id) }));
    setSelectedClipId(null);
    toast.show({ message: 'Clip removed', tone: 'default' });
  };

  const trimStart = () => pushUndo();
  const trimClip = (clipId: string, edge: 'in' | 'out', valueMs: number) =>
    update((draft) => {
      const c = draft.clips.find((x) => x.id === clipId);
      if (!c) return draft;
      if (edge === 'in') c.inMs = Math.max(0, Math.min(c.outMs - 200, Math.round(valueMs)));
      else c.outMs = Math.min(c.sourceDurationMs, Math.max(c.inMs + 200, Math.round(valueMs)));
      return draft;
    });

  const cycleRatio = () => {
    const next = RATIOS[(RATIOS.indexOf(project.ratio) + 1) % RATIOS.length]!;
    commit((draft) => ({ ...draft, ratio: next }));
    toast.show({ message: RATIO_LABEL[next], icon: 'phone-portrait-outline', tone: 'default' });
  };

  const addTextOverlay = (): OverlayModel => {
    const totalMs = total || 3000;
    const overlay: OverlayModel = {
      id: uid('o'),
      kind: 'text',
      startMs: Math.max(0, Math.min(timeMs, Math.max(0, totalMs - 1200))),
      endMs: Math.min(totalMs, Math.max(0, Math.min(timeMs, Math.max(0, totalMs - 1200))) + 2800),
      x: 0.5,
      y: 0.86,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'Double-tap to edit',
      style: { color: '#FFFFFF', fontSize: 30, weight: '600', shadow: true, align: 'center' },
      entrance: { type: 'pop', durationMs: 300 },
      exit: { type: 'fade', durationMs: 300 },
      keyframes: [],
    };
    commit((draft) => ({ ...draft, overlays: [...draft.overlays, overlay] }));
    return overlay;
  };

  const openTab = (key: string) => {
    switch (key) {
      case 'text': {
        const target = selectedOverlay ?? addTextOverlay();
        setSelectedOverlayId(target.id);
        setInspectorTab('text');
        setSheet('inspector');
        break;
      }
      case 'keyframes': {
        const target = selectedOverlay ?? project.overlays[project.overlays.length - 1];
        if (!target) {
          toast.show({ message: 'Add text or a sticker first, then keyframe it', tone: 'default' });
          return;
        }
        setSelectedOverlayId(target.id);
        setInspectorTab('keyframes');
        setSheet('inspector');
        break;
      }
      case 'stickers':
        setSheet('stickers');
        break;
      case 'filters':
        setSheet('filters');
        break;
      case 'transitions':
        setSheet('transitions');
        break;
      case 'speed':
        setSheet('speed');
        break;
      case 'audio':
        setSheet('audio');
        break;
      case 'effects':
        setSheet('effects');
        break;
      case 'chroma':
        setSheet('chroma');
        break;
      case 'ratio':
        cycleRatio();
        break;
      case 'mark':
        setSheet('mark');
        break;
      case 'nari':
        setSheet('nari');
        break;
      default:
        break;
    }
  };

  const activeTabKey =
    sheet === 'inspector'
      ? inspectorTab
      : sheet === 'filters'
        ? 'filters'
        : sheet === 'transitions'
          ? 'transitions'
          : sheet === 'speed'
            ? 'speed'
            : sheet === 'audio'
              ? 'audio'
              : sheet === 'stickers'
                ? 'stickers'
                : sheet === 'effects'
                  ? 'effects'
                  : sheet === 'chroma'
                    ? 'chroma'
                    : sheet === 'mark'
                      ? 'mark'
                      : sheet === 'nari'
                        ? 'nari'
                        : null;

  const sheetProps = { project, update, selectedClipId, currentMs: timeMs };

  if (!clips.length) {
    return (
      <Screen>
        <View style={styles.emptyHead}>
          <Pressable onPress={() => router.replace('/studio')} style={styles.iconCircle} accessibilityLabel="Close editor">
            <Ionicons name="chevron-down" size={22} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.titleWrap}>
            <Text variant="caption" tone="tertiary">
              Hallyu Cut
            </Text>
            <Text variant="titleSmall">{cutName}</Text>
          </View>
          <View style={styles.iconCircle} />
        </View>
        <View style={styles.empty}>
          <Ionicons name="film-outline" size={46} color={colors.textTertiary} />
          <Text variant="titleSmall" style={styles.emptyTitle}>
            No clips yet
          </Text>
          <Text variant="bodySmall" tone="secondary" align="center">
            Record something or pull clips from your gallery — then come back to cut.
          </Text>
          <Button label="Add clips" icon="add" onPress={() => router.push('/studio/capture')} style={styles.emptyBtn} />
          <Button label="Back to studio" variant="ghost" size="sm" onPress={() => router.replace('/studio')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {/* Header: dismiss · eyebrow + name · Next */}
      <View style={styles.header}>
        <Pressable
          onPress={() => router.replace('/studio')}
          style={styles.iconCircle}
          accessibilityRole="button"
          accessibilityLabel="Close editor"
        >
          <Ionicons name="chevron-down" size={22} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={() => setRenameOpen(true)} style={styles.titleWrap} accessibilityRole="button" accessibilityLabel="Rename cut">
          <Text variant="caption" tone="tertiary">
            Hallyu Cut
          </Text>
          <Text variant="titleSmall" numberOfLines={1}>
            {cutName}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.push('/studio/publish')} style={styles.nextBtn} accessibilityRole="button" accessibilityLabel="Next: publish">
          <Text variant="label" tone="onAccent">
            Next
          </Text>
        </Pressable>
      </View>

      {/* Preview */}
      <View style={[styles.stageWrap, stageFull && styles.stageFull]}>
        <CompositionStage
          project={project}
          timeline={timeline}
          timeMs={timeMs}
          playing={playing}
          muted
          selectedOverlayId={selectedOverlayId}
          onSelectOverlay={(id) => {
            setSelectedOverlayId(id);
            if (id) {
              setInspectorTab('text');
              setSheet('inspector');
            }
          }}
          update={update}
          onGestureStart={pushUndo}
          onDeleteOverlay={(id) => {
            commit((draft) => ({ ...draft, overlays: draft.overlays.filter((o) => o.id !== id) }));
            setSelectedOverlayId(null);
            setSheet(null);
          }}
          style={stageFull ? styles.stageFullInner : undefined}
        />
        {stageFull ? (
          <Pressable onPress={() => setStageFull(false)} style={styles.exitFull} accessibilityLabel="Exit full screen">
            <Ionicons name="contract" size={18} color="#fff" />
          </Pressable>
        ) : null}
      </View>

      {/* Transport: undo · play · redo · fullscreen */}
      <View style={styles.transport}>
        <Pressable onPress={undo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Undo" disabled={!undoStack.current.length}>
          <Ionicons name="arrow-undo" size={22} color={undoStack.current.length ? colors.textPrimary : colors.textDisabled} />
        </Pressable>
        <Pressable onPress={togglePlay} style={styles.playBtn} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#fff" />
        </Pressable>
        <Pressable onPress={redo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Redo" disabled={!redoStack.current.length}>
          <Ionicons name="arrow-redo" size={22} color={redoStack.current.length ? colors.textPrimary : colors.textDisabled} />
        </Pressable>
        <Pressable onPress={() => setStageFull((f) => !f)} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Toggle full screen preview">
          <Ionicons name={stageFull ? 'contract' : 'expand'} size={22} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* Timeline (ruler · filmstrip · OST waveform · overlays · playhead) */}
      <Timeline
        project={project}
        timeline={timeline}
        timeMs={timeMs}
        selectedClipId={selectedClipId}
        onSelectClip={setSelectedClipId}
        onSeek={seek}
        onTrimStart={trimStart}
        onTrim={trimClip}
      />

      {/* Scrub row: play · split · delete · time */}
      <View style={styles.scrubRow}>
        <Pressable onPress={togglePlay} style={styles.scrubBtn} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={splitAtPlayhead} style={styles.scrubBtn} accessibilityRole="button" accessibilityLabel="Split at playhead">
          <Ionicons name="cut-outline" size={20} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={deleteSelectedClip} style={styles.scrubBtn} accessibilityRole="button" accessibilityLabel="Delete selected clip">
          <Ionicons name="trash-outline" size={20} color={colors.textPrimary} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Text variant="label" numeric style={styles.scrubTime}>
          <Text variant="label" numeric tone="primary">
            {clock(timeMs)}
          </Text>
          <Text variant="label" numeric tone="tertiary">
            {' / '}
            {clock(total)}
          </Text>
        </Text>
      </View>

      {/* Tool rail */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        {TABS.map((t) => {
          const active = activeTabKey === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => openTab(t.key)}
              style={[styles.tab, active && styles.tabActive]}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={t.icon} size={22} color={active ? colors.accent : colors.textPrimary} />
              <Text variant="caption" tone={active ? 'accent' : 'secondary'} style={styles.tabLabel}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Sheets */}
      <FilterSheet visible={sheet === 'filters'} onClose={() => setSheet(null)} {...sheetProps} />
      <TransitionSheet visible={sheet === 'transitions'} onClose={() => setSheet(null)} {...sheetProps} />
      <SpeedSheet visible={sheet === 'speed'} onClose={() => setSheet(null)} {...sheetProps} />
      <AudioSheet visible={sheet === 'audio'} onClose={() => setSheet(null)} {...sheetProps} />
      <StickerSheet visible={sheet === 'stickers'} onClose={() => setSheet(null)} {...sheetProps} />
      <EffectsSheet visible={sheet === 'effects'} onClose={() => setSheet(null)} {...sheetProps} />
      <ChromaSheet visible={sheet === 'chroma'} onClose={() => setSheet(null)} {...sheetProps} />
      <WatermarkSheet visible={sheet === 'mark'} onClose={() => setSheet(null)} {...sheetProps} />
      <NariCutSheet
        visible={sheet === 'nari'}
        onClose={() => setSheet(null)}
        {...sheetProps}
        onGenerated={(next) => {
          commit(() => next);
          setSelectedClipId(null);
          setSelectedOverlayId(null);
          toast.show({ message: 'Nari cut applied — tweak anything you like', icon: 'sparkles', tone: 'success' });
        }}
      />
      <InspectorSheet
        visible={sheet === 'inspector'}
        onClose={() => setSheet(null)}
        project={project}
        update={update}
        overlay={selectedOverlay}
        timeMs={timeMs}
        totalMs={total}
        onSeek={seek}
      />

      <Dialog
        visible={renameOpen}
        title="Name this cut"
        onCancel={() => setRenameOpen(false)}
        onConfirm={() => setRenameOpen(false)}
        confirmLabel="Save"
      >
        <TextField value={cutName} onChangeText={setCutName} placeholder="Untitled Cut" label="Cut name" maxLength={40} />
      </Dialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
    gap: space.x3,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, alignItems: 'center', gap: 1 },
  nextBtn: {
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: space.x5,
    paddingVertical: space.x3,
  },
  stageWrap: {
    marginHorizontal: space.x4,
    marginTop: space.x1,
    maxHeight: 340,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageFull: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, maxHeight: undefined, zIndex: 40, backgroundColor: '#000', justifyContent: 'center' },
  stageFullInner: { flex: 0, width: '100%' },
  exitFull: {
    position: 'absolute',
    top: space.x4,
    right: space.x4,
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(10,10,12,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 41,
  },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingHorizontal: space.x6,
    paddingVertical: space.x2,
  },
  transportBtn: { padding: space.x2 },
  playBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x4,
    paddingHorizontal: space.x5,
    paddingVertical: space.x2,
  },
  scrubBtn: { padding: space.x1 },
  scrubTime: { fontVariant: ['tabular-nums'] },
  rail: { gap: space.x1, paddingHorizontal: space.x3, paddingVertical: space.x2 },
  tab: {
    minWidth: 62,
    paddingVertical: space.x2,
    paddingHorizontal: space.x2,
    borderRadius: radius.sm,
    alignItems: 'center',
    gap: 3,
  },
  tabActive: {
    backgroundColor: 'rgba(225,29,72,0.10)',
    shadowColor: colors.accent,
    shadowOpacity: 0.55,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  tabLabel: { fontSize: 10 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.x3, paddingHorizontal: space.x6 },
  emptyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.x4, paddingVertical: space.x2 },
  emptyTitle: { textAlign: 'center' },
  emptyBtn: { marginTop: space.x2 },
});
