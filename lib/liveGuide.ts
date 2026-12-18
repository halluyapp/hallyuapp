/**
 * Pure domain logic & route registry for Hallyu's visible screen-by-screen typewriter guide.
 *
 * Trigger rules:
 *  - Automatically activates after onboarding/sign-up, on first authenticated session,
 *    or when a member returns after `INACTIVITY_RETRIGGER_MS` (14+ days).
 *  - Tracks seen screens so each screen explains itself with a bold spotlight + typewriter
 *    card the moment the user visits it, until all core screens are toured or user ends guide.
 *  - Manual "Replay Screen Guide" resets screen completion and turns active mode back on.
 */

export const INACTIVITY_RETRIGGER_DAYS = 14;
export const INACTIVITY_RETRIGGER_MS = INACTIVITY_RETRIGGER_DAYS * 24 * 60 * 60 * 1000;

export type GuideScreenKey =
  | 'home'
  | 'explore'
  | 'shorts'
  | 'awards'
  | 'create'
  | 'messages'
  | 'activity'
  | 'you';

export interface GuideScreenStep {
  id: string;
  spotlightTarget: string;
  title: string;
  typewriterText: string;
  highlightBadge: string;
  accentColor: string;
}

export interface GuideScreenDefinition {
  screen: GuideScreenKey;
  screenLabel: string;
  icon: string;
  steps: readonly GuideScreenStep[];
}

export const GUIDE_SCREENS: Record<GuideScreenKey, GuideScreenDefinition> = {
  home: {
    screen: 'home',
    screenLabel: 'Home Feed',
    icon: 'home-outline',
    steps: [
      {
        id: 'home-feed',
        spotlightTarget: 'Timeline & Live Strip',
        title: 'This is the Home page',
        typewriterText:
          'Member thoughts, reviews, episode reactions, and Live Watch Parties land here first. Spoiler Shield blurs unread episodes automatically.',
        highlightBadge: 'HOME PAGE · SOCIAL FEED',
        accentColor: '#E11D48',
      },
      {
        id: 'home-filters',
        spotlightTarget: 'Worlds & Filter Pills',
        title: 'Switch worlds anytime',
        typewriterText:
          'Tap the filter bar at the top to focus on K-Drama, C-Drama, Anime, or specific genres whenever you want.',
        highlightBadge: 'FEED FILTERS',
        accentColor: '#FB7185',
      },
    ],
  },
  explore: {
    screen: 'explore',
    screenLabel: 'Explore',
    icon: 'compass-outline',
    steps: [
      {
        id: 'explore-discover',
        spotlightTarget: 'Catalog & Search Bar',
        title: 'This is the Explore page',
        typewriterText:
          'Search every K-Drama, C-Drama, Anime, and Movie, browse airing calendars, and track episodes safely without spoilers.',
        highlightBadge: 'EXPLORE PAGE · DISCOVERY',
        accentColor: '#38BDF8',
      },
    ],
  },
  shorts: {
    screen: 'shorts',
    screenLabel: 'Shorts',
    icon: 'play-circle-outline',
    steps: [
      {
        id: 'shorts-reel',
        spotlightTarget: 'Vertical Player & Quick Save',
        title: 'This is the Shorts theater',
        typewriterText:
          'Swipe vertically through fan edits and OST highlights. Tap Share or Download anytime for instant X-speed saving.',
        highlightBadge: 'SHORTS · VERTICAL VIDEO',
        accentColor: '#F43F5E',
      },
    ],
  },
  awards: {
    screen: 'awards',
    screenLabel: 'Hallyu Awards 2026',
    icon: 'trophy-outline',
    steps: [
      {
        id: 'awards-ballot',
        spotlightTarget: 'Official Ballot & 4 Worlds',
        title: 'Welcome to Hallyu Awards 2026',
        typewriterText:
          'Choose your ballot world, cast one daily vote per category, and unlock the live percentage race immediately.',
        highlightBadge: 'OFFICIAL EVENT · 2026',
        accentColor: '#D9B25F',
      },
      {
        id: 'awards-ads',
        spotlightTarget: 'Ceremony & Official Motion Ads',
        title: 'Watch Ceremony & Promo Ads',
        typewriterText:
          'Open Ceremony for live countdowns, or tap Official Motion Ads to watch and download voiced promo reels.',
        highlightBadge: 'MOTION ADS & CEREMONY',
        accentColor: '#F3D58C',
      },
    ],
  },
  create: {
    screen: 'create',
    screenLabel: 'Hallyu Studio',
    icon: 'videocam-outline',
    steps: [
      {
        id: 'create-studio',
        spotlightTarget: 'Timeline, Subtitles & Music',
        title: 'This is Hallyu Cut Studio',
        typewriterText:
          'Stack photos, clips, title cards, LUT grades, speed ramps, music, and yellow K-Drama subtitles, then export straight to MP4.',
        highlightBadge: 'CREATOR STUDIO',
        accentColor: '#FACC15',
      },
    ],
  },
  messages: {
    screen: 'messages',
    screenLabel: 'Messages & Nari',
    icon: 'chatbubbles-outline',
    steps: [
      {
        id: 'messages-nari',
        spotlightTarget: 'Inbox & Nari AI Companion',
        title: 'Messages & Nari AI',
        typewriterText:
          'Chat privately with friends or ask Nari to recommend shows, recap episodes safely, or build a beat-cut edit for you.',
        highlightBadge: 'DMS & NARI',
        accentColor: '#A78BFA',
      },
    ],
  },
  activity: {
    screen: 'activity',
    screenLabel: 'Activity',
    icon: 'notifications-outline',
    steps: [
      {
        id: 'activity-alerts',
        spotlightTarget: 'Replies & Episode Drops',
        title: 'This is your Activity inbox',
        typewriterText:
          'Replies, likes, follows, and new episode alerts from shows you follow gather right here in real time.',
        highlightBadge: 'ACTIVITY & ALERTS',
        accentColor: '#34D399',
      },
    ],
  },
  you: {
    screen: 'you',
    screenLabel: 'Your Profile',
    icon: 'person-circle-outline',
    steps: [
      {
        id: 'you-profile',
        spotlightTarget: 'Watchlist, Shelf & Settings',
        title: 'This is your Profile page',
        typewriterText:
          'Your watchlist progress, diary, saved media, verification seal, and Settings all live here synced across devices.',
        highlightBadge: 'PROFILE & SETTINGS',
        accentColor: '#FB923C',
      },
    ],
  },
};

