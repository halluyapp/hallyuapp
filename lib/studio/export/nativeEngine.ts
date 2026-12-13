/**
 * Native (device) export — placeholder resolution for web bundles.
 *
 * The real runner lives in `nativeEngine.native.ts` (metro picks it for iOS/Android)
 * and talks to ffmpeg-kit through an optional, late-bound require so the JavaScript
 * bundle never hard-depends on a native binary. On web this file answers honestly.
 */

import type { ExportEngine } from './engine';

export const nativeEngine: ExportEngine = {
  id: 'native',
  supports() {
    return {
      ok: false,
      notes: ['On-device export ships with the native build (M7) — export from the web app meanwhile.'],
    };
  },
  export() {
    return Promise.reject(new Error('On-device export ships with the native build (M7).'));
  },
};
