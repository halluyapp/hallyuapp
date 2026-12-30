import type { FlatList as RNFlatListValue } from 'react-native';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FlatListRef<T> = RNFlatListValue<T>;
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { FeedViewportProvider, useViewabilityTracker } from '../../components/media/FeedViewport';
import { FirstPostBanner } from '../../components/feed/FirstPostBanner';
import { PostCard } from '../../components/feed/PostCard';
import { ShortsRail } from '../../components/feed/ShortCard';
import { useTabBarMotion } from '../../components/navigation/TabBarMotion';
import { UserCard } from '../../components/people/UserRow';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { useRefresh } from '../../components/ui/Refresh';
import { Screen, useColumn, useListPadding } from '../../components/ui/Screen';
import { SectionHeader } from '../../components/ui/Section';
import { Segmented } from '../../components/ui/Segmented';
import { Sheet } from '../../components/ui/Sheet';
import { PostSkeleton } from '../../components/ui/Skeleton';
import { EmptyState, InlineNotice } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { Reveal } from '../../components/ui/Reveal';
import { LiveIndicator, TopBar, Wordmark } from '../../components/ui/TopBar';
import { useToast } from '../../components/ui/Toast';
import { WebAppInstallBanner } from '../../components/web/WebAppInstallBanner';
import { SeasonalHero } from '../../components/seasonal/SeasonalHero';
import { Snowfall } from '../../components/seasonal/Snowfall';
import { colors, fonts, radius, sizes, space } from '../../constants/theme';
import { reportError } from '../../lib/analytics';
import { feedPageSize, listWindow } from '../../lib/deviceTier';
import { supabase } from '../../lib/api/client';
import { fetchConversations, fetchHallyuEvents, type HallyuLiveEvent, subscribeDirectMessages } from '../../lib/api/features';
import { fetchHomeDiscovery } from '../../lib/api/homeDiscovery';
import { isUuid } from '../../lib/api/social';
import { useAuth } from '../../lib/auth';
import { catalog } from '../../lib/catalog';
import { FANDOMS, fandomById, isFandomId } from '../../lib/fandoms';
import { firstPostBannerDismissKey, shouldShowFirstPostBanner } from '../../lib/firstPostBanner';
import { haptic, useApp, useBackendHealth, useLayout, useLoad, useReduceMotion } from '../../lib/hooks';
import { feedSnapshotEqual, type FeedSnapshotItem } from '../../lib/feedSnapshot';
import { useI18n } from '../../lib/i18n';
import { useInteractionGate } from '../../lib/interactive';
import { Post } from '../../lib/model';
import {
  HOME_FEED_CATEGORIES,
  type HomeFeedFilterKey,
  airingEpisodes,
  anchorDrama,
  following,
  forYou,
  homeFeedFilterLabel,
  isSnoozeActive,
  matchesHomeFeedFilter,
  recommendedPeople,
  shorts,
  trendingDiscussions,
} from '../../lib/selectors';
import { type FeedSnooze, getState } from '../../lib/store';
import { onTabReTap } from '../../lib/tabEvents';
import { adoptLocal, loadMoreSocialFeed, refreshSocialFeed } from '../../lib/sync';

type Row =
  | { key: string; kind: 'post'; post: Post; reason?: string }
  | { key: string; kind: 'shorts' }
  | { key: string; kind: 'people' }
  | { key: string; kind: 'discussions' }
  | { key: string; kind: 'guest' }
  | { key: string; kind: 'firstPost' };

type FeedItem = FeedSnapshotItem<Post>;

function formatSnoozeRemaining(until: string | null): string {
  if (!until) return 'Muted';
  const diffMs = Date.parse(until) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Expired';
  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours <= 24) return `${hours}h left`;
  const days = Math.ceil(diffMs / 86_400_000);
  return `${days}d left`;
}

/**
 * Home — Pure Social-First Timeline.
 * Member posts, thoughts, reviews, clips, polls, and live episode conversations lead immediately at
 * position #1 above the fold. Catalog discovery lives cleanly on Explore (`/explore`).
 */
export default function HomeScreen() {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return (
    <FeedViewportProvider paused={!focused}>
      <Home />
    </FeedViewportProvider>
  );
}

