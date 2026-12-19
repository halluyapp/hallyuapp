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
    setTypedLen(0);
    const full = currentStep.typewriterText;
    const charTimer = setInterval(() => {
      setTypedLen((n) => {
        if (n >= full.length) {
          clearInterval(charTimer);
          return full.length;
        }
        return n + 1;
      });
    }, 22);

    if (lastSpokenStepRef.current !== currentStep.id) {
      lastSpokenStepRef.current = currentStep.id;
      if (!guideState.muted) {
        playUiChime('scene', false);
      }
    }

    return () => {
      clearInterval(charTimer);
    };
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

  const cardBottom = isMainTab ? Math.max(insets.bottom + 74, 82) : Math.max(insets.bottom + 16, 20);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      {/* Glowing perimeter beacon tucked cleanly between top-left back button and top-right controls */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.spotlightFrame,
          {
            top: insets.top + 8,
            borderColor: currentStep.accentColor,
            opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.65, 1] }),
            transform: [
              {
                scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.992, 1.006] }),
              },
            ],
          },
        ]}
      >
        <View style={[styles.spotlightTag, { backgroundColor: currentStep.accentColor }]}>
          <Ionicons name="sparkles" size={11} color="#fff" />
          <Text numberOfLines={1} style={styles.spotlightTagText}>
            {currentStep.highlightBadge}
          </Text>
        </View>
      </Animated.View>

      {/* Luminous Opaque Live Typewriter Guide Card */}
      <View
        pointerEvents="box-none"
        style={[styles.cardHost, { bottom: cardBottom }]}
      >
        <View style={[styles.card, { borderColor: currentStep.accentColor }]}>
          <LinearGradient
            colors={['#200B14', '#0F0F16', '#09090E']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.cardTop}>
            <View style={[styles.beaconCircle, { borderColor: currentStep.accentColor }]}>
              <Animated.View
                style={[
                  styles.beaconRing,
                  {
                    borderColor: currentStep.accentColor,
                    transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1.25] }) }],
                    opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.85, 0.15] }),
                  },
                ]}
              />
              <Ionicons
                name={screenDef.icon as keyof typeof Ionicons.glyphMap}
                size={18}
                color={currentStep.accentColor}
              />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text numberOfLines={1} style={[styles.guideEyebrow, { color: currentStep.accentColor }]}>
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
              {!typingDone ? <Text style={{ color: currentStep.accentColor }}>▍</Text> : null}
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
                End Guide
              </Text>
            </Pressable>
            <Pressable
              onPress={nextStepOrFinish}
              style={[styles.primaryBtn, { backgroundColor: currentStep.accentColor }]}
            >
              <Text variant="label" style={{ color: '#fff', fontFamily: fonts.bold }}>
                {!typingDone ? 'Show All' : hasMoreSteps ? 'Next Tip' : 'Got It'}
              </Text>
              <Ionicons name={hasMoreSteps ? 'arrow-forward' : 'checkmark'} size={14} color="#fff" />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  spotlightFrame: {
    position: 'absolute',
    right: space.margin,
    height: 30,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: Platform.OS === 'web' ? 'rgba(12, 10, 16, 0.78)' : '#0C0A10',
    ...(Platform.OS === 'web' ? ({ backdropFilter: 'blur(18px) saturate(160%)' } as object) : null),
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
    zIndex: 90,
  },
  spotlightTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
  },
  spotlightTagText: {
    color: '#fff',
    fontFamily: fonts.extrabold,
    fontSize: 9.5,
    letterSpacing: 0.85,
  },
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
    borderWidth: 1,
    overflow: 'hidden',
    padding: space.x4,
    gap: space.x3,
    shadowColor: '#000',
    shadowOpacity: 0.65,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 10 },
    elevation: 18,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  beaconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1.5,
    backgroundColor: '#121018',
    alignItems: 'center',
    justifyContent: 'center',
  },
  beaconRing: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 20,
    borderWidth: 2,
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
    fontSize: 14.5,
    lineHeight: 21,
    color: '#F5F5F7',
    minHeight: 42,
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
