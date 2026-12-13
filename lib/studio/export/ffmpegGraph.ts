/**
 * Timeline JSON → ffmpeg command transpiler (native export).
 *
 * Pure and unit-testable: it never touches the filesystem, it only decides strings.
 * Anything ffmpeg cannot faithfully reproduce (procedural particles, heart irises,
 * Ken Burns…) is reported through `unsupported` so the UI can say so honestly instead
 * of silently degrading — and unmapped transitions fall back to a crossfade.
 */

import { buildTimeline, canvasSize, clipDurationMs, type StudioProject } from '../project';
import { effectiveGrade, filterById, transitionById } from '../catalogs';

export interface NativeInput {
  index: number;
  path: string;
}

export interface NativeAudioInput {
  index: number;
  path: string;
}

export interface NativeGraphConfig {
  /** Filesystem paths for each clip, keyed by clip id. */
  clipPaths: Record<string, string>;
  /** Filesystem paths for audio tracks, keyed by track id. */
  audioPaths: Record<string, string>;
  fontPath: string;
  outPath: string;
}

export interface NativeGraph {
  args: string[];
  unsupported: string[];
}

const sec = (ms: number) => (ms / 1000).toFixed(3);

/** xfade transition names for the ids ffmpeg knows; null → fallback crossfade. */
const XFADE_MAP: Record<string, string | null> = {
  cut: null, // handled as a hard concat
  crossfade: 'fade',
  'fade-black': 'fadeblack',
  'fade-white': 'fadewhite',
  'slide-left': 'slideleft',
  'slide-right': 'slideright',
  'slide-up': 'slideup',
  'push-left': 'pushleft',
  'zoom-in': 'circleopen',
  'zoom-out': 'circleclose',
  spin: null,
  wipe: 'wipeleft',
  glitch: null,
  'film-burn': null,
  vhs: null,
  'heart-iris': null,
  'star-iris': null,
  blinds: null,
  shake: null,
};

function escapeDrawtext(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '\\%')
    .replace(/[\n\r]+/g, ' ');
}

function gradeEq(grade: ReturnType<typeof effectiveGrade>): string | null {
  const parts: string[] = [];
  if (grade.exposure !== 0) parts.push(`brightness=${(grade.exposure / 300).toFixed(3)}`);
  if (grade.contrast !== 0) parts.push(`contrast=${(1 + grade.contrast / 150).toFixed(3)}`);
  if (grade.saturation !== 0) parts.push(`saturation=${Math.max(0, 1 + grade.saturation / 100).toFixed(3)}`);
  return parts.length ? `eq=${parts.join(':')}` : null;
}

