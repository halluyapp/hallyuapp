import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import type { Drama } from '../../lib/model';
import { Poster } from '../ui/Poster';
import { Text } from '../ui/Text';
import { LiveWaveform, VoiceGlyph } from './VoiceBars';

const LINE = 22;
const MIN_H = 24;
const MAX_H = LINE * 6;

export type VoicePhase = 'idle' | 'recording' | 'sending';

export interface ComposerImageAttachment {
  uri: string;
  mimeType: string;
  base64Data: string;
  fileName?: string;
}

function fmt(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Nari's composer card. Idle: text field with attach (+), photo (image), optional admin Ops mode,
 * voice note (mic) and voice chat buttons; the right button becomes Stop while streaming or Send when
 * text/attachment is present. Recording: live voice-note recorder with timer, waveform, discard and send.
 */
export function OperatorComposer({
  value,
  onChange,
  onSend,
  sending,
  streaming = false,
  onStop,
  attachment,
  onAttach,
  onRemoveAttachment,
  imageAttachment = null,
  onAttachImage,
  onRemoveImage,
  opsMode = false,
  onToggleOpsMode,
  voicePhase,
  levels,
  recordMs,
  onStartVoice,
  onCancelVoice,
  onSendVoice,
  onOpenCall,
  bottomInset,
  placeholder = 'Message Nari',
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  sending: boolean;
  streaming?: boolean;
  onStop?: () => void;
  attachment: Drama | null;
  onAttach: () => void;
  onRemoveAttachment: () => void;
  imageAttachment?: ComposerImageAttachment | null;
  onAttachImage?: () => void;
  onRemoveImage?: () => void;
  opsMode?: boolean;
  onToggleOpsMode?: () => void;
  voicePhase: VoicePhase;
  levels: number[];
  recordMs: number;
  onStartVoice: () => void;
  onCancelVoice: () => void;
  onSendVoice: () => void;
  onOpenCall: () => void;
  bottomInset: number;
  placeholder?: string;
}) {
  const [height, setHeight] = useState(MIN_H);
  const reduce = useReduceMotion();
  const dot = useRef(new Animated.Value(1)).current;
  const hasContent = value.trim().length > 0 || Boolean(attachment) || Boolean(imageAttachment);

  useEffect(() => {
    if (!value) setHeight(MIN_H);
  }, [value]);

  useEffect(() => {
    if (voicePhase !== 'recording' || reduce) {
      dot.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(dot, { toValue: 0.3, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(dot, { toValue: 1, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [dot, reduce, voicePhase]);

  const recording = voicePhase !== 'idle';

  return (
    <View style={[styles.outer, { paddingBottom: Math.max(bottomInset, space.x2) }]}>
      <View style={styles.card}>
        {recording ? (
          <View style={styles.recRow}>
            <Pressable
              onPress={onCancelVoice}
              disabled={voicePhase === 'sending'}
              hitSlop={8}
              style={styles.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Discard voice note"
            >
              <Ionicons name="trash-outline" size={20} color={colors.textSecondary} />
            </Pressable>
            <Animated.View style={[styles.recDot, { opacity: dot }]} />
            <Text variant="label" numeric style={{ minWidth: 38 }}>
              {fmt(recordMs)}
            </Text>
            <LiveWaveform levels={levels} color={colors.textPrimary} />
            <Pressable
              onPress={onSendVoice}
              disabled={voicePhase === 'sending'}
              style={[styles.sendBtn, { backgroundColor: colors.textPrimary }]}
              accessibilityRole="button"
              accessibilityLabel="Send voice note to Nari"
            >
              {voicePhase === 'sending' ? (
                <Ionicons name="ellipsis-horizontal" size={18} color={colors.canvas} />
              ) : (
                <Ionicons name="arrow-up" size={20} color={colors.canvas} />
              )}
            </Pressable>
          </View>
        ) : (
          <>
            {imageAttachment ? (
              <View style={styles.attach}>
                <Image source={{ uri: imageAttachment.uri }} style={styles.imageThumb} resizeMode="cover" />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>
                    {imageAttachment.fileName || 'Attached photo'}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    Vision enabled · Nari will analyze this image
                  </Text>
                </View>
                <Pressable onPress={onRemoveImage} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove attached image">
                  <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                </Pressable>
              </View>
            ) : null}
            {attachment ? (
              <View style={styles.attach}>
                <Poster drama={attachment} width={28} rounded={4} />
                <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                  {attachment.title}
                </Text>
                <Pressable onPress={onRemoveAttachment} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove attached drama">
                  <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
                </Pressable>
              </View>
            ) : null}
            <TextInput
              value={value}
              onChangeText={onChange}
              placeholder={opsMode ? 'Run an Operator task…' : placeholder}
              placeholderTextColor={colors.textTertiary}
              multiline
              style={[styles.input, { height: Math.min(MAX_H, Math.max(MIN_H, height)) }]}
              onContentSizeChange={(e) => setHeight(e.nativeEvent.contentSize.height)}
              accessibilityLabel="Message Nari"
              {...(Platform.OS === 'web'
                ? {
                    onKeyPress: (e: any) => {
                      if (e.nativeEvent.key === 'Enter' && !e.nativeEvent.shiftKey) {
                        e.preventDefault?.();
                        if (hasContent && !sending) onSend();
                      }
                    },
                  }
                : null)}
            />
            <View style={styles.toolRow}>
              <Pressable
                onPress={onAttach}
                hitSlop={6}
                style={({ pressed }) => [styles.toolBtn, pressed && { backgroundColor: colors.surface3 }]}
                accessibilityRole="button"
                accessibilityLabel="Attach a drama"
              >
                <Ionicons name="add" size={22} color={colors.textPrimary} />
              </Pressable>
              {onAttachImage ? (
                <Pressable
                  onPress={onAttachImage}
                  hitSlop={6}
                  style={({ pressed }) => [styles.toolBtn, pressed && { backgroundColor: colors.surface3 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Attach an image"
                >
                  <Ionicons name="image-outline" size={20} color={imageAttachment ? colors.accent : colors.textPrimary} />
                </Pressable>
              ) : null}
              {onToggleOpsMode ? (
                <Pressable
                  onPress={onToggleOpsMode}
                  hitSlop={6}
                  style={[styles.modeBtn, opsMode && styles.modeBtnActive]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: opsMode }}
                  accessibilityLabel="Toggle Operator task execution mode"
                >
                  <Ionicons name="terminal-outline" size={14} color={opsMode ? colors.accent : colors.textSecondary} />
                  <Text variant="caption" style={{ color: opsMode ? colors.accent : colors.textSecondary, fontWeight: '600' }}>
                    {opsMode ? 'Ops Task' : 'Chat'}
                  </Text>
                </Pressable>
              ) : null}
              <View style={{ flex: 1 }} />
              {streaming && onStop ? (
                <Pressable
                  onPress={onStop}
                  style={[styles.sendBtn, { backgroundColor: colors.surface3 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Stop generating"
                >
                  <Ionicons name="stop" size={18} color={colors.textPrimary} />
                </Pressable>
              ) : hasContent ? (
                <Pressable
                  onPress={onSend}
                  disabled={sending}
                  style={[styles.sendBtn, { backgroundColor: colors.textPrimary, opacity: sending ? 0.5 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Send message"
                >
                  <Ionicons name="arrow-up" size={20} color={colors.canvas} />
                </Pressable>
              ) : (
                <>
                  <Pressable
                    onPress={onStartVoice}
                    hitSlop={6}
                    style={({ pressed }) => [styles.toolBtn, pressed && { backgroundColor: colors.surface3 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Record a voice note"
                  >
                    <Ionicons name="mic-outline" size={21} color={colors.textPrimary} />
                  </Pressable>
                  <Pressable
                    onPress={onOpenCall}
                    style={[styles.sendBtn, { backgroundColor: colors.textPrimary }]}
                    accessibilityRole="button"
                    accessibilityLabel="Start voice chat with Nari"
                  >
                    <VoiceGlyph size={18} color={colors.canvas} />
                  </Pressable>
                </>
              )}
            </View>
          </>
        )}
      </View>
      <Text variant="caption" tone="tertiary" align="center" style={{ fontSize: 11, marginTop: 6 }}>
        Nari can make mistakes. Check important info.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { paddingHorizontal: space.x3, paddingTop: space.x2 },
  card: {
    backgroundColor: colors.surface1,
    borderRadius: 26,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
    paddingHorizontal: space.x3,
    paddingTop: space.x3,
    paddingBottom: space.x2,
    gap: space.x2,
  },
  input: {
    color: colors.textPrimary,
    fontSize: 16,
    lineHeight: LINE,
    paddingHorizontal: space.x1,
    paddingVertical: 0,
    textAlignVertical: 'top',
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null),
  },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: space.x1 },
  toolBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sendBtn: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  recRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, minHeight: 44, paddingBottom: space.x1 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.danger },
  attach: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
  },
  imageThumb: {
    width: 36,
    height: 36,
    borderRadius: radius.xs,
    backgroundColor: colors.surface3,
  },
  modeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface2,
  },
  modeBtnActive: {
    borderColor: 'rgba(225, 29, 72, 0.45)',
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
  },
});
