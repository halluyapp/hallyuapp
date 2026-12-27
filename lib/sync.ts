/**
 * The store ↔ backend bridge + Supabase Realtime sync.
 *
 * Two directions, plus live Realtime subscriptions:
 *
 *  mirror   every write the app performs as a store action is forwarded to the Hallyu backend
 *           (lib/api/social.ts). When the backend rejects a write the optimistic cache is rolled
 *           back to the value it held before, and the failure is published so the screen shows an
 *           honest toast instead of pretending the change saved.
 *
 *  adopt    on sign-in/session restore (and on public cold start for anonymous visitors) server
 *           state — profile, preferences, follows, saves, reactions, collections, watchlist,
 *           alerts, feed posts, comments, public shelves, community pulse, and notifications — is
 *           folded cleanly into the local store cache.
 *
 *  realtime subscribes to Postgres changes on `posts`, `comments`, and `notifications` so live
 *           activity from other devices/members lands without manual reloads.
 */
import { reportError } from './analytics';
import { mergeEpisodeNotifications } from './episodeNotifications';
import { presentServerNotificationBanner } from './reminders';
import { fetchBootstrap, serverProfileToUser } from './api/bootstrap';
import {
  fetchComments,
  fetchCommunityPulse,
  fetchDramasByUuids,
  fetchFeed,
  fetchNotifications,
  fetchActivePostIds,
  fetchPosts,
  fetchPostThread,
  fetchProfileByHandle,
  fetchProfiles,
  fetchPublicCollections,
  hydrateCollectionBundles,
  hydrateServerPosts,
  resolveActorClientIds,
  serverTitleToDrama,
  toComment,
  type FeedPage,
  type FeedScope,
  type ServerComment,
  type ServerTitleRow,
} from './api/feed';
import { signedUrls } from './api/media';
import { syncMyRecognition } from './api/recognition';
import * as social from './api/social';
import { ensureBackendSessionToken, getBackendAccessToken, supabase } from './api/client';
import { isServerPostRemoved, pruneInactivePosts, selectReconcileCandidateIds } from './syncReconcile';
import type { AppState, Action, Prefs } from './store';
import type { Collection, Comment, Community, Drama, FandomId, Post, ReactionKind, User, WatchlistItem } from './model';
import { formatFandomOf } from './fandoms';
import { enqueue, isDeviceOnline, isRetryableNetworkFailure, supersede } from './outbox';

// ── Failed writes ──────────────────────────────────────────────────────────────────────────────

export interface SyncFailure {
  scope: string;
  message: string;
  rolledBack: boolean;
  error: unknown;
}

let failures: readonly SyncFailure[] = [];
const failureListeners = new Set<() => void>();

export function getSyncFailures(): readonly SyncFailure[] {
  return failures;
}

export function subscribeSyncFailures(fn: () => void): () => void {
  failureListeners.add(fn);
  return () => {
    failureListeners.delete(fn);
  };
}

function publishFailure(failure: SyncFailure): void {
  failures = [...failures, failure].slice(-20);
  for (const fn of Array.from(failureListeners)) fn();
}

const FAILURE_COPY: Record<string, string> = {
  addPost: 'Your post was not saved',
  editPost: 'Your edit was not saved',
  deletePost: 'That post was not deleted',
  addComment: 'Your comment was not saved',
  deleteComment: 'That comment was not deleted',
  react: 'That reaction was not saved',
  save: 'That save was not saved',
  follow: 'That follow was not saved',
  dramaNotify: 'That episode alert change was not saved',
  'watch.remove': 'Removing that title was not saved',
  'watch.upsert': 'Updating your watchlist was not saved',
  'watch.progress': 'Updating your progress was not saved',
  prefs: 'Your preferences were not saved',
  profile: 'Your profile was not saved',
  onboarding: 'Finishing setup was not saved',
  readNotifications: 'That was not marked as read',
  deleteNotifications: 'Those notifications were not deleted',
  block: 'That block was not saved',
  muteUser: 'That mute was not saved',
  muteDrama: 'That mute was not saved',
  report: 'Your report was not sent',
  upsertCollection: 'That collection was not saved',
  deleteCollection: 'That collection was not deleted',
  collectionItem: 'That change to the collection was not saved',
  joinCommunity: 'That community membership change was not saved',
};

// ── Mirror ────────────────────────────────────────────────────────────────────────────────────

let adopting = false;
const pendingReadIds = new Map<string, number>();
/** Notifications deleted locally whose server delete may not have landed yet. */
const pendingDeletedIds = new Map<string, number>();
let pendingDeleteGroupUntil: { group: string | null; until: number } | null = null;
let pendingReadGroupUntil: { group: string | null; until: number } | null = null;

function applyPendingReadMarks<T extends { id: string; group: string; read: boolean }>(list: T[]): T[] {
  const now = Date.now();
  for (const [id, until] of pendingReadIds.entries()) {
    if (until < now) pendingReadIds.delete(id);
  }
  if (pendingReadGroupUntil && pendingReadGroupUntil.until < now) {
    pendingReadGroupUntil = null;
  }
  for (const [id, until] of pendingDeletedIds.entries()) {
    if (until < now) pendingDeletedIds.delete(id);
  }
  if (pendingDeleteGroupUntil && pendingDeleteGroupUntil.until < now) pendingDeleteGroupUntil = null;
  const del = pendingDeleteGroupUntil;
  list = list.filter(
    (n) => !pendingDeletedIds.has(n.id) && !(del && (!del.group || del.group === n.group)),
  );
  return list.map((n) => {
    if (n.read) return n;
    if (pendingReadIds.has(n.id)) return { ...n, read: true };
    if (
      pendingReadGroupUntil &&
      (!pendingReadGroupUntil.group || pendingReadGroupUntil.group === n.group)
    ) {
      return { ...n, read: true };
    }
    return n;
  });
}

