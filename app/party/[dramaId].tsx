import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Avatar } from '../../components/ui/Avatar';
import { Button } from '../../components/ui/Button';
import { Poster } from '../../components/ui/Poster';
import { Screen } from '../../components/ui/Screen';
import { EmptyState } from '../../components/ui/States';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { useToast } from '../../components/ui/Toast';
import { colors, fonts, radius, space } from '../../constants/theme';
import { catalog } from '../../lib/catalog';
import { adoptDramas } from '../../lib/catalogSync';
import { supabase } from '../../lib/api/client';
import { fetchDramasByUuids } from '../../lib/api/feed';
import { isUuid } from '../../lib/api/social';
import { haptic, useApp } from '../../lib/hooks';
import type { Drama } from '../../lib/model';
import {
  formatCountdownToIso,
  formatPartyClock,
  PARTY_REACTIONS,
  type PartyChatMessage,
  type PartyReactionBurst,
} from '../../lib/watchParty';

/**
 * Live Synchronized Watch Party Room per drama:
 * - Real-time Broadcast channel (`hallyu:party:{dramaId}`) for sync timer, burst reactions & chat
 * - Airing countdown when `nextEpisodeAt` is scheduled
 * - Spoiler shield toggle so members watching slower stay protected
 * - One-tap share/copy room invite link
 */
