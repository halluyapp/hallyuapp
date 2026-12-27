import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { usePathname } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, fonts, radius, space } from '../../constants/theme';
import { useAuth } from '../../lib/auth';
import { haptic } from '../../lib/hooks';
import {
  dismissLiveGuide,
  evaluateGuideActivation,
  GUIDE_SCREENS,
  INITIAL_LIVE_GUIDE_STATE,
  markGuideScreenSeen,
  resolveGuideScreenFromPathname,
  type GuideScreenKey,
  type LiveGuideState,
} from '../../lib/liveGuide';
import { playUiChime } from '../../lib/promoAudio';
import { useSlice } from '../../lib/store';
import { Text } from '../ui/Text';

const LIVE_GUIDE_STORAGE_KEY = 'hallyu.liveGuide.v1';

type ReplayListener = (kind: 'manual' | 'signup') => void;
const replayListeners = new Set<ReplayListener>();

/** Trigger the visible screen-by-screen typewriter guide on signup completion or replay tap. */
export function triggerLiveGuide(kind: 'manual' | 'signup' = 'manual'): void {
  for (const fn of replayListeners) fn(kind);
}

/**
 * Visible screen-by-screen typewriter & spotlight live guide.
 *
 * Automatically illuminates whenever a member:
 *  - finishes sign-up / onboarding
 *  - returns after 14+ days of inactivity
 *  - taps "Replay Live Screen Guide" in Settings
 *
 * As the user moves across Home, Explore, Shorts, Awards, Studio, Messages, Activity & Profile,
 * a bright luminous crimson-gold spotlight beacon + live typewriter callout tells them what the
 * active page does, optionally reading it aloud with Web Speech voiceover + gentle chime cues.
 */
