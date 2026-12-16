import test from 'node:test';
import assert from 'node:assert/strict';
import {
  IN_FLIGHT_PUBLISH_GRACE_MS,
  isServerPostRemoved,
  pruneInactivePosts,
  selectReconcileCandidateIds,
} from '../lib/syncReconcile';
import {
  buildFullPostExcerpt,
  resolveNotificationFullBody,
} from '../lib/notificationFormat';
import {
  formatDaySeparator,
  formatQuotedDm,
  formatUploadPercent,
  parseQuotedDm,
  previewDmBody,
  shouldShowDaySeparator,
} from '../lib/dmFormat';
import {
  effectiveDramaStatus,
  filterByReleaseYear,
  formatDramaStatusLabel,
  getCatalogYears,
  isGenuinelyAiring,
  recencyAdjustmentForBillboard,
} from '../lib/exploreAccuracy';
import { parseRichTokens, splitPostHashtags } from '../lib/postTextFormat';
import {
  appendOstToBody,
  clampTrimWindow,
  extractOstFromBody,
  formatTrackDuration,
  normalizeAudiusTracks,
  normalizeItunesTracks,
  parseOstParam,
  serializeOstParam,
} from '../lib/api/ost';
import {
  buildExportFilename,
  computeVideoCardLayout,
  pickSupportedVideoMimeType,
  resolvePostVideoUri,
  toEvenDimension,
  wrapCanvasLines,
} from '../lib/videoCardExport';
import {
  buildBeatCutTimeline,
  computeCutDuration,
  effectiveClipDuration,
  getActiveClipAtTime,
  getActiveSubtitleAtTime,
  getLutCanvasFilter,
  moveClip,
  splitClipAtOffset,
  type CutClip,
  type CutSubtitle,
} from '../lib/hallyuCut';
import { buildNariBeatCutTemplate, buildNariHookSuggestions } from '../lib/nariEditAssist';
import { formatShortBadge, resolveShortCoverUri } from '../lib/shortDisplay';
import { formatCountdownToIso, formatPartyClock } from '../lib/watchParty';
import { FANDOM_IDS, fandomById, formatFandomOf, isFilm, worldToFormat } from '../lib/fandoms';
import { hasGlobalSearchIntent } from '../lib/globalSearchIntent';
import { parseVibeQuery, rankVibeResults } from '../lib/vibeFinder';
import {
  HOME_FEED_CATEGORIES,
  homeFeedFilterLabel,
  isPostSnoozed,
  isSnoozeActive,
  matchesHomeFeedFilter,
  type FeedSnooze,
} from '../lib/homeFeedFilter';
import { computeAudioVideoCardLayout } from '../lib/videoCardExport';
import type { Drama, Post } from '../lib/model';

test('syncReconcile: detects deleted, removed, and hidden server posts', () => {
  assert.equal(isServerPostRemoved('DELETE', 'active'), true);
  assert.equal(isServerPostRemoved('UPDATE', 'removed'), true);
  assert.equal(isServerPostRemoved('UPDATE', 'deleted'), true);
  assert.equal(isServerPostRemoved('UPDATE', 'hidden'), true);
  assert.equal(isServerPostRemoved('UPDATE', 'active'), false);
  assert.equal(isServerPostRemoved('INSERT', 'active'), false);
});

test('syncReconcile: prunes gone candidate posts while keeping alive and non-candidate posts', () => {
  const mk = (id: string, createdAt: string) =>
    ({ id, createdAt } as unknown as Parameters<typeof pruneInactivePosts>[0][number]);
  const posts = [
    mk('11111111-1111-1111-1111-111111111111', '2026-01-01T00:00:00.000Z'),
    mk('22222222-2222-2222-2222-222222222222', '2026-01-01T00:00:00.000Z'),
    mk('local-in-flight', '2026-12-11T00:00:00.000Z'),
  ];
  const candidateIds = [
    '11111111-1111-1111-1111-111111111111',
    '22222222-2222-2222-2222-222222222222',
  ];
  const aliveIds = new Set(['11111111-1111-1111-1111-111111111111']);
  const kept = pruneInactivePosts(posts, candidateIds, aliveIds);
  assert.deepEqual(
    kept.map((p) => p.id),
    ['11111111-1111-1111-1111-111111111111', 'local-in-flight'],
  );
});

