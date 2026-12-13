import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Line, Polygon, Polyline } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { TEXT_PRESETS } from '../../lib/studio/catalogs';
import { overlayStateAt } from '../../lib/studio/render/frame';
import type { KeyframeEase, OverlayModel, StudioProject } from '../../lib/studio/project';
import { formatDuration } from '../../lib/studio/project';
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

const COLORS = ['#FFFFFF', '#FFD84D', '#E11D48', '#8FE3C0', '#111114'];
const EASE_ORDER: KeyframeEase[] = ['smooth', 'linear', 'snap'];
const EASE_LABEL: Record<KeyframeEase, string> = { smooth: 'Smooth', linear: 'Linear', snap: 'Snap' };

/**
 * The Overlay Inspector from the locked design: presets, color + opacity, alignment
 * and text emphasis, then the keyframe block — dim segmented control, curve timeline
 * with diamond keyframes and playhead, Add Keyframe / Ease controls.
 */
export function InspectorSheet({ visible, onClose, project, update, overlay, timeMs, totalMs, onSeek }: Props) {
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
      boxColor: p.boxColor ?? null,
      align,
    };
  };

  // Keyframe series for the active dimension.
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

  return (
    <Sheet visible={visible} onClose={onClose} title="Inspector Panel" detent="full" scroll={false}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollBody} keyboardShouldPersistTaps="handled">
        <TextField
          value={overlay.text ?? ''}
          onChangeText={(t) => patch((o) => (o.text = t))}
          placeholder="Type a caption…"
          label="Text"
          multiline
          multilineHeight={56}
        />

        {/* Presets */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {TEXT_PRESETS.map((p) => {
            const active = style?.color === p.color && style?.fontSize === p.fontSize;
            return (
              <Chip
                key={p.id}
                label={p.label}
                selected={active}
                onPress={() => patch((o) => (o.style = { ...presetStyleOf(p.id) }))}
              />
            );
          })}
        </ScrollView>

        {/* Color + opacity | alignment + emphasis */}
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
                    style={[styles.swatch, { backgroundColor: c }, active && styles.swatchActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Color ${c}`}
                    accessibilityState={{ selected: active }}
                  />
                );
              })}
            </View>
            <View style={styles.opacityRow}>
              <Slider
                value={opacity}
                min={0.1}
                max={1}
                step={0.05}
                accessibilityLabel="Opacity"
                onChange={(v) => patch((o) => (o.opacity = v))}
              />
              <Text variant="label" numeric style={styles.opacityLabel}>
                {Math.round(opacity * 100)}%
              </Text>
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
                    style={[styles.alignBtn, active && styles.alignBtnActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`Align ${a}`}
                  >
                    <Ionicons name={`align-${a}` as keyof typeof Ionicons.glyphMap} size={16} color={active ? '#fff' : colors.textSecondary} />
                  </Pressable>
                );
              })}
            </View>
            <View style={styles.emRow}>
              <Pressable
                onPress={() =>
                  patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), weight: (o.style?.weight ?? '600') === '800' ? '600' : '800' }))
                }
                style={[styles.emBtn, (style?.weight ?? '600') === '800' && styles.emBtnActive]}
                accessibilityRole="button"
                accessibilityLabel="Bold"
              >
                <Text style={styles.emGlyph}>B</Text>
              </Pressable>
              <Pressable
                onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), italic: !o.style?.italic }))}
                style={[styles.emBtn, style?.italic && styles.emBtnActive]}
                accessibilityRole="button"
                accessibilityLabel="Italic"
              >
                <Text style={[styles.emGlyph, styles.italicGlyph]}>I</Text>
              </Pressable>
              <View style={styles.shadowWrap}>
                <Pressable
                  onPress={() => patch((o) => (o.style = { ...(o.style ?? presetStyleOf('drama-sub')), shadow: !o.style?.shadow }))}
                  style={[styles.shadowSwatch, style?.shadow && styles.shadowSwatchActive]}
                  accessibilityRole="button"
                  accessibilityLabel="Shadow toggle"
                />
                <Text variant="caption" tone="secondary">
                  Shadow
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Keyframe dim selector */}
        <Text variant="label" style={styles.blockLabel}>
          Keyframe
        </Text>
        <View style={styles.segment}>
          {(['position', 'scale', 'opacity', 'rotation'] as Dim[]).map((d) => {
            const active = dim === d;
            return (
              <Pressable
                key={d}
                onPress={() => setDim(d)}
                style={[styles.segmentItem, active && styles.segmentItemActive]}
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

        {/* Keyframe timeline */}
        <Text variant="label" style={styles.blockLabel}>
          Keyframe Timeline
        </Text>
        <View style={styles.rulerRow}>
          {[0, 0.25, 0.5, 0.75, 1].map((f) => (
            <Text key={f} variant="caption" tone="tertiary" style={styles.rulerTick} numeric>
              {formatDuration(Math.round(overlay.startMs + (overlay.endMs - overlay.startMs) * f))}
            </Text>
          ))}
        </View>
        <View
          style={styles.curveBox}
          onLayout={(e) => setCurveW(e.nativeEvent.layout.width)}
          accessibilityLabel="Keyframe curve"
        >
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
        <View style={styles.playheadRow} accessibilityLabel={`Playhead at ${formatDuration(Math.round(timeMs))}`}>
          <Ionicons name="location" size={12} color={colors.accent} />
          <Text variant="caption" tone="accent" numeric>
            {formatDuration(Math.round(timeMs))}
          </Text>
          <Text variant="caption" tone="tertiary">
            — scrub the timeline to place the playhead
          </Text>
        </View>

        {/* Actions */}
        <View style={styles.actionRow}>
          <Pressable onPress={addKeyframe} style={styles.addKfBtn} accessibilityRole="button" accessibilityLabel="Add keyframe">
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text variant="label" tone="accent">
              Add Keyframe
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setEase(EASE_ORDER[(EASE_ORDER.indexOf(ease) + 1) % EASE_ORDER.length]!)}
            style={styles.easeBtn}
            accessibilityRole="button"
            accessibilityLabel={`Ease: ${EASE_LABEL[ease]}`}
          >
            <Text variant="label" tone="accent">
              Ease: {EASE_LABEL[ease]}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.accent} />
          </Pressable>
        </View>
        <Text variant="caption" tone="tertiary" style={styles.hint}>
          Tap a diamond to seek · long-press to remove it · Add Keyframe snapshots position, scale, opacity and rotation at the playhead.
        </Text>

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
  chipRow: { gap: space.x2, paddingVertical: space.x1 },
  splitRow: { flexDirection: 'row', gap: space.x3, marginTop: space.x2 },
  colorCol: { flex: 3, gap: space.x2 },
  alignCol: { flex: 2, gap: space.x2 },
  divider: { width: 1, backgroundColor: colors.borderSubtle },
  colorRow: { flexDirection: 'row', gap: space.x3, flexWrap: 'wrap' },
  swatch: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
  },
  swatchActive: { borderColor: colors.accent, borderWidth: 3 },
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
  alignBtnActive: { backgroundColor: colors.accent },
  emRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, marginTop: space.x1 },
  emBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.xs,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emBtnActive: { backgroundColor: colors.accent },
  emGlyph: { fontWeight: '800', color: colors.textPrimary, fontSize: 16 },
  italicGlyph: { fontStyle: 'italic' },
  shadowWrap: { alignItems: 'center', gap: 2, marginLeft: space.x1 },
  shadowSwatch: {
    width: 26,
    height: 26,
    borderRadius: radius.xs,
    backgroundColor: colors.surface3,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
  },
  shadowSwatchActive: { backgroundColor: colors.accent, borderColor: '#fff' },
  blockLabel: { marginTop: space.x2 },
  segment: {
    flexDirection: 'row',
    backgroundColor: colors.surface2,
    borderRadius: radius.full,
    padding: 3,
    gap: 2,
  },
  segmentItem: { flex: 1, paddingVertical: space.x2, borderRadius: radius.full, alignItems: 'center' },
  segmentItemActive: { backgroundColor: colors.accent },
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
  playheadRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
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
    borderColor: colors.accent,
    backgroundColor: 'rgba(225,29,72,0.08)',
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
    borderColor: colors.accent,
  },
  hint: { textAlign: 'center' },
  deleteBtn: { marginTop: space.x3 },
});
