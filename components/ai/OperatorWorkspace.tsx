import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../constants/theme';
import { describeTaskStage } from '../../lib/ai/parsers';
import {
  operatorApi,
  type DepartmentSlug,
  type OperatorActiveModelInfo,
  type OperatorAuditEntry,
  type OperatorConversation,
  type OperatorMessage,
  type OperatorModelOption,
  type OperatorTask,
  type OperatorToolCallRow,
  type OperatorUndoEntry,
} from '../../lib/api/operator';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, voiceApi } from '../../lib/api/voice';
import { timeAgo } from '../../lib/format';
import { haptic, useApp, useLayout } from '../../lib/hooks';
import { withAlpha } from '../../lib/motion';
import { hasAdminAccess } from '../../lib/roles';
import { useSeasonal } from '../../lib/seasonal';
import { Markdown } from '../ui/Markdown';
import { Sheet } from '../ui/Sheet';
import { EmptyState, ErrorState } from '../ui/States';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { AiModelSelectorSheet } from './AiModelSelectorSheet';
import {
  CitationsAndLinksCard,
  TaskProgressCard,
  VoiceReplyButton,
} from './AiRichCards';

const DEPARTMENTS: Array<{ slug: DepartmentSlug | 'auto'; label: string }> = [
  { slug: 'auto', label: 'Auto Route' },
  { slug: 'entertainment_intel', label: 'Intel' },
  { slug: 'community_management', label: 'Community' },
  { slug: 'campaign_management', label: 'Campaigns' },
  { slug: 'platform_intelligence', label: 'Analytics' },
  { slug: 'administrative_ops', label: 'Admin Ops' },
];

