import test from 'node:test';
import assert from 'node:assert/strict';
import { firstPostBannerDismissKey, shouldShowFirstPostBanner } from '../../lib/firstPostBanner';

test('shows banner for signed-in hydrated member with zero posts', () => {
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: 'user-1',
      postCount: 0,
      hasLocalPost: false,
      dismissed: false,
    }),
    true,
  );
});

test('treats null/undefined postCount as zero for newly registered users', () => {
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: 'user-2',
      postCount: undefined,
      hasLocalPost: false,
      dismissed: false,
    }),
    true,
  );
});

test('hides banner for guests, before hydration, or without userId', () => {
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: false,
      hydrated: true,
      userId: 'user-1',
      postCount: 0,
      hasLocalPost: false,
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: false,
      userId: 'user-1',
      postCount: 0,
      hasLocalPost: false,
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: '',
      postCount: 0,
      hasLocalPost: false,
      dismissed: false,
    }),
    false,
  );
});

test('hides banner once member has a server post count or a local post or dismissed it', () => {
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: 'user-1',
      postCount: 1,
      hasLocalPost: false,
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: 'user-1',
      postCount: 0,
      hasLocalPost: true,
      dismissed: false,
    }),
    false,
  );
  assert.equal(
    shouldShowFirstPostBanner({
      signedIn: true,
      hydrated: true,
      userId: 'user-1',
      postCount: 0,
      hasLocalPost: false,
      dismissed: true,
    }),
    false,
  );
});

test('scopes dismissal key per user id', () => {
  assert.notEqual(firstPostBannerDismissKey('a'), firstPostBannerDismissKey('b'));
  assert.match(firstPostBannerDismissKey('abc-123'), /abc-123$/);
});
