/**
 * Native (device) export — Web bundle stub.
 *
 * The real runner lives in `nativeEngine.native.ts` (Metro picks it for iOS/Android)
 * and invokes AndroidX Media3 Transformer / iOS AVFoundation (`HallyuNativeExport`)
 * or FFmpegKit. On web this module answers honestly while `webEngine` performs exports.
 */

import type { ExportEngine } from './engine';

export const nativeEngine: ExportEngine = {
  id: 'native',
  supports() {
    return {
      ok: false,
      notes: ['On-device Media3/AVFoundation export runs on iOS and Android builds — using WebCodecs on web.'],
    };
  },
  export() {
    return Promise.reject(new Error('On-device export runs on iOS and Android native builds.'));
  },
};
