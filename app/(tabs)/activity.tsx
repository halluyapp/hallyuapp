import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, SectionList, StyleSheet, View } from 'react-native';
import { FollowButton } from '../../components/drama/FollowButton';
import { Avatar } from '../../components/ui/Avatar';
import { useTabBarMotion } from '../../components/navigation/TabBarMotion';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import { IconButton } from '../../components/ui/IconButton';
import { Sheet, SheetRow } from '../../components/ui/Sheet';
import { Poster } from '../../components/ui/Poster';
import { useRefresh } from '../../components/ui/Refresh';
import { Screen, useListPadding } from '../../components/ui/Screen';
import { Segmented } from '../../components/ui/Segmented';
import { EmptyState, InlineNotice } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { useToast } from '../../components/ui/Toast';
import { colors, radius, space } from '../../constants/theme';
import { reportError } from '../../lib/analytics';
import { fetchFollowRequests, respondFollowRequest, type IncomingFollowRequest } from '../../lib/api/features';
import { useAuth } from '../../lib/auth';
import { dayLabel, timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import { withAlpha } from '../../lib/motion';
import { Notification, NotificationGroup } from '../../lib/model';
import { buildFullPostExcerpt, resolveNotificationFullBody } from '../../lib/notificationFormat';
import { getState } from '../../lib/store';
import { adoptLocal, adoptNotifications } from '../../lib/sync';

type Tab = 'all' | NotificationGroup;

const GROUP_LABEL: Record<NotificationGroup, string> = { social: 'Social', drama: 'Dramas', mentions: 'Mentions', system: 'System' };

/** Activity — grouped, calm, actionable. Full unclipped content & one-tap cleanup. */
export default function Activity() {
  const router = useRouter();
  const tabBar = useTabBarMotion();
  const refresh = useRefresh('activity');
  const auth = useAuth();
  const toast = useToast();
  const { state, dispatch, getUser, getDrama, getPost, getCollection } = useApp();
  const [tab, setTab] = useState<Tab>('all');
  const [followReqs, setFollowReqs] = useState<IncomingFollowRequest[]>([]);
  const [followReqError, setFollowReqError] = useState<string | null>(null);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const padding = useListPadding();
  const guest = auth.status !== 'signedIn';

  const loadFollowReqs = useCallback(async () => {
    if (guest) return;
    setFollowReqError(null);
    try {
      const res = await fetchFollowRequests();
      setFollowReqs(res.incoming);
    } catch (err) {
      reportError('activity.followRequests', err);
      setFollowReqError(err instanceof Error ? err.message : 'Could not load follow requests.');
    }
  }, [guest]);

  useFocusEffect(
    useCallback(() => {
      dispatch({ type: 'seenActivity' });
      void adoptNotifications({
        getState,
        apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
      });
      void loadFollowReqs();
    }, [dispatch, loadFollowReqs]),
  );

  React.useEffect(() => {
    if (!refresh.refreshing) return;
    void adoptNotifications({
      getState,
      apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
    });
    void loadFollowReqs();
  }, [refresh.refreshing, loadFollowReqs]);

  const handleFollowRequest = async (req: IncomingFollowRequest, accept: boolean) => {
    setBusyReqId(req.id);
    try {
      await respondFollowRequest(req.requesterId, accept);
      haptic.success();
      setFollowReqs((prev) => prev.filter((r) => r.id !== req.id));
      toast.show({
        message: accept ? `Accepted @${req.handle}'s follow request` : `Declined @${req.handle}`,
        tone: accept ? 'success' : 'default',
      });
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Could not update follow request',
        tone: 'danger',
      });
    } finally {
      setBusyReqId(null);
    }
  };

  const items = useMemo(
    () =>
      state.notifications
        .filter((n) => tab === 'all' || n.group === tab)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [state.notifications, tab],
  );
  const sections = useMemo(() => {
    const map = new Map<string, Notification[]>();
    for (const n of items) {
      const k = dayLabel(n.createdAt);
      const label = ['Today', 'Yesterday'].includes(k)
        ? k
        : new Date(n.createdAt) > new Date(Date.now() - 7 * 86_400_000)
          ? 'This week'
          : 'Earlier';
      map.set(label, [...(map.get(label) ?? []), n]);
    }
    return [...map.entries()].map(([title, data]) => ({ title, data }));
  }, [items]);
  const counts = useMemo(
    () => ({
      all: state.notifications.filter((n) => !n.read).length,
      social: state.notifications.filter((n) => !n.read && n.group === 'social').length,
      drama: state.notifications.filter((n) => !n.read && n.group === 'drama').length,
      mentions: state.notifications.filter((n) => !n.read && n.group === 'mentions').length,
      system: state.notifications.filter((n) => !n.read && n.group === 'system').length,
    }),
    [state.notifications],
  );

  const describe = (
    n: Notification,
  ): { text: string; sub?: string; fullSub?: string; icon: keyof typeof Ionicons.glyphMap; go: () => void } => {
    const actors = (n.actorIds ?? []).map((a) => getUser(a)).filter(Boolean);
    const names =
      actors.length > 2
        ? `${actors[0]!.displayName}, ${actors[1]!.displayName} and ${actors.length - 2} others`
        : actors.map((a) => a!.displayName).join(' and ');
    const post = getPost(n.postId);
    const drama = getDrama(n.dramaId);
    const col = getCollection(n.collectionId);
    const { preview, full } = buildFullPostExcerpt(post);
    switch (n.kind) {
      case 'reaction':
        return {
          text: `${names} reacted to your ${post?.type ?? 'post'}`,
          sub: preview ?? n.body,
          fullSub: full ?? n.body,
          icon: 'heart-outline',
          go: () => post && router.push(`/post/${post.id}`),
        };
      case 'comment':
        return {
          text: `${names} commented on your ${post?.type ?? 'post'}`,
          sub: n.body ?? preview,
          fullSub: n.body ?? full,
          icon: 'chatbubble-outline',
          go: () => post && router.push(`/post/${post.id}`),
        };
      case 'reply':
        return {
          text: `${names} replied to you`,
          sub: n.body ?? preview,
          fullSub: n.body ?? full,
          icon: 'arrow-undo-outline',
          go: () => post && router.push({ pathname: '/post/[id]', params: { id: post.id, commentId: n.commentId ?? '' } }),
        };
      case 'mention': {
        const isDm = Boolean(n.deepLink?.startsWith('/messages'));
        if (n.title) {
          return {
            text: n.title,
            sub: n.body ?? preview,
            fullSub: n.body ?? full,
            icon: isDm ? 'chatbubble-ellipses-outline' : 'sparkles-outline',
            go: () => {
              if (n.deepLink) router.push(n.deepLink as never);
              else if (post) router.push(`/post/${post.id}`);
              else if (actors[0]) router.push(`/user/${actors[0]!.handle}`);
            },
          };
        }
        return {
          text: `${names} mentioned you`,
          sub: n.body ?? preview,
          fullSub: n.body ?? full,
          icon: 'at-outline',
          go: () => {
            if (post) router.push(`/post/${post.id}`);
            else if (n.deepLink) router.push(n.deepLink as never);
          },
        };
      }
      case 'follow':
        return {
          text: `${names} started following you`,
          sub: actors[0]?.bio,
          fullSub: actors[0]?.bio,
          icon: 'person-add-outline',
          go: () => actors[0] && router.push(`/user/${actors[0]!.handle}`),
        };
      case 'episode_live':
        return {
          text: `${drama?.title} · Episode ${n.episode} just aired`,
          sub: 'The room is live — join the conversation',
          fullSub: n.body ?? 'The room is live — join the conversation.',
          icon: 'radio-outline',
          go: () => drama && router.push(`/episode/${drama.id}/${drama.seasons.at(-1)?.number ?? 1}/${n.episode}`),
        };
      case 'episode_aired':
        return {
          text: `${drama?.title} · Episode ${n.episode} is out`,
          sub: 'Mark it watched when you’re done',
          fullSub: n.body ?? 'Mark it watched when you’re done.',
          icon: 'play-circle-outline',
          go: () => drama && router.push(`/episode/${drama.id}/${drama.seasons.at(-1)?.number ?? 1}/${n.episode}`),
        };
      case 'drama_trending':
        return {
          text: `${drama?.title} is trending`,
          sub: 'See what the fandom is saying',
          fullSub: n.body ?? 'See what the fandom is saying.',
          icon: 'trending-up-outline',
          go: () => drama && router.push(`/drama/${drama.id}`),
        };
      case 'collection_saved':
        return {
          text: `${names} followed your collection “${col?.title ?? ''}”`,
          sub: col?.description,
          fullSub: col?.description,
          icon: 'albums-outline',
          go: () => col && router.push(`/collection/${col.id}`),
        };
      default:
        return {
          text: n.title ?? 'Hallyu',
          sub: n.body,
          fullSub: n.body,
          icon: n.deepLink === '/events' ? 'flame-outline' : 'information-circle-outline',
          go: () => {
            if (n.deepLink) router.push(n.deepLink as never);
            else if (n.title?.includes('Spoiler')) router.push('/settings/content');
          },
        };
    }
  };

  const opened = openId ? state.notifications.find((n) => n.id === openId) : undefined;
  const openedInfo = opened ? describe(opened) : undefined;
  const openedFullBody = opened ? resolveNotificationFullBody(opened, openedInfo?.sub, openedInfo?.fullSub) : undefined;

  if (guest) {
    const previewRows = [
      { icon: 'radio-outline' as const, title: 'Episode night alerts', sub: 'Know the moment a new episode goes live' },
      { icon: 'chatbubble-ellipses-outline' as const, title: 'Replies & mentions', sub: 'Spoiler-safe threads around your exact episode' },
      { icon: 'heart-outline' as const, title: 'Fandom reactions', sub: 'See who loved your reviews, clips and lists' },
    ];
    return (
      <Screen header={<TopBar mode="root" title="Activity" large />}>
        <View style={styles.guestWrap}>
          <LinearGradient
            pointerEvents="none"
            colors={[withAlpha(colors.accent, 0.14), withAlpha(colors.accent, 0.04), 'rgba(0,0,0,0)']}
            locations={[0, 0.55, 1]}
            style={styles.ambientGlow}
          />
          <View style={styles.guestInner}>
            <View style={styles.previewCard}>
              <Text variant="overline" tone="tertiary" style={{ marginBottom: space.x2 }}>
                WHAT SHOWS UP HERE
              </Text>
              {previewRows.map((row, idx) => (
                <View key={row.title} style={[styles.previewRow, idx > 0 ? styles.previewDivider : null]}>
                  <View style={[styles.previewIcon, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
                    <Ionicons name={row.icon} size={17} color={colors.accent} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="label" style={{ color: colors.textPrimary }}>{row.title}</Text>
                    <Text variant="caption" tone="tertiary">{row.sub}</Text>
                  </View>
                </View>
              ))}
            </View>
            <Text variant="headline" align="center" style={{ marginTop: space.x6 }}>
              Your activity lives here
            </Text>
            <Text variant="body" tone="secondary" align="center" style={{ marginTop: space.x2 }}>
              Reactions, replies, episode nights and mentions — once you join.
            </Text>
            <View style={{ gap: space.x2 + 2, marginTop: space.x6, width: '100%' }}>
              <Button label="Join Hallyu" size="lg" block onPress={() => router.push('/(auth)/sign-up')} />
              <Button label="Sign in" variant="secondary" size="lg" block onPress={() => router.push('/(auth)/sign-in')} />
            </View>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <TopBar
          mode="root"
          title="Activity"
          large
          right={
            state.notifications.length ? (
              <IconButton icon="ellipsis-horizontal" label="Notification options" onPress={() => setMenuOpen(true)} />
            ) : null
          }
        />
      }
    >
      <Segmented
        scrollable
        items={[
          { key: 'all', label: 'All', dot: counts.all > 0 },
          { key: 'social', label: 'Social', dot: counts.social > 0 },
          { key: 'drama', label: 'Dramas', dot: counts.drama > 0 },
          { key: 'mentions', label: 'Mentions', dot: counts.mentions > 0 },
          { key: 'system', label: 'System', dot: counts.system > 0 },
        ]}
        value={tab}
        onChange={setTab}
      />
      {counts.all > 0 ? (
        <View style={styles.unreadBar}>
          <Text variant="caption" tone="secondary">
            {counts.all === 1 ? '1 unread notification' : `${counts.all} unread notifications`}
          </Text>
          <Pressable
            onPress={() => {
              haptic.light();
              dispatch({ type: 'readNotifications', group: 'all' });
              toast.show({ message: 'All marked as read' });
            }}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Mark all notifications as read"
            style={({ pressed }) => [styles.markReadBtn, pressed ? { opacity: 0.7 } : null]}
          >
            <Ionicons name="checkmark-done-outline" size={14} color={colors.accentText} />
            <Text variant="caption" tone="accent" style={{ fontWeight: '600' }}>
              Mark all read
            </Text>
          </Pressable>
        </View>
      ) : null}
      <SectionList
        refreshControl={refresh.control}
        onScroll={tabBar.onScroll}
        scrollEventThrottle={16}
        sections={sections}
        keyExtractor={(n) => n.id}
        contentContainerStyle={[padding, sections.length || followReqs.length ? null : { flex: 1 }]}
        stickySectionHeadersEnabled={false}
        ListHeaderComponent={
          followReqError ? (
            <View style={{ paddingHorizontal: space.margin, paddingTop: space.x3, gap: space.x2 }}>
              <InlineNotice
                tone="warning"
                icon="warning-outline"
                text={`Could not check pending follow requests: ${followReqError}`}
              />
              <Button
                label="Retry follow requests"
                variant="secondary"
                size="sm"
                icon="refresh-outline"
                onPress={() => void loadFollowReqs()}
              />
            </View>
          ) : followReqs.length > 0 ? (
            <View style={{ paddingHorizontal: space.margin, paddingTop: space.x3, gap: space.x2 }}>
              <Text variant="overline" tone="accent">
                FOLLOW REQUESTS · {followReqs.length}
              </Text>
              {followReqs.map((req) => (
                <View
                  key={req.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.x3,
                    padding: space.x3,
                    borderRadius: radius.md,
                    backgroundColor: colors.surface2,
                    borderWidth: StyleSheet.hairlineWidth,
                    borderColor: colors.borderStrong,
                  }}
                >
                  <Pressable
                    onPress={() => router.push(`/user/${req.handle}`)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3, flex: 1 }}
                  >
                    <Avatar uri={req.avatarUrl} name={req.displayName} size="md" />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" numberOfLines={1}>
                        {req.displayName}
                      </Text>
                      <Text variant="caption" tone="secondary" numberOfLines={1}>
                        @{req.handle} wants to follow you
                      </Text>
                    </View>
                  </Pressable>
                  <Button
                    label="Approve"
                    size="sm"
                    onPress={() => handleFollowRequest(req, true)}
                    loading={busyReqId === req.id}
                  />
                  <Button
                    label="Decline"
                    variant="secondary"
                    size="sm"
                    onPress={() => handleFollowRequest(req, false)}
                    disabled={busyReqId === req.id}
                  />
                </View>
              ))}
            </View>
          ) : null
        }
        renderSectionHeader={({ section }) => (
          <Text variant="overline" style={styles.sectionTitle}>
            {section.title}
          </Text>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="notifications-off-outline"
            title={tab === 'mentions' ? 'No mentions yet' : tab === 'drama' ? 'No episode news yet' : 'All quiet'}
            body={
              tab === 'drama'
                ? 'Follow airing dramas with notifications on and episode nights will show up here.'
                : tab === 'mentions'
                  ? 'When someone @mentions or replies to you, it lands here.'
                  : 'New reactions, replies and episode nights will appear here.'
            }
            actionLabel={tab === 'drama' ? 'Find airing dramas' : undefined}
            onAction={() => router.push('/schedule')}
          />
        }
        renderItem={({ item: n }) => {
          const d = describe(n);
          const actor = n.actorIds?.[0] ? getUser(n.actorIds[0]) : undefined;
          const drama = getDrama(n.dramaId);
          return (
            <View style={[styles.row, !n.read ? styles.unread : null]}>
              <Pressable
                onPress={() => {
                  dispatch({ type: 'readNotifications', id: n.id });
                  d.go();
                }}
                onLongPress={() => {
                  haptic.select();
                  dispatch({ type: 'readNotifications', id: n.id });
                  setOpenId(n.id);
                }}
                delayLongPress={320}
                style={({ pressed }) => [styles.rowMain, pressed ? { opacity: 0.75 } : null]}
                accessibilityRole="button"
                accessibilityLabel={`${n.read ? '' : 'Unread. '}${d.text}${d.sub ? `. ${d.sub}` : ''}. ${timeAgo(n.createdAt)}`}
              >
                {actor ? (
                  <Avatar uri={actor.avatarUrl} name={actor.displayName} size="md" />
                ) : drama ? (
                  <Poster drama={drama} width={40} rounded={6} />
                ) : (
                  <View style={styles.sysIcon}>
                    <Ionicons name={d.icon} size={20} color={colors.textPrimary} />
                  </View>
                )}
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {!n.read ? <View style={styles.unreadDot} accessibilityElementsHidden /> : null}
                    <Text
                      variant="bodySmall"
                      numberOfLines={3}
                      style={[
                        { flex: 1 },
                        !n.read ? { color: colors.textPrimary, fontWeight: '600' } : undefined,
                      ]}
                    >
                      {d.text}
                    </Text>
                  </View>
                  {d.sub ? (
                    <Text variant="caption" tone="secondary" numberOfLines={2}>
                      {d.sub}
                    </Text>
                  ) : null}
                  <Text variant="caption" tone="tertiary" style={{ marginTop: 2 }}>
                    {timeAgo(n.createdAt)} · {GROUP_LABEL[n.group]}
                  </Text>
                </View>
              </Pressable>
              <View style={styles.rowActions}>
                {n.kind === 'follow' && actor && (n.actorIds?.length ?? 0) === 1 ? (
                  <FollowButton kind="users" id={actor.id} name={actor.displayName} size="sm" />
                ) : null}
                <Pressable
                  onPress={() => {
                    haptic.select();
                    dispatch({ type: 'readNotifications', id: n.id });
                    setOpenId(n.id);
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel={`Read full notification or delete: ${d.text}`}
                  style={({ pressed }) => [styles.rowMoreBtn, pressed ? { backgroundColor: colors.surface3 } : null]}
                >
                  <Ionicons name="ellipsis-horizontal" size={16} color={!n.read ? colors.accentText : colors.textTertiary} />
                </Pressable>
              </View>
            </View>
          );
        }}
      />

      <Sheet
        visible={Boolean(opened)}
        onClose={() => setOpenId(null)}
        title="Notification"
        subtitle={opened ? `${timeAgo(opened.createdAt)} · ${GROUP_LABEL[opened.group]}` : undefined}
      >
        <ScrollView style={styles.detailScroll} contentContainerStyle={styles.detailContent}>
          {openedInfo?.text ? (
            <Text variant="title" selectable style={{ marginBottom: space.x2 }}>
              {openedInfo.text}
            </Text>
          ) : null}
          {openedFullBody ? (
            <Text variant="body" tone="secondary" selectable style={{ lineHeight: 24 }}>
              {openedFullBody}
            </Text>
          ) : null}
        </ScrollView>
        <SheetRow
          icon="open-outline"
          label="Open"
          onPress={() => {
            const go = openedInfo?.go;
            setOpenId(null);
            go?.();
          }}
        />
        <SheetRow
          icon="trash-outline"
          label="Delete notification"
          tone="danger"
          onPress={() => {
            if (opened) dispatch({ type: 'deleteNotifications', ids: [opened.id] });
            setOpenId(null);
            haptic.light();
            toast.show({ message: 'Notification deleted' });
          }}
        />
      </Sheet>

      <Sheet visible={menuOpen} onClose={() => setMenuOpen(false)} title="Notifications">
        <SheetRow
          icon="checkmark-done-outline"
          label="Mark all as read"
          disabled={!counts.all}
          onPress={() => {
            dispatch({ type: 'readNotifications', group: 'all' });
            setMenuOpen(false);
          }}
        />
        {tab !== 'all' ? (
          <SheetRow
            icon="trash-outline"
            label={`Delete all ${GROUP_LABEL[tab]}`}
            tone="danger"
            onPress={() => {
              dispatch({ type: 'deleteNotifications', group: tab });
              setMenuOpen(false);
              haptic.light();
              toast.show({ message: `${GROUP_LABEL[tab]} notifications deleted` });
            }}
          />
        ) : null}
        <SheetRow
          icon="trash-bin-outline"
          label="Delete all notifications"
          tone="danger"
          onPress={() => {
            setMenuOpen(false);
            setConfirmClear(true);
          }}
        />
      </Sheet>

      <Dialog
        visible={confirmClear}
        title="Delete all notifications?"
        body="This permanently clears your activity. New notifications will still arrive."
        confirmLabel="Delete all"
        confirmVariant="danger"
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          dispatch({ type: 'deleteNotifications', group: 'all' });
          setConfirmClear(false);
          haptic.success();
          toast.show({ message: 'All notifications deleted' });
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  unreadBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.margin,
    paddingVertical: space.x2 + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.065)',
    backgroundColor: colors.canvas,
  },
  markReadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
    paddingHorizontal: 2,
  },
  sectionTitle: { paddingHorizontal: space.margin, paddingTop: space.x5, paddingBottom: space.x2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.margin,
    paddingVertical: space.x3 + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(255,255,255,0.06)',
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
  },
  unread: {
    backgroundColor: 'rgba(255,255,255,0.032)',
  },
  unreadDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.accent,
    flexShrink: 0,
  },
  sysIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x1,
  },
  rowMoreBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
  },
  detailScroll: { maxHeight: 320 },
  detailContent: { paddingHorizontal: space.margin, paddingBottom: space.x4 },
  guestWrap: { flex: 1, justifyContent: 'center' },
  ambientGlow: { position: 'absolute', left: 0, right: 0, top: 0, height: 320 },
  guestInner: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.margin, paddingBottom: space.x12, maxWidth: 440, alignSelf: 'center', width: '100%' },
  previewCard: {
    width: '100%',
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: space.x4,
  },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3, paddingVertical: space.x2 + 2 },
  previewDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.055)' },
  previewIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
});
