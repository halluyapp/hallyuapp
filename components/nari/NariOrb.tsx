import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { colors } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';
import { SantaHat } from '../seasonal/SantaHat';

/** Nari's mark: a glowing accent orb with a sparkle. Breathes softly when `alive`; wears a Santa hat at Christmas. */
export function NariOrb({ size = 28, alive = false }: { size?: number; alive?: boolean }) {
  const { themeKey } = useSeasonal();
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!alive || reduce) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [alive, pulse, reduce]);

  return (
    <View style={{ width: size, height: size }}>
      <Animated.View
        style={{
          position: 'absolute',
          left: -size * 0.25,
          top: -size * 0.25,
          width: size * 1.5,
          height: size * 1.5,
          borderRadius: size,
          backgroundColor: colors.accentGlow,
          opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0, 0.22] }),
          transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1.1] }) }],
        }}
      />
      <LinearGradient
        colors={[colors.accentGlow, colors.accent]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name="sparkles" size={size * 0.52} color={colors.onAccent} />
      </LinearGradient>
      {themeKey === 'christmas' ? (
        <SantaHat
          size={size * 0.9}
          style={{ position: 'absolute', left: -size * 0.12, top: -size * 0.5, transform: [{ rotate: '-16deg' }] }}
        />
      ) : null}
    </View>
  );
}
