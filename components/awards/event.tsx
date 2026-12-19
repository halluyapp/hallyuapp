/**
 * Hallyu Awards — event surfaces. The awards are presented as a live event (poster hero, stage
 * timeline, ballot progress, poster-style category cards and portrait nominee tiles), not a list
 * of settings. Ceremonial type uses Playfair Display; everything else stays on Pretendard.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions, type TextStyle, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../ui';
import {
  AWARDS_WORLDS, countdownParts, formatAwardSubtitle, formatLiveVotePct, formatVoteCount, formatWAT, inferCategoryWorld,
  worldMeta, type AwardsWorldFilter, type CountdownParts,
} from '../../constants/awards';
import { fonts, palette, radius, space } from '../../constants/theme';
import {
  awardImageUrl, type AwardCategory, type AwardEdition, type AwardLeader, type AwardNominee,
  type AwardRecognition, type EventStage,
} from '../../lib/api/awards';

export const AWARDS_POSTER = require('../../assets/awards/poster-2026.jpg');
const GOLD = '#D9B25F';
const GOLD_SOFT = '#F3D58C';

export function Serif({ children, size = 30, style, numberOfLines, color }: {
  children: React.ReactNode; size?: number; style?: object; numberOfLines?: number; color?: string;
}) {
  return (
    <Text
      numberOfLines={numberOfLines}
      maxFontSizeMultiplier={1.25}
      style={[{ fontFamily: fonts.display, fontSize: size, lineHeight: Math.round(size * 1.12), color: color ?? palette.white, letterSpacing: 0.2 }, style]}
    >
      {children}
    </Text>
  );
}

export function Eyebrow({ children, color = GOLD, style }: { children: React.ReactNode; color?: string; style?: object }) {
  return <Text variant="overline" style={[{ color, letterSpacing: 2.2 }, style]}>{children}</Text>;
}

/** Fade + rise on mount. Staggers by `index` so rails and grids cascade in like a title sequence. */
export function Reveal({ children, index = 0, delay = 0, distance = 18, style }: {
  children: React.ReactNode; index?: number; delay?: number; distance?: number; style?: ViewStyle | ViewStyle[];
}) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const anim = Animated.timing(v, {
      toValue: 1, duration: 560, delay: delay + Math.min(index, 10) * 70,
      easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [v, index, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

function useTicker(iso: string | null | undefined): CountdownParts {
  const [p, setP] = useState(() => countdownParts(iso));
  useEffect(() => {
    setP(countdownParts(iso));
    if (!iso) return;
    const id = setInterval(() => setP(countdownParts(iso)), 1000);
    return () => clearInterval(id);
  }, [iso]);
  return p;
}

function Pulse({ color = palette.glow, size = 8 }: { color?: string; size?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [v]);
  return (
    <View style={{ width: size * 2, height: size * 2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={{ position: 'absolute', width: size * 2, height: size * 2, borderRadius: size, backgroundColor: color, opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.45] }), transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.2] }) }] }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
}

export function stageLabel(stage: EventStage): { label: string; color: string } {
  switch (stage) {
    case 'voting': return { label: 'Live · Fan voting open', color: palette.glow };
    case 'closing': return { label: 'Final hours · Voting closing', color: palette.amber500 };
    case 'countdown': return { label: 'Voting closed · Ceremony next', color: GOLD };
    case 'live': return { label: 'Live now · The ceremony', color: palette.glow };
    default: return { label: 'Winners announced', color: GOLD };
  }
}

export function BigCountdown({ iso, label }: { iso: string | null | undefined; label: string }) {
  const p = useTicker(iso);
  if (!iso) return null;
  const cells: [string, string][] = [['Days', p.d], ['Hrs', p.h], ['Min', p.m], ['Sec', p.s]];
  return (
    <View style={{ alignItems: 'center' }}>
      <Eyebrow color="rgba(255,255,255,0.7)">{label}</Eyebrow>
      <View style={styles.cdRow} accessibilityLabel={`${label}: ${p.d} days ${p.h} hours ${p.m} minutes`}>
        {cells.map(([k, v], i) => (
          <React.Fragment key={k}>
            {i > 0 ? <Text style={styles.cdColon}>:</Text> : null}
            <View style={styles.cdCell}>
              <Text numeric style={styles.cdFig}>{v}</Text>
              <Text style={styles.cdUnit}>{k}</Text>
            </View>
          </React.Fragment>
        ))}
      </View>
      <Text variant="caption" style={{ color: 'rgba(255,255,255,0.6)', marginTop: 6 }}>{formatWAT(iso)}</Text>
    </View>
  );
}

