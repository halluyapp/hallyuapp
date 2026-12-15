/**
 * Hallyu Cut — Central Feature Registry & Compatibility System (Master Prompt §27).
 *
 * Every transition, filter, visual effect, mask, animation, text style, and editing
 * operation is declared once here with its parameters, mobile cost, preview support,
 * and web/native export support. Every UI picker, Nari validator, and renderer queries
 * this registry so lists and capabilities can never drift out of sync.
 */

export type FeatureDomain =
  | 'transition'
  | 'filter'
  | 'effect'
  | 'entrance'
  | 'exit'
  | 'mask'
  | 'text_preset'
  | 'speed_curve'
  | 'audio_tool';

export type MobileCost = 'low' | 'medium' | 'high';

export type ExportSupportLevel = 'full' | 'approx' | 'preview-only' | 'unsupported';

export interface ParamSpec {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  unit?: string;
}

export interface FeatureSupport {
  previewWeb: boolean;
  previewNative: boolean;
  exportWeb: ExportSupportLevel;
  exportNative: ExportSupportLevel;
  note?: string;
}

export interface RegistryEntry {
  id: string;
  label: string;
  domain: FeatureDomain;
  category: string;
  icon: string;
  cost: MobileCost;
  params: ParamSpec[];
  support: FeatureSupport;
  available: boolean;
}

const fullWebNative = (note?: string): FeatureSupport => ({
  previewWeb: true,
  previewNative: true,
  exportWeb: 'full',
  exportNative: 'full',
  note,
});

const webFullNativeApprox = (note = 'Full fidelity on Web export; native APK approximates via FFmpeg filter.'): FeatureSupport => ({
  previewWeb: true,
  previewNative: true,
  exportWeb: 'full',
  exportNative: 'approx',
  note,
});

const webFullNativePreviewOnly = (note = 'Full render on Web; native FFmpeg falls back to crossfade/overlay.'): FeatureSupport => ({
  previewWeb: true,
  previewNative: true,
  exportWeb: 'full',
  exportNative: 'preview-only',
  note,
});

const INTENSITY_PARAM: ParamSpec = { key: 'intensity', label: 'Intensity', min: 0.1, max: 1.5, step: 0.05, defaultValue: 0.85 };
const SPEED_PARAM: ParamSpec = { key: 'speed', label: 'Motion speed', min: 0.25, max: 2.5, step: 0.05, defaultValue: 1 };

/* ── 1. Transitions (§8) ─────────────────────────────────────────────────── */

export interface TransitionRegistryEntry extends RegistryEntry {
  domain: 'transition';
  defaultMs: number;
  direction?: 'left' | 'right' | 'up' | 'down' | 'in' | 'out';
  xfade?: string | null;
}

const tr = (
  id: string,
  label: string,
  category: string,
  icon: string,
  defaultMs: number,
  xfade: string | null,
  extra?: Partial<TransitionRegistryEntry>,
): TransitionRegistryEntry => ({
  id,
  label,
  domain: 'transition',
  category,
  icon,
  defaultMs,
  xfade,
  cost: xfade ? 'low' : 'medium',
  params: id === 'cut' ? [] : [{ key: 'intensity', label: 'Strength', min: 0.2, max: 1.5, step: 0.1, defaultValue: 1 }],
  support: xfade ? fullWebNative() : webFullNativePreviewOnly('Renders live on Web; native export falls back to crossfade unless shader filter is used.'),
  available: true,
  ...extra,
});

