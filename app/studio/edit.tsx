import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { CompositionStage } from '../../components/studio/CompositionStage';
import { Timeline } from '../../components/studio/Timeline';
import {
  ChromaSheet,
  EffectsSheet,
  FilterSheet,
  MusicSheet,
  NariCutSheet,
  SpeedSheet,
  StickerSheet,
  TextSheet,
  TransitionSheet,
  VoiceSheet,
  WatermarkSheet,
} from '../../components/studio/sheets';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { useToast } from '../../components/ui/Toast';
import { TopBar } from '../../components/ui/TopBar';
import { estimateExportBytes, formatDuration, buildTimeline, type ClipModel, type OverlayModel, type StudioProject, type StudioRatio, uid } from '../../lib/studio/project';
import { OUTRO_MS } from '../../lib/studio/render/frame';
import { updateStudioProject, useStudioProject } from '../../lib/studio/session';

type SheetKey =
  | 'filter'
  | 'transition'
  | 'text'
  | 'sticker'
  | 'music'
  | 'speed'
  | 'effects'
  | 'voice'
  | 'chroma'
  | 'watermark'
  | 'nari';

const RATIOS: StudioRatio[] = ['9:16', '1:1', '4:5', '16:9'];
const RATIO_LABEL: Record<StudioRatio, string> = { '9:16': '9:16 vertical', '1:1': '1:1 square', '4:5': '4:5 feed', '16:9': '16:9 wide' };

/**
 * The editor: stage on top, tool rail + timeline below, inspector sheets over the top.
 * The clock is the single source of truth — the stage, playhead and every sheet read
 * the same `timeMs`, and the web stage paints with the exact frame function the
 * exporter uses, so the preview is the export.
 */
