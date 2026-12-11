export interface CleanedPostText {
  cleanBody: string;
  tags: string[];
}

export type RichToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'mention'; value: string; handle: string }
  | { type: 'hashtag'; value: string; tag: string }
  | { type: 'url'; value: string; display: string };

const TAG_RE = /#([\p{L}\p{N}_]{2,40})/gu;
const HASHTAG_ONLY_LINE_RE = /^\s*(?:#[\p{L}\p{N}_]+[\s,·•|/]*)+$/u;
const TRAILING_HASHTAGS_RE = /(?:\s+#[\p{L}\p{N}_]+)+\s*$/u;

/**
 * Strips trailing hashtag-spam lines and clusters from ordinary post copy so the feed
 * reads like clean editorial prose, while preserving up to 3 quiet topic tags for navigation.
 */
export function splitPostHashtags(raw: string | null | undefined, maxTags = 3): CleanedPostText {
  const input = typeof raw === 'string' ? raw.trim() : '';
  if (!input) return { cleanBody: '', tags: [] };

  const found: string[] = [];
  const seen = new Set<string>();
  const recordTags = (segment: string) => {
    for (const match of segment.matchAll(TAG_RE)) {
      const tag = match[1];
      if (!tag) continue;
      const lower = tag.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        found.push(tag);
      }
    }
  };

  // Strip trailing lines that consist solely of hashtags (common social-post clutter)
  const lines = input.split('\n');
  while (lines.length > 0 && HASHTAG_ONLY_LINE_RE.test(lines[lines.length - 1] ?? '')) {
    const popped = lines.pop()!;
    recordTags(popped);
  }

  let body = lines.join('\n').trimEnd();

  // Strip trailing cluster of hashtags at the end of the final paragraph (e.g. "...loved ep 8! #kdrama #fyp")
  const trailingMatch = body.match(TRAILING_HASHTAGS_RE);
  if (trailingMatch) {
    const candidate = body.slice(0, trailingMatch.index).trimEnd();
    if (candidate.length >= 6) {
      recordTags(trailingMatch[0]);
      body = candidate;
    }
  }

  // Fallback: if the entire post was literally only hashtags, keep it visible instead of rendering blank
  if (!body.trim()) {
    return { cleanBody: input, tags: [] };
  }

  return {
    cleanBody: body,
    tags: found.slice(0, maxTags),
  };
}

const RICH_TOKEN_RE =
  /(\*\*[^*\n]{1,160}\*\*|@[a-zA-Z0-9_.]+|#[\p{L}\p{N}_]+|https?:\/\/\S+)/gu;

/**
 * Tokenizes post text into bold emphasis (`**text**`), @mentions, #hashtags, URLs, and plain text.
 */
export function parseRichTokens(text: string | null | undefined): RichToken[] {
  const safe = typeof text === 'string' ? text : '';
  if (!safe) return [];

  const tokens: RichToken[] = [];
  let cursor = 0;

  for (const match of safe.matchAll(RICH_TOKEN_RE)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      tokens.push({ type: 'text', value: safe.slice(cursor, idx) });
    }
    const raw = match[0];
    if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
      tokens.push({ type: 'bold', value: raw.slice(2, -2) });
    } else if (raw.startsWith('@')) {
      tokens.push({ type: 'mention', value: raw, handle: raw.slice(1) });
    } else if (raw.startsWith('#')) {
      tokens.push({ type: 'hashtag', value: raw, tag: raw.slice(1) });
    } else if (raw.startsWith('http')) {
      tokens.push({ type: 'url', value: raw, display: raw.replace(/^https?:\/\//, '') });
    } else {
      tokens.push({ type: 'text', value: raw });
    }
    cursor = idx + raw.length;
  }

  if (cursor < safe.length) {
    tokens.push({ type: 'text', value: safe.slice(cursor) });
  }

  return tokens;
}
