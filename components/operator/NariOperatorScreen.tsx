import type { FlatList as RNFlatListValue } from 'react-native';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FlatListRef<T> = RNFlatListValue<T>;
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
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../constants/theme';
import { filterMessagesByQuery } from '../../lib/ai/parsers';
import {
  NARI_DEFAULT_MODEL,
  NARI_MODELS,
  type AgentToolEvent,
  type GatewayMessage,
} from '../../lib/api/aiGateway';
import { fetchDirectMessages, markConversationReadOnServer, subscribeDirectMessages } from '../../lib/api/features';
import { pickImageAttachment } from '../../lib/api/imagePick';
import {
  clearAllNariThreads,
  deleteNariThread,
  listNariMessages,
  listNariThreads,
  renameNariThread,
  type NariChatMessage,
  type NariThread,
} from '../../lib/api/nariChat';
import {
  operatorApi,
  type OperatorActiveModelInfo,
  type OperatorConversation,
  type OperatorModelOption,
} from '../../lib/api/operator';
import {
  mergeMessagesWithBackgroundRun,
  nariBackgroundManager,
  useNariBackgroundRuns,
  type NariSeedMessage,
} from '../../lib/nariBackground';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, stopVoicePlayback, voiceApi } from '../../lib/api/voice';
import { timeAgo } from '../../lib/format';
import { haptic, useApp, useRequireMember } from '../../lib/hooks';
import type { DirectMessage, Drama } from '../../lib/model';
import { withAlpha } from '../../lib/motion';
import { hasAdminAccess } from '../../lib/roles';
import { useSeasonal } from '../../lib/seasonal';
import { AiModelSelectorSheet } from '../ai/AiModelSelectorSheet';
import { DramaPickerSheet } from '../create/pickers';
import { NariOrb } from '../nari/NariOrb';
import { Snowfall } from '../seasonal/Snowfall';
import { Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { NariVoiceCall } from './NariVoiceCall';
import { OperatorComposer, type ComposerImageAttachment, type VoicePhase } from './OperatorComposer';
import { NariTurn, UserTurn } from './OperatorMessage';
import { VoiceGlyph } from './VoiceBars';

const WAVE_BARS = 32;

type ChatUiItem = DirectMessage & {
  imageUri?: string | null;
  model?: string | null;
  liveStreaming?: boolean;
  toolEvents?: AgentToolEvent[];
};

type Suggestion = { icon: keyof typeof Ionicons.glyphMap; title: string; prompt: string; admin?: boolean };
const SUGGESTIONS: Suggestion[] = [
  { icon: 'film-outline', title: 'Latest K-drama trends', prompt: 'Research the latest trending K-dramas right now and summarize what fans are watching.' },
  { icon: 'create-outline', title: 'Research & post update', prompt: 'Research the latest verified K-drama news and publish a fresh post with a fan poll.', admin: true },
  { icon: 'newspaper-outline', title: 'Latest Hallyu news', prompt: 'Give me the latest verified K-drama and K-pop news.' },
  { icon: 'pulse-outline', title: 'Platform pulse', prompt: 'Summarize live platform analytics, trending worlds, and recent activity.', admin: true },
];

function greeting(name: string | null): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'Good evening' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  return name ? `${part}, ${name.split(' ')[0]}` : part;
}

function modelLabelFor(modelId: string | null | undefined): string | null {
  if (!modelId) return null;
  return NARI_MODELS.find((m) => m.id === modelId)?.label ?? modelId;
}

/**
 * Nari — Hallyu's AI operator & multi-chat assistant:
 * - Fast token-by-token SSE streaming across 6 verified models (Claude, GPT, Gemini) with
 *   persistent `nari_chat_threads`, Stop/Retry, Image Vision upload, and Voice Notes.
 * - Seamless Admin Ops mode (`Ops Task`) backed by live `@hallyu.ai` DMs, `operatorApi`,
 *   `TaskProgressCard`, and hash-bound `ApprovalCard`.
 */
