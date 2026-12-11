/**
 * SCENE 02 — OPENING THE APPLICATION.
 * The real Midnight Premiere welcome screen, then the real Create-account screen with
 * simulated field entry and a simulated submit — then the onboarding frame arrives.
 * Presentation only: no auth call is ever made; this is a prerecorded demonstration.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../../constants/theme';
import { FANDOMS } from '../../../lib/fandoms';
import { Button } from '../../ui/Button';
import { Text } from '../../ui/Text';
import { TextField } from '../../ui/TextField';
import { TopBar, Wordmark } from '../../ui/TopBar';
import { DEMO_ART, DEMO_SIGNUP } from '../demoData';
import { easeOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, PressFlash, useTypedText } from '../ui/bits';

export function SceneAppOpen() {
  const { on, reduceMotion } = useTourClock();

  const signupOn = on('signup');
  const onboardOn = on('onboard');
  const loadingOn = on('loading');
  const successOn = on('success');
  const submitTap = on('submit');
  const createTap = on('tap-create');

  const name = useTypedText(DEMO_SIGNUP.name, 3_400, 3_950);
  const email = useTypedText(DEMO_SIGNUP.email, 4_500, 5_550);
  const pass = useTypedText('••••••••••', 5_800, 6_350);
  const confirm = useTypedText('••••••••••', 6_700, 7_250);

  const slideSignup = useRef(new Animated.Value(100)).current;
  const slideOnboard = useRef(new Animated.Value(100)).current;
  const heroZoom = useRef(new Animated.Value(1)).current;

  useTourFrame((local) => {
    // Screen pushes: registration slides in over the welcome, onboarding over registration.
    slideSignup.setValue((1 - easeOutCubic(progress(local, 3_000, 3_420))) * 100);
    slideOnboard.setValue((1 - easeOutCubic(progress(local, 10_800, 11_260))) * 100);
    // Ken Burns on the welcome hero.
    heroZoom.setValue(1 + easeOutCubic(progress(local, 0, 9_000)) * 0.07);
  });

  return (
    <View style={styles.root}>
      {/* ── Welcome (Midnight Premiere) ─────────────────────────────── */}
      <View style={StyleSheet.absoluteFill}>
        <View style={styles.hero} pointerEvents="none">
          <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: reduceMotion ? 1 : heroZoom }] }]}>
            <Image source={DEMO_ART.cloy} style={StyleSheet.absoluteFill} contentFit="cover" transition={400} />
          </Animated.View>
          <LinearGradient
            colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0.3)', 'rgba(0,0,0,0.85)', colors.canvas]}
            locations={[0, 0.3, 0.72, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>

        <View style={styles.topBar}>
          <Wordmark size={30} />
          <View style={styles.worldPills}>
            {FANDOMS.map((f, i) => (
              <View key={f.id} style={[styles.worldMiniPill, i === 0 ? { borderColor: f.tint, backgroundColor: 'rgba(251,113,133,0.18)' } : null]}>
                <Text style={{ fontSize: 11 }}>{f.flag}</Text>
                {i === 0 ? (
                  <Text variant="caption" style={{ color: f.tint, fontFamily: fonts.bold }}>
                    {f.short}
                  </Text>
                ) : null}
              </View>
            ))}
          </View>
        </View>

        <View style={styles.welcomeContent}>
          <View style={styles.nowShowingPill}>
            <View style={[styles.liveDot, { backgroundColor: FANDOMS[0]!.tint }]} />
            <Text variant="caption" style={{ color: FANDOMS[0]!.tint, fontFamily: fonts.bold }}>
              K-DRAMA
            </Text>
            <Text variant="caption" tone="secondary" numberOfLines={1} style={{ flexShrink: 1 }}>
              Crash Landing on You
            </Text>
          </View>

          <Text style={styles.display}>
            {'Every episode night.\nTogether.'}
          </Text>
          <Text variant="body" tone="secondary" style={{ marginTop: space.x3 }}>
            Social reactions, synchronized Watch Parties, DMs, and spoiler-safe threads across
            K-Drama, C-Drama, Anime &amp; Cinema.
          </Text>

          <View style={{ gap: space.x3, marginTop: space.x6, width: '100%' }}>
            <View>
              <CueRing show={createTap} />
              <Button label="Create an account" icon="sparkles" size="lg" block />
            </View>
            <Button label="I already have an account" variant="secondary" size="lg" block />
          </View>

          <View style={styles.guestRow}>
            <Button label="Watch app tour" variant="ghost" size="sm" icon="play-circle-outline" />
            <Button label="Browse as a guest" variant="ghost" size="sm" iconRight="arrow-forward" />
          </View>

          <View style={styles.footerMeta}>
            <Ionicons name="shield-checkmark-outline" size={12} color={colors.textTertiary} />
            <Text variant="caption" tone="tertiary">
              Real-time Social · Spoiler-Shielded · Powered by Hallyu Cloud
            </Text>
          </View>
        </View>
      </View>

      {/* ── Create account (registration replica) ───────────────────── */}
      {signupOn ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { transform: [{ translateX: slideSignup.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }] }]}>
          <TopBar mode="stack" title="Create account" />
          <View style={styles.formScroll}>
            <Text variant="display" style={{ marginTop: space.x2 }}>
              Join the conversation.
            </Text>
            <Text variant="body" tone="secondary" style={{ marginTop: space.x2, marginBottom: space.x5 }}>
              Track what you watch, follow the fandoms you love, and talk about every episode
              without getting spoiled.
            </Text>

            <View style={{ gap: space.x4 }}>
              <TextField label="Display name" value={name} onChangeText={() => {}} leading="person-outline" hint="Optional — how you’ll appear to others." />
              <TextField label="Email" value={email} onChangeText={() => {}} leading="mail-outline" />
              <TextField label="Password" value={pass} onChangeText={() => {}} leading="lock-closed-outline" hint="At least 6 characters" />
              <TextField label="Confirm password" value={confirm} onChangeText={() => {}} leading="lock-closed-outline" />

              <View>
                <CueRing show={submitTap} />
                <PressFlash show={submitTap || loadingOn}>
                  <Button
                    label={successOn ? 'Account created' : loadingOn ? 'Creating your account…' : 'Create account with email'}
                    size="lg"
                    block
                    loading={loadingOn && !successOn}
                    icon={successOn ? 'checkmark-circle' : undefined}
                  />
                </PressFlash>
              </View>

              <View style={styles.dividerRow}>
                <View style={styles.dividerLine} />
                <Text variant="caption" tone="tertiary">OR</Text>
                <View style={styles.dividerLine} />
              </View>

              <Button label="Continue with Google" variant="secondary" icon="logo-google" size="lg" block />
            </View>

            <Text variant="caption" tone="tertiary" style={{ marginTop: space.x5 }}>
              By creating an account you agree to the Terms and Community Guidelines. You can
              delete your account at any time from Settings.
            </Text>
          </View>
        </Animated.View>
      ) : null}

      {/* ── Onboarding frame arrives ────────────────────────────────── */}
      {onboardOn ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { transform: [{ translateX: slideOnboard.interpolate({ inputRange: [0, 100], outputRange: ['0%', '100%'] }) }] }]}>
          <TopBar
            mode="root"
            center={
              <View style={styles.dots}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <View key={s} style={[styles.dot, s === 1 ? styles.dotOn : null]} />
                ))}
              </View>
            }
            right={<Button label="Skip" variant="ghost" size="sm" />}
          />
          <View style={styles.onboardBody}>
            <Text variant="overline" tone="accent" style={{ marginBottom: space.x2 }}>
              ACT I · YOUR WORLDS
            </Text>
            <Text variant="display">Step into your worlds.</Text>
            <Text variant="body" tone="secondary" style={{ marginTop: space.x2 }}>
              Pick one, two, or all four — your feed blends them seamlessly and badges your
              profile.
            </Text>
            <View style={{ height: 18 }} />
            <LinearGradient colors={['#1A0E14', '#0F0F10']} style={styles.onboardPreview} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  screen: { backgroundColor: colors.canvas },
  hero: { position: 'absolute', top: 0, left: 0, right: 0, height: '62%' },
  topBar: {
    paddingTop: space.x5,
    paddingHorizontal: space.margin,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  worldPills: { flexDirection: 'row', gap: 6 },
  worldMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 4,
    backgroundColor: 'rgba(15,15,19,0.7)',
  },
  welcomeContent: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.margin,
    paddingBottom: space.x5,
  },
  nowShowingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: 'rgba(251,113,133,0.5)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(15,15,19,0.78)',
    maxWidth: '100%',
  },
  liveDot: { width: 7, height: 7, borderRadius: 4 },
  display: {
    color: colors.textPrimary,
    fontFamily: fonts.extrabold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.75,
    marginTop: space.x3,
  },
  guestRow: { flexDirection: 'row', justifyContent: 'center', gap: space.x4, marginTop: space.x3 },
  footerMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: space.x3 },
  formScroll: { paddingHorizontal: space.margin, paddingTop: space.x2, paddingBottom: space.x6 },
  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.borderSubtle },
  dots: { flexDirection: 'row', gap: 6, flex: 1, justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.surface3 },
  dotOn: { backgroundColor: colors.accent, width: 18 },
  onboardBody: { paddingHorizontal: space.margin, paddingTop: space.x2 },
  onboardPreview: { height: 240, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.borderSubtle },
});