const sessionReady = (): boolean => Boolean(supabase && getBackendAccessToken());

const MIRRORED_SLICES: Record<string, (keyof AppState)[]> = {
  addPost: ['posts'],
  editPost: ['posts'],
  deletePost: ['posts'],
  addComment: ['comments', 'posts'],
  deleteComment: ['comments', 'posts'],
  react: ['reactions', 'posts', 'comments'],
  save: ['saves', 'posts'],
  follow: ['follows', 'profile', 'users'],
  dramaNotify: ['dramaNotify'],
  watch: ['watchlist', 'follows'],
  progress: ['watchlist', 'follows'],
  note: ['watchlist'],
  prefs: ['prefs'],
  profile: ['profile', 'users'],
  onboarding: ['onboarding'],
  readNotifications: ['notifications'],
  deleteNotifications: ['notifications'],
  block: ['blockedUsers', 'follows'],
  muteUser: ['mutedUsers'],
  muteDrama: ['mutedDramas'],
  report: ['reported'],
  upsertCollection: ['collections'],
  deleteCollection: ['collections'],
  collectionItem: ['collections'],
  joinCommunity: ['joinedCommunities'],
};

let applyWithoutMirror: ((action: Action) => void) | null = null;

export function setApplyDispatcher(fn: (action: Action) => void): void {
  applyWithoutMirror = fn;
}

function applyLocal(action: Action): void {
  if (!applyWithoutMirror) return;
  adopting = true;
  try {
    applyWithoutMirror(action);
  } finally {
    adopting = false;
  }
}

function revert(action: Action, prev: AppState): void {
  const keys = MIRRORED_SLICES[action.type];
  if (!keys) return;
  const patch: Partial<AppState> = {};
  for (const key of keys) (patch as Record<string, unknown>)[key] = prev[key];
  applyLocal({ type: 'restore', patch });
}

export function adoptLocal(action: Action): void {
  applyLocal(action);
}

/**
 * Writes that are safe to replay later when the network drops. Everything else (deletes of posts,
 * reports, profile edits with media) rolls back on failure as before.
 */
const REPLAYABLE_SCOPES = new Set([
  'addPost',
  'addComment',
  'react',
  'save',
  'follow',
  'dramaNotify',
  'watch.remove',
  'watch.upsert',
  'watch.progress',
  'prefs',
  'onboarding',
  'readNotifications',
  'deleteNotifications',
  'muteUser',
  'muteDrama',
  'collectionItem',
  'joinCommunity',
]);

function outboxKey(action: Action, scope: string): string {
  const a = action as unknown as Record<string, unknown>;
  const id =
    (a.targetId as string | undefined) ??
    (a.postId as string | undefined) ??
    (a.dramaId as string | undefined) ??
    (a.userId as string | undefined) ??
    ((a.post as { id?: string } | undefined)?.id) ??
    ((a.comment as { id?: string } | undefined)?.id) ??
    (a.id as string | undefined) ??
    (a.collectionId ? `${String(a.collectionId)}:${String(a.dramaId ?? '')}` : undefined);
  // Prefs/onboarding/notification writes are "latest wins"; ids keep separate targets apart.
  return `${scope}:${(a.kind as string | undefined) ?? ''}:${id ?? Math.random().toString(36).slice(2)}`;
}

function write(action: Action, prev: AppState, scope: string, send: () => Promise<unknown>): void {
  const key = outboxKey(action, scope);
  const giveUp = (e: unknown) => {
    revert(action, prev);
    reportError(`sync.${scope}`, e);
    publishFailure({ scope, message: FAILURE_COPY[scope] ?? 'That change was not saved', rolledBack: true, error: e });
  };
  supersede(key);
  const replayable = REPLAYABLE_SCOPES.has(scope);
  if (replayable && !isDeviceOnline()) {
    // Known offline: do not wait for a request deadline — park it now, it sends on reconnect.
    enqueue({ key, scope, run: send, onGiveUp: giveUp });
    return;
  }
  let work: Promise<unknown>;
  try {
    work = send();
  } catch (e) {
    work = Promise.reject(e);
  }
  void work.catch((e) => {
    if (replayable && isRetryableNetworkFailure(e)) {
      // Weak or no connection: keep the change on screen and send it when the network is back.
      enqueue({ key, scope, run: send, onGiveUp: giveUp });
      return;
    }
    giveUp(e);
  });
}

export function worldOf(state: AppState, dramaId?: string): string | null {
  if (!dramaId) return null;
  const drama = state.importedDramas.find((d) => d.id === dramaId);
  return drama ? formatFandomOf(drama) : null;
}

const FOLLOW_KINDS: Record<keyof AppState['follows'], social.FollowKind> = {
  users: 'user',
  dramas: 'title',
  actors: 'person',
  collections: 'collection',
};

