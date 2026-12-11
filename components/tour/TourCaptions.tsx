/**
 * Synchronized narration captions for the cinematic tour.
 * Always present as the fallback (and primary) voiceover track: when audio clips are
 * unavailable, muted, or blocked by autoplay policy, the film stays fully understandable.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, radius, shadows, space } from '../../constants/theme';
import { Text } from '../ui/Text';
import { useTourClock, useTourTick } from './tourClock';

export function TourCaptions() {
  const clock = useTourClock();
  useTourTick(6); // sample caption windows a few times per second

  const { scene } = clock;
  const narration = scene.narration;
  const local = clock.getLocalMs();
  const active = !!narration && local >= narration.at && local <= narration.end;

  const opacity = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(8)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: active ? 1 : 0,
        duration: clock.reduceMotion ? 0 : active ? 480 : 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(rise, {
        toValue: active ? 0 : 8,
        duration: clock.reduceMotion ? 0 : 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]).start();
  }, [active, opacity, rise, clock.reduceMotion]);

  if (!narration) return null;

  return (
    <Animated.View style={[styles.wrap, { opacity, transform: [{ translateY: rise }] }]} pointerEvents="none" accessibilityLiveRegion="polite">
      <View style={styles.pill}>
        <Text style={styles.caption} numberOfLines={3}>
          {narration.text}
        </Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 88,
    alignItems: 'center',
    paddingHorizontal: space.x5,
    zIndex: 30,
  },
  pill: {
    maxWidth: 660,
    backgroundColor: 'rgba(8,8,10,0.78)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    ...shadows.card,
  },
  caption: {
    color: colors.textPrimary,
    fontSize: 15.5,
    lineHeight: 22,
    fontFamily: 'Pretendard-Medium',
    textAlign: 'center',
    letterSpacing: 0.1,
    textShadowColor: 'rgba(0,0,0,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
