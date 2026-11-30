/**
 * Seasonal theme definitions — Christmas / New Year 2026-27.
 * A seasonal theme overrides a small set of accent tokens on the live `colors` object
 * (constants/theme.ts). Every surface that reads colors at render time recolors at once.
 */

export type SeasonalThemeKey = 'christmas' | 'newyear';

export interface SeasonalColorOverride {
  accent: string;
  accentText: string;
  accentGlow: string;
  accentPressed: string;
  accentSoft: string;
  onAccent: string;
}

export const SEASONAL_THEME_COLORS: Record<SeasonalThemeKey, SeasonalColorOverride> = {
  /** Pine green carries white at 4.6:1; bright pine text reads 7.8:1 on the black canvas. */
  christmas: {
    accent: '#15803D',
    accentText: '#4ADE80',
    accentGlow: '#22C55E',
    accentPressed: '#166534',
    accentSoft: 'rgba(34,197,94,0.15)',
    onAccent: '#FFFFFF',
  },
  /** Gold buttons take near-black labels (9.1:1); gold text on canvas reads 9.7:1. */
  newyear: {
    accent: '#EAB308',
    accentText: '#FACC15',
    accentGlow: '#FDE047',
    accentPressed: '#CA8A04',
    accentSoft: 'rgba(234,179,8,0.15)',
    onAccent: '#17171A',
  },
};
