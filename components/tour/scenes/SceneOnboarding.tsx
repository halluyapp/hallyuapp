/**
 * SCENE 03 — PERSONALIZING THE EXPERIENCE.
 * The real onboarding chassis (progress dots, eyebrow, display title, sticky Continue)
 * walking the real steps: ACT I world portals + moods → ACT II poster deck → people →
 * premiere pass → into the Hallyu home experience.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { GENRES } from '../../../lib/model';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Poster } from '../../ui/Poster';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { DEMO_USERS, DEMO_DRAMAS, gloryDrama, cloyDrama } from '../demoData';
import { easeOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, PressFlash, TourToast, cueWindow } from '../ui/bits';

/** Shared onboarding chassis replica (dots · eyebrow · title · helper · sticky Continue). */
function Frame({
  step,
  eyebrow,
  title,
  subtitle,
  helper,
  continueLabel,
  continueRing,
  continueFlash,
  children,
}: {
  step: number;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  helper?: string;
  continueLabel: string;
  continueRing?: boolean;
  continueFlash?: boolean;
  children: React.ReactNode;
}) {
  return (
    <View style={styles.frame}>
      <TopBar
        mode={step === 1 ? 'root' : 'stack'}
        center={
          <View style={styles.dots}>
            {[1, 2, 3, 4, 5].map((s) => (
              <View key={s} style={[styles.dot, s === step ? styles.dotOn : s < step ? styles.dotDone : null]} />
            ))}
          </View>
        }
        right={step === 1 ? undefined : <Button label="Skip" variant="ghost" size="sm" />}
      />
      <View style={styles.frameBody}>
        {eyebrow ? (
          <Text variant="overline" tone="accent" style={{ marginBottom: space.x2 }}>
            {eyebrow}
          </Text>
        ) : null}
        <Text variant="display">{title}</Text>
        {subtitle ? (
          <Text variant="body" tone="secondary" style={{ marginTop: space.x2 }}>
            {subtitle}
          </Text>
        ) : null}
        <View style={{ marginTop: space.x5, flex: 1 }}>{children}</View>
      </View>
      <View style={styles.footer}>
        {helper ? (
          <Text variant="caption" tone="secondary" align="center" style={{ marginBottom: space.x2 }}>
            {helper}
          </Text>
        ) : null}
        <View>
          <CueRing show={!!continueRing} />
          <PressFlash show={!!continueFlash}>
            <Button label={continueLabel} size="lg" block />
          </PressFlash>
        </View>
      </View>
    </View>
  );
}

function DemoFollow({ on }: { on: boolean }) {
  return (
    <View style={[styles.followBtn, on && styles.followBtnOn]}>
      {on ? <Ionicons name="checkmark" size={14} color={colors.textPrimary} /> : null}
      <Text variant="label" style={{ color: on ? colors.textPrimary : colors.onAccent }}>
        {on ? 'Following' : 'Follow'}
      </Text>
    </View>
  );
}

