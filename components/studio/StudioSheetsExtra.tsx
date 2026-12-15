import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { GatewayError } from '../../lib/api/aiGateway';
import { useSeasonal } from '../../lib/seasonal';
import { generateAutoCaptions, STT_LANGUAGES } from '../../lib/studio/stt';
import {
  BLEND_MODES,
  GRAPHIC_SHAPES,
  MASK_REGISTRY,
  SPEED_CURVE_PRESETS,
} from '../../lib/studio/catalogs';
import { listCustomGrades, saveCustomGrade, type CustomGradePreset } from '../../lib/studio/drafts';
import {
  applyClipAttributes,
  exportOverlaysToSrt,
  extractClipAttributes,
  insertFreezeFrame,
  parseSubtitlesToOverlays,
  slideClip,
  slipClip,
  toggleClipReverse,
  type CopiedClipAttributes,
} from '../../lib/studio/operations';
import {
  HSL_CHANNELS,
  NEUTRAL_GRADE,
  SPEEDS,
  uid,
  type ClipFitMode,
  type ClipModel,
  type GradeParams,
  type HslChannel,
  type HslChannelAdjust,
  type PipLayoutMode,
  type StudioProject,
} from '../../lib/studio/project';
import type { BlendMode, MaskShape } from '../../lib/studio/registry';
import { clipThumb } from '../../lib/studio/thumbs';
import { Button } from '../ui/Button';
import { Chip } from '../ui/Chip';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { Slider } from './Slider';
import type { SheetProps } from './sheets';

/* ── Shared Helper ───────────────────────────────────────────────────────── */

function useTargetClip(project: StudioProject, selectedClipId?: string | null) {
  const clip = project.clips.find((c) => c.id === selectedClipId) ?? project.clips[0] ?? null;
  const apply = (fn: (c: ClipModel) => void) => (draft: StudioProject) => {
    const target = draft.clips.find((c) => c.id === (selectedClipId ?? clip?.id));
    if (target) fn(target);
    return draft;
  };
  return { clip, apply };
}

/* ── 1. Color Grade & Adjustments (§10) ──────────────────────────────────── */

interface AdjustSheetProps extends SheetProps {
  splitCompare: boolean;
  onToggleSplitCompare: () => void;
  copiedGrade: GradeParams | null;
  onCopyGrade: (g: GradeParams) => void;
}

