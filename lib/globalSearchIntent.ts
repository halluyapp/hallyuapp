import type { MediaType } from './model';

export interface GlobalIntentRule {
  re: RegExp;
  endpoints: { media: MediaType; params: Record<string, string> }[];
}

export const GLOBAL_SEARCH_INTENTS: GlobalIntentRule[] = [
  {
    re: /\b(bl|boys?\s*love|yaoi)\b/i,
    endpoints: [{ media: 'tv', params: { with_keywords: '258533', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(gl|girls?\s*love|yuri|sapphic)\b/i,
    endpoints: [{ media: 'tv', params: { with_keywords: '286839|263532', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(cartoons?|animated|animation)\b/i,
    endpoints: [
      { media: 'tv', params: { with_genres: '16', sort_by: 'popularity.desc' } },
      { media: 'movie', params: { with_genres: '16', sort_by: 'popularity.desc' } },
    ],
  },
  {
    re: /\b(documentar\w*|docuseries)\b/i,
    endpoints: [
      { media: 'tv', params: { with_genres: '99', sort_by: 'popularity.desc' } },
      { media: 'movie', params: { with_genres: '99', sort_by: 'popularity.desc' } },
    ],
  },
  {
    re: /\b(thai|lakorn|thailand)\b/i,
    endpoints: [{ media: 'tv', params: { with_original_language: 'th', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(taiwanese|taiwan)\b/i,
    endpoints: [{ media: 'tv', params: { with_origin_country: 'TW', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(pinoy|filipino|philippine|teleserye)\b/i,
    endpoints: [{ media: 'tv', params: { with_original_language: 'tl', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(turkish|türkiye|turkey|dizi)\b/i,
    endpoints: [{ media: 'tv', params: { with_original_language: 'tr', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(indian|bollywood|hindi|tamil|telugu)\b/i,
    endpoints: [{ media: 'tv', params: { with_original_language: 'hi', sort_by: 'popularity.desc' } }],
  },
  {
    re: /\b(j-?drama|jdrama)\b/i,
    endpoints: [{ media: 'tv', params: { with_original_language: 'ja', without_genres: '16', sort_by: 'popularity.desc' } }],
  },
];

export function hasGlobalSearchIntent(query: string): boolean {
  const q = query.trim();
  return q.length >= 2 && GLOBAL_SEARCH_INTENTS.some((rule) => rule.re.test(q));
}
