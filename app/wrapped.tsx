/**
 * Hallyu 2026 Personal Wrapped — full-screen story recap shown automatically starting
 * December 31, 2026 at 8:00 PM WAT (and always previewable by admins).
 * Ends with morale boost, 1-tap Share / Post to Feed, and a hand-off into the
 * Hallyu Awards 2026 Ceremony reveal.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Linking,
  Pressable,
  Share,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Eyebrow, GOLD, GOLD_SOFT, Serif } from '../components/awards/event';
import { PetalBurst } from '../components/awards/PetalBurst';
import { TypewriterText } from '../components/awards/TypewriterText';
import { Button } from '../components/ui/Button';
import { Text } from '../components/ui/Text';
import { useToast } from '../components/ui/Toast';
import { fonts, radius, space } from '../constants/theme';
import { supabase } from '../lib/api/client';
import { fetchAwardsEvent, fetchMyBallot } from '../lib/api/awards';
import { isUuid } from '../lib/api/social';
import { useAuth } from '../lib/auth';
import { fandomById } from '../lib/fandoms';
import { haptic, useApp } from '../lib/hooks';
import { hasModeratorAccess } from '../lib/roles';
import {
  buildWrappedSummary,
  wrapped2026SeenKey,
} from '../lib/wrapped2026';

const TOTAL_SLIDES = 5;

const SLIDE_GRADIENTS: [string, string, string][] = [
  ['#1A0B12', '#0D080A', '#050505'],
  ['#1E1608', '#0E0B05', '#050505'],
  ['#09141C', '#060B10', '#050505'],
  ['#1B0E1D', '#0B070C', '#050505'],
  ['#1E1406', '#160810', '#050505'],
];

export default function Wrapped2026Screen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const auth = useAuth();
  const params = useLocalSearchParams<{ preview?: string }>();
  const { state, me } = useApp();
  const isStaff = hasModeratorAccess(me.role);
  const isPreview = params.preview === '1' && isStaff;

  const [step, setStep] = useState(0);
  const [burstKey, setBurstKey] = useState(1);
  const [foundingCount, setFoundingCount] = useState<number>(66);
  const [postCount, setPostCount] = useState<number>(0);
  const [ballotPickCount, setBallotPickCount] = useState<number>(0);
  const [matchedWinnersCount, setMatchedWinnersCount] = useState<number>(0);
  const [publishedWinnersCount, setPublishedWinnersCount] = useState<number>(0);
  const [topPickNames, setTopPickNames] = useState<string[]>([]);
  const cardAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (me.id && !isPreview) {
      void AsyncStorage.setItem(wrapped2026SeenKey(me.id), '1').catch(() => {});
    }
  }, [me.id, isPreview]);

  useEffect(() => {
    let alive = true;
    const loadStats = async () => {
      try {
        if (supabase) {
          const [profilesRes, postsRes] = await Promise.all([
            supabase.from('profiles').select('id', { count: 'exact', head: true }),
            me.id && isUuid(me.id)
              ? supabase
                  .from('posts')
                  .select('id', { count: 'exact', head: true })
                  .eq('author_id', me.id)
                  .eq('state', 'active')
              : Promise.resolve({ count: 0 }),
          ]);
          if (alive && typeof profilesRes.count === 'number' && profilesRes.count > 0) {
            setFoundingCount(profilesRes.count);
          }
          if (alive && typeof postsRes.count === 'number') {
            setPostCount(postsRes.count);
          }
        }
        const [ev, ballot] = await Promise.all([
          fetchAwardsEvent().catch(() => null),
          fetchMyBallot(auth.status === 'signedIn').catch(() => ({ today: {}, total: {}, picks: {} })),
        ]);
        if (!alive || !ev) return;
        const picksMap: Record<string, string> = ballot.picks ?? ballot.today ?? {};
        const pickIds = Object.keys(picksMap);
        setBallotPickCount(pickIds.length);
        const publishedKeys = Object.keys(ev.winners);
        setPublishedWinnersCount(publishedKeys.length);

        let matched = 0;
        const names: string[] = [];
        for (const cat of ev.categories) {
          const myNomId = picksMap[cat.id];
          if (!myNomId) continue;
          const nom = cat.nominees.find((n) => n.id === myNomId);
          if (nom && names.length < 3) names.push(nom.display_name);
          const win = ev.winners[cat.id];
          if (win && win.winner_nominee_id === myNomId) matched += 1;
        }
        setMatchedWinnersCount(matched);
        setTopPickNames(names);
      } catch {
        // Non-blocking: Wrapped still renders cleanly with available profile/local data.
      }
    };
    void loadStats();
    return () => {
      alive = false;
    };
  }, [me.id, auth.status]);

  useEffect(() => {
    cardAnim.setValue(0);
    Animated.timing(cardAnim, {
      toValue: 1,
      duration: 520,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    if (step === 1 || step === 4) {
      setBurstKey((k) => k + 1);
      haptic.success();
    } else {
      haptic.select();
    }
  }, [step, cardAnim]);

  const worlds = useMemo(() => {
    const raw = me.fandoms ?? [];
    return raw.map((id) => fandomById(id)?.label).filter(Boolean) as string[];
  }, [me.fandoms]);

  const watchlistEntries = useMemo(() => Object.values(state.watchlist ?? {}), [state.watchlist]);
  const completedCount = useMemo(
    () => watchlistEntries.filter((w) => w.status === 'completed').length,
    [watchlistEntries],
  );
  const localPostCount = useMemo(
    () => (me.id ? state.posts.filter((p) => p.authorId === me.id).length : 0),
    [me.id, state.posts],
  );

  const summary = useMemo(
    () =>
      buildWrappedSummary({
        displayName: me.displayName,
        handle: me.handle,
        joinedAt: me.joinedAt,
        foundingCount,
        worlds,
        watchlistCount: watchlistEntries.length,
        completedCount,
        postCount: Math.max(postCount, localPostCount),
        ballotPickCount,
        matchedWinnersCount,
        publishedWinnersCount,
      }),
    [
      me.displayName,
      me.handle,
      me.joinedAt,
      foundingCount,
      worlds,
      watchlistEntries.length,
      completedCount,
      postCount,
      localPostCount,
      ballotPickCount,
      matchedWinnersCount,
      publishedWinnersCount,
    ],
  );

  const goNext = useCallback(() => {
    setStep((s) => (s < TOTAL_SLIDES - 1 ? s + 1 : s));
  }, []);

  const goPrev = useCallback(() => {
    setStep((s) => (s > 0 ? s - 1 : s));
  }, []);

  const closeWrapped = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  }, [router]);

  const shareToWhatsApp = useCallback(async () => {
    const url = `https://wa.me/?text=${encodeURIComponent(summary.shareCaption)}`;
    try {
      const can = await Linking.canOpenURL(url);
      if (can) {
        await Linking.openURL(url);
        return;
      }
    } catch {
      // Fallback to system share sheet below.
    }
    try {
      await Share.share({ message: summary.shareCaption });
    } catch {
      toast.show({ message: 'Could not open share right now.', tone: 'danger' });
    }
  }, [summary.shareCaption, toast]);

  const postToFeed = useCallback(() => {
    router.push({
      pathname: '/create/[type]',
      params: { type: 'post', draftBody: summary.feedPostBody },
    });
  }, [router, summary.feedPostBody]);

  const enterCeremony = useCallback(() => {
    router.replace({
      pathname: '/awards/ceremony',
      params: isPreview ? { preview: '1', mode: 'reveal' } : { mode: 'reveal' },
    });
  }, [router, isPreview]);

  const slideOpacity = cardAnim;
  const slideY = cardAnim.interpolate({ inputRange: [0, 1], outputRange: [26, 0] });

  return (
    <View style={styles.root}>
      <LinearGradient
        colors={SLIDE_GRADIENTS[step] ?? SLIDE_GRADIENTS[0]!}
        style={StyleSheet.absoluteFill}
      />
      <PetalBurst trigger={burstKey} height={640} />

      {/* Top progress bars & header */}
      <View style={[styles.topWrap, { paddingTop: insets.top + space.x2 }]}>
        <View style={styles.progressRow}>
          {Array.from({ length: TOTAL_SLIDES }, (_, i) => (
            <View key={i} style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: i <= step ? '100%' : '0%',
                    backgroundColor: i === step ? GOLD_SOFT : i < step ? GOLD : 'transparent',
                  },
                ]}
              />
            </View>
          ))}
        </View>
        <View style={styles.headerBar}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="sparkles" size={16} color={GOLD} />
            <Text variant="caption" style={styles.headerLabel}>
              {isPreview ? 'ADMIN PREVIEW · 2026 WRAPPED' : 'HALLYU 2026 WRAPPED'}
            </Text>
          </View>
          <Pressable
            onPress={closeWrapped}
            hitSlop={10}
            style={styles.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Close 2026 Wrapped"
          >
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
        </View>
      </View>

      {/* Main slide canvas (tap left/right to navigate on slides 0–3) */}
      <View style={styles.stage}>
        {step < TOTAL_SLIDES - 1 ? (
          <View style={styles.tapZones} pointerEvents="box-none">
            <Pressable style={styles.tapLeft} onPress={goPrev} accessibilityLabel="Previous slide" />
            <Pressable style={styles.tapRight} onPress={goNext} accessibilityLabel="Next slide" />
          </View>
        ) : null}

        <Animated.View style={[styles.card, { opacity: slideOpacity, transform: [{ translateY: slideY }] }]}>
          {step === 0 ? (
            <>
              <Eyebrow style={styles.centerText}>December 31, 2026</Eyebrow>
              <TypewriterText
                text={`Hold on a moment, ${summary.firstName}…`}
                speedMs={34}
                delayMs={180}
                style={styles.heroSerif}
              />
              <Text variant="body" tone="secondary" style={styles.bodyCenter}>
                Your 2026 Hallyu Wrapped is ready. Before the Hallyu Awards ceremony begins, let’s celebrate your year with us.
              </Text>
              <View style={styles.memberPill}>
                <Text variant="label" style={{ color: GOLD_SOFT }}>
                  {summary.handleLabel ? `${summary.handleLabel} · ` : ''}Joined {summary.memberSince}
                </Text>
              </View>
            </>
          ) : null}

          {step === 1 ? (
            <>
              <View style={styles.trophyCircle}>
                <Ionicons name="ribbon" size={38} color="#1A1205" />
              </View>
              <Eyebrow style={[styles.centerText, { marginTop: space.x4 }]}>Pioneer Status</Eyebrow>
              <Serif size={38} style={styles.centerText}>
                {summary.foundingBadge}
              </Serif>
              <Text variant="body" tone="secondary" style={styles.bodyCenter}>
                {summary.foundingBody}
              </Text>
              <View style={styles.bigStatBox}>
                <Text numeric style={styles.bigStatNum}>Top {summary.foundingCount}</Text>
                <Text variant="caption" style={{ color: GOLD_SOFT }}>
                  FIRST WAVE · CLASS OF 2026
                </Text>
              </View>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Eyebrow style={styles.centerText}>Your Worlds & Taste</Eyebrow>
              <Serif size={34} style={styles.centerText}>
                {summary.worldsSummary}
              </Serif>
              <Text variant="body" tone="secondary" style={styles.bodyCenter}>
                {summary.tasteBody}
              </Text>
              <View style={styles.dualStats}>
                <View style={styles.statTile}>
                  <Text numeric style={styles.statNum}>{completedCount}</Text>
                  <Text variant="caption" tone="secondary">Completed</Text>
                </View>
                <View style={styles.statTile}>
                  <Text numeric style={styles.statNum}>{watchlistEntries.length}</Text>
                  <Text variant="caption" tone="secondary">On Watchlist</Text>
                </View>
              </View>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <Eyebrow style={styles.centerText}>Hallyu Awards 2026</Eyebrow>
              <Serif size={36} style={styles.centerText}>
                {summary.ballotHeadline}
              </Serif>
              <Text variant="body" tone="secondary" style={styles.bodyCenter}>
                {summary.ballotBody}
              </Text>
              {topPickNames.length > 0 ? (
                <View style={styles.picksList}>
                  {topPickNames.map((name, i) => (
                    <View key={`${name}-${i}`} style={styles.pickRow}>
                      <Ionicons name="trophy-outline" size={16} color={GOLD} />
                      <Text variant="label" style={{ color: '#fff', flex: 1 }} numberOfLines={1}>
                        {name}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          ) : null}

          {step === 4 ? (
            <>
              <Eyebrow style={styles.centerText}>Looking Ahead to 2027</Eyebrow>
              <Serif size={36} style={styles.centerText}>
                {summary.moraleHeadline}
              </Serif>
              <Text variant="body" tone="secondary" style={styles.bodyCenter}>
                {summary.moraleBody}
              </Text>

              <View style={styles.finaleActions}>
                <Pressable
                  onPress={enterCeremony}
                  style={styles.ceremonyCta}
                  accessibilityRole="button"
                  accessibilityLabel="Enter Hallyu Awards 2026 Ceremony"
                >
                  <LinearGradient
                    colors={[GOLD_SOFT, GOLD]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Ionicons name="trophy" size={18} color="#1A1205" />
                  <Text variant="button" style={{ color: '#1A1205' }}>
                    Enter Hallyu Awards 2026 Ceremony →
                  </Text>
                </Pressable>

                <View style={styles.shareRow}>
                  <Button
                    label="Share to WhatsApp"
                    variant="secondary"
                    size="sm"
                    icon="logo-whatsapp"
                    onPress={() => void shareToWhatsApp()}
                  />
                  <Button
                    label="Post to Feed"
                    variant="secondary"
                    size="sm"
                    icon="create-outline"
                    onPress={postToFeed}
                  />
                </View>
              </View>
            </>
          ) : null}
        </Animated.View>
      </View>

      {/* Bottom controls */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + space.x4 }]}>
        {step < TOTAL_SLIDES - 1 ? (
          <View style={styles.footerNav}>
            <Pressable
              onPress={goPrev}
              disabled={step === 0}
              style={[styles.navBtn, step === 0 && { opacity: 0.35 }]}
              accessibilityRole="button"
              accessibilityLabel="Previous"
            >
              <Ionicons name="chevron-back" size={20} color="#fff" />
            </Pressable>
            <Text variant="caption" tone="tertiary">
              Tap to continue ({step + 1}/{TOTAL_SLIDES})
            </Text>
            <Pressable
              onPress={goNext}
              style={styles.navBtnGold}
              accessibilityRole="button"
              accessibilityLabel="Next"
            >
              <Ionicons name="chevron-forward" size={20} color="#1A1205" />
            </Pressable>
          </View>
        ) : (
          <Pressable onPress={closeWrapped} hitSlop={10} accessibilityRole="button">
            <Text variant="caption" tone="tertiary">Skip for now · Back to Hallyu</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050505' },
  topWrap: { paddingHorizontal: space.x4, gap: space.x3, zIndex: 10 },
  progressRow: { flexDirection: 'row', gap: 6 },
  progressTrack: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 2 },
  headerBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerLabel: { color: GOLD_SOFT, fontFamily: fonts.bold, letterSpacing: 1.4, fontSize: 11 },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  stage: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.x5 },
  tapZones: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  tapLeft: { flex: 1 },
  tapRight: { flex: 2 },
  card: { width: '100%', maxWidth: 460, alignItems: 'center', gap: space.x3 },
  centerText: { textAlign: 'center' },
  heroSerif: {
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 42,
    color: '#FFFFFF',
    textAlign: 'center',
  },
  bodyCenter: { textAlign: 'center', lineHeight: 22, maxWidth: 380 },
  memberPill: {
    marginTop: space.x2,
    paddingHorizontal: space.x4,
    paddingVertical: 8,
    borderRadius: radius.full,
    backgroundColor: 'rgba(217,178,95,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.38)',
  },
  trophyCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFF5D6',
  },
  bigStatBox: {
    marginTop: space.x2,
    paddingVertical: space.x4,
    paddingHorizontal: space.x6,
    borderRadius: radius.xl,
    backgroundColor: 'rgba(217,178,95,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.3)',
    alignItems: 'center',
    gap: 4,
  },
  bigStatNum: { fontFamily: fonts.display, fontSize: 40, color: GOLD_SOFT },
  dualStats: { flexDirection: 'row', gap: space.x3, marginTop: space.x2, width: '100%', maxWidth: 320 },
  statTile: {
    flex: 1,
    paddingVertical: space.x4,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
  },
  statNum: { fontFamily: fonts.display, fontSize: 32, color: '#fff' },
  picksList: { width: '100%', maxWidth: 340, gap: space.x2, marginTop: space.x2 },
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: 'rgba(217,178,95,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(217,178,95,0.3)',
  },
  finaleActions: { width: '100%', gap: space.x3, marginTop: space.x3, alignItems: 'center' },
  ceremonyCta: {
    width: '100%',
    height: 54,
    borderRadius: radius.full,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  shareRow: { flexDirection: 'row', gap: space.x2, flexWrap: 'wrap', justifyContent: 'center' },
  footer: { alignItems: 'center', paddingHorizontal: space.x5, zIndex: 10 },
  footerNav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', maxWidth: 420 },
  navBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navBtnGold: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
