// Pure UI/formatting helpers for Hallyu AI 2.0 Chat & Operator Workspace.
// Zero RN runtime side effects — directly unit-testable with `node --test`.

import type { OperatorApproval, OperatorTask } from '../api/operator';

export interface ExtractedCitation {
  label: string;
  url: string;
  isInternal: boolean;
}

const MARKDOWN_LINK_RE = /\[([^\]]{1,120})\]\(([^)\s]{2,500})\)/g;
const RAW_INTERNAL_RE = /(?:^|\s)(\/(?:post|drama|user|operator|admin|events|communities|community)\/[a-zA-Z0-9._-]+|\/operator|\/admin|\/events)\b/g;

export function extractCitationsAndLinks(markdownText: string): ExtractedCitation[] {
  const seen = new Set<string>();
  const out: ExtractedCitation[] = [];
  if (!markdownText) return out;

  MARKDOWN_LINK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = MARKDOWN_LINK_RE.exec(markdownText)) !== null) {
    const label = m[1].trim();
    const url = m[2].trim();
    if (!url || seen.has(url)) continue;
    if (/^https?:\/\//i.test(url) || url.startsWith('/')) {
      seen.add(url);
      out.push({ label: label || url, url, isInternal: url.startsWith('/') });
    }
  }

  RAW_INTERNAL_RE.lastIndex = 0;
  while ((m = RAW_INTERNAL_RE.exec(markdownText)) !== null) {
    const url = m[1].trim();
    if (!url || seen.has(url)) continue;
    seen.add(url);
    out.push({ label: `Open ${url}`, url, isInternal: true });
  }

  return out.slice(0, 8);
}

export interface TaskStageDisplay {
  label: string;
  tone: 'info' | 'success' | 'warning' | 'danger' | 'neutral';
  active: boolean;
  failed: boolean;
  canCancel: boolean;
  canRetry: boolean;
}

export function describeTaskStage(task: Pick<OperatorTask, 'status' | 'verification_status'>): TaskStageDisplay {
  const status = String(task.status || '').toLowerCase();
  switch (status) {
    case 'created':
    case 'queued':
    case 'received':
      return { label: 'Queued', tone: 'info', active: true, failed: false, canCancel: true, canRetry: false };
    case 'interpreted':
    case 'understanding':
    case 'investigating':
    case 'planning':
    case 'planned':
      return { label: 'Planning', tone: 'info', active: true, failed: false, canCancel: true, canRetry: false };
    case 'leased':
    case 'running':
    case 'executing':
    case 'waiting_tool':
      return { label: 'Executing', tone: 'info', active: true, failed: false, canCancel: true, canRetry: false };
    case 'verifying':
      return { label: 'Verifying result', tone: 'info', active: true, failed: false, canCancel: false, canRetry: false };
    case 'awaiting_approval':
    case 'waiting_approval':
      return { label: 'Awaiting approval', tone: 'warning', active: false, failed: false, canCancel: true, canRetry: false };
    case 'retrying':
      return { label: 'Retrying', tone: 'warning', active: true, failed: false, canCancel: true, canRetry: false };
    case 'completed':
    case 'succeeded':
      return {
        label: task.verification_status === 'verified' ? 'Completed · Verified' : 'Completed',
        tone: 'success',
        active: false,
        failed: false,
        canCancel: false,
        canRetry: false,
      };
    case 'partially_completed':
    case 'not_verified':
    case 'blocked':
    case 'needs_attention':
      return { label: status.replace(/_/g, ' '), tone: 'warning', active: false, failed: true, canCancel: false, canRetry: true };
    case 'cancelled':
      return { label: 'Cancelled', tone: 'neutral', active: false, failed: false, canCancel: false, canRetry: true };
    case 'expired':
    case 'failed':
    case 'dead':
    case 'dead_letter':
      return {
        label: status === 'dead_letter' || status === 'dead' ? 'Dead-lettered' : 'Failed',
        tone: 'danger',
        active: false,
        failed: true,
        canCancel: false,
        canRetry: true,
      };
    default:
      return { label: status || 'Unknown', tone: 'neutral', active: false, failed: false, canCancel: false, canRetry: false };
  }
}

export function formatApprovalExpiry(expiresAt: string | null | undefined, nowMs = Date.now()): {
  expired: boolean;
  label: string;
} {
  if (!expiresAt) return { expired: false, label: 'Single-use lease' };
  const target = Date.parse(expiresAt);
  if (Number.isNaN(target)) return { expired: false, label: 'Single-use lease' };
  const diffSec = Math.floor((target - nowMs) / 1000);
  if (diffSec <= 0) return { expired: true, label: 'Expired' };
  if (diffSec < 60) return { expired: false, label: `Expires in ${diffSec}s` };
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return { expired: false, label: `Expires in ${mins}m` };
  const hrs = Math.floor(mins / 60);
  return { expired: false, label: `Expires in ${hrs}h` };
}

