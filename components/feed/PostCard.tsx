import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { aspect, colors, fonts, radius, space } from '../../constants/theme';
import { dramaLabel } from '../../lib/fandoms';
import { compact, seasonEpisodeLabel, timeAgo } from '../../lib/format';
import { haptic, useApp, useLayout, useRequireMember } from '../../lib/hooks';
import { DiscussionKind, Post } from '../../lib/model';
import { splitPostHashtags } from '../../lib/postTextFormat';
import { Avatar } from '../ui/Avatar';
import { Poster } from '../ui/Poster';
import { Sheet, SheetRow } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { Tap } from '../ui/Tap';
import { useToast } from '../ui/Toast';
import { ReactionButton, ReactionSummary } from './Reactions';
import { PollBlock } from './PollBlock';
import { ShareCardModal } from '../share/ShareCardModal';
import { PostSnapshotSheet } from '../share/PostSnapshotSheet';
import { FollowButton } from '../drama/FollowButton';
import { FeedVideo } from '../media/FeedVideo';
import { ImageCarousel } from '../media/ImageCarousel';
import { SpoilerBlock, SpoilerTag } from './SpoilerBlock';
import { RichText } from './RichText';
import { SoundtrackPill } from './SoundtrackPill';
import { extractOstFromBody } from '../../lib/api/ost';
import { VerificationSeal } from '../recognition/VerificationSeal';
import * as Clipboard from 'expo-clipboard';
import { localDone, saveImage, saveVideo, MediaError } from '../../lib/media';
import { videoUrl } from '../../lib/video';

const AVATAR = 38;
const GUTTER = 12;

export const KIND_LABEL: Record<DiscussionKind, string> = { general: 'Discussion', theory: 'Theory', ending: 'Ending talk', character: 'Character', scene: 'Scene', question: 'Question' };
export const TYPE_LABEL: Record<Post['type'], string> = { post: 'Post', reaction: 'Reaction', discussion: 'Discussion', review: 'Review', recommendation: 'Recommendation', short: 'Short' };

interface PostCardProps {
  post: Post;
  reason?: string;
  detail?: boolean; // full body, no truncation, larger type
  hideContext?: boolean; // when already inside the drama/episode
  style?: StyleProp<ViewStyle>;
  onOpenComments?: () => void;
}

/**
 * One card for all post types. The chassis is constant (author → context → body → media → actions);
 * the body slot adapts per type (reaction = large quote, discussion = title + kind, review = rating +
 * verdict, recommendation = "if you liked" pairing).
 */
