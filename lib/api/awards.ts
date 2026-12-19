/**
 * Hallyu Awards — data access, voting, campaign controls and share URLs.
 *
 * Rules enforced here and in Postgres (award_* RPCs), never on client counters:
 *  - account required to vote; pending ballot context survives the auth flow (spec §9.1)
 *  - one vote per member, per category, per day (Lagos calendar day) — award_cast_vote
 *  - everyone sees who is leading (award_leaders); percentages unlock only after the member has
 *    voted in that category (award_category_standings raises vote_to_see_results otherwise)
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
  ceremony_at?: string | null; tagline?: string | null; ceremony_live?: boolean;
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
  tier?: AwardTier; sort?: number; reveal_order?: number | null; revealed_at?: string | null;
}
export type AwardTier = 'main' | 'performance' | 'craft' | 'fan';
export const AWARD_TIERS: { key: AwardTier; title: string; blurb: string }[] = [
  { key: 'main', title: 'The Grand Honors', blurb: 'The biggest awards of the night' },
  { key: 'performance', title: 'Performance', blurb: 'The faces that moved us' },
  { key: 'craft', title: 'Craft & Sound', blurb: 'The artists behind the screen' },
  { key: 'fan', title: 'Fan Favorites', blurb: 'Pure fandom energy' },
];
export interface AwardNominee {
  id: string; category_id: string; kind: AwardCategory['nominee_kind'];
  display_name: string; subtitle: string | null; editorial: string | null;
  tmdb_id: number | null; tmdb_media_type: 'tv' | 'movie' | 'person' | null;
  image_path: string | null; sort: number; external_ref: string | null; archived: boolean;
  world?: 'K' | 'C' | 'J' | 'B' | 'Global' | null;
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
} | null | undefined, size: 'w342' | 'w500' | 'w780' = 'w500'): string | null {
  if (!n) return null;
  if (n.image_path) {
    if (/^https?:\/\//.test(n.image_path)) return n.image_path;
    if (n.tmdb_id && n.tmdb_media_type) {
      return `${TMDB_IMG}/${size}${n.image_path.startsWith('/') ? '' : '/'}${n.image_path}`;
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
        .filter((c) => c.status !== 'draft' && c.status !== 'archived')
        .sort(byEventOrder);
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
    categories: row.categories.filter((c) => c.status !== 'draft' && c.status !== 'archived').sort(byEventOrder),
  };
}

import {
  dedupeAwardNominees,
  filterCategoriesByWorld,
  formatAwardSubtitle,
  formatLiveVotePct,
  formatVoteCount,
  inferCategoryWorld,
  isPendingEligibility,
  needsCreditConfirmation,
  nextUnvotedCategoryInWorld,
  nomineeCrestLabel,
  normalizeRomanizedName,
  voteBarPct,
  type AwardsWorldFilter,
  AWARDS_WORLDS,
  worldMeta,
  parseWorldFilter,
  type AwardsWorld,
} from '../../constants/awards';

export {
  filterCategoriesByWorld,
  formatAwardSubtitle,
  formatLiveVotePct,
  formatVoteCount,
  inferCategoryWorld,
  isPendingEligibility,
  needsCreditConfirmation,
  nextUnvotedCategoryInWorld,
  nomineeCrestLabel,
  normalizeRomanizedName,
  voteBarPct,
  type AwardsWorldFilter,
  AWARDS_WORLDS,
  worldMeta,
  parseWorldFilter,
  type AwardsWorld,
};

function sanitizeNominees(raw: AwardNominee[]): AwardNominee[] {
  return dedupeAwardNominees(raw);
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
    nominees: sanitizeNominees(row.nominees ?? []),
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
  return {
    nominee: { ...row, display_name: normalizeRomanizedName(row.display_name) || row.display_name },
    category: row.category,
    program: row.category.program,
    edition: row.category.program.edition,
  };
}

function byEventOrder(a: AwardCategory, b: AwardCategory): number {
  return (a.sort ?? 0) - (b.sort ?? 0) || a.title.localeCompare(b.title);
}

/** Full standings with percentages. Returns null when the member has not voted here yet. */
export async function fetchStandings(categoryId: string): Promise<AwardStanding[] | null> {
  const { data, error } = await supabase!.rpc('award_category_standings', { p_category: categoryId });
  if (error) {
    if (/vote_to_see_results|results_not_visible|authentication/i.test(error.message ?? '') || error.code === '42501') {
      return null;
    }
    throw new AwardsError(error.code ?? 'standings_failed', error.message);
  }
  return (data ?? []) as unknown as AwardStanding[];
}

