import test from 'node:test';
import assert from 'node:assert/strict';
import { normaliseDetail } from '../../lib/watchModel';
import { resolvePreferredDub } from '../../lib/watchRules';
import { buildCaptionFetchOrder, pickCaptionTrack } from '../../lib/subtitles';
import { computeAudioPlaybackPlan } from '../../lib/audioPlaybackPlan';
import {
  AWARDS_DEFAULT_CLOSE_ISO,
  AWARDS_PROGRAMS,
  categoryPhase,
  countdownParts,
  dedupeAwardNominees,
  filterCategoriesByWorld,
  formatAwardSubtitle,
  formatLiveVotePct,
  formatVoteCount,
  formatWAT,
  inferCategoryWorld,
  isPendingEligibility,
  needsCreditConfirmation,
  nextUnvotedCategoryInWorld,
  nomineeCrestLabel,
  normalizeRomanizedName,
  voteBarPct,
} from '../../lib/awardsLogic';
import {
  isNewerWebVersion,
  shouldDeferAutoReload,
  shouldRunAndroidAutoCheck,
} from '../../lib/autoUpdateLogic';
import { emptyProject, NEUTRAL_GRADE } from '../../lib/studio/project';
import { applyNariProposal, validateNariProposal } from '../../lib/studio/nariProposal';

test('Watch dub normalization and language resolution', () => {
  const detail = normaliseDetail({
    subject: {
      subjectId: 'root-100',
      title: 'Lovely Runner',
      detailPath: '/detail/lovely-runner',
      dubs: [
        { subjectId: 'dub-en', detailPath: '/detail/lovely-runner-en', lanName: 'English', lanCode: 'en' },
        { subjectId: 'dub-en', detailPath: '/detail/lovely-runner-en', lanName: 'English', lanCode: 'en' },
        { subjectId: 'dub-es', detailPath: '/detail/lovely-runner-es', lanName: 'Spanish Dub', lanCode: 'es' },
      ],
    },
    resource: {
      seasons: [{ se: 1, maxEp: 16 }],
    },
  });

  assert.ok(detail);
  assert.equal(detail.dubs.length, 2);
  assert.equal(detail.dubs[0]?.subjectId, 'dub-en');
  assert.equal(detail.dubs[1]?.lanName, 'Spanish Dub');

  const pickedDub = resolvePreferredDub(detail.subjectId, detail.detailPath, detail.dubs, 'spanish dub');
  assert.deepEqual(pickedDub, {
    subjectId: 'dub-es',
    detailPath: '/detail/lovely-runner-es',
    lanName: 'Spanish Dub',
  });

  const original = resolvePreferredDub(detail.subjectId, detail.detailPath, detail.dubs, null);
  assert.deepEqual(original, {
    subjectId: 'root-100',
    detailPath: '/detail/lovely-runner',
    lanName: null,
  });

  const unknown = resolvePreferredDub(detail.subjectId, detail.detailPath, detail.dubs, 'French');
  assert.deepEqual(unknown, {
    subjectId: 'root-100',
    detailPath: '/detail/lovely-runner',
    lanName: null,
  });
});

test('Subtitle lookup order falls back from active dub to root title and picks preferred language', () => {
  const order = buildCaptionFetchOrder(
    { subjectId: 'dub-es', detailPath: '/detail/lovely-runner-es', season: 1, episode: 4 },
    { subjectId: 'root-100', detailPath: '/detail/lovely-runner', season: 1, episode: 1 },
  );
  assert.deepEqual(order, [
    { subjectId: 'dub-es', detailPath: '/detail/lovely-runner-es', season: 1, episode: 4 },
    { subjectId: 'root-100', detailPath: '/detail/lovely-runner', season: 1, episode: 4 },
  ]);

  const sameOrder = buildCaptionFetchOrder(
    { subjectId: 'root-100', detailPath: '/detail/lovely-runner', season: 1, episode: 4 },
    { subjectId: 'root-100', detailPath: '/detail/lovely-runner', season: 1, episode: 4 },
  );
  assert.equal(sameOrder.length, 1);

  const tracks = [
    { language: 'ko', label: 'Korean' },
    { language: 'en-US', label: 'English' },
    { language: 'es', label: 'Spanish' },
  ];
  assert.equal(pickCaptionTrack(tracks, 'Spanish')?.language, 'es');
  assert.equal(pickCaptionTrack(tracks, 'en')?.language, 'en-US');
  assert.equal(pickCaptionTrack(tracks, 'ja')?.language, 'en-US');
});

