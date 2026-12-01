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
import { describeTaskStage, filterMessagesByQuery } from '../../lib/ai/parsers';
import {
  GatewayError,
  NARI_DEFAULT_MODEL,
  NARI_MODELS,
  gatewayChatStream,
  type GatewayMessage,
} from '../../lib/api/aiGateway';
import { toUiErrorKind } from '../../lib/api/errors';
import { fetchDirectMessages, markConversationReadOnServer, sendDirectMessage, subscribeDirectMessages } from '../../lib/api/features';
import { pickImageAttachment } from '../../lib/api/imagePick';
import {
  createNariThread,
  deleteNariThread,
  listNariMessages,
  listNariThreads,
  renameNariThread,
  saveNariMessage,
  type NariChatMessage,
  type NariThread,
} from '../../lib/api/nariChat';
import { buildNariSystemPrompt, fetchNariIdentity, type NariIdentity } from '../../lib/api/nariIdentity';
import {
  operatorApi,
  type OperatorActiveModelInfo,
  type OperatorApproval,
  type OperatorConversation,
  type OperatorModelOption,
  type OperatorTask,
} from '../../lib/api/operator';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, stopVoicePlayback, voiceApi } from '../../lib/api/voice';
import { timeAgo } from '../../lib/format';
import { haptic, useApp, useRequireMember } from '../../lib/hooks';
import type { DirectMessage, Drama } from '../../lib/model';
import { hasAdminAccess } from '../../lib/roles';
import { AiModelSelectorSheet } from '../ai/AiModelSelectorSheet';
import { ApprovalCard, TaskProgressCard } from '../ai/AiRichCards';
import { DramaPickerSheet } from '../create/pickers';
import { NariOrb } from '../nari/NariOrb';
import { Snowfall } from '../seasonal/Snowfall';
import { Screen } from '../ui/Screen';
import { Sheet } from '../ui/Sheet';
import { ErrorState } from '../ui/States';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';
import { useToast } from '../ui/Toast';
import { NariVoiceCall } from './NariVoiceCall';
import { OperatorComposer, type ComposerImageAttachment, type VoicePhase } from './OperatorComposer';
import { NariTurn, UserTurn } from './OperatorMessage';
import { OperatorWorking } from './OperatorWorking';
import { VoiceGlyph } from './VoiceBars';

const WAVE_BARS = 32;

