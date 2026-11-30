import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { Text } from '../../ui/Text';

export type SectionKey =
  | 'overview'
  | 'workspace'
  | 'tasks'
  | 'departments'
  | 'campaigns'
  | 'content'
  | 'community'
  | 'automations'
  | 'intelligence'
  | 'memory'
  | 'providers'
  | 'tools'
  | 'permissions'
  | 'audit'
  | 'settings';

export interface SectionDefinition {
  key: SectionKey;
  group: 'CORE' | 'GROWTH & STUDIO' | 'INTELLIGENCE' | 'GOVERNANCE';
  label: string;
  short: string;
  icon: keyof typeof Ionicons.glyphMap;
  subtitle: string;
}

export const COMMAND_SECTIONS: SectionDefinition[] = [
  { key: 'overview', group: 'CORE', label: 'Overview', short: 'Overview', icon: 'pulse-outline', subtitle: 'Live system posture, kill switch & active workload' },
  { key: 'workspace', group: 'CORE', label: 'Workspace', short: 'Workspace', icon: 'terminal-outline', subtitle: 'Executive delegation & active threads' },
  { key: 'tasks', group: 'CORE', label: 'Tasks', short: 'Tasks', icon: 'layers-outline', subtitle: 'Plans, execution traces, retries & dead-letter recovery' },
  { key: 'departments', group: 'CORE', label: 'Departments', short: 'Depts', icon: 'business-outline', subtitle: '5 modular specialist units & autonomy modes' },

  { key: 'campaigns', group: 'GROWTH & STUDIO', label: 'Campaigns', short: 'Campaigns', icon: 'megaphone-outline', subtitle: 'Deterministic campaigns, ballots & scheduled series' },
  { key: 'content', group: 'GROWTH & STUDIO', label: 'Content Studio', short: 'Studio', icon: 'create-outline', subtitle: 'AI draft workbench & published stories' },
  { key: 'community', group: 'GROWTH & STUDIO', label: 'Community', short: 'Community', icon: 'shield-outline', subtitle: 'Report queue & moderation case decisions' },
  { key: 'automations', group: 'GROWTH & STUDIO', label: 'Automations', short: 'Automations', icon: 'timer-outline', subtitle: 'Recurring schedules & entertainment research digests' },

  { key: 'intelligence', group: 'INTELLIGENCE', label: 'Intelligence', short: 'Analytics', icon: 'stats-chart-outline', subtitle: 'Verified growth, worlds & model usage telemetry' },
  { key: 'memory', group: 'INTELLIGENCE', label: 'Memory & KB', short: 'Memory', icon: 'hardware-chip-outline', subtitle: '4-class ACL memory & staff knowledge base' },
  { key: 'providers', group: 'INTELLIGENCE', label: 'Providers', short: 'Providers', icon: 'git-network-outline', subtitle: 'Isolated credentials, live probes & active model routing' },

  { key: 'tools', group: 'GOVERNANCE', label: 'Tools', short: 'Tools', icon: 'construct-outline', subtitle: 'Typed tool registry, risk classes & approval gates' },
  { key: 'permissions', group: 'GOVERNANCE', label: 'Approvals & Constitution', short: 'Approvals', icon: 'shield-checkmark-outline', subtitle: 'Hash-bound single-use approvals & constitution' },
  { key: 'audit', group: 'GOVERNANCE', label: 'Activity Logs', short: 'Audit', icon: 'receipt-outline', subtitle: 'Redacted immutable operator audit ledger' },
  { key: 'settings', group: 'GOVERNANCE', label: 'Settings & Kill Switch', short: 'Settings', icon: 'settings-outline', subtitle: 'Emergency stop, safety thresholds & worker health' },
];

export function statusColor(status: string | undefined | null): string {
  switch ((status || '').toLowerCase()) {
    case 'completed':
    case 'succeeded':
    case 'ok':
    case 'healthy':
    case 'approved':
    case 'active':
    case 'verified':
    case 'confirmed':
    case 'autonomous':
    case 'published':
      return colors.success;
    case 'running':
    case 'queued':
    case 'executing':
    case 'planning':
    case 'planned':
    case 'retrying':
    case 'supervised':
    case 'scheduled':
    case 'verifying':
      return colors.info;
    case 'awaiting_approval':
    case 'waiting_approval':
    case 'pending':
    case 'rumor':
    case 'unverified':
    case 'partial':
    case 'partially_completed':
    case 'degraded':
      return colors.warm;
    case 'failed':
    case 'dead':
    case 'dead_letter':
    case 'rejected':
    case 'cancelled':
    case 'disputed':
    case 'paused':
    case 'auth_error':
    case 'billing_error':
    case 'restricted':
      return colors.danger;
    default:
      return colors.textTertiary;
  }
}

