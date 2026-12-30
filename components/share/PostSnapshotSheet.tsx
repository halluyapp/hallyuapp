import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library/legacy';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { CrossPlatformVideo, VideoResizeMode } from '../media/CrossPlatformVideo';
import { colors, fonts, radius, space } from '../../constants/theme';
import { normalizeMediaUrl } from '../../lib/api/client';
import { recordPostShare } from '../../lib/api/features';
import { refreshSignedUrl } from '../../lib/api/media';
import { extractOstFromBody, formatTrackDuration } from '../../lib/api/ost';
import { compact } from '../../lib/format';
import { haptic } from '../../lib/hooks';
import { saveImage, saveVideo } from '../../lib/media';
import type { Drama, Post, User } from '../../lib/model';
import {
  buildExportFilename,
  exportBrandedAudioPostVideoWeb,
  exportBrandedImagePostWeb,
  exportBrandedPostVideoWeb,
  resolvePostVideoUri,
} from '../../lib/videoCardExport';
import { VerificationSeal } from '../recognition/VerificationSeal';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Poster } from '../ui/Poster';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

export interface PostSnapshotSheetProps {
  visible: boolean;
  onClose: () => void;
  post: Post;
  author?: User;
  drama?: Drama;
}

type CardThemeKey = 'obsidian' | 'crimson' | 'editorial';
type ExportMode = 'video' | 'image';

interface CardTheme {
  key: CardThemeKey;
  label: string;
  gradient: readonly [string, string, string];
  canvasBg: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  surface: string;
  border: string;
}

const CARD_THEMES: CardTheme[] = [
  {
    key: 'obsidian',
    label: 'Obsidian',
    gradient: ['#16151C', '#0C0C10', '#060608'],
    canvasBg: '#060608',
    textPrimary: '#F5F5F7',
    textSecondary: '#B5B5C0',
    textTertiary: '#7A7A85',
    surface: 'rgba(255,255,255,0.05)',
    border: 'rgba(255,255,255,0.11)',
  },
  {
    key: 'crimson',
    label: 'Cinema',
    gradient: ['#2B0E1A', '#130A11', '#070609'],
    canvasBg: '#070609',
    textPrimary: '#FAF8FA',
    textSecondary: '#C8B8C0',
    textTertiary: '#917C87',
    surface: 'rgba(255,255,255,0.06)',
    border: 'rgba(225,29,72,0.28)',
  },
  {
    key: 'editorial',
    label: 'Paper',
    gradient: ['#F9F8F6', '#F4F2EE', '#EFECE6'],
    canvasBg: '#EFECE6',
    textPrimary: '#121216',
    textSecondary: '#474752',
    textTertiary: '#767683',
    surface: 'rgba(18,18,22,0.05)',
    border: 'rgba(18,18,22,0.12)',
  },
];

export function formatSnapshotDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function validUri(v: unknown): v is string {
  return typeof v === 'string' && /^(https?:|file:|data:|blob:)/.test(v);
}

/**
 * X-style "Save post as image / video": renders the post as a sleek branded Hallyu card with
 * Obsidian/Cinema/Paper themes, full un-truncated post copy, OST & drama metadata, and one-tap
 * export — downloading as a real branded video (.mp4/.webm) when the post has a video, or as a
 * high-resolution PNG image for text/photo posts.
 */