export const TRANSITION_REGISTRY: TransitionRegistryEntry[] = [
  // Core
  tr('cut', 'Cut', 'Core', 'flash-outline', 0, null, { support: fullWebNative(), cost: 'low' }),
  tr('crossfade', 'Crossfade', 'Core', 'swap-horizontal-outline', 500, 'fade'),
  tr('dissolve', 'Dissolve', 'Core', 'water-outline', 550, 'dissolve'),
  tr('fade-black', 'Fade to black', 'Core', 'moon-outline', 500, 'fadeblack'),
  tr('fade-from-black', 'Fade from black', 'Core', 'contrast-outline', 500, 'fadeblack'),
  tr('fade-white', 'Fade to white', 'Core', 'sunny-outline', 400, 'fadewhite'),
  tr('fade-from-white', 'Fade from white', 'Core', 'sunny', 400, 'fadewhite'),

  // Directional & movement
  tr('slide-left', 'Slide left', 'Directional', 'arrow-back-outline', 450, 'slideleft', { direction: 'left' }),
  tr('slide-right', 'Slide right', 'Directional', 'arrow-forward-outline', 450, 'slideright', { direction: 'right' }),
  tr('slide-up', 'Slide up', 'Directional', 'arrow-up-outline', 450, 'slideup', { direction: 'up' }),
  tr('slide-down', 'Slide down', 'Directional', 'arrow-down-outline', 450, 'slidedown', { direction: 'down' }),
  tr('push-left', 'Push left', 'Directional', 'chevron-back-outline', 450, 'smoothleft', { direction: 'left' }),
  tr('push-right', 'Push right', 'Directional', 'chevron-forward-outline', 450, 'smoothright', { direction: 'right' }),
  tr('push-up', 'Push up', 'Directional', 'chevron-up-outline', 450, 'smoothup', { direction: 'up' }),
  tr('push-down', 'Push down', 'Directional', 'chevron-down-outline', 450, 'smoothdown', { direction: 'down' }),
  tr('wipe', 'Wipe left', 'Directional', 'play-skip-forward-outline', 500, 'wipeleft', { direction: 'left' }),
  tr('wipe-right', 'Wipe right', 'Directional', 'play-skip-back-outline', 500, 'wiperight', { direction: 'right' }),
  tr('wipe-up', 'Wipe up', 'Directional', 'caret-up-outline', 500, 'wipeup', { direction: 'up' }),
  tr('wipe-down', 'Wipe down', 'Directional', 'caret-down-outline', 500, 'wipedown', { direction: 'down' }),
  tr('split-wipe', 'Split wipe', 'Directional', 'git-compare-outline', 500, 'horzopen'),
  tr('blinds', 'Blinds', 'Directional', 'reorder-three-outline', 500, null),

  // Zoom & camera
  tr('zoom-in', 'Zoom in', 'Camera', 'expand-outline', 500, 'circleopen', { direction: 'in' }),
  tr('zoom-out', 'Zoom out', 'Camera', 'contract-outline', 500, 'circleclose', { direction: 'out' }),
  tr('camera-push', 'Camera push', 'Camera', 'videocam-outline', 450, 'zoomin', { direction: 'in' }),
  tr('pull-back', 'Pull back', 'Camera', 'scan-outline', 450, 'circleclose', { direction: 'out' }),
  tr('whip-pan', 'Whip pan', 'Camera', 'trail-sign-outline', 350, 'smoothleft'),
  tr('motion-blur-sweep', 'Motion sweep', 'Camera', 'speedometer-outline', 400, null),
  tr('spin', 'Spin', 'Camera', 'refresh-outline', 550, null),
  tr('rotation', 'Rotation twist', 'Camera', 'sync-outline', 550, null),
  tr('shake', 'Shake transition', 'Camera', 'pulse-outline', 320, null),

  // Stylised
  tr('glitch', 'Glitch', 'Stylised', 'tv-outline', 400, null),
  tr('rgb-split-cut', 'RGB split', 'Stylised', 'color-filter-outline', 420, null),
  tr('vhs', 'VHS distortion', 'Stylised', 'recording-outline', 450, null),
  tr('film-burn', 'Film burn', 'Stylised', 'flame-outline', 500, null),
  tr('light-leak-cut', 'Light leak', 'Stylised', 'flashlight-outline', 500, null),
  tr('flash-cut', 'Flash', 'Stylised', 'flash', 280, 'fadewhite'),
  tr('heart-iris', 'Heart iris', 'Stylised', 'heart-outline', 600, null),
  tr('star-iris', 'Star iris', 'Stylised', 'star-outline', 600, null),
  tr('circle-iris', 'Circle iris', 'Stylised', 'ellipse-outline', 550, 'circleopen'),
  tr('pixel-dissolve', 'Pixel dissolve', 'Stylised', 'grid-outline', 500, 'pixelize'),
  tr('mosaic-reveal', 'Mosaic reveal', 'Stylised', 'apps-outline', 500, 'pixelize'),
  tr('blur-dissolve', 'Blur dissolve', 'Stylised', 'aperture-outline', 500, 'hblur'),
  tr('lens-flare-cut', 'Lens flare', 'Stylised', 'sunny-outline', 500, null),
  tr('shutter', 'Shutter', 'Stylised', 'camera-outline', 360, 'rectcrop'),
  tr('strobe-cut', 'Strobe', 'Stylised', 'bulb-outline', 320, null),
  tr('paper-reveal', 'Paper reveal', 'Stylised', 'document-outline', 550, 'diagtl'),
];