export function Card({ children, danger }: { children: React.ReactNode; danger?: boolean }) {
  return (
    <View style={[sharedStyles.card, danger ? { borderColor: 'rgba(239, 68, 68, 0.55)', backgroundColor: 'rgba(239, 68, 68, 0.06)' } : null]}>
      {children}
    </View>
  );
}

export function SectionTitle({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <View style={sharedStyles.rowBetween}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="titleSmall">{title}</Text>
        {subtitle ? (
          <Text variant="caption" tone="secondary">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
    </View>
  );
}

export function StatTile({ label, value, sub, color }: { label: string; value: string | number; sub?: string; color?: string }) {
  return (
    <View style={sharedStyles.statTile}>
      <Text variant="caption" tone="tertiary" numberOfLines={1}>
        {label}
      </Text>
      <Text variant="title" style={{ color: color ?? colors.textPrimary }} numeric>
        {value}
      </Text>
      {sub ? (
        <Text variant="caption" tone="secondary" numberOfLines={1} style={{ fontSize: 11 }}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
}

export function StatusTag({ label }: { label: string }) {
  const c = statusColor(label);
  return (
    <View style={[sharedStyles.statusTag, { borderColor: c }]}>
      <Text variant="caption" style={{ color: c, fontSize: 10, fontWeight: '700' }}>
        {label.replace(/_/g, ' ').toUpperCase()}
      </Text>
    </View>
  );
}

export function ActionBtn({
  label,
  onPress,
  tone = 'secondary',
  busy,
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  tone?: 'primary' | 'secondary' | 'danger' | 'ghost';
  busy?: boolean;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const bg =
    tone === 'primary'
      ? colors.accent
      : tone === 'danger'
        ? 'rgba(239, 68, 68, 0.14)'
        : tone === 'ghost'
          ? 'transparent'
          : colors.surface2;
  const fg =
    tone === 'primary' ? colors.onAccent : tone === 'danger' ? colors.danger : colors.textPrimary;
  return (
    <Pressable
      disabled={disabled || busy}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={[
        sharedStyles.actionBtn,
        { backgroundColor: bg },
        tone === 'secondary' ? { borderWidth: 1, borderColor: colors.borderStrong } : null,
        (disabled || busy) ? { opacity: 0.5 } : null,
      ]}
    >
      {busy ? (
        <ActivityIndicator size="small" color={fg} />
      ) : (
        <>
          {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
          <Text variant="caption" style={{ color: fg, fontWeight: '700', fontSize: 12 }}>
            {label}
          </Text>
        </>
      )}
    </Pressable>
  );
}

export function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      style={[sharedStyles.filterChip, active && sharedStyles.filterChipActive]}
    >
      <Text
        variant="caption"
        style={{ color: active ? colors.onAccent : colors.textSecondary, fontWeight: '600', fontSize: 12 }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function LabeledInput({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: 'default' | 'numeric';
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="caption" tone="secondary" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        multiline={multiline}
        keyboardType={keyboardType}
        style={[sharedStyles.input, multiline ? { minHeight: 84, textAlignVertical: 'top' } : null]}
      />
    </View>
  );
}

export const sharedStyles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: space.x3 + 2,
    gap: space.x3,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  statGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.x2,
  },
  statTile: {
    flexGrow: 1,
    minWidth: 130,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 4,
  },
  statusTag: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
    borderWidth: 1,
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: space.x3,
    paddingVertical: 7,
    borderRadius: radius.sm,
  },
  filterChip: {
    paddingHorizontal: space.x2 + 2,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  listItem: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.sm,
    padding: space.x3,
    gap: 6,
  },
  input: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.sm,
    color: colors.textPrimary,
    paddingHorizontal: space.x3,
    paddingVertical: 8,
    fontSize: 13,
  },
});
