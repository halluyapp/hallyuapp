import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Share, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { haptic, useReduceMotion } from '../../lib/hooks';
import { Markdown } from '../ui/Markdown';
import { Text } from '../ui/Text';
import { ThinkingIndicator } from './ThinkingIndicator';

export type NariMessageStatus = 'thinking' | 'streaming' | 'done' | 'stopped' | 'error';

export interface NariUiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  status: NariMessageStatus;
  error?: string;
}

/** Messages fade and rise in once, when they first mount. */
function useEnter() {
  const reduce = useReduceMotion();
  const a = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) return;
    Animated.timing(a, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [a, reduce]);
  return { opacity: a, transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] };
}

function ActionButton({ icon, label, onPress, active }: { icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void; active?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.action, pressed ? { backgroundColor: colors.surface2 } : null]}
    >
      <Ionicons name={icon} size={16} color={active ? colors.textPrimary : colors.textSecondary} />
    </Pressable>
  );
}

function useCopy() {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);
  const copy = (text: string) => {
    haptic.select();
    void Clipboard.setStringAsync(text).then(() => {
      setCopied(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 1500);
    });
  };
  return { copied, copy };
}

export const UserMessage = memo(function UserMessage({
  message,
  onEdit,
  disabled,
}: {
  message: NariUiMessage;
  onEdit: (m: NariUiMessage) => void;
  disabled: boolean;
}) {
  const enter = useEnter();
  const [open, setOpen] = useState(false);
  const { copied, copy } = useCopy();
  return (
    <Animated.View style={[styles.userWrap, enter]}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        onLongPress={() => {
          haptic.medium();
          setOpen(true);
        }}
        accessibilityRole="button"
        accessibilityHint="Shows copy and edit"
        style={styles.userPill}
      >
        <Text variant="body" selectable>
          {message.content}
        </Text>
      </Pressable>
      {open ? (
        <View style={styles.userActions}>
          <ActionButton icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? 'Copied' : 'Copy message'} onPress={() => copy(message.content)} />
          {!disabled ? (
            <ActionButton
              icon="create-outline"
              label="Edit message"
              onPress={() => {
                setOpen(false);
                onEdit(message);
              }}
            />
          ) : null}
        </View>
      ) : null}
    </Animated.View>
  );
});

export const AssistantMessage = memo(function AssistantMessage({
  message,
  modelLabel,
  isLast,
  busy,
  onRegenerate,
  onRetry,
}: {
  message: NariUiMessage;
  modelLabel: string;
  isLast: boolean;
  busy: boolean;
  onRegenerate: () => void;
  onRetry: () => void;
}) {
  const enter = useEnter();
  const { copied, copy } = useCopy();
  const [feedback, setFeedback] = useState<'up' | 'down' | null>(null);
  const streaming = message.status === 'streaming';

  if (message.status === 'thinking') {
    return (
      <Animated.View style={[styles.assistantWrap, enter]}>
        <ThinkingIndicator />
      </Animated.View>
    );
  }

  return (
    <Animated.View style={[styles.assistantWrap, enter]}>
      {message.content ? <Markdown source={streaming ? `${message.content} \u25CF` : message.content} /> : null}

      {message.status === 'stopped' ? (
        <Text variant="caption" tone="tertiary" style={{ marginTop: space.x1 }}>
          Stopped
        </Text>
      ) : null}

      {message.status === 'error' ? (
        <View style={styles.errorCard} accessibilityRole="alert">
          <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
          <Text variant="bodySmall" style={{ flex: 1, color: colors.textPrimary }}>
            {message.error ?? 'Something went wrong.'}
          </Text>
          {isLast && !busy ? (
            <Pressable onPress={onRetry} style={styles.retryBtn} accessibilityRole="button" accessibilityLabel="Retry">
              <Ionicons name="refresh" size={14} color={colors.textPrimary} />
              <Text variant="label">Retry</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {!streaming && message.status !== 'error' && message.content ? (
        <View style={styles.actions}>
          <ActionButton icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? 'Copied' : 'Copy answer'} onPress={() => copy(message.content)} />
          <ActionButton
            icon={feedback === 'up' ? 'thumbs-up' : 'thumbs-up-outline'}
            label="Good answer"
            active={feedback === 'up'}
            onPress={() => {
              haptic.select();
              setFeedback((f) => (f === 'up' ? null : 'up'));
            }}
          />
          <ActionButton
            icon={feedback === 'down' ? 'thumbs-down' : 'thumbs-down-outline'}
            label="Bad answer"
            active={feedback === 'down'}
            onPress={() => {
              haptic.select();
              setFeedback((f) => (f === 'down' ? null : 'down'));
            }}
          />
          {isLast && !busy ? <ActionButton icon="refresh" label="Regenerate answer" onPress={onRegenerate} /> : null}
          <ActionButton
            icon="share-outline"
            label="Share answer"
            onPress={() => {
              void Share.share({ message: message.content }).catch(() => undefined);
            }}
          />
          <Text variant="caption" tone="tertiary" style={styles.modelTag} numberOfLines={1}>
            {modelLabel}
          </Text>
        </View>
      ) : null}
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  userWrap: { alignSelf: 'flex-end', alignItems: 'flex-end', maxWidth: '85%', gap: 4 },
  userPill: {
    backgroundColor: colors.surface3,
    borderRadius: radius.xl,
    paddingHorizontal: space.x4,
    paddingVertical: 10,
  },
  userActions: { flexDirection: 'row', gap: 2 },
  assistantWrap: { alignSelf: 'stretch', gap: space.x1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 2, marginLeft: -6 },
  action: { width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  modelTag: { marginLeft: space.x2, fontSize: 11, flexShrink: 1 },
  errorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginTop: space.x1,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: 'rgba(239,68,68,0.08)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(239,68,68,0.35)',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x3,
    paddingVertical: 6,
    borderRadius: radius.full,
    backgroundColor: colors.surface3,
  },
});
