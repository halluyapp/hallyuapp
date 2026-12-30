import { Ionicons } from '@expo/vector-icons';
import { Audio } from '../../lib/av';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { formatTrackDuration, type OstTrack } from '../../lib/api/ost';
import {
  buildBeatCutTimeline,
  computeCutDuration,
  CUT_LUTS,
  CUT_SPEEDS,
  CUT_TRANSITIONS,
  type CutAspect,
  type CutClip,
  type CutSubtitle,
  type CutSubtitleStyle,
  effectiveClipDuration,
  exportHallyuCutWeb,
  getActiveClipAtTime,
  getActiveSubtitleAtTime,
  moveClip,
  splitClipAtOffset,
} from '../../lib/hallyuCut';
import { haptic } from '../../lib/hooks';
import { emptyProject, type AudioTrackModel, type ClipModel, type OverlayModel } from '../../lib/studio/project';
import { startStudioProject } from '../../lib/studio/session';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { OstPickerSheet } from './OstPickerSheet';

type CutToolTab = 'clip' | 'audio' | 'subtitles' | 'export';

interface HallyuCutStudioProps {
  initialSound?: OstTrack | null;
  initialClips?: CutClip[];
  initialSubtitles?: CutSubtitle[];
  dramaTitle?: string;
  onOpenNariAssist?: (
    applyTemplate: (clips: CutClip[], subs: CutSubtitle[]) => void,
    openMusic?: (query?: string) => void,
  ) => void;
  onFinishToComposer: (payload: { uri: string; duration: number; ostTrack?: OstTrack | null; targetType: 'short' | 'post' }) => void;
}

const DEFAULT_STARTER_CLIPS: CutClip[] = buildBeatCutTimeline(
  [
    { kind: 'card', title: 'Tonight’s Episode', accentColor: '#3B0D1D' },
    { kind: 'card', title: 'The Turning Point', accentColor: '#1E1B4B' },
    { kind: 'card', title: 'Final Verdict', accentColor: '#0F172A' },
  ],
  { beatSec: 2.5, filter: 'kdrama_warm', transition: 'flash' },
);

const DEFAULT_SUBTITLES: CutSubtitle[] = [
  {
    id: 'sub_1',
    startSec: 0.2,
    endSec: 2.4,
    text: 'This scene changed everything.',
    koSub: '이 장면이 모든 걸 바꿨어.',
    style: 'kdrama_yellow',
  },
];

/**
 * CapCut-style mobile/web multi-clip studio tuned for Hallyu fans:
 * - Multi-clip storyboard (photos, videos, and K-Drama title cards)
 * - Speed ramps, Cut/Fade/Flash transitions, LUT color grades
 * - Full Music & Sound Library sync + Music/Original volume mix
 * - Timed K-Drama yellow subtitles with optional secondary Hangul line
 * - Live interactive scrub preview + Web MP4/WebM export directly into Short or Post
 */
