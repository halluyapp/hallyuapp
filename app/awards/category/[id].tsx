/**
 * Award category — the ballot. Responsive portrait nominee grid with world scope preservation,
 * pick → lock-in gold CTA bar, one vote per category per day (server-enforced), and animated
 * live vote-count race unlocked after voting.
 */
import React, { useCallback, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Skeleton, Text, TopBar } from '../../../components/ui';
import { AwardsEmpty, shareAwardsUrl } from '../../../components/awards/kit';
import {
  AnimatedPctBar, AnimatedVoteCount, Eyebrow, GOLD, GOLD_SOFT, NomineeTile, Reveal, Serif, VoteCelebration,
} from '../../../components/awards/event';
import {
  AWARDS_WORLDS, categoryPhase, formatWAT, nextUnvotedCategoryInWorld, voteBarPct, worldMeta, type AwardsWorldFilter,
} from '../../../constants/awards';
import { fonts, palette, radius, space } from '../../../constants/theme';
import {
  AWARD_TIERS, AwardsError, awardImageUrl, awardsPaths, awardsShareUrl, castVote, fetchAwardCategory, fetchAwardsEvent,
  fetchMyBallot, fetchStandings, recordShare,
  type AwardCategory, type AwardLeader, type AwardNominee, type AwardRecognition, type AwardStanding, type MyBallot,
} from '../../../lib/api/awards';
import { useAuth } from '../../../lib/auth';
import { haptic } from '../../../lib/hooks';

type World = 'all' | 'K' | 'C' | 'J' | 'B';