export function mirrorAction(action: Action, prev: AppState, next: AppState): void {
  if (adopting || !supabase || !social.isUuid(next.profile.id)) return;
  const me = next.profile.id;

  switch (action.type) {
    case 'addPost':
      write(action, prev, 'addPost', () => social.insertPost(action.post, action.post.authorId ?? me, worldOf(next, action.post.context.dramaId)));
      return;
    case 'editPost':
      write(action, prev, 'editPost', () => social.updatePost(action.id, action.patch, worldOf(next, action.patch.context?.dramaId)));
      return;
    case 'deletePost':
      write(action, prev, 'deletePost', () => social.deletePost(action.id));
      return;
    case 'addComment':
      write(action, prev, 'addComment', () => social.insertComment(action.comment, action.comment.authorId || me));
      return;
    case 'deleteComment':
      write(action, prev, 'deleteComment', () => social.deleteComment(action.id));
      return;
    case 'react': {
      const target = action.isComment ? { commentId: action.targetId } : { postId: action.targetId };
      write(action, prev, 'react', () => social.setReaction(me, target, action.kind));
      return;
    }
    case 'save': {
      const on = next.saves.includes(action.postId);
      if (on !== prev.saves.includes(action.postId)) write(action, prev, 'save', () => social.setSaved(me, action.postId, on));
      return;
    }
    case 'follow': {
      const on = next.follows[action.kind].includes(action.id);
      if (on !== prev.follows[action.kind].includes(action.id)) {
        write(action, prev, 'follow', () => social.setFollow(FOLLOW_KINDS[action.kind], action.id, on));
      }
      return;
    }
    case 'dramaNotify':
      write(action, prev, 'dramaNotify', () => social.setTitleAlert(action.id, action.on));
      return;
    case 'watch': {
      if (action.status === null) {
        write(action, prev, 'watch.remove', () => social.removeWatchlist(action.dramaId));
      } else {
        const item = next.watchlist[action.dramaId];
        if (item) write(action, prev, 'watch.upsert', () => social.upsertWatchlist(action.dramaId, item));
      }
      return;
    }
    case 'progress':
    case 'note': {
      const item = next.watchlist[action.dramaId];
      if (item) write(action, prev, 'watch.progress', () => social.upsertWatchlist(action.dramaId, item));
      return;
    }
    case 'prefs':
      write(action, prev, 'prefs', () => social.mergePreferences(action.patch));
      return;
    case 'profile':
      write(action, prev, 'profile', () => social.updateProfile(me, action.patch));
      return;
    case 'onboarding':
      if ('done' in action.patch || 'step' in action.patch || 'fandoms' in action.patch || 'genres' in action.patch) {
        write(action, prev, 'onboarding', () => social.completeOnboarding({ worlds: next.onboarding.fandoms, genres: next.onboarding.genres, step: next.onboarding.step }),
        );
      }
      return;
    case 'readNotifications': {
      const group = action.group && action.group !== 'all' ? action.group : undefined;
      const until = Date.now() + 12_000;
      if (action.id) {
        pendingReadIds.set(action.id, until);
      } else {
        pendingReadGroupUntil = { group: group ?? null, until };
      }
      write(action, prev, 'readNotifications', () => social.markNotificationsRead(action.id ? [action.id] : undefined, group));
      return;
    }
    case 'deleteNotifications': {
      const group = action.group && action.group !== 'all' ? action.group : undefined;
      const until = Date.now() + 30_000;
      if (action.ids && action.ids.length) {
        for (const id of action.ids) pendingDeletedIds.set(id, until);
      } else {
        pendingDeleteGroupUntil = { group: group ?? null, until };
      }
      write(action, prev, 'deleteNotifications', () => social.deleteNotifications(action.ids, group));
      return;
    }
    case 'block': {
      const on = next.blockedUsers.includes(action.userId);
      if (on !== prev.blockedUsers.includes(action.userId)) write(action, prev, 'block', () => social.setBlock(action.userId, on));
      return;
    }
    case 'muteUser': {
      const on = next.mutedUsers.includes(action.userId);
      if (on !== prev.mutedUsers.includes(action.userId)) write(action, prev, 'muteUser', () => social.setMute('user', action.userId, on));
      return;
    }
    case 'muteDrama': {
      const on = next.mutedDramas.includes(action.dramaId);
      if (on !== prev.mutedDramas.includes(action.dramaId)) write(action, prev, 'muteDrama', () => social.setMute('title', action.dramaId, on));
      return;
    }
    case 'report':
      write(action, prev, 'report', () => social.reportContent(action.targetType ?? 'post', action.id, action.reason ?? 'other', action.detail));
      return;
    case 'upsertCollection': {
      const collection = next.collections.find((c) => c.id === action.collection.id);
      if (collection) write(action, prev, 'upsertCollection', () => social.upsertCollection(collection, me));
      return;
    }
    case 'deleteCollection':
      write(action, prev, 'deleteCollection', () => social.deleteCollection(action.id));
      return;
    case 'collectionItem': {
      const collection = next.collections.find((c) => c.id === action.collectionId);
      const item = collection?.items.find((i) => i.dramaId === action.dramaId);
      write(action, prev, 'collectionItem', () => social.setCollectionItem(action.collectionId, action.dramaId, action.on, item?.note));
      return;
    }
    case 'joinCommunity': {
      const on = next.joinedCommunities.includes(action.id);
      if (on !== prev.joinedCommunities.includes(action.id)) {
        write(action, prev, 'joinCommunity', () => social.joinCommunity(action.id, on));
      }
      return;
    }
    default:
      return;
  }
}

// ── Merge helpers ─────────────────────────────────────────────────────────────────────────────

function mergeDramas(existing: Drama[], incoming: Drama[]): Drama[] {
  if (!incoming.length) return existing;
  const byId = new Map(existing.map((d) => [d.id, d]));
  for (const d of incoming) {
    const prev = byId.get(d.id);
    byId.set(d.id, prev ? { ...d, ...prev, synopsis: d.synopsis || prev.synopsis, streamingOn: d.streamingOn?.length ? d.streamingOn : prev.streamingOn, trailerUrl: d.trailerUrl ?? prev.trailerUrl } : d);
  }
  return [...byId.values()];
}

function mergeCommunities(existing: Community[], incoming: Community[]): Community[] {
  if (!incoming.length) return existing;
  const byId = new Map(existing.map((c) => [c.id, c]));
  for (const c of incoming) byId.set(c.id, c);
  return [...byId.values()];
}

function mergeCollections(existing: Collection[], incoming: Collection[]): Collection[] {
  if (!incoming.length) return existing;
  const byId = new Map(existing.map((c) => [c.id, c]));
  for (const c of incoming) byId.set(c.id, c);
  return [...byId.values()];
}

