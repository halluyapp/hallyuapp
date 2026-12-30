import type { ComponentRef } from 'react';
/**
 * SCENE 09 — DIRECT MESSAGES AND NOTIFICATIONS.
 * The real Messages list → a live conversation (typed message, simulated reply,
 * media sharing) → back to the Activity screen where the community's reactions land.
 * Nothing is sent: this is a presentation replica of the real interaction patterns.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { useReduceMotion } from '../../../lib/hooks';
import { Avatar } from '../../ui/Avatar';
import { IconButton } from '../../ui/IconButton';
import { SearchField } from '../../search/SearchField';
import { Segmented } from '../../ui/Segmented';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import {
  DEMO_ART,
  DEMO_NOTIFICATIONS,
  DM_OUTGOING_TEXT,
  DM_REPLY_TEXT,
  DEMO_THREAD,
} from '../demoData';
import { clamp01, progress } from '../tourScript';
import { useTourClock, useTourFrame, useTourTick } from '../tourClock';
import { CueRing, cueWindow, useTypedText } from '../ui/bits';

/** Three-dot typing indicator — ticks with the master clock (freezes on pause). */
function TypingDots() {
  useTourTick(8);
  const { getLocalMs } = useTourClock();
  const t = getLocalMs() / 300;
  return (
    <View style={styles.typing}>
      {[0, 1, 2].map((i) => {
        const phase = (Math.sin(t + i * 2.1) + 1) / 2;
        return <View key={i} style={[styles.typingDot, { opacity: 0.25 + phase * 0.75 }]} />;
      })}
    </View>
  );
}