export function AnimatedPctNumber({
  value,
  style,
}: {
  value: number;
  style?: TextStyle | TextStyle[];
}) {
  const target = Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(0);

  useEffect(() => {
    const startVal = currentRef.current;
    if (typeof requestAnimationFrame === 'undefined' || Math.abs(target - startVal) < 0.0005) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    let raf = 0;
    const duration = 520;
    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (target - startVal) * eased;
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <Text numeric style={[{ fontVariant: ['tabular-nums'] }, style]}>
      {formatLiveVotePct(display)}
    </Text>
  );
}

export function AnimatedVoteCount({
  value,
  style,
}: {
  value: number;
  style?: TextStyle | TextStyle[];
}) {
  const target = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
  const [display, setDisplay] = useState(target);
  const currentRef = useRef(target);

  useEffect(() => {
    const startVal = currentRef.current;
    if (typeof requestAnimationFrame === 'undefined' || Math.abs(target - startVal) < 1) {
      currentRef.current = target;
      setDisplay(target);
      return;
    }
    let raf = 0;
    const duration = 420;
    const startedAt = Date.now();
    const tick = () => {
      const elapsed = Date.now() - startedAt;
      const t = Math.min(1, elapsed / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(startVal + (target - startVal) * eased);
      currentRef.current = next;
      setDisplay(next);
      if (t < 1) {
        raf = requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplay(target);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);

  return (
    <Text numeric style={[{ fontVariant: ['tabular-nums'] }, style]}>
      {formatVoteCount(display)}
    </Text>
  );
}

export function AnimatedPctBar({
  pct,
  leading,
  height = 4,
}: {
  pct: number;
  leading?: boolean;
  height?: number;
}) {
  const clamped = Number.isFinite(pct) ? Math.max(0, Math.min(100, pct)) : 0;
  const visualFrac = clamped > 0 ? Math.max(0.02, clamped / 100) : 0;
  const [trackW, setTrackW] = useState(0);
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(anim, {
      toValue: visualFrac,
      duration: 540,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [anim, visualFrac]);

  const tx = trackW > 0
    ? anim.interpolate({
        inputRange: [0, 1],
        outputRange: [-trackW, 0],
      })
    : -1000;

  return (
    <View
      onLayout={(e) => {
        const nextW = e.nativeEvent.layout.width;
        if (nextW > 0 && Math.abs(nextW - trackW) > 0.5) setTrackW(nextW);
      }}
      style={[styles.pctTrack, { height }]}
    >
      <Animated.View
        style={[
          styles.pctFill,
          {
            height,
            width: '100%',
            backgroundColor: leading ? GOLD : 'rgba(255,255,255,0.72)',
            opacity: visualFrac > 0 ? 1 : 0,
            transform: [{ translateX: tx }],
          },
        ]}
      />
    </View>
  );
}

export function EventHero({ edition, stage, turnout, onPrimary, primaryLabel, onSecondary, secondaryLabel, onPromoAds, promoLabel, topInset = 0, scrollY, awardCount = 53 }: {
  edition: AwardEdition | null; stage: EventStage; turnout: { votes: number; voters: number };
  onPrimary: () => void; primaryLabel: string; onSecondary?: () => void; secondaryLabel?: string;
  onPromoAds?: () => void; promoLabel?: string; topInset?: number;
  scrollY?: Animated.Value; awardCount?: number;
}) {
  const intro = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(intro, { toValue: 1, duration: 1400, easing: Easing.out(Easing.exp), useNativeDriver: true }).start();
  }, [intro]);
  const posterMotion = scrollY
    ? {
        transform: [
          { translateY: scrollY.interpolate({ inputRange: [-200, 0, 600], outputRange: [-60, 0, 240], extrapolateRight: 'clamp' }) },
          { scale: Animated.multiply(
              intro.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }),
              scrollY.interpolate({ inputRange: [-200, 0], outputRange: [1.25, 1], extrapolate: 'clamp' }),
            ) },
        ],
        opacity: intro.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }),
      }
    : { transform: [{ scale: intro.interpolate({ inputRange: [0, 1], outputRange: [1.12, 1] }) }], opacity: intro };
  const s = stageLabel(stage);
  const { width: winW } = useWindowDimensions();
  const isWide = winW >= 640;
  const posterW = isWide ? 440 : winW;
  const posterH = Math.round(posterW * 1.79);
  const heroPaddingTop = isWide
    ? Math.max(topInset + 68, 280)
    : Math.max(topInset + 64, Math.min(268, Math.round(winW * 0.68)));
  const target = stage === 'voting' || stage === 'closing' ? edition?.closes_at : stage === 'countdown' ? edition?.ceremony_at : null;
  const targetLabel = stage === 'countdown' ? 'Ceremony begins in' : 'Voting closes in';
  return (
    <View style={[styles.hero, { paddingTop: heroPaddingTop }]}>
      <LinearGradient
        colors={['rgba(138, 17, 41, 0.24)', 'rgba(0,0,0,0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 0.65 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {/* Official poster: logo + trophy on top, its own printed title faded out below the trophy. */}
      <View style={styles.heroImgWrap}>
        <Animated.View style={[isWide ? { width: '100%', maxWidth: 520 } : { width: '100%' }, posterMotion]}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={{ width: '100%', height: posterH }} />
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.9)', '#000', '#000']} locations={[0, 0.08, 0.3, 0.5, 0.62, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: posterH }} />
        </Animated.View>
      </View>
      <Reveal delay={350} style={styles.heroBody}>
        <View style={styles.livePill}>
          {stage === 'voting' || stage === 'live' ? <Pulse color={s.color} size={6} /> : <Ionicons name="sparkles" size={11} color={s.color} />}
          <Text variant="label" style={{ color: palette.white, letterSpacing: 0.4 }}>{s.label}</Text>
        </View>
        <Serif size={isWide ? 48 : 40} style={{ textAlign: 'center', marginTop: space.x3 }}>{edition?.title ?? 'Hallyu Awards 2026'}</Serif>
        <Text variant="bodySmall" style={{ color: GOLD_SOFT, textAlign: 'center', letterSpacing: 1.6, marginTop: 6 }}>
          {(edition?.tagline ?? 'The Official 2026 Honors · K-Drama, C-Drama, Anime, BL & Film').toUpperCase()}
        </Text>
        <View style={styles.heroRule} />
        {target ? <BigCountdown iso={target} label={targetLabel} /> : null}
        {turnout.votes > 0 ? (
          <Text variant="caption" style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: space.x3 }}>
            <Text variant="caption" numeric style={{ color: palette.white, fontFamily: fonts.bold }}>{turnout.votes.toLocaleString()}</Text> {turnout.votes === 1 ? 'vote' : 'votes'} from{' '}
            <Text variant="caption" numeric style={{ color: palette.white, fontFamily: fonts.bold }}>{turnout.voters.toLocaleString()}</Text> {turnout.voters === 1 ? 'fan' : 'fans'} so far
          </Text>
        ) : stage === 'voting' || stage === 'closing' ? (
          <Text variant="caption" style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: space.x3 }}>
            {awardCount} awards across K-Drama, C-Drama, Anime, BL &amp; Film. Cast your ballot now.
          </Text>
        ) : null}
        <Pressable onPress={onPrimary} accessibilityRole="button" style={({ pressed }) => [styles.goldCta, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }]}>
          <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={styles.goldCtaInner}>
            <Ionicons name="trophy" size={16} color="#1A1205" />
            <Text variant="button" style={{ color: '#1A1205', letterSpacing: 0.3 }}>{primaryLabel}</Text>
          </View>
        </Pressable>
        {onSecondary && secondaryLabel ? (
          <Pressable onPress={onSecondary} accessibilityRole="button" style={styles.ghostCta}>
            <Text variant="label" style={{ color: palette.white }}>{secondaryLabel}</Text>
          </Pressable>
        ) : null}
        {onPromoAds ? (
          <Pressable onPress={onPromoAds} accessibilityRole="button" style={[styles.ghostCta, { borderColor: 'rgba(217,178,95,0.45)', backgroundColor: 'rgba(217,178,95,0.08)', flexDirection: 'row', gap: 8 }]}>
            <Ionicons name="videocam" size={15} color={GOLD_SOFT} />
            <Text variant="label" style={{ color: GOLD_SOFT }}>{promoLabel ?? 'Watch Official Motion Ad · Cinema Reels'}</Text>
          </Pressable>
        ) : null}
      </Reveal>
    </View>
  );
}

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'Africa/Lagos' });
function shortDay(iso?: string | null): string { try { return iso ? DAY.format(new Date(iso)) : '—'; } catch { return '—'; } }

