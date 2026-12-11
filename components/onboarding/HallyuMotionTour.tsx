import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { haptic, useLayout, useReduceMotion } from '../../lib/hooks';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { Wordmark } from '../ui/TopBar';

export interface TourScene {
  id: string;
  chapter: string;
  title: string;
  subtitle: string;
  accent: string;
  highlights: readonly string[];
}

export const TOUR_SCENES: readonly TourScene[] = [
  {
    id: 'signin',
    chapter: '01 · Instant Entry',
    title: 'Enter your email, unlock all four worlds.',
    subtitle: 'One Hallyu account syncs your Watchlist, spoiler shields, and Direct Messages across web, iOS, and Android.',
    accent: '#E11D48',
    highlights: ['Passwordless or email login in seconds', 'Pick K-Drama, C-Drama, Anime & Cinema', 'Zero lost history across devices'],
  },
  {
    id: 'feed',
    chapter: '02 · Bold Feed & Snapshots',
    title: 'React live and export full posts as crisp PNGs.',
    subtitle: 'Bold, clutter-free posts with one-tap Save-as-Image that captures 100% of long reviews for X, WhatsApp, and Instagram.',
    accent: '#F43F5E',
    highlights: ['Bold editorial copy with zero #hashtag clutter', 'Full-text Save-as-Image across 3 themes', 'One-tap reactions & live polls'],
  },
  {
    id: 'explore',
    chapter: '03 · Accurate Explore',
    title: 'Verified 2026 charts and automatic spoiler shields.',
    subtitle: 'Self-updating Top 10 rankings, verified airing schedules, and per-episode shields so finales never get ruined.',
    accent: '#10B981',
    highlights: ['Auto-updating Top 10 Watching Now', 'Dedicated 2026 Releases & 2025 Favorites', 'Smart per-episode spoiler blur'],
  },
  {
    id: 'nari',
    chapter: '04 · @Nari & Photo DMs',
    title: 'Tag @Nari anywhere and share scenes in DMs.',
    subtitle: 'Mention @Nari under any post for instant casting scoops, watch recommendations, and chat privately with full HD photo sharing.',
    accent: '#60A5FA',
    highlights: ['Tag @Nari on any post or thread', 'Instant verified drama & episode answers', 'HD photo sharing & replies in DMs'],
  },
  {
    id: 'studio',
    chapter: '05 · Hallyu Studio & OSTs',
    title: 'Style stills with K-Drama subtitles and real OSTs.',
    subtitle: 'Apply cinema filters, yellow K-Drama subtitles, drama stamps, and official 30-second OST previews right before posting.',
    accent: '#F59E0B',
    highlights: ['6 cinema mood filters & aspect ratios', 'Iconic K-Drama yellow subtitle overlays', 'Real searchable OST previews & remixing'],
  },
] as const;

const SCENE_DURATION_MS = 5400;

interface HallyuMotionTourProps {
  onClose?: () => void;
  onGetStarted: () => void;
  onOpenFeed: () => void;
}

/**
 * Interactive choreographed motion walkthrough of Hallyu.
 * Auto-plays through 5 animated app scenes with typing simulation, tap ripples,
 * chapter scrubbing, play/pause, and direct conversion CTAs.
 */
