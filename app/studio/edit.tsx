import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRootNavigationState, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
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
import { SheetDockProvider } from '../../components/ui/Sheet';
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
  replaceClipMedia,
  rippleDeleteClip,
  slideClip,
  slipClip,
  splitClipAtPlayhead,
  toggleClipReverse,
  type CopiedClipAttributes,
} from '../../lib/studio/operations';
import { probeDurationMs } from '../../lib/studio/probe';
import {
  buildTimeline,
  emptyProject,
  uid,
  type GradeParams,
  type OverlayModel,
  type StudioProject,
  type StudioRatio,
} from '../../lib/studio/project';
import { OUTRO_MS } from '../../lib/studio/render/frame';
import type { TelemetrySnapshot } from '../../lib/studio/render/perfBenchmark';
import { getStudioProject, updateStudioProject } from '../../lib/studio/session';
import { studioEngine, useStudioEngine } from '../../lib/studio/studioEngine';
import { clipThumb } from '../../lib/studio/thumbs';
import { formatTimecodeWithFrames } from '../../lib/studio/timelineMath';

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

const RATIOS: StudioRatio[] = ['9:16', '1:1', '4:5', '16:9', '2.35:1'];
const RATIO_LABEL: Record<StudioRatio, string> = {
  '9:16': '9:16 vertical',
  '1:1': '1:1 square',
  '4:5': '4:5 feed',
  '16:9': '16:9 wide',
  '2.35:1': '2.35:1 cinema',
};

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

