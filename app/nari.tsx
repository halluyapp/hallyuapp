import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { VoiceReplyButton } from '../components/ai/AiRichCards';
import { type ComposerImageAttachment } from '../components/operator/OperatorComposer';
import { Markdown } from '../components/ui/Markdown';
import { Screen } from '../components/ui/Screen';
import { Text } from '../components/ui/Text';
import { useToast } from '../components/ui/Toast';
import { TopBar } from '../components/ui/TopBar';
import { colors, radius, space } from '../constants/theme';
import {
  NARI_DEFAULT_MODEL,
  NARI_MODELS,
  type AgentToolEvent,
} from '../lib/api/aiGateway';
import { pickImageAttachment } from '../lib/api/imagePick';
import {
  clearAllNariThreads,
  deleteNariThread,
  listNariMessages,
  listNariThreads,
  renameNariThread,
  type NariChatMessage,
  type NariThread,
} from '../lib/api/nariChat';
import { operatorApi } from '../lib/api/operator';
import {
  mergeMessagesWithBackgroundRun,
  nariBackgroundManager,
  useNariBackgroundRuns,
  type NariSeedMessage,
} from '../lib/nariBackground';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, stopVoicePlayback, voiceApi } from '../lib/api/voice';
import { timeAgo } from '../lib/format';
import { haptic, useApp, useRequireMember } from '../lib/hooks';
import { withAlpha } from '../lib/motion';
import { hasAdminAccess } from '../lib/roles';
import { useSeasonal } from '../lib/seasonal';

type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  imageUri?: string | null;
  pending?: boolean;
  toolEvents?: AgentToolEvent[];
};

