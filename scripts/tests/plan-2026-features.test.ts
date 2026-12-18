import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeStoredAwardsWorld } from '../../lib/awardsStorage';
import { computeCutDuration, getActiveClipAtTime, splitClipAtOffset, type CutClip } from '../../lib/hallyuCut';
import {
  dismissLiveGuide,
  evaluateGuideActivation,
  GUIDE_SCREENS,
  INACTIVITY_RETRIGGER_MS,
  INITIAL_LIVE_GUIDE_STATE,
  markGuideScreenSeen,
  resolveGuideScreenFromPathname,
} from '../../lib/liveGuide';
import {
  getPromoAdSpec,
  getPromoAdStateAt,
  normalizePromoAdId,
  OFFICIAL_2026_NOMINEES_SHOWCASE,
  PROMO_ADS,
  promoCanvasDimensions,
} from '../../lib/promoAds';

test('awardsStorage: normalizes ballot worlds for synced mobile & web persistence', () => {
  assert.equal(normalizeStoredAwardsWorld('K'), 'K');
  assert.equal(normalizeStoredAwardsWorld('C'), 'C');
  assert.equal(normalizeStoredAwardsWorld('J'), 'J');
  assert.equal(normalizeStoredAwardsWorld('all'), 'all');
  assert.equal(normalizeStoredAwardsWorld('Global'), null);
  assert.equal(normalizeStoredAwardsWorld('invalid'), null);
  assert.equal(normalizeStoredAwardsWorld(null), null);
});

test('hallyuCut: timeline duration, clip lookup & clean split invariants hold', () => {
  const clips: CutClip[] = [
    {
      id: 'c1',
      kind: 'card',
      title: 'Intro',
      trimStartSec: 0,
      trimEndSec: 4,
      speed: 2,
      filter: 'kdrama_warm',
      transition: 'cut',
    },
    {
      id: 'c2',
      kind: 'image',
      uri: 'https://example.com/p.jpg',
      trimStartSec: 0,
      trimEndSec: 3,
      speed: 1,
      filter: 'original',
      transition: 'fade',
    },
  ];
  assert.equal(computeCutDuration(clips), 5);
  assert.equal(getActiveClipAtTime(clips, 1.0)?.clip.id, 'c1');
  assert.equal(getActiveClipAtTime(clips, 3.2)?.clip.id, 'c2');

  const split = splitClipAtOffset(clips[0]!, 1.0);
  assert.ok(split);
  assert.equal(split[0].trimEndSec, 2);
  assert.equal(split[1].trimStartSec, 2);
  assert.equal(split[1].trimEndSec, 4);
});

test('promoAds: validates Production A & B, 36s/15s/6s cuts, 9:16/16:9/1:1 formats & official 2026 nominees', () => {
  assert.equal(normalizePromoAdId('hallyu-app'), 'hallyu-brand');
  assert.equal(normalizePromoAdId('awards-2026'), 'awards-2026');

  assert.ok(OFFICIAL_2026_NOMINEES_SHOWCASE.length >= 5);
  assert.equal(OFFICIAL_2026_NOMINEES_SHOWCASE[0]?.displayName, 'Agent Kim Reactivated');
  assert.equal(OFFICIAL_2026_NOMINEES_SHOWCASE[1]?.displayName, '100 Days of Deception');

  for (const adId of ['hallyu-brand', 'awards-2026'] as const) {
    const full = PROMO_ADS[adId];
    assert.equal(full.durationSec, 36);
    assert.equal(full.scenes.length, 6);

    const cut15 = getPromoAdSpec(adId, 'cut15');
    assert.equal(cut15.durationSec, 15);
    assert.ok(cut15.scenes.length >= 4);

    const bumper6 = getPromoAdSpec(adId, 'bumper6');
    assert.equal(bumper6.durationSec, 6);
    assert.ok(bumper6.scenes.length >= 2);

    for (const s of full.scenes) {
      assert.ok(s.motionMode.length > 3, `${s.id} must declare a motionMode`);
      assert.ok(s.headline.trim().length > 3);
      assert.ok(s.endSec > s.startSec);
    }
    assert.ok(full.scenes.some((s) => (s.cueTimesSec?.length ?? 0) > 0), `${adId} must trigger interactive SFX cues`);
    const mid = getPromoAdStateAt(adId, full.durationSec * 0.5, 'full');
    assert.ok(mid.totalProgress > 0.45 && mid.totalProgress < 0.55);
    const end = getPromoAdStateAt(adId, full.durationSec + 5, 'full');
    assert.equal(end.sceneIndex, full.scenes.length - 1);
    assert.equal(end.totalProgress, 1);
  }
  assert.deepEqual(promoCanvasDimensions('9:16'), { width: 720, height: 1280 });
  assert.deepEqual(promoCanvasDimensions('16:9'), { width: 1280, height: 720 });
  assert.deepEqual(promoCanvasDimensions('1:1'), { width: 1080, height: 1080 });
});