function mergeUsers(existing: Record<string, User>, incoming: User[]): Record<string, User> {
  if (!incoming.length) return existing;
  const out = { ...existing };
  for (const u of incoming) {
    const prev = out[u.id];
    out[u.id] = {
      ...prev,
      ...u,
      avatarUrl: u.avatarUrl ?? prev?.avatarUrl,
      avatarPath: u.avatarPath ?? prev?.avatarPath,
      bannerUrl: u.bannerUrl ?? prev?.bannerUrl,
      role: u.role ?? prev?.role,
    };
  }
  return out;
}

// ── Adoption ──────────────────────────────────────────────────────────────────────────────────

interface ServerPrefs {
  protection?: Prefs['protection'];
  autoplay?: Prefs['autoplay'];
  one_tap_reactions?: boolean;
  muted_words?: string[];
  true_black?: boolean;
  personalization?: boolean;
  reduce_motion?: boolean;
  notify_episodes?: boolean;
  notify_social?: boolean;
  notify_highlights?: boolean;
  notify_system?: boolean;
  quiet_hours?: boolean;
  language?: Prefs['language'];
  guidelines_accepted?: boolean;
  data_saver?: boolean;
  terms_version?: number;
}

function adoptPrefs(server: ServerPrefs | null, current: Prefs): Prefs {
  if (!server) return current;
  return {
    protection: server.protection ?? current.protection,
    autoplay: server.autoplay ?? current.autoplay,
    oneTapReactions: server.one_tap_reactions ?? current.oneTapReactions,
    mutedWords: server.muted_words ?? current.mutedWords,
    trueBlack: server.true_black ?? current.trueBlack,
    livePulseBanner: current.livePulseBanner,
    personalization: server.personalization ?? current.personalization,
    reduceMotion: server.reduce_motion ?? current.reduceMotion,
    notifications: {
      episodes: server.notify_episodes ?? current.notifications.episodes,
      social: server.notify_social ?? current.notifications.social,
      highlights: server.notify_highlights ?? current.notifications.highlights,
      system: server.notify_system ?? current.notifications.system,
      quietHours: server.quiet_hours ?? current.notifications.quietHours,
    },
    language: server.language ?? current.language,
    guidelinesAccepted: server.guidelines_accepted ?? current.guidelinesAccepted,
    dataSaver: server.data_saver ?? current.dataSaver,
    termsVersion: server.terms_version ?? current.termsVersion,
    feedSnoozes: current.feedSnoozes ?? [],
    autoUpdate: current.autoUpdate ?? true,
  };
}

interface ServerWatchlistRow {
  title_id: string;
  status: WatchlistItem['status'];
  season: number;
  current_episode: number;
  note: string | null;
  added_at?: string | null;
  updated_at?: string | null;
  completed_at?: string | null;
}

export interface AdoptionCallbacks {
  getState: () => AppState;
  apply: (patch: Partial<AppState>) => void;
  addPosts: (posts: Post[]) => void;
  isStale?: () => boolean;
}

let publicAdoptInFlight: Promise<void> | null = null;
let lastPublicAdoptAt = 0;

/**
 * Hydrate public community content (latest feed, public collections, top voices, most discussed
 * dramas) for anonymous / guest sessions as well as signed-in sessions.
 */
export async function adoptPublicState(cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>): Promise<void> {
  if (!supabase) return;
  if (publicAdoptInFlight) return publicAdoptInFlight;
  if (Date.now() - lastPublicAdoptAt < 10_000) return;

  let run: Promise<void> | null = null;
  run = (async () => {
    adopting = true;
    try {
      const feed = await fetchFeed('latest', { limit: 25 }).catch(() => null);
      if (feed?.items.length) cb.addPosts(feed.items);

      // Reconcile cached public posts against active server rows so posts deleted/removed
      // by authors, admins, or Nari never linger even in guest / cold-start sessions.
      {
        const candidates = selectReconcileCandidateIds(cb.getState().posts, social.isUuid);
        if (candidates.length) {
          let alive: Set<string> | null = null;
          if (sessionReady()) {
            alive = await fetchActivePostIds(candidates).catch(() => null);
          } else if (feed) {
            // Public guests cannot query /rest/v1/posts directly (RLS returns 401);
            // the public feed RPC is authoritative for guest sessions.
            alive = new Set(feed.items.map((p) => p.id));
          }
          if (alive) {
            const snap = cb.getState();
            const pruned = pruneInactivePosts(snap.posts, candidates, alive);
            if (pruned.length !== snap.posts.length) cb.apply({ posts: pruned });
          }
        }
      }

      const publicCols = await fetchPublicCollections(24).catch(() => null);
      const pulse = await fetchCommunityPulse(null, 8).catch(() => null);

      const current = cb.getState();
      const authorIds = [...new Set(cb.getState().posts.slice(0, 80).map((p) => p.authorId))].filter((id) => id && !current.users[id]);
      const postAuthors = authorIds.length ? await fetchProfiles(authorIds).catch(() => []) : [];

      const allUsers = [...postAuthors, ...(pulse?.topVoices ?? []), ...(publicCols?.owners ?? [])];
      const allDramas = [...(pulse?.dramas ?? []), ...(publicCols?.dramas ?? [])];
      const allCollections = publicCols?.collections ?? [];
      const allCommunities = pulse?.communities ?? [];

      if (allUsers.length || allDramas.length || allCollections.length || allCommunities.length) {
        const latest = cb.getState();
        cb.apply({
          users: mergeUsers(latest.users, allUsers),
          importedDramas: mergeDramas(latest.importedDramas, allDramas),
          collections: mergeCollections(latest.collections, allCollections),
          communities: mergeCommunities(latest.communities, allCommunities),
        });
      }
      lastPublicAdoptAt = Date.now();
    } catch (e) {
      reportError('sync.adoptPublic', e);
    } finally {
      adopting = false;
      if (publicAdoptInFlight === run) publicAdoptInFlight = null;
    }
  })();

  publicAdoptInFlight = run;
  return run;
}