export function HallyuMotionTour({ onClose, onGetStarted, onOpenFeed }: HallyuMotionTourProps) {
  const { width } = useLayout();
  const wide = width >= 860;
  const reduceMotion = useReduceMotion();

  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [typedEmail, setTypedEmail] = useState('');
  const [stepPhase, setStepPhase] = useState(0);

  const progress = useRef(new Animated.Value(0)).current;
  const sceneEnter = useRef(new Animated.Value(1)).current;
  const pulse = useRef(new Animated.Value(0)).current;

  const scene = TOUR_SCENES[index] ?? TOUR_SCENES[0]!;

  // Scene entrance + progress auto-advance
  useEffect(() => {
    setStepPhase(0);
    setTypedEmail('');

    if (!reduceMotion) {
      sceneEnter.setValue(0);
      Animated.timing(sceneEnter, {
        toValue: 1,
        duration: 320,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    } else {
      sceneEnter.setValue(1);
    }

    const t1 = setTimeout(() => setStepPhase(1), 1300);
    const t2 = setTimeout(() => setStepPhase(2), 2900);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [index, reduceMotion, sceneEnter]);

  // Typing simulation for Scene 0 (Sign-in email input)
  useEffect(() => {
    if (index !== 0) return;
    const target = 'mina@hallyu.app';
    let pos = 0;
    const id = setInterval(() => {
      pos += 1;
      setTypedEmail(target.slice(0, pos));
      if (pos >= target.length) clearInterval(id);
    }, 75);
    return () => clearInterval(id);
  }, [index]);

  // Tap ripple pulse loop
  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 900, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduceMotion]);

  // Progress bar timer
  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (!playing) return;
    const anim = Animated.timing(progress, {
      toValue: 1,
      duration: SCENE_DURATION_MS,
      easing: Easing.linear,
      useNativeDriver: false,
    });
    anim.start(({ finished }) => {
      if (finished) {
        setIndex((prev) => (prev + 1) % TOUR_SCENES.length);
      }
    });
    return () => anim.stop();
  }, [index, playing, progress]);

  const goPrev = () => {
    haptic.select();
    setIndex((prev) => (prev - 1 + TOUR_SCENES.length) % TOUR_SCENES.length);
  };

  const goNext = () => {
    haptic.select();
    setIndex((prev) => (prev + 1) % TOUR_SCENES.length);
  };

  const togglePlay = () => {
    haptic.select();
    setPlaying((p) => !p);
  };

  const stageTranslate = sceneEnter.interpolate({ inputRange: [0, 1], outputRange: [18, 0] });
  const rippleScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1.18] });
  const rippleOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0.12] });

  return (
    <View style={styles.root}>
      {/* Top chrome */}
      <View style={styles.topHeader}>
        <View style={styles.topRow}>
          <Wordmark size={26} />
          <View style={styles.topActions}>
            <Pressable
              onPress={togglePlay}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause motion tour' : 'Play motion tour'}
              style={styles.iconBtn}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={18} color={colors.textPrimary} />
            </Pressable>
            {onClose ? (
              <Pressable
                onPress={onClose}
                accessibilityRole="button"
                accessibilityLabel="Close tour"
                style={styles.iconBtn}
              >
                <Ionicons name="close" size={20} color={colors.textPrimary} />
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Story progress segments */}
        <View style={styles.progressBarRow} accessibilityLabel={`Scene ${index + 1} of ${TOUR_SCENES.length}`}>
          {TOUR_SCENES.map((s, idx) => (
            <Pressable
              key={s.id}
              onPress={() => {
                haptic.select();
                setIndex(idx);
              }}
              style={styles.progressTrack}
              accessibilityRole="button"
              accessibilityLabel={`Jump to ${s.chapter}`}
            >
              {idx < index ? (
                <View style={[styles.progressFill, { width: '100%', backgroundColor: scene.accent }]} />
              ) : idx === index ? (
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      backgroundColor: scene.accent,
                      width: progress.interpolate({
                        inputRange: [0, 1],
                        outputRange: ['0%', '100%'],
                      }),
                    },
                  ]}
                />
              ) : null}
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={[styles.scrollInner, wide ? styles.scrollInnerWide : null]}
        showsVerticalScrollIndicator={false}
      >
        {/* Left/Top: Animated Interactive Device Stage */}
        <View style={[styles.stageCol, wide ? styles.stageColWide : null]}>
          <View style={styles.deviceShell}>
            <View style={styles.deviceNotch} />
            <Animated.View
              style={[
                styles.deviceScreen,
                { opacity: sceneEnter, transform: [{ translateY: stageTranslate }] },
              ]}
            >
              {index === 0 ? (
                <View style={styles.sceneCanvas}>
                  <LinearGradient
                    colors={['rgba(225,29,72,0.22)', '#09090D', '#050507']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.sceneHeaderRow}>
                    <Text style={styles.miniBrand}>HALLYU</Text>
                    <Text variant="caption" tone="tertiary">Sign in</Text>
                  </View>
                  <Text style={styles.mockHeadline}>Welcome back</Text>
                  <View style={styles.mockInput}>
                    <Ionicons name="mail-outline" size={15} color={colors.textTertiary} />
                    <Text style={styles.mockInputText}>
                      {typedEmail || 'you@example.com'}
                      <Text style={{ color: colors.accent }}>|</Text>
                    </Text>
                  </View>
                  <View style={styles.mockInput}>
                    <Ionicons name="lock-closed-outline" size={15} color={colors.textTertiary} />
                    <Text style={styles.mockInputText}>••••••••••</Text>
                  </View>
                  <View style={styles.ctaDemoWrap}>
                    <Animated.View
                      style={[
                        styles.tapRing,
                        {
                          borderColor: scene.accent,
                          opacity: stepPhase >= 1 ? rippleOpacity : 0,
                          transform: [{ scale: rippleScale }],
                        },
                      ]}
                    />
                    <View style={[styles.mockPrimaryBtn, stepPhase >= 2 && { backgroundColor: '#10B981' }]}>
                      <Ionicons
                        name={stepPhase >= 2 ? 'checkmark-circle' : 'arrow-forward'}
                        size={15}
                        color="#FFF"
                      />
                      <Text style={styles.mockBtnLabel}>
                        {stepPhase >= 2 ? 'Signed in as @mina' : 'Continue to Hallyu'}
                      </Text>
                    </View>
                  </View>
                  {stepPhase >= 2 ? (
                    <View style={styles.mockStatusCard}>
                      <Ionicons name="shield-checkmark" size={14} color="#10B981" />
                      <Text style={styles.mockSubText}>Watchlist & Spoiler Shields synced</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {index === 1 ? (
                <View style={styles.sceneCanvas}>
                  <View style={styles.sceneHeaderRow}>
                    <Text style={styles.miniBrand}>HALLYU</Text>
                    <Text variant="caption" tone="accent">For You</Text>
                  </View>
                  <View style={styles.mockPostCard}>
                    <View style={styles.mockAuthorRow}>
                      <View style={[styles.mockAvatar, { backgroundColor: '#E11D48' }]}>
                        <Text style={styles.mockAvatarText}>SJ</Text>
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.mockName}>Soojin · @soojin</Text>
                        <Text style={styles.mockMeta}>K-Drama · Episode 12 · 2m</Text>
                      </View>
                    </View>
                    <Text style={styles.mockPostCopy}>
                      That final rooftop monologue broke every single person in the watch room. Easily the best K-drama episode of 2026.
                    </Text>
                    <View style={styles.mockActionRow}>
                      <View style={styles.mockMetricItem}>
                        <Ionicons name="heart" size={14} color={colors.accent} />
                        <Text style={styles.mockMetricVal}>{stepPhase >= 1 ? '343' : '342'}</Text>
                      </View>
                      <View style={styles.mockMetricItem}>
                        <Ionicons name="chatbubble-outline" size={14} color={colors.textSecondary} />
                        <Text style={styles.mockMetricVal}>89</Text>
                      </View>
                      <View style={[styles.mockMetricItem, stepPhase >= 2 && styles.mockHighlightChip]}>
                        <Ionicons name="camera-outline" size={14} color={stepPhase >= 2 ? '#FFF' : colors.textSecondary} />
                        <Text style={[styles.mockMetricVal, stepPhase >= 2 && { color: '#FFF' }]}>Save PNG</Text>
                      </View>
                    </View>
                  </View>
                  {stepPhase >= 2 ? (
                    <LinearGradient colors={['#28101A', '#10090E']} style={styles.snapshotMiniCard}>
                      <View style={styles.sceneHeaderRow}>
                        <Text style={styles.mockMeta}>FULL-TEXT PNG SNAPSHOT</Text>
                        <Text style={[styles.miniBrand, { fontSize: 10 }]}>HALLYU</Text>
                      </View>
                      <Text style={styles.mockSubText}>100% of long post saved cleanly — zero cut-off lines.</Text>
                    </LinearGradient>
                  ) : null}
                </View>
              ) : null}

              {index === 2 ? (
                <View style={styles.sceneCanvas}>
                  <View style={styles.sceneHeaderRow}>
                    <Text style={styles.miniBrand}>EXPLORE</Text>
                    <Text style={[styles.mockMeta, { color: '#10B981' }]}>2026 LIVE</Text>
                  </View>
                  <View style={styles.rankList}>
                    {[
                      { r: '#1', t: 'Doctor X: Mafia in White', m: 'K-Drama · 2026 · ★ 9.4', live: true },
                      { r: '#2', t: 'Dragon Ball Super: Beerus', m: 'Anime · 2026 · ★ 9.6', live: true },
                      { r: '#3', t: 'Where the Mask Ends', m: 'C-Drama · 2026 · ★ 8.9', live: false },
                    ].map((row) => (
                      <View key={row.r} style={styles.rankItem}>
                        <Text style={[styles.rankNum, row.r === '#1' && { color: colors.accent }]}>{row.r}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.mockName} numberOfLines={1}>{row.t}</Text>
                          <Text style={styles.mockMeta}>{row.m}</Text>
                        </View>
                        {row.live ? <Text style={styles.liveTag}>AIRING</Text> : null}
                      </View>
                    ))}
                  </View>
                  <View style={[styles.spoilerDemo, stepPhase >= 1 && { borderColor: '#F59E0B' }]}>
                    <Ionicons name={stepPhase >= 2 ? 'eye-outline' : 'eye-off-outline'} size={15} color="#F59E0B" />
                    <Text style={styles.mockSubText}>
                      {stepPhase >= 2
                        ? 'Spoiler revealed: Episode 12 secret witness arrives!'
                        : 'Spoiler Shield active — you are on Ep 6'}
                    </Text>
                  </View>
                </View>
              ) : null}

              {index === 3 ? (
                <View style={styles.sceneCanvas}>
                  <View style={styles.sceneHeaderRow}>
                    <Text style={styles.miniBrand}>@NARI & DMS</Text>
                    <Text style={[styles.mockMeta, { color: '#60A5FA' }]}>ONLINE</Text>
                  </View>
                  <View style={styles.chatBubbleMe}>
                    <Text style={styles.mockSubText}>@Nari when does Episode 13 drop and who sings the OST?</Text>
                  </View>
                  {stepPhase >= 1 ? (
                    <View style={styles.chatBubbleNari}>
                      <Text style={[styles.mockMeta, { color: '#60A5FA', fontFamily: fonts.bold }]}>@Nari · Instant Reply</Text>
                      <Text style={styles.mockPostCopy}>
                        Episode 13 airs Saturday 9 PM KST on Netflix. The main ballad OST is out now in Hallyu Studio!
                      </Text>
                    </View>
                  ) : null}
                  {stepPhase >= 2 ? (
                    <View style={styles.dmPhotoPreview}>
                      <LinearGradient colors={['#29162B', '#111524']} style={styles.dmPhotoThumb}>
                        <Ionicons name="image" size={18} color="#FFF" />
                        <Text style={[styles.mockMeta, { color: '#FFF' }]}>scene-ep12.jpg</Text>
                      </LinearGradient>
                      <Text style={styles.mockMeta}>Sent in DM · Tap to download HD</Text>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {index === 4 ? (
                <View style={styles.sceneCanvas}>
                  <View style={styles.sceneHeaderRow}>
                    <Text style={styles.miniBrand}>HALLYU STUDIO</Text>
                    <Text style={[styles.mockMeta, { color: '#F59E0B' }]}>
                      {stepPhase >= 1 ? 'K-DRAMA WARM' : 'ORIGINAL'}
                    </Text>
                  </View>
                  <LinearGradient
                    colors={stepPhase >= 1 ? ['#432215', '#1B1116', '#0A080C'] : ['#1E1F2A', '#101118', '#08080C']}
                    style={styles.studioCanvasMock}
                  >
                    <View style={styles.dramaStampMock}>
                      <Text style={styles.dramaStampText}>EP 12 · ★ 9.6</Text>
                    </View>
                    <Ionicons name="film-outline" size={34} color="rgba(255,255,255,0.28)" />
                    <View style={styles.kdramaSubtitleBar}>
                      <Text style={styles.kdramaSubtitleText}>
                        “If we meet again in Seoul, don’t let go.”
                      </Text>
                    </View>
                  </LinearGradient>
                  <View style={styles.ostBarMock}>
                    <View style={styles.ostPlayCircle}>
                      <Ionicons name={stepPhase >= 2 ? 'pause' : 'play'} size={13} color="#FFF" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.mockName} numberOfLines={1}>Stay With Me (Goblin OST)</Text>
                      <Text style={styles.mockMeta}>CHANYEOL & Punch · 0:30 preview</Text>
                    </View>
                    <Ionicons name="musical-notes" size={15} color="#F59E0B" />
                  </View>
                </View>
              ) : null}
            </Animated.View>
          </View>
        </View>

        {/* Right/Bottom: Editorial Story Details & Controls */}
        <View style={[styles.infoCol, wide ? styles.infoColWide : null]}>
          <Text variant="overline" style={{ color: scene.accent }}>
            {scene.chapter}
          </Text>
          <Text variant="headline" style={{ marginTop: space.x1 }}>
            {scene.title}
          </Text>
          <Text variant="body" tone="secondary" style={{ marginTop: space.x2 }}>
            {scene.subtitle}
          </Text>

          <View style={styles.highlightsList}>
            {scene.highlights.map((h) => (
              <View key={h} style={styles.highlightRow}>
                <Ionicons name="checkmark-circle" size={17} color={scene.accent} />
                <Text variant="bodySmall" style={{ flex: 1 }}>
                  {h}
                </Text>
              </View>
            ))}
          </View>

          {/* Playback & scene controls */}
          <View style={styles.controlsRow}>
            <Button label="Previous" variant="secondary" size="sm" icon="chevron-back" onPress={goPrev} />
            <Button
              label={playing ? 'Pause' : 'Play'}
              variant="secondary"
              size="sm"
              icon={playing ? 'pause' : 'play'}
              onPress={togglePlay}
            />
            <Button label="Next" variant="secondary" size="sm" iconRight="chevron-forward" onPress={goNext} />
          </View>

          {/* Chapter index chips */}
          <View style={styles.chapterLinks}>
            {TOUR_SCENES.map((s, idx) => {
              const active = idx === index;
              return (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    haptic.select();
                    setIndex(idx);
                  }}
                  style={[styles.chapterTab, active && { borderColor: s.accent, backgroundColor: colors.surface2 }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={s.chapter}
                >
                  <Text variant="caption" style={{ color: active ? colors.textPrimary : colors.textTertiary, fontFamily: active ? fonts.bold : fonts.medium }}>
                    {`${idx + 1}. ${s.chapter.split('·')[1]?.trim() ?? s.chapter}`}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.bottomCtas}>
            <Button label="Create Free Account" icon="sparkles" size="lg" block onPress={onGetStarted} />
            <Button
              label="Explore Live Feed Now"
              variant="secondary"
              iconRight="arrow-forward"
              size="md"
              block
              onPress={onOpenFeed}
            />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  topHeader: {
    paddingHorizontal: space.x5,
    paddingTop: space.x4,
    paddingBottom: space.x3,
    gap: space.x3,
    maxWidth: 1120,
    width: '100%',
    alignSelf: 'center',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBarRow: {
    flexDirection: 'row',
    gap: 6,
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.surface3,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
  },
  scrollInner: {
    paddingHorizontal: space.x5,
    paddingBottom: space.x12,
    gap: space.x6,
    maxWidth: 1120,
    width: '100%',
    alignSelf: 'center',
  },
  scrollInnerWide: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: space.x4,
    gap: space.x10,
  },
  stageCol: {
    alignItems: 'center',
  },
  stageColWide: {
    flex: 1,
    maxWidth: 400,
  },
  deviceShell: {
    width: '100%',
    maxWidth: 332,
    minHeight: 420,
    borderRadius: 34,
    backgroundColor: '#0A0A0E',
    borderWidth: 2,
    borderColor: '#262630',
    padding: 14,
    gap: 10,
  },
  deviceNotch: {
    width: 78,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#17171F',
    alignSelf: 'center',
  },
  deviceScreen: {
    flex: 1,
    borderRadius: 22,
    overflow: 'hidden',
    backgroundColor: '#07070A',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  sceneCanvas: {
    flex: 1,
    padding: 16,
    gap: 12,
    justifyContent: 'center',
  },
  sceneHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  miniBrand: {
    color: '#FFFFFF',
    fontFamily: fonts.extrabold,
    fontSize: 12,
    letterSpacing: 1.4,
  },
  mockHeadline: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 20,
    marginTop: 4,
  },
  mockInput: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: radius.md,
    backgroundColor: '#14141B',
    borderWidth: 1,
    borderColor: '#2A2A35',
  },
  mockInputText: {
    color: '#F5F5F7',
    fontFamily: fonts.medium,
    fontSize: 13,
  },
  ctaDemoWrap: {
    position: 'relative',
    marginTop: 4,
  },
  tapRing: {
    position: 'absolute',
    top: -5,
    right: -5,
    bottom: -5,
    left: -5,
    borderRadius: radius.lg,
    borderWidth: 2,
  },
  mockPrimaryBtn: {
    height: 42,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  mockBtnLabel: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 13,
  },
  mockStatusCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: 'rgba(16,185,129,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.32)',
  },
  mockPostCard: {
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: '#121218',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 8,
  },
  mockAuthorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mockAvatar: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mockAvatarText: {
    color: '#FFF',
    fontFamily: fonts.bold,
    fontSize: 11,
  },
  mockName: {
    color: '#F5F5F7',
    fontFamily: fonts.bold,
    fontSize: 12.5,
  },
  mockMeta: {
    color: '#8E8E98',
    fontFamily: fonts.medium,
    fontSize: 11,
  },
  mockPostCopy: {
    color: '#F5F5F7',
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
  },
  mockSubText: {
    color: '#D6D6DF',
    fontFamily: fonts.medium,
    fontSize: 12,
    flexShrink: 1,
  },
  mockActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  mockMetricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
  },
  mockHighlightChip: {
    backgroundColor: colors.accent,
  },
  mockMetricVal: {
    color: '#B5B5C0',
    fontFamily: fonts.semibold,
    fontSize: 11.5,
  },
  snapshotMiniCard: {
    padding: 12,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.42)',
    gap: 6,
  },
  rankList: {
    gap: 8,
  },
  rankItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: '#121218',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  rankNum: {
    color: '#A1A1AA',
    fontFamily: fonts.extrabold,
    fontSize: 15,
    width: 24,
  },
  liveTag: {
    color: '#10B981',
    fontFamily: fonts.bold,
    fontSize: 10,
  },
  spoilerDemo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: '#151310',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
  },
  chatBubbleMe: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    padding: 10,
    borderRadius: 14,
    backgroundColor: 'rgba(225,29,72,0.2)',
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.38)',
  },
  chatBubbleNari: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    padding: 11,
    borderRadius: 14,
    backgroundColor: '#131722',
    borderWidth: 1,
    borderColor: 'rgba(96,165,250,0.35)',
    gap: 4,
  },
  dmPhotoPreview: {
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: '#121218',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    gap: 6,
  },
  dmPhotoThumb: {
    height: 62,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  studioCanvasMock: {
    height: 185,
    borderRadius: radius.md,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
  },
  dramaStampMock: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(0,0,0,0.58)',
  },
  dramaStampText: {
    color: '#F5F5F7',
    fontFamily: fonts.bold,
    fontSize: 10,
    letterSpacing: 0.6,
  },
  kdramaSubtitleBar: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(0,0,0,0.68)',
  },
  kdramaSubtitleText: {
    color: '#FDE047',
    fontFamily: fonts.bold,
    fontSize: 12,
    textAlign: 'center',
  },
  ostBarMock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    backgroundColor: '#15141A',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.3)',
  },
  ostPlayCircle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoCol: {
    gap: space.x1,
  },
  infoColWide: {
    flex: 1,
  },
  highlightsList: {
    marginTop: space.x4,
    gap: space.x2,
  },
  highlightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
  },
  controlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginTop: space.x5,
    flexWrap: 'wrap',
  },
  chapterLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.x2,
    marginTop: space.x3,
  },
  chapterTab: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  bottomCtas: {
    marginTop: space.x5,
    gap: space.x2,
  },
});
