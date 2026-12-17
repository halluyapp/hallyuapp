/**
 * Hallyu Awards — identity tokens and program constants.
 *
 * Visual system extends constants/theme.ts (true-black OLED canvas, one crimson accent) with
 * restrained metallic gold reserved for award recognition only (spec §4.1 / §18).
 */
import { palette } from './theme';

export const awards = {
  /** Restrained metallic gold — winners, seals, rules. Never surfaces. */
  gold: palette.amber500,
  goldSoft: palette.amber400,
  /** Hallyu crimson accent reused for live/campaign glow. */
  crimson: palette.glow,
  crimsonDeep: palette.rose600,
  canvas: palette.ink1000,
  surface: palette.ink900,
  surface2: palette.ink850,
  line: 'rgba(255,255,255,0.08)',
  glass: 'rgba(255,255,255,0.04)',
  text: palette.white,
  textDim: palette.gray500,
  live: palette.liveGreen,
} as const;

export * from '../lib/awardsLogic';
