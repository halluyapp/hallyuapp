import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Line, Polygon, Polyline } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { ENTRANCES, EXITS, TEXT_PRESETS } from '../../lib/studio/catalogs';
import { duplicateOverlay } from '../../lib/studio/operations';
import { formatDuration, type KeyframeEase, type OverlayModel, type StudioProject } from '../../lib/studio/project';
import { overlayStateAt } from '../../lib/studio/keyframes';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { Slider } from './Slider';

interface Props {
  visible: boolean;
  onClose: () => void;
  project: StudioProject;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  overlay: OverlayModel | null;
  timeMs: number;
  totalMs: number;
  onSeek: (ms: number) => void;
}

type Dim = 'position' | 'scale' | 'opacity' | 'rotation';

const COLORS = ['#FFFFFF', '#FFD84D', '#E11D48', '#8FE3C0', '#60A5FA', '#111114'];
const EASE_ORDER: KeyframeEase[] = ['smooth', 'linear', 'ease-in', 'ease-out', 'bezier', 'snap'];
const EASE_LABEL: Record<KeyframeEase, string> = {
  smooth: 'Ease In-Out',
  linear: 'Linear',
  'ease-in': 'Ease In',
  'ease-out': 'Ease Out',
  bezier: 'Cubic Bezier',
  snap: 'Snap',
};