export function SceneOnboarding() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const worldsPhase = local < 4_600;
  const deckPhase = local >= 4_600 && local < 11_100;
  const peoplePhase = local >= 11_100 && local < 13_100;
  const notifPhase = local >= 13_100;

  // ── Poster deck swipe choreography ─────────────────────────────────
  const cardX = useRef(new Animated.Value(0)).current;
  const cardY = useRef(new Animated.Value(0)).current;
  const deckStage = useRef(new Animated.Value(1)).current;
  useTourFrame((t) => {
    if (!deckPhase) return;
    // Swipe right → Watched (6400–6900)
    const watched = easeOutCubic(progress(t, 6_400, 6_950));
    // Swipe up → Watching + Spoiler Shield (8600–9150)
    const watching = easeOutCubic(progress(t, 8_600, 9_150));
    const second = t >= 7_100;
    if (!second) {
      cardX.setValue(watched * 640);
      cardY.setValue(0);
      deckStage.setValue(1);
    } else {
      cardX.setValue(0);
      cardY.setValue(-watching * 720);
      deckStage.setValue(1 - Math.min(1, watching));
    }
    if (reduceMotion) {
      cardX.setValue(second ? 0 : watched * 640);
      cardY.setValue(second ? -watching * 720 : 0);
    }
  });

  const secondCard = local >= 7_100;

  return (
    <View style={styles.root}>
      {/* ── ACT I · worlds + moods ──────────────────────────────────── */}
      {worldsPhase ? (
        <Frame
          step={1}
          eyebrow="ACT I · YOUR WORLDS"
          title="Step into your worlds."
          subtitle="Pick one, two, or all four — your feed blends them seamlessly and badges your profile."
          helper="2 worlds · 2 moods tuned"
          continueLabel="Continue with 2 worlds"
          continueRing={on('continue-1')}
          continueFlash={on('continue-1')}
        >
          <View style={styles.grid}>
            {FANDOMS.map((f) => {
              const picked = (f.id === 'kdrama' && on('world-k')) || (f.id === 'anime' && on('world-a'));
              return (
                <View key={f.id} style={[styles.portal, picked ? { borderColor: f.tint, borderWidth: 1.5 } : null]}>
                  <View style={styles.portalTop}>
                    <View style={[styles.flagPill, { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
                      <Text style={{ fontSize: 15 }}>{f.flag}</Text>
                    </View>
                    <Ionicons
                      name={picked ? 'checkmark-circle' : 'add-circle-outline'}
                      size={20}
                      color={picked ? f.tint : colors.textSecondary}
                    />
                  </View>
                  <View style={{ marginTop: 'auto' }}>
                    <Text variant="titleSmall">{f.label}</Text>
                    <Text variant="caption" tone="secondary" numberOfLines={2} style={{ marginTop: 2 }}>
                      {f.tagline}
                    </Text>
                  </View>
                </View>
              );
            })}
          </View>

          <View style={{ marginTop: space.x4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.x2 }}>
              <Text variant="overline" tone="secondary">FAVORITE MOODS &amp; GENRES</Text>
              <Text variant="caption" tone="accent">2 selected</Text>
            </View>
            <View style={styles.chipRow}>
              {GENRES.slice(0, 8).map((g) => (
                <Chip key={g} label={g} size="sm" selected={g === 'Romance' ? on('mood-rom') : g === 'Thriller' ? on('mood-thr') : false} />
              ))}
            </View>
          </View>
        </Frame>
      ) : null}

      {/* ── ACT II · poster deck ────────────────────────────────────── */}
      {deckPhase ? (
        <Frame
          step={3}
          eyebrow="ACT II · SPOILER SHIELD & WATCH DNA"
          title="Swipe what you’ve seen."
          subtitle="Right = Watched · Up = Watching + Spoiler Shield · ★ pins your Top 4."
          helper="🛡️ 2 shielded · ★ 1/4 Top Favorites"
          continueLabel="Continue (2 tracked)"
          continueRing={on('continue-2')}
          continueFlash={on('continue-2')}
        >
          <View style={styles.segmented}>
            <View style={styles.segOn}><Text variant="label">Poster Deck</Text></View>
            <View style={styles.segOff}><Text variant="label" tone="secondary">Search &amp; Grid</Text></View>
          </View>

          <View style={styles.deckStage}>
            <View style={styles.deckStack}>
              {/* Next card underneath */}
              <View style={[styles.cardShell, { transform: [{ scale: 0.95 }, { translateY: 10 }], opacity: 0.7 }]}>
                <Poster drama={secondCard ? DEMO_DRAMAS[3]! : gloryDrama} width={230} rounded={radius.lg} />
              </View>
              {/* Top card */}
              <Animated.View
                style={[
                  styles.cardShell,
                  {
                    transform: [
                      { translateX: cardX },
                      { translateY: cardY },
                      { rotate: cardX.interpolate({ inputRange: [-400, 0, 400], outputRange: ['-12deg', '0deg', '12deg'] }) },
                    ],
                    opacity: deckStage,
                  },
                ]}
              >
                <Poster drama={secondCard ? gloryDrama : cloyDrama} width={230} rounded={radius.lg} />
                <Animated.View style={[styles.swipeStamp, { opacity: cardX.interpolate({ inputRange: [30, 120], outputRange: [0, 1], extrapolate: 'clamp' }) }]}>
                  <Text style={styles.stampWatched}>WATCHED ✓</Text>
                </Animated.View>
                <Animated.View style={[styles.swipeStampUp, { opacity: cardY.interpolate({ inputRange: [-140, -40], outputRange: [1, 0], extrapolate: 'clamp' }) }]}>
                  <Text style={styles.stampWatching}>WATCHING ▶ · SHIELD ON</Text>
                </Animated.View>
              </Animated.View>
            </View>

            <View style={styles.deckLegend}>
              <Chip label="← Skip" size="sm" />
              <Chip label="↑ Watching" size="sm" tone="live" />
              <Chip label="Watched →" size="sm" />
            </View>
          </View>

          <TourToast show={on('deck-toast')} text="Watching now · Spoiler Shield ON" icon="shield-checkmark" />
        </Frame>
      ) : null}

      {/* ── Step 4 · people ─────────────────────────────────────────── */}
      {peoplePhase ? (
        <Frame
          step={4}
          title="Your people. Your fandoms."
          subtitle="Follow a few members and dramas so Following has a pulse from day one."
          helper="Following 2"
          continueLabel="Continue"
          continueRing={cueWindow(local, 12_400, 700)}
        >
          <Text variant="overline" style={{ marginBottom: space.x2 }}>MEMBERS WITH YOUR TASTE</Text>
          {[DEMO_USERS.soojin!, DEMO_USERS.hana!].map((u, i) => (
            <View key={u.id} style={styles.userRow}>
              <Avatar name={u.displayName} size="md" />
              <View style={{ flex: 1 }}>
                <Text variant="titleSmall">{u.displayName}</Text>
                <Text variant="caption" tone="secondary">
                  @{u.handle} · {u.followers.toLocaleString()} followers
                </Text>
              </View>
              <DemoFollow on={i === 0 ? on('follow-1') : on('follow-2')} />
            </View>
          ))}
        </Frame>
      ) : null}

      {/* ── Step 5 · premiere pass + alerts ─────────────────────────── */}
      {notifPhase ? (
        <Frame
          step={5}
          eyebrow="FINALE · PREMIERE PASS READY"
          title="Your pass is ready."
          subtitle="Turn on episode-night alerts so you never miss a finale room, then step straight into Hallyu."
          continueLabel="Turn on alerts & enter Hallyu"
          continueRing={on('enter')}
          continueFlash={on('enter')}
        >
          <View style={styles.passCard}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
              <Avatar name="Mina Park" size="lg" />
              <View style={{ flex: 1 }}>
                <Text variant="overline" style={{ color: '#FB7185' }}>HALLYU PREMIERE PASS</Text>
                <Text variant="title">Mina Park</Text>
                <Text variant="caption" tone="secondary">@mina · 🛡️ 2 shielded</Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {FANDOMS.slice(0, 3).map((f) => (
                <View key={f.id} style={[styles.worldBadge, { borderColor: f.tint }]}>
                  <Text style={{ fontSize: 12 }}>{f.flag}</Text>
                  <Text variant="caption" style={{ color: f.tint, fontFamily: 'Pretendard-Bold' }}>{f.short}</Text>
                </View>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: space.x2, paddingTop: 2 }}>
              {[cloyDrama, gloryDrama, DEMO_DRAMAS[3]!].map((d) => (
                <Poster key={d.id} drama={d} width={54} rounded={8} />
              ))}
            </View>
          </View>

          <View style={{ gap: space.x3, marginTop: space.x4 }}>
            {[
              { icon: 'radio-outline', title: 'Live Episode Rooms', body: 'Pinged the moment a show you follow drops so you can react live without spoilers.' },
              { icon: 'chatbubble-ellipses-outline', title: 'Replies, Mentions & DMs', body: 'Only real conversations directed at you — zero spam.' },
            ].map((r) => (
              <View key={r.title} style={styles.notifRow}>
                <View style={styles.notifIcon}>
                  <Ionicons name={r.icon as keyof typeof Ionicons.glyphMap} size={19} color={colors.accentText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="titleSmall">{r.title}</Text>
                  <Text variant="bodySmall" tone="secondary">{r.body}</Text>
                </View>
                <View style={[styles.toggle, on('notif-on') && styles.toggleOn]}>
                  <View style={[styles.knob, on('notif-on') && styles.knobOn]} />
                </View>
              </View>
            ))}
          </View>
        </Frame>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  frame: { flex: 1 },
  dots: { flexDirection: 'row', gap: 6, flex: 1, justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surface3 },
  dotOn: { backgroundColor: colors.accent, width: 18 },
  dotDone: { backgroundColor: colors.borderStrong },
  frameBody: { paddingHorizontal: space.margin, paddingTop: space.x1, flex: 1 },
  footer: {
    paddingTop: space.x3,
    paddingBottom: space.x5,
    paddingHorizontal: space.margin,
    backgroundColor: colors.canvas,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.gutter },
  portal: {
    width: '47.5%',
    flexGrow: 1,
    minHeight: 132,
    borderRadius: radius.lg,
    padding: space.x3,
    overflow: 'hidden',
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  portalTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flagPill: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  segmented: {
    flexDirection: 'row',
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    padding: 3,
    marginBottom: space.x3,
  },
  segOn: { flex: 1, alignItems: 'center', paddingVertical: 7, backgroundColor: colors.surface3, borderRadius: radius.sm },
  segOff: { flex: 1, alignItems: 'center', paddingVertical: 7 },
  deckStage: { alignItems: 'center', gap: space.x3, paddingTop: space.x1 },
  deckStack: { width: 230, height: 326, alignItems: 'center', justifyContent: 'center' },
  cardShell: { position: 'absolute', borderRadius: radius.lg, overflow: 'hidden' },
  swipeStamp: {
    position: 'absolute',
    top: 18,
    left: 14,
    borderWidth: 2,
    borderColor: '#34D399',
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  stampWatched: { color: '#34D399', fontFamily: 'Pretendard-ExtraBold', fontSize: 15, letterSpacing: 1 },
  swipeStampUp: {
    position: 'absolute',
    top: 18,
    right: 14,
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: radius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  stampWatching: { color: colors.onAccent, fontFamily: 'Pretendard-ExtraBold', fontSize: 12, letterSpacing: 0.6 },
  deckLegend: { flexDirection: 'row', gap: space.x2 },
  userRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  followBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 34,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  followBtnOn: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong },
  passCard: {
    borderRadius: radius.lg,
    padding: space.x4,
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.45)',
    backgroundColor: colors.surface2,
    gap: space.x3,
  },
  worldBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  notifRow: {
    flexDirection: 'row',
    gap: space.x3,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    padding: space.x4,
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  notifIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toggle: {
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.surface3,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: 2,
    justifyContent: 'center',
  },
  toggleOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: colors.textSecondary },
  knobOn: { alignSelf: 'flex-end', backgroundColor: '#FFF' },
});