export default function StudioEdit() {
  useSeasonal();
  const router = useRouter();
  const toast = useToast();
  const { width: winWidth } = useWindowDimensions();
  const isWide = winWidth >= 900;
  const { project, canUndo, canRedo } = useStudioEngine();

  const [timeMs, setTimeMs] = useState(0);
  const [shuttleRate, setShuttleRate] = useState<number>(0); // 0 paused, +/-1, +/-2, +/-4
  const [mutedPreview, setMutedPreview] = useState(true);
  const [splitCompare, setSplitCompare] = useState(false);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [selectedOverlayId, setSelectedOverlayId] = useState<string | null>(null);
  const [selectedEffectId, setSelectedEffectId] = useState<string | null>(null);
  const [selectedAudioId, setSelectedAudioId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [audioInitialTab, setAudioInitialTab] = useState<'for-you' | 'mixer'>('for-you');
  const [stageFull, setStageFull] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'text' | 'keyframes'>('text');
  const [savedLabel, setSavedLabel] = useState<string | null>(null);
  const [copiedGrade, setCopiedGrade] = useState<GradeParams | null>(null);
  const [copiedLook, setCopiedLook] = useState<CopiedClipAttributes | null>(null);
  const [eyedropperActive, setEyedropperActive] = useState(false);
  const [telemetry, setTelemetry] = useState<TelemetrySnapshot | null>(null);

  const playing = shuttleRate !== 0;
  const cutName = project?.name ?? 'Untitled Cut';
  const setCutName = (name: string) => updateStudioProject((p) => ({ ...p, name }));

  const timeline = useMemo(() => buildTimeline(project ?? emptyProject()), [project]);
  const total = timeline.totalMs;
  const maxMs = total + (project?.outro ? OUTRO_MS : 0);
  const projectFps = project?.exportSettings?.fps ?? project?.fps ?? 30;
  const frameStepMs = Math.max(16, Math.round(1000 / Math.max(1, projectFps)));

  const navState = useRootNavigationState();

  useEffect(() => {
    if (navState?.key && !project) router.replace('/studio');
  }, [navState?.key, project, router]);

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
        studioEngine.flushCoalesced();
        const cur = getStudioProject();
        if (cur?.clips.length) void saveAutosaveSnapshot(cur);
      }
    });
    return () => {
      sub.remove();
      studioEngine.flushCoalesced();
      const cur = getStudioProject();
      if (cur?.clips.length) void saveAutosaveSnapshot(cur);
    };
  }, []);

  // Playback + J/K/L shuttle clock
  useEffect(() => {
    if (!shuttleRate) return;
    let raf = 0;
    let last = performance.now();
    const rateRef = shuttleRate;
    const tick = () => {
      const now = performance.now();
      const dt = now - last;
      last = now;
      setTimeMs((t) => {
        const nt = t + dt * rateRef;
        if (rateRef > 0 && nt >= maxMs) {
          setShuttleRate(0);
          return maxMs;
        }
        if (rateRef < 0 && nt <= 0) {
          setShuttleRate(0);
          return 0;
        }
        return nt;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [shuttleRate, maxMs]);

  useEffect(() => {
    setTimeMs((t) => Math.min(t, maxMs));
  }, [maxMs]);

  const commit = useCallback((fn: (draft: StudioProject) => StudioProject) => {
    studioEngine.commit('Edit', fn);
  }, []);

  const update = useCallback((fn: (draft: StudioProject) => StudioProject) => {
    studioEngine.mutateCoalesced('Adjust', fn);
  }, []);

  const rawMutate = useCallback((fn: (draft: StudioProject) => StudioProject) => {
    studioEngine.mutate(fn);
  }, []);

  const beginGesture = useCallback((label = 'Gesture') => {
    studioEngine.beginTransaction(label);
  }, []);

  const endGesture = useCallback(() => {
    studioEngine.commitTransaction();
  }, []);

  const undo = useCallback(() => {
    studioEngine.undo();
  }, []);

  const redo = useCallback(() => {
    studioEngine.redo();
  }, []);

  const seek = useCallback(
    (ms: number) => {
      if (!Number.isFinite(ms)) return;
      setShuttleRate(0);
      setTimeMs(Math.max(0, Math.min(maxMs, Math.round(ms))));
    },
    [maxMs],
  );

  const stepFrame = useCallback(
    (dir: -1 | 1, multiplier = 1) => {
      setShuttleRate(0);
      setTimeMs((t) => {
        const curFrame = Math.round((t / 1000) * projectFps);
        const nextMs = Math.round(((curFrame + dir * multiplier) / projectFps) * 1000);
        return Math.max(0, Math.min(maxMs, nextMs));
      });
    },
    [maxMs, projectFps],
  );

  const togglePlay = useCallback(() => {
    if (shuttleRate !== 0) {
      setShuttleRate(0);
      return;
    }
    if (timeMs >= maxMs - 1) setTimeMs(0);
    setShuttleRate(1);
  }, [maxMs, shuttleRate, timeMs]);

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

  const handleRippleDelete = useCallback(
    (clipId: string) => {
      commit((d) => rippleDeleteClip(d, clipId));
      if (selectedClipId === clipId) setSelectedClipId(null);
      toast.show({ message: 'Clip removed & synced', tone: 'default' });
    },
    [commit, selectedClipId, toast],
  );

  const handleDeleteSelection = useCallback(() => {
    if (selectedOverlayId) {
      commit((d) => ({ ...d, overlays: d.overlays.filter((o) => o.id !== selectedOverlayId) }));
      setSelectedOverlayId(null);
      if (sheet === 'inspector') setSheet(null);
      toast.show({ message: 'Overlay removed', tone: 'default' });
      return;
    }
    if (selectedEffectId) {
      commit((d) => ({ ...d, timelineEffects: (d.timelineEffects ?? []).filter((fx) => fx.id !== selectedEffectId) }));
      setSelectedEffectId(null);
      toast.show({ message: 'Timed FX removed', tone: 'default' });
      return;
    }
    if (selectedClipId) {
      handleRippleDelete(selectedClipId);
      return;
    }
    toast.show({ message: 'Select a clip, FX strip, or overlay first', tone: 'default' });
  }, [commit, handleRippleDelete, selectedClipId, selectedEffectId, selectedOverlayId, sheet, toast]);

  // Comprehensive Web Desktop Keyboard Shortcuts (Space, J/K/L, Arrows, S, Cmd/Ctrl+B, Delete, Cmd/Ctrl+Z/Shift+Z/Y)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (key === 'j' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShuttleRate((r) => (r >= 0 ? -1 : r === -1 ? -2 : -4));
      } else if (key === 'k' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShuttleRate(0);
      } else if (key === 'l' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setShuttleRate((r) => (r <= 0 ? 1 : r === 1 ? 2 : 4));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepFrame(-1, e.shiftKey ? Math.max(1, Math.round(1000 / frameStepMs)) : 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepFrame(1, e.shiftKey ? Math.max(1, Math.round(1000 / frameStepMs)) : 1);
      } else if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault();
        redo();
      } else if (((e.metaKey || e.ctrlKey) && key === 'b') || (!e.metaKey && !e.ctrlKey && key === 's')) {
        e.preventDefault();
        handleSplit();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        handleDeleteSelection();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [frameStepMs, handleDeleteSelection, handleSplit, redo, stepFrame, togglePlay, undo]);

  if (!project) return null;

  const clips = project.clips;
  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedOverlay = project.overlays.find((o) => o.id === selectedOverlayId) ?? null;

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
    commit((d) => ({ ...d, previewQuality: next }));
    toast.show({ message: next === 'proxy' ? 'Proxy preview (faster on mobile)' : 'Full resolution preview', tone: 'default' });
  };

  const handleReorder = (clipId: string, dir: -1 | 1) => {
    const idx = project.clips.findIndex((c) => c.id === clipId);
    if (idx < 0) return;
    commit((d) => reorderClip(d, clipId, idx + dir));
  };

  const handleMoveClipToIndex = (clipId: string, toIndex: number) => {
    commit((d) => reorderClip(d, clipId, toIndex));
  };

  const handleSlip = (clipId: string, deltaSourceMs: number) => {
    commit((d) => slipClip(d, clipId, deltaSourceMs));
  };

  const handleSlide = (clipId: string, deltaSourceMs: number) => {
    const res = slideClip(project, clipId, deltaSourceMs);
    if (!res.shiftedMs) {
      toast.show({ message: 'No neighbor headroom to slide clip', tone: 'default' });
      return;
    }
    commit(() => res.project);
  };

  const handleReverse = (clipId: string) => {
    commit((d) => toggleClipReverse(d, clipId));
  };

  const handleReplaceMedia = async (clipId: string) => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show({ message: 'Media library access is required to replace clip', tone: 'danger' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: false,
      quality: 1,
    });
    if (res.canceled || !res.assets?.length) return;
    const asset = res.assets[0]!;
    const still = asset.type === 'image';
    const durMs = still ? 4000 : await probeDurationMs(asset.uri, false);
    commit((d) =>
      replaceClipMedia(d, clipId, asset.uri, durMs, {
        still,
        label: asset.fileName ?? undefined,
      }),
    );
    toast.show({ message: 'Clip media replaced cleanly', tone: 'success' });
  };

  const handleDuplicate = (clipId: string) => {
    const res = duplicateClip(project, clipId);
    if (!res.newClipId) return;
    commit(() => res.project);
    setSelectedClipId(res.newClipId);
    toast.show({ message: 'Clip duplicated', tone: 'success' });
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

  const trimStart = () => beginGesture('Trim');
  const trimEnd = () => endGesture();
  const trimClip = (clipId: string, edge: 'in' | 'out', valueMs: number) =>
    rawMutate((draft) => {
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
        setSheet((s) => (s === 'inspector' && inspectorTab === 'text' ? null : 'inspector'));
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
        setSheet((s) => (s === 'inspector' && inspectorTab === 'keyframes' ? null : 'inspector'));
        break;
      }
      case 'audio':
        setAudioInitialTab('for-you');
        setSheet((s) => (s === 'audio' ? null : 'audio'));
        break;
      case 'captions':
      case 'overlay':
      case 'filters':
      case 'adjust':
      case 'transform':
      case 'transitions':
      case 'speed':
      case 'mask':
      case 'stickers':
      case 'effects':
      case 'chroma':
      case 'background':
      case 'mark':
      case 'nari':
        setSheet((s) => (s === key ? null : key));
        break;
      case 'ratio':
        cycleRatio();
        break;
      default:
        break;
    }
  };

  const sheetProps = { project, update, selectedClipId, currentMs: timeMs };

  const dockedTraysNode = (
    <SheetDockProvider docked>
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
        onReplaceMedia={(id) => void handleReplaceMedia(id)}
      />
      <TransitionSheet visible={sheet === 'transitions'} onClose={() => setSheet(null)} {...sheetProps} />
      <SpeedRampSheet visible={sheet === 'speed'} onClose={() => setSheet(null)} {...sheetProps} />
      <MaskBlendSheet visible={sheet === 'mask'} onClose={() => setSheet(null)} {...sheetProps} />
      <AudioSheet visible={sheet === 'audio'} onClose={() => setSheet(null)} {...sheetProps} initialTab={audioInitialTab} />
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
      <ChromaSheet
        visible={sheet === 'chroma'}
        onClose={() => setSheet(null)}
        {...sheetProps}
        onStartEyedropper={() => setEyedropperActive(true)}
      />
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
    </SheetDockProvider>
  );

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
          <Text variant="caption" tone="tertiary" numberOfLines={1}>
            {savedLabel
              ? `Hallyu Cut · ${savedLabel}`
              : telemetry && telemetry.totalFrames > 0
                ? playing && telemetry.fps > 0
                  ? `${project.ratio} · ${project.quality} · ${telemetry.fps}fps (${telemetry.avgFrameMs}ms)`
                  : `${project.ratio} · ${project.quality} · ${projectFps}fps · ${telemetry.avgFrameMs}ms`
                : `${project.ratio} · ${project.quality} · ${projectFps}fps`}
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

      {/* Main Stage Row: Permanent video stage + side Docked Tray on Tablet/Desktop */}
      <View style={[isWide ? styles.stageRowWide : styles.stageWrapPhone, stageFull && styles.stageFull]}>
        <View style={[isWide ? styles.stageCanvasWide : styles.stageCanvasPhone, stageFull && styles.stageFull]}>
          <CompositionStage
            project={project}
            timeline={timeline}
            timeMs={timeMs}
            playing={playing}
            muted={mutedPreview}
            splitCompare={splitCompare}
            showSafeZones={showSafeZones}
            eyedropperActive={eyedropperActive}
            onTelemetry={setTelemetry}
            onCancelEyedropper={() => setEyedropperActive(false)}
            onPickColor={(hex) => {
              commit((d) => {
                const target = d.clips.find((c) => c.id === selectedClipId) ?? d.clips[0];
                if (target) {
                  target.chromaKey = {
                    on: true,
                    color: hex,
                    tolerance: target.chromaKey?.tolerance ?? 0.25,
                    edgeSoftness: target.chromaKey?.edgeSoftness ?? 35,
                    spill: target.chromaKey?.spill ?? 40,
                  };
                }
                return d;
              });
              setEyedropperActive(false);
              setSheet('chroma');
              toast.show({ message: `Sampled Chroma color ${hex}`, icon: 'eyedrop-outline', tone: 'success' });
            }}
            selectedOverlayId={selectedOverlayId}
            onSelectOverlay={(id) => {
              setSelectedOverlayId(id);
              if (id) {
                setInspectorTab('text');
                setSheet('inspector');
              }
            }}
            update={rawMutate}
            onGestureStart={() => beginGesture('Overlay edit')}
            onGestureEnd={endGesture}
            onDeleteOverlay={(id) => {
              commit((draft) => ({ ...draft, overlays: draft.overlays.filter((o) => o.id !== id) }));
              setSelectedOverlayId(null);
              if (sheet === 'inspector') setSheet(null);
            }}
            style={stageFull ? styles.stageFullInner : undefined}
          />
          {stageFull ? (
            <Pressable onPress={() => setStageFull(false)} style={styles.exitFull} accessibilityLabel="Exit full screen">
              <Ionicons name="contract" size={18} color="#fff" />
            </Pressable>
          ) : null}
        </View>

        {isWide && sheet && !stageFull ? (
          <View style={styles.trayPaneWide} accessibilityLabel="Docked inspector tray">
            {dockedTraysNode}
          </View>
        ) : null}
      </View>

      {/* Transport: Undo · Redo · -1f · Play/Pause · +1f · Mute · Mixer · Safe Zone · Compare · Proxy · Fullscreen */}
      <View style={styles.transport}>
        <Pressable onPress={undo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Undo" disabled={!canUndo}>
          <Ionicons name="arrow-undo" size={18} color={canUndo ? colors.textPrimary : colors.textDisabled} />
        </Pressable>
        <Pressable onPress={redo} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Redo" disabled={!canRedo}>
          <Ionicons name="arrow-redo" size={18} color={canRedo ? colors.textPrimary : colors.textDisabled} />
        </Pressable>

        <Pressable onPress={() => stepFrame(-1)} style={styles.frameBtn} accessibilityRole="button" accessibilityLabel="Previous frame">
          <Ionicons name="play-skip-back" size={14} color={colors.textPrimary} />
          <Text variant="caption" style={styles.frameTxt}>-1f</Text>
        </Pressable>

        <Pressable onPress={togglePlay} style={[styles.playBtn, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel={playing ? 'Pause' : 'Play'}>
          <Ionicons name={playing ? 'pause' : 'play'} size={17} color="#fff" />
        </Pressable>

        <Pressable onPress={() => stepFrame(1)} style={styles.frameBtn} accessibilityRole="button" accessibilityLabel="Next frame">
          <Text variant="caption" style={styles.frameTxt}>+1f</Text>
          <Ionicons name="play-skip-forward" size={14} color={colors.textPrimary} />
        </Pressable>

        {shuttleRate !== 0 && shuttleRate !== 1 ? (
          <View style={styles.shuttlePill}>
            <Text style={styles.shuttleTxt}>{shuttleRate}×</Text>
          </View>
        ) : null}

        <Pressable onPress={() => setMutedPreview((m) => !m)} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel={mutedPreview ? 'Unmute preview' : 'Mute preview'}>
          <Ionicons name={mutedPreview ? 'volume-mute-outline' : 'volume-high-outline'} size={18} color={mutedPreview ? colors.textSecondary : colors.accent} />
        </Pressable>

        <Pressable
          onPress={() => {
            setAudioInitialTab('mixer');
            setSheet((s) => (s === 'audio' && audioInitialTab === 'mixer' ? null : 'audio'));
          }}
          style={[styles.proxyPill, sheet === 'audio' && audioInitialTab === 'mixer' && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
          accessibilityRole="button"
          accessibilityLabel="Audio mixer"
        >
          <Ionicons name="options-outline" size={12} color={sheet === 'audio' && audioInitialTab === 'mixer' ? colors.accent : colors.textSecondary} />
          <Text variant="caption" style={[styles.pillTxt, sheet === 'audio' && audioInitialTab === 'mixer' && { color: colors.accent }]}>Mixer</Text>
        </Pressable>

        <Pressable
          onPress={() => setShowSafeZones((v) => !v)}
          style={[styles.proxyPill, showSafeZones && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
          accessibilityRole="button"
          accessibilityLabel="Toggle social safe zones"
        >
          <Text variant="caption" style={[styles.pillTxt, showSafeZones && { color: colors.accent }]}>Safe</Text>
        </Pressable>

        <Pressable
          onPress={() => setSplitCompare((v) => !v)}
          style={[styles.proxyPill, splitCompare && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
          accessibilityRole="button"
          accessibilityLabel="Toggle before/after compare"
        >
          <Text variant="caption" style={[styles.pillTxt, splitCompare && { color: colors.accent }]}>A/B</Text>
        </Pressable>

        <Pressable onPress={toggleProxy} style={styles.proxyPill} accessibilityRole="button" accessibilityLabel="Toggle proxy preview quality">
          <Text variant="caption" style={[styles.pillTxt, project.previewQuality === 'proxy' && { color: colors.accent }]}>
            {project.previewQuality === 'proxy' ? 'PROXY' : 'HD'}
          </Text>
        </Pressable>

        <Pressable onPress={() => setStageFull((f) => !f)} style={styles.transportBtn} accessibilityRole="button" accessibilityLabel="Toggle full screen preview">
          <Ionicons name={stageFull ? 'contract' : 'expand'} size={18} color={colors.textPrimary} />
        </Pressable>
      </View>

      {/* Lower Workspace: Docked tray on Phone when open, else Multi-track Timeline */}
      {!isWide && sheet ? (
        <View style={styles.trayPanePhone}>{dockedTraysNode}</View>
      ) : (
        <>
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
              if (id) {
                setAudioInitialTab('mixer');
                setSheet('audio');
              }
            }}
            onSelectTransition={() => setSheet('transitions')}
            onOpenEffectsTrack={() => setSheet('effects')}
            onSeek={seek}
            onTrimStart={trimStart}
            onTrimEnd={trimEnd}
            onTrim={trimClip}
            onUpdateTimelineEffect={(id, patch) =>
              rawMutate((d) => ({
                ...d,
                timelineEffects: (d.timelineEffects ?? []).map((fx) => (fx.id === id ? { ...fx, ...patch } : fx)),
              }))
            }
            onUpdateOverlayWindow={(id, patch) =>
              rawMutate((d) => ({
                ...d,
                overlays: d.overlays.map((o) => (o.id === id ? { ...o, ...patch } : o)),
              }))
            }
            onUpdateAudioWindow={(id, patch) =>
              rawMutate((d) => ({
                ...d,
                audio: d.audio.map((a) => (a.id === id ? { ...a, ...patch } : a)),
              }))
            }
            onReorderClip={handleReorder}
            onMoveClipToIndex={handleMoveClipToIndex}
            onSlipClip={handleSlip}
            onSlideClip={handleSlide}
            onReplaceClipMedia={(id) => void handleReplaceMedia(id)}
            onReverseClip={handleReverse}
            onDuplicateClip={handleDuplicate}
            onRippleDeleteClip={handleRippleDelete}
            onExtractClipAudio={handleExtractClipAudio}
            onToggleTrack={handleToggleTrack}
          />

          {/* Action / Frame Timecode bar */}
          <View style={styles.scrubRow}>
            <Pressable onPress={handleSplit} style={styles.scrubAction} accessibilityRole="button" accessibilityLabel="Split at playhead">
              <Ionicons name="cut-outline" size={15} color={colors.textPrimary} />
              <Text variant="caption" tone="secondary">Split</Text>
            </Pressable>
            <Pressable
              onPress={handleDeleteSelection}
              style={styles.scrubAction}
              accessibilityRole="button"
              accessibilityLabel="Delete selected item"
            >
              <Ionicons
                name="trash-outline"
                size={15}
                color={selectedClip || selectedOverlay || selectedEffectId ? colors.textPrimary : colors.textDisabled}
              />
              <Text variant="caption" tone="secondary">Delete</Text>
            </Pressable>
            {isWide ? (
              <Text variant="caption" tone="tertiary" numberOfLines={1} style={styles.shortcutHint}>
                Space Play · J/K/L Shuttle · ←/→ Frame · S / ⌘B Split · Del Remove · ⌘Z Undo
              </Text>
            ) : (
              <View style={{ flex: 1 }} />
            )}
            <Text variant="label" numeric style={styles.scrubTime}>
              <Text variant="label" numeric tone="primary">{formatTimecodeWithFrames(timeMs, projectFps)}</Text>
              <Text variant="label" numeric tone="tertiary">{' / '}{formatTimecodeWithFrames(total, projectFps)}</Text>
            </Text>
          </View>
        </>
      )}

      {/* Tool Rail (always accessible across phone & desktop) */}
      <View style={styles.railWrap}>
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
                <Ionicons name={t.icon} size={19} color={active ? colors.accent : colors.textPrimary} />
                <Text variant="caption" tone={active ? 'accent' : 'secondary'} style={styles.tabLabel}>{t.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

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
    paddingVertical: space.x1,
    gap: space.x2,
  },
  iconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hdrIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleWrap: { flex: 1, alignItems: 'center', gap: 1 },
  nextBtn: {
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: 7,
  },
  stageWrapPhone: {
    height: '46%',
    minHeight: 210,
    marginHorizontal: space.x3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageCanvasPhone: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageRowWide: {
    flex: 1,
    minHeight: 240,
    flexDirection: 'row',
    marginHorizontal: space.x3,
    gap: space.x3,
  },
  stageCanvasWide: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#070709',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x2,
  },
  trayPaneWide: {
    width: 400,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface1,
  },
  trayPanePhone: {
    flex: 1,
    minHeight: 190,
  },
  stageFull: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    height: undefined,
    maxHeight: undefined,
    marginHorizontal: 0,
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
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    paddingHorizontal: space.x3,
    paddingVertical: 5,
  },
  transportBtn: { padding: 5 },
  frameBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 6,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
  },
  frameTxt: { fontSize: 10, fontWeight: '700' },
  playBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shuttlePill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
  },
  shuttleTxt: { color: colors.accent, fontSize: 10, fontWeight: '800' },
  proxyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  pillTxt: { fontSize: 10, fontWeight: '700', color: colors.textSecondary },
  scrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: 4,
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
  shortcutHint: { flex: 1, fontSize: 11, textAlign: 'center' },
  scrubTime: { fontVariant: ['tabular-nums'], fontSize: 12 },
  railWrap: {
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface1,
  },
  rail: { gap: space.x1, paddingHorizontal: space.x3, paddingVertical: 5 },
  tab: {
    minWidth: 58,
    paddingVertical: 5,
    paddingHorizontal: space.x2,
    borderRadius: radius.sm,
    alignItems: 'center',
    gap: 2,
  },
  tabLabel: { fontSize: 10 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.x3, paddingHorizontal: space.x6 },
  emptyHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.x4, paddingVertical: space.x2 },
  emptyTitle: { textAlign: 'center' },
  emptyBtn: { marginTop: space.x2 },
});
