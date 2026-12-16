import AsyncStorage from '@react-native-async-storage/async-storage';

export type MusicSource = 'audius' | 'itunes' | 'upload';

export type MusicGenre =
  | 'All'
  | 'Full Tracks'
  | 'K-Drama OST'
  | 'K-Pop'
  | 'Pop'
  | 'Afrobeats'
  | 'R&B'
  | 'Hip-Hop'
  | 'Indie'
  | 'Lo-Fi'
  | 'C-Drama OST'
  | 'Anime OST'
  | 'Favorites';

export const MUSIC_GENRES: readonly MusicGenre[] = [
  'All',
  'Full Tracks',
  'K-Drama OST',
  'K-Pop',
  'Pop',
  'Afrobeats',
  'R&B',
  'Hip-Hop',
  'Indie',
  'Lo-Fi',
  'C-Drama OST',
  'Anime OST',
  'Favorites',
] as const;

export interface OstTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  previewUrl: string;
  durationSec?: number;
  source?: MusicSource;
  genre?: string;
  fullLength?: boolean;
  isFullLength?: boolean;
  trimStartSec?: number;
  trimEndSec?: number;
}

export const OST_QUICK_MOODS: readonly { label: string; query: string; genre?: MusicGenre }[] = [
  { label: 'K-Drama OST', query: 'Korean Drama OST', genre: 'K-Drama OST' },
  { label: 'K-Pop Hits', query: 'K-Pop NewJeans BTS Stray Kids', genre: 'K-Pop' },
  { label: 'Pop Chart', query: 'Pop Hits', genre: 'Pop' },
  { label: 'Afrobeats', query: 'Afrobeats Burna Boy Wizkid Tems', genre: 'Afrobeats' },
  { label: 'R&B / Soul', query: 'Korean R&B Crush Dean', genre: 'R&B' },
  { label: 'Lo-Fi Edit', query: 'Lofi chill beats', genre: 'Lo-Fi' },
  { label: 'C-Drama OST', query: 'Chinese Drama OST', genre: 'C-Drama OST' },
  { label: 'Anime OST', query: 'Anime Opening OST', genre: 'Anime OST' },
] as const;

interface ItunesResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
  primaryGenreName?: string;
}

interface AudiusArtwork {
  '150x150'?: string;
  '480x480'?: string;
  '1000x1000'?: string;
}

interface AudiusUser {
  name?: string;
  handle?: string;
}

export interface AudiusRawTrack {
  id?: string;
  title?: string;
  genre?: string;
  duration?: number;
  artwork?: AudiusArtwork | null;
  user?: AudiusUser | null;
  is_streamable?: boolean;
}

const AUDIUS_DISCOVERY_BASE = 'https://discoveryprovider.audius.co';
const FAVORITES_KEY = 'hallyu.music.favorites.v1';
const UPLOADS_KEY = 'hallyu.music.uploads.v1';

