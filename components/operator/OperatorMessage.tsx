import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, Share, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import type { AgentToolEvent } from '../../lib/api/aiGateway';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import type { DirectMessage } from '../../lib/model';
import { useSeasonal } from '../../lib/seasonal';
import { CitationsAndLinksCard, VoiceReplyButton } from '../ai/AiRichCards';
import { NariOrb } from '../nari/NariOrb';
import { Markdown } from '../ui/Markdown';
import { Poster } from '../ui/Poster';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { StreamingText } from './StreamingText';

function Embeds({ message }: { message: DirectMessage }) {
  const router = useRouter();
  const { getDrama, getPost, getUser } = useApp();
  const drama = message.sharedDramaId ? getDrama(message.sharedDramaId) : undefined;
  const post = message.sharedPostId ? getPost(message.sharedPostId) : undefined;
  const author = post ? getUser(post.authorId) : undefined;
  if (!drama && !post) return null;
  return (
    <View style={{ gap: space.x2 }}>
      {drama ? (
        <Pressable
          onPress={() => router.push(`/drama/${drama.id}`)}
          style={({ pressed }) => [styles.embed, pressed && { backgroundColor: colors.surface2 }]}
          accessibilityRole="link"
          accessibilityLabel={`Open ${drama.title}`}
        >
          <Poster drama={drama} width={40} rounded={radius.xs} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="titleSmall" numberOfLines={1}>
              {drama.title}
            </Text>
            <Text variant="caption" tone="secondary" numberOfLines={1}>
              {drama.year}
              {drama.rating ? ` · ★ ${drama.rating.toFixed(1)}` : ''}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
        </Pressable>
      ) : null}
      {post ? (
        <Pressable
          onPress={() => router.push(`/post/${post.id}`)}
          style={({ pressed }) => [styles.embed, pressed && { backgroundColor: colors.surface2 }]}
          accessibilityRole="link"
          accessibilityLabel="Open shared post"
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="caption" tone="tertiary">
              Post by @{author?.handle ?? 'member'}
            </Text>
            <Text variant="bodySmall" numberOfLines={2}>
              {post.verdict || post.title || post.body}
            </Text>
          </View>
          <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** Your turn: a soft pill on the right, with optional drama/image attachment. */
export function UserTurn({
  message,
  pending,
  imageUri,
}: {
  message: DirectMessage;
  pending?: boolean;
  imageUri?: string | null;
}) {
  const toast = useToast();
  return (
    <View style={styles.userWrap}>
      <Embeds message={message} />
      {imageUri ? <Image source={{ uri: imageUri }} style={styles.userImage} resizeMode="cover" /> : null}
      <Pressable
        onLongPress={async () => {
          await Clipboard.setStringAsync(message.body);
          haptic.light();
          toast.show({ message: 'Copied', tone: 'default' });
        }}
        style={[styles.userPill, pending && { opacity: 0.7 }]}
        accessibilityHint="Long-press to copy"
      >
        <Text variant="body" selectable>
          {message.body}
        </Text>
      </Pressable>
    </View>
  );
}

/** Nari's turn: full-width Markdown, live SSE tool & text streaming, sources and quiet actions. */
export function NariTurn({
  message,
  streaming,
  liveStreaming = false,
  modelLabel,
  toolEvents,
  onUndo,
  onStreamDone,
  onRetry,
  showHeader,
}: {
  message: DirectMessage;
  streaming: boolean;
  liveStreaming?: boolean;
  modelLabel?: string | null;
  toolEvents?: AgentToolEvent[];
  onUndo?: (undoId: string) => void;
  onStreamDone: (id: string) => void;
  onRetry?: () => void;
  showHeader: boolean;
}) {
  const toast = useToast();
  useSeasonal();
  const [done, setDone] = useState(!streaming && !liveStreaming);
  const [copied, setCopied] = useState(false);
  const [undoneIds, setUndoneIds] = useState<Set<string>>(() => new Set());

  const settled = !liveStreaming && (done || !streaming);

  return (
    <View style={styles.nariWrap}>
      {showHeader ? (
        <View style={styles.nariHead}>
          <NariOrb size={22} alive={!settled} />
          <Text variant="label">Nari</Text>
          {modelLabel ? (
            <Text variant="caption" tone="tertiary">
              · {modelLabel}
            </Text>
          ) : null}
          <Text variant="caption" tone="tertiary">
            {timeAgo(message.createdAt)}
          </Text>
        </View>
      ) : null}
      {toolEvents && toolEvents.length > 0 ? (
        <View style={styles.toolList}>
          {toolEvents.map((ev, idx) => {
            const isRunning = ev.status === 'running';
            const isErr = ev.status === 'error';
            const undoId = ev.undo_id || null;
            const undone = undoId ? undoneIds.has(undoId) : false;
            return (
              <View key={`${ev.tool}-${idx}`} style={styles.toolRow}>
                {isRunning ? (
                  <ActivityIndicator size="small" color={colors.accent} />
                ) : (
                  <Ionicons
                    name={isErr ? 'alert-circle-outline' : 'checkmark-circle'}
                    size={14}
                    color={isErr ? colors.danger : colors.success}
                  />
                )}
                <Text variant="caption" tone="secondary" style={{ flex: 1 }} numberOfLines={2}>
                  <Text variant="caption" style={{ fontWeight: '700', color: colors.textPrimary }}>
                    {ev.tool}
                  </Text>
                  {ev.summary ? ` · ${ev.summary}` : isRunning ? ' · running…' : ''}
                </Text>
                {undoId && onUndo && !undone ? (
                  <Pressable
                    onPress={() => {
                      setUndoneIds((prev) => new Set([...prev, undoId]));
                      onUndo(undoId);
                    }}
                    hitSlop={6}
                    style={[styles.undoBtn, { backgroundColor: colors.accentSoft }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Undo ${ev.tool}`}
                  >
                    <Ionicons name="arrow-undo-outline" size={12} color={colors.accentText} />
                    <Text variant="caption" style={{ color: colors.accentText, fontWeight: '700', fontSize: 11 }}>
                      Undo
                    </Text>
                  </Pressable>
                ) : undone ? (
                  <Text variant="caption" tone="tertiary" style={{ fontSize: 11 }}>
                    Undone
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      <Embeds message={message} />
      {liveStreaming ? (
        <View style={{ gap: space.x2 }}>
          {message.body ? (
            <Markdown source={message.body} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text variant="caption" tone="secondary">
                {toolEvents?.some((t) => t.status === 'running') ? 'Executing action…' : 'Nari is thinking…'}
              </Text>
            </View>
          )}
        </View>
      ) : (
        <StreamingText
          text={message.body}
          animate={streaming}
          onDone={() => {
            setDone(true);
            onStreamDone(message.id);
          }}
        />
      )}
      {!liveStreaming && settled && message.body ? (
        <>
          <CitationsAndLinksCard text={message.body} />
          <View style={styles.actions}>
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(message.body);
                haptic.light();
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              hitSlop={6}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel="Copy reply"
            >
              <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={16} color={colors.textSecondary} />
            </Pressable>
            <VoiceReplyButton text={message.body} />
            {onRetry ? (
              <Pressable
                onPress={onRetry}
                hitSlop={6}
                style={styles.action}
                accessibilityRole="button"
                accessibilityLabel="Retry reply"
              >
                <Ionicons name="refresh-outline" size={16} color={colors.textSecondary} />
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => {
                Share.share({ message: message.body }).catch(() => toast.show({ message: 'Could not share', tone: 'danger' }));
              }}
              hitSlop={6}
              style={styles.action}
              accessibilityRole="button"
              accessibilityLabel="Share reply"
            >
              <Ionicons name="share-outline" size={16} color={colors.textSecondary} />
            </Pressable>
          </View>
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  userWrap: { alignItems: 'flex-end', gap: space.x2, paddingLeft: space.x10 },
  userImage: {
    width: 180,
    height: 180,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
  },
  userPill: {
    backgroundColor: colors.surface2,
    borderRadius: 22,
    paddingHorizontal: space.x4,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  nariWrap: { gap: space.x2 },
  nariHead: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginBottom: 2 },
  toolList: { gap: 4, marginBottom: 2 },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.x2 + 2,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  undoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.xs,
    backgroundColor: colors.accentSoft,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.x1, marginLeft: -6 },
  action: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  embed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.glassBorder,
    maxWidth: 360,
  },
});
