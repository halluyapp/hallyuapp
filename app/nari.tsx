import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  FlatList,
  KeyboardAvoidingView,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AssistantMessage, NariUiMessage, UserMessage } from '../components/nari/NariMessage';
import { NariComposer } from '../components/nari/NariComposer';
import { NariHistoryDrawer } from '../components/nari/NariHistoryDrawer';
import { NariOrb } from '../components/nari/NariOrb';
import { Snowfall } from '../components/seasonal/Snowfall';
import { Screen } from '../components/ui/Screen';
import { Sheet, SheetRow } from '../components/ui/Sheet';
import { Text } from '../components/ui/Text';
import { useToast } from '../components/ui/Toast';
import { colors, radius, space } from '../constants/theme';
import { NARI_DEFAULT_MODEL, NARI_MODELS, gatewayChatStream, GatewayError } from '../lib/api/aiGateway';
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
import { haptic, useApp, useReduceMotion, useRequireMember } from '../lib/hooks';

const NARI_SYSTEM_PROMPT = [
  'You are Nari, the AI companion of Hallyu — a K-drama and Korean culture community app.',
  'You help members discover K-dramas, K-pop and Korean culture, and you are a warm, sharp general assistant for anything else.',
  'Answer in Markdown. Keep recommendations concrete: title, year, why it fits, and what to watch next.',
  'When asked about Hallyu itself (feeds, events, polls, worlds, memberships), explain as the in-app guide.',
].join(' ');

const SUGGESTIONS: { title: string; sub: string; prompt: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { title: 'Pick my next K-drama', sub: 'based on what I love', prompt: 'Recommend a top-rated K-drama for me to start tonight, and tell me why it fits.', icon: 'film-outline' },
  { title: 'Explain a K-pop era', sub: 'concepts, songs, lore', prompt: 'Explain the current K-pop comeback season: the biggest concepts and the songs to start with.', icon: 'musical-notes-outline' },
  { title: 'Plan a Seoul trip', sub: 'around filming spots', prompt: 'Plan a 5-day Seoul itinerary around famous K-drama filming locations.', icon: 'map-outline' },
  { title: 'Learn some Korean', sub: 'phrases from dramas', prompt: 'Teach me 10 Korean phrases I keep hearing in K-dramas, with meanings and when to use them.', icon: 'language-outline' },
];

/** Streamed text is flushed to the screen at most this often, so long answers stay smooth. */
const FLUSH_MS = 40;
const PIN_THRESHOLD = 80;

function greeting(name?: string | null): string {
  const h = new Date().getHours();
  const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  const first = name?.trim().split(/\s+/)[0];
  return first ? `${part}, ${first}` : part;
}

