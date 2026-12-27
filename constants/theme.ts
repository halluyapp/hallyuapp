import { Platform, TextStyle } from 'react-native';
import { SEASONAL_THEME_COLORS, type SeasonalColorOverride, type SeasonalThemeKey } from './seasonal';

/**
 * Hallyu design tokens (dark only, true-black OLED canvas, one crimson accent).
 * Source of truth: Hallyu UX/UI Specification v2 (design system) + docs/design/.
 */

export const palette = {
  ink1000: '#000000',
  ink950: '#0A0A0A',
  ink900: '#0E0E11',
  ink850: '#151519',
  ink800: '#1C1C21',
  ink700: '#27272E',
  ink600: '#34343A',
  ink500: '#4B4B53',
  ink450: '#61616B',
  ink400: '#7A7A85',
  ink300: '#A1A1AA',
  ink200: '#C4C4CC',
  ink100: '#D6D6DC',
  white: '#F5F5F7',
  gray500: '#8E8E93',
  gray600: '#48484A',
  rose700: '#BE123C',
  rose600: '#E11D48',
  glow: '#FF1F4E',
  rose500: '#F43F5E',
  rose400: '#FB7185',
  rose300: '#FDA4AF',
  amber500: '#E8A33D',
  amber400: '#F2B84B',
  green400: '#34D399',
  liveGreen: '#22C55E',
  spoilerAmber: '#F59E0B',
  yellow400: '#FBBF24',
  red400: '#EF4444',
  blue400: '#60A5FA',
} as const;

export const colors = {
  /** True black — OLED base. */
  canvas: palette.ink1000,
  surface1: palette.ink900,
  surface2: palette.ink850,
  surface3: palette.ink800,
  /** Glass layers: 4% white fill, 6% white border, blurred backdrop. */
  glass: 'rgba(255,255,255,0.05)',
  glassBorder: 'rgba(255,255,255,0.08)',
  borderSubtle: 'rgba(255,255,255,0.08)',
  borderStrong: 'rgba(255,255,255,0.16)',
  textPrimary: palette.white,
  textSecondary: '#9A9AA3',
  // 4.95:1 on the canvas and 4.52:1 on surface1 — the previous #48484A measured 2.30:1, which is
  // below every legibility threshold there is. Tertiary still reads as the quietest text tier
  // because secondary and primary are lighter still; it is now quiet *and* readable.
  textTertiary: palette.ink400,
  // For genuinely disabled controls only. It is deliberately dim (2.30:1) and must not be used for
  // copy a member is meant to read — captions belong to `tertiary`.
  textDisabled: palette.gray600,
  // White, not the off-white canvas ink: on the crimson button #F5F5F7 measured 4.31:1, just under
  // the 4.5 a normal-weight label needs, and pure white measures 4.70:1.
  onAccent: '#FFFFFF',
  onMedia: palette.white,
  accent: palette.rose600,
  accentText: palette.rose600,
  /** Crimson glow for pulses and live moments. */
  accentGlow: palette.glow,
  accentPressed: palette.rose700,
  accentSoft: 'rgba(225,29,72,0.14)',
  /** Spoiler gate. */
  spoiler: palette.spoilerAmber,
  warm: palette.amber400,
  warmSoft: 'rgba(242,184,75,0.14)',
  /** Currently airing. */
  live: palette.liveGreen,
  success: palette.green400,
  warning: palette.yellow400,
  danger: palette.red400,
  dangerFill: palette.rose700,
  info: palette.blue400,
  veil: palette.ink850,
  overlay: 'rgba(0,0,0,0.56)',
  scrim: 'rgba(0,0,0,0.72)',
  skeleton: palette.ink800,
  skeletonHighlight: palette.ink700,
  reaction: {
    loved: palette.rose500,
    cried: palette.blue400,
    screamed: palette.yellow400,
    swooned: palette.rose300,
    laughed: palette.amber400,
    furious: palette.red400,
  },
} as const;

/** The brand accents before any seasonal override, so a seasonal theme can be undone cleanly. */
export const BASE_ACCENTS: SeasonalColorOverride = {
  accent: colors.accent,
  accentText: colors.accentText,
  accentGlow: colors.accentGlow,
  accentPressed: colors.accentPressed,
  accentSoft: colors.accentSoft,
  onAccent: colors.onAccent,
};

/**
 * The seasonal theme the calendar expects right now (Lagos time), used before the live
 * `seasonal_config` row has loaded. Applying it while this module evaluates means every
 * `StyleSheet.create` in the app is built with the season's accent, instead of half the
 * screens keeping crimson (baked at import) while the rest turn green after the fetch.
 * The live config still wins at runtime (see lib/seasonal.tsx).
 */
export function expectedSeasonalTheme(nowMs: number = Date.now()): SeasonalThemeKey | null {
  const christmasFrom = Date.parse('2026-11-30T23:00:00Z');
  const newYearFrom = Date.parse('2026-12-30T23:00:00Z');
  const seasonEnds = Date.parse('2027-01-07T22:59:59Z');
  if (nowMs < christmasFrom || nowMs > seasonEnds) return null;
  return nowMs >= newYearFrom ? 'newyear' : 'christmas';
}

