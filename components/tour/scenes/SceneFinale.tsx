/**
 * SCENE 11 — THE FINAL HALLYU EXPERIENCE.
 * A montage through the film's worlds, a return to the wordmark, the identity line,
 * and a real, functional call to action (create account / explore the community / sign in).
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { Button } from '../../ui/Button';
import { Chip } from '../../ui/Chip';
import { Poster } from '../../ui/Poster';
import { Text } from '../../ui/Text';
import { DEMO_POSTS, DEMO_DRAMAS, dramaById, userByHandle } from '../demoData';
import { clamp01, easeOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { DemoPostCard } from '../ui/DemoPostCard';

interface Props {
  onGetStarted: () => void;
  onOpenFeed: () => void;
  onSignIn: () => void;
}

/** One montage cell: a simplified, static glimpse of a real Hallyu surface. */
function MontageScreen({ kind, opacity }: { kind: string; opacity: Animated.Value | number }) {
  const body = (() => {
    switch (kind) {
      case 'feed':
        return (
          <View style={styles.mBody}>
            <DemoPostCard post={DEMO_POSTS[0]!} author={userByHandle('soojin')} drama={dramaById('crash-landing-on-you')} />
            <DemoPostCard post={DEMO_POSTS[1]!} author={userByHandle('hana')} drama={dramaById('goblin')} />
          </View>
        );
      case 'explore':
        return (
          <View style={styles.mBody}>
            <Text variant="titleLarge">Explore</Text>
            <View style={styles.mRail}>
              {DEMO_DRAMAS.slice(0, 3).map((d) => (
                <Poster key={d.id} drama={d} width={86} />
              ))}
            </View>
            <View style={styles.mRail}>
              {DEMO_DRAMAS.slice(3, 6).map((d) => (
                <Poster key={d.id} drama={d} width={86} />
              ))}
            </View>
          </View>
        );
      case 'community':
        return (
          <View style={styles.mBody}>
            <Text variant="titleLarge">The conversation</Text>
            {[1, 2, 3].map((i) => (
              <View key={i} style={styles.mComment}>
                <View style={styles.mAvatar} />
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={[styles.mLine, { width: '42%' }]} />
                  <View style={[styles.mLine, { width: '88%' }]} />
                  <View style={[styles.mLine, { width: '64%' }]} />
                </View>
              </View>
            ))}
          </View>
        );
      case 'profile':
        return (
          <View style={styles.mBody}>
            <View style={styles.mProfileHead}>
              <View style={styles.mBigAvatar} />
              <View style={{ gap: 6 }}>
                <View style={[styles.mLine, { width: 120 }]} />
                <View style={[styles.mLine, { width: 84 }]} />
              </View>
            </View>
            <View style={styles.mRail}>
              {DEMO_DRAMAS.slice(0, 4).map((d) => (
                <Poster key={d.id} drama={d} width={62} />
              ))}
            </View>
          </View>
        );
      default:
        return (
          <View style={styles.mBody}>
            <View style={styles.mBubbleMine} />
            <View style={styles.mBubbleTheirs} />
            <View style={[styles.mBubbleMine, { width: '58%' }]} />
            <View style={[styles.mBubbleTheirs, { width: '74%' }]} />
          </View>
        );
    }
  })();

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity }]} pointerEvents="none">
      <View style={styles.mScreen}>
        <View style={styles.mTop}>
          <Text style={styles.mWord}>Hallyu</Text>
        </View>
        <ScrollView scrollEnabled={false} showsVerticalScrollIndicator={false}>
          {body}
        </ScrollView>
        <View style={styles.mTab}>
          {[0, 1, 2, 3, 4].map((i) => (
            <View key={i} style={[styles.mTabDot, i === 0 && styles.mTabDotOn]} />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

export function SceneFinale({ onGetStarted, onOpenFeed, onSignIn }: Props) {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const montageOp = (start: number) => {
    const fadeIn = clamp01(progress(local, start, start + 240));
    const fadeOut = start >= 3_600 ? 1 : 1 - clamp01(progress(local, start + 640, start + 900));
    return Math.min(fadeIn, fadeOut);
  };
  const montageAlive = local < 4_900;

  const wordmarkOn = on('wordmark');
  const identityOn = on('identity');
  const ctaOn = on('cta');

  const converge = useRef(new Animated.Value(0)).current;
  const wordRise = useRef(new Animated.Value(0)).current;
  useTourFrame((t) => {
    converge.setValue(easeOutCubic(progress(t, 4_800, 5_600)));
    if (!reduceMotion) wordRise.setValue((1 - easeOutCubic(progress(t, 5_600, 6_300))) * 26);
    else wordRise.setValue(0);
  });

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#150710', '#0A070C', colors.canvas]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />

      {/* Montage */}
      {montageAlive ? (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: 1 - clamp01(progress(local, 4_600, 5_000)) }]}>
          <MontageScreen kind="feed" opacity={montageOp(0)} />
          <MontageScreen kind="explore" opacity={montageOp(900)} />
          <MontageScreen kind="community" opacity={montageOp(1_800)} />
          <MontageScreen kind="profile" opacity={montageOp(2_700)} />
          <MontageScreen kind="messages" opacity={montageOp(3_600)} />
        </Animated.View>
      ) : null}

      {/* Converging poster tile field */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.tileField,
          {
            opacity: clamp01(progress(local, 4_600, 5_000)) * (1 - clamp01(progress(local, 5_400, 5_900))),
            transform: [{ scale: converge.interpolate({ inputRange: [0, 1], outputRange: [1, 0.75] }) }],
          },
        ]}
      >
        {DEMO_DRAMAS.slice(0, 6).map((d, i) => (
          <Poster key={d.id} drama={d} width={78} rounded={10} style={{ opacity: 0.65 }} />
        ))}
      </Animated.View>

      {/* Wordmark + identity + CTA */}
      <View style={styles.center}>
        <Animated.View
          style={{
            opacity: wordmarkOn ? clamp01(progress(local, 5_600, 6_100)) : 0,
            transform: [{ translateY: wordRise }],
            alignItems: 'center',
          }}
          pointerEvents="none"
        >
          <View style={styles.wordRow}>
            <Text style={styles.wordmark}>Hallyu</Text>
            <View style={styles.signal} />
          </View>
        </Animated.View>

        {identityOn ? (
          <Animated.View style={{ alignItems: 'center', marginTop: space.x5, gap: space.x3 }} pointerEvents="none">
            <Text style={styles.identity}>Four Worlds. One Community.</Text>
            <View style={styles.worldRow}>
              {FANDOMS.map((f) => (
                <Chip key={f.id} label={`${f.flag} ${f.short}`} size="sm" />
              ))}
            </View>
          </Animated.View>
        ) : null}

        {ctaOn ? (
          <Animated.View style={styles.cta} pointerEvents="box-none">
            <Text variant="caption" tone="secondary" align="center" style={{ marginBottom: space.x1 }}>
              Your stories, your people, your Hallyu.
            </Text>
            <Button label="JOIN HALLYU" icon="sparkles" size="lg" block onPress={onGetStarted} accessibilityLabel="Join Hallyu — create your account" />
            <Button
              label="EXPLORE THE COMMUNITY"
              variant="secondary"
              iconRight="arrow-forward"
              size="lg"
              block
              onPress={onOpenFeed}
              accessibilityLabel="Explore the community as a guest"
            />
            <Button label="Sign in" variant="ghost" size="md" onPress={onSignIn} accessibilityLabel="Sign in to Hallyu" />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x6 },
  mScreen: {
    flex: 1,
    margin: space.x3,
    borderRadius: radius.lg,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.09)',
    overflow: 'hidden',
  },
  mTop: { paddingHorizontal: space.x4, paddingVertical: space.x3, borderBottomWidth: 1, borderBottomColor: colors.borderSubtle },
  mWord: { color: colors.textPrimary, fontFamily: fonts.extrabold, fontSize: 17, letterSpacing: -0.4 },
  mBody: { padding: space.x3, gap: space.x3 },
  mRail: { flexDirection: 'row', gap: space.x2 },
  mComment: { flexDirection: 'row', gap: space.x2, backgroundColor: colors.surface1, borderRadius: 12, padding: space.x3 },
  mAvatar: { width: 30, height: 30, borderRadius: 15, backgroundColor: colors.surface3 },
  mLine: { height: 8, borderRadius: 4, backgroundColor: colors.surface3 },
  mProfileHead: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  mBigAvatar: { width: 56, height: 56, borderRadius: 28, backgroundColor: colors.surface2, borderWidth: 2, borderColor: colors.accent },
  mBubbleMine: { alignSelf: 'flex-end', height: 42, width: '68%', borderRadius: 14, backgroundColor: colors.accentSoft, borderWidth: 1, borderColor: 'rgba(225,29,72,0.35)' },
  mBubbleTheirs: { alignSelf: 'flex-start', height: 42, width: '80%', borderRadius: 14, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.borderSubtle },
  mTab: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    height: 52,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
    backgroundColor: 'rgba(15,15,19,0.92)',
  },
  mTabDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.surface3 },
  mTabDotOn: { backgroundColor: colors.accent },
  tileField: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '18%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.x3,
    justifyContent: 'center',
    paddingHorizontal: space.x8,
  },
  wordRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' },
  wordmark: { color: colors.textPrimary, fontFamily: fonts.extrabold, fontSize: 54, lineHeight: 60, letterSpacing: -2 },
  signal: {
    width: 13,
    height: 13,
    borderRadius: 13,
    backgroundColor: colors.accent,
    marginLeft: 4,
    marginTop: 12,
    shadowColor: colors.accentGlow,
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  identity: { color: colors.textPrimary, fontFamily: fonts.bold, fontSize: 21, lineHeight: 27, letterSpacing: -0.3, textAlign: 'center' },
  worldRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, justifyContent: 'center' },
  cta: { marginTop: space.x8, width: '100%', maxWidth: 380, gap: space.x3 },
});