/* ── 2. Video Effects (§9) ───────────────────────────────────────────────── */

export interface EffectRegistryEntry extends RegistryEntry {
  domain: 'effect';
  kind: 'overlay' | 'transform';
}

const fx = (
  id: string,
  label: string,
  category: string,
  icon: string,
  kind: 'overlay' | 'transform' = 'overlay',
  cost: MobileCost = 'low',
  support: FeatureSupport = webFullNativeApprox(),
): EffectRegistryEntry => ({
  id,
  label,
  domain: 'effect',
  category,
  icon,
  kind,
  cost,
  params: [INTENSITY_PARAM, SPEED_PARAM],
  support,
  available: true,
});

export const EFFECT_REGISTRY: EffectRegistryEntry[] = [
  // 9.1 Glitch & digital
  fx('digital-glitch', 'Digital glitch', 'Glitch & Digital', 'pulse-outline', 'overlay', 'medium'),
  fx('rgb-split', 'RGB split', 'Glitch & Digital', 'color-filter-outline', 'overlay', 'medium', fullWebNative()),
  fx('chromatic', 'Chromatic aberration', 'Glitch & Digital', 'aperture-outline', 'overlay', 'medium', fullWebNative()),
  fx('pixel-sort', 'Pixel sorting', 'Glitch & Digital', 'bar-chart-outline', 'overlay', 'high', webFullNativePreviewOnly()),
  fx('datamosh', 'Datamosh drift', 'Glitch & Digital', 'shuffle-outline', 'overlay', 'high', webFullNativePreviewOnly()),
  fx('scanlines', 'Scanlines', 'Glitch & Digital', 'reorder-two-outline', 'overlay', 'low'),
  fx('vhs-tracking', 'VHS tracking', 'Glitch & Digital', 'tv-outline', 'overlay', 'medium'),
  fx('vhs-noise', 'VHS noise', 'Glitch & Digital', 'radio-outline', 'overlay', 'low'),
  fx('digital-noise', 'Digital noise', 'Glitch & Digital', 'cellular-outline', 'overlay', 'low'),
  fx('signal-loss', 'Signal interruption', 'Glitch & Digital', 'warning-outline', 'overlay', 'medium'),
  fx('pixelate', 'Pixelate', 'Glitch & Digital', 'grid-outline', 'overlay', 'medium', fullWebNative()),
  fx('mosaic', 'Mosaic', 'Glitch & Digital', 'apps-outline', 'overlay', 'medium', fullWebNative()),
  fx('posterize', 'Posterise', 'Glitch & Digital', 'color-palette-outline', 'overlay', 'low'),
  fx('digital-shake', 'Digital shake', 'Glitch & Digital', 'phone-portrait-outline', 'transform', 'low'),
  fx('frame-stutter', 'Frame stutter', 'Glitch & Digital', 'pause-circle-outline', 'transform', 'low'),
  fx('ghosting', 'Ghosting', 'Glitch & Digital', 'copy-outline', 'overlay', 'medium'),
  fx('echo', 'Echo frames', 'Glitch & Digital', 'layers-outline', 'overlay', 'medium'),
  fx('screen-tearing', 'Screen tearing', 'Glitch & Digital', 'cut-outline', 'overlay', 'medium'),
  fx('compression', 'Compression artefact', 'Glitch & Digital', 'cube-outline', 'overlay', 'medium'),

  // 9.2 Cinematic & lens
  fx('grain', 'Film grain', 'Cinematic & Lens', 'contrast-outline', 'overlay', 'low', fullWebNative()),
  fx('film-dust', 'Film dust', 'Cinematic & Lens', 'sparkles-outline', 'overlay', 'low'),
  fx('scratches', 'Film scratches', 'Cinematic & Lens', 'remove-outline', 'overlay', 'low'),
  fx('light-leak', 'Light leak', 'Cinematic & Lens', 'flashlight-outline', 'overlay', 'low'),
  fx('flare', 'Lens flare', 'Cinematic & Lens', 'sunny-outline', 'overlay', 'low'),
  fx('bloom-fx', 'Bloom', 'Cinematic & Lens', 'radio-button-on-outline', 'overlay', 'medium'),
  fx('halation', 'Halation', 'Cinematic & Lens', 'flame-outline', 'overlay', 'medium'),
  fx('vignette-fx', 'Vignette', 'Cinematic & Lens', 'ellipse-outline', 'overlay', 'low', fullWebNative()),
  fx('blur-focus', 'Focus blur', 'Cinematic & Lens', 'eye-outline', 'overlay', 'medium'),
  fx('gaussian-blur', 'Gaussian blur', 'Cinematic & Lens', 'water-outline', 'overlay', 'high'),
  fx('motion-blur', 'Motion blur', 'Cinematic & Lens', 'trail-sign-outline', 'overlay', 'high'),
  fx('tilt-shift', 'Tilt shift', 'Cinematic & Lens', 'swap-vertical-outline', 'overlay', 'medium'),
  fx('depth-blur', 'Depth blur', 'Cinematic & Lens', 'disc-outline', 'overlay', 'high'),
  fx('anamorphic-flare', 'Anamorphic flare', 'Cinematic & Lens', 'infinite-outline', 'overlay', 'medium'),
  fx('gate-weave', 'Film gate weave', 'Cinematic & Lens', 'film-outline', 'transform', 'low'),
  fx('burn-flash', 'Film burn', 'Cinematic & Lens', 'bonfire-outline', 'overlay', 'low'),

  // 9.3 Atmosphere & particles
  fx('rain', 'Rain', 'Atmosphere', 'rainy-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('snow', 'Snow', 'Atmosphere', 'snow-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('petals', 'Falling petals', 'Atmosphere', 'flower-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('hearts', 'Floating hearts', 'Atmosphere', 'heart-circle-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('sparkle', 'Sparkles', 'Atmosphere', 'sparkles-outline', 'overlay', 'low', webFullNativePreviewOnly()),
  fx('dust-particles', 'Dust particles', 'Atmosphere', 'snow-outline', 'overlay', 'low', webFullNativePreviewOnly()),
  fx('bokeh', 'Bokeh', 'Atmosphere', 'bulb-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('smoke', 'Smoke', 'Atmosphere', 'cloud-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('fog', 'Fog', 'Atmosphere', 'cloudy-outline', 'overlay', 'low', webFullNativePreviewOnly()),
  fx('embers', 'Embers', 'Atmosphere', 'flame-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('fire-sparks', 'Fire sparks', 'Atmosphere', 'bonfire-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('light-rays', 'Light rays', 'Atmosphere', 'sunny-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('star-field', 'Star field', 'Atmosphere', 'star-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('confetti', 'Confetti', 'Atmosphere', 'ribbon-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('floating-particles', 'Floating particles', 'Atmosphere', 'planet-outline', 'overlay', 'low', webFullNativePreviewOnly()),

  // 9.4 Action & impact
  fx('impact-shake', 'Impact shake', 'Action & Impact', 'flash-outline', 'transform', 'low'),
  fx('camera-shake', 'Camera shake', 'Action & Impact', 'videocam-outline', 'transform', 'low'),
  fx('speed-lines', 'Speed lines', 'Action & Impact', 'speedometer-outline', 'overlay', 'medium'),
  fx('flash-impact', 'Flash impact', 'Action & Impact', 'flash', 'overlay', 'low'),
  fx('shockwave', 'Shockwave', 'Action & Impact', 'radio-outline', 'overlay', 'medium'),
  fx('radial-blur', 'Radial blur', 'Action & Impact', 'aperture-outline', 'overlay', 'high'),
  fx('zoom-burst', 'Zoom burst', 'Action & Impact', 'expand-outline', 'transform', 'medium'),
  fx('motion-streaks', 'Motion streaks', 'Action & Impact', 'trending-up-outline', 'overlay', 'medium'),
  fx('strobe', 'Strobe', 'Action & Impact', 'bulb-outline', 'overlay', 'low'),
  fx('jitter', 'Jitter', 'Action & Impact', 'pulse-outline', 'transform', 'low'),
  fx('frame-punch', 'Frame punch', 'Action & Impact', 'contract-outline', 'transform', 'low'),
  fx('screen-pulse', 'Screen pulse', 'Action & Impact', 'heart-outline', 'transform', 'low'),

  // 9.5 Artistic & stylised
  fx('mirror', 'Mirror', 'Artistic', 'flip-outline', 'transform', 'low', fullWebNative()),
  fx('kaleidoscope', 'Kaleidoscope', 'Artistic', 'prism-outline', 'overlay', 'high', webFullNativePreviewOnly()),
  fx('duotone', 'Duotone', 'Artistic', 'brush-outline', 'overlay', 'low', fullWebNative()),
  fx('sketch', 'Sketch', 'Artistic', 'pencil-outline', 'overlay', 'medium'),
  fx('comic', 'Comic-book look', 'Artistic', 'chatbox-ellipses-outline', 'overlay', 'medium'),
  fx('halftone', 'Halftone', 'Artistic', 'ellipsis-horizontal-circle-outline', 'overlay', 'medium'),
  fx('thermal', 'Thermal palette', 'Artistic', 'thermometer-outline', 'overlay', 'low'),
  fx('infrared', 'Infrared look', 'Artistic', 'eye-outline', 'overlay', 'low'),
  fx('neon-edge', 'Neon edge', 'Artistic', 'color-wand-outline', 'overlay', 'medium'),
  fx('silhouette', 'Silhouette', 'Artistic', 'person-outline', 'overlay', 'low'),
  fx('double-exposure', 'Double exposure', 'Artistic', 'layers-outline', 'overlay', 'medium'),
  fx('split-screen-fx', 'Split screen', 'Artistic', 'albums-outline', 'overlay', 'low'),
  fx('reflection', 'Reflection', 'Artistic', 'tablet-landscape-outline', 'overlay', 'medium'),
  fx('dream-blur', 'Dream blur', 'Artistic', 'cloud-outline', 'overlay', 'medium'),

  // 9.6 Romantic & emotional
  fx('soft-glow', 'Soft glow', 'Romantic', 'sparkles-outline', 'overlay', 'low'),
  fx('heart-bokeh', 'Heart bokeh', 'Romantic', 'heart-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('dream-haze', 'Dream haze', 'Romantic', 'sunny-outline', 'overlay', 'low'),
  fx('petal-drift', 'Petal drift', 'Romantic', 'flower-outline', 'overlay', 'medium', webFullNativePreviewOnly()),
  fx('light-sparkle', 'Light sparkle', 'Romantic', 'star-outline', 'overlay', 'low', webFullNativePreviewOnly()),
  fx('warm-bloom', 'Warm bloom', 'Romantic', 'flame-outline', 'overlay', 'low'),
  fx('soft-focus', 'Soft focus', 'Romantic', 'ellipse-outline', 'overlay', 'medium'),
  fx('gentle-grain', 'Gentle film grain', 'Romantic', 'film-outline', 'overlay', 'low', fullWebNative()),
  fx('romantic-flare', 'Romantic flare', 'Romantic', 'heart-half-outline', 'overlay', 'low'),

  // 9.7 Horror, thriller & suspense
  fx('cold-distortion', 'Cold distortion', 'Thriller', 'snow-outline', 'overlay', 'medium'),
  fx('flicker', 'Flicker', 'Thriller', 'flash-outline', 'overlay', 'low'),
  fx('shadow-pulse', 'Shadow pulse', 'Thriller', 'moon-outline', 'overlay', 'low'),
  fx('vhs-horror', 'VHS horror', 'Thriller', 'videocam-off-outline', 'overlay', 'medium'),
  fx('signal-loss-horror', 'Signal loss', 'Thriller', 'alert-circle-outline', 'overlay', 'medium'),
  fx('dark-vignette', 'Dark vignette', 'Thriller', 'contrast-outline', 'overlay', 'low', fullWebNative()),
  fx('glitch-stutter', 'Glitch stutter', 'Thriller', 'bug-outline', 'overlay', 'medium'),
  fx('desaturated-thriller', 'Desaturated thriller', 'Thriller', 'skull-outline', 'overlay', 'low'),
  fx('flash-frame', 'Flash frame', 'Thriller', 'thunderstorm-outline', 'overlay', 'low'),
  fx('distorted-echo', 'Distorted echo', 'Thriller', 'eye-off-outline', 'overlay', 'medium'),
];

/* ── 3. Masks (§14) ──────────────────────────────────────────────────────── */

export type MaskShape = 'none' | 'rect' | 'circle' | 'heart' | 'star' | 'mirror' | 'linear' | 'radial' | 'split';

export interface MaskDef {
  id: MaskShape;
  label: string;
  icon: string;
  support: FeatureSupport;
}

export const MASK_REGISTRY: MaskDef[] = [
  { id: 'none', label: 'No mask', icon: 'close-circle-outline', support: fullWebNative() },
  { id: 'linear', label: 'Linear', icon: 'remove-outline', support: webFullNativeApprox('Feathered linear wipe mask.') },
  { id: 'circle', label: 'Circle', icon: 'ellipse-outline', support: webFullNativeApprox('Feathered circle mask.') },
  { id: 'rect', label: 'Rectangle', icon: 'square-outline', support: webFullNativeApprox('Feathered rectangle mask.') },
  { id: 'heart', label: 'Heart', icon: 'heart-outline', support: webFullNativeApprox('Feathered heart mask.') },
  { id: 'star', label: 'Star', icon: 'star-outline', support: webFullNativeApprox('Feathered star mask.') },
  { id: 'mirror', label: 'Mirror', icon: 'swap-horizontal-outline', support: webFullNativeApprox('Feathered dual-mirror split mask.') },
  { id: 'radial', label: 'Radial', icon: 'radio-button-on-outline', support: webFullNativeApprox('Feathered radial iris mask.') },
  { id: 'split', label: 'Split', icon: 'albums-outline', support: webFullNativeApprox('Half-frame split mask.') },
];

export type BlendMode = 'normal' | 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken';

export const BLEND_MODES: { id: BlendMode; label: string }[] = [
  { id: 'normal', label: 'Normal' },
  { id: 'screen', label: 'Screen' },
  { id: 'multiply', label: 'Multiply' },
  { id: 'overlay', label: 'Overlay' },
  { id: 'lighten', label: 'Lighten' },
  { id: 'darken', label: 'Darken' },
];

/* ── 4. Speed Ramps (§7) ─────────────────────────────────────────────────── */

export interface SpeedPoint {
  /** Normalized progress across clip source span (0..1). */
  t: number;
  /** Speed multiplier (0.25..4). */
  speed: number;
}

export interface SpeedCurvePreset {
  id: string;
  label: string;
  points: SpeedPoint[];
  support: FeatureSupport;
}

export const SPEED_CURVE_PRESETS: SpeedCurvePreset[] = [
  { id: 'none', label: 'Constant', points: [{ t: 0, speed: 1 }, { t: 1, speed: 1 }], support: fullWebNative() },
  { id: 'montage', label: 'Montage', points: [{ t: 0, speed: 0.6 }, { t: 0.25, speed: 2.2 }, { t: 0.55, speed: 0.65 }, { t: 0.8, speed: 2.4 }, { t: 1, speed: 0.8 }], support: webFullNativeApprox() },
  { id: 'hero', label: 'Hero', points: [{ t: 0, speed: 1.8 }, { t: 0.35, speed: 0.4 }, { t: 0.68, speed: 0.45 }, { t: 1, speed: 2.2 }], support: webFullNativeApprox() },
  { id: 'bullet', label: 'Bullet', points: [{ t: 0, speed: 3 }, { t: 0.3, speed: 0.3 }, { t: 0.72, speed: 0.3 }, { t: 1, speed: 2.8 }], support: webFullNativeApprox() },
  { id: 'jump-cut', label: 'Jump Cut', points: [{ t: 0, speed: 1 }, { t: 0.45, speed: 3.5 }, { t: 0.55, speed: 1 }, { t: 0.85, speed: 3.5 }, { t: 1, speed: 1 }], support: webFullNativeApprox() },
  { id: 'flash', label: 'Flash', points: [{ t: 0, speed: 0.5 }, { t: 0.2, speed: 3.2 }, { t: 0.42, speed: 0.5 }, { t: 1, speed: 1.1 }], support: webFullNativeApprox() },
  { id: 'smooth-ramp', label: 'Smooth ramp', points: [{ t: 0, speed: 0.5 }, { t: 0.5, speed: 1.75 }, { t: 1, speed: 0.5 }], support: webFullNativeApprox() },
  { id: 'fast-in-slow-out', label: 'Fast-in / Slow-out', points: [{ t: 0, speed: 2.5 }, { t: 0.45, speed: 1 }, { t: 1, speed: 0.5 }], support: webFullNativeApprox() },
  { id: 'slow-in-fast-out', label: 'Slow-in / Fast-out', points: [{ t: 0, speed: 0.5 }, { t: 0.55, speed: 1 }, { t: 1, speed: 2.5 }], support: webFullNativeApprox() },
  { id: 'pulse', label: 'Pulse', points: [{ t: 0, speed: 1 }, { t: 0.25, speed: 2 }, { t: 0.5, speed: 0.5 }, { t: 0.75, speed: 2 }, { t: 1, speed: 1 }], support: webFullNativeApprox() },
  { id: 'montage', label: 'Montage', points: [{ t: 0, speed: 1 }, { t: 0.2, speed: 0.5 }, { t: 0.4, speed: 3.5 }, { t: 0.6, speed: 3.5 }, { t: 0.8, speed: 0.5 }, { t: 1, speed: 1 }], support: webFullNativeApprox() },
  { id: 'hero', label: 'Hero', points: [{ t: 0, speed: 2.5 }, { t: 0.38, speed: 3 }, { t: 0.48, speed: 0.3 }, { t: 0.62, speed: 0.3 }, { t: 0.72, speed: 3 }, { t: 1, speed: 2.5 }], support: webFullNativeApprox() },
  { id: 'bullet', label: 'Bullet', points: [{ t: 0, speed: 3 }, { t: 0.35, speed: 3 }, { t: 0.45, speed: 0.15 }, { t: 0.65, speed: 0.15 }, { t: 0.75, speed: 3 }, { t: 1, speed: 3 }], support: webFullNativeApprox() },
  { id: 'jump-cut', label: 'Jump cut', points: [{ t: 0, speed: 1 }, { t: 0.42, speed: 1 }, { t: 0.5, speed: 8 }, { t: 0.58, speed: 1 }, { t: 1, speed: 1 }], support: webFullNativeApprox() },
  { id: 'flash-in', label: 'Flash in', points: [{ t: 0, speed: 8 }, { t: 0.3, speed: 3 }, { t: 0.55, speed: 1 }, { t: 1, speed: 1 }], support: webFullNativeApprox() },
  { id: 'flash-out', label: 'Flash out', points: [{ t: 0, speed: 1 }, { t: 0.45, speed: 1 }, { t: 0.7, speed: 3 }, { t: 1, speed: 8 }], support: webFullNativeApprox() },
  { id: 'velocity', label: 'Velocity', points: [{ t: 0, speed: 0.4 }, { t: 0.3, speed: 0.4 }, { t: 0.42, speed: 5 }, { t: 0.58, speed: 5 }, { t: 0.7, speed: 0.4 }, { t: 1, speed: 0.4 }], support: webFullNativeApprox() },
  { id: 'beat-hit', label: 'Beat-hit', points: [{ t: 0, speed: 0.75 }, { t: 0.3, speed: 3 }, { t: 0.5, speed: 0.5 }, { t: 1, speed: 1.25 }], support: webFullNativeApprox() },
];

/* ── Lookup Helpers ──────────────────────────────────────────────────────── */

export function transitionEntry(id: string): TransitionRegistryEntry {
  return TRANSITION_REGISTRY.find((t) => t.id === id) ?? TRANSITION_REGISTRY[0]!;
}

export function effectEntry(id: string): EffectRegistryEntry | null {
  return EFFECT_REGISTRY.find((e) => e.id === id) ?? null;
}

export function listTransitionCategories(): string[] {
  return Array.from(new Set(TRANSITION_REGISTRY.map((t) => t.category)));
}

export function listEffectCategories(): string[] {
  return Array.from(new Set(EFFECT_REGISTRY.map((e) => e.category)));
}

/** Summarise renderer parity across a whole project (used by Export & Compatibility screens). */
export function auditProjectCompatibility(input: {
  effects: string[];
  transitions: string[];
  hasMask?: boolean;
  hasChroma?: boolean;
  hasSpeedRamp?: boolean;
  hasStill?: boolean;
}): { webWarnings: string[]; nativeWarnings: string[]; previewOnlyIds: string[] } {
  const webWarnings: string[] = [];
  const nativeWarnings: string[] = [];
  const previewOnlyIds: string[] = [];

  for (const tid of input.transitions) {
    if (!tid || tid === 'cut') continue;
    const e = TRANSITION_REGISTRY.find((t) => t.id === tid);
    if (!e) {
      webWarnings.push(`Unknown transition "${tid}" skipped`);
      continue;
    }
    if (e.support.exportNative === 'preview-only' || e.support.exportNative === 'unsupported') {
      nativeWarnings.push(`Transition "${e.label}" renders on Web; native APK uses crossfade.`);
      previewOnlyIds.push(`transition:${e.id}`);
    }
  }

  for (const fid of input.effects) {
    const e = effectEntry(fid);
    if (!e) {
      webWarnings.push(`Unknown effect "${fid}" skipped`);
      continue;
    }
    if (e.support.exportNative === 'preview-only' || e.support.exportNative === 'unsupported') {
      nativeWarnings.push(`Effect "${e.label}" renders on Web; native APK omits it.`);
      previewOnlyIds.push(`effect:${e.id}`);
    }
  }

  if (input.hasMask) nativeWarnings.push('Shapes/radial masks export with full fidelity on Web.');
  if (input.hasChroma) webWarnings.push('Chroma key uses canvas colour keying — check the edges in preview.');
  if (input.hasSpeedRamp) nativeWarnings.push('Custom velocity curves export accurately on Web; native uses average clip speed.');
  if (input.hasStill) nativeWarnings.push('Ken Burns motion on still images exports cleanly on Web.');

  // Phones now render through the same engine as web (render-host WebView), so the
  // old native-only downgrades no longer apply.
  void nativeWarnings;
  const shared = Array.from(new Set(webWarnings));
  return {
    webWarnings: shared,
    nativeWarnings: shared,
    previewOnlyIds: [],
  };
}

export function auditProjectFeatures(project: {
  clips: {
    effects: string[];
    transitionOut?: { id: string } | null;
    mask?: unknown;
    chromaKey?: { on?: boolean } | null;
    speedRamp?: unknown;
    still?: boolean;
  }[];
  timelineEffects?: { effectId: string }[];
}) {
  return auditProjectCompatibility({
    effects: [
      ...project.clips.flatMap((c) => c.effects),
      ...(project.timelineEffects ?? []).map((fx) => fx.effectId),
    ],
    transitions: project.clips.map((c) => c.transitionOut?.id ?? '').filter(Boolean),
    hasMask: project.clips.some((c) => Boolean(c.mask)),
    hasChroma: project.clips.some((c) => Boolean(c.chromaKey?.on)),
    hasSpeedRamp: project.clips.some((c) => Boolean(c.speedRamp)),
    hasStill: project.clips.some((c) => Boolean(c.still)),
  });
}
