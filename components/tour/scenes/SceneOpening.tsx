/**
 * SCENE 01 — THE HALLYU OPENING.
 * A premium streaming-launch-film title sequence: light sweep, drifting depth particles,
 * the wordmark, the four worlds, the identity line, and a poster mosaic that carries us
 * into the application opening. Everything is clock-driven.
 */
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors, fonts, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { DEMO_DRAMAS } from '../demoData';
import { easeInOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { Poster } from '../../ui/Poster';
import { Text } from '../../ui/Text';
import { clamp01 } from '../ui/bits';

const PARTICLE_X = [8, 22, 35, 51, 63, 77, 91, 14, 44, 68, 84, 29, 57, 72];
const PARTICLE_Y = [16, 64, 31, 78, 12, 49, 87, 41, 6, 55, 24, 70, 36, 92];
const PARTICLE_S = [2, 3, 2, 4, 2, 3, 2, 3, 4, 2, 3, 2, 3, 2];

/** Cue-driven show/hide with a soft fade — supports seek backwards. */
function useShowFlag(show: boolean, duration = 520): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(v, {
      toValue: show ? 1 : 0,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [show, duration, v]);
  return v;
}

export function SceneOpening() {
  const clock = useTourClock();
  const { on, beat, reduceMotion } = clock;

  const wordmarkOn = on('wordmark');
  const taglineOn = on('tagline');
  const mosaicOn = on('mosaic');

  const wordOpacity = useShowFlag(wordmarkOn, 700);
  const wordRise = useShowFlag(wordmarkOn, 700);
  const tagOpacity = useShowFlag(taglineOn, 600);
  const tagRise = useShowFlag(taglineOn, 600);
  const mosaicOpacity = useShowFlag(mosaicOn, 900);

  const w0 = useShowFlag(on('world-1'), 480);
  const w1 = useShowFlag(on('world-2'), 480);
  const w2 = useShowFlag(on('world-3'), 480);
  const w3 = useShowFlag(on('world-4'), 480);
  const worldOpacity = [w0, w1, w2, w3];
  const r0 = useShowFlag(on('world-1'), 480);
  const r1 = useShowFlag(on('world-2'), 480);
  const r2 = useShowFlag(on('world-3'), 480);
  const r3 = useShowFlag(on('world-4'), 480);
  const worldRise = [r0, r1, r2, r3];

  const sweepX = useRef(new Animated.Value(-280)).current;
  const mosaicY = useRef(new Animated.Value(60)).current;
  const flash = useRef(new Animated.Value(0)).current;
  const drift = useRef(new Animated.Value(0)).current;

  void beat;

  // Continuous, pause-safe drivers: light sweep, mosaic parallax, particle drift, end flash.
  useTourFrame((local) => {
    const sw = easeInOutCubic(progress(local, 11_500, 14_800));
    sweepX.setValue(-280 + sw * 980);
    mosaicY.setValue((1 - easeInOutCubic(progress(local, 8_800, 13_200))) * 60);
    flash.setValue(Math.pow(clamp01(progress(local, 14_400, 16_000)), 1.6));
    if (!reduceMotion) drift.setValue((local % 8000) / 8000);
  });

  const mosaicArt = useMemo(() => DEMO_DRAMAS.slice(0, 6), []);
  const tile = 84;

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#150710', '#08070B', colors.canvas]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />

      {/* Particle field (reduced-motion → still) */}
      {!reduceMotion
        ? PARTICLE_X.map((x, i) => {
            const t = drift.interpolate({ inputRange: [0, 1], outputRange: [0, -48] });
            const op = drift.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.05, 0.22, 0.05] });
            return (
              <Animated.View
                key={i}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: `${x}%`,
                  top: `${PARTICLE_Y[i]!}%`,
                  width: PARTICLE_S[i],
                  height: PARTICLE_S[i],
                  borderRadius: PARTICLE_S[i],
                  backgroundColor: i % 4 === 0 ? colors.accentGlow : '#FFFFFF',
                  opacity: op,
                  transform: [{ translateY: t }],
                }}
              />
            );
          })
        : null}

      {/* Poster mosaic rising from the depths */}
      <Animated.View style={[styles.mosaic, { opacity: mosaicOpacity, transform: [{ translateY: mosaicY }] }]} pointerEvents="none">
        <View style={styles.mosaicRow}>
          {mosaicArt.slice(0, 3).map((d) => (
            <Poster key={d.id} drama={d} width={tile} rounded={8} style={{ opacity: 0.5 }} />
          ))}
        </View>
        <View style={[styles.mosaicRow, { marginLeft: 34 }]}>
          {mosaicArt.slice(3, 6).map((d) => (
            <Poster key={d.id} drama={d} width={tile} rounded={8} style={{ opacity: 0.36 }} />
          ))}
        </View>
      </Animated.View>

      {/* Cinematic light sweep */}
      <Animated.View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
        <Animated.View
          style={{
            position: 'absolute',
            top: -140,
            bottom: -140,
            width: 200,
            transform: [{ translateX: sweepX }, { rotate: '16deg' }],
            opacity: 0.55,
          }}
        >
          <LinearGradient
            colors={['transparent', 'rgba(255,255,255,0.10)', 'rgba(255,31,78,0.18)', 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={{ flex: 1 }}
          />
        </Animated.View>
      </Animated.View>

      {/* Identity stack */}
      <View style={styles.center} pointerEvents="none">
        <Animated.View style={{ opacity: wordOpacity, transform: [{ translateY: wordRise.interpolate({ inputRange: [0, 1], outputRange: [0, 20] }) }] }}>
          <View style={styles.wordRow}>
            <Text style={styles.wordmark}>Hallyu</Text>
            <View style={styles.signal} />
          </View>
        </Animated.View>

        <View style={styles.worlds}>
          {/* Exactly four pills: the cue list supplies four opacity/rise drivers. */}
          {FANDOMS.slice(0, 4).map((f, i) => (
            <Animated.View
              key={f.id}
              style={[
                styles.worldPill,
                { borderColor: f.tint, opacity: worldOpacity[i], transform: [{ translateY: worldRise[i]!.interpolate({ inputRange: [0, 1], outputRange: [0, 14] }) }] },
              ]}
            >
              <Text style={{ fontSize: 13 }}>{f.flag}</Text>
              <Text variant="caption" style={{ color: f.tint, fontFamily: fonts.bold }}>
                {f.short}
              </Text>
            </Animated.View>
          ))}
        </View>

        <Animated.View style={{ opacity: tagOpacity, transform: [{ translateY: tagRise.interpolate({ inputRange: [0, 1], outputRange: [0, 16] }) }], marginTop: space.x6 }}>
          <Text style={styles.tagline}>One Community. Every World.</Text>
          <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: space.x2 }}>
            Every drama · every genre · every language
          </Text>
        </Animated.View>
      </View>

      {/* End-of-chapter flash into the application opening */}
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFillObject, { backgroundColor: '#FFFFFF', opacity: flash.interpolate({ inputRange: [0, 1], outputRange: [0, 0.9] }) }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x6 },
  wordRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'center' },
  wordmark: {
    color: colors.textPrimary,
    fontFamily: fonts.extrabold,
    fontSize: 56,
    lineHeight: 62,
    letterSpacing: -2,
  },
  signal: {
    width: 14,
    height: 14,
    borderRadius: 14,
    backgroundColor: colors.accent,
    marginLeft: 4,
    marginTop: 12,
    shadowColor: colors.accentGlow,
    shadowOpacity: 0.9,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 0 },
    elevation: 8,
  },
  worlds: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2, justifyContent: 'center', marginTop: space.x8 },
  worldPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: 'rgba(10,10,14,0.72)',
  },
  tagline: {
    color: colors.textPrimary,
    fontFamily: fonts.bold,
    fontSize: 22,
    lineHeight: 28,
    letterSpacing: -0.4,
    textAlign: 'center',
  },
  mosaic: { position: 'absolute', left: 0, right: 0, bottom: 40, alignItems: 'center', gap: space.x2 },
  mosaicRow: { flexDirection: 'row', gap: space.x2 },
});