export function StageTimeline({ edition, stage }: { edition: AwardEdition | null; stage: EventStage }) {
  const order: EventStage[] = ['voting', 'countdown', 'live', 'results'];
  const idx = stage === 'closing' ? 0 : order.indexOf(stage);
  const steps = [
    { title: 'Nominees', when: 'Announced', icon: 'ribbon-outline' as const },
    { title: 'Fan voting', when: `${shortDay(edition?.opens_at)} – ${shortDay(edition?.closes_at)}`, icon: 'heart-outline' as const },
    { title: 'Ceremony', when: edition?.ceremony_at ? `${shortDay(edition.ceremony_at)} · 8 PM WAT` : 'To be announced', icon: 'mic-outline' as const },
    { title: 'Hall of Fame', when: 'Forever', icon: 'trophy-outline' as const },
  ];
  // step 0 always done; step i (1..3) active when idx === i-1
  return (
    <View style={styles.timeline}>
      {steps.map((st, i) => {
        const done = i === 0 || i - 1 < idx;
        const active = i > 0 && i - 1 === idx;
        const c = active ? GOLD : done ? 'rgba(217,178,95,0.55)' : palette.gray500;
        return (
          <View key={st.title} style={styles.tStep}>
            <View style={styles.tTrack}>
              <View style={[styles.tLine, { backgroundColor: i === 0 ? 'transparent' : done || active ? 'rgba(217,178,95,0.5)' : palette.ink700 }]} />
              <View style={[styles.tDot, { borderColor: c, backgroundColor: active ? GOLD : palette.ink1000 }]}>
                <Ionicons name={done && !active ? 'checkmark' : st.icon} size={12} color={active ? '#1A1205' : c} />
              </View>
              <View style={[styles.tLine, { backgroundColor: i === steps.length - 1 ? 'transparent' : i - 1 < idx ? 'rgba(217,178,95,0.5)' : palette.ink700 }]} />
            </View>
            <Text variant="label" align="center" style={{ color: active ? palette.white : done ? palette.gray500 : palette.gray500, marginTop: 6 }}>{st.title}</Text>
            <Text variant="caption" align="center" style={{ color: active ? GOLD_SOFT : 'rgba(142,142,147,0.8)', fontSize: 11 }}>{st.when}</Text>
          </View>
        );
      })}
    </View>
  );
}

