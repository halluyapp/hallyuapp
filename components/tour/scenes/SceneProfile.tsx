import type { ComponentRef } from 'react';
/**
 * SCENE 08 — PROFILES AND CONNECTIONS.
 * A real member profile as others see it: hero, identity, bio, stats, Top 4 favorites,
 * tabbed posts — then the Follow and Message connection controls doing their job.
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { compact } from '../../../lib/format';
import { Avatar } from '../../ui/Avatar';
import { Poster } from '../../ui/Poster';
import { Segmented } from '../../ui/Segmented';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { DEMO_POSTS, dramaById, userByHandle } from '../demoData';
import { easeInOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, cueWindow } from '../ui/bits';
import { DemoPostCard } from '../ui/DemoPostCard';

const SOOJIN = userByHandle('soojin');

export function SceneProfile() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const followed = on('follow');
  const tapFollow = cueWindow(local, 6_000, 900);
  const tapMessage = cueWindow(local, 7_600, 900);

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useTourFrame((t) => {
    const y = easeInOutCubic(progress(t, 1_200, 5_200)) * 470;
    scrollRef.current?.scrollTo({ y: reduceMotion ? 0 : y, animated: false });
  });

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title={`@${SOOJIN.handle}`} />

      <ScrollView ref={scrollRef} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {/* Hero */}
        <LinearGradient colors={['#2A1218', '#160A0E', colors.canvas]} style={styles.hero} />

        <View style={styles.identity}>
          <View style={styles.avatarRing}>
            <Avatar name={SOOJIN.displayName} size={88} />
          </View>

          <View style={styles.nameRow}>
            <Text variant="titleLarge">{SOOJIN.displayName}</Text>
            <View style={styles.earlyBadge}>
              <Ionicons name="sparkles" size={11} color={colors.warm} />
              <Text variant="caption" style={{ color: colors.warm, fontFamily: 'Pretendard-Bold' }}>Early member</Text>
            </View>
          </View>
          <Text variant="caption" tone="secondary">{`@${SOOJIN.handle} · Joined 2024`}</Text>

          <View style={styles.stats}>
            <View style={styles.stat}>
              <Text variant="titleSmall" numeric>{compact(SOOJIN.followers)}</Text>
              <Text variant="caption" tone="secondary">followers</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text variant="titleSmall" numeric>{compact(SOOJIN.following)}</Text>
              <Text variant="caption" tone="secondary">following</Text>
            </View>
          </View>

          <Text variant="body" style={styles.bio}>{SOOJIN.bio}</Text>
          <Text variant="caption" tone="accent">🇰🇷 K-Drama · 🇨🇳 C-Drama</Text>

          {/* Connection controls */}
          <View style={styles.actions}>
            <View style={{ flex: 1 }}>
              <CueRing show={tapFollow} />
              <View style={[styles.followBtn, followed && styles.followBtnOn]}>
                {followed ? <Ionicons name="checkmark" size={15} color={colors.textPrimary} /> : null}
                <Text variant="button" style={{ color: followed ? colors.textPrimary : colors.onAccent }}>
                  {followed ? 'Following' : 'Follow'}
                </Text>
              </View>
            </View>
            <View>
              <CueRing show={tapMessage} />
              <View style={[styles.msgBtn, tapMessage && { borderColor: colors.accent }]}>
                <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.textPrimary} />
              </View>
            </View>
            <View style={styles.msgBtn}>
              <Ionicons name="share-social-outline" size={18} color={colors.textPrimary} />
            </View>
          </View>
        </View>

        {/* Top 4 all-time favorites */}
        <View style={styles.top4}>
          <Text variant="overline" tone="secondary" style={{ marginBottom: space.x2 }}>TOP 4 ALL-TIME</Text>
          <View style={styles.top4Row}>
            {SOOJIN.favoriteDramaIds.slice(0, 4).map((id) => (
              <Poster key={id} drama={dramaById(id)} width={70} />
            ))}
          </View>
        </View>

        <Segmented
          items={[
            { key: 'posts', label: 'Posts' },
            { key: 'shorts', label: 'Shorts' },
            { key: 'reviews', label: 'Reviews' },
            { key: 'collections', label: 'Collections' },
          ]}
          value="posts"
          onChange={() => {}}
          style={{ marginBottom: space.x3 }}
        />

        <DemoPostCard post={DEMO_POSTS[0]!} author={SOOJIN} drama={dramaById('crash-landing-on-you')} />
        <DemoPostCard post={{ ...DEMO_POSTS[1]!, authorId: SOOJIN.id }} author={SOOJIN} drama={dramaById('goblin')} />

        <View style={{ height: space.x12 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  list: { paddingBottom: space.x12 },
  hero: { height: 132, width: '100%' },
  identity: { paddingHorizontal: space.margin, marginTop: -44, gap: 6, alignItems: 'flex-start' },
  avatarRing: {
    borderRadius: 50,
    borderWidth: 4,
    borderColor: colors.canvas,
    backgroundColor: colors.canvas,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x2 },
  earlyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.warmSoft,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stats: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x4,
    marginTop: space.x2,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: space.x5,
    paddingVertical: space.x3,
    alignSelf: 'stretch',
  },
  stat: { alignItems: 'center', gap: 1, flex: 1 },
  statDivider: { width: 1, height: 28, backgroundColor: colors.borderSubtle },
  bio: { marginTop: space.x3 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x4, alignSelf: 'stretch' },
  followBtn: {
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  followBtnOn: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong },
  msgBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  top4: { paddingHorizontal: space.margin, marginTop: space.x5 },
  top4Row: { flexDirection: 'row', gap: space.x2 },
});
