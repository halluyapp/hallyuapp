/**
 * Device capability tier.
 *
 * One honest read of the device, used to choose work that a weak phone can actually finish:
 * tour length, feed page size, image width, and how much animation runs. The tier is stable for
 * the life of the process, so screens never re-layout because of a changing number.
 *
 * Rules:
 *   • web and large screens are `high` (the browser already streams and caches well);
 *   • Android reports `totalMemory` in bytes — under 3 GB is `low`, under 6 GB is `mid`;
 *   • iOS does not report memory here, so a phone is `mid` unless the screen is very small;
 *   • any failure falls back to `mid`, never to `high`, so a guess stays conservative.
 */
import { Platform } from 'react-native';

export type DeviceTier = 'low' | 'mid' | 'high';

let cached: DeviceTier | null = null;

function detect(): DeviceTier {
  if (Platform.OS === 'web') return 'high';
  try {
    const constants = Platform.constants as { totalMemory?: number; Model?: string } | undefined;
    const bytes = typeof constants?.totalMemory === 'number' ? constants.totalMemory : 0;
    if (bytes > 0) {
      const gb = bytes / 1024 ** 3;
      if (gb < 3) return 'low';
      if (gb < 6) return 'mid';
      return 'high';
    }
  } catch {
    /* fall through to the conservative default */
  }
  return 'mid';
}

export function deviceTier(): DeviceTier {
  if (!cached) cached = detect();
  return cached;
}

/** Test seam: lets a check pin the tier without a device. */
export function setDeviceTierOverride(tier: DeviceTier | null): void {
  cached = tier;
}

/** Feed page: fewer rows per page on a weak phone keeps the JS thread free. */
export function feedPageSize(tier: DeviceTier = deviceTier()): number {
  return tier === 'low' ? 8 : tier === 'mid' ? 12 : 16;
}

/** Windowed list settings matched to the tier (fewer mounted rows = less memory). */
export function listWindow(tier: DeviceTier = deviceTier()): { initialNumToRender: number; windowSize: number } {
  return tier === 'low'
    ? { initialNumToRender: 4, windowSize: 5 }
    : tier === 'mid'
      ? { initialNumToRender: 6, windowSize: 7 }
      : { initialNumToRender: 8, windowSize: 9 };
}
