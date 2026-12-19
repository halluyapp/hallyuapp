/**
 * The Hallyu worlds — now open.
 *
 * Hallyu began with four worlds (K-Dramas, C-Dramas, Anime, Hollywood). It is no longer four
 * walls: every drama industry is a world, and every genre or trope is a hub on top of them.
 * Boys Love is a hub (and a trope), not a fifth wall — a Thai BL and a Korean BL live in their
 * own worlds and share the BL hub.
 *
 * This file is the single source of truth for that vocabulary:
 *   • the worlds themselves (label, flag, blurb, tint, TMDB query)
 *   • how a catalog record is assigned to a world (`inferFormat` / `dramaFormat`)
 *   • the short labels the UI prints on chips, cards and the Content Hub
 *   • the hubs and tropes members browse by (lib/fandoms -> HUBS / TROPES)
 *
 * Nothing is rejected any more. A title with an unknown origin lands in Global instead of
 * disappearing, because "not one of four" is no longer a reason to hide a story.
 */
import { Drama, FandomId, Format, MediaType } from './model';

/** One TMDB endpoint to read a world from. Hollywood is not the only world that spans two. */
export interface FandomQuery {
  media: MediaType;
  params: Record<string, string>;
}

export interface Fandom {
  id: FandomId;
  /** Chip label, plural: "K-Dramas". */
  label: string;
  /** Card/context label, singular: "K-Drama". */
  short: string;
  flag: string;
  /** Where it comes from — used in onboarding copy. */
  home: string;
  tagline: string;
  blurb: string;
  /** Tint from constants/theme.ts's palette. */
  tint: string;
  formats: Format[];
  queries: FandomQuery[];
  /** Words a member would use about this world — search hints and empty states. */
  hints: string[];
  /** True when the world is sent to the home/trending rails. Keeps cold boot light. */
  featured?: boolean;
}

const SERIES = 'false'; // include_null_first_air_dates

