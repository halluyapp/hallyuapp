/**
 * Hallyu Awards — the event home. Poster hero with live stage + countdown, the stage timeline,
 * explicit world-choice ballot gating, categories grouped by tier as responsive desktop grids or
 * mobile poster rails, the ceremony card and the Hall of Fame.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { Skeleton, Text, TopBar } from '../../components/ui';
import { AwardsEmpty, shareAwardsUrl } from '../../components/awards/kit';
import {
  BallotProgress, CategoryPosterCard, EventHero, Eyebrow, GOLD, GOLD_SOFT, SectionTitle, Serif, StageTimeline,
} from '../../components/awards/event';
import {
  filterCategoriesByWorld, formatWAT, type AwardsWorldFilter,
} from '../../constants/awards';
import { fonts, palette, radius, space } from '../../constants/theme';
import {
  AWARD_TIERS, awardImageUrl, awardsPaths, awardsShareUrl, eventStage, fetchAwardsEvent, fetchMyBallot,
  type AwardsEvent, type MyBallot,
} from '../../lib/api/awards';
import { useAuth } from '../../lib/auth';
import { haptic, useApp } from '../../lib/hooks';
import { hasAdminAccess } from '../../lib/roles';

const WORLD_STORAGE_KEY = 'hallyu_awards_2026_world';

function readStoredWorld(): AwardsWorldFilter | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage?.getItem(WORLD_STORAGE_KEY);
    if (raw === 'K' || raw === 'C' || raw === 'all') return raw;
  } catch {}
  return null;
}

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
  const [worldFilter, setWorldFilter] = useState<AwardsWorldFilter>(() => readStoredWorld() ?? 'all');
  const [worldChoiceSet, setWorldChoiceSet] = useState<boolean>(() => readStoredWorld() !== null);
  const [chooseWorldOpen, setChooseWorldOpen] = useState(false);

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
  const kCategories = useMemo(() => filterCategoriesByWorld(categories, 'K'), [categories]);
  const cCategories = useMemo(() => filterCategoriesByWorld(categories, 'C'), [categories]);
  const gCategories = useMemo(() => filterCategoriesByWorld(categories, 'Global'), [categories]);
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
  const categoryCount = categories.length || 33;

  const isDesktopGrid = width >= 720;
  const gridCols = width >= 1080 ? 3 : 2;
  const containerW = Math.min(width, 1180);
  const gridCardW = Math.floor((containerW - space.x4 * 2 - space.x4 * (gridCols - 1)) / gridCols);
  const railCardW = Math.min(280, Math.round(width * 0.68));
  const activeWorldLabel = worldFilter === 'K' ? 'K-Drama & K-Movie' : worldFilter === 'C' ? 'C-Drama & C-Movie' : 'Both Worlds';

  const selectVotingWorld = useCallback(
    (world: AwardsWorldFilter, navigateToFirst = true) => {
      haptic.select();
      setWorldFilter(world);
      setWorldChoiceSet(true);
      setChooseWorldOpen(false);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage?.setItem(WORLD_STORAGE_KEY, world);
        } catch {}
      }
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

  const filterOptions = useMemo(() => {
    const opts: [AwardsWorldFilter, string][] = [
      ['all', `All (${categories.length || 33})`],
      ['K', `K-Drama & Film (${kCategories.length})`],
      ['C', `C-Drama & Film (${cCategories.length})`],
    ];
    if (gCategories.length > 0) {
      opts.push(['Global', `Fans' Choice (${gCategories.length})`]);
    }
    return opts;
  }, [categories.length, kCategories.length, cCategories.length, gCategories.length]);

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
      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={GOLD} />}
        showsVerticalScrollIndicator={false}
      >
        <EventHero
          edition={edition}
          stage={stage}
          turnout={event?.turnout ?? { votes: 0, voters: 0 }}
          primaryLabel={primary.label}
          onPrimary={primary.go}
          secondaryLabel="Share the event"
          onSecondary={() => void shareAwardsUrl(awardsShareUrl(awardsPaths.home()), 'The Hallyu Awards 2026 are live — fans decide the winners. Vote now:')}
          topInset={insets.top}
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

          {categories.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.worldFilterRow}
            >
              {filterOptions.map(([key, label]) => {
                const active = worldFilter === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => {
                      haptic.select();
                      setWorldFilter(key);
                      setWorldChoiceSet(true);
                      if (typeof window !== 'undefined') {
                        try {
                          window.localStorage?.setItem(WORLD_STORAGE_KEY, key);
                        } catch {}
                      }
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[styles.worldChip, active && styles.worldChipActive]}
                  >
                    <Text
                      variant="label"
                      style={{ color: active ? '#1A1205' : palette.white, fontFamily: active ? fonts.bold : fonts.medium }}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {stage === 'results' || winnersList.length > 0 ? (
            <>
              <SectionTitle eyebrow="The winners" title="Hallyu Awards 2026" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail}>
                {winnersList.map((c) => {
                  const w = event!.winners[c.id];
                  const img = awardImageUrl(w.nominee ?? null);
                  return (
                    <Pressable key={c.id} onPress={() => router.push(awardsPaths.category(c.id, worldFilter))} style={[styles.winnerCard, { width: Math.round(railCardW * 0.72) }]}>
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
              </ScrollView>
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
                {isDesktopGrid ? (
                  <View style={styles.posterGrid}>
                    {list.map((c) => (
                      <CategoryPosterCard
                        key={c.id}
                        width={gridCardW}
                        category={c}
                        leader={event?.leaders[c.id]}
                        winner={event?.winners[c.id]}
                        votedToday={Boolean(ballot.today[c.id])}
                        onPress={() => router.push(awardsPaths.category(c.id, worldFilter))}
                      />
                    ))}
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.rail}
                    decelerationRate="fast"
                    snapToInterval={railCardW + space.x3}
                  >
                    {list.map((c) => (
                      <CategoryPosterCard
                        key={c.id}
                        width={railCardW}
                        category={c}
                        leader={event?.leaders[c.id]}
                        winner={event?.winners[c.id]}
                        votedToday={Boolean(ballot.today[c.id])}
                        onPress={() => router.push(awardsPaths.category(c.id, worldFilter))}
                      />
                    ))}
                  </ScrollView>
                )}
              </View>
            );
          })}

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
              ['eye-outline', 'Vote to see the percentages', 'Everyone can see who is leading. The full percentages unlock once you vote in that category.'],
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
            {isAdmin ? (
              <Pressable onPress={() => router.push(awardsPaths.admin())} style={styles.linkBtn}>
                <Ionicons name="settings-outline" size={15} color={palette.gray500} />
                <Text variant="label" style={{ color: palette.gray500 }}>Event control room</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </ScrollView>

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
          <View style={styles.modalCard}>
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
                  {
                    world: 'K' as AwardsWorldFilter,
                    title: 'K-Drama & K-Movie',
                    desc: `${kCategories.length} categories · Daesang, Best Drama, Acting, Craft & K-Movie`,
                    icon: 'sparkles' as const,
                    accent: '#7CC4FF',
                  },
                  {
                    world: 'C' as AwardsWorldFilter,
                    title: 'C-Drama & C-Movie',
                    desc: `${cCategories.length} categories · Grand Prix, Best TV Series, Acting, Craft & C-Movie`,
                    icon: 'flame' as const,
                    accent: '#FF8A8A',
                  },
                  {
                    world: 'all' as AwardsWorldFilter,
                    title: 'Both Worlds',
                    desc: `All ${categoryCount} categories · Vote across K-World & C-World`,
                    icon: 'trophy' as const,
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
          </View>
        </View>
      </Modal>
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
});