export function InspectorSheet({ visible, onClose, project, update, overlay, timeMs, onSeek }: Props) {
  useSeasonal();
  const [dim, setDim] = useState<Dim>('position');
  const [ease, setEase] = useState<KeyframeEase>('smooth');
  const [curveW, setCurveW] = useState(0);

  useEffect(() => {
    if (visible) setCurveW(0);
  }, [visible]);

  const overlayId = overlay?.id ?? null;
  const patch = (fn: (o: OverlayModel) => void) =>
    update((draft) => {
      const o = draft.overlays.find((x) => x.id === overlayId);
      if (o) fn(o);
      return draft;
    });

  const style = overlay?.style;
  const opacity = overlay?.opacity ?? 1;
  const align = style?.align ?? 'center';

  const presetStyleOf = (presetId: string) => {
    const p = TEXT_PRESETS.find((t) => t.id === presetId) ?? TEXT_PRESETS[0]!;
    return {
      color: p.color,
      fontSize: p.fontSize,
      weight: p.weight,
      stroke: p.stroke,
      strokeWidth: p.strokeWidth,
      shadow: p.shadow,
      italic: style?.italic,
      letterSpacing: p.letterSpacing,
      boxColor: p.boxColor ?? null,
      align,
    };
  };

  const series = useMemo(() => {
    if (!overlay) return [] as { t: number; v: number }[];
    const val = (k?: Partial<{ x: number; y: number; scale: number; rotation: number; opacity: number }>, fallback = 0) => {
      switch (dim) {
        case 'position':
          return k?.y ?? overlay.y;
        case 'scale':
          return k?.scale ?? overlay.scale;
        case 'opacity':
          return k?.opacity ?? overlay.opacity;
        case 'rotation':
          return k?.rotation ?? overlay.rotation;
        default:
          return fallback;
      }
    };
    const pts: { t: number; v: number }[] = [{ t: overlay.startMs, v: val() }];
    for (const k of [...(overlay.keyframes ?? [])].sort((a, b) => a.atMs - b.atMs)) {
      pts.push({ t: Math.min(overlay.endMs, Math.max(overlay.startMs, k.atMs)), v: val(k) });
    }
    pts.push({ t: overlay.endMs, v: pts[pts.length - 1]?.v ?? val() });
    return pts;
  }, [overlay, dim]);

  const curve = useMemo(() => {
    if (!overlay || curveW === 0 || series.length < 2) return null;
    const H = 64;
    const span = Math.max(1, overlay.endMs - overlay.startMs);
    const vals = series.map((p) => p.v);
    let min = Math.min(...vals);
    let max = Math.max(...vals);
    if (max - min < 1e-6) {
      min -= 1;
      max += 1;
    }
    const pad = (max - min) * 0.15;
    min -= pad;
    max += pad;
    const x = (t: number) => ((t - overlay.startMs) / span) * curveW;
    const y = (v: number) => H - ((v - min) / (max - min)) * (H - 12) - 6;
    const points = series.map((p) => `${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
    const diamonds = series.slice(1, -1).map((p) => ({ x: x(p.t), y: y(p.v), t: p.t }));
    const playX = timeMs >= overlay.startMs && timeMs <= overlay.endMs ? x(timeMs) : null;
    return { H, points, diamonds, playX };
  }, [overlay, series, curveW, timeMs]);

  const addKeyframe = () => {
    if (!overlay) return;
    const st = overlayStateAt(overlay, timeMs) ?? {
      x: overlay.x,
      y: overlay.y,
      scale: overlay.scale,
      rotation: overlay.rotation,
      opacity: overlay.opacity,
    };
    patch((o) => {
      const kf = {
        atMs: Math.round(timeMs),
        ease,
        x: Number(st.x.toFixed(4)),
        y: Number(st.y.toFixed(4)),
        scale: Number(st.scale.toFixed(4)),
        rotation: Number(st.rotation.toFixed(2)),
        opacity: Number(st.opacity.toFixed(3)),
      };
      o.keyframes = [...(o.keyframes ?? []).filter((k) => Math.abs(k.atMs - kf.atMs) > 80), kf].sort((a, b) => a.atMs - b.atMs);
      return o;
    });
  };

  const removeKeyframe = (atMs: number) =>
    patch((o) => {
      o.keyframes = (o.keyframes ?? []).filter((k) => k.atMs !== atMs);
      return o;
    });

  if (!overlay) return null;

  const isTextLike = overlay.kind === 'text' || overlay.kind === 'caption';

  return (
    <Sheet visible={visible} onClose={onClose} title="Inspector Panel" detent="full" scroll={false}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
        <View style={styles.quickRow}>
          <Chip
            label={overlay.hidden ? 'Hidden' : 'Visible'}
            selected={!overlay.hidden}
            icon={overlay.hidden ? 'eye-off-outline' : 'eye-outline'}
            size="sm"
            onPress={() => patch((o) => (o.hidden = !o.hidden))}
          />
          <Chip
            label={overlay.locked ? 'Locked' : 'Lock'}
            selected={Boolean(overlay.locked)}
            icon={overlay.locked ? 'lock-closed-outline' : 'lock-open-outline'}
            size="sm"
            onPress={() => patch((o) => (o.locked = !o.locked))}
          />
          <Chip
            label="Duplicate"
            icon="copy-outline"
            size="sm"
            onPress={() => update((d) => duplicateOverlay(d, overlay.id).project)}
          />
          <Chip
            label="Bring Front"
            icon="arrow-up-outline"
            size="sm"
            onPress={() =>
              patch((o) => {
                const top = Math.max(0, ...project.overlays.map((x) => x.layer ?? 0));
                o.layer = top + 1;
              })
            }
          />
        </View>

        {isTextLike ? (
          <>
            <TextField
              value={overlay.text ?? ''}
              onChangeText={(t) => patch((o) => (o.text = t))}
              placeholder="Type a caption…"
              label="Text"
              multiline
              multilineHeight={56}
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {TEXT_PRESETS.map((p) => {
                const active = style?.color === p.color && style?.fontSize === p.fontSize;
                return (
                  <Chip key={p.id} label={p.label} selected={active} onPress={() => patch((o) => (o.style = { ...presetStyleOf(p.id) }))} />
                );
              })}
            </ScrollView>
            <View style={styles.splitRow}>
              <View style={styles.colorCol}>
                <Text variant="label">Color</Text>
                <View style={styles.colorRow}>
                  {COLORS.map((c) => {
                    const active = (style?.color ?? '#FFFFFF') === c;
                    return (
                      <Pressable
                        key={c}
                        onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), color: c }))}
                        style={[styles.swatch, { backgroundColor: c }, active && { borderColor: colors.accent, borderWidth: 3 }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Color ${c}`}
                      />
                    );
                  })}
                </View>
                <View style={styles.opacityRow}>
                  <Slider value={opacity} min={0.1} max={1} step={0.05} accessibilityLabel="Opacity" onChange={(v) => patch((o) => (o.opacity = v))} />
                  <Text variant="label" numeric style={styles.opacityLabel}>{Math.round(opacity * 100)}%</Text>
                </View>
              </View>
              <View style={styles.divider} />
              <View style={styles.alignCol}>
                <Text variant="label">Alignment</Text>
                <View style={styles.alignRow}>
                  {(['left', 'center', 'right'] as const).map((a) => {
                    const active = align === a;
                    return (
                      <Pressable
                        key={a}
                        onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), align: a }))}
                        style={[styles.alignBtn, active && { backgroundColor: colors.accent }]}
                        accessibilityRole="button"
                        accessibilityLabel={`Align ${a}`}
                      >
                        <AlignGlyph align={a} color={active ? '#fff' : colors.textSecondary} />
                      </Pressable>
                    );
                  })}
                </View>
                <View style={styles.emRow}>
                  <Pressable
                    onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), weight: (o.style?.weight ?? '600') === '800' ? '600' : '800' }))}
                    style={[styles.emBtn, (style?.weight ?? '600') === '800' && { backgroundColor: colors.accent }]}
                    accessibilityLabel="Bold"
                  >
                    <Text style={styles.emGlyph}>B</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), italic: !o.style?.italic }))}
                    style={[styles.emBtn, style?.italic && { backgroundColor: colors.accent }]}
                    accessibilityLabel="Italic"
                  >
                    <Text style={[styles.emGlyph, styles.italicGlyph]}>I</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </>
        ) : null}

        <Text variant="label" style={styles.blockLabel}>Entrance & Exit</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {ENTRANCES.map((e) => (
            <Chip key={e.id} label={`In: ${e.label}`} selected={(overlay.entrance?.type ?? 'none') === e.id} onPress={() => patch((o) => (o.entrance = { type: e.id, durationMs: 350 }))} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {EXITS.map((e) => (
            <Chip key={e.id} label={`Out: ${e.label}`} selected={(overlay.exit?.type ?? 'none') === e.id} onPress={() => patch((o) => (o.exit = { type: e.id, durationMs: 350 }))} />
          ))}
        </ScrollView>

        <Text variant="label" style={styles.blockLabel}>Keyframe Property</Text>
        <View style={styles.segment}>
          {(['position', 'scale', 'opacity', 'rotation'] as Dim[]).map((d) => {
            const active = dim === d;
            return (
              <Pressable
                key={d}
                onPress={() => setDim(d)}
                style={[styles.segmentItem, active && { backgroundColor: colors.accent }]}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
              >
                <Text variant="label" tone={active ? 'onAccent' : 'secondary'} style={styles.segmentText}>
                  {d[0]!.toUpperCase() + d.slice(1)}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.rulerRow}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <Text key={f} variant="caption" tone="tertiary" style={styles.rulerTick} numeric>
              {formatDuration(Math.round(overlay.startMs + (overlay.endMs - overlay.startMs) * f))}
            </Text>
          ))}
        </View>
        <View style={styles.curveBox} onLayout={(e) => setCurveW(e.nativeEvent.layout.width)}>
          {curve ? (
            <Svg width={curveW} height={curve.H}>
              <Line x1={0} y1={curve.H - 6} x2={curveW} y2={curve.H - 6} stroke={colors.surface3} strokeWidth={1} />
              <Polyline points={curve.points} fill="none" stroke={colors.accent} strokeWidth={2} />
              {curve.diamonds.map((d) => (
                <Polygon
                  key={d.t}
                  points={`${d.x},${d.y - 6} ${d.x + 6},${d.y} ${d.x},${d.y + 6} ${d.x - 6},${d.y}`}
                  fill={colors.accent}
                  onPress={() => onSeek(d.t)}
                  onLongPress={() => removeKeyframe(d.t)}
                />
              ))}
              {curve.playX !== null ? <Line x1={curve.playX} y1={0} x2={curve.playX} y2={curve.H} stroke={colors.accent} strokeWidth={1.5} /> : null}
            </Svg>
          ) : (
            <View style={styles.curvePlaceholder} />
          )}
        </View>

        <View style={styles.actionRow}>
          <Pressable onPress={addKeyframe} style={[styles.addKfBtn, { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text variant="label" style={{ color: colors.accent }}>Add Keyframe</Text>
          </Pressable>
          <Pressable
            onPress={() => setEase(EASE_ORDER[(EASE_ORDER.indexOf(ease) + 1) % EASE_ORDER.length]!)}
            style={[styles.easeBtn, { borderColor: colors.accent }]}
          >
            <Text variant="label" style={{ color: colors.accent }}>{EASE_LABEL[ease]}</Text>
            <Ionicons name="chevron-down" size={14} color={colors.accent} />
          </Pressable>
        </View>

        <Button
          label="Delete overlay"
          variant="danger"
          block
          size="sm"
          onPress={() => {
            update((draft) => {
              draft.overlays = draft.overlays.filter((o) => o.id !== overlayId);
              return draft;
            });
            onClose();
          }}
          style={styles.deleteBtn}
        />
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0, maxHeight: 560 },
  scrollBody: { paddingBottom: space.x6, gap: space.x3 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  chipRow: { gap: space.x2, paddingVertical: space.x1 },
  splitRow: { flexDirection: 'row', gap: space.x3, marginTop: space.x2 },
  colorCol: { flex: 3, gap: space.x2 },
  alignCol: { flex: 2, gap: space.x2 },
  divider: { width: 1, backgroundColor: colors.borderSubtle },
  colorRow: { flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
  },
  opacityRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  opacityLabel: { minWidth: 44, textAlign: 'right' },
  alignRow: { flexDirection: 'row', gap: space.x2 },
  alignBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x1 },
  emBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emGlyph: { fontWeight: '800', color: colors.textPrimary, fontSize: 16 },
  italicGlyph: { fontStyle: 'italic' },
  blockLabel: { marginTop: space.x2 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    padding: 3,
    gap: 2,
  },
  segmentItem: { flex: 1, paddingVertical: space.x2, borderRadius: radius.full, alignItems: 'center' },
  segmentText: { fontSize: 12 },
  rulerRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: space.x1 },
  rulerTick: { fontSize: 10 },
  curveBox: {
    height: 64,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  curvePlaceholder: { flex: 1 },
  actionRow: { flexDirection: 'row', gap: space.x3, marginTop: space.x2 },
  addKfBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  easeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x1,
    paddingVertical: space.x3,
    paddingHorizontal: space.x4,
    borderRadius: radius.full,
    borderWidth: 1.5,
  },
  deleteBtn: { marginTop: space.x3 },
});

function AlignGlyph({ align, color }: { align: 'left' | 'center' | 'right'; color: string }) {
  const justify =
    align === 'left' ? 'flex-start' : align === 'right' ? 'flex-end' : 'center';
  return (
    <View style={{ width: 15, height: 12, justifyContent: 'space-between', alignItems: justify }}>
      <View style={{ width: 15, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: 10, height: 2, borderRadius: 1, backgroundColor: color }} />
      <View style={{ width: 13, height: 2, borderRadius: 1, backgroundColor: color }} />
    </View>
  );
}

