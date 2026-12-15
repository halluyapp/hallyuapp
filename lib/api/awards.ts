/**
 * Hallyu Awards — data access, voting, campaign controls and share URLs.
 *
 * Rules enforced here and in Postgres (award_* RPCs), never on client counters:
 *  - account required to vote; pending ballot context survives the auth flow (spec §9.1)
 *  - one vote per member per category; edits follow category config (spec §9.2)
 *  - standings come from trusted vote rows via award_category_standings (spec §9.4)
 *  - admin actions run through audited RPCs (spec §7/§13.5/§13.6)
 */
import { supabase } from './client';
import { track } from '../analytics';
import { awardsUrl } from '../links';
import { TMDB_IMG } from '../catalog';

export type AwardEditionStatus =
  | 'draft' | 'scheduled' | 'open' | 'closing_soon' | 'closed'
  | 'verifying' | 'published' | 'archived';

export interface AwardEdition {
  id: string; slug: string; title: string; year: number;
  status: AwardEditionStatus; opens_at: string | null; closes_at: string | null;
  timezone: string; created_at: string;
}
export interface AwardProgram {
  id: string; edition_id: string; family: 'monthly' | 'annual' | 'fans_choice';
  slug: string; title: string; world_scope: string | null; description: string | null;
  sort: number; enabled: boolean;
}
export interface AwardCategory {
  id: string; program_id: string; slug: string; title: string; description: string | null;
  scope: string | null; nominee_kind: 'title' | 'person' | 'character' | 'production' | 'soundtrack' | 'other';
  nominee_limit: number; votes_visible: boolean; allow_vote_edit: boolean;
  tie_rule: 'shared' | 'jury' | 'random';
  status: 'draft' | 'scheduled' | 'open' | 'closed' | 'verifying' | 'published' | 'archived';
  opens_at: string | null; closes_at: string | null; share_cards: string[];
}
export interface AwardNominee {
  id: string; category_id: string; kind: AwardCategory['nominee_kind'];
  display_name: string; subtitle: string | null; editorial: string | null;
  tmdb_id: number | null; tmdb_media_type: 'tv' | 'movie' | 'person' | null;
  image_path: string | null; sort: number; external_ref: string | null; archived: boolean;
}
export interface AwardStanding {
  nominee_id: string; display_name: string; votes: number; pct: number;
}
export interface AwardRecognition {
  id: string; edition_id: string; category_id: string; winner_nominee_id: string;
  kind: 'winner' | 'runner_up_1' | 'runner_up_2'; emblem: string; created_at: string;
  category?: { id: string; title: string; slug: string } | null;
  edition?: { id: string; title: string; year: number; slug: string } | null;
  nominee?: Pick<AwardNominee, 'display_name' | 'subtitle' | 'image_path' | 'tmdb_id' | 'tmdb_media_type'> | null;
}

export class AwardsError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

