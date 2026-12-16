import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { FlatList, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { aspect, colors, radius, space } from '../../constants/theme';
import { normalizeMediaUrl } from '../../lib/api/client';
import { compact } from '../../lib/format';
import { useApp } from '../../lib/hooks';
import { Post } from '../../lib/model';
import { reactionTotal } from '../../lib/selectors';
import { formatShortBadge, resolveShortCoverUri } from '../../lib/shortDisplay';
import { Avatar } from '../ui/Avatar';
import { Poster } from '../ui/Poster';
import { Tap } from '../ui/Tap';
import { Text } from '../ui/Text';

interface ShortCardProps {
  post: Post;
  width?: number;
  style?: StyleProp<ViewStyle>;
}

/** 9:16 tile: video poster, drama poster, or sleek gradient backdrop, duration/Clip pill, caption, author. */
function ShortCardBase({ post, width = 132, style }: ShortCardProps) {
  const router = useRouter();
  const { getUser, getDrama, isPostVeiled } = useApp();
  const author = getUser(post.authorId);
  const drama = getDrama(post.context.dramaId);
  const veiled = isPostVeiled(post);
  const height = Math.round(width / aspect.short);
  const badgeLabel = formatShortBadge(post.video?.duration);
  const coverRaw = resolveShortCoverUri(post, drama);
  const coverUri = coverRaw ? normalizeMediaUrl(coverRaw) ?? coverRaw : null;

  return (
    <Tap onPress={() => router.push({ pathname: '/shorts', params: { id: post.id } })} accessibilityRole="button" accessibilityLabel={`Short by ${author?.displayName ?? 'member'}: ${post.body}`} style={[{ width }, style]}>
      <View style={[styles.tile, { width, height, backgroundColor: drama?.tone ?? colors.surface2 }]}>
        {drama && !post.video?.poster ? (
          <Poster drama={drama} width={width} rounded={0} style={{ height, opacity: veiled ? 0.25 : 0.9 }} />
        ) : coverUri ? (
          <Image source={{ uri: coverUri }} style={[StyleSheet.absoluteFill, { opacity: veiled ? 0.25 : 0.9 }]} contentFit="cover" transition={160} />
        ) : (
          <LinearGradient colors={['#26131D', '#121218', '#09090D']} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: veiled ? 0.25 : 1 }]}>
            <Ionicons name="film-outline" size={26} color="rgba(255,255,255,0.22)" />
          </LinearGradient>
        )}
        <View style={styles.scrim} />
        {veiled ? (
          <View style={styles.veil}>
            <Ionicons name="eye-off-outline" size={20} color={colors.textPrimary} />
            <Text variant="caption" align="center" style={{ color: colors.textPrimary }}>
              Spoiler
            </Text>
          </View>
        ) : null}
        <View style={styles.play}>
          <Ionicons name="play" size={12} color={colors.onMedia} />
          <Text variant="caption" style={{ color: colors.onMedia }} numeric>
            {badgeLabel}
          </Text>
        </View>
        <View style={styles.bottom}>
          <Text variant="label" numberOfLines={2} style={{ color: colors.onMedia }}>
            {post.body}
          </Text>
          <View style={styles.authorRow}>
            <Avatar uri={author?.avatarUrl} name={author?.displayName ?? '?'} size={18} />
            <Text variant="caption" style={{ color: colors.onMedia, flex: 1 }} numberOfLines={1}>
              {author?.displayName ?? 'Member'}
            </Text>
            <Ionicons name="heart" size={11} color={colors.onMedia} />
            <Text variant="caption" style={{ color: colors.onMedia }} numeric>
              {compact(reactionTotal(post))}
            </Text>
          </View>
        </View>
      </View>
    </Tap>
  );
}

export function ShortsRail({ posts, width = 132 }: { posts: Post[]; width?: number }) {
  return <FlatList horizontal data={posts} keyExtractor={(p) => p.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.margin, gap: space.x2 }} renderItem={({ item }) => <ShortCard post={item} width={width} />} />;
}

/** Profile grid tile (3 columns, square-ish 9:16 crop, no caption). */
export function ShortTile({ post }: { post: Post }) {
  const router = useRouter();
  const { getDrama, isPostVeiled } = useApp();
  const drama = getDrama(post.context.dramaId);
  const veiled = isPostVeiled(post);
  const coverRaw = resolveShortCoverUri(post, drama);
  const coverUri = coverRaw ? normalizeMediaUrl(coverRaw) ?? coverRaw : null;

  return (
    <Tap onPress={() => router.push({ pathname: '/shorts', params: { id: post.id } })} accessibilityRole="button" accessibilityLabel={`Short: ${post.body}`} style={{ flex: 1, aspectRatio: 3 / 4, backgroundColor: drama?.tone ?? colors.surface2, overflow: 'hidden' }}>
      {drama && !post.video?.poster ? (
        <Poster drama={drama} width={200} rounded={0} style={{ width: '100%', height: '100%', opacity: veiled ? 0.25 : 0.9 }} />
      ) : coverUri ? (
        <Image source={{ uri: coverUri }} style={[StyleSheet.absoluteFill, { opacity: veiled ? 0.25 : 0.9 }]} contentFit="cover" />
      ) : (
        <LinearGradient colors={['#26131D', '#121218', '#09090D']} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', opacity: veiled ? 0.25 : 1 }]}>
          <Ionicons name="film-outline" size={22} color="rgba(255,255,255,0.22)" />
        </LinearGradient>
      )}
      <View style={styles.play}>
        <Ionicons name="play" size={12} color={colors.onMedia} />
        <Text variant="caption" style={{ color: colors.onMedia }} numeric>
          {compact(reactionTotal(post))}
        </Text>
      </View>
      {veiled ? (
        <View style={styles.veil}>
          <Ionicons name="eye-off-outline" size={18} color={colors.textPrimary} />
        </View>
      ) : null}
    </Tap>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.md, overflow: 'hidden', justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.35)' },
  veil: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 4 },
  play: { position: 'absolute', top: 8, right: 8, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: 'rgba(0,0,0,0.5)', paddingHorizontal: 6, height: 20, borderRadius: 10 },
  bottom: { padding: space.x2, gap: 6 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
});

/** Memoised: with tracked store getters, a card re-renders only when its own data changes. */
export const ShortCard = React.memo(ShortCardBase);
