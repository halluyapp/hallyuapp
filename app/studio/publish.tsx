import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { DramaPickerSheet, SpoilerSheet } from '../../components/create/pickers';
import { Button } from '../../components/ui/Button';
import { Chip } from '../../components/ui/Chip';
import { InlineNotice } from '../../components/ui/States';
import { Screen } from '../../components/ui/Screen';
import { Sheet } from '../../components/ui/Sheet';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/Toast';
import { TopBar } from '../../components/ui/TopBar';
import { ProgressBar } from '../../components/ui/Section';
import { VideoAccessSheet } from '../../components/video/VideoAccessSheet';
import { fetchVideoAccessStatus, type VideoAccessStatus } from '../../lib/api/features';
import { attachAsset, discardAssets, MediaPipelineError, uploadAsset, uploadPoster, verifyPostMedia } from '../../lib/api/media';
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
import { estimateExportBytes, formatDuration } from '../../lib/studio/project';
import { useStudioProject } from '../../lib/studio/session';

type Phase = 'idle' | 'export' | 'upload' | 'insert' | 'attach' | 'verify';

const PHASES: { key: Phase; label: string }[] = [
  { key: 'export', label: 'Render your cut' },
  { key: 'upload', label: 'Upload video' },
  { key: 'insert', label: 'Create the post' },
  { key: 'attach', label: 'Attach media' },
  { key: 'verify', label: 'Verify on the server' },
];