// ── The event (home, ballot, ceremony) ─────────────────────────────────────────────────────
export type EventStage = 'voting' | 'closing' | 'countdown' | 'live' | 'results';
export interface AwardLeader { category_id: string; nominee_id: string; display_name: string }
export interface AwardsEvent {
  edition: AwardEdition | null;
  categories: (AwardCategory & { nominees: AwardNominee[] })[];
  leaders: Record<string, AwardLeader>;
  turnout: { votes: number; voters: number };
  winners: Record<string, AwardRecognition>;
}

export function eventStage(edition: AwardEdition | null, now = Date.now()): EventStage {
  if (!edition) return 'voting';
  if (edition.ceremony_live) return 'live';
  if (edition.status === 'published' || edition.status === 'archived') return 'results';
  const close = edition.closes_at ? new Date(edition.closes_at).getTime() : null;
  const ceremony = edition.ceremony_at ? new Date(edition.ceremony_at).getTime() : null;
  if (edition.status === 'closed' || edition.status === 'verifying' || (close && now >= close)) {
    if (ceremony && now >= ceremony + 4 * 3600 * 1000) return 'results';
    return 'countdown';
  }
  if (close && close - now < 48 * 3600 * 1000) return 'closing';
  return 'voting';
}

export async function fetchAwardsEvent(): Promise<AwardsEvent> {
  const { data: editions, error } = await supabase!
    .from('award_editions')
    .select('*')
    .neq('status', 'draft')
    .order('year', { ascending: false })
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw new AwardsError(error.code ?? 'event_failed', error.message);
  const edition = (editions?.[0] as AwardEdition | undefined) ?? null;
  if (!edition) return { edition: null, categories: [], leaders: {}, turnout: { votes: 0, voters: 0 }, winners: {} };

  const [cats, leaders, turnout, recs] = await Promise.all([
    supabase!
      .from('award_categories')
      .select('*, program:award_programs!inner(edition_id, enabled), nominees:award_nominees(*)')
      .eq('program.edition_id', edition.id)
      .eq('program.enabled', true)
      .neq('status', 'archived')
      .neq('status', 'draft'),
    supabase!.rpc('award_leaders', { p_edition: edition.id }),
    supabase!.rpc('award_turnout', { p_edition: edition.id }),
    supabase!
      .from('award_recognitions')
      .select('*, nominee:award_nominees(display_name,subtitle,image_path,tmdb_id,tmdb_media_type)')
      .eq('edition_id', edition.id)
      .eq('kind', 'winner'),
  ]);
  if (cats.error) throw new AwardsError(cats.error.code ?? 'event_categories', cats.error.message);
  const categories = ((cats.data ?? []) as unknown as (AwardCategory & { nominees: AwardNominee[] })[])
    .map((c) => ({ ...c, nominees: sanitizeNominees(c.nominees ?? []) }))
    .sort(byEventOrder);
  const leaderMap: Record<string, AwardLeader> = {};
  for (const l of (leaders.data ?? []) as AwardLeader[]) leaderMap[l.category_id] = l;
  const winners: Record<string, AwardRecognition> = {};
  for (const r of (recs.data ?? []) as unknown as AwardRecognition[]) winners[r.category_id] = r;
  track('awards.visit', { edition: edition.slug });
  return {
    edition,
    categories,
    leaders: leaderMap,
    turnout: (turnout.data as { votes: number; voters: number } | null) ?? { votes: 0, voters: 0 },
    winners,
  };
}

