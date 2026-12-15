/**
 * Native iOS / Android Skia GPU capability probe.
 * Metro bundles this file exclusively on iOS & Android builds, keeping Web free of CanvasKit.
 */

import type { SkiaCapability } from './skiaCapability';

export function getSkiaCapability(): SkiaCapability {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const skiaMod = require('@shopify/react-native-skia') as {
      Skia?: { RuntimeEffect?: { Make?: (src: string) => unknown } };
    };
    const canCompile = typeof skiaMod?.Skia?.RuntimeEffect?.Make === 'function';
    if (!canCompile) {
      return {
        available: false,
        backend: 'none',
        reason: 'Skia native module not linked in this binary (Expo Go fallback). Build EAS Dev Client to enable Metal/Vulkan shaders.',
      };
    }
    return {
      available: true,
      backend: 'skia-native',
      reason: 'Metal/Vulkan GPU SkSL shader compositor active.',
    };
  } catch {
    return {
      available: false,
      backend: 'none',
      reason: 'Skia JSI runtime unavailable — falling back to native View compositor.',
    };
  }
}
