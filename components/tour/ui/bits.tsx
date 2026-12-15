/**
 * Shared presentation primitives for the cinematic tour's screen replicas.
 * These reproduce the real Hallyu component language (tokens, spacing, iconography)
 * while staying 100% deterministic — every animation is derived from the master clock
 * or from cue state, never from independent timers.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, fonts, radius, shadows, sizes, space } from '../../../constants/theme';
import { compact, timeAgo } from '../../../lib/format';
import { ReactionCounts } from '../../../lib/model';
import { useReduceMotion } from '../../../lib/hooks';
import { Avatar } from '../../ui/Avatar';
import { Text } from '../../ui/Text';
import { useTourClock, useTourTick } from '../tourClock';

export const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** A cue's "tap moment": active only for `dur` ms after its start (ripples, flashes). */
export const cueWindow = (local: number, start: number, dur = 900): boolean =>
  local >= start && local < start + dur;

/**
 * A simulated tap ring that pulses while its cue is active — the film's way of showing
 * "someone tapped here". Freezes instantly when the clock pauses (cue-driven mount).
 */
export function CueRing({ show, color = colors.accent }: { show: boolean; color?: string }) {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;

  // ONE driver per value. This value is native-driven for its whole life, so it is never
  // written with setValue() — mixing a JS write into a native node is what threw
  // "Attempting to run JS driven animation on animated node" on Android and closed the tour.
  useEffect(() => {
    if (!show || reduce) {
      Animated.timing(pulse, { toValue: 0, duration: 120, useNativeDriver: true }).start();
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 620, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 620, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [show, reduce, pulse]);

  if (!show) return null;
  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.22] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 0.1] });
  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.ring, { borderColor: color, opacity: reduce ? 0.4 : opacity, transform: [{ scale: reduce ? 1 : scale }] }]}
    />
  );
}

/** Wraps a control to show the "pressed" state while its cue is active. */
export function PressFlash({ show, children, style }: { show: boolean; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: show ? 1 : 0,
      duration: reduce ? 0 : 140,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [show, v, reduce]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.965] });
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] });
  return <Animated.View style={[{ transform: [{ scale }], opacity }, style]}>{children}</Animated.View>;
}

/**
 * Clock-driven typewriter: characters appear between startMs and endMs of the scene's
 * local time. No intervals — the component re-renders on a throttled tour tick.
 */
export function useTypedText(text: string, startMs: number, endMs: number): string {
  useTourTick(14);
  const clock = useTourClock();
  const local = clock.getLocalMs();
  if (local < startMs) return '';
  if (local >= endMs) return text;
  const t = clamp01((local - startMs) / Math.max(1, endMs - startMs));
  return text.slice(0, Math.round(t * text.length));
}

/** Slide-up confirmation toast (real toast language: surface, icon, single line). */
export function TourToast({ show, text, icon = 'checkmark-circle' }: { show: boolean; text: string; icon?: keyof typeof Ionicons.glyphMap }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: show ? 1 : 0,
      duration: reduce ? 0 : 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [show, v, reduce]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.toast,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
        },
      ]}
    >
      <Ionicons name={icon} size={15} color={colors.success} />
      <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </Animated.View>
  );
}

type TabKey = 'home' | 'explore' | 'create' | 'activity' | 'you';

const TAB_ITEMS: { key: TabKey; label: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'home', label: 'Home', icon: 'home-outline', active: 'home' },
  { key: 'explore', label: 'Explore', icon: 'compass-outline', active: 'compass' },
  { key: 'create', label: 'Create', icon: 'add', active: 'add' },
  { key: 'activity', label: 'Activity', icon: 'notifications-outline', active: 'notifications' },
  { key: 'you', label: 'You', icon: 'person-circle-outline', active: 'person-circle' },
];

