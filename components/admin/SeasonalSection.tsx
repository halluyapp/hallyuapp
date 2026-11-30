/**
 * Admin control for seasonal themes — the switch the Christmas/New Year rollout hangs from.
 * Writes go straight to `seasonal_config`; the table's RLS policy (`seasonal_config_admin_write`)
 * allows updates only to profiles passing `is_admin()`.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { SectionHeader } from '../ui/Section';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { colors, palette, radius, space } from '../../constants/theme';
import { supabase } from '../../lib/api/client';

interface SeasonalConfigRow {
  theme_key: string;
  label: string;
  enabled: boolean;
  admin_preview: boolean;
  starts_at: string;
  ends_at: string;
  payload: Record<string, unknown>;
}

function fmtLagos(iso: string): string {
  const d = new Date(iso);
  const lagos = new Date(d.getTime() + 60 * 60 * 1000);
  return `${lagos.toISOString().slice(0, 10)} ${lagos.toISOString().slice(11, 16)} WAT`;
}

export function SeasonalSection(): React.JSX.Element {
  const toast = useToast();
  const [row, setRow] = useState<SeasonalConfigRow | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [preview, setPreview] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const res = await supabase.from('seasonal_config').select('*').limit(1);
    if (res.error) {
      toast.show({ message: 'Could not load seasonal config', tone: 'danger' });
      return;
    }
    const r = ((res.data ?? []) as SeasonalConfigRow[])[0];
    if (r) {
      setRow(r);
      setEnabled(r.enabled);
      setPreview(r.admin_preview);
      setDirty(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = useCallback(async () => {
    if (!row || !supabase) return;
    setSaving(true);
    const res = await supabase
      .from('seasonal_config')
      .update({ enabled, admin_preview: preview, updated_at: new Date().toISOString() })
      .eq('theme_key', row.theme_key);
    setSaving(false);
    if (res.error) {
      toast.show({ message: res.error.message || 'Save failed — admins only', tone: 'danger' });
      return;
    }
    toast.show({ message: 'Seasonal rollout updated', tone: 'success' });
    await load();
  }, [row, enabled, preview, load]);

  return (
    <View style={{ padding: space.x4, gap: space.x4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x3 }}>
        <Ionicons name="snow" size={22} color={colors.accent} />
        <View style={{ flex: 1 }}>
          <Text variant="title">Seasonal Themes</Text>
          <Text variant="caption" tone="secondary">
            Christmas &amp; New Year — preview now, roll out to members on schedule
          </Text>
        </View>
      </View>

      {!row ? (
        <Text variant="bodySmall" tone="secondary">
          No seasonal themes configured yet.
        </Text>
      ) : (
        <>
          <View style={{ borderRadius: radius.md, backgroundColor: colors.surface1, padding: space.x4, gap: space.x3 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: space.x3 }}>
                <Text variant="bodySmall">{row.label}</Text>
                <Text variant="caption" tone="secondary">
                  Members: {fmtLagos(row.starts_at)} → {fmtLagos(row.ends_at)}
                </Text>
              </View>
              <Chip label={enabled ? 'Scheduled' : 'Off'} tone={enabled ? 'accent' : 'default'} />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: space.x3 }}>
                <Text variant="bodySmall">Theme enabled</Text>
                <Text variant="caption" tone="secondary">
                  Master switch for the seasonal window
                </Text>
              </View>
              <Switch
                value={enabled}
                onValueChange={(v) => {
                  setEnabled(v);
                  setDirty(true);
                }}
                trackColor={{ true: colors.accent, false: palette.ink700 }}
              />
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <View style={{ flex: 1, paddingRight: space.x3 }}>
                <Text variant="bodySmall">Admin preview</Text>
                <Text variant="caption" tone="secondary">
                  Staff see the theme immediately, before members do
                </Text>
              </View>
              <Switch
                value={preview}
                onValueChange={(v) => {
                  setPreview(v);
                  setDirty(true);
                }}
                trackColor={{ true: colors.accent, false: palette.ink700 }}
              />
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: space.x3 }}>
            <Button
              label={dirty ? 'Save rollout' : 'Saved'}
              variant={dirty ? 'primary' : 'secondary'}
              size="sm"
              disabled={!dirty || saving}
              onPress={save}
            />
            <Button label="Refresh" variant="secondary" size="sm" onPress={load} />
          </View>

          <SectionHeader title="What members get" />
          <View style={{ borderRadius: radius.md, backgroundColor: colors.surface1, padding: space.x4, gap: space.x2 }}>
            <Text variant="bodySmall" tone="secondary">
              • The whole app recolors to the seasonal palette (buttons, tabs, highlights, banners).
            </Text>
            <Text variant="bodySmall" tone="secondary">
              • Home shows a festive ribbon; on Dec 31 it swaps from Christmas green to New Year gold.
            </Text>
            <Text variant="bodySmall" tone="secondary">
              • Theme lifts automatically after {fmtLagos(row.ends_at)} — no app update needed.
            </Text>
          </View>
        </>
      )}
    </View>
  );
}
