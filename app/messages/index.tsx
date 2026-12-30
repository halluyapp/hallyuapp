import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Chip, ChipRow } from '../../components/ui/Chip';
import { Screen, useListPadding } from '../../components/ui/Screen';
import { ListSkeleton } from '../../components/ui/Skeleton';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { TopBar } from '../../components/ui/TopBar';
import { VerificationSeal } from '../../components/recognition/VerificationSeal';
import { colors, fonts, radius, space } from '../../constants/theme';
import { toUiErrorKind } from '../../lib/api/errors';
import { fetchConversations, subscribeDirectMessages } from '../../lib/api/features';
import { useAuth } from '../../lib/auth';
import { previewDmBody } from '../../lib/dmFormat';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import type { ConversationSummary, User } from '../../lib/model';

export default function MessagesInboxScreen() {
  const router = useRouter();
  const auth = useAuth();
  const { state, me } = useApp();
  const padding = useListPadding(false);
  const [threads, setThreads] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ kind: ReturnType<typeof toUiErrorKind>; message: string } | null>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<'all' | 'unread'>('all');

  // The executive's primary conversation with Hallyu AI lives here, in Direct Messages — not in
  // the Admin Console. The staff profile is a normal peer, so the thread is a real DM thread.
  const operatorHandle = 'hallyu.ai';
  const operatorThread = useMemo(
    () => threads.find((t) => t.handle.toLowerCase() === operatorHandle),
    [threads],
  );
  const otherThreads = useMemo(
    () => threads.filter((t) => t.handle.toLowerCase() !== operatorHandle),
    [threads],
  );

  const reload = useCallback(async () => {
    setError(null);
    try {
      const data = await fetchConversations();
      setThreads(data);
    } catch (err) {
      setError({
        kind: toUiErrorKind(err),
        message: err instanceof Error ? err.message : 'Unable to load your messages right now.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (auth.status !== 'signedIn') {
      setLoading(false);
      return;
    }
    void reload();
    return subscribeDirectMessages(me.id, () => {
      void reload();
    });
  }, [auth.status, me.id, reload]);

  const suggestedFriends = useMemo(() => {
    const existingHandles = new Set(threads.map((t) => t.handle.toLowerCase()));
    return Object.values(state.users)
      .filter((u): u is User => Boolean(u && u.id !== me.id && !existingHandles.has(u.handle.toLowerCase())))
      .slice(0, 12);
  }, [state.users, me.id, threads]);

  const filteredThreads = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^@/, '');
    const base = q
      ? otherThreads.filter(
          (t) => t.handle.toLowerCase().includes(q) || t.displayName.toLowerCase().includes(q),
        )
      : otherThreads;
    const scoped = scope === 'unread' ? base.filter((t) => t.unreadCount > 0) : base;
    // Unread first, then the freshest thread. A chat you owe an answer never sinks.
    return [...scoped].sort(
      (a, b) =>
        (b.unreadCount > 0 ? 1 : 0) - (a.unreadCount > 0 ? 1 : 0) || b.lastAt.localeCompare(a.lastAt),
    );
  }, [otherThreads, query, scope]);

  const unreadThreads = useMemo(() => otherThreads.filter((t) => t.unreadCount > 0).length, [otherThreads]);

  const directHandle = query.trim().replace(/^@/, '');

  if (auth.status !== 'signedIn') {
    return (
      <Screen header={<TopBar mode="stack" title="Messages" />}>
        <EmptyState
          icon="chatbubble-ellipses-outline"
          title="Direct messages"
          body="Sign in to send dramas, reviews, and live episode reactions directly to friends."
          actionLabel="Sign in"
          onAction={() => router.push('/(auth)/welcome')}
        />
      </Screen>
    );
  }

  return (
    <Screen header={<TopBar mode="stack" title="Messages" />}>
      <FlatList
        data={filteredThreads}
        keyExtractor={(item) => item.peerId}
        contentContainerStyle={padding}
        onRefresh={reload}
        refreshing={loading}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: space.margin, paddingTop: space.x3, paddingBottom: space.x2, gap: space.x3 }}>
            <TextField
              value={query}
              onChangeText={setQuery}
              placeholder="Search conversations or type @handle…"
              leading="search-outline"
              autoCapitalize="none"
              autoCorrect={false}
            />
            {!query.trim() ? (
              <ChipRow>
                <Chip label="All" size="sm" selected={scope === 'all'} onPress={() => setScope('all')} />
                <Chip
                  label={unreadThreads > 0 ? `Unread ${unreadThreads}` : 'Unread'}
                  size="sm"
                  selected={scope === 'unread'}
                  onPress={() => setScope('unread')}
                />
              </ChipRow>
            ) : null}
            {!query.trim() ? (
              <Pressable
                onPress={() => {
                  haptic.select();
                  router.push(`/messages/${operatorHandle}`);
                }}
                style={({ pressed }) => [styles.operatorCard, pressed ? { opacity: 0.85 } : null]}
                accessibilityRole="button"
                accessibilityLabel="Open your conversation with Hallyu AI"
              >
                <Avatar uri={operatorThread?.avatarUrl} name="Hallyu AI" size="lg" />
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text variant="titleSmall">Hallyu AI</Text>
                    <View style={styles.aiBadge}>
                      <Text style={styles.aiBadgeText}>AI STAFF</Text>
                    </View>
                  </View>
                  <Text variant="bodySmall" tone="secondary" numberOfLines={1}>
                    {operatorThread?.lastBody
                      ? previewDmBody(operatorThread.lastBody)
                      : 'Message your Hallyu AI operator directly.'}
                  </Text>
                </View>
                <Ionicons name="sparkles" size={18} color={colors.accent} />
              </Pressable>
            ) : null}
            {directHandle.length >= 2 && !filteredThreads.some((t) => t.handle.toLowerCase() === directHandle.toLowerCase()) ? (
              <Button
                label={`Message @${directHandle}`}
                icon="paper-plane-outline"
                variant="secondary"
                size="sm"
                onPress={() => {
                  haptic.light();
                  router.push(`/messages/${directHandle}`);
                }}
              />
            ) : null}
            {suggestedFriends.length > 0 ? (
              <View style={{ gap: space.x2 }}>
                <Text variant="overline" tone="tertiary">
                  START A CHAT
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.x3 }}>
                  {suggestedFriends.map((u) => (
                    <Pressable
                      key={u.id}
                      onPress={() => {
                        haptic.light();
                        router.push(`/messages/${u.handle}`);
                      }}
                      style={{ alignItems: 'center', width: 68, gap: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Message ${u.displayName}`}
                    >
                      <View style={styles.friendRing}>
                        <Avatar uri={u.avatarUrl} name={u.displayName} size="md" />
                      </View>
                      <Text variant="caption" numberOfLines={1}>
                        {(u.displayName || u.handle || 'Member').split(' ')[0]}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => {
              haptic.select();
              router.push(`/messages/${item.handle}`);
            }}
            style={({ pressed }) => [styles.row, item.unreadCount > 0 ? styles.rowUnread : null, pressed ? { backgroundColor: colors.surface1 } : null]}
            accessibilityRole="button"
            accessibilityLabel={`Conversation with ${item.displayName}`}
          >
            {item.unreadCount > 0 ? <View style={styles.unreadDot} /> : null}
            <Avatar uri={item.avatarUrl} name={item.displayName} size="lg" />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 }}>
                  <Text variant="titleSmall" numberOfLines={1}>
                    {item.displayName}
                  </Text>
                  <VerificationSeal tier={item.verificationTier} verified={item.verified} size={15} />
                </View>
                <Text variant="caption" tone={item.unreadCount > 0 ? 'accent' : 'tertiary'}>
                  {timeAgo(item.lastAt)}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 }}>
                <Text
                  variant="bodySmall"
                  tone={item.unreadCount > 0 ? 'primary' : 'secondary'}
                  numberOfLines={1}
                  style={[{ flex: 1 }, item.unreadCount > 0 ? { fontFamily: fonts.semibold } : null]}
                >
                  {item.sharedDramaId ? '🎬 ' : item.sharedPostId ? '💬 ' : ''}
                  {(() => {
                    const cleanPreview = previewDmBody(item.lastBody, {
                      sharedDramaId: item.sharedDramaId,
                      sharedPostId: item.sharedPostId,
                    });
                    return item.lastSenderId === me.id ? `You: ${cleanPreview}` : cleanPreview;
                  })()}
                </Text>
                {item.unreadCount > 0 ? (
                  <View style={styles.unreadPill}>
                    <Text style={styles.unreadText}>{item.unreadCount}</Text>
                  </View>
                ) : null}
              </View>
            </View>
          </Pressable>
        )}
        ListEmptyComponent={
          loading ? (
            <ListSkeleton rows={5} />
          ) : error ? (
            <ErrorState
              kind={error.kind}
              title="Could not load messages"
              body={error.message}
              onRetry={() => {
                setLoading(true);
                void reload();
              }}
            />
          ) : (
            <EmptyState
              icon="paper-plane-outline"
              title={scope === 'unread' ? 'You are all caught up' : 'No messages yet'}
              body={
                scope === 'unread'
                  ? 'Every conversation is read. New replies will land here first.'
                  : 'Tap a member above or share any drama, short, or review to kick off your first watch chat.'
              }
              actionLabel="Explore dramas"
              onAction={() => router.push('/(tabs)/explore')}
            />
          )
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  operatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.35)',
  },
  aiBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(225, 29, 72, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.3)',
  },
  aiBadgeText: {
    fontFamily: fonts.bold,
    fontSize: 9,
    letterSpacing: 0.6,
    color: colors.accentText,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    marginHorizontal: space.x2,
    paddingHorizontal: space.margin - space.x2,
    paddingVertical: space.x3,
    borderRadius: radius.md,
  },
  rowUnread: { backgroundColor: 'rgba(255,255,255,0.03)' },
  unreadDot: { position: 'absolute', left: 2, top: '50%', marginTop: -3, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  friendRing: { padding: 2, borderRadius: radius.full, borderWidth: 1.5, borderColor: colors.borderStrong },
  unreadPill: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: colors.onAccent,
  },
});