export function BallotProgress({
  voted,
  total,
  signedIn,
  worldLabel,
  onSwitchWorld,
  onPress,
}: {
  voted: number;
  total: number;
  signedIn: boolean;
  worldLabel?: string | null;
  onSwitchWorld?: () => void;
  onPress?: () => void;
}) {
  const pct = total > 0 ? Math.min(1, voted / total) : 0;
  const done = total > 0 && voted >= total;
  return (
    <View style={styles.ballot}>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 }}>
          <Eyebrow>{signedIn ? 'Your ballot today' : 'Your ballot'}</Eyebrow>
          {onSwitchWorld ? (
            <Pressable
              onPress={onSwitchWorld}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Choose voting world"
              style={{ minHeight: 32, justifyContent: 'center', paddingHorizontal: 4 }}
            >
              <Text variant="caption" style={{ color: GOLD_SOFT, fontFamily: fonts.semibold }}>
                {worldLabel ? `${worldLabel} · Change` : 'Choose world'}
              </Text>
            </Pressable>
          ) : worldLabel ? (
            <Text variant="caption" style={{ color: GOLD_SOFT }}>{worldLabel}</Text>
          ) : null}
        </View>
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : undefined}
          style={{ marginTop: 4 }}
        >
          <Text variant="title">
            {!signedIn ? 'Sign in to vote' : done ? 'Ballot complete for today' : `${voted} of ${total} categories voted`}
          </Text>
          <Text variant="caption" tone="secondary" style={{ marginTop: 2 }}>
            {!signedIn ? 'Every fan gets one vote per category, every day until 25 Dec.'
              : done ? 'Come back tomorrow — your votes refresh at midnight WAT.'
              : 'One vote per category, every day. Votes refresh at midnight WAT.'}
          </Text>
          <View style={styles.progressTrack}>
            <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.progressFill, { width: `${Math.max(signedIn ? 3 : 0, pct * 100)}%` }]} />
          </View>
        </Pressable>
      </View>
      <Pressable
        onPress={onPress}
        disabled={!onPress}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel="Open next category on ballot"
        style={styles.ballotRing}
      >
        <Text numeric style={{ fontFamily: fonts.display, fontSize: 22, color: done ? GOLD : palette.white }}>{signedIn ? voted : '—'}</Text>
        <Text variant="caption" style={{ fontSize: 10, color: palette.gray500 }}>of {total}</Text>
      </Pressable>
    </View>
  );
}