type ChatUiItem = DirectMessage & {
  imageUri?: string | null;
  model?: string | null;
  liveStreaming?: boolean;
};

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
  const { me, state } = useApp();
  const { width } = useWindowDimensions();
  const wide = width >= 820;
  const isAdmin = hasAdminAccess(me.role);
  const peer = useMemo(
    () => Object.values(state.users).find((u) => u.handle.toLowerCase() === handle.toLowerCase()),
    [state.users, handle],
  );

  // Mode: 'chat' uses fast SSE streaming + nari_chat_threads; 'ops' uses DM + Operator Worker tasks (admin)
  const [opsMode, setOpsMode] = useState(false);

  // Streaming Multi-Chat state
  const [threadId, setThreadId] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<ChatUiItem[]>([]);
  const [chatModel, setChatModel] = useState(NARI_DEFAULT_MODEL);
  const [threads, setThreads] = useState<NariThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [streamingMsgId, setStreamingMsgId] = useState<string | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatMessagesRef = useRef<ChatUiItem[]>([]);
  const identityRef = useRef<NariIdentity | null>(null);

  // Live DM / Ops state
  const [dmMessages, setDmMessages] = useState<DirectMessage[]>([]);
  const [dmLoading, setDmLoading] = useState(true);
  const [dmLoadError, setDmLoadError] = useState<{ kind: ReturnType<typeof toUiErrorKind>; message: string } | null>(null);
  const [streamingDmIds, setStreamingDmIds] = useState<Set<string>>(new Set());
  const [awaitingSince, setAwaitingSince] = useState<number | null>(null);

  // Shared composer & attachments
  const [draft, setDraft] = useState('');
  const [attached, setAttached] = useState<Drama | null>(null);
  const [imageAttachment, setImageAttachment] = useState<ComposerImageAttachment | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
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
  const [tasks, setTasks] = useState<OperatorTask[]>([]);
  const [approvals, setApprovals] = useState<OperatorApproval[]>([]);
  const [sessions, setSessions] = useState<OperatorConversation[]>([]);
  const [cardBusy, setCardBusy] = useState<string | null>(null);

  const listRef = useRef<FlatList<ChatUiItem>>(null);
  const knownIds = useRef<Set<string> | null>(null);
  const pinnedRef = useRef(true);
  const [showJump, setShowJump] = useState(false);
  const jumpAnim = useRef(new Animated.Value(0)).current;
  const recordStart = useRef(0);

  useEffect(() => {
    chatMessagesRef.current = chatMessages;
  }, [chatMessages]);

  useEffect(() => {
    void fetchNariIdentity().then((identity) => {
      identityRef.current = identity;
    });
  }, []);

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

  // ── DM / Ops Data ───────────────────────────────────────────────────────────────────────────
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

  const loadDmThread = useCallback(async () => {
    if (!handle) return;
    setDmLoadError(null);
    try {
      const data = await fetchDirectMessages(handle);
      if (knownIds.current === null) {
        knownIds.current = new Set(data.map((m) => m.id));
      } else {
        const fresh = data.filter((m) => !knownIds.current!.has(m.id) && m.senderId !== me.id && !m.id.startsWith('local-'));
        data.forEach((m) => knownIds.current!.add(m.id));
        if (fresh.length) {
          setStreamingDmIds((prev) => {
            const next = new Set(prev);
            fresh.forEach((m) => next.add(m.id));
            return next;
          });
          haptic.light();
        }
      }
      setDmMessages((prev) => {
        const pendingLocal = prev.filter((m) => m.id.startsWith('local-'));
        return pendingLocal.length && !data.some((d) => pendingLocal.some((p) => p.body === d.body && d.senderId === me.id))
          ? [...data, ...pendingLocal]
          : data;
      });
      void markConversationReadOnServer(handle);
    } catch (err) {
      setDmLoadError({ kind: toUiErrorKind(err), message: err instanceof Error ? err.message : 'Unable to load Nari.' });
    } finally {
      setDmLoading(false);
    }
  }, [handle, me.id]);

  useEffect(() => {
    void loadDmThread();
    void loadMeta();
    void refreshThreads();
    return subscribeDirectMessages(me.id, () => {
      void loadDmThread();
      void loadMeta();
    });
  }, [loadDmThread, loadMeta, refreshThreads, me.id]);

  const lastDm = dmMessages[dmMessages.length - 1];
  const waitingOnNariDm = opsMode && Boolean(lastDm && lastDm.senderId === me.id);
  useEffect(() => {
    if (!waitingOnNariDm) {
      setAwaitingSince(null);
      return;
    }
    setAwaitingSince((s) => s ?? Math.max(new Date(lastDm!.createdAt).getTime(), Date.now() - 60_000));
  }, [waitingOnNariDm, lastDm]);

  const activeTask = useMemo(() => tasks.find((t) => describeTaskStage(t).active) ?? null, [tasks]);
  useEffect(() => {
    if (!waitingOnNariDm && !activeTask) return;
    const started = Date.now();
    const t: ReturnType<typeof setInterval> = setInterval(() => {
      if (Date.now() - started > 180_000) {
        clearInterval(t);
        return;
      }
      void loadDmThread();
      void loadMeta();
    }, 3500);
    return () => clearInterval(t);
  }, [waitingOnNariDm, activeTask, loadDmThread, loadMeta]);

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

  // ── Multi-Chat Streaming Actions ────────────────────────────────────────────────────────────
  const startNewChat = useCallback(() => {
    chatAbortRef.current?.abort();
    setOpsMode(false);
    setThreadId(null);
    setChatMessages([]);
    setStreamingMsgId(null);
    setHistoryOpen(false);
    haptic.select();
  }, []);

  const openSavedThread = useCallback(
    async (thread: NariThread) => {
      chatAbortRef.current?.abort();
      setHistoryOpen(false);
      setOpsMode(false);
      haptic.select();
      try {
        const rows = await listNariMessages(thread.id);
        setThreadId(thread.id);
        if (thread.model) setChatModel(thread.model);
        setChatMessages(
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
      } catch (err) {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not open that chat',
          tone: 'danger',
        });
      }
    },
    [me.id, scrollToEnd, toast],
  );

  const runChatStream = useCallback(
    async (
      historyMsgs: ChatUiItem[],
      activeThreadId: string | null,
      userText: string,
      opts?: { saveUser?: boolean; image?: ComposerImageAttachment | null; sharedDrama?: Drama | null },
    ) => {
      const saveUser = opts?.saveUser ?? true;
      const assistantId = `local-nari-${Date.now()}`;
      setSending(true);
      setStreamingMsgId(assistantId);
      setChatMessages([
        ...historyMsgs,
        {
          id: assistantId,
          senderId: 'nari',
          recipientId: me.id,
          body: '',
          model: chatModel,
          createdAt: new Date().toISOString(),
          liveStreaming: true,
        },
      ]);
      pinnedRef.current = true;
      scrollToEnd();

      const controller = new AbortController();
      chatAbortRef.current = controller;
      let tid = activeThreadId;

      try {
        if (!tid) {
          const thread = await createNariThread(userText.slice(0, 60) || 'New chat', chatModel);
          tid = thread.id;
          setThreadId(tid);
          void refreshThreads();
        }
        if (saveUser) {
          await saveNariMessage(tid, 'user', userText);
        }

        const extraContext = opts?.sharedDrama
          ? `\n\n[Member attached Hallyu title: "${opts.sharedDrama.title}" (${opts.sharedDrama.year ?? ''}${opts.sharedDrama.format ? `, ${opts.sharedDrama.format}` : ''}).]`
          : '';
        const gatewayHistory: GatewayMessage[] = historyMsgs.slice(-24).map((m, idx, arr) => ({
          role: m.senderId === me.id ? 'user' : 'assistant',
          content: idx === arr.length - 1 && m.senderId === me.id ? `${m.body}${extraContext}` : m.body,
        }));

        const result = await gatewayChatStream({
          model: chatModel,
          system: buildNariSystemPrompt(identityRef.current),
          history: gatewayHistory,
          images: opts?.image ? [{ mimeType: opts.image.mimeType, base64Data: opts.image.base64Data }] : undefined,
          signal: controller.signal,
          idempotencyKey: `nari-dm-${tid}-${Date.now()}`,
          onDelta: (delta) => {
            setChatMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, body: m.body + delta } : m)));
          },
        });

        const finalBody = result.content.trim() || '…';
        const servedModel = result.model || chatModel;
        setChatMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, body: finalBody, model: servedModel, liveStreaming: false } : m,
          ),
        );
        scrollToEnd();
        await saveNariMessage(tid, 'assistant', finalBody, servedModel);
        void refreshThreads();
      } catch (err) {
        const aborted = err instanceof Error && err.name === 'AbortError';
        if (aborted) {
          const partial = chatMessagesRef.current.find((m) => m.id === assistantId)?.body ?? '';
          if (partial.trim()) {
            setChatMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, liveStreaming: false } : m)),
            );
            if (tid) await saveNariMessage(tid, 'assistant', partial, chatModel).catch(() => {});
          } else {
            setChatMessages((prev) => prev.filter((m) => m.id !== assistantId));
          }
        } else {
          const message =
            err instanceof GatewayError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Nari could not answer right now.';
          setChatMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, body: `⚠︎ ${message}`, liveStreaming: false } : m)),
          );
          toast.show({ message, tone: 'danger' });
        }
      } finally {
        chatAbortRef.current = null;
        setStreamingMsgId(null);
        setSending(false);
      }
    },
    [chatModel, me.id, refreshThreads, scrollToEnd, toast],
  );

  // ── Send Dispatcher (Chat Mode vs Ops Task Mode) ────────────────────────────────────────────
  const send = async (override?: string) => {
    const raw = override ?? draft;
    const text = raw.trim() || (attached ? `Tell me about ${attached.title}` : imageAttachment ? 'What is in this image?' : '');
    if (!text || sending) return;

    if (!opsMode) {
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
      setChatMessages(nextHistory);
      await runChatStream(nextHistory, threadId, text, {
        saveUser: true,
        image: prevImage,
        sharedDrama: prevAttached,
      });
      return;
    }

    // Ops Task mode (Admins): tracked Operator Worker task + DM thread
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
    setDmMessages((prev) => [...prev, optimistic]);
    setAwaitingSince(Date.now());
    if (override === undefined) setDraft('');
    setAttached(null);
    pinnedRef.current = true;
    scrollToEnd();
    try {
      const saved = await sendDirectMessage(handle, text, { sharedDramaId: prevAttached?.id });
      knownIds.current?.add(saved.id);
      setDmMessages((prev) => prev.map((m) => (m.id === optimistic.id ? saved : m)));
      if (isAdmin) setTimeout(() => void loadMeta(), 900);
    } catch (err) {
      setDmMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      if (override === undefined && prevDraft) setDraft((cur) => cur || prevDraft);
      if (prevAttached) setAttached((cur) => cur ?? prevAttached);
      toast.show({ message: err instanceof Error ? err.message : 'Message failed to send', tone: 'danger' });
    } finally {
      setSending(false);
    }
  };

  const handleRetryLatest = useCallback(() => {
    if (sending || opsMode) return;
    const lastUserIdx = chatMessages.map((m) => m.senderId === me.id).lastIndexOf(true);
    if (lastUserIdx === -1) return;
    const lastUser = chatMessages[lastUserIdx];
    const truncated = chatMessages.slice(0, lastUserIdx + 1);
    haptic.medium();
    void runChatStream(truncated, threadId, lastUser.body, { saveUser: false });
  }, [chatMessages, me.id, opsMode, runChatStream, sending, threadId]);

  const handleStopStream = useCallback(() => {
    chatAbortRef.current?.abort();
  }, []);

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
      if (!opsMode) {
        const res = await voiceApi.transcribe(clip.audioBase64, clip.mimeType);
        const transcript = res.transcript?.trim();
        if (!transcript) throw new Error('Could not hear speech clearly. Try again.');
        setVoicePhase('idle');
        await send(transcript);
        return;
      }
      setAwaitingSince(Date.now());
      const result = await voiceApi.turn({ audioBase64: clip.audioBase64, mimeType: clip.mimeType });
      if (result.ok === false && result.error) throw new Error(result.error);
      await loadDmThread();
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
      chatAbortRef.current?.abort();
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
    setHistoryTab(opsMode ? 'search' : 'chats');
    setHistoryOpen(true);
    void refreshThreads();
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

  const onDmStreamDone = useCallback((id: string) => {
    setStreamingDmIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const activeMessages: ChatUiItem[] = opsMode ? dmMessages : chatMessages;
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
  const isInitialLoading = opsMode ? dmLoading : false;
  const activeLoadError = opsMode ? dmLoadError : null;
  const empty = !isInitialLoading && !activeLoadError && activeMessages.length === 0;
  const activeChatMeta = NARI_MODELS.find((m) => m.id === chatModel) ?? NARI_MODELS[0];
  const subtitle = opsMode
    ? activeModel
      ? `Ops · ${activeModel.label || activeModel.model_id}`
      : 'Operator Task Mode'
    : activeChatMeta.label;
  const name = me?.displayName && me.displayName.toLowerCase() !== 'guest' ? me.displayName : null;
  const working = Boolean(streamingMsgId) || (opsMode && awaitingSince !== null) || voicePhase === 'sending';

  const renderItem = ({ item, index }: { item: ChatUiItem; index: number }) => {
    if (item.senderId === me.id) {
      return <UserTurn message={item} pending={item.id.startsWith('local-')} imageUri={item.imageUri} />;
    }
    const prev = activeMessages[index - 1];
    return (
      <NariTurn
        message={item}
        streaming={opsMode ? streamingDmIds.has(item.id) : false}
        liveStreaming={!opsMode && Boolean(item.liveStreaming)}
        modelLabel={!opsMode ? modelLabelFor(item.model) : undefined}
        onStreamDone={onDmStreamDone}
        onRetry={!opsMode && item.id === lastChatNariId && !sending ? handleRetryLatest : undefined}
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
            onPress={() => (opsMode && isAdmin ? void openOperatorModels() : setModelSheetOpen(true))}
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
        {isInitialLoading ? (
          <View style={styles.centerFill}>
            <ActivityIndicator color={colors.textSecondary} />
          </View>
        ) : activeLoadError ? (
          <View style={styles.centerFill}>
            <ErrorState
              kind={activeLoadError.kind}
              title="Couldn't reach Nari"
              body={activeLoadError.message}
              onRetry={() => {
                setDmLoading(true);
                void loadDmThread();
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
            <Text variant="body" tone="secondary" align="center" style={{ maxWidth: 340 }}>
              {opsMode
                ? 'Operator Task Mode · dispatch verified platform actions, research, moderation, and analytics.'
                : "I'm Nari, your Hallyu AI companion. Ask anything, upload a screenshot, send a voice note, or talk to me."}
            </Text>
            <View style={styles.suggestGrid}>
              {SUGGESTIONS.filter((s) => !s.admin || isAdmin).map((s) => (
                <Pressable
                  key={s.title}
                  onPress={() =>
                    requireMember('message Nari', () => {
                      if (s.admin && isAdmin && !opsMode) setOpsMode(true);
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
              removeClippedSubviews={false}
              ListFooterComponent={
                opsMode ? (
                  <View style={{ gap: space.x3 }}>
                    {awaitingSince !== null || voicePhase === 'sending' ? (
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
                ) : null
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
            streaming={Boolean(streamingMsgId)}
            onStop={handleStopStream}
            attachment={attached}
            onAttach={() => setPickerOpen(true)}
            onRemoveAttachment={() => setAttached(null)}
            imageAttachment={!opsMode ? imageAttachment : null}
            onAttachImage={!opsMode ? handleAttachImage : undefined}
            onRemoveImage={() => setImageAttachment(null)}
            opsMode={opsMode}
            onToggleOpsMode={
              isAdmin
                ? () => {
                    haptic.select();
                    setOpsMode((v) => !v);
                  }
                : undefined
            }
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
          setAwaitingSince(Date.now());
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
                style={[styles.modelPickRow, active && styles.modelPickRowActive]}
                accessibilityRole="button"
                accessibilityLabel={`Use ${m.label}`}
              >
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Text variant="label">{m.label}</Text>
                    {m.vision ? (
                      <View style={styles.capBadge}>
                        <Text variant="caption" style={{ fontSize: 10, color: colors.accent }}>
                          VISION
                        </Text>
                      </View>
                    ) : null}
                    {m.audio ? (
                      <View style={styles.capBadge}>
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
                Manage global Operator model & health ({activeModel?.label ?? 'Rork default'})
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
            <Pressable onPress={startNewChat} style={styles.newChatPill} accessibilityRole="button" accessibilityLabel="Start new chat">
              <Ionicons name="add" size={16} color={colors.onAccent} />
              <Text variant="caption" style={{ color: colors.onAccent, fontWeight: '700' }}>
                New
              </Text>
            </Pressable>
          </View>

          <View style={styles.tabRow}>
            <Pressable onPress={() => setHistoryTab('chats')} style={[styles.tabBtn, historyTab === 'chats' && styles.tabBtnActive]}>
              <Text variant="label" tone={historyTab === 'chats' ? 'primary' : 'secondary'}>
                Saved Chats ({filteredThreads.length})
              </Text>
            </Pressable>
            <Pressable onPress={() => setHistoryTab('search')} style={[styles.tabBtn, historyTab === 'search' && styles.tabBtnActive]}>
              <Text variant="label" tone={historyTab === 'search' ? 'primary' : 'secondary'}>
                In This Chat ({searchMatches.length})
              </Text>
            </Pressable>
            {isAdmin ? (
              <Pressable onPress={() => setHistoryTab('ops')} style={[styles.tabBtn, historyTab === 'ops' && styles.tabBtnActive]}>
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
                filteredThreads.map((t) => {
                  const isCurrent = !opsMode && t.id === threadId;
                  const isEditing = renamingId === t.id;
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
                              style={styles.smallSaveBtn}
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
                            <Text variant="label" numberOfLines={1}>
                              {t.title}
                            </Text>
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
                })
              )
            ) : historyTab === 'ops' && isAdmin ? (
              <View style={{ gap: space.x2 }}>
                <Pressable
                  onPress={() => {
                    setOpsMode(true);
                    setHistoryOpen(false);
                  }}
                  style={[styles.historyRow, { borderColor: colors.accent }]}
                >
                  <Text variant="label" style={{ color: colors.accent }}>
                    Switch view to Live Ops DM & Tasks
                  </Text>
                  <Text variant="caption" tone="secondary">
                    Shows real-time direct_messages & Worker execution approvals
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setHistoryOpen(false);
                    router.push('/operator' as never);
                  }}
                  style={styles.historyRow}
                >
                  <Text variant="label">Open Full Operator Command Centre</Text>
                  <Text variant="caption" tone="secondary">
                    Departments, Automations, Governance, Memory & Audit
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
});