test('syncReconcile: selects stale UUID posts while skipping fresh in-flight and non-UUID drafts', () => {
  const now = 1_700_000_000_000;
  const freshIso = new Date(now - 10_000).toISOString();
  const staleIso = new Date(now - IN_FLIGHT_PUBLISH_GRACE_MS - 10_000).toISOString();
  const isUuid = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
  const mk = (id: string, createdAt: string) =>
    ({ id, createdAt } as unknown as Parameters<typeof selectReconcileCandidateIds>[0][number]);

  const localPosts = [
    mk('11111111-1111-1111-1111-111111111111', staleIso),
    mk('22222222-2222-2222-2222-222222222222', freshIso),
    mk('local-draft-1', staleIso),
  ];
  const candidates = selectReconcileCandidateIds(localPosts, isUuid, now);
  assert.deepEqual(candidates, ['11111111-1111-1111-1111-111111111111']);
});

test('notificationFormat: preserves full unclipped long post body instead of 60-char slice', () => {
  const longBody =
    'Fresh K-drama casting scoop and upcoming lineup for Q4: the director of Signal is teaming up with Kim Tae-ri for a 12-episode noir thriller filmed across Busan and Seoul, with a live premiere Q&A scheduled for next Friday evening.';
  const samplePost = {
    title: 'Q4 Casting Scoop',
    verdict: 'Must-watch noir lineup',
    body: longBody,
  } as unknown as NonNullable<Parameters<typeof buildFullPostExcerpt>[0]>;
  const excerpt = buildFullPostExcerpt(samplePost);

  assert.ok(excerpt.full && excerpt.full.includes(longBody), 'full notification text must not truncate at 60 chars');
  assert.ok(excerpt.full && excerpt.full.includes('Q4 Casting Scoop'));
  assert.ok(excerpt.preview && excerpt.preview.length <= 140);

  const resolved = resolveNotificationFullBody(
    { body: 'Short snippet...' },
    excerpt.preview,
    excerpt.full,
  );
  assert.equal(resolved, excerpt.full);
});

test('dmFormat: encodes and parses quoted replies cleanly without breaking plain messages', () => {
  const encoded = formatQuotedDm(
    { senderLabel: 'Mina', excerpt: 'Did you finish episode 12 yet?!' },
    'Yes!! That rooftop scene wrecked me.',
  );
  const parsed = parseQuotedDm(encoded);
  assert.deepEqual(parsed.quote, {
    senderLabel: 'Mina',
    excerpt: 'Did you finish episode 12 yet?!',
  });
  assert.equal(parsed.text, 'Yes!! That rooftop scene wrecked me.');

  const plain = parseQuotedDm('Just a normal message with no quote');
  assert.equal(plain.quote, null);
  assert.equal(plain.text, 'Just a normal message with no quote');

  assert.equal(previewDmBody(encoded), 'Yes!! That rooftop scene wrecked me.');
  assert.equal(previewDmBody('📷 Photo', { messageType: 'image' }), 'Sent a photo');
  assert.equal(previewDmBody('Sunset over Han River', { messageType: 'image' }), 'Photo · Sunset over Han River');
});

test('dmFormat: day separators and upload percentages behave accurately', () => {
  const now = new Date('2026-12-11T15:00:00.000Z');
  const todayIso = '2026-12-11T12:00:00.000Z';
  const yestIso = '2026-12-10T18:00:00.000Z';

  assert.equal(shouldShowDaySeparator(undefined, todayIso), true);
  assert.equal(shouldShowDaySeparator(todayIso, '2026-12-11T14:30:00.000Z'), false);
  assert.equal(shouldShowDaySeparator(yestIso, todayIso), true);
  assert.equal(formatDaySeparator(todayIso, now), 'Today');
  assert.equal(formatDaySeparator(yestIso, now), 'Yesterday');

  assert.equal(formatUploadPercent(0, 1000), 0);
  assert.equal(formatUploadPercent(450, 1000), 45);
  assert.equal(formatUploadPercent(1200, 1000), 100);
  assert.equal(formatUploadPercent(100, 0), null);
});