function PostCardBase({ post, reason, detail, hideContext, style, onOpenComments }: PostCardProps) {
  const router = useRouter();
  const { state, getUser, getDrama, getActor, isPostVeiled, isSaved, watch, dispatch, me } = useApp();
  const require = useRequireMember();
  const toast = useToast();
  const { width, margin } = useLayout();
  const [menu, setMenu] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savePct, setSavePct] = useState(0);
  const [, setToDevice] = useState(false);
  const author = getUser(post.authorId);
  const drama = getDrama(post.context.dramaId);
  const secondary = getDrama(post.context.secondaryDramaId);
  const veiled = isPostVeiled(post);
  const saved = isSaved(post.id);
  const isMine = post.authorId === me.id;
  // Follow straight from the feed — shown only for authors you don't follow yet.
  const showFollow = Boolean(author && !isMine && !detail && !state.follows.users.includes(post.authorId));
  const epLabel = seasonEpisodeLabel(post.context.season, post.context.episode, drama?.seasons.length);
  const imageW = Math.min(width - margin * 2 - AVATAR - GUTTER, 600);

  const open = () => router.push(`/post/${post.id}`);
  const share = () => {
    haptic.light();
    setShareOpen(true);
  };
  const save = () =>
    require('save posts', () => {
      haptic.light();
      dispatch({ type: 'save', postId: post.id });
      toast.show({ message: saved ? 'Removed from Saved' : 'Saved', icon: saved ? 'bookmark-outline' : 'bookmark', actionLabel: saved ? undefined : 'View', onAction: () => router.push('/saved') });
    });

  const mediaKey = post.video?.key ?? (typeof post.images?.[0] === 'string' ? (post.images[0] as string) : undefined);

  // Reflect whether this member already has the media on this device.
  useEffect(() => {
    if (!mediaKey) return;
    localDone(mediaKey).then(setToDevice).catch(() => {});
  }, [mediaKey]);

  const download = async () => {
    require('download media', async () => {
      haptic.light();
      if (saving) return;
      setSaving(true);
      setSavePct(0);
      try {
        if (post.video && post.video.key) {
          const url = post.video.url.startsWith('http') ? post.video.url : videoUrl(post.video.url);
          const res = await saveVideo({ key: post.video.key, url, postId: post.id, onProgress: (p) => setSavePct(p.percent) });
          setToDevice(true);
          toast.show({ message: res.already ? 'Already on your device' : 'Video saved to your device', icon: 'download-outline', tone: 'success' });
        } else if (post.video) {
          // Remote URL with no ledger key: still downloadable, deduped by URL.
          const res = await saveVideo({ key: post.video.url, url: post.video.url, postId: post.id, onProgress: (p) => setSavePct(p.percent) });
          setToDevice(true);
          toast.show({ message: res.already ? 'Already on your device' : 'Video saved to your device', icon: 'download-outline', tone: 'success' });
        } else if (post.images?.length) {
          const first = post.images.find((i): i is string => typeof i === 'string');
          if (first) {
            const res = await saveImage(first, first);
            setToDevice(true);
            toast.show({ message: res.already ? 'Already in your photos' : 'Image saved to your photos', icon: 'download-outline', tone: 'success' });
          }
        }
      } catch (e) {
        if (e instanceof MediaError && e.message.toLowerCase().includes('permission')) {
          toast.show({ message: 'Storage permission denied', icon: 'lock-closed-outline', tone: 'danger' });
        } else {
          toast.show({ message: 'Download failed — try again', icon: 'cloud-offline-outline', tone: 'danger' });
        }
      } finally {
        setSaving(false);
      }
    });
  };

  const actors = useMemo(() => (post.context.actorIds ?? []).map((a) => getActor(a)).filter(Boolean), [post.context.actorIds, getActor]);
  const { cleanBody, tags: quietTags, ost } = useMemo(() => {
    const { textWithoutOst, ost: parsedOst } = extractOstFromBody(post.body);
    const split = splitPostHashtags(textWithoutOst);
    return { ...split, ost: parsedOst };
  }, [post.body]);
  const hasVideoOrOst = Boolean(post.video || ost?.previewUrl);
  const foundingSerial = useMemo(
    () => author?.awards?.find((a) => a.badgeId === 'founding_ten' && a.serialNumber != null)?.serialNumber ?? null,
    [author?.awards],
  );

  if (post.state === 'deleted') {
    return (
      <View style={[styles.card, styles.tombstone, style]}>
        <Ionicons name="trash-outline" size={16} color={colors.textTertiary} />
        <Text variant="bodySmall" tone="tertiary">
          This post was deleted by its author.
        </Text>
      </View>
    );
  }

  const OpenableText = ({ children }: { children: React.ReactNode }) =>
    detail ? (
      <>{children}</>
    ) : (
      <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`Open post by ${author?.displayName ?? 'member'}`}>
        {children}
      </Pressable>
    );

  const Body = (
    <View style={{ gap: space.x2 }}>
      {post.type === 'discussion' ? (
        <OpenableText>
          <View style={styles.kindRow}>
            <Text variant="overline" tone="accent">
              {KIND_LABEL[post.kind ?? 'general']}
            </Text>
          </View>
          <Text variant={detail ? 'headline' : 'title'}>{post.title}</Text>
          {cleanBody ? (
            <RichText text={cleanBody} variant={detail ? 'bodyLarge' : 'body'} numberOfLines={detail ? undefined : 6} tone="primary" />
          ) : null}
        </OpenableText>
      ) : post.type === 'review' ? (
        <View style={{ gap: space.x3 }}>
          <View style={styles.reviewShowcase}>
            {drama ? (
              <Pressable onPress={() => router.push(`/drama/${drama.id}`)} accessibilityRole="link" accessibilityLabel={drama.title}>
                <Poster drama={drama} width={60} rounded={radius.sm} />
              </Pressable>
            ) : null}
            <View style={{ flex: 1, gap: 6 }}>
              <OpenableText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
                  <View style={styles.ratingBox}>
                    <Ionicons name="star" size={14} color={colors.warm} />
                    <Text variant="titleSmall" style={{ color: colors.warm }} numeric>
                      {post.rating}
                    </Text>
                    <Text variant="caption" style={{ color: colors.warm, opacity: 0.78 }}>
                      /10
                    </Text>
                  </View>
                  <Text variant="overline" tone="tertiary">
                    VERDICT
                  </Text>
                </View>
                <Text variant={detail ? 'titleLarge' : 'title'} style={{ lineHeight: 22 }}>
                  {post.verdict}
                </Text>
              </OpenableText>
            </View>
          </View>
          {cleanBody ? (
            <OpenableText>
              <RichText text={cleanBody} variant={detail ? 'bodyLarge' : 'body'} numberOfLines={detail ? undefined : 6} tone="primary" />
            </OpenableText>
          ) : null}
        </View>
      ) : post.type === 'recommendation' ? (
        <View style={{ gap: space.x3 }}>
          {drama && secondary ? (
            <View style={styles.recPairCard}>
              <Pressable onPress={() => router.push(`/drama/${secondary.id}`)} style={styles.recCol} accessibilityRole="link" accessibilityLabel={`If you liked ${secondary.title}`}>
                <Text variant="overline" tone="tertiary">
                  IF YOU LOVED
                </Text>
                <Poster drama={secondary} width={66} rounded={radius.sm} />
                <Text variant="caption" numberOfLines={1} style={{ textAlign: 'center', maxWidth: 96 }}>
                  {secondary.title}
                </Text>
              </Pressable>
              <View style={styles.recArrow}>
                <Ionicons name="arrow-forward" size={18} color={colors.accent} />
              </View>
              <Pressable onPress={() => router.push(`/drama/${drama.id}`)} style={styles.recCol} accessibilityRole="link" accessibilityLabel={`Watch next: ${drama.title}`}>
                <Text variant="overline" tone="accent">
                  WATCH NEXT
                </Text>
                <Poster drama={drama} width={66} rounded={radius.sm} />
                <Text variant="caption" numberOfLines={1} style={{ textAlign: 'center', maxWidth: 96 }}>
                  {drama.title}
                </Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  require('save to watchlist', () => {
                    haptic.light();
                    const inList = Boolean(watch(drama.id));
                    dispatch({ type: 'watch', dramaId: drama.id, status: inList ? null : 'want' });
                    toast.show({ message: inList ? `Removed ${drama.title}` : `Saved ${drama.title} to Watchlist`, icon: 'bookmark' });
                  })
                }
                style={[styles.recSaveBtn, watch(drama.id) ? styles.recSaveBtnOn : null]}
                accessibilityRole="button"
                accessibilityLabel={`Save ${drama.title} to watchlist`}
              >
                <Ionicons
                  name={watch(drama.id) ? 'checkmark' : 'add'}
                  size={16}
                  color={watch(drama.id) ? colors.onAccent : colors.textPrimary}
                />
              </Pressable>
            </View>
          ) : secondary ? (
            <Pressable onPress={() => router.push(`/drama/${secondary.id}`)} hitSlop={4} accessibilityRole="link" accessibilityLabel={`If you liked ${secondary.title}`}>
              <Text variant="caption" tone="secondary">
                If you liked{' '}
                <Text variant="caption" tone="accent">
                  {secondary.title}
                </Text>
              </Text>
            </Pressable>
          ) : null}
          {cleanBody ? (
            <OpenableText>
              <RichText text={cleanBody} variant={detail ? 'bodyLarge' : 'body'} numberOfLines={detail ? undefined : 6} />
            </OpenableText>
          ) : null}
        </View>
      ) : post.type === 'reaction' ? (
        cleanBody ? (
          <OpenableText>
            <RichText text={cleanBody} variant={detail ? 'headline' : 'titleLarge'} numberOfLines={detail ? undefined : 5} />
          </OpenableText>
        ) : null
      ) : cleanBody ? (
        <OpenableText>
          <RichText text={cleanBody} variant={detail ? 'bodyLarge' : 'body'} numberOfLines={detail ? undefined : 6} />
        </OpenableText>
      ) : null}
      {quietTags.length > 0 ? (
        <View style={styles.quietTopicsRow}>
          {quietTags.map((tag, idx) => (
            <React.Fragment key={tag}>
              {idx > 0 ? (
                <Text variant="caption" tone="tertiary" accessibilityElementsHidden>
                  ·
                </Text>
              ) : null}
              <Pressable
                onPress={() => router.push({ pathname: '/search', params: { q: `#${tag}` } })}
                hitSlop={6}
                accessibilityRole="link"
                accessibilityLabel={`Topic ${tag}`}
              >
                <Text variant="caption" tone="tertiary">
                  {tag}
                </Text>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      ) : null}
      {post.video ? (
        <FeedVideo
          post={post}
          width={imageW}
          detail={detail}
          fallbackPoster={drama?.posterUrl ?? null}
          dramaTitle={drama?.title ?? null}
          onOpen={
            post.type === 'short'
              ? () => router.push({ pathname: '/shorts', params: { id: post.id } })
              : detail
                ? () => router.push({ pathname: '/media', params: { postId: post.id, index: '0' } })
                : open
          }
        />
      ) : post.images?.length ? (
        <ImageCarousel
          images={post.images}
          imagePaths={post.imagePaths}
          width={imageW}
          height={post.images.length > 1 ? Math.round(imageW * 1.05) : Math.round(imageW / aspect.postImage) * 0.7}
          onPressImage={(i) => router.push({ pathname: '/media', params: { postId: post.id, index: String(i) } })}
        />
      ) : post.type === 'short' ? (
        <Pressable
          onPress={() => router.push({ pathname: '/shorts', params: { id: post.id } })}
          accessibilityRole="button"
          accessibilityLabel={drama?.title ? `Open Short about ${drama.title}` : 'Open Short'}
          style={({ pressed }) => [styles.shortFallback, pressed ? { opacity: 0.9 } : null]}
        >
          <LinearGradient
            colors={['#29101A', '#130B12', '#09090C']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.shortFallbackInner}
          >
            <View style={styles.shortFallbackBadge}>
              <Ionicons name="flash" size={12} color={colors.onMedia} />
              <Text variant="caption" tone="onMedia" style={{ fontWeight: '700' }}>
                Short
              </Text>
            </View>
            <View style={styles.shortFallbackCenter}>
              <View style={styles.shortFallbackPlay}>
                <Ionicons name="play" size={22} color={colors.onMedia} style={{ marginLeft: 2 }} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="titleSmall" numberOfLines={1}>
                  {post.title || drama?.title || 'Watch Short'}
                </Text>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  Tap to watch in vertical Shorts player →
                </Text>
              </View>
            </View>
          </LinearGradient>
        </Pressable>
      ) : null}
      {ost ? <SoundtrackPill track={ost} /> : null}
    </View>
  );

  const openAuthor = () => author && router.push(`/user/${author.handle}`);
  return (
    <>
      <View style={[styles.card, style]}>
        {reason ? (
          <View style={styles.reason}>
            <Ionicons name="sparkles" size={11} color={colors.textTertiary} />
            <Text variant="caption" tone="tertiary" numberOfLines={1}>
              {reason}
            </Text>
          </View>
        ) : null}
        <View style={styles.row}>
          {/* Avatar column — Threads-style: the author anchors the left edge, the content reads in one clean column. */}
          <Pressable onPress={openAuthor} accessibilityRole="link" accessibilityLabel={`${author?.displayName ?? 'Unknown'} profile`} hitSlop={6} style={styles.avatarCol}>
            <Avatar uri={author?.avatarUrl} avatarPath={author?.avatarPath} name={author?.displayName ?? '?'} size={AVATAR} />
          </Pressable>
          <View style={styles.content}>
            {/* Author line */}
            <View style={styles.author}>
              <View style={styles.nameRow}>
                <Text variant="titleSmall" numberOfLines={1} style={styles.name} onPress={openAuthor}>
                  {author?.displayName ?? 'Unknown'}
                </Text>
                <VerificationSeal tier={author?.verificationTier} verified={author?.verified} size={14} />
                {foundingSerial != null ? (
                  <Text variant="caption" tone="warm" numeric style={{ fontFamily: fonts.bold }}>
                    #{foundingSerial}
                  </Text>
                ) : null}
                <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {timeAgo(post.createdAt)}
                  {post.type !== 'post' ? ` · ${TYPE_LABEL[post.type]}` : ''}
                  {post.editedAt ? ' · edited' : ''}
                </Text>
                <SpoilerTag level={post.spoiler} compact />
              </View>
              {showFollow && author ? <FollowButton kind="users" id={author.id} name={author.displayName} size="sm" tone="quiet" /> : null}
              <Pressable
                onPress={() => setMenu(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="More options"
                style={({ pressed }) => [styles.more, pressed ? styles.actionPressed : null]}
              >
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.textTertiary} />
              </Pressable>
            </View>

            {/* Quiet unboxed editorial context row — thumbnail + typographic dots for X-fast scanning */}
            {!hideContext && drama ? (
              <View style={styles.context}>
                <Pressable
                  onPress={() => router.push(post.context.episode ? `/episode/${drama.id}/${post.context.season ?? 1}/${post.context.episode}` : `/drama/${drama.id}`)}
                  style={({ pressed }) => [styles.contextMain, pressed ? { opacity: 0.72 } : null]}
                  accessibilityRole="link"
                  accessibilityLabel={`${drama.title}${epLabel ? ` ${epLabel}` : ''}`}
                >
                  <Poster drama={drama} width={20} rounded={4} />
                  <Text variant="caption" tone="tertiary" numberOfLines={1}>
                    {dramaLabel(drama)}
                  </Text>
                  <Text variant="caption" tone="tertiary" accessibilityElementsHidden>
                    ·
                  </Text>
                  <Text variant="label" numberOfLines={1} style={{ flexShrink: 1, color: colors.textPrimary }}>
                    {drama.title}
                  </Text>
                  {epLabel ? (
                    <>
                      <Text variant="caption" tone="tertiary" accessibilityElementsHidden>
                        ·
                      </Text>
                      <Text variant="caption" tone="accent" numeric style={{ fontWeight: '700' }}>
                        {epLabel}
                      </Text>
                    </>
                  ) : null}
                </Pressable>
                {actors.length ? (
                  <Pressable
                    onPress={() => router.push(`/actor/${actors[0]!.id}`)}
                    hitSlop={6}
                    accessibilityRole="link"
                    accessibilityLabel={actors.map((a) => a!.name).join(', ')}
                    style={{ flexShrink: 1 }}
                  >
                    <Text variant="caption" tone="tertiary" numberOfLines={1}>
                      · {actors.map((a) => a!.name).join(', ')}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {/* Body (veiled or not) */}
            <SpoilerBlock id={post.id} level={post.spoiler} drama={drama} season={post.context.season} episode={post.context.episode} veiled={veiled}>
              {Body}
              {post.poll ? <PollBlock postId={post.id} poll={post.poll} /> : null}
            </SpoilerBlock>

            {/* Hashtags not already inline in the body */}
            {post.hashtags.length && !veiled ? (
              <View style={styles.tagRow}>
                {post.hashtags
                  .filter((t) => detail || !post.body.toLowerCase().includes(`#${t.toLowerCase()}`))
                  .slice(0, 5)
                  .map((t) => (
                    <Pressable
                      key={t}
                      onPress={() => router.push({ pathname: '/search', params: { q: `#${t}`, scope: 'posts' } })}
                      hitSlop={4}
                      accessibilityRole="link"
                      accessibilityLabel={`#${t}`}
                    >
                      <Text variant="caption" tone="accent">
                        #{t}
                      </Text>
                    </Pressable>
                  ))}
              </View>
            ) : null}


            <ReactionSummary counts={post.reactions} style={styles.reactionSummary} minKinds={2} />
            {/* Four primary actions, Instagram-order: react, comment, share — save sits apart on the right.
                Save-as-image and download live in the ••• menu so the row never crowds on small phones. */}
            <View style={styles.actions}>
              <View style={styles.actionsLeft}>
                <ReactionButton targetId={post.id} counts={post.reactions} />
                <Tap scaleTo={0.86} onPress={onOpenComments ?? open} hitSlop={8} style={styles.action} accessibilityRole="button" accessibilityLabel={`${post.commentCount} comments`}>
                  <Ionicons name="chatbubble-outline" size={20} color={colors.textSecondary} />
                  {post.commentCount ? (
                    <Text variant="label" tone="secondary" numeric>
                      {compact(post.commentCount)}
                    </Text>
                  ) : null}
                </Tap>
                <Tap scaleTo={0.86} onPress={share} hitSlop={8} style={styles.action} accessibilityRole="button" accessibilityLabel="Share post">
                  <Ionicons name="paper-plane-outline" size={20} color={colors.textSecondary} />
                </Tap>
              </View>
              {saving ? (
                <Text variant="caption" tone="accent" numeric>
                  {savePct > 0 ? `Saving ${savePct}%` : 'Saving…'}
                </Text>
              ) : null}
              <Tap scaleTo={0.86} onPress={save} hitSlop={8} style={styles.action} accessibilityRole="button" accessibilityLabel={saved ? 'Remove bookmark' : 'Bookmark post'} accessibilityState={{ selected: saved }}>
                <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={saved ? colors.textPrimary : colors.textSecondary} />
              </Tap>
            </View>
          </View>
        </View>
      </View>
      <Sheet visible={menu} onClose={() => setMenu(false)} title={author ? `${TYPE_LABEL[post.type]} by ${author.displayName}` : TYPE_LABEL[post.type]}>
        <SheetRow
          icon={saved ? 'bookmark' : 'bookmark-outline'}
          label={saved ? 'Remove from Saved' : 'Save'}
          onPress={() => {
            setMenu(false);
            save();
          }}
        />
        <SheetRow
          icon="share-outline"
          label="Share"
          onPress={() => {
            setMenu(false);
            share();
          }}
        />
        <SheetRow
          icon={hasVideoOrOst ? 'videocam-outline' : 'camera-outline'}
          label={hasVideoOrOst ? 'Save as video' : 'Save as image'}
          detail={
            post.video
              ? 'A branded video card of this post'
              : ost?.previewUrl
                ? 'A branded video card with soundtrack audio'
                : 'A clean picture of this post'
          }
          onPress={() => {
            setMenu(false);
            setSnapshotOpen(true);
          }}
        />
        {(post.video || post.images?.length) ? (
          <SheetRow
            icon="download-outline"
            label="Download"
            detail={post.video ? 'Video to your device' : 'Image to your photos'}
            onPress={() => {
              setMenu(false);
              download();
            }}
          />
        ) : null}
        <SheetRow
          icon="link-outline"
          label="Copy link"
          onPress={async () => {
            setMenu(false);
            await Clipboard.setStringAsync(`https://hallyu.app/p/${post.id}`).catch(() => {});
            toast.show('Link copied');
          }}
        />
        {drama ? (
          <SheetRow
            icon="film-outline"
            label={`Go to ${drama.title}`}
            onPress={() => {
              setMenu(false);
              router.push(`/drama/${drama.id}`);
            }}
          />
        ) : null}
        {isMine ? (
          <>
            {Date.now() - new Date(post.createdAt).getTime() < 15 * 60_000 ? (
              <SheetRow
                icon="create-outline"
                label="Edit"
                detail="Within 15 minutes of posting"
                onPress={() => {
                  setMenu(false);
                  router.push({ pathname: '/create/[type]', params: { type: post.type, editId: post.id } });
                }}
              />
            ) : null}
            <SheetRow
              icon="trash-outline"
              label="Delete"
              tone="danger"
              onPress={() => {
                setMenu(false);
                dispatch({ type: 'deletePost', id: post.id });
                toast.show({ message: 'Post deleted' });
              }}
            />
          </>
        ) : (
          <>
            <SheetRow
              icon="volume-mute-outline"
              label={`Mute @${author?.handle}`}
              detail="Hide their posts from your feeds"
              onPress={() =>
                require('mute people', () => {
                  setMenu(false);
                  dispatch({ type: 'muteUser', userId: post.authorId, on: true });
                  toast.show({ message: `Muted @${author?.handle}`, actionLabel: 'Undo', onAction: () => dispatch({ type: 'muteUser', userId: post.authorId, on: false }) });
                })
              }
            />
            {drama ? (
              <SheetRow
                icon="eye-off-outline"
                label={`Mute ${drama.title}`}
                detail="Hide posts about this drama"
                onPress={() =>
                  require('mute dramas', () => {
                    setMenu(false);
                    dispatch({ type: 'muteDrama', dramaId: drama.id, on: true });
                    toast.show({ message: `Muted ${drama.title}`, actionLabel: 'Undo', onAction: () => dispatch({ type: 'muteDrama', dramaId: drama.id, on: false }) });
                  })
                }
              />
            ) : null}
            <SheetRow
              icon="flag-outline"
              label="Report"
              detail="Unmarked spoiler, harassment, spam…"
              onPress={() => {
                setMenu(false);
                router.push({ pathname: '/report', params: { targetId: post.id, kind: 'post' } });
              }}
            />
            <SheetRow
              icon="ban-outline"
              label={`Block @${author?.handle}`}
              tone="danger"
              onPress={() =>
                require('block people', () => {
                  setMenu(false);
                  dispatch({ type: 'block', userId: post.authorId, on: true });
                  toast.show({ message: `Blocked @${author?.handle}. You won't see each other.`, actionLabel: 'Undo', onAction: () => dispatch({ type: 'block', userId: post.authorId, on: false }) });
                })
              }
            />
          </>
        )}
      </Sheet>
      <PostSnapshotSheet visible={snapshotOpen} onClose={() => setSnapshotOpen(false)} post={post} author={author} drama={drama} />
      <ShareCardModal
        visible={shareOpen}
        onClose={() => setShareOpen(false)}
        post={post}
        drama={drama}
        author={author}
        onSaveImage={() => setSnapshotOpen(true)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    paddingHorizontal: space.margin,
    paddingTop: space.x4,
    paddingBottom: space.x1,
    gap: space.x2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.08)',
    backgroundColor: colors.canvas,
  },
  tombstone: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingBottom: space.x4 },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: AVATAR + GUTTER - 17, marginBottom: -2 },
  row: { flexDirection: 'row', gap: GUTTER },
  avatarCol: { width: AVATAR, alignItems: 'center' },
  content: { flex: 1, minWidth: 0, gap: 9 },
  author: { flexDirection: 'row', alignItems: 'center', gap: space.x2, minHeight: 24, marginTop: -2 },
  nameRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontSize: 15, lineHeight: 20 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 1 },
  more: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: -6 },
  actionPressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  context: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
    paddingVertical: 1,
  },
  contextMain: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  kindRow: { flexDirection: 'row' },
  ratingRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  ratingBox: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    backgroundColor: colors.warmSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  reviewShowcase: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  recPairCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  recCol: {
    alignItems: 'center',
    gap: 5,
    flex: 1,
  },
  recArrow: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recSaveBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface3,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recSaveBtnOn: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  quietTopicsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 2 },
  tagRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: -4 },
  reactionSummary: { alignSelf: 'flex-start', marginBottom: -4 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2, marginTop: -4, marginLeft: -8 },
  actionsLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  action: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, minWidth: 40, paddingHorizontal: 6 },
  shortFallback: {
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    marginTop: space.x1,
  },
  shortFallbackInner: {
    padding: space.x4,
    gap: space.x3,
  },
  shortFallbackBadge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(225,29,72,0.28)',
  },
  shortFallbackCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
  },
  shortFallbackPlay: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

/** Memoised: with tracked store getters, a card re-renders only when its own data changes. */
export const PostCard = React.memo(PostCardBase);
