import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { DramaPickerSheet, SpoilerSheet } from '../../components/create/pickers';
import { ExportProgress, type ExportPhase } from '../../components/studio/ExportProgress';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/Toast';
import { VideoAccessSheet } from '../../components/video/VideoAccessSheet';
import { fetchVideoAccessStatus, type VideoAccessStatus } from '../../lib/api/features';
import { attachAsset, discardAssets, uploadAsset, uploadPoster, verifyPostMedia } from '../../lib/api/media';
import { fetchPosts } from '../../lib/api/feed';
import { cleanupUnpublishedPost, insertPost } from '../../lib/api/social';
import { haptic, useApp } from '../../lib/hooks';
import { useAuth } from '../../lib/auth';
import { track } from '../../lib/analytics';
import { extractHashtags, extractMentions, uid } from '../../lib/format';
import { makePoster } from '../../lib/media';
import type { Drama, SpoilerLevel } from '../../lib/model';
import { SPOILER_LABEL } from '../../lib/spoiler';
import { runAtomicPostPublishPipeline } from '../../lib/publishPipeline';
import { adoptLocal, worldOf } from '../../lib/sync';
import { newPost } from '../../lib/store';
import { ExportError } from '../../lib/studio/export/engine';
import { nativeEngine } from '../../lib/studio/export/nativeEngine';
import { webEngine } from '../../lib/studio/export/webEngine';
import { buildTimeline, estimateExportBytes, type StudioProject } from '../../lib/studio/project';
import { clearStudioDraft, saveStudioDraft } from '../../lib/studio/drafts';
import { clipThumb } from '../../lib/studio/thumbs';
import { useStudioProject, updateStudioProject } from '../../lib/studio/session';

const FORMAT_LABEL: Record<string, string> = {
  kdrama: 'K-Drama',
  cdrama: 'C-Drama',
  anime: 'Anime',
  'hollywood-series': 'Hollywood',
  'hollywood-movie': 'Hollywood',
};