/**
 * Pull the current first feed page and merge it into the cache. This deliberately has no internal
 * catch: a refresh spinner must not report success when the RPC failed. Older cached pages remain
 * intact, posts are deduplicated by the store, and a successful empty page is returned as empty.
 */
export async function refreshSocialFeed(
  cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>,
  scope: FeedScope = 'latest',
): Promise<FeedPage> {
  if (!supabase) throw new Error('Backend is not configured');
  if (scope === 'following' && !(await ensureBackendSessionToken())) {
    throw new Error('A valid member session is required to refresh your following feed');
  }
  const page = await fetchFeed(scope, { limit: 20 });
  const authorIds = [...new Set(page.items.map((post) => post.authorId))].filter(
    (id) => id && !cb.getState().users[id],
  );
  const profiles = authorIds.length ? await fetchProfiles(authorIds) : [];
  cb.addPosts(page.items);
  if (profiles.length) cb.apply({ users: mergeUsers(cb.getState().users, profiles) });
  return page;
}

/**
 * One more server page of the social feed.
 *
 * The feed used to grow by slicing posts already on the device, which stops at whatever was
 * loaded at boot. This asks `feed_page` for the next cursor instead, so scrolling really does
 * reach further back in the timeline.
 */
export async function loadMoreSocialFeed(
  cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>,
  scope: FeedScope,
  cursor: string,
): Promise<FeedPage> {
  if (!supabase) throw new Error('Backend is not configured');
  if (scope === 'following' && !(await ensureBackendSessionToken())) {
    throw new Error('A valid member session is required to load more of your following feed');
  }
  const page = await fetchFeed(scope, { limit: 20, cursor });
  const authorIds = [...new Set(page.items.map((post) => post.authorId))].filter(
    (id) => id && !cb.getState().users[id],
  );
  const profiles = authorIds.length ? await fetchProfiles(authorIds) : [];
  cb.addPosts(page.items);
  if (profiles.length) cb.apply({ users: mergeUsers(cb.getState().users, profiles) });
  return page;
}

/**
 * Read the member's server state and fold it into the cache.
 * Server collections, follows, watchlist, saves, alerts, memberships, onboarding, and profile
 * are treated as authoritative so mutations on Device B synchronize cleanly onto Device A.
 */
