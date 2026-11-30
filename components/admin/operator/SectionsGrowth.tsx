import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Linking, Pressable, Switch, View } from 'react-native';
import { colors, space } from '../../../constants/theme';
import {
  operatorApi,
  type OperatorCampaign,
  type OperatorCampaignAction,
  type OperatorContentDraft,
  type OperatorModerationCase,
  type OperatorModerationQueueItem,
  type OperatorResearchItem,
  type OperatorSchedule,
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
  StatusTag,
} from './shared';

// ── 5. Campaigns Section (Deterministic Campaigns — strictly separate from consumer events) ───────

export function CampaignsSection({
  campaigns,
  actions,
  onReload,
}: {
  campaigns: OperatorCampaign[];
  actions: OperatorCampaignAction[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [objective, setObjective] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reportByCampaign, setReportByCampaign] = useState<Record<string, Record<string, unknown>>>({});
  const [scheduleTarget, setScheduleTarget] = useState<OperatorCampaign | null>(null);
  const [schedBody, setSchedBody] = useState('');
  const [schedAt, setSchedAt] = useState('');

  const handleSaveCampaign = async () => {
    if (!name.trim()) {
      toast.show({ message: 'Campaign name is required', tone: 'danger' });
      return;
    }
    setBusyId('create');
    try {
      await operatorApi.saveCampaign({
        name: name.trim(),
        kind: 'campaign',
        objective: objective.trim(),
        timezone: timezone.trim() || 'UTC',
        starts_at: startsAt.trim() || null,
        ends_at: endsAt.trim() || null,
        status: 'draft',
      });
      setName('');
      setObjective('');
      setStartsAt('');
      setEndsAt('');
      toast.show({ message: 'Deterministic campaign saved', tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Save failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleSchedulePost = async () => {
    if (!scheduleTarget || !schedBody.trim()) return;
    setBusyId(`sched:${scheduleTarget.id}`);
    try {
      await operatorApi.scheduleCampaign({
        campaign_id: scheduleTarget.id,
        expected_version: scheduleTarget.version ?? 1,
        body: schedBody.trim(),
        run_at: schedAt.trim() || new Date(Date.now() + 3600_000).toISOString(),
        timezone: scheduleTarget.timezone || 'UTC',
        count: 1,
      });
      setScheduleTarget(null);
      setSchedBody('');
      setSchedAt('');
      toast.show({ message: 'Campaign action scheduled', tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Schedule failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const loadReport = async (c: OperatorCampaign) => {
    setBusyId(`rep:${c.id}`);
    try {
      const res = await operatorApi.campaignReport(c.id);
      if (res.report) setReportByCampaign((prev) => ({ ...prev, [c.id]: res.report }));
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Report unavailable', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Deterministic Campaigns"
          subtitle="Version-locked campaign plans, post series & ballots (strictly isolated from consumer Events)"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        <LabeledInput label="Campaign Name" value={name} onChangeText={setName} placeholder="e.g., Autumn Drama Finale Watch Week" />
        <LabeledInput label="Objective" value={objective} onChangeText={setObjective} placeholder="Drive community predictions & reviews" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <LabeledInput label="IANA Timezone" value={timezone} onChangeText={setTimezone} placeholder="UTC" />
          </View>
          <View style={{ flex: 1 }}>
            <LabeledInput label="Starts At (ISO optional)" value={startsAt} onChangeText={setStartsAt} placeholder="2026-12-01T18:00:00Z" />
          </View>
        </View>
        <ActionBtn label="Create Campaign" tone="primary" busy={busyId === 'create'} onPress={() => void handleSaveCampaign()} />
      </Card>

      {scheduleTarget ? (
        <Card>
          <SectionTitle
            title={`Schedule Series Post · ${scheduleTarget.name}`}
            right={<ActionBtn label="Cancel" onPress={() => setScheduleTarget(null)} />}
          />
          <LabeledInput label="Post Content" value={schedBody} onChangeText={setSchedBody} multiline placeholder="Announcement body..." />
          <LabeledInput label="Run At (ISO 8601)" value={schedAt} onChangeText={setSchedAt} placeholder={new Date(Date.now() + 3600_000).toISOString()} />
          <ActionBtn
            label="Save Scheduled Action"
            tone="primary"
            busy={busyId === `sched:${scheduleTarget.id}`}
            onPress={() => void handleSchedulePost()}
          />
        </Card>
      ) : null}

      {campaigns.map((c) => {
        const cActions = actions.filter((a) => a.campaign_id === c.id);
        const rep = reportByCampaign[c.id];
        return (
          <Card key={c.id}>
            <View style={sharedStyles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{c.name}</Text>
                <Text variant="caption" tone="tertiary">
                  {c.kind} · v{c.version ?? 1} · {c.timezone || 'UTC'} · {timeAgo(c.created_at)}
                </Text>
              </View>
              <StatusTag label={c.status} />
            </View>
            {c.objective ? (
              <Text variant="caption" tone="secondary">
                {c.objective}
              </Text>
            ) : null}

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <ActionBtn label="Schedule Post" onPress={() => setScheduleTarget(c)} />
              <ActionBtn label="Report" busy={busyId === `rep:${c.id}`} onPress={() => void loadReport(c)} />
              {c.status !== 'completed' && c.status !== 'cancelled' ? (
                <ActionBtn
                  label="Complete"
                  onPress={async () => {
                    await operatorApi.finishCampaign(c.id, c.version ?? 1, false).catch((e) =>
                      toast.show({ message: e instanceof Error ? e.message : 'Failed', tone: 'danger' }),
                    );
                    onReload();
                  }}
                />
              ) : null}
            </View>

            {cActions.length > 0 ? (
              <View style={{ gap: 4 }}>
                {cActions.map((act) => (
                  <View key={act.id} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
                    <Text variant="caption" tone="secondary" style={{ flex: 1 }} numberOfLines={1}>
                      {act.kind} · {new Date(act.run_at).toLocaleString()}
                    </Text>
                    <StatusTag label={act.status} />
                    {act.status === 'scheduled' ? (
                      <ActionBtn
                        label="Cancel"
                        tone="danger"
                        onPress={async () => {
                          await operatorApi.cancelCampaignAction(act.id);
                          onReload();
                        }}
                      />
                    ) : null}
                  </View>
                ))}
              </View>
            ) : null}

            {rep ? (
              <View style={sharedStyles.listItem}>
                <Text variant="caption" tone="secondary">
                  Report Metrics: {JSON.stringify(rep).slice(0, 260)}
                </Text>
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

// ── 6. Content Studio Section ─────────────────────────────────────────────────────────────────────

export function ContentStudioSection({
  drafts,
  published,
  onReload,
}: {
  drafts: OperatorContentDraft[];
  published: Array<Record<string, unknown>>;
  onReload: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [world, setWorld] = useState('kdrama');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreateDraft = async () => {
    if (!body.trim()) {
      toast.show({ message: 'Draft body is required', tone: 'danger' });
      return;
    }
    setBusyId('save');
    try {
      await operatorApi.saveDraft({ title: title.trim() || undefined, body: body.trim(), world });
      setTitle('');
      setBody('');
      toast.show({ message: 'Draft saved to Content Studio', tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Save failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="AI Content Studio"
          subtitle="Create, review, and publish verified editorial drafts as @hallyu.ai"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        <LabeledInput label="Title (optional)" value={title} onChangeText={setTitle} placeholder="Weekly K-Drama Premiere Brief" />
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          {['kdrama', 'kpop', 'cdrama', 'anime', 'kbeauty', 'var'].map((w) => (
            <FilterChip key={w} label={w.toUpperCase()} active={world === w} onPress={() => setWorld(w)} />
          ))}
        </View>
        <LabeledInput label="Post Body" value={body} onChangeText={setBody} multiline placeholder="Write or paste AI-prepared editorial..." />
        <ActionBtn label="Save Draft" tone="primary" busy={busyId === 'save'} onPress={() => void handleCreateDraft()} />
      </Card>

      {drafts.map((d) => (
        <Card key={d.id}>
          <View style={sharedStyles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text variant="label">{d.title || 'Untitled Draft'}</Text>
              <Text variant="caption" tone="tertiary">
                {d.world || 'general'} · {d.post_type} · {timeAgo(d.updated_at)}
              </Text>
            </View>
            <StatusTag label={d.status} />
          </View>
          <Text variant="bodySmall" tone="secondary" numberOfLines={4}>
            {d.body}
          </Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {d.status !== 'published' ? (
              <ActionBtn
                label="Publish to Feed"
                tone="primary"
                busy={busyId === `pub:${d.id}`}
                onPress={async () => {
                  setBusyId(`pub:${d.id}`);
                  try {
                    const res = await operatorApi.publishDraft(d.id);
                    toast.show({ message: `Published live post ${res.post_id.slice(0, 8)}`, tone: 'success' });
                    onReload();
                  } catch (e) {
                    toast.show({ message: e instanceof Error ? e.message : 'Publish failed', tone: 'danger' });
                  } finally {
                    setBusyId(null);
                  }
                }}
              />
            ) : d.published_post_id ? (
              <ActionBtn label="Open Post" onPress={() => router.push(`/post/${d.published_post_id}` as never)} />
            ) : null}
            <ActionBtn
              label="Delete"
              tone="danger"
              busy={busyId === `del:${d.id}`}
              onPress={async () => {
                setBusyId(`del:${d.id}`);
                await operatorApi.deleteDraft(d.id).catch(() => {});
                setBusyId(null);
                onReload();
              }}
            />
          </View>
        </Card>
      ))}

      {published.length > 0 ? (
        <Card>
          <SectionTitle title="Recently Published by @hallyu.ai" />
          {published.slice(0, 8).map((p) => (
            <Pressable
              key={String(p.id)}
              onPress={() => router.push(`/post/${String(p.id)}` as never)}
              style={sharedStyles.listItem}
            >
              <Text variant="label" numberOfLines={1}>
                {String(p.title || p.body || 'Untitled').slice(0, 80)}
              </Text>
              <Text variant="caption" tone="tertiary">
                {String(p.world || 'general')} · {timeAgo(String(p.created_at))}
              </Text>
            </Pressable>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

// ── 7. Community & Moderation Section ─────────────────────────────────────────────────────────────

export function CommunitySection({
  queue,
  cases,
  onReload,
}: {
  queue: OperatorModerationQueueItem[];
  cases: OperatorModerationCase[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const act = async (targetType: string, targetId: string, modAction: 'hide' | 'remove' | 'restore') => {
    setBusyId(`${modAction}:${targetId}`);
    try {
      await operatorApi.decideModeration({
        target_type: targetType,
        target_id: targetId,
        mod_action: modAction,
        reason: `Staff moderation action (${modAction}) from Command Centre`,
      });
      toast.show({ message: `Moderation action ${modAction} applied`, tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Moderation failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Live Moderation Queue"
          subtitle={`${queue.length} open report(s) requiring inspection`}
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        {queue.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            Report queue is clean.
          </Text>
        ) : (
          queue.map((item, idx) => {
            const targetId = String(item.target_id || item.report_id || idx);
            const targetType = String(item.target_type || 'post');
            return (
              <View key={targetId} style={sharedStyles.listItem}>
                <View style={sharedStyles.rowBetween}>
                  <Text variant="label">
                    {targetType.toUpperCase()} · {String(item.reason || 'Report')}
                  </Text>
                  {item.created_at ? <Text variant="caption" tone="tertiary">{timeAgo(String(item.created_at))}</Text> : null}
                </View>
                {item.target_excerpt ? (
                  <Text variant="caption" tone="secondary" numberOfLines={3}>
                    {String(item.target_excerpt)}
                  </Text>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <ActionBtn
                    label="Hide"
                    busy={busyId === `hide:${targetId}`}
                    onPress={() => void act(targetType, targetId, 'hide')}
                  />
                  <ActionBtn
                    label="Remove"
                    tone="danger"
                    busy={busyId === `remove:${targetId}`}
                    onPress={() => void act(targetType, targetId, 'remove')}
                  />
                </View>
              </View>
            );
          })
        )}
      </Card>

      <Card>
        <SectionTitle title="Recent Operator Moderation Cases" subtitle="Audited decisions & appeal states" />
        {cases.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            No operator moderation cases logged yet.
          </Text>
        ) : (
          cases.slice(0, 15).map((c) => (
            <View key={c.id} style={sharedStyles.listItem}>
              <View style={sharedStyles.rowBetween}>
                <Text variant="label">
                  {c.target_type} · {c.rule_code}
                </Text>
                <StatusTag label={c.decision} />
              </View>
              <Text variant="caption" tone="secondary">
                {c.rule_text}
              </Text>
            </View>
          ))
        )}
      </Card>
    </View>
  );
}

// ── 8. Automations & Research Digests Section ─────────────────────────────────────────────────────

export function AutomationsSection({
  schedules,
  research,
  onReload,
}: {
  schedules: OperatorSchedule[];
  research: OperatorResearchItem[];
  onReload: () => void;
}) {
  const toast = useToast();
  const [topic, setTopic] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const runResearch = async () => {
    setBusyId('research');
    try {
      const res = await operatorApi.runResearch(topic.trim() || 'Trending K-drama, C-drama & anime releases');
      setTopic('');
      toast.show({ message: `Research task queued (${res.task_id.slice(0, 8)})`, tone: 'success' });
      onReload();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Research dispatch failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <View style={{ gap: space.x3 }}>
      <Card>
        <SectionTitle
          title="Recurring Schedules"
          subtitle="pg_cron ticks trigger enabled schedules idempotently"
          right={<ActionBtn label="Refresh" icon="refresh-outline" onPress={onReload} />}
        />
        {schedules.length === 0 ? (
          <Text variant="caption" tone="tertiary">
            No schedules configured.
          </Text>
        ) : (
          schedules.map((s) => (
            <View key={s.name} style={[sharedStyles.listItem, sharedStyles.rowBetween]}>
              <View style={{ flex: 1 }}>
                <Text variant="label">{s.label || s.name}</Text>
                <Text variant="caption" tone="tertiary">
                  {s.task_type} · every {s.interval_seconds ?? s.cadence_seconds ?? 3600}s · next{' '}
                  {s.next_run_at ? timeAgo(s.next_run_at) : 'unscheduled'}
                </Text>
              </View>
              <Switch
                value={s.enabled}
                onValueChange={async (val) => {
                  await operatorApi.toggleSchedule(s.name, val).catch((e) =>
                    toast.show({ message: e instanceof Error ? e.message : 'Toggle failed', tone: 'danger' }),
                  );
                  onReload();
                }}
                trackColor={{ false: colors.surface3, true: colors.accent }}
              />
            </View>
          ))
        )}
      </Card>

      <Card>
        <SectionTitle title="Entertainment Intelligence Research" subtitle="Source-grounded & rumor-labeled facts" />
        <LabeledInput
          label="Trigger Fresh Research Brief"
          value={topic}
          onChangeText={setTopic}
          placeholder="e.g., Upcoming Netflix K-drama renewals or OST announcements"
        />
        <ActionBtn label="Queue Research Brief" tone="primary" busy={busyId === 'research'} onPress={() => void runResearch()} />

        <View style={{ gap: 8 }}>
          {research.slice(0, 12).map((r) => (
            <View key={r.id} style={sharedStyles.listItem}>
              <View style={sharedStyles.rowBetween}>
                <Text variant="label" style={{ flex: 1 }}>
                  {r.headline}
                </Text>
                <StatusTag label={r.verification} />
              </View>
              {r.summary ? (
                <Text variant="caption" tone="secondary" numberOfLines={3}>
                  {r.summary}
                </Text>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {r.source_url ? (
                  <Pressable onPress={() => void Linking.openURL(r.source_url!).catch(() => {})}>
                    <Text variant="caption" style={{ color: colors.accentText, textDecorationLine: 'underline' }}>
                      {r.source_name || 'Open source'}
                    </Text>
                  </Pressable>
                ) : null}
                {(['verified', 'rumor', 'disputed'] as const).map((ver) => (
                  <FilterChip
                    key={ver}
                    label={ver}
                    active={r.verification === ver}
                    onPress={async () => {
                      await operatorApi.updateResearchVerification(r.id, ver);
                      onReload();
                    }}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}
