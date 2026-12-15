export type OstSourceKind = 'audius' | 'itunes' | 'local';

export interface OstTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  previewUrl: string;
  durationSec?: number;
  source?: OstSourceKind;
  isFullLength?: boolean;
  license?: string;
}

export const OST_QUICK_MOODS: readonly { label: string; query: string }[] = [
  { label: 'K-Drama OST', query: 'Korean Drama OST' },
  { label: 'Romantic Ballad', query: 'romantic piano ballad instrumental' },
  { label: 'Cinematic Epic', query: 'cinematic orchestral film score' },
  { label: 'K-Pop Beat', query: 'kpop dance pop' },
  { label: 'Chill Lo-Fi', query: 'lofi chill beat instrumental' },
  { label: 'Anime Opening', query: 'Anime Opening OST' },
] as const;

interface ItunesResult {
  trackId?: number;
  trackName?: string;
  artistName?: string;
  collectionName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  trackTimeMillis?: number;
}

interface AudiusTrackResult {
  id?: string;
  title?: string;
  duration?: number;
  is_streamable?: boolean;
  genre?: string;
  license?: string;
  user?: {
    name?: string;
    handle?: string;
  };
  artwork?: {
    '150x150'?: string;
    '480x480'?: string;
    '1000x1000'?: string;
  };
}

const AUDIUS_DISCOVERY_ROOT = 'https://api.audius.co';

/** Build canonical, non-expiring Audius full-track stream URI (never persist short-lived signed redirects). */
export function buildAudiusStreamUrl(trackId: string): string {
  return `${AUDIUS_DISCOVERY_ROOT}/v1/tracks/${encodeURIComponent(trackId)}/stream`;
}

/** Normalize Audius catalog entries preserving full source duration (minutes, not 30s previews). */
export function normalizeAudiusTracks(results: AudiusTrackResult[]): OstTrack[] {
  const seen = new Set<string>();
  const out: OstTrack[] = [];
  for (const r of results) {
    if (!r?.id || !r.title || r.is_streamable === false) continue;
    const id = `audius:${r.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const durationSec = Number.isFinite(r.duration) && (r.duration ?? 0) > 0 ? Math.round(Number(r.duration)) : 180;
    const artwork = r.artwork?.['480x480'] ?? r.artwork?.['150x150'] ?? r.artwork?.['1000x1000'];
    out.push({
      id,
      title: r.title.trim(),
      artist: (r.user?.name || r.user?.handle || 'Independent Artist').trim(),
      album: r.genre?.trim() || 'Full Track',
      artworkUrl: artwork && /^https?:\/\//.test(artwork) ? artwork : undefined,
      previewUrl: buildAudiusStreamUrl(r.id),
      durationSec,
      source: 'audius',
      isFullLength: durationSec > 35,
      license: r.license?.trim() || 'Audius Open Stream',
    });
  }
  return out;
}

/**
 * Search full-length streamable music tracks via the public Audius Discovery API
 * (no API key required; returns canonical full-song stream URLs with actual durations).
 */
export async function searchFullLengthCatalog(query: string, signal?: AbortSignal): Promise<OstTrack[]> {
  const clean = query.trim();
  const endpoint = clean
    ? `${AUDIUS_DISCOVERY_ROOT}/v1/tracks/search?query=${encodeURIComponent(clean)}&limit=16`
    : `${AUDIUS_DISCOVERY_ROOT}/v1/tracks/trending?limit=16`;
  const res = await fetch(endpoint, {
    signal,
    headers: {
      Accept: 'application/json',
      'X-App-Name': 'HallyuCut',
    },
  });
  if (!res.ok) {
    throw new Error(`Full-track search failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { data?: AudiusTrackResult[] };
  return normalizeAudiusTracks(data.data ?? []);
}

/**
 * Search real, licensed 30-second OST previews via the public Apple iTunes Search API.
 * No API key required; returns playable AAC/M4A previews and artwork.
 */
export async function searchOstLibrary(query: string, signal?: AbortSignal): Promise<OstTrack[]> {
  const clean = query.trim();
  if (!clean) return [];
  const url = `https://itunes.apple.com/search?media=music&entity=song&limit=16&term=${encodeURIComponent(clean)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) {
    throw new Error(`OST search failed (HTTP ${res.status})`);
  }
  const data = (await res.json()) as { results?: ItunesResult[] };
  return normalizeItunesTracks(data.results ?? []);
}

/**
 * Combined catalog search: returns full-length authorized streams alongside official 30s OST previews.
 */
export async function searchMusicCatalog(
  query: string,
  opts: { mode?: 'all' | 'full' | 'previews'; signal?: AbortSignal } = {},
): Promise<OstTrack[]> {
  const { mode = 'all', signal } = opts;
  if (mode === 'full') return searchFullLengthCatalog(query, signal);
  if (mode === 'previews') return searchOstLibrary(query, signal);

  const [fullRes, previewRes] = await Promise.allSettled([
    searchFullLengthCatalog(query, signal),
    searchOstLibrary(query, signal),
  ]);
  const fullTracks = fullRes.status === 'fulfilled' ? fullRes.value.filter((t) => (t.durationSec ?? 0) > 35) : [];
  const otherFull = fullRes.status === 'fulfilled' ? fullRes.value.filter((t) => (t.durationSec ?? 0) <= 35) : [];
  const previews = previewRes.status === 'fulfilled' ? previewRes.value : [];
  return [...fullTracks, ...previews, ...otherFull];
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
      isFullLength: false,
      license: 'iTunes 30s Preview',
    });
  }
  return out;
}

const OST_MARKER_RE = /\n?\[\[ost:(\{[^\n\]]+\})\]\]\s*$/;

interface CompactOstPayload {
  id: string;
  t: string;
  a: string;
  p: string;
  art?: string;
  dur?: number;
}

export function encodeOstMarker(track: OstTrack): string {
  const payload: CompactOstPayload = {
    id: track.id.slice(0, 48),
    t: track.title.slice(0, 80),
    a: track.artist.slice(0, 60),
    p: track.previewUrl.slice(0, 260),
    ...(track.artworkUrl ? { art: track.artworkUrl.slice(0, 260) } : {}),
    ...(track.durationSec ? { dur: Math.round(track.durationSec) } : {}),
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
    if (!parsed.t || !parsed.a || !parsed.p || !/^https?:\/\//.test(parsed.p)) {
      return { textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(), ost: null };
    }
    const dur = Number.isFinite(parsed.dur) && (parsed.dur ?? 0) > 0 ? Number(parsed.dur) : 30;
    return {
      textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(),
      ost: {
        id: parsed.id || `${parsed.t}-${parsed.a}`,
        title: parsed.t,
        artist: parsed.a,
        previewUrl: parsed.p,
        artworkUrl: parsed.art && /^https?:\/\//.test(parsed.art) ? parsed.art : undefined,
        durationSec: dur,
        isFullLength: dur > 35,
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
    }),
  );
}

export function parseOstParam(param: string | undefined): OstTrack | null {
  if (!param) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(param)) as Partial<OstTrack>;
    if (!raw.title || !raw.artist || !raw.previewUrl || !/^https?:\/\//.test(raw.previewUrl)) return null;
    const dur = Number.isFinite(raw.durationSec) && (raw.durationSec ?? 0) > 0 ? Number(raw.durationSec) : 30;
    return {
      id: raw.id || `${raw.title}-${raw.artist}`,
      title: raw.title,
      artist: raw.artist,
      previewUrl: raw.previewUrl,
      artworkUrl: raw.artworkUrl,
      durationSec: dur,
      isFullLength: dur > 35,
    };
  } catch {
    return null;
  }
}