function Bubble({ mine, children, enter }: { mine?: boolean; children: React.ReactNode; enter?: boolean }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(enter ? 0 : 1)).current;
  React.useEffect(() => {
    Animated.timing(v, {
      toValue: 1,
      duration: reduce ? 0 : 300,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [v, reduce]);
  return (
    <Animated.View
      style={[
        styles.bubbleWrap,
        { justifyContent: mine ? 'flex-end' : 'flex-start', opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] },
      ]}
    >
      <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>{children}</View>
    </Animated.View>
  );
}

export function SceneMessages() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const listOp = 1 - clamp01(progress(local, 2_100, 2_400));
  const chatOp = clamp01(progress(local, 2_100, 2_400)) * (1 - clamp01(progress(local, 12_800, 13_200)));
  const activityOp = clamp01(progress(local, 13_200, 13_600));

  const outgoing = useTypedText(DM_OUTGOING_TEXT, 3_400, 5_700);
  const sent = on('sent');
  const reply = on('reply');
  const peerTyping = on('peer-typing') && !reply;
  const photoSheet = on('photo-sheet') && !on('back');
  const tapRow = cueWindow(local, 1_800, 900);
  const tapSend = cueWindow(local, 6_000, 900);
  const tapPhoto = cueWindow(local, 11_000, 900);
  const pulseRow = on('notify-pulse');

  const listRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const pulse = useRef(new Animated.Value(1)).current;
  useTourFrame((t) => {
    if (reduceMotion) return;
    const p = clamp01(progress(t, 15_200, 15_500));
    pulse.setValue(1 + Math.sin(p * Math.PI) * 0.02);
  });
  React.useEffect(() => {
    if (!reduceMotion) listRef.current?.scrollTo({ y: 0, animated: false });
  }, [reduceMotion]);

  return (
    <View style={styles.root}>
      {/* ── Messages list ───────────────────────────────────────────── */}
      {listOp > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: listOp }]}>
          <TopBar mode="stack" title="Messages" />
          <View style={{ paddingHorizontal: space.margin, marginBottom: space.x3 }}>
            <SearchField placeholder="Search conversations or type @handle…" />
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.margin }}>
            <View>
              <CueRing show={tapRow} />
              <View style={[styles.convRow, tapRow && { backgroundColor: colors.surface1 }]}>
                <Avatar name="Soojin" size={48} />
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.convHead}>
                    <Text variant="titleSmall" numberOfLines={1}>Soojin</Text>
                    <Text variant="caption" tone="tertiary">2m</Text>
                  </View>
                  <Text variant="caption" tone="secondary" numberOfLines={1}>
                    Did you see the Episode 12 thread? The whole feed is crying 😭
                  </Text>
                </View>
                <View style={styles.unread}>
                  <Text style={styles.unreadText}>2</Text>
                </View>
              </View>
            </View>

            <View style={styles.convRow}>
              <View style={styles.nariAvatar}>
                <Ionicons name="sparkles" size={20} color={colors.accentText} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.convHead}>
                  <Text variant="titleSmall" numberOfLines={1}>@Nari</Text>
                  <Text variant="caption" tone="tertiary">1h</Text>
                </View>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  Ask me about any drama, episode or OST
                </Text>
              </View>
            </View>

            <View style={styles.convRow}>
              <Avatar name="Jihoon" size={48} />
              <View style={{ flex: 1, gap: 3 }}>
                <View style={styles.convHead}>
                  <Text variant="titleSmall" numberOfLines={1}>Jihoon</Text>
                  <Text variant="caption" tone="tertiary">Yesterday</Text>
                </View>
                <Text variant="caption" tone="secondary" numberOfLines={1}>
                  Sending you my finale theory spreadsheet 📊
                </Text>
              </View>
            </View>
          </ScrollView>
        </Animated.View>
      ) : null}

      {/* ── Conversation ────────────────────────────────────────────── */}
      {chatOp > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: chatOp }]}>
          <TopBar
            mode="stack"
            title="Soojin"
            subtitle="@soojin · active now"
            right={
              <>
                <IconButton icon="videocam-outline" label="Video call" />
                <IconButton icon="information-circle-outline" label="Details" />
              </>
            }
          />
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.thread}>
            <Text variant="caption" tone="tertiary" align="center" style={{ marginBottom: space.x2 }}>
              Today
            </Text>

            <Bubble>
              <Text variant="body">{DEMO_THREAD[0]!.body}</Text>
            </Bubble>
            <Bubble mine>
              <Text variant="body">Reading it now — your comment made me laugh out loud</Text>
            </Bubble>
            <Bubble>
              <Image source={DEMO_ART.postArt2} style={styles.dmImage} contentFit="cover" />
              <Text variant="caption" tone="secondary" style={{ marginTop: 6 }}>
                Posting my reaction edit tonight
              </Text>
            </Bubble>

            {(outgoing || sent) && (
              <Bubble mine enter={sent}>
                <Text variant="body">{sent ? DM_OUTGOING_TEXT : outgoing}</Text>
              </Bubble>
            )}

            {peerTyping ? (
              <Bubble>
                <TypingDots />
              </Bubble>
            ) : null}

            {reply ? (
              <Bubble enter>
                <Text variant="body">{DM_REPLY_TEXT}</Text>
              </Bubble>
            ) : null}
          </ScrollView>

          {/* Composer */}
          <View style={styles.composer}>
            <View>
              <CueRing show={tapPhoto} />
              <View style={styles.composerBtn}>
                <Ionicons name="image-outline" size={20} color={colors.textSecondary} />
              </View>
            </View>
            <View style={styles.composerInput}>
              <Text variant="body" style={{ color: outgoing && !sent ? colors.textPrimary : colors.textTertiary, flex: 1 }}>
                {sent ? DM_OUTGOING_TEXT : outgoing || 'Message Soojin…'}
                {outgoing && !sent && local < 5_700 ? <Text style={{ color: colors.accent }}>|</Text> : null}
              </Text>
            </View>
            <View>
              {tapSend ? <CueRing show /> : null}
              <View style={[styles.sendBtn, !(outgoing || sent) && styles.sendOff]}>
                <Ionicons name="arrow-up" size={18} color={outgoing || sent ? colors.onAccent : colors.textTertiary} />
              </View>
            </View>
          </View>

          {/* Media share sheet */}
          {photoSheet ? (
            <View style={styles.photoSheet}>
              <View style={styles.grabber} />
              <Text variant="titleSmall" style={{ marginBottom: space.x3 }}>Share a moment</Text>
              <View style={{ flexDirection: 'row', gap: space.x2 }}>
                {[DEMO_ART.postArt1, DEMO_ART.postArt2, DEMO_ART.glory].map((src, i) => (
                  <Image key={i} source={src} style={styles.photoCell} contentFit="cover" />
                ))}
              </View>
              <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: space.x3 }}>
                Photos stay in this conversation
              </Text>
            </View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* ── Activity ────────────────────────────────────────────────── */}
      {activityOp > 0.01 ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.layer, { opacity: activityOp }]}>
          <TopBar mode="root" title="Activity" large right={<IconButton icon="ellipsis-horizontal" label="More" />} />
          <Segmented
            items={[
              { key: 'all', label: 'All' },
              { key: 'social', label: 'Social', dot: true },
              { key: 'drama', label: 'Drama' },
              { key: 'mentions', label: 'Mentions' },
            ]}
            value="all"
            onChange={() => {}}
            style={{ marginHorizontal: space.margin, marginBottom: space.x2 }}
          />
          <ScrollView ref={listRef} showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: space.margin, paddingBottom: space.x12 }}>
            <Text variant="overline" tone="secondary" style={{ marginBottom: space.x2 }}>TODAY</Text>
            {DEMO_NOTIFICATIONS.slice(0, 3).map((n, i) => (
              <Animated.View
                key={n.id}
                style={[
                  styles.notifRow,
                  n.unread && styles.notifUnread,
                  i === 0 && pulseRow && { borderColor: colors.accent, transform: [{ scale: pulse }] },
                ]}
              >
                <View style={styles.notifIcon}>
                  <Ionicons
                    name={(n.icon === 'heart' ? 'heart' : n.icon === 'chatbubble' ? 'chatbubble' : n.icon === 'person-add' ? 'person-add' : 'sparkles') as keyof typeof Ionicons.glyphMap}
                    size={17}
                    color={n.icon === 'heart' ? colors.reaction.loved : colors.accentText}
                  />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="label" numberOfLines={1}>{n.title}</Text>
                  <Text variant="caption" tone="secondary" numberOfLines={2}>{n.body}</Text>
                  <Text variant="caption" tone="tertiary">{n.time} ago</Text>
                </View>
                {n.unread ? <View style={styles.notifDot} /> : null}
              </Animated.View>
            ))}

            <Text variant="overline" tone="secondary" style={{ marginTop: space.x4, marginBottom: space.x2 }}>EARLIER</Text>
            <View style={styles.notifRow}>
              <View style={styles.notifIcon}>
                <Ionicons name="sparkles" size={17} color={colors.accentText} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="label">Welcome to Hallyu</Text>
                <Text variant="caption" tone="secondary">Your spoiler shields are on and your feed is warming up.</Text>
                <Text variant="caption" tone="tertiary">1d ago</Text>
              </View>
            </View>
          </ScrollView>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  layer: { backgroundColor: colors.canvas },
  convRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x3,
    paddingHorizontal: space.x2,
    borderRadius: radius.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  convHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 },
  unread: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadText: { color: colors.onAccent, fontFamily: 'Pretendard-Bold', fontSize: 10.5 },
  nariAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thread: { paddingHorizontal: space.margin, paddingBottom: space.x4, gap: space.x2 },
  bubbleWrap: { flexDirection: 'row', marginVertical: 3 },
  bubble: { maxWidth: '82%', borderRadius: 16, paddingHorizontal: space.x3, paddingVertical: space.x2 },
  bubbleMine: { backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: 'rgba(225,29,72,0.4)', borderBottomRightRadius: 6 },
  bubbleTheirs: { backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderSubtle, borderBottomLeftRadius: 6 },
  dmImage: { width: 180, height: 120, borderRadius: 10, backgroundColor: colors.surface3 },
  typing: { flexDirection: 'row', gap: 5, paddingVertical: 4, paddingHorizontal: 2 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textSecondary },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: space.x3,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  composerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    minHeight: 42,
    backgroundColor: colors.surface1,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.x4,
    justifyContent: 'center',
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { backgroundColor: colors.surface3 },
  photoSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface2,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.margin,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingBottom: space.x6,
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, alignSelf: 'center', marginBottom: space.x3 },
  photoCell: { width: 76, height: 76, borderRadius: radius.sm, backgroundColor: colors.surface3 },
  notifRow: {
    flexDirection: 'row',
    gap: space.x3,
    alignItems: 'flex-start',
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x3,
    marginBottom: space.x2,
  },
  notifUnread: { borderColor: 'rgba(225,29,72,0.35)' },
  notifIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent, marginTop: 6 },
});