test('exploreAccuracy: rejects stale 2006 legacy airing flags while accepting genuine airing shows', () => {
  const nowMs = Date.parse('2026-12-11T12:00:00.000Z');
  assert.deepEqual(getCatalogYears(nowMs), { currentYear: 2026, lastYear: 2025 });

  const oldStale = { status: 'airing' as const, year: 2006, nextEpisodeAt: undefined };
  assert.equal(isGenuinelyAiring(oldStale, nowMs), false);
  assert.equal(effectiveDramaStatus(oldStale, nowMs), 'completed');
  assert.equal(formatDramaStatusLabel(oldStale, nowMs), '2006');

  const currentNoDate = { status: 'airing' as const, year: 2026, nextEpisodeAt: undefined };
  assert.equal(isGenuinelyAiring(currentNoDate, nowMs), true);
  assert.equal(formatDramaStatusLabel(currentNoDate, nowMs), 'Airing');

  const confirmedNextEp = { status: 'airing' as const, year: 2025, nextEpisodeAt: '2026-12-18T12:00:00.000Z' };
  assert.equal(isGenuinelyAiring(confirmedNextEp, nowMs), true);

  const expiredNextEp = { status: 'airing' as const, year: 2026, nextEpisodeAt: '2026-08-01T12:00:00.000Z' };
  assert.equal(isGenuinelyAiring(expiredNextEp, nowMs), false);

  assert.ok(recencyAdjustmentForBillboard({ status: 'airing', year: 2026 }, 0, nowMs) > 0);
  assert.ok(recencyAdjustmentForBillboard({ status: 'completed', year: 2006 }, 0, nowMs) < 0);

  const sample = [
    { id: 'a', year: 2026 },
    { id: 'b', year: 2025 },
    { id: 'c', year: 2026 },
    { id: 'a', year: 2026 },
  ] as unknown as Parameters<typeof filterByReleaseYear>[0];
  assert.deepEqual(
    filterByReleaseYear(sample, 2026).map((d) => d.id),
    ['a', 'c'],
  );
});

test('postTextFormat: strips trailing hashtag spam cleanly and parses **bold** + @mentions', () => {
  const messy = 'Episode 12 rooftop scene was **pure cinema** from start to finish.\n\n#kdrama #fyp #trending #seoul';
  const split = splitPostHashtags(messy, 3);
  assert.equal(split.cleanBody, 'Episode 12 rooftop scene was **pure cinema** from start to finish.');
  assert.deepEqual(split.tags, ['kdrama', 'fyp', 'trending']);

  const inlineEnd = 'Best finale of 2026! #kdrama #netflix';
  assert.equal(splitPostHashtags(inlineEnd).cleanBody, 'Best finale of 2026!');

  const onlyTags = '#kdrama #cdrama';
  assert.equal(splitPostHashtags(onlyTags).cleanBody, '#kdrama #cdrama');

  const tokens = parseRichTokens('Watch **Doctor X** with @Nari at https://hallyu.app');
  assert.equal(tokens.some((t) => t.type === 'bold' && t.value === 'Doctor X'), true);
  assert.equal(tokens.some((t) => t.type === 'mention' && t.handle === 'Nari'), true);
  assert.equal(tokens.some((t) => t.type === 'url' && t.display === 'hallyu.app'), true);
});