export function formatTrackDuration(seconds: number | null | undefined): string {
  const s = typeof seconds === 'number' && Number.isFinite(seconds) ? Math.max(0, Math.round(seconds)) : 0;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function clampTrimWindow(
  durationSec: number | undefined,
  trimStartSec?: number,
  trimEndSec?: number,
): { startSec: number; endSec: number; clipDurationSec: number } {
  const total = Math.max(5, Math.round(durationSec ?? 30));
  const rawStart = typeof trimStartSec === 'number' && Number.isFinite(trimStartSec) ? trimStartSec : 0;
  const startSec = Math.max(0, Math.min(total - 3, Math.round(rawStart)));
  const rawEnd = typeof trimEndSec === 'number' && Number.isFinite(trimEndSec) ? trimEndSec : total;
  const endSec = Math.max(startSec + 3, Math.min(total, Math.round(rawEnd)));
  return {
    startSec,
    endSec,
    clipDurationSec: Math.max(3, endSec - startSec),
  };
}

export function normalizeItunesTracks(results: ItunesResult[]): OstTrack[] {
  const seen = new Set<string>();
  const out: OstTrack[] = [];
  for (const r of results) {
    if (!r?.previewUrl || !r.trackName || !r.artistName) continue;
    const id = String(r.trackId ?? `${r.trackName}-${r.artistName}`);
    if (seen.has(id)) continue;
    seen.add(id);
    const artwork = r.artworkUrl100 ? r.artworkUrl100.replace('100x100bb', '200x200bb') : undefined;
    out.push({
      id,
      title: r.trackName.trim(),
      artist: r.artistName.trim(),
      album: r.collectionName?.trim() || undefined,
      artworkUrl: artwork,
      previewUrl: r.previewUrl,
      durationSec: r.trackTimeMillis ? Math.min(30, Math.round(r.trackTimeMillis / 1000)) : 30,
      source: 'itunes',
      genre: r.primaryGenreName?.trim() || undefined,
      fullLength: false,
    });
  }
  return out;
}

export function buildAudiusStreamUrl(id: string): string {
  const cleanId = String(id).replace(/^audius:/, '').replace(/^audius_/, '');
  return `${AUDIUS_DISCOVERY_BASE}/v1/tracks/${encodeURIComponent(cleanId)}/stream`;
}

export function normalizeAudiusTracks(results: AudiusRawTrack[]): OstTrack[] {
  const seen = new Set<string>();
  const out: OstTrack[] = [];
  for (const r of results) {
    if (!r?.id || !r.title) continue;
    if (r.is_streamable === false) continue;
    const rawId = String(r.id);
    const id = rawId.startsWith('audius:') ? rawId : `audius:${rawId}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const dur = typeof r.duration === 'number' && Number.isFinite(r.duration) && r.duration > 0 ? Math.round(r.duration) : 180;
    const artwork = r.artwork?.['480x480'] || r.artwork?.['150x150'] || undefined;
    out.push({
      id,
      title: r.title.trim(),
      artist: r.user?.name?.trim() || r.user?.handle?.trim() || 'Independent Artist',
      artworkUrl: artwork,
      previewUrl: buildAudiusStreamUrl(rawId),
      durationSec: dur,
      source: 'audius',
      genre: r.genre?.trim() || 'Full Track',
      fullLength: dur > 35,
      isFullLength: dur > 35,
    });
  }
  return out;
}

export async function searchAudiusTracks(
  query: string,
  genre?: MusicGenre,
  signal?: AbortSignal,
): Promise<OstTrack[]> {
  const clean = query.trim();
  const effective =
    genre && genre !== 'All' && genre !== 'Full Tracks' && genre !== 'Favorites' && !clean.toLowerCase().includes(genre.toLowerCase())
      ? `${clean} ${genre}`.trim()
      : clean;
  const endpoint = effective
    ? `${AUDIUS_DISCOVERY_BASE}/v1/tracks/search?query=${encodeURIComponent(effective)}&limit=12`
    : `${AUDIUS_DISCOVERY_BASE}/v1/tracks/trending?limit=12`;
  const res = await fetch(endpoint, { signal });
  if (!res.ok) {
    throw new Error(`Audius search failed (HTTP ${res.status})`);
  }
  const json = (await res.json()) as { data?: AudiusRawTrack[] };
  return normalizeAudiusTracks(json.data ?? []);
}

export interface MusicSearchOptions {
  genre?: MusicGenre;
  includeFullLength?: boolean;
}

/**
 * Unified Music & Sound Library search across:
 * 1) Audius full-length streams (2–5+ min tracks across Pop, Afrobeats, R&B, Hip-Hop, Indie, Lo-Fi)
 * 2) Official Apple iTunes catalog (mainstream songs + K-Drama / C-Drama / Anime OST previews)
 */
export async function searchOstLibrary(
  query: string,
  signal?: AbortSignal,
  options: MusicSearchOptions = {},
): Promise<OstTrack[]> {
  const genre = options.genre ?? 'All';
  const includeFull = options.includeFullLength !== false;
  const baseQuery = query.trim() || (genre !== 'All' && genre !== 'Full Tracks' && genre !== 'Favorites' ? genre : 'Korean Drama OST');
  const itunesTerm =
    genre !== 'All' && genre !== 'Full Tracks' && genre !== 'Favorites' && !baseQuery.toLowerCase().includes(genre.toLowerCase())
      ? `${baseQuery} ${genre}`
      : baseQuery;

  const itunesPromise = fetch(
    `https://itunes.apple.com/search?media=music&entity=song&limit=14&term=${encodeURIComponent(itunesTerm)}`,
    { signal },
  ).then(async (res) => {
    if (!res.ok) throw new Error(`Music search failed (HTTP ${res.status})`);
    const data = (await res.json()) as { results?: ItunesResult[] };
    return normalizeItunesTracks(data.results ?? []);
  });

  const audiusPromise = includeFull
    ? searchAudiusTracks(baseQuery, genre, signal)
    : Promise.resolve<OstTrack[]>([]);

  const [audiusRes, itunesRes] = await Promise.allSettled([audiusPromise, itunesPromise]);
  const fullTracks = audiusRes.status === 'fulfilled' ? audiusRes.value : [];
  const previewTracks = itunesRes.status === 'fulfilled' ? itunesRes.value : [];

  if (genre === 'Full Tracks') {
    return fullTracks.length ? fullTracks : previewTracks;
  }

  // Interleave full-length tracks right alongside mainstream chart hits so users get both immediately.
  const merged: OstTrack[] = [];
  const maxLen = Math.max(fullTracks.length, previewTracks.length);
  for (let i = 0; i < maxLen; i += 1) {
    if (fullTracks[i]) merged.push(fullTracks[i]!);
    if (previewTracks[i]) merged.push(previewTracks[i]!);
  }

  if (merged.length === 0 && itunesRes.status === 'rejected') {
    throw itunesRes.reason instanceof Error ? itunesRes.reason : new Error('Music search unavailable');
  }
  return merged;
}

export async function searchMusicCatalog(
  query: string,
  options: { mode?: 'all' | 'full' | 'preview' | 'previews' | string; signal?: AbortSignal; genre?: MusicGenre } = {},
): Promise<OstTrack[]> {
  const genre = options.mode === 'full' ? 'Full Tracks' : options.genre;
  const includeFull = options.mode !== 'preview' && options.mode !== 'previews';
  return searchOstLibrary(query, options.signal, { genre, includeFullLength: includeFull });
}

export async function getFavoriteTracks(): Promise<OstTrack[]> {
  try {
    const raw = await AsyncStorage.getItem(FAVORITES_KEY);
    const parsed = raw ? (JSON.parse(raw) as OstTrack[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function toggleFavoriteTrack(track: OstTrack): Promise<OstTrack[]> {
  const existing = await getFavoriteTracks();
  const found = existing.some((t) => t.id === track.id);
  const next = found ? existing.filter((t) => t.id !== track.id) : [track, ...existing].slice(0, 60);
  await AsyncStorage.setItem(FAVORITES_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

export async function getCustomUploadedTracks(): Promise<OstTrack[]> {
  try {
    const raw = await AsyncStorage.getItem(UPLOADS_KEY);
    const parsed = raw ? (JSON.parse(raw) as OstTrack[]) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCustomUploadedTrack(track: OstTrack): Promise<OstTrack[]> {
  const existing = await getCustomUploadedTracks();
  const next = [track, ...existing.filter((t) => t.id !== track.id)].slice(0, 30);
  await AsyncStorage.setItem(UPLOADS_KEY, JSON.stringify(next)).catch(() => {});
  return next;
}

const OST_MARKER_RE = /\n?\[\[ost:(\{[^\n\]]+\})\]\]\s*$/;

interface CompactOstPayload {
  id: string;
  t: string;
  a: string;
  p: string;
  art?: string;
  d?: number;
  ts?: number;
  te?: number;
  g?: string;
  s?: MusicSource;
}

function isAllowedAudioUrl(url: string): boolean {
  return /^(https?:\/\/|blob:|data:|file:)/.test(url);
}

export function encodeOstMarker(track: OstTrack): string {
  const payload: CompactOstPayload = {
    id: track.id.slice(0, 48),
    t: track.title.slice(0, 80),
    a: track.artist.slice(0, 60),
    p: track.previewUrl.slice(0, 260),
    ...(track.artworkUrl ? { art: track.artworkUrl.slice(0, 260) } : {}),
    ...(typeof track.durationSec === 'number' && track.durationSec > 0 ? { d: Math.round(track.durationSec) } : {}),
    ...(typeof track.trimStartSec === 'number' && track.trimStartSec > 0 ? { ts: Math.round(track.trimStartSec) } : {}),
    ...(typeof track.trimEndSec === 'number' && track.trimEndSec > 0 ? { te: Math.round(track.trimEndSec) } : {}),
    ...(track.genre ? { g: track.genre.slice(0, 28) } : {}),
    ...(track.source ? { s: track.source } : {}),
  };
  return `[[ost:${JSON.stringify(payload)}]]`;
}

export function appendOstToBody(body: string, track: OstTrack | null | undefined): string {
  const { textWithoutOst } = extractOstFromBody(body);
  if (!track) return textWithoutOst;
  const marker = encodeOstMarker(track);
  return textWithoutOst ? `${textWithoutOst}\n${marker}` : marker;
}

export function extractOstFromBody(raw: string | null | undefined): {
  textWithoutOst: string;
  ost: OstTrack | null;
} {
  const safe = typeof raw === 'string' ? raw : '';
  const match = safe.match(OST_MARKER_RE);
  if (!match || !match[1]) {
    return { textWithoutOst: safe, ost: null };
  }
  try {
    const parsed = JSON.parse(match[1]) as Partial<CompactOstPayload>;
    if (!parsed.t || !parsed.a || !parsed.p || !isAllowedAudioUrl(parsed.p)) {
      return { textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(), ost: null };
    }
    const dur = typeof parsed.d === 'number' && parsed.d > 0 ? parsed.d : 30;
    return {
      textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(),
      ost: {
        id: parsed.id || `${parsed.t}-${parsed.a}`,
        title: parsed.t,
        artist: parsed.a,
        previewUrl: parsed.p,
        artworkUrl: parsed.art && /^https?:\/\//.test(parsed.art) ? parsed.art : undefined,
        durationSec: dur,
        trimStartSec: parsed.ts,
        trimEndSec: parsed.te,
        genre: parsed.g,
        source: parsed.s,
        fullLength: dur > 35 || parsed.s === 'audius' || parsed.s === 'upload',
      },
    };
  } catch {
    return { textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(), ost: null };
  }
}

export function serializeOstParam(track: OstTrack): string {
  return encodeURIComponent(
    JSON.stringify({
      id: track.id,
      title: track.title,
      artist: track.artist,
      previewUrl: track.previewUrl,
      artworkUrl: track.artworkUrl,
      durationSec: track.durationSec,
      trimStartSec: track.trimStartSec,
      trimEndSec: track.trimEndSec,
      genre: track.genre,
      source: track.source,
      fullLength: track.fullLength,
    }),
  );
}

export function parseOstParam(param: string | undefined): OstTrack | null {
  if (!param) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(param)) as Partial<OstTrack>;
    if (!raw.title || !raw.artist || !raw.previewUrl || !isAllowedAudioUrl(raw.previewUrl)) return null;
    const dur = typeof raw.durationSec === 'number' && raw.durationSec > 0 ? raw.durationSec : 30;
    return {
      id: raw.id || `${raw.title}-${raw.artist}`,
      title: raw.title,
      artist: raw.artist,
      previewUrl: raw.previewUrl,
      artworkUrl: raw.artworkUrl,
      durationSec: dur,
      trimStartSec: raw.trimStartSec,
      trimEndSec: raw.trimEndSec,
      genre: raw.genre,
      source: raw.source,
      fullLength: Boolean(raw.fullLength || dur > 35 || raw.source === 'audius' || raw.source === 'upload'),
    };
  } catch {
    return null;
  }
}
