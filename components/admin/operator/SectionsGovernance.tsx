import React, { useMemo, useState } from 'react';
import { Switch, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import {
  operatorApi,
  type OperatorAnalytics,
  type OperatorApproval,
  type OperatorAuditEntry,
  type OperatorConstitutionVersion,
  type OperatorKnowledgeItem,
  type OperatorMemoryItem,
  type OperatorModelOption,
  type OperatorPolicy,
  type OperatorProvider,
  type OperatorTool,
  type OperatorUsageRow,
  type OperatorWorker,
} from '../../../lib/api/operator';
import { timeAgo } from '../../../lib/format';
import { Text } from '../../ui/Text';
import { useToast } from '../../ui/Toast';
import { ApprovalCard } from '../../ai/AiRichCards';
import {
  ActionBtn,
  Card,
  FilterChip,
  LabeledInput,
  SectionTitle,
  sharedStyles,
  StatTile,
  StatusTag,
} from './shared';

// ── 9. Intelligence & Analytics Section ───────────────────────────────────────────────────────────

export function IntelligenceSection({
  analytics,
  usage,
  tasks,
  onReload,
}: {
  analytics: OperatorAnalytics | null;
  usage: OperatorUsageRow[];
  tasks: Array<Record<string, unknown>>;
  onReload: () => void;
}) {
  const worldEntries = Object.entries(analytics?.worlds ?? {}).sort((a, b) => b[1] - a[1]);
  const maxWorldCount = Math.max(1, ...worldEntries.map(([, n]) => n));

  const usageSummary = useMemo(() => {
    const byProvider: Record<string, { calls: number; ok: number; tokens: number; totalLatency: number; fallbacks: number }> = {};
    for (const row of usage) {
      const k = row.provider || 'unknown';
      if (!byProvider[k]) byProvider[k] = { calls: 0, ok: 0, tokens: 0, totalLatency: 0, fallbacks: 0 };
      byProvider[k].calls += 1;
      if (row.outcome === 'ok' || row.outcome === 'succeeded') byProvider[k].ok += 1;
      byProvider[k].tokens += row.total_tokens ?? 0;
      byProvider[k].totalLatency += row.latency_ms ?? 0;
      if (row.substituted || row.fallback_from_provider) byProvider[k].fallbacks += 1;
    }
    return Object.entries(byProvider);
  }, [usage]);

  const verifiedCount = tasks.filter((t) => t.verification_status === 'verified').length;

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Platform & Intelligence Analytics"
          subtitle="Verified figures queried directly from Postgres & provider usage logs"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        <View style={sharedStyles.statGrid}>
          <StatTile label="Active Members" value={analytics?.members_active ?? 0} sub={`${analytics?.members_new_7d ?? 0} new / 7d`} />
          <StatTile label="Posts (7d)" value={analytics?.posts_7d ?? 0} sub={`${analytics?.comments_7d ?? 0} replies`} />
          <StatTile label="Open Reports" value={analytics?.reports_open ?? 0} color={(analytics?.reports_open ?? 0) > 0 ? colors.warm : colors.success} />
          <StatTile label="Verified Tasks" value={`${verifiedCount}/${tasks.length}`} sub="Recent window" color={colors.success} />
        </View>
      </Card>

      {worldEntries.length > 0 ? (
        <Card>
          <SectionTitle title="World Activity Balance" subtitle="Active member interest & posts per fandom world" />
          <View style={{ gap: 8 }}>
            {worldEntries.map(([world, count]) => (
              <View key={world} style={{ gap: 4 }}>
                <View style={sharedStyles.rowBetween}>
                  <Text variant="label">{world.toUpperCase()}</Text>
                  <Text variant="caption" tone="secondary" numeric>
                    {count}
                  </Text>
                </View>
                <View style={{ height: 6, borderRadius: radius.xs, backgroundColor: colors.surface3, overflow: 'hidden' }}>
                  <View style={{ height: 6, width: `${Math.max(4, Math.round((count / maxWorldCount) * 100))}%`, backgroundColor: colors.accent }} />
                </View>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Card>
        <SectionTitle title="Provider Throughput & Fallback Transparency" />
        {usageSummary.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            No provider inference calls recorded yet.
          </Text>
        ) : (
          usageSummary.map(([provider, st]) => (
            <View key={provider} style={sharedStyles.listItem}>
              <View style={sharedStyles.rowBetween}>
                <Text variant="label">{provider.toUpperCase()}</Text>
                <Text variant="caption" tone="secondary">
                  {st.ok}/{st.calls} ok · avg {st.calls ? Math.round(st.totalLatency / st.calls) : 0}ms
                </Text>
              </View>
              <Text variant="caption" tone="tertiary">
                {st.tokens.toLocaleString()} total tokens · {st.fallbacks} fallback/substitution event(s)
              </Text>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

// ── 10. Memory & Knowledge Base Section ───────────────────────────────────────────────────────────

export function MemorySection({
  memories,
  knowledge,
  onReload,
}: {
  memories: OperatorMemoryItem[];
  knowledge: OperatorKnowledgeItem[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [memClassFilter, setMemClassFilter] = useState<string>('all');
  const [keyInput, setKeyInput] = useState('');
  const [valInput, setValInput] = useState('');
  const [memClass, setMemClass] = useState('operational');
  const [aclRole, setAclRole] = useState<'admin' | 'member'>('admin');
  const [busy, setBusy] = useState(false);

  const [kbSlug, setKbSlug] = useState('');
  const [kbTitle, setKbTitle] = useState('');
  const [kbBody, setKbBody] = useState('');
  const [kbSaving, setKbSaving] = useState(false);

  const filtered = memories.filter((m) => (memClassFilter === 'all' ? true : m.memory_class === memClassFilter));

  const saveMemory = async () => {
    if (!keyInput.trim() || !valInput.trim()) return;
    setBusy(true);
    try {
      await operatorApi.upsertMemory({
        key: keyInput.trim(),
        value: valInput.trim(),
        memory_class: memClass,
        acl_role: aclRole,
      });
      setKeyInput('');
      setValInput('');
      toast.show({ message: 'Memory item persisted with ACL & provenance', tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Save failed', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  const saveKnowledge = async () => {
    if (!kbSlug.trim() || !kbTitle.trim() || !kbBody.trim()) return;
    setKbSaving(true);
    try {
      await operatorApi.editKnowledge({ slug: kbSlug.trim(), title: kbTitle.trim(), body: kbBody.trim() });
      setKbSlug('');
      setKbTitle('');
      setKbBody('');
      toast.show({ message: 'Knowledge article updated', tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Knowledge update failed', tone: 'danger' });
    } finally {
      setKbSaving(false);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="4-Class Memory Store & ACL Boundary"
          subtitle="admin_role memories are strictly withheld from member & public replies"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['all', 'identity_policy', 'operational', 'community_context', 'episodic_history'].map((c) => (
            <FilterChip
              key={c}
              label={c === 'all' ? 'All Classes' : c.replace(/_/g, ' ')}
              active={memClassFilter === c}
              onPress={() => setMemClassFilter(c)}
            />
          ))}
        </View>

        <LabeledInput label="Memory Key" value={keyInput} onChangeText={setKeyInput} placeholder="e.g., editorial_voice_note" />
        <LabeledInput label="Value" value={valInput} onChangeText={setValInput} multiline placeholder="Fact or operating instruction..." />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {(['identity_policy', 'operational', 'community_context', 'episodic_history'] as const).map((mc) => (
            <FilterChip key={mc} label={mc.replace(/_/g, ' ')} active={memClass === mc} onPress={() => setMemClass(mc)} />
          ))}
          {(['admin', 'member'] as const).map((role) => (
            <FilterChip key={role} label={`ACL: ${role}`} active={aclRole === role} onPress={() => setAclRole(role)} />
          ))}
        </View>
        <ActionBtn label="Save Memory Entry" tone="primary" busy={busy} onPress={() => void saveMemory()} />

        <View style={{ gap: 6 }}>
          {filtered.map((m) => (
            <View key={m.id} style={sharedStyles.listItem}>
              <View style={sharedStyles.rowBetween}>
                <Text variant="label">{m.key}</Text>
                <StatusTag label={`${m.acl_role} · ${m.memory_class}`} />
              </View>
              <Text variant="caption" tone="secondary">
                {typeof m.value === 'string'
                  ? m.value
                  : m.value && typeof m.value === 'object' && 'text' in (m.value as Record<string, unknown>)
                    ? String((m.value as Record<string, unknown>).text ?? '')
                    : JSON.stringify(m.value ?? '')}
              </Text>
              <View style={sharedStyles.rowBetween}>
                <Text variant="caption" tone="tertiary">
                  {m.provenance_kind} · {timeAgo(m.updated_at)}
                </Text>
                <ActionBtn
                  label="Archive"
                  tone="danger"
                  onPress={async () => {
                    await operatorApi.deleteMemory(m.id);
                    onReload();
                  }}
                />
              </View>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <SectionTitle title="Operator Knowledge Base" subtitle="Searchable playbooks & factual guides" />
        <LabeledInput label="Slug" value={kbSlug} onChangeText={setKbSlug} placeholder="e.g., fandom-glossary" />
        <LabeledInput label="Title" value={kbTitle} onChangeText={setKbTitle} placeholder="Article title" />
        <LabeledInput label="Body (Markdown)" value={kbBody} onChangeText={setKbBody} multiline placeholder="Reference content..." />
        <ActionBtn label="Save Knowledge Article" busy={kbSaving} onPress={() => void saveKnowledge()} />

        {knowledge.map((k) => (
          <View key={k.slug} style={sharedStyles.listItem}>
            <View style={sharedStyles.rowBetween}>
              <Text variant="label">{k.title}</Text>
              <StatusTag label={`v${k.version} · ${k.visibility}`} />
            </View>
            <Text variant="caption" tone="secondary" numberOfLines={2}>
              {k.body}
            </Text>
          </View>
        ))}
      </Card>
    </View>
  );
}

// ── 11. Providers & Model Routing Section ─────────────────────────────────────────────────────────

export function ProvidersSection({
  providers,
  models,
  recentUsage,
  onReload,
}: {
  providers: OperatorProvider[];
  models: OperatorModelOption[];
  recentUsage: OperatorUsageRow[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const probe = async (provider: string, model?: string) => {
    setBusyKey(`probe:${provider}`);
    try {
      const res = await operatorApi.probeProvider(provider, model);
      toast.show({
        message: res.probe.ok
          ? `${provider.toUpperCase()} reachable (${res.probe.latencyMs}ms)`
          : `${provider.toUpperCase()} probe failed (${res.probe.status}: ${res.probe.detail || 'error'})`,
        tone: res.probe.ok ? 'success' : 'danger',
      });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Probe failed', tone: 'danger' });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Isolated AI Providers & Routing"
          subtitle="Distinct base URLs & server secrets per provider; explicit observable routing telemetry"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
      </Card>

      {providers.map((p) => {
        const modelCat = models.find((m) => m.provider === p.provider);
        return (
          <Card key={p.provider}>
            <View style={sharedStyles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text variant="titleSmall">
                  {p.label} {p.is_default ? '· PRIMARY' : ''}
                </Text>
                <Text variant="caption" tone="tertiary">
                  Active: {p.model_id} · RPM limit {p.rpm_limit ?? 60}
                </Text>
              </View>
              <Switch
                value={p.enabled}
                onValueChange={async (val) => {
                  await operatorApi.toggleProvider(p.provider, val).catch((e) =>
                    toast.show({ message: e instanceof Error ? e.message : 'Toggle failed', tone: 'danger' }),
                  );
                  onReload();
                }}
                trackColor={{ false: colors.surface3, true: colors.accent }}
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <StatusTag label={p.health} />
              <ActionBtn
                label="Live Probe"
                tone="secondary"
                busy={busyKey === `probe:${p.provider}`}
                onPress={() => void probe(p.provider, p.model_id)}
              />
              {modelCat?.models?.map((mId) => (
                <FilterChip
                  key={mId}
                  label={mId}
                  active={p.is_default && p.model_id === mId}
                  onPress={async () => {
                    await operatorApi.setActiveModel(p.provider, mId).catch((e) =>
                      toast.show({ message: e instanceof Error ? e.message : 'Switch failed', tone: 'danger' }),
                    );
                    toast.show({ message: `Set active model to ${p.provider}/${mId}`, tone: 'success' });
                    onReload();
                  }}
                />
              ))}
            </View>

            {p.last_error_detail ? (
              <Text variant="caption" style={{ color: colors.danger }}>
                Last error: {p.last_error_detail}
              </Text>
            ) : null}
          </Card>
        );
      })}

      <Card>
        <SectionTitle title="Recent Model Call Ledger" subtitle="Requested vs served telemetry & latency" />
        {recentUsage.slice(0, 15).map((u, i) => (
          <View key={`${u.created_at}-${i}`} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
            <View style={{ flex: 1 }}>
              <Text variant="label" style={{ fontSize: 12 }}>
                {u.provider.toUpperCase()} · {u.served_model || u.model || 'default'}
              </Text>
              <Text variant="caption" tone="tertiary">
                {u.latency_ms ?? 0}ms · {u.total_tokens ?? 0} tokens · {timeAgo(u.created_at)}
                {u.substituted ? ' · SUBSTITUTED' : ''}
              </Text>
            </View>
            <StatusTag label={u.outcome} />
          </View>
        ))}
      </Card>
    </View>
  );
}

// ── 12. Tools & Capabilities Registry Section ─────────────────────────────────────────────────────

export function ToolsSection({
  tools,
  onReload,
}: {
  tools: OperatorTool[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [familyFilter, setFamilyFilter] = useState<string>('all');
  const families = useMemo(() => ['all', ...Array.from(new Set(tools.map((t) => t.family))).sort()], [tools]);
  const filtered = tools.filter((t) => (familyFilter === 'all' ? true : t.family === familyFilter));

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title={`Tool Capabilities Registry (${tools.length})`}
          subtitle="Toggle tool availability & approval boundaries server-side"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {families.map((f) => (
            <FilterChip key={f} label={f} active={familyFilter === f} onPress={() => setFamilyFilter(f)} />
          ))}
        </View>
      </Card>

      {filtered.map((tool) => (
        <Card key={tool.name}>
          <View style={sharedStyles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{tool.name}</Text>
              <Text variant="caption" tone="secondary">
                {tool.description}
              </Text>
              <Text variant="caption" tone="tertiary">
                {tool.family} · {tool.read_only ? 'Read-only' : 'Mutation'} · risk: {tool.risk_class || 'automatic'} · limit:{' '}
                {tool.rate_limit_per_min ?? 30}/min
              </Text>
            </View>
            <Switch
              value={tool.enabled}
              onValueChange={async (val) => {
                await operatorApi.updateTool(tool.name, { enabled: val }).catch((e) =>
                  toast.show({ message: e instanceof Error ? e.message : 'Update failed', tone: 'danger' }),
                );
                onReload();
              }}
              trackColor={{ false: colors.surface3, true: colors.accent }}
            />
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <FilterChip
              label={tool.approval_required ? 'Approval Required: ON' : 'Approval Required: OFF'}
              active={tool.approval_required}
              onPress={async () => {
                await operatorApi.updateTool(tool.name, { approval_required: !tool.approval_required }).catch((e) =>
                  toast.show({ message: e instanceof Error ? e.message : 'Update failed', tone: 'danger' }),
                );
                onReload();
              }}
            />
          </View>
        </Card>
      ))}
    </View>
  );
}

// ── 13. Permissions, Approvals & Constitution Section ─────────────────────────────────────────────

export function PermissionsSection({
  approvals,
  policy,
  constitutions,
  onReload,
}: {
  approvals: OperatorApproval[];
  policy: OperatorPolicy | null;
  constitutions: OperatorConstitutionVersion[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [constVersion, setConstVersion] = useState('');
  const [constBody, setConstBody] = useState('');
  const [publishing, setPublishing] = useState(false);

  const pending = approvals.filter((a) => a.status === 'pending');
  const history = approvals.filter((a) => a.status !== 'pending').slice(0, 15);
  const autonomy = policy?.autonomy ?? {};

  const toggleAutonomy = async (key: string, val: boolean) => {
    try {
      await operatorApi.updatePolicy({ autonomy: { ...autonomy, [key]: val } });
      toast.show({ message: `Autonomy channel ${key} ${val ? 'enabled' : 'paused'}`, tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Policy update failed', tone: 'danger' });
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title={`Pending Human Approvals (${pending.length})`}
          subtitle="Hash-bound, expiring single-use authorizations"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        {pending.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            Zero pending approvals right now.
          </Text>
        ) : (
          pending.map((app) => (
            <ApprovalCard
              key={app.id}
              approval={app}
              busy={busyId === app.id}
              onDecide={async (id, decision, note) => {
                setBusyId(id);
                try {
                  await operatorApi.decideApproval(id, decision, note);
                  toast.show({ message: `Approval ${decision}`, tone: 'success' });
                  onReload();
                } catch (e) {
                  toast.show({ message: e instanceof Error ? e.message : 'Decision failed', tone: 'danger' });
                } finally {
                  setBusyId(null);
                }
              }}
            />
          ))
        )}
      </Card>

      <Card>
        <SectionTitle title="Global Autonomy Channels" subtitle="Control where Nari can execute autonomous replies & drafts" />
        {['member_ai', 'public_thread', 'admin_control', 'moderation', 'publishing'].map((ch) => (
          <View key={ch} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
            <Text variant="label">{ch.replace(/_/g, ' ')}</Text>
            <Switch
              value={autonomy[ch] !== false}
              onValueChange={(v) => void toggleAutonomy(ch, v)}
              trackColor={{ false: colors.surface3, true: colors.accent }}
            />
          </View>
        ))}
      </Card>

      <Card>
        <SectionTitle title="Operator Constitution" subtitle="Versioned system identity & guardrails" />
        <LabeledInput label="Version Tag" value={constVersion} onChangeText={setConstVersion} placeholder="e.g., 2.1.0" />
        <LabeledInput label="Constitution Principles" value={constBody} onChangeText={setConstBody} multiline placeholder="Append updated operating guidance..." />
        <ActionBtn
          label="Publish Constitution Version"
          tone="primary"
          busy={publishing}
          onPress={async () => {
            if (!constVersion.trim() || !constBody.trim()) return;
            setPublishing(true);
            try {
              await operatorApi.publishConstitution(constVersion.trim(), constBody.trim());
              setConstVersion('');
              setConstBody('');
              toast.show({ message: 'Constitution published', tone: 'success' });
              onReload();
            } catch (e) {
              toast.show({ message: e instanceof Error ? e.message : 'Publish failed', tone: 'danger' });
            } finally {
              setPublishing(false);
            }
          }}
        />
        {constitutions.slice(0, 4).map((v) => (
          <View key={v.id} style={sharedStyles.listItem}>
            <View style={sharedStyles.rowBetween}>
              <Text variant="label">v{v.version}</Text>
              <StatusTag label={v.is_active ? 'active' : 'archived'} />
            </View>
            <Text variant="caption" tone="secondary" numberOfLines={3}>
              {v.body}
            </Text>
          </View>
        ))}
      </Card>

      {history.length > 0 ? (
        <Card>
          <SectionTitle title="Recent Approval Decisions" />
          {history.map((a) => (
            <View key={a.id} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{a.action}</Text>
                <Text variant="caption" tone="tertiary">
                  {a.note || timeAgo(a.decided_at || a.created_at)}
                </Text>
              </View>
              <StatusTag label={a.status} />
            </View>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

// ── 14. Activity Audit Logs Section ───────────────────────────────────────────────────────────────

export function ActivityLogsSection({
  audit,
  onSearch,
}: {
  audit: OperatorAuditEntry[];
  onSearch: (filterAction: string) => void;
}) {
  const [query, setQuery] = useState('');

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Redacted Activity & Audit Logs"
          subtitle="Append-only record of operator actions, approvals, and system sweeps"
          right={<ActionBtn label="Filter / Refresh" icon="search-outline" onPress={() => onSearch(query.trim())} />}
        />
        <LabeledInput label="Filter Action Prefix" value={query} onChangeText={setQuery} placeholder="e.g., policy, tool, approval" />
      </Card>

      {audit.map((entry) => (
        <Card key={entry.id}>
          <View style={sharedStyles.rowBetween}>
            <Text variant="label" style={{ flex: 1 }}>
              {entry.action}
            </Text>
            <StatusTag label={entry.outcome} />
          </View>
          <Text variant="caption" tone="tertiary">
            {entry.actor_type} · {entry.resource_type || 'system'} · {timeAgo(entry.created_at)}
          </Text>
          {entry.details ? (
            <Text variant="caption" tone="secondary" numberOfLines={3}>
              {JSON.stringify(entry.details)}
            </Text>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

// ── 15. Settings, Emergency Stop & Worker Health Section ──────────────────────────────────────────

export function SettingsSection({
  policy,
  workers,
  onReload,
}: {
  policy: OperatorPolicy | null;
  workers: OperatorWorker[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [busyStop, setBusyStop] = useState(false);
  const [savingThresholds, setSavingThresholds] = useState(false);

  const [autoHide, setAutoHide] = useState(String(policy?.moderation?.auto_hide_confidence ?? 0.9));
  const [autoRemove, setAutoRemove] = useState(String(policy?.moderation?.auto_remove_confidence ?? 0.97));
  const [dailyCap, setDailyCap] = useState(String(policy?.notifications?.max_per_member_per_day ?? 3));

  const emergencyStopped = policy?.emergency_stop === true;

  return (
    <View style={{ gap: space.x3 }}>
      <Card danger={emergencyStopped}>
        <View style={sharedStyles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text variant="titleSmall" style={{ color: emergencyStopped ? colors.danger : colors.textPrimary }}>
              Global Emergency Stop Kill-Switch
            </Text>
            <Text variant="caption" tone="secondary">
              {emergencyStopped
                ? 'ENGAGED — Autonomous runs and unapproved mutations are blocked across every department.'
                : 'DISENGAGED — Operator autonomous workflows operate under policy & approval gates.'}
            </Text>
          </View>
          <ActionBtn
            label={emergencyStopped ? 'Resume Operations' : 'Engage Kill Switch'}
            tone={emergencyStopped ? 'primary' : 'danger'}
            busy={busyStop}
            onPress={async () => {
              setBusyStop(true);
              try {
                await operatorApi.toggleEmergencyStop(!emergencyStopped);
                toast.show({
                  message: !emergencyStopped ? 'Emergency Stop engaged immediately' : 'Emergency Stop disengaged',
                  tone: !emergencyStopped ? 'danger' : 'success',
                });
                onReload();
              } catch (e) {
                toast.show({ message: e instanceof Error ? e.message : 'Kill-switch toggle failed', tone: 'danger' });
              } finally {
                setBusyStop(false);
              }
            }}
          />
        </View>
      </Card>

      <Card>
        <SectionTitle title="Safety & Notification Caps" />
        <LabeledInput label="Auto-Hide Confidence Threshold (0–1)" value={autoHide} onChangeText={setAutoHide} keyboardType="numeric" />
        <LabeledInput label="Auto-Remove Confidence Threshold (0–1)" value={autoRemove} onChangeText={setAutoRemove} keyboardType="numeric" />
        <LabeledInput label="Max Notifications per Member / Day" value={dailyCap} onChangeText={setDailyCap} keyboardType="numeric" />
        <ActionBtn
          label="Save Policy Thresholds"
          tone="primary"
          busy={savingThresholds}
          onPress={async () => {
            setSavingThresholds(true);
            try {
              await operatorApi.updatePolicy({
                moderation: {
                  ...(policy?.moderation ?? {}),
                  auto_hide_confidence: Math.min(1, Math.max(0.5, Number(autoHide) || 0.9)),
                  auto_remove_confidence: Math.min(1, Math.max(0.5, Number(autoRemove) || 0.97)),
                },
                notifications: {
                  ...(policy?.notifications ?? {}),
                  max_per_member_per_day: Math.max(1, Math.round(Number(dailyCap) || 3)),
                },
              });
              toast.show({ message: 'Safety thresholds updated', tone: 'success' });
              onReload();
            } catch (e) {
              toast.show({ message: e instanceof Error ? e.message : 'Update failed', tone: 'danger' });
            } finally {
              setSavingThresholds(false);
            }
          }}
        />
      </Card>

      <Card>
        <SectionTitle title="Worker Health Heartbeats" right={<ActionBtn label="Refresh" onPress={onReload} />} />
        {workers.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            No worker heartbeats recorded yet.
          </Text>
        ) : (
          workers.map((w) => (
            <View key={w.worker_id} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{w.worker_id}</Text>
                <Text variant="caption" tone="tertiary">
                  v{w.version ?? '?'} · {w.tasks_processed ?? 0} processed · last seen {timeAgo(w.last_seen_at)}
                </Text>
              </View>
              <StatusTag label={w.last_error ? 'degraded' : 'healthy'} />
            </View>
          ))
        )}
      </Card>
    </View>
  );
}