export const FANDOMS: Fandom[] = [
  {
    id: 'kdrama',
    label: 'K-Dramas',
    short: 'K-Drama',
    flag: '🇰🇷',
    home: 'South Korea',
    tagline: 'Romance, revenge and the best-written families on television',
    blurb: 'Sixteen episodes, one soundtrack you will never escape, and a fandom that watches live at 2am.',
    tint: '#FB7185',
    formats: ['kdrama', 'kdrama-movie'],
    queries: [
      { media: 'tv', params: { with_origin_country: 'KR', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'ko' } },
    ],
    hints: ['slow burn', 'second lead syndrome', 'sageuk', 'chaebol'],
    featured: true,
  },
  {
    id: 'cdrama',
    label: 'C-Dramas',
    short: 'C-Drama',
    flag: '🇨🇳',
    home: 'China',
    tagline: 'Wuxia, xianxia and slow-burn romances with forty-episode patience',
    blurb: 'Historical epics, immortals, palace intrigue — and costume design that deserves its own fan account.',
    tint: '#F2B84B',
    formats: ['cdrama', 'cdrama-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'zh', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'zh' } },
    ],
    hints: ['wuxia', 'xianxia', 'historical', 'palace intrigue'],
    featured: true,
  },
  {
    id: 'anime',
    label: 'Anime',
    short: 'Anime',
    flag: '🇯🇵',
    home: 'Japan',
    tagline: 'Shōnen tournaments, slice-of-life comfort and everything in between',
    blurb: 'Seasonal simulcasts, decade-old classics and the best fight choreography in any medium.',
    tint: '#60A5FA',
    formats: ['anime', 'anime-movie'],
    queries: [
      { media: 'tv', params: { with_genres: '16', with_original_language: 'ja', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_genres: '16', with_original_language: 'ja' } },
    ],
    hints: ['shōnen', 'shoujo', 'isekai', 'slice of life'],
    featured: true,
  },
  {
    id: 'hollywood',
    label: 'Hollywood',
    short: 'Hollywood',
    flag: '🇺🇸',
    home: 'United States',
    tagline: 'Films and prestige series the whole timeline argues about',
    blurb: 'The blockbuster, the awards-season slow burn, and the show everyone starts on the same weekend.',
    tint: '#34D399',
    formats: ['hollywood-series', 'hollywood-movie'],
    queries: [
      { media: 'movie', params: { with_original_language: 'en' } },
      { media: 'tv', params: { with_original_language: 'en', include_null_first_air_dates: SERIES } },
    ],
    hints: ['blockbuster', 'prestige tv', 'awards season', 'franchise'],
    featured: true,
  },
  {
    id: 'thai',
    label: 'Thai Dramas',
    short: 'Thai',
    flag: '🇹🇭',
    home: 'Thailand',
    tagline: 'The home of modern BL, campus romance and glorious chaos',
    blurb: 'Lakorn intensity, university romances, and the BL wave that changed the whole industry.',
    tint: '#F472B6',
    formats: ['thai-drama', 'thai-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'th', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'th' } },
    ],
    hints: ['BL', 'lakorn', 'university', 'enemies to lovers'],
    featured: true,
  },
  {
    id: 'japanese',
    label: 'J-Dramas',
    short: 'J-Drama',
    flag: '🇯🇵',
    home: 'Japan',
    tagline: 'Quiet workplace stories, midnight comfort shows and live-action BL',
    blurb: 'Short seasons, sharp writing, and a tone no other industry gets right.',
    tint: '#A78BFA',
    formats: ['japanese-drama', 'japanese-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'ja', without_genres: '16', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'ja', without_genres: '16' } },
    ],
    hints: ['office romance', 'midnight drama', 'BL', 'slice of life'],
    featured: true,
  },
  {
    id: 'taiwanese',
    label: 'Taiwanese',
    short: 'Taiwanese',
    flag: '🇹🇼',
    home: 'Taiwan',
    tagline: 'HIStory, campus love and the BL boom that started it all',
    blurb: 'Short, warm seasons and the dramas that built the modern BL audience.',
    tint: '#38BDF8',
    formats: ['taiwanese-drama', 'taiwanese-movie'],
    queries: [
      { media: 'tv', params: { with_origin_country: 'TW', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_origin_country: 'TW', with_original_language: 'zh' } },
    ],
    hints: ['HIStory', 'BL', 'campus', 'time travel'],
  },
  {
    id: 'philippine',
    label: 'Pinoy',
    short: 'Pinoy',
    flag: '🇵🇭',
    home: 'Philippines',
    tagline: 'Teleserye drama, BL romance and the loudest fandoms online',
    blurb: 'Long-running teleseryes, musical romance and a fandom that trends every night.',
    tint: '#FBBF24',
    formats: ['philippine-drama', 'philippine-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'tl', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'tl' } },
    ],
    hints: ['teleserye', 'BL', 'romance', 'family'],
  },
  {
    id: 'indian',
    label: 'Indian',
    short: 'Indian',
    flag: '🇮🇳',
    home: 'India',
    tagline: 'Film-scale series, family sagas and a dozen languages',
    blurb: 'Hindi, Tamil, Telugu and more — epics, thrillers and the biggest streaming audience on earth.',
    tint: '#FB923C',
    formats: ['indian-series', 'indian-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'hi', include_null_first_air_dates: SERIES } },
      { media: 'tv', params: { with_original_language: 'ta', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'hi' } },
      { media: 'movie', params: { with_original_language: 'ta' } },
    ],
    hints: ['family saga', 'thriller', 'romance', 'mythology'],
  },
  {
    id: 'turkish',
    label: 'Turkish',
    short: 'Turkish',
    flag: '🇹🇷',
    home: 'Türkiye',
    tagline: 'Slow-burn romance, powerful families and cliffhangers that travel',
    blurb: 'Two-hour episodes, unforgettable leads, and the most-watched dramas outside Asia.',
    tint: '#22D3EE',
    formats: ['turkish-drama', 'turkish-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'tr', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'tr' } },
    ],
    hints: ['romance', 'family', 'revenge', 'slow burn'],
  },
  {
    id: 'latin',
    label: 'Latin',
    short: 'Latin',
    flag: '🌎',
    home: 'Latin America & Spain',
    tagline: 'Telenovela heart, streaming-era edge',
    blurb: 'Passion, revenge and remakes that run for a hundred episodes and still leave you wanting more.',
    tint: '#F87171',
    formats: ['latin-drama', 'latin-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'es', include_null_first_air_dates: SERIES } },
      { media: 'tv', params: { with_original_language: 'pt', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'es' } },
      { media: 'movie', params: { with_original_language: 'pt' } },
    ],
    hints: ['telenovela', 'romance', 'revenge', 'family'],
  },
  {
    id: 'european',
    label: 'European',
    short: 'European',
    flag: '🇪🇺',
    home: 'Europe',
    tagline: 'Nordic noir, French romance and everything in between',
    blurb: 'Tight seasons, cold landscapes and crime writing that other industries keep remaking.',
    tint: '#94A3B8',
    formats: ['european-series', 'european-movie'],
    queries: [
      { media: 'tv', params: { with_original_language: 'fr', include_null_first_air_dates: SERIES } },
      { media: 'tv', params: { with_original_language: 'de', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { with_original_language: 'fr' } },
      { media: 'movie', params: { with_original_language: 'de' } },
    ],
    hints: ['nordic noir', 'crime', 'romance', 'historical'],
  },
  {
    id: 'international',
    label: 'Global',
    short: 'Global',
    flag: '🌍',
    home: 'Everywhere else',
    tagline: 'Every story Hallyu can find, from every country',
    blurb: 'The open shelf: titles from anywhere that do not fit a single industry yet.',
    tint: '#C084FC',
    formats: ['intl-series', 'intl-movie'],
    queries: [
      { media: 'tv', params: { sort_by: 'popularity.desc', include_null_first_air_dates: SERIES } },
      { media: 'movie', params: { sort_by: 'popularity.desc' } },
    ],
    hints: ['world cinema', 'new voices', 'festival', 'hidden gem'],
  },
];

export const FANDOM_IDS: FandomId[] = FANDOMS.map((f) => f.id);

/** Worlds that feed home rails, so cold boot never fans out to thirteen catalog calls. */
export const FEATURED_FANDOMS: Fandom[] = FANDOMS.filter((f) => f.featured);

const BY_ID = new Map<FandomId, Fandom>(FANDOMS.map((f) => [f.id, f]));

export function fandomById(id: FandomId): Fandom {
  return BY_ID.get(id) ?? FANDOMS[0]!;
}

export const isFandomId = (x: unknown): x is FandomId => typeof x === 'string' && BY_ID.has(x as FandomId);

/** Normalise an arbitrary list (imported profile JSON, deep links) into real world ids. */
export function toFandoms(ids: unknown): FandomId[] {
  if (!Array.isArray(ids)) return [];
  return FANDOM_IDS.filter((id) => ids.includes(id));
}

export function fandomsOf(ids: FandomId[]): Fandom[] {
  return ids.map(fandomById);
}

/** "Anime · K-Drama" — the one-line identity printed on profiles and posts. */
export function fandomLine(ids: FandomId[]): string {
  return ids.map((id) => fandomById(id).short).join(' · ');
}

// -----------------------------------------------------------------------------------------------
// Hubs and tropes — how members browse across worlds
// -----------------------------------------------------------------------------------------------

export interface Hub {
  id: string;
  label: string;
  blurb: string;
  /** Search words used when the catalog has no genre id for this hub. */
  query: string;
  /** Catalog genre names that also belong to the hub. */
  genres: string[];
  tint: string;
  /** True for hubs that belong in the first row of Explore. */
  primary?: boolean;
}

/**
 * Hubs are cross-world shelves. BL is the flagship: a Thai BL, a Korean BL and a Japanese BL
 * all appear here, and each keeps its own world label.
 */
export const HUBS: Hub[] = [
  {
    id: 'bl',
    label: 'Boys Love',
    blurb: 'Every BL, from every industry — Thai, Korean, Japanese, Taiwanese, Pinoy and more.',
    query: 'boys love',
    genres: ['Romance'],
    tint: '#38BDF8',
    primary: true,
  },
  {
    id: 'gl',
    label: 'Girls Love',
    blurb: 'GL and sapphic romance across every world.',
    query: 'girls love',
    genres: ['Romance'],
    tint: '#F472B6',
    primary: true,
  },
  { id: 'romance', label: 'Romance', blurb: 'Slow burns, second chances and first loves.', query: 'romance', genres: ['Romance'], tint: '#FB7185', primary: true },
  { id: 'thriller', label: 'Thriller', blurb: 'Tension you can feel in your shoulders.', query: 'thriller', genres: ['Thriller', 'Mystery'], tint: '#F59E0B', primary: true },
  { id: 'historical', label: 'Historical', blurb: 'Sageuk, wuxia, period pieces and palace politics.', query: 'historical', genres: ['Historical'], tint: '#D97706', primary: true },
  { id: 'revenge', label: 'Revenge', blurb: 'Patient plans and beautiful payback.', query: 'revenge', genres: ['Thriller', 'Melodrama'], tint: '#EF4444' },
  { id: 'fantasy', label: 'Fantasy', blurb: 'Immortals, magic systems and other worlds.', query: 'fantasy', genres: ['Fantasy'], tint: '#A78BFA' },
  { id: 'isekai', label: 'Isekai', blurb: 'Another world, another life.', query: 'isekai', genres: ['Fantasy', 'Animation'], tint: '#818CF8' },
  { id: 'crime', label: 'Crime', blurb: 'Detectives, cartels and cold cases.', query: 'crime', genres: ['Crime'], tint: '#64748B' },
  { id: 'school', label: 'School', blurb: 'Campus love, cliques and growing up.', query: 'school', genres: ['Slice of life', 'Comedy'], tint: '#34D399' },
  { id: 'medical', label: 'Medical', blurb: 'Hospital romance and high-stakes saves.', query: 'medical', genres: ['Medical'], tint: '#22D3EE' },
  { id: 'comedy', label: 'Comedy', blurb: 'Comfort watches and chaotic ensembles.', query: 'comedy', genres: ['Comedy'], tint: '#FBBF24' },
];

export function hubById(id: string): Hub | undefined {
  const key = decodeURIComponent(id ?? '').toLowerCase();
  return HUBS.find((h) => h.id === key) ?? HUBS.find((h) => h.label.toLowerCase() === key);
}

/** Trope vocabulary — used by onboarding, Explore filters and post tagging. */
export const TROPES = [
  'Boys Love',
  'Girls Love',
  'Enemies to lovers',
  'Friends to lovers',
  'Second chance',
  'Slow burn',
  'Love triangle',
  'Contract marriage',
  'Fake dating',
  'Found family',
  'Time travel',
  'Reincarnation',
  'Revenge',
  'Chaebol',
  'Office romance',
  'School life',
  'Historical',
  'Fantasy',
  'Isekai',
  'Melodrama',
  'Mystery',
  'Crime',
  'Medical',
  'Legal',
  'Family',
  'Action',
  'Comedy',
  'Thriller',
  'Romance',
  'Slice of life',
] as const;

// -----------------------------------------------------------------------------------------------
// Format inference
// -----------------------------------------------------------------------------------------------

const CHINESE_LANGUAGES = new Set(['zh', 'cn', 'yue', 'nan', 'bo', 'wuu']);
const CHINESE_COUNTRIES = new Set(['CN', 'TW', 'HK']);
  const WESTERN_COUNTRIES = new Set(['US', 'GB', 'CA', 'AU', 'NZ', 'IE']);
const LATIN_COUNTRIES = new Set(['MX', 'BR', 'AR', 'CO', 'CL', 'PE', 'VE', 'ES', 'PT', 'UY', 'EC']);
const LATIN_LANGUAGES = new Set(['es', 'pt', 'qu', 'gn']);
const EUROPEAN_LANGUAGES = new Set(['fr', 'de', 'it', 'nl', 'sv', 'da', 'no', 'fi', 'pl', 'ru', 'el', 'cs', 'hu', 'ro', 'uk', 'ca', 'eu', 'gl', 'hr', 'sr', 'bg', 'sk', 'sl', 'et', 'lv', 'lt', 'is', 'mt', 'sq', 'mk', 'bs', 'be']);
const INDIAN_LANGUAGES = new Set(['hi', 'ta', 'te', 'ml', 'bn', 'kn', 'mr', 'gu', 'pa', 'ur', 'or', 'as']);

/**
 * Authoritative world classification. Every title now gets a home: the old "reject anything that
 * is not one of four" behaviour deleted real shows from the catalog. Unknown origins fall back to
 * Global instead of null.
 */
export function classifyWorldFormat(input: {
  media: MediaType;
  language?: string;
  countries?: string[];
  genres?: string[];
}): Format | null {
  const lang = (input.language ?? '').trim().toLowerCase();
  const countries = (input.countries ?? []).map((c) => c.trim().toUpperCase()).filter(Boolean);
  const genres = input.genres ?? [];
  const hasCountry = (set: Set<string>) => countries.some((c) => set.has(c));
  const isAnimated = genres.some((g) => g.toLowerCase() === 'animation');
  const movie = input.media === 'movie';

  if (lang === 'ko' || countries.includes('KR')) return movie ? 'kdrama-movie' : 'kdrama';
  if (lang === 'th' || countries.includes('TH')) return movie ? 'thai-movie' : 'thai-drama';
  if (lang === 'tl' || lang === 'fil' || countries.includes('PH')) return movie ? 'philippine-movie' : 'philippine-drama';
  if (lang === 'tr' || countries.includes('TR')) return movie ? 'turkish-movie' : 'turkish-drama';
  if (INDIAN_LANGUAGES.has(lang) || countries.includes('IN')) return movie ? 'indian-movie' : 'indian-series';
  if (CHINESE_LANGUAGES.has(lang) || hasCountry(CHINESE_COUNTRIES)) {
    if (countries.includes('TW')) return movie ? 'taiwanese-movie' : 'taiwanese-drama';
    return movie ? 'cdrama-movie' : 'cdrama';
  }
  // English wins over a co-production country (a US/JP English film is a Hollywood film).
  if (lang === 'en') return movie ? 'hollywood-movie' : 'hollywood-series';
  if (lang === 'ja' || countries.includes('JP')) {
    if (isAnimated) return movie ? 'anime-movie' : 'anime';
    return movie ? 'japanese-movie' : 'japanese-drama';
  }
  if (LATIN_LANGUAGES.has(lang) || hasCountry(LATIN_COUNTRIES)) return movie ? 'latin-movie' : 'latin-drama';
  if (hasCountry(WESTERN_COUNTRIES)) {
    return movie ? 'hollywood-movie' : 'hollywood-series';
  }
  if (EUROPEAN_LANGUAGES.has(lang) || hasCountry(new Set(['FR', 'DE', 'IT', 'NL', 'SE', 'DK', 'NO', 'FI', 'PL', 'RU', 'GR', 'CZ', 'HU', 'RO', 'UA', 'BE', 'AT', 'CH', 'PT']))) {
    return movie ? 'european-movie' : 'european-series';
  }
  return null;
}

/**
 * True when a record's stored world label contradicts its own facts — a live-action Japanese show
 * filed under Anime, or a Tamil/Spanish title filed under Hollywood. These were real live-DB bugs.
 */
export function isMislabelledWorld(d: Pick<Drama, 'mediaType' | 'format' | 'originalLanguage' | 'region' | 'genres'>): boolean {
  if (!d.format) return false;
  const lang = (d.originalLanguage ?? '').toLowerCase();
  const region = (d.region ?? '').toUpperCase();
  if (d.format === 'anime' || d.format === 'anime-movie') {
    return !d.genres.some((g) => g.toLowerCase() === 'animation');
  }
  if (d.format === 'hollywood-movie' || d.format === 'hollywood-series') {
    const western = new Set(['US', 'GB', 'CA', 'AU', 'NZ', 'IE']);
    return Boolean(lang) && lang !== 'en' && !western.has(region);
  }
  return false;
}

/** A record with its world label corrected from its own facts (language, country, genres). */
export function reconcileWorldFormat<T extends Pick<Drama, 'mediaType' | 'format' | 'originalLanguage' | 'region' | 'genres'>>(d: T): T {
  if (!isMislabelledWorld(d)) return d;
  return {
    ...d,
    format: inferFormat({
      media: d.mediaType ?? 'tv',
      language: d.originalLanguage,
      countries: d.region ? [d.region] : undefined,
      genres: d.genres,
    }),
  };
}

/**
 * True when a catalog record belongs to Hallyu. Open catalog: every world is welcome — only
 * records whose world label contradicts their facts are held back (call reconcileWorldFormat
 * first to re-file them instead of dropping them).
 */
export function isValidWorldDrama(d: Pick<Drama, 'mediaType' | 'format' | 'originalLanguage' | 'region' | 'genres'>): boolean {
  if (isMislabelledWorld(d)) return false;
  return Boolean(d.format) || Boolean(d.originalLanguage) || Boolean(d.region) || d.genres.length > 0;
}

/**
 * World format for a record. Unknown origins land in Global — never dropped, never mislabelled
 * as Hollywood (which used to file Turkish and Indian titles under a US flag).
 */
export function inferFormat(input: { media: MediaType; language?: string; countries?: string[]; genres?: string[] }): Format {
  return classifyWorldFormat(input) ?? (input.media === 'movie' ? 'intl-movie' : 'intl-series');
}

/** A record's world, including local records that predate the format field. */
export function dramaFormat(d: Drama): Format {
  if (d.format) return d.format;
  return inferFormat({
    media: d.mediaType ?? 'tv',
    language: d.originalLanguage,
    countries: d.region ? [d.region] : undefined,
    genres: d.genres,
  });
}

const FORMAT_TO_FANDOM: Record<Format, FandomId> = {
  kdrama: 'kdrama',
  'kdrama-movie': 'kdrama',
  cdrama: 'cdrama',
  'cdrama-movie': 'cdrama',
  anime: 'anime',
  'anime-movie': 'anime',
  'hollywood-series': 'hollywood',
  'hollywood-movie': 'hollywood',
  'thai-drama': 'thai',
  'thai-movie': 'thai',
  'japanese-drama': 'japanese',
  'japanese-movie': 'japanese',
  'taiwanese-drama': 'taiwanese',
  'taiwanese-movie': 'taiwanese',
  'philippine-drama': 'philippine',
  'philippine-movie': 'philippine',
  'indian-series': 'indian',
  'indian-movie': 'indian',
  'turkish-drama': 'turkish',
  'turkish-movie': 'turkish',
  'latin-drama': 'latin',
  'latin-movie': 'latin',
  'european-series': 'european',
  'european-movie': 'european',
  'intl-series': 'international',
  'intl-movie': 'international',
};

export function formatFandom(format: Format): FandomId {
  return FORMAT_TO_FANDOM[format] ?? 'international';
}

export function worldToFormat(world: string, mediaType: MediaType = 'tv'): Format {
  switch (world) {
    case 'kdrama':
      return mediaType === 'movie' ? 'kdrama-movie' : 'kdrama';
    case 'cdrama':
      return mediaType === 'movie' ? 'cdrama-movie' : 'cdrama';
    case 'anime':
      return mediaType === 'movie' ? 'anime-movie' : 'anime';
    case 'hollywood':
      return mediaType === 'movie' ? 'hollywood-movie' : 'hollywood-series';
    case 'thai':
      return mediaType === 'movie' ? 'thai-movie' : 'thai-drama';
    case 'japanese':
      return mediaType === 'movie' ? 'japanese-movie' : 'japanese-drama';
    case 'taiwanese':
      return mediaType === 'movie' ? 'taiwanese-movie' : 'taiwanese-drama';
    case 'philippine':
      return mediaType === 'movie' ? 'philippine-movie' : 'philippine-drama';
    case 'indian':
      return mediaType === 'movie' ? 'indian-movie' : 'indian-series';
    case 'turkish':
      return mediaType === 'movie' ? 'turkish-movie' : 'turkish-drama';
    case 'latin':
      return mediaType === 'movie' ? 'latin-movie' : 'latin-drama';
    case 'european':
      return mediaType === 'movie' ? 'european-movie' : 'european-series';
    case 'international':
    default:
      return mediaType === 'movie' ? 'intl-movie' : 'intl-series';
  }
}

/** The world a record lives in. */
export function dramaFandom(d: Drama): Fandom {
  return fandomById(formatFandom(dramaFormat(d)));
}

export function formatFandomOf(d: Drama): FandomId {
  return formatFandom(dramaFormat(d));
}

/** True when the record belongs to one of the viewer's worlds (empty selection = everything). */
export function inWorlds(d: Drama, worlds: FandomId[]): boolean {
  return worlds.length === 0 || worlds.includes(formatFandomOf(d));
}

// -----------------------------------------------------------------------------------------------
// Labels
// -----------------------------------------------------------------------------------------------

const FORMAT_LABEL: Record<Format, string> = {
  kdrama: 'K-Drama',
  'kdrama-movie': 'K-Movie',
  cdrama: 'C-Drama',
  'cdrama-movie': 'C-Movie',
  anime: 'Anime',
  'anime-movie': 'Anime film',
  'hollywood-series': 'Series',
  'hollywood-movie': 'Film',
  'thai-drama': 'Thai',
  'thai-movie': 'Thai film',
  'japanese-drama': 'J-Drama',
  'japanese-movie': 'J-Movie',
  'taiwanese-drama': 'Taiwanese',
  'taiwanese-movie': 'Taiwanese film',
  'philippine-drama': 'Pinoy',
  'philippine-movie': 'Pinoy film',
  'indian-series': 'Indian',
  'indian-movie': 'Indian film',
  'turkish-drama': 'Turkish',
  'turkish-movie': 'Turkish film',
  'latin-drama': 'Latin',
  'latin-movie': 'Latin film',
  'european-series': 'European',
  'european-movie': 'European film',
  'intl-series': 'Global',
  'intl-movie': 'Global film',
};

/** "K-Drama", "C-Drama", "Anime", "Series", "Film", "Thai", … */
export function formatLabel(format: Format): string {
  return FORMAT_LABEL[format];
}

export function dramaLabel(d: Drama): string {
  return formatLabel(dramaFormat(d));
}

/** A film has no episode list; a series does. Media type is the reliable signal. */
export const isFilm = (d: Drama): boolean =>
  (d.mediaType ?? (dramaFormat(d).endsWith('-movie') ? 'movie' : 'tv')) === 'movie';

/** "2h 18m" / "68 min" — films and episodes each have a runtime. */
export function runtimeLabel(minutes?: number): string | undefined {
  if (!minutes) return undefined;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${m ? `${m}m` : ''}`.trim() : `${m} min`;
}

/**
 * The context line a post carries, e.g. "Anime · Frieren: Beyond Journey's End" or
 * "K-Drama · Goblin · Episode 8". Tapping it opens the Content Hub.
 */
export function contentContext(d: Drama, episode?: number): string {
  const where = `${dramaLabel(d)} · ${d.title}`;
  return episode ? `${where} · Episode ${episode}` : where;
}
