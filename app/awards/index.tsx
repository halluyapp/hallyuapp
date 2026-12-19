/**
 * Hallyu Awards — the event home. Poster hero with live stage + countdown, the stage timeline,
 * explicit world-choice ballot gating, categories grouped by tier as responsive desktop grids or
 * mobile poster rails, the ceremony card and the Hall of Fame.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Skeleton, Text, TopBar } from '../../components/ui';
import { AwardsEmpty, shareAwardsUrl } from '../../components/awards/kit';
import {
  BallotProgress, CategoryPosterCard, EventHero, Eyebrow, GOLD, GOLD_SOFT, Reveal, SectionTitle, Serif, StageTimeline, WorldSwitcher,
} from '../../components/awards/event';
import { MotionAdsModal } from '../../components/promo/MotionAdsModal';
import {
  AWARDS_WORLDS, filterCategoriesByWorld, formatWAT, worldMeta, type AwardsWorldFilter,
} from '../../constants/awards';
import { palette, radius, space } from '../../constants/theme';
import {
  AWARD_TIERS, awardImageUrl, awardsPaths, awardsShareUrl, eventStage, fetchAwardsEvent, fetchMyBallot,
  type AwardsEvent, type MyBallot,
} from '../../lib/api/awards';
import {
  readStoredAwardsWorld,
  readStoredAwardsWorldSync,
  writeStoredAwardsWorld,
} from '../../lib/awardsStorage';
import { useAuth } from '../../lib/auth';
import { haptic, useApp } from '../../lib/hooks';
import { hasAdminAccess } from '../../lib/roles';

export default function AwardsHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const auth = useAuth();
  const { me } = useApp();
  const signedIn = Boolean(auth.user) && auth.status === 'signedIn';
  const isAdmin = hasAdminAccess(me?.role);

  const [event, setEvent] = useState<AwardsEvent | null>(null);
  const [ballot, setBallot] = useState<MyBallot>({ today: {}, total: {} });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { world: worldParam } = useLocalSearchParams<{ world?: string }>();
  const linkedWorld = worldParam === 'K' || worldParam === 'C' || worldParam === 'J' || worldParam === 'B' ? worldParam : null;
  const [worldFilter, setWorldFilter] = useState<AwardsWorldFilter>(() => linkedWorld ?? readStoredAwardsWorldSync() ?? 'all');
  const [worldChoiceSet, setWorldChoiceSet] = useState<boolean>(() => linkedWorld !== null || readStoredAwardsWorldSync() !== null);
  const [chooseWorldOpen, setChooseWorldOpen] = useState(false);
  const [adsOpen, setAdsOpen] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    void readStoredAwardsWorld().then((stored) => {
      if (stored) {
        setWorldFilter(stored);
        setWorldChoiceSet(true);
      }
    });
  }, []);

  const load = useCallback(async () => {
    try {
      setError(null);
      const [ev, b] = await Promise.all([fetchAwardsEvent(), fetchMyBallot(signedIn)]);
      setEvent(ev);
      setBallot(b);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the awards right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [signedIn]);

  // Load on focus; refresh ballot + leaders when coming back from a category.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const edition = event?.edition ?? null;
  const stage = eventStage(edition);
  const categories = useMemo(() => event?.categories ?? [], [event]);
  const worldCounts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const w of ['K', 'C', 'J', 'B', 'Global'] as const) m[w] = filterCategoriesByWorld(categories, w).length;
    return m;
  }, [categories]);
  const worldBackdrops = useMemo(() => {
    const m: Record<string, string | null> = {};
    for (const w of AWARDS_WORLDS) {
      const first = filterCategoriesByWorld(categories, w.key)[0];
      m[w.key] = first ? awardImageUrl(first.nominees[0] ?? null, 'w342') : null;
    }
    return m;
  }, [categories]);
  const filteredCategories = useMemo(
    () => filterCategoriesByWorld(categories, worldFilter),
    [categories, worldFilter],
  );
  const activeBallotCategories = useMemo(
    () => (worldChoiceSet ? filteredCategories : categories),
    [worldChoiceSet, filteredCategories, categories],
  );

  const votingOpen = stage === 'voting' || stage === 'closing';
  const votedToday = activeBallotCategories.filter((c) => ballot.today[c.id]).length;
  const nextUnvoted = activeBallotCategories.find((c) => !ballot.today[c.id] && c.status === 'open');
  const winnersList = useMemo(() => categories.filter((c) => event?.winners[c.id]), [categories, event]);
  const categoryCount = categories.length || 53;

  const gridCols = width >= 1080 ? 3 : 2;
  const gridGap = width >= 720 ? space.x4 : space.x3;
  const containerW = Math.min(width, 1180);
  const gridCardW = Math.floor((containerW - space.x4 * 2 - gridGap * (gridCols - 1)) / gridCols);
  const activeWorldLabel = worldMeta(worldFilter)?.label ?? 'All Worlds';

  const selectVotingWorld = useCallback(
    (world: AwardsWorldFilter, navigateToFirst = true) => {
      haptic.select();
      setWorldFilter(world);
      setWorldChoiceSet(true);
      setChooseWorldOpen(false);
      void writeStoredAwardsWorld(world);
      if (navigateToFirst) {
        const scoped = filterCategoriesByWorld(categories, world);
        const target = scoped.find((c) => !ballot.today[c.id] && c.status === 'open') ?? scoped.find((c) => c.status === 'open') ?? scoped[0];
        if (target) {
          router.push(awardsPaths.category(target.id, world));
        }
      }
    },
    [ballot.today, categories, router],
  );

  const primary = (() => {
    if (stage === 'live') return { label: 'Watch the ceremony live', go: () => router.push(awardsPaths.ceremony()) };
    if (stage === 'results' || stage === 'countdown') return { label: stage === 'results' ? 'See the winners' : 'Ceremony details', go: () => router.push(awardsPaths.ceremony()) };
    if (!signedIn) return { label: 'Sign in to vote', go: () => router.push('/(auth)/sign-in') };
    if (!worldChoiceSet) return { label: votedToday ? 'Continue voting' : 'Start voting', go: () => setChooseWorldOpen(true) };
    if (nextUnvoted) return { label: votedToday ? 'Continue voting' : 'Start voting', go: () => router.push(awardsPaths.category(nextUnvoted.id, worldFilter)) };
    return { label: 'All done today · Share your ballot', go: () => void shareAwardsUrl(awardsShareUrl(awardsPaths.home()), 'I just voted in the Hallyu Awards 2026. Vote for your favorites!') };
  })();

  const changeWorld = useCallback((key: AwardsWorldFilter) => {
    haptic.select();
    setWorldFilter(key);
    setWorldChoiceSet(true);
    void writeStoredAwardsWorld(key);
  }, []);

  if (loading && !event) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" transparent title="" />
        <View style={[styles.container, { padding: space.x4, gap: space.x3, marginTop: 80 }]}>
          <Skeleton height={420} radius={radius.xl} />
          <Skeleton height={96} radius={radius.xl} />
          <Skeleton height={180} radius={radius.xl} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={GOLD} />}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      >
        <EventHero
          edition={edition}
          stage={stage}
          turnout={event?.turnout ?? { votes: 0, voters: 0 }}
          primaryLabel={primary.label}
          onPrimary={primary.go}
          secondaryLabel="Share the event"
          onSecondary={() => void shareAwardsUrl(awardsShareUrl(awardsPaths.home()), 'The Hallyu Awards 2026 are live — fans decide the winners. Vote now:')}
          onPromoAds={() => setAdsOpen(true)}
          promoLabel="Watch Official Motion Ad · Cinema Reels"
          topInset={insets.top}
          scrollY={scrollY}
          awardCount={categoryCount}
        />

        <View style={styles.container}>
          {error ? (
            <View style={{ padding: space.x4 }}>
              <AwardsEmpty title="We couldn't load the awards" body={error} actionLabel="Try again" onAction={() => { setLoading(true); void load(); }} />
            </View>
          ) : null}

          {!edition && !error ? (
            <View style={{ padding: space.x4 }}>
              <AwardsEmpty title="The next awards season is being prepared" body="Nominees will be announced here first." />
            </View>
          ) : null}

          {edition ? <StageTimeline edition={edition} stage={stage} /> : null}

          {edition && votingOpen ? (
            <BallotProgress
              voted={votedToday}
              total={activeBallotCategories.length}
              signedIn={signedIn}
              worldLabel={worldChoiceSet ? activeWorldLabel : null}
              onSwitchWorld={() => setChooseWorldOpen(true)}
              onPress={
                !signedIn
                  ? () => router.push('/(auth)/sign-in')
                  : !worldChoiceSet
                    ? () => setChooseWorldOpen(true)
                    : nextUnvoted
                      ? () => router.push(awardsPaths.category(nextUnvoted.id, worldFilter))
                      : undefined
              }
            />
          ) : null}

          {signedIn && Object.keys(ballot.picks ?? ballot.today).length > 0 ? (
            <Pressable
              onPress={() => router.push(awardsPaths.myPicks())}
              accessibilityRole="button"
              accessibilityLabel="Share my picks"
              style={({ pressed }) => [styles.sharePicks, { opacity: pressed ? 0.85 : 1 }]}
            >
              <Ionicons name="share-social" size={18} color={GOLD} />
              <View style={{ flex: 1 }}>
                <Text variant="label">Share my picks</Text>
                <Text variant="caption" tone="secondary">Turn your ballot into a Story card for Instagram and WhatsApp</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={GOLD_SOFT} />
            </Pressable>
          ) : null}

          {categories.length > 0 ? (
            <WorldSwitcher
              value={worldFilter}
              onChange={changeWorld}
              counts={worldCounts}
              backdrops={worldBackdrops}
              totalCount={categories.length}
            />
          ) : null}

          {stage === 'results' || winnersList.length > 0 ? (
            <>
              <SectionTitle eyebrow="The winners" title="Hallyu Awards 2026" />
              <View style={[styles.posterGrid, { gap: gridGap }]}>
                {winnersList.map((c) => {
                  const w = event!.winners[c.id];
                  const img = awardImageUrl(w.nominee ?? null);
                  return (
                    <Pressable key={c.id} onPress={() => router.push(awardsPaths.category(c.id, worldFilter))} style={[styles.winnerCard, { width: gridCardW, height: Math.round(gridCardW * 1.18) }]}>
                      {img ? <Image source={{ uri: img }} contentFit="cover" style={StyleSheet.absoluteFill} /> : null}
                      <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.95)']} style={StyleSheet.absoluteFill} />
                      <View style={{ position: 'absolute', left: 10, right: 10, bottom: 10 }}>
                        <Ionicons name="trophy" size={14} color={GOLD} />
                        <Text variant="caption" numberOfLines={1} style={{ color: GOLD_SOFT, marginTop: 4 }}>{c.title}</Text>
                        <Text variant="titleSmall" numberOfLines={2} style={{ color: palette.white }}>{w.nominee?.display_name}</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}

          {AWARD_TIERS.map((tier) => {
            const list = filteredCategories.filter((c) => (c.tier ?? 'performance') === tier.key);
            if (list.length === 0) return null;
            return (
              <View key={tier.key}>
                <SectionTitle
                  eyebrow={tier.blurb}
                  title={tier.title}
                  right={<Text variant="caption" tone="secondary">{list.length} award{list.length === 1 ? '' : 's'}</Text>}
                />
                <View style={[styles.posterGrid, { gap: gridGap }]}>
                  {list.map((c, i) => (
                    <CategoryPosterCard
                      key={c.id}
                      index={i}
                      width={gridCardW}
                      category={c}
                      leader={event?.leaders[c.id]}
                      winner={event?.winners[c.id]}
                      votedToday={Boolean(ballot.today[c.id])}
                      onPress={() => router.push(awardsPaths.category(c.id, worldFilter))}
                    />
                  ))}
                </View>
              </View>
            );
          })}

          {edition && filteredCategories.length === 0 && categories.length > 0 ? (
            <View style={{ padding: space.x4 }}>
              <AwardsEmpty title="No awards in this world yet" body="Pick another world above to see its nominees." />
            </View>
          ) : null}

          {edition ? (
            <Pressable onPress={() => router.push(awardsPaths.ceremony())} style={styles.ceremony} accessibilityRole="button">
              <LinearGradient colors={['#2A0A12', '#120508', '#000']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Eyebrow>The ceremony</Eyebrow>
              <Serif size={26} style={{ marginTop: 6 }}>One night. {categoryCount} winners.</Serif>
              <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.75)', marginTop: space.x2 }}>
                Winners are revealed live, one award at a time, inside Hallyu. Final vote counts are locked when voting closes.
              </Text>
              <View style={styles.ceremonyMeta}>
                <Ionicons name="calendar-outline" size={14} color={GOLD} />
                <Text variant="label" style={{ color: palette.white }}>{formatWAT(edition.ceremony_at)}</Text>
              </View>
              <View style={styles.ceremonyMeta}>
                <Ionicons name="lock-closed-outline" size={14} color={GOLD} />
                <Text variant="caption" tone="secondary">Voting closes {formatWAT(edition.closes_at)}</Text>
              </View>
            </Pressable>
          ) : null}

          <View style={styles.rules}>
            <Eyebrow>How it works</Eyebrow>
            {[
              ['heart-outline', 'One vote per category, every day', 'Your votes refresh at midnight West Africa Time until voting closes.'],
              ['eye-outline', 'Vote to see the vote counts', 'Everyone can see who is leading. Live vote counts unlock once you vote in that category.'],
              ['shield-checkmark-outline', 'Fair counting', 'Only signed-in members can vote, and every vote is counted on our servers.'],
            ].map(([icon, t, b]) => (
              <View key={t} style={styles.ruleRow}>
                <View style={styles.ruleIcon}><Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={16} color={GOLD} /></View>
                <View style={{ flex: 1 }}>
                  <Text variant="label" style={{ color: palette.white }}>{t}</Text>
                  <Text variant="caption" tone="secondary">{b}</Text>
                </View>
              </View>
            ))}
          </View>

          <View style={styles.footerLinks}>
            <Pressable onPress={() => router.push(awardsPaths.hallOfFame())} style={styles.linkBtn}>
              <Ionicons name="trophy-outline" size={15} color={GOLD} />
              <Text variant="label" style={{ color: palette.white }}>Hall of Fame</Text>
            </Pressable>
            <Pressable onPress={() => setAdsOpen(true)} style={[styles.linkBtn, { borderColor: 'rgba(217,178,95,0.45)' }]}>
              <Ionicons name="videocam-outline" size={15} color={GOLD_SOFT} />
              <Text variant="label" style={{ color: GOLD_SOFT }}>Official Motion Ads</Text>
            </Pressable>
            {isAdmin ? (
              <Pressable onPress={() => router.push(awardsPaths.admin())} style={styles.linkBtn}>
                <Ionicons name="settings-outline" size={15} color={palette.gray500} />
                <Text variant="label" style={{ color: palette.gray500 }}>Event control room</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </Animated.ScrollView>

      <View style={[styles.floatingBar, { top: 0, paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title="" />
      </View>

      <Modal
        visible={chooseWorldOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setChooseWorldOpen(false)}
      >
        <View style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setChooseWorldOpen(false)} accessibilityLabel="Close voting world modal" />
          <Reveal distance={28} style={styles.modalCard}>
            <LinearGradient colors={['#24080E', '#121215', '#0B0B0D']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
            <View style={styles.modalHead}>
              <View style={{ flex: 1 }}>
                <Eyebrow>Official Ballot · 2026</Eyebrow>
                <Serif size={24} style={{ marginTop: 4 }}>Choose Your Ballot World</Serif>
                <Text variant="caption" tone="secondary" style={{ marginTop: 4 }}>
                  Pick the world you want to vote in first. You can switch anytime.
                </Text>
              </View>
              <Pressable
                onPress={() => setChooseWorldOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close dialog"
                style={styles.modalClose}
              >
                <Ionicons name="close" size={18} color={palette.white} />
              </Pressable>
            </View>

            <View style={{ gap: space.x3, marginTop: space.x4 }}>
              {(
                [
                  ...AWARDS_WORLDS.filter((w) => (worldCounts[w.key] ?? 0) > 0).map((w) => ({
                    world: w.key as AwardsWorldFilter,
                    title: w.label,
                    desc: `${worldCounts[w.key]} categories`,
                    icon: (w.key === 'K' ? 'sparkles' : w.key === 'C' ? 'flame' : w.key === 'B' ? 'heart' : 'planet') as keyof typeof Ionicons.glyphMap,
                    accent: w.accent,
                  })),
                  {
                    world: 'all' as AwardsWorldFilter,
                    title: 'Every World',
                    desc: `All ${categoryCount} categories · K-Drama, C-Drama, Anime & BL`,
                    icon: 'trophy' as keyof typeof Ionicons.glyphMap,
                    accent: GOLD_SOFT,
                  },
                ]
              ).map((item) => {
                const selected = worldChoiceSet && worldFilter === item.world;
                return (
                  <Pressable
                    key={item.world}
                    onPress={() => selectVotingWorld(item.world, true)}
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}. ${item.desc}`}
                    style={({ pressed }) => [
                      styles.modalOption,
                      selected && styles.modalOptionActive,
                      pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
                    ]}
                  >
                    <View style={[styles.modalIconWrap, { borderColor: selected ? GOLD : 'rgba(255,255,255,0.16)' }]}>
                      <Ionicons name={item.icon} size={18} color={item.accent} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="titleSmall" style={{ color: palette.white }}>{item.title}</Text>
                      <Text variant="caption" tone="secondary" style={{ marginTop: 2 }}>{item.desc}</Text>
                    </View>
                    <Ionicons name="arrow-forward" size={16} color={selected ? GOLD_SOFT : palette.gray500} />
                  </Pressable>
                );
              })}
            </View>
          </Reveal>
        </View>
      </Modal>
      <MotionAdsModal visible={adsOpen} onClose={() => setAdsOpen(false)} initialAd="awards-2026" />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center' },
  worldFilterRow: { paddingHorizontal: space.x4, gap: space.x2, marginTop: space.x4 },
  worldChip: { paddingHorizontal: 16, minHeight: 44, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: palette.ink900 },
  worldChipActive: { backgroundColor: GOLD, borderColor: GOLD },
  rail: { paddingHorizontal: space.x4, gap: space.x3 },
  posterGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.x4, gap: space.x4 },
  winnerCard: { height: 220, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: palette.ink850, borderWidth: 1, borderColor: 'rgba(217,178,95,0.5)' },
  ceremony: { margin: space.x4, marginTop: space.x8, padding: space.x5, borderRadius: radius.xl, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.35)' },
  ceremonyMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.x3 },
  rules: { marginHorizontal: space.x4, marginTop: space.x4, padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, gap: space.x3 },
  ruleRow: { flexDirection: 'row', gap: space.x3, alignItems: 'flex-start' },
  ruleIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(217,178,95,0.1)' },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, paddingHorizontal: space.x4, marginTop: space.x4 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.x4, minHeight: 44, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  floatingBar: { position: 'absolute', left: 0, right: 0 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.82)', alignItems: 'center', justifyContent: 'center', padding: space.x4 },
  modalCard: { width: '100%', maxWidth: 480, borderRadius: radius.xl, padding: space.x5, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,178,95,0.42)' },
  modalHead: { flexDirection: 'row', alignItems: 'flex-start', gap: space.x3 },
  modalClose: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' },
  modalOption: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x4, minHeight: 74, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.04)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.16)' },
  modalOptionActive: { borderColor: GOLD, backgroundColor: 'rgba(217,178,95,0.10)', borderWidth: 1.5 },
  modalIconWrap: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.45)' },
  sharePicks: { flexDirection: 'row', alignItems: 'center', gap: space.x3, marginHorizontal: space.x4, marginTop: space.x3, padding: space.x3, borderRadius: radius.lg, borderWidth: 1, borderColor: 'rgba(232,193,112,0.35)', backgroundColor: 'rgba(232,193,112,0.06)' },
});