export function NariOperatorScreen({ handle }: { handle: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();
  const { me } = useApp();
  useSeasonal();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const isAdmin = hasAdminAccess(me.role);

  // Unified Streaming Multi-Chat Agent state backed by persistent NariBackgroundManager
  const backgroundRuns = useNariBackgroundRuns();
  const initialPref = useRef(nariBackgroundManager.getPreferredView('dm'));
  const [threadId, setThreadId] = useState<string | null>(() => {
    const pref = initialPref.current;
    if (pref?.mode === 'run') return nariBackgroundManager.getRun(pref.runId)?.threadId ?? null;
    if (pref?.mode === 'thread') return pref.threadId;
    if (pref?.mode === 'new') return null;
    return nariBackgroundManager.getActiveRunForScope('dm')?.threadId ?? null;
  });
  const [activeRunId, setActiveRunId] = useState<string | null>(() => {
    const pref = initialPref.current;
    if (pref?.mode === 'run') return pref.runId;
    if (pref?.mode === 'thread') return nariBackgroundManager.getLatestRunForThread(pref.threadId)?.runId ?? null;
    if (pref?.mode === 'new') return null;
    return nariBackgroundManager.getActiveRunForScope('dm')?.runId ?? null;
  });
  const [baseMessages, setBaseMessages] = useState<ChatUiItem[]>([]);
  const [chatModel, setChatModel] = useState(NARI_DEFAULT_MODEL);
  const [threads, setThreads] = useState<NariThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);

  // Live DM thread (for Voice Call sync)
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);

  // Shared composer & attachments
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<Drama | null>(null);
  const [imageAttachment, setImageAttachment] = useState<ComposerImageAttachment | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>('idle');
  const [levels, setLevels] = useState<number[]>(() => Array(WAVE_BARS).fill(0));
  const [recordMs, setRecordMs] = useState(0);
  const [callOpen, setCallOpen] = useState(false);

  // Sheets & Drawers
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyTab, setHistoryTab] = useState<'chats' | 'search' | 'ops'>('chats');
  const [historyQuery, setHistoryQuery] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  // Admin Operator enrichment
  const [activeModel, setActiveModel] = useState<OperatorActiveModelInfo | null>(null);
  const [opModelSheetOpen, setOpModelSheetOpen] = useState(false);
  const [opModels, setOpModels] = useState<OperatorModelOption[]>([]);
  const [opModelLoading, setOpModelLoading] = useState(false);
  const [opModelSwitching, setOpModelSwitching] = useState(false);
  const [sessions, setSessions] = useState<OperatorConversation[]>([]);

  const listRef = useRef<FlatListRef<ChatUiItem>>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const pinnedRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const jumpAnim = useRef(new Animated.Value(0)).current;
  const recordStart = useRef(0);

  const activeRun = useMemo(() => {
    if (activeRunId) return backgroundRuns.find((r) => r.runId === activeRunId) ?? null;
    if (threadId) return backgroundRuns.find((r) => r.threadId === threadId) ?? null;
    return null;
  }, [activeRunId, backgroundRuns, threadId]);

  const chatMessages = useMemo<ChatUiItem[]>(() => {
    const seedBase: NariSeedMessage[] = baseMessages.map((m) => ({
      id: m.id,
      role: m.senderId === me.id ? 'user' : 'assistant',
      content: m.body,
      model: m.model,
      imageUri: m.imageUri,
      sharedDramaId: m.sharedDramaId,
      createdAt: m.createdAt,
    }));
    const merged = mergeMessagesWithBackgroundRun(seedBase, activeRun);
    return merged.map((m) => ({
      id: m.id,
      senderId: m.role === 'user' ? me.id : 'nari',
      recipientId: m.role === 'user' ? 'nari' : me.id,
      body: m.content,
      model: m.model,
      imageUri: m.imageUri,
      sharedDramaId: m.sharedDramaId,
      createdAt: m.createdAt,
      liveStreaming: m.liveStreaming,
      toolEvents: m.toolEvents,
    }));
  }, [activeRun, baseMessages, me.id]);

  const streamingMsgId = activeRun?.status === 'running' ? activeRun.assistantMessageId : null;
  const sending = activeRun?.status === 'running';

  const refreshThreads = useCallback(async () => {
    setThreadsLoading(true);
    try {
      setThreads(await listNariThreads());
    } catch {
      // ignore if guest or offline
    } finally {
      setThreadsLoading(false);
    }
  }, []);

  const loadMeta = useCallback(async () => {
    if (!isAdmin) return;
    const activeRes = await operatorApi.activeModel().catch(() => ({ active: null }));
    if (activeRes?.active) setActiveModel(activeRes.active);
  }, [isAdmin]);

  const loadDmThread = useCallback(async () => {
    if (!handle) return;
    try {
      const data = await fetchDirectMessages(handle);
      if (knownIds.current === null) {
        knownIds.current = new Set(data.map((m) => m.id));
      } else {
        data.forEach((m) => knownIds.current!.add(m.id));
      }
      setDmMessages(data);
      void markConversationReadOnServer(handle);
    } catch {
      // ignore background DM sync failures
    }
  }, [handle]);

  useEffect(() => {
    void loadDmThread();
    void loadMeta();
    void refreshThreads();
    return subscribeDirectMessages(me.id, () => {
      void loadDmThread();
      void loadMeta();
    });
  }, [loadDmThread, loadMeta, refreshThreads, me.id]);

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

  // Sync threadId & refresh thread list as background runs create threads or settle
  useEffect(() => {
    if (activeRun?.threadId && activeRun.threadId !== threadId) {
      setThreadId(activeRun.threadId);
      void refreshThreads();
    }
  }, [activeRun?.threadId, refreshThreads, threadId]);

  const lastHandledStatusRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeRun) return;
    const key = `${activeRun.runId}:${activeRun.status}`;
    if (lastHandledStatusRef.current === key) return;
    lastHandledStatusRef.current = key;
    if (activeRun.status === 'completed' || activeRun.status === 'stopped') {
      void refreshThreads();
      if (pinnedRef.current) scrollToEnd();
    } else if (activeRun.status === 'error' && activeRun.errorMessage) {
      toast.show({ message: activeRun.errorMessage, tone: 'danger' });
    }
  }, [activeRun, refreshThreads, scrollToEnd, toast]);

  // Rehydrate DB messages if returning to a preferred saved thread
  useEffect(() => {
    const pref = initialPref.current;
    if (pref?.mode !== 'thread') return;
    void listNariMessages(pref.threadId)
      .then((rows) => {
        setBaseMessages(
          rows.map((r: NariChatMessage) => ({
            id: r.id,
            senderId: r.role === 'user' ? me.id : 'nari',
            recipientId: r.role === 'user' ? 'nari' : me.id,
            body: r.content,
            model: r.model,
            createdAt: r.created_at,
          })),
        );
        scrollToEnd(false);
      })
      .catch(() => {});
  }, [me.id, scrollToEnd]);

  // ── Multi-Chat Unified Agent Actions ────────────────────────────────────────────────────────
  const startNewChat = useCallback(() => {
    // Switching to New Chat NEVER cancels an existing background Nari task.
    nariBackgroundManager.setPreferredView('dm', { mode: 'new' });
    setActiveRunId(null);
    setThreadId(null);
    setBaseMessages([]);
    setHistoryOpen(false);
    haptic.select();
  }, []);

  const openSavedThread = useCallback(
    async (thread: NariThread) => {
      // Switching to another thread NEVER cancels an existing background Nari task.
      setHistoryOpen(false);
      haptic.select();
      nariBackgroundManager.setPreferredView('dm', { mode: 'thread', threadId: thread.id });
      try {
        const rows = await listNariMessages(thread.id);
        setThreadId(thread.id);
        if (thread.model) setChatModel(thread.model);
        setBaseMessages(
          rows.map((r: NariChatMessage) => ({
            id: r.id,
            senderId: r.role === 'user' ? me.id : 'nari',
            recipientId: r.role === 'user' ? 'nari' : me.id,
            body: r.content,
            model: r.model,
            createdAt: r.created_at,
          })),
        );
        const bgRun = nariBackgroundManager.getLatestRunForThread(thread.id);
        setActiveRunId(bgRun?.runId ?? null);
        scrollToEnd(false);
      } catch (err) {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not open that chat',
          tone: 'danger',
        });
      }
    },
    [me.id, scrollToEnd, toast],
  );

  const handleUndo = useCallback(
    async (undoId: string) => {
      try {
        await operatorApi.restoreUndo(undoId);
        haptic.success();
        toast.show({ message: 'Action undone and restored', tone: 'success' });
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not undo action', tone: 'danger' });
      }
    },
    [toast],
  );

  const runChatStream = useCallback(
    (
      historyMsgs: ChatUiItem[],
      activeThreadId: string | null,
      userText: string,
      opts?: { saveUser?: boolean; image?: ComposerImageAttachment | null; sharedDrama?: Drama | null; userMsgId?: string },
    ) => {
      const saveUser = opts?.saveUser ?? true;
      const userMsgId = opts?.userMsgId ?? historyMsgs[historyMsgs.length - 1]?.id ?? `local-user-${Date.now()}`;
      const seedHistory: NariSeedMessage[] = historyMsgs.map((m) => ({
        id: m.id,
        role: m.senderId === me.id ? 'user' : 'assistant',
        content: m.body,
        model: m.model,
        imageUri: m.imageUri,
        sharedDramaId: m.sharedDramaId,
        createdAt: m.createdAt,
      }));
      const extraContext = opts?.sharedDrama
        ? `\n\n[Member attached Hallyu title: "${opts.sharedDrama.title}" (${opts.sharedDrama.year ?? ''}${opts.sharedDrama.format ? `, ${opts.sharedDrama.format}` : ''}).]`
        : '';
      const gatewayHistory: GatewayMessage[] = historyMsgs.slice(-24).map((m, idx, arr) => ({
        role: m.senderId === me.id ? 'user' : 'assistant',
        content: idx === arr.length - 1 && m.senderId === me.id ? `${m.body}${extraContext}` : m.body,
      }));

      setBaseMessages(historyMsgs);
      pinnedRef.current = true;
      scrollToEnd();

      const { runId } = nariBackgroundManager.startRun({
        scope: 'dm',
        threadId: activeThreadId,
        model: chatModel,
        history: seedHistory,
        userMessageId: userMsgId,
        userText,
        gatewayMessages: gatewayHistory,
        saveUser,
        images: opts?.image ? [{ mimeType: opts.image.mimeType, base64Data: opts.image.base64Data }] : undefined,
      });
      setActiveRunId(runId);
    },
    [chatModel, me.id, scrollToEnd],
  );

  // ── Unified Send Dispatcher ─────────────────────────────────────────────────────────────────
  const send = async (override?: string) => {
    const raw = override ?? draft;
    const text = raw.trim() || (attached ? `Tell me about ${attached.title}` : imageAttachment ? 'What is in this image?' : '');
    if (!text || sending) return;

    haptic.light();
    const prevAttached = attached;
    const prevImage = imageAttachment;
    if (override === undefined) setDraft('');
    setAttached(null);
    setImageAttachment(null);
    const userMsg: ChatUiItem = {
      id: `local-user-${Date.now()}`,
      senderId: me.id,
      recipientId: 'nari',
      body: text,
      sharedDramaId: prevAttached?.id,
      imageUri: prevImage?.uri ?? null,
      createdAt: new Date().toISOString(),
    };
    const nextHistory = [...chatMessages, userMsg];
    runChatStream(nextHistory, threadId, text, {
      saveUser: true,
      image: prevImage,
      sharedDrama: prevAttached,
      userMsgId: userMsg.id,
    });
  };

  const handleRetryLatest = useCallback(() => {
    if (sending) return;
    const lastUserIdx = chatMessages.map((m) => m.senderId === me.id).lastIndexOf(true);
    if (lastUserIdx === -1) return;
    const lastUser = chatMessages[lastUserIdx];
    const truncated = chatMessages.slice(0, lastUserIdx + 1);
    haptic.medium();
    runChatStream(truncated, threadId, lastUser.body, { saveUser: false, userMsgId: lastUser.id });
  }, [chatMessages, me.id, runChatStream, sending, threadId]);

  const handleStopStream = useCallback(() => {
    if (activeRun?.runId) {
      nariBackgroundManager.stopRun(activeRun.runId);
    }
  }, [activeRun?.runId]);

  const handleAttachImage = () =>
    requireMember('send images to Nari', async () => {
      try {
        const picked = await pickImageAttachment();
        if (picked) {
          setImageAttachment(picked);
          haptic.select();
        }
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not attach image', tone: 'danger' });
      }
    });

  // ── Voice Notes & Call ──────────────────────────────────────────────────────────────────────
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
      const res = await voiceApi.transcribe(clip.audioBase64, clip.mimeType);
      const transcript = res.transcript?.trim();
      if (!transcript) throw new Error('Could not hear speech clearly. Try again.');
      setVoicePhase('idle');
      await send(transcript);
    } catch (err) {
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
      // Only stop active audio hardware on unmount; Nari's text/agent task keeps running in the background.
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

  const openOperatorModels = async () => {
    if (!isAdmin) return;
    setModelSheetOpen(false);
    setOpModelSheetOpen(true);
    setOpModelLoading(true);
    try {
      const res = await operatorApi.models();
      if (res?.models) setOpModels(res.models);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not fetch model options', tone: 'danger' });
    } finally {
      setOpModelLoading(false);
    }
  };

  const selectOperatorModel = async (provider: string, model: string) => {
    setOpModelSwitching(true);
    haptic.medium();
    try {
      await operatorApi.setActiveModel(provider, model);
      toast.show({ message: `Global Operator route set to ${model}`, tone: 'success' });
      await loadMeta();
      setOpModelSheetOpen(false);
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Failed to switch model', tone: 'danger' });
    } finally {
      setOpModelSwitching(false);
    }
  };

  const openHistory = () => {
    setHistoryTab('chats');
    setHistoryOpen(true);
    void refreshThreads();
    if (isAdmin) operatorApi.conversations().then((r) => setSessions(r.conversations ?? [])).catch(() => {});
  };

  const activeMessages: ChatUiItem[] = chatMessages;
  const latestDmNari = useMemo(() => [...dmMessages].reverse().find((m) => m.senderId !== me.id) ?? null, [dmMessages, me.id]);
  const lastChatNariId = useMemo(() => {
    for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
      if (chatMessages[i].senderId !== me.id) return chatMessages[i].id;
    }
    return null;
  }, [chatMessages, me.id]);

  const searchMatches = useMemo(() => filterMessagesByQuery(activeMessages, historyQuery).slice(-60).reverse(), [activeMessages, historyQuery]);
  const filteredThreads = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return q ? threads.filter((t) => t.title.toLowerCase().includes(q)) : threads;
  }, [threads, historyQuery]);

  // ── Render ──────────────────────────────────────────────────────────────────────────────────
  const column = wide ? { width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const } : null;
  const empty = activeMessages.length === 0;
  const activeChatMeta = NARI_MODELS.find((m) => m.id === chatModel) ?? NARI_MODELS[0];
  const subtitle = isAdmin ? `${activeChatMeta.label} · Autonomous Staff` : activeChatMeta.label;
  const name = me?.displayName && me.displayName.toLowerCase() !== 'guest' ? me.displayName : null;
  const working = Boolean(streamingMsgId) || voicePhase === 'sending';

  const renderItem = ({ item, index }: { item: ChatUiItem; index: number }) => {
    if (item.senderId === me.id) {
      return <UserTurn message={item} pending={item.id.startsWith('local-')} imageUri={item.imageUri} />;
    }
    const prev = activeMessages[index - 1];
    return (
      <NariTurn
        message={item}
        streaming={false}
        liveStreaming={Boolean(item.liveStreaming)}
        modelLabel={modelLabelFor(item.model)}
        toolEvents={item.toolEvents}
        onUndo={isAdmin ? (undoId) => void handleUndo(undoId) : undefined}
        onStreamDone={() => {}}
        onRetry={item.id === lastChatNariId && !sending ? handleRetryLatest : undefined}
        showHeader={!prev || prev.senderId === me.id}
      />
    );
  };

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
            onPress={() => setModelSheetOpen(true)}
            style={({ pressed }) => [styles.titleBtn, pressed && { backgroundColor: colors.surface2 }]}
            accessibilityRole="button"
            accessibilityLabel={`Nari, using ${subtitle}. Switch model`}
          >
            <NariOrb size={30} alive={working} />
            <View style={{ flexShrink: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <Text variant="title">Nari</Text>
                <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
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
          <Pressable onPress={startNewChat} hitSlop={8} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="New chat">
            <Ionicons name="create-outline" size={20} color={colors.textPrimary} />
          </Pressable>
          <Pressable onPress={openHistory} hitSlop={8} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="Chats and history">
            <Ionicons name="time-outline" size={21} color={colors.textPrimary} />
          </Pressable>
          <Pressable onPress={openCall} hitSlop={8} style={styles.headerIcon} accessibilityRole="button" accessibilityLabel="Start voice chat with Nari">
            <Ionicons name="call-outline" size={20} color={colors.textPrimary} />
          </Pressable>
        </View>
      }
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {empty ? (
          <View style={[styles.emptyWrap, column]}>
            <Snowfall intensity="light" />
            <NariOrb size={64} alive />
            <Text variant="headline" align="center" style={{ marginTop: space.x5 }}>
              {greeting(name)}
            </Text>
            <Text variant="body" tone="secondary" align="center" style={{ maxWidth: 360 }}>
              {isAdmin
                ? "I'm Nari, your autonomous Hallyu AI staff. Ask me to research live K-dramas, publish posts & polls, manage DMs/comments, or clean up chats."
                : "I'm Nari, your Hallyu AI companion. Ask anything, upload a screenshot, send a voice note, or talk to me."}
            </Text>
            <View style={styles.suggestGrid}>
              {SUGGESTIONS.filter((s) => !s.admin || isAdmin).map((s) => (
                <Pressable
                  key={s.title}
                  onPress={() =>
                    requireMember('message Nari', () => {
                      void send(s.prompt);
                    })
                  }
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
              data={activeMessages}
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
              ListFooterComponent={(
                !sending &&
                activeMessages.length > 0 &&
                activeMessages[activeMessages.length - 1].senderId === me.id ? (
                  <Pressable onPress={handleRetryLatest} style={styles.unfinishedRow} accessibilityRole="button" accessibilityLabel="Retry unfinished reply">
                    <Ionicons name="refresh-outline" size={14} color={colors.accentText} />
                    <Text variant="caption" style={{ color: colors.accentText, fontWeight: '600' }}>
                      Nari did not finish replying · Tap to retry
                    </Text>
                  </Pressable>
                ) : null
              ) ?? undefined}
              removeClippedSubviews={false}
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
            streaming={Boolean(streamingMsgId)}
            onStop={handleStopStream}
            attachment={attached}
            onAttach={() => setPickerOpen(true)}
            onRemoveAttachment={() => setAttached(null)}
            imageAttachment={imageAttachment}
            onAttachImage={handleAttachImage}
            onRemoveImage={() => setImageAttachment(null)}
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
          void loadDmThread();
        }}
        latestNari={latestDmNari}
        onTurnSent={() => {
          void loadDmThread();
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

      {/* Unified 6-model switcher for all signed-in members (+ Admin link to global Operator route) */}
      <Sheet
        visible={modelSheetOpen}
        onClose={() => setModelSheetOpen(false)}
        title="Nari Models"
        subtitle="Switch intelligence for this conversation · images auto-route to Vision"
      >
        <View style={{ gap: space.x2, paddingBottom: insets.bottom + space.x4 }}>
          {NARI_MODELS.map((m) => {
            const active = m.id === chatModel;
            return (
              <Pressable
                key={m.id}
                onPress={() => {
                  setChatModel(m.id);
                  setModelSheetOpen(false);
                  haptic.select();
                  toast.show({ message: `Nari switched to ${m.label}`, tone: 'default' });
                }}
                style={[
                  styles.modelPickRow,
                  active && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.08) },
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Use ${m.label}`}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text variant="label">{m.label}</Text>
                    {m.vision ? (
                      <View style={[styles.capBadge, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
                        <Text variant="caption" style={{ fontSize: 10, color: colors.accent }}>
                          VISION
                        </Text>
                      </View>
                    ) : null}
                    {m.audio ? (
                      <View style={[styles.capBadge, { backgroundColor: withAlpha(colors.accent, 0.12) }]}>
                        <Text variant="caption" style={{ fontSize: 10, color: colors.accent }}>
                          AUDIO
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text variant="caption" tone="secondary">
                    {m.blurb}
                  </Text>
                </View>
                {active ? <Ionicons name="checkmark-circle" size={20} color={colors.accent} /> : null}
              </Pressable>
            );
          })}

          {isAdmin ? (
            <Pressable onPress={() => void openOperatorModels()} style={styles.adminRouteLink}>
              <Ionicons name="settings-outline" size={16} color={colors.textSecondary} />
              <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                Manage global Operator model & health ({activeModel?.label ?? 'Gemini default'})
              </Text>
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            </Pressable>
          ) : null}
        </View>
      </Sheet>

      <AiModelSelectorSheet
        visible={opModelSheetOpen}
        onClose={() => setOpModelSheetOpen(false)}
        loading={opModelLoading}
        switching={opModelSwitching}
        canSwitchModel={isAdmin}
        activeModel={activeModel}
        availableModels={opModels}
        onSelect={(p, m) => void selectOperatorModel(p, m)}
      />

      {/* Unified Saved Chats + Search + Operator Sessions Sheet */}
      <Sheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        detent="full"
        title="Nari Conversations"
        subtitle="Switch chats, search messages, or open Operator tasks"
        scroll={false}
      >
        <View style={{ flex: 1, gap: space.x3 }}>
          <View style={{ flexDirection: 'row', gap: space.x2, alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <TextField
                value={historyQuery}
                onChangeText={setHistoryQuery}
                placeholder="Filter chats or search messages…"
                leading="search-outline"
                autoCapitalize="none"
                autoCorrect={false}
              />
            </View>
            <Pressable onPress={startNewChat} style={[styles.newChatPill, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Start new chat">
              <Ionicons name="add" size={16} color={colors.onAccent} />
              <Text variant="caption" style={{ color: colors.onAccent, fontWeight: '700' }}>
                New
              </Text>
            </Pressable>
          </View>

          <View style={styles.tabRow}>
            <Pressable onPress={() => setHistoryTab('chats')} style={[styles.tabBtn, historyTab === 'chats' && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
              <Text variant="label" tone={historyTab === 'chats' ? 'primary' : 'secondary'}>
                Saved Chats ({filteredThreads.length})
              </Text>
            </Pressable>
            <Pressable onPress={() => setHistoryTab('search')} style={[styles.tabBtn, historyTab === 'search' && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
              <Text variant="label" tone={historyTab === 'search' ? 'primary' : 'secondary'}>
                In This Chat ({searchMatches.length})
              </Text>
            </Pressable>
            {isAdmin ? (
              <Pressable onPress={() => setHistoryTab('ops')} style={[styles.tabBtn, historyTab === 'ops' && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}>
                <Text variant="label" tone={historyTab === 'ops' ? 'primary' : 'secondary'}>
                  Ops DM ({sessions.length})
                </Text>
              </Pressable>
            ) : null}
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.x2, paddingBottom: space.x8 }}>
            {historyTab === 'chats' ? (
              threadsLoading ? (
                <ActivityIndicator color={colors.accent} style={{ paddingVertical: space.x6 }} />
              ) : filteredThreads.length === 0 ? (
                <Text variant="bodySmall" tone="tertiary" align="center" style={{ paddingVertical: space.x6 }}>
                  {historyQuery.trim() ? 'No saved chats match your filter.' : 'No saved chats yet — start typing to create one.'}
                </Text>
              ) : (
                <>
                  {threads.length > 0 ? (
                    <Pressable
                      onPress={() => {
                        const ids = threads.map((x) => x.id);
                        void clearAllNariThreads(ids)
                          .then(() => {
                            nariBackgroundManager.clearAllScopeRuns('dm');
                            setThreads([]);
                            startNewChat();
                            toast.show({ message: 'Cleared all saved chats (undoable in Admin Activity Log)', tone: 'success' });
                          })
                          .catch(() => toast.show({ message: 'Could not clear chats', tone: 'danger' }));
                      }}
                      style={styles.clearAllBtn}
                      accessibilityRole="button"
                      accessibilityLabel="Clear all saved chats"
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                      <Text variant="caption" style={{ color: colors.danger, fontWeight: '700' }}>
                        Clear All Chats ({threads.length})
                      </Text>
                    </Pressable>
                  ) : null}
                  {filteredThreads.map((t) => {
                  const isCurrent = t.id === threadId;
                  const isEditing = renamingId === t.id;
                  const isRunningInBg = backgroundRuns.some((r) => r.threadId === t.id && r.status === 'running');
                  return (
                    <View key={t.id} style={[styles.historyRow, isCurrent && { borderColor: colors.accent }]}>
                      {isEditing ? (
                        <View style={{ flex: 1, gap: space.x2 }}>
                          <TextField value={renameText} onChangeText={setRenameText} placeholder="Chat title" />
                          <View style={{ flexDirection: 'row', gap: space.x2 }}>
                            <Pressable
                              onPress={async () => {
                                const trimmed = renameText.trim();
                                if (trimmed) {
                                  await renameNariThread(t.id, trimmed).catch(() => {});
                                  setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, title: trimmed } : x)));
                                }
                                setRenamingId(null);
                              }}
                              style={[styles.smallSaveBtn, { backgroundColor: colors.accent }]}
                            >
                              <Text variant="caption" style={{ color: colors.onAccent, fontWeight: '700' }}>
                                Save
                              </Text>
                            </Pressable>
                            <Pressable onPress={() => setRenamingId(null)} style={styles.smallCancelBtn}>
                              <Text variant="caption" tone="secondary">
                                Cancel
                              </Text>
                            </Pressable>
                          </View>
                        </View>
                      ) : (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
                          <Pressable onPress={() => void openSavedThread(t)} style={{ flex: 1, gap: 2 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                                {t.title}
                              </Text>
                              {isRunningInBg ? (
                                <View style={styles.workingChip}>
                                  <ActivityIndicator size="small" color={colors.warning} />
                                  <Text variant="caption" style={{ color: colors.warning, fontWeight: '700', fontSize: 10 }}>
                                    Working
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text variant="caption" tone="tertiary">
                              {timeAgo(t.updated_at)}
                              {t.model ? ` · ${modelLabelFor(t.model)}` : ''}
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setRenamingId(t.id);
                              setRenameText(t.title);
                            }}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel="Rename chat"
                            style={{ padding: 6 }}
                          >
                            <Ionicons name="pencil-outline" size={16} color={colors.textSecondary} />
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              nariBackgroundManager.dismissThreadRuns(t.id);
                              void deleteNariThread(t.id)
                                .then(() => {
                                  setThreads((prev) => prev.filter((x) => x.id !== t.id));
                                  if (threadId === t.id) startNewChat();
                                })
                                .catch(() => toast.show({ message: 'Could not delete chat', tone: 'danger' }));
                            }}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel="Delete chat"
                            style={{ padding: 6 }}
                          >
                            <Ionicons name="trash-outline" size={16} color={colors.textTertiary} />
                          </Pressable>
                        </View>
                      )}
                    </View>
                  );
                })}
                </>
              )
            ) : historyTab === 'ops' && isAdmin ? (
              <View style={{ gap: space.x2 }}>
                <Pressable
                  onPress={() => {
                    setHistoryOpen(false);
                    router.push('/admin?section=operator' as never);
                  }}
                  style={[styles.historyRow, { borderColor: colors.accent }]}
                >
                  <Text variant="label" style={{ color: colors.accent }}>
                    Open Full Operator Command Centre
                  </Text>
                  <Text variant="caption" tone="secondary">
                    Automations, Schedules, Memory, Activity & Undo Log
                  </Text>
                </Pressable>
                {sessions.map((conv) => (
                  <Pressable
                    key={conv.id}
                    onPress={() => {
                      setHistoryOpen(false);
                      router.push(`/operator?conversationId=${conv.id}` as never);
                    }}
                    style={styles.historyRow}
                  >
                    <Text variant="label" numberOfLines={1}>
                      {conv.subject || conv.channel.replace(/_/g, ' ')}
                    </Text>
                    <Text variant="caption" tone="secondary">
                      {conv.channel}
                      {conv.member_handle ? ` · @${conv.member_handle}` : ''}
                      {conv.preferred_model ? ` · ${conv.preferred_model}` : ''}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : searchMatches.length === 0 ? (
              <Text variant="bodySmall" tone="tertiary" align="center" style={{ paddingVertical: space.x6 }}>
                {historyQuery.trim() ? 'No messages match that search.' : 'No messages yet in this chat.'}
              </Text>
            ) : (
              searchMatches.map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    setHistoryOpen(false);
                    setTimeout(() => listRef.current?.scrollToIndex({ index: m.originalIndex, animated: true, viewPosition: 0.3 }), 250);
                  }}
                  style={styles.historyRow}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="chatbubble-outline" size={13} color={colors.accent} />
                    <Text variant="caption" tone="tertiary" style={{ flex: 1 }}>
                      {timeAgo(m.createdAt)}
                    </Text>
                    <Ionicons name="return-down-forward-outline" size={14} color={colors.textTertiary} />
                  </View>
                  <Text variant="bodySmall" numberOfLines={3}>
                    {m.body}
                  </Text>
                </Pressable>
              ))
            )}
          </ScrollView>
        </View>
      </Sheet>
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
  modelPickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  modelPickRowActive: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
  },
  capBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
  },
  adminRouteLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    padding: space.x3,
    marginTop: space.x2,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  newChatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
  },
  tabRow: { flexDirection: 'row', gap: space.x2 },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  tabBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  historyRow: {
    backgroundColor: colors.surface1,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 4,
  },
  smallSaveBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  smallCancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
  },
  clearAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    backgroundColor: 'rgba(239, 68, 68, 0.08)',
  },
  workingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  unfinishedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
    marginTop: space.x2,
  },
});