export default function CategoryScreen() {
  const { id, world: worldParam } = useLocalSearchParams<{ id: string; world?: string }>();
  const categoryId = String(id ?? '');
  const activeScope: AwardsWorldFilter = worldParam === 'K' || worldParam === 'C' || worldParam === 'J' || worldParam === 'B' ? worldParam : 'all';
  const scrollY = useRef(new Animated.Value(0)).current;
  const [celebrate, setCelebrate] = useState<string | null>(null);
  const endCelebrate = useCallback(() => setCelebrate(null), []);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const auth = useAuth();
  const signedIn = Boolean(auth.user) && auth.status === 'signedIn';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<AwardCategory | null>(null);
  const [nominees, setNominees] = useState<AwardNominee[]>([]);
  const [allCategories, setAllCategories] = useState<(AwardCategory & { nominees: AwardNominee[] })[]>([]);
  const [leader, setLeader] = useState<AwardLeader | null>(null);
  const [winner, setWinner] = useState<AwardRecognition | null>(null);
  const [ballot, setBallot] = useState<MyBallot>({ today: {}, total: {} });
  const [standings, setStandings] = useState<AwardStanding[] | null>(null);
  const [world, setWorld] = useState<World>('all');
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!categoryId) return;
    try {
      setError(null);
      const [ev, b] = await Promise.all([fetchAwardsEvent().catch(() => null), fetchMyBallot(signedIn)]);
      let cat: AwardCategory | null = null;
      let noms: AwardNominee[] = [];
      if (ev?.categories) {
        setAllCategories(ev.categories);
      }
      const inEvent = ev?.categories.find((c) => c.id === categoryId);
      if (inEvent) {
        cat = inEvent; noms = inEvent.nominees;
        setLeader(ev!.leaders[categoryId] ?? null);
        setWinner(ev!.winners[categoryId] ?? null);
      } else {
        const res = await fetchAwardCategory(categoryId);
        cat = res.category; noms = res.nominees;
      }
      setCategory(cat);
      setNominees(noms);
      setBallot(b);
      if (signedIn && (b.total[categoryId] ?? 0) > 0) {
        setStandings(await fetchStandings(categoryId).catch(() => null));
      } else if (cat.status === 'published') {
        setStandings(await fetchStandings(categoryId).catch(() => null));
      } else {
        setStandings(null);
      }
    } catch (e) {
      setError(e instanceof AwardsError && e.code === 'not_found' ? 'This award is not available.' : e instanceof Error ? e.message : 'Could not load this award.');
    } finally {
      setLoading(false);
    }
  }, [categoryId, signedIn]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const phase = category ? categoryPhase(category.status, category.opens_at, category.closes_at) : 'draft';
  const open = phase === 'open' || phase === 'closing_soon';
  const myToday = ballot.today[categoryId] ?? null;
  const votedEver = (ballot.total[categoryId] ?? 0) > 0;
  const { votesById, maxVotes } = useMemo(() => {
    const m: Record<string, number> = {};
    let max = 0;
    for (const s of standings ?? []) {
      const v = Math.max(0, Math.round(Number(s.votes) || 0));
      m[s.nominee_id] = v;
      if (v > max) max = v;
    }
    return { votesById: m, maxVotes: max };
  }, [standings]);
  const leaderId = standings && standings[0] && standings[0].votes > 0 ? standings[0].nominee_id : leader?.nominee_id ?? null;
  const leaderNominee = nominees.find((n) => n.id === leaderId) ?? null;
  const worlds = useMemo(() => new Set(nominees.map((n) => n.world).filter(Boolean)), [nominees]);
  const showFilter = worlds.size > 1;
  const visible = nominees.filter((n) => world === 'all' || n.world === world);
  const pickedNominee = nominees.find((n) => n.id === picked) ?? null;

  const nextId = useMemo(
    () => nextUnvotedCategoryInWorld(allCategories, categoryId, ballot.today, activeScope),
    [allCategories, categoryId, ballot.today, activeScope],
  );
  const { otherWorld, otherWorldNextId } = useMemo(() => {
    if (activeScope !== 'K' && activeScope !== 'C' && activeScope !== 'J' && activeScope !== 'B') return { otherWorld: null, otherWorldNextId: null };
    const order: ('K' | 'C' | 'J' | 'B')[] = ['K', 'C', 'J', 'B'];
    const start = order.indexOf(activeScope);
    for (let i = 1; i < order.length; i++) {
      const w = order[(start + i) % order.length];
      const nid = nextUnvotedCategoryInWorld(allCategories, categoryId, ballot.today, w);
      if (nid) return { otherWorld: w, otherWorldNextId: nid };
    }
    return { otherWorld: null, otherWorldNextId: null };
  }, [allCategories, categoryId, ballot.today, activeScope]
  );

  const tierTitle = AWARD_TIERS.find((t) => t.key === category?.tier)?.title ?? 'Hallyu Awards 2026';
  const scopeTag = activeScope !== 'all' && worldMeta(activeScope) ? `${worldMeta(activeScope)!.short} Ballot` : null;
  const heroImg = awardImageUrl(leaderNominee ?? nominees[0] ?? null, 'w780');

  const maxGridW = Math.min(width, 1120);
  const cols = width >= 960 ? 4 : width >= 640 ? 3 : 2;
  const col = Math.floor((maxGridW - space.x4 * 2 - space.x3 * (cols - 1)) / cols);

  const onVote = async () => {
    if (!category || !pickedNominee || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await castVote({
        categoryId: category.id,
        nomineeId: pickedNominee.id,
        returnTo: awardsPaths.category(category.id, activeScope),
        nomineeName: pickedNominee.display_name,
        isAuthenticated: signedIn,
      });
      if (!res.ok) { router.push('/(auth)/sign-in'); return; }
      haptic.success();
      setCelebrate(pickedNominee.display_name);
      setFlash({ tone: 'ok', text: `Your vote for ${pickedNominee.display_name} is in.` });
      setPicked(null);
      await load();
    } catch (e) {
      haptic.error();
      const code = e instanceof AwardsError ? e.code : '';
      setFlash({
        tone: 'warn',
        text: code === 'already_today' ? 'You already voted in this award today. Come back tomorrow.'
          : code === 'voting_closed' || /voting_closed/.test(String((e as Error)?.message)) ? 'Voting has closed for this award.'
          : /voting_not_open/.test(String((e as Error)?.message)) ? 'Voting is not open for this award.'
          : 'Your vote could not be recorded. Please try again.',
      });
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (!category) return;
    const msg = myToday
      ? `I voted for ${nominees.find((n) => n.id === myToday)?.display_name ?? 'my favorite'} for ${category.title} at the Hallyu Awards 2026. Who gets your vote?`
      : `Who deserves ${category.title}? Vote at the Hallyu Awards 2026:`;
    await shareAwardsUrl(awardsShareUrl(awardsPaths.category(category.id)), msg);
    void recordShare('category', category.id);
  };

  if (loading && !category) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" title="" />
        <View style={[styles.contentWrap, { padding: space.x4, gap: space.x3 }]}>
          <Skeleton height={160} radius={radius.xl} />
          <View style={{ flexDirection: 'row', gap: space.x3 }}>
            <Skeleton width={col} height={Math.round(col * 1.42)} radius={radius.lg} />
            <Skeleton width={col} height={Math.round(col * 1.42)} radius={radius.lg} />
          </View>
        </View>
      </View>
    );
  }

  if (!category) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" title="Hallyu Awards" />
        <View style={[styles.contentWrap, { padding: space.x4 }]}>
          <AwardsEmpty title="Award unavailable" body={error ?? 'It may have been retired from this season.'} actionLabel="Back to the awards" onAction={() => router.replace(awardsPaths.home())} />
        </View>
      </View>
    );
  }

  const bottomPad = insets.bottom + 116;

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: bottomPad }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      >
        <View style={[styles.hero, { paddingTop: insets.top + (width >= 720 ? 160 : 120) }]}>
          {heroImg ? (
            <Animated.View style={[StyleSheet.absoluteFill, {
              transform: [
                { translateY: scrollY.interpolate({ inputRange: [-200, 0, 400], outputRange: [-50, 0, 160], extrapolateRight: 'clamp' }) },
                { scale: scrollY.interpolate({ inputRange: [-200, 0], outputRange: [1.3, 1.04], extrapolate: 'clamp' }) },
              ],
            }]}>
              <Image source={{ uri: heroImg }} contentFit="cover" contentPosition="top" transition={450} style={[StyleSheet.absoluteFill, { opacity: 0.8 }]} />
            </Animated.View>
          ) : null}
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.78)', '#000']} locations={[0, 0.3, 0.7, 1]} style={StyleSheet.absoluteFill} />
          <Reveal delay={80} style={styles.heroInner}>
            <Eyebrow>{scopeTag ? `${tierTitle} · ${scopeTag}` : tierTitle}</Eyebrow>
            <Serif size={width >= 720 ? 40 : 34} style={{ marginTop: 6 }}>{category.title}</Serif>
            {category.description ? <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.75)', marginTop: 6 }}>{category.description}</Text> : null}

            {winner?.nominee ? (
              <View style={styles.leaderRow}>
                <Ionicons name="trophy" size={16} color={GOLD} />
                <Text variant="label" style={{ color: GOLD_SOFT }}>Winner · {winner.nominee.display_name}</Text>
              </View>
            ) : leaderNominee ? (
              <View style={styles.leaderRow}>
                <View style={styles.leaderDot} />
                <Text variant="label" style={{ color: palette.white }}>
                  <Text variant="label" style={{ color: palette.gray500 }}>Leading now · </Text>{leaderNominee.display_name}
                </Text>
              </View>
            ) : open ? (
              <View style={styles.leaderRow}>
                <Ionicons name="flash-outline" size={14} color={GOLD} />
                <Text variant="label" style={{ color: palette.white }}>No votes yet — cast the first one</Text>
              </View>
            ) : null}

            <Text variant="caption" style={{ color: 'rgba(255,255,255,0.55)', marginTop: 6 }}>
              {open ? `${nominees.length} nominees · Voting closes ${formatWAT(category.closes_at)}`
                : phase === 'published' ? 'Results announced'
                : phase === 'scheduled' ? `Voting opens ${formatWAT(category.opens_at)}`
                : 'Voting closed · Winner revealed at the ceremony'}
            </Text>
          </Reveal>
        </View>

        <View style={styles.contentWrap}>
          {flash ? (
            <View style={[styles.flash, flash.tone === 'warn' && { borderColor: 'rgba(232,163,61,0.5)' }]}>
              <Ionicons name={flash.tone === 'ok' ? 'checkmark-circle' : 'alert-circle-outline'} size={16} color={flash.tone === 'ok' ? GOLD : palette.amber500} />
              <Text variant="caption" style={{ color: palette.white, flex: 1 }}>{flash.text}</Text>
            </View>
          ) : null}

          {showFilter ? (
            <View style={styles.filter}>
              {(['all', ...AWARDS_WORLDS.map((x) => x.key).filter((k) => worlds.has(k))] as World[]).map((w) => (
                <Pressable key={w} onPress={() => { haptic.select(); setWorld(w); }} style={[styles.chip, world === w && styles.chipOn]} accessibilityRole="button" accessibilityState={{ selected: world === w }}>
                  <Text variant="label" style={{ color: world === w ? '#1A1205' : palette.white }}>{w === 'all' ? 'All nominees' : worldMeta(w)?.short ?? w}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.grid}>
            {visible.map((n, i) => (
              <NomineeTile
                key={n.id}
                index={i}
                dimmed={!!picked && picked !== n.id}
                width={col}
                nominee={n}
                selected={picked === n.id}
                myPickToday={myToday === n.id}
                leading={n.id === leaderId}
                votes={standings ? (votesById[n.id] ?? 0) : null}
                pct={standings ? voteBarPct(votesById[n.id] ?? 0, maxVotes) : null}
                onPress={open && !myToday ? () => { haptic.select(); setPicked((p) => (p === n.id ? null : n.id)); } : () => router.push(awardsPaths.nominee(n.id))}
                onLongPress={() => router.push(awardsPaths.nominee(n.id))}
              />
            ))}
          </View>

          {!standings && open ? (
            <View style={styles.locked}>
              <Ionicons name="lock-closed" size={16} color={GOLD} />
              <View style={{ flex: 1 }}>
                <Text variant="label" style={{ color: palette.white }}>Vote to unlock live vote counts</Text>
                <Text variant="caption" tone="secondary">Everyone can see who is leading. Live vote counts open up once your vote is in.</Text>
              </View>
            </View>
          ) : null}

          {standings && standings.length > 0 ? (
            <View style={styles.race}>
              <Eyebrow>{phase === 'published' ? 'Final results' : 'The live race'}</Eyebrow>
              {standings.map((s, i) => {
                const count = Math.max(0, Math.round(Number(s.votes) || 0));
                const leading = i === 0 && count > 0;
                return (
                  <View key={s.nominee_id} style={styles.raceRow}>
                    <Text numeric style={[styles.raceRank, leading && { color: GOLD }]}>{String(i + 1).padStart(2, '0')}</Text>
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                        <Text variant="label" numberOfLines={1} style={{ color: palette.white, flex: 1 }}>{s.display_name}</Text>
                        <AnimatedVoteCount
                          value={count}
                          style={{ fontFamily: fonts.bold, fontSize: 13, color: leading ? GOLD_SOFT : palette.white }}
                        />
                      </View>
                      <View style={{ marginTop: 6 }}>
                        <AnimatedPctBar pct={voteBarPct(count, maxVotes)} leading={leading} height={5} />
                      </View>
                    </View>
                  </View>
                );
              })}
              <Text variant="caption" tone="secondary" style={{ marginTop: space.x2 }}>Updated live from verified votes. Final counts lock when voting closes.</Text>
            </View>
          ) : null}

          {votedEver ? (
            <Text variant="caption" tone="secondary" align="center" style={{ marginTop: space.x4 }}>
              You&apos;ve voted {ballot.total[categoryId]} time{ballot.total[categoryId] === 1 ? '' : 's'} in this award.
            </Text>
          ) : null}
        </View>
      </Animated.ScrollView>

      <View style={[styles.topBar, { paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title=""
          right={<Pressable onPress={onShare} hitSlop={10} accessibilityLabel="Share this award" style={styles.roundBtn}><Ionicons name="share-outline" size={18} color={palette.white} /></Pressable>} />
      </View>

      {open ? (
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.x3 }]}>
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.92)', '#000']} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={styles.dockInner}>
            {myToday ? (
              <View style={{ gap: space.x2 }}>
                <Text variant="caption" align="center" style={{ color: 'rgba(255,255,255,0.75)' }}>
                  You voted for <Text variant="caption" style={{ color: GOLD_SOFT, fontFamily: fonts.bold }}>{nominees.find((n) => n.id === myToday)?.display_name}</Text> today · vote again tomorrow
                </Text>
                <View style={{ flexDirection: 'row', gap: space.x2 }}>
                  <Pressable onPress={() => router.push(awardsPaths.myPicks())} accessibilityLabel="Share my picks card" style={[styles.dockBtn, styles.dockGhost]}>
                    <Ionicons name="share-social-outline" size={16} color={palette.white} />
                    <Text variant="button" style={{ color: palette.white }}>My picks</Text>
                  </Pressable>
                  {nextId ? (
                    <Pressable onPress={() => router.replace(awardsPaths.category(nextId, activeScope))} style={[styles.dockBtn, styles.dockBtnActive, { flex: 1.6 }]}>
                      <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                      <Text variant="button" style={{ color: '#1A1205' }}>Next award</Text>
                      <Ionicons name="arrow-forward" size={16} color="#1A1205" />
                    </Pressable>
                  ) : otherWorld && otherWorldNextId ? (
                    <>
                      <Pressable onPress={() => router.replace(awardsPaths.home())} style={[styles.dockBtn, styles.dockGhost]}>
                        <Text variant="button" numberOfLines={1} style={{ color: palette.white }}>Awards</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => router.replace(awardsPaths.category(otherWorldNextId, otherWorld))}
                        style={[styles.dockBtn, styles.dockBtnActive, { flex: 1.4 }]}
                      >
                        <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                        <Text variant="button" numberOfLines={1} style={{ color: '#1A1205' }}>
                          {`Vote ${worldMeta(otherWorld)?.short ?? 'next'}`}
                        </Text>
                        <Ionicons name="arrow-forward" size={16} color="#1A1205" />
                      </Pressable>
                    </>
                  ) : (
                    <Pressable onPress={() => router.replace(awardsPaths.home())} style={[styles.dockBtn, styles.dockBtnActive, { flex: 1.6 }]}>
                      <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                      <Text variant="button" style={{ color: '#1A1205' }}>Ballot complete</Text>
                      <Ionicons name="checkmark" size={16} color="#1A1205" />
                    </Pressable>
                  )}
                </View>
              </View>
            ) : (
              <Pressable
                onPress={pickedNominee ? onVote : undefined}
                disabled={!pickedNominee || busy}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.dockBtn,
                  pickedNominee ? styles.dockBtnActive : { opacity: 0.6 },
                  pressed && pickedNominee && { opacity: 0.9, transform: [{ scale: 0.985 }] },
                ]}
              >
                {pickedNominee ? (
                  <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                ) : (
                  <View style={[StyleSheet.absoluteFill, { backgroundColor: palette.ink800 }]} />
                )}
                {pickedNominee ? (
                  <Ionicons name="checkmark-circle" size={17} color="#1A1205" />
                ) : null}
                <Text variant="button" numberOfLines={1} style={{ color: pickedNominee ? '#1A1205' : palette.gray500, letterSpacing: 0.25 }}>
                  {busy ? 'Casting your vote…'
                    : !signedIn && pickedNominee ? `Sign in to vote · ${pickedNominee.display_name}`
                    : pickedNominee ? `Lock In Vote · ${pickedNominee.display_name}`
                    : 'Tap a nominee above to pick your winner'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      ) : null}
      <VoteCelebration name={celebrate} onDone={endCelebrate} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  hero: { paddingHorizontal: space.x4, paddingBottom: space.x5, overflow: 'hidden' },
  heroInner: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
  contentWrap: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
  leaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: space.x3, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.full, backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.4)' },
  leaderDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: GOLD },
  flash: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: space.x4, marginBottom: space.x3, padding: space.x3, borderRadius: radius.md, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.45)' },
  filter: { flexDirection: 'row', gap: space.x2, paddingHorizontal: space.x4, marginBottom: space.x3 },
  chip: { paddingHorizontal: 16, minHeight: 44, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.22)' },
  chipOn: { backgroundColor: GOLD, borderColor: GOLD },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x3, paddingHorizontal: space.x4, width: '100%' },
  locked: { flexDirection: 'row', gap: space.x3, alignItems: 'flex-start', margin: space.x4, padding: space.x4, borderRadius: radius.lg, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.3)' },
  race: { margin: space.x4, padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, gap: space.x3, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.25)' },
  raceRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  raceRank: { width: 24, fontFamily: fonts.display, fontSize: 16, color: palette.gray500 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.x4, paddingTop: space.x4 },
  dockInner: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  dockBtn: { flex: 1, flexDirection: 'row', gap: 8, height: 58, borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x4 },
  dockBtnActive: { borderWidth: 1, borderColor: 'rgba(255,245,214,0.65)', shadowColor: GOLD, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
  dockGhost: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.3)', backgroundColor: 'rgba(255,255,255,0.06)' },
});