/** The floating frosted tab pill — same geometry as components/navigation/TabBar. */
export function DemoTabBar({ active, createFlash, activityBadge = 2 }: { active: TabKey; createFlash?: boolean; activityBadge?: number }) {
  return (
    <View style={styles.tabBar} accessibilityRole="tablist">
      {TAB_ITEMS.map((t) => {
        const focused = active === t.key;
        if (t.key === 'create') {
          return (
            <View key={t.key} style={styles.tabItem}>
              <View style={[styles.createBtn, createFlash && { transform: [{ scale: 0.94 }] }]}>
                <Ionicons name="add" size={26} color="#FFF" />
              </View>
            </View>
          );
        }
        return (
          <View key={t.key} style={styles.tabItem}>
            <View style={t.key === 'you' ? styles.avatarRingOn : undefined}>
              {t.key === 'you' ? (
                <Avatar name="Mina Park" size={24} />
              ) : (
                <Ionicons name={focused ? t.active : t.icon} size={22} color={focused ? colors.textPrimary : colors.textSecondary} />
              )}
            </View>
            <Text variant="tabLabel" style={{ color: focused ? colors.textPrimary : colors.textSecondary }}>
              {t.label}
            </Text>
            {t.key === 'activity' && activityBadge ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{activityBadge > 9 ? '9+' : activityBadge}</Text>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** Reaction summary row — top reactions with glyphs, as the real card prints them. */
export function ReactionSummaryRow({ counts }: { counts: ReactionCounts }) {
  const rows = [
    { glyph: '♥', color: colors.reaction.loved, n: counts.loved },
    { glyph: '✿', color: colors.reaction.swooned, n: counts.swooned },
    { glyph: '☺', color: colors.reaction.laughed, n: counts.laughed },
    { glyph: '⚡', color: colors.reaction.screamed, n: counts.screamed },
    { glyph: '💧', color: colors.reaction.cried, n: counts.cried },
  ].filter((r) => r.n > 0);
  if (!rows.length) return null;
  return (
    <View style={styles.summary}>
      {rows.slice(0, 3).map((r) => (
        <View key={r.glyph} style={styles.summaryItem}>
          <Text style={[styles.summaryGlyph, { color: r.color }]}>{r.glyph}</Text>
          <Text variant="caption" tone="secondary" numeric>
            {compact(r.n)}
          </Text>
        </View>
      ))}
      <Text variant="caption" tone="tertiary" numeric style={{ marginLeft: 'auto' }}>
        {compact(rows.reduce((s, r) => s + r.n, 0))} reactions
      </Text>
    </View>
  );
}

/** Author line shared by cards, comments and rows. */
export function AuthorLine({
  name,
  handle,
  createdAt,
  size = 40,
  badge,
}: {
  name: string;
  handle: string;
  createdAt: string;
  size?: number;
  badge?: string;
}) {
  return (
    <>
      <Avatar name={name} size={size} />
      <View style={{ flex: 1, gap: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text variant="titleSmall" numberOfLines={1}>
            {name}
          </Text>
          {badge ? (
            <View style={styles.opBadge}>
              <Text style={styles.opBadgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
        <Text variant="caption" tone="tertiary" numberOfLines={1}>
          @{handle} · {timeAgo(createdAt)}
        </Text>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  scrollPad: { paddingHorizontal: space.margin, paddingBottom: space.x16 },
  card: {
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x4,
    gap: space.x3,
  },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  contextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    paddingHorizontal: space.x2,
    paddingVertical: space.x2,
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  actionsRow: { flexDirection: 'row', alignItems: 'center', gap: space.x5, paddingTop: space.x1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  opBadge: {
    backgroundColor: colors.accentSoft,
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  opBadgeText: { color: colors.accentText, fontFamily: fonts.bold, fontSize: 10, lineHeight: 13 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  summaryItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  summaryGlyph: { fontSize: 12 },
  tabBar: {
    position: 'absolute',
    left: space.x4,
    right: space.x4,
    bottom: space.x4,
    flexDirection: 'row',
    height: sizes.tabBar,
    borderRadius: radius.full,
    backgroundColor: 'rgba(15, 15, 19, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.11)',
    overflow: 'visible',
    ...shadows.float,
  },
  tabItem: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3 },
  createBtn: {
    width: sizes.createButton,
    height: sizes.createButton,
    borderRadius: sizes.createButton / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accent,
    shadowColor: colors.accent,
    shadowOpacity: 0.42,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 0 },
    elevation: 12,
  },
  avatarRingOn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.accent,
  },
  badge: {
    position: 'absolute',
    top: 6,
    right: 18,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 3,
    borderRadius: 8,
    backgroundColor: colors.accent,
    borderWidth: 1.5,
    borderColor: colors.canvas,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { color: colors.onAccent, fontFamily: fonts.bold, fontSize: 9, lineHeight: 11 },
  ring: {
    position: 'absolute',
    top: -6,
    left: -6,
    right: -6,
    bottom: -6,
    borderRadius: radius.lg,
    borderWidth: 2,
  },
  toast: {
    position: 'absolute',
    left: space.x4,
    right: space.x4,
    bottom: 96,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    ...shadows.card,
  },
});
