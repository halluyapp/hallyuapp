import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRootNavigationState, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { DramaPickerSheet, SpoilerSheet } from '../../components/create/pickers';
import { ExportProgress, type ExportPhase } from '../../components/studio/ExportProgress';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/Toast';
import { VideoAccessSheet } from '../../components/video/VideoAccessSheet';
import { colors, radius, space } from '../../constants/theme';
import { track } from '../../lib/analytics';
import { fetchVideoAccessStatus, type VideoAccessStatus } from '../../lib/api/features';
import { fetchPosts } from '../../lib/api/feed';
import { attachAsset, discardAssets, uploadAsset, uploadPoster, verifyPostMedia } from '../../lib/api/media';
import { cleanupUnpublishedPost, insertPost } from '../../lib/api/social';
import { useAuth } from '../../lib/auth';
import { extractHashtags, extractMentions, uid } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import { ensureMediaPermission, makePoster } from '../../lib/media';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import type { Drama, SpoilerLevel } from '../../lib/model';
import { runAtomicPostPublishPipeline } from '../../lib/publishPipeline';
import { useSeasonal } from '../../lib/seasonal';
import { SPOILER_LABEL } from '../../lib/spoiler';
import { newPost } from '../../lib/store';
import { clearAutosaveSnapshot, deleteStudioDraft, saveStudioDraft } from '../../lib/studio/drafts';
import { saveUserTemplate } from '../../lib/studio/userTemplates';
import { ExportError, type ExportResult } from '../../lib/studio/export/engine';
import { RenderSurface } from '../../components/studio/stage/RenderSurface';
import { nativeEngine } from '../../lib/studio/export/nativeEngine';
import { checkWebStorageEstimate, validateExportedVideo, type ExportValidationResult } from '../../lib/studio/export/validateExport';
import { waitForExporter } from '../../lib/studio/renderHost/bridge';
import { webEngine } from '../../lib/studio/export/webEngine';
import { buildTimeline, estimateExportBytes } from '../../lib/studio/project';
import { auditProjectFeatures } from '../../lib/studio/registry';
import { updateStudioProject, useStudioProject } from '../../lib/studio/session';
import { clipThumb } from '../../lib/studio/thumbs';
import { adoptLocal, worldOf } from '../../lib/sync';

const FORMAT_LABEL: Record<string, string> = {
  kdrama: 'K-Drama',
  cdrama: 'C-Drama',
  anime: 'Anime',
  'hollywood-series': 'Hollywood',
  'hollywood-movie': 'Hollywood',
};