const fmtBytes = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.max(0, Math.round(b / 1024 ** 2))} MB`);

const clock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/**
 * Publish, rebuilt to the locked mockup: New Cut header with Save draft, the
 * 1 import — 2 edit — 3 publish stepper, cover-frame picker + quality, access pill,
 * caption, drama/spoiler chips, Shorts toggle, Export & Post — running the real
 * export engines and the composer's atomic media pipeline underneath.
 */
export default function StudioPublish() {
  const router = useRouter();
  const toast = useToast();
  const project = useStudioProject();
  const { state, me } = useApp();
  const auth = useAuth();

  const [caption, setCaption] = useState('');
  const [spoiler, setSpoiler] = useState<SpoilerLevel>('none');
  const [drama, setDrama] = useState<Drama | null>(null);
  const [dramaSheet, setDramaSheet] = useState(false);
  const [spoilerSheet, setSpoilerSheet] = useState(false);
  const [shareShorts, setShareShorts] = useState(true);
  const [access, setAccess] = useState<VideoAccessStatus | null>(null);
  const [accessSheet, setAccessSheet] = useState(false);
  const [covers, setCovers] = useState<(string | null)[]>([]);
  const [coverIdx, setCoverIdx] = useState(1);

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

  useEffect(() => {
    if (!project) router.replace('/studio');
  }, [project, router]);

  const engine = Platform.OS === 'web' ? webEngine : nativeEngine;
  const support = useMemo(() => (project ? engine.supports(project) : { ok: false, notes: [] }), [project, engine]);
  const budget = useMemo(() => (project ? estimateExportBytes(project) : null), [project]);

  // Cover-frame candidates: five frames across the cut.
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
        return clipThumb(w.clip.uri, Math.max(0, src));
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
  const clipCount = project.clips.length;
  const accessAllowed = !access || access.allowed;
  const accessLeft = access ? Math.max(0, access.monthlyBudget - access.usedThisMonth) : null;

  const cancel = () => {
    abortRef.current.aborted = true;
    toast.show({ message: 'Cancelling as soon as the current step finishes', tone: 'default' });
  };

  const saveDraft = async () => {
    try {
      await saveStudioDraft(project, covers[coverIdx] ?? undefined);
      toast.show({ message: 'Draft saved on this device', icon: 'document-text-outline', tone: 'success', actionLabel: 'Hub', onAction: () => router.replace('/studio') });
    } catch {
      toast.show({ message: 'Could not save the draft', tone: 'danger' });
    }
  };

  const publish = async () => {
    if (publishing) return;
    if (auth.status !== 'signedIn') return router.push({ pathname: '/(auth)/gate', params: { reason: 'post' } });
    if (!accessAllowed) {
      setAccessSheet(true);
      return;
    }
    if (!support.ok) {
      toast.show({ message: support.notes[0] ?? 'This device cannot export the cut yet.', tone: 'danger' });
      return;
    }
    if (!budget.ok) {
      toast.show({ message: 'This cut is over the 100 MB ceiling — trim clips or drop to 720p.', tone: 'danger' });
      return;
    }

    setPublishing(true);
    abortRef.current = { aborted: false };
    const signal = abortRef.current;
    const startedAt = Date.now();
    try {
      // 1) Export.
      setPhase('export');
      setStageTitle('Exporting your timeline');
      setFraction(0);
      setBytesSent(null);
      setBytesTotal(budget.estimatedBytes);
      setEtaSec(null);
      setExportNote(null);
      const result = await engine.export(project, {
        onProgress: (f) => {
          setFraction(f);
          setBytesSent(Math.round(budget.estimatedBytes * f));
          const elapsed = (Date.now() - startedAt) / 1000;
          if (f > 0.03) setEtaSec(Math.max(1, Math.round((elapsed / f) * (1 - f))));
        },
        onStage: (s) => setStageTitle(s),
        signal,
      });
      if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');
      setFraction(1);
      setBytesSent(budget.estimatedBytes);
      setExportNote(`${project.quality} · ${Math.round(totalMs / 1000)} seconds`);

      // 2) Post object — like the composer, plus the design's default hashtag.
      const hashtags = extractHashtags(caption);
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

      // 3) Atomic pipeline with cancel checks at every step boundary.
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
      await clearStudioDraft();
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
      setFraction(0);
      setBytesSent(null);
      setBytesTotal(null);
      setEtaSec(null);
      setExportNote(null);
    }
  };

  return (
    <Screen>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.iconCircle} accessibilityRole="button" accessibilityLabel="Back to editor">
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text variant="titleSmall" style={styles.headerTitle}>
          New Cut
        </Text>
        <Pressable onPress={() => void saveDraft()} style={styles.draftPill} accessibilityRole="button" accessibilityLabel="Save draft">
          <Text variant="label" tone="secondary">
            Save draft
          </Text>
        </Pressable>
      </View>

      {/* Stepper */}
      <View style={styles.stepsRow}>
        <Text variant="caption" tone="tertiary">
          1 import — 2 edit —{' '}
        </Text>
        <Text variant="caption" tone="accent">
          3 publish
        </Text>
      </View>

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {/* Preview + cover + quality card */}
        <View style={styles.card}>
          <View style={styles.cardTop}>
            <Pressable
              onPress={() => router.back()}
              style={styles.videoThumb}
              accessibilityRole="button"
              accessibilityLabel="Back to preview"
            >
              {covers[2] ? <Thumb src={covers[2]} /> : <View style={styles.thumbFallback} />}
              <View style={styles.playOverlay}>
                <Ionicons name="play" size={22} color="#fff" />
              </View>
              <View style={styles.durationBadge}>
                <Text variant="caption" tone="onMedia" style={styles.durationText}>
                  {clock(totalMs)}
                </Text>
              </View>
            </Pressable>

            <View style={styles.coverCol}>
              <Text variant="label">Cover frame</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.coverRow}>
                {covers.map((c, i) => (
                  <Pressable
                    key={i}
                    onPress={() => setCoverIdx(i)}
                    style={[styles.coverTile, coverIdx === i && styles.coverTileActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Cover frame ${i + 1}`}
                    accessibilityState={{ selected: coverIdx === i }}
                  >
                    {c ? <Thumb src={c} /> : <View style={styles.thumbFallback} />}
                    {coverIdx === i ? (
                      <View style={styles.coverCheck}>
                        <Ionicons name="checkmark" size={11} color="#fff" />
                      </View>
                    ) : null}
                  </Pressable>
                ))}
                {!covers.length ? <Text variant="caption" tone="tertiary">Rendering frames…</Text> : null}
              </ScrollView>

              <View style={styles.segment}>
                {(['720p', '1080p'] as const).map((q) => {
                  const active = project.quality === q;
                  return (
                    <Pressable
                      key={q}
                      onPress={() => updateStudioProject((p) => ({ ...p, quality: q }))}
                      style={[styles.segmentItem, active && styles.segmentItemActive]}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text variant="label" tone={active ? 'primary' : 'tertiary'}>
                        {q}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          {/* Access pill */}
          <Pressable
            onPress={() => (accessAllowed ? undefined : setAccessSheet(true))}
            style={[styles.accessPill, access && !access.allowed && styles.accessPillBlocked]}
            accessibilityRole="button"
            accessibilityLabel={accessAllowed ? 'Video access status' : 'Request video access'}
          >
            <Ionicons
              name={accessAllowed ? 'checkmark-circle' : 'alert-circle'}
              size={18}
              color={accessAllowed ? colors.success : colors.warning}
            />
            <Text variant="bodySmall" tone={accessAllowed ? 'primary' : 'secondary'} numberOfLines={1}>
              {access === null
                ? 'Checking video access…'
                : access.allowed
                  ? `Video access granted · ${accessLeft != null ? fmtBytes(accessLeft) : ''} left this month`
                  : 'Video access needed — tap to request'}
            </Text>
          </Pressable>
        </View>

        {/* Caption */}
        <TextField
          value={caption}
          onChangeText={setCaption}
          placeholder="Write a caption..."
          multiline
          multilineHeight={104}
          counter={300}
          label=""
        />

        {/* Chips */}
        <View style={styles.chipRow}>
          {drama ? (
            <Pressable onPress={() => setDrama(null)} style={styles.chipDrama} accessibilityRole="button" accessibilityLabel={`Remove ${drama.title}`}>
              <Text variant="label" tone="accent">
                {drama.title}
              </Text>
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
              <Text variant="label" tone="secondary">
                {FORMAT_LABEL[drama.format] ?? 'Drama'}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Shorts toggle */}
        <View style={styles.shortRow}>
          <Text variant="body">Also share to Shorts</Text>
          <Switch
            value={shareShorts}
            onValueChange={setShareShorts}
            trackColor={{ false: colors.surface3, true: colors.accent }}
            thumbColor="#fff"
            accessibilityLabel="Also share to Shorts"
          />
        </View>

        <Button
          label={publishing ? 'Working…' : 'Export & Post'}
          iconRight="sparkles"
          block
          size="lg"
          loading={publishing}
          disabled={!support.ok || !budget.ok || !accessAllowed}
          onPress={() => void publish()}
          style={styles.publishBtn}
        />
        <Text variant="caption" tone="tertiary" align="center" style={styles.footnote}>
          Your video uploads privately to your draft first
        </Text>

        {!support.ok ? (
          <Text variant="caption" tone="danger" align="center">
            {support.notes[0]}
          </Text>
        ) : null}
        {!budget.ok ? (
          <Text variant="caption" tone="danger" align="center">
            Over the 100 MB storage ceiling — trim clips or switch to 720p.
          </Text>
        ) : null}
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
      <VideoAccessSheet
        visible={accessSheet}
        onClose={() => setAccessSheet(false)}
        initialStatus={access}
        onStatusChange={(s) => setAccess(s)}
      />
    </Screen>
  );
}

function Thumb({ src }: { src: string }) {
  return <Image source={{ uri: src }} style={StyleSheet.absoluteFill} contentFit="cover" />;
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
    width: 104,
    height: 148,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbFallback: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.surface2 },
  playOverlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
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
    width: 52,
    height: 72,
    borderRadius: radius.xs,
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface2,
  },
  coverTileActive: { borderColor: colors.accent },
  coverCheck: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    padding: 3,
    alignSelf: 'flex-start',
    gap: 2,
  },
  segmentItem: { paddingHorizontal: space.x4, paddingVertical: space.x2, borderRadius: radius.full },
  segmentItemActive: { backgroundColor: colors.surface3 },
  accessPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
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
    borderColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
    backgroundColor: 'rgba(225,29,72,0.08)',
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
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
  },
  publishBtn: { marginTop: space.x2 },
  footnote: { marginTop: space.x1 },
});