/** The signed-in member's votes: today's pick per category + lifetime vote count per category. */
export interface MyBallot {
  today: Record<string, string>;
  total: Record<string, number>;
  /** Your most recent pick in each category (category id → nominee id). */
  picks?: Record<string, string>;
}
export function lagosDay(d = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return new Date(d.getTime() + 3600 * 1000).toISOString().slice(0, 10);
  }
}
export async function fetchMyBallot(signedIn: boolean): Promise<MyBallot> {
  const empty: MyBallot = { today: {}, total: {} };
  if (!signedIn || !supabase) return empty;
  // RLS (award_votes_own_read) returns only the caller's own rows.
  const { data, error } = await supabase
    .from('award_votes')
    .select('category_id, nominee_id, vote_day');
  if (error) return empty;
  const day = lagosDay();
  const picks: Record<string, string> = {};
  const pickDay: Record<string, string> = {};
  for (const v of (data ?? []) as { category_id: string; nominee_id: string; vote_day: string }[]) {
    empty.total[v.category_id] = (empty.total[v.category_id] ?? 0) + 1;
    if (v.vote_day === day) empty.today[v.category_id] = v.nominee_id;
    if (!pickDay[v.category_id] || v.vote_day >= pickDay[v.category_id]) {
      pickDay[v.category_id] = v.vote_day;
      picks[v.category_id] = v.nominee_id;
    }
  }
  empty.picks = picks;
  return empty;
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
  if (error && /vote_already_cast_today/.test(error.message ?? '')) {
    throw new AwardsError('already_today', 'You already voted in this category today. Come back tomorrow.');
  }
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
  category: (id: string, world?: AwardsWorldFilter | null) =>
    world && world !== 'all' ? `/awards/category/${id}?world=${encodeURIComponent(world)}` : `/awards/category/${id}`,
  nominee: (id: string) => `/awards/nominee/${id}`,
  hallOfFame: () => '/awards/hall-of-fame',
  ceremony: () => '/awards/ceremony',
  myPicks: () => '/awards/my-picks',
  admin: () => '/awards/admin',
};

/** Public link a shared picks card points to, tagged so visits from shares are countable. */
export function awardsInviteUrl(source: string, world?: AwardsWorldFilter | null): string {
  const q = new URLSearchParams({ utm_source: source, utm_medium: 'social', utm_campaign: 'awards2026' });
  if (world && world !== 'all' && world !== 'Global') q.set('world', world);
  return `${awardsUrl('/awards')}?${q.toString()}`;
}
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

// ── Ceremony controls (admin) ───────────────────────────────────────────────────────────────
export async function adminCloseVoting(editionId: string, reason?: string): Promise<number> {
  const { data, error } = await supabase!.rpc('award_admin_close_voting', { p_edition: editionId, p_reason: reason ?? null });
  if (error) throw new AwardsError(error.code ?? 'close_failed', error.message);
  track('awards.admin_action', { action: 'close_voting' });
  return (data as { closed?: number } | null)?.closed ?? 0;
}
export async function adminSetCeremonyLive(editionId: string, live: boolean): Promise<void> {
  const { error } = await supabase!.rpc('award_admin_set_ceremony_live', { p_edition: editionId, p_live: live });
  if (error) throw new AwardsError(error.code ?? 'live_failed', error.message);
  track('awards.admin_action', { action: live ? 'ceremony_live' : 'ceremony_off' });
}
export async function adminReveal(categoryId: string): Promise<{ winner: string; total_votes: number }> {
  const { data, error } = await supabase!.rpc('award_admin_reveal', { p_category: categoryId });
  if (error) throw new AwardsError(error.code ?? 'reveal_failed', error.message);
  track('awards.admin_action', { action: 'reveal', category: categoryId });
  return data as { winner: string; total_votes: number };
}