test('OST audio playback planner prevents 17s cutoff and supports 300s full tracks', () => {
  // Short 17s segment targeting 30s loops cleanly
  const shortPlan = computeAudioPlaybackPlan({
    mediaDurationSec: 30,
    trimStartSec: 13,
    trimEndSec: 30,
    targetDurationSec: 30,
    loopAudio: true,
  });
  assert.equal(shortPlan.loop, true);
  assert.equal(shortPlan.startSec, 13);
  assert.equal(shortPlan.loopStartSec, 13);
  assert.equal(shortPlan.loopEndSec, 30);
  assert.equal(shortPlan.targetDurationSec, 30);

  // Full song up to 300s plays straight through without truncation at 180s
  const fullPlan = computeAudioPlaybackPlan({
    mediaDurationSec: 245,
    trimStartSec: 0,
    trimEndSec: 245,
    targetDurationSec: 245,
    loopAudio: true,
  });
  assert.equal(fullPlan.loop, false);
  assert.equal(fullPlan.targetDurationSec, 245);

  // Over-300s song respects 300s safety ceiling
  const cappedPlan = computeAudioPlaybackPlan({
    mediaDurationSec: 420,
    targetDurationSec: 420,
    loopAudio: false,
  });
  assert.equal(cappedPlan.targetDurationSec, 300);
});

test('Pure Awards helpers compute WAT formatting, countdowns, and phases', () => {
  assert.equal(AWARDS_PROGRAMS.length, 3);
  assert.match(formatWAT(AWARDS_DEFAULT_CLOSE_ISO), /WAT$/);
  assert.equal(formatWAT(null), 'To be scheduled');

  const future = countdownParts('2026-12-25T20:00:00Z', Date.parse('2026-12-24T19:00:00Z'));
  assert.equal(future.done, false);
  assert.equal(future.d, '01');
  assert.equal(future.h, '01');

  const elapsed = countdownParts('2026-12-20T00:00:00Z', Date.parse('2026-12-24T00:00:00Z'));
  assert.equal(elapsed.done, true);

  assert.equal(
    categoryPhase('active', '2026-12-26T00:00:00Z', '2026-12-30T00:00:00Z', Date.parse('2026-12-20T00:00:00Z')),
    'scheduled',
  );
  assert.equal(
    categoryPhase('active', '2026-12-01T00:00:00Z', '2026-12-21T00:00:00Z', Date.parse('2026-12-20T00:00:00Z')),
    'closing_soon',
  );
  assert.equal(categoryPhase('published', null, null), 'published');
});

test('Awards world inference, Romanization cleanup, subtitle formatting, and eligibility flags', () => {
  assert.equal(normalizeRomanizedName('  Byeon   Woo-seok  (K) '), 'Byeon Woo-seok');
  assert.equal(normalizeRomanizedName('Kim Ji-won (C)'), 'Kim Ji-won');
  assert.equal(normalizeRomanizedName('Chŏng Ha-eun [pending]'), 'Chong Ha-eun');
  assert.equal(normalizeRomanizedName(null), '');

  assert.equal(inferCategoryWorld({ slug: 'k-drama-of-the-year', title: 'K-Drama of the Year' }), 'K');
  assert.equal(inferCategoryWorld({ slug: 'c-best-ost', title: 'C-Drama Best OST' }), 'C');
  assert.equal(
    inferCategoryWorld({
      slug: 'fans-choice-drama-of-the-year',
      title: "Fans' Choice — Drama of the Year",
      nominees: [{ world: 'K' }, { world: 'C' }],
    }),
    'Global',
  );
  assert.equal(inferCategoryWorld({ nominees: [{ world: 'K' }, { world: 'K' }] }), 'K');

  assert.equal(needsCreditConfirmation('main theme [confirm credit]'), true);
  assert.equal(needsCreditConfirmation('MBC · IU & Byeon Woo-seok'), false);
  assert.equal(formatAwardSubtitle('main theme [confirm credit]'), 'main theme');
  assert.equal(formatAwardSubtitle('tvN; pending verification (2nd slot)'), 'tvN');
  assert.equal(formatAwardSubtitle('  [pending]  '), null);

  assert.equal(isPendingEligibility('Perfect Crown', 'Still airing before Dec 25'), true);
  assert.equal(isPendingEligibility('Future Show [pending]', null), true);
  assert.equal(isPendingEligibility('Agent Kim Reactivated', 'SBS · 23.1% peak'), false);

  assert.equal(nomineeCrestLabel('K'), 'K-DRAMA');
  assert.equal(nomineeCrestLabel('C', 1), 'C-DRAMA · #1');
  assert.equal(nomineeCrestLabel('Global'), 'GLOBAL');

  // K-Movie & C-Movie inference
  assert.equal(inferCategoryWorld({ slug: 'k-movie-awards', title: 'Best K-Movie' }), 'K');
  assert.equal(inferCategoryWorld({ slug: 'c-best-film', title: 'Best Film (China)', scope: 'C-Movie' }), 'C');
  assert.equal(inferCategoryWorld({ slug: 'c-best-actor-movie', title: 'Best Actor (C-Movie)' }), 'C');

  // Anime world (J)
  assert.equal(inferCategoryWorld({ slug: 'a-anime-of-the-year', title: 'Anime of the Year', scope: 'Anime' }), 'J');
  assert.equal(inferCategoryWorld({ slug: 'a-best-film', title: 'Best Anime Film' }), 'J');
  assert.equal(inferCategoryWorld({ nominees: [{ world: 'J' }, { world: 'J' }] }), 'J');
  assert.equal(nomineeCrestLabel('J', 2), 'ANIME · #2');

  // Live percentage formatting to 0.001% precision
  assert.equal(formatLiveVotePct(42), '42.000%');
  assert.equal(formatLiveVotePct(33.3334), '33.333%');
  assert.equal(formatLiveVotePct(0.001), '0.001%');
  assert.equal(formatLiveVotePct(-5), '0.000%');
  assert.equal(formatLiveVotePct(120), '100.000%');
  assert.equal(formatLiveVotePct(null), '0.000%');
});