export default function WatchPartyRoom() {
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ dramaId: string; ep?: string }>();
  const { getDrama, me } = useApp();
  const storeDrama = getDrama(params.dramaId);
  const [resolvedDrama, setResolvedDrama] = useState<Drama | undefined>(undefined);
  const [resolving, setResolving] = useState(false);
  const drama = storeDrama ?? resolvedDrama;

  useEffect(() => {
    if (storeDrama || !params.dramaId) {
      setResolving(false);
      return;
    }
    let alive = true;
    const ctrl = new AbortController();
    setResolving(true);
    const load = async () => {
      try {
        if (isUuid(params.dramaId)) {
          const { dramas } = await fetchDramasByUuids([params.dramaId]);
          if (!alive) return;
          if (dramas[0]) {
            const [adopted] = adoptDramas(dramas);
            setResolvedDrama(adopted ?? dramas[0]);
            return;
          }
        }
        const m = /^tmdb-(?:(movie)-)?(\d+)$/.exec(params.dramaId);
        if (m) {
          const fetched = await catalog.getDrama(Number(m[2]), (m[1] as 'movie' | undefined) ?? 'tv', ctrl.signal);
          if (!alive) return;
          if (fetched) {
            const [adopted] = adoptDramas([fetched]);
            setResolvedDrama(adopted ?? fetched);
          }
        }
      } catch {
        // leave undefined so fallback renders cleanly
      } finally {
        if (alive) setResolving(false);
      }
    };
    void load();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [storeDrama, params.dramaId]);

  const [episodeNum, setEpisodeNum] = useState(Number(params.ep) || 1);
  const [partyRunning, setPartyRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [spoilerShield, setSpoilerShield] = useState(true);
  const [markSpoiler, setMarkSpoiler] = useState(false);
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<PartyChatMessage[]>(() => [
    {
      id: 'welcome_1',
      senderName: 'Hallyu Host',
      senderHandle: 'hallyu',
      body: 'Welcome to tonight’s Watch Party! Tap Start Sync Timer when you hit play so everyone reacts together.',
      createdAt: new Date().toISOString(),
    },
  ]);
  const [bursts, setBursts] = useState<PartyReactionBurst[]>([]);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);

  const countdown = useMemo(
    () => formatCountdownToIso(drama?.nextEpisodeAt),
    [drama?.nextEpisodeAt],
  );

  useEffect(() => {
    if (!partyRunning) return;
    const t = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [partyRunning]);

  useEffect(() => {
    const client = supabase;
    if (!drama || !client) return;
    const ch = client.channel(`hallyu:party:${drama.id}`);
    ch.on('broadcast', { event: 'chat' }, ({ payload }) => {
      if (!payload || typeof payload !== 'object') return;
      const msg = payload as PartyChatMessage;
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev.slice(-80), msg]));
    })
      .on('broadcast', { event: 'reaction' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const burst = payload as PartyReactionBurst;
        setBursts((prev) => [...prev.slice(-10), burst]);
      })
      .on('broadcast', { event: 'timer' }, ({ payload }) => {
        if (!payload || typeof payload !== 'object') return;
        const st = payload as { running: boolean; elapsedSec: number; episodeNum?: number };
        setPartyRunning(Boolean(st.running));
        if (typeof st.elapsedSec === 'number') setElapsedSec(st.elapsedSec);
        if (typeof st.episodeNum === 'number') setEpisodeNum(st.episodeNum);
      })
      .subscribe();

    channelRef.current = ch;
    return () => {
      void client.removeChannel(ch);
      channelRef.current = null;
    };
  }, [drama]);

  const sendReaction = (emoji: string) => {
    haptic.light();
    const burst: PartyReactionBurst = {
      id: `${Date.now()}_${Math.random()}`,
      emoji,
      senderName: me.displayName || 'Member',
      createdAt: Date.now(),
    };
    setBursts((prev) => [...prev.slice(-10), burst]);
    void channelRef.current?.send({ type: 'broadcast', event: 'reaction', payload: burst }).catch(() => {});
  };

  const toggleSyncTimer = () => {
    haptic.select();
    const nextRunning = !partyRunning;
    setPartyRunning(nextRunning);
    void channelRef.current
      ?.send({
        type: 'broadcast',
        event: 'timer',
        payload: { running: nextRunning, elapsedSec, episodeNum },
      })
      .catch(() => {});
  };

  const resetTimer = () => {
    haptic.light();
    setPartyRunning(false);
    setElapsedSec(0);
    void channelRef.current
      ?.send({
        type: 'broadcast',
        event: 'timer',
        payload: { running: false, elapsedSec: 0, episodeNum },
      })
      .catch(() => {});
  };

  const sendMessage = () => {
    const clean = input.trim();
    if (!clean) return;
    haptic.light();
    const msg: PartyChatMessage = {
      id: `m_${Date.now()}_${Math.random()}`,
      senderName: me.displayName || 'Guest Fan',
      senderHandle: me.handle || 'guest',
      body: clean,
      createdAt: new Date().toISOString(),
      isSpoiler: markSpoiler,
    };
    setMessages((prev) => [...prev.slice(-80), msg]);
    setInput('');
    setMarkSpoiler(false);
    void channelRef.current?.send({ type: 'broadcast', event: 'chat', payload: msg }).catch(() => {});
  };

  const copyInvite = async () => {
    if (!drama) return;
    const link = `https://hallyu.app/party/${drama.id}?ep=${episodeNum}`;
    await Clipboard.setStringAsync(link).catch(() => {});
    haptic.success();
    toast.show({ message: 'Watch Party link copied', icon: 'link-outline', tone: 'success' });
  };

  if (!drama) {
    return (
      <Screen>
        <TopBar title="Watch Party" />
        <EmptyState
          icon="tv-outline"
          title={resolving ? 'Joining Watch Party…' : 'Room unavailable'}
          body={
            resolving
              ? 'Loading drama details and syncing live room chat…'
              : 'Open any drama page to start a live synchronized Watch Party.'
          }
          actionLabel={resolving ? undefined : 'Explore dramas'}
          onAction={resolving ? undefined : () => router.replace('/(tabs)/explore')}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title="Watch Party"
        right={
          <Pressable onPress={() => void copyInvite()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Copy party invite link">
            <Ionicons name="share-outline" size={21} color={colors.textPrimary} />
          </Pressable>
        }
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.root}>
          {/* Room Header */}
          <View style={styles.headerCard}>
            <Poster drama={drama} width={52} rounded={radius.sm} />
            <View style={{ flex: 1, gap: 3 }}>
              <View style={styles.liveLine}>
                <View style={styles.liveDot} />
                <Text variant="caption" tone="accent" style={{ fontFamily: fonts.bold }}>
                  LIVE PARTY · EPISODE {episodeNum}
                </Text>
              </View>
              <Text variant="titleSmall" numberOfLines={1}>{drama.title}</Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {countdown || `${drama.year} · Watch together in sync`}
              </Text>
            </View>
            <View style={styles.epBtns}>
              <Pressable onPress={() => setEpisodeNum((e) => Math.max(1, e - 1))} style={styles.epBtn}>
                <Ionicons name="remove" size={14} color={colors.textPrimary} />
              </Pressable>
              <Pressable onPress={() => setEpisodeNum((e) => e + 1)} style={styles.epBtn}>
                <Ionicons name="add" size={14} color={colors.textPrimary} />
              </Pressable>
            </View>
          </View>

          {/* Synchronized Playback Clock */}
          <View style={styles.timerCard}>
            <View style={{ gap: 2 }}>
              <Text variant="caption" tone="tertiary">SYNC PLAYHEAD</Text>
              <Text variant="title" numeric style={{ fontFamily: fonts.extrabold, fontSize: 28 }}>
                {formatPartyClock(elapsedSec)}
              </Text>
            </View>
            <View style={{ flex: 1 }} />
            <Pressable onPress={resetTimer} style={styles.resetBtn} accessibilityRole="button" accessibilityLabel="Reset timer">
              <Ionicons name="refresh" size={16} color={colors.textSecondary} />
            </Pressable>
            <Button
              label={partyRunning ? 'Pause Sync' : 'Start Sync'}
              icon={partyRunning ? 'pause' : 'play'}
              size="sm"
              onPress={toggleSyncTimer}
            />
          </View>

          {/* Floating Reaction Bar */}
          <View style={styles.reactBar}>
            <View style={styles.reactButtons}>
              {PARTY_REACTIONS.map((emoji) => (
                <Pressable key={emoji} onPress={() => sendReaction(emoji)} style={styles.reactBtn} accessibilityRole="button" accessibilityLabel={`React ${emoji}`}>
                  <Text style={{ fontSize: 18 }}>{emoji}</Text>
                </Pressable>
              ))}
            </View>
            <Pressable
              onPress={() => {
                haptic.select();
                setSpoilerShield((s) => !s);
              }}
              style={[styles.shieldBtn, spoilerShield && styles.shieldBtnOn]}
              accessibilityRole="switch"
              accessibilityState={{ checked: spoilerShield }}
            >
              <Ionicons name={spoilerShield ? 'eye-off' : 'eye'} size={14} color={spoilerShield ? colors.accent : colors.textSecondary} />
              <Text variant="caption" style={{ color: spoilerShield ? colors.accentText : colors.textSecondary }}>
                Shield
              </Text>
            </Pressable>
          </View>

          {bursts.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 28 }} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
              {bursts.slice(-6).reverse().map((b) => (
                <Text key={b.id} variant="caption" tone="secondary">
                  {b.emoji} {b.senderName}
                </Text>
              ))}
            </ScrollView>
          ) : null}

          {/* Live Room Chat */}
          <ScrollView style={styles.chatList} contentContainerStyle={{ gap: 10, paddingVertical: 8 }} showsVerticalScrollIndicator={false}>
            {messages.map((m) => {
              const hidden = Boolean(m.isSpoiler && spoilerShield && !revealedIds[m.id]);
              return (
                <View key={m.id} style={styles.msgRow}>
                  <Avatar name={m.senderName} size="sm" />
                  <View style={styles.msgBody}>
                    <View style={styles.msgMeta}>
                      <Text variant="label" style={{ fontFamily: fonts.bold }}>{m.senderName}</Text>
                      <Text variant="caption" tone="tertiary">@{m.senderHandle}</Text>
                      {m.isSpoiler ? (
                        <Text variant="caption" tone="accent" style={{ fontFamily: fonts.bold }}>SPOILER</Text>
                      ) : null}
                    </View>
                    {hidden ? (
                      <Pressable
                        onPress={() => setRevealedIds((p) => ({ ...p, [m.id]: true }))}
                        style={styles.spoilerVeil}
                      >
                        <Ionicons name="eye-off-outline" size={14} color={colors.textSecondary} />
                        <Text variant="caption" tone="secondary">Spoiler hidden · Tap to reveal</Text>
                      </Pressable>
                    ) : (
                      <Text variant="bodySmall">{m.body}</Text>
                    )}
                  </View>
                </View>
              );
            })}
          </ScrollView>

          {/* Chat Composer */}
          <View style={styles.composer}>
            <Pressable
              onPress={() => setMarkSpoiler((s) => !s)}
              style={[styles.spoilerTagBtn, markSpoiler && styles.spoilerTagBtnActive]}
              accessibilityRole="button"
              accessibilityLabel="Mark next message as spoiler"
            >
              <Ionicons name="eye-off-outline" size={16} color={markSpoiler ? colors.onAccent : colors.textSecondary} />
            </Pressable>
            <TextInput
              value={input}
              onChangeText={setInput}
              onSubmitEditing={sendMessage}
              placeholder="React live with the room…"
              placeholderTextColor={colors.textTertiary}
              style={styles.chatInput}
              returnKeyType="send"
            />
            <Pressable onPress={sendMessage} style={styles.sendBtn} accessibilityRole="button" accessibilityLabel="Send message">
              <Ionicons name="send" size={16} color={colors.onAccent} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.margin, gap: space.x3 },
  headerCard: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3, borderRadius: radius.md, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  liveLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accent },
  epBtns: { flexDirection: 'row', gap: 4 },
  epBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  timerCard: { flexDirection: 'row', alignItems: 'center', gap: space.x2, padding: space.x3, borderRadius: radius.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderStrong },
  resetBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.surface1, alignItems: 'center', justifyContent: 'center' },
  reactBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  reactButtons: { flexDirection: 'row', gap: 6 },
  reactBtn: { width: 38, height: 36, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  shieldBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, height: 36, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  shieldBtnOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chatList: { flex: 1, borderRadius: radius.md, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: space.x3 },
  msgRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  msgBody: { flex: 1, gap: 2 },
  msgMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  spoilerVeil: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8, borderRadius: radius.sm, backgroundColor: colors.surface2, marginTop: 2 },
  composer: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  spoilerTagBtn: { width: 40, height: 42, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, alignItems: 'center', justifyContent: 'center' },
  spoilerTagBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chatInput: { flex: 1, height: 42, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, paddingHorizontal: 12, color: colors.textPrimary, fontSize: 15 },
  sendBtn: { width: 42, height: 42, borderRadius: radius.sm, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
});
