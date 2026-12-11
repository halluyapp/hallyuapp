import test from 'node:test';
import assert from 'node:assert/strict';
import { guardWebFontLoader, isFontTimeoutError, type WebFontLoaderLike } from '../lib/webFontGuard';

test('isFontTimeoutError matches FontFaceObserver 6000ms timeout errors', () => {
  assert.equal(isFontTimeoutError(new Error('6000ms timeout exceeded')), true);
  assert.equal(isFontTimeoutError(new Error('3000ms timeout exceeded')), true);
  assert.equal(isFontTimeoutError(new Error('Network offline')), false);
});

test('guardWebFontLoader resolves gracefully on timeout and triggers background document.fonts.load', async () => {
  const loadedFonts: string[] = [];
  const loader: WebFontLoaderLike = {
    loadAsync: async () => {
      throw new Error('6000ms timeout exceeded');
    },
  };
  const installed = guardWebFontLoader(loader, {
    load: async (font) => {
      loadedFonts.push(font);
      return [];
    },
  });
  assert.equal(installed, true);
  assert.equal(guardWebFontLoader(loader), false);

  await loader.loadAsync!('ionicons', { uri: '/assets/Ionicons.ttf' });
  assert.deepEqual(loadedFonts, ['16px "ionicons"']);
});

test('guardWebFontLoader preserves non-timeout font errors', async () => {
  const loader: WebFontLoaderLike = {
    loadAsync: async () => {
      throw new Error('ERR_WEB_ENVIRONMENT');
    },
  };
  guardWebFontLoader(loader, null);
  await assert.rejects(
    () => loader.loadAsync!('Pretendard-Regular', { uri: '/assets/Pretendard-Regular.otf' }),
    /ERR_WEB_ENVIRONMENT/,
  );
});
