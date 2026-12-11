export interface OstTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkUrl?: string;
  previewUrl: string;
  durationSec?: number;
}

export const OST_QUICK_MOODS: readonly { label: string; query: string }[] = [
  { label: 'K-Drama OST', query: 'Korean Drama OST' },
  { label: 'Goblin OST', query: 'Goblin OST Stay With Me' },
  { label: 'Lovely Runner', query: 'Lovely Runner OST Sudden Shower' },
  { label: 'Queen of Tears', query: 'Queen of Tears OST' },
  { label: 'C-Drama OST', query: 'Chinese Drama OST' },
  { label: 'Anime OST', query: 'Anime Opening OST' },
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

/**
 * Searches real, licensed 30-second OST previews via the public Apple iTunes Search API.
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
}

export function encodeOstMarker(track: OstTrack): string {
  const payload: CompactOstPayload = {
    id: track.id.slice(0, 48),
    t: track.title.slice(0, 80),
    a: track.artist.slice(0, 60),
    p: track.previewUrl.slice(0, 260),
    ...(track.artworkUrl ? { art: track.artworkUrl.slice(0, 260) } : {}),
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
    return {
      textWithoutOst: safe.replace(OST_MARKER_RE, '').trimEnd(),
      ost: {
        id: parsed.id || `${parsed.t}-${parsed.a}`,
        title: parsed.t,
        artist: parsed.a,
        previewUrl: parsed.p,
        artworkUrl: parsed.art && /^https?:\/\//.test(parsed.art) ? parsed.art : undefined,
        durationSec: 30,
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
    }),
  );
}

export function parseOstParam(param: string | undefined): OstTrack | null {
  if (!param) return null;
  try {
    const raw = JSON.parse(decodeURIComponent(param)) as Partial<OstTrack>;
    if (!raw.title || !raw.artist || !raw.previewUrl || !/^https?:\/\//.test(raw.previewUrl)) return null;
    return {
      id: raw.id || `${raw.title}-${raw.artist}`,
      title: raw.title,
      artist: raw.artist,
      previewUrl: raw.previewUrl,
      artworkUrl: raw.artworkUrl,
      durationSec: 30,
    };
  } catch {
    return null;
  }
}
