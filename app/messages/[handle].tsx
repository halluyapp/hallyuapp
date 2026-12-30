import type { FlatList as RNFlatListValue } from 'react-native';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type FlatListRef<T> = RNFlatListValue<T>;
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as FileSystem from 'expo-file-system/legacy';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Image as ExpoImage } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AiHistorySheet } from '../../components/ai/AiHistorySheet';
import { AiModelSelectorSheet } from '../../components/ai/AiModelSelectorSheet';
import {
  ApprovalCard,
  CitationsAndLinksCard,
  TaskProgressCard,
  VoiceReplyButton,
} from '../../components/ai/AiRichCards';
import { DramaPickerSheet } from '../../components/create/pickers';
import { NariOperatorScreen } from '../../components/operator/NariOperatorScreen';
import { Avatar } from '../../components/ui/Avatar';
import { IconButton } from '../../components/ui/IconButton';
import { Markdown } from '../../components/ui/Markdown';
import { Poster } from '../../components/ui/Poster';
import { Screen } from '../../components/ui/Screen';
import { Sheet, SheetRow } from '../../components/ui/Sheet';
import { ErrorState } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { useToast } from '../../components/ui/Toast';
import { TopBar } from '../../components/ui/TopBar';
import { colors, fonts, radius, space } from '../../constants/theme';
import { describeTaskStage } from '../../lib/ai/parsers';
import { toUiErrorKind } from '../../lib/api/errors';
import {
  fetchDirectMessages,
  markConversationReadOnServer,
  sendDirectImage,
  sendDirectMessage,
  subscribeDirectMessages,
} from '../../lib/api/features';
import {
  operatorApi,
  type OperatorActiveModelInfo,
  type OperatorApproval,
  type OperatorConversation,
  type OperatorModelOption,
  type OperatorTask,
} from '../../lib/api/operator';
import { cancelVoiceNote, startVoiceNote, stopVoiceNote, stopVoicePlayback, voiceApi } from '../../lib/api/voice';
import {
  formatDaySeparator,
  formatQuotedDm,
  formatUploadPercent,
  parseQuotedDm,
  shouldShowDaySeparator,
  type DmQuote,
} from '../../lib/dmFormat';
import { timeAgo } from '../../lib/format';
import { haptic, useApp, useRequireMember } from '../../lib/hooks';
import { saveImage } from '../../lib/media';
import type { DirectMessage, Drama } from '../../lib/model';
import { hasAdminAccess } from '../../lib/roles';

export default function DirectMessageRoute() {
  const { handle } = useLocalSearchParams<{ handle: string }>();
  const clean = (handle ?? '').trim().replace(/^@/, '');
  // Nari (@hallyu.ai) has her own full-screen operator experience.
  if (clean.toLowerCase() === 'hallyu.ai') return <NariOperatorScreen handle={clean} />;
  return <DirectMessageThreadScreen />;
}

function DirectMessageThreadScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const requireMember = useRequireMember();
  const { handle: rawHandle } = useLocalSearchParams<{ handle: string }>();
  const cleanHandle = (rawHandle ?? '').trim().replace(/^@/, '');
  const { state, me, getDrama, getPost, getUser } = useApp();
  const isOperator = cleanHandle.toLowerCase() === 'hallyu.ai';

  const peer = useMemo(
    () =>
      Object.values(state.users).find(
        (u) => u.handle.toLowerCase() === cleanHandle.toLowerCase(),
      ),
    [state.users, cleanHandle],
  );

  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ kind: ReturnType<typeof toUiErrorKind>; message: string } | null>(null);
  const [draft, setDraft] = useState('');
  const [attachedDrama, setAttachedDrama] = useState<Drama | null>(null);
  const [attachedImage, setAttachedImage] = useState<{ uri: string; width?: number; height?: number } | null>(null);
  const [photoProgress, setPhotoProgress] = useState<Record<string, number>>({});
  const [viewerUrl, setViewerUrl] = useState<string | null>(null);
  const [viewerSaving, setViewerSaving] = useState(false);
  const [replyTo, setReplyTo] = useState<(DmQuote & { id: string }) | null>(null);
  const [activeMessage, setActiveMessage] = useState<DirectMessage | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [voicePhase, setVoicePhase] = useState<'idle' | 'recording' | 'sending'>('idle');
  const listRef = useRef<FlatListRef<DirectMessage>>(null);

  // Hallyu AI 2.0 Chat state (strictly isolated to `@hallyu.ai`)
  const [activeModel, setActiveModel] = useState<OperatorActiveModelInfo | null>(null);
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [historySheetOpen, setHistorySheetOpen] = useState(false);
  const [availableModels, setAvailableModels] = useState<OperatorModelOption[]>([]);
  const [modelLoading, setModelLoading] = useState(false);
  const [modelSwitching, setModelSwitching] = useState(false);
  const [liveTasks, setLiveTasks] = useState<OperatorTask[]>([]);
  const [pendingApprovals, setPendingApprovals] = useState<OperatorApproval[]>([]);
  const [operatorSessions, setOperatorSessions] = useState<OperatorConversation[]>([]);
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  const canSwitchModel = hasAdminAccess(me.role);

  const loadOperatorMetadata = useCallback(async () => {
    if (!isOperator || !canSwitchModel) return;
    try {
      const [activeRes, statusRes] = await Promise.all([
        operatorApi.activeModel().catch(() => ({ active: null })),
        operatorApi.threadStatus().catch(() => ({ tasks: [], pending_approvals: [] })),
      ]);
      if (activeRes?.active) setActiveModel(activeRes.active);
      setLiveTasks(statusRes.tasks ?? []);
      setPendingApprovals(statusRes.pending_approvals ?? []);
    } catch {
      // Non-blocking enrichment
    }
  }, [isOperator, canSwitchModel]);

  useEffect(() => {
    if (isOperator) {
      void loadOperatorMetadata();
    }
  }, [isOperator, loadOperatorMetadata]);

  const openModelSelector = async () => {
    setModelSheetOpen(true);
    setModelLoading(true);
    try {
      const res = await operatorApi.models();
      if (res?.models) {
        setAvailableModels(res.models);
      }
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Could not fetch model options',
        tone: 'danger',
      });
    } finally {
      setModelLoading(false);
    }
  };

  const openHistoryDrawer = async () => {
    setHistorySheetOpen(true);
    if (canSwitchModel) {
      operatorApi
        .conversations()
        .then((res) => setOperatorSessions(res.conversations ?? []))
        .catch(() => {});
    }
  };

  const handleSelectModel = async (provider: string, model: string) => {
    if (!canSwitchModel) {
      toast.show({ message: 'Administrator authority required to switch Nari model.', tone: 'default' });
      return;
    }
    setModelSwitching(true);
    haptic.medium();
    try {
      await operatorApi.setActiveModel(provider, model);
      toast.show({
        message: `Switched Nari model to ${provider.toUpperCase()}: ${model}`,
        tone: 'success',
      });
      await loadOperatorMetadata();
      setModelSheetOpen(false);
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Failed to switch model',
        tone: 'danger',
      });
    } finally {
      setModelSwitching(false);
    }
  };

  const [awaitingWorkerNotice, setAwaitingWorkerNotice] = useState(false);

  const loadThread = useCallback(async () => {
    if (!cleanHandle) {
      setLoading(false);
      return;
    }
    setLoadError(null);
    try {
      const data = await fetchDirectMessages(cleanHandle);
      setMessages(data);
      void markConversationReadOnServer(cleanHandle);
    } catch (err) {
      setLoadError({
        kind: toUiErrorKind(err),
        message: err instanceof Error ? err.message : 'Unable to load conversation.',
      });
    } finally {
      setLoading(false);
    }
  }, [cleanHandle]);

  useEffect(() => {
    void loadThread();
    return subscribeDirectMessages(me.id, () => {
      void loadThread();
      if (isOperator && canSwitchModel) void loadOperatorMetadata();
    });
  }, [loadThread, me.id, isOperator, canSwitchModel, loadOperatorMetadata]);

  // Poll live status while an admin DM task to Nari is actively planning or executing.
  const hasActiveLiveTask = useMemo(
    () => isOperator && canSwitchModel && liveTasks.some((t) => describeTaskStage(t).active),
    [isOperator, canSwitchModel, liveTasks],
  );

  useEffect(() => {
    if (!hasActiveLiveTask) return;
    const t = setInterval(() => {
      void loadOperatorMetadata();
      void loadThread();
    }, 3500);
    return () => clearInterval(t);
  }, [hasActiveLiveTask, loadOperatorMetadata, loadThread]);

  // Surface honest pending notice if latest DM from user to Nari awaits reply past 12s.
  useEffect(() => {
    if (!isOperator || messages.length === 0) {
      setAwaitingWorkerNotice(false);
      return;
    }
    const last = messages[messages.length - 1];
    if (last.senderId !== me.id) {
      setAwaitingWorkerNotice(false);
      return;
    }
    const elapsed = Date.now() - new Date(last.createdAt).getTime();
    if (elapsed >= 12_000) {
      setAwaitingWorkerNotice(true);
      return;
    }
    setAwaitingWorkerNotice(false);
    const timer = setTimeout(() => setAwaitingWorkerNotice(true), Math.max(1000, 12_000 - elapsed));
    return () => clearTimeout(timer);
  }, [isOperator, messages, me.id]);

  const pickPhoto = async () => {
    try {
      if (Platform.OS !== 'web') {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          toast.show({ message: 'Allow photo access to send pictures.', tone: 'danger' });
          return;
        }
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: false,
        quality: 0.9,
      });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      setAttachedImage({ uri: a.uri, width: a.width, height: a.height });
      haptic.select();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not open your photos', tone: 'danger' });
    }
  };

  const sendPhoto = async () => {
    if (!attachedImage || sending) return;
    const photo = attachedImage;
    const caption = draft.trim();
    const prevReply = replyTo;
    const finalCaption = caption && prevReply ? formatQuotedDm(prevReply, caption) : caption;
    setSending(true);
    haptic.light();
    const localId = `local-${Date.now()}`;
    const optimistic: DirectMessage = {
      id: localId,
      senderId: me.id,
      recipientId: peer?.id ?? 'peer',
      body: finalCaption || '📷 Photo',
      messageType: 'image',
      imageUrl: photo.uri,
      imageWidth: photo.width ?? null,
      imageHeight: photo.height ?? null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setPhotoProgress((prev) => ({ ...prev, [localId]: 0 }));
    setAttachedImage(null);
    setDraft('');
    setReplyTo(null);
    try {
      const saved = await sendDirectImage(cleanHandle, me.id, photo.uri, finalCaption, (p) => {
        const pct = formatUploadPercent(p.sent, p.total);
        if (pct !== null) {
          setPhotoProgress((prev) => ({ ...prev, [localId]: pct }));
        }
      });
      setMessages((prev) => prev.map((m) => (m.id === localId ? saved : m)));
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== localId));
      setAttachedImage((cur) => cur ?? photo);
      setDraft((cur) => cur || caption);
      if (prevReply) setReplyTo((cur) => cur ?? prevReply);
      toast.show({ message: err instanceof Error ? err.message : 'Photo failed to send', tone: 'danger' });
    } finally {
      setPhotoProgress((prev) => {
        const next = { ...prev };
        delete next[localId];
        return next;
      });
      setSending(false);
    }
  };

  const sendTextOrAttachment = async (overrideText?: string) => {
    if (attachedImage && overrideText === undefined) return sendPhoto();
    const rawText = (overrideText ?? draft).trim() || (attachedDrama ? `Check out ${attachedDrama.title}!` : '');
    if (!rawText || sending) return;
    const activeReply = overrideText === undefined ? replyTo : null;
    const outgoingBody = activeReply ? formatQuotedDm(activeReply, rawText) : rawText;
    setSending(true);
    haptic.light();
    const optimistic: DirectMessage = {
      id: `local-${Date.now()}`,
      senderId: me.id,
      recipientId: peer?.id ?? 'peer',
      body: outgoingBody,
      sharedDramaId: attachedDrama?.id,
      createdAt: new Date().toISOString(),
    };
    const sharedDramaObj = attachedDrama;
    const prevDraft = draft;
    setMessages((prev) => [...prev, optimistic]);
    if (overrideText === undefined) {
      setDraft('');
      setReplyTo(null);
    }
    const sharedId = sharedDramaObj?.id;
    setAttachedDrama(null);

    try {
      const saved = await sendDirectMessage(cleanHandle, outgoingBody, { sharedDramaId: sharedId });
      setMessages((prev) => prev.map((m) => (m.id === optimistic.id ? saved : m)));
      if (isOperator && canSwitchModel) {
        setTimeout(() => void loadOperatorMetadata(), 900);
      }
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      if (overrideText === undefined && prevDraft) setDraft((cur) => cur || prevDraft);
      if (activeReply) setReplyTo((cur) => cur ?? activeReply);
      if (sharedDramaObj) setAttachedDrama((cur) => cur ?? sharedDramaObj);
      toast.show({
        message: err instanceof Error ? err.message : 'Message failed to send',
        tone: 'danger',
      });
    } finally {
      setSending(false);
    }
  };

  const handleStartReply = (m: DirectMessage) => {
    const parsed = parseQuotedDm(m.body);
    const senderLabel = m.senderId === me.id ? 'You' : peer?.displayName ?? `@${cleanHandle}`;
    const excerpt =
      parsed.text.trim() ||
      (m.messageType === 'image' ? 'Photo' : m.sharedDramaId ? 'Shared title' : m.sharedPostId ? 'Shared post' : 'Message');
    setReplyTo({ id: m.id, senderLabel, excerpt: excerpt.slice(0, 120) });
    setActiveMessage(null);
    haptic.select();
  };

  const handleCopyMessage = async (m: DirectMessage) => {
    const parsed = parseQuotedDm(m.body);
    const copyText = (parsed.text || m.body || '').trim();
    setActiveMessage(null);
    if (!copyText) return;
    try {
      await Clipboard.setStringAsync(copyText);
      haptic.light();
      toast.show({ message: 'Copied to clipboard', tone: 'success' });
    } catch {
      toast.show({ message: 'Could not copy message', tone: 'danger' });
    }
  };

  const handleSaveViewerPhoto = async (url: string) => {
    if (viewerSaving) return;
    setViewerSaving(true);
    haptic.light();
    try {
      if (Platform.OS === 'web') {
        const filename = `hallyu-photo-${Date.now()}.jpg`;
        try {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error('fetch failed');
          const blob = await resp.blob();
          const objectUrl = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = objectUrl;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
        } catch {
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          a.rel = 'noopener noreferrer';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
        }
        toast.show({ message: 'Photo saved', tone: 'success' });
        return;
      }

      let localUri = url;
      let tempPath: string | null = null;
      if (/^https?:/i.test(url)) {
        tempPath = `${FileSystem.cacheDirectory ?? ''}hallyu_dm_${Date.now()}.jpg`;
        const dl = await FileSystem.downloadAsync(url, tempPath);
        if (dl.status >= 400) throw new Error('Could not download photo');
        localUri = dl.uri;
      }
      const res = await saveImage(localUri, url);
      if (tempPath) {
        await FileSystem.deleteAsync(tempPath, { idempotent: true }).catch(() => {});
      }
      toast.show({
        message: res.already ? 'Already saved to Photos' : 'Saved to Hallyu album',
        tone: 'success',
      });
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Could not save photo',
        tone: 'danger',
      });
    } finally {
      setViewerSaving(false);
    }
  };

  const handleSend = () => sendTextOrAttachment();

  const handleVoice = async () => {
    if (voicePhase === 'sending') return;
    if (voicePhase === 'idle') {
      try {
        await startVoiceNote();
        haptic.medium();
        setVoicePhase('recording');
      } catch (err) {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not start recording',
          tone: 'danger',
        });
      }
      return;
    }

    setVoicePhase('sending');
    haptic.light();
    try {
      const clip = await stopVoiceNote();
      const result = await voiceApi.turn({ audioBase64: clip.audioBase64, mimeType: clip.mimeType });
      if (result.transcript) {
        toast.show({ message: `Heard: ${result.transcript}`, tone: 'success' });
      }
      await loadThread();
      if (isOperator && canSwitchModel) void loadOperatorMetadata();
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'The voice note could not be sent',
        tone: 'danger',
      });
    } finally {
      setVoicePhase('idle');
    }
  };

  const handleCancelVoice = async () => {
    await cancelVoiceNote();
    setVoicePhase('idle');
  };

  useEffect(() => () => {
    void cancelVoiceNote();
    void stopVoicePlayback();
  }, []);

  const handleCancelTask = async (taskId: string) => {
    setCardBusyId(`task:${taskId}`);
    try {
      await operatorApi.cancelTask(taskId, 'Cancelled from Hallyu AI Chat');
      toast.show({ message: 'Task cancelled', tone: 'default' });
      await loadOperatorMetadata();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Cancel failed', tone: 'danger' });
    } finally {
      setCardBusyId(null);
    }
  };

  const handleRetryTask = async (taskId: string) => {
    setCardBusyId(`task:${taskId}`);
    try {
      await operatorApi.retryTask(taskId);
      toast.show({ message: 'Task re-queued for execution', tone: 'success' });
      await loadOperatorMetadata();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Retry failed', tone: 'danger' });
    } finally {
      setCardBusyId(null);
    }
  };

  const handleDecideApproval = async (approvalId: string, decision: 'approved' | 'rejected', note?: string) => {
    setCardBusyId(`approval:${approvalId}`);
    try {
      await operatorApi.decideApproval(approvalId, decision, note);
      haptic.success();
      toast.show({
        message: decision === 'approved' ? 'Approved & queued execution' : 'Approval rejected',
        tone: 'success',
      });
      await loadOperatorMetadata();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Decision failed', tone: 'danger' });
    } finally {
      setCardBusyId(null);
    }
  };

  const latestRelevantTask = useMemo(() => {
    if (!isOperator || liveTasks.length === 0) return null;
    const head = liveTasks[0];
    const stage = describeTaskStage(head);
    if (stage.active || stage.failed || pendingApprovals.length > 0) return head;
    return null;
  }, [isOperator, liveTasks, pendingApprovals]);

  return (
    <Screen
      header={
        <TopBar
          mode="stack"
          title={peer?.displayName ?? (isOperator ? 'Hallyu AI · Nari' : `@${cleanHandle}`)}
          subtitle={
            isOperator
              ? activeModel
                ? `Nari · ${activeModel.label} (${activeModel.model_id})`
                : 'Nari · Hallyu AI Intelligence'
              : undefined
          }
          right={
            isOperator ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Pressable
                  onPress={() => router.push('/nari')}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Open Nari Chat — real AI models"
                  style={styles.headerIconBtn}
                >
                  <Ionicons name="chatbubbles-outline" size={16} color={colors.accent} />
                </Pressable>
                <Pressable
                  onPress={() => void openHistoryDrawer()}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Search conversation history"
                  style={styles.headerIconBtn}
                >
                  <Ionicons name="search-outline" size={16} color={colors.textPrimary} />
                </Pressable>
                {canSwitchModel ? (
                  <Pressable
                    onPress={() => router.push('/operator')}
                    hitSlop={6}
                    accessibilityRole="button"
                    accessibilityLabel="Open Hallyu AI Operator Workspace"
                    style={styles.headerIconBtn}
                  >
                    <Ionicons name="terminal-outline" size={16} color={colors.textPrimary} />
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    haptic.select();
                    void openModelSelector();
                  }}
                  hitSlop={6}
                  accessibilityRole="button"
                  accessibilityLabel="Nari model and provider settings"
                  style={styles.modelHeaderBadge}
                >
                  <Ionicons name="sparkles" size={13} color={colors.accent} />
                  <Text variant="caption" style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>
                    {activeModel?.label ?? 'Model'}
                  </Text>
                </Pressable>
              </View>
            ) : peer ? (
              <Pressable onPress={() => router.push(`/user/${peer.handle}`)} hitSlop={8} accessibilityRole="link">
                <Avatar uri={peer.avatarUrl} name={peer.displayName} size="sm" />
              </Pressable>
            ) : undefined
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
          contentContainerStyle={{ padding: space.margin, gap: space.x3 }}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
          ListFooterComponent={(
            isOperator && (latestRelevantTask || pendingApprovals.length > 0) ? (
              <View style={{ gap: space.x2, marginTop: space.x2 }}>
                {latestRelevantTask ? (
                  <TaskProgressCard
                    task={latestRelevantTask}
                    onCancel={(id) => void handleCancelTask(id)}
                    onRetry={(id) => void handleRetryTask(id)}
                    busy={cardBusyId === `task:${latestRelevantTask.id}`}
                  />
                ) : null}
                {pendingApprovals.slice(0, 2).map((app) => (
                  <ApprovalCard
                    key={app.id}
                    approval={app}
                    onDecide={(id, decision, note) => void handleDecideApproval(id, decision, note)}
                    busy={cardBusyId === `approval:${app.id}`}
                  />
                ))}
              </View>
            ) : null
          ) ?? undefined}
          ListEmptyComponent={
            loading ? (
              <View style={{ alignItems: 'center', paddingVertical: space.x12 }}>
                <ActivityIndicator color={colors.accent} />
              </View>
            ) : loadError ? (
              <ErrorState
                kind={loadError.kind}
                title="Could not load conversation"
                body={loadError.message}
                onRetry={() => {
                  setLoading(true);
                  void loadThread();
                }}
              />
            ) : (
            <View style={{ alignItems: 'center', paddingVertical: space.x8, gap: space.x3 }}>
              <Avatar uri={peer?.avatarUrl} name={peer?.displayName ?? cleanHandle} size="xl" />
              <Text variant="titleSmall">{peer?.displayName ?? (isOperator ? 'Hallyu AI · Nari' : `@${cleanHandle}`)}</Text>
              <Text variant="caption" tone="secondary" align="center" style={{ maxWidth: 320 }}>
                {isOperator
                  ? 'Nari is Hallyu’s AI companion and operations guide. Ask for K-drama recommendations, verified industry news, or executive operations.'
                  : 'Send a message or tap the film icon to share a drama recommendation.'}
              </Text>
              {isOperator ? (
                <View style={styles.starterGrid}>
                  {[
                    'Recommend a top-rated K-drama to start tonight',
                    'What worlds and dramas are trending on Hallyu right now?',
                    ...(canSwitchModel ? ['Summarize platform pulse and open moderation reports'] : []),
                  ].map((prompt) => (
                    <Pressable
                      key={prompt}
                      onPress={() => requireMember('message Nari', () => void sendTextOrAttachment(prompt))}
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
              ) : null}
            </View>
            )
          }
          renderItem={({ item: m, index }) => {
            const mine = m.senderId === me.id;
            const sharedDrama = m.sharedDramaId ? getDrama(m.sharedDramaId) : undefined;
            const sharedPost = m.sharedPostId ? getPost(m.sharedPostId) : undefined;
            const postAuthor = sharedPost ? getUser(sharedPost.authorId) : undefined;
            const showDateSep = shouldShowDaySeparator(messages[index - 1]?.createdAt, m.createdAt);
            const dateLabel = showDateSep ? formatDaySeparator(m.createdAt) : '';
            const parsed = parseQuotedDm(m.body);
            const uploadPct = photoProgress[m.id];
            const showTextBubble = !(
              m.messageType === 'image' &&
              !parsed.quote &&
              (!parsed.text || parsed.text === '📷 Photo')
            );

            return (
              <View style={{ gap: space.x2 }}>
                {showDateSep && dateLabel ? (
                  <View style={styles.daySeparator}>
                    <View style={styles.daySeparatorLine} />
                    <Text variant="caption" tone="tertiary" style={styles.daySeparatorText}>
                      {dateLabel}
                    </Text>
                    <View style={styles.daySeparatorLine} />
                  </View>
                ) : null}

                <View style={[styles.bubbleWrap, mine ? styles.bubbleWrapMine : styles.bubbleWrapTheirs]}>
                  {sharedDrama ? (
                    <Pressable
                      onPress={() => router.push(`/drama/${sharedDrama.id}`)}
                      style={styles.embedCard}
                      accessibilityRole="link"
                      accessibilityLabel={`Open ${sharedDrama.title}`}
                    >
                      <Poster drama={sharedDrama} width={44} rounded={radius.xs} />
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="overline" tone="accent">
                          SHARED TITLE
                        </Text>
                        <Text variant="titleSmall" numberOfLines={1}>
                          {sharedDrama.title}
                        </Text>
                        <Text variant="caption" tone="secondary" numberOfLines={1}>
                          {sharedDrama.year}
                          {sharedDrama.rating ? ` · ★ ${sharedDrama.rating.toFixed(1)}` : ''}
                        </Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                    </Pressable>
                  ) : null}

                  {sharedPost ? (
                    <Pressable
                      onPress={() => router.push(`/post/${sharedPost.id}`)}
                      style={styles.embedCard}
                      accessibilityRole="link"
                      accessibilityLabel="Open shared post"
                    >
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text variant="overline" tone="accent">
                          POST BY @{postAuthor?.handle ?? 'member'}
                        </Text>
                        <Text variant="bodySmall" numberOfLines={2}>
                          {sharedPost.verdict || sharedPost.title || sharedPost.body}
                        </Text>
                      </View>
                      <Ionicons name="open-outline" size={16} color={colors.textTertiary} />
                    </Pressable>
                  ) : null}

                  {m.messageType === 'image' ? (
                    <Pressable
                      onPress={() => m.imageUrl && !m.id.startsWith('local-') && setViewerUrl(m.imageUrl)}
                      onLongPress={() => {
                        haptic.select();
                        setActiveMessage(m);
                      }}
                      accessibilityRole="imagebutton"
                      accessibilityLabel="Open photo"
                      style={[
                        styles.photo,
                        { aspectRatio: m.imageWidth && m.imageHeight ? Math.min(Math.max(m.imageWidth / m.imageHeight, 0.6), 1.8) : 1 },
                      ]}
                    >
                      {m.imageUrl ? (
                        <ExpoImage source={{ uri: m.imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                      ) : (
                        <View style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="image-outline" size={28} color={colors.textTertiary} />
                        </View>
                      )}
                      {m.id.startsWith('local-') ? (
                        <View style={[StyleSheet.absoluteFill, styles.photoSending]}>
                          <ActivityIndicator color="#fff" />
                          {typeof uploadPct === 'number' ? (
                            <Text style={styles.photoPctText}>{uploadPct}%</Text>
                          ) : null}
                          {typeof uploadPct === 'number' ? (
                            <View style={styles.photoProgressTrack}>
                              <View style={[styles.photoProgressFill, { width: `${Math.max(6, uploadPct)}%` }]} />
                            </View>
                          ) : null}
                        </View>
                      ) : null}
                    </Pressable>
                  ) : null}

                  {showTextBubble ? (
                    <Pressable
                      onLongPress={() => {
                        haptic.select();
                        setActiveMessage(m);
                      }}
                      style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}
                    >
                      {parsed.quote ? (
                        <View style={[styles.quoteBlock, mine ? styles.quoteBlockMine : styles.quoteBlockTheirs]}>
                          <Text
                            variant="caption"
                            numberOfLines={1}
                            style={{
                              fontFamily: fonts.semibold,
                              color: mine ? 'rgba(255,255,255,0.92)' : colors.accentText,
                            }}
                          >
                            {parsed.quote.senderLabel}
                          </Text>
                          <Text
                            variant="caption"
                            numberOfLines={2}
                            style={{
                              color: mine ? 'rgba(255,255,255,0.78)' : colors.textSecondary,
                            }}
                          >
                            {parsed.quote.excerpt}
                          </Text>
                        </View>
                      ) : null}
                      {!mine && isOperator ? (
                        <>
                          <Markdown source={parsed.text || m.body} />
                          <CitationsAndLinksCard text={parsed.text || m.body} />
                        </>
                      ) : parsed.text ? (
                        <Text variant="body" style={{ color: mine ? colors.onAccent : colors.textPrimary }}>
                          {parsed.text}
                        </Text>
                      ) : null}
                    </Pressable>
                  ) : null}

                  <View style={styles.msgFooterRow}>
                    <Text variant="caption" tone="tertiary" style={{ fontSize: 10, marginHorizontal: 4 }}>
                      {timeAgo(m.createdAt)}
                    </Text>
                    {!m.id.startsWith('local-') ? (
                      <Pressable
                        onPress={() => handleStartReply(m)}
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel="Reply to message"
                        style={styles.inlineActionBtn}
                      >
                        <Ionicons name="return-up-back-outline" size={13} color={colors.textTertiary} />
                      </Pressable>
                    ) : null}
                    {!mine && isOperator ? <VoiceReplyButton text={m.body} /> : null}
                  </View>
                </View>
              </View>
            );
          }}
        />

        {replyTo ? (
          <View style={styles.replyPreview}>
            <View style={styles.replyBar} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="caption" tone="accent" style={{ fontFamily: fonts.semibold }}>
                Replying to {replyTo.senderLabel}
              </Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {replyTo.excerpt}
              </Text>
            </View>
            <IconButton icon="close" size={16} label="Cancel reply" onPress={() => setReplyTo(null)} />
          </View>
        ) : null}

        {attachedDrama ? (
          <View style={styles.attachPreview}>
            <Poster drama={attachedDrama} width={28} rounded={4} />
            <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
              Sharing {attachedDrama.title}
            </Text>
            <IconButton icon="close" size={16} label="Remove attached drama" onPress={() => setAttachedDrama(null)} />
          </View>
        ) : null}

        {attachedImage ? (
          <View style={styles.attachPreview}>
            <ExpoImage source={{ uri: attachedImage.uri }} style={styles.attachThumb} contentFit="cover" />
            <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
              Photo ready · add a caption or send
            </Text>
            <IconButton icon="close" size={16} label="Remove photo" onPress={() => setAttachedImage(null)} />
          </View>
        ) : null}

        {voicePhase === 'recording' ? (
          <View style={styles.voiceBanner}>
            <Ionicons name="mic" size={14} color={colors.danger} />
            <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
              Recording… tap stop to hand this to Nari.
            </Text>
            <Pressable
              onPress={() => void handleCancelVoice()}
              accessibilityRole="button"
              accessibilityLabel="Cancel voice note"
            >
              <Text variant="caption" tone="accent">
                Cancel
              </Text>
            </Pressable>
          </View>
        ) : null}

        {isOperator && awaitingWorkerNotice ? (
          <View style={styles.waitBanner}>
            <Ionicons name="time-outline" size={14} color={colors.warm} />
            <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
              Your message is saved in Nari’s queue and awaiting worker response.
            </Text>
            <Pressable onPress={() => void loadThread()} accessibilityRole="button" accessibilityLabel="Refresh Nari replies">
              <Text variant="caption" tone="accent">
                Check now
              </Text>
            </Pressable>
            {canSwitchModel ? (
              <Pressable onPress={() => router.push('/operator')} accessibilityRole="button" accessibilityLabel="Open Operator Workspace">
                <Text variant="caption" tone="secondary" style={{ marginLeft: 8 }}>
                  Workspace
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.composerBar, { paddingBottom: Math.max(insets.bottom, space.x2) }]}>
          <IconButton
            icon="film-outline"
            label="Attach a drama"
            filled
            onPress={() => setPickerOpen(true)}
          />
          {!isOperator ? (
            <IconButton
              icon="image-outline"
              label="Send a photo"
              filled
              disabled={sending}
              onPress={() => requireMember('send photos', () => void pickPhoto())}
            />
          ) : null}
          {isOperator ? (
            <IconButton
              icon={voicePhase === 'recording' ? 'stop' : 'mic-outline'}
              label={voicePhase === 'recording' ? 'Send voice note to Nari' : 'Send a voice note to Nari'}
              tone={voicePhase === 'recording' ? 'danger' : 'default'}
              filled
              disabled={voicePhase === 'sending'}
              onPress={() => requireMember('send voice notes', () => void handleVoice())}
            />
          ) : null}
          <TextInput
            value={draft}
            onChangeText={setDraft}
            placeholder={attachedImage ? 'Add a caption…' : `Message @${cleanHandle}…`}
            placeholderTextColor={colors.textTertiary}
            style={styles.input}
            multiline
            maxLength={2000}
            onKeyPress={(e) => {
              if (Platform.OS === 'web') {
                const native = e.nativeEvent as { key?: string; shiftKey?: boolean };
                if (native.key === 'Enter' && !native.shiftKey) {
                  e.preventDefault();
                  requireMember('send messages', () => void handleSend());
                }
              }
            }}
          />
          <Pressable
            onPress={() => requireMember('send messages', () => void handleSend())}
            disabled={sending || (!draft.trim() && !attachedDrama && !attachedImage)}
            style={[
              styles.sendBtn,
              !draft.trim() && !attachedDrama && !attachedImage ? { opacity: 0.4 } : null,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Send message"
          >
            <Ionicons name="paper-plane" size={18} color={colors.onAccent} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      <Modal visible={Boolean(viewerUrl)} transparent animationType="fade" onRequestClose={() => setViewerUrl(null)}>
        <View style={styles.viewer}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => setViewerUrl(null)}
            accessibilityLabel="Close photo"
          />
          {viewerUrl ? (
            <ExpoImage
              source={{ uri: viewerUrl }}
              style={{ width: '100%', height: '82%' }}
              contentFit="contain"
              pointerEvents="none"
            />
          ) : null}
          <View style={[styles.viewerActions, { top: insets.top + space.x3 }]}>
            {viewerUrl ? (
              <Pressable
                onPress={() => void handleSaveViewerPhoto(viewerUrl)}
                disabled={viewerSaving}
                style={styles.viewerActionBtn}
                accessibilityRole="button"
                accessibilityLabel="Save photo"
              >
                {viewerSaving ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Ionicons name="download-outline" size={21} color="#fff" />
                )}
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setViewerUrl(null)}
              style={styles.viewerActionBtn}
              accessibilityRole="button"
              accessibilityLabel="Close photo"
            >
              <Ionicons name="close" size={22} color="#fff" />
            </Pressable>
          </View>
        </View>
      </Modal>

      <Sheet
        visible={Boolean(activeMessage)}
        onClose={() => setActiveMessage(null)}
        title="Message"
        subtitle={activeMessage ? timeAgo(activeMessage.createdAt) : undefined}
      >
        {activeMessage ? (
          <View style={{ gap: 2 }}>
            <SheetRow
              icon="return-up-back-outline"
              label="Reply"
              onPress={() => handleStartReply(activeMessage)}
            />
            {(parseQuotedDm(activeMessage.body).text || activeMessage.body) &&
            activeMessage.body !== '📷 Photo' ? (
              <SheetRow
                icon="copy-outline"
                label="Copy text"
                onPress={() => void handleCopyMessage(activeMessage)}
              />
            ) : null}
            {activeMessage.messageType === 'image' && activeMessage.imageUrl ? (
              <SheetRow
                icon="download-outline"
                label="Save photo"
                onPress={() => {
                  const url = activeMessage.imageUrl;
                  setActiveMessage(null);
                  if (url) void handleSaveViewerPhoto(url);
                }}
              />
            ) : null}
          </View>
        ) : null}
      </Sheet>

      {isOperator ? (
        <>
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
          <AiHistorySheet
            visible={historySheetOpen}
            onClose={() => setHistorySheetOpen(false)}
            messages={messages}
            onJumpToMessage={(index) => {
              try {
                listRef.current?.scrollToIndex({ index, animated: true });
              } catch {
                // fallback if not yet measured
              }
            }}
            isAdmin={canSwitchModel}
            conversations={operatorSessions}
            onOpenOperator={(convId) =>
              router.push(convId ? (`/operator?conversationId=${convId}` as never) : ('/operator' as never))
            }
          />
        </>
      ) : null}

      <DramaPickerSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Recommend a title in chat"
        onPick={(d) => {
          setAttachedDrama(d);
          setPickerOpen(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  bubbleWrap: { maxWidth: '82%', gap: 4 },
  bubbleWrapMine: { alignSelf: 'flex-end', alignItems: 'flex-end' },
  bubbleWrapTheirs: { alignSelf: 'flex-start', alignItems: 'flex-start' },
  embedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    minWidth: 220,
  },
  bubble: {
    paddingHorizontal: space.x3 + 4,
    paddingVertical: space.x2 + 3,
    borderRadius: 22,
  },
  bubbleMine: {
    backgroundColor: colors.accent,
    borderBottomRightRadius: 6,
    shadowColor: colors.accent,
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  bubbleTheirs: {
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    borderBottomLeftRadius: 6,
  },
  msgFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  daySeparator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x2,
  },
  daySeparatorLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.borderSubtle,
  },
  daySeparatorText: {
    fontSize: 11,
    letterSpacing: 0.6,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
    backgroundColor: colors.surface1,
  },
  quoteBlock: {
    borderLeftWidth: 2,
    paddingLeft: space.x2,
    paddingVertical: 3,
    marginBottom: 6,
    borderRadius: 2,
    gap: 1,
  },
  quoteBlockMine: {
    borderLeftColor: 'rgba(255,255,255,0.75)',
    backgroundColor: 'rgba(0,0,0,0.14)',
    paddingRight: space.x2,
  },
  quoteBlockTheirs: {
    borderLeftColor: colors.accent,
    backgroundColor: colors.surface1,
    paddingRight: space.x2,
  },
  inlineActionBtn: {
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: radius.xs,
  },
  photo: {
    width: 240,
    maxWidth: '100%',
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
  },
  photoSending: {
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: space.x4,
  },
  photoPctText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#fff',
    fontVariant: ['tabular-nums'],
  },
  photoProgressTrack: {
    width: '78%',
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.22)',
    overflow: 'hidden',
  },
  photoProgressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  attachThumb: { width: 36, height: 36, borderRadius: radius.xs },
  viewer: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)', alignItems: 'center', justifyContent: 'center' },
  viewerActions: {
    position: 'absolute',
    right: space.margin,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
  },
  viewerActionBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255,255,255,0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: space.x2,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  replyBar: {
    width: 3,
    alignSelf: 'stretch',
    borderRadius: 2,
    backgroundColor: colors.accent,
  },
  attachPreview: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: space.x2,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  voiceBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: 6,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
  composerBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingTop: space.x3,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderStrong,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
  },
  input: {
    flex: 1,
    minHeight: 44,
    maxHeight: 112,
    paddingHorizontal: space.x4,
    paddingVertical: 11,
    borderRadius: 22,
    backgroundColor: colors.canvas,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    color: colors.textPrimary,
    fontSize: 15,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.accent,
    shadowOpacity: 0.45,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  headerIconBtn: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelHeaderBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(225, 29, 72, 0.12)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(225, 29, 72, 0.3)',
  },
  starterGrid: {
    width: '100%',
    maxWidth: 420,
    gap: space.x2,
    marginTop: space.x2,
  },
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
  waitBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: 6,
    backgroundColor: colors.surface1,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.borderSubtle,
  },
});
