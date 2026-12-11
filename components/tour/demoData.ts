/**
 * Deterministic demonstration content for the cinematic tour.
 *
 * Everything here is a *presentation replica* dataset: fictional members and posts used to
 * demonstrate the real product, wired to real local artwork (assets/dramas, assets/ui) and
 * real titles only. Nothing in this file is ever written to the store or Supabase — the tour
 * must never create accounts, publish posts, or send messages.
 */
import { Comment, Drama, Post, User } from '../../lib/model';

const cloy = require('../../assets/dramas/cloy.png') as number;
const glory = require('../../assets/dramas/glory.png') as number;
const goblin = require('../../assets/dramas/goblin.png') as number;
const proposal = require('../../assets/dramas/proposal.png') as number;
const postArt1 = require('../../assets/ui/post-01.png') as number;
const postArt2 = require('../../assets/ui/post-02.png') as number;

export const DEMO_ART = { cloy, glory, goblin, proposal, postArt1, postArt2 };

const drama = (d: Partial<Drama> & Pick<Drama, 'id' | 'title' | 'year' | 'tone'>): Drama => ({
  status: 'completed',
  genres: [],
  synopsis: '',
  episodeCount: 0,
  seasons: [],
  episodes: [],
  cast: [],
  followerCount: 0,
  ...d,
} as Drama);

/** Real titles shipped with local artwork — no invented ratings, rankings or air dates. */
export const DEMO_DRAMAS: Drama[] = [
  drama({
    id: 'crash-landing-on-you',
    title: 'Crash Landing on You',
    year: 2019,
    tone: '#1B2436',
    genres: ['Romance', 'Comedy'],
    synopsis:
      'A paragliding mishap sends a South Korean heiress drifting across the DMZ — and straight into the life of a North Korean officer.',
    posterLocal: cloy,
    episodeCount: 16,
    status: 'completed',
  }),
  drama({
    id: 'the-glory',
    title: 'The Glory',
    year: 2022,
    tone: '#2A1218',
    genres: ['Thriller', 'Melodrama'],
    synopsis:
      'A woman builds a patient, years-long plan to turn her life around and return every blow she once swallowed.',
    posterLocal: glory,
    episodeCount: 16,
    status: 'completed',
  }),
  drama({
    id: 'goblin',
    title: 'Goblin',
    year: 2016,
    tone: '#231016',
    genres: ['Fantasy', 'Romance'],
    synopsis:
      'An immortal deity seeks a mortal bride to end his endless watch — and finds her in a teenage girl who can see the sword in his chest.',
    posterLocal: goblin,
    episodeCount: 16,
    status: 'completed',
  }),
  drama({
    id: 'business-proposal',
    title: 'Business Proposal',
    year: 2022,
    tone: '#2B1420',
    genres: ['Romance', 'Comedy'],
    synopsis:
      'A blind date set up by a friend goes spectacularly wrong when her CEO turns out to be her company’s boss.',
    posterLocal: proposal,
    episodeCount: 12,
    status: 'completed',
  }),
  // Real titles without local art — the Poster component renders its designed typographic state.
  drama({ id: 'love-between-fairy-and-devil', title: 'Love Between Fairy and Devil', year: 2022, tone: '#2F3A4A', genres: ['Fantasy', 'Romance'] }),
  drama({ id: 'jujutsu-kaisen', title: 'Jujutsu Kaisen', year: 2020, tone: '#31213F', genres: ['Action', 'Animation'] }),
  drama({ id: 'oppenheimer', title: 'Oppenheimer', year: 2023, tone: '#3A2E22', genres: ['Drama', 'Historical'] }),
  drama({ id: 'ask-the-answer', title: 'Alchemy of Souls', year: 2022, tone: '#22343A', genres: ['Fantasy', 'Romance'] }),
];

export const dramaById = (id: string): Drama => DEMO_DRAMAS.find((d) => d.id === id)!;
export const cloyDrama = dramaById('crash-landing-on-you');
export const gloryDrama = dramaById('the-glory');
export const goblinDrama = dramaById('goblin');
export const proposalDrama = dramaById('business-proposal');

const now = Date.now();
const iso = (minAgo: number) => new Date(now - minAgo * 60_000).toISOString();

