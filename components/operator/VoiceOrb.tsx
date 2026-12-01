import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, View } from 'react-native';
import { colors } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';
import { SantaHat } from '../seasonal/SantaHat';

export type OrbMode = 'idle' | 'listening' | 'thinking' | 'speaking' | 'paused';

/**
 * The big voice-chat orb. It swells with your voice while listening, swirls while Nari thinks,
 * and pulses while she speaks. Flat and still under reduce motion.
 */
export function VoiceOrb({ size = 220, mode, level }: { size?: number; mode: OrbMode; level: number }) {
  const reduce = useReduceMotion();
  const { themeKey } = useSeasonal();
  const spin = useRef(new Animated.Value(0)).current;
  const lvl = useRef(new Animated.Value(0)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) return;
    spin.setValue(0);
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: mode === 'thinking' ? 1600 : 7000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [mode, reduce, spin]);

  useEffect(() => {
    if (reduce) return;
    Animated.timing(lvl, {
      toValue: mode === 'listening' ? level : 0,
      duration: 90,
      useNativeDriver: true,
    }).start();
  }, [level, lvl, mode, reduce]);

  useEffect(() => {
    if (reduce || (mode !== 'speaking' && mode !== 'thinking')) {
      pulse.setValue(0);
      return;
    }
    const d = mode === 'speaking' ? 380 : 900;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [mode, pulse, reduce]);

  const scale = Animated.add(
    Animated.add(1, Animated.multiply(lvl, 0.22)),
    Animated.multiply(pulse, mode === 'speaking' ? 0.07 : 0.03),
  );
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const counter = spin.interpolate({ inputRange: [0, 1], outputRange: ['360deg', '0deg'] });
  const dim = mode === 'paused' ? 0.45 : 1;

  return (
    <View style={{ width: size * 1.4, height: size * 1.4, alignItems: 'center', justifyContent: 'center', opacity: dim }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: size * 1.35,
          height: size * 1.35,
          borderRadius: size,
          backgroundColor: colors.accentGlow,
          opacity: Animated.add(0.08, Animated.multiply(lvl, 0.25)),
          transform: [{ scale }],
        }}
      />
      <Animated.View style={{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden', transform: [{ scale }] }}>
        <Animated.View style={{ position: 'absolute', left: -size * 0.25, top: -size * 0.25, width: size * 1.5, height: size * 1.5, transform: [{ rotate }] }}>
          <LinearGradient
            colors={[colors.accentGlow, colors.accent, '#1E1B4B', colors.accentGlow]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
        <Animated.View
          style={{
            position: 'absolute',
            left: size * 0.08,
            top: size * 0.05,
            width: size * 0.9,
            height: size * 0.9,
            borderRadius: size,
            opacity: 0.55,
            transform: [{ rotate: counter }],
          }}
        >
          <LinearGradient
            colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)', 'rgba(255,255,255,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 0.7, y: 0.9 }}
            style={{ flex: 1, borderRadius: size }}
          />
        </Animated.View>
      </Animated.View>
      {themeKey === 'christmas' ? (
        <SantaHat
          size={size * 0.55}
          style={{ position: 'absolute', top: size * 0.06, left: size * 0.32, transform: [{ rotate: '-18deg' }] }}
        />
      ) : null}
    </View>
  );
}
