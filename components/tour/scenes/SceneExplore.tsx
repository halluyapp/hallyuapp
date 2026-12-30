import type { ComponentRef } from 'react';
/**
 * SCENE 07 — EXPLORE AND DISCOVER.
 * The real Explore screen (worlds, poster rails) → live search for a real title →
 * the Drama Hub with its Follow control and episode list. Real titles and real local
 * artwork only — no invented rankings, ratings, or air dates.
 */
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, sizes, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { Chip } from '../../ui/Chip';
import { Poster } from '../../ui/Poster';
import { SearchField } from '../../search/SearchField';
import { SectionHeader } from '../../ui/Section';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { DEMO_DRAMAS, goblinDrama, proposalDrama } from '../demoData';
import { clamp01, easeInOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, cueWindow, useTypedText } from '../ui/bits';

const band = (t: number, a: number, b: number, c: number, d: number) =>
  clamp01(progress(t, a, b)) * (1 - clamp01(progress(t, c, d)));

export function SceneExplore() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const exploreOpacity = 1 - clamp01(progress(local, 2_300, 2_620));
  const searchOpacity = band(local, 2_300, 2_620, 4_800, 5_180);
  const dramaOpacity = clamp01(progress(local, 4_800, 5_180));

  const scrollA = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollC = useRef<ComponentRef<typeof ScrollView>>(null);
  const query = useTypedText('goblin', 2_500, 3_400);

  const followed = on('follow');
  const episodesTab = on('episodes');
  const tapSearch = cueWindow(local, 1_800, 900);
  const tapResult = cueWindow(local, 4_800, 900);
  const tapFollow = cueWindow(local, 7_200, 900);

  useTourFrame((t) => {
    scrollA.current?.scrollTo({ y: easeInOutCubic(progress(t, 700, 4_400)) * 430, animated: false });
    scrollC.current?.scrollTo({ y: easeInOutCubic(progress(t, 10_000, 14_400)) * 360, animated: false });
    if (reduceMotion) {
      scrollA.current?.scrollTo({ y: 0, animated: false });
      scrollC.current?.scrollTo({ y: 0, animated: false });
    }
  });

  const rails = [
    { eyebrow: 'Trending', title: 'Everyone’s talking about', items: DEMO_DRAMAS.slice(0, 5) },
    { eyebrow: 'Across four worlds', title: 'Fresh from the community', items: [proposalDrama, goblinDrama, ...DEMO_DRAMAS.slice(5, 8)] },
  ];

  return (
    <View style={styles.root}>
      {/* ── Explore ──────────────────────────────────────────────────── */}
      {exploreOpacity > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: exploreOpacity }]}>
          <TopBar mode="root" title="Explore" large />
          <ScrollView ref={scrollA} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            <View style={styles.searchWrap}>
              <View>
                <CueRing show={tapSearch} />
                <SearchField asButton placeholder="Films, series, anime, actors, people…" />
              </View>
            </View>

            <SectionHeader
              eyebrow="Discover"
              title="Four worlds, one community"
              subtitle="Hallyu shows you all four at once. Step into one when that is what you want."
            />
            <View style={styles.worldGrid}>
              {FANDOMS.map((f) => (
                <View key={f.id} style={[styles.worldCard, { borderColor: f.tint }]}>
                  <Text style={{ fontSize: 17 }}>{f.flag}</Text>
                  <View style={{ marginTop: 'auto' }}>
                    <Text variant="label">{f.short}</Text>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>{f.home}</Text>
                  </View>
                </View>
              ))}
            </View>

            {rails.map((r) => (
              <View key={r.title}>
                <SectionHeader eyebrow={r.eyebrow} title={r.title} />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
                  {r.items.map((d) => (
                    <View key={d.id} style={{ gap: 6 }}>
                      <Poster drama={d} width={sizes.poster.m} />
                      <Text variant="caption" numberOfLines={1} style={{ maxWidth: sizes.poster.m }}>{d.title}</Text>
                      <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ maxWidth: sizes.poster.m }}>
                        {`${d.year} · ${d.genres[0] ?? ''}`}
                      </Text>
                    </View>
                  ))}
                </ScrollView>
              </View>
            ))}
            <View style={{ height: space.x12 }} />
          </ScrollView>
        </Animated.View>
      ) : null}

      {/* ── Search ───────────────────────────────────────────────────── */}
      {searchOpacity > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: searchOpacity }]}>
          <TopBar mode="stack" title="Search" />
          <View style={styles.searchFieldWrap}>
            <SearchField value={query} onChangeText={() => {}} placeholder="Films, series, anime, actors, people…" />
          </View>
          {on('results') ? (
            <View style={styles.results}>
              <Text variant="overline" tone="secondary" style={{ marginBottom: space.x2 }}>TITLES</Text>
              <View>
                <CueRing show={tapResult} />
                <View style={styles.resultRow}>
                  <Poster drama={goblinDrama} width={52} rounded={6} />
                  <View style={{ flex: 1 }}>
                    <Text variant="titleSmall">{goblinDrama.title}</Text>
                    <Text variant="caption" tone="secondary">{`2016 · ${goblinDrama.genres.join(' · ')} · ${goblinDrama.episodeCount} episodes`}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </View>
              </View>
              <View style={styles.resultRow}>
                <Poster drama={proposalDrama} width={52} rounded={6} />
                <View style={{ flex: 1 }}>
                  <Text variant="titleSmall">{proposalDrama.title}</Text>
                  <Text variant="caption" tone="secondary">{`2022 · ${proposalDrama.genres.join(' · ')} · ${proposalDrama.episodeCount} episodes`}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
              </View>
            </View>
          ) : (
            <View style={styles.results}>
              <Text variant="overline" tone="secondary" style={{ marginBottom: space.x2 }}>RECENT</Text>
              <View style={styles.recentRow}>
                <Ionicons name="time-outline" size={15} color={colors.textTertiary} />
                <Text variant="bodySmall" tone="secondary">crash landing</Text>
              </View>
              <View style={styles.recentRow}>
                <Ionicons name="time-outline" size={15} color={colors.textTertiary} />
                <Text variant="bodySmall" tone="secondary">the glory</Text>
              </View>
            </View>
          )}
        </Animated.View>
      ) : null}

      {/* ── Drama Hub ────────────────────────────────────────────────── */}
      {dramaOpacity > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: dramaOpacity }]}>
          <TopBar mode="stack" title="Drama" />
          <ScrollView ref={scrollC} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
            <LinearGradient colors={['#231016', colors.canvas]} style={styles.hero}>
              <Poster drama={goblinDrama} width={116} rounded={radius.md} />
              <View style={{ flex: 1, gap: 6 }}>
                <Text variant="titleLarge">{goblinDrama.title}</Text>
                <Text variant="caption" tone="secondary">2016 · Fantasy · Romance</Text>
                <Text variant="caption" tone="tertiary">16 episodes · 1 season</Text>
                <View style={styles.heroChips}>
                  <Chip label="K-Drama" size="sm" tone="warm" />
                  <Chip label="Completed" size="sm" />
                </View>
              </View>
            </LinearGradient>

            <View style={styles.followRow}>
              <View style={{ flex: 1 }}>
                <CueRing show={tapFollow} />
                <View style={[styles.followBtn, followed && styles.followBtnOn]}>
                  {followed ? <Ionicons name="checkmark" size={15} color={colors.textPrimary} /> : null}
                  <Text variant="button" style={{ color: followed ? colors.textPrimary : colors.onAccent }}>
                    {followed ? 'Following' : 'Follow'}
                  </Text>
                </View>
              </View>
              <View style={styles.bellBtn}>
                <Ionicons name="notifications-outline" size={18} color={followed ? colors.accentText : colors.textSecondary} />
              </View>
            </View>

            <Text variant="body" tone="secondary" style={styles.synopsis}>
              {goblinDrama.synopsis}
            </Text>

            <View style={styles.tabs}>
              <View style={[styles.tab, !episodesTab && styles.tabOn]}>
                <Text variant="label" style={{ color: !episodesTab ? colors.textPrimary : colors.textSecondary }}>Overview</Text>
              </View>
              <View style={[styles.tab, episodesTab && styles.tabOn]}>
                <Text variant="label" style={{ color: episodesTab ? colors.textPrimary : colors.textSecondary }}>Episodes</Text>
              </View>
              <View style={styles.tab}>
                <Text variant="label" tone="secondary">Community</Text>
              </View>
            </View>

            {!episodesTab ? (
              <View style={{ gap: space.x3 }}>
                <SectionHeader eyebrow="Cast" title="Who’s in it" />
                <View style={styles.castRow}>
                  {['Gong Yoo', 'Kim Go-eun', 'Lee Dong-wook'].map((n) => (
                    <View key={n} style={styles.castCard}>
                      <View style={styles.castFace}>
                        <Ionicons name="person" size={20} color={colors.textSecondary} />
                      </View>
                      <Text variant="caption" numberOfLines={1}>{n}</Text>
                    </View>
                  ))}
                </View>
                <SectionHeader eyebrow="Community" title="Top conversations" />
                <View style={styles.threadCard}>
                  <Text variant="label">The immortal ending, explained</Text>
                  <Text variant="caption" tone="secondary">42 replies · spoiler-shielded</Text>
                </View>
              </View>
            ) : (
              <View style={{ gap: space.x1 }}>
                <SectionHeader eyebrow="Season 1" title="Episodes" subtitle="16 episodes · mark what you’ve watched" />
                {Array.from({ length: 12 }, (_, i) => (
                  <View key={i} style={[styles.epRow, i === 11 && styles.epRowActive]}>
                    <View style={[styles.epNum, i < 11 && styles.epNumWatched]}>
                      {i < 11 ? (
                        <Ionicons name="checkmark" size={16} color={colors.success} />
                      ) : (
                        <Text variant="label" tone="secondary" numeric>{i + 1}</Text>
                      )}
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="label">Episode {i + 1}</Text>
                      <Text variant="caption" tone="tertiary">
                        {i === 11 ? 'Where you are · conversation open' : 'Watched'}
                      </Text>
                    </View>
                    <Ionicons name="chatbubble-outline" size={15} color={i === 11 ? colors.accentText : colors.textTertiary} />
                  </View>
                ))}
                <View style={styles.threadCard}>
                  <Text variant="label">Episode 12 · the rooftop scene</Text>
                  <Text variant="caption" tone="secondary">Live conversation · the whole fandom is here</Text>
                </View>
              </View>
            )}
            <View style={{ height: space.x12 }} />
          </ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  layer: { backgroundColor: colors.canvas },
  list: { paddingHorizontal: space.margin, paddingTop: space.x2, paddingBottom: space.x12 },
  searchWrap: { marginBottom: space.x4 },
  searchFieldWrap: { paddingHorizontal: space.margin, marginBottom: space.x3 },
  worldGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.gutter, marginBottom: space.x4 },
  worldCard: {
    width: '47.5%',
    flexGrow: 1,
    minHeight: 84,
    borderRadius: radius.lg,
    borderWidth: 1,
    padding: space.x3,
    backgroundColor: colors.surface1,
    justifyContent: 'space-between',
  },
  rail: { gap: space.x3, paddingBottom: space.x4, paddingRight: space.margin },
  results: { paddingHorizontal: space.margin },
  resultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  recentRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingVertical: space.x2 },
  hero: {
    flexDirection: 'row',
    gap: space.x4,
    borderRadius: radius.lg,
    padding: space.x4,
    marginBottom: space.x4,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  heroChips: { flexDirection: 'row', gap: space.x2, marginTop: 4 },
  followRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3, marginBottom: space.x4 },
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
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  synopsis: { marginBottom: space.x4 },
  tabs: {
    flexDirection: 'row',
    gap: space.x5,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    marginBottom: space.x4,
  },
  tab: { paddingBottom: space.x2, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabOn: { borderBottomColor: colors.accent },
  castRow: { flexDirection: 'row', gap: space.x3, marginBottom: space.x2 },
  castCard: { flex: 1, alignItems: 'center', gap: 6 },
  castFace: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  threadCard: {
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x4,
    gap: 4,
  },
  epRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x3,
    paddingHorizontal: space.x2,
    borderRadius: radius.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  epRowActive: { backgroundColor: colors.surface1, borderBottomColor: 'transparent' },
  epNum: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  epNumWatched: { backgroundColor: colors.surface1 },
});
