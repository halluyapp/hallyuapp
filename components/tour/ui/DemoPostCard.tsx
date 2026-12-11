/**
 * Presentation replica of components/feed/PostCard for the cinematic tour.
 * Same chassis (author → context → body → media → summary → actions), same tokens,
 * deterministic state driven purely by cue props — never touches the store.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { compact, seasonEpisodeLabel } from '../../../lib/format';
import { Drama } from '../../../lib/model';
import { Poster } from '../../ui/Poster';
import { Text } from '../../ui/Text';
import { DemoPost } from '../demoData';
import { AuthorLine, CueRing, ReactionSummaryRow } from './bits';
import { useReduceMotion } from '../../../lib/hooks';
import { User } from '../../../lib/model';

interface Props {
  post: DemoPost;
  author: User;
  drama?: Drama;
  detail?: boolean;
  /** Focus state: accent hairline + slight lift (the film's "look here" moment). */
  focus?: boolean;
  /** The simulated member has reacted (loved). */
  reacted?: boolean;
  reactionPressed?: boolean;
  commentPressed?: boolean;
  /** An extra simulated comment landed on this post. */
  extraComment?: boolean;
  /** Slide in from below (a freshly published post landing in the feed). */
  enterRise?: boolean;
}

export function DemoPostCard({
  post,
  author,
  drama,
  detail,
  focus,
  reacted,
  reactionPressed,
  commentPressed,
  extraComment,
  enterRise,
}: Props) {
  const reduce = useReduceMotion();
  const loved = post.reactions.loved + (reacted ? 1 : 0);
  const comments = post.commentCount + (extraComment ? 1 : 0);

  const rise = useRef(new Animated.Value(reduce || !enterRise ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) {
      rise.setValue(1);
      return;
    }
    Animated.timing(rise, {
      toValue: 1,
      duration: enterRise ? 420 : 320,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [rise, reduce, enterRise]);

  // Focus pull: smooth accent hairline + lift when the film points at this card.
  const focusV = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(focusV, {
      toValue: focus ? 1 : 0,
      duration: reduce ? 0 : 450,
      easing: Easing.out(Easing.cubic),
      // JS driver: borderColor interpolation is not supported by the native driver.
      useNativeDriver: false,
    }).start();
  }, [focus, focusV, reduce]);
  const scale = focusV.interpolate({ inputRange: [0, 1], outputRange: [1, 1.02] });
  const borderColor = focusV.interpolate({
    inputRange: [0, 1],
    outputRange: [colors.borderSubtle, colors.accent],
  });

  return (
    <Animated.View
      style={[
        styles.card,
        { borderColor: borderColor, transform: [{ scale }], opacity: rise, marginTop: enterRise ? rise.interpolate({ inputRange: [0, 1], outputRange: [-24, 0] }) : undefined },
      ]}
    >
      {/* Author */}
      <View style={styles.author}>
        <AuthorLine name={author.displayName} handle={author.handle} createdAt={post.createdAt} badge={post.type === 'discussion' ? 'OP' : undefined} />
        <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
      </View>

      {/* Context strip: world · title · episode */}
      {drama ? (
        <View style={styles.context}>
          <Poster drama={drama} width={26} rounded={4} />
          <Text variant="caption" tone="secondary" numberOfLines={1}>
            {worldOf(drama)}
          </Text>
          <Text variant="caption" tone="tertiary">·</Text>
          <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
            {drama.title}
          </Text>
          {post.context.episode ? (
            <View style={styles.epChip}>
              <Text variant="caption" tone="accent" numeric>
                {seasonEpisodeLabel(post.context.season, post.context.episode, 1)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Discussion title */}
      {post.type === 'discussion' && post.title ? (
        <Text variant="titleSmall">{post.title}</Text>
      ) : null}

      {/* Body */}
      <Text variant={detail ? 'bodyLarge' : 'body'} style={styles.body} numberOfLines={detail ? undefined : 6}>
        {post.body}
      </Text>

      {/* Media */}
      {post.images?.length ? (
        <Image source={post.images[0] as number} style={styles.media} contentFit="cover" transition={200} />
      ) : null}

      {/* Hashtags */}
      {post.hashtags.length ? (
        <View style={styles.tagRow}>
          {post.hashtags.slice(0, 4).map((t) => (
            <Text key={t} variant="caption" tone="accent">
              #{t}
            </Text>
          ))}
        </View>
      ) : null}

      <ReactionSummaryRow counts={{ ...post.reactions, loved }} />

      {/* Actions */}
      <View style={styles.actions}>
        <View style={styles.actionWrap}>
          <CueRing show={!!reactionPressed} color={colors.reaction.loved} />
          <View style={styles.action}>
            <Ionicons name={reacted ? 'heart' : 'heart-outline'} size={19} color={reacted ? colors.reaction.loved : colors.textSecondary} />
            <Text variant="label" tone={reacted ? 'primary' : 'secondary'} numeric>
              {compact(loved)}
            </Text>
          </View>
        </View>
        <View style={styles.actionWrap}>
          <CueRing show={!!commentPressed} />
          <View style={styles.action}>
            <Ionicons name="chatbubble-outline" size={18} color={colors.textSecondary} />
            <Text variant="label" tone="secondary" numeric>
              {compact(comments)}
            </Text>
          </View>
        </View>
        <View style={styles.action}>
          <Ionicons name="bookmark-outline" size={18} color={colors.textSecondary} />
        </View>
        <View style={styles.action}>
          <Ionicons name="camera-outline" size={19} color={colors.textSecondary} />
        </View>
      </View>
    </Animated.View>
  );
}

function worldOf(d: Drama): string {
  // Mirrors lib/fandoms' label vocabulary without importing the format inference chain.
  const t = d.id.includes('crash') || d.id.includes('glory') || d.id.includes('goblin') || d.id.includes('proposal') || d.id.includes('alchemy')
    ? 'K-Drama'
    : d.id.includes('fairy')
      ? 'C-Drama'
      : d.id.includes('jujutsu')
        ? 'Anime'
        : 'Hollywood';
  return t;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.x4,
    gap: space.x3,
    marginBottom: space.x3,
  },
  author: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  context: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  epChip: { backgroundColor: colors.accentSoft, borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 1 },
  body: { color: colors.textPrimary },
  media: { width: '100%', aspectRatio: 1.15, borderRadius: radius.md, backgroundColor: colors.surface2 },
  tagRow: { flexDirection: 'row', gap: space.x3, flexWrap: 'wrap' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.x5 },
  actionWrap: { position: 'relative' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