export function WorldBadge({ world, style }: { world?: string | null; style?: ViewStyle }) {
  if (!world) return null;
  const meta = worldMeta(world);
  const label = meta?.badge ?? 'GLOBAL';
  const color = meta?.accent ?? GOLD_SOFT;
  return (
    <Text style={[{ fontFamily: fonts.bold, fontSize: 9.5, letterSpacing: 1.2, color, textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 4 }, style]}>
      {label}
    </Text>
  );
}

function Initial({ name, style }: { name: string; style: object }) {
  return (
    <LinearGradient colors={['#2A2116', '#0F0F10']} style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, color: GOLD }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </LinearGradient>
  );
}

export function CategoryPosterCard({ category, leader, votedToday, winner, onPress, width = 248, index = 0 }: {
  category: AwardCategory & { nominees: AwardNominee[] }; leader?: AwardLeader | null; votedToday?: boolean;
  winner?: AwardRecognition | null; onPress: () => void; width?: number; index?: number;
}) {
  const leadId = winner?.winner_nominee_id ?? leader?.nominee_id ?? null;
  const lead = category.nominees.find((n) => n.id === leadId) ?? category.nominees[0] ?? null;
  const leadImg = awardImageUrl(lead, 'w780');
  const thumbs = category.nominees.filter((n) => n.id !== lead?.id).slice(0, 4);
  const w = inferCategoryWorld(category);
  const meta = worldMeta(w);
  const worldScopeText = category.scope?.trim() || meta?.short || 'Global';
  const h = Math.round(width * 1.28);
  const press = useRef(new Animated.Value(0)).current;
  const pressTo = (to: number) => Animated.spring(press, { toValue: to, friction: 7, tension: 160, useNativeDriver: true }).start();
  return (
    <Reveal index={index}>
      <Pressable onPress={onPress} onPressIn={() => pressTo(1)} onPressOut={() => pressTo(0)} accessibilityRole="button"
        accessibilityLabel={`${category.title}, ${worldScopeText}, ${category.nominees.length} nominees${leader ? `, ${leader.display_name} leading` : ''}`}>
        <Animated.View style={[styles.catCard, { width, height: h, transform: [{ scale: press.interpolate({ inputRange: [0, 1], outputRange: [1, 0.975] }) }] }]}>
          {leadImg ? (
            <Image source={{ uri: leadImg }} contentFit="cover" transition={350} style={StyleSheet.absoluteFill} />
          ) : (
            <Initial name={category.title} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.97)']} locations={[0, 0.28, 0.6, 1]} style={StyleSheet.absoluteFill} />
          <View style={styles.catTop}>
            <View style={[styles.catWorld, { borderColor: meta?.accent ?? GOLD_SOFT }]}>
              <Text style={[styles.catWorldText, { color: meta?.accent ?? GOLD_SOFT }]}>{worldScopeText.toUpperCase()}</Text>
            </View>
            {votedToday ? (
              <View style={styles.votedBadge}><Ionicons name="checkmark" size={11} color="#1A1205" /><Text style={styles.votedText}>VOTED</Text></View>
            ) : null}
          </View>
          <View style={styles.catTitleWrap}>
            <Serif size={width >= 300 ? 24 : 21} numberOfLines={2}>{category.title}</Serif>
            <View style={styles.catRule} />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {winner?.nominee ? (
                <>
                  <Ionicons name="trophy" size={13} color={GOLD} />
                  <Text variant="caption" numberOfLines={1} style={{ color: GOLD_SOFT, flex: 1 }}>{winner.nominee.display_name}</Text>
                </>
              ) : leader ? (
                <>
                  <Ionicons name="trending-up" size={13} color={GOLD} />
                  <Text variant="caption" numberOfLines={1} style={{ color: palette.white, flex: 1 }}>
                    <Text variant="caption" style={{ color: 'rgba(255,255,255,0.6)' }}>Leading · </Text>{leader.display_name}
                  </Text>
                </>
              ) : (
                <Text variant="caption" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', flex: 1 }}>{category.nominees.length} nominees · Cast your vote</Text>
              )}
            </View>
            {thumbs.length > 0 ? (
              <View style={styles.catThumbs}>
                {thumbs.map((n, i) => {
                  const u = awardImageUrl(n, 'w342');
                  return (
                    <View key={n.id} style={[styles.catThumb, { marginLeft: i ? -8 : 0, zIndex: 10 - i }]}>
                      {u ? <Image source={{ uri: u }} contentFit="cover" style={StyleSheet.absoluteFill} /> : <Initial name={n.display_name} style={StyleSheet.absoluteFill} />}
                    </View>
                  );
                })}
                {category.nominees.length > thumbs.length + 1 ? (
                  <Text variant="caption" style={{ color: 'rgba(255,255,255,0.6)', marginLeft: 8, fontSize: 11 }}>+{category.nominees.length - thumbs.length - 1}</Text>
                ) : null}
              </View>
            ) : null}
          </View>
        </Animated.View>
      </Pressable>
    </Reveal>
  );
}

/** Ballot world picker: poster cards per world with a live backdrop from its nominees. */
export function WorldSwitcher({ value, onChange, counts, backdrops, totalCount }: {
  value: AwardsWorldFilter; onChange: (w: AwardsWorldFilter) => void;
  counts: Record<string, number>; backdrops: Record<string, string | null>; totalCount: number;
}) {
  const { width } = useWindowDimensions();
  const compact = width < 520;
  const items: { key: AwardsWorldFilter; label: string; accent: string; count: number }[] = [
    { key: 'all', label: 'All Awards', accent: GOLD_SOFT, count: totalCount },
    ...AWARDS_WORLDS.filter((w) => (counts[w.key] ?? 0) > 0).map((w) => ({ key: w.key as AwardsWorldFilter, label: w.short, accent: w.accent, count: counts[w.key] ?? 0 })),
  ];
  return (
    <View style={[styles.wsRow, compact && { flexWrap: 'wrap' }]}>
      {items.map((it, i) => {
        const active = value === it.key;
        const bg = it.key === 'all' ? null : backdrops[it.key] ?? null;
        return (
          <Reveal key={it.key} index={i} distance={10} style={compact ? { width: '48.5%' } : { flex: 1 }}>
            <Pressable onPress={() => onChange(it.key)} accessibilityRole="button" accessibilityState={{ selected: active }}
              accessibilityLabel={`${it.label}, ${it.count} awards`}
              style={({ pressed }) => [styles.wsCard, active && { borderColor: it.accent, borderWidth: 1.5 }, pressed && { transform: [{ scale: 0.97 }] }]}>
              {bg ? <Image source={{ uri: bg }} contentFit="cover" style={[StyleSheet.absoluteFill, { opacity: active ? 0.75 : 0.4 }]} /> : (
                <LinearGradient colors={['#3A2A10', '#120D05']} style={StyleSheet.absoluteFill} />
              )}
              <LinearGradient colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.88)']} style={StyleSheet.absoluteFill} />
              <Text numeric style={{ fontFamily: fonts.display, fontSize: 20, color: active ? it.accent : palette.white }}>{it.count}</Text>
              <Text numberOfLines={1} style={{ fontFamily: active ? fonts.bold : fonts.semibold, fontSize: 11.5, letterSpacing: 0.4, color: palette.white }}>{it.label}</Text>
              {active ? <View style={[styles.wsDot, { backgroundColor: it.accent }]} /> : null}
            </Pressable>
          </Reveal>
        );
      })}
    </View>
  );
}

