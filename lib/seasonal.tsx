/**
 * Seasonal remote theme — Christmas / New Year rollout.
 *
 * Config lives in the `seasonal_config` table (public read, admin write). Rollout rule:
 *   • admins (`admin_preview: true`) see the theme immediately after it is enabled;
 *   • members see it from `starts_at` until `ends_at` — except the 2026 Christmas season, which is
 *     rolled out to everyone from 1 December 2026 (see SEASON_ROLLOUT_FROM), ahead of the stored date;
 *   • from `payload.new_year_from` the Christmas palette swaps to the New Year gold.
 *
 * Applying a theme mutates the shared accent tokens in constants/theme.ts in place, then
 * bumps the context so the whole tree re-renders and every screen picks the colors up.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SeasonalThemeKey, SEASONAL_THEME_COLORS, SeasonalColorOverride } from '../constants/seasonal';
import { colors } from '../constants/theme';
import { supabase } from './api/client';
import { useApp } from './hooks';
import { hasAdminAccess } from './roles';

interface SeasonalConfigRow {
  theme_key: string;
  label: string;
  enabled: boolean;
  admin_preview: boolean;
  starts_at: string;
  ends_at: string;
  payload: Record<string, unknown>;
}

/** Snapshot of the base accent tokens, so the theme can be undone cleanly. */
const BASE_ACCENTS: SeasonalColorOverride = {
  accent: colors.accent,
  accentText: colors.accentText,
  accentGlow: colors.accentGlow,
  accentPressed: colors.accentPressed,
  accentSoft: colors.accentSoft,
  onAccent: colors.onAccent,
};

function applyTheme(key: SeasonalThemeKey | null): void {
  const override = key ? SEASONAL_THEME_COLORS[key] : BASE_ACCENTS;
  Object.assign(colors, override);
}

export interface SeasonalState {
  /** The theme currently painted on the app, if any. */
  themeKey: SeasonalThemeKey | null;
  label: string | null;
  banner: { title: string; sub: string } | null;
  /** True when an admin is seeing the theme before the public start date. */
  previewing: boolean;
  /** Member preference: falling snow while a seasonal theme is live (device-local, default on). */
  snowEnabled: boolean;
  setSnowEnabled: (on: boolean) => void;
  refresh: () => void;
}

const SNOW_PREF_KEY = 'hallyu.seasonal.snow.v1';

/**
 * Early rollout: the Christmas season goes live for every member from 1 Dec 2026 00:00 Lagos,
 * even though the stored `starts_at` is later. An enabled row is never shown before this moment
 * or its own `starts_at`, whichever is earlier (within 45 days); the admin "Theme enabled" switch still turns it off.
 */
const SEASON_ROLLOUT_FROM = Date.parse('2026-11-30T23:00:00Z');

const SeasonalContext = createContext<SeasonalState>({
  themeKey: null,
  label: null,
  banner: null,
  previewing: false,
  snowEnabled: true,
  setSnowEnabled: () => {},
  refresh: () => {},
});

export function useSeasonal(): SeasonalState {
  return useContext(SeasonalContext);
}

type SeasonalCore = Omit<SeasonalState, 'refresh' | 'snowEnabled' | 'setSnowEnabled'>;

export function SeasonalProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { me } = useApp();
  const [state, setState] = useState<SeasonalCore>({
    themeKey: null,
    label: null,
    banner: null,
    previewing: false,
  });
  const appliedRef = useRef<SeasonalThemeKey | null>(null);
  const [snowEnabled, setSnowState] = useState(true);

  useEffect(() => {
    AsyncStorage.getItem(SNOW_PREF_KEY)
      .then((v) => {
        if (v === '0') setSnowState(false);
      })
      .catch(() => {});
  }, []);

  const setSnowEnabled = useCallback((on: boolean) => {
    setSnowState(on);
    AsyncStorage.setItem(SNOW_PREF_KEY, on ? '1' : '0').catch(() => {});
  }, []);

  const recompute = useCallback(async () => {
    if (!supabase) return;
    let rows: SeasonalConfigRow[] = [];
    try {
      const res = await supabase.from('seasonal_config').select('*');
      if (res.error) return;
      rows = (res.data ?? []) as SeasonalConfigRow[];
    } catch {
      return; // Offline — keep whatever is already applied.
    }
    const now = Date.now();
    const admin = hasAdminAccess(me?.role ?? '');
    let next: SeasonalCore = { themeKey: null, label: null, banner: null, previewing: false };
    for (const row of rows) {
      if (!row.enabled) continue;
      const storedStart = new Date(row.starts_at).getTime();
      const startsAt =
        Number.isFinite(storedStart) && storedStart > SEASON_ROLLOUT_FROM && storedStart - SEASON_ROLLOUT_FROM < 45 * 86_400_000
          ? SEASON_ROLLOUT_FROM
          : storedStart;
      const endsAt = new Date(row.ends_at).getTime();
      const preview = admin && row.admin_preview && now < startsAt;
      const live = now >= startsAt && now <= endsAt;
      if (!preview && !live) continue;
      const newYearFrom =
        typeof row.payload?.new_year_from === 'string' ? new Date(row.payload.new_year_from).getTime() : null;
      const themeKey: SeasonalThemeKey = newYearFrom !== null && now >= newYearFrom ? 'newyear' : 'christmas';
      const title = (themeKey === 'newyear' ? row.payload?.new_year_title : row.payload?.banner_title) ?? row.label;
      const sub = (themeKey === 'newyear' ? row.payload?.new_year_sub : row.payload?.banner_sub) ?? '';
      next = {
        themeKey,
        label: row.label,
        banner: { title: String(title), sub: String(sub) },
        previewing: preview && !live,
      };
      break;
    }
    if (appliedRef.current !== next.themeKey) {
      applyTheme(next.themeKey);
      appliedRef.current = next.themeKey;
    }
    setState((prev) =>
      prev.themeKey === next.themeKey && prev.previewing === next.previewing && prev.label === next.label
        ? prev
        : next,
    );
  }, [me?.role]); // role drives the admin-preview path

  useEffect(() => {
    recompute();
    const timer = setInterval(recompute, 10 * 60 * 1000);
    return () => clearInterval(timer);
  }, [recompute]);

  const value = useMemo<SeasonalState>(
    () => ({ ...state, snowEnabled, setSnowEnabled, refresh: recompute }),
    [state, snowEnabled, setSnowEnabled, recompute],
  );
  return <SeasonalContext.Provider value={value}>{children}</SeasonalContext.Provider>;
}

/** Calendar helpers shared by the seasonal surfaces (device-local time). */
export function seasonalCountdown(now: Date = new Date()): {
  phase: 'before-christmas' | 'christmas' | 'before-newyear' | 'newyear';
  days: number;
  year: number;
} {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  const startOfToday = new Date(y, m, d).getTime();
  const DAY = 86_400_000;
  if (m === 0 && d <= 7) return { phase: 'newyear', days: 0, year: y };
  if (m === 11 && d === 25) return { phase: 'christmas', days: 0, year: y };
  if (m === 11 && d > 25) {
    const ny = new Date(y + 1, 0, 1).getTime();
    return { phase: 'before-newyear', days: Math.round((ny - startOfToday) / DAY), year: y + 1 };
  }
  const xmas = new Date(y, 11, 25).getTime();
  return { phase: 'before-christmas', days: Math.max(0, Math.round((xmas - startOfToday) / DAY)), year: y };
}
