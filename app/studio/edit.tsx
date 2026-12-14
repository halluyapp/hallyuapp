import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { AudioSheet } from '../../components/studio/AudioSheet';
import { CompositionStage } from '../../components/studio/CompositionStage';
import { InspectorSheet } from '../../components/studio/InspectorSheet';
import {
  AdjustSheet,
  BackgroundSheet,
  CaptionsSheet,
  MaskBlendSheet,
  OverlayMediaSheet,
  SpeedRampSheet,
  TransformCropSheet,
} from '../../components/studio/StudioSheetsExtra';
import { Timeline } from '../../components/studio/Timeline';
import {
  ChromaSheet,
  EffectsSheet,
  FilterSheet,
  NariCutSheet,
  StickerSheet,
  TransitionSheet,
  WatermarkSheet,
} from '../../components/studio/sheets';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/Toast';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { saveAutosaveSnapshot, saveStudioDraft } from '../../lib/studio/drafts';
import {
  duplicateClip,
  extractAudioFromClip,
  reorderClip,
  rippleDeleteClip,
  splitClipAtPlayhead,
  type CopiedClipAttributes,
} from '../../lib/studio/operations';
import {
  buildTimeline,
  cloneProject,
  emptyProject,
  uid,
  type GradeParams,
  type OverlayModel,
  type StudioProject,
  type StudioRatio,
} from '../../lib/studio/project';
import { OUTRO_MS } from '../../lib/studio/render/frame';
import { getStudioProject, updateStudioProject, useStudioProject } from '../../lib/studio/session';
import { clipThumb } from '../../lib/studio/thumbs';

type SheetKey =
  | 'filters'
  | 'adjust'
  | 'transform'
  | 'transitions'
  | 'speed'
  | 'audio'
  | 'stickers'
  | 'effects'
  | 'mask'
  | 'chroma'
  | 'captions'
  | 'overlay'
  | 'background'
  | 'mark'
  | 'nari'
  | 'inspector';

const RATIOS: StudioRatio[] = ['9:16', '1:1', '4:5', '16:9'];
const RATIO_LABEL: Record<StudioRatio, string> = { '9:16': '9:16 vertical', '1:1': '1:1 square', '4:5': '4:5 feed', '16:9': '16:9 wide' };

const TABS: { key: string; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { key: 'media', icon: 'add-circle-outline', label: 'Media' },
  { key: 'text', icon: 'text', label: 'Text' },
  { key: 'captions', icon: 'chatbubble-ellipses-outline', label: 'Captions' },
  { key: 'overlay', icon: 'layers-outline', label: 'PiP / Media' },
  { key: 'filters', icon: 'color-filter-outline', label: 'Filters' },
  { key: 'adjust', icon: 'options-outline', label: 'Adjust' },
  { key: 'effects', icon: 'sparkles-outline', label: 'Effects' },
  { key: 'transitions', icon: 'swap-horizontal', label: 'Transitions' },
  { key: 'speed', icon: 'speedometer-outline', label: 'Speed' },
  { key: 'transform', icon: 'crop-outline', label: 'Transform' },
  { key: 'mask', icon: 'shapes-outline', label: 'Mask / Blend' },
  { key: 'audio', icon: 'musical-notes-outline', label: 'Audio' },
  { key: 'stickers', icon: 'happy-outline', label: 'Stickers' },
  { key: 'keyframes', icon: 'diamond-outline', label: 'Keyframes' },
  { key: 'chroma', icon: 'contrast-outline', label: 'Chroma' },
  { key: 'background', icon: 'color-palette-outline', label: 'Backdrop' },
  { key: 'ratio', icon: 'phone-portrait-outline', label: 'Ratio' },
  { key: 'mark', icon: 'shield-checkmark-outline', label: 'Mark' },
  { key: 'nari', icon: 'sparkles', label: 'Nari Cut' },
];