/** Gold seal that blooms over the ballot when a vote lands. */
export function VoteCelebration({ name, onDone }: { name: string | null; onDone: () => void }) {
  const v = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!name) return;
    v.setValue(0); ring.setValue(0);
    Animated.parallel([
      Animated.sequence([
        Animated.spring(v, { toValue: 1, friction: 6, tension: 90, useNativeDriver: true }),
        Animated.delay(900),
        Animated.timing(v, { toValue: 2, duration: 320, easing: Easing.in(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.timing(ring, { toValue: 1, duration: 1100, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) onDone(); });
  }, [name, v, ring, onDone]);
  if (!name) return null;
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.celebrate, { opacity: v.interpolate({ inputRange: [0, 0.4, 1, 2], outputRange: [0, 1, 1, 0] }) }]}>
      <Animated.View style={[styles.celebrateRing, { opacity: ring.interpolate({ inputRange: [0, 1], outputRange: [0.8, 0] }), transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [0.4, 2.6] }) }] }]} />
      <Animated.View style={[styles.celebrateSeal, { transform: [{ scale: v.interpolate({ inputRange: [0, 1, 2], outputRange: [0.5, 1, 1.08] }) }] }]}>
        <LinearGradient colors={['#FBE3A4', GOLD_SOFT, GOLD, '#B5842E']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <Ionicons name="trophy" size={34} color="#1A1205" />
      </Animated.View>
      <Eyebrow style={{ marginTop: space.x4 }}>Vote cast</Eyebrow>
      <Serif size={26} style={{ textAlign: 'center', marginTop: 6, paddingHorizontal: space.x6 }} numberOfLines={2}>{name}</Serif>
    </Animated.View>
  );
}

