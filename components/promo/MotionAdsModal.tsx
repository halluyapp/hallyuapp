import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { haptic } from '../../lib/hooks';
import {
  getPromoAdStateAt,
  PROMO_ADS,
  promoCanvasDimensions,
  type PromoAdId,
  type PromoAspect,
} from '../../lib/promoAds';
import {
  drawPromoAdFrame,
  exportPromoAdVideoWeb,
  playMotionTapSfx,
  PromoLiveScorePlayer,
  stopVoiceover,
} from '../../lib/promoAudio';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

const AWARDS_POSTER_IMG = require('../../assets/awards/poster-2026.jpg');
const AWARDS_POSTER_ASSET_URI = '/assets/awards/poster-2026.jpg';

export interface MotionAdsModalProps {
  visible: boolean;
  onClose: () => void;
  initialAd?: PromoAdId;
}

export function MotionAdsModal({
  visible,
  onClose,
  initialAd = 'awards-2026',
}: MotionAdsModalProps) {
  const toast = useToast();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const [adId, setAdId] = useState<PromoAdId>(initialAd);
  const [aspect, setAspect] = useState<PromoAspect>('9:16');
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);

  const scoreRef = useRef<PromoLiveScorePlayer | null>(null);
  const lastSceneIdRef = useRef<string | null>(null);
  const firedCuesRef = useRef<Set<number>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const posterImgRef = useRef<HTMLImageElement | null>(null);
  const sceneAnim = useRef(new Animated.Value(0)).current;

  const spec = PROMO_ADS[adId];
  const frame = useMemo(() => getPromoAdStateAt(adId, elapsedSec), [adId, elapsedSec]);

  useEffect(() => {
    stopVoiceover();
    if (!visible) {
      scoreRef.current?.stop();
      abortRef.current?.abort();
      lastSceneIdRef.current = null;
      firedCuesRef.current.clear();
      return;
    }
    setAdId(initialAd);
    setElapsedSec(0);
    setPlaying(true);
    lastSceneIdRef.current = null;
    firedCuesRef.current.clear();
  }, [visible, initialAd]);

  // Preload poster bitmap for crisp 60fps canvas blending on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof Image === 'undefined') return;
    const resolvedPoster =
      typeof AWARDS_POSTER_IMG === 'string'
        ? AWARDS_POSTER_IMG
        : (AWARDS_POSTER_IMG as { uri?: string } | null)?.uri || AWARDS_POSTER_ASSET_URI;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      posterImgRef.current = img;
    };
    img.src = resolvedPoster;
  }, []);

  // Synced background cinema score
  useEffect(() => {
    if (!visible) return;
    if (!scoreRef.current) scoreRef.current = new PromoLiveScorePlayer();
    if (playing && !muted) {
      scoreRef.current.start(adId, false);
    } else {
      scoreRef.current.stop();
    }
    return () => {
      scoreRef.current?.stop();
    };
  }, [visible, playing, muted, adId]);

  // 60fps animation timeline clock
  useEffect(() => {
    if (!visible || !playing) return;
    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setElapsedSec((prev) => {
        const next = prev + dt;
        if (next >= spec.durationSec) {
          firedCuesRef.current.clear();
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [visible, playing, spec.durationSec]);

  // Render 60fps Canvas stage on Web
  useEffect(() => {
    if (Platform.OS !== 'web' || !visible) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dims = promoCanvasDimensions(aspect);
    if (canvas.width !== dims.width || canvas.height !== dims.height) {
      canvas.width = dims.width;
      canvas.height = dims.height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    drawPromoAdFrame(ctx, adId, elapsedSec, dims.width, dims.height, posterImgRef.current);
  }, [visible, adId, aspect, elapsedSec]);

  // Fire scene transition whoosh/boom + frame-accurate interactive tap SFX
  useEffect(() => {
    if (!visible) return;
    const sc = frame.scene;
    if (lastSceneIdRef.current !== sc.id) {
      lastSceneIdRef.current = sc.id;
      sceneAnim.setValue(0);
      Animated.timing(sceneAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();

      if (playing && !muted) {
        if (frame.sceneIndex > 0) playMotionTapSfx('whoosh', false);
        if (frame.sceneIndex === 0 || frame.sceneIndex === spec.scenes.length - 1) {
          playMotionTapSfx('boom', false);
        }
      }
    }

    if (playing && !muted && sc.cueTimesSec?.length) {
      sc.cueTimesSec.forEach((cueSec, idx) => {
        if (elapsedSec >= cueSec && !firedCuesRef.current.has(cueSec)) {
          firedCuesRef.current.add(cueSec);
          const isVoteConfirm =
            (sc.motionMode === 'interactive-vote' && idx >= 0) || sc.motionMode === 'phone-shorts';
          playMotionTapSfx(isVoteConfirm ? 'confirm' : 'tap', false);
        }
      });
    }
  }, [visible, frame.scene, frame.sceneIndex, spec.scenes.length, playing, muted, elapsedSec, sceneAnim]);

  const toggleMute = () => {
    haptic.select();
    setMuted((m) => !m);
  };

  const downloadAdVideo = async () => {
    if (exporting) return;
    if (Platform.OS !== 'web') {
      toast.show({
        message: 'MP4 export with embedded cinema score runs in browsers. Motion reel plays live here.',
        icon: 'information-circle-outline',
      });
      return;
    }
    setExporting(true);
    setExportPct(2);
    const prevPlaying = playing;
    setPlaying(false);
    scoreRef.current?.stop();
    const ac = new AbortController();
    abortRef.current = ac;
    try {
      const resolvedPoster =
        typeof AWARDS_POSTER_IMG === 'string'
          ? AWARDS_POSTER_IMG
          : (AWARDS_POSTER_IMG as { uri?: string } | null)?.uri || AWARDS_POSTER_ASSET_URI;
      const res = await exportPromoAdVideoWeb({
        adId,
        aspect,
        posterUri: resolvedPoster,
        onProgress: (p) => setExportPct(p),
        signal: ac.signal,
      });
      const a = document.createElement('a');
      a.href = res.url;
      a.download = `hallyu-${adId}-${aspect.replace(':', 'x')}.${res.ext}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      haptic.success();
      toast.show({
        message: `Motion Ad saved (.${res.ext} · ${(res.bytes / (1024 * 1024)).toFixed(1)} MB) with cinema soundtrack`,
        icon: 'checkmark-circle',
        tone: 'success',
      });
    } catch (err) {
      if (!(err instanceof Error && err.message === 'ABORTED')) {
        toast.show({
          message: err instanceof Error ? err.message : 'Could not export Motion Ad video.',
          tone: 'danger',
        });
      }
    } finally {
      abortRef.current = null;
      setExporting(false);
      setExportPct(0);
      if (prevPlaying) setPlaying(true);
    }
  };

  const maxStageH = Math.min(winH * 0.54, aspect === '9:16' ? 460 : 300);
  const stageW =
    aspect === '9:16'
      ? Math.min(winW - 64, Math.round(maxStageH * (9 / 16)))
      : Math.min(winW - 48, 560);
  const stageH = aspect === '9:16' ? Math.round(stageW * (16 / 9)) : Math.round(stageW * (9 / 16));

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close motion ads" />
        <View style={[styles.sheet, { maxWidth: 660 }]}>
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text variant="overline" style={{ color: '#D9B25F', letterSpacing: 1.8 }}>
                OFFICIAL MOTION AD · CINEMA SCORE
              </Text>
              <Text variant="title" style={{ marginTop: 2 }}>
                {spec.label}
              </Text>
            </View>
            <Pressable
              onPress={toggleMute}
              accessibilityRole="button"
              accessibilityLabel={muted ? 'Unmute soundtrack' : 'Mute soundtrack'}
              style={[styles.iconBtn, !muted && styles.iconBtnOn]}
            >
              <Ionicons name={muted ? 'volume-mute' : 'musical-notes'} size={18} color={colors.textPrimary} />
            </Pressable>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.iconBtn}>
              <Ionicons name="close" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          {/* Ad Selector + Aspect Switcher */}
          <View style={styles.switcherRow}>
            <View style={styles.tabs}>
              {(['awards-2026', 'hallyu-app'] as const).map((id) => {
                const active = adId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      haptic.select();
                      lastSceneIdRef.current = null;
                      firedCuesRef.current.clear();
                      setAdId(id);
                      setElapsedSec(0);
                      setPlaying(true);
                    }}
                    style={[styles.tabBtn, active && styles.tabBtnOn]}
                  >
                    <Text
                      variant="caption"
                      numberOfLines={1}
                      style={{
                        fontFamily: active ? fonts.bold : fonts.medium,
                        color: active ? '#fff' : colors.textSecondary,
                      }}
                    >
                      {id === 'awards-2026' ? 'Awards 2026' : 'Hallyu World'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.aspectTabs}>
              {(['9:16', '16:9'] as const).map((asp) => {
                const active = aspect === asp;
                return (
                  <Pressable
                    key={asp}
                    onPress={() => {
                      haptic.select();
                      setAspect(asp);
                    }}
                    style={[styles.aspectBtn, active && styles.tabBtnOn]}
                  >
                    <Text variant="caption" style={{ fontFamily: fonts.bold, color: active ? '#fff' : colors.textSecondary }}>
                      {asp}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          {/* Live 60fps Cinema Motion Theater */}
          <View style={styles.stageCenter}>
            <View style={[styles.stage, { width: stageW, height: stageH, padding: Platform.OS === 'web' ? 0 : 14 }]}>
              {Platform.OS === 'web' ? (
                React.createElement('canvas', {
                  ref: canvasRef,
                  style: { width: '100%', height: '100%', display: 'block', borderRadius: 14 },
                })
              ) : (
                <NativeMotionPreview
                  frame={frame}
                  aspect={aspect}
                  sceneAnim={sceneAnim}
                />
              )}
            </View>
          </View>

          {/* Act Scrubber */}
          <View style={styles.actRow}>
            {spec.scenes.map((sc, i) => {
              const active = i === frame.sceneIndex;
              return (
                <Pressable
                  key={sc.id}
                  onPress={() => {
                    haptic.select();
                    lastSceneIdRef.current = null;
                    firedCuesRef.current.clear();
                    setElapsedSec(sc.startSec + 0.04);
                    setPlaying(true);
                  }}
                  style={[styles.actPill, active && { borderColor: sc.accentHex, backgroundColor: 'rgba(255,255,255,0.08)' }]}
                >
                  <Text variant="caption" numberOfLines={1} style={{ fontSize: 11, color: active ? '#fff' : colors.textTertiary, fontFamily: active ? fonts.bold : fonts.medium }}>
                    {i + 1}. {sc.title}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Playback + Direct Action + Download MP4 Controls */}
          <View style={styles.controls}>
            <Pressable
              onPress={() => {
                haptic.select();
                setPlaying((p) => !p);
              }}
              style={[styles.ctrlBtn, { width: 44, paddingHorizontal: 0 }]}
              accessibilityRole="button"
              accessibilityLabel={playing ? 'Pause ad' : 'Play ad'}
            >
              <Ionicons name={playing ? 'pause' : 'play'} size={17} color="#fff" />
            </Pressable>

            <Pressable
              onPress={() => {
                haptic.select();
                lastSceneIdRef.current = null;
                firedCuesRef.current.clear();
                setElapsedSec(0);
                setPlaying(true);
              }}
              style={styles.ctrlBtn}
              accessibilityRole="button"
              accessibilityLabel="Restart ad"
            >
              <Ionicons name="refresh" size={16} color={colors.textSecondary} />
            </Pressable>

            <Pressable
              onPress={() => {
                haptic.select();
                onClose();
                router.push(adId === 'awards-2026' ? '/awards' : '/(tabs)');
              }}
              style={[styles.ctrlBtn, { borderColor: 'rgba(225,29,72,0.5)', backgroundColor: 'rgba(225,29,72,0.16)' }]}
              accessibilityRole="button"
              accessibilityLabel={adId === 'awards-2026' ? 'Go vote now' : 'Open Home'}
            >
              <Ionicons name={adId === 'awards-2026' ? 'trophy-outline' : 'home-outline'} size={15} color="#fff" />
              <Text variant="caption" style={{ color: '#fff', fontFamily: fonts.bold }}>
                {adId === 'awards-2026' ? 'Vote' : 'Home'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void downloadAdVideo()}
              disabled={exporting}
              style={[styles.downloadBtn, exporting && { opacity: 0.85 }]}
              accessibilityRole="button"
              accessibilityLabel="Download Motion Ad video with cinema score"
            >
              {exporting ? (
                <ActivityIndicator size="small" color="#1A1205" />
              ) : (
                <Ionicons name="download-outline" size={17} color="#1A1205" />
              )}
              <Text variant="button" numberOfLines={1} style={{ color: '#1A1205', fontSize: 13 }}>
                {exporting ? `${exportPct}%` : `Save ${aspect} MP4`}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function NativeMotionPreview({
  frame,
  aspect,
  sceneAnim,
}: {
  frame: ReturnType<typeof getPromoAdStateAt>;
  aspect: PromoAspect;
  sceneAnim: Animated.Value;
}) {
  const { scene, sceneProgress, totalProgress } = frame;
  const isPhoneScene =
    scene.motionMode === 'interactive-world' ||
    scene.motionMode === 'interactive-vote' ||
    scene.motionMode === 'phone-home' ||
    scene.motionMode === 'phone-shorts' ||
    scene.motionMode === 'studio-timeline';

  const tapped = sceneProgress >= 0.44;
  const pct1 = (37.4 + Math.max(0, sceneProgress - 0.42) * 16).toFixed(1);

  return (
    <>
      <LinearGradient
        colors={[scene.bgTopHex, scene.bgBottomHex]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {scene.showPoster ? (
        <ExpoImage
          source={AWARDS_POSTER_IMG}
          contentFit="cover"
          contentPosition="top"
          style={[StyleSheet.absoluteFill, { opacity: 0.3 }]}
        />
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0.75)', 'rgba(0,0,0,0.94)']} style={StyleSheet.absoluteFill} />

      <View style={styles.stageTop}>
        <View style={styles.progTrack}>
          <View style={[styles.progFill, { width: `${Math.round(totalProgress * 100)}%`, backgroundColor: scene.accentHex }]} />
        </View>
        <View style={styles.brandRow}>
          <View style={styles.logoMark}>
            <Text style={styles.logoText}>HALLYU</Text>
            <View style={[styles.logoDot, { backgroundColor: scene.accentHex }]} />
          </View>
          <View style={[styles.badgePill, { borderColor: scene.accentHex }]}>
            <Text style={[styles.badgeText, { color: scene.accentHex }]}>{scene.badgeText}</Text>
          </View>
        </View>
      </View>

      <Animated.View
        style={[
          styles.stageCenterCopy,
          {
            opacity: sceneAnim,
            transform: [{ translateY: sceneAnim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
          },
        ]}
      >
        <Text style={[styles.sceneEyebrow, { color: scene.accentHex }]}>{scene.eyebrow}</Text>
        <Text
          align="center"
          style={[styles.sceneHeadline, { fontSize: aspect === '9:16' ? 22 : 24, lineHeight: 28 }]}
        >
          {scene.headline}
        </Text>
        {isPhoneScene ? (
          <View style={styles.nativePhoneCard}>
            <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: scene.accentHex }}>
              {scene.motionMode === 'interactive-vote'
                ? 'Drama of the Year · Live Ballot'
                : scene.motionMode === 'interactive-world'
                  ? 'Pick Your Ballot World'
                  : scene.motionMode === 'phone-home'
                    ? 'Home Feed · Spoiler Shield ON'
                    : scene.motionMode === 'phone-shorts'
                      ? 'Shorts & Live Watch Rooms'
                      : 'Hallyu Cut · Timeline Sync'}
            </Text>
            {scene.motionMode === 'interactive-vote' ? (
              <View style={{ width: '100%', gap: 6, marginTop: 6 }}>
                <View style={styles.nativeVoteRow}>
                  <Text style={{ color: '#fff', fontSize: 11, fontFamily: fonts.semibold }}>Queen of Tears · {pct1}%</Text>
                  <View style={[styles.nativeVotePill, { backgroundColor: tapped ? '#22C55E' : '#E11D48' }]}>
                    <Text style={{ color: '#fff', fontSize: 9.5, fontFamily: fonts.extrabold }}>
                      {tapped ? 'VOTED ✓' : 'VOTE'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : (
              <Text variant="caption" style={{ color: 'rgba(255,255,255,0.8)', marginTop: 4 }} align="center">
                {scene.subline}
              </Text>
            )}
          </View>
        ) : (
          <>
            <View style={[styles.hairline, { backgroundColor: scene.accentHex }]} />
            <Text variant="caption" align="center" style={{ color: 'rgba(255,255,255,0.84)', maxWidth: 320 }}>
              {scene.subline}
            </Text>
          </>
        )}

        {scene.ctaText ? (
          <View style={[styles.ctaMock, { backgroundColor: scene.accentHex }]}>
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 0.7, color: scene.accentHex === '#D9B25F' ? '#1A1205' : '#FFFFFF' }}>
              {scene.ctaText}
            </Text>
          </View>
        ) : null}
      </Animated.View>

      <View style={{ height: 8 }} />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.x3,
  },
  sheet: {
    width: '100%',
    backgroundColor: '#0E0E13',
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.38)',
    padding: space.x4,
    gap: space.x3,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnOn: {
    borderWidth: 1,
    borderColor: 'rgba(217,178,95,0.55)',
    backgroundColor: 'rgba(217,178,95,0.16)',
  },
  switcherRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, flexWrap: 'wrap' },
  tabs: {
    flex: 1,
    minWidth: 210,
    flexDirection: 'row',
    backgroundColor: '#16161D',
    borderRadius: radius.md,
    padding: 3,
    gap: 4,
  },
  aspectTabs: {
    flexDirection: 'row',
    backgroundColor: '#16161D',
    borderRadius: radius.md,
    padding: 3,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  aspectBtn: {
    minHeight: 34,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  tabBtnOn: { backgroundColor: '#2A2A35' },
  stageCenter: { alignItems: 'center', justifyContent: 'center' },
  stage: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'space-between',
    backgroundColor: '#040406',
  },
  stageTop: { gap: 10 },
  progTrack: { height: 3, backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 2, overflow: 'hidden' },
  progFill: { height: '100%' },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  logoMark: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  logoText: { fontFamily: fonts.extrabold, fontSize: 13, letterSpacing: 1.5, color: '#fff' },
  logoDot: { width: 5, height: 5, borderRadius: 2.5 },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  badgeText: { fontFamily: fonts.bold, fontSize: 9, letterSpacing: 1 },
  stageCenterCopy: { alignItems: 'center', paddingHorizontal: 8, gap: 6 },
  sceneEyebrow: { fontFamily: fonts.extrabold, fontSize: 10.5, letterSpacing: 1.8, textAlign: 'center' },
  sceneHeadline: { fontFamily: fonts.display, color: '#fff', textAlign: 'center' },
  hairline: { width: 48, height: 2, marginVertical: 2 },
  nativePhoneCard: {
    width: '92%',
    backgroundColor: 'rgba(12,12,18,0.85)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    padding: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  nativeVoteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  nativeVotePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 99,
  },
  ctaMock: {
    marginTop: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
  },
  actRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actPill: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.sm,
    backgroundColor: '#16161D',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: '#1C1C24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: '#D9B25F',
  },
});
