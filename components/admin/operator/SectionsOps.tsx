import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { colors, space } from '../../../constants/theme';
import {
  operatorApi,
  type OperatorAuditEntry,
  type OperatorDepartment,
  type OperatorOverview,
  type OperatorTask,
  type OperatorToolCallRow,
} from '../../../lib/api/operator';
import { timeAgo } from '../../../lib/format';
import { Text } from '../../ui/Text';
import { useToast } from '../../ui/Toast';
import {
  ActionBtn,
  Card,
  FilterChip,
  LabeledInput,
  SectionTitle,
  sharedStyles,
  StatTile,
  StatusTag,
  type SectionKey,
} from './shared';

// ── 1. Overview Section ───────────────────────────────────────────────────────────────────────────

export function OverviewSection({
  overview,
  onNavigate,
  onReload,
}: {
  overview: OperatorOverview | undefined;
  onNavigate: (section: SectionKey) => void;
  onReload: () => void;
}) {
  const router = useRouter();
  const counts = overview?.task_counts ?? {};
  const queuedCount = (counts.queued ?? 0) + (counts.created ?? 0) + (counts.retrying ?? 0);
  const runningCount = (counts.running ?? 0) + (counts.executing ?? 0) + (counts.leased ?? 0);
  const failedCount = (counts.failed ?? 0) + (counts.dead ?? 0) + (counts.dead_letter ?? 0);

  return (
    <View style={{ gap: space.x3 }}>
      {overview?.emergency_stop ? (
        <Card danger>
          <View style={sharedStyles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <Ionicons name="hand-left-outline" size={20} color={colors.danger} />
              <View style={{ flex: 1 }}>
                <Text variant="label" style={{ color: colors.danger }}>
                  EMERGENCY STOP ENGAGED
                </Text>
                <Text variant="caption" tone="secondary">
                  All autonomous operator mutations are paused. Disable in Settings when ready to resume live autonomy.
                </Text>
              </View>
            </View>
            <ActionBtn label="Settings" tone="danger" onPress={() => onNavigate('settings')} />
          </View>
        </Card>
      ) : null}

      {(() => {
        // A reply sweep that "completes" with no provider sends nothing, so the task counts alone
        // can look healthy during a full AI outage. Call it out plainly.
        const providers = overview?.providers ?? [];
        const usable = providers.filter((p) => p.enabled && !['unavailable', 'auth_error', 'billing_error'].includes(p.health));
        if (providers.length === 0 || usable.length > 0) return null;
        return (
          <Card danger>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Ionicons name="alert-circle" size={22} color={colors.danger} />
              <View style={{ flex: 1, gap: 4 }}>
                <Text variant="label">Nari can't reply right now</Text>
                <Text variant="caption" tone="secondary">
                  No AI provider is usable ({providers
                    .map((p) => `${p.label}: ${p.enabled ? p.health : 'disabled'}`)
                    .join(' · ')}). Tags, comments and DMs are queued but will fail until one is restored.
                </Text>
              </View>
              <ActionBtn label="Providers" tone="danger" onPress={() => onNavigate('providers')} />
            </View>
          </Card>
        );
      })()}

      <Card>
        <SectionTitle
          title="Operator Snapshot"
          subtitle={`Signed in as @${overview?.caller.handle ?? 'admin'} (${overview?.caller.role?.toUpperCase() ?? 'STAFF'})`}
          right={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <ActionBtn label="Open Workspace" tone="primary" icon="terminal-outline" onPress={() => router.push('/operator')} />
              <ActionBtn label="Refresh" tone="secondary" icon="refresh-outline" onPress={onReload} />
            </View>
          }
        />
        <View style={sharedStyles.statGrid}>
          <StatTile label="Queued / Retrying" value={queuedCount} color={colors.info} />
          <StatTile label="Running Now" value={runningCount} color={colors.info} />
          <StatTile
            label="Completed Tasks"
            value={counts.completed ?? 0}
            color={colors.success}
          />
          <StatTile
            label="Failed / Dead"
            value={failedCount}
            color={failedCount > 0 ? colors.danger : colors.success}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle
          title="Modular Departments"
          subtitle="5 autonomous specialist units"
          right={<ActionBtn label="Manage" onPress={() => onNavigate('departments')} />}
        />
        <View style={{ gap: 6 }}>
          {(overview?.departments ?? []).length === 0 ? (
            <Text variant="caption" tone="tertiary">
              No departments returned yet — tap Refresh after migration deployment.
            </Text>
          ) : (
            (overview?.departments ?? []).map((d) => (
              <View key={d.slug} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
                <View style={{ flex: 1 }}>
                  <Text variant="label">{d.name}</Text>
                  <Text variant="caption" tone="tertiary">
                    {d.slug}
                  </Text>
                </View>
                <StatusTag label={d.enabled ? d.autonomy_mode : 'disabled'} />
              </View>
            ))
          )}
        </View>
      </Card>

      <Card>
        <SectionTitle
          title="Providers & Worker Heartbeats"
          subtitle="Isolated upstream health & live worker heartbeats"
          right={<ActionBtn label="Providers" onPress={() => onNavigate('providers')} />}
        />
        <View style={{ gap: 6 }}>
          {(overview?.providers ?? []).map((p) => (
            <View key={p.provider} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">
                  {p.label} {p.is_default ? '(Primary)' : ''}
                </Text>
                <Text variant="caption" tone="tertiary">
                  {p.model_id} · {p.enabled ? 'Enabled' : 'Disabled'}
                </Text>
              </View>
              <StatusTag label={p.health} />
            </View>
          ))}
          {(overview?.workers ?? []).map((w) => (
            <View key={w.worker_id} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">Worker {w.worker_id.slice(0, 14)}</Text>
                <Text variant="caption" tone="tertiary">
                  v{w.version ?? '?'} · {w.tasks_processed ?? 0} tasks · seen {timeAgo(w.last_seen_at)}
                </Text>
              </View>
              <StatusTag label={w.last_error ? 'degraded' : 'healthy'} />
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}

// ── 2. Workspace Quick Launch & Delegation Section ────────────────────────────────────────────────

export function WorkspaceSection({ onNavigate }: { onNavigate: (s: SectionKey) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [command, setCommand] = useState('');
  const [sending, setSending] = useState(false);

  const dispatchCommand = async () => {
    const trimmed = command.trim();
    if (!trimmed) return;
    setSending(true);
    try {
      const res = await operatorApi.sendAdminMessage(trimmed);
      setCommand('');
      toast.show({ message: `Delegated task ${res.task_id.slice(0, 8)} — view in Tasks or Workspace`, tone: 'success' });
      onNavigate('tasks');
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Failed to delegate command', tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Hallyu AI Operator Workspace"
          subtitle="Dedicated 3-pane executive workspace for live plans, execution traces & undo logs"
          right={<ActionBtn label="Launch Full Workspace" tone="primary" icon="open-outline" onPress={() => router.push('/operator')} />}
        />
        <Text variant="bodySmall" tone="secondary">
          Open the full-screen Workspace for multi-session history, live step inspection, autonomous tool execution, and voice dictation — or send a quick executive command below.
        </Text>
        <LabeledInput
          label="Quick Executive Command"
          value={command}
          onChangeText={setCommand}
          placeholder="e.g., Research trending K-dramas and publish a fan poll post"
          multiline
        />
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
          <ActionBtn
            label="Send to Operator"
            tone="primary"
            icon="paper-plane"
            busy={sending}
            disabled={!command.trim()}
            onPress={() => void dispatchCommand()}
          />
        </View>
      </Card>
    </View>
  );
}

// ── 3. Tasks Section (Filterable Queue + Deep Trace Inspector + Recovery) ─────────────────────────

export function TasksSection({
  tasks,
  onReload,
}: {
  tasks: OperatorTask[];
  onReload: (statusFilter?: string) => void;
}) {
  const toast = useToast();
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<{
    task: OperatorTask | null;
    tool_calls: OperatorToolCallRow[];
    audit: OperatorAuditEntry[];
  } | null>(null);

  const filtered = tasks.filter((t) => (statusFilter === 'all' ? true : t.status === statusFilter));

  const inspectTask = async (taskId: string) => {
    if (inspectedId === taskId) {
      setInspectedId(null);
      setDetail(null);
      return;
    }
    setInspectedId(taskId);
    try {
      const res = await operatorApi.taskDetail(taskId);
      setDetail(res);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not inspect task', tone: 'danger' });
    }
  };

  const act = async (taskId: string, action: 'retry' | 'recover' | 'cancel') => {
    setBusyId(`${action}:${taskId}`);
    try {
      if (action === 'cancel') await operatorApi.cancelTask(taskId, 'Cancelled from Command Centre');
      else if (action === 'recover') await operatorApi.recoverDeadLetter(taskId);
      else await operatorApi.retryTask(taskId);
      toast.show({ message: `Task ${action} applied`, tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : `Task ${action} failed`, tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Task Durable Queue & Recovery"
          subtitle="Inspect execution plans, routing telemetry, and dead-lettered items"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={() => onReload()} />}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['all', 'queued', 'running', 'completed', 'failed', 'dead_letter', 'cancelled'].map((st) => (
            <FilterChip
              key={st}
              label={st === 'all' ? `All (${tasks.length})` : st.replace(/_/g, ' ')}
              active={statusFilter === st}
              onPress={() => setStatusFilter(st)}
            />
          ))}
        </View>
      </Card>

      {filtered.length === 0 ? (
        <Card>
          <Text variant="bodySmall" tone="tertiary" align="center">
            No tasks matching filter &ldquo;{statusFilter}&rdquo;.
          </Text>
        </Card>
      ) : (
        filtered.map((t) => {
          const isDead = t.status === 'dead' || t.status === 'dead_letter' || t.status === 'failed';
          const isActive = ['queued', 'leased', 'running', 'executing', 'planning', 'awaiting_approval'].includes(t.status);
          const open = inspectedId === t.id;
          return (
            <Card key={t.id}>
              <Pressable onPress={() => void inspectTask(t.id)} style={{ gap: 6 }}>
                <View style={sharedStyles.rowBetween}>
                  <View style={{ flex: 1 }}>
                    <Text variant="label">
                      {t.department ? t.department.replace(/_/g, ' ') : t.task_type} · p{t.priority}
                    </Text>
                    <Text variant="caption" tone="tertiary">
                      #{t.id.slice(0, 8)} · attempt {t.attempt_count}/{t.max_attempts ?? 5} · {timeAgo(t.updated_at)}
                    </Text>
                  </View>
                  <StatusTag label={t.status} />
                </View>

                {t.served_provider ? (
                  <Text variant="caption" tone="secondary">
                    Route: {(t.served_provider || t.provider || '').toUpperCase()} / {t.served_model || t.model || 'default'}
                    {t.fallback_used ? ' · fallback logged' : ''}
                    {t.verification_status ? ` · verification: ${t.verification_status}` : ''}
                  </Text>
                ) : null}

                {t.error_detail ? (
                  <Text variant="caption" style={{ color: colors.danger }}>
                    {t.error_code ? `${t.error_code}: ` : ''}
                    {t.error_detail}
                  </Text>
                ) : null}
              </Pressable>

              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <ActionBtn label={open ? 'Hide Trace' : 'Inspect Trace'} onPress={() => void inspectTask(t.id)} />
                {isActive ? (
                  <ActionBtn
                    label="Cancel"
                    tone="danger"
                    busy={busyId === `cancel:${t.id}`}
                    onPress={() => void act(t.id, 'cancel')}
                  />
                ) : null}
                {isDead ? (
                  <ActionBtn
                    label={t.dead_lettered_at ? 'Recover Dead-Letter' : 'Retry Task'}
                    tone="primary"
                    busy={busyId === `recover:${t.id}` || busyId === `retry:${t.id}`}
                    onPress={() => void act(t.id, t.dead_lettered_at ? 'recover' : 'retry')}
                  />
                ) : null}
              </View>

              {open && detail?.task?.id === t.id ? (
                <View style={{ borderTopWidth: 1, borderTopColor: colors.borderSubtle, paddingTop: space.x2, gap: 6 }}>
                  <Text variant="overline" tone="tertiary">
                    TOOL CALLS ({detail.tool_calls.length})
                  </Text>
                  {detail.tool_calls.length === 0 ? (
                    <Text variant="caption" tone="tertiary">
                      No tool calls logged for this task.
                    </Text>
                  ) : (
                    detail.tool_calls.map((tc) => (
                      <View key={tc.id} style={sharedStyles.listItem}>
                        <View style={sharedStyles.rowBetween}>
                          <Text variant="label" style={{ fontSize: 12 }}>
                            {tc.tool}
                          </Text>
                          <StatusTag label={tc.outcome} />
                        </View>
                        {tc.error_detail ? (
                          <Text variant="caption" style={{ color: colors.danger }}>
                            {tc.error_detail}
                          </Text>
                        ) : null}
                      </View>
                    ))
                  )}
                </View>
              ) : null}
            </Card>
          );
        })
      )}
    </View>
  );
}

// ── 4. Departments Section (All 5 Specialist Departments) ─────────────────────────────────────────

export function DepartmentsSection({
  departments,
  stats,
  onReload,
}: {
  departments: OperatorDepartment[];
  stats: Record<string, { total: number; failed: number; active: number }>;
  onReload: () => void;
}) {
  const toast = useToast();
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const patchDept = async (
    slug: string,
    patch: { enabled?: boolean; autonomy_mode?: 'autonomous' | 'supervised' | 'paused' },
  ) => {
    setBusySlug(slug);
    try {
      await operatorApi.updateDepartment(slug, patch);
      toast.show({ message: `Updated department ${slug}`, tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Department update failed', tone: 'danger' });
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Modular Intelligence Departments"
          subtitle="Each specialist unit owns explicit tool scopes, autonomy policy, and routing roles."
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
      </Card>

      {departments.map((dept) => {
        const s = stats[dept.slug] ?? { total: 0, failed: 0, active: 0 };
        return (
          <Card key={dept.slug}>
            <View style={sharedStyles.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="titleSmall">{dept.name}</Text>
                <Text variant="caption" tone="secondary">
                  {dept.description}
                </Text>
              </View>
              <Switch
                value={dept.enabled}
                disabled={busySlug === dept.slug}
                onValueChange={(next) => void patchDept(dept.slug, { enabled: next })}
                trackColor={{ false: colors.surface3, true: colors.accent }}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Text variant="caption" tone="tertiary">
                Tasks: {s.total} total · {s.active} active · {s.failed} failed
              </Text>
              <Text variant="caption" tone="tertiary">
                Routing: {dept.routing_role}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              <Text variant="caption" tone="secondary" style={{ marginRight: 4 }}>
                Autonomy:
              </Text>
              {(['autonomous', 'supervised', 'paused'] as const).map((mode) => (
                <FilterChip
                  key={mode}
                  label={mode}
                  active={dept.autonomy_mode === mode}
                  onPress={() => void patchDept(dept.slug, { autonomy_mode: mode })}
                />
              ))}
            </View>

            <Text variant="caption" tone="tertiary" numberOfLines={2}>
              Tools ({dept.allowed_tools?.length ?? 0}): {(dept.allowed_tools ?? []).join(', ')}
            </Text>
          </Card>
        );
      })}
    </View>
  );
}
