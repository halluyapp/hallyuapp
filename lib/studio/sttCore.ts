/**
 * Pure Speech-to-Text WAV encoder & transcript parser (framework-agnostic for unit testing).
 */

import { uid, type OverlayModel } from './project';

export interface SttSegment {
  startMs: number;
  endMs: number;
  text: string;
  speaker?: string;
}

export interface SttLanguageOption {
  id: string;
  label: string;
  hint: string;
}

export const STT_LANGUAGES: SttLanguageOption[] = [
  { id: 'auto', label: 'Auto-Detect', hint: 'Auto-detect language (Korean, English, Japanese, etc.)' },
  { id: 'ko', label: 'Korean', hint: 'Korean speech (hangul + English terms if spoken)' },
  { id: 'en', label: 'English', hint: 'English speech' },
  { id: 'ja', label: 'Japanese', hint: 'Japanese speech' },
  { id: 'es', label: 'Spanish', hint: 'Spanish speech' },
];

const DEFAULT_CAPTION_STYLE = {
  color: '#FFFFFF',
  fontSize: 28,
  weight: '700' as const,
  stroke: '#000000',
  strokeWidth: 3,
  boxColor: 'rgba(10,10,12,0.62)',
  padding: 10,
  align: 'center' as const,
};

function uint8ToBase64(bytes: Uint8Array): string {
  const table = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    out += table[b0 >> 2]!;
    out += table[((b0 & 3) << 4) | (b1 >> 4)]!;
    out += i + 1 < bytes.length ? table[((b1 & 15) << 2) | (b2 >> 6)]! : '=';
    out += i + 2 < bytes.length ? table[b2 & 63]! : '=';
  }
  return out;
}

/** Encode mono Float32 PCM samples (-1..1) into a standard 16-bit PCM WAV base64 payload. */
export function encodeMonoWavBase64(samples: Float32Array, sampleRate = 16_000): string {
  const numSamples = samples.length;
  const dataBytes = numSamples * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  writeStr(36, 'data');
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }
  return uint8ToBase64(new Uint8Array(buf));
}

function buildOverlayFromSegment(seg: SttSegment, karaoke = true): OverlayModel {
  const cleanText = seg.text.trim();
  const startMs = Math.max(0, Math.round(seg.startMs));
  const endMs = Math.max(startMs + 400, Math.round(seg.endMs));
  const span = Math.max(250, endMs - startMs);
  const tokens = cleanText.split(/\s+/).filter(Boolean);
  const words = karaoke && tokens.length > 0
    ? tokens.map((word, idx) => ({
        word,
        startMs: Math.round(startMs + (span * idx) / tokens.length),
        endMs: Math.round(startMs + (span * (idx + 1)) / tokens.length),
      }))
    : undefined;

  return {
    id: uid('cap'),
    kind: 'caption',
    startMs,
    endMs,
    x: 0.5,
    y: 0.85,
    scale: 1,
    rotation: 0,
    opacity: 1,
    text: cleanText,
    speaker: seg.speaker,
    words,
    style: { ...DEFAULT_CAPTION_STYLE },
    entrance: { type: 'fade', durationMs: 180 },
    exit: { type: 'fade', durationMs: 180 },
  };
}

/** Split plain prose transcript into crisp 6–8 word caption chunks across a time window. */
function splitPlainTranscript(rawText: string, windowStartMs: number, windowEndMs: number): SttSegment[] {
  const cleaned = rawText.replace(/\r\n/g, '\n').replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const sentences = cleaned
    .split(/(?<=[.!?。！？])\s+/)
    .flatMap((s) => {
      const words = s.trim().split(/\s+/).filter(Boolean);
      if (words.length <= 9) return [words.join(' ')];
      const out: string[] = [];
      for (let i = 0; i < words.length; i += 7) {
        out.push(words.slice(i, i + 7).join(' '));
      }
      return out;
    })
    .filter(Boolean);

  if (sentences.length === 0) return [];
  const totalWords = sentences.reduce((acc, s) => acc + s.split(/\s+/).length, 0) || 1;
  const span = Math.max(800, windowEndMs - windowStartMs);
  let cursor = windowStartMs;

  return sentences.map((text, idx) => {
    const wc = text.split(/\s+/).length;
    const dur = idx === sentences.length - 1 ? Math.max(450, windowEndMs - cursor) : Math.max(600, Math.round((span * wc) / totalWords));
    const seg: SttSegment = {
      startMs: Math.round(cursor),
      endMs: Math.round(Math.min(windowEndMs, cursor + dur)),
      text,
    };
    cursor = seg.endMs;
    return seg;
  });
}

/**
 * Parse raw provider STT response (JSON segment array or plain prose) into timed `OverlayModel`
 * caption layers bounded to `[windowStartMs, windowEndMs]`.
 */
export function parseTranscriptToCaptions(
  rawResponse: string,
  windowStartMs: number,
  windowEndMs: number,
  karaoke = true,
): OverlayModel[] {
  const trimmed = rawResponse.replace(/```json/gi, '').replace(/```/g, '').trim();
  if (!trimmed) return [];

  let parsedSegments: SttSegment[] = [];
  const firstBracket = trimmed.indexOf('[');
  const lastBracket = trimmed.lastIndexOf(']');
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');

  let candidateJson: string | null = null;
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    candidateJson = trimmed.slice(firstBracket, lastBracket + 1);
  } else if (firstBrace >= 0 && lastBrace > firstBrace) {
    candidateJson = trimmed.slice(firstBrace, lastBrace + 1);
  }

  if (candidateJson) {
    try {
      const json = JSON.parse(candidateJson) as unknown;
      const arr = Array.isArray(json)
        ? json
        : json && typeof json === 'object' && Array.isArray((json as { segments?: unknown }).segments)
          ? (json as { segments: unknown[] }).segments
          : [];
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const text = typeof rec.text === 'string' ? rec.text.trim() : '';
        if (!text) continue;
        const relStart = Math.max(0, Number(rec.startMs ?? rec.start ?? 0) || 0);
        const relEnd = Math.max(relStart + 450, Number(rec.endMs ?? rec.end ?? relStart + 1800) || relStart + 1800);
        const absStart = Math.min(windowEndMs - 400, windowStartMs + relStart);
        const absEnd = Math.min(windowEndMs, Math.max(absStart + 400, windowStartMs + relEnd));
        parsedSegments.push({
          startMs: absStart,
          endMs: absEnd,
          text: text.slice(0, 120),
          speaker: typeof rec.speaker === 'string' && rec.speaker.trim() ? rec.speaker.trim().slice(0, 24) : undefined,
        });
      }
    } catch {
      parsedSegments = [];
    }
  }

  if (parsedSegments.length === 0) {
    parsedSegments = splitPlainTranscript(trimmed, windowStartMs, windowEndMs);
  }

  return parsedSegments.map((s) => buildOverlayFromSegment(s, karaoke));
}
