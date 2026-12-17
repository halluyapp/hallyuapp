/**
 * Hallyu Awards — the event home. Poster hero with live stage + countdown, the stage timeline,
 * the member's ballot for today, categories grouped by tier as poster cards (with the public
 * "leading now" name), the ceremony card and the Hall of Fame.
 */
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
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
import { formatWAT, inferCategoryWorld, type AwardsWorldFilter } from '../../constants/awards';
import { fonts, palette, radius, space } from '../../constants/theme';
import {
  AWARD_TIERS, awardImageUrl, awardsPaths, awardsShareUrl, eventStage, fetchAwardsEvent, fetchMyBallot,
  type AwardsEvent, type MyBallot,
} from '../../lib/api/awards';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/hooks';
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
  const [worldFilter, setWorldFilter] = useState<AwardsWorldFilter>('all');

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
  const filteredCategories = useMemo(
    () => (worldFilter === 'all' ? categories : categories.filter((c) => inferCategoryWorld(c) === worldFilter)),
    [categories, worldFilter],
  );
  const votingOpen = stage === 'voting' || stage === 'closing';
  const votedToday = categories.filter((c) => ballot.today[c.id]).length;
  const nextUnvoted = categories.find((c) => !ballot.today[c.id] && c.status === 'open');
  const winnersList = useMemo(() => categories.filter((c) => event?.winners[c.id]), [categories, event]);
  const cardW = Math.min(280, Math.round(width * 0.68));
  const categoryCount = categories.length || 27;

  const primary = (() => {
    if (stage === 'live') return { label: 'Watch the ceremony live', go: () => router.push(awardsPaths.ceremony()) };
    if (stage === 'results' || stage === 'countdown') return { label: stage === 'results' ? 'See the winners' : 'Ceremony details', go: () => router.push(awardsPaths.ceremony()) };
    if (!signedIn) return { label: 'Sign in to vote', go: () => router.push('/(auth)/sign-in') };
    if (nextUnvoted) return { label: votedToday ? 'Continue voting' : 'Start voting', go: () => router.push(awardsPaths.category(nextUnvoted.id)) };
    return { label: 'All done today · Share your ballot', go: () => void shareAwardsUrl(awardsShareUrl(awardsPaths.home()), 'I just voted in the Hallyu Awards 2026. Vote for your favorites!') };
  })();

  if (loading && !event) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" transparent title="" />
        <View style={{ padding: space.x4, gap: space.x3, marginTop: 80 }}>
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
            total={categories.length}
            signedIn={signedIn}
            onPress={signedIn ? (nextUnvoted ? () => router.push(awardsPaths.category(nextUnvoted.id)) : undefined) : () => router.push('/(auth)/sign-in')}
          />
        ) : null}

        {categories.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.worldFilterRow}
          >
            {(
              [
                ['all', `All (${categories.length})`],
                ['K', 'K-Drama World'],
                ['C', 'C-Drama World'],
                ['Global', "Fans' Choice"],
              ] as [AwardsWorldFilter, string][]
            ).map(([key, label]) => {
              const active = worldFilter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setWorldFilter(key)}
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
                  <Pressable key={c.id} onPress={() => router.push(awardsPaths.category(c.id))} style={[styles.winnerCard, { width: Math.round(cardW * 0.72) }]}>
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
              <SectionTitle eyebrow={tier.blurb} title={tier.title}
                right={<Text variant="caption" tone="secondary">{list.length} award{list.length === 1 ? '' : 's'}</Text>} />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail} decelerationRate="fast" snapToInterval={cardW + space.x3}>
                {list.map((c) => (
                  <CategoryPosterCard
                    key={c.id}
                    width={cardW}
                    category={c}
                    leader={event?.leaders[c.id]}
                    winner={event?.winners[c.id]}
                    votedToday={Boolean(ballot.today[c.id])}
                    onPress={() => router.push(awardsPaths.category(c.id))}
                  />
                ))}
              </ScrollView>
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
      </ScrollView>

      <View style={[styles.floatingBar, { top: 0, paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title="" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  worldFilterRow: { paddingHorizontal: space.x4, gap: space.x2, marginTop: space.x4 },
  worldChip: { paddingHorizontal: 14, height: 34, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)', backgroundColor: palette.ink900 },
  worldChipActive: { backgroundColor: GOLD, borderColor: GOLD },
  rail: { paddingHorizontal: space.x4, gap: space.x3 },
  winnerCard: { height: 220, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: palette.ink850, borderWidth: 1, borderColor: 'rgba(217,178,95,0.5)' },
  ceremony: { margin: space.x4, marginTop: space.x8, padding: space.x5, borderRadius: radius.xl, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.35)' },
  ceremonyMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.x3 },
  rules: { marginHorizontal: space.x4, marginTop: space.x4, padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, gap: space.x3 },
  ruleRow: { flexDirection: 'row', gap: space.x3, alignItems: 'flex-start' },
  ruleIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(217,178,95,0.1)' },
  footerLinks: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, paddingHorizontal: space.x4, marginTop: space.x4 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.x4, height: 40, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  floatingBar: { position: 'absolute', left: 0, right: 0 },
});