export function PostSnapshotSheet({ visible, onClose, post, author, drama }: PostSnapshotSheetProps) {
  const toast = useToast();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [themeKey, setThemeKey] = useState<CardThemeKey>('obsidian');
  const [previewMuted, setPreviewMuted] = useState(true);
  const [includeBrandedCard, setIncludeBrandedCard] = useState(true);

  const { textWithoutOst: cleanSnapshotBody, ost: snapshotOst } = useMemo(
    () => extractOstFromBody(post.body),
    [post.body],
  );
  const initialVideoUri = useMemo(() => {
    const raw = resolvePostVideoUri(post);
    return raw ? (normalizeMediaUrl(raw) ?? raw) : null;
  }, [post]);
  const [activeVideoUri, setActiveVideoUri] = useState<string | null>(initialVideoUri);
  const resolvedVideoUri = activeVideoUri ?? initialVideoUri;
  const hasVideo = Boolean(resolvedVideoUri || post.video?.storagePath);
  const hasOstAudio = Boolean(snapshotOst?.previewUrl);
  const canExportVideo = hasVideo || hasOstAudio;
  const [mode, setMode] = useState<ExportMode>(canExportVideo ? 'video' : 'image');

  useEffect(() => {
    setActiveVideoUri(initialVideoUri);
  }, [initialVideoUri]);

  useEffect(() => {
    if (visible) {
      setMode(canExportVideo ? 'video' : 'image');
      setExportPct(0);
      setPreviewMuted(true);
      const storageTarget = post.video?.storagePath;
      if (storageTarget && (!initialVideoUri || !validUri(initialVideoUri))) {
        let cancelled = false;
        void refreshSignedUrl(storageTarget, true).then((fresh) => {
          if (!cancelled && fresh) setActiveVideoUri(fresh);
        });
        return () => {
          cancelled = true;
        };
      }
    } else if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
  }, [visible, canExportVideo, post.video?.storagePath, initialVideoUri]);

  const theme = CARD_THEMES.find((t) => t.key === themeKey) ?? CARD_THEMES[0];

  const photos = useMemo(
    () => (post.images ?? []).filter(validUri).slice(0, 4),
    [post.images],
  );
  const videoPoster = validUri(post.video?.poster) ? post.video!.poster : null;
  const heading = post.title || post.verdict;
  const reactionTotal = useMemo(
    () => Object.values(post.reactions ?? {}).reduce((sum, n) => sum + (n || 0), 0),
    [post.reactions],
  );

  const statsLabel = useMemo(
    () =>
      [
        reactionTotal > 0
          ? `${compact(reactionTotal)} ${reactionTotal === 1 ? 'reaction' : 'reactions'}`
          : null,
        post.commentCount > 0
          ? `${compact(post.commentCount)} ${post.commentCount === 1 ? 'reply' : 'replies'}`
          : null,
      ]
        .filter(Boolean)
        .join(' · '),
    [reactionTotal, post.commentCount],
  );

  const cancelExport = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setExportPct(0);
  };

  const saveVideoCard = async () => {
    if ((!resolvedVideoUri && !post.video?.storagePath && !hasOstAudio) || busy) return;
    setBusy(true);
    setExportPct(2);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const stem = buildExportFilename(author?.handle, post.id, 'mp4').replace(/\.mp4$/, '');

      // OST / Song post without a post video -> export animated branded audio video card
      if (!hasVideo && hasOstAudio && snapshotOst) {
        if (Platform.OS !== 'web') {
          throw new Error('Branded OST video rendering is available on Web. Switch to Still image on mobile.');
        }
        const totalVotes = post.poll?.totalVotes || 0;
        const isFullTrack = Boolean(snapshotOst.fullLength || snapshotOst.isFullLength || (snapshotOst.durationSec && snapshotOst.durationSec > 35));
        const res = await exportBrandedAudioPostVideoWeb({
          ost: snapshotOst,
          maxDurationSec: isFullTrack ? Math.min(300, Math.max(30, snapshotOst.durationSec ?? 300)) : 30,
          loopAudio: true,
          authorName: author?.displayName ?? 'Hallyu member',
          authorHandle: author?.handle ?? 'member',
          authorAvatarUrl: author?.avatarUrl ?? null,
          verified: Boolean(author?.verified || author?.verificationTier),
          rating: post.rating ?? null,
          heading: heading ?? null,
          body: cleanSnapshotBody || null,
          photos,
          poll: post.poll
            ? {
                question: post.poll.question,
                totalVotes,
                options: post.poll.options.slice(0, 4).map((opt, idx) => {
                  const v = post.poll?.counts?.[idx] ?? 0;
                  return { label: opt, pct: totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0 };
                }),
              }
            : null,
          dramaLabel: drama ? `${drama.title} (${drama.year})` : null,
          dateLabel: formatSnapshotDate(post.createdAt),
          statsLabel: statsLabel || null,
          filenameStem: stem,
          theme: {
            ...theme,
            accent: colors.accent,
            warm: colors.warm,
          },
          onProgress: (pct) => setExportPct(pct),
          signal: controller.signal,
        });
        toast.show({
          message: `OST video card downloaded (.${res.ext})`,
          icon: 'videocam-outline',
          tone: 'success',
        });
        haptic.success();
        void recordPostShare(post.id, 'save_video').catch(() => {});
        onClose();
        return;
      }

      let playableUri = resolvedVideoUri;
      if ((!playableUri || !validUri(playableUri)) && post.video?.storagePath) {
        const fresh = await refreshSignedUrl(post.video.storagePath, true);
        if (fresh) {
          playableUri = fresh;
          setActiveVideoUri(fresh);
        }
      }
      if (!playableUri || !validUri(playableUri)) {
        throw new Error('Sign in to download this member video.');
      }
      if (Platform.OS === 'web') {
        const res = await exportBrandedPostVideoWeb({
          videoUri: playableUri,
          posterUri: videoPoster,
          authorName: author?.displayName ?? 'Hallyu member',
          authorHandle: author?.handle ?? 'member',
          authorAvatarUrl: author?.avatarUrl ?? null,
          verified: Boolean(author?.verified || author?.verificationTier),
          rating: post.rating ?? null,
          heading: heading ?? null,
          body: cleanSnapshotBody || null,
          ostLabel: snapshotOst ? `${snapshotOst.title} · ${snapshotOst.artist}` : null,
          dramaLabel: drama ? `${drama.title} (${drama.year})` : null,
          dateLabel: formatSnapshotDate(post.createdAt),
          statsLabel: statsLabel || null,
          filenameStem: stem,
          theme: {
            ...theme,
            accent: colors.accent,
            warm: colors.warm,
          },
          onProgress: (pct) => setExportPct(pct),
          signal: controller.signal,
        });
        toast.show({
          message:
            res.mode === 'branded_video'
              ? `Branded post video downloaded (.${res.ext})`
              : 'Video downloaded to your device',
          icon: 'videocam-outline',
          tone: 'success',
        });
      } else {
        const res = await saveVideo({
          key: post.video?.key ?? playableUri,
          url: playableUri,
          postId: post.id,
          onProgress: (p) => setExportPct(p.percent),
        });
        let cardSaved = false;
        if (includeBrandedCard && cardRef.current) {
          try {
            const cardUri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
            await MediaLibrary.saveToLibraryAsync(cardUri);
            cardSaved = true;
          } catch {
            // Video succeeded; ignore optional companion card capture error
          }
        }
        toast.show({
          message: cardSaved
            ? 'Saved video + matching Hallyu card to your photos'
            : res.already
              ? 'Video is already saved to your device'
              : 'Saved video to your device',
          icon: 'videocam-outline',
          tone: 'success',
        });
      }
      haptic.success();
      void recordPostShare(post.id, 'save_video').catch(() => {});
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message === 'ABORTED') {
        toast.show({ message: 'Video export cancelled' });
      } else {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not save the video',
          tone: 'danger',
        });
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setExportPct(0);
    }
  };

  const saveImageCard = async () => {
    if (busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        const stem = buildExportFilename(author?.handle, post.id, 'png').replace(/\.png$/, '');
        const totalVotes = post.poll?.totalVotes || 0;
        try {
          await exportBrandedImagePostWeb({
            authorName: author?.displayName ?? 'Hallyu member',
            authorHandle: author?.handle ?? 'member',
            authorAvatarUrl: author?.avatarUrl ?? null,
            verified: Boolean(author?.verified || author?.verificationTier),
            rating: post.rating ?? null,
            heading: heading ?? null,
            body: cleanSnapshotBody || null,
            photos,
            posterUri: videoPoster,
            ost: snapshotOst ?? null,
            poll: post.poll
              ? {
                  question: post.poll.question,
                  totalVotes,
                  options: post.poll.options.slice(0, 4).map((opt, idx) => {
                    const v = post.poll?.counts?.[idx] ?? 0;
                    return { label: opt, pct: totalVotes > 0 ? Math.round((v / totalVotes) * 100) : 0 };
                  }),
                }
              : null,
            dramaLabel: drama ? `${drama.title} (${drama.year})` : null,
            dateLabel: formatSnapshotDate(post.createdAt),
            statsLabel: statsLabel || null,
            filenameStem: stem,
            theme: { ...theme, accent: colors.accent, warm: colors.warm },
          });
        } catch {
          if (!cardRef.current) throw new Error('Snapshot view unavailable');
          // eslint-disable-next-line @typescript-eslint/no-var-requires
          const h2c = require('html2canvas');
          const html2canvas = (h2c.default ?? h2c) as typeof import('html2canvas').default;
          const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
          let canvas: HTMLCanvasElement;
          try {
            canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
              useCORS: true,
              allowTaint: false,
              backgroundColor: theme.canvasBg,
              scale,
              logging: false,
            });
          } catch {
            canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
              useCORS: true,
              backgroundColor: theme.canvasBg,
              scale,
              logging: false,
              ignoreElements: (el) => el.tagName === 'IMG' || el.tagName === 'VIDEO',
            });
          }
          const dataUri = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = dataUri;
          a.download = buildExportFilename(author?.handle, post.id, 'png');
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        toast.show({ message: 'Post snapshot downloaded', icon: 'download-outline', tone: 'success' });
      } else {
        if (!cardRef.current) throw new Error('Snapshot view unavailable');
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (!perm.granted) throw new Error('Allow photo access to save images.');
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
        await MediaLibrary.saveToLibraryAsync(uri);
        toast.show({ message: 'Saved snapshot to your photos', icon: 'images-outline', tone: 'success' });
      }
      haptic.success();
      void recordPostShare(post.id, 'save_image').catch(() => {});
      onClose();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not save the image', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  /** X-style instant save of the raw original photo or video file with zero re-encoding delay. */
  const fastSaveOriginal = async () => {
    if (busy) return;
    setBusy(true);
    setExportPct(10);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (hasVideo) {
        let playableUri = resolvedVideoUri;
        if ((!playableUri || !validUri(playableUri)) && post.video?.storagePath) {
          const fresh = await refreshSignedUrl(post.video.storagePath, true);
          if (fresh) {
            playableUri = fresh;
            setActiveVideoUri(fresh);
          }
        }
        if (!playableUri || !validUri(playableUri)) {
          throw new Error('Sign in to download this member video.');
        }
        const res = await saveVideo({
          key: post.video?.key ?? `${post.id}-raw`,
          url: playableUri,
          postId: post.id,
          onProgress: (p) => setExportPct(p.percent),
          signal: controller.signal,
        });
        toast.show({
          message: res.already ? 'Video already saved' : 'Original video saved fast',
          icon: 'flash',
          tone: 'success',
        });
        void recordPostShare(post.id, 'save_video').catch(() => {});
      } else if (photos.length > 0) {
        for (let i = 0; i < photos.length; i++) {
          const stem = buildExportFilename(author?.handle, `${post.id}-${i + 1}`, 'png').replace(/\.png$/, '');
          await saveImage(photos[i]!, stem);
        }
        toast.show({
          message: photos.length > 1 ? `Saved ${photos.length} original photos` : 'Original photo saved fast',
          icon: 'images-outline',
          tone: 'success',
        });
        void recordPostShare(post.id, 'save_image').catch(() => {});
      }
      haptic.success();
      onClose();
    } catch (err) {
      if (err instanceof Error && err.message !== 'ABORTED' && err.message !== 'Cancelled') {
        toast.show({ message: err.message || 'Could not save file', tone: 'danger' });
      }
    } finally {
      abortRef.current = null;
      setBusy(false);
      setExportPct(0);
    }
  };

  const isVideoMode = canExportVideo && mode === 'video';
  const sheetTitle = isVideoMode ? 'Save post as video' : 'Save post as image';
  const sheetSubtitle = isVideoMode
    ? hasVideo
      ? 'Same Hallyu card format · exports as playable video'
      : 'Branded Hallyu music card · exports as playable video with soundtrack audio'
    : 'Ready to share anywhere';

  const primaryButtonLabel = isVideoMode
    ? busy
      ? exportPct > 0
        ? `Rendering video… ${exportPct}%`
        : 'Preparing video…'
      : Platform.OS === 'web'
        ? hasVideo
          ? 'Download branded video'
          : 'Download OST video'
        : includeBrandedCard
          ? 'Save video + branded card'
          : 'Save video to device'
    : busy
      ? 'Rendering image…'
      : Platform.OS === 'web'
        ? 'Download PNG image'
        : 'Save to photo library';

  const canFastSaveOriginal = Boolean(hasVideo || photos.length > 0);
  const stickyFooter = (
    <View style={styles.footerWrap}>
      {busy && isVideoMode ? (
        <View style={styles.progressWrap}>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.max(4, exportPct)}%` }]} />
          </View>
          <View style={styles.progressRow}>
            <Text variant="caption" tone="secondary">
              Encoding video with audio & card branding…
            </Text>
            <Pressable onPress={cancelExport} hitSlop={8}>
              <Text variant="caption" style={{ color: colors.accent, fontFamily: fonts.semibold }}>
                Cancel
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <Button
        label={primaryButtonLabel}
        icon={isVideoMode ? 'videocam-outline' : 'download-outline'}
        loading={busy}
        block
        onPress={() => void (isVideoMode ? saveVideoCard() : saveImageCard())}
      />
      {canFastSaveOriginal && !busy ? (
        <Button
          label={hasVideo ? 'Fast Save Original Video' : photos.length > 1 ? `Fast Save ${photos.length} Photos` : 'Fast Save Original Photo'}
          icon="flash-outline"
          variant="secondary"
          size="sm"
          block
          onPress={() => void fastSaveOriginal()}
        />
      ) : null}
    </View>
  );

  return (
    <Sheet
      visible={visible}
      onClose={busy ? cancelExport : onClose}
      title={sheetTitle}
      subtitle={sheetSubtitle}
      footer={stickyFooter}
    >
      <View style={styles.scrollContent}>
        <View style={styles.container}>
          {/* Format switcher when post contains video or OST/song */}
          {canExportVideo ? (
            <View style={styles.themeRow} accessibilityRole="tablist">
              <Pressable
                onPress={() => {
                  if (busy) return;
                  haptic.select();
                  setMode('video');
                }}
                accessibilityRole="tab"
                accessibilityLabel="Export as video card"
                accessibilityState={{ selected: mode === 'video' }}
                style={[styles.themeBtn, mode === 'video' ? styles.themeBtnActive : null]}
              >
                <Ionicons
                  name="videocam"
                  size={15}
                  color={mode === 'video' ? colors.accent : colors.textSecondary}
                />
                <Text variant="label" tone={mode === 'video' ? 'primary' : 'secondary'}>
                  Video card
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  if (busy) return;
                  haptic.select();
                  setMode('image');
                }}
                accessibilityRole="tab"
                accessibilityLabel="Export as image card"
                accessibilityState={{ selected: mode === 'image' }}
                style={[styles.themeBtn, mode === 'image' ? styles.themeBtnActive : null]}
              >
                <Ionicons
                  name="image-outline"
                  size={15}
                  color={mode === 'image' ? colors.textPrimary : colors.textSecondary}
                />
                <Text variant="label" tone={mode === 'image' ? 'primary' : 'secondary'}>
                  Still image
                </Text>
              </Pressable>
            </View>
          ) : null}

          {hasVideo && mode === 'video' && Platform.OS !== 'web' ? (
            <Pressable
              onPress={() => {
                haptic.select();
                setIncludeBrandedCard((v) => !v);
              }}
              accessibilityRole="switch"
              accessibilityState={{ checked: includeBrandedCard }}
              style={styles.companionToggle}
            >
              <Ionicons
                name={includeBrandedCard ? 'checkbox' : 'square-outline'}
                size={18}
                color={includeBrandedCard ? colors.accent : colors.textSecondary}
              />
              <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                Also save high-res branded post card snapshot alongside video
              </Text>
            </Pressable>
          ) : null}

          {/* Theme selector */}
          <View style={styles.themeRow} accessibilityRole="tablist">
            {CARD_THEMES.map((item) => {
              const active = item.key === themeKey;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => {
                    if (busy) return;
                    haptic.select();
                    setThemeKey(item.key);
                  }}
                  accessibilityRole="tab"
                  accessibilityLabel={`${item.label} theme`}
                  accessibilityState={{ selected: active }}
                  style={[styles.themeBtn, active ? styles.themeBtnActive : null]}
                >
                  <View style={[styles.themeSwatch, { backgroundColor: item.gradient[0], borderColor: item.border }]} />
                  <Text variant="label" tone={active ? 'primary' : 'secondary'}>
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Exportable card */}
          <View ref={cardRef} collapsable={false} style={[styles.canvas, { backgroundColor: theme.canvasBg, borderColor: theme.border }]}>
            <LinearGradient colors={theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
              <View style={styles.authorRow}>
                <Avatar uri={author?.avatarUrl} name={author?.displayName ?? 'Member'} size="md" />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text variant="label" numberOfLines={1} style={{ fontFamily: fonts.bold, color: theme.textPrimary, fontSize: 15 }}>
                      {author?.displayName ?? 'Hallyu member'}
                    </Text>
                    <VerificationSeal tier={author?.verificationTier} verified={author?.verified} size={14} />
                  </View>
                  <Text variant="caption" numberOfLines={1} style={{ color: theme.textTertiary }}>
                    @{author?.handle ?? 'member'}
                  </Text>
                </View>
                {post.rating ? (
                  <View style={styles.rating}>
                    <Ionicons name="star" size={13} color={colors.warm} />
                    <Text variant="label" style={{ color: colors.warm }} numeric>
                      {post.rating.toFixed(1)}/10
                    </Text>
                  </View>
                ) : null}
              </View>

              {heading ? (
                <Text variant="title" style={{ fontFamily: fonts.bold, color: theme.textPrimary, fontSize: 19, lineHeight: 25 }}>
                  {heading}
                </Text>
              ) : null}

              {cleanSnapshotBody ? (
                <Text
                  variant="body"
                  style={[
                    styles.body,
                    cleanSnapshotBody.length > 700 ? styles.bodyLong : null,
                    { color: theme.textPrimary, fontFamily: fonts.medium },
                  ]}
                >
                  {cleanSnapshotBody}
                </Text>
              ) : null}

              {snapshotOst ? (
                <View style={[styles.dramaRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <View style={styles.ostArtworkDisc}>
                    {snapshotOst.artworkUrl ? (
                      <ExpoImage source={{ uri: snapshotOst.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : (
                      <Ionicons name="musical-notes" size={16} color={colors.accent} />
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1} style={{ color: theme.textPrimary }}>
                      {snapshotOst.title}
                    </Text>
                    <Text variant="caption" numberOfLines={1} style={{ color: theme.textTertiary }}>
                      {snapshotOst.artist}
                      {snapshotOst.durationSec ? ` · ${formatTrackDuration(snapshotOst.durationSec)}` : ' · OST'}
                    </Text>
                  </View>
                  {isVideoMode && !hasVideo ? (
                    <View style={styles.ostVideoPill}>
                      <Ionicons name="videocam" size={11} color="#fff" />
                      <Text variant="caption" style={{ color: '#fff', fontSize: 10, fontFamily: fonts.bold }}>
                        VIDEO
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {hasVideo && isVideoMode && resolvedVideoUri ? (
                <View style={styles.videoWrap}>
                  <CrossPlatformVideo
                    source={{ uri: resolvedVideoUri }}
                    posterSource={videoPoster ? { uri: videoPoster } : undefined}
                    usePoster={Boolean(videoPoster)}
                    style={styles.videoPreview}
                    resizeMode={VideoResizeMode.COVER}
                    shouldPlay={visible && !busy}
                    isLooping
                    isMuted={previewMuted}
                  />
                  <Pressable
                    onPress={() => {
                      haptic.light();
                      setPreviewMuted((m) => !m);
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={previewMuted ? 'Unmute preview' : 'Mute preview'}
                    style={styles.videoMuteBadge}
                  >
                    <Ionicons
                      name={previewMuted ? 'volume-mute' : 'volume-high'}
                      size={15}
                      color="#fff"
                    />
                  </Pressable>
                  <View style={styles.videoFormatTag}>
                    <Ionicons name="videocam" size={11} color="#fff" />
                    <Text variant="caption" style={{ color: '#fff', fontSize: 11, fontFamily: fonts.semibold }}>
                      VIDEO
                    </Text>
                  </View>
                </View>
              ) : photos.length === 1 ? (
                <ExpoImage source={{ uri: photos[0] }} style={styles.imageSingle} contentFit="cover" />
              ) : photos.length > 1 ? (
                <View style={styles.imageGrid}>
                  {photos.map((uri, idx) => (
                    <ExpoImage key={`${uri}-${idx}`} source={{ uri }} style={styles.imageTile} contentFit="cover" />
                  ))}
                </View>
              ) : videoPoster ? (
                <View style={styles.videoWrap}>
                  <ExpoImage source={{ uri: videoPoster }} style={styles.imageSingle} contentFit="cover" />
                  <View style={styles.videoPlayBadge}>
                    <Ionicons name="play" size={18} color="#fff" />
                  </View>
                </View>
              ) : null}

              {post.poll ? (
                <View style={[styles.pollBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Text variant="label" style={{ color: theme.textPrimary, marginBottom: 4 }}>
                    {post.poll.question}
                  </Text>
                  {post.poll.options.slice(0, 4).map((opt, i) => {
                    const total = post.poll?.totalVotes || 0;
                    const votes = post.poll?.counts?.[i] ?? 0;
                    const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                    return (
                      <View key={`${opt}-${i}`} style={styles.pollRow}>
                        <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: theme.textSecondary }}>
                          {opt}
                        </Text>
                        {total > 0 ? (
                          <Text variant="caption" style={{ color: theme.textTertiary }} numeric>
                            {pct}%
                          </Text>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {drama ? (
                <View style={[styles.dramaRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                  <Poster drama={drama} width={44} rounded={radius.xs} />
                  <View style={{ flex: 1 }}>
                    <Text variant="label" numberOfLines={1} style={{ color: theme.textPrimary }}>
                      {drama.title}
                    </Text>
                    <Text variant="caption" style={{ color: theme.textTertiary }}>
                      {drama.year}
                      {drama.rating ? ` · ★ ${drama.rating.toFixed(1)}` : ''}
                    </Text>
                  </View>
                </View>
              ) : null}

              <View style={[styles.footer, { borderTopColor: theme.border }]}>
                <View style={{ gap: 2 }}>
                  <Text variant="caption" style={{ color: theme.textTertiary }}>
                    {formatSnapshotDate(post.createdAt)}
                  </Text>
                  {statsLabel ? (
                    <Text variant="caption" style={{ color: theme.textSecondary }} numeric>
                      {statsLabel}
                    </Text>
                  ) : null}
                </View>
                <View style={styles.brand}>
                  <Text variant="overline" style={{ color: theme.textPrimary, letterSpacing: 1.6, fontFamily: fonts.extrabold }}>
                    HALLYU
                  </Text>
                  <View style={styles.brandDot} />
                </View>
              </View>
            </LinearGradient>
          </View>
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: space.x2,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 500,
    gap: space.x4,
  },
  footerWrap: {
    width: '100%',
    maxWidth: 500,
    alignSelf: 'center',
    gap: space.x3,
  },
  themeRow: {
    flexDirection: 'row',
    gap: space.x2,
    backgroundColor: colors.surface1,
    padding: 4,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  themeBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.sm,
    paddingHorizontal: space.x2,
  },
  themeBtnActive: {
    backgroundColor: colors.surface3,
  },
  themeSwatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  companionToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  canvas: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
  },
  card: { padding: space.x5, gap: space.x3 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  body: { fontSize: 16, lineHeight: 24 },
  bodyLong: { fontSize: 14.5, lineHeight: 22 },
  imageSingle: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  imageTile: { width: '48.5%', aspectRatio: 4 / 3, borderRadius: radius.sm },
  videoWrap: { position: 'relative', borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#000' },
  videoPreview: { width: '100%', aspectRatio: 16 / 10, borderRadius: radius.md },
  videoPlayBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoMuteBadge: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(0,0,0,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoFormatTag: {
    position: 'absolute',
    left: 10,
    top: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: 'rgba(0,0,0,0.7)',
  },
  pollBox: {
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  pollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  dramaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.x1,
    paddingTop: space.x3,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  brandDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  progressWrap: { gap: 6 },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.surface2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: colors.accent,
    borderRadius: 3,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  ostArtworkDisc: {
    width: 38,
    height: 38,
    borderRadius: 19,
    overflow: 'hidden',
    backgroundColor: 'rgba(225,29,72,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ostVideoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: colors.accent,
  },
});
