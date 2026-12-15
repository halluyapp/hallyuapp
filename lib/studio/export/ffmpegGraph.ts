/**
 * Timeline JSON → ffmpeg command transpiler (native FFmpeg fallback export).
 *
 * Pure and unit-testable: generates full FFmpeg CLI arguments without touching disk,
 * fixing audio loop/trim/fade order bugs (`-stream_loop -1`, pre-delay `atrim` + `afade`),
 * Voice FX DSP chains, noise reduction, and compatibility diagnostics.
 */

import { effectiveGrade, filterById, transitionById } from '../catalogs';
import { buildTimeline, canvasSize, clipDurationMs, type AudioTrackModel, type StudioProject, type VoiceEffectId } from '../project';
import { TRANSITION_REGISTRY } from '../registry';

export interface NativeInput {
  index: number;
  path: string;
}

export interface NativeAudioInput {
  index: number;
  path: string;
}

export interface NativeGraphConfig {
  clipPaths: Record<string, string>;
  audioPaths: Record<string, string>;
  fontPath: string;
  outPath: string;
}

export interface NativeGraph {
  args: string[];
  unsupported: string[];
}

const sec = (ms: number) => (Math.max(0, ms) / 1000).toFixed(3);

/** Full xfade map synced with all 46 TRANSITION_REGISTRY IDs; null → concat + explicit unsupported warning. */
export const XFADE_MAP: Record<string, string | null> = Object.fromEntries(
  TRANSITION_REGISTRY.map((t) => [t.id, t.xfade ?? null]),
);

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
  if (grade.brightness && grade.brightness !== 0) parts.push(`brightness=${(grade.brightness / 300).toFixed(3)}`);
  if (grade.contrast !== 0) parts.push(`contrast=${(1 + grade.contrast / 150).toFixed(3)}`);
  if (grade.saturation !== 0) parts.push(`saturation=${Math.max(0, 1 + grade.saturation / 100).toFixed(3)}`);
  return parts.length ? `eq=${parts.join(':')}` : null;
}

function voiceFxFilters(effect: VoiceEffectId | undefined, noiseReduction = 0, voiceIsolation = 0): string[] {
  const out: string[] = [];
  if (noiseReduction > 5) {
    const k = Math.min(1, noiseReduction / 100);
    out.push(`highpass=f=${Math.round(80 + k * 90)}`, `lowpass=f=${Math.round(12000 - k * 3500)}`);
  }
  if (voiceIsolation > 5) {
    const k = Math.min(1, voiceIsolation / 100);
    out.push(`highpass=f=${Math.round(180 + k * 90)}`, `lowpass=f=${Math.round(5200 - k * 1400)}`);
  }
  switch (effect) {
    case 'warm':
      out.push('bass=g=4:f=200', 'treble=g=-2.5:f=6000');
      break;
    case 'bright':
      out.push('treble=g=5:f=3800');
      break;
    case 'deep':
      out.push('bass=g=6:f=180', 'lowpass=f=4200');
      break;
    case 'radio':
      out.push('highpass=f=350', 'lowpass=f=3200');
      break;
    case 'megaphone':
      out.push('highpass=f=450', 'lowpass=f=3000', 'equalizer=f=1800:width_type=h:width=400:g=6');
      break;
    case 'echo':
      out.push('aecho=0.8:0.88:180:0.35');
      break;
    case 'studio':
      out.push('highpass=f=85', 'bass=g=2.5:f=190', 'acompressor=threshold=-18dB:ratio=3');
      break;
    default:
      break;
  }
  return out;
}

function buildAudioTrackFilters(
  inputIdx: number,
  track: AudioTrackModel,
  totalMs: number,
  outIdx: number,
): string {
  const inSec = Math.max(0, track.inMs ?? 0) / 1000;
  const maxAvailMs = Math.max(100, Math.min(track.durationMs, totalMs - Math.max(0, track.startMs)));
  const parts: string[] = [`[${inputIdx}:a]`];

  // Slice from source start BEFORE delaying onto timeline so fades/loops never misalign
  if (track.loop && track.sourceDurationMs > 0 && maxAvailMs > track.sourceDurationMs) {
    parts.push(`aloop=loop=-1:size=${Math.max(44100, Math.round((track.sourceDurationMs / 1000) * 44100))}`);
  }
  parts.push(`atrim=start=${inSec.toFixed(3)}:duration=${sec(maxAvailMs)}`, 'asetpts=PTS-STARTPTS');

  const speed = Math.max(0.25, Math.min(4, track.speed ?? 1));
  if (Math.abs(speed - 1) > 0.01) parts.push(`atempo=${speed.toFixed(2)}`);

  parts.push(...voiceFxFilters(track.voiceEffect, track.noiseReduction, track.voiceIsolation));
  parts.push(`volume=${track.volume.toFixed(2)}`);

  if (track.fadeInMs > 0) {
    parts.push(`afade=t=in:st=0:d=${sec(Math.min(track.fadeInMs, maxAvailMs * 0.5))}`);
  }
  if (track.fadeOutMs > 0) {
    const fadeOutDur = Math.min(track.fadeOutMs, maxAvailMs * 0.5);
    const fadeStart = Math.max(0, maxAvailMs - fadeOutDur);
    parts.push(`afade=t=out:st=${sec(fadeStart)}:d=${sec(fadeOutDur)}`);
  }

  if (track.startMs > 0) {
    const delayMs = Math.round(track.startMs);
    parts.push(`adelay=${delayMs}|${delayMs}`);
  }
  parts.push(`apad=whole_dur=${sec(totalMs)}[t${outIdx}]`);
  return parts.join(',');
}

