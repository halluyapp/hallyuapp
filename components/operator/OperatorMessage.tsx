import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Share, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import type { DirectMessage } from '../../lib/model';
import { CitationsAndLinksCard, VoiceReplyButton } from '../ai/AiRichCards';
import { NariOrb } from '../nari/NariOrb';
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

/** Your turn: a soft pill on the right, like a modern AI chat. */
export function UserTurn({ message, pending }: { message: DirectMessage; pending?: boolean }) {
  const toast = useToast();
  return (
    <View style={styles.userWrap}>
      <Embeds message={message} />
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

/** Nari's turn: no bubble, full-width Markdown, sources and a quiet action row. */
export function NariTurn({
  message,
  streaming,
  onStreamDone,
  showHeader,
}: {
  message: DirectMessage;
  streaming: boolean;
  onStreamDone: (id: string) => void;
  showHeader: boolean;
}) {
  const toast = useToast();
  const [done, setDone] = useState(!streaming);
  const [copied, setCopied] = useState(false);

  return (
    <View style={styles.nariWrap}>
      {showHeader ? (
        <View style={styles.nariHead}>
          <NariOrb size={22} alive={!done} />
          <Text variant="label">Nari</Text>
          <Text variant="caption" tone="tertiary">
            {timeAgo(message.createdAt)}
          </Text>
        </View>
      ) : null}
      <Embeds message={message} />
      <StreamingText
        text={message.body}
        animate={streaming}
        onDone={() => {
          setDone(true);
          onStreamDone(message.id);
        }}
      />
      {done ? (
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
  userPill: {
    backgroundColor: colors.surface2,
    borderRadius: 22,
    paddingHorizontal: space.x4,
    paddingVertical: 10,
    maxWidth: '100%',
  },
  nariWrap: { gap: space.x2 },
  nariHead: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginBottom: 2 },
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
