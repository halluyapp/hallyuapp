/**
 * Hallyu Awards — event surfaces. The awards are presented as a live event (poster hero, stage
 * timeline, ballot progress, poster-style category cards and portrait nominee tiles), not a list
 * of settings. Ceremonial type uses Playfair Display; everything else stays on Pretendard.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '../ui';
import { awards, countdownParts, formatWAT, type CountdownParts } from '../../constants/awards';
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

export function EventHero({ edition, stage, turnout, onPrimary, primaryLabel, onSecondary, secondaryLabel, topInset = 0 }: {
  edition: AwardEdition | null; stage: EventStage; turnout: { votes: number; voters: number };
  onPrimary: () => void; primaryLabel: string; onSecondary?: () => void; secondaryLabel?: string; topInset?: number;
}) {
  const s = stageLabel(stage);
  const { width: winW } = useWindowDimensions();
  const isWide = winW >= 640;
  const posterW = isWide ? 440 : winW;
  const posterH = Math.round(posterW * 1.79);
  const heroPaddingTop = isWide
    ? Math.max(topInset + 72, 300)
    : Math.max(topInset + 72, Math.round(winW * 1.02));
  const target = stage === 'voting' || stage === 'closing' ? edition?.closes_at : stage === 'countdown' ? edition?.ceremony_at : null;
  const targetLabel = stage === 'countdown' ? 'Ceremony begins in' : 'Voting closes in';
  return (
    <View style={[styles.hero, { paddingTop: heroPaddingTop }]}>
      {/* Official poster: logo + trophy on top, its own printed title faded out below the trophy. */}
      <View style={styles.heroImgWrap}>
        <View style={isWide ? { width: '100%', maxWidth: 520 } : { width: '100%' }}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={{ width: '100%', height: posterH }} />
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.15)', 'rgba(0,0,0,0.9)', '#000', '#000']} locations={[0, 0.08, 0.3, 0.5, 0.62, 1]} style={{ position: 'absolute', top: 0, left: 0, right: 0, height: posterH }} />
        </View>
      </View>
      <View style={styles.heroBody}>
        <View style={styles.livePill}>
          {stage === 'voting' || stage === 'live' ? <Pulse color={s.color} size={6} /> : <Ionicons name="sparkles" size={11} color={s.color} />}
          <Text variant="label" style={{ color: palette.white, letterSpacing: 0.4 }}>{s.label}</Text>
        </View>
        <Serif size={40} style={{ textAlign: 'center', marginTop: space.x3 }}>{edition?.title ?? 'Hallyu Awards 2026'}</Serif>
        <Text variant="bodySmall" style={{ color: GOLD_SOFT, textAlign: 'center', letterSpacing: 1.6, marginTop: 6 }}>
          {(edition?.tagline ?? 'The Global Drama Honors · Voted by fans').toUpperCase()}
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
            The first votes are coming in. Yours could set the pace.
          </Text>
        ) : null}
        <Pressable onPress={onPrimary} accessibilityRole="button" style={({ pressed }) => [styles.goldCta, pressed && { opacity: 0.88, transform: [{ scale: 0.99 }] }]}>
          <LinearGradient colors={[GOLD_SOFT, GOLD, '#B88A3A']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Text variant="button" style={{ color: '#1A1205', letterSpacing: 0.3 }}>{primaryLabel}</Text>
        </Pressable>
        {onSecondary && secondaryLabel ? (
          <Pressable onPress={onSecondary} accessibilityRole="button" style={styles.ghostCta}>
            <Text variant="label" style={{ color: palette.white }}>{secondaryLabel}</Text>
          </Pressable>
        ) : null}
      </View>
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

export function BallotProgress({ voted, total, signedIn, onPress }: { voted: number; total: number; signedIn: boolean; onPress?: () => void }) {
  const pct = total > 0 ? voted / total : 0;
  const done = total > 0 && voted >= total;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" style={styles.ballot}>
      <View style={{ flex: 1 }}>
        <Eyebrow>{signedIn ? 'Your ballot today' : 'Your ballot'}</Eyebrow>
        <Text variant="title" style={{ marginTop: 4 }}>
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
      </View>
      <View style={styles.ballotRing}>
        <Text numeric style={{ fontFamily: fonts.display, fontSize: 22, color: done ? GOLD : palette.white }}>{signedIn ? voted : '—'}</Text>
        <Text variant="caption" style={{ fontSize: 10, color: palette.gray500 }}>of {total}</Text>
      </View>
    </Pressable>
  );
}