const fmtBytes = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${(b / (1024 * 1024)).toFixed(1)} MB`);

const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

export default function StudioPublish() {
  useSeasonal();
  const router = useRouter();
  const toast = useToast();
  const project = useStudioProject();
  const { state, me } = useApp();
  const auth = useAuth();

  const [tplName, setTplName] = useState('');
  const [savingTpl, setSavingTpl] = useState(false);
  const [caption, setCaption] = useState(() => project?.hallyuMeta?.captionDraft ?? '');
  const [spoiler, setSpoiler] = useState<SpoilerLevel>('none');
  const [drama, setDrama] = useState<Drama | null>(null);
  const [dramaSheet, setDramaSheet] = useState(false);
  const [spoilerSheet, setSpoilerSheet] = useState(false);
  const [shareShorts, setShareShorts] = useState(true);
  const [access, setAccess] = useState<VideoAccessStatus | null>(null);
  const [accessSheet, setAccessSheet] = useState(false);
  const [covers, setCovers] = useState<(string | null)[]>([]);
  const [coverIdx, setCoverIdx] = useState(1);
  const [compatOpen, setCompatOpen] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const [lastExport, setLastExport] = useState<{ result: ExportResult; validation: ExportValidationResult } | null>(null);
  const [phase, setPhase] = useState<ExportPhase>('export');
  const [fraction, setFraction] = useState(0);
  const [stageTitle, setStageTitle] = useState('Getting ready…');
  const [bytesSent, setBytesSent] = useState<number | null>(null);
  const [bytesTotal, setBytesTotal] = useState<number | null>(null);
  const [etaSec, setEtaSec] = useState<number | null>(null);
  const [exportNote, setExportNote] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const abortRef = useRef({ aborted: false });

  useEffect(() => {
    fetchVideoAccessStatus()
      .then((s) => setAccess(s))
      .catch(() => undefined);
  }, []);

  const navState = useRootNavigationState();

  useEffect(() => {
    if (navState?.key && !project) router.replace('/studio');
  }, [navState?.key, project, router]);

  const engine = Platform.OS === 'web' ? webEngine : nativeEngine;
  const budget = useMemo(() => (project ? estimateExportBytes(project) : null), [project]);
  const uploadSupport = useMemo(() => {
    if (!project) return { ok: false, notes: [] as string[] };
    const base = engine.supports(project, { allowWebmFallback: false });
    if (base.ok || Platform.OS === 'web') return base;
    return {
      ok: Boolean(budget?.ok ?? true),
      canLocalDownload: true,
      notes: [
        budget && !budget.ok
          ? 'This cut exceeds the 100 MB storage ceiling — trim clips or drop to 720p.'
          : 'Mobile Render Host ready — exports MP4 with effects, transitions & music.',
      ],
    };
  }, [project, engine, budget]);
  const localSupport = useMemo(() => {
    if (!project) return { ok: false, notes: [] as string[] };
    const base = engine.supports(project, { allowWebmFallback: true });
    if (base.ok || Platform.OS === 'web') return base;
    return {
      ok: Boolean(budget?.ok ?? true),
      canLocalDownload: true,
      notes: [
        budget && !budget.ok
          ? 'This cut exceeds the 100 MB storage ceiling — trim clips or drop to 720p.'
          : 'Mobile Render Host ready — exports video with effects, transitions & music.',
      ],
    };
  }, [project, engine, budget]);
  const compatReport = useMemo(
    () => (project ? auditProjectFeatures(project) : { webWarnings: [], nativeWarnings: [], previewOnlyIds: [] }),
    [project],
  );
  const compatWarnings = Platform.OS === 'web' ? compatReport.webWarnings : compatReport.nativeWarnings;

  useEffect(() => {
    if (!budget) return;
    checkWebStorageEstimate(budget.estimatedBytes)
      .then((w) => setStorageWarning(w))
      .catch(() => undefined);
  }, [budget]);

  const timeline = useMemo(() => (project ? buildTimeline(project) : null), [project]);
  useEffect(() => {
    if (!project || !timeline) return;
    let alive = true;
    const total = Math.max(1, timeline.totalMs);
    const positions = [0.03, 0.27, 0.5, 0.73, 0.96].map((f) => f * total);
    Promise.all(
      positions.map((t) => {
        const w =
          timeline.windows.find((x) => t >= x.startMs && t < x.startMs + x.durationMs) ??
          timeline.windows[timeline.windows.length - 1];
        if (!w) return Promise.resolve(null);
        const src = Math.min(w.clip.outMs - 40, w.clip.inMs + (t - w.startMs) * w.clip.speed);
        return clipThumb(w.clip.uri, Math.max(0, src), w.clip.still);
      }),
    ).then((arr) => {
      if (alive) setCovers(arr);
    });
    return () => {
      alive = false;
    };
  }, [project, timeline]);

  if (!project || !budget || !timeline) return null;

  const totalMs = timeline.totalMs;
  const accessAllowed = !access || access.allowed || access.status === 'signed_out';
  const accessLeft =
    access && access.monthlyBudget > 0
      ? Math.max(0, access.monthlyBudget - access.usedThisMonth)
      : null;

  const cancel = () => {
    abortRef.current.aborted = true;
    toast.show({ message: 'Cancelling as soon as the current step finishes', tone: 'default' });
  };

  const saveAsTemplate = async () => {
    if (!project) return;
    setSavingTpl(true);
    try {
      const t = await saveUserTemplate(project, tplName || project.name || 'My template');
      toast.show({ message: `Template “${t.name}” saved — ${t.slots.length} clip slots`, icon: 'albums', tone: 'success' });
      setTplName('');
    } catch (err) {
      toast.show({ message: (err as Error)?.message || 'Could not save the template', tone: 'danger' });
    } finally {
      setSavingTpl(false);
    }
  };

  const saveDraft = async () => {
    try {
      await saveStudioDraft(project, covers[coverIdx] ?? undefined);
      toast.show({ message: 'Draft saved on this device', icon: 'document-text-outline', tone: 'success', actionLabel: 'Hub', onAction: () => router.replace('/studio') });
    } catch {
      toast.show({ message: 'Could not save the draft', tone: 'danger' });
    }
  };

  const triggerDownload = (uri: string, ext: 'mp4' | 'webm') => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const safeName = (project.name || 'hallyu-cut').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase();
    const a = document.createElement('a');
    a.href = uri;
    a.download = `${safeName}.${ext}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  // Share sheet → TikTok, Reels, WhatsApp, anything installed.
  const shareFile = async (uri: string, mime: string) => {
    try {
      if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
        toast.show({ message: 'Sharing isn’t available on this device', tone: 'default' });
        return;
      }
      await Sharing.shareAsync(uri, { mimeType: mime, dialogTitle: 'Share your Hallyu Cut', UTI: 'public.mpeg-4' });
    } catch {
      toast.show({ message: 'Could not open the share sheet', tone: 'danger' });
    }
  };

  const runValidatedExport = async (allowWebmFallback: boolean): Promise<{ result: ExportResult; validation: ExportValidationResult }> => {
    const startedAt = Date.now();
    const signal = abortRef.current;
    setPhase('export');
    setStageTitle('Exporting timeline');
    setFraction(0);
    setBytesSent(null);
    setBytesTotal(budget.estimatedBytes);
    setEtaSec(null);
    setExportNote(null);

    const progressHandler = (f: number) => {
      setFraction(f);
      setBytesSent(Math.round(budget.estimatedBytes * f));
      const elapsed = (Date.now() - startedAt) / 1000;
      if (f > 0.03) setEtaSec(Math.max(1, Math.round((elapsed / f) * (1 - f))));
    };

    let result: ExportResult;
    const directSupport = engine.supports(project, { allowWebmFallback });
    if (Platform.OS !== 'web' && !directSupport.ok) {
      setStageTitle('Preparing mobile render host…');
      const exporter = await waitForExporter(9000);
      if (!exporter) {
        throw new ExportError('Mobile render engine did not initialize in time. Please try again.', 'env');
      }
      const out = await exporter.startExport(project, {
        allowWebm: allowWebmFallback,
        onProgress: progressHandler,
        onStage: (s) => setStageTitle(s),
        signal,
      });
      result = {
        uri: out.uri,
        mime: out.meta.mime,
        bytes: out.meta.bytes,
        durationMs: out.meta.durationMs,
        width: out.meta.width,
        height: out.meta.height,
        container: out.meta.container,
        encoder: 'mediarecorder',
      };
    } else {
      result = await engine.export(project, {
        allowWebmFallback,
        onProgress: progressHandler,
        onStage: (s) => setStageTitle(s),
        signal,
      });
    }
    if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');

    setStageTitle('Validating exported video');
    const validation = await validateExportedVideo({
      uri: result.uri,
      mime: result.mime,
      bytes: result.bytes,
      expectedWidth: result.width,
      expectedHeight: result.height,
      expectedDurationMs: result.durationMs,
    });
    if (!validation.ok) {
      throw new ExportError(validation.error ?? 'Export validation failed.', 'encode');
    }
    setFraction(1);
    setBytesSent(result.bytes);
    setExportNote(`${validation.width}×${validation.height} · ${fmtBytes(result.bytes)} · ${result.container.toUpperCase()}`);
    setLastExport({ result, validation });
    return { result, validation };
  };

  const exportLocally = async () => {
    if (publishing) return;
    if (!localSupport.ok) {
      toast.show({ message: localSupport.notes[0] ?? 'Local export unavailable on this device.', tone: 'danger' });
      return;
    }
    setPublishing(true);
    abortRef.current = { aborted: false };
    try {
      const { result } = await runValidatedExport(true);
      if (Platform.OS === 'web') {
        triggerDownload(result.uri, result.container);
        haptic.success();
        toast.show({ message: `Exported (${fmtBytes(result.bytes)} · ${result.container.toUpperCase()})`, icon: 'checkmark-circle', tone: 'success' });
      } else {
        setStageTitle('Saving video to your gallery');
        let saved = false;
        try {
          const perm = await ensureMediaPermission();
          if (perm === 'denied') throw new Error('Storage permission denied');
          const asset = await MediaLibrary.createAssetAsync(result.uri);
          let album = await MediaLibrary.getAlbumAsync('Hallyu').catch(() => null);
          if (!album) album = await MediaLibrary.createAlbumAsync('Hallyu', asset, false).catch(() => null);
          else await MediaLibrary.addAssetsToAlbumAsync(asset, album, false).catch(() => {});
          saved = true;
        } catch (err) {
          toast.show({ message: (err as Error)?.message || 'Could not save to the gallery', tone: 'danger' });
        }
        haptic.success();
        toast.show({
          message: saved ? `Saved video to your gallery (${fmtBytes(result.bytes)})` : `Exported (${fmtBytes(result.bytes)})`,
          icon: 'checkmark-circle',
          tone: 'success',
          actionLabel: 'Share',
          onAction: () => void shareFile(result.uri, result.mime),
        });
      }
    } catch (e) {
      const why = e instanceof ExportError ? e.message : (e as { message?: string })?.message || 'Export failed';
      if (!String(why).toLowerCase().includes('cancel')) {
        toast.show({ message: why, tone: 'danger' });
      }
    } finally {
      setPublishing(false);
    }
  };

  const publish = async () => {
    if (publishing) return;
    if (auth.status !== 'signedIn') return router.push({ pathname: '/(auth)/gate', params: { reason: 'post' } });
    if (!accessAllowed) {
      setAccessSheet(true);
      return;
    }
    if (!uploadSupport.ok) {
      toast.show({ message: uploadSupport.notes[0] ?? 'This device cannot export MP4 for Hallyu upload.', tone: 'danger' });
      return;
    }
    if (!budget.ok) {
      toast.show({ message: 'This cut exceeds the 100 MB ceiling — trim clips or drop to 720p.', tone: 'danger' });
      return;
    }

    setPublishing(true);
    abortRef.current = { aborted: false };
    const signal = abortRef.current;
    try {
      const { result } = await runValidatedExport(false);

      const mentions = extractMentions(caption)
        .map((h) => Object.values(state.users).find((u) => u.handle.toLowerCase() === h.toLowerCase())?.id)
        .filter(Boolean) as string[];
      let body = caption.trim() || '✨ My Hallyu cut';
      if (!/#hallyucut\b/i.test(body)) body = `${body} #hallyucut`;
      const post = newPost(me.id, {
        type: shareShorts ? 'short' : drama ? 'recommendation' : 'post',
        body,
        spoiler,
        context: drama ? { dramaId: drama.id } : {},
        hashtags: extractHashtags(body),
        mentions,
        video: {
          url: result.uri,
          duration: Math.max(1, Math.round(result.durationMs / 1000)),
          width: result.width,
          height: result.height,
        },
      });
      post.id = uid('post');
      const posterUri = covers[coverIdx] ?? (await makePoster(result.uri));

      const serverPost = await runAtomicPostPublishPipeline(
        {
          post,
          userId: me.id,
          world: worldOf(state, drama?.id),
          imageUris: [],
          videoInput: { url: result.uri, poster: posterUri ?? undefined, durationSec: Math.max(1, result.durationMs / 1000) },
          onPhase: (p) => {
            setPhase(p);
            setStageTitle(
              p === 'upload'
                ? 'Uploading your video'
                : p === 'insert'
                  ? 'Creating your post'
                  : p === 'attach'
                    ? 'Attaching your file'
                    : 'Confirming with the server',
            );
            if (p !== 'upload') {
              setFraction(p === 'insert' ? 0.05 : p === 'attach' ? 0.4 : 0.8);
              setBytesSent(null);
              setEtaSec(null);
            }
          },
        },
        {
          uploadImage: async () => {
            throw new Error('Studio cuts carry video only.');
          },
          uploadVideo: async (userId, postId, uri, durationMs) => {
            if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
            setPhase('upload');
            setStageTitle('Uploading your video');
            const uploadStarted = Date.now();
            const asset = await uploadAsset({
              userId,
              uri,
              kind: 'video',
              unique: postId,
              onProgress: (p) => {
                setBytesSent(p.sent);
                setBytesTotal(p.total);
                setFraction(p.total > 0 ? p.sent / p.total : 0);
                const elapsed = (Date.now() - uploadStarted) / 1000;
                if (p.sent > 0 && elapsed > 0.5) {
                  const rate = p.sent / elapsed;
                  setEtaSec(Math.max(1, Math.round((p.total - p.sent) / rate)));
                }
              },
            });
            return {
              uploadId: asset.uploadId,
              storagePath: asset.storagePath,
              width: asset.width ?? null,
              height: asset.height ?? null,
              durationMs,
            };
          },
          uploadPoster: async (userId, postId, poster) => {
            if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
            return uploadPoster({ userId, posterUri: poster, unique: postId });
          },
          insertPost: async (p, userId, world) => {
            if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
            await insertPost(p, userId, world);
          },
          attachAsset: async (opts) => {
            if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
            return attachAsset(opts);
          },
          verifyPostMedia: async (postId, expected) => {
            if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
            await verifyPostMedia(postId, expected);
          },
          fetchPosts: (ids) => fetchPosts(ids),
          cleanupUnpublishedPost: (postId) => cleanupUnpublishedPost(postId),
          discardAssets: (paths) => discardAssets(paths),
        },
      );

      adoptLocal({ type: 'addPost', post: serverPost });
      track('post.publish', { type: post.type, spoiler, hasDrama: !!drama, images: 0, video: true, studio: true });
      if (project.id) await deleteStudioDraft(project.id);
      await clearAutosaveSnapshot();
      haptic.success();
      toast.show({ message: 'Posted to the feed', icon: 'checkmark-circle', tone: 'success' });
      router.replace(`/post/${serverPost.id}`);
    } catch (e) {
      const why =
        e instanceof ExportError
          ? e.message
          : (e as { message?: string })?.message || 'please try again';
      track('post.publish.failed', { studio: true, reason: why.slice(0, 180) });
      if (!String(why).toLowerCase().includes('cancel')) {
        toast.show({ message: `Could not post — ${why}`, tone: 'danger' });
      } else {
        toast.show({ message: 'Export cancelled', tone: 'default' });
      }
    } finally {
      setPublishing(false);
    }
  };

  return (
    <Screen>
      {Platform.OS !== 'web' && project ? (
        // Off-screen render host: phones export with the same renderer as the preview.
        <View pointerEvents="none" style={styles.renderHost}>
          <RenderSurface project={project} role="export" />
        </View>
      ) : null}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconCircle} accessibilityRole="button" accessibilityLabel="Back to editor">
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text variant="titleSmall" style={styles.headerTitle}>Export & Publish</Text>
        <Pressable onPress={() => void saveDraft()} style={styles.draftPill} accessibilityRole="button" accessibilityLabel="Save draft">
          <Text variant="label" tone="secondary">Save draft</Text>
        </Pressable>
      </View>

      <View style={styles.stepsRow}>
        <Text variant="caption" tone="tertiary">1 import — 2 edit — </Text>
        <Text variant="caption" tone="accent">3 export & publish</Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {/* Preview + cover + quality + fps */}
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <Pressable onPress={() => router.back()} style={styles.videoThumb} accessibilityRole="button" accessibilityLabel="Back to preview">
              {covers[2] ? <Thumb src={covers[2]} /> : <View style={styles.thumbFallback} />}
              <View style={styles.playOverlay}>
                <Ionicons name="play" size={22} color="#fff" />
              </View>
              <View style={styles.durationBadge}>
                <Text variant="caption" tone="onMedia" style={styles.durationText}>{clock(totalMs)}</Text>
              </View>
            </Pressable>

            <View style={styles.coverCol}>
              <Text variant="label">Cover frame</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coverRow}>
                {covers.map((c, i) => (
                  <Pressable
                    key={i}
                    onPress={() => setCoverIdx(i)}
                    style={[styles.coverTile, coverIdx === i && { borderColor: colors.accent }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Cover frame ${i + 1}`}
                    accessibilityState={{ selected: coverIdx === i }}
                  >
                    {c ? <Thumb src={c} /> : <View style={styles.thumbFallback} />}
                    {coverIdx === i ? (
                      <View style={[styles.coverCheck, { backgroundColor: colors.accent }]}>
                        <Ionicons name="checkmark" size={11} color="#fff" />
                      </View>
                    ) : null}
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.settingsRow}>
                <View style={styles.segment}>
                  {(['720p', '1080p'] as const).map((q) => {
                    const active = project.quality === q;
                    return (
                      <Pressable
                        key={q}
                        onPress={() => updateStudioProject((p) => ({ ...p, quality: q }))}
                        style={[styles.segmentItem, active && styles.segmentItemActive]}
                      >
                        <Text variant="caption" tone={active ? 'primary' : 'tertiary'} style={{ fontWeight: '700' }}>{q}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.segment}>
                  {([24, 30, 60] as const).map((fps) => {
                    const active = project.fps === fps;
                    return (
                      <Pressable
                        key={fps}
                        onPress={() => updateStudioProject((p) => ({ ...p, fps }))}
                        style={[styles.segmentItem, active && styles.segmentItemActive]}
                      >
                        <Text variant="caption" tone={active ? 'primary' : 'tertiary'} style={{ fontWeight: '700' }}>{fps}fps</Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>
          </View>

          <View style={styles.shortRow}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Hallyu Cut Corner Watermark</Text>
              <Text variant="caption" tone="tertiary">Off by default — opt in anytime</Text>
            </View>
            <Switch
              value={project.watermark}
              onValueChange={(v) => updateStudioProject((p) => ({ ...p, watermark: v }))}
              trackColor={{ false: colors.surface3, true: colors.accent }}
              thumbColor="#fff"
            />
          </View>

          {/* Engine Compatibility Audit */}
          <Pressable onPress={() => setCompatOpen((v) => !v)} style={styles.compatCard}>
            <View style={styles.compatHead}>
              <Ionicons
                name={compatWarnings.length === 0 ? 'checkmark-circle' : 'information-circle-outline'}
                size={18}
                color={compatWarnings.length === 0 ? colors.success : colors.warning}
              />
              <Text variant="bodySmall" style={{ flex: 1 }}>
                {compatWarnings.length === 0
                  ? `Timeline features export cleanly (${Platform.OS.toUpperCase()})`
                  : `${compatWarnings.length} compatibility note(s) on ${Platform.OS}`}
              </Text>
              <Ionicons name={compatOpen ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textTertiary} />
            </View>
            {compatOpen ? (
              <View style={{ gap: 4, marginTop: 6 }}>
                {localSupport.notes.map((n, i) => (
                  <Text key={`n-${i}`} variant="caption" tone="secondary">• {n}</Text>
                ))}
                {compatWarnings.map((w, i) => (
                  <Text key={`w-${i}`} variant="caption" tone="warm">• {w}</Text>
                ))}
              </View>
            ) : null}
          </Pressable>

          {storageWarning ? (
            <Text variant="caption" tone="warm">{storageWarning}</Text>
          ) : null}
        </View>

        {/* Verified Export Output Summary */}
        {lastExport ? (
          <View style={[styles.card, { borderColor: colors.success }]}>
            <View style={styles.compatHead}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text variant="label" style={{ flex: 1 }}>
                Export Verified ({lastExport.result.container.toUpperCase()})
              </Text>
              <Text variant="caption" tone="secondary">
                {lastExport.validation.width}×{lastExport.validation.height} · {fmtBytes(lastExport.validation.bytes)}
              </Text>
            </View>
            {lastExport.validation.warnings.map((w, i) => (
              <Text key={i} variant="caption" tone="warm">• {w}</Text>
            ))}
            {Platform.OS === 'web' ? (
              <Button
                label={`Download ${lastExport.result.container.toUpperCase()} Again`}
                size="sm"
                variant="secondary"
                icon="download-outline"
                onPress={() => triggerDownload(lastExport.result.uri, lastExport.result.container)}
              />
            ) : (
              <Button
                label="Share to TikTok, Reels, WhatsApp…"
                size="sm"
                variant="secondary"
                icon="share-outline"
                onPress={() => void shareFile(lastExport.result.uri, lastExport.result.mime)}
              />
            )}
          </View>
        ) : null}

        {/* Export Locally (Works even without login & uses WebM fallback when needed) */}
        <Button
          label={publishing ? 'Exporting…' : Platform.OS === 'web' ? 'Export & Download' : 'Export & Save to Gallery'}
          variant="secondary"
          icon="download-outline"
          block
          disabled={publishing || !localSupport.ok}
          onPress={() => void exportLocally()}
        />

        {/* Save as template — others (or you) drop in new clips and get the same edit */}
        <View style={styles.card}>
          <Text variant="label">Save as template</Text>
          <Text variant="caption" tone="tertiary">
            Keeps your cuts, speed curves, effects, transitions, text and keyframes. Use it later from Studio → My templates with new clips.
          </Text>
          <TextField value={tplName} onChangeText={setTplName} placeholder={project.name || 'Template name'} maxLength={40} />
          <Button
            label={savingTpl ? 'Saving…' : `Save template (${project.clips.filter((c) => !c.missing).length} slots)`}
            size="sm"
            variant="secondary"
            icon="albums-outline"
            disabled={savingTpl}
            onPress={() => void saveAsTemplate()}
          />
        </View>

        {/* Community Publish Section */}
        <View style={styles.card}>
          <Pressable
            onPress={() => (accessAllowed ? undefined : setAccessSheet(true))}
            style={[styles.accessPill, access && !accessAllowed && styles.accessPillBlocked]}
            accessibilityRole="button"
          >
            <Ionicons name={accessAllowed ? 'checkmark-circle' : 'alert-circle'} size={18} color={accessAllowed ? colors.success : colors.warning} />
            <Text variant="bodySmall" tone={accessAllowed ? 'primary' : 'secondary'} numberOfLines={1}>
              {access === null
                ? 'Ready to upload — open to all members'
                : accessAllowed
                  ? `Open to all members${accessLeft != null ? ` · ${fmtBytes(accessLeft)} left` : ''}`
                  : 'Video uploads paused for this account — tap for details'}
            </Text>
          </Pressable>

          <TextField
            value={caption}
            onChangeText={setCaption}
            placeholder="Write a caption for Hallyu feed..."
            multiline
            multilineHeight={92}
            counter={300}
            label="Post Caption"
          />

          <View style={styles.chipRow}>
            {drama ? (
              <Pressable onPress={() => setDrama(null)} style={[styles.chipDrama, { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
                <Text variant="label" tone="accent">{drama.title}</Text>
                <Ionicons name="close" size={14} color={colors.accent} />
              </Pressable>
            ) : (
              <Chip label="Add drama" icon="film-outline" onPress={() => setDramaSheet(true)} />
            )}
            <Chip
              label={SPOILER_LABEL[spoiler]}
              icon={spoiler === 'none' ? 'eye-outline' : 'eye-off-outline'}
              selected={spoiler !== 'none'}
              onPress={() => setSpoilerSheet(true)}
            />
            {drama?.format ? (
              <View style={styles.chipStatic}>
                <Text variant="label" tone="secondary">{FORMAT_LABEL[drama.format] ?? 'Drama'}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.shortRow}>
            <Text variant="body">Also share to Shorts</Text>
            <Switch value={shareShorts} onValueChange={setShareShorts} trackColor={{ false: colors.surface3, true: colors.accent }} thumbColor="#fff" />
          </View>

          <Button
            label={publishing ? 'Working…' : 'Export & Post to Hallyu'}
            iconRight="sparkles"
            block
            size="lg"
            loading={publishing}
            disabled={!uploadSupport.ok || !budget.ok || !accessAllowed}
            onPress={() => void publish()}
          />
          {!uploadSupport.ok ? (
            <Text variant="caption" tone="warm" align="center">{uploadSupport.notes[0]}</Text>
          ) : null}
        </View>
      </ScrollView>

      <ExportProgress
        visible={publishing}
        phase={phase}
        fraction={fraction}
        title={stageTitle}
        exportNote={exportNote}
        bytesSent={bytesSent}
        bytesTotal={bytesTotal}
        etaSec={etaSec}
        onCancel={cancel}
      />

      <DramaPickerSheet visible={dramaSheet} onClose={() => setDramaSheet(false)} onPick={(d) => { setDrama(d); setDramaSheet(false); }} />
      <SpoilerSheet visible={spoilerSheet} onClose={() => setSpoilerSheet(false)} value={spoiler} onChange={setSpoiler} drama={drama ?? undefined} />
      <VideoAccessSheet visible={accessSheet} onClose={() => setAccessSheet(false)} initialStatus={access} onStatusChange={setAccess} />
    </Screen>
  );
}

function Thumb({ src }: { src: string }) {
  return <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" />;
}

const styles = StyleSheet.create({
  // Kept on-screen (tiny, near-invisible) so Android doesn't pause its animation frames.
  renderHost: { position: 'absolute', right: 0, bottom: 0, width: 4, height: 4, opacity: 0.02, overflow: 'hidden' },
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
  headerTitle: { flex: 1, textAlign: 'center' },
  draftPill: {
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  stepsRow: { flexDirection: 'row', justifyContent: 'center', paddingVertical: space.x1 },
  body: { padding: space.x4, gap: space.x3, paddingBottom: space.x8 },
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x3,
    gap: space.x3,
  },
  cardTop: { flexDirection: 'row', gap: space.x3 },
  videoThumb: {
    width: 96,
    height: 142,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFallback: { ...StyleSheet.absoluteFill, backgroundColor: colors.surface2 },
  playOverlay: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(10,10,12,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(10,10,12,0.75)',
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  durationText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  coverCol: { flex: 1, gap: space.x2 },
  coverRow: { gap: space.x2, paddingVertical: 2 },
  coverTile: {
    width: 48,
    height: 66,
    borderRadius: radius.xs,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface2,
  },
  coverCheck: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  settingsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    padding: 3,
    alignSelf: 'flex-start',
    gap: 2,
  },
  segmentItem: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full },
  segmentItemActive: { backgroundColor: colors.surface3 },
  compatCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  compatHead: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  accessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  accessPillBlocked: { borderColor: colors.warning },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, alignItems: 'center' },
  chipDrama: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1.5,
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  chipStatic: {
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  shortRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
  },
});