export function resolveGuideScreenFromPathname(pathname: string | null | undefined): GuideScreenKey | null {
  if (!pathname) return null;
  const clean = pathname.split('?')[0]!.replace(/\/+$/, '') || '/';
  if (clean === '/' || clean === '/index' || clean === '/(tabs)' || clean === '/(tabs)/index') return 'home';
  if (clean.startsWith('/(tabs)/explore') || clean === '/explore') return 'explore';
  if (clean.startsWith('/shorts')) return 'shorts';
  if (clean.startsWith('/awards')) return 'awards';
  if (clean.startsWith('/studio') || clean === '/cut' || clean.startsWith('/create')) return 'create';
  if (clean.startsWith('/messages') || clean.startsWith('/nari')) return 'messages';
  if (clean.startsWith('/(tabs)/activity') || clean === '/activity' || clean === '/notifications') return 'activity';
  if (clean.startsWith('/(tabs)/you') || clean === '/you' || clean.startsWith('/settings')) return 'you';
  return null;
}

export interface LiveGuideState {
  active: boolean;
  muted: boolean;
  seenScreens: GuideScreenKey[];
  lastActiveAtMs: number;
  pendingReason: 'signup' | 'returning' | 'manual' | null;
}

export const INITIAL_LIVE_GUIDE_STATE: LiveGuideState = {
  active: false,
  muted: false,
  seenScreens: [],
  lastActiveAtMs: 0,
  pendingReason: null,
};

export function evaluateGuideActivation(
  state: LiveGuideState,
  opts: {
    nowMs: number;
    isOnboardingFinished: boolean;
    justCompletedOnboardingOrSignUp?: boolean;
    manualReplay?: boolean;
  },
): LiveGuideState {
  if (opts.manualReplay) {
    return {
      ...state,
      active: true,
      seenScreens: [],
      lastActiveAtMs: opts.nowMs,
      pendingReason: 'manual',
    };
  }
  if (!opts.isOnboardingFinished) {
    return state;
  }
  if (opts.justCompletedOnboardingOrSignUp) {
    return {
      ...state,
      active: true,
      seenScreens: [],
      lastActiveAtMs: opts.nowMs,
      pendingReason: 'signup',
    };
  }
  if (state.lastActiveAtMs > 0 && opts.nowMs - state.lastActiveAtMs >= INACTIVITY_RETRIGGER_MS) {
    return {
      ...state,
      active: true,
      seenScreens: [],
      lastActiveAtMs: opts.nowMs,
      pendingReason: 'returning',
    };
  }
  return {
    ...state,
    lastActiveAtMs: opts.nowMs,
  };
}

export function markGuideScreenSeen(state: LiveGuideState, screen: GuideScreenKey): LiveGuideState {
  if (state.seenScreens.includes(screen)) return state;
  const nextSeen = [...state.seenScreens, screen];
  return {
    ...state,
    seenScreens: nextSeen,
  };
}

export function dismissLiveGuide(state: LiveGuideState): LiveGuideState {
  return {
    ...state,
    active: false,
    pendingReason: null,
  };
}
