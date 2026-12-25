import test from 'node:test';
import assert from 'node:assert/strict';
import {
  WRAPPED_2026_LAUNCH_ISO,
  buildCeremonySlides,
  buildWrappedSummary,
  isWrapped2026Live,
  shouldAutoOpenWrapped2026,
  wrapped2026SeenKey,
} from '../../lib/wrapped2026';
import type { AwardCategory, AwardNominee, AwardRecognition } from '../../lib/api/awards';

test('isWrapped2026Live activates strictly at Dec 31, 2026 8:00 PM WAT (19:00 UTC)', () => {
  const launch = Date.parse(WRAPPED_2026_LAUNCH_ISO);
  assert.equal(isWrapped2026Live(launch - 1000), false);
  assert.equal(isWrapped2026Live(launch), true);
  assert.equal(isWrapped2026Live(launch + 60_000), true);
});

test('shouldAutoOpenWrapped2026 triggers once after launch and skips protected routes', () => {
  const after = Date.parse(WRAPPED_2026_LAUNCH_ISO) + 5000;
  const before = Date.parse(WRAPPED_2026_LAUNCH_ISO) - 5000;

  assert.equal(
    shouldAutoOpenWrapped2026({
      signedIn: true,
      hydrated: true,
      userId: 'u1',
      alreadySeen: false,
      pathname: '/(tabs)',
      nowMs: after,
    }),
    true,
  );
  assert.equal(
    shouldAutoOpenWrapped2026({
      signedIn: true,
      hydrated: true,
      userId: 'u1',
      alreadySeen: false,
      pathname: '/(tabs)',
      nowMs: before,
    }),
    false,
  );
  assert.equal(
    shouldAutoOpenWrapped2026({
      signedIn: true,
      hydrated: true,
      userId: 'u1',
      alreadySeen: true,
      pathname: '/(tabs)',
      nowMs: after,
    }),
    false,
  );
  assert.equal(
    shouldAutoOpenWrapped2026({
      signedIn: true,
      hydrated: true,
      userId: 'u1',
      alreadySeen: false,
      pathname: '/awards/ceremony',
      nowMs: after,
    }),
    false,
  );
  assert.equal(wrapped2026SeenKey('u1'), 'hallyu.wrapped2026.seen.u1');
});

test('buildWrappedSummary gives encouraging zero-post Founding Member copy', () => {
  const s = buildWrappedSummary({
    displayName: 'Sarah Kim',
    handle: 'sarahk',
    joinedAt: '2026-11-12T10:00:00Z',
    foundingCount: 66,
    worlds: ['K-Drama', 'Anime'],
    watchlistCount: 4,
    completedCount: 0,
    postCount: 0,
    ballotPickCount: 3,
    matchedWinnersCount: 0,
    publishedWinnersCount: 0,
  });
  assert.equal(s.firstName, 'Sarah');
  assert.match(s.foundingBadge, /66/);
  assert.match(s.moraleHeadline, /2027/);
  assert.match(s.shareCaption, /hallyuapp\.vercel\.app\/wrapped/);
  assert.match(s.feedPostBody, /#HallyuWrapped2026/);
});

test('buildCeremonySlides puts headline awards last and supports admin preview when unpublished', () => {
  const makeCat = (id: string, slug: string, title: string, order: number): AwardCategory & { nominees: AwardNominee[] } => ({
    id,
    program_id: 'p1',
    slug,
    title,
    description: null,
    scope: null,
    nominee_kind: 'title',
    nominee_limit: 5,
    votes_visible: true,
    allow_vote_edit: false,
    tie_rule: 'shared',
    status: 'open',
    opens_at: null,
    closes_at: null,
    share_cards: [],
    reveal_order: order,
    nominees: [
      {
        id: `n-${id}`,
        category_id: id,
        kind: 'title',
        display_name: `Winner ${title}`,
        subtitle: '2026',
        editorial: null,
        image_path: null,
        tmdb_id: null,
        tmdb_media_type: null,
        sort: 1,
        external_ref: null,
        archived: false,
      },
    ],
  });

  const cats = [
    makeCat('c1', 'drama-of-the-year', 'Drama of the Year', 1),
    makeCat('c2', 'best-ost', 'Best OST', 2),
  ];

  assert.equal(buildCeremonySlides(cats, {}, false).length, 0);

  const preview = buildCeremonySlides(cats, {}, true);
  assert.equal(preview.length, 2);
  assert.equal(preview[0]!.categoryTitle, 'Best OST');
  assert.equal(preview[1]!.categoryTitle, 'Drama of the Year');
  assert.equal(preview[1]!.isHeadline, true);
  assert.equal(preview[0]!.isPreview, true);

  const realWinner: Record<string, AwardRecognition> = {
    c1: {
      id: 'r1',
      category_id: 'c1',
      winner_nominee_id: 'n-c1',
      runner_up_1: null,
      runner_up_2: null,
      published_at: '2026-12-31T19:00:00Z',
      created_at: '2026-12-31T19:00:00Z',
      nominee: cats[0]!.nominees[0]!,
    } as unknown as AwardRecognition,
  };
  const live = buildCeremonySlides(cats, realWinner, true);
  assert.equal(live.length, 1);
  assert.equal(live[0]!.isPreview, false);
});