export function buildFfmpegGraph(project: StudioProject, cfg: NativeGraphConfig): NativeGraph {
  const unsupported: string[] = [];
  const timeline = buildTimeline(project);
  const { width, height } = canvasSize(project);
  const inputs: string[] = [];
  const clipLabel: Record<string, string> = {};

  // ── inputs ────────────────────────────────────────────────────────────────
  project.clips.forEach((clip, i) => {
    const path = cfg.clipPaths[clip.id];
    if (!path) throw new Error(`Missing file for clip ${i + 1}`);
    inputs.push('-i', path);
    clipLabel[clip.id] = `[v${i}:v]`;
  });
  const audioBase = project.clips.length;
  project.audio.forEach((track, i) => {
    const path = cfg.audioPaths[track.id];
    if (!path) return;
    inputs.push('-i', path);
  });

  // ── per-clip chains ──────────────────────────────────────────────────────
  const chain: string[] = [];
  project.clips.forEach((clip, i) => {
    const parts: string[] = [];
    parts.push(`[${i}:v]trim=start=${sec(clip.inMs)}:end=${sec(clip.outMs)},setpts=PTS-STARTPTS`);
    if (clip.speed !== 1) parts.push(`setpts=PTS/${clip.speed}`);
    if (clip.rotate) parts.push(`transpose=${clip.rotate === 90 ? 1 : clip.rotate === 180 ? 2 : clip.rotate === 270 ? 3 : 0}`);
    if (clip.flipH) parts.push('hflip');
    if (clip.flipV) parts.push('vflip');
    parts.push(`scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`);
    const grade = effectiveGrade(clip.filterId, clip.grade);
    const eq = gradeEq(grade);
    if (eq) parts.push(eq);
    if (grade.vignette > 0) parts.push(`vignette=angle=PI/${(5 - (grade.vignette / 100) * 2.5).toFixed(2)}`);
    if (grade.fade > 0) parts.push(`curves=master='0/${(grade.fade / 600).toFixed(3)} 1/${(1 - grade.fade / 600).toFixed(3)}'`);
    for (const fx of clip.effects) {
      switch (fx) {
        case 'grain':
          parts.push('noise=alls=8:allf=t');
          break;
        case 'rgb-split':
        case 'chromatic':
          parts.push('rgbashift=rh=5:bh=-5');
          break;
        case 'mosaic':
          parts.push('scale=iw/8:ih/16,scale=iw*8:ih*16:flags=neighbor');
          break;
        case 'mirror':
          parts.push('hflip');
          break;
        case 'duotone':
          parts.push('colorchannelmixer=rr=1.1:gg=0.7:bb=1.2');
          break;
        default:
          if (!unsupported.includes(fx)) unsupported.push(fx);
      }
    }
    if (clip.kenBurns) unsupported.push('kenBurns');
    parts.push(`format=yuv420p[v${i}]`);
    chain.push(parts.join(','));
  });

  // ── joins: hard concat for cuts, xfade otherwise ─────────────────────────
  let vLabel = '[v0]';
  let running = clipDurationMs(project.clips[0]!);
  for (let i = 0; i < project.clips.length - 1; i++) {
    const trans = project.clips[i]!.transitionOut;
    const nextIdx = i + 1;
    const durNext = clipDurationMs(project.clips[nextIdx]!);
    if (!trans || trans.durationMs <= 0 || XFADE_MAP[trans.id] === null) {
      chain.push(`${vLabel}[v${nextIdx}]concat=n=2:v=1:a=0[cv${nextIdx}]`);
      vLabel = `[cv${nextIdx}]`;
      running += durNext;
      if (trans && trans.durationMs > 0 && XFADE_MAP[trans.id] === null && !unsupported.includes(`transition:${trans.id}`)) {
        unsupported.push(`transition:${trans.id}`);
      }
      continue;
    }
    const overlap = Math.min(trans.durationMs, Math.floor(clipDurationMs(project.clips[i]!) * 0.4), Math.floor(durNext * 0.4));
    const offsetSec = Math.max(0, (running - overlap) / 1000);
    chain.push(`${vLabel}[v${nextIdx}]xfade=transition=${XFADE_MAP[trans.id]}:duration=${sec(overlap)}:offset=${offsetSec.toFixed(3)}[cv${nextIdx}]`);
    vLabel = `[cv${nextIdx}]`;
    running = running - overlap + durNext;
  }

  // ── overlays: drawtext windows ──────────────────────────────────────────
  let finalV = vLabel;
  project.overlays.forEach((o, i) => {
    if (o.kind === 'text' && o.text) {
      const x = o.style?.align === 'left' ? `${(o.x * width).toFixed(1)}` : o.style?.align === 'right' ? `(w-text_w-${((1 - o.x) * width).toFixed(1)})` : `(w-text_w)/2`;
      const y = `(h-text_h)*${o.y.toFixed(3)}`;
      const size = Math.round(((o.style?.fontSize ?? 30) * height) / 700 * o.scale);
      const color = (o.style?.color ?? '#FFFFFF').replace('#', '0x');
      const dur = Math.max(0.1, (o.endMs - o.startMs) / 1000);
      const s = sec(o.startMs);
      const e = sec(o.endMs);
      const fade = Math.min(0.3, dur / 4);
      chain.push(
        `${finalV}drawtext=fontfile=${cfg.fontPath}:text='${escapeDrawtext(o.text)}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}:` +
          `enable='between(t,${s},${e})':alpha='if(lt(t,${sec(o.startMs + fade * 1000)}),(t-${s})/${fade.toFixed(3)},if(gt(t,${sec(o.endMs - fade * 1000)}),(${e}-t)/${fade.toFixed(3)},1))'[vo${i}]`,
      );
      finalV = `[vo${i}]`;
    } else if (o.kind === 'sticker' && o.emoji) {
      const x = `(w-text_w)*${o.x.toFixed(3)}`;
      const y = `(h-text_h)*${o.y.toFixed(3)}`;
      const size = Math.round(60 * o.scale * (height / 700));
      chain.push(
        `${finalV}drawtext=fontfile=${cfg.fontPath}:text='${escapeDrawtext(o.emoji)}':x=${x}:y=${y}:fontsize=${size}:` +
          `enable='between(t,${sec(o.startMs)},${sec(o.endMs)})'[so${i}]`,
      );
      finalV = `[so${i}]`;
    } else if (o.kind === 'sticker' && o.text) {
      const size = Math.round(44 * o.scale * (height / 700));
      chain.push(
        `${finalV}drawtext=fontfile=${cfg.fontPath}:text='${escapeDrawtext(o.text.toUpperCase())}':x=(w-text_w)*${o.x.toFixed(3)}:y=(h-text_h)*${o.y.toFixed(3)}:fontsize=${size}:fontcolor=white:box=1:boxcolor=0xE11D48:boxborderw=12:` +
          `enable='between(t,${sec(o.startMs)},${sec(o.endMs)})'[bo${i}]`,
      );
      finalV = `[bo${i}]`;
    }
  });

  // ── audio: clip audio chain + timeline tracks ───────────────────────────
  const audioLabels: string[] = [];
  project.clips.forEach((clip, i) => {
    if (clip.still) return;
    const parts: string[] = [`[${i}:a]atrim=start=${sec(clip.inMs)}:end=${sec(clip.outMs)},asetpts=PTS-STARTPTS`];
    if (clip.speed !== 1) parts.push(`atempo=${Math.min(4, Math.max(0.25, clip.speed))}`);
    if (clip.muted) parts.push('volume=0');
    else if (clip.volume !== 1) parts.push(`volume=${clip.volume.toFixed(2)}`);
    parts.push(`apad=whole_dur=${sec(clipDurationMs(clip))}[a${i}]`);
    chain.push(parts.join(','));
    audioLabels.push(`[a${i}]`);
  });

  let aLabel: string | null = null;
  if (audioLabels.length === 1) aLabel = audioLabels[0]!;
  else if (audioLabels.length > 1) {
    chain.push(`${audioLabels.join('')}concat=n=${audioLabels.length}:v=0:a=1[acat]`);
    aLabel = '[acat]';
  }

  const trackLabels: string[] = [];
  project.audio.forEach((track, i) => {
    const inputIdx = audioBase + i;
    const parts: string[] = [`[${inputIdx}:a]`];
    if (track.startMs > 0) parts.push(`adelay=${Math.round(track.startMs)}|${Math.round(track.startMs)}`);
    parts.push(`volume=${track.volume.toFixed(2)}`);
    if (track.fadeInMs > 0) parts.push(`afade=t=in:st=${sec(track.startMs)}:d=${sec(track.fadeInMs)}`);
    if (track.fadeOutMs > 0) parts.push(`afade=t=out:st=${sec(Math.max(0, track.startMs + track.durationMs - track.fadeOutMs))}:d=${sec(track.fadeOutMs)}`);
    parts.push(`atrim=duration=${sec(timeline.totalMs)}[t${i}]`);
    chain.push(parts.join(','));
    trackLabels.push(`[t${i}]`);
  });

  const mixInputs = [...(aLabel ? [aLabel] : []), ...trackLabels];
  let finalA: string;
  if (mixInputs.length === 0) {
    chain.push(`anullsrc=channel_layout=stereo:sample_rate=44100,atrim=duration=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  } else if (mixInputs.length === 1) {
    chain.push(`${mixInputs[0]}apad=whole_dur=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  } else {
    chain.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:normalize=0,apad=whole_dur=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  }

  const outSec = (timeline.totalMs + (project.outro ? 800 : 0)) / 1000;
  const args = [
    ...inputs,
    '-filter_complex',
    chain.join(';'),
    '-map',
    finalV,
    '-map',
    finalA,
    '-c:v',
    'libx264',
    '-preset',
    'veryfast',
    '-crf',
    '21',
    '-pix_fmt',
    'yuv420p',
    '-c:a',
    'aac',
    '-b:a',
    '128k',
    '-movflags',
    '+faststart',
    '-t',
    outSec.toFixed(3),
    cfg.outPath,
  ];

  if (!project.watermark) unsupported.push('native-watermark-skipped');
  if (project.outro) unsupported.push('outro-card'); // drawn as a final color source in a later pass

  return { args, unsupported: [...new Set(unsupported)] };
}

/** Which transitions the native graph can draw faithfully (for `supports()`). */
export function nativeTransitionSupport(id: string): boolean {
  return XFADE_MAP[id] !== null;
}

void filterById;
void transitionById;