test('ost helpers: round-trips soundtrack markers cleanly without leaking raw payloads', () => {
  const tracks = normalizeItunesTracks([
    {
      trackId: 901,
      trackName: 'Stay With Me',
      artistName: 'CHANYEOL & Punch',
      collectionName: 'Goblin OST',
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/100x100bb.jpg',
      previewUrl: 'https://audio-ssl.itunes.apple.com/preview/stay-with-me.m4a',
      trackTimeMillis: 192000,
    },
    {
      trackId: 902,
      trackName: 'Missing Preview',
      artistName: 'Nobody',
    },
  ]);
  assert.equal(tracks.length, 1);
  assert.equal(tracks[0]!.artworkUrl, 'https://is1-ssl.mzstatic.com/image/thumb/200x200bb.jpg');

  const withOst = appendOstToBody('Still crying over this soundtrack.', tracks[0]);
  assert.ok(withOst.includes('[[ost:'));
  const parsed = extractOstFromBody(withOst);
  assert.equal(parsed.textWithoutOst, 'Still crying over this soundtrack.');
  assert.equal(parsed.ost?.title, 'Stay With Me');
  assert.equal(parsed.ost?.artist, 'CHANYEOL & Punch');

  const param = serializeOstParam(tracks[0]!);
  const restored = parseOstParam(param);
  assert.equal(restored?.title, 'Stay With Me');
});

test('videoCardExport: prefers MP4 when supported, falls back to WebM, and builds clean filenames', () => {
  const mp4 = pickSupportedVideoMimeType((m) => m.startsWith('video/mp4'));
  assert.equal(mp4.ext, 'mp4');

  const webm = pickSupportedVideoMimeType((m) => m === 'video/webm;codecs=vp9,opus');
  assert.equal(webm.ext, 'webm');
  assert.equal(webm.mimeType, 'video/webm;codecs=vp9,opus');

  const fallback = pickSupportedVideoMimeType(() => false);
  assert.equal(fallback.ext, 'webm');

  assert.equal(buildExportFilename('@Mina Kim!', 'post_123456789', 'mp4'), 'hallyu-minakim-post_123.mp4');
  assert.equal(resolvePostVideoUri({ video: { url: 'https://cdn.hallyu.app/clip.mp4', duration: 12 } }), 'https://cdn.hallyu.app/clip.mp4');
  assert.equal(resolvePostVideoUri({ video: undefined }), null);
});

test('videoCardExport: preserves 100% of long post text and guarantees even encoder dimensions', () => {
  const longText =
    'Episode 14 broke every single expectation we had since the pilot. '.repeat(14) +
    '\n\nFinal verdict: best Korean thriller cinematography of 2026.';
  const lines = wrapCanvasLines(longText, 48);
  const rejoined = lines.filter(Boolean).join(' ');
  assert.ok(rejoined.includes('best Korean thriller cinematography of 2026.'));
  assert.ok(lines.length >= 16);

  assert.equal(toEvenDimension(721) % 2, 0);
  const layout = computeVideoCardLayout({
    width: 721,
    heading: 'Episode 14 Breakdown',
    body: longText,
    videoAspectRatio: 16 / 9,
    hasOst: true,
    hasDrama: true,
  });
  assert.equal(layout.width % 2, 0);
  assert.equal(layout.height % 2, 0);
  assert.ok(layout.videoRect.y > layout.bodyY, 'video viewport must sit cleanly below full post copy');
  assert.ok(layout.footerY > layout.videoRect.y + layout.videoRect.h, 'footer must sit below video and metadata');
});

test('musicLibrary: normalizes Audius full-length tracks, clamps trim windows, and preserves OST marker trim bounds', () => {
  const audius = normalizeAudiusTracks([
    {
      id: 'trk_77',
      title: 'Midnight Seoul',
      genre: 'R&B',
      duration: 214,
      is_streamable: true,
      user: { name: 'Sora Kim', handle: 'sora' },
      artwork: { '480x480': 'https://cdn.audius.co/art480.jpg' },
    },
    {
      id: 'trk_blocked',
      title: 'Blocked',
      is_streamable: false,
    },
  ]);

  assert.equal(audius.length, 1);
  assert.equal(audius[0]!.fullLength, true);
  assert.equal(audius[0]!.durationSec, 214);
  assert.equal(audius[0]!.source, 'audius');
  assert.ok(audius[0]!.previewUrl.includes('/v1/tracks/trk_77/stream'));

  const clamped = clampTrimWindow(214, 25, 70);
  assert.deepEqual(clamped, { startSec: 25, endSec: 70, clipDurationSec: 45 });
  assert.equal(formatTrackDuration(214), '3:34');

  const tagged = appendOstToBody('Night walk soundtrack', { ...audius[0]!, trimStartSec: 25, trimEndSec: 70 });
  const parsed = extractOstFromBody(tagged);
  assert.equal(parsed.ost?.trimStartSec, 25);
  assert.equal(parsed.ost?.trimEndSec, 70);
  assert.equal(parsed.ost?.fullLength, true);
  assert.equal(parsed.ost?.durationSec, 214);
});

