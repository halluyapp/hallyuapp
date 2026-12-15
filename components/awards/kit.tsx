/**
 * Hallyu Awards UI kit — spec §4.1/§4.3: true-black OLED canvas, hairline gold accents reserved
 * for recognition, tabular countdown figures, explicit never-submitted/failed states, and
 * accessible controls with names + hints. No new fonts or packages.
 */
import React, { useEffect, useState } from 'react';
import { Image, Platform, Pressable, Share, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button, EmptyState, Text } from '../ui';
import { awards } from '../../constants/awards';
import { palette, radius, space } from '../../constants/theme';
import { countdownParts, formatWAT, type CountdownParts } from '../../constants/awards';
import { awardImageUrl } from '../../lib/api/awards';

export type Phase = 'draft' | 'scheduled' | 'open' | 'closing_soon' | 'closed' | 'verifying' | 'published' | 'archived';

const PHASE_STYLE: Record<Phase, { label: string; fg: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  draft: { label: 'Draft', fg: palette.gray500, bg: palette.ink800, icon: 'pencil-outline' },
  scheduled: { label: 'Scheduled', fg: palette.blue400, bg: palette.ink800, icon: 'time-outline' },
  open: { label: 'Voting open', fg: palette.liveGreen, bg: palette.ink800, icon: 'radio-button-on-outline' },
  closing_soon: { label: 'Closing soon', fg: palette.amber500, bg: palette.ink800, icon: 'hourglass-outline' },
  closed: { label: 'Voting closed', fg: palette.gray500, bg: palette.ink800, icon: 'lock-closed-outline' },
  verifying: { label: 'Verifying', fg: palette.amber400, bg: palette.ink800, icon: 'shield-checkmark-outline' },
  published: { label: 'Results published', fg: palette.amber500, bg: palette.ink850, icon: 'trophy-outline' },
  archived: { label: 'Archived', fg: palette.gray500, bg: palette.ink850, icon: 'archive-outline' },
};

export function StatusPill({ phase, style }: { phase: Phase; style?: object }) {
  const s = PHASE_STYLE[phase] ?? PHASE_STYLE.draft;
  return (
    <View style={[styles.pill, { backgroundColor: s.bg, borderColor: `${s.fg}55` }, style]}>
      <Ionicons name={s.icon} size={11} color={s.fg} />
      <Text variant="caption" style={{ color: s.fg, fontWeight: '700' }}>{s.label}</Text>
    </View>
  );
}

export function GoldRule({ style }: { style?: object }) {
  return <View style={[styles.goldRule, style]} />;
}

/** Live ticking countdown in tabular figures; deadline line formatted in Africa/Lagos (spec §7). */
export function Countdown({ iso, prefix = 'Closes' }: { iso: string | null; prefix?: string }) {
  const [parts, setParts] = useState<CountdownParts>(() => countdownParts(iso));
  useEffect(() => {
    setParts(countdownParts(iso));
    if (!iso) return;
    const id = setInterval(() => setParts(countdownParts(iso)), 1000);
    return () => clearInterval(id);
  }, [iso]);
  if (!iso) return <Text variant="caption" tone="secondary">Schedule to be set by an administrator</Text>;
  return (
    <View>
      <View style={styles.countRow}>
        {([['d', parts.d], ['h', parts.h], ['m', parts.m], ['s', parts.s]] as const).map(([k, v]) => (
          <View key={k} style={styles.countCell}>
            <Text variant="title" numeric style={styles.countFig} accessibilityLabel={`${v} ${k}`}>{v}</Text>
            <Text variant="caption" tone="secondary" align="center">{k.toUpperCase()}</Text>
          </View>
        ))}
        {parts.done ? <Text variant="caption" style={{ color: palette.amber500, marginLeft: space.x2 }}>time elapsed</Text> : null}
      </View>
      <Text variant="caption" tone="secondary">{prefix} {formatWAT(iso)}</Text>
    </View>
  );
}

export function AwardsHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <View style={{ marginBottom: space.x3 }}>
      <Text variant="headline" style={styles.h1}>{title}</Text>
      <GoldRule style={{ marginTop: space.x2 }} />
      {subtitle ? <Text variant="body" tone="secondary" style={{ marginTop: space.x2 }}>{subtitle}</Text> : null}
    </View>
  );
}

