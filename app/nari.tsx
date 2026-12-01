import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Markdown } from '../components/ui/Markdown';
import { Screen } from '../components/ui/Screen';
import { Text } from '../components/ui/Text';
import { useToast } from '../components/ui/Toast';
import { TopBar } from '../components/ui/TopBar';
import { colors, radius, space } from '../constants/theme';
import { NARI_DEFAULT_MODEL, NARI_MODELS, gatewayChatStream, GatewayError } from '../lib/api/aiGateway';
import { buildNariSystemPrompt, fetchNariIdentity, type NariIdentity } from '../lib/api/nariIdentity';
import {
  createNariThread,
  deleteNariThread,
  listNariMessages,
  listNariThreads,
  renameNariThread,
  saveNariMessage,
  type NariChatMessage,
  type NariThread,
} from '../lib/api/nariChat';
import { haptic, useRequireMember } from '../lib/hooks';
import { timeAgo } from '../lib/format';

type UiMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  pending?: boolean;
};



export default function NariChatScreen() {
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();

  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [model, setModel] = useState(NARI_DEFAULT_MODEL);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [threads, setThreads] = useState<NariThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);

  const listRef = useRef<FlatList<UiMessage>>(null);
  const abortRef = useRef<AbortController | null>(null);
  const identityRef = useRef<NariIdentity | null>(null);
  const messagesRef = useRef<UiMessage[]>([]);

  const activeModelMeta = useMemo(
    () => NARI_MODELS.find((m) => m.id === model) ?? NARI_MODELS[0],
    [model],
  );

  useEffect(() => {
    messagesRef.current = messages;
  }, [messages]);

  useEffect(() => {
    // Nari's constitution + knowledge come from the backend source of truth (migration 102).
    void fetchNariIdentity().then((identity) => {
      identityRef.current = identity;
    });
  }, []);

  const scrollToEnd = useCallback((animated = true) => {
    setTimeout(() => listRef.current?.scrollToEnd({ animated }), 80);
  }, []);

  const refreshThreads = useCallback(async () => {
    setThreadsLoading(true);
    try {
      setThreads(await listNariThreads());
    } catch {
      // drawer stays usable even if refresh fails
    } finally {
      setThreadsLoading(false);
    }
  }, []);

  const openThread = useCallback(
    async (thread: NariThread) => {
      setDrawerOpen(false);
      haptic.select();
      try {
        const rows = await listNariMessages(thread.id);
        setThreadId(thread.id);
        if (thread.model) setModel(thread.model);
        setMessages(
          rows.map((r: NariChatMessage) => ({
            id: r.id,
            role: r.role,
            content: r.content,
            model: r.model,
          })),
        );
        setBootError(null);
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
    setDrawerOpen(false);
    setThreadId(null);
    setMessages([]);
    setBootError(null);
    haptic.select();
  }, []);

  const removeThread = useCallback(
    async (id: string) => {
      try {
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
    async (history: UiMessage[], activeThreadId: string | null, userText: string, saveUser = true) => {
      setThinking(true);
      setSending(true);
      const assistantId = `local-assistant-${Date.now()}`;
      setMessages([...history, { id: assistantId, role: 'assistant', content: '', pending: true }]);
      scrollToEnd();

      const controller = new AbortController();
      abortRef.current = controller;
      let tid = activeThreadId;

      try {
        // Persist the member's turn before the model call, so an interrupted run never
        // silently loses what they said. Regeneration does not re-save the user message.
        if (!tid) {
          const thread = await createNariThread(userText.slice(0, 60) || 'New chat', model);
          tid = thread.id;
          setThreadId(tid);
        }
        if (saveUser) await saveNariMessage(tid, 'user', userText);

        let firstToken = true;
        const result = await gatewayChatStream({
          model,
          system: buildNariSystemPrompt(identityRef.current),
          history: history
            .slice(-24)
            .map((m) => ({ role: m.role, content: m.content })),
          signal: controller.signal,
          idempotencyKey: `nari-${tid}-${Date.now()}`,
          onDelta: (text) => {
            if (firstToken) {
              firstToken = false;
              setThinking(false);
            }
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + text } : m)),
            );
          },
        });

        const content = result.content.trim() || '…';
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content, pending: false, model } : m)),
        );
        scrollToEnd();

        await saveNariMessage(tid, 'assistant', content, model);
      } catch (err) {
        const aborted = err instanceof Error && err.name === 'AbortError';
        if (aborted) {
          // Keep whatever streamed in; it was real output. Mark it complete and persist it.
          const partial = messagesRef.current.find((m) => m.id === assistantId)?.content ?? '';
          if (partial.trim()) {
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, pending: false } : m)),
            );
            if (tid) {
              await saveNariMessage(tid, 'assistant', partial, model).catch(() => {});
            }
          } else {
            setMessages((prev) => prev.filter((m) => m.id !== assistantId));
          }
        } else {
          const message =
            err instanceof GatewayError
              ? err.message
              : err instanceof Error
                ? err.message
                : 'Nari could not answer right now.';
          setMessages((prev) =>
            prev
              .map((m) =>
                m.id === assistantId
                  ? { ...m, content: `⚠︎ ${message}`, pending: false }
                  : m,
              )
              .filter((m) => m.content !== '' || m.id === assistantId),
          );
          toast.show({ message, tone: 'danger' });
        }
      } finally {
        abortRef.current = null;
        setThinking(false);
        setSending(false);
      }
    },
    [model, scrollToEnd, toast],
  );

  const handleSend = useCallback(() => {
    const text = draft.trim();
    if (!text || sending) return;
    requireMember('chat with Nari', () => {
      haptic.light();
      setDraft('');
      const userMsg: UiMessage = { id: `local-user-${Date.now()}`, role: 'user', content: text };
      const history = [...messages, userMsg];
      setMessages(history);
      scrollToEnd();
      void runTurn(history, threadId, text);
    });
  }, [draft, messages, requireMember, runTurn, scrollToEnd, sending, threadId]);

  const handleRegenerate = useCallback(() => {
    if (sending) return;
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
    const history = messages.slice(0, lastUserIdx + 1);
    haptic.medium();
    void runTurn(history, threadId, lastUser.content, false);
  }, [messages, runTurn, sending, threadId]);

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
  }, []);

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
          <View style={[styles.bubble, styles.bubbleMine]}>
            <Text variant="body" style={{ color: colors.onAccent }}>
              {item.content}
            </Text>
          </View>
        </View>
      );
    }
    return (
      <View style={[styles.bubbleWrap, styles.bubbleWrapTheirs]}>
        <View style={[styles.bubble, styles.bubbleTheirs]}>
          {item.content ? (
            <Markdown source={item.content} />
          ) : (
            <View style={styles.thinkingRow}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text variant="caption" tone="secondary">
                Nari is thinking…
              </Text>
            </View>
          )}
        </View>
        {!item.pending && item.content ? (
          <View style={styles.msgActions}>
            <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
              {activeModelMeta.label}
            </Text>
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

  return (
    <Screen
      header={
        <TopBar
          mode="stack"
          title="Nari"
          subtitle={`${activeModelMeta.label} · raw AI, in-app`}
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
            <Pressable
              onPress={() => setModelSheetOpen(true)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Choose AI model"
              style={styles.modelChip}
            >
              <Ionicons name="sparkles" size={12} color={colors.accent} />
              <Text variant="caption" style={{ color: colors.accent, fontWeight: '700', fontSize: 11 }}>
                {activeModelMeta.label}
              </Text>
            </Pressable>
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
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <View style={styles.emptyOrb}>
                <Ionicons name="sparkles" size={28} color={colors.accent} />
              </View>
              <Text variant="titleSmall">Talk to Nari</Text>
              <Text variant="caption" tone="secondary" align="center" style={{ maxWidth: 320 }}>
                Your private AI chat on real models — Claude, GPT and Gemini. Drama picks, industry questions,
                or anything at all.
              </Text>
              <View style={styles.starterGrid}>
                {[
                  'Recommend a top-rated K-drama to start tonight',
                  'Where should I start with Korean webtoons?',
                  'Plan a 5-day Seoul itinerary around film locations',
                ].map((prompt) => (
                  <Pressable
                    key={prompt}
                    onPress={() => {
                      if (sending) return;
                      setDraft(prompt);
                      setTimeout(() => {
                        setDraft('');
                        const history: UiMessage[] = [
                          ...messages,
                          { id: `local-user-${Date.now()}`, role: 'user', content: prompt },
                        ];
                        setMessages(history);
                        void runTurn(history, threadId, prompt);
                      }, 60);
                    }}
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

        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, space.x2) }]}>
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
              onPress={handleSend}
              disabled={!draft.trim()}
              style={[styles.sendBtn, !draft.trim() ? { opacity: 0.4 } : null]}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              <Ionicons name="arrow-up" size={20} color={colors.onAccent} />
            </Pressable>
          )}
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder="Message Nari…"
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
        </View>
      </KeyboardAvoidingView>

      {/* History drawer — ChatGPT-style thread list */}
      <Modal visible={drawerOpen} animationType="slide" transparent onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.drawerScrim}>
          <View style={styles.drawerPanel}>
            <View style={styles.drawerHeader}>
              <Text variant="titleSmall">Your chats</Text>
              <View style={{ flexDirection: 'row', gap: space.x2 }}>
                <Pressable
                  onPress={startNewChat}
                  style={styles.drawerAction}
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
            {threadsLoading ? (
              <View style={{ padding: space.x8 }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : threads.length === 0 ? (
              <View style={{ padding: space.x8, alignItems: 'center', gap: space.x2 }}>
                <Ionicons name="chatbubbles-outline" size={28} color={colors.textTertiary} />
                <Text variant="caption" tone="secondary">
                  No chats yet — start one.
                </Text>
              </View>
            ) : (
              <FlatList
                data={threads}
                keyExtractor={(t) => t.id}
                contentContainerStyle={{ gap: 2, paddingVertical: space.x2 }}
                renderItem={({ item }) => (
                  <View style={styles.threadRow}>
                    <Pressable
                      onPress={() => void openThread(item)}
                      style={styles.threadMain}
                      accessibilityRole="button"
                      accessibilityLabel={`Open chat ${item.title}`}
                    >
                      <Ionicons name="chatbubble-ellipses-outline" size={15} color={colors.textTertiary} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <Text variant="label" numberOfLines={1}>
                          {item.title}
                        </Text>
                        <Text variant="caption" tone="tertiary" style={{ fontSize: 10 }}>
                          {timeAgo(item.updated_at)}
                        </Text>
                      </View>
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
                  </View>
                )}
              />
            )}
          </View>
        </View>
      </Modal>

      {/* Model sheet — raw provider line-up */}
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
              Nari answers straight from each provider through Hallyu’s secure gateway. Chats stay private to you.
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
  msgActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: 4,
  },
  msgActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  composerBar: {
    flexDirection: 'row-reverse',
    alignItems: 'flex-end',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingTop: space.x2,
    backgroundColor: colors.canvas,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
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
});