test('hallyuCut: computes multi-clip durations, speed ramps, splits, moves, and timed subtitles cleanly', () => {
  const clips: CutClip[] = [
    {
      id: 'c1',
      kind: 'card',
      title: 'Part 1',
      trimStartSec: 0,
      trimEndSec: 4,
      speed: 2,
      filter: 'kdrama_warm',
      transition: 'cut',
    },
    {
      id: 'c2',
      kind: 'card',
      title: 'Part 2',
      trimStartSec: 0,
      trimEndSec: 3,
      speed: 1,
      filter: 'seoul_noir',
      transition: 'flash',
    },
  ];

  assert.equal(effectiveClipDuration(clips[0]!), 2);
  assert.equal(computeCutDuration(clips), 5);
  assert.ok(getLutCanvasFilter('seoul_noir').includes('contrast'));

  const at3 = getActiveClipAtTime(clips, 3.2);
  assert.equal(at3?.clip.id, 'c2');
  assert.equal(at3?.index, 1);
  assert.ok(Math.abs((at3?.localSec ?? 0) - 1.2) < 0.01);

  const split = splitClipAtOffset(clips[1]!, 1.5);
  assert.ok(split);
  assert.equal(split![0].trimEndSec, 1.5);
  assert.equal(split![1].trimStartSec, 1.5);

  const reordered = moveClip(clips, 0, 1);
  assert.deepEqual(
    reordered.map((c) => c.id),
    ['c2', 'c1'],
  );

  const subs: CutSubtitle[] = [
    { id: 's1', startSec: 1.0, endSec: 2.5, text: 'Wait for it.', style: 'kdrama_yellow' },
  ];
  assert.equal(getActiveSubtitleAtTime(subs, 1.8)?.text, 'Wait for it.');
  assert.equal(getActiveSubtitleAtTime(subs, 0.2), null);

  const beat = buildBeatCutTimeline([{ title: 'Frame A' }, { title: 'Frame B' }], { beatSec: 2 });
  assert.equal(beat.length, 2);
  assert.equal(beat[0]!.transition, 'cut');
  assert.equal(beat[1]!.transition, 'flash');
});

test('nariEditAssist, shortDisplay, and watchParty: pure creative & display helpers behave cleanly', () => {
  const hooks = buildNariHookSuggestions({ dramaTitle: 'Signal 2', episode: 8, mood: 'cliffhanger' });
  assert.equal(hooks.length, 2);
  assert.ok(hooks[0]!.body.includes('Signal 2'));
  assert.equal(hooks[0]!.spoilerSafe, true);

  const template = buildNariBeatCutTemplate({ dramaTitle: 'Signal 2', mood: 'heartbreak' });
  assert.equal(template.lut, 'seoul_noir');
  assert.ok(template.subtitles.length >= 2);

  assert.equal(formatShortBadge(0), 'Clip');
  assert.equal(formatShortBadge(undefined), 'Clip');
  assert.equal(formatShortBadge(18), '18s');
  assert.equal(resolveShortCoverUri({ video: { url: 'v.mp4', duration: 0, poster: 'https://img/p.jpg' }, images: [] }, null), 'https://img/p.jpg');
  assert.equal(resolveShortCoverUri({ video: { url: 'v.mp4', duration: 0 }, images: ['https://img/still.jpg'] }, null), 'https://img/still.jpg');

  assert.equal(formatPartyClock(65), '01:05');
  assert.equal(formatPartyClock(3661), '1:01:01');
  const now = Date.parse('2026-12-13T10:00:00.000Z');
  assert.equal(formatCountdownToIso('2026-12-13T12:30:00.000Z', now), '2h 30m until next episode');
  assert.equal(formatCountdownToIso('2026-12-13T09:00:00.000Z', now), 'Airing / Live Now');
});