export function WorldBadge({ world, style }: { world?: string | null; style?: ViewStyle }) {
  if (!world) return null;
  const label = world === 'K' ? 'K-DRAMA' : world === 'C' ? 'C-DRAMA' : 'GLOBAL';
  const color = world === 'K' ? '#7CC4FF' : world === 'C' ? '#FF8A8A' : GOLD_SOFT;
  return (
    <View style={[styles.world, { borderColor: `${color}66` }, style]}>
      <Text style={{ fontFamily: fonts.bold, fontSize: 9, letterSpacing: 1, color }}>{label}</Text>
    </View>
  );
}

function Initial({ name, style }: { name: string; style: object }) {
  return (
    <LinearGradient colors={['#2A2116', '#0F0F10']} style={[style, { alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ fontFamily: fonts.display, fontSize: 28, color: GOLD }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </LinearGradient>
  );
}

export function CategoryPosterCard({ category, leader, votedToday, winner, onPress, width = 248 }: {
  category: AwardCategory & { nominees: AwardNominee[] }; leader?: AwardLeader | null; votedToday?: boolean;
  winner?: AwardRecognition | null; onPress: () => void; width?: number;
}) {
  const imgs = category.nominees.map((n) => awardImageUrl(n)).filter(Boolean).slice(0, 3) as string[];
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${category.title}, ${category.nominees.length} nominees${leader ? `, ${leader.display_name} leading` : ''}`}
      style={({ pressed }) => [styles.catCard, { width }, pressed && { opacity: 0.9, transform: [{ scale: 0.985 }] }]}>
      <View style={styles.collage}>
        {imgs.length === 0 ? <Initial name={category.title} style={{ flex: 1 }} /> : imgs.map((u, i) => (
          <Image key={u + i} source={{ uri: u }} contentFit="cover" transition={200} style={{ flex: 1, height: '100%', marginLeft: i ? 2 : 0 }} />
        ))}
        <LinearGradient colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.88)']} style={StyleSheet.absoluteFill} />
        {votedToday ? (
          <View style={styles.votedBadge}><Ionicons name="checkmark" size={11} color="#1A1205" /><Text style={styles.votedText}>VOTED TODAY</Text></View>
        ) : null}
        <View style={styles.catTitleWrap}>
          <Serif size={20} numberOfLines={2}>{category.title}</Serif>
        </View>
      </View>
      <View style={styles.catFoot}>
        {winner?.nominee ? (
          <>
            <Ionicons name="trophy" size={13} color={GOLD} />
            <Text variant="caption" numberOfLines={1} style={{ color: GOLD_SOFT, flex: 1 }}>Winner · {winner.nominee.display_name}</Text>
          </>
        ) : leader ? (
          <>
            <Ionicons name="trending-up" size={13} color={GOLD} />
            <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: palette.white }}>
              <Text variant="caption" style={{ color: palette.gray500 }}>Leading · </Text>{leader.display_name}
            </Text>
          </>
        ) : (
          <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>{category.nominees.length} nominees · be the first to vote</Text>
        )}
      </View>
    </Pressable>
  );
}

export function NomineeTile({ nominee, selected, myPickToday, leading, pct, disabled, onPress, onLongPress, width }: {
  nominee: AwardNominee; selected?: boolean; myPickToday?: boolean; leading?: boolean; pct?: number | null;
  disabled?: boolean; onPress?: () => void; onLongPress?: () => void; width: number;
}) {
  const img = awardImageUrl(nominee);
  const h = Math.round(width * 1.42);
  return (
    <Pressable onPress={onPress} onLongPress={onLongPress} disabled={disabled || !onPress} accessibilityRole="button"
      accessibilityState={{ selected: Boolean(selected) }}
      accessibilityLabel={`${nominee.display_name}${nominee.subtitle ? `, ${nominee.subtitle}` : ''}${leading ? ', currently leading' : ''}${typeof pct === 'number' ? `, ${pct} percent` : ''}`}
      style={({ pressed }) => [styles.tile, { width, height: h }, selected && styles.tileSelected, myPickToday && styles.tileMine, pressed && { transform: [{ scale: 0.98 }] }]}>
      {img ? <Image source={{ uri: img }} contentFit="cover" transition={250} style={StyleSheet.absoluteFill} /> : <Initial name={nominee.display_name} style={StyleSheet.absoluteFill} />}
      <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.6)', 'rgba(0,0,0,0.95)']} locations={[0, 0.25, 0.6, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.tileTop}>
        <WorldBadge world={nominee.world} />
        {leading ? <View style={styles.crown}><Ionicons name="trending-up" size={11} color="#1A1205" /><Text style={styles.crownText}>LEADING</Text></View> : null}
      </View>
      {selected || myPickToday ? (
        <View style={[styles.check, myPickToday && { backgroundColor: GOLD }]}>
          <Ionicons name="checkmark" size={16} color={myPickToday ? '#1A1205' : palette.white} />
        </View>
      ) : null}
      <View style={styles.tileBody}>
        <Text variant="titleSmall" numberOfLines={2} style={{ color: palette.white }}>{nominee.display_name}</Text>
        {nominee.subtitle ? <Text variant="caption" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.7)', fontSize: 11.5 }}>{nominee.subtitle}</Text> : null}
        {typeof pct === 'number' ? (
          <View style={{ marginTop: 6 }}>
            <View style={styles.pctTrack}><View style={[styles.pctFill, { width: `${Math.max(2, Math.min(100, pct))}%`, backgroundColor: leading ? GOLD : 'rgba(255,255,255,0.75)' }]} /></View>
            <Text numeric style={{ fontFamily: fonts.bold, fontSize: 12, color: leading ? GOLD_SOFT : palette.white, marginTop: 3 }}>{pct}%</Text>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

export function SectionTitle({ eyebrow, title, right }: { eyebrow?: string; title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionHead}>
      <View style={{ flex: 1 }}>
        {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
        <Serif size={24} style={{ marginTop: 2 }}>{title}</Serif>
      </View>
      {right}
    </View>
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
  goldCta: { marginTop: space.x5, height: 54, alignSelf: 'stretch', borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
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
  catCard: { borderRadius: radius.xl, overflow: 'hidden', backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: awards.line },
  collage: { height: 168, flexDirection: 'row', backgroundColor: palette.ink850 },
  catTitleWrap: { position: 'absolute', left: space.x3, right: space.x3, bottom: space.x3 },
  catFoot: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.x3, paddingVertical: space.x3 },
  votedBadge: { position: 'absolute', top: 10, left: 10, flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: GOLD, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.full },
  votedText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.8, color: '#1A1205' },
  tile: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: palette.ink850, borderWidth: 1.5, borderColor: 'transparent' },
  tileSelected: { borderColor: palette.white },
  tileMine: { borderColor: GOLD },
  tileTop: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  crown: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: GOLD, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full },
  crownText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 0.6, color: '#1A1205' },
  check: { position: 'absolute', top: '38%', alignSelf: 'center', width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(255,255,255,0.22)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(255,255,255,0.6)' },
  tileBody: { position: 'absolute', left: 10, right: 10, bottom: 10 },
  pctTrack: { height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.18)', overflow: 'hidden' },
  pctFill: { height: 3, borderRadius: 2 },
  sectionHead: { flexDirection: 'row', alignItems: 'flex-end', paddingHorizontal: space.x4, marginTop: space.x6, marginBottom: space.x3 },
});
