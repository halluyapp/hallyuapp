export interface PartyChatMessage {
  id: string;
  senderName: string;
  senderHandle: string;
  body: string;
  createdAt: string;
  isSpoiler?: boolean;
}

export interface PartyReactionBurst {
  id: string;
  emoji: string;
  senderName: string;
  createdAt: number;
}

export const PARTY_REACTIONS = ['🔥', '😭', '🤯', '❤️', '👏'] as const;

export function formatPartyClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatCountdownToIso(targetIso: string | undefined, nowMs = Date.now()): string | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (Number.isNaN(targetMs)) return null;
  const diffSec = Math.floor((targetMs - nowMs) / 1000);
  if (diffSec <= 0) return 'Airing / Live Now';
  const days = Math.floor(diffSec / 86400);
  const hrs = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  if (days > 0) return `${days}d ${hrs}h until next episode`;
  if (hrs > 0) return `${hrs}h ${mins}m until next episode`;
  return `${mins}m until next episode`;
}
