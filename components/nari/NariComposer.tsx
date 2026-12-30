import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import React, { forwardRef, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, space } from '../../constants/theme';
import { springs } from '../../lib/motion';
import { useReduceMotion } from '../../lib/hooks';
import { Text } from '../ui/Text';

const LINE = 22;
const MIN_H = 38;
const MAX_H = LINE * 6 + 16;

/**
 * ChatGPT-style composer: a rounded field that grows to six lines, with one round button that
 * is Send while idle and Stop while Nari is writing. Enter sends on web (Shift+Enter = newline).
 */
export const NariComposer = forwardRef<ComponentRef<typeof TextInput>, {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  onStop: () => void;
  busy: boolean;
  editing: boolean;
  onCancelEdit: () => void;
  bottomInset: number;
}>(function NariComposer({ value, onChange, onSend, onStop, busy, editing, onCancelEdit, bottomInset }, ref) {
  const [height, setHeight] = useState(MIN_H);
  const reduce = useReduceMotion();
  const canSend = value.trim().length > 0 && !busy;
  const morph = useRef(new Animated.Value(1)).current;

  // A small pop each time the button swaps between Send and Stop.
  useEffect(() => {
    if (reduce) return;
    morph.setValue(0.7);
    Animated.spring(morph, { toValue: 1, ...springs.snappy }).start();
  }, [busy, morph, reduce]);

  useEffect(() => {
    if (!value) setHeight(MIN_H);
  }, [value]);

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(bottomInset, space.x2) }]}>
      {editing ? (
        <View style={styles.editBanner}>
          <Ionicons name="create-outline" size={14} color={colors.textSecondary} />
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
            Editing message
          </Text>
          <Pressable onPress={onCancelEdit} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel editing">
            <Text variant="label" tone="secondary">
              Cancel
            </Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.field}>
        <TextInput
          ref={ref}
          value={value}
          onChangeText={onChange}
          placeholder="Message Nari"
          placeholderTextColor={colors.textTertiary}
          multiline
          maxLength={8000}
          onContentSizeChange={(e) => setHeight(Math.min(MAX_H, Math.max(MIN_H, e.nativeEvent.contentSize.height)))}
          style={[styles.input, { height }]}
          onKeyPress={(e) => {
            if (Platform.OS !== 'web') return;
            const native = e.nativeEvent as { key?: string; shiftKey?: boolean; isComposing?: boolean };
            if (native.key === 'Enter' && !native.shiftKey && !native.isComposing) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
          accessibilityLabel="Message Nari"
        />
        <Animated.View style={{ transform: [{ scale: morph }] }}>
          {busy ? (
            <Pressable onPress={onStop} style={[styles.btn, styles.btnStop]} accessibilityRole="button" accessibilityLabel="Stop generating">
              <View style={styles.stopSquare} />
            </Pressable>
          ) : (
            <Pressable
              onPress={onSend}
              disabled={!canSend}
              style={[styles.btn, canSend ? styles.btnOn : styles.btnOff]}
              accessibilityRole="button"
              accessibilityLabel={editing ? 'Send edited message' : 'Send message'}
              accessibilityState={{ disabled: !canSend }}
            >
              <Ionicons name="arrow-up" size={19} color={canSend ? '#0A0A0A' : colors.textTertiary} />
            </Pressable>
          )}
        </Animated.View>
      </View>
      <Text variant="caption" tone="tertiary" align="center" style={styles.disclaimer}>
        Nari can make mistakes. Check important info.
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.x3, paddingTop: space.x2, gap: 6 },
  editBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.x3,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.x2,
    paddingLeft: space.x4,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 26,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  input: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: LINE,
    paddingTop: Platform.OS === 'ios' ? 8 : 6,
    paddingBottom: Platform.OS === 'ios' ? 8 : 6,
    marginVertical: 2,
    textAlignVertical: 'center',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  btn: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  btnOn: { backgroundColor: '#F5F5F7' },
  btnOff: { backgroundColor: colors.surface3 },
  btnStop: { backgroundColor: '#F5F5F7' },
  stopSquare: { width: 12, height: 12, borderRadius: 2, backgroundColor: '#0A0A0A' },
  disclaimer: { fontSize: 11, marginBottom: 2 },
});