test('all13Worlds: round-trips every FandomId via worldToFormat, formatFandomOf, and movie flags', () => {
  assert.equal(FANDOM_IDS.length, 13);
  for (const id of FANDOM_IDS) {
    const tvFormat = worldToFormat(id, 'tv');
    const movieFormat = worldToFormat(id, 'movie');
    const sampleTv = { format: tvFormat, mediaType: 'tv', genres: [] } as unknown as Drama;
    const sampleMovie = { format: movieFormat, mediaType: 'movie', genres: [] } as unknown as Drama;
    assert.equal(formatFandomOf(sampleTv), id, `Expected TV format ${tvFormat} to map to ${id}`);
    assert.equal(formatFandomOf(sampleMovie), id, `Expected movie format ${movieFormat} to map to ${id}`);
    assert.equal(isFilm(sampleMovie), true);
    assert.equal(fandomById(id).id, id);
  }
});

test('globalSearchAndVibe: recognizes BL, GL, Thai, Cartoon, and Documentary across all worlds', () => {
  for (const q of ['thai bl drama', 'girls love', 'cartoon animation', 'documentary', 'taiwanese romance']) {
    assert.equal(hasGlobalSearchIntent(q), true, `Expected global intent for "${q}"`);
  }
  assert.equal(hasGlobalSearchIntent('x'), false);

  const blThai = {
    id: 'd-thai-bl',
    title: 'Love in Bangkok',
    format: 'thai-drama',
    mediaType: 'tv',
    status: 'completed',
    genres: ['Romance', 'Boys Love'],
    tags: ['BL', 'Campus'],
    rating: 8.6,
    episodeCount: 12,
    followerCount: 900,
    episodes: [],
    castIds: [],
  } as unknown as Drama;
  const glJ = {
    id: 'd-jp-gl',
    title: 'Tokyo Sapphic',
    format: 'japanese-drama',
    mediaType: 'tv',
    status: 'airing',
    genres: ['Romance', 'Girls Love'],
    tags: ['GL'],
    rating: 8.1,
    episodeCount: 10,
    followerCount: 400,
    episodes: [],
    castIds: [],
  } as unknown as Drama;
  const cartoon = {
    id: 'd-anim',
    title: 'Hero Kids',
    format: 'anime',
    mediaType: 'tv',
    status: 'airing',
    genres: ['Animation', 'Action'],
    tags: ['cartoon'],
    rating: 8.4,
    episodeCount: 24,
    followerCount: 1200,
    episodes: [],
    castIds: [],
  } as unknown as Drama;

  const blQuery = parseVibeQuery('A Thai Boys Love drama');
  assert.equal(blQuery.world, 'thai');
  assert.ok(blQuery.genres.includes('Boys Love'));
  const blRanked = rankVibeResults([blThai, glJ, cartoon], blQuery);
  assert.deepEqual(blRanked.results.map((r) => r.drama.id), ['d-thai-bl']);

  const glQuery = parseVibeQuery('Girls Love series');
  const glRanked = rankVibeResults([blThai, glJ, cartoon], glQuery);
  assert.deepEqual(glRanked.results.map((r) => r.drama.id), ['d-jp-gl']);

  const animQuery = parseVibeQuery('animated cartoon battles');
  const animRanked = rankVibeResults([blThai, glJ, cartoon], animQuery);
  assert.deepEqual(animRanked.results.map((r) => r.drama.id), ['d-anim']);
});

