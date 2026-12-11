// Scoped Context Assembly & 4-Class ACL-Enforced Memory Loader (Hallyu AI 2.0).
import type { AdminClient } from '../supabase.ts';
import type { Channel } from './contracts.ts';
import { asArray, asRecord, restInsert, restPatch, restSelect } from './rest.ts';

export interface ScopedMemoryItem {
  id: string;
  key: string;
  value: string;
  memoryClass: string;
  provenanceKind: string;
  aclRole: string;
  visibility: string;
  confirmed: boolean;
}

export interface AssembledContext {
  member: Record<string, unknown> | null;
  messages: Array<Record<string, unknown>>;
  conversationMemory: Record<string, unknown>;
  memories: ScopedMemoryItem[];
  constitution: string | null;
  knowledge: Array<{ title: string; body: string }>;
  preferredProvider: string | null;
  preferredModel: string | null;
  allowFailover: boolean;
}

const MAX_MESSAGES = 16;
const MAX_MEMORIES = 12;

export async function loadScopedMemories(
  channel: Channel,
  callerIsAdmin: boolean,
  world?: string | null,
): Promise<ScopedMemoryItem[]> {
  // Enforce ACL boundary at retrieval time: member_ai / public_thread never load admin-only operational memory
  const allowedAcl = channel === 'admin_control' && callerIsAdmin
    ? ['member', 'moderator', 'admin']
    : ['member'];
  const aclFilter = `acl_role=in.(${allowedAcl.join(',')})`;
  const res = await restSelect(
    'operator_memory',
    `select=id,scope,scope_id,key,value,memory_class,provenance_kind,acl_role,visibility,confirmed_by_owner,updated_at&archived_at=is.null&${aclFilter}&order=updated_at.desc&limit=40`,
  );
  if (!res.ok || !Array.isArray(res.data)) return [];
  return (res.data as Array<Record<string, unknown>>)
    .filter((row) => {
      if (channel !== 'admin_control' && String(row.visibility ?? 'admin_only') === 'admin_only') {
        return false;
      }
      if (world && String(row.scope) === 'world' && row.scope_id && String(row.scope_id) !== world) {
        return false;
      }
      return true;
    })
    .slice(0, MAX_MEMORIES)
    .map((row) => {
      const rawVal = row.value;
      const valueText =
        typeof rawVal === 'string'
          ? rawVal
          : rawVal && typeof rawVal === 'object' && typeof (rawVal as Record<string, unknown>).text === 'string'
            ? String((rawVal as Record<string, unknown>).text)
            : rawVal !== null && rawVal !== undefined
              ? JSON.stringify(rawVal)
              : '';
      return {
        id: String(row.id),
        key: String(row.key ?? ''),
        value: valueText.slice(0, 500),
        memoryClass: String(row.memory_class ?? 'operational'),
        provenanceKind: String(row.provenance_kind ?? 'system_fact'),
        aclRole: String(row.acl_role ?? 'admin'),
        visibility: String(row.visibility ?? 'admin_only'),
        confirmed: Boolean(row.confirmed_by_owner),
      };
    });
}