export function NomineeTile({ nominee, selected, myPickToday, leading, votes, pct, disabled, onPress, onLongPress, width, index = 0, dimmed }: {
  nominee: AwardNominee; selected?: boolean; myPickToday?: boolean; leading?: boolean; votes?: number | null; pct?: number | null;
  disabled?: boolean; onPress?: () => void; onLongPress?: () => void; width: number; index?: number; dimmed?: boolean;
}) {
  const img = awardImageUrl(nominee, width > 200 ? 'w780' : 'w500');
  const h = Math.round(width * 1.5);
  const scaleAnim = useRef(new Animated.Value(selected ? 1.02 : 1)).current;
  const cleanSub = formatAwardSubtitle(nominee.subtitle);
  const tallyLabel = typeof votes === 'number'
    ? `, ${formatVoteCount(votes)}`
    : typeof pct === 'number'
      ? `, ${formatLiveVotePct(pct)}`
      : '';

  useEffect(() => {
    Animated.spring(scaleAnim, {
      toValue: selected ? 1.018 : 1,
      friction: 7,
      tension: 140,
      useNativeDriver: true,
    }).start();
  }, [scaleAnim, selected]);

  return (
    <Reveal index={index} delay={120}>
    <Animated.View style={{ transform: [{ scale: scaleAnim }], opacity: dimmed ? 0.55 : 1 }}>
      <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled || !onPress} accessibilityRole="button"
        accessibilityState={{ selected: Boolean(selected) }}
        accessibilityLabel={`${nominee.display_name}${cleanSub ? `, ${cleanSub}` : ''}${leading ? ', currently leading' : ''}${tallyLabel}`}
        style={({ pressed }) => [styles.tile, { width, height: h }, selected && styles.tileSelected, myPickToday && styles.tileMine, pressed && { transform: [{ scale: 0.98 }] }]}>
        {img ? <Image source={{ uri: img }} contentFit="cover" transition={250} style={StyleSheet.absoluteFill} /> : <Initial name={nominee.display_name} style={StyleSheet.absoluteFill} />}
        <LinearGradient colors={['rgba(0,0,0,0.42)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.62)', 'rgba(0,0,0,0.96)']} locations={[0, 0.25, 0.58, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.tileTop}>
          <WorldBadge world={nominee.world} />
          {leading ? <View style={styles.crown}><Ionicons name="trending-up" size={11} color="#1A1205" /><Text style={styles.crownText}>LEADING</Text></View> : null}
        </View>
        {selected || myPickToday ? (
          <View style={[styles.check, myPickToday && { backgroundColor: GOLD }, selected && !myPickToday && { backgroundColor: 'rgba(217,178,95,0.92)', borderColor: '#FFF5D6' }]}>
            <Ionicons name="checkmark" size={16} color="#1A1205" />
          </View>
        ) : null}
        <View style={styles.tileBody}>
          <Text variant="titleSmall" numberOfLines={2} style={{ color: palette.white }}>{nominee.display_name}</Text>
          {cleanSub ? <Text variant="caption" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.72)', fontSize: 11.5 }}>{cleanSub}</Text> : null}
          {typeof votes === 'number' || typeof pct === 'number' ? (
            <View style={{ marginTop: 6 }}>
              <AnimatedPctBar pct={typeof pct === 'number' ? pct : (votes && votes > 0 ? 100 : 0)} leading={Boolean(leading)} height={3} />
              {typeof votes === 'number' ? (
                <AnimatedVoteCount value={votes} style={{ fontFamily: fonts.bold, fontSize: 12, color: leading ? GOLD_SOFT : palette.white, marginTop: 3 }} />
              ) : (
                <AnimatedPctNumber value={pct ?? 0} style={{ fontFamily: fonts.bold, fontSize: 12, color: leading ? GOLD_SOFT : palette.white, marginTop: 3 }} />
              )}
            </View>
          ) : null}
        </View>
      </Pressable>
    </Animated.View>
    </Reveal>
  );
}

export function SectionTitle({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: React.ReactNode }) {
  return (
    <Reveal distance={10} style={styles.sectionHead}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <Serif size={26} style={{ marginTop: 2 }}>{title}</Serif>
        <LinearGradient colors={[GOLD, 'rgba(217,178,95,0)']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 1, width: 96, marginTop: 8 }} />
      </View>
      {right}
    </Reveal>
  );
}

export { GOLD, GOLD_SOFT };

