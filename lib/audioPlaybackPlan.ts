export interface AudioPlaybackPlanInput {
  /** Total duration of the decoded buffer or <audio> element (seconds). */
  mediaDurationSec: number;
  /** Desired trim start offset (seconds). */
  trimStartSec?: number;
  /** Desired trim end offset (seconds). */
  trimEndSec?: number;
  /** Requested target export duration (seconds). */
  targetDurationSec?: number;
  /** Whether audio should loop cleanly when shorter than targetDurationSec. */
  loopAudio?: boolean;
  /** Hard safety ceiling (seconds), defaults to 300s (5 minutes). */
  maxCeilingSec?: number;
}

export interface AudioPlaybackPlan {
  startSec: number;
  loop: boolean;
  loopStartSec: number;
  loopEndSec: number;
  targetDurationSec: number;
}

/**
 * Pure playback/loop planner for Web Audio & HTMLAudioElement OST exports.
 * Prevents short/trimmed tracks (~17s) from cutting off silently before the target duration,
 * while supporting full-length tracks up to 300 seconds.
 */
export function computeAudioPlaybackPlan(input: AudioPlaybackPlanInput): AudioPlaybackPlan {
  const ceiling = Math.max(5, Math.min(300, Math.round(input.maxCeilingSec ?? 300)));
  const mediaDur =
    Number.isFinite(input.mediaDurationSec) && input.mediaDurationSec > 0
      ? input.mediaDurationSec
      : 30;

  const rawStart =
    typeof input.trimStartSec === 'number' && Number.isFinite(input.trimStartSec)
      ? input.trimStartSec
      : 0;
  const startSec = Math.min(Math.max(0, rawStart), Math.max(0, mediaDur - 2));

  const rawEnd =
    typeof input.trimEndSec === 'number' &&
    Number.isFinite(input.trimEndSec) &&
    input.trimEndSec > startSec
      ? input.trimEndSec
      : mediaDur;
  const loopEndSec = Math.min(mediaDur, Math.max(startSec + 2, rawEnd));
  const availableClipSec = Math.max(2, loopEndSec - startSec);

  const requestedTarget =
    typeof input.targetDurationSec === 'number' &&
    Number.isFinite(input.targetDurationSec) &&
    input.targetDurationSec > 0
      ? Math.max(5, Math.min(ceiling, input.targetDurationSec))
      : Math.max(5, Math.min(ceiling, availableClipSec));

  const allowLoop = input.loopAudio ?? true;
  const needsLoop = allowLoop && availableClipSec + 0.25 < requestedTarget;
  const targetDurationSec = needsLoop
    ? requestedTarget
    : Math.max(3, Math.min(requestedTarget, availableClipSec));

  return {
    startSec,
    loop: needsLoop,
    loopStartSec: startSec,
    loopEndSec,
    targetDurationSec,
  };
}