export async function assembleTaskContext(params: {
  admin: AdminClient;
  conversationId: string | null;
  input: Record<string, unknown>;
  channel: Channel;
  query: string;
}): Promise<AssembledContext> {
  const { admin, conversationId, input, channel, query } = params;

  const [constitutionRes, knowledgeRes, convContextRes, memories, convMetaRes] = await Promise.all([
    admin.rpc('operator_active_constitution', {}),
    admin.rpc('operator_knowledge_search', { p_query: query.slice(0, 400), p_limit: 5 }),
    conversationId
      ? admin.rpc<Record<string, unknown>>('operator_conversation_context', { p_conversation: conversationId, p_limit: 24 })
      : Promise.resolve({ data: null, error: null }),
    loadScopedMemories(channel, channel === 'admin_control', typeof input.world === 'string' ? input.world : null),
    conversationId
      ? restSelect(
          'operator_conversation',
          `select=preferred_provider,preferred_model,allow_failover,member_profile_id&id=eq.${conversationId}&limit=1`,
        )
      : Promise.resolve({ ok: false, status: 200, data: [] }),
  ]);

  const contextObj = asRecord(convContextRes.data);
  const convRow = asArray<Record<string, unknown>>(convMetaRes.data)[0] ?? {};

  const memberId =
    (typeof contextObj.member_profile_id === 'string' && contextObj.member_profile_id) ||
    (typeof convRow.member_profile_id === 'string' && convRow.member_profile_id) ||
    (typeof input.member_profile_id === 'string' && input.member_profile_id) ||
    null;

  let member: Record<string, unknown> | null = null;
  if (memberId) {
    const memberResult = await admin
      .from<Record<string, unknown>>('profiles')
      .select('id,handle,display_name,account_status,worlds,verified,role')
      .eq('id', memberId)
      .limit(1);
    member = asArray<Record<string, unknown>>(memberResult.data)[0] ?? null;
  }

  const messages = asArray<Record<string, unknown>>(contextObj.messages).slice(-MAX_MESSAGES);
  const conversationMemory = asRecord(contextObj.memory);
  const constitution = typeof constitutionRes.data === 'string' ? constitutionRes.data : null;
  const knowledge = asArray<{ title?: string; body?: string }>(knowledgeRes.data)
    .filter((k) => typeof k.title === 'string' && typeof k.body === 'string')
    .map((k) => ({ title: k.title as string, body: k.body as string }));

  return {
    member,
    messages,
    conversationMemory,
    memories,
    constitution,
    knowledge,
    preferredProvider: typeof convRow.preferred_provider === 'string' ? convRow.preferred_provider : null,
    preferredModel: typeof convRow.preferred_model === 'string' ? convRow.preferred_model : null,
    allowFailover: convRow.allow_failover === true,
  };
}

/**
 * Automatically distill explicit standing directives, user preferences, or recurring
 * operational facts into `operator_memory` so Nari retains durable memory across threads.
 */
