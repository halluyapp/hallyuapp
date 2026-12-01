import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../constants/theme';
import { describeTaskStage } from '../../lib/ai/parsers';
import { toUiErrorKind } from '../../lib/api/errors';
import { fetchDirectMessages, markConversationReadOnServer, sendDirectMessage, subscribeDirectMessages } from '../../lib/api/features';
import {
  operatorApi,
  type OperatorActiveModelInfo,
  type OperatorApproval,
  type OperatorConversation,
  type OperatorModelOption,
  type OperatorTask,
} from '../../lib/api/operator';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, stopVoicePlayback, voiceApi } from '../../lib/api/voice';
import { haptic, useApp, useRequireMember } from '../../lib/hooks';
import type { DirectMessage, Drama } from '../../lib/model';
import { hasAdminAccess } from '../../lib/roles';
import { AiHistorySheet } from '../ai/AiHistorySheet';
import { AiModelSelectorSheet } from '../ai/AiModelSelectorSheet';
import { ApprovalCard, TaskProgressCard } from '../ai/AiRichCards';
import { DramaPickerSheet } from '../create/pickers';
import { NariOrb } from '../nari/NariOrb';
import { Snowfall } from '../seasonal/Snowfall';
import { Screen } from '../ui/Screen';
import { ErrorState } from '../ui/States';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';
import { NariVoiceCall } from './NariVoiceCall';
import { OperatorComposer, type VoicePhase } from './OperatorComposer';
import { NariTurn, UserTurn } from './OperatorMessage';
import { OperatorWorking } from './OperatorWorking';
import { VoiceGlyph } from './VoiceBars';

const WAVE_BARS = 32;

type Suggestion = { icon: keyof typeof Ionicons.glyphMap; title: string; prompt: string; admin?: boolean };
const SUGGESTIONS: Suggestion[] = [
  { icon: 'film-outline', title: 'Find my next K-drama', prompt: 'Recommend a top-rated K-drama to start tonight' },
  { icon: 'trending-up-outline', title: "What's trending", prompt: 'What worlds and dramas are trending on Hallyu right now?' },
  { icon: 'newspaper-outline', title: 'Latest Hallyu news', prompt: 'Give me the latest verified K-drama and K-pop news' },
  { icon: 'pulse-outline', title: 'Platform pulse', prompt: 'Summarize platform pulse and open moderation reports', admin: true },
];