export function LiveGuideOverlay() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const hydrated = useSlice((s) => s.hydrated);
  const onboarded = useSlice((s) => s.onboarding.done);

  const [guideState, setGuideState] = useState<LiveGuideState>(INITIAL_LIVE_GUIDE_STATE);
  const [loaded, setLoaded] = useState(false);
  const [stepIdx, setStepIdx] = useState(0);
  const [typedLen, setTypedLen] = useState(0);
  const [hiddenOnThisVisit, setHiddenOnThisVisit] = useState(false);

  const pulse = useRef(new Animated.Value(0)).current;
  const lastSpokenStepRef = useRef<string | null>(null);

  const screenKey: GuideScreenKey | null = useMemo(
    () => resolveGuideScreenFromPathname(pathname),
    [pathname],
  );

  const persist = (next: LiveGuideState) => {
    setGuideState(next);
    AsyncStorage.setItem(LIVE_GUIDE_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
  };

  // Load persisted guide state on boot & evaluate returning-user inactivity check
  useEffect(() => {
    if (!hydrated) return;
    let alive = true;
    void AsyncStorage.getItem(LIVE_GUIDE_STORAGE_KEY)
      .then((raw) => {
        if (!alive) return;
        let parsed = INITIAL_LIVE_GUIDE_STATE;
        if (raw) {
          try {
            parsed = { ...INITIAL_LIVE_GUIDE_STATE, ...(JSON.parse(raw) as Partial<LiveGuideState>) };
          } catch {
            /* ignore corrupt storage */
          }
        }
        const evaluated = evaluateGuideActivation(parsed, {
          nowMs: Date.now(),
          isOnboardingFinished: onboarded,
          justCompletedOnboardingOrSignUp: onboarded && parsed.lastActiveAtMs === 0,
        });
        setGuideState(evaluated);
        setLoaded(true);
        AsyncStorage.setItem(LIVE_GUIDE_STORAGE_KEY, JSON.stringify(evaluated)).catch(() => {});
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, [hydrated, onboarded]);

  // Listen for manual replay or onboarding-finish events
  useEffect(() => {
    const onTrigger: ReplayListener = (kind) => {
      setGuideState((prev) => {
        const next = evaluateGuideActivation(prev, {
          nowMs: Date.now(),
          isOnboardingFinished: true,
          justCompletedOnboardingOrSignUp: kind === 'signup',
          manualReplay: kind === 'manual',
        });
        AsyncStorage.setItem(LIVE_GUIDE_STORAGE_KEY, JSON.stringify(next)).catch(() => {});
        return next;
      });
      setStepIdx(0);
      setTypedLen(0);
      setHiddenOnThisVisit(false);
    };
    replayListeners.add(onTrigger);
    return () => {
      replayListeners.delete(onTrigger);
    };
  }, []);

  // Let the screen paint and load first; the tip arrives a moment later instead of covering a
  // half-rendered feed.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    setSettled(false);
    const t = setTimeout(() => setSettled(true), 1500);
    return () => clearTimeout(t);
  }, [screenKey]);

  // Reset per-visit dismissal when navigating to a new unseen route
  useEffect(() => {
    setStepIdx(0);
    setTypedLen(0);
    setHiddenOnThisVisit(false);
    lastSpokenStepRef.current = null;
  }, [screenKey]);

  const screenDef = screenKey ? GUIDE_SCREENS[screenKey] : null;
  const isAuthScreen = pathname?.includes('(auth)') || pathname?.includes('(onboarding)');
  const shouldShow =
    loaded &&
    settled &&
    hydrated &&
    onboarded &&
    auth.status !== 'loading' &&
    !isAuthScreen &&
    guideState.active &&
    !hiddenOnThisVisit &&
    Boolean(screenKey && screenDef && !guideState.seenScreens.includes(screenKey));

  const currentStep = screenDef?.steps[Math.min(stepIdx, screenDef.steps.length - 1)] ?? null;

  // Beacon pulse loop while visible
  useEffect(() => {
    if (!shouldShow) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [shouldShow, pulse]);

  // Typewriter reveal animation + crisp audio/voice sync
  useEffect(() => {
    if (!shouldShow || !currentStep) {
      return;
    }
    // Text appears whole. The old 22ms typewriter re-rendered the overlay ~45 times a second while
    // the feed underneath was still loading, which made first launch stutter on low-end phones.
    setTypedLen(currentStep.typewriterText.length);

    if (lastSpokenStepRef.current !== currentStep.id) {
      lastSpokenStepRef.current = currentStep.id;
      if (!guideState.muted) {
        playUiChime('scene', false);
      }
    }

  }, [shouldShow, currentStep, guideState.muted]);

  if (!shouldShow || !screenDef || !currentStep || !screenKey) return null;

  const displayedText = currentStep.typewriterText.slice(0, typedLen);
  const typingDone = typedLen >= currentStep.typewriterText.length;
  const hasMoreSteps = stepIdx < screenDef.steps.length - 1;

  const finishScreen = () => {
    haptic.success();
    const updated = markGuideScreenSeen(guideState, screenKey);
    const allSeen = Object.keys(GUIDE_SCREENS).every((k) =>
      updated.seenScreens.includes(k as GuideScreenKey),
    );
    persist(allSeen ? dismissLiveGuide(updated) : updated);
  };

  const endAllGuide = () => {
    haptic.select();
    setHiddenOnThisVisit(true);
    persist(dismissLiveGuide(guideState));
  };

  const nextStepOrFinish = () => {
    if (!typingDone) {
      setTypedLen(currentStep.typewriterText.length);
      return;
    }
    if (hasMoreSteps) {
      haptic.select();
      setStepIdx((i) => i + 1);
      setTypedLen(0);
    } else {
      finishScreen();
    }
  };

  const toggleMute = () => {
    haptic.select();
    const nextMuted = !guideState.muted;
    if (!nextMuted) {
      playUiChime('scene', false);
    }
    persist({ ...guideState, muted: nextMuted });
  };

  const isMainTab =
    screenKey === 'home' ||
    screenKey === 'explore' ||
    screenKey === 'shorts' ||
    screenKey === 'create' ||
    screenKey === 'you';

  // One accent per app: the guide follows the live brand (or seasonal) accent; only the awards
  // screens keep their ceremonial gold. The old per-screen rainbow made every page feel like a different app.
  const tint = screenKey === 'awards' ? currentStep.accentColor : colors.accentText;
  const fill = screenKey === 'awards' ? currentStep.accentColor : colors.accent;

  const cardBottom = isMainTab ? Math.max(insets.bottom + 74, 82) : Math.max(insets.bottom + 16, 20);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Luminous Opaque Live Typewriter Guide Card */}
      <View
        pointerEvents="box-none"
        style={[styles.cardHost, { bottom: cardBottom }]}
      >
        <View style={styles.card}>
          <LinearGradient
            colors={['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.015)', 'rgba(0,0,0,0)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View pointerEvents="none" style={[styles.accentEdge, { backgroundColor: tint }]} />
          <View style={styles.cardTop}>
            <View style={[styles.beaconCircle, { borderColor: tint }]}>
              <Animated.View
                style={[
                  styles.beaconRing,
                  {
                    borderColor: tint,
                    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.25] }) }],
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0.15] }),
                  },
                ]}
              />
              <Ionicons
                name={screenDef.icon as keyof typeof Ionicons.glyphMap}
                size={18}
                color={tint}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[styles.guideEyebrow, { color: tint }]}>
                GUIDE · {screenDef.screenLabel.toUpperCase()}
              </Text>
              <Text numberOfLines={2} variant="titleSmall" style={{ color: '#fff', fontFamily: fonts.bold, lineHeight: 19 }}>
                {currentStep.title}
              </Text>
            </View>
            <Pressable
              onPress={toggleMute}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={guideState.muted ? 'Turn voice guide on' : 'Mute voice guide'}
              style={styles.miniIcon}
            >
              <Ionicons
                name={guideState.muted ? 'volume-mute-outline' : 'volume-high-outline'}
                size={17}
                color={guideState.muted ? colors.textTertiary : '#fff'}
              />
            </Pressable>
            <Pressable
              onPress={endAllGuide}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="End live guide"
              style={styles.miniIcon}
            >
              <Ionicons name="close" size={17} color={colors.textTertiary} />
            </Pressable>
          </View>

          <Pressable onPress={() => setTypedLen(currentStep.typewriterText.length)}>
            <Text style={styles.typewriterText}>
              {displayedText}
              {!typingDone ? <Text style={{ color: tint }}>▍</Text> : null}
            </Text>
          </Pressable>

          <View style={styles.footer}>
            <Text variant="caption" tone="secondary" numeric>
              {guideState.pendingReason === 'returning' ? 'Welcome back · ' : ''}
              {stepIdx + 1}/{screenDef.steps.length}
            </Text>
            <View style={{ flex: 1 }} />
            <Pressable onPress={endAllGuide} hitSlop={8} style={styles.ghostBtn}>
              <Text variant="caption" style={{ color: colors.textSecondary, fontFamily: fonts.semibold }}>
                Skip tour
              </Text>
            </Pressable>
            <Pressable
              onPress={nextStepOrFinish}
              style={[styles.primaryBtn, { backgroundColor: fill }]}
            >
              <Text variant="label" style={{ color: screenKey === 'awards' ? '#17171A' : colors.onAccent, fontFamily: fonts.bold }}>
                {!typingDone ? 'Show all' : hasMoreSteps ? 'Next tip' : 'Got it'}
              </Text>
              <Ionicons name={hasMoreSteps ? 'arrow-forward' : 'checkmark'} size={14} color={screenKey === 'awards' ? '#17171A' : colors.onAccent} />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardHost: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: space.x3,
    zIndex: 95,
  },
  card: {
    width: '100%',
    maxWidth: 520,
    backgroundColor: Platform.OS === 'web' ? 'rgba(13, 13, 20, 0.82)' : '#0D0D14',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(24px) saturate(180%)' } as object) : null),
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderColor: 'rgba(255,255,255,0.10)',
    overflow: 'hidden',
    paddingHorizontal: space.x4,
    paddingVertical: space.x3 + 2,
    gap: space.x2 + 2,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  accentEdge: { position: 'absolute', top: 0, left: space.x6, right: space.x6, height: 1.5, borderRadius: 1, opacity: 0.9 },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  beaconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    backgroundColor: 'rgba(255,255,255,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  beaconRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  guideEyebrow: {
    fontFamily: fonts.extrabold,
    fontSize: 10,
    letterSpacing: 1.4,
  },
  miniIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  typewriterText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
    color: '#E4E4E9',
    minHeight: 40,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  ghostBtn: {
    paddingHorizontal: 10,
    minHeight: 34,
    justifyContent: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    minHeight: 36,
    borderRadius: radius.full,
  },
});