/** Fictional demonstration members. */
export const DEMO_USERS: Record<string, User> = {
  mina: {
    id: 'demo-mina',
    handle: 'mina',
    displayName: 'Mina Park',
    bio: 'Rooftop endings, slow burns and OSTs on repeat.',
    fandoms: ['kdrama', 'cdrama', 'anime'],
    favoriteGenres: ['Romance', 'Thriller', 'Fantasy'],
    favoriteDramaIds: ['crash-landing-on-you', 'goblin', 'the-glory', 'business-proposal'],
    followers: 214,
    following: 186,
    joinedAt: iso(60 * 24 * 30),
  },
  soojin: {
    id: 'demo-soojin',
    handle: 'soojin',
    displayName: 'Soojin',
    bio: 'K-Drama forever. Spoiler-phobe. Rooftop apologist.',
    fandoms: ['kdrama', 'cdrama'],
    favoriteGenres: ['Romance', 'Melodrama'],
    favoriteDramaIds: ['crash-landing-on-you', 'the-glory', 'business-proposal', 'goblin'],
    followers: 1284,
    following: 316,
    joinedAt: iso(60 * 24 * 420),
  },
  jihoon: {
    id: 'demo-jihoon',
    handle: 'jihoon',
    displayName: 'Jihoon',
    bio: 'Theories, timelines, and one very long spreadsheet.',
    fandoms: ['kdrama', 'hollywood'],
    favoriteGenres: ['Thriller', 'Crime'],
    favoriteDramaIds: ['the-glory', 'oppenheimer'],
    followers: 642,
    following: 289,
    joinedAt: iso(60 * 24 * 260),
  },
  hana: {
    id: 'demo-hana',
    handle: 'hana',
    displayName: 'Hana',
    bio: 'Anime nights > everything. C-Drama patience level: 40 episodes.',
    fandoms: ['anime', 'cdrama'],
    favoriteGenres: ['Fantasy', 'Action'],
    favoriteDramaIds: ['jujutsu-kaisen', 'love-between-fairy-and-devil'],
    followers: 908,
    following: 401,
    joinedAt: iso(60 * 24 * 190),
  },
};

export const userByHandle = (h: string): User =>
  Object.values(DEMO_USERS).find((u) => u.handle === h) ?? DEMO_USERS.mina!;

const emptyReactions = () => ({ loved: 0, cried: 0, screamed: 0, swooned: 0, laughed: 0, furious: 0 });

export interface DemoPost extends Post {
  __art?: number;
}

/** The feed's demonstration posts (Presentation data — never published). */
export const DEMO_POSTS: DemoPost[] = [
  {
    id: 'demo-post-1',
    type: 'discussion',
    authorId: 'demo-soojin',
    createdAt: iso(2),
    title: 'That Episode 12 monologue',
    kind: 'scene',
    body: 'The rooftop monologue in Episode 12 broke every single person in the watch room. Easily the most I’ve cried at a K-drama this year — the silence before the last line?? Masterpiece.',
    spoiler: 'episode',
    context: { dramaId: 'crash-landing-on-you', season: 1, episode: 12 },
    hashtags: ['kdrama', 'crashlanding'],
    mentions: [],
    reactions: { ...emptyReactions(), loved: 342 },
    commentCount: 89,
    saveCount: 61,
    shareCount: 24,
  },
  {
    id: 'demo-post-2',
    type: 'recommendation',
    authorId: 'demo-hana',
    createdAt: iso(14),
    title: 'If you loved Crash Landing, start Goblin',
    body: 'Same “one ordinary person changes an immortal’s whole world” energy, but funnier and with the best OST of the decade. Stay With Me still lives rent-free in my head.',
    spoiler: 'none',
    context: { dramaId: 'goblin' },
    hashtags: ['recommendation', 'goblin'],
    mentions: [],
    reactions: { ...emptyReactions(), loved: 128, swooned: 44 },
    commentCount: 27,
    saveCount: 52,
    shareCount: 11,
  },
  {
    id: 'demo-post-3',
    type: 'post',
    authorId: 'demo-jihoon',
    createdAt: iso(38),
    body: 'POV: you finally finished the finale and now every other show feels like a filler arc. The Glory spoiled me for pacing — every episode earned its ending.',
    spoiler: 'none',
    context: { dramaId: 'the-glory' },
    images: [postArt1],
    hashtags: ['theglory'],
    mentions: [],
    reactions: { ...emptyReactions(), loved: 96, screamed: 12 },
    commentCount: 18,
    saveCount: 23,
    shareCount: 6,
  },
  {
    id: 'demo-post-4',
    type: 'reaction',
    authorId: 'demo-mina',
    createdAt: iso(65),
    body: 'Episode 8 of Business Proposal had me pausing every two minutes just to breathe. Comedy peaked here.',
    spoiler: 'none',
    context: { dramaId: 'business-proposal', season: 1, episode: 8 },
    hashtags: ['businessproposal'],
    mentions: [],
    reactions: { ...emptyReactions(), laughed: 74, loved: 31 },
    commentCount: 9,
    saveCount: 14,
    shareCount: 3,
  },
];