export function buildFfmpegGraph(project: StudioProject, cfg: NativeGraphConfig): NativeGraph {
  const unsupported: string[] = [];
  const timeline = buildTimeline(project);
  const { width, height } = canvasSize(project);
  const inputs: string[] = [];

  project.clips.forEach((clip, i) => {
    const path = cfg.clipPaths[clip.id];
    if (!path) throw new Error(`Missing file for clip ${i + 1}`);
    inputs.push('-i', path);
  });

  const audioBase = project.clips.length;
  const activeAudioTracks: { track: AudioTrackModel; inputIdx: number }[] = [];
  const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
  project.audio.forEach((track) => {
    const path = cfg.audioPaths[track.id];
    if (!path) return;
    const inputIdx = audioBase + activeAudioTracks.length;
    if (track.loop) inputs.push('-stream_loop', '-1');
    inputs.push('-i', path);
    if (!track.muted && !audioTrackMuted && track.volume > 0) {
      activeAudioTracks.push({ track, inputIdx });
    }
  });

  const chain: string[] = [];
  project.clips.forEach((clip, i) => {
    const parts: string[] = [];
    parts.push(`[${i}:v]trim=start=${sec(clip.inMs)}:end=${sec(clip.outMs)},setpts=PTS-STARTPTS`);
    if (clip.reverse) {
      parts.push('reverse');
    }
    if (clip.speedRamp) {
      unsupported.push('speed-ramp');
    } else if (clip.speed !== 1) {
      parts.push(`setpts=PTS/${clip.speed}`);
    }
    if (clip.rotate) parts.push(`transpose=${clip.rotate === 90 ? 1 : clip.rotate === 180 ? 2 : clip.rotate === 270 ? 3 : 0}`);
    if (clip.flipH) parts.push('hflip');
    if (clip.flipV) parts.push('vflip');

    if (clip.crop) unsupported.push('clip-crop');
    if (clip.mask) unsupported.push('clip-mask');

    if (clip.fitMode === 'contain') {
      parts.push(`scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=black`);
    } else if (clip.fitMode === 'fill') {
      parts.push(`scale=${width}:${height}`);
    } else {
      parts.push(`scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`);
    }

    const grade = effectiveGrade(clip.filterId, clip.grade, clip.filterIntensity ?? 1);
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
        case 'mirror-h':
          parts.push('hflip');
          break;
        case 'mirror-v':
          parts.push('vflip');
          break;
        case 'duotone':
          parts.push('colorchannelmixer=rr=1.1:gg=0.7:bb=1.2');
          break;
        case 'gaussian-blur':
          parts.push('gblur=sigma=6');
          break;
        default:
          if (!unsupported.includes(fx)) unsupported.push(fx);
      }
    }
    if (clip.kenBurns) unsupported.push('kenBurns');
    if (clip.chromaKey?.on) {
      const hex = clip.chromaKey.color.replace('#', '0x');
      parts.push(`colorkey=${hex}:${Math.max(0.05, Math.min(0.6, clip.chromaKey.tolerance)).toFixed(2)}:0.1`);
    }
    parts.push(`format=yuv420p[v${i}]`);
    chain.push(parts.join(','));
  });

  // Video Joins
  let vLabel = '[v0]';
  let running = clipDurationMs(project.clips[0]!);
  for (let i = 0; i < project.clips.length - 1; i++) {
    const trans = project.clips[i]!.transitionOut;
    const nextIdx = i + 1;
    const durNext = clipDurationMs(project.clips[nextIdx]!);
    const mapped = trans ? XFADE_MAP[trans.id] ?? null : null;
    if (!trans || trans.durationMs <= 0 || mapped === null) {
      chain.push(`${vLabel}[v${nextIdx}]concat=n=2:v=1:a=0[cv${nextIdx}]`);
      vLabel = `[cv${nextIdx}]`;
      running += durNext;
      if (trans && trans.durationMs > 0 && mapped === null && !unsupported.includes(`transition:${trans.id}`)) {
        unsupported.push(`transition:${trans.id}`);
      }
      continue;
    }
    const overlap = Math.min(trans.durationMs, Math.floor(clipDurationMs(project.clips[i]!) * 0.4), Math.floor(durNext * 0.4));
    const offsetSec = Math.max(0, (running - overlap) / 1000);
    chain.push(`${vLabel}[v${nextIdx}]xfade=transition=${mapped}:duration=${sec(overlap)}:offset=${offsetSec.toFixed(3)}[cv${nextIdx}]`);
    vLabel = `[cv${nextIdx}]`;
    running = running - overlap + durNext;
  }

  // Overlays
  let finalV = vLabel;
  const overlaysHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));
  if (!overlaysHidden) {
    project.overlays.forEach((o, i) => {
      if (o.hidden) return;
      if ((o.kind === 'text' || o.kind === 'caption') && o.text) {
        const display = o.speaker ? `${o.speaker}: ${o.text}` : o.text;
        const x = o.style?.align === 'left' ? `${(o.x * width).toFixed(1)}` : o.style?.align === 'right' ? `(w-text_w-${((1 - o.x) * width).toFixed(1)})` : `(w-text_w)/2`;
        const y = `(h-text_h)*${o.y.toFixed(3)}`;
        const size = Math.round(((o.style?.fontSize ?? 30) * height) / 700 * o.scale);
        const color = (o.style?.color ?? '#FFFFFF').replace('#', '0x');
        const dur = Math.max(0.1, (o.endMs - o.startMs) / 1000);
        const s = sec(o.startMs);
        const e = sec(o.endMs);
        const fade = Math.min(0.3, dur / 4);
        chain.push(
          `${finalV}drawtext=fontfile=${cfg.fontPath}:text='${escapeDrawtext(display)}':x=${x}:y=${y}:fontsize=${size}:fontcolor=${color}:` +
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
      } else if (o.kind === 'image' || o.kind === 'video' || o.kind === 'shape') {
        unsupported.push(`overlay:${o.kind}`);
      }
    });
  }

  // Audio mix (clip dialogue + timed/looped full-duration music/voice/SFX)
  const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const audioLabels: string[] = [];
  project.clips.forEach((clip, i) => {
    if (clip.still) return;
    const parts: string[] = [`[${i}:a]atrim=start=${sec(clip.inMs)}:end=${sec(clip.outMs)},asetpts=PTS-STARTPTS`];
    if (clip.reverse) parts.push('areverse');
    if (clip.speed !== 1) parts.push(`atempo=${Math.min(4, Math.max(0.25, clip.speed))}`);
    if (clip.muted || videoTrackMuted) parts.push('volume=0');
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
  activeAudioTracks.forEach(({ track, inputIdx }, i) => {
    chain.push(buildAudioTrackFilters(inputIdx, track, timeline.totalMs, i));
    trackLabels.push(`[t${i}]`);
  });

  const mixInputs = [...(aLabel ? [aLabel] : []), ...trackLabels];
  let finalA: string;
  if (mixInputs.length === 0) {
    chain.push(`anullsrc=channel_layout=stereo:sample_rate=44100,atrim=duration=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  } else if (mixInputs.length === 1) {
    chain.push(`${mixInputs[0]}atrim=duration=${sec(timeline.totalMs)},apad=whole_dur=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  } else {
    chain.push(`${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=longest:dropout_transition=0:normalize=0,atrim=duration=${sec(timeline.totalMs)},apad=whole_dur=${sec(timeline.totalMs)}[afinal]`);
    finalA = '[afinal]';
  }

  const outSec = (timeline.totalMs + (project.outro ? 800 : 0)) / 1000;
  const vBitrate = project.exportSettings?.bitrateBps ?? (project.quality === '720p' ? 2_500_000 : 4_500_000);
  const args = [
    ...inputs,
    '-filter_complex',
    chain.join(';'),
    '-map',
    finalV,
    '-map',
    finalA,
    '-c:v',
    project.exportSettings?.codec === 'hevc' ? 'libx265' : 'libx264',
    '-preset',
    'veryfast',
    '-b:v',
    String(vBitrate),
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

  if (project.watermark) unsupported.push('watermark-corner');
  if (project.outro) unsupported.push('outro-card');

  return { args, unsupported: [...new Set(unsupported)] };
}

export function nativeTransitionSupport(id: string): boolean {
  return XFADE_MAP[id] !== null;
}

void filterById;
void transitionById;