function greeting(name: string | null): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name.split(' ')[0]}` : part;
}

/**
 * Nari — Hallyu's AI operator, as a full-screen agent experience: streaming replies, live agent
 * status, voice notes with a waveform, and hands-free voice / video chat. Talks to the same Nari
 * DM thread and operator APIs as before; only the experience is new.
 */
export function NariOperatorScreen({ handle }: { handle: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();
  const { me, state } = useApp();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const isAdmin = hasAdminAccess(me.role);
  const peer = useMemo(
    () => Object.values(state.users).find((u) => u.handle.toLowerCase() === handle.toLowerCase()),
    [state.users, handle],
  );

  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ kind: ReturnType<typeof toUiErrorKind>; message: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<Drama | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [levels, setLevels] = useState<number[]>(() => Array(WAVE_BARS).fill(0));
  const [recordMs, setRecordMs] = useState(0);
  const [callOpen, setCallOpen] = useState(false);
  const [streamingIds, setStreamingIds] = useState<Set<string>>(new Set());
  const [awaitingSince, setAwaitingSince] = useState<number | null>(null);

  // Operator (admin) enrichments
  const [activeModel, setActiveModel] = useState<OperatorActiveModelInfo | null>(null);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [models, setModels] = useState<OperatorModelOption[]>([]);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelSwitching, setModelSwitching] = useState(false);
  const [tasks, setTasks] = useState<OperatorTask[]>([]);
  const [approvals, setApprovals] = useState<OperatorApproval[]>([]);
  const [sessions, setSessions] = useState<OperatorConversation[]>([]);
  const [cardBusy, setCardBusy] = useState<string | null>(null);

  const listRef = useRef<FlatList<DirectMessage>>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const pinnedRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const jumpAnim = useRef(new Animated.Value(0)).current;
  const recordStart = useRef(0);

  // ── Data ────────────────────────────────────────────────────────────────────────────────────
  const loadMeta = useCallback(async () => {
    if (!isAdmin) return;
    const [activeRes, statusRes] = await Promise.all([
      operatorApi.activeModel().catch(() => ({ active: null })),
      operatorApi.threadStatus().catch(() => ({ tasks: [], pending_approvals: [] })),
    ]);
    if (activeRes?.active) setActiveModel(activeRes.active);
    setTasks(statusRes.tasks ?? []);
    setApprovals(statusRes.pending_approvals ?? []);
  }, [isAdmin]);

  const loadThread = useCallback(async () => {
    if (!handle) return;
    setLoadError(null);
    try {
      const data = await fetchDirectMessages(handle);
      // Replies that arrive while you're here stream in; history renders at once.
      if (knownIds.current === null) {
        knownIds.current = new Set(data.map((m) => m.id));
      } else {
        const fresh = data.filter((m) => !knownIds.current!.has(m.id) && m.senderId !== me.id && !m.id.startsWith('local-'));
        data.forEach((m) => knownIds.current!.add(m.id));
        if (fresh.length) {
          setStreamingIds((prev) => {
            const next = new Set(prev);
            fresh.forEach((m) => next.add(m.id));
            return next;
          });
          haptic.light();
        }
      }
      setMessages((prev) => {
        const pendingLocal = prev.filter((m) => m.id.startsWith('local-'));
        return pendingLocal.length && !data.some((d) => pendingLocal.some((p) => p.body === d.body && d.senderId === me.id))
          ? [...data, ...pendingLocal]
          : data;
      });
      void markConversationReadOnServer(handle);
    } catch (err) {
      setLoadError({ kind: toUiErrorKind(err), message: err instanceof Error ? err.message : 'Unable to load Nari.' });
    } finally {
      setLoading(false);
    }
  }, [handle, me.id]);

  useEffect(() => {
    void loadThread();
    void loadMeta();
    return subscribeDirectMessages(me.id, () => {
      void loadThread();
      void loadMeta();
    });
  }, [loadThread, loadMeta, me.id]);

  // Waiting on Nari: is the newest message yours?
  const last = messages[messages.length - 1];
  const waitingOnNari = Boolean(last && last.senderId === me.id);
  useEffect(() => {
    if (!waitingOnNari) {
      setAwaitingSince(null);
      return;
    }
    setAwaitingSince((s) => s ?? Math.max(new Date(last!.createdAt).getTime(), Date.now() - 60_000));
  }, [waitingOnNari, last]);

  // While waiting (or a task runs), check every few seconds in case a realtime event is missed.
  const activeTask = useMemo(() => tasks.find((t) => describeTaskStage(t).active) ?? null, [tasks]);
  useEffect(() => {
    if (!waitingOnNari && !activeTask) return;
    const started = Date.now();
    const t: ReturnType<typeof setInterval> = setInterval(() => {
      if (Date.now() - started > 180_000) {
        clearInterval(t);
        return;
      }
      void loadThread();
      void loadMeta();
    }, 3500);
    return () => clearInterval(t);
  }, [waitingOnNari, activeTask, loadThread, loadMeta]);

  const visibleTask = useMemo(() => {
    const head = tasks[0];
    if (!head) return null;
    const stage = describeTaskStage(head);
    return stage.active || stage.failed ? head : null;
  }, [tasks]);

  // ── Scrolling ───────────────────────────────────────────────────────────────────────────────
  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  }, []);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const fromBottom = contentSize.height - contentOffset.y - layoutMeasurement.height;
    const pinned = fromBottom < 80;
    pinnedRef.current = pinned;
    if (pinned === showJump) {
      setShowJump(!pinned);
      Animated.timing(jumpAnim, { toValue: pinned ? 0 : 1, duration: 160, useNativeDriver: true }).start();
    }
  };

  // ── Actions ─────────────────────────────────────────────────────────────────────────────────
  const send = async (override?: string) => {
    const text = (override ?? draft).trim() || (attached ? `Tell me about ${attached.title}` : '');
    if (!text || sending) return;
    setSending(true);
    haptic.light();
    const optimistic: DirectMessage = {
      id: `local-${Date.now()}`,
      senderId: me.id,
      recipientId: peer?.id ?? 'nari',
      body: text,
      sharedDramaId: attached?.id,
      createdAt: new Date().toISOString(),
    };
    const prevDraft = draft;
    const prevAttached = attached;
    setMessages((prev) => [...prev, optimistic]);
    setAwaitingSince(Date.now());
    if (override === undefined) setDraft('');
    setAttached(null);
    pinnedRef.current = true;
    scrollToEnd();
    try {
      const saved = await sendDirectMessage(handle, text, { sharedDramaId: prevAttached?.id });
      knownIds.current?.add(saved.id);
      setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? saved : m)));
      if (isAdmin) setTimeout(() => void loadMeta(), 900);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      if (override === undefined && prevDraft) setDraft((cur) => cur || prevDraft);
      if (prevAttached) setAttached((cur) => cur ?? prevAttached);
      toast.show({ message: err instanceof Error ? err.message : 'Message failed to send', tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  const startVoice = () =>
    requireMember('send voice notes to Nari', async () => {
      try {
        setLevels(Array(WAVE_BARS).fill(0));
        await startVoiceNote({ onLevel: (l) => setLevels((prev) => [...prev.slice(1), l]) });
        recordStart.current = Date.now();
        setRecordMs(0);
        haptic.medium();
        setVoicePhase('recording');
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not start recording', tone: 'danger' });
      }
    });

  useEffect(() => {
    if (voicePhase !== 'recording') return;
    const t = setInterval(() => setRecordMs(Date.now() - recordStart.current), 250);
    return () => clearInterval(t);
  }, [voicePhase]);

  const sendVoice = async () => {
    if (voicePhase !== 'recording') return;
    setVoicePhase('sending');
    haptic.light();
    try {
      const clip = await stopVoiceNote();
      setAwaitingSince(Date.now());
      const result = await voiceApi.turn({ audioBase64: clip.audioBase64, mimeType: clip.mimeType });
      if (result.ok === false && result.error) throw new Error(result.error);
      await loadThread();
      if (isAdmin) void loadMeta();
      pinnedRef.current = true;
      scrollToEnd();
    } catch (err) {
      setAwaitingSince(null);
      toast.show({ message: err instanceof Error ? err.message : 'The voice note could not be sent', tone: 'danger' });
    } finally {
      setVoicePhase('idle');
    }
  };

  const cancelVoice = async () => {
    await cancelVoiceNote();
    setVoicePhase('idle');
  };

  useEffect(
    () => () => {
      void cancelVoiceNote();
      void stopVoicePlayback();
    },
    [],
  );

  const openCall = () =>
    requireMember('voice chat with Nari', async () => {
      if (voicePhase !== 'idle') await cancelVoice();
      haptic.medium();
      setCallOpen(true);
    });

  const openModels = async () => {
    if (!isAdmin) return;
    setModelSheetOpen(true);
    setModelLoading(true);
    try {
      const res = await operatorApi.models();
      if (res?.models) setModels(res.models);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not fetch model options', tone: 'danger' });
    } finally {
      setModelLoading(false);
    }
  };

  const selectModel = async (provider: string, model: string) => {
    setModelSwitching(true);
    haptic.medium();
    try {
      await operatorApi.setActiveModel(provider, model);
      toast.show({ message: `Nari now uses ${model}`, tone: 'success' });
      await loadMeta();
      setModelSheetOpen(false);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Failed to switch model', tone: 'danger' });
    } finally {
      setModelSwitching(false);
    }
  };

  const openHistory = () => {
    setHistoryOpen(true);
    if (isAdmin) operatorApi.conversations().then((r) => setSessions(r.conversations ?? [])).catch(() => {});
  };

  const withCard = async (key: string, run: () => Promise<unknown>, ok: string) => {
    setCardBusy(key);
    try {
      await run();
      haptic.success();
      toast.show({ message: ok, tone: 'success' });
      await loadMeta();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'That did not go through', tone: 'danger' });
    } finally {
      setCardBusy(null);
    }
  };

  const onStreamDone = useCallback((id: string) => {
    setStreamingIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const latestNari = useMemo(() => [...messages].reverse().find((m) => m.senderId !== me.id) ?? null, [messages, me.id]);

  // ── Render ──────────────────────────────────────────────────────────────────────────────────
  const column = wide ? { width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const } : null;
  const empty = !loading && !loadError && messages.length === 0;
  const subtitle = isAdmin && activeModel ? activeModel.label || activeModel.model_id : 'Hallyu AI operator';
  const name = me?.displayName && me.displayName.toLowerCase() !== 'guest' ? me.displayName : null;

  const renderItem = ({ item, index }: { item: DirectMessage; index: number }) => {
    if (item.senderId === me.id) return <UserTurn message={item} pending={item.id.startsWith('local-')} />;
    const prev = messages[index - 1];
    return (
      <NariTurn
        message={item}
        streaming={streamingIds.has(item.id)}
        onStreamDone={onStreamDone}
        showHeader={!prev || prev.senderId === me.id}
      />
    );
  };

  const working = awaitingSince !== null || voicePhase === 'sending';

  return (
    <Screen
      header={
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)'))}
            hitSlop={8}
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel="Back"
          >
            <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => void openModels()}
            disabled={!isAdmin}
            style={({ pressed }) => [styles.titleBtn, pressed && { backgroundColor: colors.surface2 }]}
            accessibilityRole={isAdmin ? 'button' : 'header'}
            accessibilityLabel={isAdmin ? `Nari, using ${subtitle}. Change model` : 'Nari'}
          >
            <NariOrb size={30} alive={working} />
            <View style={{ flexShrink: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="title">Nari</Text>
                {isAdmin ? <Ionicons name="chevron-down" size={14} color={colors.textSecondary} /> : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <View style={[styles.dot, { backgroundColor: working ? colors.warning : colors.live }]} />
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  {working ? 'Working…' : subtitle}
                </Text>
              </View>
            </View>
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable onPress={openHistory} hitSlop={8} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="Search and history">
            <Ionicons name="time-outline" size={21} color={colors.textPrimary} />
          </Pressable>
          <Pressable onPress={openCall} hitSlop={8} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="Start voice chat with Nari">
            <Ionicons name="call-outline" size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
      }
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {loading ? (
          <View style={styles.centerFill}>
            <ActivityIndicator color={colors.textSecondary} />
          </View>
        ) : loadError ? (
          <View style={styles.centerFill}>
            <ErrorState
              kind={loadError.kind}
              title="Couldn't reach Nari"
              body={loadError.message}
              onRetry={() => {
                setLoading(true);
                void loadThread();
              }}
            />
          </View>
        ) : empty ? (
          <View style={[styles.emptyWrap, column]}>
            <Snowfall intensity="light" />
            <NariOrb size={64} alive />
            <Text variant="headline" align="center" style={{ marginTop: space.x5 }}>
              {greeting(name)}
            </Text>
            <Text variant="body" tone="secondary" align="center" style={{ maxWidth: 320 }}>
              I'm Nari, your Hallyu AI operator. Type, send a voice note, or just talk to me.
            </Text>
            <View style={styles.suggestGrid}>
              {SUGGESTIONS.filter((s) => !s.admin || isAdmin).map((s) => (
                <Pressable
                  key={s.title}
                  onPress={() => requireMember('message Nari', () => void send(s.prompt))}
                  style={({ pressed }) => [styles.suggest, pressed && { backgroundColor: colors.surface2 }]}
                  accessibilityRole="button"
                  accessibilityLabel={s.title}
                >
                  <Ionicons name={s.icon} size={18} color={colors.accentText} />
                  <Text variant="label" numberOfLines={2}>
                    {s.title}
                  </Text>
                </Pressable>
              ))}
            </View>
            <Pressable onPress={openCall} style={styles.talkBtn} accessibilityRole="button" accessibilityLabel="Talk to Nari">
              <VoiceGlyph size={16} color={colors.canvas} />
              <Text variant="label" style={{ color: colors.canvas }}>
                Talk to Nari
              </Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ flex: 1 }}>
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              onScroll={onScroll}
              scrollEventThrottle={32}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
              contentContainerStyle={[styles.list, column]}
              onContentSizeChange={() => {
                if (pinnedRef.current) scrollToEnd(false);
              }}
              removeClippedSubviews={false}
              ListFooterComponent={
                <View style={{ gap: space.x3 }}>
                  {working ? (
                    <OperatorWorking since={awaitingSince ?? Date.now()} label={voicePhase === 'sending' ? 'Listening to your voice note' : undefined}>
                      {visibleTask ? (
                        <TaskProgressCard
                          task={visibleTask}
                          busy={cardBusy === `task:${visibleTask.id}`}
                          onCancel={(id) => void withCard(`task:${id}`, () => operatorApi.cancelTask(id, 'Cancelled from Nari'), 'Task cancelled')}
                          onRetry={(id) => void withCard(`task:${id}`, () => operatorApi.retryTask(id), 'Task re-queued')}
                        />
                      ) : null}
                    </OperatorWorking>
                  ) : visibleTask ? (
                    <TaskProgressCard
                      task={visibleTask}
                      busy={cardBusy === `task:${visibleTask.id}`}
                      onCancel={(id) => void withCard(`task:${id}`, () => operatorApi.cancelTask(id, 'Cancelled from Nari'), 'Task cancelled')}
                      onRetry={(id) => void withCard(`task:${id}`, () => operatorApi.retryTask(id), 'Task re-queued')}
                    />
                  ) : null}
                  {approvals.slice(0, 2).map((a) => (
                    <ApprovalCard
                      key={a.id}
                      approval={a}
                      busy={cardBusy === `approval:${a.id}`}
                      onDecide={(id, decision, note) =>
                        void withCard(
                          `approval:${id}`,
                          () => operatorApi.decideApproval(id, decision, note),
                          decision === 'approved' ? 'Approved and queued' : 'Rejected',
                        )
                      }
                    />
                  ))}
                </View>
              }
            />
            <Animated.View
              pointerEvents={showJump ? 'auto' : 'none'}
              style={[styles.jumpWrap, { opacity: jumpAnim, transform: [{ translateY: jumpAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}
            >
              <Pressable
                onPress={() => {
                  pinnedRef.current = true;
                  scrollToEnd();
                }}
                style={styles.jumpBtn}
                accessibilityRole="button"
                accessibilityLabel="Scroll to latest"
              >
                <Ionicons name="arrow-down" size={18} color={colors.textPrimary} />
              </Pressable>
            </Animated.View>
          </View>
        )}

        <View style={column}>
          <OperatorComposer
            value={draft}
            onChange={setDraft}
            onSend={() => requireMember('message Nari', () => void send())}
            sending={sending}
            attachment={attached}
            onAttach={() => setPickerOpen(true)}
            onRemoveAttachment={() => setAttached(null)}
            voicePhase={voicePhase}
            levels={levels}
            recordMs={recordMs}
            onStartVoice={startVoice}
            onCancelVoice={() => void cancelVoice()}
            onSendVoice={() => void sendVoice()}
            onOpenCall={openCall}
            bottomInset={insets.bottom}
          />
        </View>
      </KeyboardAvoidingView>

      <NariVoiceCall
        visible={callOpen}
        onClose={() => {
          setCallOpen(false);
          void loadThread();
        }}
        latestNari={latestNari}
        onTurnSent={() => {
          setAwaitingSince(Date.now());
          void loadThread();
        }}
      />
      <DramaPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onPick={(d) => {
          setAttached(d);
          setPickerOpen(false);
        }}
        title="Ask Nari about…"
      />
      <AiModelSelectorSheet
        visible={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        loading={modelLoading}
        switching={modelSwitching}
        canSwitchModel={isAdmin}
        activeModel={activeModel}
        availableModels={models}
        onSelect={(p, m) => void selectModel(p, m)}
      />
      <AiHistorySheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        messages={messages}
        isAdmin={isAdmin}
        conversations={sessions}
        onJumpToMessage={(i) => {
          setHistoryOpen(false);
          setTimeout(() => listRef.current?.scrollToIndex({ index: i, animated: true, viewPosition: 0.3 }), 250);
        }}
        onOpenOperator={(id) => {
          setHistoryOpen(false);
          router.push(id ? (`/operator?conversationId=${id}` as never) : ('/operator' as never));
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x1,
    paddingHorizontal: space.x2,
    paddingBottom: space.x2,
    backgroundColor: colors.canvas,
  },
  headerIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  titleBtn: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingHorizontal: space.x2, paddingVertical: 4, borderRadius: radius.md, flexShrink: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  centerFill: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.x4 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x5, gap: space.x2 },
  suggestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, justifyContent: 'center', marginTop: space.x5, maxWidth: 520 },
  suggest: {
    width: '47%',
    minHeight: 76,
    gap: space.x2,
    padding: space.x3,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.14)',
    backgroundColor: colors.surface1,
  },
  talkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginTop: space.x5,
    paddingHorizontal: space.x5,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: colors.textPrimary,
  },
  list: { paddingHorizontal: space.x4, paddingTop: space.x3, paddingBottom: space.x6, gap: space.x6 },
  jumpWrap: { position: 'absolute', bottom: space.x3, left: 0, right: 0, alignItems: 'center' },
  jumpBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.16)',
  },
});