const styles = StyleSheet.create({
  hero: { backgroundColor: '#000', overflow: 'hidden', alignItems: 'center' },
  heroImgWrap: { position: 'absolute', top: 0, left: 0, right: 0, width: '100%', alignItems: 'center' },
  heroBody: { paddingHorizontal: space.x5, paddingBottom: space.x5, alignItems: 'center', width: '100%', maxWidth: 560 },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.full, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  heroRule: { width: 72, height: 1, backgroundColor: GOLD, opacity: 0.7, marginVertical: space.x4 },
  cdRow: { flexDirection: 'row', alignItems: 'flex-start', marginTop: 8 },
  cdCell: { alignItems: 'center', minWidth: 56 },
  cdFig: { fontFamily: fonts.display, fontSize: 36, lineHeight: 42, color: palette.white, fontVariant: ['tabular-nums'] },
  cdUnit: { fontFamily: fonts.semibold, fontSize: 10, letterSpacing: 1.4, color: 'rgba(255,255,255,0.55)', textTransform: 'uppercase' },
  cdColon: { fontFamily: fonts.display, fontSize: 28, lineHeight: 40, color: 'rgba(217,178,95,0.6)', marginHorizontal: 2 },
  goldCta: { marginTop: space.x5, height: 56, alignSelf: 'stretch', borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,242,204,0.55)', shadowColor: GOLD, shadowOpacity: 0.3, shadowRadius: 14, shadowOffset: { width: 0, height: 4 } },
  goldCtaInner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  ghostCta: { marginTop: space.x2, height: 46, alignSelf: 'stretch', borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.28)', backgroundColor: 'rgba(255,255,255,0.04)' },
  timeline: { flexDirection: 'row', paddingHorizontal: space.x2, paddingVertical: space.x4 },
  tStep: { flex: 1, alignItems: 'center' },
  tTrack: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch' },
  tLine: { flex: 1, height: 1 },
  tDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  ballot: { flexDirection: 'row', alignItems: 'center', gap: space.x4, marginHorizontal: space.x4, padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.28)' },
  progressTrack: { height: 4, borderRadius: 2, backgroundColor: palette.ink700, marginTop: space.x3, overflow: 'hidden' },
  progressFill: { height: 4, borderRadius: 2 },
  ballotRing: { width: 64, height: 64, borderRadius: 32, borderWidth: 1.5, borderColor: 'rgba(217,178,95,0.6)', alignItems: 'center', justifyContent: 'center' },
  world: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4, borderWidth: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.55)' },
  catCard: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.28)' },
  catTop: { position: 'absolute', top: 12, left: 12, right: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  catWorld: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, backgroundColor: 'rgba(0,0,0,0.5)' },
  catWorldText: { fontFamily: fonts.bold, fontSize: 9.5, letterSpacing: 1.3 },
  catTitleWrap: { position: 'absolute', left: space.x4, right: space.x4, bottom: space.x4 },
  catRule: { width: 36, height: 1, backgroundColor: GOLD, opacity: 0.8, marginVertical: 8 },
  catThumbs: { flexDirection: 'row', alignItems: 'center', marginTop: space.x3 },
  catThumb: { width: 30, height: 30, borderRadius: 15, overflow: 'hidden', borderWidth: 1.5, borderColor: '#000', backgroundColor: palette.ink850 },
  wsRow: { flexDirection: 'row', gap: space.x2, paddingHorizontal: space.x4, marginTop: space.x4 },
  wsCard: { height: 84, borderRadius: radius.lg, overflow: 'hidden', padding: 10, justifyContent: 'flex-end', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)', backgroundColor: palette.ink900 },
  wsDot: { position: 'absolute', top: 10, right: 10, width: 6, height: 6, borderRadius: 3 },
  celebrate: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.78)', zIndex: 50 },
  celebrateRing: { position: 'absolute', width: 160, height: 160, borderRadius: 80, borderWidth: 2, borderColor: GOLD_SOFT },
  celebrateSeal: { width: 96, height: 96, borderRadius: 48, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,245,214,0.8)', shadowColor: GOLD, shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 0 } },
  votedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: GOLD, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.full },
  votedText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: '#1A1205' },
  tile: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: palette.ink850, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)' },
  tileSelected: { borderColor: GOLD_SOFT, borderWidth: 1.5, shadowColor: GOLD, shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
  tileMine: { borderColor: GOLD, borderWidth: 1.5 },
  tileTop: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  crown: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: GOLD, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full },
  crownText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.6, color: '#1A1205' },
  check: { position: 'absolute', top: '38%', alignSelf: 'center', width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  tileBody: { position: 'absolute', left: 10, right: 10, bottom: 10 },
  pctTrack: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden', width: '100%' },
  pctFill: { borderRadius: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: space.x4, marginTop: space.x6, marginBottom: space.x3 },
});