function Avatar({ name, image }: { name: string; image: string | null }) {
  if (image) {
    return <Image source={{ uri: image }} style={styles.avatar} accessibilityLabel={name} />;
  }
  return (
    <View style={[styles.avatar, styles.avatarFallback]}>
      <Text variant="title" style={{ color: palette.amber500 }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export interface NomineeCardProps {
  name: string;
  subtitle?: string | null;
  editorial?: string | null;
  image?: string | null;
  selected?: boolean;
  voteCount?: number | null;
  pct?: number | null;
  disabled?: boolean;
  index?: number;
  onPress?: () => void;
  accessibilityHint?: string;
}

export function NomineeCard({
  name, subtitle, editorial, image, selected, voteCount, pct, disabled, index, onPress, accessibilityHint,
}: NomineeCardProps) {
  const interactive = Boolean(onPress) && !disabled;
  return (
    <Pressable
      onPress={interactive ? onPress : undefined}
      disabled={!interactive}
      accessibilityRole={interactive ? 'button' : 'summary'}
      accessibilityLabel={`${name}${subtitle ? `, ${subtitle}` : ''}`}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ selected: Boolean(selected), disabled: !interactive }}
      style={({ pressed }) => [
        styles.nominee,
        selected ? styles.nomineeSelected : null,
        pressed && interactive ? { opacity: 0.85 } : null,
        !interactive ? { opacity: 0.9 } : null,
      ]}
    >
      {typeof index === 'number' ? (
        <Text variant="caption" numeric style={styles.rank}>{String(index + 1).padStart(2, '0')}</Text>
      ) : null}
      <Avatar name={name} image={image ?? null} />
      <View style={{ flex: 1 }}>
        <View style={styles.nomineeHead}>
          <Text variant="title" numberOfLines={1}>{name}</Text>
          {selected ? <Ionicons name="checkmark-circle" size={18} color={palette.liveGreen} /> : null}
        </View>
        {subtitle ? <Text variant="caption" tone="secondary" numberOfLines={1}>{subtitle}</Text> : null}
        {editorial ? (
          <Text variant="caption" tone="secondary" numberOfLines={2} style={{ marginTop: 2 }}>{editorial}</Text>
        ) : null}
        {typeof pct === 'number' ? (
          <View style={styles.barTrack}>
            <View style={[styles.barFill, { width: `${Math.min(100, Math.max(2, pct))}%` }]} />
          </View>
        ) : null}
        {typeof voteCount === 'number' ? (
          <Text variant="caption" numeric tone="secondary" style={{ marginTop: 2 }}>
            {voteCount.toLocaleString()} vote{voteCount === 1 ? '' : 's'}{typeof pct === 'number' ? ` · ${pct}%` : ''}
          </Text>
        ) : null}
      </View>
      {interactive ? <Ionicons name="chevron-forward" size={18} color={palette.gray500} /> : null}
    </Pressable>
  );
}

export function ProgramCard({
  title, description, categoryCount, status, onPress,
}: { title: string; description?: string | null; categoryCount: number; status?: Phase; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title} program, ${categoryCount} categories`}
      style={({ pressed }) => [styles.program, pressed ? { opacity: 0.85 } : null]}
    >
      <View style={styles.programIcon}>
        <Ionicons name="sparkles" size={18} color={palette.amber500} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={styles.nomineeHead}>
          <Text variant="title">{title}</Text>
          {status ? <StatusPill phase={status} /> : null}
        </View>
        {description ? <Text variant="caption" tone="secondary" numberOfLines={2}>{description}</Text> : null}
        <Text variant="caption" style={{ color: palette.amber500, marginTop: 4 }}>
          {categoryCount} categor{categoryCount === 1 ? 'y' : 'ies'} →
        </Text>
      </View>
    </Pressable>
  );
}

export function CategoryCard({
  title, scope, phase, closesAt, nomineeCount, onPress,
}: { title: string; scope?: string | null; phase: Phase; closesAt: string | null; nomineeCount: number; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}${scope ? `, ${scope}` : ''}, ${PHASE_STYLE[phase].label}`}
      style={({ pressed }) => [styles.category, pressed ? { opacity: 0.85 } : null]}
    >
      <View style={{ flex: 1 }}>
        <View style={styles.nomineeHead}>
          <Text variant="title" numberOfLines={2}>{title}</Text>
          <StatusPill phase={phase} />
        </View>
        {scope ? <Text variant="caption" tone="secondary">{scope}</Text> : null}
        <View style={styles.categoryMeta}>
          <Ionicons name="people-outline" size={12} color={palette.gray500} />
          <Text variant="caption" tone="secondary">{nomineeCount} nominees</Text>
          {closesAt && (phase === 'open' || phase === 'closing_soon') ? (
            <>
              <Ionicons name="time-outline" size={12} color={palette.gray500} />
              <Text variant="caption" tone="secondary">Closes {formatWAT(closesAt)}</Text>
            </>
          ) : null}
        </View>
      </View>
      <Ionicons name="chevron-forward" size={18} color={palette.gray500} />
    </Pressable>
  );
}