{
  const initial = expectedSeasonalTheme();
  if (initial) Object.assign(colors, SEASONAL_THEME_COLORS[initial]);
}

/** Font families are one-per-weight (React Native on Android cannot pick weights from a single family). */
export const fonts = {
  regular: 'Pretendard-Regular',
  medium: 'Pretendard-Medium',
  semibold: 'Pretendard-SemiBold',
  bold: 'Pretendard-Bold',
  extrabold: 'Pretendard-ExtraBold',
  /** Ceremonial display serif — awards and event surfaces only. */
  displayMedium: 'PlayfairDisplay-Medium',
  display: 'PlayfairDisplay-Bold',
} as const;

const t = (fontSize: number, lineHeight: number, family: string, extra?: TextStyle): TextStyle => ({
  fontSize,
  lineHeight,
  fontFamily: family,
  color: colors.textPrimary,
  ...extra,
});

export const type = {
  /** --text-display 34/1.1/800 — drama titles, heroes, large numbers. */
  displayLarge: t(34, 38, fonts.extrabold, { letterSpacing: -0.75 }),
  display: t(34, 38, fonts.extrabold, { letterSpacing: -0.75 }),
  /** --text-title-1 28/1.2/700 — screen titles. */
  headline: t(28, 34, fonts.bold, { letterSpacing: -0.45 }),
  /** --text-title-2 22/1.25/700 — section heads. */
  titleLarge: t(22, 28, fonts.bold, { letterSpacing: -0.3 }),
  /** --text-title-3 18/1.33/700 — card titles. */
  title: t(18, 24, fonts.bold, { letterSpacing: -0.25 }),
  titleSmall: t(15.5, 21, fonts.bold, { letterSpacing: -0.15 }),
  /** --text-body 16/1.55/500 — dark-mode optical compensation for crisp OLED reading. */
  bodyLarge: t(16.5, 25, fonts.regular, { letterSpacing: 0 }),
  body: t(15.5, 22.5, fonts.regular, { letterSpacing: 0 }),
  /** --text-callout 15/1.42/400 — list items. */
  bodySmall: t(14.5, 20.5, fonts.regular, { letterSpacing: 0 }),
  label: t(13.5, 18, fonts.semibold, { letterSpacing: -0.05 }),
  /** --text-caption 13/1.35/500 — metadata. */
  caption: t(13, 17.5, fonts.regular, { color: colors.textSecondary }),
  /** --text-overline 11/1.2/700 uppercase, letter-spacing 0.08em. */
  overline: t(11, 14, fonts.semibold, { letterSpacing: 1.1, textTransform: 'uppercase', color: colors.textSecondary }),
  button: t(14.5, 19, fonts.bold, { letterSpacing: -0.05 }),
  tabLabel: t(10.5, 13, fonts.semibold, { letterSpacing: 0.1 }),
} as const;

export type TypeVariant = keyof typeof type;

export const space = {
  x1: 4,
  x2: 8,
  x3: 12,
  x4: 16,
  x5: 20,
  x6: 24,
  x8: 32,
  x10: 40,
  x12: 48,
  x16: 64,
  margin: 16,
  gutter: 12,
  section: 32,
} as const;

export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, full: 999 } as const;

export const sizes = {
  touch: 48,
  topBar: 56,
  tabBar: 60,
  /** left navigation rail on medium/expanded widths */
  rail: 80,
  /** Create circle — 56dp, radius 28, elevated above the tab pill. */
  createButton: 44,
  avatar: { xs: 24, sm: 32, md: 38, lg: 56, xl: 88 },
  poster: { s: 72, m: 104, l: 140, xl: 180 },
  readingColumn: 640,
  heroMax: 420,
} as const;

export const aspect = { poster: 2 / 3, backdrop: 16 / 9, short: 9 / 16, avatar: 1, postImage: 4 / 5 } as const;

export const motion = {
  /** --dur-micro. */
  instant: 80,
  /** --dur-fast. */
  short: 180,
  /** --dur-standard. */
  medium: 320,
  /** --dur-slow. */
  long: 480,
  /** --dur-hero. */
  slow: 700,
  livePulse: 1600,
  skeletonDelay: 150,
} as const;

/** Shadows are always pure black, never coloured. 1 cards · 2 floating · 3 sheets/modals. */
export const shadows = {
  card: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 12, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  float: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 24, shadowOffset: { width: 0, height: 8 }, elevation: 12 },
  modal: { shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 48, shadowOffset: { width: 0, height: 16 }, elevation: 24 },
} as const;

export const hairline = Platform.select({ ios: 0.5, default: 1 }) as number;

/** Window size classes (Material adaptive) */
export const breakpoints = { medium: 600, expanded: 840 } as const;
export type WindowClass = 'compact' | 'medium' | 'expanded';
export function windowClass(width: number): WindowClass {
  if (width >= breakpoints.expanded) return 'expanded';
  if (width >= breakpoints.medium) return 'medium';
  return 'compact';
}
export function marginFor(width: number) {
  const wc = windowClass(width);
  return wc === 'compact' ? 16 : wc === 'medium' ? 24 : 32;
}