export default function NariChatScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();
  const { me } = useApp();
  useSeasonal();
  const isAdmin = hasAdminAccess(me.role);

  const backgroundRuns = useNariBackgroundRuns();
  const initialPref = useRef(nariBackgroundManager.getPreferredView('nari'));
  const [threadId, setThreadId] = useState<string | null>(() => {
    const pref = initialPref.current;
    if (pref?.mode === 'run') return nariBackgroundManager.getRun(pref.runId)?.threadId ?? null;
    if (pref?.mode === 'thread') return pref.threadId;
    if (pref?.mode === 'new') return null;
    return nariBackgroundManager.getActiveRunForScope('nari')?.threadId ?? null;
  });
  const [activeRunId, setActiveRunId] = useState<string | null>(() => {
    const pref = initialPref.current;
    if (pref?.mode === 'run') return pref.runId;
    if (pref?.mode === 'thread') return nariBackgroundManager.getLatestRunForThread(pref.threadId)?.runId ?? null;
    if (pref?.mode === 'new') return null;
    return nariBackgroundManager.getActiveRunForScope('nari')?.runId ?? null;
  });
  const [baseMessages, setBaseMessages] = useState<UiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [imageAttachment, setImageAttachment] = useState<ComposerImageAttachment | null>(null);
  const [voicePhase, setVoicePhase] = useState<'idle' | 'recording' | 'sending'>('idle');
  const [model, setModel] = useState(NARI_DEFAULT_MODEL);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [threads, setThreads] = useState<NariThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [drawerSearch, setDrawerSearch] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [undoneIds, setUndoneIds] = useState<Set<string>>(() => new Set());

  const listRef = useRef<FlatList<UiMessage>>(null);

  const activeRun = useMemo(() => {
    if (activeRunId) return backgroundRuns.find((r) => r.runId === activeRunId) ?? null;
    if (threadId) return backgroundRuns.find((r) => r.threadId === threadId) ?? null;
    return null;
  }, [activeRunId, backgroundRuns, threadId]);

  const messages = useMemo<UiMessage[]>(() => {
    const seedBase: NariSeedMessage[] = baseMessages.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      imageUri: m.imageUri,
      createdAt: new Date().toISOString(),
    }));
    const merged = mergeMessagesWithBackgroundRun(seedBase, activeRun);
    return merged.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      imageUri: m.imageUri,
      pending: m.liveStreaming,
      toolEvents: m.toolEvents,
    }));
  }, [activeRun, baseMessages]);

  const sending = activeRun?.status === 'running';

  const activeModelMeta = useMemo(
    () => NARI_MODELS.find((m) => m.id === model) ?? NARI_MODELS[0],
    [model],
  );

  useEffect(() => {
    return () => {
      // Only release audio hardware on unmount; active Nari work keeps running in the background.
      void cancelVoiceNote();
      void stopVoicePlayback();
    };
  }, []);

  const scrollToEnd = useCallback((animated = true) => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated }), 80);
  }, []);

  const refreshThreads = useCallback(async () => {
    setThreadsLoading(true);
    try {
      setThreads(await listNariThreads());
    } catch {
      // drawer stays usable
    } finally {
      setThreadsLoading(false);
    }
  }, []);

  const filteredThreads = useMemo(() => {
    const q = drawerSearch.trim().toLowerCase();
    return q ? threads.filter((t) => t.title.toLowerCase().includes(q)) : threads;
  }, [drawerSearch, threads]);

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
      scrollToEnd();
    } else if (activeRun.status === 'error' && activeRun.errorMessage) {
      toast.show({ message: activeRun.errorMessage, tone: 'danger' });
    }
  }, [activeRun, refreshThreads, scrollToEnd, toast]);

  useEffect(() => {
    const pref = initialPref.current;
    if (pref?.mode !== 'thread') return;
    void listNariMessages(pref.threadId)
      .then((rows) => {
        setBaseMessages(
          rows.map((r: NariChatMessage) => ({
            id: r.id,
            role: r.role,
            content: r.content,
            model: r.model,
          })),
        );
        scrollToEnd(false);
      })
      .catch(() => {});
  }, [scrollToEnd]);

  const openThread = useCallback(
    async (thread: NariThread) => {
      setDrawerOpen(false);
      haptic.select();
      nariBackgroundManager.setPreferredView('nari', { mode: 'thread', threadId: thread.id });
      try {
        const rows = await listNariMessages(thread.id);
        setThreadId(thread.id);
        if (thread.model) setModel(thread.model);
        setBaseMessages(
          rows.map((r: NariChatMessage) => ({
            id: r.id,
            role: r.role,
            content: r.content,
            model: r.model,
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
    [scrollToEnd, toast],
  );

  const startNewChat = useCallback(() => {
    nariBackgroundManager.setPreferredView('nari', { mode: 'new' });
    setDrawerOpen(false);
    setActiveRunId(null);
    setThreadId(null);
    setBaseMessages([]);
    setImageAttachment(null);
    haptic.select();
  }, []);

  const removeThread = useCallback(
    async (id: string) => {
      try {
        nariBackgroundManager.dismissThreadRuns(id);
        await deleteNariThread(id);
        setThreads((prev) => prev.filter((t) => t.id !== id));
        if (threadId === id) startNewChat();
      } catch (err) {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not delete chat',
          tone: 'danger',
        });
      }
    },
    [startNewChat, threadId, toast],
  );

  const runTurn = useCallback(
    (
      history: UiMessage[],
      activeThreadId: string | null,
      userText: string,
      saveUser = true,
      attachedImg?: ComposerImageAttachment | null,
      userMsgId?: string,
    ) => {
      const uid = userMsgId ?? history[history.length - 1]?.id ?? `local-user-${Date.now()}`;
      const seedHistory: NariSeedMessage[] = history.map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        model: m.model,
        imageUri: m.imageUri,
        createdAt: new Date().toISOString(),
      }));
      setBaseMessages(history);
      scrollToEnd();

      const { runId } = nariBackgroundManager.startRun({
        scope: 'nari',
        threadId: activeThreadId,
        model,
        history: seedHistory,
        userMessageId: uid,
        userText,
        gatewayMessages: history.slice(-24).map((m) => ({ role: m.role, content: m.content })),
        saveUser,
        images: attachedImg ? [{ mimeType: attachedImg.mimeType, base64Data: attachedImg.base64Data }] : undefined,
      });
      setActiveRunId(runId);
    },
    [model, scrollToEnd],
  );

  const handleSend = useCallback(
    (overrideText?: string) => {
      const text = (overrideText ?? draft).trim() || (imageAttachment ? 'What is in this image?' : '');
      if (!text || sending) return;
      const img = overrideText ? null : imageAttachment;
      requireMember('chat with Nari', () => {
        haptic.light();
        if (overrideText === undefined) setDraft('');
        setImageAttachment(null);
        const userMsg: UiMessage = {
          id: `local-user-${Date.now()}`,
          role: 'user',
          content: text,
          imageUri: img?.uri ?? null,
        };
        const history = [...messages, userMsg];
        runTurn(history, threadId, text, true, img, userMsg.id);
      });
    },
    [draft, imageAttachment, messages, requireMember, runTurn, sending, threadId],
  );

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

  const handleVoice = () =>
    requireMember('send voice notes to Nari', async () => {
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
        const transcript = res.transcript?.trim();
        if (!transcript) throw new Error('Could not hear speech clearly. Try again.');
        setVoicePhase('idle');
        handleSend(transcript);
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Voice note failed', tone: 'danger' });
        setVoicePhase('idle');
      }
    });

  const handleRegenerate = useCallback(() => {
    if (sending) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
    const history = messages.slice(0, lastUserIdx + 1);
    haptic.medium();
    runTurn(history, threadId, lastUser.content, false, undefined, lastUser.id);
  }, [messages, runTurn, sending, threadId]);

  const handleStop = useCallback(() => {
    if (activeRun?.runId) {
      nariBackgroundManager.stopRun(activeRun.runId);
    }
  }, [activeRun?.runId]);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);

  const renderMessage = ({ item }: { item: UiMessage }) => {
    const mine = item.role === 'user';
    if (mine) {
      return (
        <View style={[styles.bubbleWrap, styles.bubbleWrapMine]}>
          {item.imageUri ? <Image source={{ uri: item.imageUri }} style={styles.msgImage} resizeMode="cover" /> : null}
          <View style={[styles.bubble, styles.bubbleMine, { backgroundColor: colors.accent }]}>
            <Text variant="body" style={{ color: colors.onAccent }}>
              {item.content}
            </Text>
          </View>
        </View>
      );
    }
    const label = NARI_MODELS.find((m) => m.id === (item.model || model))?.label ?? activeModelMeta.label;
    return (
      <View style={[styles.bubbleWrap, styles.bubbleWrapTheirs]}>
        {item.toolEvents && item.toolEvents.length > 0 ? (
          <View style={styles.toolList}>
            {item.toolEvents.map((ev, idx) => {
              const undoId = ev.undo_id || null;
              const undone = undoId ? undoneIds.has(undoId) : false;
              return (
                <View key={`${ev.tool}-${idx}`} style={styles.toolRow}>
                  {ev.status === 'running' ? (
                    <ActivityIndicator size="small" color={colors.accent} />
                  ) : (
                    <Ionicons
                      name={ev.status === 'error' ? 'alert-circle-outline' : 'checkmark-circle'}
                      size={13}
                      color={ev.status === 'error' ? colors.danger : colors.success}
                    />
                  )}
                  <Text variant="caption" tone="secondary" style={{ flex: 1, fontSize: 11 }} numberOfLines={2}>
                    <Text variant="caption" style={{ fontWeight: '700', color: colors.textPrimary, fontSize: 11 }}>
                      {ev.tool}
                    </Text>
                    {ev.summary ? ` · ${ev.summary}` : ev.status === 'running' ? ' · running…' : ''}
                  </Text>
                  {undoId && isAdmin && !undone ? (
                    <Pressable
                      onPress={() => {
                        setUndoneIds((prev) => new Set([...prev, undoId]));
                        void operatorApi
                          .restoreUndo(undoId)
                          .then(() => toast.show({ message: 'Action undone', tone: 'success' }))
                          .catch((e) => toast.show({ message: e instanceof Error ? e.message : 'Undo failed', tone: 'danger' }));
                      }}
                      hitSlop={6}
                      style={[styles.undoBtn, { backgroundColor: colors.accentSoft }]}
                      accessibilityRole="button"
                      accessibilityLabel={`Undo ${ev.tool}`}
                    >
                      <Text variant="caption" style={{ color: colors.accentText, fontWeight: '700', fontSize: 10 }}>
                        Undo
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
        <View style={[styles.bubble, styles.bubbleTheirs]}>
          {item.content ? (
            <Markdown source={item.content} />
          ) : (
            <View style={styles.thinkingRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text variant="caption" tone="secondary">
                {item.toolEvents?.some((t) => t.status === 'running') ? 'Executing action…' : 'Nari is thinking…'}
              </Text>
            </View>
          )}
        </View>
        {!item.pending && item.content ? (
          <View style={styles.msgActions}>
            <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
              {label}
            </Text>
            <Pressable
              onPress={async () => {
                await Clipboard.setStringAsync(item.content);
                haptic.light();
                setCopiedId(item.id);
                setTimeout(() => setCopiedId(null), 1500);
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Copy answer"
              style={styles.msgActionBtn}
            >
              <Ionicons name={copiedId === item.id ? 'checkmark' : 'copy-outline'} size={13} color={colors.textSecondary} />
            </Pressable>
            <VoiceReplyButton text={item.content} />
            {item.id === lastAssistantId ? (
              <Pressable
                onPress={handleRegenerate}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Regenerate answer"
                style={styles.msgActionBtn}
              >
                <Ionicons name="refresh" size={13} color={colors.textSecondary} />
                <Text variant="caption" tone="secondary" style={{ fontSize: 11 }}>
                  Retry
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  const canSubmit = Boolean(draft.trim() || imageAttachment);

  return (
    <Screen
      header={
        <TopBar
          mode="stack"
          title="Nari"
          subtitle={`${activeModelMeta.label} · real-time streaming`}
          left={
            <Pressable
              onPress={() => {
                setDrawerOpen(true);
                void refreshThreads();
              }}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Open chat history"
              style={styles.headerBtn}
            >
              <Ionicons name="menu" size={20} color={colors.textPrimary} />
            </Pressable>
          }
          right={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Pressable onPress={startNewChat} hitSlop={8} accessibilityRole="button" accessibilityLabel="New chat" style={styles.headerBtn}>
                <Ionicons name="create-outline" size={17} color={colors.textPrimary} />
              </Pressable>
              <Pressable
                onPress={() => setModelSheetOpen(true)}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Choose AI model"
                style={[styles.modelChip, { backgroundColor: withAlpha(colors.accent, 0.12), borderColor: withAlpha(colors.accent, 0.3) }]}
              >
                <Ionicons name="sparkles" size={12} color={colors.accent} />
                <Text variant="caption" style={{ color: colors.accent, fontWeight: '700', fontSize: 11 }}>
                  {activeModelMeta.label}
                </Text>
              </Pressable>
            </View>
          }
        />
      }
    >
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={56}
      >
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(m) => m.id}
          renderItem={renderMessage}
          contentContainerStyle={{ padding: space.margin, gap: space.x3, paddingBottom: space.x6 }}
          onContentSizeChange={() => {
            listRef.current?.scrollToEnd({ animated: false });
          }}
          ListFooterComponent={
            !sending && messages.length > 0 && messages[messages.length - 1].role === 'user' ? (
              <Pressable onPress={handleRegenerate} style={styles.unfinishedBtn} accessibilityRole="button" accessibilityLabel="Retry unfinished reply">
                <Ionicons name="refresh-outline" size={14} color={colors.accentText} />
                <Text variant="caption" style={{ color: colors.accentText, fontWeight: '600' }}>
                  Nari did not finish replying · Tap to retry
                </Text>
              </Pressable>
            ) : null
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={[styles.emptyOrb, { backgroundColor: withAlpha(colors.accent, 0.12), borderColor: withAlpha(colors.accent, 0.35) }]}>
                <Ionicons name="sparkles" size={28} color={colors.accent} />
              </View>
              <Text variant="titleSmall">Talk to Nari</Text>
              <Text variant="caption" tone="secondary" align="center" style={{ maxWidth: 320 }}>
                Your private AI chat across Claude, GPT, and Gemini — text, image vision, and voice notes.
              </Text>
              <View style={styles.starterGrid}>
                {[
                  'Recommend a top-rated K-drama to start tonight',
                  'Where should I start with Korean webtoons?',
                  'Plan a 5-day Seoul itinerary around film locations',
                ].map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => handleSend(prompt)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ask Nari: ${prompt}`}
                    style={styles.starterChip}
                  >
                    <Ionicons name="sparkles-outline" size={14} color={colors.accent} />
                    <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                      {prompt}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          }
        />

        {imageAttachment ? (
          <View style={styles.attachBar}>
            <Image source={{ uri: imageAttachment.uri }} style={styles.attachThumb} resizeMode="cover" />
            <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
              {imageAttachment.fileName || 'Image attached · Vision enabled'}
            </Text>
            <Pressable onPress={() => setImageAttachment(null)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Remove image">
              <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
            </Pressable>
          </View>
        ) : null}

        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, space.x2) }]}>
          <Pressable
            onPress={handleAttachImage}
            hitSlop={6}
            style={styles.toolIconBtn}
            accessibilityRole="button"
            accessibilityLabel="Attach an image"
          >
            <Ionicons name="image-outline" size={20} color={imageAttachment ? colors.accent : colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={handleVoice}
            disabled={voicePhase === 'sending'}
            hitSlop={6}
            style={[styles.toolIconBtn, voicePhase === 'recording' && { backgroundColor: colors.danger }]}
            accessibilityRole="button"
            accessibilityLabel={voicePhase === 'recording' ? 'Stop and send voice note' : 'Record voice note'}
          >
            <Ionicons name={voicePhase === 'recording' ? 'stop' : 'mic-outline'} size={20} color={voicePhase === 'recording' ? '#FFFFFF' : colors.textPrimary} />
          </Pressable>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={voicePhase === 'recording' ? 'Recording voice… tap stop to send' : 'Message Nari…'}
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            multiline
            maxLength={4000}
            onKeyPress={(e) => {
              if (Platform.OS === 'web') {
                const native = e.nativeEvent as { key?: string; shiftKey?: boolean };
                if (native.key === 'Enter' && !native.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }
            }}
          />
          {sending ? (
            <Pressable
              onPress={handleStop}
              style={[styles.sendBtn, { backgroundColor: colors.surface2 }]}
              accessibilityRole="button"
              accessibilityLabel="Stop generating"
            >
              <Ionicons name="stop" size={18} color={colors.textPrimary} />
            </Pressable>
          ) : (
            <Pressable
              onPress={() => handleSend()}
              disabled={!canSubmit}
              style={[styles.sendBtn, { backgroundColor: colors.accent }, !canSubmit ? { opacity: 0.4 } : null]}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              <Ionicons name="arrow-up" size={20} color={colors.onAccent} />
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>

      {/* History drawer — ChatGPT-style thread list with search & rename */}
      <Modal visible={drawerOpen} animationType="slide" transparent onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerScrim}>
          <View style={styles.drawerPanel}>
            <View style={styles.drawerHeader}>
              <Text variant="titleSmall">Your chats</Text>
              <View style={{ flexDirection: 'row', gap: space.x2 }}>
                {threads.length > 0 ? (
                  <Pressable
                    onPress={() => {
                      const ids = threads.map((t) => t.id);
                      void clearAllNariThreads(ids)
                        .then(() => {
                          nariBackgroundManager.clearAllScopeRuns('nari');
                          setThreads([]);
                          startNewChat();
                          toast.show({ message: 'All chats cleared', tone: 'success' });
                        })
                        .catch((err) => toast.show({ message: err instanceof Error ? err.message : 'Could not clear chats', tone: 'danger' }));
                    }}
                    style={[styles.drawerAction, { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.danger }]}
                    accessibilityRole="button"
                    accessibilityLabel="Clear all saved chats"
                  >
                    <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    <Text variant="caption" style={{ color: colors.danger, fontWeight: '700' }}>
                      Clear
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={startNewChat}
                  style={[styles.drawerAction, { backgroundColor: colors.accent }]}
                  accessibilityRole="button"
                  accessibilityLabel="Start a new chat"
                >
                  <Ionicons name="add" size={16} color={colors.onAccent} />
                  <Text variant="caption" style={{ color: colors.onAccent, fontWeight: '700' }}>
                    New
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => setDrawerOpen(false)}
                  style={styles.headerBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Close history"
                >
                  <Ionicons name="close" size={20} color={colors.textPrimary} />
                </Pressable>
              </View>
            </View>
            <View style={{ paddingHorizontal: space.margin, paddingBottom: space.x2 }}>
              <TextInput
                value={drawerSearch}
                onChangeText={setDrawerSearch}
                placeholder="Search saved chats…"
                placeholderTextColor={colors.textTertiary}
                style={styles.drawerSearchInput}
              />
            </View>
            {threadsLoading ? (
              <View style={{ padding: space.x8 }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : filteredThreads.length === 0 ? (
              <View style={{ padding: space.x8, alignItems: 'center', gap: space.x2 }}>
                <Ionicons name="chatbubbles-outline" size={28} color={colors.textTertiary} />
                <Text variant="caption" tone="secondary">
                  {drawerSearch.trim() ? 'No matching chats.' : 'No chats yet — start one.'}
                </Text>
              </View>
            ) : (
              <FlatList
                data={filteredThreads}
                keyExtractor={(t) => t.id}
                contentContainerStyle={{ gap: 2, paddingVertical: space.x2 }}
                renderItem={({ item }) => (
                  <View style={styles.threadRow}>
                    {renamingId === item.id ? (
                      <View style={{ flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                        <TextInput
                          value={renameText}
                          onChangeText={setRenameText}
                          style={[styles.drawerSearchInput, { flex: 1 }]}
                          autoFocus
                        />
                        <Pressable
                          onPress={async () => {
                            const next = renameText.trim();
                            if (next) {
                              await renameNariThread(item.id, next).catch(() => {});
                              setThreads((prev) => prev.map((t) => (t.id === item.id ? { ...t, title: next } : t)));
                            }
                            setRenamingId(null);
                          }}
                          style={[styles.drawerAction, { backgroundColor: colors.accent }]}
                        >
                          <Text variant="caption" style={{ color: colors.onAccent, fontWeight: '700' }}>
                            Save
                          </Text>
                        </Pressable>
                      </View>
                    ) : (
                      <>
                        <Pressable
                          onPress={() => void openThread(item)}
                          style={styles.threadMain}
                          accessibilityRole="button"
                          accessibilityLabel={`Open chat ${item.title}`}
                        >
                          <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.textTertiary} />
                          <View style={{ flex: 1, gap: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>
                                {item.title}
                              </Text>
                              {backgroundRuns.some((r) => r.threadId === item.id && r.status === 'running') ? (
                                <View style={styles.workingBadge}>
                                  <ActivityIndicator size="small" color={colors.warning} />
                                  <Text variant="caption" style={{ color: colors.warning, fontWeight: '700', fontSize: 10 }}>
                                    Working
                                  </Text>
                                </View>
                              ) : null}
                            </View>
                            <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
                              {timeAgo(item.updated_at)}
                            </Text>
                          </View>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            setRenamingId(item.id);
                            setRenameText(item.title);
                          }}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Rename chat"
                          style={styles.threadDelete}
                        >
                          <Ionicons name="pencil-outline" size={15} color={colors.textSecondary} />
                        </Pressable>
                        <Pressable
                          onPress={() => void removeThread(item.id)}
                          hitSlop={8}
                          accessibilityRole="button"
                          accessibilityLabel="Delete chat"
                          style={styles.threadDelete}
                        >
                          <Ionicons name="trash-outline" size={15} color={colors.textTertiary} />
                        </Pressable>
                      </>
                    )}
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Model sheet — 6 verified models */}
      <Modal
        visible={modelSheetOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setModelSheetOpen(false)}
      >
        <View style={styles.drawerScrim}>
          <View style={styles.modelPanel}>
            <View style={styles.drawerHeader}>
              <Text variant="titleSmall">Nari’s models</Text>
              <Pressable
                onPress={() => setModelSheetOpen(false)}
                style={styles.headerBtn}
                accessibilityRole="button"
                accessibilityLabel="Close model picker"
              >
                <Ionicons name="close" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>
            {NARI_MODELS.map((m) => {
              const active = m.id === model;
              return (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    setModel(m.id);
                    setModelSheetOpen(false);
                    haptic.select();
                    toast.show({ message: `Nari switched to ${m.label}`, tone: 'default' });
                  }}
                  style={[styles.modelRow, active ? styles.modelRowActive : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${m.label}`}
                >
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="label">{m.label}</Text>
                    <Text variant="caption" tone="secondary">
                      {m.blurb}
                    </Text>
                  </View>
                  {active ? <Ionicons name="checkmark" size={18} color={colors.accent} /> : null}
                </Pressable>
              );
            })}
            <Text variant="caption" tone="tertiary" style={{ padding: space.x3, paddingTop: space.x2 }}>
              Nari answers through Hallyu’s authenticated gateway. Chats stay private to you.
            </Text>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubbleWrap: { maxWidth: '88%', gap: 4 },
  bubbleWrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubbleWrapTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  msgImage: { width: 180, height: 180, borderRadius: radius.md, backgroundColor: colors.surface2 },
  bubble: {
    paddingHorizontal: space.x3 + 2,
    paddingVertical: space.x2 + 2,
    borderRadius: radius.lg,
  },
  bubbleMine: {
    backgroundColor: colors.accent,
    borderBottomRightRadius: 4,
  },
  bubbleTheirs: {
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
    borderBottomLeftRadius: 4,
  },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingVertical: 2 },
  toolList: { gap: 4, marginBottom: 4, width: '100%' },
  toolRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.x2 + 2,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  undoBtn: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.xs,
    backgroundColor: colors.accentSoft,
  },
  msgActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: 4,
  },
  msgActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  attachBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: space.x2,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  attachThumb: { width: 32, height: 32, borderRadius: radius.xs, backgroundColor: colors.surface2 },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingTop: space.x2,
    backgroundColor: colors.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  toolIconBtn: {
    width: 38,
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 42,
    maxHeight: 120,
    paddingHorizontal: space.x3,
    paddingVertical: 10,
    borderRadius: radius.lg,
    backgroundColor: colors.surface2,
    color: colors.textPrimary,
    fontSize: 15,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBtn: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.3)',
  },
  emptyWrap: {
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x10,
  },
  emptyOrb: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  starterGrid: { width: '100%', maxWidth: 420, gap: space.x2, marginTop: space.x2 },
  starterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  drawerScrim: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'flex-start',
  },
  drawerPanel: {
    width: '86%',
    maxWidth: 360,
    height: '100%',
    backgroundColor: colors.canvas,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.borderSubtle,
    paddingTop: space.x10,
  },
  drawerHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.margin,
    paddingVertical: space.x3,
  },
  drawerSearchInput: {
    backgroundColor: colors.surface2,
    borderRadius: radius.md,
    paddingHorizontal: space.x3,
    paddingVertical: 8,
    color: colors.textPrimary,
    fontSize: 14,
  },
  drawerAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: colors.accent,
  },
  threadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.margin,
    paddingVertical: space.x2,
  },
  threadMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  threadDelete: { padding: space.x2 },
  modelPanel: {
    margin: space.margin,
    marginTop: space.x16,
    backgroundColor: colors.canvas,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    overflow: 'hidden',
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  modelRowActive: { backgroundColor: colors.surface1 },
  workingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
  },
  unfinishedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.accentSoft,
  },
});