test('Awards world scoping filters categories, advances within world, and keeps dual-work actors', () => {
  const cats = [
    { id: 'k1', slug: 'k-daesang', title: 'Grand Prize (Daesang)', status: 'open' },
    { id: 'k2', slug: 'k-best-drama', title: 'Best K-Drama', status: 'open' },
    { id: 'c1', slug: 'c-grand-prix', title: 'Grand Prix (China)', status: 'open' },
    { id: 'c2', slug: 'c-best-film', title: 'Best C-Movie', status: 'open' },
    { id: 'k3', slug: 'k-movie-awards', title: 'Best K-Movie', status: 'closed' },
  ];

  assert.deepEqual(filterCategoriesByWorld(cats, 'K').map((c) => c.id), ['k1', 'k2', 'k3']);
  assert.deepEqual(filterCategoriesByWorld(cats, 'C').map((c) => c.id), ['c1', 'c2']);
  assert.equal(filterCategoriesByWorld(cats, 'all').length, 5);

  // Scoped "Next award" stays strictly in K when active world is K
  assert.equal(nextUnvotedCategoryInWorld(cats, 'k1', { k1: 'n1' }, 'K'), 'k2');
  assert.equal(nextUnvotedCategoryInWorld(cats, 'k2', { k1: 'n1', k2: 'n2' }, 'K'), null);
  // Scoped "Next award" stays strictly in C when active world is C
  assert.equal(nextUnvotedCategoryInWorld(cats, 'c1', { c1: 'n3' }, 'C'), 'c2');
  // Unscoped advances across K -> C
  assert.equal(nextUnvotedCategoryInWorld(cats, 'k2', { k1: 'n1', k2: 'n2' }, 'all'), 'c1');

  // Same actor appearing in two distinct works stays in slate; exact work duplicate collapses
  const deduped = dedupeAwardNominees([
    { display_name: 'Tian Xiwei', subtitle: 'Pursuit of Jade', sort: 1, archived: false },
    { display_name: 'Tian Xiwei', subtitle: 'Where the Mask Ends', sort: 2, archived: false },
    { display_name: 'Tian Xiwei (C)', subtitle: 'Pursuit of Jade', sort: 3, archived: false },
    { display_name: 'Sun Qian', subtitle: 'The Early Spring', sort: 4, archived: false },
    { display_name: 'Sun Qian', subtitle: 'Love Story in the 1970s', sort: 5, archived: false },
  ]);
  assert.equal(deduped.length, 4);
  assert.deepEqual(
    deduped.map((d) => `${d.display_name} (${d.subtitle})`),
    [
      'Tian Xiwei (Pursuit of Jade)',
      'Tian Xiwei (Where the Mask Ends)',
      'Sun Qian (The Early Spring)',
      'Sun Qian (Love Story in the 1970s)',
    ],
  );
});