export function HallyuCutStudio({
  initialSound,
  initialClips,
  initialSubtitles,
  dramaTitle,
  onOpenNariAssist,
  onFinishToComposer,
}: HallyuCutStudioProps) {
  const router = useRouter();
  const toast = useToast();
  const [aspect, setAspect] = useState<CutAspect>('9:16');
  const [clips, setClips] = useState<CutClip[]>(() => (initialClips?.length ? initialClips : DEFAULT_STARTER_CLIPS));
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [subtitles, setSubtitles] = useState<CutSubtitle[]>(() => (initialSubtitles?.length ? initialSubtitles : DEFAULT_SUBTITLES));
  const [sound, setSound] = useState<OstTrack | null>(initialSound ?? null);
  const [musicVolume, setMusicVolume] = useState(0.85);
  const [originalVolume, setOriginalVolume] = useState(0.4);
  const [toolTab, setToolTab] = useState<CutToolTab>('clip');
  const [playing, setPlaying] = useState(false);
  const [playheadSec, setPlayheadSec] = useState(0);
  const [musicInitialQuery, setMusicInitialQuery] = useState<string | undefined>(dramaTitle);
  const [musicOpen, setMusicOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);

  // Subtitle composer inputs
  const [subText, setSubText] = useState('');
  const [subKo, setSubKo] = useState('');
  const [subStyle, setSubStyle] = useState<CutSubtitleStyle>('kdrama_yellow');

  const webAudioRef = useRef<HTMLAudioElement | null>(null);
  const nativeSoundRef = useRef<Audio.Sound | null>(null);

  const totalSec = useMemo(() => computeCutDuration(clips), [clips]);
  const safeSelectedIdx = Math.max(0, Math.min(clips.length - 1, selectedIndex));
  const selectedClip = clips[safeSelectedIdx];
  const activeSlice = useMemo(() => getActiveClipAtTime(clips, playheadSec), [clips, playheadSec]);
  const activeSubtitle = useMemo(() => getActiveSubtitleAtTime(subtitles, playheadSec), [subtitles, playheadSec]);

  const stopPreviewAudio = useCallback(() => {
    if (Platform.OS === 'web' && webAudioRef.current) {
      webAudioRef.current.pause();
      webAudioRef.current.src = '';
      webAudioRef.current = null;
    } else if (nativeSoundRef.current) {
      const s = nativeSoundRef.current;
      nativeSoundRef.current = null;
      void s.stopAsync().then(() => s.unloadAsync()).catch(() => {});
    }
  }, []);

  useEffect(() => {
    return () => stopPreviewAudio();
  }, [stopPreviewAudio]);

  // Live preview clock
  useEffect(() => {
    if (!playing || totalSec <= 0) {
      stopPreviewAudio();
      return;
    }
    if (sound?.previewUrl && musicVolume > 0) {
      const offset = (sound.trimStartSec ?? 0) + playheadSec;
      if (Platform.OS === 'web') {
        const audio = new window.Audio(sound.previewUrl);
        audio.volume = musicVolume;
        audio.onloadedmetadata = () => {
          if (Number.isFinite(audio.duration) && offset < audio.duration) audio.currentTime = offset;
        };
        webAudioRef.current = audio;
        void audio.play().catch(() => {});
      } else {
        void Audio.Sound.createAsync({ uri: sound.previewUrl }, { shouldPlay: true, volume: musicVolume, positionMillis: offset * 1000 })
          .then(({ sound: s }) => {
            nativeSoundRef.current = s;
          })
          .catch(() => {});
      }
    }

    const startedAt = Date.now() - playheadSec * 1000;
    const timer = setInterval(() => {
      const next = (Date.now() - startedAt) / 1000;
      if (next >= totalSec) {
        setPlayheadSec(0);
        setPlaying(false);
      } else {
        setPlayheadSec(Math.round(next * 20) / 20);
      }
    }, 50);

    return () => {
      clearInterval(timer);
      stopPreviewAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, totalSec, sound?.previewUrl]);

  const updateSelectedClip = (patch: Partial<CutClip>) => {
    setClips((prev) => prev.map((c, idx) => (idx === safeSelectedIdx ? { ...c, ...patch } : c)));
  };

  const pickMedia = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show({ message: 'Allow media access to import clips.', tone: 'danger' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      selectionLimit: 8,
      quality: 0.9,
    });
    if (res.canceled || !res.assets.length) return;
    const added: CutClip[] = res.assets.map((asset, idx) => {
      const isVideo = asset.type === 'video';
      const durSec = isVideo && asset.duration ? Math.max(1.5, Math.min(15, Math.round(asset.duration / 1000))) : 2.5;
      return {
        id: `clip_${Date.now()}_${idx}`,
        kind: isVideo ? 'video' : 'image',
        uri: asset.uri,
        trimStartSec: 0,
        trimEndSec: durSec,
        speed: 1,
        filter: 'original',
        transition: 'cut',
      };
    });
    setClips((prev) => {
      const clean = prev.filter((c) => c.kind !== 'card' || prev.length > 3);
      return [...clean, ...added];
    });
    toast.show({ message: `Added ${added.length} clip${added.length > 1 ? 's' : ''} to timeline`, tone: 'success' });
  };

  const addSceneCard = () => {
    haptic.select();
    const palette = ['#3B0D1D', '#1E1B4B', '#14532D', '#431407'];
    const color = palette[clips.length % palette.length];
    const next: CutClip = {
      id: `card_${Date.now()}`,
      kind: 'card',
      title: dramaTitle ? `${dramaTitle}` : `Scene ${clips.length + 1}`,
      accentColor: color,
      trimStartSec: 0,
      trimEndSec: 2.5,
      speed: 1,
      filter: 'kdrama_warm',
      transition: 'fade',
    };
    setClips((prev) => [...prev, next]);
    setSelectedIndex(clips.length);
  };

  const handleSplit = () => {
    if (!selectedClip) return;
    const slice = getActiveClipAtTime(clips, playheadSec);
    const localOffset = slice && slice.index === safeSelectedIdx ? slice.localSec : effectiveClipDuration(selectedClip) / 2;
    const pair = splitClipAtOffset(selectedClip, localOffset);
    if (!pair) {
      toast.show({ message: 'Clip is too short to split further.' });
      return;
    }
    haptic.select();
    setClips((prev) => [...prev.slice(0, safeSelectedIdx), pair[0], pair[1], ...prev.slice(safeSelectedIdx + 1)]);
  };

  const addSubtitle = () => {
    if (!subText.trim()) return;
    haptic.success();
    const start = Math.round(playheadSec * 10) / 10;
    const end = Math.min(totalSec, Math.round((start + 2.2) * 10) / 10);
    setSubtitles((prev) => [
      ...prev,
      {
        id: `sub_${Date.now()}`,
        startSec: start,
        endSec: Math.max(start + 0.6, end),
        text: subText.trim(),
        koSub: subKo.trim() || undefined,
        style: subStyle,
      },
    ]);
    setSubText('');
    setSubKo('');
  };

  const convertCutToStudioProject = useCallback(() => {
    const base = emptyProject();
    const lutMap: Record<CutClip['filter'], string> = {
      original: 'none',
      kdrama_warm: 'warm_drama',
      seoul_noir: 'seoul_noir',
      vintage: 'vintage_90s',
      dreamy: 'soft_romance',
    };
    const transMap: Record<CutClip['transition'], string | null> = {
      cut: null,
      fade: 'cross_dissolve',
      flash: 'white_flash',
    };

    const studioClips: ClipModel[] = [];
    const cardOverlays: OverlayModel[] = [];
    let cursorMs = 0;

    clips.forEach((c) => {
      const inMs = Math.max(0, Math.round(c.trimStartSec * 1000));
      const outMs = Math.max(inMs + 400, Math.round(c.trimEndSec * 1000));
      const durMs = Math.max(400, Math.round((outMs - inMs) / (c.speed || 1)));
      const transId = transMap[c.transition];
      studioClips.push({
        id: c.id,
        uri: c.uri ?? '',
        label: c.title,
        still: c.kind !== 'video',
        sourceDurationMs: Math.max(outMs, 30_000),
        inMs,
        outMs,
        speed: c.speed,
        volume: originalVolume,
        muted: originalVolume <= 0,
        filterId: lutMap[c.filter] ?? 'none',
        filterIntensity: 1,
        grade: null,
        effects: [],
        rotate: 0,
        flipH: false,
        flipV: false,
        kenBurns: c.kind === 'image' ? { from: 1, to: 1.07 } : null,
        transitionOut: transId ? { id: transId, durationMs: c.transition === 'flash' ? 240 : 380 } : null,
      });

      if (c.kind === 'card' && c.title) {
        cardOverlays.push({
          id: `card_txt_${c.id}`,
          kind: 'text',
          startMs: cursorMs,
          endMs: cursorMs + durMs,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          opacity: 1,
          text: c.title,
          style: { color: '#F5F5F7', fontSize: 38, weight: '800', align: 'center', shadow: true },
        });
      }
      cursorMs += durMs;
    });

    const subOverlays: OverlayModel[] = subtitles.map((s) => ({
      id: s.id,
      kind: 'text',
      startMs: Math.round(s.startSec * 1000),
      endMs: Math.max(Math.round(s.startSec * 1000) + 400, Math.round(s.endSec * 1000)),
      x: 0.5,
      y: 0.84,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: s.koSub ? `${s.text}\n${s.koSub}` : s.text,
      style: {
        color: s.style === 'kdrama_yellow' ? '#FACC15' : '#FFFFFF',
        fontSize: s.style === 'editorial' ? 28 : 30,
        weight: '800',
        align: 'center',
        shadow: true,
      },
    }));

    const audioTracks: AudioTrackModel[] =
      sound?.previewUrl && musicVolume > 0
        ? [
            {
              id: `ost_${sound.id}`,
              kind: 'music',
              uri: sound.previewUrl,
              label: `${sound.title} · ${sound.artist}`,
              startMs: 0,
              inMs: Math.round((sound.trimStartSec ?? 0) * 1000),
              sourceDurationMs: Math.round((sound.durationSec ?? 30) * 1000),
              durationMs: Math.max(1000, cursorMs),
              volume: musicVolume,
              fadeInMs: 0,
              fadeOutMs: 400,
              loop: true,
            },
          ]
        : [];

    return {
      ...base,
      name: dramaTitle ? `${dramaTitle} Cut` : 'Hallyu Cut',
      ratio: aspect,
      clips: studioClips,
      overlays: [...cardOverlays, ...subOverlays],
      audio: audioTracks,
      hallyuMeta: {
        ...(base.hallyuMeta ?? {}),
        dramaTitle: dramaTitle ?? undefined,
      },
    };
  }, [aspect, clips, dramaTitle, musicVolume, originalVolume, sound, subtitles]);

  const runExport = async (target: 'download' | 'short' | 'post') => {
    if (exporting) return;
    setPlaying(false);
    stopPreviewAudio();
    if (Platform.OS !== 'web') {
      const hasEditsOrMultiClip =
        clips.length > 1 ||
        clips.some((c) => c.kind !== 'video' || c.filter !== 'original' || c.speed !== 1) ||
        subtitles.length > 0;
      const firstMedia = clips.find((c) => c.uri)?.uri;
      if (target === 'download' || !firstMedia || hasEditsOrMultiClip) {
        startStudioProject(convertCutToStudioProject());
        haptic.success();
        router.push('/studio/publish');
        return;
      }
      onFinishToComposer({
        uri: firstMedia,
        duration: Math.max(3, Math.round(totalSec)),
        ostTrack: sound,
        targetType: target,
      });
      return;
    }

    setExporting(true);
    setExportPct(2);
    try {
      const res = await exportHallyuCutWeb(
        { clips, subtitles, sound, musicVolume, originalVolume, aspect },
        { onProgress: (pct) => setExportPct(pct) },
      );
      if (target === 'download') {
        const a = document.createElement('a');
        a.href = res.url;
        a.download = `hallyu-cut-${Date.now()}.${res.ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast.show({ message: `Exported Hallyu Cut video (.${res.ext})`, icon: 'checkmark-circle', tone: 'success' });
      } else {
        onFinishToComposer({
          uri: res.url,
          duration: Math.max(1, Math.round(res.durationSec)),
          ostTrack: sound,
          targetType: target,
        });
      }
      haptic.success();
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Export failed.',
        tone: 'danger',
      });
    } finally {
      setExporting(false);
      setExportPct(0);
    }
  };

  const stageClip = activeSlice?.clip ?? selectedClip;
  const stageTint = stageClip ? CUT_LUTS.find((l) => l.key === stageClip.filter)?.tint : undefined;

  return (
    <View style={styles.root}>
      {/* Top Studio Controls */}
      <View style={styles.studioBar}>
        <Pressable
          onPress={() => {
            haptic.select();
            setAspect((a) => (a === '9:16' ? '16:9' : '9:16'));
          }}
          style={styles.barChip}
          accessibilityRole="button"
          accessibilityLabel={`Switch aspect ratio, current ${aspect}`}
        >
          <Ionicons name="crop-outline" size={14} color={colors.textPrimary} />
          <Text variant="caption" style={{ fontFamily: fonts.bold }}>{aspect}</Text>
        </Pressable>

        {onOpenNariAssist ? (
          <Pressable
            onPress={() =>
              onOpenNariAssist(
                (newClips, newSubs) => {
                  if (newClips.length) setClips(newClips);
                  if (newSubs.length) setSubtitles(newSubs);
                  setPlayheadSec(0);
                  setSelectedIndex(0);
                  toast.show({ message: 'Applied Nari Beat-Cut template', icon: 'sparkles', tone: 'success' });
                },
                (query) => {
                  if (query) setMusicInitialQuery(query);
                  setMusicOpen(true);
                },
              )
            }
            style={styles.nariChip}
            accessibilityRole="button"
            accessibilityLabel="Open Nari AI Beat-Cut Assistant"
          >
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text variant="caption" style={{ color: colors.accentText, fontFamily: fonts.bold }}>
              Nari Beat-Cut
            </Text>
          </Pressable>
        ) : null}

        <View style={{ flex: 1 }} />
        <Pressable
          onPress={() => void runExport('short')}
          disabled={exporting}
          style={styles.publishCta}
          accessibilityRole="button"
          accessibilityLabel="Export and send to Short"
        >
          {exporting ? (
            <ActivityIndicator size="small" color={colors.onAccent} />
          ) : (
            <Ionicons name="arrow-up-circle-outline" size={15} color={colors.onAccent} />
          )}
          <Text variant="caption" style={{ color: colors.onAccent, fontFamily: fonts.bold }}>
            {exporting ? `${exportPct}%` : 'Use in Short'}
          </Text>
        </Pressable>
      </View>

      {/* Preview Stage */}
      <View style={styles.stageWrap}>
        <View style={[styles.stageBox, aspect === '9:16' ? styles.stagePortrait : styles.stageWide]}>
          {stageClip?.kind === 'image' && stageClip.uri ? (
            <ExpoImage source={{ uri: stageClip.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : stageClip?.kind === 'video' && stageClip.uri ? (
            <ExpoImage source={{ uri: stageClip.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={[stageClip?.accentColor || '#2B0E1A', '#0D0D14', '#050507']}
              style={[StyleSheet.absoluteFill, styles.cardCenter]}
            >
              <Text variant="title" align="center" style={{ color: '#F5F5F7', fontFamily: fonts.bold, paddingHorizontal: 18 }}>
                {stageClip?.title || 'Hallyu Cut'}
              </Text>
            </LinearGradient>
          )}
          {stageTint ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: stageTint }]} /> : null}

          {activeSubtitle ? (
            <View pointerEvents="none" style={styles.subtitleOverlay}>
              <Text
                align="center"
                style={[
                  styles.subtitleText,
                  { color: activeSubtitle.style === 'kdrama_yellow' ? '#FACC15' : '#FFFFFF' },
                ]}
              >
                {activeSubtitle.text}
              </Text>
              {activeSubtitle.koSub ? (
                <Text align="center" style={styles.subtitleKo}>
                  {activeSubtitle.koSub}
                </Text>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>

      {/* Playback & Timeline Scrubber */}
      <View style={styles.transportRow}>
        <Pressable
          onPress={() => {
            haptic.select();
            setPlaying((p) => !p);
          }}
          style={styles.playCircle}
          accessibilityRole="button"
          accessibilityLabel={playing ? 'Pause timeline' : 'Play timeline'}
        >
          <Ionicons name={playing ? 'pause' : 'play'} size={17} color={colors.onAccent} />
        </Pressable>
        <Text variant="caption" tone="secondary" numeric style={{ minWidth: 88 }}>
          {playheadSec.toFixed(1)}s / {totalSec.toFixed(1)}s
        </Text>
        <View style={styles.scrubRow}>
          {[0, 0.25, 0.5, 0.75, 0.99].map((pct) => (
            <Pressable
              key={pct}
              onPress={() => {
                setPlaying(false);
                setPlayheadSec(Math.round(totalSec * pct * 10) / 10);
              }}
              style={[
                styles.scrubTick,
                totalSec > 0 && Math.abs(playheadSec / totalSec - pct) < 0.14 && styles.scrubTickActive,
              ]}
            />
          ))}
        </View>
      </View>

      {/* Horizontal Clip Strip */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.timelineStrip}>
        {clips.map((c, idx) => {
          const active = idx === safeSelectedIdx;
          const dur = effectiveClipDuration(c);
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                haptic.select();
                setSelectedIndex(idx);
                let start = 0;
                for (let k = 0; k < idx; k += 1) start += effectiveClipDuration(clips[k]!);
                setPlayheadSec(Math.round(start * 10) / 10);
              }}
              style={[styles.clipTile, active && styles.clipTileActive]}
              accessibilityRole="button"
              accessibilityLabel={`Clip ${idx + 1}, ${dur} seconds`}
            >
              {c.uri ? (
                <ExpoImage source={{ uri: c.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <View style={[StyleSheet.absoluteFill, { backgroundColor: c.accentColor || colors.surface3, alignItems: 'center', justifyContent: 'center' }]}>
                  <Text variant="caption" numberOfLines={1} style={{ color: '#fff', paddingHorizontal: 4 }}>
                    {c.title || `Clip ${idx + 1}`}
                  </Text>
                </View>
              )}
              <View style={styles.clipBadge}>
                <Text variant="caption" style={{ color: '#fff', fontSize: 10 }} numeric>
                  {dur.toFixed(1)}s · {c.speed}x
                </Text>
              </View>
            </Pressable>
          );
        })}
        <Pressable onPress={() => void pickMedia()} style={styles.addTile} accessibilityRole="button" accessibilityLabel="Import photo or video clip">
          <Ionicons name="add" size={20} color={colors.textPrimary} />
          <Text variant="caption" tone="secondary">Media</Text>
        </Pressable>
        <Pressable onPress={addSceneCard} style={styles.addTile} accessibilityRole="button" accessibilityLabel="Add K-Drama title card">
          <Ionicons name="albums-outline" size={18} color={colors.textPrimary} />
          <Text variant="caption" tone="secondary">Card</Text>
        </Pressable>
      </ScrollView>

      {/* Sound Track Strip */}
      <Pressable onPress={() => setMusicOpen(true)} style={styles.soundLane} accessibilityRole="button" accessibilityLabel="Select or change studio music">
        <Ionicons name="musical-notes" size={15} color={colors.accent} />
        <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
          {sound ? `${sound.title} · ${sound.artist} (${formatTrackDuration(sound.durationSec)})` : 'Tap to add full song or OST audio track…'}
        </Text>
        <Text variant="caption" tone="accent" style={{ fontFamily: fonts.bold }}>
          {sound ? 'Change' : 'Add Song'}
        </Text>
      </Pressable>

      {/* Tool Tabs */}
      <View style={styles.toolTabs} accessibilityRole="tablist">
        {(
          [
            { id: 'clip', label: 'Edit Clip', icon: 'cut-outline' },
            { id: 'audio', label: 'Audio', icon: 'volume-high-outline' },
            { id: 'subtitles', label: 'Subtitles', icon: 'text-outline' },
            { id: 'export', label: 'Export', icon: 'download-outline' },
          ] as const
        ).map((t) => {
          const active = toolTab === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => {
                haptic.select();
                setToolTab(t.id);
              }}
              style={[styles.toolTabBtn, active && styles.toolTabBtnActive]}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Ionicons name={t.icon} size={15} color={active ? colors.accent : colors.textSecondary} />
              <Text variant="caption" style={{ color: active ? colors.textPrimary : colors.textSecondary, fontFamily: active ? fonts.bold : fonts.medium }}>
                {t.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Inspector Panel */}
      <ScrollView style={styles.inspector} contentContainerStyle={{ gap: space.x3, paddingBottom: space.x6 }} showsVerticalScrollIndicator={false}>
        {toolTab === 'clip' && selectedClip ? (
          <View style={{ gap: space.x3 }}>
            <View style={styles.actionGrid}>
              <Pressable onPress={handleSplit} style={styles.miniAction}>
                <Ionicons name="cut" size={15} color={colors.textPrimary} />
                <Text variant="caption">Split</Text>
              </Pressable>
              <Pressable
                onPress={() => setClips((prev) => moveClip(prev, safeSelectedIdx, -1))}
                style={styles.miniAction}
              >
                <Ionicons name="arrow-back" size={15} color={colors.textPrimary} />
                <Text variant="caption">Left</Text>
              </Pressable>
              <Pressable
                onPress={() => setClips((prev) => moveClip(prev, safeSelectedIdx, 1))}
                style={styles.miniAction}
              >
                <Ionicons name="arrow-forward" size={15} color={colors.textPrimary} />
                <Text variant="caption">Right</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (clips.length <= 1) return;
                  setClips((prev) => prev.filter((_, idx) => idx !== safeSelectedIdx));
                  setSelectedIndex(Math.max(0, safeSelectedIdx - 1));
                }}
                style={styles.miniAction}
              >
                <Ionicons name="trash-outline" size={15} color={colors.danger} />
                <Text variant="caption" tone="danger">Delete</Text>
              </Pressable>
            </View>

            <View style={styles.sectionRow}>
              <Text variant="label">Duration ({effectiveClipDuration(selectedClip).toFixed(1)}s)</Text>
              <View style={styles.inlineBtns}>
                <Pressable
                  onPress={() => updateSelectedClip({ trimEndSec: Math.max(selectedClip.trimStartSec + 0.8, selectedClip.trimEndSec - 0.5) })}
                  style={styles.pillBtn}
                >
                  <Text variant="caption">-0.5s</Text>
                </Pressable>
                <Pressable
                  onPress={() => updateSelectedClip({ trimEndSec: Math.min(20, selectedClip.trimEndSec + 0.5) })}
                  style={styles.pillBtn}
                >
                  <Text variant="caption">+0.5s</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.sectionRow}>
              <Text variant="label">Speed</Text>
              <View style={styles.inlineBtns}>
                {CUT_SPEEDS.map((spd) => (
                  <Pressable
                    key={spd}
                    onPress={() => updateSelectedClip({ speed: spd })}
                    style={[styles.pillBtn, selectedClip.speed === spd && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: selectedClip.speed === spd ? colors.onAccent : colors.textSecondary }}>
                      {spd}x
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.sectionRow}>
              <Text variant="label">Transition</Text>
              <View style={styles.inlineBtns}>
                {CUT_TRANSITIONS.map((tr) => (
                  <Pressable
                    key={tr.key}
                    onPress={() => updateSelectedClip({ transition: tr.key })}
                    style={[styles.pillBtn, selectedClip.transition === tr.key && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: selectedClip.transition === tr.key ? colors.onAccent : colors.textSecondary }}>
                      {tr.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={{ gap: 6 }}>
              <Text variant="label">LUT Grade</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {CUT_LUTS.map((lut) => (
                  <Pressable
                    key={lut.key}
                    onPress={() => updateSelectedClip({ filter: lut.key })}
                    style={[styles.pillBtn, selectedClip.filter === lut.key && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: selectedClip.filter === lut.key ? colors.onAccent : colors.textSecondary }}>
                      {lut.label}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {toolTab === 'audio' ? (
          <View style={{ gap: space.x3 }}>
            <Button label={sound ? 'Change Song / OST' : 'Browse Full Music Library'} icon="musical-notes" onPress={() => setMusicOpen(true)} />
            <View style={styles.sectionRow}>
              <Text variant="label">Music Volume ({Math.round(musicVolume * 100)}%)</Text>
              <View style={styles.inlineBtns}>
                {[0, 0.4, 0.85, 1].map((v) => (
                  <Pressable
                    key={v}
                    onPress={() => setMusicVolume(v)}
                    style={[styles.pillBtn, Math.abs(musicVolume - v) < 0.05 && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: Math.abs(musicVolume - v) < 0.05 ? colors.onAccent : colors.textSecondary }}>
                      {Math.round(v * 100)}%
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            <View style={styles.sectionRow}>
              <Text variant="label">Clip Audio ({Math.round(originalVolume * 100)}%)</Text>
              <View style={styles.inlineBtns}>
                {[0, 0.4, 0.8, 1].map((v) => (
                  <Pressable
                    key={v}
                    onPress={() => setOriginalVolume(v)}
                    style={[styles.pillBtn, Math.abs(originalVolume - v) < 0.05 && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: Math.abs(originalVolume - v) < 0.05 ? colors.onAccent : colors.textSecondary }}>
                      {Math.round(v * 100)}%
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {toolTab === 'subtitles' ? (
          <View style={{ gap: space.x3 }}>
            <TextInput
              value={subText}
              onChangeText={setSubText}
              placeholder="Add yellow K-Drama subtitle at playhead…"
              placeholderTextColor={colors.textTertiary}
              style={styles.input}
            />
            <TextInput
              value={subKo}
              onChangeText={setSubKo}
              placeholder="Optional Hangul / bilingual second line…"
              placeholderTextColor={colors.textTertiary}
              style={styles.input}
            />
            <View style={styles.sectionRow}>
              <View style={styles.inlineBtns}>
                {(
                  [
                    { key: 'kdrama_yellow', label: 'Yellow Sub' },
                    { key: 'bold_white', label: 'Bold White' },
                    { key: 'editorial', label: 'Serif' },
                  ] as const
                ).map((s) => (
                  <Pressable
                    key={s.key}
                    onPress={() => setSubStyle(s.key)}
                    style={[styles.pillBtn, subStyle === s.key && styles.pillBtnActive]}
                  >
                    <Text variant="caption" style={{ color: subStyle === s.key ? colors.onAccent : colors.textSecondary }}>
                      {s.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <Button label={`Add @ ${playheadSec.toFixed(1)}s`} size="sm" onPress={addSubtitle} disabled={!subText.trim()} />
            </View>

            {subtitles.map((s) => (
              <View key={s.id} style={styles.subItem}>
                <View style={{ flex: 1 }}>
                  <Text variant="caption" tone="accent" numeric>{s.startSec.toFixed(1)}s – {s.endSec.toFixed(1)}s</Text>
                  <Text variant="label" numberOfLines={1}>{s.text}</Text>
                </View>
                <Pressable onPress={() => setSubtitles((prev) => prev.filter((item) => item.id !== s.id))} hitSlop={8}>
                  <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                </Pressable>
              </View>
            ))}
          </View>
        ) : null}

        {toolTab === 'export' ? (
          <View style={{ gap: space.x3 }}>
            <Text variant="bodySmall" tone="secondary">
              Export your multi-clip edit ({totalSec.toFixed(1)}s, {clips.length} clips, {subtitles.length} subtitles) directly into Hallyu or save to your device.
            </Text>
            <Button
              label={exporting ? `Rendering ${exportPct}%…` : 'Publish as Hallyu Short'}
              icon="flash-outline"
              loading={exporting}
              onPress={() => void runExport('short')}
            />
            <Button
              label="Attach to Feed Post"
              icon="create-outline"
              variant="secondary"
              disabled={exporting}
              onPress={() => void runExport('post')}
            />
            <Button
              label="Download Video File"
              icon="download-outline"
              variant="ghost"
              disabled={exporting}
              onPress={() => void runExport('download')}
            />
          </View>
        ) : null}
      </ScrollView>

      <OstPickerSheet
        visible={musicOpen}
        initialQuery={musicInitialQuery ?? dramaTitle}
        selectedId={sound?.id}
        onClose={() => setMusicOpen(false)}
        onSelect={(track) => setSound(track)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, gap: space.x2, paddingHorizontal: space.margin },
  studioBar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  barChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 34, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  nariChip: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 34, borderRadius: radius.sm, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: colors.accent },
  publishCta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radius.sm, backgroundColor: colors.accent },
  stageWrap: { alignItems: 'center', justifyContent: 'center', paddingVertical: 4 },
  stageBox: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#050507', borderWidth: 1, borderColor: colors.borderSubtle, position: 'relative' },
  stagePortrait: { width: 170, height: 300 },
  stageWide: { width: 320, height: 180 },
  cardCenter: { alignItems: 'center', justifyContent: 'center' },
  subtitleOverlay: { position: 'absolute', left: 10, right: 10, bottom: 20, alignItems: 'center', gap: 2 },
  subtitleText: { fontSize: 15, fontFamily: fonts.extrabold, textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 3 },
  subtitleKo: { fontSize: 11, color: '#F5F5F7', fontFamily: fonts.semibold, textShadowColor: 'rgba(0,0,0,0.9)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 },
  transportRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  playCircle: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  scrubRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  scrubTick: { flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surface2 },
  scrubTickActive: { backgroundColor: colors.accent },
  timelineStrip: { gap: 8, paddingVertical: 4 },
  clipTile: { width: 72, height: 62, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1.5, borderColor: colors.borderSubtle, backgroundColor: colors.surface2 },
  clipTileActive: { borderColor: colors.accent },
  clipBadge: { position: 'absolute', bottom: 3, left: 3, right: 3, backgroundColor: 'rgba(0,0,0,0.72)', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, alignItems: 'center' },
  addTile: { width: 62, height: 62, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', gap: 2 },
  soundLane: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 38, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  toolTabs: { flexDirection: 'row', gap: 6, backgroundColor: colors.surface1, padding: 4, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderSubtle },
  toolTabBtn: { flex: 1, height: 34, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  toolTabBtnActive: { backgroundColor: colors.surface3 },
  inspector: { flex: 1, minHeight: 170 },
  actionGrid: { flexDirection: 'row', gap: 8 },
  miniAction: { flex: 1, height: 42, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  inlineBtns: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pillBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  pillBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  input: { height: 42, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: 12, color: colors.textPrimary, fontSize: 14 },
  subItem: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
});
