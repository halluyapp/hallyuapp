/**
 * Hallyu Awards 2026 Ceremony — before the night: countdown + sealed running order.
 * Starting Dec 31, 2026 at 8 PM WAT (or in Admin Preview mode): launches a cinematic,
 * self-paced typewriter + flower-petal ("flower up") winner reveal show leading into
 * the permanent Hall of Fame.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TopBar } from '../../components/ui';
import { AwardsEmpty, shareAwardsUrl } from '../../components/awards/kit';
import {
  AWARDS_POSTER,
  BigCountdown,
  Eyebrow,
  GOLD,
  GOLD_SOFT,
  Serif,
  stageLabel,
} from '../../components/awards/event';
import { PetalBurst } from '../../components/awards/PetalBurst';
import { TypewriterText } from '../../components/awards/TypewriterText';
import { fonts, palette, radius, space } from '../../constants/theme';
import {
  awardImageUrl,
  awardsPaths,
  awardsShareUrl,
  eventStage,
  fetchAwardsEvent,
  type AwardsEvent,
} from '../../lib/api/awards';
import { haptic, useApp } from '../../lib/hooks';
import { hasModeratorAccess } from '../../lib/roles';
import { buildCeremonySlides, type CeremonySlideItem } from '../../lib/wrapped2026';

export default function CeremonyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ mode?: string; preview?: string }>();
  const { me } = useApp();
  const isStaff = hasModeratorAccess(me.role);
  const adminPreview = params.preview === '1' && isStaff;

  const { width: winW } = useWindowDimensions();
  const w = Math.min(winW, 720);
  const heroPadTop =
    winW >= 768
      ? Math.min(340, Math.max(insets.top + 64, Math.round(w * 0.56)))
      : Math.max(insets.top + 64, Math.round(w * 0.88));

  const [event, setEvent] = useState<AwardsEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showMode, setShowMode] = useState(params.mode === 'reveal' || adminPreview);
  const [previewActive, setPreviewActive] = useState(adminPreview);
  const [slideIdx, setSlideIdx] = useState(-1); // -1 = intro, 0..n-1 = reveals, n = finale
  const [winnerBloomed, setWinnerBloomed] = useState(false);
  const [burstKey, setBurstKey] = useState(0);

  const bloomScale = useRef(new Animated.Value(0.86)).current;
  const bloomOpacity = useRef(new Animated.Value(0)).current;
  const seen = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    try {
      const ev = await fetchAwardsEvent();
      const fresh = Object.keys(ev.winners).filter((k) => !seen.current.has(k));
      if (seen.current.size > 0 && fresh.length > 0) haptic.success();
      Object.keys(ev.winners).forEach((k) => seen.current.add(k));
      setEvent(ev);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the ceremony.');
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const stage = eventStage(event?.edition ?? null);
  useEffect(() => {
    if (stage !== 'live' && stage !== 'countdown') return;
    const id = setInterval(() => void load(), stage === 'live' ? 6000 : 30000);
    return () => clearInterval(id);
  }, [stage, load]);

  const revealSlides = useMemo<CeremonySlideItem[]>(
    () => (event ? buildCeremonySlides(event.categories, event.winners, previewActive && isStaff) : []),
    [event, previewActive, isStaff],
  );

  const running = useMemo(
    () => [...(event?.categories ?? [])].sort((a, b) => (a.reveal_order ?? 99) - (b.reveal_order ?? 99)),
    [event],
  );
  const revealed = running
    .filter((c) => event?.winners[c.id])
    .sort(
      (a, b) =>
        new Date(b.revealed_at ?? event!.winners[b.id].created_at).getTime() -
        new Date(a.revealed_at ?? event!.winners[a.id].created_at).getTime(),
    );
  const latest = revealed[0] ?? null;
  const edition = event?.edition ?? null;
  const s = stageLabel(stage);

  const triggerBloom = useCallback(() => {
    setWinnerBloomed(true);
    setBurstKey((k) => k + 1);
    haptic.success();
    bloomScale.setValue(0.84);
    bloomOpacity.setValue(0);
    Animated.parallel([
      Animated.spring(bloomScale, { toValue: 1, friction: 6, tension: 75, useNativeDriver: true }),
      Animated.timing(bloomOpacity, {
        toValue: 1,
        duration: 520,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [bloomScale, bloomOpacity]);

  useEffect(() => {
    setWinnerBloomed(false);
    if (slideIdx >= 0 && slideIdx === revealSlides.length && showMode) {
      setBurstKey((k) => k + 1);
      haptic.success();
    }
  }, [slideIdx, revealSlides.length, showMode]);

  const startRevealShow = (usePreview: boolean) => {
    setPreviewActive(usePreview && isStaff);
    setSlideIdx(-1);
    setShowMode(true);
    setBurstKey((k) => k + 1);
    haptic.success();
  };

  // Full-screen cinematic Typewriter + Flower-Up Reveal stage
  if (showMode && revealSlides.length > 0) {
    const isIntro = slideIdx === -1;
    const isFinale = slideIdx >= revealSlides.length;
    const current = !isIntro && !isFinale ? revealSlides[slideIdx]! : null;
    const winnerImg = current
      ? awardImageUrl({
          image_path: current.imagePath,
          tmdb_id: current.tmdbId,
          tmdb_media_type: current.tmdbMediaType,
        })
      : null;

    return (
      <View style={styles.showRoot}>
        <LinearGradient colors={['#1E1506', '#0B0609', '#050505']} style={StyleSheet.absoluteFill} />
        <PetalBurst trigger={burstKey} height={700} />

        {/* Top bar */}
        <View style={[styles.showTop, { paddingTop: insets.top + space.x2 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="trophy" size={16} color={GOLD} />
            <Text variant="caption" style={styles.showBadge}>
              {previewActive && current?.isPreview
                ? 'ADMIN PREVIEW · SEALED LIVE VOTES'
                : 'HALLYU AWARDS 2026 CEREMONY'}
            </Text>
          </View>
          <Pressable
            onPress={() => setShowMode(false)}
            style={styles.showClose}
            accessibilityRole="button"
            accessibilityLabel="Exit ceremony reveal"
          >
            <Ionicons name="close" size={20} color="#fff" />
          </Pressable>
        </View>

        <View style={styles.showStage}>
          {isIntro ? (
            <View style={styles.centerBlock}>
              <Eyebrow style={{ textAlign: 'center' }}>December 31, 2026</Eyebrow>
              <TypewriterText
                text="Welcome to the Hallyu Awards 2026 Ceremony."
                speedMs={32}
                delayMs={180}
                style={styles.typeHeadline}
              />
              <Text variant="body" tone="secondary" style={styles.showSub}>
                {revealSlides.length} official envelope{revealSlides.length === 1 ? '' : 's'} ready to open — one moment, one winner at a time.
              </Text>
              <Pressable onPress={() => setSlideIdx(0)} style={styles.goldCta}>
                <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Text variant="button" style={{ color: '#1A1205' }}>Open First Envelope →</Text>
              </Pressable>
            </View>
          ) : isFinale ? (
            <ScrollView
              contentContainerStyle={styles.finaleScroll}
              showsVerticalScrollIndicator={false}
            >
              <Eyebrow style={{ textAlign: 'center' }}>Class of 2026</Eyebrow>
              <Serif size={36} style={{ textAlign: 'center', marginTop: 6 }}>
                Your 2026 Winners
              </Serif>
              <Text variant="bodySmall" tone="secondary" style={{ textAlign: 'center', marginTop: 6 }}>
                {previewActive && revealSlides[0]?.isPreview
                  ? 'Preview complete. On Dec 31, verified winners unlock here and enter the Hall of Fame automatically.'
                  : 'Every honoree is now permanently enshrined in the Hallyu Hall of Fame.'}
              </Text>
              <View style={styles.summaryGrid}>
                {revealSlides.map((item) => (
                  <View key={item.categoryId} style={styles.summaryRow}>
                    <Ionicons name="trophy" size={16} color={GOLD} />
                    <View style={{ flex: 1 }}>
                      <Text variant="caption" style={{ color: GOLD_SOFT }}>{item.categoryTitle}</Text>
                      <Text variant="label" style={{ color: '#fff' }} numberOfLines={1}>
                        {item.winnerName}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
              <Pressable
                onPress={() =>
                  void shareAwardsUrl(
                    awardsShareUrl('/awards/ceremony'),
                    '🏆 The Hallyu Awards 2026 winners are official! Open the Ceremony Wrap & Hall of Fame:',
                  )
                }
                style={styles.goldCta}
              >
                <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <Ionicons name="share-social-outline" size={18} color="#1A1205" />
                <Text variant="button" style={{ color: '#1A1205' }}>Share the Winners</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/awards/hall-of-fame')}
                style={styles.outlineCta}
              >
                <Ionicons name="ribbon-outline" size={16} color={GOLD_SOFT} />
                <Text variant="label" style={{ color: GOLD_SOFT }}>Enter Hall of Fame</Text>
              </Pressable>
            </ScrollView>
          ) : current ? (
            <View style={styles.centerBlock}>
              <Eyebrow color={current.isHeadline ? GOLD_SOFT : GOLD} style={{ textAlign: 'center' }}>
                {current.isHeadline ? `★ Headline Honor · ${slideIdx + 1}/${revealSlides.length}` : `Award ${slideIdx + 1} of ${revealSlides.length}`}
              </Eyebrow>
              <TypewriterText
                key={current.categoryId}
                text={`And the winner of ${current.categoryTitle} is…`}
                speedMs={28}
                delayMs={120}
                style={styles.typeCategory}
                onComplete={triggerBloom}
              />

              {winnerBloomed ? (
                <Animated.View
                  style={[
                    styles.winnerCard,
                    { opacity: bloomOpacity, transform: [{ scale: bloomScale }] },
                  ]}
                >
                  {winnerImg ? (
                    <Image source={{ uri: winnerImg }} contentFit="cover" style={StyleSheet.absoluteFill} />
                  ) : null}
                  <LinearGradient
                    colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.95)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.winnerInner}>
                    <View style={styles.winnerPill}>
                      <Ionicons name="sparkles" size={11} color="#1A1205" />
                      <Text style={styles.justText}>
                        {current.isPreview ? 'PREVIEW SAMPLE' : 'OFFICIAL WINNER'}
                      </Text>
                    </View>
                    <Serif size={30} numberOfLines={2} style={{ marginTop: 8 }}>
                      {current.winnerName}
                    </Serif>
                    {current.winnerSubtitle ? (
                      <Text variant="caption" style={{ color: 'rgba(255,255,255,0.75)' }}>
                        {current.winnerSubtitle}
                      </Text>
                    ) : null}
                  </View>
                </Animated.View>
              ) : (
                <Pressable onPress={triggerBloom} style={styles.sealedTap}>
                  <Ionicons name="mail-open-outline" size={34} color={GOLD} />
                  <Text variant="caption" style={{ color: GOLD_SOFT, marginTop: 8 }}>
                    Opening envelope…
                  </Text>
                </Pressable>
              )}

              {winnerBloomed ? (
                <Pressable
                  onPress={() => setSlideIdx((i) => i + 1)}
                  style={[styles.goldCta, { marginTop: space.x4 }]}
                >
                  <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                  <Text variant="button" style={{ color: '#1A1205' }}>
                    {slideIdx === revealSlides.length - 1 ? 'See Class of 2026 Finale →' : 'Next Award →'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { paddingTop: heroPadTop }]}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={[styles.heroImg, { height: Math.round(w * 1.79) }]} />
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.92)', '#000', '#000']} locations={[0, 0.08, 0.3, 0.48, 0.6, 1]} style={[styles.heroImg, { height: Math.round(w * 1.79) }]} />
          <Eyebrow color={s.color} style={{ textAlign: 'center' }}>{s.label}</Eyebrow>
          <Serif size={34} style={{ textAlign: 'center', marginTop: 6 }}>The Ceremony</Serif>
          <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 6 }}>
            {stage === 'live'
              ? 'Winners are being revealed right now. Watch the ceremony envelope show.'
              : stage === 'results'
                ? 'Every envelope is open. These are your Hallyu Awards 2026 winners.'
                : `${running.length || 53} envelopes. One night. Every winner chosen by fans.`}
          </Text>
          {stage === 'voting' || stage === 'closing' || stage === 'countdown' ? (
            <View style={{ marginTop: space.x5 }}>
              <BigCountdown iso={edition?.ceremony_at} label="The show & 2026 Wrapped drop in" />
            </View>
          ) : null}

          {revealed.length > 0 ? (
            <Pressable onPress={() => startRevealShow(false)} style={styles.cta}>
              <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Text variant="button" style={{ color: '#1A1205' }}>Watch Ceremony Reveal Show</Text>
            </Pressable>
          ) : stage === 'voting' || stage === 'closing' ? (
            <Pressable onPress={() => router.push(awardsPaths.home())} style={styles.cta}>
              <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Text variant="button" style={{ color: '#1A1205' }}>Voting is still open · Cast your votes</Text>
            </Pressable>
          ) : null}

          {isStaff ? (
            <Pressable onPress={() => startRevealShow(true)} style={styles.previewBtn}>
              <Ionicons name="sparkles-outline" size={16} color={GOLD_SOFT} />
              <Text variant="label" style={{ color: GOLD_SOFT }}>
                Admin Preview: Test Typewriter & Flower-Up Show
              </Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <View style={{ padding: space.x4 }}><AwardsEmpty title="Connection lost" body={error} actionLabel="Retry" onAction={() => void load()} /></View> : null}

        {latest && event ? (
          <View style={styles.latest}>
            {awardImageUrl(event.winners[latest.id].nominee ?? null) ? (
              <Image source={{ uri: awardImageUrl(event.winners[latest.id].nominee ?? null)! }} contentFit="cover" style={StyleSheet.absoluteFill} />
            ) : null}
            <LinearGradient colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.96)']} style={StyleSheet.absoluteFill} />
            <View style={styles.latestBody}>
              <View style={styles.justPill}><Ionicons name="sparkles" size={11} color="#1A1205" /><Text style={styles.justText}>{stage === 'live' ? 'JUST ANNOUNCED' : 'LAST AWARD OF THE NIGHT'}</Text></View>
              <Text variant="label" style={{ color: GOLD_SOFT, marginTop: space.x3 }}>{latest.title}</Text>
              <Serif size={32} numberOfLines={2}>{event.winners[latest.id].nominee?.display_name}</Serif>
              {event.winners[latest.id].nominee?.subtitle ? <Text variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>{event.winners[latest.id].nominee?.subtitle}</Text> : null}
              <Pressable
                onPress={() => void shareAwardsUrl(awardsShareUrl(awardsPaths.category(latest.id)), `🏆 ${event.winners[latest.id].nominee?.display_name} wins ${latest.title} at the Hallyu Awards 2026!`)}
                style={styles.shareBtn}
              >
                <Ionicons name="share-social-outline" size={15} color={palette.white} />
                <Text variant="label" style={{ color: palette.white }}>Share the win</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        <View style={styles.list}>
          <Eyebrow>Running order</Eyebrow>
          {running.length === 0 && !error ? <Text variant="caption" tone="secondary">The running order will appear here.</Text> : null}
          {running.map((c, i) => {
            const wRow = event?.winners[c.id];
            const img = wRow ? awardImageUrl(wRow.nominee ?? null) : null;
            return (
              <Pressable key={c.id} onPress={() => router.push(awardsPaths.category(c.id))} style={[styles.row, wRow && styles.rowOpen]}>
                <Text numeric style={[styles.num, wRow && { color: GOLD }]}>{String(i + 1).padStart(2, '0')}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="label" style={{ color: palette.white }} numberOfLines={1}>{c.title}</Text>
                  {wRow ? (
                    <Text variant="caption" numberOfLines={1} style={{ color: GOLD_SOFT }}>{wRow.nominee?.display_name}</Text>
                  ) : (
                    <Text variant="caption" tone="secondary">{c.nominees.length} nominees · sealed</Text>
                  )}
                </View>
                {wRow ? (
                  img ? <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" /> : <Ionicons name="trophy" size={18} color={GOLD} />
                ) : (
                  <View style={styles.seal}><Ionicons name="mail-outline" size={15} color={GOLD} /></View>
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <View style={[styles.top, { paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title="" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  hero: { paddingHorizontal: space.x5, paddingBottom: space.x5, overflow: 'hidden', backgroundColor: '#000' },
  heroImg: { position: 'absolute', top: 0, left: 0, right: 0, width: '100%' },
  cta: { marginTop: space.x5, height: 52, borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  previewBtn: {
    marginTop: space.x3,
    height: 44,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.55)',
    backgroundColor: 'rgba(217,178,95,0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  latest: { marginHorizontal: space.x4, marginTop: space.x4, height: 420, maxWidth: 960, width: '100%', alignSelf: 'center', borderRadius: radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,178,95,0.6)', backgroundColor: palette.ink900 },
  latestBody: { position: 'absolute', left: space.x4, right: space.x4, bottom: space.x4 },
  justPill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: GOLD, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  justText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: '#1A1205' },
  shareBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', marginTop: space.x3, paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  list: { margin: space.x4, gap: space.x2, maxWidth: 960, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3, borderRadius: radius.lg, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.06)' },
  rowOpen: { borderColor: 'rgba(217,178,95,0.45)' },
  num: { width: 26, fontFamily: fonts.display, fontSize: 17, color: palette.gray500 },
  thumb: { width: 40, height: 52, borderRadius: 6 },
  seal: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(217,178,95,0.1)' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },

  // Cinematic reveal stage
  showRoot: { flex: 1, backgroundColor: '#050505' },
  showTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: space.x4, zIndex: 10 },
  showBadge: { color: GOLD_SOFT, fontFamily: fonts.bold, fontSize: 11, letterSpacing: 1.3 },
  showClose: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  showStage: { flex: 1, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.x5 },
  centerBlock: { width: '100%', maxWidth: 460, alignItems: 'center', gap: space.x3 },
  typeHeadline: { fontFamily: fonts.display, fontSize: 34, lineHeight: 40, color: '#fff', textAlign: 'center', marginTop: 8 },
  typeCategory: { fontFamily: fonts.display, fontSize: 26, lineHeight: 34, color: '#fff', textAlign: 'center', marginTop: 4 },
  showSub: { textAlign: 'center', lineHeight: 22, maxWidth: 360 },
  goldCta: {
    marginTop: space.x3,
    width: '100%',
    maxWidth: 340,
    height: 52,
    borderRadius: radius.full,
    overflow: 'hidden',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlineCta: {
    width: '100%',
    maxWidth: 340,
    height: 48,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.55)',
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  winnerCard: {
    marginTop: space.x3,
    width: '100%',
    maxWidth: 340,
    height: 360,
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: GOLD,
    backgroundColor: '#111',
  },
  winnerInner: { position: 'absolute', left: space.x4, right: space.x4, bottom: space.x4 },
  winnerPill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: GOLD, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  sealedTap: {
    marginTop: space.x4,
    width: 220,
    height: 160,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.45)',
    backgroundColor: 'rgba(217,178,95,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  finaleScroll: { width: '100%', maxWidth: 460, alignItems: 'center', paddingVertical: space.x6, gap: space.x3 },
  summaryGrid: { width: '100%', gap: space.x2, marginTop: space.x2 },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(217,178,95,0.3)',
  },
});
