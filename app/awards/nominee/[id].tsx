/**
 * Nominee detail — ceremonial spotlight, editorial context, phase-aware vote dock & share.
 */
import React, { useCallback, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Skeleton, Text, TopBar } from '../../../components/ui';
import { AwardsEmpty, Notice, shareAwardsUrl, type Phase } from '../../../components/awards/kit';
import {
  Eyebrow, GOLD, GOLD_SOFT, Reveal, Serif, VoteCelebration, WorldBadge,
} from '../../../components/awards/event';
import {
  categoryPhase, formatAwardSubtitle, formatWAT, isPendingEligibility, needsCreditConfirmation,
} from '../../../constants/awards';
import { fonts, palette, radius, space } from '../../../constants/theme';
import {
  AwardsError, awardImageUrl, awardsPaths, awardsShareUrl, castVote, fetchAwardNominee, recordShare,
  type AwardCategory, type AwardEdition, type AwardNominee, type AwardProgram,
} from '../../../lib/api/awards';
import { useAuth } from '../../../lib/auth';
import { haptic } from '../../../lib/hooks';

export default function NomineeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const auth = useAuth();
  const scrollY = useRef(new Animated.Value(0)).current;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nominee, setNominee] = useState<AwardNominee | null>(null);
  const [category, setCategory] = useState<AwardCategory | null>(null);
  const [program, setProgram] = useState<AwardProgram | null>(null);
  const [edition, setEdition] = useState<AwardEdition | null>(null);
  const [flash, setFlash] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [celebrate, setCelebrate] = useState<string | null>(null);

  const isAuthenticated = Boolean(auth.user) && auth.status === 'signedIn';

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setError(null);
      const res = await fetchAwardNominee(String(id));
      setNominee(res.nominee);
      setCategory(res.category);
      setProgram(res.program);
      setEdition(res.edition);
    } catch (e) {
      setError(e instanceof AwardsError && e.code === 'not_found'
        ? 'This nominee is not available.'
        : e instanceof Error ? e.message : 'Could not load this nominee.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const phase: Phase = category ? categoryPhase(category.status, category.opens_at, category.closes_at) : 'draft';
  const open = phase === 'open' || phase === 'closing_soon';

  const onVote = async () => {
    if (!nominee || !category || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await castVote({
        categoryId: category.id,
        nomineeId: nominee.id,
        returnTo: awardsPaths.nominee(nominee.id),
        nomineeName: nominee.display_name,
        isAuthenticated,
      });
      if (!res.ok && res.needsAuth) {
        router.push('/(auth)/sign-in');
        return;
      }
      haptic.success();
      setCelebrate(nominee.display_name);
      setFlash({ tone: 'ok', text: `Your vote for ${nominee.display_name} is recorded.` });
    } catch (e) {
      haptic.error();
      const code = e instanceof AwardsError ? e.code : 'vote_failed';
      setFlash({
        tone: 'warn',
        text: code === 'already_today' || code === 'vote_already_cast'
          ? 'You already voted in this category today. Come back tomorrow.'
          : code === 'voting_closed'
            ? 'Voting has closed for this category.'
            : e instanceof Error ? e.message : 'The vote could not be recorded.',
      });
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (!nominee) return;
    await shareAwardsUrl(
      awardsShareUrl(awardsPaths.nominee(nominee.id)),
      `${nominee.display_name} — Hallyu Awards 2026 nominee`,
    );
    await recordShare('nominee', nominee.id);
  };

  const image = awardImageUrl(nominee, 'w780');
  const cleanSub = formatAwardSubtitle(nominee?.subtitle);
  const pending = isPendingEligibility(nominee?.display_name, nominee?.subtitle);
  const confirmCredit = needsCreditConfirmation(nominee?.subtitle);
  const heroPadTop = insets.top + (width >= 720 ? 190 : 140);

  if (loading && !nominee) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" transparent title="" />
        <View style={[styles.wrap, { padding: space.x4, paddingTop: insets.top + 64, gap: space.x3 }]}>
          <Skeleton height={340} radius={radius.xl} />
          <Skeleton height={110} radius={radius.xl} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <Animated.ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 124 }}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: true })}
      >
        <View style={[styles.hero, { paddingTop: heroPadTop }]}>
          {image ? (
            <Animated.View style={[StyleSheet.absoluteFill, {
              transform: [
                { translateY: scrollY.interpolate({ inputRange: [-200, 0, 400], outputRange: [-40, 0, 140], extrapolateRight: 'clamp' }) },
                { scale: scrollY.interpolate({ inputRange: [-200, 0], outputRange: [1.22, 1.03], extrapolate: 'clamp' }) },
              ],
            }]}>
              <Image source={{ uri: image }} contentFit="cover" contentPosition="top" transition={380} style={[StyleSheet.absoluteFill, { opacity: 0.78 }]} />
            </Animated.View>
          ) : (
            <LinearGradient colors={['#2A0A12', '#10080C', '#000']} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient colors={['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0.82)', palette.ink1000]} locations={[0, 0.28, 0.68, 1]} style={StyleSheet.absoluteFill} />

          <Reveal delay={70} style={styles.heroInner}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <WorldBadge world={nominee?.world} />
              <Eyebrow>{category?.title ?? 'Official Nominee'}</Eyebrow>
            </View>
            <Serif size={width >= 720 ? 44 : 34} style={{ marginTop: 8 }}>{nominee?.display_name ?? 'Nominee'}</Serif>
            {cleanSub ? (
              <Text variant="bodySmall" style={{ color: GOLD_SOFT, marginTop: 6 }}>{cleanSub}</Text>
            ) : null}
            <Text variant="caption" style={{ color: 'rgba(255,255,255,0.68)', marginTop: 8 }}>
              {[program?.title, edition?.title].filter(Boolean).join(' · ')}
              {category?.closes_at && open ? ` · Closes ${formatWAT(category.closes_at)}` : ''}
            </Text>
          </Reveal>
        </View>

        <View style={styles.wrap}>
          {error ? <Notice tone="warn">{error}</Notice> : null}
          {!loading && !nominee && !error ? (
            <AwardsEmpty title="Nominee unavailable" body="This entry may not be published yet." actionLabel="Back to Awards" onAction={() => router.replace(awardsPaths.home())} />
          ) : null}

          {nominee ? (
            <>
              {flash ? (
                <View style={[styles.flash, flash.tone === 'warn' && { borderColor: 'rgba(232,163,61,0.5)' }]}>
                  <Ionicons name={flash.tone === 'ok' ? 'checkmark-circle' : 'alert-circle-outline'} size={16} color={flash.tone === 'ok' ? GOLD : palette.amber500} />
                  <Text variant="caption" style={{ color: palette.white, flex: 1 }}>{flash.text}</Text>
                </View>
              ) : null}

              {pending ? (
                <Notice tone="warn">Still airing across the 25 December deadline · final eligibility pending verification.</Notice>
              ) : null}
              {confirmCredit ? (
                <Notice tone="info">Official studio credit (artist / performer) is pending final confirmation.</Notice>
              ) : null}

              {nominee.editorial ? (
                <Reveal index={1} style={styles.editorialCard}>
                  <Eyebrow>Awards dossier</Eyebrow>
                  <Text variant="body" style={{ color: 'rgba(255,255,255,0.84)', marginTop: 8, lineHeight: 23 }}>{nominee.editorial}</Text>
                </Reveal>
              ) : null}

              {!open ? (
                <Notice>
                  {phase === 'scheduled' ? 'Voting has not opened for this category yet.'
                    : phase === 'published' ? 'This category has been officially published.'
                    : phase === 'closed' || phase === 'verifying' ? 'Voting has closed for this category.'
                    : 'This category is not part of the live ballot.'}
                </Notice>
              ) : null}

              <View style={styles.navActions}>
                <Pressable onPress={() => router.push(awardsPaths.category(nominee.category_id))} style={styles.secondaryBtn} accessibilityRole="button">
                  <Ionicons name="albums-outline" size={16} color={GOLD_SOFT} />
                  <Text variant="label" style={{ color: palette.white }}>View Full Category Ballot</Text>
                </Pressable>
                <Pressable onPress={() => void onShare()} style={styles.secondaryBtn} accessibilityRole="button">
                  <Ionicons name="share-social-outline" size={16} color={GOLD_SOFT} />
                  <Text variant="label" style={{ color: palette.white }}>Share Nominee</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      </Animated.ScrollView>

      <View style={[styles.topBar, { paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar
          mode="stack"
          transparent
          safeTop={false}
          title=""
          right={
            nominee ? (
              <Pressable onPress={() => void onShare()} hitSlop={10} accessibilityLabel="Share nominee" style={styles.roundBtn}>
                <Ionicons name="share-outline" size={18} color={palette.white} />
              </Pressable>
            ) : undefined
          }
        />
      </View>

      {nominee && open ? (
        <View style={[styles.dock, { paddingBottom: insets.bottom + space.x3 }]}>
          <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.92)', '#000']} style={StyleSheet.absoluteFill} pointerEvents="none" />
          <View style={styles.dockInner}>
            <Pressable
              onPress={() => void onVote()}
              disabled={busy}
              accessibilityRole="button"
              style={({ pressed }) => [styles.dockBtn, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }]}
            >
              <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Ionicons name="trophy" size={17} color="#1A1205" />
              <Text variant="button" numberOfLines={1} style={{ color: '#1A1205', letterSpacing: 0.25 }}>
                {busy ? 'Casting vote…' : isAuthenticated ? `Lock In Vote · ${nominee.display_name}` : 'Sign in to vote'}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      <VoteCelebration name={celebrate} onDone={() => setCelebrate(null)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  hero: { paddingHorizontal: space.x4, paddingBottom: space.x5, overflow: 'hidden', backgroundColor: '#000' },
  heroInner: { width: '100%', maxWidth: 960, alignSelf: 'center' },
  wrap: { width: '100%', maxWidth: 960, alignSelf: 'center', padding: space.x4, gap: space.x3 },
  flash: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: space.x3, borderRadius: radius.md, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.45)' },
  editorialCard: { padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.28)' },
  navActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x2 },
  secondaryBtn: { flex: 1, minWidth: 160, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.full, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.34)', paddingHorizontal: space.x4 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0 },
  roundBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.45)' },
  dock: { position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: space.x4, paddingTop: space.x4 },
  dockInner: { width: '100%', maxWidth: 680, alignSelf: 'center' },
  dockBtn: { height: 56, borderRadius: radius.full, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: 'rgba(255,245,214,0.65)', shadowColor: GOLD, shadowOpacity: 0.35, shadowRadius: 16, shadowOffset: { width: 0, height: 6 } },
});