export default function StudioEdit() {
  const router = useRouter();
  const toast = useToast();
  const project = useStudioProject();

  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [editingOverlay, setEditingOverlay] = useState<OverlayModel | null>(null);

  const timeline = useMemo(() => buildTimeline(project ?? { ...emptyLike() }), [project]);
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

  const update = useCallback((fn: (draft: StudioProject) => StudioProject) => updateStudioProject(fn), []);

  if (!project) return null;

  const clips = project.clips;
  const selected = clips.find((c) => c.id === selectedId) ?? null;
  const budget = estimateExportBytes(project);

  const seek = (ms: number) => {
    setPlaying(false);
    setTimeMs(Math.max(0, Math.min(maxMs, ms)));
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
    update((draft) => {
      const idx = draft.clips.findIndex((c) => c.id === w.clip.id);
      if (idx < 0) return draft;
      const a = { ...draft.clips[idx]!, outMs: srcSplit, transitionOut: null };
      const b: ClipModel = { ...draft.clips[idx]!, id: uid('c'), inMs: srcSplit };
      draft.clips.splice(idx + 1, 0, b);
      draft.clips[idx] = a;
      return draft;
    });
    toast.show({ message: 'Split at playhead', icon: 'cut-outline', tone: 'success' });
  };

  const nudgeTrim = (edge: 'in' | 'out', delta: number) => {
    if (!selected) return;
    update((draft) => {
      const c = draft.clips.find((x) => x.id === selected.id);
      if (!c) return draft;
      if (edge === 'in') c.inMs = Math.max(0, Math.min(c.outMs - 200, c.inMs + delta));
      else c.outMs = Math.min(c.sourceDurationMs, Math.max(c.inMs + 200, c.outMs + delta));
      return draft;
    });
  };

  const moveClip = (dir: -1 | 1) => {
    if (!selected) return;
    update((draft) => {
      const idx = draft.clips.findIndex((c) => c.id === selected.id);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= draft.clips.length) return draft;
      const tmp = draft.clips[idx]!;
      draft.clips[idx] = draft.clips[swap]!;
      draft.clips[swap] = tmp;
      return draft;
    });
  };

  const deleteClip = () => {
    if (!selected) return;
    update((draft) => ({ ...draft, clips: draft.clips.filter((c) => c.id !== selected.id) }));
    setSelectedId(null);
    toast.show({ message: 'Clip removed', tone: 'default' });
  };

  const cycleRatio = () => {
    const next = RATIOS[(RATIOS.indexOf(project.ratio) + 1) % RATIOS.length]!;
    update((draft) => ({ ...draft, ratio: next }));
    toast.show({ message: RATIO_LABEL[next], icon: 'phone-portrait-outline', tone: 'default' });
  };

  const openTool = (key: SheetKey) => {
    if (key === 'text') setEditingOverlay(null);
    setSheet(key);
  };

  const openKeyframe = () => {
    const last = project.overlays[project.overlays.length - 1];
    if (!last) {
      toast.show({ message: 'Add text or a sticker first, then keyframe it', tone: 'default' });
      return;
    }
    setEditingOverlay(last);
    setSheet('text');
  };

  const sheetProps = { project, update, selectedClipId: selectedId, currentMs: timeMs };

  if (!clips.length) {
    return (
      <Screen>
        <TopBar mode="stack" title="Edit cut" onBack={() => router.replace('/studio')} />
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
      <TopBar
        mode="stack"
        title="Edit cut"
        subtitle={`${clips.length} clips · ${formatDuration(total)}`}
        onBack={() => router.back()}
        right={<Chip label="Next" tone="accent" size="sm" onPress={() => router.push('/studio/publish')} accessibilityLabel="Next: publish" />}
      />

      <View style={styles.stageWrap}>
        <CompositionStage project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} />
      </View>

      <View style={styles.transport}>
        <Pressable
          onPress={() => {
            if (timeMs >= maxMs - 1) setTimeMs(0);
            setPlaying((p) => !p);
          }}
          style={styles.playBtn}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause preview' : 'Play preview'}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={20} color="#fff" />
        </Pressable>
        <Text variant="label" numeric style={styles.time}>
          {formatDuration(timeMs)} / {formatDuration(total)}
        </Text>
        <View style={{ flex: 1 }} />
        <Chip
          label={budget.nearLimit || !budget.ok ? `≈${(budget.estimatedBytes / 1048576).toFixed(0)} MB · near cap` : `≈${(budget.estimatedBytes / 1048576).toFixed(1)} MB`}
          tone={budget.ok ? 'default' : 'warm'}
          size="sm"
          accessibilityLabel="Estimated export size"
        />
        <Pressable
          onPress={() => setMuted((m) => !m)}
          style={styles.iconBtn}
          accessibilityRole="button"
          accessibilityLabel={muted ? 'Unmute preview' : 'Mute preview'}
        >
          <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={20} color={colors.textSecondary} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        <ToolButton icon="cut-outline" label="Split" onPress={splitAtPlayhead} />
        <ToolButton icon="speedometer-outline" label="Speed" onPress={() => openTool('speed')} />
        <ToolButton icon="color-filter-outline" label="Filter" onPress={() => openTool('filter')} />
        <ToolButton icon="swap-horizontal" label="Transition" onPress={() => openTool('transition')} />
        <ToolButton icon="sparkles-outline" label="Effects" onPress={() => openTool('effects')} />
        <ToolButton icon="text" label="Text" onPress={() => openTool('text')} />
        <ToolButton icon="happy-outline" label="Sticker" onPress={() => openTool('sticker')} />
        <ToolButton icon="musical-notes-outline" label="Music" onPress={() => openTool('music')} />
        <ToolButton icon="mic-outline" label="Voice" onPress={() => openTool('voice')} />
        <ToolButton icon="contrast-outline" label="Chroma" onPress={() => openTool('chroma')} />
        <ToolButton icon="key-outline" label="Keyframe" onPress={openKeyframe} />
        <ToolButton icon="phone-portrait-outline" label="Ratio" onPress={cycleRatio} />
        <ToolButton icon="shield-checkmark-outline" label="Mark" onPress={() => openTool('watermark')} />
        <ToolButton icon="sparkles" label="Nari Cut" onPress={() => openTool('nari')} accent />
      </ScrollView>

      {selected ? (
        <View style={styles.contextBar}>
          <Chip label="In −0.1" size="sm" onPress={() => nudgeTrim('in', -100)} />
          <Chip label="In +0.1" size="sm" onPress={() => nudgeTrim('in', 100)} />
          <Chip label="Out −0.1" size="sm" onPress={() => nudgeTrim('out', -100)} />
          <Chip label="Out +0.1" size="sm" onPress={() => nudgeTrim('out', 100)} />
          <Chip label="◀ Earlier" size="sm" onPress={() => moveClip(-1)} />
          <Chip label="Later ▶" size="sm" onPress={() => moveClip(1)} />
          <Chip label="Split" size="sm" onPress={splitAtPlayhead} />
          <Chip label="Remove" tone="warm" size="sm" onPress={deleteClip} />
        </View>
      ) : (
        <View style={styles.hintRow}>
          <Text variant="caption" tone="secondary">
            Tap a clip to trim, reorder or remove it · tap the lane to move the playhead
          </Text>
        </View>
      )}

      <Timeline
        project={project}
        timeline={timeline}
        timeMs={timeMs}
        selectedClipId={selectedId}
        onSelectClip={setSelectedId}
        onSeek={seek}
      />

      <FilterSheet visible={sheet === 'filter'} onClose={() => setSheet(null)} {...sheetProps} />
      <TransitionSheet visible={sheet === 'transition'} onClose={() => setSheet(null)} {...sheetProps} />
      <TextSheet visible={sheet === 'text'} onClose={() => setSheet(null)} {...sheetProps} editing={editingOverlay} />
      <StickerSheet visible={sheet === 'sticker'} onClose={() => setSheet(null)} {...sheetProps} />
      <MusicSheet visible={sheet === 'music'} onClose={() => setSheet(null)} {...sheetProps} />
      <SpeedSheet visible={sheet === 'speed'} onClose={() => setSheet(null)} {...sheetProps} />
      <EffectsSheet visible={sheet === 'effects'} onClose={() => setSheet(null)} {...sheetProps} />
      <VoiceSheet visible={sheet === 'voice'} onClose={() => setSheet(null)} {...sheetProps} />
      <ChromaSheet visible={sheet === 'chroma'} onClose={() => setSheet(null)} {...sheetProps} />
      <WatermarkSheet visible={sheet === 'watermark'} onClose={() => setSheet(null)} {...sheetProps} />
      <NariCutSheet
        visible={sheet === 'nari'}
        onClose={() => setSheet(null)}
        {...sheetProps}
        onGenerated={(next) => {
          update(() => next);
          setSelectedId(null);
          toast.show({ message: 'Nari cut applied — tweak anything you like', icon: 'sparkles', tone: 'success' });
        }}
      />
    </Screen>
  );
}