export async function adoptBackendState(cb: AdoptionCallbacks): Promise<void> {
  if (!supabase) throw new Error('Backend is not configured');
  if (!(await ensureBackendSessionToken())) throw new Error('A valid member session is required for hydration');
  const stale = cb.isStale ?? (() => false);
  adopting = true;
  try {
    const boot = await fetchBootstrap();
    if (stale()) return;

    const current = cb.getState();
    const watchRows = (boot.watchlist ?? []) as ServerWatchlistRow[];
    const favTitleUuids = boot.profile.favorite_title_ids ?? [];
    const alertTitleUuids = (boot.alerts ?? []).filter((a) => a.episodes).map((a) => a.title_id);
    const mutedTitleUuids = boot.muted_titles ?? [];

    const bootTitleRows = Array.isArray(boot.titles) ? (boot.titles as ServerTitleRow[]) : [];
    const bootDramas: Drama[] = [];
    const preResolvedIds = new Map<string, string>();
    for (const row of bootTitleRows) {
      if (row && row.id && row.external_id) {
        const d = serverTitleToDrama(row);
        bootDramas.push(d);
        preResolvedIds.set(row.id, d.id);
      }
    }

    const allTitleUuids = [
      ...boot.follows.titles,
      ...watchRows.map((r) => r.title_id),
      ...favTitleUuids,
      ...alertTitleUuids,
      ...mutedTitleUuids,
    ];
    const missingTitleUuids = allTitleUuids.filter((id) => !preResolvedIds.has(id));

    const [{ dramas: hydratedDramas, idMap: fetchedIds }, actorIds, avatarMap, colHydrated] = await Promise.all([
      fetchDramasByUuids(missingTitleUuids),
      resolveActorClientIds(boot.follows.people),
      boot.profile.avatar_path ? signedUrls([boot.profile.avatar_path]).catch(() => new Map<string, string>()) : Promise.resolve(new Map<string, string>()),
      hydrateCollectionBundles(boot.collections ?? []),
    ]);
    if (stale()) return;

    const dramaIds = new Map<string, string>([...preResolvedIds, ...fetchedIds]);

    const watchlist: Record<string, WatchlistItem> = {};
    for (const row of watchRows) {
      const dramaId = dramaIds.get(row.title_id);
      if (!dramaId) continue;
      watchlist[dramaId] = {
        dramaId,
        status: row.status,
        season: row.season ?? 1,
        currentEpisode: row.current_episode ?? 0,
        note: row.note ?? undefined,
        addedAt: row.added_at ?? new Date().toISOString(),
        updatedAt: row.updated_at ?? new Date().toISOString(),
        completedAt: row.completed_at ?? undefined,
      };
    }

    const reactions: Record<string, ReactionKind> = {};
    for (const r of boot.reactions ?? []) {
      const targetId = r.comment_id ?? r.post_id;
      if (targetId && r.kind) reactions[targetId] = r.kind;
    }

    const dramaNotify: Record<string, boolean> = {};
    for (const id of alertTitleUuids) {
      const clientId = dramaIds.get(id);
      if (clientId) dramaNotify[clientId] = true;
    }

    const resolvedAvatarUrl = boot.profile.avatar_path
      ? avatarMap.get(boot.profile.avatar_path) ?? (current.profile.avatarPath === boot.profile.avatar_path ? current.profile.avatarUrl : undefined)
      : undefined;
    const resolvedProfile = serverProfileToUser(boot.profile, {
      avatarUrl: resolvedAvatarUrl,
      favoriteDramaIds: favTitleUuids.map((id) => dramaIds.get(id)).filter((id): id is string => Boolean(id)),
      awards: boot.my_awards ?? [],
    });
    const mergedMe: User = {
      ...current.profile,
      ...resolvedProfile,
      avatarUrl: resolvedAvatarUrl,
      avatarPath: boot.profile.avatar_path ?? undefined,
      bannerUrl: boot.profile.banner_url ?? undefined,
    };

    const otherCollections = current.collections.filter((c) => c.ownerId !== boot.profile.id);
    const syncedCollections = mergeCollections(otherCollections, colHydrated.collections);

    cb.apply({
      profile: mergedMe,
      onboarding: {
        ...current.onboarding,
        done: Boolean(boot.profile.onboarding_completed),
        step: boot.profile.onboarding_step ?? 0,
        genres: boot.profile.favorite_genres ?? [],
        fandoms: (boot.profile.worlds ?? []) as FandomId[],
      },
      prefs: adoptPrefs((boot.prefs ?? null) as ServerPrefs | null, current.prefs),
      follows: {
        users: [...new Set(boot.follows.users)],
        dramas: [...new Set(boot.follows.titles.map((id) => dramaIds.get(id)).filter((id): id is string => Boolean(id)))],
        actors: [...new Set(boot.follows.people.map((id) => actorIds.get(id)).filter((id): id is string => Boolean(id)))],
        collections: [...new Set(boot.follows.collections)],
      },
      saves: [...new Set(boot.saved_post_ids)],
      joinedCommunities: [...new Set(boot.communities ?? [])],
      reactions,
      dramaNotify,
      watchlist,
      blockedUsers: [...new Set(boot.blocks ?? [])],
      mutedUsers: [...new Set(boot.muted_users ?? [])],
      mutedDramas: [...new Set(mutedTitleUuids.map((id) => dramaIds.get(id)).filter((id): id is string => Boolean(id)))],
      collections: syncedCollections,
      users: mergeUsers(current.users, [mergedMe, ...colHydrated.owners]),
      importedDramas: mergeDramas(current.importedDramas, [...bootDramas, ...hydratedDramas, ...colHydrated.dramas]),
    });

    const [myPosts, feed, pulse] = await Promise.all([
      hydrateServerPosts(boot.my_posts ?? []),
      fetchFeed('latest', { limit: 25 }),
      fetchCommunityPulse(null, 16).catch(() => null),
    ]);
    if (stale()) return;

    // Remove own posts soft-deleted on another device before re-applying active server posts.
    if (Array.isArray(boot.my_posts)) {
      const activeOwnIds = new Set(boot.my_posts.map((p) => p.id));
      const snap = cb.getState();
      const filteredPosts = snap.posts.filter((p) => p.authorId !== boot.profile.id || activeOwnIds.has(p.id));
      if (filteredPosts.length !== snap.posts.length) {
        cb.apply({ posts: filteredPosts });
      }
    }

    // Remove cached posts that were deleted or removed on the server by ANYONE (not only me), so posts
    // removed by admins, Nari or other authors never reappear from the device cache after login.
    {
      const candidates = selectReconcileCandidateIds(cb.getState().posts, social.isUuid);
      if (candidates.length) {
        const alive = await fetchActivePostIds(candidates).catch((e) => {
          reportError('sync.reconcilePosts', e);
          return null;
        });
        if (stale()) return;
        if (alive) {
          const snap = cb.getState();
          const pruned = pruneInactivePosts(snap.posts, candidates, alive);
          if (pruned.length !== snap.posts.length) {
            cb.apply({ posts: pruned });
          }
        }
      }
    }

    if (myPosts.length) cb.addPosts(myPosts);
    if (feed.items.length) cb.addPosts(feed.items);

    if (boot.saved_post_ids.length) {
      const saved = await fetchPosts(boot.saved_post_ids.slice(0, 50)).catch(() => []);
      if (stale()) return;
      if (saved.length) cb.addPosts(saved);
    }

    const authorIds = [...new Set(cb.getState().posts.slice(0, 100).map((p) => p.authorId))].filter(
      (id) => id && !cb.getState().users[id],
    );
    const profiles = authorIds.length ? await fetchProfiles(authorIds).catch(() => []) : [];
    if (stale()) return;

    const latest = cb.getState();
    cb.apply({
      users: mergeUsers(latest.users, [...profiles, ...(pulse?.topVoices ?? [])]),
      importedDramas: mergeDramas(latest.importedDramas, pulse?.dramas ?? []),
      communities: mergeCommunities(latest.communities, pulse?.communities ?? []),
    });

    const notifications = applyPendingReadMarks(await fetchNotifications());
    if (stale()) return;
    cb.apply({ notifications, backendSyncedUserId: boot.profile.id });
  } catch (e) {
    reportError('sync.adopt', e);
    throw e;
  } finally {
    adopting = false;
  }
}

/** Fetch a post + its full comment thread + authors from the backend and fold into the cache. */
export async function adoptPostThread(
  postId: string,
  cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>,
): Promise<{ post: Post | null; comments: Comment[] }> {
  if (!supabase || !social.isUuid(postId)) return { post: null, comments: [] };
  adopting = true;
  try {
    const thread = await fetchPostThread(postId);
    if (thread.post) cb.addPosts([thread.post]);
    const current = cb.getState();
    const byId = new Map(current.comments.map((c) => [c.id, c]));
    for (const comment of thread.comments) byId.set(comment.id, comment);
    cb.apply({
      comments: [...byId.values()],
      users: mergeUsers(current.users, thread.users),
      importedDramas: mergeDramas(current.importedDramas, thread.dramas),
    });
    return { post: thread.post, comments: thread.comments };
  } catch (e) {
    reportError('sync.adoptPostThread', e);
    return { post: null, comments: [] };
  } finally {
    adopting = false;
  }
}