const GRADE_CONTROLS: { key: keyof GradeParams; label: string; min: number; max: number }[] = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
  { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
  { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
  { key: 'fade', label: 'Fade', min: 0, max: 100 },
  { key: 'vignette', label: 'Vignette', min: 0, max: 100 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
  { key: 'hslShift', label: 'Hue Shift', min: -180, max: 180 },
];

export function AdjustSheet({
  visible,
  onClose,
  project,
  update,
  selectedClipId,
  splitCompare,
  onToggleSplitCompare,
  copiedGrade,
  onCopyGrade,
}: AdjustSheetProps) {
  useSeasonal();
  const toast = useToast();
  const { clip, apply } = useTargetClip(project, selectedClipId);
  const [presetName, setPresetName] = useState('');
  const [customGrades, setCustomGrades] = useState<CustomGradePreset[]>([]);
  const [hslChannel, setHslChannel] = useState<HslChannel>('red');

  useEffect(() => {
    if (visible) {
      listCustomGrades().then(setCustomGrades).catch(() => undefined);
    }
  }, [visible]);

  const g: GradeParams = { ...NEUTRAL_GRADE, ...(clip?.grade ?? {}) };
  const activeHsl: HslChannelAdjust = g.hsl?.[hslChannel] ?? { h: 0, s: 0, l: 0 };

  const setField = (key: keyof GradeParams, value: number) => {
    update(
      apply((c) => {
        c.grade = { ...NEUTRAL_GRADE, ...(c.grade ?? {}), [key]: value };
      }),
    );
  };

  const setHslField = (prop: keyof HslChannelAdjust, value: number) => {
    update(
      apply((c) => {
        const curGrade = c.grade ?? { ...NEUTRAL_GRADE };
        const prevCh = curGrade.hsl?.[hslChannel] ?? { h: 0, s: 0, l: 0 };
        c.grade = {
          ...NEUTRAL_GRADE,
          ...curGrade,
          hsl: {
            ...(curGrade.hsl ?? {}),
            [hslChannel]: { ...prevCh, [prop]: value },
          },
        };
      }),
    );
  };

  const resetHslChannel = () => {
    update(
      apply((c) => {
        if (!c.grade?.hsl) return;
        const nextHsl = { ...c.grade.hsl };
        delete nextHsl[hslChannel];
        c.grade = { ...c.grade, hsl: nextHsl };
      }),
    );
  };

  const handleSaveCustom = async () => {
    const next = await saveCustomGrade(presetName || 'My Look', g);
    setCustomGrades(next);
    setPresetName('');
    toast.show({ message: 'Saved custom color preset', tone: 'success' });
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Adjust & Color Grade" subtitle="Real-time non-destructive grade" detent="full" scroll>
      <View style={styles.toolbarRow}>
        <Chip
          label={splitCompare ? 'Before/After: ON' : 'Before / After'}
          selected={splitCompare}
          icon="git-compare-outline"
          onPress={onToggleSplitCompare}
        />
        <Chip
          label="Copy Grade"
          icon="copy-outline"
          onPress={() => {
            onCopyGrade(g);
            toast.show({ message: 'Color grade copied', tone: 'success' });
          }}
        />
        {copiedGrade ? (
          <Chip
            label="Paste"
            tone="accent"
            icon="clipboard-outline"
            onPress={() => update(apply((c) => { c.grade = { ...copiedGrade }; }))}
          />
        ) : null}
        <Chip
          label="Reset"
          icon="refresh-outline"
          onPress={() => update(apply((c) => { c.grade = null; c.filterId = 'none'; }))}
        />
      </View>

      {customGrades.length > 0 ? (
        <View style={styles.section}>
          <Text variant="label">Saved Presets</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {customGrades.map((p) => (
              <Chip
                key={p.id}
                label={p.label}
                onPress={() => update(apply((c) => { c.grade = { ...p.grade }; }))}
              />
            ))}
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.slidersWrap}>
        {GRADE_CONTROLS.map((ctrl) => {
          const val = Number(g[ctrl.key] ?? 0);
          return (
            <View key={ctrl.key} style={styles.sliderRow}>
              <View style={styles.sliderHead}>
                <Text variant="caption" tone="secondary">{ctrl.label}</Text>
                <Text variant="caption" tone={val !== 0 ? 'accent' : 'tertiary'} numeric>{val}</Text>
              </View>
              <Slider
                value={val}
                min={ctrl.min}
                max={ctrl.max}
                step={ctrl.key === 'hslShift' ? 5 : 2}
                accessibilityLabel={ctrl.label}
                onChange={(v) => setField(ctrl.key, v)}
              />
            </View>
          );
        })}
      </View>

      <View style={styles.section}>
        <View style={styles.sliderHead}>
          <Text variant="label">Selective HSL (8 Color Channels)</Text>
          {activeHsl.h !== 0 || activeHsl.s !== 0 || activeHsl.l !== 0 ? (
            <Chip label="Reset Channel" size="sm" onPress={resetHslChannel} />
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {HSL_CHANNELS.map((ch) => {
            const chAdj = g.hsl?.[ch.id];
            const edited = Boolean(chAdj && (chAdj.h !== 0 || chAdj.s !== 0 || chAdj.l !== 0));
            return (
              <Chip
                key={ch.id}
                label={edited ? `${ch.label} •` : ch.label}
                selected={hslChannel === ch.id}
                onPress={() => setHslChannel(ch.id)}
              />
            );
          })}
        </ScrollView>
        <View style={styles.slidersWrap}>
          {([
            ['h', 'Hue'],
            ['s', 'Saturation'],
            ['l', 'Lightness'],
          ] as const).map(([prop, lbl]) => {
            const val = activeHsl[prop];
            return (
              <View key={prop} style={styles.sliderRow}>
                <View style={styles.sliderHead}>
                  <Text variant="caption" tone="secondary">{hslChannel.toUpperCase()} {lbl}</Text>
                  <Text variant="caption" tone={val !== 0 ? 'accent' : 'tertiary'} numeric>{val}</Text>
                </View>
                <Slider
                  value={val}
                  min={-100}
                  max={100}
                  step={5}
                  accessibilityLabel={`${hslChannel} ${lbl}`}
                  onChange={(v) => setHslField(prop, v)}
                />
              </View>
            );
          })}
        </View>
      </View>

      <View style={styles.savePresetRow}>
        <View style={{ flex: 1 }}>
          <TextField value={presetName} onChangeText={setPresetName} placeholder="Preset name (e.g. Moody Teal)" label="" />
        </View>
        <Button label="Save Preset" size="sm" onPress={() => void handleSaveCustom()} style={{ backgroundColor: colors.accent }} />
      </View>
    </Sheet>
  );
}

/* ── 2. Transform, Crop & Look Copy/Paste (§6) ───────────────────────────── */

interface TransformSheetProps extends SheetProps {
  copiedAttrs: CopiedClipAttributes | null;
  onCopyAttrs: (a: CopiedClipAttributes) => void;
  onReplaceMedia?: (clipId: string) => void;
}

export function TransformCropSheet({
  visible,
  onClose,
  project,
  update,
  selectedClipId,
  copiedAttrs,
  onCopyAttrs,
  onReplaceMedia,
}: TransformSheetProps) {
  const toast = useToast();
  const { clip, apply } = useTargetClip(project, selectedClipId);
  if (!clip) return null;

  const crop = clip.crop ?? { x: 0, y: 0, w: 1, h: 1 };

  const setFit = (mode: ClipFitMode) => update(apply((c) => { c.fitMode = mode; }));
  const setAspectCrop = (targetW: number, targetH: number) => {
    const ratio = targetW / targetH;
    const nw = ratio < 1 ? Math.min(1, ratio) : 1;
    const nh = ratio > 1 ? Math.min(1, 1 / ratio) : 1;
    update(apply((c) => {
      c.crop = { x: (1 - nw) / 2, y: (1 - nh) / 2, w: nw, h: nh };
    }));
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Transform & Crop" subtitle="Reframe, resize, rotate, fades & copy look" scroll>
      <Text variant="label" style={styles.blockLabel}>Frame Fit</Text>
      <View style={styles.chipWrap}>
        {(['cover', 'contain', 'fill'] as ClipFitMode[]).map((m) => (
          <Chip
            key={m}
            label={m === 'cover' ? 'Fill Frame (Cover)' : m === 'contain' ? 'Fit Inside' : 'Stretch'}
            selected={(clip.fitMode ?? 'cover') === m}
            onPress={() => setFit(m)}
          />
        ))}
      </View>

      <Text variant="label" style={styles.blockLabel}>Crop Window</Text>
      <View style={styles.chipWrap}>
        <Chip label="Full" selected={!clip.crop} onPress={() => update(apply((c) => { c.crop = null; }))} />
        <Chip label="1:1" onPress={() => setAspectCrop(1, 1)} />
        <Chip label="4:5" onPress={() => setAspectCrop(4, 5)} />
        <Chip label="16:9" onPress={() => setAspectCrop(16, 9)} />
        <Chip label="9:16" onPress={() => setAspectCrop(9, 16)} />
      </View>
      <View style={styles.slidersWrap}>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Crop Width</Text>
            <Text variant="caption" numeric>{Math.round(crop.w * 100)}%</Text>
          </View>
          <Slider value={crop.w} min={0.25} max={1} step={0.05} accessibilityLabel="Crop width" onChange={(v) => update(apply((c) => { c.crop = { ...crop, w: v, x: (1 - v) / 2 }; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Crop Height</Text>
            <Text variant="caption" numeric>{Math.round(crop.h * 100)}%</Text>
          </View>
          <Slider value={crop.h} min={0.25} max={1} step={0.05} accessibilityLabel="Crop height" onChange={(v) => update(apply((c) => { c.crop = { ...crop, h: v, y: (1 - v) / 2 }; }))} />
        </View>
      </View>

      <Text variant="label" style={styles.blockLabel}>Position, Zoom & Opacity</Text>
      <View style={styles.slidersWrap}>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Zoom Scale</Text>
            <Text variant="caption" numeric>{(clip.scale ?? 1).toFixed(2)}×</Text>
          </View>
          <Slider value={clip.scale ?? 1} min={0.4} max={2.5} step={0.05} accessibilityLabel="Clip scale" onChange={(v) => update(apply((c) => { c.scale = v; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Pan X</Text>
            <Text variant="caption" numeric>{Math.round((clip.tx ?? 0) * 100)}%</Text>
          </View>
          <Slider value={clip.tx ?? 0} min={-0.5} max={0.5} step={0.02} accessibilityLabel="Clip pan X" onChange={(v) => update(apply((c) => { c.tx = v; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Pan Y</Text>
            <Text variant="caption" numeric>{Math.round((clip.ty ?? 0) * 100)}%</Text>
          </View>
          <Slider value={clip.ty ?? 0} min={-0.5} max={0.5} step={0.02} accessibilityLabel="Clip pan Y" onChange={(v) => update(apply((c) => { c.ty = v; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Opacity</Text>
            <Text variant="caption" numeric>{Math.round((clip.opacity ?? 1) * 100)}%</Text>
          </View>
          <Slider value={clip.opacity ?? 1} min={0.1} max={1} step={0.05} accessibilityLabel="Clip opacity" onChange={(v) => update(apply((c) => { c.opacity = v; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Fade In</Text>
            <Text variant="caption" numeric>{((clip.fadeInMs ?? 0) / 1000).toFixed(1)}s</Text>
          </View>
          <Slider value={clip.fadeInMs ?? 0} min={0} max={2000} step={100} accessibilityLabel="Clip fade in" onChange={(v) => update(apply((c) => { c.fadeInMs = v; }))} />
        </View>
        <View style={styles.sliderRow}>
          <View style={styles.sliderHead}>
            <Text variant="caption" tone="secondary">Fade Out</Text>
            <Text variant="caption" numeric>{((clip.fadeOutMs ?? 0) / 1000).toFixed(1)}s</Text>
          </View>
          <Slider value={clip.fadeOutMs ?? 0} min={0} max={2000} step={100} accessibilityLabel="Clip fade out" onChange={(v) => update(apply((c) => { c.fadeOutMs = v; }))} />
        </View>
      </View>

      <Text variant="label" style={styles.blockLabel}>Rotate, Flip & Copy Attributes</Text>
      <View style={styles.chipWrap}>
        <Chip label={`Rotate (${clip.rotate}°)`} icon="refresh-outline" onPress={() => update(apply((c) => { c.rotate = ((c.rotate + 90) % 360) as ClipModel['rotate']; }))} />
        <Chip label="Flip H" selected={clip.flipH} icon="swap-horizontal-outline" onPress={() => update(apply((c) => { c.flipH = !c.flipH; }))} />
        <Chip label="Flip V" selected={clip.flipV} icon="swap-vertical-outline" onPress={() => update(apply((c) => { c.flipV = !c.flipV; }))} />
        <Chip
          label="Copy Look"
          icon="copy-outline"
          onPress={() => {
            onCopyAttrs(extractClipAttributes(clip));
            toast.show({ message: 'Copied filter, grade, effects & speed', tone: 'success' });
          }}
        />
        {copiedAttrs ? (
          <Chip
            label="Paste Look"
            tone="accent"
            icon="clipboard-outline"
            onPress={() => update((d) => applyClipAttributes(d, clip.id, copiedAttrs))}
          />
        ) : null}
        <Chip
          label="Reset Transform"
          onPress={() => update(apply((c) => {
            c.crop = null;
            c.tx = 0;
            c.ty = 0;
            c.scale = 1;
            c.rotate = 0;
            c.flipH = false;
            c.flipV = false;
            c.fitMode = 'cover';
            c.opacity = 1;
          }))}
        />
      </View>

      <Text variant="label" style={styles.blockLabel}>NLE Clip Timing & Media</Text>
      <View style={styles.chipWrap}>
        {!clip.still ? (
          <>
            <Chip label="Slip -0.3s" icon="git-commit-outline" onPress={() => update((d) => slipClip(d, clip.id, -300))} />
            <Chip label="Slip +0.3s" icon="git-commit-outline" onPress={() => update((d) => slipClip(d, clip.id, 300))} />
            <Chip label="Slide -0.3s" icon="swap-horizontal-outline" onPress={() => update((d) => slideClip(d, clip.id, -300).project)} />
            <Chip label="Slide +0.3s" icon="swap-horizontal-outline" onPress={() => update((d) => slideClip(d, clip.id, 300).project)} />
            <Chip label="Reverse" selected={Boolean(clip.reverse)} icon="play-back-outline" onPress={() => update((d) => toggleClipReverse(d, clip.id))} />
          </>
        ) : null}
        {onReplaceMedia ? (
          <Chip label="Replace Media" icon="images-outline" onPress={() => onReplaceMedia(clip.id)} />
        ) : null}
      </View>
    </Sheet>
  );
}

/* ── 3. Mask & Blend Modes (§14) ─────────────────────────────────────────── */

export function MaskBlendSheet({ visible, onClose, project, update, selectedClipId }: SheetProps) {
  useSeasonal();
  const { clip, apply } = useTargetClip(project, selectedClipId);
  if (!clip) return null;

  const mask = clip.mask ?? { shape: 'none' as MaskShape, x: 0.5, y: 0.5, w: 0.65, h: 0.65, rotation: 0, feather: 10, invert: false };

  const setShape = (shape: MaskShape) => {
    update(apply((c) => {
      c.mask = shape === 'none' ? null : { ...mask, shape };
    }));
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Mask & Blend" subtitle="Crop shapes, inversion & compositing blend mode" scroll>
      <Text variant="label" style={styles.blockLabel}>Mask Shape</Text>
      <View style={styles.chipWrap}>
        {MASK_REGISTRY.map((m) => (
          <Chip
            key={m.id}
            label={m.label}
            icon={m.icon as keyof typeof Ionicons.glyphMap}
            selected={(clip.mask?.shape ?? 'none') === m.id}
            onPress={() => setShape(m.id)}
          />
        ))}
      </View>

      {clip.mask && clip.mask.shape !== 'none' ? (
        <View style={styles.slidersWrap}>
          <View style={styles.switchRow}>
            <View style={{ flex: 1 }}>
              <Text variant="label">Invert Mask</Text>
              <Text variant="caption" tone="secondary">Keep outer area instead of inside the shape</Text>
            </View>
            <Switch
              value={mask.invert}
              onValueChange={(v) => update(apply((c) => { if (c.mask) c.mask.invert = v; }))}
              trackColor={{ true: colors.accent }}
            />
          </View>
          <View style={styles.sliderRow}>
            <View style={styles.sliderHead}><Text variant="caption" tone="secondary">Mask Width</Text><Text variant="caption" numeric>{Math.round(mask.w * 100)}%</Text></View>
            <Slider value={mask.w} min={0.15} max={1} step={0.05} accessibilityLabel="Mask width" onChange={(v) => update(apply((c) => { if (c.mask) c.mask.w = v; }))} />
          </View>
          <View style={styles.sliderRow}>
            <View style={styles.sliderHead}><Text variant="caption" tone="secondary">Mask Height</Text><Text variant="caption" numeric>{Math.round(mask.h * 100)}%</Text></View>
            <Slider value={mask.h} min={0.15} max={1} step={0.05} accessibilityLabel="Mask height" onChange={(v) => update(apply((c) => { if (c.mask) c.mask.h = v; }))} />
          </View>
          <View style={styles.sliderRow}>
            <View style={styles.sliderHead}><Text variant="caption" tone="secondary">Edge Feather</Text><Text variant="caption" numeric>{Math.round(mask.feather ?? 10)}%</Text></View>
            <Slider value={mask.feather ?? 10} min={0} max={100} step={5} accessibilityLabel="Mask feather" onChange={(v) => update(apply((c) => { if (c.mask) c.mask.feather = v; }))} />
          </View>
          <View style={styles.sliderRow}>
            <View style={styles.sliderHead}><Text variant="caption" tone="secondary">Rotation</Text><Text variant="caption" numeric>{mask.rotation}°</Text></View>
            <Slider value={mask.rotation} min={-180} max={180} step={5} accessibilityLabel="Mask rotation" onChange={(v) => update(apply((c) => { if (c.mask) c.mask.rotation = v; }))} />
          </View>
        </View>
      ) : null}

      <Text variant="label" style={styles.blockLabel}>Layer Blend Mode</Text>
      <View style={styles.chipWrap}>
        {BLEND_MODES.map((b) => (
          <Chip
            key={b.id}
            label={b.label}
            selected={(clip.blendMode ?? 'normal') === b.id}
            onPress={() => update(apply((c) => { c.blendMode = b.id as BlendMode; }))}
          />
        ))}
      </View>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── 4. Speed, Velocity Curve, Reverse & Freeze Frame (§7) ───────────────── */

export function SpeedRampSheet({ visible, onClose, project, update, selectedClipId, currentMs = 0 }: SheetProps) {
  useSeasonal();
  const toast = useToast();
  const { clip, apply } = useTargetClip(project, selectedClipId);
  if (!clip) return null;

  const activePreset = SPEED_CURVE_PRESETS.find((p) => p.id === (clip.speedRamp?.presetId ?? 'none')) ?? SPEED_CURVE_PRESETS[0]!;
  const svgPoints = activePreset.points
    .map((pt) => `${(pt.t * 280).toFixed(1)},${(58 - Math.min(4, Math.max(0.25, pt.speed)) * 12).toFixed(1)}`)
    .join(' ');

  const handleFreeze = async () => {
    const thumb = await clipThumb(clip.uri, currentMs, clip.still);
    update((d) => insertFreezeFrame(d, clip.id, thumb || clip.uri, 1500).project);
    toast.show({ message: 'Inserted 1.5s freeze hold frame', tone: 'success' });
    onClose();
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Speed & Velocity" subtitle="Constant speeds, velocity curves, reverse & freeze frame" scroll>
      <Text variant="label" style={styles.blockLabel}>Constant Speed</Text>
      <View style={styles.chipWrap}>
        {SPEEDS.map((s) => (
          <Chip
            key={s}
            label={`${s}×`}
            selected={!clip.speedRamp && clip.speed === s}
            onPress={() => update(apply((c) => { c.speed = s; c.speedRamp = null; }))}
          />
        ))}
      </View>

      <Text variant="label" style={styles.blockLabel}>Velocity Curves (Speed Ramp)</Text>
      <View style={styles.chipWrap}>
        {SPEED_CURVE_PRESETS.map((p) => (
          <Chip
            key={p.id}
            label={p.label}
            selected={(clip.speedRamp?.presetId ?? 'none') === p.id}
            onPress={() =>
              update(apply((c) => {
                c.speedRamp = p.id === 'none' ? null : { presetId: p.id, points: p.points };
              }))
            }
          />
        ))}
      </View>

      <View style={styles.curveBox}>
        <Svg width="100%" height={64} viewBox="0 0 280 64">
          <Polyline points={svgPoints} fill="none" stroke={colors.accent} strokeWidth={3} />
        </Svg>
        <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
          {clip.speedRamp ? `Curve: ${activePreset.label} (frame-stepped without artificial optical-flow blur)` : `Constant ${clip.speed}× speed`}
        </Text>
      </View>

      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Reverse Clip Playback</Text>
          <Text variant="caption" tone="secondary">Plays clip frames backward from out to in</Text>
        </View>
        <Switch value={Boolean(clip.reverse)} onValueChange={(v) => update(apply((c) => { c.reverse = v; }))} trackColor={{ true: colors.accent }} />
      </View>

      <View style={styles.switchRow}>
        <View style={{ flex: 1 }}>
          <Text variant="label">Preserve Audio Pitch</Text>
          <Text variant="caption" tone="secondary">HTML5 preserves pitch automatically where supported</Text>
        </View>
        <Switch value={clip.preservePitch !== false} onValueChange={(v) => update(apply((c) => { c.preservePitch = v; }))} trackColor={{ true: colors.accent }} />
      </View>

      <Button label="Insert 1.5s Freeze Hold" variant="secondary" icon="pause-circle-outline" block onPress={() => void handleFreeze()} style={{ marginTop: space.x3 }} />
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

/* ── 5. Captions, Karaoke & SRT/VTT (§17) ────────────────────────────────── */

export function CaptionsSheet({ visible, onClose, project, update, currentMs = 0 }: SheetProps) {
  const router = useRouter();
  const toast = useToast();
  const [captionText, setCaptionText] = useState('');
  const [speaker, setSpeaker] = useState('');
  const [karaoke, setKaraoke] = useState(true);
  const [srtInput, setSrtInput] = useState('');
  const [sttLang, setSttLang] = useState('auto');
  const [sttRunning, setSttRunning] = useState(false);
  const [sttStage, setSttStage] = useState('');
  const [sttError, setSttError] = useState<{ message: string; isAuth: boolean } | null>(null);
  const sttAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!visible && sttAbortRef.current) {
      sttAbortRef.current.abort();
      sttAbortRef.current = null;
      setSttRunning(false);
    }
  }, [visible]);

  const runAutoCaptions = async () => {
    if (sttRunning) return;
    const ac = new AbortController();
    sttAbortRef.current = ac;
    setSttRunning(true);
    setSttError(null);
    setSttStage('Inspecting timeline audio…');
    try {
      const res = await generateAutoCaptions(project, {
        language: sttLang,
        karaoke,
        signal: ac.signal,
        onStage: (label) => setSttStage(label),
      });
      if (ac.signal.aborted) return;
      if (res.captions.length === 0) {
        setSttError({ message: 'No clear speech was detected in the active audio tracks.', isAuth: false });
        return;
      }
      update((d) => ({ ...d, overlays: [...d.overlays, ...res.captions] }));
      toast.show({
        message: `Generated ${res.captions.length} auto-caption${res.captions.length === 1 ? '' : 's'}`,
        tone: 'success',
      });
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || ac.signal.aborted) {
        setSttStage('Cancelled');
      } else {
        const isAuth =
          err instanceof GatewayError
            ? err.status === 401 || err.status === 403
            : /sign in|401|auth|unauthorized/i.test((err as Error)?.message ?? '');
        setSttError({
          message:
            err instanceof Error
              ? err.message
              : 'Auto-captions could not complete. Please retry or sign in.',
          isAuth,
        });
      }
    } finally {
      if (sttAbortRef.current === ac) sttAbortRef.current = null;
      setSttRunning(false);
    }
  };

  const addCaption = () => {
    if (!captionText.trim()) return;
    const tokens = captionText.trim().split(/\s+/);
    const startMs = Math.max(0, Math.round(currentMs));
    const endMs = startMs + Math.max(1600, tokens.length * 420);
    const span = endMs - startMs;
    update((d) => ({
      ...d,
      overlays: [
        ...d.overlays,
        {
          id: uid('cap'),
          kind: 'caption',
          startMs,
          endMs,
          x: 0.5,
          y: 0.85,
          scale: 1,
          rotation: 0,
          opacity: 1,
          text: captionText.trim(),
          speaker: speaker.trim() || undefined,
          words: karaoke
            ? tokens.map((w, idx) => ({
                word: w,
                startMs: Math.round(startMs + (span * idx) / tokens.length),
                endMs: Math.round(startMs + (span * (idx + 1)) / tokens.length),
              }))
            : undefined,
          style: {
            color: '#FFFFFF',
            fontSize: 28,
            weight: '700',
            stroke: '#000000',
            strokeWidth: 3,
            boxColor: 'rgba(10,10,12,0.62)',
            padding: 10,
            align: 'center',
          },
          entrance: { type: 'fade', durationMs: 180 },
          exit: { type: 'fade', durationMs: 180 },
        },
      ],
    }));
    setCaptionText('');
    toast.show({ message: 'Caption added at playhead', tone: 'success' });
  };

  const importSrtText = (raw: string) => {
    const parsed = parseSubtitlesToOverlays(raw);
    if (!parsed.length) {
      toast.show({ message: 'No valid SRT/VTT cue blocks found', tone: 'danger' });
      return;
    }
    update((d) => ({ ...d, overlays: [...d.overlays, ...parsed] }));
    setSrtInput('');
    toast.show({ message: `Imported ${parsed.length} caption cues`, tone: 'success' });
  };

  const uploadSrtFile = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.srt,.vtt,text/plain';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      importSrtText(await f.text());
    };
    input.click();
  };

  const downloadSrt = (fmt: 'srt' | 'vtt') => {
    const out = exportOverlaysToSrt(project.overlays, fmt);
    if (!out.trim()) {
      toast.show({ message: 'No captions to export yet', tone: 'default' });
      return;
    }
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob([out], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(project.name || 'hallyu-cut').replace(/[^a-z0-9-_]+/gi, '_')}.${fmt}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      toast.show({ message: `Exported .${fmt.toUpperCase()} captions`, tone: 'success' });
    }
  };

  const captions = project.overlays.filter((o) => o.kind === 'caption');

  return (
    <Sheet visible={visible} onClose={onClose} title="Captions & Subtitles" subtitle="Speech-to-Text auto captions, karaoke highlights & SRT/VTT" detent="full" scroll>
      <View style={styles.sttCard}>
        <View style={styles.sttHeader}>
          <View style={styles.sttBadge}>
            <Ionicons name="sparkles" size={14} color={colors.accent} />
            <Text variant="label" style={{ color: colors.accent }}>Auto Captions (STT)</Text>
          </View>
          <Text variant="caption" tone="secondary">
            Transcribes unmuted clips & voice tracks
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {STT_LANGUAGES.map((lang) => (
            <Chip
              key={lang.id}
              label={lang.label}
              selected={sttLang === lang.id}
              onPress={() => setSttLang(lang.id)}
            />
          ))}
        </ScrollView>

        <View style={styles.switchRowCompact}>
          <Text variant="caption" style={{ flex: 1 }}>Karaoke word-by-word highlight</Text>
          <Switch value={karaoke} onValueChange={setKaraoke} trackColor={{ true: colors.accent }} />
        </View>

        {sttRunning ? (
          <View style={styles.sttRunningRow}>
            <ActivityIndicator size="small" color={colors.accent} />
            <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>
              {sttStage || 'Transcribing audio…'}
            </Text>
            <Button
              label="Cancel"
              size="sm"
              variant="secondary"
              onPress={() => sttAbortRef.current?.abort()}
            />
          </View>
        ) : (
          <Button
            label="Generate Auto Captions"
            icon="mic-outline"
            block
            onPress={runAutoCaptions}
            disabled={project.clips.length === 0 && project.audio.length === 0}
          />
        )}

        {sttError ? (
          <View style={styles.sttErrorBox}>
            <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
            <View style={{ flex: 1, gap: 6 }}>
              <Text variant="caption" style={{ color: colors.danger }}>{sttError.message}</Text>
              <View style={{ flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' }}>
                {sttError.isAuth ? (
                  <Button
                    label="Sign in to use Auto Captions"
                    size="sm"
                    onPress={() => {
                      onClose();
                      router.push({ pathname: '/(auth)/gate', params: { reason: 'create' } });
                    }}
                  />
                ) : null}
                <Button label="Retry" size="sm" variant="secondary" onPress={runAutoCaptions} />
              </View>
            </View>
          </View>
        ) : null}
      </View>

      <Text variant="label" style={styles.blockLabel}>Manual Caption Line</Text>
      <TextField value={speaker} onChangeText={setSpeaker} placeholder="Optional speaker (e.g. Hyun-woo)" label="Speaker label" />
      <TextField value={captionText} onChangeText={setCaptionText} placeholder="Type dialogue or lyric line…" multiline multilineHeight={60} label="Caption line" />
      <Button label="Add Caption at Playhead" icon="add" block onPress={addCaption} disabled={!captionText.trim()} style={{ marginTop: space.x3 }} />

      <Text variant="label" style={styles.blockLabel}>SRT / WebVTT Import & Export</Text>
      <TextField value={srtInput} onChangeText={setSrtInput} placeholder={"1\n00:00:00,500 --> 00:00:02,800\nDid you wait long?"} multiline multilineHeight={78} label="Paste SRT / VTT" />
      <View style={styles.toolbarRow}>
        <Chip label="Parse Pasted SRT" icon="document-text-outline" onPress={() => importSrtText(srtInput)} />
        {Platform.OS === 'web' ? <Chip label="Upload .SRT/.VTT" icon="cloud-upload-outline" onPress={uploadSrtFile} /> : null}
        <Chip label="Export .SRT" icon="download-outline" onPress={() => downloadSrt('srt')} />
        <Chip label="Export .VTT" icon="download-outline" onPress={() => downloadSrt('vtt')} />
      </View>

      {captions.length ? (
        <View style={{ marginTop: space.x3, gap: space.x2 }}>
          <Text variant="label">Timed Captions ({captions.length})</Text>
          {captions.map((c) => (
            <View key={c.id} style={styles.listRow}>
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1}>{c.speaker ? `${c.speaker}: ${c.text}` : c.text}</Text>
                <Text variant="caption" tone="secondary">{(c.startMs / 1000).toFixed(1)}s – {(c.endMs / 1000).toFixed(1)}s</Text>
              </View>
              <Pressable onPress={() => update((d) => ({ ...d, overlays: d.overlays.filter((x) => x.id !== c.id) }))}>
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </Sheet>
  );
}

/* ── 6. Overlays: PiP, Split-screen Media & Shapes (§13) ─────────────────── */

export function OverlayMediaSheet({ visible, onClose, project, update, currentMs = 0 }: SheetProps) {
  useSeasonal();
  const toast = useToast();
  const [layout, setLayout] = useState<PipLayoutMode>('pip-tr');

  const pickMedia = async (kind: 'image' | 'video') => {
    try {
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: kind === 'video' ? ImagePicker.MediaTypeOptions.Videos : ImagePicker.MediaTypeOptions.Images,
        quality: 0.85,
      });
      if (res.canceled || !res.assets?.[0]) return;
      const asset = res.assets[0];
      const total = project.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0) || 4000;
      const start = Math.max(0, Math.min(currentMs, Math.max(0, total - 1200)));
      const dur = kind === 'video' && asset.duration ? Math.min(asset.duration, total - start) : 3000;
      update((d) => ({
        ...d,
        overlays: [
          ...d.overlays,
          {
            id: uid('pip'),
            kind,
            uri: asset.uri,
            layoutMode: layout,
            startMs: start,
            endMs: Math.max(start + 1200, start + dur),
            x: 0.72,
            y: 0.22,
            scale: 1,
            rotation: 0,
            opacity: 1,
            entrance: { type: 'pop', durationMs: 280 },
            exit: { type: 'fade', durationMs: 250 },
          },
        ],
      }));
      toast.show({ message: `Added ${kind === 'video' ? 'video' : 'image'} overlay`, tone: 'success' });
      onClose();
    } catch {
      toast.show({ message: 'Could not open media picker', tone: 'danger' });
    }
  };

  const addShape = (shapeId: typeof GRAPHIC_SHAPES[number]['id']) => {
    const start = Math.max(0, Math.round(currentMs));
    update((d) => ({
      ...d,
      overlays: [
        ...d.overlays,
        {
          id: uid('shp'),
          kind: 'shape',
          shape: shapeId,
          shapeColor: 'rgba(225,29,72,0.24)',
          shapeBorder: colors.accent,
          startMs: start,
          endMs: start + 2600,
          x: 0.5,
          y: 0.5,
          scale: 1,
          rotation: 0,
          opacity: 1,
          entrance: { type: 'zoom', durationMs: 280 },
          exit: { type: 'fade', durationMs: 250 },
        },
      ],
    }));
    toast.show({ message: 'Added shape graphic', tone: 'success' });
    onClose();
  };

  const LAYOUTS: { id: PipLayoutMode; label: string }[] = [
    { id: 'pip-tr', label: 'PiP Top-Right' },
    { id: 'pip-tl', label: 'PiP Top-Left' },
    { id: 'pip-br', label: 'PiP Bottom-Right' },
    { id: 'pip-bl', label: 'PiP Bottom-Left' },
    { id: 'split-h', label: 'Split Left/Right' },
    { id: 'split-v', label: 'Split Top/Bottom' },
    { id: 'free', label: 'Free Position' },
  ];

  return (
    <Sheet visible={visible} onClose={onClose} title="Overlay & PiP" subtitle="Picture-in-picture, split-screen layers & shapes" scroll>
      <Text variant="label" style={styles.blockLabel}>PiP / Split-Screen Placement</Text>
      <View style={styles.chipWrap}>
        {LAYOUTS.map((l) => (
          <Chip key={l.id} label={l.label} selected={layout === l.id} onPress={() => setLayout(l.id)} />
        ))}
      </View>

      <View style={{ flexDirection: 'row', gap: space.x3, marginTop: space.x4 }}>
        <Button label="Add Image Overlay" icon="image-outline" style={{ flex: 1 }} onPress={() => void pickMedia('image')} />
        <Button label="Add Video PiP" icon="videocam-outline" variant="secondary" style={{ flex: 1 }} onPress={() => void pickMedia('video')} />
      </View>

      <Text variant="label" style={styles.blockLabel}>Graphic Shapes & Frames</Text>
      <View style={styles.chipWrap}>
        {GRAPHIC_SHAPES.map((s) => (
          <Chip key={s.id} label={s.label} icon={s.icon as keyof typeof Ionicons.glyphMap} onPress={() => addShape(s.id)} />
        ))}
      </View>
    </Sheet>
  );
}

/* ── 7. Canvas Background (§13) ──────────────────────────────────────────── */

const BG_SOLIDS = ['#000000', '#09090B', '#18181B', '#FFFFFF', '#4C0519', '#0F172A', '#1E1B4B'];
const BG_GRADIENTS: [string, string, string][] = [
  ['Seoul Neon', '#1E1B4B', '#E11D48'],
  ['Sunset Peach', '#7C2D12', '#FB923C'],
  ['Night Ocean', '#0F172A', '#0284C7'],
  ['Soft Lilac', '#4C1D95', '#F472B6'],
];

export function BackgroundSheet({ visible, onClose, project, update }: SheetProps) {
  const cur = project.background ?? { type: 'solid', color: '#000000' };
  return (
    <Sheet visible={visible} onClose={onClose} title="Canvas Background" subtitle="Shown behind Fit-Inside clips or cropped edges" scroll>
      <View style={styles.chipWrap}>
        <Chip
          label="Blur Video Backdrop"
          icon="water-outline"
          selected={cur.type === 'blur'}
          onPress={() => update((d) => ({ ...d, background: { type: 'blur' } }))}
        />
      </View>

      <Text variant="label" style={styles.blockLabel}>Solid Colors</Text>
      <View style={styles.colorSwatches}>
        {BG_SOLIDS.map((c) => (
          <Pressable
            key={c}
            onPress={() => update((d) => ({ ...d, background: { type: 'solid', color: c } }))}
            style={[styles.colorDot, { backgroundColor: c }, cur.type === 'solid' && cur.color === c && styles.colorDotActive]}
            accessibilityLabel={`Background ${c}`}
          />
        ))}
      </View>

      <Text variant="label" style={styles.blockLabel}>Studio Gradients</Text>
      <View style={styles.chipWrap}>
        {BG_GRADIENTS.map(([label, c1, c2]) => (
          <Chip
            key={label}
            label={label}
            selected={cur.type === 'gradient' && cur.color === c1}
            onPress={() => update((d) => ({ ...d, background: { type: 'gradient', color: c1, color2: c2 } }))}
          />
        ))}
      </View>
      <Button label="Done" block size="lg" onPress={onClose} style={styles.doneBtn} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: space.x3, gap: space.x2 },
  blockLabel: { marginTop: space.x4, marginBottom: space.x2 },
  toolbarRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, marginTop: space.x2 },
  chipRow: { gap: space.x2, paddingVertical: space.x1 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  slidersWrap: { marginTop: space.x3, gap: space.x3 },
  sliderRow: { gap: 4 },
  sliderHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  savePresetRow: { flexDirection: 'row', alignItems: 'flex-end', gap: space.x2, marginTop: space.x4 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    marginTop: space.x3,
  },
  curveBox: {
    marginTop: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    padding: space.x3,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: space.x1,
  },
  noticeBox: {
    flexDirection: 'row',
    gap: space.x2,
    backgroundColor: colors.surface2,
    padding: space.x3,
    borderRadius: radius.sm,
    marginBottom: space.x3,
  },
  sttCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x3,
    gap: space.x2,
    marginBottom: space.x2,
  },
  sttHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  sttBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  switchRowCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingVertical: 2,
  },
  sttRunningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface1,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.sm,
  },
  sttErrorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.x2,
    backgroundColor: 'rgba(239, 68, 68, 0.1)',
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderWidth: 1,
    padding: space.x3,
    borderRadius: radius.sm,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface2,
    padding: space.x3,
    borderRadius: radius.sm,
  },
  colorSwatches: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x3 },
  colorDot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.borderSubtle,
  },
  colorDotActive: { borderColor: colors.accent, borderWidth: 3 },
  doneBtn: { marginTop: space.x5 },
});