const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export default function StudioEdit() {
  useSeasonal();
  const router = useRouter();
  const toast = useToast();
  const project = useStudioProject();

  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [mutedPreview, setMutedPreview] = useState(true);
  const [splitCompare, setSplitCompare] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [stageFull, setStageFull] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'text' | 'keyframes'>('text');
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [copiedGrade, setCopiedGrade] = useState<GradeParams | null>(null);
  const [copiedLook, setCopiedLook] = useState<CopiedClipAttributes | null>(null);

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

  // Debounced autosave snapshot & flush on unmount/background
  useEffect(() => {
    if (!project || !project.clips.length) return;
    const t = setTimeout(() => {
      void saveAutosaveSnapshot(project);
    }, 900);
    return () => clearTimeout(t);
  }, [project]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active') {
        const cur = getStudioProject();
        if (cur?.clips.length) void saveAutosaveSnapshot(cur);
      }
    });
    return () => {
      sub.remove();
      const cur = getStudioProject();
      if (cur?.clips.length) void saveAutosaveSnapshot(cur);
    };
  }, []);

  // Playback clock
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

  const commit = useCallback(
    (fn: (draft: StudioProject) => StudioProject) => {
      pushUndo();
      updateStudioProject(fn);
    },
    [pushUndo],
  );

  const update = useCallback((fn: (draft: StudioProject) => StudioProject) => updateStudioProject(fn), []);

  const undo = useCallback(() => {
    const prev = undoStack.current.pop();
    const cur = getStudioProject();
    if (!prev || !cur) return;
    redoStack.current.push(cloneProject(cur));
    updateStudioProject(() => prev);
    setHistTick((t) => t + 1);
  }, []);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    const cur = getStudioProject();
    if (!next || !cur) return;
    undoStack.current.push(cloneProject(cur));
    updateStudioProject(() => next);
    setHistTick((t) => t + 1);
  }, []);

  const handleSplit = useCallback(() => {
    const cur = getStudioProject();
    if (!cur) return;
    const res = splitClipAtPlayhead(cur, timeMs, selectedClipId);
    if (!res.rightClipId) {
      toast.show({ message: 'Place the playhead well inside a clip to split', tone: 'default' });
      return;
    }
    commit(() => res.project);
    setSelectedClipId(res.rightClipId);
    toast.show({ message: 'Split at playhead', icon: 'cut-outline', tone: 'success' });
  }, [commit, selectedClipId, timeMs, toast]);

  // Web keyboard shortcuts
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (!e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSplit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSplit, redo, undo]);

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

  const handleSaveDraft = async () => {
    try {
      const first = project.clips[0];
      const thumb = first ? (first.still ? first.uri : await clipThumb(first.uri, first.inMs, false)) : undefined;
      await saveStudioDraft(project, thumb ?? undefined);
      const now = new Date();
      setSavedLabel(`Saved ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`);
      toast.show({ message: 'Draft saved on this device', tone: 'success' });
    } catch {
      toast.show({ message: 'Could not save draft', tone: 'danger' });
    }
  };

  const toggleProxy = () => {
    const next = project.previewQuality === 'proxy' ? 'full' : 'proxy';
    update((d) => ({ ...d, previewQuality: next }));
    toast.show({ message: next === 'proxy' ? 'Proxy preview (faster on mobile)' : 'Full resolution preview', tone: 'default' });
  };

  const handleReorder = (clipId: string, dir: -1 | 1) => {
    const idx = project.clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    commit((d) => reorderClip(d, clipId, idx + dir));
  };

  const handleDuplicate = (clipId: string) => {
    const res = duplicateClip(project, clipId);
    if (!res.newClipId) return;
    commit(() => res.project);
    setSelectedClipId(res.newClipId);
    toast.show({ message: 'Clip duplicated', tone: 'success' });
  };

  const handleRippleDelete = (clipId: string) => {
    commit((d) => rippleDeleteClip(d, clipId));
    if (selectedClipId === clipId) setSelectedClipId(null);
    toast.show({ message: 'Clip removed & synced', tone: 'default' });
  };

  const handleToggleTrack = (track: 'video' | 'fx' | 'overlay' | 'audio', mode: 'lock' | 'mute' | 'hide') => {
    commit((d) => {
      const tracks = {
        lockedTracks: [...(d.tracks?.lockedTracks ?? [])],
        mutedTracks: [...(d.tracks?.mutedTracks ?? [])],
        hiddenTracks: [...(d.tracks?.hiddenTracks ?? [])],
      };
      const toggle = <T extends string>(arr: T[], val: T) => (arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
      if (mode === 'lock') tracks.lockedTracks = toggle(tracks.lockedTracks, track);
      if (mode === 'mute' && (track === 'video' || track === 'audio')) tracks.mutedTracks = toggle(tracks.mutedTracks, track);
      if (mode === 'hide' && (track === 'overlay' || track === 'fx')) tracks.hiddenTracks = toggle(tracks.hiddenTracks, track);
      return { ...d, tracks };
    });
  };

  const handleExtractClipAudio = (clipId: string) => {
    const res = extractAudioFromClip(project, clipId);
    if (!res.audioTrackId) {
      toast.show({ message: 'This clip has no extractable audio track', tone: 'default' });
      return;
    }
    commit(() => res.project);
    setSelectedAudioId(res.audioTrackId);
    toast.show({ message: 'Extracted clip audio to its own timeline track', tone: 'success' });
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
      y: 0.82,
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
      case 'media':
        router.push('/studio/capture');
        break;
      case 'text': {
        const target = selectedOverlay && (selectedOverlay.kind === 'text' || selectedOverlay.kind === 'caption') ? selectedOverlay : addTextOverlay();
        setSelectedOverlayId(target.id);
        setInspectorTab('text');
        setSheet('inspector');
        break;
      }
      case 'keyframes': {
        const target = selectedOverlay ?? project.overlays[project.overlays.length - 1];
        if (!target) {
          toast.show({ message: 'Add text, sticker, or PiP first to keyframe it', tone: 'default' });
          return;
        }
        setSelectedOverlayId(target.id);
        setInspectorTab('keyframes');
        setSheet('inspector');
        break;
      }
      case 'captions':
      case 'overlay':
      case 'filters':
      case 'adjust':
      case 'transform':
      case 'transitions':
      case 'speed':
      case 'mask':
      case 'audio':
      case 'stickers':
      case 'effects':
      case 'chroma':
      case 'background':
      case 'mark':
      case 'nari':
        setSheet(key);
        break;
      case 'ratio':
        cycleRatio();
        break;
      default:
        break;
    }
  };

  const sheetProps = { project, update, selectedClipId, currentMs: timeMs };

  if (!clips.length) {
    return (
      <Screen>
        <View style={styles.emptyHead}>
          <Pressable onPress={() => router.replace('/studio')} style={styles.iconCircle} accessibilityLabel="Close editor">
            <Ionicons name="chevron-down" size={22} color={colors.textPrimary} />
          </Pressable>
          <View style={styles.titleWrap}>
            <Text variant="caption" tone="tertiary">Hallyu Cut</Text>
            <Text variant="titleSmall">{cutName}</Text>
          </View>
          <View style={styles.iconCircle} />
        </View>
        <View style={styles.empty}>
          <Ionicons name="film-outline" size={46} color={colors.textTertiary} />
          <Text variant="titleSmall" style={styles.emptyTitle}>No clips yet</Text>
          <Text variant="bodySmall" tone="secondary" align="center">
            Record, import from your gallery, or add a sample scene to start editing.
          </Text>
          <Button label="Add clips" icon="add" onPress={() => router.push('/studio/capture')} style={styles.emptyBtn} />
          <Button label="Back to studio" variant="ghost" size="sm" onPress={() => router.replace('/studio')} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.replace('/studio')} style={styles.iconCircle} accessibilityRole="button" accessibilityLabel="Close editor">
          <Ionicons name="chevron-down" size={22} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={() => setRenameOpen(true)} style={styles.titleWrap} accessibilityRole="button" accessibilityLabel="Rename cut">
          <Text variant="caption" tone="tertiary">
            {savedLabel ? `Hallyu Cut · ${savedLabel}` : `${project.ratio} · ${project.quality}`}
          </Text>
          <Text variant="titleSmall" numberOfLines={1}>{cutName}</Text>
        </Pressable>
        <Pressable onPress={() => void handleSaveDraft()} style={styles.hdrIconBtn} accessibilityRole="button" accessibilityLabel="Save draft">
          <Ionicons name="bookmark-outline" size={18} color={colors.textPrimary} />
        </Pressable>
        <Pressable onPress={() => router.push('/studio/publish')} style={[styles.nextBtn, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Next: publish">
          <Text variant="label" tone="onAccent">Export</Text>
        </Pressable>
      </View>

      {/* Preview Stage */}
      <View style={[styles.stageWrap, stageFull && styles.stageFull]}>
        <CompositionStage
          project={project}
          timeline={timeline}
          timeMs={timeMs}
          playing={playing}
          muted={mutedPreview}
          splitCompare={splitCompare}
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

      {/* Transport: undo · play · redo · mute · proxy · fullscreen */}
      <View style={styles.transport}>
        <Pressable onPress={undo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Undo" disabled={!undoStack.current.length}>
          <Ionicons name="arrow-undo" size={20} color={undoStack.current.length ? colors.textPrimary : colors.textDisabled} />
        </Pressable>
        <Pressable onPress={redo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Redo" disabled={!redoStack.current.length}>
          <Ionicons name="arrow-redo" size={20} color={redoStack.current.length ? colors.textPrimary : colors.textDisabled} />
        </Pressable>
        <Pressable onPress={togglePlay} style={[styles.playBtn, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color="#fff" />
        </Pressable>
        <Pressable onPress={() => setMutedPreview((m) => !m)} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel={mutedPreview ? 'Unmute preview' : 'Mute preview'}>
          <Ionicons name={mutedPreview ? 'volume-mute-outline' : 'volume-high-outline'} size={20} color={mutedPreview ? colors.textSecondary : colors.accent} />
        </Pressable>
        <Pressable onPress={toggleProxy} style={styles.proxyPill} accessibilityRole="button" accessibilityLabel="Toggle proxy preview quality">
          <Text variant="caption" style={{ fontSize: 10, fontWeight: '700', color: project.previewQuality === 'proxy' ? colors.accent : colors.textSecondary }}>
            {project.previewQuality === 'proxy' ? 'PROXY' : 'HD'}
          </Text>
        </Pressable>
        <Pressable onPress={() => setStageFull((f) => !f)} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Toggle full screen preview">
          <Ionicons name={stageFull ? 'contract' : 'expand'} size={20} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* Multi-track Timeline */}
      <Timeline
        project={project}
        timeline={timeline}
        timeMs={timeMs}
        selectedClipId={selectedClipId}
        selectedOverlayId={selectedOverlayId}
        selectedEffectId={selectedEffectId}
        selectedAudioId={selectedAudioId}
        onSelectClip={setSelectedClipId}
        onSelectOverlay={(id) => {
          setSelectedOverlayId(id);
          if (id) {
            setInspectorTab('text');
            setSheet('inspector');
          }
        }}
        onSelectEffect={(id) => {
          setSelectedEffectId(id);
          if (id) setSheet('effects');
        }}
        onSelectAudio={(id) => {
          setSelectedAudioId(id);
          if (id) setSheet('audio');
        }}
        onSelectTransition={() => setSheet('transitions')}
        onOpenEffectsTrack={() => setSheet('effects')}
        onSeek={seek}
        onTrimStart={trimStart}
        onTrim={trimClip}
        onUpdateTimelineEffect={(id, patch) =>
          update((d) => ({
            ...d,
            timelineEffects: (d.timelineEffects ?? []).map((fx) => (fx.id === id ? { ...fx, ...patch } : fx)),
          }))
        }
        onUpdateOverlayWindow={(id, patch) =>
          update((d) => ({
            ...d,
            overlays: d.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)),
          }))
        }
        onUpdateAudioWindow={(id, patch) =>
          update((d) => ({
            ...d,
            audio: d.audio.map((a) => (a.id === id ? { ...a, ...patch } : a)),
          }))
        }
        onReorderClip={handleReorder}
        onDuplicateClip={handleDuplicate}
        onRippleDeleteClip={handleRippleDelete}
        onExtractClipAudio={handleExtractClipAudio}
        onToggleTrack={handleToggleTrack}
      />

      {/* Scrub row */}
      <View style={styles.scrubRow}>
        <Pressable onPress={handleSplit} style={styles.scrubAction} accessibilityRole="button" accessibilityLabel="Split at playhead">
          <Ionicons name="cut-outline" size={16} color={colors.textPrimary} />
          <Text variant="caption" tone="secondary">Split</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            if (!selectedClip) {
              toast.show({ message: 'Select a clip on the timeline first', tone: 'default' });
              return;
            }
            handleRippleDelete(selectedClip.id);
          }}
          style={styles.scrubAction}
          accessibilityRole="button"
          accessibilityLabel="Delete selected clip"
        >
          <Ionicons name="trash-outline" size={16} color={selectedClip ? colors.textPrimary : colors.textDisabled} />
          <Text variant="caption" tone="secondary">Delete</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Text variant="label" numeric style={styles.scrubTime}>
          <Text variant="label" numeric tone="primary">{clock(timeMs)}</Text>
          <Text variant="label" numeric tone="tertiary">{' / '}{clock(total)}</Text>
        </Text>
      </View>

      {/* Tool Rail */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
        {TABS.map((t) => {
          const active = (sheet === 'inspector' ? inspectorTab : sheet) === t.key;
          return (
            <Pressable
              key={t.key}
              onPress={() => openTab(t.key)}
              style={[styles.tab, active && { backgroundColor: colors.accentSoft }]}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={t.icon} size={20} color={active ? colors.accent : colors.textPrimary} />
              <Text variant="caption" tone={active ? 'accent' : 'secondary'} style={styles.tabLabel}>{t.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* All Editing Sheets */}
      <FilterSheet visible={sheet === 'filters'} onClose={() => setSheet(null)} {...sheetProps} />
      <AdjustSheet
        visible={sheet === 'adjust'}
        onClose={() => {
          setSplitCompare(false);
          setSheet(null);
        }}
        {...sheetProps}
        splitCompare={splitCompare}
        onToggleSplitCompare={() => setSplitCompare((v) => !v)}
        copiedGrade={copiedGrade}
        onCopyGrade={setCopiedGrade}
      />
      <TransformCropSheet
        visible={sheet === 'transform'}
        onClose={() => setSheet(null)}
        {...sheetProps}
        copiedAttrs={copiedLook}
        onCopyAttrs={setCopiedLook}
      />
      <TransitionSheet visible={sheet === 'transitions'} onClose={() => setSheet(null)} {...sheetProps} />
      <SpeedRampSheet visible={sheet === 'speed'} onClose={() => setSheet(null)} {...sheetProps} />
      <MaskBlendSheet visible={sheet === 'mask'} onClose={() => setSheet(null)} {...sheetProps} />
      <AudioSheet visible={sheet === 'audio'} onClose={() => setSheet(null)} {...sheetProps} />
      <CaptionsSheet visible={sheet === 'captions'} onClose={() => setSheet(null)} {...sheetProps} />
      <OverlayMediaSheet visible={sheet === 'overlay'} onClose={() => setSheet(null)} {...sheetProps} />
      <BackgroundSheet visible={sheet === 'background'} onClose={() => setSheet(null)} {...sheetProps} />
      <StickerSheet visible={sheet === 'stickers'} onClose={() => setSheet(null)} {...sheetProps} />
      <EffectsSheet
        visible={sheet === 'effects'}
        onClose={() => setSheet(null)}
        {...sheetProps}
        selectedEffectId={selectedEffectId}
        onSelectEffect={setSelectedEffectId}
      />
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
          setSelectedEffectId(null);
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

      <Dialog visible={renameOpen} title="Name this cut" onCancel={() => setRenameOpen(false)} onConfirm={() => setRenameOpen(false)} confirmLabel="Save">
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
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    gap: space.x2,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, alignItems: 'center', gap: 1 },
  nextBtn: {
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  stageWrap: {
    flex: 1,
    minHeight: 160,
    maxHeight: 310,
    marginHorizontal: space.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageFull: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    maxHeight: undefined,
    zIndex: 40,
    backgroundColor: '#000',
    justifyContent: 'center',
  },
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
    paddingHorizontal: space.x4,
    paddingVertical: 6,
  },
  transportBtn: { padding: 6 },
  playBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  proxyPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.x4,
    paddingVertical: 5,
  },
  scrubAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
  },
  scrubTime: { fontVariant: ['tabular-nums'] },
  rail: { gap: space.x1, paddingHorizontal: space.x3, paddingVertical: 6 },
  tab: {
    minWidth: 60,
    paddingVertical: 6,
    paddingHorizontal: space.x2,
    borderRadius: radius.sm,
    alignItems: 'center',
    gap: 3,
  },
  tabLabel: { fontSize: 10 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.x3, paddingHorizontal: space.x6 },
  emptyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.x4, paddingVertical: space.x2 },
  emptyTitle: { textAlign: 'center' },
  emptyBtn: { marginTop: space.x2 },
});
