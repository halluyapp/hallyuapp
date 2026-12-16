import type { OstTrack } from './api/ost';

export interface PendingCutExport {
  uri: string;
  duration: number;
  ostTrack?: OstTrack | null;
  captionHint?: string;
}

let pendingCut: PendingCutExport | null = null;

export function setPendingCutExport(payload: PendingCutExport | null): void {
  pendingCut = payload;
}

export function consumePendingCutExport(): PendingCutExport | null {
  const next = pendingCut;
  pendingCut = null;
  return next;
}