test('homeFeedFilter: filters by All, 13 worlds, categories, and honors active/expired snoozes', () => {
  assert.equal(HOME_FEED_CATEGORIES.length, 6);
  assert.equal(homeFeedFilterLabel('all'), 'All');
  assert.ok(homeFeedFilterLabel('thai').includes('Thai'));
  assert.equal(homeFeedFilterLabel('cat:bl'), 'Boys Love');

  const thaiDrama = {
    id: 'th-1',
    title: 'Moonlight Thai',
    format: 'thai-drama',
    mediaType: 'tv',
    genres: ['Boys Love', 'Romance'],
    tags: ['BL'],
  } as unknown as Drama;
  const hollyFilm = {
    id: 'hw-1',
    title: 'Seoul Docu',
    format: 'hollywood-movie',
    mediaType: 'movie',
    genres: ['Documentary'],
    tags: ['docuseries'],
  } as unknown as Drama;

  const lookup = (id?: string) => (id === 'th-1' ? thaiDrama : id === 'hw-1' ? hollyFilm : undefined);
  const thaiPost = {
    id: 'p-1',
    title: 'Episode 4 recap',
    body: 'So good',
    hashtags: ['ThaiBL'],
    context: { dramaId: 'th-1' },
  } as unknown as Post;
  const moviePost = {
    id: 'p-2',
    title: 'Doc review',
    body: 'Must watch film',
    hashtags: [],
    context: { dramaId: 'hw-1' },
  } as unknown as Post;

  assert.equal(matchesHomeFeedFilter(thaiPost, 'all', lookup), true);
  assert.equal(matchesHomeFeedFilter(thaiPost, 'thai', lookup), true);
  assert.equal(matchesHomeFeedFilter(thaiPost, 'kdrama', lookup), false);
  assert.equal(matchesHomeFeedFilter(thaiPost, 'cat:bl', lookup), true);
  assert.equal(matchesHomeFeedFilter(moviePost, 'cat:movies', lookup), true);
  assert.equal(matchesHomeFeedFilter(moviePost, 'cat:documentaries', lookup), true);
  assert.equal(matchesHomeFeedFilter(moviePost, 'cat:series', lookup), false);

  const nowMs = Date.parse('2026-12-15T12:00:00.000Z');
  const activeWorldSnooze: FeedSnooze = {
    id: 'thai',
    kind: 'world',
    label: 'Thai',
    until: '2026-12-16T12:00:00.000Z',
  };
  const expiredSnooze: FeedSnooze = {
    id: 'hollywood',
    kind: 'world',
    label: 'Hollywood',
    until: '2026-12-14T12:00:00.000Z',
  };
  const permanentBlSnooze: FeedSnooze = {
    id: 'cat:bl',
    kind: 'category',
    label: 'Boys Love',
    until: null,
  };

  assert.equal(isSnoozeActive(activeWorldSnooze, nowMs), true);
  assert.equal(isSnoozeActive(expiredSnooze, nowMs), false);
  assert.equal(isSnoozeActive(permanentBlSnooze, nowMs), true);

  assert.equal(isPostSnoozed(thaiPost, [activeWorldSnooze], lookup, nowMs), true);
  assert.equal(isPostSnoozed(thaiPost, [permanentBlSnooze], lookup, nowMs), true);
  assert.equal(isPostSnoozed(moviePost, [expiredSnooze], lookup, nowMs), false);
  assert.equal(isPostSnoozed(moviePost, [activeWorldSnooze, permanentBlSnooze], lookup, nowMs), false);
});

test('audioVideoCardLayout: keeps even dimensions and orders heading, body, OST player, photos, poll, and footer cleanly', () => {
  const layout = computeAudioVideoCardLayout({
    width: 721,
    heading: 'Midnight OST Picks',
    body: 'Listening to this track on repeat all night while rewatching episode 12.',
    photoCount: 2,
    pollOptionsCount: 3,
    hasDrama: true,
  });

  assert.equal(layout.width % 2, 0);
  assert.equal(layout.height % 2, 0);
  assert.ok(layout.ostCardRect.y > layout.bodyY);
  assert.equal(layout.photoRects.length, 2);
  assert.ok(layout.photoRects[0]!.y > layout.ostCardRect.y + layout.ostCardRect.h);
  assert.ok(layout.pollRect && layout.pollRect.y > layout.photoRects[0]!.y + layout.photoRects[0]!.h);
  assert.ok(layout.dramaY && layout.dramaY > (layout.pollRect?.y ?? 0));
  assert.ok(layout.footerY > (layout.dramaY ?? 0));
});




