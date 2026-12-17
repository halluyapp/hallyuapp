// SSRF-Safe Source-Grounded Research & Verification Engine (Hallyu AI 2.0).
import { detectPromptInjection, isSafeResearchUrl, wrapUntrustedContent } from './contracts.ts';
import { asArray, firstRow, restInsert, restSelect } from './rest.ts';

export type VerificationLabel = 'confirmed' | 'unverified' | 'rumor' | 'outdated';

export interface ResearchPageResult {
  ok: boolean;
  url: string;
  title: string;
  excerpt: string;
  wrappedContent: string;
  ogImage?: string | null;
  injectionFlagged: boolean;
  retrievedAt: string;
  error?: string;
}

function stripHtml(raw: string): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaImage(rawHtml: string, baseUrl: string): string | null {
  const patterns = [
    /<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i,
    /<meta[^>]+name=["']twitter:image(?::src)?["'][^>]+content=["']([^"']+)["']/i,
    /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image(?::src)?["']/i,
  ];
  for (const re of patterns) {
    const match = re.exec(rawHtml);
    const candidate = match?.[1]?.trim();
    if (!candidate) continue;
    try {
      const resolved = new URL(candidate, baseUrl).toString();
      if (isSafeResearchUrl(resolved).ok) return resolved;
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

export async function fetchAndExtractPage(rawUrl: string): Promise<ResearchPageResult> {
  const safe = isSafeResearchUrl(rawUrl);
  const nowIso = new Date().toISOString();
  if (!safe.ok) {
    return {
      ok: false,
      url: rawUrl,
      title: '',
      excerpt: '',
      wrappedContent: '',
      ogImage: null,
      injectionFlagged: false,
      retrievedAt: nowIso,
      error: `Blocked unsafe URL: ${safe.reason}`,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(safe.url.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: {
        'User-Agent': 'HallyuOperator/2.0 (research; contact: staff@hallyu.app)',
        Accept: 'text/html,application/json,text/plain;q=0.9',
      },
      signal: controller.signal,
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') ?? '';
      const redirSafe = isSafeResearchUrl(location);
      if (!redirSafe.ok) {
        return {
          ok: false,
          url: rawUrl,
          title: '',
          excerpt: '',
          wrappedContent: '',
          ogImage: null,
          injectionFlagged: false,
          retrievedAt: nowIso,
          error: `Blocked redirect target (${redirSafe.reason})`,
        };
      }
    }
    if (!res.ok) {
      return {
        ok: false,
        url: safe.url.toString(),
        title: '',
        excerpt: '',
        wrappedContent: '',
        ogImage: null,
        injectionFlagged: false,
        retrievedAt: nowIso,
        error: `HTTP ${res.status}`,
      };
    }

    const raw = (await res.text()).slice(0, 120_000);
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    const title = stripHtml(titleMatch?.[1] ?? safe.url.hostname).slice(0, 180);
    const ogImage = extractMetaImage(raw, safe.url.toString());
    const excerpt = stripHtml(raw).slice(0, 3500);
    const injection = detectPromptInjection(excerpt);
    const wrappedContent = wrapUntrustedContent(safe.url.hostname, excerpt, 3500);
    return {
      ok: true,
      url: safe.url.toString(),
      title,
      excerpt,
      wrappedContent,
      ogImage,
      injectionFlagged: injection.flagged,
      retrievedAt: nowIso,
    };
  } catch (err) {
    return {
      ok: false,
      url: rawUrl,
      title: '',
      excerpt: '',
      wrappedContent: '',
      ogImage: null,
      injectionFlagged: false,
      retrievedAt: nowIso,
      error: (err as Error).message.slice(0, 200),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function corroborateClaim(input: {
  topic: string;
  claim: string;
  status?: VerificationLabel;
  sources?: string[];
  world?: string | null;
}): Promise<{
  item: Record<string, unknown> | null;
  existingMatches: number;
  verification: VerificationLabel;
  duplicate: boolean;
}> {
  const topicClean = input.topic.trim().slice(0, 200);
  const claimClean = input.claim.trim().slice(0, 800);

  // Check existing research items for corroboration / duplicates
  const existing = await restSelect(
    'operator_research_item',
    `select=id,headline,verification,source_url,retrieved_at&topic=ilike.*${encodeURIComponent(topicClean.slice(0, 40))}*&order=created_at.desc&limit=8`,
  );
  const matches = existing.ok ? asArray<Record<string, unknown>>(existing.data) : [];
  const duplicate = matches.some(
    (m) => String(m.headline ?? '').toLowerCase() === claimClean.slice(0, 120).toLowerCase(),
  );

  const sources = Array.isArray(input.sources) ? input.sources.filter((s) => typeof s === 'string' && s.trim()) : [];
  const verification: VerificationLabel =
    input.status ?? (sources.length >= 2 ? 'confirmed' : sources.length === 1 ? 'unverified' : 'rumor');

  const inserted = await restInsert('operator_research_item', {
    topic: topicClean,
    headline: claimClean.slice(0, 200),
    summary: `${claimClean}\n\nSources (${sources.length}): ${sources.join(', ') || 'No independent source URL provided.'}`,
    source_name: sources.length >= 2 ? 'corroborated_multi_source' : sources.length === 1 ? 'single_source' : 'unconfirmed',
    source_url: sources[0] ?? null,
    verification,
    world: input.world ?? null,
    retrieved_at: new Date().toISOString(),
    uncertainty:
      verification === 'confirmed'
        ? null
        : verification === 'rumor'
          ? 'Unconfirmed rumor — treat cautiously until confirmed by official announcement.'
          : 'Single or unverified claim — requires second independent source.',
  });

  return {
    item: inserted.ok ? firstRow(inserted.data) : null,
    existingMatches: matches.length,
    verification,
    duplicate,
  };
}

export async function fetchTrendingEntertainment(opts: {
  world?: string;
  timeWindow?: 'day' | 'week';
  limit?: number;
}): Promise<{ ok: boolean; source: string; items: Array<Record<string, unknown>>; error?: string }> {
  const token = (Deno.env.get('TMDB_ACCESS_TOKEN') ?? '').trim();
  const apiKey = (Deno.env.get('TMDB_API_KEY') ?? '').trim();
  const world = (opts.world ?? '').toLowerCase().trim();
  const timeWindow = opts.timeWindow === 'day' ? 'day' : 'week';
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 15);

  let endpoint = `https://api.themoviedb.org/3/trending/all/${timeWindow}?language=en-US`;
  if (world === 'kdrama' || world === 'k-drama') {
    endpoint = 'https://api.themoviedb.org/3/discover/tv?with_origin_country=KR&sort_by=popularity.desc&language=en-US&page=1';
  } else if (world === 'cdrama' || world === 'c-drama') {
    endpoint = 'https://api.themoviedb.org/3/discover/tv?with_origin_country=CN&sort_by=popularity.desc&language=en-US&page=1';
  } else if (world === 'anime') {
    endpoint = 'https://api.themoviedb.org/3/discover/tv?with_origin_country=JP&with_genres=16&sort_by=popularity.desc&language=en-US&page=1';
  } else if (world === 'hollywood') {
    endpoint = `https://api.themoviedb.org/3/trending/movie/${timeWindow}?language=en-US`;
  }

  if (!token && !apiKey) {
    return { ok: false, source: 'tmdb', items: [], error: 'TMDB credentials not configured' };
  }

  const url = token ? endpoint : `${endpoint}&api_key=${encodeURIComponent(apiKey)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, source: 'tmdb', items: [], error: `TMDB HTTP ${res.status}` };
    }
    const payload = (await res.json()) as { results?: Array<Record<string, unknown>> };
    const items = (payload.results ?? []).slice(0, limit).map((row) => ({
      tmdb_id: row.id ?? null,
      title: String(row.name ?? row.title ?? row.original_name ?? row.original_title ?? 'Untitled'),
      original_title: row.original_name ?? row.original_title ?? null,
      media_type: row.media_type ?? (row.first_air_date ? 'tv' : 'movie'),
      release_date: row.first_air_date ?? row.release_date ?? null,
      popularity: row.popularity ?? null,
      vote_average: row.vote_average ?? null,
      origin_country: row.origin_country ?? null,
      poster_url: typeof row.poster_path === 'string' && row.poster_path ? `https://image.tmdb.org/t/p/w780${row.poster_path}` : null,
      backdrop_url: typeof row.backdrop_path === 'string' && row.backdrop_path ? `https://image.tmdb.org/t/p/w1280${row.backdrop_path}` : null,
      overview: wrapUntrustedContent('tmdb', String(row.overview ?? ''), 500),
      source_url: row.id ? `https://www.themoviedb.org/${row.first_air_date ? 'tv' : 'movie'}/${row.id}` : null,
      retrieved_at: new Date().toISOString(),
    }));
    return { ok: true, source: 'tmdb', items };
  } catch (err) {
    return { ok: false, source: 'tmdb', items: [], error: (err as Error).message.slice(0, 180) };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchEntertainmentImages(opts: {
  query: string;
  world?: string;
  limit?: number;
}): Promise<{ ok: boolean; query: string; items: Array<Record<string, unknown>> }> {
  const query = opts.query.trim();
  const limit = Math.min(Math.max(opts.limit ?? 6, 1), 12);
  if (!query) return { ok: false, query, items: [] };

  const token = (Deno.env.get('TMDB_ACCESS_TOKEN') ?? '').trim();
  const apiKey = (Deno.env.get('TMDB_API_KEY') ?? '').trim();
  const worldSuffix =
    opts.world === 'kdrama' ? 'korean drama' :
    opts.world === 'cdrama' ? 'chinese drama' :
    opts.world === 'anime' ? 'anime' :
    '';

  const tmdbSearch = async (): Promise<Array<Record<string, unknown>>> => {
    if (!token && !apiKey) return [];
    const base = `https://api.themoviedb.org/3/search/multi?query=${encodeURIComponent(query)}&language=en-US&page=1`;
    const url = token ? base : `${base}&api_key=${encodeURIComponent(apiKey)}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const payload = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const out: Array<Record<string, unknown>> = [];
      for (const row of payload.results ?? []) {
        const title = String(row.name ?? row.title ?? row.original_name ?? query);
        if (typeof row.backdrop_path === 'string' && row.backdrop_path) {
          out.push({
            title: `${title} (backdrop)`,
            url: `https://image.tmdb.org/t/p/w1280${row.backdrop_path}`,
            mime_type: 'image/jpeg',
            source: 'tmdb_backdrop',
            attribution: 'TMDB',
          });
        }
        if (typeof row.poster_path === 'string' && row.poster_path) {
          out.push({
            title: `${title} (poster)`,
            url: `https://image.tmdb.org/t/p/w780${row.poster_path}`,
            mime_type: 'image/jpeg',
            source: 'tmdb_poster',
            attribution: 'TMDB',
          });
        }
        if (typeof row.profile_path === 'string' && row.profile_path) {
          out.push({
            title: `${title} (portrait)`,
            url: `https://image.tmdb.org/t/p/w780${row.profile_path}`,
            mime_type: 'image/jpeg',
            source: 'tmdb_profile',
            attribution: 'TMDB',
          });
        }
        if (out.length >= limit) break;
      }
      return out.slice(0, limit);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const wikipediaPageImagesSearch = async (): Promise<Array<Record<string, unknown>>> => {
    const q = worldSuffix && !query.toLowerCase().includes(worldSuffix) ? `${query} ${worldSuffix}` : query;
    const url =
      'https://en.wikipedia.org/w/api.php?action=query&generator=search' +
      `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=6&prop=pageimages&piprop=original|thumbnail&pithumbsize=1000&format=json&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HallyuOperator/3.0 (media-research; contact: staff@hallyu.app)' },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const payload = (await res.json()) as {
        query?: {
          pages?: Record<string, {
            title?: string;
            original?: { source?: string; width?: number; height?: number };
            thumbnail?: { source?: string; width?: number; height?: number };
          }>;
        };
      };
      const out: Array<Record<string, unknown>> = [];
      for (const page of Object.values(payload.query?.pages ?? {})) {
        const candidate = page.thumbnail?.source || page.original?.source;
        if (!candidate || /\.(svg|pdf|tiff?)(?:$|\?)/i.test(candidate)) continue;
        if (!isSafeResearchUrl(candidate).ok) continue;
        const w = page.thumbnail?.width ?? page.original?.width ?? null;
        if (typeof w === 'number' && w < 280) continue;
        out.push({
          title: String(page.title ?? query),
          url: candidate,
          width: w,
          height: page.thumbnail?.height ?? page.original?.height ?? null,
          mime_type: /\.png(?:$|\?)/i.test(candidate) ? 'image/png' : /\.webp(?:$|\?)/i.test(candidate) ? 'image/webp' : 'image/jpeg',
          source: 'wikipedia_pageimage',
          attribution: 'Wikipedia',
        });
      }
      return out.slice(0, limit);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const wikimediaSearch = async (): Promise<Array<Record<string, unknown>>> => {
    const q = worldSuffix && !query.toLowerCase().includes(worldSuffix) ? `${query} ${worldSuffix}` : query;
    const url =
      'https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6' +
      `&gsrsearch=${encodeURIComponent(q)}&gsrlimit=8&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=1280&format=json&origin=*`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HallyuOperator/3.0 (media-research; contact: staff@hallyu.app)' },
        signal: controller.signal,
      });
      if (!res.ok) return [];
      const payload = (await res.json()) as {
        query?: {
          pages?: Record<string, {
            title?: string;
            imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string; width?: number; height?: number }>;
          }>;
        };
      };
      const out: Array<Record<string, unknown>> = [];
      for (const page of Object.values(payload.query?.pages ?? {})) {
        const info = page.imageinfo?.[0];
        const mime = String(info?.mime ?? '').toLowerCase();
        const urlCandidate = info?.thumburl || info?.url;
        if (!urlCandidate || !/^image\/(jpeg|jpg|png|webp)$/.test(mime)) continue;
        if (typeof info?.width === 'number' && info.width < 400) continue;
        out.push({
          title: String(page.title ?? query).replace(/^File:/i, ''),
          url: urlCandidate,
          width: info?.width ?? null,
          height: info?.height ?? null,
          mime_type: mime,
          source: 'wikimedia_commons',
          attribution: 'Wikimedia Commons',
        });
      }
      return out.slice(0, limit);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  };

  const [tmdbItems, wikiPageItems, commonsItems] = await Promise.all([
    tmdbSearch(),
    wikipediaPageImagesSearch(),
    wikimediaSearch(),
  ]);
  const seen = new Set<string>();
  const combined: Array<Record<string, unknown>> = [];
  for (const item of [...tmdbItems, ...wikiPageItems, ...commonsItems]) {
    const u = String(item.url ?? '');
    if (!u || seen.has(u)) continue;
    seen.add(u);
    combined.push(item);
    if (combined.length >= limit) break;
  }
  return { ok: combined.length > 0, query, items: combined };
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function fetchEntertainmentNews(opts: {
  query?: string;
  world?: string;
  limit?: number;
}): Promise<{ ok: boolean; source: string; query: string; items: Array<Record<string, unknown>>; error?: string }> {
  const worldTerm =
    opts.world === 'cdrama' ? 'C-drama Chinese drama' :
    opts.world === 'anime' ? 'anime series' :
    opts.world === 'hollywood' ? 'Hollywood movie TV series' :
    'K-drama Korean drama';
  const query = (opts.query ?? '').trim() || `latest ${worldTerm} news release`;
  const limit = Math.min(Math.max(opts.limit ?? 8, 1), 12);

  const rssUrl = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const res = await fetch(rssUrl, {
      headers: {
        'User-Agent': 'HallyuOperator/3.0 (entertainment-research)',
        Accept: 'application/rss+xml, application/xml, text/xml;q=0.9',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, source: 'google_news_rss', query, items: [], error: `RSS HTTP ${res.status}` };
    }
    const xml = (await res.text()).slice(0, 180_000);
    const items: Array<Record<string, unknown>> = [];
    const itemMatches = xml.matchAll(/<item>([\s\S]*?)<\/item>/gi);
    for (const m of itemMatches) {
      if (items.length >= limit) break;
      const block = m[1];
      const title = decodeXmlEntities(/<title>([\s\S]*?)<\/title>/i.exec(block)?.[1] ?? '');
      const link = decodeXmlEntities(/<link>([\s\S]*?)<\/link>/i.exec(block)?.[1] ?? '');
      const pubDate = decodeXmlEntities(/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block)?.[1] ?? '');
      const source = decodeXmlEntities(/<source[^>]*>([\s\S]*?)<\/source>/i.exec(block)?.[1] ?? 'News');
      if (!title) continue;
      items.push({
        headline: wrapUntrustedContent(source, title, 260),
        source_name: source,
        source_url: link || null,
        published_at: pubDate || null,
        retrieved_at: new Date().toISOString(),
      });
    }
    return { ok: true, source: 'google_news_rss', query, items };
  } catch (err) {
    return { ok: false, source: 'google_news_rss', query, items: [], error: (err as Error).message.slice(0, 180) };
  } finally {
    clearTimeout(timer);
  }
}