export default function NariChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();
  const { me } = useApp();
  const reduce = useReduceMotion();
  const { width } = useWindowDimensions();
  const wide = width >= 820;

  const [threadId, setThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<NariUiMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState(NARI_DEFAULT_MODEL);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [threads, setThreads] = useState<NariThread[]>([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showJump, setShowJump] = useState(false);

  const listRef = useRef<FlatList<NariUiMessage>>(null);
  const inputRef = useRef<TextInput>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pinnedRef = useRef(true);
  const jumpAnim = useRef(new Animated.Value(0)).current;

  const modelMeta = useMemo(() => NARI_MODELS.find((m) => m.id === model) ?? NARI_MODELS[0]!, [model]);
  const modelLabelFor = useCallback((id?: string | null) => NARI_MODELS.find((m) => m.id === id)?.label ?? modelMeta.label, [modelMeta.label]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    Animated.timing(jumpAnim, { toValue: showJump ? 1 : 0, duration: reduce ? 1 : 180, useNativeDriver: true }).start();
  }, [jumpAnim, reduce, showJump]);

  // ── scrolling: follow the answer while pinned to the bottom; release when the member scrolls up
  const scrollToEnd = useCallback((animated = true) => {
    requestAnimationFrame(() => listRef.current?.scrollToEnd({ animated }));
  }, []);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const distance = contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const pinned = distance < PIN_THRESHOLD;
    pinnedRef.current = pinned;
    setShowJump((prev) => (prev === !pinned ? prev : !pinned));
  }, []);

  const jumpToBottom = useCallback(() => {
    pinnedRef.current = true;
    setShowJump(false);
    scrollToEnd(true);
  }, [scrollToEnd]);

  // ── history
  const refreshThreads = useCallback(async () => {
    setThreadsLoading(true);
    try {
      setThreads(await listNariThreads());
    } catch {
      // the drawer stays usable with whatever it already had
    } finally {
      setThreadsLoading(false);
    }
  }, []);

  const stopStreaming = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const openThread = useCallback(
    async (thread: NariThread) => {
      stopStreaming();
      setDrawerOpen(false);
      haptic.select();
      try {
        const rows = await listNariMessages(thread.id);
        setThreadId(thread.id);
        if (thread.model && NARI_MODELS.some((m) => m.id === thread.model)) setModel(thread.model);
        setEditingId(null);
        setMessages(
          rows.map((r: NariChatMessage) => ({ id: r.id, role: r.role, content: r.content, model: r.model, status: 'done' as const })),
        );
        pinnedRef.current = true;
        setTimeout(() => scrollToEnd(false), 60);
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not open that chat', tone: 'danger' });
      }
    },
    [scrollToEnd, stopStreaming, toast],
  );

  const startNewChat = useCallback(() => {
    stopStreaming();
    setDrawerOpen(false);
    setThreadId(null);
    setMessages([]);
    setEditingId(null);
    setDraft('');
    haptic.select();
  }, [stopStreaming]);

  const renameThread = useCallback(
    async (id: string, title: string) => {
      setThreads((prev) => prev.map((t) => (t.id === id ? { ...t, title } : t)));
      try {
        await renameNariThread(id, title);
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not rename chat', tone: 'danger' });
        void refreshThreads();
      }
    },
    [refreshThreads, toast],
  );

  const removeThread = useCallback(
    async (id: string) => {
      try {
        await deleteNariThread(id);
        setThreads((prev) => prev.filter((t) => t.id !== id));
        if (threadId === id) startNewChat();
      } catch (err) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not delete chat', tone: 'danger' });
      }
    },
    [startNewChat, threadId, toast],
  );

  // ── one assistant turn, streamed
  const runTurn = useCallback(
    async (history: NariUiMessage[], activeThreadId: string | null, userText: string, persistUser: boolean) => {
      const assistantId = `local-assistant-${Date.now()}`;
      const turnModel = model;
      setBusy(true);
      setMessages([...history, { id: assistantId, role: 'assistant', content: '', status: 'thinking', model: turnModel }]);
      pinnedRef.current = true;
      scrollToEnd();

      const controller = new AbortController();
      abortRef.current = controller;
      let text = '';
      let pending = '';
      let flushTimer: ReturnType<typeof setTimeout> | null = null;

      const flush = () => {
        flushTimer = null;
        if (!pending) return;
        text += pending;
        pending = '';
        const snapshot = text;
        setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, content: snapshot, status: 'streaming' } : m)));
        if (pinnedRef.current) scrollToEnd(false);
      };

      let outcome: 'done' | 'stopped' | 'error' = 'done';
      let errorMessage = '';
      try {
        await gatewayChatStream({
          model: turnModel,
          system: NARI_SYSTEM_PROMPT,
          history: history
            .filter((m) => m.status !== 'error' && m.content)
            .slice(-24)
            .map((m) => ({ role: m.role, content: m.content })),
          idempotencyKey: `nari-${activeThreadId ?? 'new'}-${Date.now()}`,
          signal: controller.signal,
          onDelta: (delta) => {
            pending += delta;
            if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
          },
        });
      } catch (err) {
        if (controller.signal.aborted || (err instanceof Error && err.name === 'AbortError')) outcome = 'stopped';
        else {
          outcome = 'error';
          errorMessage =
            err instanceof GatewayError ? err.message : err instanceof Error ? err.message : 'Nari could not answer right now.';
        }
      } finally {
        if (flushTimer) clearTimeout(flushTimer);
        text += pending;
        pending = '';
        if (abortRef.current === controller) abortRef.current = null;
      }

      const finalText = text.trim();
      if (outcome === 'done' && !finalText) {
        outcome = 'error';
        errorMessage = 'Nari returned an empty answer. Try again.';
      }
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, content: finalText, status: outcome, error: outcome === 'error' ? errorMessage : undefined }
            : m,
        ),
      );
      setBusy(false);
      if (outcome === 'done') haptic.light();

      // Persist what the member actually saw (a stopped answer keeps its partial text).
      if (outcome === 'error' || !finalText) return;
      try {
        let tid = activeThreadId;
        if (!tid) {
          const thread = await createNariThread(userText.slice(0, 60) || 'New chat', turnModel);
          tid = thread.id;
          setThreadId(tid);
        }
        if (persistUser) await saveNariMessage(tid, 'user', userText);
        await saveNariMessage(tid, 'assistant', finalText, turnModel);
      } catch {
        // The answer stays on screen; history just won't include it.
      }
    },
    [model, scrollToEnd],
  );

  const sendText = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      requireMember('chat with Nari', () => {
        haptic.light();
        setDraft('');
        let base = messages;
        if (editingId) {
          const idx = messages.findIndex((m) => m.id === editingId);
          if (idx >= 0) base = messages.slice(0, idx);
          setEditingId(null);
        }
        const userMsg: NariUiMessage = { id: `local-user-${Date.now()}`, role: 'user', content: text, status: 'done' };
        const history = [...base, userMsg];
        setMessages(history);
        void runTurn(history, threadId, text, true);
      });
    },
    [busy, editingId, messages, requireMember, runTurn, threadId],
  );

  const regenerate = useCallback(() => {
    if (busy) return;
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    haptic.medium();
    const history = messages.slice(0, lastUserIdx + 1);
    // The user message is already saved; only the new answer is persisted.
    void runTurn(history, threadId, history[lastUserIdx]!.content, false);
  }, [busy, messages, runTurn, threadId]);

  const retry = useCallback(() => {
    if (busy) return;
    const lastUserIdx = messages.map((m) => m.role).lastIndexOf('user');
    if (lastUserIdx < 0) return;
    const history = messages.slice(0, lastUserIdx + 1);
    // A failed turn never saved its user message, so save it this time.
    void runTurn(history, threadId, history[lastUserIdx]!.content, true);
  }, [busy, messages, runTurn, threadId]);

  const beginEdit = useCallback((m: NariUiMessage) => {
    setEditingId(m.id);
    setDraft(m.content);
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) if (messages[i]!.role === 'assistant') return messages[i]!.id;
    return null;
  }, [messages]);

  const renderItem = useCallback(
    ({ item }: { item: NariUiMessage }) =>
      item.role === 'user' ? (
        <UserMessage message={item} onEdit={beginEdit} disabled={busy} />
      ) : (
        <AssistantMessage
          message={item}
          modelLabel={modelLabelFor(item.model)}
          isLast={item.id === lastAssistantId}
          busy={busy}
          onRegenerate={regenerate}
          onRetry={retry}
        />
      ),
    [beginEdit, busy, lastAssistantId, modelLabelFor, regenerate, retry],
  );

  const empty = messages.length === 0;
  const column = wide ? { width: '100%' as const, maxWidth: 760, alignSelf: 'center' as const } : null;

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
            onPress={() => {
              setDrawerOpen(true);
              void refreshThreads();
            }}
            hitSlop={8}
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel="Open chat history"
          >
            <Ionicons name="menu-outline" size={22} color={colors.textPrimary} />
          </Pressable>
          <Pressable
            onPress={() => setModelSheetOpen(true)}
            style={({ pressed }) => [styles.titleBtn, pressed ? { backgroundColor: colors.surface2 } : null]}
            accessibilityRole="button"
            accessibilityLabel={`Nari, using ${modelMeta.label}. Change model`}
          >
            <Text variant="title">Nari</Text>
            <Text variant="bodySmall" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              {modelMeta.label}
            </Text>
            <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            onPress={startNewChat}
            hitSlop={8}
            style={styles.headerIcon}
            accessibilityRole="button"
            accessibilityLabel="New chat"
            disabled={empty && !busy}
          >
            <Ionicons name="create-outline" size={21} color={empty && !busy ? colors.textTertiary : colors.textPrimary} />
          </Pressable>
        </View>
      }
    >
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={0}>
        {empty ? (
          <View style={[styles.emptyWrap, column]}>
            <Snowfall intensity="light" />
            <NariOrb size={56} alive />
            <Text variant="headline" align="center" style={{ marginTop: space.x4 }}>
              {greeting(me?.displayName && me.displayName.toLowerCase() !== 'guest' ? me.displayName : null)}
            </Text>
            <Text variant="body" tone="secondary" align="center">
              What can I help with?
            </Text>
            <View style={styles.suggestGrid}>
              {SUGGESTIONS.map((s) => (
                <Pressable
                  key={s.title}
                  onPress={() => sendText(s.prompt)}
                  style={({ pressed }) => [styles.suggestCard, pressed ? { backgroundColor: colors.surface2 } : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`${s.title}, ${s.sub}`}
                >
                  <Ionicons name={s.icon} size={18} color={colors.accentText} />
                  <Text variant="label" numberOfLines={1}>
                    {s.title}
                  </Text>
                  <Text variant="caption" tone="tertiary" numberOfLines={1}>
                    {s.sub}
                  </Text>
                </Pressable>
              ))}
            </View>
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
            />
            <Animated.View
              pointerEvents={showJump ? 'auto' : 'none'}
              style={[
                styles.jumpWrap,
                { opacity: jumpAnim, transform: [{ translateY: jumpAnim.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
              ]}
            >
              <Pressable onPress={jumpToBottom} style={styles.jumpBtn} accessibilityRole="button" accessibilityLabel="Scroll to latest message">
                <Ionicons name="arrow-down" size={18} color={colors.textPrimary} />
              </Pressable>
            </Animated.View>
          </View>
        )}

        <View style={column}>
          <NariComposer
            ref={inputRef}
            value={draft}
            onChange={setDraft}
            onSend={() => sendText(draft)}
            onStop={stopStreaming}
            busy={busy}
            editing={!!editingId}
            onCancelEdit={() => {
              setEditingId(null);
              setDraft('');
            }}
            bottomInset={insets.bottom}
          />
        </View>
      </KeyboardAvoidingView>

      <NariHistoryDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        threads={threads}
        loading={threadsLoading}
        activeId={threadId}
        onOpenThread={(t) => void openThread(t)}
        onNewChat={startNewChat}
        onRename={renameThread}
        onDelete={removeThread}
      />

      <Sheet visible={modelSheetOpen} onClose={() => setModelSheetOpen(false)} title="Choose a model" subtitle="Nari answers straight from each provider. Chats stay private to you.">
        {NARI_MODELS.map((m) => (
          <SheetRow
            key={m.id}
            icon="sparkles-outline"
            label={m.label}
            detail={m.blurb}
            selected={m.id === model}
            onPress={() => {
              setModel(m.id);
              setModelSheetOpen(false);
              haptic.select();
            }}
          />
        ))}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: space.x2,
    paddingBottom: 6,
  },
  headerIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  titleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: space.x2,
    paddingVertical: 6,
    borderRadius: radius.md,
  },
  list: { paddingHorizontal: space.x4, paddingTop: space.x3, paddingBottom: space.x6, gap: space.x5 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x5, gap: space.x1 },
  suggestGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: space.x2,
    marginTop: space.x6,
    width: '100%',
    maxWidth: 560,
  },
  suggestCard: {
    width: '48%',
    gap: 4,
    padding: space.x3,
    borderRadius: radius.lg,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
  jumpWrap: { position: 'absolute', bottom: space.x3, left: 0, right: 0, alignItems: 'center' },
  jumpBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
  },
});
