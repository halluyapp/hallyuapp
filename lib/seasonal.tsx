/**
 * Seasonal remote theme — Christmas / New Year rollout.
 *
 * Config lives in the `seasonal_config` table (public read, admin write). Rollout rule:
 *   • admins (`admin_preview: true`) see the theme immediately after it is enabled;
 *   • members see it from `starts_at` (2026-12-04 00:00 Africa/Lagos) until `ends_at`;
 *   • from `payload.new_year_from` the Christmas palette swaps to the New Year gold.
 *
 * Applying a theme mutates the shared accent tokens in constants/theme.ts in place, then
 * bumps the context so the whole tree re-renders and every screen picks the colors up.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { SeasonalThemeKey, SEASONAL_THEME_COLORS, SeasonalColorOverride } from '../constants/seasonal';
import { colors } from '../constants/theme';
import { Text } from '../components/ui/Text';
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
  refresh: () => void;
}

const SeasonalContext = createContext<SeasonalState>({
  themeKey: null,
  label: null,
  banner: null,
  previewing: false,
  refresh: () => {},
});

export function useSeasonal(): SeasonalState {
  return useContext(SeasonalContext);
}

export function SeasonalProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const { me } = useApp();
  const [state, setState] = useState<Omit<SeasonalState, 'refresh'>>({
    themeKey: null,
    label: null,
    banner: null,
    previewing: false,
  });
  const appliedRef = useRef<SeasonalThemeKey | null>(null);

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
    let next: Omit<SeasonalState, 'refresh'> = { themeKey: null, label: null, banner: null, previewing: false };
    for (const row of rows) {
      if (!row.enabled) continue;
      const startsAt = new Date(row.starts_at).getTime();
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

  const value = useMemo<SeasonalState>(() => ({ ...state, refresh: recompute }), [state, recompute]);
  return <SeasonalContext.Provider value={value}>{children}</SeasonalContext.Provider>;
}

/** Festive ribbon shown on Home while a seasonal theme is live. */
export function SeasonalBanner(): React.JSX.Element | null {
  const { themeKey, banner } = useSeasonal();
  if (!themeKey || !banner) return null;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        marginHorizontal: 16,
        marginTop: 8,
        marginBottom: 4,
        paddingVertical: 10,
        paddingHorizontal: 14,
        borderRadius: 14,
        backgroundColor: colors.accentSoft,
        borderWidth: 1,
        borderColor: colors.glassBorder,
      }}
    >
      <Ionicons name={themeKey === 'newyear' ? 'sparkles' : 'gift'} size={18} color={colors.accentText} />
      <View style={{ flex: 1 }}>
        <Text variant="bodySmall">
          {banner.title}
        </Text>
        <Text variant="caption" tone="secondary">
          {banner.sub}
        </Text>
      </View>
    </View>
  );
}