export function summarizeApprovalPayload(approval: Pick<OperatorApproval, 'action' | 'payload'>): string {
  const payload = approval.payload ?? {};
  const rawArgs = (payload.arguments && typeof payload.arguments === 'object' ? payload.arguments : payload) as Record<
    string,
    unknown
  >;
  const parts: string[] = [];
  for (const key of ['target_type', 'target_id', 'profile_id', 'title', 'name', 'reason', 'campaign_id']) {
    if (rawArgs[key] !== undefined && rawArgs[key] !== null && String(rawArgs[key]).trim()) {
      const val = String(rawArgs[key]).trim();
      parts.push(`${key}: ${val.length > 48 ? `${val.slice(0, 48)}…` : val}`);
    }
  }
  if (parts.length === 0) {
    const keys = Object.keys(rawArgs).slice(0, 3);
    return keys.length ? keys.map((k) => `${k}: ${String(rawArgs[k]).slice(0, 32)}`).join(' · ') : approval.action;
  }
  return parts.join(' · ');
}

export function filterMessagesByQuery<T extends { body: string }>(messages: T[], query: string): Array<T & { originalIndex: number }> {
  const q = query.trim().toLowerCase();
  return messages
    .map((m, idx) => ({ ...m, originalIndex: idx }))
    .filter((m) => (!q ? true : m.body.toLowerCase().includes(q)));
}

/** Pull `choices[0].delta.content` (or a full `message.content` / proxy `content`) out of one SSE data payload. */
export function deltaFromPayload(payload: string): string {
  try {
    const json = JSON.parse(payload) as {
      content?: string | null;
      choices?: { delta?: { content?: string | null }; message?: { content?: string | null } }[];
    };
    const choice = json.choices?.[0];
    return choice?.delta?.content ?? choice?.message?.content ?? json.content ?? '';
  } catch {
    return '';
  }
}

/** Incremental SSE line parser: feed it raw text chunks, it invokes `onDelta` with decoded deltas and `onEvent` with parsed JSON objects. */
export function createSseParser(
  onDelta: (t: string) => void,
  onEvent?: (json: Record<string, unknown>) => void,
) {
  let buffer = '';
  let done = false;
  const handleData = (data: string) => {
    if (onEvent) {
      try {
        const parsed = JSON.parse(data) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object') onEvent(parsed);
      } catch {
        // ignore non-JSON SSE payload
      }
    }
    const text = deltaFromPayload(data);
    if (text) onDelta(text);
  };
  return {
    push(chunk: string) {
      if (done) return;
      buffer += chunk;
      let nl = buffer.indexOf('\n');
      while (nl !== -1) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            done = true;
            return;
          }
          handleData(data);
        }
        nl = buffer.indexOf('\n');
      }
    },
    flush() {
      if (!done && buffer.startsWith('data:')) {
        const data = buffer.slice(5).trim();
        if (data && data !== '[DONE]') {
          handleData(data);
        }
      }
      buffer = '';
    },
  };
}

/** Format an `operator_task.verification_summary` JSONB record or string into safe UI copy. */
export function formatVerificationSummary(summary: unknown): string | null {
  if (summary === null || summary === undefined) return null;
  if (typeof summary === 'string') {
    const trimmed = summary.trim();
    return trimmed ? trimmed : null;
  }
  if (typeof summary !== 'object' || Array.isArray(summary)) {
    return String(summary);
  }
  const rec = summary as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof rec.summary === 'string' && rec.summary.trim()) {
    parts.push(rec.summary.trim());
  }
  const executed = typeof rec.tools_executed === 'number' ? rec.tools_executed : null;
  const succeeded = typeof rec.tools_succeeded === 'number' ? rec.tools_succeeded : null;
  const failed = typeof rec.tools_failed === 'number' ? rec.tools_failed : null;
  if (executed !== null) {
    const counts = [`${executed} tool${executed === 1 ? '' : 's'} run`];
    if (succeeded !== null) counts.push(`${succeeded} succeeded`);
    if (failed && failed > 0) counts.push(`${failed} failed`);
    parts.push(counts.join(' · '));
  }
  if (rec.fallback_used === true) parts.push('fallback route');
  if (typeof rec.substitution_reason === 'string' && rec.substitution_reason.trim()) {
    parts.push(`model note: ${rec.substitution_reason.trim()}`);
  }
  if (parts.length === 0) {
    const fallbackEntries = Object.entries(rec)
      .filter(([, v]) => v !== null && v !== undefined && v !== false && v !== '')
      .slice(0, 4)
      .map(([k, v]) => `${k.replace(/_/g, ' ')}: ${String(v)}`);
    return fallbackEntries.length ? fallbackEntries.join(' · ') : null;
  }
  return parts.join(' · ');
}

export function summarizeToolEventsFallback(
  toolEvents: Array<{ tool: string; status: 'running' | 'done' | 'error'; summary?: string }>,
): string {
  const completed = toolEvents.filter((t) => t.status === 'done');
  if (completed.length === 0) return 'Done.';
  const lines = completed.map((t) => (t.summary ? `- **${t.tool}**: ${t.summary}` : `- **${t.tool}**: completed`));
  return `Completed actions:\n${lines.join('\n')}`;
}
