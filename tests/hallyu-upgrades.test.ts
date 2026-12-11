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
  extractOstFromBody,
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


