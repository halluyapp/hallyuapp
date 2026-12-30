import type { ComponentRef } from 'react';
/**
 * SCENE 06 — COMMENTS AND COMMUNITY INTERACTIONS.
 * The real post-detail experience: discussion card, a conversation appearing in real time,
 * a comment being typed and posted, a reaction to someone else's contribution, and a calm
 * scroll through the thread. Fully simulated — nothing is written anywhere.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef } from 'react';
import { Animated, Easing, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { compact, timeAgo } from '../../../lib/format';
import { Avatar } from '../../ui/Avatar';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { DEMO_COMMENTS, FOCUS_POST, NEW_COMMENT_TEXT, dramaById, userByHandle } from '../demoData';
import { easeInOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { useReduceMotion } from '../../../lib/hooks';
import { CueRing, cueWindow, useTypedText } from '../ui/bits';
import { DemoPostCard } from '../ui/DemoPostCard';

function CommentRow({
  comment,
  show,
  reacted,
  tapReact,
}: {
  comment: (typeof DEMO_COMMENTS)[number];
  show: boolean;
  reacted?: boolean;
  tapReact?: boolean;
}) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(show ? 1 : 0)).current;
  React.useEffect(() => {
    Animated.timing(v, {
      toValue: show ? 1 : 0,
      duration: reduce ? 0 : 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [show, v, reduce]);
  const author = userByHandle(comment.authorId.replace('demo-', ''));
  const isOP = comment.authorId === FOCUS_POST.authorId;
  const count = comment.reactions.loved + (reacted ? 1 : 0);

  return (
    <Animated.View
      style={[
        styles.comment,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
        },
      ]}
    >
      <Avatar name={author.displayName} size={36} />
      <View style={{ flex: 1, gap: 4 }}>
        <View style={styles.commentMeta}>
          <Text variant="label" numberOfLines={1}>{author.displayName}</Text>
          {isOP ? (
            <View style={styles.op}>
              <Text style={styles.opText}>OP</Text>
            </View>
          ) : null}
          <Text variant="caption" tone="tertiary">{timeAgo(comment.createdAt)}</Text>
        </View>
        <Text variant="body" style={{ color: colors.textPrimary }}>{comment.body}</Text>
        <View style={styles.commentActions}>
          <View>
            {tapReact ? <CueRing show color={colors.reaction.loved} /> : null}
            <View style={styles.commentAction}>
              <Ionicons name={reacted ? 'heart' : 'heart-outline'} size={15} color={reacted ? colors.reaction.loved : colors.textSecondary} />
              <Text variant="caption" tone={reacted ? 'primary' : 'secondary'} numeric>{compact(count)}</Text>
            </View>
          </View>
          <View style={styles.commentAction}>
            <Ionicons name="chatbubble-outline" size={13} color={colors.textSecondary} />
            <Text variant="caption" tone="secondary">Reply</Text>
          </View>
        </View>
      </View>
    </Animated.View>
  );
}

export function SceneComments() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useTourFrame((t) => {
    const y = easeInOutCubic(progress(t, 11_800, 14_600)) * 110;
    scrollRef.current?.scrollTo({ y: reduceMotion ? 0 : y, animated: false });
  });

  const typed = useTypedText(NEW_COMMENT_TEXT, 5_600, 8_600);
  const sent = on('sent');
  const tapSend = cueWindow(local, 8_800, 900);
  const tapReact = cueWindow(local, 10_600, 1_000);
  const reactOn = on('react-comment');

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title="Discussion" subtitle="@soojin" />

      <ScrollView ref={scrollRef} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        <DemoPostCard
          post={{ ...FOCUS_POST, commentCount: FOCUS_POST.commentCount + (sent ? 1 : 0) }}
          author={userByHandle('soojin')}
          drama={dramaById(FOCUS_POST.context.dramaId!)}
          detail
          extraComment={sent}
        />

        <Text variant="overline" tone="secondary" style={{ marginBottom: space.x2 }}>
          {`${compact(FOCUS_POST.commentCount + (sent ? 1 : 0))} COMMENTS`}
        </Text>

        <CommentRow comment={DEMO_COMMENTS[0]!} show={on('c1')} />
        <CommentRow comment={DEMO_COMMENTS[1]!} show={on('c2')} reacted={reactOn} tapReact={tapReact} />
        <CommentRow comment={DEMO_COMMENTS[2]!} show={on('c3')} />

        {sent ? (
          <CommentRow
            show
            comment={{
              id: 'demo-c-new',
              postId: FOCUS_POST.id,
              authorId: 'demo-mina',
              createdAt: new Date().toISOString(),
              body: NEW_COMMENT_TEXT,
              spoiler: 'none',
              reactions: { loved: 2, cried: 0, screamed: 0, swooned: 1, laughed: 0, furious: 0 },
            }}
          />
        ) : null}
      </ScrollView>

      {/* Composer */}
      <View style={styles.composer}>
        <Avatar name="Mina Park" size={32} />
        <View style={styles.input}>
          <Text variant="body" style={{ color: typed ? colors.textPrimary : colors.textTertiary, flex: 1 }}>
            {typed || 'Add a comment…'}
            {typed && local < 8_600 ? <Text style={{ color: colors.accent }}>|</Text> : null}
          </Text>
          <View style={styles.spoilerChip}>
            <Ionicons name="shield-checkmark-outline" size={12} color={colors.textSecondary} />
            <Text variant="caption" tone="secondary">Spoiler</Text>
          </View>
        </View>
        <View>
          {tapSend ? <CueRing show /> : null}
          <View style={[styles.send, !typed && styles.sendOff]}>
            <Ionicons name="arrow-up" size={18} color={!typed ? colors.textTertiary : colors.onAccent} />
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  list: { paddingHorizontal: space.margin, paddingTop: space.x2, paddingBottom: space.x8 },
  comment: {
    flexDirection: 'row',
    gap: space.x3,
    paddingVertical: space.x3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  commentMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  op: { backgroundColor: colors.accentSoft, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1 },
  opText: { color: colors.accentText, fontFamily: 'Pretendard-Bold', fontSize: 10, lineHeight: 13 },
  commentActions: { flexDirection: 'row', alignItems: 'center', gap: space.x5 },
  commentAction: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 4, paddingVertical: 2 },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingVertical: space.x3,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: colors.canvas,
  },
  input: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    minHeight: 42,
    backgroundColor: colors.surface1,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
  },
  spoilerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.surface2,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendOff: { backgroundColor: colors.surface3 },
});