export function Notice({ tone = 'info', children }: { tone?: 'info' | 'warn' | 'gold'; children: React.ReactNode }) {
  const color = tone === 'warn' ? palette.amber500 : tone === 'gold' ? palette.amber500 : palette.blue400;
  const icon = tone === 'info' ? 'information-circle-outline' : 'alert-circle-outline';
  return (
    <View style={[styles.notice, { borderColor: `${color}55` }]}>
      <Ionicons name={icon as keyof typeof Ionicons.glyphMap} size={15} color={color} />
      <View style={{ flex: 1 }}>
        {typeof children === 'string' ? <Text variant="caption" tone="secondary">{children}</Text> : children}
      </View>
    </View>
  );
}

/** Share a canonical awards URL on the native share sheet (web: clipboard/`navigator.share`) — spec §11. */
export async function shareAwardsUrl(url: string, message: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      const nav = (globalThis as { navigator?: { share?: (d: unknown) => Promise<void> } }).navigator;
      if (nav?.share) {
        await nav.share({ title: 'Hallyu Awards', text: message, url });
        return;
      }
      const clipboard = (globalThis as { navigator?: { clipboard?: { writeText: (t: string) => Promise<void> } } }).navigator;
      await clipboard?.clipboard?.writeText(url);
      return;
    }
    await Share.share({ message: `${message}\n${url}`, url });
  } catch {
    /* user dismissed the sheet — not an error */
  }
}

export function NomineeImage({ name, image, size = 56 }: { name: string; image: string | null; size?: number }) {
  if (image) return <Image source={{ uri: image }} style={{ width: size, height: size, borderRadius: radius.md }} accessibilityLabel={name} />;
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: radius.md }]}>
      <Text variant="title" style={{ color: palette.amber500 }}>{name.trim().charAt(0).toUpperCase()}</Text>
    </View>
  );
}

export { awardImageUrl };

export function AwardsEmpty({ title, body, actionLabel, onAction }: { title: string; body: string; actionLabel?: string; onAction?: () => void }) {
  return <EmptyState icon="trophy-outline" title={title} body={body} actionLabel={actionLabel} onAction={onAction} />;
}

export function GoldButton({ label, onPress, disabled, loading }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  return (
    <View style={styles.goldBtnWrap}>
      <Button label={label} onPress={onPress} disabled={disabled || loading} loading={loading} block />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.x2,
    paddingVertical: 3, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth,
  },
  goldRule: { height: 2, width: 56, backgroundColor: palette.amber500, borderRadius: 1, opacity: 0.9 },
  h1: { letterSpacing: 0.4 },
  countRow: { flexDirection: 'row', gap: space.x2, alignItems: 'flex-end' },
  countCell: {
    backgroundColor: palette.ink900, borderRadius: radius.sm, paddingHorizontal: space.x2,
    paddingVertical: 6, minWidth: 46, borderWidth: StyleSheet.hairlineWidth, borderColor: awards.line,
  },
  countFig: { color: palette.white, fontVariant: ['tabular-nums'], fontWeight: '800' },
  nominee: {
    flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3,
    backgroundColor: palette.ink900, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: awards.line, marginBottom: space.x2,
  },
  nomineeSelected: { borderColor: palette.liveGreen, backgroundColor: palette.ink850 },
  rank: { width: 22, color: palette.gray500, fontVariant: ['tabular-nums'] },
  avatar: { width: 52, height: 52, borderRadius: radius.md, backgroundColor: palette.ink800 },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.ink800 },
  nomineeHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 },
  barTrack: { height: 4, backgroundColor: palette.ink700, borderRadius: 2, marginTop: 6, overflow: 'hidden' },
  barFill: { height: 4, backgroundColor: palette.amber500, borderRadius: 2 },
  program: {
    flexDirection: 'row', gap: space.x3, padding: space.x3, marginBottom: space.x2,
    backgroundColor: palette.ink900, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: awards.line,
  },
  programIcon: {
    width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.ink850, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.35)',
  },
  category: {
    flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3,
    backgroundColor: palette.ink900, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: awards.line, marginBottom: space.x2,
  },
  categoryMeta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  notice: {
    flexDirection: 'row', gap: space.x2, alignItems: 'flex-start', padding: space.x3,
    borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: palette.ink900, marginBottom: space.x3,
  },
  goldBtnWrap: { marginTop: space.x2 },
});
