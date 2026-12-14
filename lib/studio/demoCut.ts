/**
 * Starter demo clips & editable template builder for Hallyu Cut.
 *
 * Generates real, self-contained PNG/JPEG visual scenes (via canvas on Web or SVG
 * data URLs on native) so creators can test, audition effects/transitions, apply
 * any of the 20 templates, and even export a working MP4/WebM cut immediately on
 * desktop/mobile without hunting for local video files first.
 */

import { type CutTemplate } from './catalogs';
import { emptyProject, NEUTRAL_GRADE, uid, type ClipModel, type StudioProject } from './project';

interface SceneSpec {
  title: string;
  subtitle: string;
  c1: string;
  c2: string;
  accent: string;
}

const DEMO_SCENES: SceneSpec[] = [
  { title: 'SEOUL RAIN', subtitle: 'Ep. 12 · Rooftop Scene', c1: '#181024', c2: '#3B1D3D', accent: '#E11D48' },
  { title: 'NEON CROSSING', subtitle: 'Hongdae · Late Night', c1: '#0A192F', c2: '#1E3A5F', accent: '#38BDF8' },
  { title: 'GOLDEN ENCORE', subtitle: 'Final Stage · 01:42', c1: '#261409', c2: '#5C3116', accent: '#FBBF24' },
];

function renderSceneDataUri(scene: SceneSpec, w = 540, h = 960): string {
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, scene.c1);
      grad.addColorStop(1, scene.c2);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // Cinematic glow orbs
      ctx.save();
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = scene.accent;
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.28, w * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(w * 0.22, h * 0.72, w * 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Letterbox / frame guides
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(28, 36, w - 56, h - 72);

      // Focal centerpiece
      ctx.fillStyle = '#FFFFFF';
      ctx.textAlign = 'center';
      ctx.font = '800 38px sans-serif';
      ctx.fillText(scene.title, w / 2, h * 0.48);

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '600 20px sans-serif';
      ctx.fillText(scene.subtitle, w / 2, h * 0.54);

      return canvas.toDataURL('image/jpeg', 0.88);
    }
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <defs>
      <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="${scene.c1}"/>
        <stop offset="100%" stop-color="${scene.c2}"/>
      </linearGradient>
    </defs>
    <rect width="${w}" height="${h}" fill="url(#g)"/>
    <circle cx="${Math.round(w * 0.7)}" cy="${Math.round(h * 0.3)}" r="${Math.round(w * 0.38)}" fill="${scene.accent}" opacity="0.25"/>
    <text x="${w / 2}" y="${Math.round(h * 0.48)}" text-anchor="middle" fill="#fff" font-size="34" font-weight="bold" font-family="sans-serif">${scene.title}</text>
    <text x="${w / 2}" y="${Math.round(h * 0.54)}" text-anchor="middle" fill="#ddd" font-size="18" font-family="sans-serif">${scene.subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function createStarterClips(count = 3, defaultDurationMs = 3000): ClipModel[] {
  const clips: ClipModel[] = [];
  for (let i = 0; i < count; i++) {
    const spec = DEMO_SCENES[i % DEMO_SCENES.length]!;
    clips.push({
      id: uid('demo'),
      uri: renderSceneDataUri(spec),
      label: spec.title,
      still: true,
      sourceDurationMs: defaultDurationMs,
      inMs: 0,
      outMs: defaultDurationMs,
      speed: 1,
      volume: 1,
      muted: true,
      filterId: i === 0 ? 'drama-warm' : i === 1 ? 'seoul-nights' : 'golden-hour',
      grade: { ...NEUTRAL_GRADE },
      effects: i === 1 ? ['bokeh'] : [],
      rotate: 0,
      flipH: false,
      flipV: false,
      fitMode: 'cover',
      kenBurns: { from: 1, to: i % 2 === 0 ? 1.12 : 1.08 },
      transitionOut: i < count - 1 ? { id: i === 0 ? 'crossfade' : 'slide-left', durationMs: 500 } : null,
    });
  }
  return clips;
}

export function buildStarterDemoProject(): StudioProject {
  const p = emptyProject();
  p.name = 'Seoul Rain Starter Cut';
  p.clips = createStarterClips(3, 3000);
  p.overlays = [
    {
      id: uid('cap'),
      kind: 'text',
      startMs: 300,
      endMs: 2800,
      x: 0.5,
      y: 0.82,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'The moment everything changed.',
      style: { color: '#FFFFFF', fontSize: 28, weight: '700', shadow: true, boxColor: 'rgba(10,10,12,0.55)', padding: 10, align: 'center' },
      entrance: { type: 'fade', durationMs: 320 },
      exit: { type: 'fade', durationMs: 300 },
      keyframes: [],
    },
  ];
  return p;
}

/** Instantiate any of the 20 editable CutTemplates cleanly onto either existing clips or starter scenes. */
export function buildProjectFromTemplate(template: CutTemplate, existingClips?: ClipModel[]): StudioProject {
  const p = emptyProject();
  p.name = template.label;
  p.clips =
    existingClips && existingClips.length > 0
      ? existingClips.map((c) => ({ ...c, id: uid('tc') }))
      : createStarterClips(3, 3000);
  const styled = template.apply(p);
  return {
    ...styled,
    name: template.label,
    templateId: template.id,
  };
}