/**
 * Publish: real bytes to the real feed. The cut is exported by the platform engine
 * (web canvas recorder / native ffmpeg runner), then handed to the exact atomic
 * pipeline the composer uses — upload → insert → attach → verify → read-back, with
 * full rollback if any step fails.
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
  const [access, setAccess] = useState<VideoAccessStatus | null>(null);
  const [accessSheet, setAccessSheet] = useState(false);
  const [phase, setPhase] = useState<Phase>('idle');
  const [stageLabel, setStageLabel] = useState('');
  const [progress, setProgress] = useState(0);
  const [posting, setPosting] = useState(false);
  const abortRef = useRef({ aborted: false });

  useEffect(() => {
    fetchVideoAccessStatus()
      .then((s) => {
        setAccess(s);
        if (!s.allowed) setAccessSheet(true);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!project) router.replace('/studio');
  }, [project, router]);

  const engine = Platform.OS === 'web' ? webEngine : nativeEngine;
  const support = useMemo(() => (project ? engine.supports(project) : { ok: false, notes: [] }), [project, engine]);
  const budget = useMemo(() => (project ? estimateExportBytes(project) : null), [project]);

  if (!project || !budget) return null;

  const totalMs = project.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0);
  const clipCount = project.clips.length;
  const accessBlocked = !!access && !access.allowed;

  const cancelExport = () => {
    abortRef.current.aborted = true;
    toast.show({ message: 'Export cancelled', tone: 'default' });
  };

  const publish = async () => {
    if (posting) return;
    if (auth.status !== 'signedIn') return router.push({ pathname: '/(auth)/gate', params: { reason: 'post' } });
    if (accessBlocked) {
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

    setPosting(true);
    abortRef.current = { aborted: false };
    const signal = abortRef.current;
    try {
      // 1) Export the composition to an mp4 (webm never reaches this point — engines gate to mp4).
      setPhase('export');
      setStageLabel('Rendering your cut');
      setProgress(0);
      const result = await engine.export(project, {
        onProgress: (f) => setProgress(f),
        onStage: (s) => setStageLabel(s),
        signal,
      });
      if (signal.aborted) throw new ExportError('Export cancelled.', 'cancelled');

      // 2) Build the post exactly like the composer does.
      const hashtags = extractHashtags(caption);
      const mentions = extractMentions(caption)
        .map((h) => Object.values(state.users).find((u) => u.handle.toLowerCase() === h.toLowerCase())?.id)
        .filter(Boolean) as string[];
      const video = {
        url: result.uri,
        duration: Math.max(1, Math.round(result.durationMs / 1000)),
        poster: undefined as string | undefined,
        width: result.width,
        height: result.height,
      };
      const post = newPost(me.id, {
        type: drama ? 'recommendation' : 'post',
        body: caption.trim() || '✨ My Hallyu cut',
        spoiler,
        context: drama ? { dramaId: drama.id } : {},
        hashtags,
        mentions,
        video,
      });
      post.id = uid('post');
      const posterUri = await makePoster(result.uri);

      // 3) Atomic pipeline: upload → insert → attach → verify → read-back, full rollback.
      const serverPost = await runAtomicPostPublishPipeline(
        {
          post,
          userId: me.id,
          world: worldOf(state, drama?.id),
          imageUris: [],
          videoInput: { url: result.uri, poster: posterUri, durationSec: Math.max(1, result.durationMs / 1000) },
          onPhase: (p) => {
            setPhase(p);
            setStageLabel(PHASES.find((x) => x.key === p)?.label ?? '');
          },
        },
        {
          uploadImage: async () => {
            throw new Error('Studio cuts carry video only.');
          },
          uploadVideo: async (userId, postId, uri, durationMs) => {
            setStageLabel('Uploading your video');
            const asset = await uploadAsset({ userId, uri, kind: 'video', unique: postId });
            return {
              uploadId: asset.uploadId,
              storagePath: asset.storagePath,
              width: asset.width ?? null,
              height: asset.height ?? null,
              durationMs,
            };
          },
          uploadPoster: async (userId, postId, poster) => {
            setStageLabel('Uploading the cover frame');
            return uploadPoster({ userId, posterUri: poster, unique: postId });
          },
          insertPost: (p, userId, world) => insertPost(p, userId, world),
          attachAsset: (opts) => attachAsset(opts),
          verifyPostMedia: (postId, expected) => verifyPostMedia(postId, expected),
          fetchPosts: (ids) => fetchPosts(ids),
          cleanupUnpublishedPost: (postId) => cleanupUnpublishedPost(postId),
          discardAssets: (paths) => discardAssets(paths),
        },
      );

      adoptLocal({ type: 'addPost', post: serverPost });
      track('post.publish', { type: post.type, spoiler, hasDrama: !!drama, images: 0, video: true, studio: true });
      haptic.success();
      toast.show({ message: 'Posted to the feed', icon: 'checkmark-circle', tone: 'success' });
      router.replace(`/post/${serverPost.id}`);
    } catch (e) {
      const why =
        e instanceof ExportError
          ? e.message
          : e instanceof MediaPipelineError
            ? e.message
            : (e as Error)?.message || 'please try again';
      track('post.publish.failed', { studio: true, reason: why.slice(0, 180) });
      toast.show({ message: `Could not post — ${why}`, tone: 'danger' });
    } finally {
      setPosting(false);
      setPhase('idle');
      setStageLabel('');
      setProgress(0);
    }
  };

  const busy = posting;
  const currentPhaseIndex = PHASES.findIndex((p) => p.key === phase);

  return (
    <Screen>
      <TopBar mode="stack" title="Publish" subtitle={`${formatDuration(totalMs)} · ${clipCount} clips`} onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.summary}>
          <SummaryCell label="Length" value={formatDuration(totalMs)} />
          <SummaryCell label="Clips" value={String(clipCount)} />
          <SummaryCell label="Ratio" value={project.ratio} />
          <SummaryCell label="Quality" value={project.quality} />
          <SummaryCell label="Est. size" value={`${(budget.estimatedBytes / 1048576).toFixed(1)} MB`} warn={!budget.ok || budget.nearLimit} />
          <SummaryCell label="Mark" value={project.watermark ? 'Hallyu on' : 'Off'} />
        </View>

        <Text variant="label" style={styles.blockLabel}>
          Caption
        </Text>
        <TextField value={caption} onChangeText={setCaption} placeholder="What’s the moment? #hashtags work here" multiline multilineHeight={96} label="Say something" counter={2000} />

        <View style={styles.chipRow}>
          <Chip
            label={drama ? drama.title : 'Attach a drama'}
            icon="film-outline"
            selected={!!drama}
            onPress={() => setDramaSheet(true)}
            accessibilityLabel="Attach a drama"
          />
          <Chip
            label={SPOILER_LABEL[spoiler]}
            icon={spoiler === 'none' ? 'eye-outline' : 'eye-off-outline'}
            selected={spoiler !== 'none'}
            onPress={() => setSpoilerSheet(true)}
            accessibilityLabel="Spoiler level"
          />
          {drama ? (
            <Chip label="Clear" size="sm" onPress={() => { setDrama(null); setSpoiler('none'); }} accessibilityLabel="Remove attached drama" />
          ) : null}
        </View>

        {accessBlocked ? (
          <InlineNotice
            tone="warning"
            icon="lock-closed-outline"
            text="Your account needs creator video access before cuts can go to the feed. Request it below — your edit stays right here."
          />
        ) : null}

        {!support.ok ? <InlineNotice tone="danger" icon="warning-outline" text={support.notes[0] ?? 'Export is unavailable on this device.'} /> : null}
        {support.ok && support.notes.length ? <InlineNotice tone="info" text={support.notes[0]!} /> : null}
        {!budget.ok ? (
          <InlineNotice tone="danger" icon="cloud-offline-outline" text="Over the 100 MB storage ceiling — trim clips or switch quality to 720p." />
        ) : budget.nearLimit ? (
          <InlineNotice tone="warning" text="Close to the 100 MB ceiling — keep an eye on the estimate." />
        ) : null}

        <Button
          label={busy ? 'Working…' : 'Post to feed'}
          icon="cloud-upload-outline"
          block
          size="lg"
          loading={busy}
          disabled={!support.ok || !budget.ok || accessBlocked}
          onPress={() => void publish()}
          style={styles.publishBtn}
        />
        <Button label="Back to edit" variant="ghost" block onPress={() => router.back()} />
      </ScrollView>

      {/* Export progress */}
      <Sheet visible={busy} onClose={cancelExport} blocking title="Exporting your cut" subtitle={stageLabel || 'Getting ready…'}>
        <View style={styles.progressWrap}>
          <ProgressBar value={progress} max={1} height={8} />
          <Text variant="label" numeric align="center" style={styles.percent}>
            {Math.round(progress * 100)}%
          </Text>
        </View>
        <View style={styles.steps}>
          {PHASES.map((p, i) => {
            const state2 = i < currentPhaseIndex ? 'done' : i === currentPhaseIndex ? 'active' : 'todo';
            return (
              <View key={p.key} style={styles.stepRow}>
                <View style={[styles.stepDot, state2 === 'done' && styles.stepDone, state2 === 'active' && styles.stepActive]} />
                <Text variant="bodySmall" tone={state2 === 'todo' ? 'tertiary' : 'primary'}>
                  {p.label}
                </Text>
              </View>
            );
          })}
        </View>
        <Button label="Cancel export" variant="danger" block onPress={cancelExport} style={styles.cancelBtn} />
      </Sheet>

      <DramaPickerSheet visible={dramaSheet} onClose={() => setDramaSheet(false)} onPick={(d) => { setDrama(d); setDramaSheet(false); }} />
      <SpoilerSheet
        visible={spoilerSheet}
        onClose={() => setSpoilerSheet(false)}
        value={spoiler}
        onChange={setSpoiler}
        drama={drama ?? undefined}
      />
      <VideoAccessSheet
        visible={accessSheet}
        onClose={() => setAccessSheet(false)}
        initialStatus={access}
        onStatusChange={(s) => {
          setAccess(s);
        }}
      />
    </Screen>
  );
}

function SummaryCell({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
  return (
    <View style={styles.cell}>
      <Text variant="caption" tone="secondary">
        {label}
      </Text>
      <Text variant="label" tone={warn ? 'warm' : 'primary'}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { padding: space.x4, gap: space.x2, paddingBottom: space.x8 },
  summary: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x3,
    gap: space.x3,
  },
  cell: { minWidth: '30%', gap: 2 },
  blockLabel: { marginTop: space.x3 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginVertical: space.x3 },
  publishBtn: { marginTop: space.x4 },
  progressWrap: { gap: space.x3, marginTop: space.x2 },
  percent: { marginTop: space.x1 },
  steps: { gap: space.x2, marginTop: space.x4 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  stepDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.surface3 },
  stepActive: { backgroundColor: colors.accent },
  stepDone: { backgroundColor: colors.success },
  cancelBtn: { marginTop: space.x5 },
});
