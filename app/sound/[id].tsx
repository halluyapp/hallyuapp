import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { PostCard } from '../../components/feed/PostCard';
import { SoundtrackPill } from '../../components/feed/SoundtrackPill';
import { Button } from '../../components/ui/Button';
import { Screen } from '../../components/ui/Screen';
import { EmptyState } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { colors, fonts, radius, space } from '../../constants/theme';
import {
  extractOstFromBody,
  formatTrackDuration,
  getFavoriteTracks,
  parseOstParam,
  serializeOstParam,
  toggleFavoriteTrack,
} from '../../lib/api/ost';
import { haptic, useApp } from '../../lib/hooks';

/**
 * Sound Page — shows a track's artwork, length/trim badge, live playback, remix buttons
 * ("Use in Post", "Open in Hallyu Cut"), and every community post set to this sound.
 */
export default function SoundPage() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; ost?: string }>();
  const { state } = useApp();
  const [favorited, setFavorited] = useState(false);

  const track = useMemo(() => {
    const fromParam = parseOstParam(params.ost);
    if (fromParam) return fromParam;
    for (const p of state.posts) {
      const { ost } = extractOstFromBody(p.body);
      if (ost && (ost.id === params.id || encodeURIComponent(ost.id) === params.id)) return ost;
    }
    return null;
  }, [params.ost, params.id, state.posts]);

  const matchingPosts = useMemo(() => {
    if (!track) return [];
    return state.posts.filter((p) => {
      const { ost } = extractOstFromBody(p.body);
      return ost && (ost.id === track.id || (ost.title === track.title && ost.artist === track.artist));
    });
  }, [state.posts, track]);

  useEffect(() => {
    if (!track) return;
    void getFavoriteTracks().then((list) => setFavorited(list.some((f) => f.id === track.id)));
  }, [track]);

  const toggleFav = async () => {
    if (!track) return;
    haptic.select();
    const list = await toggleFavoriteTrack(track);
    setFavorited(list.some((f) => f.id === track.id));
  };

  if (!track) {
    return (
      <Screen>
        <TopBar title="Sound" />
        <EmptyState
          icon="musical-notes-outline"
          title="Sound not found"
          body="Pick any song from Hallyu's Music Library when creating a post or edit."
          actionLabel="Explore feed"
          onAction={() => router.replace('/(tabs)')}
        />
      </Screen>
    );
  }

  const ostParam = serializeOstParam(track);

  return (
    <Screen>
      <TopBar
        title="Sound"
        right={
          <Pressable onPress={() => void toggleFav()} hitSlop={8} accessibilityRole="button" accessibilityLabel={favorited ? 'Unsave sound' : 'Save sound'}>
            <Ionicons name={favorited ? 'heart' : 'heart-outline'} size={22} color={favorited ? colors.accent : colors.textPrimary} />
          </Pressable>
        }
      />
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.coverWrap}>
            {track.artworkUrl ? (
              <ExpoImage source={{ uri: track.artworkUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <Ionicons name="musical-notes" size={38} color={colors.accent} />
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="title" style={{ fontFamily: fonts.bold }} numberOfLines={2}>
              {track.title}
            </Text>
            <Text variant="label" tone="secondary" numberOfLines={1}>
              {track.artist}
            </Text>
            <Text variant="caption" tone="tertiary">
              {track.fullLength ? 'Full length' : 'Preview'} · {formatTrackDuration(track.durationSec ?? 30)}
              {track.genre ? ` · ${track.genre}` : ''}
              {` · ${matchingPosts.length} ${matchingPosts.length === 1 ? 'post' : 'posts'}`}
            </Text>
          </View>
        </View>

        <SoundtrackPill track={track} compact />

        <View style={styles.ctaRow}>
          <Button
            label="Use in Post"
            icon="create-outline"
            style={{ flex: 1 }}
            onPress={() => {
              haptic.light();
              router.push({ pathname: '/create/[type]', params: { type: 'post', ost: ostParam } });
            }}
          />
          <Button
            label="Hallyu Cut"
            icon="film-outline"
            variant="secondary"
            style={{ flex: 1 }}
            onPress={() => {
              haptic.light();
              router.push({ pathname: '/cut', params: { ost: ostParam } });
            }}
          />
        </View>

        <View style={styles.sectionHeader}>
          <Text variant="titleSmall">Posts using this sound</Text>
          <Text variant="caption" tone="tertiary" numeric>{matchingPosts.length}</Text>
        </View>

        {matchingPosts.length === 0 ? (
          <View style={styles.emptyCard}>
            <Text variant="bodySmall" tone="secondary">
              Be the first creator on Hallyu to cut an edit or share a reaction with this sound.
            </Text>
          </View>
        ) : (
          <View style={{ gap: space.x3 }}>
            {matchingPosts.map((p) => (
              <PostCard key={p.id} post={p} />
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: {
    padding: space.margin,
    gap: space.x4,
    paddingBottom: 80,
  },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x4,
  },
  coverWrap: {
    width: 88,
    height: 88,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctaRow: {
    flexDirection: 'row',
    gap: space.x2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: space.x2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  emptyCard: {
    padding: space.x4,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
});
