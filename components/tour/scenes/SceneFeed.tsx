import type { ComponentRef } from 'react';
/**
 * SCENE 04 — ENTERING THE HALLYU FEED.
 * The real Home timeline: wordmark bar, universe chips, For You / Following segments,
 * member posts with media, a natural camera scroll, a simulated reaction, a focus pull,
 * and the tap that opens the conversation.
 */
import { Ionicons } from '@expo/vector-icons';
import React, { useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { colors, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { Chip } from '../../ui/Chip';
import { IconButton } from '../../ui/IconButton';
import { Segmented } from '../../ui/Segmented';
import { Text } from '../../ui/Text';
import { TopBar, Wordmark } from '../../ui/TopBar';
import { FOCUS_POST, DEMO_POSTS, dramaById, userByHandle } from '../demoData';
import { easeInOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { DemoTabBar, cueWindow } from '../ui/bits';
import { DemoPostCard } from '../ui/DemoPostCard';

export function SceneFeed() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const contentScale = useRef(new Animated.Value(1)).current;
  const contentOpacity = useRef(new Animated.Value(1)).current;
  const reactPop = useRef(new Animated.Value(1)).current;

  const reacted = on('react');
  const focused = on('focus');
  const tapReact = cueWindow(local, 6_400, 1_000);
  const tapComment = cueWindow(local, 10_400, 1_000);

  // Natural scroll + closing push-in, both pause-safe. The scroll lands exactly on the
  // focus post so the reaction and comment taps happen on screen.
  useTourFrame((t) => {
    const y =
      easeInOutCubic(progress(t, 800, 5_600)) * 236 +
      easeInOutCubic(progress(t, 9_600, 14_200)) * 46;
    scrollRef.current?.scrollTo({ y: reduceMotion ? 0 : y, animated: false });
    const push = easeInOutCubic(progress(t, 11_600, 14_600));
    contentScale.setValue(1 + push * 0.16);
    contentOpacity.setValue(1 - push * 0.35);
  });

  // Reaction pop when the simulated tap lands. This value is JS-driven end to end
  // (setValue + spring on the same driver) so it never mixes drivers — that mix crashed Android.
  React.useEffect(() => {
    if (!reacted || reduceMotion) {
      reactPop.setValue(1);
      return;
    }
    reactPop.setValue(0.72);
    Animated.spring(reactPop, { toValue: 1, useNativeDriver: false, friction: 5, tension: 260 }).start();
  }, [reacted, reactPop, reduceMotion]);

  return (
    <View style={styles.root}>
      <TopBar
        mode="root"
        center={<Wordmark />}
        right={
          <>
            <IconButton icon="search-outline" label="Search" />
            <IconButton icon="flame-outline" label="Live events" />
            <View style={{ position: 'relative' }}>
              <IconButton icon="chatbubble-ellipses-outline" label="Direct messages" />
              <View style={styles.dmBadge} pointerEvents="none">
                <Text9>2</Text9>
              </View>
            </View>
          </>
        }
      />

      <View style={styles.chips}>
        <Chip label="All" size="sm" selected />
        {FANDOMS.slice(0, 4).map((f) => (
          <Chip key={f.id} label={f.short} size="sm" />
        ))}
      </View>

      <Segmented
        items={[
          { key: 'forYou', label: 'For You' },
          { key: 'following', label: 'Following' },
        ]}
        value="forYou"
        onChange={() => {}}
        style={styles.segments}
      />

      <Animated.View style={{ flex: 1, transform: [{ scale: contentScale }], opacity: contentOpacity }}>
        <ScrollView ref={scrollRef} scrollEventThrottle={16} showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
          <DemoPostCard post={DEMO_POSTS[3]!} author={userByHandle('mina')} drama={dramaById('business-proposal')} />

          <DemoPostCard
            post={FOCUS_POST}
            author={userByHandle('soojin')}
            drama={dramaById(FOCUS_POST.context.dramaId!)}
            focus={focused}
            reacted={reacted}
            reactionPressed={tapReact}
            commentPressed={tapComment}
          />

          {/* Community insert: voices rail (real Home's "Voices in your worlds") */}
          <View style={styles.insert}>
            <View style={styles.insertHead}>
              <Text11>Voices in your worlds</Text11>
              <Text12>See all</Text12>
            </View>
            <View style={styles.peopleRow}>
              {[userByHandle('jihoon'), userByHandle('hana'), userByHandle('mina')].map((u) => (
                <View key={u.id} style={styles.personCard}>
                  <View style={styles.personAvatar}>
                    <Ionicons name="person" size={22} color={colors.textSecondary} />
                  </View>
                  <Text13>{u.displayName}</Text13>
                  <Text12>{`@${u.handle}`}</Text12>
                </View>
              ))}
            </View>
          </View>

          {DEMO_POSTS.filter((p) => p.id !== FOCUS_POST.id && p.id !== 'demo-post-4').map((p) => (
            <DemoPostCard key={p.id} post={p} author={userByHandle(p.authorId.replace('demo-', ''))} drama={p.context.dramaId ? dramaById(p.context.dramaId) : undefined} />
          ))}

          <View style={styles.footer}>
            <Ionicons name="checkmark-done-outline" size={18} color={colors.textTertiary} />
            <Text12>You’re caught up on the social timeline.</Text12>
          </View>
        </ScrollView>
      </Animated.View>

      <DemoTabBar active="home" />
    </View>
  );
}

/* tiny local text helpers keep this file readable without prop drilling variants */
function Text9({ children }: { children: React.ReactNode }) {
  return <Text style={styles.badgeText}>{children}</Text>;
}
function Text11({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="titleSmall" style={{ flex: 1 }}>
      {children}
    </Text>
  );
}
function Text12({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="label" tone="secondary">
      {children}
    </Text>
  );
}
function Text13({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="label" numberOfLines={1}>
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  chips: { flexDirection: 'row', gap: space.x2, paddingHorizontal: space.margin, paddingBottom: space.x2 },
  segments: { marginHorizontal: space.margin, marginBottom: space.x2 },
  list: { paddingHorizontal: space.margin, paddingTop: space.x1, paddingBottom: 110 },
  dmBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 9.5, lineHeight: 11, color: colors.onAccent, fontFamily: 'Pretendard-Bold' },
  insert: {
    backgroundColor: colors.surface1,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x4,
    marginBottom: space.x3,
    gap: space.x3,
  },
  insertHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  peopleRow: { flexDirection: 'row', gap: space.x3 },
  personCard: { flex: 1, alignItems: 'center', gap: 4 },
  personAvatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footer: { alignItems: 'center', gap: 6, paddingVertical: space.x6 },
});