/** The post the tour focuses on (feed reaction → comments scene). */
export const FOCUS_POST = DEMO_POSTS[0]!;

/** Comments on the focus post — the community conversation the viewer reads and joins. */
export const DEMO_COMMENTS: Comment[] = [
  {
    id: 'demo-c1',
    postId: 'demo-post-1',
    authorId: 'demo-jihoon',
    createdAt: iso(1),
    body: 'The silence before the last line did more than most monologues. I had to put my phone down.',
    spoiler: 'none',
    reactions: { ...emptyReactions(), loved: 42 },
  },
  {
    id: 'demo-c2',
    postId: 'demo-post-1',
    authorId: 'demo-hana',
    createdAt: iso(1),
    body: 'Watched it twice — once for the plot, once just for the cinematography of that scene.',
    spoiler: 'none',
    reactions: { ...emptyReactions(), loved: 28, swooned: 9 },
  },
  {
    id: 'demo-c3',
    postId: 'demo-post-1',
    authorId: 'demo-soojin',
    parentId: 'demo-c1',
    replyToUserId: 'demo-jihoon',
    createdAt: iso(0),
    body: 'RIGHT? The director held that shot for so long and it paid off completely.',
    spoiler: 'none',
    reactions: { ...emptyReactions(), loved: 15 },
  },
];

/** The comment the simulated member types and posts. */
export const NEW_COMMENT_TEXT =
  'Just rewatched it with the reaction thread — somehow even better with company. 🥹';

/** Direct-message thread with @soojin (scene 09). */
export interface DemoMessage {
  id: string;
  mine: boolean;
  body?: string;
  art?: number;
  createdAt: string;
}

export const DEMO_THREAD: DemoMessage[] = [
  { id: 'dm-1', mine: false, body: 'Did you see the Episode 12 thread? The whole feed is crying 😭', createdAt: iso(22) },
  { id: 'dm-2', mine: true, body: 'Reading it now — your comment made me laugh out loud', createdAt: iso(20) },
  { id: 'dm-3', mine: false, art: postArt2, body: 'Posting my reaction edit tonight', createdAt: iso(18) },
];

export const DM_OUTGOING_TEXT = 'Joining the watch party at 8 — save me a seat 🎬';
export const DM_REPLY_TEXT = 'Perfect! I’ll bring the theories, you bring the snacks 🍿';

/** Activity / notifications (scene 09). */
export interface DemoNotification {
  id: string;
  icon: 'heart' | 'chatbubble' | 'person-add' | 'sparkles';
  title: string;
  body: string;
  time: string;
  unread: boolean;
  group: 'social' | 'drama' | 'mentions' | 'system';
}

export const DEMO_NOTIFICATIONS: DemoNotification[] = [
  {
    id: 'n-1',
    icon: 'heart',
    title: 'Soojin reacted to your post',
    body: '“Episode 8 of Business Proposal had me pausing every two minutes…”',
    time: '2m',
    unread: true,
    group: 'social',
  },
  {
    id: 'n-2',
    icon: 'chatbubble',
    title: 'Jihoon replied to your comment',
    body: '“The silence before the last line did more than most monologues.”',
    time: '18m',
    unread: true,
    group: 'social',
  },
  {
    id: 'n-3',
    icon: 'person-add',
    title: 'Hana started following you',
    body: 'You both love Fantasy & Anime',
    time: '1h',
    unread: false,
    group: 'social',
  },
  {
    id: 'n-4',
    icon: 'sparkles',
    title: 'Welcome to Hallyu',
    body: 'Your spoiler shields are on and your feed is warming up.',
    time: '1d',
    unread: false,
    group: 'system',
  },
];

/** Nari's representative answer (scene 10) — factual, spoiler-safe. */
export const NARI_QUESTION = 'How many episodes does Goblin have, and who sings Stay With Me?';
export const NARI_ANSWER =
  'Goblin (2016) runs 16 episodes in a single season. “Stay With Me” is its iconic duet OST by Punch and EXO’s Chanyeol — it opens the show and still gives chills. Want me to track your progress and shield spoilers past Episode 12?';

/** The tour's demonstration registration identity (visual only — never submitted). */
export const DEMO_SIGNUP = {
  name: 'Mina Park',
  email: 'mina@hallyu.app',
  password: '••••••••••',
};

/** The post the simulated member composes (scene 05). */
export const COMPOSED_POST_TEXT =
  'That rooftop monologue in Episode 12 deserves every award. Who else is still not okay? 😭';

/** Studio subtitle the member types (scene 10). */
export const STUDIO_SUBTITLE = 'Even if we’re apart, you’re still with me.';