/** Backwards-compatible comment thread hydrator. */
export async function adoptComments(postId: string, cb: Pick<AdoptionCallbacks, 'getState' | 'apply'>): Promise<Comment[]> {
  if (!supabase || !social.isUuid(postId)) return [];
  const page = await fetchComments(postId);
  if (!page.items.length) return [];
  const authorIds = [...new Set(page.items.map((c) => c.authorId))].filter((id) => id && !cb.getState().users[id]);
  const authors = authorIds.length ? await fetchProfiles(authorIds).catch(() => []) : [];
  const current = cb.getState();
  const byId = new Map(current.comments.map((c) => [c.id, c]));
  for (const comment of page.items) byId.set(comment.id, comment);
  cb.apply({
    comments: [...byId.values()],
    users: mergeUsers(current.users, authors),
  });
  return page.items;
}

/** Hydrate a public profile by handle into the cache. */
export async function adoptProfileByHandle(
  handle: string,
  cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>,
): Promise<User | null> {
  if (!supabase) return null;
  adopting = true;
  try {
    const res = await fetchProfileByHandle(handle);
    if (!res) return null;
    if (res.posts.length) cb.addPosts(res.posts);
    const current = cb.getState();
    cb.apply({
      users: mergeUsers(current.users, [res.user]),
      collections: mergeCollections(current.collections, res.collections),
      importedDramas: mergeDramas(current.importedDramas, res.dramas),
    });
    return res.user;
  } catch (e) {
    reportError('sync.adoptProfileByHandle', e);
    return null;
  } finally {
    adopting = false;
  }
}

/** Hydrate public community shelves into the cache. */
export async function adoptPublicCollections(cb: Pick<AdoptionCallbacks, 'getState' | 'apply'>): Promise<Collection[]> {
  if (!supabase) return [];
  adopting = true;
  try {
    const res = await fetchPublicCollections(40);
    const current = cb.getState();
    cb.apply({
      collections: mergeCollections(current.collections, res.collections),
      users: mergeUsers(current.users, res.owners),
      importedDramas: mergeDramas(current.importedDramas, res.dramas),
    });
    return res.collections;
  } catch (e) {
    reportError('sync.adoptPublicCollections', e);
    return [];
  } finally {
    adopting = false;
  }
}

/** Refresh notification inbox on pull-to-refresh or Realtime push. */
export async function adoptNotifications(cb: Pick<AdoptionCallbacks, 'getState' | 'apply'>): Promise<void> {
  if (!sessionReady()) return;
  try {
    const serverNotifications = applyPendingReadMarks(await fetchNotifications());
    const current = cb.getState();
    const localEpisodeAlerts = current.notifications.filter(
      (n) =>
        n.id.startsWith('ep-aired:') &&
        !serverNotifications.some(
          (srv) =>
            srv.dramaId === n.dramaId &&
            srv.episode === n.episode &&
            (srv.kind === 'episode_aired' || srv.kind === 'episode_live'),
        ),
    );
    const notifications = mergeEpisodeNotifications(serverNotifications, localEpisodeAlerts);
    const missingActors = [...new Set(notifications.flatMap((n) => n.actorIds ?? []))].filter(
      (id) => id && !cb.getState().users[id],
    );
    const profiles = missingActors.length ? await fetchProfiles(missingActors).catch(() => []) : [];
    cb.apply({
      notifications,
      users: mergeUsers(cb.getState().users, profiles),
    });

    // Surface fresh unread server notifications that arrived while backgrounded or between socket reconnects.
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const n of notifications) {
      if (n.read) continue;
      const ts = Date.parse(n.createdAt);
      if (!Number.isNaN(ts) && ts >= cutoff) {
        void presentServerNotificationBanner({
          id: n.id,
          group: n.group,
          title: n.title,
          body: n.body,
          deepLink:
            n.deepLink ??
            (n.postId ? `/post/${n.postId}` : n.dramaId ? `/drama/${n.dramaId}` : '/(tabs)/activity'),
        });
      }
    }
  } catch (e) {
    reportError('sync.adoptNotifications', e);
  }
}

const MAX_CACHED_COMMENTS = 600;
const REALTIME_POST_FLUSH_MS = 1200;
const REALTIME_COMMENT_FLUSH_MS = 500;
const REALTIME_NOTIF_DEBOUNCE_MS = 1500;
const REALTIME_POST_BATCH_CAP = 20;

let notifAdoptInFlight = false;
let notifAdoptPending = false;

/**
 * Subscribe to live Postgres Changes on `posts`, `post_media`, `comments`, and `notifications` so
 * multi-user posts, media attachments, replies, reaction counts, and notifications update live
 * without creating thundering-herd REST storms under high concurrency.
 */
