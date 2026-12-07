import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import {
  describeTaskStage,
  extractCitationsAndLinks,
  formatApprovalExpiry,
  formatVerificationSummary,
  summarizeApprovalPayload,
} from '../../lib/ai/parsers';
import type { OperatorApproval, OperatorTask } from '../../lib/api/operator';
import { playVoiceAudio, stopVoicePlayback, voiceApi } from '../../lib/api/voice';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

function toneColor(tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral'): string {
  switch (tone) {
    case 'info':
      return colors.info;
    case 'success':
      return colors.success;
    case 'warning':
      return colors.warm;
    case 'danger':
      return colors.danger;
    default:
      return colors.textTertiary;
  }
}

export function TaskProgressCard({
  task,
  onCancel,
  onRetry,
  busy,
}: {
  task: OperatorTask;
  onCancel?: (taskId: string) => void;
  onRetry?: (taskId: string) => void;
  busy?: boolean;
}) {
  const stage = describeTaskStage(task);
  const accentColor = toneColor(stage.tone);
  const verificationText = formatVerificationSummary(task.verification_summary);
  const steps = Array.isArray(task.steps) && task.steps.length > 0
    ? task.steps
    : Array.isArray(task.plan?.steps)
      ? task.plan?.steps ?? []
      : [];

  return (
    <View style={styles.card}>
      <View style={styles.rowBetween}>
        <View style={styles.rowLeft}>
          {stage.active ? (
            <ActivityIndicator size="small" color={accentColor} />
          ) : (
            <Ionicons
              name={stage.failed ? 'alert-circle' : stage.tone === 'success' ? 'checkmark-circle' : 'time-outline'}
              size={16}
              color={accentColor}
            />
          )}
          <Text variant="label" style={{ color: accentColor }}>
            {stage.label}
          </Text>
          {task.department ? (
            <View style={styles.tag}>
              <Text variant="caption" tone="secondary" style={{ fontSize: 10 }}>
                {task.department.replace(/_/g, ' ')}
              </Text>
            </View>
          ) : null}
        </View>

        <View style={styles.rowLeft}>
          {stage.canCancel && onCancel ? (
            <Pressable
              disabled={busy}
              onPress={() => onCancel(task.id)}
              accessibilityRole="button"
              accessibilityLabel="Cancel task"
              style={styles.inlineBtnDanger}
            >
              <Text variant="caption" style={{ color: colors.danger, fontWeight: '600', fontSize: 11 }}>
                Cancel
              </Text>
            </Pressable>
          ) : null}
          {stage.canRetry && onRetry ? (
            <Pressable
              disabled={busy}
              onPress={() => onRetry(task.id)}
              accessibilityRole="button"
              accessibilityLabel="Retry task"
              style={styles.inlineBtnAccent}
            >
              <Text variant="caption" style={{ color: colors.accentText, fontWeight: '600', fontSize: 11 }}>
                Retry
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {task.plan?.goal ? (
        <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>
          {task.plan.goal}
        </Text>
      ) : null}

      {steps.length > 0 ? (
        <View style={{ gap: 4, marginTop: 2 }}>
          {steps.slice(0, 6).map((step, idx) => {
            const done = step.status === 'completed';
            const running = step.status === 'running';
            const bad = step.status === 'failed' || step.status === 'blocked';
            return (
              <View key={step.id || idx} style={styles.stepRow}>
                <Ionicons
                  name={done ? 'checkmark' : running ? 'ellipse' : bad ? 'close' : 'ellipse-outline'}
                  size={12}
                  color={done ? colors.success : bad ? colors.danger : running ? colors.info : colors.textTertiary}
                />
                <Text variant="caption" tone={done ? 'secondary' : 'primary'} style={{ flex: 1, fontSize: 12 }}>
                  {step.title}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}

      {task.error_detail ? (
        <View style={styles.errorBox}>
          <Text variant="caption" style={{ color: colors.danger, fontSize: 12 }}>
            {task.error_code ? `${task.error_code}: ` : ''}
            {task.error_detail}
          </Text>
        </View>
      ) : null}

      {verificationText ? (
        <Text variant="caption" tone="tertiary" style={{ fontSize: 11 }}>
          Verification: {verificationText}
        </Text>
      ) : null}

      {task.served_provider ? (
        <View style={styles.metaFooter}>
          <Text variant="caption" tone="tertiary" style={{ fontSize: 11 }}>
            Served by {task.served_provider.toUpperCase()} · {task.served_model || task.model || 'default'}
            {task.fallback_used ? ' (fallback route logged)' : ''}
            {task.model_substituted ? ` · substituted (${task.substitution_reason || 'policy'})` : ''}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

export function ApprovalCard({
  approval,
  onDecide,
  busy,
}: {
  approval: OperatorApproval;
  onDecide: (approvalId: string, decision: 'approved' | 'rejected', note?: string) => void;
  busy?: boolean;
}) {
  const [note, setNote] = useState('');
  const expiry = formatApprovalExpiry(approval.expires_at);
  const isRestricted = approval.risk_class === 'restricted' || approval.action === 'moderation.restore';
  const summary = summarizeApprovalPayload(approval);

  return (
    <View style={[styles.card, { borderColor: isRestricted ? 'rgba(239, 68, 68, 0.45)' : 'rgba(245, 158, 11, 0.45)' }]}>
      <View style={styles.rowBetween}>
        <View style={styles.rowLeft}>
          <Ionicons
            name="shield-checkmark-outline"
            size={16}
            color={isRestricted ? colors.danger : colors.warm}
          />
          <Text variant="label" style={{ color: isRestricted ? colors.danger : colors.warm }}>
            {isRestricted ? 'Restricted Approval' : 'Human Approval Required'}
          </Text>
        </View>
        <Text variant="caption" tone={expiry.expired ? 'danger' : 'tertiary'} style={{ fontSize: 11 }}>
          {expiry.label}
        </Text>
      </View>

      <Text variant="bodySmall" style={{ fontWeight: '700' }}>
        {approval.action}
      </Text>
      <Text variant="caption" tone="secondary">
        {summary}
      </Text>
      {approval.payload_hash ? (
        <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
          Hash lock: #{approval.payload_hash.slice(0, 12)} · Single-use · Role: {approval.required_role.toUpperCase()}
        </Text>
      ) : null}

      <TextInput
        value={note}
        onChangeText={setNote}
        placeholder="Optional audit note…"
        placeholderTextColor={colors.textTertiary}
        style={styles.noteInput}
        maxLength={240}
      />

      <View style={styles.actionRow}>
        <Pressable
          disabled={busy || expiry.expired}
          onPress={() => onDecide(approval.id, 'rejected', note.trim() || undefined)}
          accessibilityRole="button"
          accessibilityLabel={`Reject ${approval.action}`}
          style={[styles.decisionBtn, styles.rejectBtn, (busy || expiry.expired) && { opacity: 0.5 }]}
        >
          <Text variant="label" style={{ color: colors.textSecondary }}>
            Reject
          </Text>
        </Pressable>
        <Pressable
          disabled={busy || expiry.expired}
          onPress={() => onDecide(approval.id, 'approved', note.trim() || undefined)}
          accessibilityRole="button"
          accessibilityLabel={`Approve ${approval.action}`}
          style={[styles.decisionBtn, styles.approveBtn, (busy || expiry.expired) && { opacity: 0.5 }]}
        >
          <Text variant="label" style={{ color: colors.onAccent }}>
            {busy ? 'Applying…' : 'Approve & Execute'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function CitationsAndLinksCard({ text }: { text: string }) {
  const router = useRouter();
  const links = extractCitationsAndLinks(text);
  if (links.length === 0) return null;

  return (
    <View style={styles.citationWrap}>
      {links.map((item) => (
        <Pressable
          key={item.url}
          onPress={() => {
            if (item.isInternal) {
              router.push(item.url as never);
            } else {
              void Linking.openURL(item.url).catch(() => {});
            }
          }}
          accessibilityRole="link"
          accessibilityLabel={item.label}
          style={styles.citationRow}
        >
          <Ionicons
            name={item.isInternal ? 'arrow-forward-circle-outline' : 'link-outline'}
            size={14}
            color={colors.accentText}
          />
          <Text variant="caption" style={{ color: colors.accentText, flex: 1 }} numberOfLines={1}>
            {item.label}
          </Text>
          <Ionicons name="open-outline" size={12} color={colors.textTertiary} />
        </Pressable>
      ))}
    </View>
  );
}

export function VoiceReplyButton({ text }: { text: string }) {
  const toast = useToast();
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');

  const onPress = async () => {
    if (state === 'playing') {
      await stopVoicePlayback();
      setState('idle');
      return;
    }
    if (state === 'loading') return;
    setState('loading');
    try {
      const res = await voiceApi.synthesize(text);
      if (!res.tts_synthesized || !res.audio_base64) {
        setState('idle');
        toast.show({
          message: res.fallback_reason || 'Spoken audio is unavailable right now — showing text reply.',
          tone: 'default',
        });
        return;
      }
      setState('playing');
      await playVoiceAudio(res.audio_base64, res.audio_mime_type || 'audio/wav', () => {
        setState('idle');
      });
    } catch (err) {
      setState('idle');
      toast.show({
        message: err instanceof Error ? err.message : 'Could not play voice reply.',
        tone: 'danger',
      });
    }
  };

  return (
    <Pressable
      onPress={() => void onPress()}
      accessibilityRole="button"
      accessibilityLabel={state === 'playing' ? 'Stop spoken reply' : 'Play Nari reply aloud'}
      style={styles.ttsBtn}
    >
      {state === 'loading' ? (
        <ActivityIndicator size="small" color={colors.textSecondary} />
      ) : (
        <Ionicons
          name={state === 'playing' ? 'stop-circle-outline' : 'volume-high-outline'}
          size={13}
          color={state === 'playing' ? colors.accentText : colors.textTertiary}
        />
      )}
      <Text variant="caption" style={{ color: state === 'playing' ? colors.accentText : colors.textTertiary, fontSize: 11 }}>
        {state === 'playing' ? 'Stop' : 'Listen'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: space.x3,
    gap: space.x2,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  tag: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  errorBox: {
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
    padding: space.x2,
    borderRadius: radius.sm,
  },
  metaFooter: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
    paddingTop: 6,
  },
  inlineBtnDanger: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(239, 68, 68, 0.14)',
  },
  inlineBtnAccent: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
  noteInput: {
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    color: colors.textPrimary,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    fontSize: 12,
  },
  actionRow: {
    flexDirection: 'row',
    gap: space.x2,
  },
  decisionBtn: {
    flex: 1,
    height: 36,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectBtn: {
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  approveBtn: {
    backgroundColor: colors.accent,
  },
  citationWrap: {
    marginTop: 6,
    gap: 4,
  },
  citationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  ttsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
});
