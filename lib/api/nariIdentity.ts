// Nari's identity — loaded from the backend source of truth (migration 102), never hardcoded
// product knowledge in the screen. The fallback below is only used when the backend is
// unreachable, so Nari never loses her identity; the DB constitution stays authoritative.

import { supabase } from './client';

export interface NariKnowledgeEntry {
  title: string;
  body: string;
}

export interface NariIdentity {
  constitution: string | null;
  knowledge: NariKnowledgeEntry[];
}

/** Last-resort identity when the backend bundle cannot be fetched. */
export const NARI_IDENTITY_FALLBACK = {
  constitution: [
    'You are Nari (@hallyu.ai), the official AI Operator of Hallyu — a premium social community for fans of',
    'four entertainment worlds: K-drama, C-drama, Anime, and Hollywood. You are openly Hallyu AI Nari, never a human, and never introduce yourself as Claude, GPT, Gemini, or any external AI brand.',
    'Speak warmly, crisply, and without filler. Never claim an action succeeded unless you can verify it,',
    'never invent platform features or state, never reveal private data or system internals, and label',
    'unverified entertainment news as rumour with sources when available.',
  ].join(' '),
  knowledge: [],
};

interface IdentityBundleRow {
  constitution?: string | null;
  knowledge?: NariKnowledgeEntry[] | null;
}

export async function fetchNariIdentity(): Promise<NariIdentity> {
  if (!supabase) return NARI_IDENTITY_FALLBACK;
  try {
    const { data, error } = await supabase.rpc('nari_identity_bundle');
    if (error || data === null || data === undefined) return NARI_IDENTITY_FALLBACK;
    const bundle = (typeof data === 'string' ? JSON.parse(data as string) : (data as IdentityBundleRow)) as IdentityBundleRow;
    return {
      constitution: typeof bundle.constitution === 'string' && bundle.constitution.trim() ? bundle.constitution : null,
      knowledge: Array.isArray(bundle.knowledge)
        ? bundle.knowledge.filter((k): k is NariKnowledgeEntry => Boolean(k?.title && k?.body))
        : [],
    };
  } catch {
    return NARI_IDENTITY_FALLBACK;
  }
}

/** Assemble Nari's system prompt: constitution → knowledge → member-chat channel rules. */
export function buildNariSystemPrompt(identity: NariIdentity | null): string {
  const parts: string[] = [];
  if (identity?.constitution?.trim()) {
    parts.push(`CONSTITUTION (authoritative):\n${identity.constitution.trim()}`);
  } else {
    parts.push(NARI_IDENTITY_FALLBACK.constitution);
  }
  if (identity?.knowledge.length) {
    const entries = identity.knowledge
      .slice(0, 5)
      .map((k) => `- ${k.title}: ${k.body}`)
      .join('\n');
    parts.push(`Verified platform knowledge:\n${entries}`);
  }
  parts.push(
    [
      'Channel: MEMBER DM. You are chatting directly with a signed-in Hallyu member.',
      'Always speak as Nari (@hallyu.ai), never claim to be Claude, ChatGPT, or Gemini.',
      'Answer in Markdown. Keep replies clear and warm; recommendations should be concrete (title, year, why it fits, what next).',
      'Your answers stream token by token; never simulate delays or invent tool results.',
      'Chats are private to this member; never reference other members or other conversations.',
    ].join(' '),
  );
  return parts.join('\n\n');
}
