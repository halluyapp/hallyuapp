import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { DramaListRow } from '../../components/drama/DramaCard';
import { FollowButton } from '../../components/drama/FollowButton';
import { OnboardingFrame } from '../../components/onboarding/OnboardingFrame';
import { UserRow } from '../../components/people/UserRow';
import { Text } from '../../components/ui/Text';
import { space } from '../../constants/theme';
import { haptic, useApp } from '../../lib/hooks';
import { recommendedDramas, recommendedPeople, trendingDramas } from '../../lib/selectors';

/** Step 4 — people and fandoms to follow. Pre-selected suggestions, each undoable. */
export default function PeopleStep() {
  const router = useRouter();
  const { state, dispatch } = useApp();
  const people = recommendedPeople(state, 5);
  const dramas = [...trendingDramas(state, 4), ...recommendedDramas(state, 4).map((r) => r.drama)].filter((d, i, a) => a.findIndex((x) => x.id === d.id) === i).slice(0, 6);
  const followed = state.follows.users.length + state.follows.dramas.length;
  const allSuggestedFollowed = people.every((p) => state.follows.users.includes(p.user.id));

  const followAllPeople = () => {
    haptic.success();
    for (const p of people) {
      if (!state.follows.users.includes(p.user.id)) {
        dispatch({ type: 'follow', kind: 'users', id: p.user.id, on: true });
      }
    }
  };

  return (
    <OnboardingFrame
      step={4}
      eyebrow="ACT IV · YOUR CIRCLE"
      title="Your people. Your fandoms."
      subtitle="Follow a few members and dramas so Following has a pulse from day one."
      helper={followed ? `Following ${followed}` : 'Follow at least one to fill your Following feed'}
      onContinue={() => {
        dispatch({ type: 'onboarding', patch: { step: 4 } });
        router.push('/(onboarding)/notifications');
      }}
    >
      <View style={styles.sectionHead}>
        <Text variant="overline" tone="secondary">
          Members with your taste
        </Text>
        {people.length > 0 && !allSuggestedFollowed ? (
          <Pressable onPress={followAllPeople} hitSlop={8} accessibilityRole="button">
            <Text variant="caption" tone="accent">
              Follow all
            </Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.group}>
        {people.map((p, idx) => (
          <View key={p.user.id} style={idx > 0 ? styles.divider : null}>
            <UserRow user={p.user} reason={p.reason} />
          </View>
        ))}
      </View>

      <Text variant="overline" tone="secondary" style={{ marginTop: space.x6, marginBottom: space.x2 }}>
        Fandoms worth joining
      </Text>
      <View style={styles.group}>
        {dramas.map((d, idx) => (
          <View key={d.id} style={idx > 0 ? styles.divider : null}>
            <DramaListRow
              drama={d}
              subtitle={`${d.status === 'airing' ? 'Airing now · ' : ''}${d.genres.slice(0, 2).join(', ')}`}
              right={<FollowButton kind="dramas" id={d.id} name={d.title} />}
            />
          </View>
        ))}
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  sectionHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: space.x2 },
  group: {
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: space.x3,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.06)' },
});