export function subscribeBackendRealtime(
  cb: Pick<AdoptionCallbacks, 'getState' | 'apply' | 'addPosts'>,
  userId?: string | null,
): () => void {
  if (!supabase) return () => {};
  let disposed = false;
  const pendingPostIds = new Set<string>();
  const pendingComments = new Map<string, Comment>();
  let postTimer: ReturnType<typeof setTimeout> | null = null;
  let commentTimer: ReturnType<typeof setTimeout> | null = null;
  let notifTimer: ReturnType<typeof setTimeout> | null = null;

  const flushPosts = () => {
    postTimer = null;
    if (disposed || pendingPostIds.size === 0) return;
    const batch = Array.from(pendingPostIds).slice(0, REALTIME_POST_BATCH_CAP);
    for (const id of batch) pendingPostIds.delete(id);
    if (pendingPostIds.size > 0) {
      postTimer = setTimeout(flushPosts, REALTIME_POST_FLUSH_MS);
    }
    void fetchPosts(batch)
      .then(async (posts) => {
        if (disposed || !posts.length) return;
        cb.addPosts(posts);
        const snap = cb.getState();
        const missingAuthors = [...new Set(posts.map((p) => p.authorId))].filter(
          (id) => id && !snap.users[id],
        );
        if (missingAuthors.length) {
          const profiles = await fetchProfiles(missingAuthors).catch((e) => {
            reportError('sync.realtime.profiles', e);
            return [];
          });
          if (!disposed && profiles.length) {
            cb.apply({ users: mergeUsers(cb.getState().users, profiles) });
          }
        }
      })
      .catch((e) => reportError('sync.realtime.posts', e));
  };

  const enqueuePostFetch = (postId: string) => {
    if (!postId || disposed) return;
    pendingPostIds.add(postId);
    if (!postTimer) postTimer = setTimeout(flushPosts, REALTIME_POST_FLUSH_MS);
  };

  const flushComments = () => {
    commentTimer = null;
    if (disposed || pendingComments.size === 0) return;
    const batch = Array.from(pendingComments.values());
    pendingComments.clear();
    const current = cb.getState();
    const byId = new Map(current.comments.map((c) => [c.id, c]));
    for (const comment of batch) byId.set(comment.id, comment);
    const merged = [...byId.values()];
    const capped = merged.length > MAX_CACHED_COMMENTS ? merged.slice(-MAX_CACHED_COMMENTS) : merged;
    cb.apply({ comments: capped });

    const missingAuthors = [...new Set(batch.map((c) => c.authorId))].filter(
      (id) => id && !current.users[id],
    );
    if (missingAuthors.length) {
      void fetchProfiles(missingAuthors)
        .then((profiles) => {
          if (!disposed && profiles.length) {
            cb.apply({ users: mergeUsers(cb.getState().users, profiles) });
          }
        })
        .catch((e) => reportError('sync.realtime.commentAuthor', e));
    }
  };

  const runNotifAdopt = () => {
    notifTimer = null;
    if (disposed) return;
    if (notifAdoptInFlight) {
      notifAdoptPending = true;
      return;
    }
    notifAdoptInFlight = true;
    void adoptNotifications(cb).finally(() => {
      notifAdoptInFlight = false;
      if (notifAdoptPending && !disposed) {
        notifAdoptPending = false;
        notifTimer = setTimeout(runNotifAdopt, REALTIME_NOTIF_DEBOUNCE_MS);
      }
    });
  };

  const scheduleNotifAdopt = () => {
    if (disposed || notifTimer) return;
    notifTimer = setTimeout(runNotifAdopt, REALTIME_NOTIF_DEBOUNCE_MS);
  };

  const channelName = `hallyu-live-${userId ?? 'anon'}`;
  const channel = supabase
    .channel(channelName)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, (payload) => {
      const row = payload.new as { id?: string; state?: string } | undefined;
      const oldRow = payload.old as { id?: string } | undefined;
      const postId = row?.id ?? oldRow?.id;
      if (!postId) return;
      if (isServerPostRemoved(payload.eventType, row?.state)) {
        pendingPostIds.delete(postId);
        const current = cb.getState();
        if (current.posts.some((p) => p.id === postId)) {
          adoptLocal({ type: 'deletePost', id: postId });
        }
        return;
      }
      enqueuePostFetch(postId);
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'post_media' }, (payload) => {
      const row = payload.new as { post_id?: string } | undefined;
      if (!row?.post_id) return;
      enqueuePostFetch(row.post_id);
    })
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, (payload) => {
      const row = payload.new as (ServerComment & { state?: string }) | undefined;
      const oldRow = payload.old as { id?: string } | undefined;
      const commentId = row?.id ?? oldRow?.id;
      if (!commentId) return;
      if (payload.eventType === 'DELETE' || row?.state === 'deleted') {
        pendingComments.delete(commentId);
        const current = cb.getState();
        if (current.comments.some((c) => c.id === commentId)) {
          adoptLocal({ type: 'deleteComment', id: commentId });
        }
        return;
      }
      if (!row?.id) return;
      pendingComments.set(commentId, toComment(row));
      if (!commentTimer) commentTimer = setTimeout(flushComments, REALTIME_COMMENT_FLUSH_MS);
    });

  if (userId && social.isUuid(userId)) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `recipient_id=eq.${userId}` },
      (payload) => {
        scheduleNotifAdopt();
        if (payload.eventType === 'INSERT') {
          const row = payload.new as {
            id?: string;
            group?: string;
            title?: string | null;
            body?: string | null;
            deep_link?: string | null;
          } | undefined;
          if (row?.id) {
            void presentServerNotificationBanner({
              id: row.id,
              group: row.group,
              title: row.title,
              body: row.body,
              deepLink: row.deep_link,
            });
            if (row.group === 'system') {
              void syncMyRecognition()
                .then((res) => {
                  if (disposed || !res) return;
                  const snap = cb.getState();
                  if (snap.profile.id !== userId) return;
                  const patched: User = {
                    ...snap.profile,
                    verified: res.recognition.verificationTier !== 'none',
                    verificationTier: res.recognition.verificationTier,
                    verificationNote: res.recognition.verificationNote ?? undefined,
                    verifiedAt: res.recognition.verifiedAt ?? undefined,
                    isFounder: res.recognition.isFounder,
                    featuredBadgeIds: res.recognition.featuredBadgeIds,
                    awards: res.recognition.awards,
                  };
                  cb.apply({
                    profile: patched,
                    users: mergeUsers(snap.users, [patched]),
                  });
                })
                .catch((e) => reportError('sync.realtime.recognition', e));
            }
          }
        }
      },
    );
  }

  channel.subscribe();
  return () => {
    disposed = true;
    if (postTimer) clearTimeout(postTimer);
    if (commentTimer) clearTimeout(commentTimer);
    if (notifTimer) clearTimeout(notifTimer);
    pendingPostIds.clear();
    pendingComments.clear();
    void supabase?.removeChannel(channel);
  };
}

export function isAdopting(): boolean {
  return adopting;
}