test('Nari Cut validator & applier mutate clips safely and reject invalid ops', () => {
  const project = emptyProject();
  project.clips = [
    {
      id: 'clip-1',
      uri: 'file:///clip1.mp4',
      label: 'Clip 1',
      still: false,
      sourceDurationMs: 6000,
      inMs: 0,
      outMs: 6000,
      speed: 1,
      volume: 1,
      muted: false,
      filterId: 'none',
      grade: { ...NEUTRAL_GRADE },
      effects: [],
      rotate: 0,
      flipH: false,
      flipV: false,
      fitMode: 'cover',
      kenBurns: null,
      transitionOut: null,
    },
  ];

  const proposal = validateNariProposal(
    {
      title: 'Neon Seoul Cut',
      creativeDirection: 'Tight pacing with warm grade',
      ratio: '9:16',
      clips: [
        {
          clipId: 'clip-1',
          inMs: 500,
          outMs: 4500,
          speed: 1.5,
          filterId: 'seoul-nights',
          effects: ['bokeh', 'made-up-fx'],
          transitionOut: { id: 'crossfade', durationMs: 450 },
        },
        {
          clipId: 'missing-clip',
          filterId: 'seoul-nights',
        },
      ],
      overlays: [{ kind: 'caption', text: 'Seoul Nights', startMs: 200, endMs: 2200 }],
      audioPlan: { syncToBeats: true, duckMusic: true, note: 'Drop on snare' },
    },
    project,
  );

  assert.equal(proposal.clipDecisions.length, 1);
  assert.deepEqual(proposal.clipDecisions[0]?.effects, ['bokeh']);
  assert.ok(proposal.unsupportedOps.some((op) => op.includes('made-up-fx')));
  assert.ok(proposal.unsupportedOps.some((op) => op.includes('missing-clip')));

  const applied = applyNariProposal(
    project,
    proposal,
    {
      clips: new Set(['clip-1']),
      overlays: new Set([0]),
      applyRatio: true,
    },
    'review',
    'Make it punchier',
  );

  assert.equal(applied.name, 'Neon Seoul Cut');
  assert.equal(applied.clips[0]?.inMs, 500);
  assert.equal(applied.clips[0]?.outMs, 4500);
  assert.equal(applied.clips[0]?.speed, 1.5);
  assert.equal(applied.clips[0]?.filterId, 'seoul-nights');
  assert.equal(applied.overlays.length, 1);
  assert.equal(applied.nariHistory?.length, 1);
});

test('Awards vote counts format singular/plural votes and scale bar width cleanly without 100% labels', () => {
  assert.equal(formatVoteCount(0), '0 votes');
  assert.equal(formatVoteCount(1), '1 vote');
  assert.equal(formatVoteCount(2), '2 votes');
  assert.equal(formatVoteCount(1248), '1,248 votes');
  assert.equal(formatVoteCount(-4), '0 votes');
  assert.equal(formatVoteCount(null), '0 votes');

  assert.equal(voteBarPct(0, 1), 0);
  assert.equal(voteBarPct(1, 1), 100);
  assert.equal(voteBarPct(1, 2), 50);
  assert.equal(voteBarPct(1, 100), 4);
});

test('Auto-update version comparison, reload cooldown/busy guard, and Android check throttle behave safely', () => {
  assert.equal(
    isNewerWebVersion(
      { commit: 'abc1111', builtAt: '2026-12-18T00:00:00.000Z', swBuildId: 'abc1111-1' },
      { commit: 'abc1111', builtAt: '2026-12-18T00:00:00.000Z', swBuildId: 'abc1111-1' },
    ),
    false,
  );
  assert.equal(
    isNewerWebVersion(
      { commit: 'abc1111', swBuildId: 'abc1111-1' },
      { commit: 'def2222', swBuildId: 'def2222-2' },
    ),
    true,
  );
  assert.equal(
    isNewerWebVersion(
      { entryBundles: ['entry-aaa.js'] },
      { entryBundles: ['entry-bbb.js'] },
    ),
    true,
  );
  assert.equal(isNewerWebVersion({ commit: 'abc1111' }, null), false);

  assert.equal(
    shouldDeferAutoReload({ isBusy: true, nowMs: 100_000, lastReloadAttemptMs: 0 }),
    true,
  );
  assert.equal(
    shouldDeferAutoReload({ isBusy: false, nowMs: 50_000, lastReloadAttemptMs: 40_000 }),
    true,
  );
  assert.equal(
    shouldDeferAutoReload({ isBusy: false, nowMs: 100_000, lastReloadAttemptMs: 40_000 }),
    false,
  );

  assert.equal(shouldRunAndroidAutoCheck({ nowMs: 10_000, lastCheckMs: 0 }), true);
  assert.equal(shouldRunAndroidAutoCheck({ nowMs: 100_000, lastCheckMs: 90_000 }), false);
  assert.equal(shouldRunAndroidAutoCheck({ nowMs: 100_000, lastCheckMs: 90_000, isMandatory: true }), true);
  assert.equal(shouldRunAndroidAutoCheck({ nowMs: 2_000_000, lastCheckMs: 100_000 }), true);
});