function emptyLike() {
  return {
    v: 1 as const,
    ratio: '9:16' as const,
    quality: '1080p' as const,
    fps: 30 as const,
    watermark: true,
    outro: true,
    clips: [],
    overlays: [],
    audio: [],
    createdAt: 0,
    updatedAt: 0,
  };
}

function ToolButton({
  icon,
  label,
  onPress,
  accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accent?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.tool, accent && styles.toolAccent]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name={icon} size={20} color={accent ? colors.accent : colors.textPrimary} />
      <Text variant="caption" tone={accent ? 'accent' : 'secondary'} style={styles.toolLabel}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stageWrap: {
    marginHorizontal: space.x4,
    marginTop: space.x2,
    maxHeight: 380,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  time: { fontVariant: ['tabular-nums'] },
  iconBtn: { padding: space.x2 },
  rail: { gap: space.x2, paddingHorizontal: space.x4, paddingVertical: space.x2 },
  tool: {
    width: 64,
    paddingVertical: space.x2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  toolAccent: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  toolLabel: { fontSize: 10, textAlign: 'center' },
  contextBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.x2,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  hintRow: { paddingHorizontal: space.x4, paddingVertical: space.x2 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.x3, paddingHorizontal: space.x6 },
  emptyTitle: { textAlign: 'center' },
  emptyBtn: { marginTop: space.x2 },
});