export function OperatorWorkspace({
  initialConversationId,
  minHeight,
}: {
  initialConversationId?: string;
  minHeight?: number;
}) {
  const { width } = useLayout();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const { me } = useApp();
  useSeasonal();
  const isWide = width >= 840;
  const canSwitchModel = hasAdminAccess(me.role);

  const [conversations, setConversations] = useState<OperatorConversation[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | undefined>(initialConversationId);
  const [messages, setMessages] = useState<OperatorMessage[]>([]);
  const [threadTasks, setThreadTasks] = useState<OperatorTask[]>([]);
  const [undoEntries, setUndoEntries] = useState<OperatorUndoEntry[]>([]);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [taskDetail, setTaskDetail] = useState<{
    task: OperatorTask | null;
    tool_calls: OperatorToolCallRow[];
    audit: OperatorAuditEntry[];
  } | null>(null);

  const [department, setDepartment] = useState<DepartmentSlug | 'auto'>('auto');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<'execution' | 'undo' | 'trace'>('execution');

  const [mobileSessionsOpen, setMobileSessionsOpen] = useState(false);
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);

  const [activeModel, setActiveModel] = useState<OperatorActiveModelInfo | null>(null);
  const [availableModels, setAvailableModels] = useState<OperatorModelOption[]>([]);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelSwitching, setModelSwitching] = useState(false);
  const [voicePhase, setVoicePhase] = useState<'idle' | 'recording' | 'sending'>('idle');

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const loadWorkspace = useCallback(
    async (convId?: string) => {
      setError(null);
      try {
        const [convRes, statusRes, activeRes, undoRes] = await Promise.all([
          operatorApi.conversations(),
          operatorApi.threadStatus(convId),
          operatorApi.activeModel().catch(() => ({ active: null })),
          operatorApi.undoList(false, 25).catch(() => ({ entries: [] as OperatorUndoEntry[] })),
        ]);
        const list = convRes.conversations ?? [];
        setConversations(list);
        if (activeRes?.active) setActiveModel(activeRes.active);
        setUndoEntries(undoRes?.entries ?? []);

        const targetId =
          convId ||
          list.find((c) => c.channel === 'admin_control')?.id ||
          list[0]?.id;

        if (targetId && targetId !== selectedConvId) {
          setSelectedConvId(targetId);
        }

        if (targetId) {
          const detail = await operatorApi.conversation(targetId);
          setMessages(detail.messages ?? []);
          const tList = (detail.tasks && detail.tasks.length ? detail.tasks : statusRes.tasks) ?? [];
          setThreadTasks(tList);
          if (tList[0]?.id) setSelectedTaskId((prev) => prev || tList[0].id);
        } else {
          setMessages([]);
          setThreadTasks(statusRes.tasks ?? []);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load Operator Workspace.');
      } finally {
        setLoading(false);
      }
    },
    [selectedConvId],
  );

  useEffect(() => {
    void loadWorkspace(selectedConvId);
  }, [loadWorkspace, selectedConvId]);

  const hasActiveTasks = useMemo(
    () => threadTasks.some((t) => describeTaskStage(t).active),
    [threadTasks],
  );

  useEffect(() => {
    if (!hasActiveTasks) return;
    const interval = setInterval(() => {
      void loadWorkspace(selectedConvId);
    }, 3500);
    return () => clearInterval(interval);
  }, [hasActiveTasks, loadWorkspace, selectedConvId]);

  useEffect(() => {
    if (!selectedTaskId) {
      setTaskDetail(null);
      return;
    }
    let cancelled = false;
    operatorApi
      .taskDetail(selectedTaskId)
      .then((res) => {
        if (!cancelled) setTaskDetail(res);
      })
      .catch(() => {
        if (!cancelled) setTaskDetail(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedTaskId, threadTasks]);

  useEffect(() => () => {
    void cancelVoiceNote();
  }, []);

  const handleSend = async (overrideText?: string) => {
    const body = (overrideText ?? draft).trim();
    if (!body || sending) return;
    setSending(true);
    haptic.light();
    if (overrideText === undefined) setDraft('');
    try {
      const res = await operatorApi.sendAdminMessage(body, {
        conversationId: selectedConvId,
        department: department === 'auto' ? undefined : department,
      });
      if (res.conversation_id) setSelectedConvId(res.conversation_id);
      if (res.task_id) setSelectedTaskId(res.task_id);
      await loadWorkspace(res.conversation_id || selectedConvId);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
    } catch (err) {
      if (overrideText === undefined) setDraft(body);
      toast.show({ message: err instanceof Error ? err.message : 'Failed to send delegation', tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  const handleVoice = async () => {
    if (voicePhase === 'sending') return;
    if (voicePhase === 'idle') {
      try {
        await startVoiceNote();
        haptic.medium();
        setVoicePhase('recording');
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not start recording', tone: 'danger' });
      }
      return;
    }
    setVoicePhase('sending');
    try {
      const clip = await stopVoiceNote();
      const res = await voiceApi.transcribe(clip.audioBase64, clip.mimeType);
      if (res.transcript) {
        setDraft((prev) => (prev ? `${prev} ${res.transcript}` : res.transcript ?? ''));
        toast.show({ message: 'Transcript added to composer', tone: 'success' });
      }
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Voice transcription failed', tone: 'danger' });
    } finally {
      setVoicePhase('idle');
    }
  };

  const handleRestoreUndo = async (undoId: string) => {
    setBusyId(`undo:${undoId}`);
    try {
      await operatorApi.restoreUndo(undoId);
      haptic.success();
      toast.show({
        message: 'Action restored from undo log',
        tone: 'success',
      });
      await loadWorkspace(selectedConvId);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Restore failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelTask = async (taskId: string) => {
    setBusyId(`task:${taskId}`);
    try {
      await operatorApi.cancelTask(taskId, 'Cancelled from Operator Workspace');
      toast.show({ message: 'Task cancelled', tone: 'default' });
      await loadWorkspace(selectedConvId);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Cancel failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const handleRetryTask = async (taskId: string) => {
    setBusyId(`task:${taskId}`);
    try {
      await operatorApi.retryTask(taskId);
      toast.show({ message: 'Task re-queued', tone: 'success' });
      await loadWorkspace(selectedConvId);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Retry failed', tone: 'danger' });
    } finally {
      setBusyId(null);
    }
  };

  const openModelSelector = async () => {
    setModelSheetOpen(true);
    setModelLoading(true);
    try {
      const res = await operatorApi.models();
      setAvailableModels(res.models ?? []);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not load models', tone: 'danger' });
    } finally {
      setModelLoading(false);
    }
  };

  const handleSelectModel = async (provider: string, model: string) => {
    setModelSwitching(true);
    try {
      await operatorApi.setActiveModel(provider, model);
      toast.show({ message: `Switched model to ${provider.toUpperCase()}: ${model}`, tone: 'success' });
      const activeRes = await operatorApi.activeModel().catch(() => ({ active: null }));
      if (activeRes?.active) setActiveModel(activeRes.active);
      setModelSheetOpen(false);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Model switch failed', tone: 'danger' });
    } finally {
      setModelSwitching(false);
    }
  };

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedConvId) ?? null,
    [conversations, selectedConvId],
  );

  const inspectorTask = taskDetail?.task ?? threadTasks.find((t) => t.id === selectedTaskId) ?? threadTasks[0] ?? null;

  const renderSessionsRail = (onPicked?: () => void) => (
    <View style={styles.railInner}>
      <Pressable
        onPress={() => {
          setSelectedConvId(undefined);
          setMessages([]);
          onPicked?.();
        }}
        style={[styles.newSessionBtn, { backgroundColor: colors.accentSoft, borderColor: withAlpha(colors.accent, 0.3) }]}
      >
        <Ionicons name="add-circle-outline" size={16} color={colors.accent} />
        <Text variant="label" style={{ color: colors.accentText }}>
          New Admin Session
        </Text>
      </Pressable>

      <Text variant="overline" tone="tertiary" style={{ marginTop: space.x2 }}>
        OPERATOR THREADS
      </Text>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: space.x4 }}>
        {conversations.length === 0 ? (
          <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.x3 }}>
            No recorded sessions yet.
          </Text>
        ) : (
          conversations.map((conv) => {
            const active = conv.id === selectedConvId;
            return (
              <Pressable
                key={conv.id}
                onPress={() => {
                  setSelectedConvId(conv.id);
                  onPicked?.();
                }}
                style={[
                  styles.sessionRow,
                  active && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.08) },
                ]}
              >
                <Text variant="label" numberOfLines={1} tone={active ? 'primary' : 'secondary'}>
                  {conv.subject || conv.channel.replace(/_/g, ' ')}
                </Text>
                <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ fontSize: 11 }}>
                  {conv.channel}
                  {conv.member_handle ? ` · @${conv.member_handle}` : ''} ·{' '}
                  {conv.last_inbound_at ? timeAgo(conv.last_inbound_at) : timeAgo(conv.created_at)}
                </Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>
    </View>
  );

  const unrestoredCount = undoEntries.filter((u) => !u.restored_at).length;

  const renderInspectorPanel = () => (
    <View style={styles.inspectorInner}>
      <View style={styles.inspectorTabs}>
        {(
          [
            { key: 'execution', label: 'Execution' },
            { key: 'undo', label: `Undo Log${unrestoredCount ? ` (${unrestoredCount})` : ''}` },
            { key: 'trace', label: 'Trace' },
          ] as const
        ).map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setInspectorTab(t.key)}
            style={[
              styles.inspectorTab,
              inspectorTab === t.key && { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: withAlpha(colors.accent, 0.35) },
            ]}
          >
            <Text variant="caption" tone={inspectorTab === t.key ? 'primary' : 'secondary'} style={{ fontWeight: '700', fontSize: 11 }}>
              {t.label}
            </Text>
          </Pressable>
        ))}
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.x3, paddingBottom: space.x4 }}>
        {inspectorTab === 'undo' ? (
          undoEntries.length === 0 ? (
            <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.x4 }}>
              No reversible mutations logged yet.
            </Text>
          ) : (
            undoEntries.map((entry) => (
              <View key={entry.id} style={styles.traceRow}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text variant="label" style={{ fontSize: 12, flex: 1 }}>
                    {entry.tool_name} · {entry.entity_type}
                  </Text>
                  {entry.restored_at ? (
                    <Text variant="caption" style={{ color: colors.success, fontSize: 11, fontWeight: '700' }}>
                      RESTORED
                    </Text>
                  ) : (
                    <Pressable
                      onPress={() => void handleRestoreUndo(entry.id)}
                      disabled={busyId === `undo:${entry.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Restore ${entry.entity_type}`}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 4,
                        borderRadius: radius.xs,
                        backgroundColor: colors.accentSoft,
                      }}
                    >
                      <Text variant="caption" style={{ color: colors.accentText, fontWeight: '700', fontSize: 11 }}>
                        {busyId === `undo:${entry.id}` ? 'Restoring...' : 'Restore'}
                      </Text>
                    </Pressable>
                  )}
                </View>
                <Text variant="caption" tone="secondary" style={{ fontSize: 11 }}>
                  {entry.summary}
                </Text>
                <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
                  {timeAgo(entry.created_at)}
                </Text>
              </View>
            ))
          )
        ) : inspectorTab === 'trace' ? (
          !taskDetail || taskDetail.tool_calls.length === 0 ? (
            <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.x4 }}>
              Select a task to inspect recorded tool calls & audit entries.
            </Text>
          ) : (
            <View style={{ gap: space.x2 }}>
              {taskDetail.tool_calls.map((tc) => (
                <View key={tc.id} style={styles.traceRow}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text variant="label" style={{ fontSize: 12 }}>
                      {tc.tool}
                    </Text>
                    <Text
                      variant="caption"
                      style={{
                        color: tc.outcome === 'ok' || tc.outcome === 'succeeded' ? colors.success : colors.danger,
                        fontSize: 11,
                        fontWeight: '700',
                      }}
                    >
                      {tc.outcome.toUpperCase()}
                      {tc.duration_ms ? ` · ${tc.duration_ms}ms` : ''}
                    </Text>
                  </View>
                  {tc.error_detail ? (
                    <Text variant="caption" style={{ color: colors.danger, fontSize: 11 }}>
                      {tc.error_detail}
                    </Text>
                  ) : null}
                </View>
              ))}
            </View>
          )
        ) : inspectorTask ? (
          <View style={{ gap: space.x2 }}>
            <TaskProgressCard
              task={inspectorTask}
              onCancel={(id) => void handleCancelTask(id)}
              onRetry={(id) => void handleRetryTask(id)}
              busy={busyId === `task:${inspectorTask.id}`}
            />
            {threadTasks.length > 1 ? (
              <View style={{ gap: 4 }}>
                <Text variant="overline" tone="tertiary">
                  RECENT THREAD TASKS
                </Text>
                {threadTasks.slice(0, 6).map((t) => {
                  const st = describeTaskStage(t);
                  const active = t.id === inspectorTask.id;
                  return (
                    <Pressable
                      key={t.id}
                      onPress={() => setSelectedTaskId(t.id)}
                      style={[styles.miniTaskRow, active && { borderWidth: 1, borderColor: colors.accent }]}
                    >
                      <Text variant="caption" tone="primary" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                        {t.department ? t.department.replace(/_/g, ' ') : t.task_type}
                      </Text>
                      <Text variant="caption" tone="tertiary" style={{ fontSize: 11 }}>
                        {st.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </View>
        ) : (
          <Text variant="caption" tone="tertiary" style={{ paddingVertical: space.x4 }}>
            Delegate a task in the center workspace to monitor plans, tool calls, and verification here.
          </Text>
        )}
      </ScrollView>
    </View>
  );

  if (loading && conversations.length === 0) {
    return (
      <View style={[styles.loadingWrap, minHeight ? { minHeight } : null]}>
        <ActivityIndicator color={colors.accent} />
        <Text variant="caption" tone="secondary">
          Loading Hallyu AI Operator workspace…
        </Text>
      </View>
    );
  }

  if (error) {
    return <ErrorState title="Operator Workspace unavailable" body={error} onRetry={() => void loadWorkspace(selectedConvId)} />;
  }

  return (
    <View style={[styles.workspace, minHeight ? { minHeight } : null]}>
      {isWide ? <View style={styles.leftRail}>{renderSessionsRail()}</View> : null}

      <View style={styles.centerPane}>
        <View style={styles.workspaceHeader}>
          {!isWide ? (
            <Pressable
              onPress={() => setMobileSessionsOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Switch session"
              style={styles.headerChip}
            >
              <Ionicons name="albums-outline" size={14} color={colors.textPrimary} />
              <Text variant="caption" style={{ fontWeight: '600' }}>
                Sessions
              </Text>
            </Pressable>
          ) : null}

          <View style={{ flex: 1 }}>
            <Text variant="label" numberOfLines={1}>
              {activeConversation?.subject || 'Executive Delegation Console'}
            </Text>
            <Text variant="caption" tone="tertiary" numberOfLines={1} style={{ fontSize: 11 }}>
              {activeModel ? `${activeModel.label} (${activeModel.model_id})` : 'Provider configured in Command Centre'}
            </Text>
          </View>

          <Pressable
            onPress={() => void openModelSelector()}
            accessibilityRole="button"
            accessibilityLabel="Choose Operator model"
            style={[styles.modelChip, { backgroundColor: colors.accentSoft, borderColor: withAlpha(colors.accent, 0.3) }]}
          >
            <Ionicons name="sparkles" size={13} color={colors.accentText} />
            <Text variant="caption" style={{ color: colors.accentText, fontWeight: '700', fontSize: 11 }}>
              {activeModel?.label || 'Model'}
            </Text>
          </Pressable>

          {!isWide ? (
            <Pressable
              onPress={() => setMobileInspectorOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Open task and undo inspector"
              style={styles.headerChip}
            >
              <Ionicons
                name="layers-outline"
                size={14}
                color={colors.textPrimary}
              />
              <Text variant="caption" style={{ fontWeight: '600' }}>
                Inspector{unrestoredCount ? ` (${unrestoredCount})` : ''}
              </Text>
            </Pressable>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.deptStrip}
          contentContainerStyle={{ gap: 6, paddingHorizontal: space.x3, alignItems: 'center' }}
        >
          {DEPARTMENTS.map((dept) => {
            const active = department === dept.slug;
            return (
              <Pressable
                key={dept.slug}
                onPress={() => setDepartment(dept.slug)}
                style={[styles.deptChip, active && { backgroundColor: colors.accent, borderColor: colors.accent }]}
              >
                <Text
                  variant="caption"
                  style={{ color: active ? colors.onAccent : colors.textSecondary, fontWeight: '600', fontSize: 11 }}
                >
                  {dept.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: space.x3, gap: space.x3 }}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 ? (
            <View style={{ paddingVertical: space.x6, gap: space.x3 }}>
              <EmptyState
                icon="sparkles-outline"
                title="Hallyu AI Operator"
                body="Delegate multi-step community, research, publishing, campaign, or platform operations with live step tracking and instant Undo."
              />
              <View style={{ gap: space.x2 }}>
                {[
                  'Research trending K-drama updates and publish a fan poll post',
                  'Analyze platform pulse, community topics, and world activity today',
                  'Check recent member DMs and reply helpfully as @hallyu.ai',
                ].map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => void handleSend(prompt)}
                    style={styles.starterRow}
                  >
                    <Ionicons name="arrow-forward-circle-outline" size={16} color={colors.accentText} />
                    <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((m) => {
              const isStaff = m.direction === 'inbound' || m.author_type === 'staff';
              return (
                <View key={m.id} style={[styles.msgBlock, isStaff ? [styles.msgMine, { backgroundColor: colors.accent }] : styles.msgTheirs]}>
                  <View style={styles.msgHeader}>
                    <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
                      {isStaff ? `@${me.handle}` : 'Hallyu Operator'} · {timeAgo(m.created_at)}
                    </Text>
                    {!isStaff ? <VoiceReplyButton text={m.body} /> : null}
                  </View>
                  <Markdown source={m.body} tone={isStaff ? 'onAccent' : 'primary'} />
                  {!isStaff ? <CitationsAndLinksCard text={m.body} /> : null}
                </View>
              );
            })
          )}

          {threadTasks.length > 0 ? (
            <TaskProgressCard
              task={threadTasks[0]}
              onCancel={(id) => void handleCancelTask(id)}
              onRetry={(id) => void handleRetryTask(id)}
              busy={busyId === `task:${threadTasks[0].id}`}
            />
          ) : null}
        </ScrollView>

        <View style={[styles.composer, { paddingBottom: Math.max(insets.bottom, space.x2) }]}>
          <Pressable
            onPress={() => void handleVoice()}
            disabled={voicePhase === 'sending'}
            accessibilityRole="button"
            accessibilityLabel={voicePhase === 'recording' ? 'Stop voice dictation' : 'Dictate command'}
            style={[styles.iconCircle, voicePhase === 'recording' && { backgroundColor: 'rgba(239, 68, 68, 0.14)' }]}
          >
            <Ionicons
              name={voicePhase === 'recording' ? 'stop' : 'mic-outline'}
              size={18}
              color={voicePhase === 'recording' ? colors.danger : colors.textSecondary}
            />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Delegate operation or ask Operator…"
            placeholderTextColor={colors.textTertiary}
            multiline
            maxLength={4000}
            style={styles.input}
            onKeyPress={(e) => {
              const ev = e.nativeEvent as { key?: string; shiftKey?: boolean };
              if (ev.key === 'Enter' && !ev.shiftKey) {
                e.preventDefault?.();
                void handleSend();
              }
            }}
          />
          <Pressable
            onPress={() => void handleSend()}
            disabled={sending || !draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Delegate to Operator"
            style={[styles.sendBtn, { backgroundColor: colors.accent }, (!draft.trim() || sending) && { opacity: 0.45 }]}
          >
            {sending ? (
              <ActivityIndicator size="small" color={colors.onAccent} />
            ) : (
              <Ionicons name="paper-plane" size={16} color={colors.onAccent} />
            )}
          </Pressable>
        </View>
      </View>

      {isWide ? <View style={styles.rightInspector}>{renderInspectorPanel()}</View> : null}

      <Sheet
        visible={mobileSessionsOpen}
        onClose={() => setMobileSessionsOpen(false)}
        detent="half"
        title="Operator Sessions"
        scroll={false}
      >
        {renderSessionsRail(() => setMobileSessionsOpen(false))}
      </Sheet>

      <Sheet
        visible={mobileInspectorOpen}
        onClose={() => setMobileInspectorOpen(false)}
        detent="full"
        title="Task & Undo Inspector"
        scroll={false}
      >
        {renderInspectorPanel()}
      </Sheet>

      <AiModelSelectorSheet
        visible={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        loading={modelLoading}
        switching={modelSwitching}
        canSwitchModel={canSwitchModel}
        activeModel={activeModel}
        availableModels={availableModels}
        onSelect={(p, m) => void handleSelectModel(p, m)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    padding: space.x6,
  },
  workspace: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: colors.canvas,
  },
  leftRail: {
    width: 248,
    borderRightWidth: 1,
    borderRightColor: colors.borderSubtle,
    backgroundColor: colors.surface1,
  },
  railInner: {
    flex: 1,
    padding: space.x3,
    gap: space.x2,
  },
  newSessionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: space.x2 + 2,
    borderRadius: radius.md,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.3)',
  },
  sessionRow: {
    padding: space.x2 + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 2,
  },
  sessionRowActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
  },
  centerPane: {
    flex: 1,
    minWidth: 0,
  },
  workspaceHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2 + 2,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.surface1,
  },
  headerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.3)',
  },
  deptStrip: {
    maxHeight: 42,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
    backgroundColor: colors.canvas,
  },
  deptChip: {
    paddingHorizontal: space.x2 + 2,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  deptChipActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  starterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  msgBlock: {
    borderRadius: radius.md,
    padding: space.x3,
    gap: 6,
    maxWidth: '92%',
  },
  msgMine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.accent,
  },
  msgTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  msgHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x3,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingTop: space.x2,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.canvas,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    paddingHorizontal: space.x3,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    color: colors.textPrimary,
    fontSize: 14,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rightInspector: {
    width: 310,
    borderLeftWidth: 1,
    borderLeftColor: colors.borderSubtle,
    backgroundColor: colors.surface1,
  },
  inspectorInner: {
    flex: 1,
    padding: space.x3,
    gap: space.x3,
  },
  inspectorTabs: {
    flexDirection: 'row',
    gap: 4,
  },
  inspectorTab: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    alignItems: 'center',
  },
  inspectorTabActive: {
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.35)',
  },
  traceRow: {
    backgroundColor: colors.surface2,
    padding: space.x2 + 2,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    gap: 4,
  },
  miniTaskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
  },
  miniTaskRowActive: {
    borderWidth: 1,
    borderColor: colors.accent,
  },
});
