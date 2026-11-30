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
        injectionFlagged: false,
        retrievedAt: nowIso,
        error: `HTTP ${res.status}`,
      };
    }

    const raw = (await res.text()).slice(0, 120_000);
    const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(raw);
    const title = stripHtml(titleMatch?.[1] ?? safe.url.hostname).slice(0, 180);
    const excerpt = stripHtml(raw).slice(0, 3500);
    const injection = detectPromptInjection(excerpt);
    const wrappedContent = wrapUntrustedContent(safe.url.hostname, excerpt, 3500);
    return {
      ok: true,
      url: safe.url.toString(),
      title,
      excerpt,
      wrappedContent,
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