export async function distillAndSaveMemories(params: {
  channel: Channel;
  userText: string;
  assistantText?: string;
  staffId: string;
  memberId?: string | null;
}): Promise<number> {
  const text = params.userText.trim();
  if (text.length < 12) return 0;

  const isDirective =
    /\b(remember|from now on|always|never|prefer|call me|my favorite|my favourite|don't forget|make sure you)\b/i.test(text);
  if (!isDirective) return 0;

  const keyBase = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join('_');
  if (!keyBase) return 0;

  const isAdmin = params.channel === 'admin_control';
  const key = `${isAdmin ? 'ceo_directive' : 'member_pref'}_${keyBase}`.slice(0, 96);
  const scope = isAdmin ? 'operational' : 'member';
  const aclRole = isAdmin ? 'admin' : 'member';
  const visibility = isAdmin ? 'admin_only' : 'owner_only';
  const scopeId = isAdmin ? null : (params.memberId || params.staffId);

  try {
    const existing = await restSelect(
      'operator_memory',
      `select=id&key=eq.${encodeURIComponent(key)}&archived_at=is.null&limit=1`,
    );
    const match = asArray<Record<string, unknown>>(existing.data)[0];
    const valuePayload = { text: text.slice(0, 800), noted_at: new Date().toISOString() };
    if (match?.id) {
      await restPatch('operator_memory', `id=eq.${String(match.id)}`, {
        value: valuePayload,
        updated_at: new Date().toISOString(),
      });
      return 1;
    }
    const ins = await restInsert('operator_memory', {
      scope,
      scope_id: scopeId,
      key,
      value: valuePayload,
      category: isAdmin ? 'directive' : 'preference',
      memory_class: isAdmin ? 'operational' : 'community_context',
      provenance_kind: 'user_stated',
      acl_role: aclRole,
      visibility,
      confirmed_by_owner: isAdmin,
      created_by: params.staffId,
    });
    return ins.ok ? 1 : 0;
  } catch {
    return 0;
  }
}

export interface PublicThreadContext {
  post: Record<string, unknown> | null;
  postAuthorHandle: string | null;
  linkedTitle: { title: string; mediaType: string | null; year: number | null } | null;
  mediaPaths: string[];
  comments: Array<{
    id: string;
    parentId: string | null;
    authorId: string;
    authorHandle: string | null;
    isStaff: boolean;
    body: string;
    createdAt: string | null;
  }>;
  targetComment: Record<string, unknown> | null;
  targetAuthorHandle: string | null;
}

export async function assemblePublicThreadContext(params: {
  postId: string;
  commentId?: string | null;
  staffId: string;
}): Promise<PublicThreadContext> {
  const [postRes, commentsRes, mediaRes] = await Promise.all([
    restSelect(
      'posts',
      `select=id,author_id,title,body,world,type,spoiler,title_id,created_at&id=eq.${params.postId}&limit=1`,
    ),
    restSelect(
      'comments',
      `select=id,post_id,parent_id,author_id,reply_to_user_id,body,state,created_at&post_id=eq.${params.postId}&state=eq.active&order=created_at.asc&limit=40`,
    ),
    restSelect(
      'post_media',
      `select=id,kind,storage_path,position&post_id=eq.${params.postId}&order=position.asc&limit=4`,
    ),
  ]);

  const post = asArray<Record<string, unknown>>(postRes.data)[0] ?? null;
  const allComments = asArray<Record<string, unknown>>(commentsRes.data);
  const mediaPaths = asArray<Record<string, unknown>>(mediaRes.data)
    .map((m) => String(m.storage_path ?? ''))
    .filter(Boolean);

  const cleanCommentId = (params.commentId ?? '').trim();
  // Pick up to 15 comments ending at/around targetCommentId so chronological context is complete
  const targetIdx = cleanCommentId
    ? allComments.findIndex((c) => String(c.id) === cleanCommentId)
    : -1;
  const windowComments =
    targetIdx >= 0
      ? allComments.slice(Math.max(0, targetIdx - 12), Math.min(allComments.length, targetIdx + 3))
      : allComments.slice(-15);

  const authorIds = new Set<string>();
  if (typeof post?.author_id === 'string') authorIds.add(post.author_id);
  for (const c of windowComments) {
    if (typeof c.author_id === 'string') authorIds.add(c.author_id);
  }

  const handleMap = new Map<string, string>();
  if (authorIds.size > 0) {
    const profilesRes = await restSelect(
      'profiles',
      `select=id,handle&id=in.(${Array.from(authorIds).join(',')})`,
    );
    for (const p of asArray<Record<string, unknown>>(profilesRes.data)) {
      if (typeof p.id === 'string' && typeof p.handle === 'string') {
        handleMap.set(p.id, p.handle);
      }
    }
  }

  let linkedTitle: PublicThreadContext['linkedTitle'] = null;
  if (typeof post?.title_id === 'string' && post.title_id) {
    const titleRes = await restSelect(
      'titles',
      `select=title,media_type,year&id=eq.${post.title_id}&limit=1`,
    );
    const t = asArray<Record<string, unknown>>(titleRes.data)[0];
    if (t && typeof t.title === 'string') {
      linkedTitle = {
        title: t.title,
        mediaType: typeof t.media_type === 'string' ? t.media_type : null,
        year: typeof t.year === 'number' ? t.year : null,
      };
    }
  }

  const targetComment = cleanCommentId
    ? (allComments.find((c) => String(c.id) === cleanCommentId) ?? null)
    : null;
  const targetAuthorId =
    (typeof targetComment?.author_id === 'string' && targetComment.author_id) ||
    (typeof post?.author_id === 'string' ? post.author_id : '');

  return {
    post,
    postAuthorHandle: typeof post?.author_id === 'string' ? (handleMap.get(post.author_id) ?? null) : null,
    linkedTitle,
    mediaPaths,
    comments: windowComments.map((c) => {
      const aid = String(c.author_id ?? '');
      return {
        id: String(c.id ?? ''),
        parentId: typeof c.parent_id === 'string' ? c.parent_id : null,
        authorId: aid,
        authorHandle: handleMap.get(aid) ?? null,
        isStaff: aid === params.staffId,
        body: String(c.body ?? ''),
        createdAt: typeof c.created_at === 'string' ? c.created_at : null,
      };
    }),
    targetComment,
    targetAuthorHandle: targetAuthorId ? (handleMap.get(targetAuthorId) ?? null) : null,
  };
}