/** Built-in poster/profile URL with graceful null when nothing is available (spec §12). */
export function awardImageUrl(n: {
  image_path?: string | null; tmdb_id?: number | null; tmdb_media_type?: string | null;
} | null | undefined): string | null {
  if (!n) return null;
  if (n.image_path) {
    if (/^https?:\/\//.test(n.image_path)) return n.image_path;
    if (n.tmdb_id && n.tmdb_media_type) {
      return `${TMDB_IMG}/w342${n.image_path.startsWith('/') ? '' : '/'}${n.image_path}`;
    }
    return n.image_path;
  }
  return null;
}

// ── Pending ballot through the auth flow (spec §9.1) ─────────────────────────────────────────
export interface PendingVote { categoryId: string; nomineeId: string; returnTo: string; nomineeName?: string }
let pendingVote: PendingVote | null = null;
export function setPendingVote(v: PendingVote): void { pendingVote = v; }
export function takePendingVote(): PendingVote | null {
  const v = pendingVote;
  pendingVote = null;
  return v;
}
export function peekPendingVote(): PendingVote | null { return pendingVote; }

// ── Public reads ────────────────────────────────────────────────────────────────────────────
export async function fetchAwardsHome(): Promise<{
  edition: AwardEdition | null;
  programs: AwardProgram[];
  categoriesByProgram: Record<string, AwardCategory[]>;
  recentWinners: AwardRecognition[];
}> {
  const { data: editions, error } = await supabase!
    .from('award_editions')
    .select('*')
    .neq('status', 'draft')
    .order('year', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw new AwardsError(error.code ?? 'home_failed', error.message);
  const edition = (editions?.[0] as AwardEdition | undefined) ?? null;

  let programs: AwardProgram[] = [];
  const categoriesByProgram: Record<string, AwardCategory[]> = {};
  if (edition) {
    const { data: progs, error: pErr } = await supabase!
      .from('award_programs')
      .select('*, categories:award_categories(*)')
      .eq('edition_id', edition.id)
      .eq('enabled', true)
      .order('sort', { ascending: true });
    if (pErr) throw new AwardsError(pErr.code ?? 'programs_failed', pErr.message);
    programs = (progs ?? []) as unknown as AwardProgram[];
    for (const p of (progs ?? []) as unknown as (AwardProgram & { categories: AwardCategory[] })[]) {
      categoriesByProgram[p.id] = (p.categories ?? [])
        .filter((c) => c.status !== 'draft')
        .sort((a, b) => a.title.localeCompare(b.title));
    }
  }

  const { data: recs } = await supabase!
    .from('award_recognitions')
    .select('*, category:award_categories(id,title,slug), edition:award_editions(id,title,year,slug), nominee:award_nominees(display_name,subtitle,image_path,tmdb_id,tmdb_media_type)')
    .eq('kind', 'winner')
    .order('created_at', { ascending: false })
    .limit(6);

  track('awards.visit', { edition: edition?.slug ?? null });
  return { edition, programs, categoriesByProgram, recentWinners: (recs ?? []) as unknown as AwardRecognition[] };
}

export async function fetchAwardProgram(slug: string): Promise<{
  program: AwardProgram; edition: AwardEdition; categories: AwardCategory[];
}> {
  const { data, error } = await supabase!
    .from('award_programs')
    .select('*, edition:award_editions(*), categories:award_categories(*)')
    .eq('slug', slug)
    .eq('enabled', true)
    .limit(1)
    .maybeSingle();
  if (error) throw new AwardsError(error.code ?? 'program_failed', error.message);
  if (!data) throw new AwardsError('not_found');
  const row = data as unknown as AwardProgram & { edition: AwardEdition; categories: AwardCategory[] };
  track('awards.program_visit', { program: slug });
  return {
    program: row,
    edition: row.edition,
    categories: row.categories.filter((c) => c.status !== 'draft').sort((a, b) => a.title.localeCompare(b.title)),
  };
}

export async function fetchAwardCategory(id: string): Promise<{
  category: AwardCategory; program: AwardProgram; edition: AwardEdition; nominees: AwardNominee[];
}> {
  const { data, error } = await supabase!
    .from('award_categories')
    .select('*, program:award_programs(*, edition:award_editions(*)), nominees:award_nominees(*)')
    .eq('id', id)
    .limit(1)
    .maybeSingle();
  if (error) throw new AwardsError(error.code ?? 'category_failed', error.message);
  if (!data) throw new AwardsError('not_found');
  const row = data as unknown as AwardCategory & {
    program: AwardProgram & { edition: AwardEdition };
    nominees: AwardNominee[];
  };
  track('awards.category_visit', { category: id, status: row.status });
  return {
    category: row,
    program: row.program,
    edition: row.program.edition,
    nominees: (row.nominees ?? []).filter((n) => !n.archived).sort((a, b) => a.sort - b.sort),
  };
}

export async function fetchAwardNominee(id: string): Promise<{
  nominee: AwardNominee; category: AwardCategory; program: AwardProgram; edition: AwardEdition;
}> {
  const { data, error } = await supabase!
    .from('award_nominees')
    .select('*, category:award_categories(*, program:award_programs(*, edition:award_editions(*)))')
    .eq('id', id)
    .limit(1)
    .maybeSingle();
  if (error) throw new AwardsError(error.code ?? 'nominee_failed', error.message);
  if (!data) throw new AwardsError('not_found');
  const row = data as unknown as AwardNominee & {
    category: AwardCategory & { program: AwardProgram & { edition: AwardEdition } };
  };
  track('awards.nominee_visit', { nominee: id });
  return { nominee: row, category: row.category, program: row.category.program, edition: row.category.program.edition };
}

export async function fetchStandings(categoryId: string): Promise<AwardStanding[]> {
  const { data, error } = await supabase!.rpc('award_category_standings', { p_category: categoryId });
  if (error) throw new AwardsError(error.code ?? 'standings_failed', error.message);
  return (data ?? []) as unknown as AwardStanding[];
}

export async function fetchHallOfFame(): Promise<{
  editions: AwardEdition[]; winners: AwardRecognition[];
}> {
  const [{ data: editions, error: eErr }, { data: winners, error: wErr }] = await Promise.all([
    supabase!.from('award_editions')
      .select('*')
      .in('status', ['published', 'archived', 'closed', 'verifying'])
      .order('year', { ascending: false }),
    supabase!.from('award_recognitions')
      .select('*, category:award_categories(id,title,slug), edition:award_editions(id,title,year,slug), nominee:award_nominees(display_name,subtitle,image_path,tmdb_id,tmdb_media_type)')
      .eq('kind', 'winner')
      .order('created_at', { ascending: false }),
  ]);
  if (eErr) throw new AwardsError(eErr.code ?? 'hof_editions', eErr.message);
  if (wErr) throw new AwardsError(wErr.code ?? 'hof_winners', wErr.message);
  return {
    editions: (editions ?? []) as unknown as AwardEdition[],
    winners: (winners ?? []) as unknown as AwardRecognition[],
  };
}

// ── Voting (spec §9) ────────────────────────────────────────────────────────────────────────
export async function castVote(params: {
  categoryId: string; nomineeId: string; returnTo: string; nomineeName?: string;
  isAuthenticated: boolean;
}): Promise<{ ok: true; changed: boolean } | { ok: false; needsAuth: true }> {
  track('awards.vote_click', { category: params.categoryId, nominee: params.nomineeId });
  if (!params.isAuthenticated) {
    setPendingVote({
      categoryId: params.categoryId,
      nomineeId: params.nomineeId,
      returnTo: params.returnTo,
      nomineeName: params.nomineeName,
    });
    track('awards.auth_gate', { category: params.categoryId, source: 'award_vote' });
    return { ok: false, needsAuth: true };
  }
  const { data, error } = await supabase!.rpc('award_cast_vote', {
    p_category: params.categoryId,
    p_nominee: params.nomineeId,
  });
  if (error) throw new AwardsError(error.code ?? 'vote_failed', error.message);
  const changed = Boolean((data as { changed?: boolean } | null)?.changed);
  track('awards.vote_success', { category: params.categoryId, nominee: params.nomineeId, changed });
  return { ok: true, changed };
}

/** Called by the auth screens after a successful sign-in to resume the intended ballot (spec §9.1). */
export function resumePendingVoteAfterAuth(router: { push: (p: string) => void; replace: (p: string) => void }): boolean {
  const pending = takePendingVote();
  if (!pending) return false;
  track('awards.vote_success', { category: pending.categoryId, phase: 'resumed_after_auth' });
  router.replace(pending.returnTo);
  return true;
}

// ── Share URLs (spec §11.1) — every awards link is canonical and opens the exact page ────────
export const awardsPaths = {
  home: () => '/awards',
  program: (slug: string) => `/awards/program/${slug}`,
  category: (id: string) => `/awards/category/${id}`,
  nominee: (id: string) => `/awards/nominee/${id}`,
  hallOfFame: () => '/awards/hall-of-fame',
  admin: () => '/awards/admin',
};
export function awardsShareUrl(path: string): string {
  return awardsUrl(path);
}

export async function recordShare(kind: string, subjectId: string): Promise<void> {
  track('awards.share', { kind, subject: subjectId });
  await supabase!.from('award_share_assets').insert({
    subject_type: kind === 'result' || kind === 'winner' ? 'result' : kind,
    subject_id: subjectId,
    template: 'social-default',
    variant: 'portrait',
    url: awardsShareUrl(kind === 'category' ? awardsPaths.category(subjectId) : awardsPaths.home()),
    status: 'published',
  }).then(() => undefined, () => undefined); // analytics-only best effort; RLS may reject non-admins
}

// ── Admin dashboard (spec §13) — RLS admin + audited RPCs ───────────────────────────────────
export interface AwardsAdminOverview {
  editions: number; open_categories: number; pending_verification: number;
  published_results: number; total_votes: number;
  upcoming_deadlines: { category_id: string; title: string; closes_at: string }[];
  recent_actions: { action: string; subject_type: string | null; created_at: string }[];
}

export async function adminOverview(): Promise<AwardsAdminOverview> {
  const { data, error } = await supabase!.rpc('award_admin_overview');
  if (error) throw new AwardsError(error.code ?? 'admin_overview', error.message);
  return data as AwardsAdminOverview;
}

export async function adminListCategories(): Promise<
  (AwardCategory & { program: AwardProgram })[]
> {
  const { data, error } = await supabase!
    .from('award_categories')
    .select('*, program:award_programs(*)')
    .order('created_at', { ascending: false });
  if (error) throw new AwardsError(error.code ?? 'admin_categories', error.message);
  return data as unknown as (AwardCategory & { program: AwardProgram })[];
}

export async function adminListEditions(): Promise<AwardEdition[]> {
  const { data, error } = await supabase!
    .from('award_editions').select('*').order('year', { ascending: false });
  if (error) throw new AwardsError(error.code ?? 'admin_editions', error.message);
  return data as AwardEdition[];
}

async function insertReturning<T>(table: string, row: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase!.from(table).insert(row).select().limit(1).maybeSingle();
  if (error) throw new AwardsError(error.code ?? 'insert_failed', error.message);
  return data as T;
}

export const adminCreate = {
  edition: (row: { slug: string; title: string; year: number; opens_at?: string | null; closes_at?: string | null }) =>
    insertReturning<AwardEdition>('award_editions', { ...row, status: 'draft', created_by: null }),
  program: (row: { edition_id: string; family: string; slug: string; title: string; world_scope?: string | null; description?: string | null }) =>
    insertReturning<AwardProgram>('award_programs', { ...row, sort: 0, enabled: true }),
  category: (row: { program_id: string; slug: string; title: string; description?: string | null; scope?: string | null; nominee_kind?: string; nominee_limit?: number; votes_visible?: boolean; allow_vote_edit?: boolean; opens_at?: string | null; closes_at?: string | null }) =>
    insertReturning<AwardCategory>('award_categories', { ...row, status: 'draft' }),
  nominee: (row: { category_id: string; display_name: string; kind?: string; subtitle?: string | null; editorial?: string | null; tmdb_id?: number | null; tmdb_media_type?: string | null; image_path?: string | null; external_ref?: string | null }) =>
    insertReturning<AwardNominee>('award_nominees', { ...row, sort: 0, archived: false }),
  announcement: (row: { edition_id?: string | null; category_id?: string | null; type: string; title: string; body: string }) =>
    insertReturning('award_announcements', { ...row, status: 'draft' }),
};

export async function adminSetStatus(categoryId: string, status: string, reason?: string): Promise<void> {
  const { error } = await supabase!.rpc('award_admin_set_status', {
    p_category: categoryId, p_status: status, p_reason: reason ?? null,
  });
  if (error) throw new AwardsError(error.code ?? 'set_status_failed', error.message);
  track('awards.admin_action', { action: 'status', status });
}

export async function adminExtendDeadline(categoryId: string, newClosesAt: string, reason?: string): Promise<void> {
  const { error } = await supabase!.rpc('award_admin_extend_deadline', {
    p_category: categoryId, p_new_closes_at: newClosesAt, p_reason: reason ?? null,
  });
  if (error) throw new AwardsError(error.code ?? 'extend_failed', error.message);
  track('awards.admin_action', { action: 'extend_deadline' });
}

export async function adminPublishResult(input: {
  categoryId: string; winner: string; ru1?: string | null; ru2?: string | null; tieNote?: string | null; force?: boolean;
}): Promise<{ result_id: string; total_votes: number }> {
  const { data, error } = await supabase!.rpc('award_admin_publish_result', {
    p_category: input.categoryId,
    p_winner: input.winner,
    p_ru1: input.ru1 ?? null,
    p_ru2: input.ru2 ?? null,
    p_tie_note: input.tieNote ?? null,
    p_force: input.force ?? false,
  });
  if (error) throw new AwardsError(error.code ?? 'publish_failed', error.message);
  track('awards.admin_action', { action: 'publish_result', category: input.categoryId });
  return data as { result_id: string; total_votes: number };
}

export async function adminAuditLog(limit = 30): Promise<
  { id: string; action: string; subject_type: string | null; actor_kind: string; reason: string | null; created_at: string }[]
> {
  const { data, error } = await supabase!
    .from('award_audit_logs')
    .select('id, action, subject_type, actor_kind, reason, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw new AwardsError(error.code ?? 'audit_failed', error.message);
  return data ?? [];
}