function Home() {
  const router = useRouter();
  const tabBar = useTabBarMotion();
  const auth = useAuth();
  const toast = useToast();
  const { t } = useI18n();
  const [unreadDmCount, setUnreadDmCount] = useState(0);
  const [featuredEvent, setFeaturedEvent] = useState<HallyuLiveEvent | null>(null);
  const { state, dispatch, getDrama, me } = useApp();
  const [firstPostDismissed, setFirstPostDismissed] = useState(true);
  const [tab, setTab] = useState<'forYou' | 'following'>('forYou');
  const [feedFilter, setFeedFilter] = useState<HomeFeedFilterKey>('all');
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [snoozePickerTarget, setSnoozePickerTarget] = useState<string | null>(null);
  const listRef = useRef<FlatListRef<Row>>(null);
  const viewport = useViewabilityTracker<Row>((r) =>
    r.kind === 'post' && r.post.video ? r.post.id : null,
  );
  // Server cursor for the timeline. When the backend is reachable, "load more" asks for the next
  // page instead of re-slicing what is already on the device.
  const cursorRef = useRef<string | null>(null);
  const [serverHasMore, setServerHasMore] = useState(false);
  const refreshFeed = useCallback(async () => {
    const page = await refreshSocialFeed(
      {
        getState,
        apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
        addPosts: (posts) => {
          for (const post of posts) adoptLocal({ type: 'addPost', post });
        },
      },
      tab === 'following' ? 'following' : 'latest',
    );
    cursorRef.current = page.nextCursor;
    setServerHasMore(page.hasMore);
  }, [tab]);
  const { control: refreshControl, error: refreshError, onRefresh: pull } = useRefresh('home', refreshFeed);
  const reduceMotion = useReduceMotion(state.prefs.reduceMotion);
  const { wc } = useLayout();
  const padding = useListPadding();
  const column = useColumn(FEED_MAX);
  const guest = auth.status !== 'signedIn';

  const [serverPostCount, setServerPostCount] = useState<number | null>(null);
  const [postCountChecked, setPostCountChecked] = useState(false);

  useEffect(() => {
    if (guest || !me.id) {
      setFirstPostDismissed(true);
      setServerPostCount(null);
      setPostCountChecked(false);
      return;
    }
    let alive = true;
    void AsyncStorage.getItem(firstPostBannerDismissKey(me.id))
      .then((val) => {
        if (alive) setFirstPostDismissed(val === '1');
      })
      .catch(() => {
        if (alive) setFirstPostDismissed(false);
      });
    if (!supabase || !isUuid(me.id)) {
      setServerPostCount(0);
      setPostCountChecked(true);
    } else {
      void Promise.resolve(
        supabase
          .from('posts')
          .select('id', { count: 'exact', head: true })
          .eq('author_id', me.id)
          .eq('state', 'active'),
      )
        .then(({ count, error }) => {
          if (!alive) return;
          if (!error && typeof count === 'number') {
            setServerPostCount(count);
          } else {
            // If we cannot confirm their server post count, avoid showing a stale prompt.
            setServerPostCount(null);
          }
          setPostCountChecked(true);
        })
        .catch(() => {
          if (!alive) return;
          setServerPostCount(null);
          setPostCountChecked(true);
        });
    }
    return () => {
      alive = false;
    };
  }, [guest, me.id]);

  const dismissFirstPostBanner = useCallback(() => {
    setFirstPostDismissed(true);
    if (me.id) {
      void AsyncStorage.setItem(firstPostBannerDismissKey(me.id), '1').catch(() => {});
    }
  }, [me.id]);

  const hasLocalPost = useMemo(
    () => !!me.id && state.posts.some((p) => p.authorId === me.id),
    [me.id, state.posts],
  );
  const showFirstPostBanner = useMemo(
    () =>
      serverPostCount !== null &&
      shouldShowFirstPostBanner({
        signedIn: !guest,
        hydrated: state.hydrated && postCountChecked,
        userId: me.id,
        postCount: serverPostCount,
        hasLocalPost,
        dismissed: firstPostDismissed,
      }),
    [guest, state.hydrated, postCountChecked, me.id, serverPostCount, hasLocalPost, firstPostDismissed],
  );

  // Interaction gate defers background catalog/event enrichment so cold boot stays instant.
  const { ready: deferred, capture } = useInteractionGate();
  const anchor = useMemo(() => anchorDrama(state), [state]);
  const catalogReady = useMemo(() => !!anchor && !guest && catalog.available && deferred, [anchor, guest, deferred]);

  const eventScope = isFandomId(feedFilter) ? feedFilter : 'all';
  useLoad(
    async () => {
      const list = await fetchHallyuEvents(eventScope);
      if (list.length > 0) setFeaturedEvent(list[0]!);
      return list;
    },
    [eventScope],
    deferred || catalogReady || guest,
  );

  const backend = useBackendHealth();
  useEffect(() => {
    if (guest || backend.status !== 'connected') return;
    const controller = new AbortController();
    void fetchHomeDiscovery(controller.signal).catch(() => {});
    // Pull the first server page once so the timeline has a real cursor to continue from.
    void refreshFeed().catch((err) => reportError('home.refreshFeed', err));
    return () => controller.abort();
  }, [guest, backend.status, refreshFeed]);

  const tonightCount = useMemo(
    () =>
      airingEpisodes(state, -30, 36).filter(
        ({ drama }) => state.follows.dramas.includes(drama.id) || drama.status === 'airing',
      ).length,
    [state],
  );

  const activeSnoozes = useMemo(
    () => (state.prefs.feedSnoozes ?? []).filter((s) => isSnoozeActive(s)),
    [state.prefs.feedSnoozes],
  );

  const liveFeed = useMemo(() => {
    const base = tab === 'forYou' ? forYou(state) : following(state);
    if (feedFilter === 'all') return base;
    return base.filter((r) => matchesHomeFeedFilter(r.post, feedFilter, getDrama));
  }, [state, tab, feedFilter, getDrama]);

  const [feed, setFeed] = useState(liveFeed);
  const atTop = useRef(true);
  const shownHead = useRef<string | undefined>(liveFeed[0]?.post.id);
  const newCount = useMemo(() => {
    const shown = new Set(feed.map((r) => r.post.id));
    return liveFeed.filter((r) => !shown.has(r.post.id)).length;
  }, [liveFeed, feed]);

  const adoptFeed = useCallback((next: FeedItem[]) => setFeed((prev) => (feedSnapshotEqual(prev, next) ? prev : next)), []);

  useEffect(() => {
    if (newCount === 0 || atTop.current) {
      adoptFeed(liveFeed);
      shownHead.current = liveFeed[0]?.post.id;
    }
  }, [liveFeed, newCount, adoptFeed]);

  useEffect(() => {
    atTop.current = true;
    adoptFeed(liveFeed);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, feedFilter]);

  const applySnooze = useCallback(
    (item: { id: string; kind: 'world' | 'category'; label: string }, hours: 24 | 168 | null) => {
      haptic.select();
      const until = hours ? new Date(Date.now() + hours * 3_600_000).toISOString() : null;
      const next: FeedSnooze[] = [
        ...(state.prefs.feedSnoozes ?? []).filter((s) => s.id !== item.id && isSnoozeActive(s)),
        { id: item.id, kind: item.kind, label: item.label, until },
      ];
      dispatch({ type: 'prefs', patch: { feedSnoozes: next } });
      if (feedFilter === item.id) setFeedFilter('all');
      setSnoozePickerTarget(null);
      const durationText = hours === 24 ? 'for 24 hours' : hours === 168 ? 'for 7 days' : 'until unmuted';
      toast.show({ message: `Snoozed ${item.label} ${durationText}`, icon: 'notifications-off-outline' });
    },
    [state.prefs.feedSnoozes, dispatch, feedFilter, toast],
  );

  const removeSnooze = useCallback(
    (id: string) => {
      haptic.select();
      const next = (state.prefs.feedSnoozes ?? []).filter((s) => s.id !== id && isSnoozeActive(s));
      dispatch({ type: 'prefs', patch: { feedSnoozes: next } });
      toast.show({ message: 'Removed snooze from feed', icon: 'checkmark-circle-outline' });
    },
    [state.prefs.feedSnoozes, dispatch, toast],
  );

  const clearAllSnoozes = useCallback(() => {
    haptic.select();
    dispatch({ type: 'prefs', patch: { feedSnoozes: [] } });
    toast.show({ message: 'Cleared all feed snoozes' });
  }, [dispatch, toast]);

  const showNew = () => {
    adoptFeed(liveFeed);
    setPage(1);
    listRef.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
    haptic.select();
  };

  useEffect(() => {
    return onTabReTap('index', () => {
      adoptFeed(liveFeed);
      setPage(1);
      listRef.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
    });
  }, [adoptFeed, liveFeed, reduceMotion]);

  useEffect(() => {
    if (guest) {
      setUnreadDmCount(0);
      return;
    }
    let alive = true;
    const syncUnread = () => {
      fetchConversations()
        .then((list) => {
          if (alive) {
            setUnreadDmCount(list.reduce((sum, c) => sum + c.unreadCount, 0));
          }
        })
        .catch((err) => {
          reportError('home.unreadDm', err);
        });
    };
    syncUnread();
    const unsub = subscribeDirectMessages(state.profile.id, () => syncUnread());
    return () => {
      alive = false;
      unsub();
    };
  }, [guest, state.profile.id]);

  // Page size follows the device: a weak phone mounts fewer rows and fetches fewer posts.
  const PAGE = useMemo(() => feedPageSize(), []);
  const windowing = useMemo(() => listWindow(), []);
  const [page, setPage] = useState(1);
  const [paging, setPaging] = useState(false);
  const localHasMore = feed.length > page * PAGE;
  const hasMore = localHasMore || serverHasMore;
  const loadMore = useCallback(async () => {
    if (paging || !hasMore) return;
    setPaging(true);
    try {
      const cursor = cursorRef.current;
      if (cursor && !localHasMore) {
        const next = await loadMoreSocialFeed(
          {
            getState,
            apply: (patch) => adoptLocal({ type: 'hydrate', state: patch }),
            addPosts: (posts) => {
              for (const post of posts) adoptLocal({ type: 'addPost', post });
            },
          },
          tab === 'following' ? 'following' : 'latest',
          cursor,
        );
        cursorRef.current = next.nextCursor;
        setServerHasMore(next.hasMore);
      }
      setPage((p) => p + 1);
    } catch (err) {
      reportError('home.loadMore', err);
      setServerHasMore(false);
    } finally {
      setPaging(false);
    }
  }, [hasMore, paging, localHasMore, tab]);

  const pillY = useRef(new Animated.Value(-60)).current;
  useEffect(() => {
    Animated.spring(pillY, {
      toValue: newCount > 0 && !atTop.current ? 0 : -60,
      useNativeDriver: true,
      damping: 18,
      stiffness: 220,
    }).start();
  }, [newCount, pillY]);

  const shortList = useMemo(() => shorts(state), [state]);
  const people = useMemo(() => recommendedPeople(state, 8), [state]);
  const discussions = useMemo(() => trendingDiscussions(state, 4), [state]);

  // Strictly Social-First Timeline: posts always lead right at index 0.
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    if (guest) out.push({ key: 'guest', kind: 'guest' });
    else if (showFirstPostBanner) out.push({ key: 'firstPost', kind: 'firstPost' });
    const modules = tab === 'forYou' && feedFilter === 'all';
    feed.slice(0, page * PAGE).forEach((r, i) => {
      out.push({ key: r.post.id, kind: 'post', post: r.post, reason: r.reason });
      if (modules) {
        if (i === 3 && shortList.length) out.push({ key: 'shorts', kind: 'shorts' });
        if (i === 7 && people.length) out.push({ key: 'people', kind: 'people' });
        if (i === 11 && discussions.length) out.push({ key: 'discussions', kind: 'discussions' });
      }
    });
    if (modules && feed.length > 0 && feed.length <= 3 && people.length) {
      out.push({ key: 'people', kind: 'people' });
    }
    return out;
  }, [feed, page, guest, showFirstPostBanner, tab, feedFilter, shortList.length, people.length, discussions.length]);

  const onRefresh = useCallback(async () => {
    if (!(await pull())) return;
    const list = await fetchHallyuEvents(eventScope).catch((err) => {
      reportError('home.events', err);
      return [] as HallyuLiveEvent[];
    });
    if (list.length > 0) setFeaturedEvent(list[0]!);
    const fresh = getState();
    const freshList = tab === 'forYou' ? forYou(fresh) : following(fresh);
    adoptFeed(
      feedFilter === 'all'
        ? freshList
        : freshList.filter((r) => matchesHomeFeedFilter(r.post, feedFilter, (id) => getDrama(id))),
    );
    setPage(1);
  }, [pull, tab, adoptFeed, eventScope, feedFilter, getDrama]);

  const onScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      tabBar.onScroll(e);
      const top = e.nativeEvent.contentOffset.y < 80;
      if (top !== atTop.current) {
        atTop.current = top;
        if (top && newCount) showNew();
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tabBar.onScroll, newCount],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: Row; index: number }) => {
      switch (item.kind) {
        case 'post':
          return (
            <Reveal id={item.key} index={index}>
              <PostCard post={item.post} reason={item.reason} />
            </Reveal>
          );
        case 'guest':
          return (
            <View style={styles.guest}>
              <Text variant="titleSmall">Watch & react with the community</Text>
              <Text variant="bodySmall" tone="secondary" style={{ marginTop: 2 }}>
                Sign in to post reviews, join live watch parties, DM friends, and hide spoilers automatically.
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x3, flexWrap: 'wrap' }}>
                <Button
                  label="Join Hallyu"
                  size="sm"
                  onPress={() => router.push('/(auth)/welcome')}
                />
                <Button
                  label="Watch tour"
                  size="sm"
                  variant="secondary"
                  icon="play-circle-outline"
                  onPress={() => router.push('/tour')}
                />
              </View>
            </View>
          );
        case 'firstPost':
          return (
            <FirstPostBanner
              onCreatePost={() => router.push('/create/post')}
              onCreateShort={() => router.push('/create/short')}
              onDismiss={dismissFirstPostBanner}
            />
          );
        case 'shorts':
          return (
            <View style={styles.socialInsertCard}>
              <SectionHeader
                weight="quiet"
                title="Community Shorts"
                eyebrow="60-second reactions & edits"
                onAction={() => router.push('/shorts')}
                actionLabel="Watch all"
              />
              <ShortsRail posts={shortList} />
            </View>
          );
        case 'people':
          return (
            <View style={styles.socialInsertCard}>
              <SectionHeader
                weight="quiet"
                eyebrow="Social"
                title="Voices in your worlds"
                onAction={() => router.push('/people')}
                actionLabel="See all"
              />
              <FlatList
                horizontal
                data={people}
                keyExtractor={(p) => p.user.id}
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: space.margin, gap: space.gutter }}
                renderItem={({ item: p }) => <UserCard user={p.user} reason={p.reason} />}
              />
            </View>
          );
        case 'discussions':
          return (
            <View style={styles.socialInsertCard}>
              <SectionHeader
                weight="quiet"
                title="Active threads right now"
                eyebrow="Live talk"
                onAction={() => router.push('/trending')}
              />
              {discussions.map((p) => (
                <PostCard key={p.id} post={p} />
              ))}
            </View>
          );
      }
    },
    [router, shortList, people, discussions, dismissFirstPostBanner],
  );

  const header = (
    <View style={{ paddingBottom: space.x1 }}>
      {refreshError ? (
        <View style={{ marginHorizontal: space.margin, marginBottom: space.x2 }}>
          <InlineNotice tone="warning" icon="cloud-offline-outline" text={`Could not refresh the feed. Cached posts are still shown. ${refreshError}`} />
        </View>
      ) : null}
      {!guest ? <WebAppInstallBanner /> : null}
      {!guest ? <SeasonalHero /> : null}
      {!guest && featuredEvent ? (
        <Pressable
          onPress={() => router.push('/events')}
          style={({ pressed }) => [styles.liveStrip, pressed && { opacity: 0.85 }]}
          accessibilityRole="button"
          accessibilityLabel="Open Live Events and Watch Parties"
        >
          <View style={styles.liveDotWrap}>
            <Ionicons name="flame-outline" size={16} color={colors.accent} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label" style={{ color: colors.textPrimary }} numberOfLines={1}>
              {featuredEvent.title}
            </Text>
            <Text variant="caption" tone="secondary" numberOfLines={1} style={{ fontSize: 12 }}>
              {`${featuredEvent.rsvpCount} fans in room · Tap to RSVP or vote`}
            </Text>
          </View>
          <View style={styles.liveJoinPill}>
            <Text variant="caption" style={{ color: colors.accent, fontFamily: fonts.bold, fontSize: 12 }}>
              Join
            </Text>
            <Ionicons name="chevron-forward" size={14} color={colors.accent} />
          </View>
        </Pressable>
      ) : null}
    </View>
  );

  const activeWorldTint = isFandomId(feedFilter) ? fandomById(feedFilter).tint : null;
  const activeFilterLabel = homeFeedFilterLabel(feedFilter);

  const empty =
    feedFilter !== 'all' && state.hydrated ? (
      <EmptyState
        icon="filter-outline"
        title={`No posts in ${activeFilterLabel} yet`}
        body="No timeline posts match that feed view right now, or some worlds are snoozed."
        actionLabel="Show All"
        onAction={() => setFeedFilter('all')}
        secondaryLabel={activeSnoozes.length ? 'Manage snoozes' : undefined}
        onSecondary={activeSnoozes.length ? () => setFilterSheetOpen(true) : undefined}
      />
    ) : tab === 'following' ? (
      guest ? (
        <EmptyState
          icon="people-outline"
          title="Following is yours to build"
          body="Sign in and follow members, creators, and shows. Their posts land here immediately, newest first."
          actionLabel="Join Hallyu"
          onAction={() => router.push('/(auth)/welcome')}
        />
      ) : (
        <EmptyState
          icon="people-outline"
          title="Follow members & creators"
          body="Follow voices you enjoy and their reviews, clips, and episode reactions appear right here in real time."
          actionLabel="Find people"
          onAction={() => router.push('/people')}
          secondaryLabel="Explore shows"
          onSecondary={() => router.push('/(tabs)/explore')}
        />
      )
    ) : state.hydrated ? (
      <EmptyState
        icon={activeSnoozes.length ? 'notifications-off-outline' : 'chatbubbles-outline'}
        title={activeSnoozes.length ? 'Your feed filters hid these posts' : 'Start the conversation'}
        body={
          activeSnoozes.length
            ? 'Adjust your snoozed worlds or categories to bring posts back into your timeline.'
            : 'Share your latest watch thought, review, or clip — or browse live shows on Explore.'
        }
        actionLabel={activeSnoozes.length ? 'Manage snoozes' : 'Explore shows'}
        onAction={() => (activeSnoozes.length ? setFilterSheetOpen(true) : router.push('/(tabs)/explore'))}
      />
    ) : (
      <View accessibilityLabel="Loading your feed">
        <PostSkeleton />
        <PostSkeleton />
      </View>
    );

  return (
    <Screen
      onStartShouldSetResponderCapture={capture}
      header={
        <TopBar
          mode="root"
          center={<Wordmark />}
          right={
            <>
              <LiveIndicator count={tonightCount} onPress={() => router.push('/events')} />
              <IconButton
                icon="search-outline"
                label="Search"
                size={23}
                onPress={() => router.push('/search')}
                style={wc === 'compact' ? styles.compactBarBtn : undefined}
              />
              {!guest ? (
                <View style={{ position: 'relative' }}>
                  <IconButton
                    icon="paper-plane-outline"
                    size={23}
                    label="Direct messages"
                    onPress={() => router.push('/messages')}
                    style={wc === 'compact' ? styles.compactBarBtn : undefined}
                  />
                  {unreadDmCount > 0 ? (
                    <View
                      pointerEvents="none"
                      style={{
                        position: 'absolute',
                        top: 6,
                        right: 6,
                        minWidth: 16,
                        height: 16,
                        paddingHorizontal: 4,
                        borderRadius: 8,
                        backgroundColor: colors.accent,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      <Text style={{ fontSize: 9.5, lineHeight: 11, color: colors.onAccent, fontWeight: '700' }}>
                        {unreadDmCount > 9 ? '9+' : String(unreadDmCount)}
                      </Text>
                    </View>
                  ) : null}
                </View>
              ) : null}
              {guest ? (
                <Pressable
                  onPress={() => router.push('/(auth)/welcome')}
                  accessibilityRole="button"
                  accessibilityLabel="Sign in"
                  style={({ pressed }) => [styles.signInPill, pressed ? { opacity: 0.8 } : null]}
                >
                  <Text variant="label" style={{ color: '#000' }}>
                    Sign in
                  </Text>
                </Pressable>
              ) : null}
            </>
          }
        />
      }
    >
      {activeWorldTint ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            {
              backgroundColor: activeWorldTint,
              opacity: 0.045,
              zIndex: 0,
            },
          ]}
        />
      ) : null}
      <View style={styles.navFeedBar}>
        <View style={{ flex: 1 }}>
          <Segmented
            items={[
              { key: 'forYou', label: t('home.forYou') },
              {
                key: 'following',
                label: t('home.following'),
                dot:
                  tab !== 'following' &&
                  following(state).some((r) => new Date(r.post.createdAt) > new Date(state.lastSeenActivity)) &&
                  !guest,
              },
            ]}
            value={tab}
            onChange={(nextTab) => {
              setTab(nextTab);
              listRef.current?.scrollToOffset({ offset: 0, animated: false });
            }}
          />
        </View>
        <Pressable
          onPress={() => {
            haptic.select();
            setSnoozePickerTarget(null);
            setFilterSheetOpen(true);
          }}
          accessibilityRole="button"
          accessibilityLabel={`Feed filter: ${activeFilterLabel}${activeSnoozes.length ? `, ${activeSnoozes.length} snoozed` : ''}`}
          style={({ pressed }) => [
            styles.dropdownTrigger,
            feedFilter !== 'all' ? styles.dropdownTriggerActive : null,
            pressed ? { opacity: 0.8 } : null,
          ]}
        >
          <Text
            variant="label"
            numberOfLines={1}
            style={{ color: feedFilter !== 'all' ? colors.accentText : colors.textPrimary, maxWidth: 118 }}
          >
            {activeFilterLabel}
          </Text>
          {activeSnoozes.length > 0 ? (
            <View style={styles.snoozeCountDot}>
              <Ionicons name="notifications-off" size={10} color={colors.textSecondary} />
              <Text variant="caption" style={{ fontSize: 10, lineHeight: 12, color: colors.textSecondary }} numeric>
                {activeSnoozes.length}
              </Text>
            </View>
          ) : null}
          <Ionicons
            name="chevron-down"
            size={14}
            color={feedFilter !== 'all' ? colors.accentText : colors.textSecondary}
          />
        </Pressable>
      </View>
      <FlatList
        ref={listRef}
        onScroll={onScroll}
        scrollEventThrottle={16}
        data={rows}
        keyExtractor={(r) => r.key}
        renderItem={renderItem}
        onViewableItemsChanged={viewport.onViewableItemsChanged}
        viewabilityConfig={viewport.viewabilityConfig}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={[padding, { paddingTop: space.x2 }, column]}
        refreshControl={React.cloneElement(refreshControl, { onRefresh })}
        onEndReached={loadMore}
        onEndReachedThreshold={0.6}
        initialNumToRender={windowing.initialNumToRender}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={40}
        windowSize={windowing.windowSize}
        removeClippedSubviews
        ListFooterComponent={(
          hasMore || paging ? (
            <View style={styles.footer} accessibilityLabel="Loading more posts">
              <ActivityIndicator color={colors.textTertiary} />
            </View>
          ) : rows.length ? (
            <View style={styles.footer}>
              <Ionicons name="checkmark-done-outline" size={18} color={colors.textTertiary} />
              <Text variant="caption" tone="tertiary">
                You’re caught up on the social timeline.
              </Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: space.x2 }}>
                <Button
                  label="Awards 2026"
                  variant="secondary"
                  size="sm"
                  icon="trophy-outline"
                  onPress={() => router.push('/awards')}
                />
                <Button
                  label="Live Watch Parties"
                  variant="secondary"
                  size="sm"
                  onPress={() => router.push('/events')}
                />
                <Button
                  label="Browse Shows"
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push('/(tabs)/explore')}
                />
              </View>
            </View>
          ) : null
        ) ?? undefined}
      />
      {newCount > 0 ? (
        <Animated.View
          pointerEvents="auto"
          style={[styles.pillHost, { transform: [{ translateY: pillY }] }]}
        >
          <Pressable
            onPress={showNew}
            style={styles.pill}
            accessibilityRole="button"
            accessibilityLabel={`${newCount} new posts, scroll to top`}
          >
            <Ionicons name="arrow-up" size={14} color={colors.onAccent} />
            <Text variant="label" tone="onAccent">
              {newCount === 1 ? '1 new post' : `${newCount} new posts`}
            </Text>
          </Pressable>
        </Animated.View>
      ) : null}
      <Sheet
        visible={filterSheetOpen}
        onClose={() => {
          setFilterSheetOpen(false);
          setSnoozePickerTarget(null);
        }}
        title="Feed view & snooze"
        subtitle="Switch worlds or categories, or snooze what you want a break from"
      >
        <View style={{ gap: space.x4, paddingBottom: space.x4 }}>
          {activeSnoozes.length > 0 ? (
            <View style={styles.filterSection}>
              <View style={styles.filterSectionHead}>
                <Text variant="overline" tone="accent">
                  SNOOZED FROM YOUR FEED
                </Text>
                <Pressable onPress={clearAllSnoozes} hitSlop={8} accessibilityRole="button">
                  <Text variant="caption" tone="accent">
                    Clear all
                  </Text>
                </Pressable>
              </View>
              {activeSnoozes.map((s) => (
                <View key={s.id} style={styles.filterRowWrap}>
                  <View style={styles.filterRowMain}>
                    <Ionicons name="notifications-off-outline" size={18} color={colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label">{s.label}</Text>
                      <Text variant="caption" tone="tertiary">
                        {formatSnoozeRemaining(s.until)}
                      </Text>
                    </View>
                  </View>
                  <Pressable
                    onPress={() => removeSnooze(s.id)}
                    style={styles.unsnoozeBtn}
                    accessibilityRole="button"
                    accessibilityLabel={`Unsnooze ${s.label}`}
                  >
                    <Text variant="caption" style={{ color: colors.accentText, fontFamily: fonts.semibold }}>
                      Unsnooze
                    </Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <View style={styles.filterSection}>
            <Text variant="overline" tone="tertiary">
              FEED VIEW
            </Text>
            <Pressable
              onPress={() => {
                haptic.select();
                setFeedFilter('all');
                setFilterSheetOpen(false);
              }}
              style={[styles.filterSelectRow, feedFilter === 'all' ? styles.filterSelectRowActive : null]}
              accessibilityRole="button"
              accessibilityLabel="Show all worlds and formats"
            >
              <Ionicons name="planet-outline" size={20} color={feedFilter === 'all' ? colors.accent : colors.textPrimary} />
              <View style={{ flex: 1 }}>
                <Text variant="label">All</Text>
                <Text variant="caption" tone="secondary">
                  Every world & format together (excluding snoozed)
                </Text>
              </View>
              {feedFilter === 'all' ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
            </Pressable>
          </View>

          <View style={styles.filterSection}>
            <Text variant="overline" tone="tertiary">
              CATEGORIES
            </Text>
            {HOME_FEED_CATEGORIES.map((cat) => {
              const selected = feedFilter === cat.id;
              const snooze = activeSnoozes.find((s) => s.id === cat.id);
              const picking = snoozePickerTarget === cat.id;
              return (
                <View key={cat.id} style={styles.filterItemBlock}>
                  <View style={[styles.filterRowWrap, selected ? styles.filterSelectRowActive : null]}>
                    <Pressable
                      onPress={() => {
                        haptic.select();
                        setFeedFilter(cat.id);
                        setFilterSheetOpen(false);
                      }}
                      style={styles.filterRowMain}
                      accessibilityRole="button"
                      accessibilityLabel={`Filter feed to ${cat.label}`}
                    >
                      <Ionicons
                        name={cat.id === 'cat:bl' || cat.id === 'cat:gl' ? 'heart-outline' : cat.id === 'cat:cartoons' ? 'sparkles-outline' : cat.id === 'cat:documentaries' ? 'videocam-outline' : cat.id === 'cat:movies' ? 'film-outline' : 'tv-outline'}
                        size={18}
                        color={selected ? colors.accent : colors.textSecondary}
                      />
                      <View style={{ flex: 1 }}>
                        <Text variant="label">{cat.label}</Text>
                        <Text variant="caption" tone="tertiary" numberOfLines={1}>
                          {snooze ? `Snoozed (${formatSnoozeRemaining(snooze.until)})` : cat.subtitle}
                        </Text>
                      </View>
                      {selected ? <Ionicons name="checkmark-circle" size={18} color={colors.accent} /> : null}
                    </Pressable>
                    {snooze ? (
                      <Pressable
                        onPress={() => removeSnooze(cat.id)}
                        style={styles.unsnoozeBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Unsnooze ${cat.label}`}
                      >
                        <Text variant="caption" style={{ color: colors.accentText }}>
                          Unsnooze
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        onPress={() => setSnoozePickerTarget(picking ? null : cat.id)}
                        style={styles.snoozeBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Snooze ${cat.label}`}
                      >
                        <Ionicons name="notifications-off-outline" size={16} color={colors.textSecondary} />
                      </Pressable>
                    )}
                  </View>
                  {picking ? (
                    <View style={styles.snoozeDurations}>
                      <Pressable onPress={() => applySnooze({ id: cat.id, kind: 'category', label: cat.label }, 24)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption">Snooze 24h</Text>
                      </Pressable>
                      <Pressable onPress={() => applySnooze({ id: cat.id, kind: 'category', label: cat.label }, 168)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption">7 days</Text>
                      </Pressable>
                      <Pressable onPress={() => applySnooze({ id: cat.id, kind: 'category', label: cat.label }, null)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption" tone="accent">Mute</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>

          <View style={styles.filterSection}>
            <Text variant="overline" tone="tertiary">
              WORLDS ({FANDOMS.length})
            </Text>
            {FANDOMS.map((w) => {
              const selected = feedFilter === w.id;
              const snooze = activeSnoozes.find((s) => s.id === w.id);
              const picking = snoozePickerTarget === w.id;
              return (
                <View key={w.id} style={styles.filterItemBlock}>
                  <View style={[styles.filterRowWrap, selected ? styles.filterSelectRowActive : null]}>
                    <Pressable
                      onPress={() => {
                        haptic.select();
                        setFeedFilter(w.id);
                        setFilterSheetOpen(false);
                      }}
                      style={styles.filterRowMain}
                      accessibilityRole="button"
                      accessibilityLabel={`Filter feed to ${w.label}`}
                    >
                      <Text style={{ fontSize: 18 }}>{w.flag}</Text>
                      <View style={{ flex: 1 }}>
                        <Text variant="label">{w.label}</Text>
                        <Text variant="caption" tone="tertiary" numberOfLines={1}>
                          {snooze ? `Snoozed (${formatSnoozeRemaining(snooze.until)})` : w.home}
                        </Text>
                      </View>
                      {selected ? <Ionicons name="checkmark-circle" size={18} color={w.tint} /> : null}
                    </Pressable>
                    {snooze ? (
                      <Pressable
                        onPress={() => removeSnooze(w.id)}
                        style={styles.unsnoozeBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Unsnooze ${w.label}`}
                      >
                        <Text variant="caption" style={{ color: colors.accentText }}>
                          Unsnooze
                        </Text>
                      </Pressable>
                    ) : (
                      <Pressable
                        onPress={() => setSnoozePickerTarget(picking ? null : w.id)}
                        style={styles.snoozeBtn}
                        accessibilityRole="button"
                        accessibilityLabel={`Snooze ${w.label}`}
                      >
                        <Ionicons name="notifications-off-outline" size={16} color={colors.textSecondary} />
                      </Pressable>
                    )}
                  </View>
                  {picking ? (
                    <View style={styles.snoozeDurations}>
                      <Pressable onPress={() => applySnooze({ id: w.id, kind: 'world', label: w.label }, 24)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption">Snooze 24h</Text>
                      </Pressable>
                      <Pressable onPress={() => applySnooze({ id: w.id, kind: 'world', label: w.label }, 168)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption">7 days</Text>
                      </Pressable>
                      <Pressable onPress={() => applySnooze({ id: w.id, kind: 'world', label: w.label }, null)} style={styles.durationBtn} accessibilityRole="button">
                        <Text variant="caption" tone="accent">Mute</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        </View>
      </Sheet>
      <Snowfall />
    </Screen>
  );
}

const FEED_MAX = sizes.readingColumn + space.x8;

const styles = StyleSheet.create({
  navFeedBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: space.margin,
    gap: space.x2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  dropdownTriggerActive: {
    borderColor: 'rgba(225,29,72,0.45)',
    backgroundColor: 'rgba(225,29,72,0.12)',
  },
  snoozeCountDot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 4,
    height: 16,
    borderRadius: 4,
    backgroundColor: colors.surface3,
  },
  filterSection: {
    gap: space.x2,
  },
  filterSectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterItemBlock: {
    gap: 4,
  },
  filterSelectRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  filterSelectRowActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  filterRowWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  filterRowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: 4,
  },
  snoozeBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
  },
  unsnoozeBtn: {
    paddingHorizontal: 10,
    height: 30,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
  },
  snoozeDurations: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.x2,
    paddingHorizontal: space.x2,
  },
  durationBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  guest: {
    margin: space.margin,
    marginTop: space.x3,
    padding: space.x4,
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  liveStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: space.margin,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225,29,72,0.22)',
  },
  liveDotWrap: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(225,29,72,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.accent,
  },
  liveJoinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingLeft: 6,
  },
  socialInsertCard: {
    marginVertical: space.x2,
    paddingVertical: space.x4,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.borderSubtle,
  },
  footer: {
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x8,
  },
  pillHost: { position: 'absolute', top: 108, left: 0, right: 0, alignItems: 'center' },
  compactBarBtn: {
    width: 42,
  },
  signInPill: {
    height: 32,
    paddingHorizontal: 14,
    marginLeft: 6,
    marginRight: 8,
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.accent,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
});