test('liveGuide: maps every core route & triggers on signup or >=14d inactivity', () => {
  assert.equal(resolveGuideScreenFromPathname('/(tabs)'), 'home');
  assert.equal(resolveGuideScreenFromPathname('/'), 'home');
  assert.equal(resolveGuideScreenFromPathname('/(tabs)/explore'), 'explore');
  assert.equal(resolveGuideScreenFromPathname('/awards'), 'awards');
  assert.equal(resolveGuideScreenFromPathname('/awards/category/best-drama'), 'awards');
  assert.equal(resolveGuideScreenFromPathname('/shorts'), 'shorts');
  assert.equal(resolveGuideScreenFromPathname('/cut'), 'create');
  assert.equal(resolveGuideScreenFromPathname('/studio/edit'), 'create');
  assert.equal(resolveGuideScreenFromPathname('/messages/hallyu.ai'), 'messages');
  assert.equal(resolveGuideScreenFromPathname('/(tabs)/activity'), 'activity');
  assert.equal(resolveGuideScreenFromPathname('/(tabs)/you'), 'you');
  assert.equal(resolveGuideScreenFromPathname('/settings'), 'you');
  assert.equal(resolveGuideScreenFromPathname('/(auth)/sign-in'), null);

  for (const key of Object.keys(GUIDE_SCREENS) as Array<keyof typeof GUIDE_SCREENS>) {
    assert.ok(GUIDE_SCREENS[key].steps.length >= 1);
    assert.ok(GUIDE_SCREENS[key].steps[0]!.typewriterText.length > 20);
  }

  const now = 1_800_000_000_000;
  // Activate immediately after signup/onboarding
  let st = evaluateGuideActivation(INITIAL_LIVE_GUIDE_STATE, {
    nowMs: now,
    isOnboardingFinished: true,
    justCompletedOnboardingOrSignUp: true,
  });
  assert.equal(st.active, true);
  assert.equal(st.pendingReason, 'signup');

  st = markGuideScreenSeen(st, 'home');
  assert.deepEqual(st.seenScreens, ['home']);

  st = dismissLiveGuide(st);
  assert.equal(st.active, false);

  // Returning within 13 days stays dismissed
  const soon = evaluateGuideActivation(st, {
    nowMs: now + INACTIVITY_RETRIGGER_MS - 3600_000,
    isOnboardingFinished: true,
  });
  assert.equal(soon.active, false);

  // Returning after 14+ days without opening re-activates automatically across screens
  const returning = evaluateGuideActivation(st, {
    nowMs: now + INACTIVITY_RETRIGGER_MS + 1000,
    isOnboardingFinished: true,
  });
  assert.equal(returning.active, true);
  assert.equal(returning.pendingReason, 'returning');
  assert.deepEqual(returning.seenScreens, []);
});
