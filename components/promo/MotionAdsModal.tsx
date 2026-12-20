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
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View,
} from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import { markAutoUpdateBusy } from '../../lib/autoUpdate';
import { TMDB_IMG } from '../../lib/catalog';
import { haptic } from '../../lib/hooks';
import {
  getPromoAdSpec,
  getPromoAdStateAt,
  normalizePromoAdId,
  OFFICIAL_2026_NOMINEES_SHOWCASE,
  promoCanvasDimensions,
  type PromoAdId,
  type PromoAspect,
  type PromoCutId,
} from '../../lib/promoAds';
import {
  drawPromoAdFrame,
  exportPromoAdVideoWeb,
  playMotionTapSfx,
  PromoLiveScorePlayer,
  stopVoiceover,
  type PromoMediaAssets,
} from '../../lib/promoAudio';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

const BRAND_MARK_IMG = require('../../assets/branding/splash-mark.png');
const AWARDS_POSTER_IMG = require('../../assets/awards/poster-2026.jpg');
const DRAMA_CLOY_IMG = require('../../assets/dramas/cloy.png');
const DRAMA_GLORY_IMG = require('../../assets/dramas/glory.png');
const DRAMA_GOBLIN_IMG = require('../../assets/dramas/goblin.png');
const DRAMA_PROPOSAL_IMG = require('../../assets/dramas/proposal.png');

const AWARDS_POSTER_FALLBACK_URI = '/assets/awards/poster-2026.jpg';

function resolveAssetUri(mod: unknown, fallback = ''): string {
  if (typeof mod === 'string') return mod;
  if (mod && typeof mod === 'object' && 'uri' in mod && typeof (mod as { uri?: string }).uri === 'string') {
    return (mod as { uri: string }).uri;
  }
  return fallback;
}

function loadCorsImage(uri: string): Promise<HTMLImageElement | null> {
  if (!uri || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 4500);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = uri;
  });
}

export interface MotionAdsModalProps {
  visible: boolean;
  onClose: () => void;
  initialAd?: PromoAdId | 'hallyu-app';
}

export function MotionAdsModal({
  visible,
  onClose,
  initialAd = 'awards-2026',
}: MotionAdsModalProps) {
  const toast = useToast();
  const router = useRouter();
  const { width: winW, height: winH } = useWindowDimensions();
  const [adId, setAdId] = useState<PromoAdId>(() => normalizePromoAdId(initialAd));
  const [cut, setCut] = useState<PromoCutId>('full');
  const [aspect, setAspect] = useState<PromoAspect>('9:16');
  const [playing, setPlaying] = useState(true);
  const [muted, setMuted] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [assetsRev, setAssetsRev] = useState(0);
  const [readyDownload, setReadyDownload] = useState<{
    key: string;
    url: string;
    blob: Blob;
    filename: string;
    ext: 'mp4' | 'webm';
    mime: string;
    bytes: number;
  } | null>(null);
  const readyUrlRef = useRef<string | null>(null);

  const scoreRef = useRef<PromoLiveScorePlayer | null>(null);
  const lastSceneIdRef = useRef<string | null>(null);
  const firedCuesRef = useRef<Set<number>>(new Set());
  const abortRef = useRef<AbortController | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaRef = useRef<PromoMediaAssets>({
    nominees: OFFICIAL_2026_NOMINEES_SHOWCASE,
    nomineeBitmaps: {},
    dramaPosters: [],
  });
  const sceneAnim = useRef(new Animated.Value(0)).current;

  const spec = useMemo(() => getPromoAdSpec(adId, cut), [adId, cut]);
  const frame = useMemo(() => getPromoAdStateAt(adId, elapsedSec, cut), [adId, elapsedSec, cut]);
  const isBrand = adId === 'hallyu-brand';
  const themeAccent = isBrand ? '#38BDF8' : '#E8C677';

  const currentKey = `${adId}:${cut}:${aspect}`;
  const currentReady = readyDownload?.key === currentKey ? readyDownload : null;

  useEffect(() => {
    markAutoUpdateBusy('motion-ads-export', exporting);
    return () => markAutoUpdateBusy('motion-ads-export', false);
  }, [exporting]);

  useEffect(() => {
    stopVoiceover();
    if (!visible) {
      scoreRef.current?.stop();
      abortRef.current?.abort();
      lastSceneIdRef.current = null;
      firedCuesRef.current.clear();
      if (readyUrlRef.current) {
        URL.revokeObjectURL(readyUrlRef.current);
        readyUrlRef.current = null;
      }
      setReadyDownload(null);
      return;
    }
    setAdId(normalizePromoAdId(initialAd));
    setElapsedSec(0);
    setPlaying(true);
    lastSceneIdRef.current = null;
    firedCuesRef.current.clear();
  }, [visible, initialAd]);

  // Preload official local Hallyu brand/drama assets + official 2026 nominee portraits (with clean fallback)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let alive = true;
    (async () => {
      const [brandMarkImg, awardsPosterImg, p1, p2, p3, p4] = await Promise.all([
        loadCorsImage(resolveAssetUri(BRAND_MARK_IMG, '/assets/branding/splash-mark.png')),
        loadCorsImage(resolveAssetUri(AWARDS_POSTER_IMG, AWARDS_POSTER_FALLBACK_URI)),
        loadCorsImage(resolveAssetUri(DRAMA_CLOY_IMG, '/assets/dramas/cloy.png')),
        loadCorsImage(resolveAssetUri(DRAMA_GLORY_IMG, '/assets/dramas/glory.png')),
        loadCorsImage(resolveAssetUri(DRAMA_GOBLIN_IMG, '/assets/dramas/goblin.png')),
        loadCorsImage(resolveAssetUri(DRAMA_PROPOSAL_IMG, '/assets/dramas/proposal.png')),
      ]);
      if (!alive) return;
      mediaRef.current.brandMarkImg = brandMarkImg;
      mediaRef.current.awardsPosterImg = awardsPosterImg;
      mediaRef.current.dramaPosters = [p1, p2, p3, p4].filter(
        (x): x is HTMLImageElement => Boolean(x),
      );
      setAssetsRev((r) => r + 1);

      const nomBitmaps: Record<string, HTMLImageElement> = {};
      await Promise.all(
        OFFICIAL_2026_NOMINEES_SHOWCASE.map(async (nom) => {
          const url = /^https?:\/\//.test(nom.imageUrl)
            ? nom.imageUrl
            : `${TMDB_IMG}/w500${nom.imageUrl.startsWith('/') ? '' : '/'}${nom.imageUrl}`;
          const bmp = await loadCorsImage(url);
          if (bmp) nomBitmaps[nom.id] = bmp;
        }),
      );
      if (!alive) return;
      mediaRef.current.nomineeBitmaps = nomBitmaps;
      setAssetsRev((r) => r + 1);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // Synced bespoke soundtrack score
  useEffect(() => {
    if (!visible) return;
    if (!scoreRef.current) scoreRef.current = new PromoLiveScorePlayer();
    if (playing && !muted) {
      scoreRef.current.start(adId, false, cut);
    } else {
      scoreRef.current.stop();
    }
    return () => {
      scoreRef.current?.stop();
    };
  }, [visible, playing, muted, adId, cut]);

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
    drawPromoAdFrame(ctx, adId, elapsedSec, dims.width, dims.height, mediaRef.current, cut);
  }, [visible, adId, cut, aspect, elapsedSec, assetsRev]);

  // Scene transitions + frame-accurate interactive SFX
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
          const isConfirm =
            (sc.motionMode === 'awards-competition' && idx >= 1) ||
            sc.motionMode === 'brand-finale' ||
            sc.motionMode === 'awards-finale';
          playMotionTapSfx(isConfirm ? 'confirm' : 'tap', false);
        }
      });
    }
  }, [visible, frame.scene, frame.sceneIndex, spec.scenes.length, playing, muted, elapsedSec, sceneAnim]);

  const toggleMute = () => {
    haptic.select();
    setMuted((m) => !m);
  };

  const triggerBrowserSave = (item: { url: string; filename: string }) => {
    if (typeof document === 'undefined') return;
    const a = document.createElement('a');
    a.href = item.url;
    a.download = item.filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => a.remove(), 1500);
  };

  const shareReadyVideo = async (item: NonNullable<typeof readyDownload>) => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      triggerBrowserSave(item);
      return;
    }
    try {
      const file = new File([item.blob], item.filename, { type: item.mime });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: spec.label });
        return;
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
    }
    triggerBrowserSave(item);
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
    // If already exported for this exact Film + Cut + Format, save synchronously on fresh user click
    if (currentReady) {
      haptic.success();
      triggerBrowserSave(currentReady);
      toast.show({
        message: `Downloading ${currentReady.filename}`,
        icon: 'download-outline',
        tone: 'success',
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
      const res = await exportPromoAdVideoWeb({
        adId,
        cut,
        aspect,
        media: mediaRef.current,
        posterUri: resolveAssetUri(AWARDS_POSTER_IMG, AWARDS_POSTER_FALLBACK_URI),
        onProgress: (p) => setExportPct(p),
        signal: ac.signal,
      });
      const filename = `hallyu-${adId}-${cut}-${aspect.replace(':', 'x')}.${res.ext}`;
      if (readyUrlRef.current && readyUrlRef.current !== res.url) {
        URL.revokeObjectURL(readyUrlRef.current);
      }
      readyUrlRef.current = res.url;
      const item = {
        key: currentKey,
        url: res.url,
        blob: res.blob,
        filename,
        ext: res.ext,
        mime: res.mime,
        bytes: res.bytes,
      };
      setReadyDownload(item);
      triggerBrowserSave(item);
      haptic.success();
      toast.show({
        message: `Ready: ${spec.durationSec}s ${aspect} (.${res.ext} · ${(res.bytes / (1024 * 1024)).toFixed(2)} MB)`,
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

  // Clean responsive theater sizing for 9:16, 16:9, and 1:1 on both 390px mobile and 1440px desktop
  const maxStageH = Math.min(winH * 0.44, aspect === '9:16' ? 400 : aspect === '1:1' ? 320 : 285);
  const availW = Math.min(winW - 56, 560);
  let stageW = availW;
  let stageH = maxStageH;
  if (aspect === '9:16') {
    stageW = Math.min(availW, Math.round(maxStageH * (9 / 16)));
    stageH = Math.round(stageW * (16 / 9));
  } else if (aspect === '1:1') {
    stageW = Math.min(availW, maxStageH);
    stageH = stageW;
  } else {
    stageW = Math.min(availW, Math.round(maxStageH * (16 / 9)));
    stageH = Math.round(stageW * (9 / 16));
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close motion ads" />
        <ScrollView
          style={{ width: '100%', maxWidth: 680, maxHeight: winH * 0.94 }}
          contentContainerStyle={styles.sheetScrollContent}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.sheet, { borderColor: isBrand ? 'rgba(56,189,248,0.38)' : 'rgba(232,198,119,0.4)' }]}>
            <View style={styles.header}>
              <View style={{ flex: 1 }}>
                <Text variant="overline" style={{ color: themeAccent, letterSpacing: 1.6 }}>
                  {isBrand ? 'PRODUCTION A · BRAND CAMPAIGN' : 'PRODUCTION B · AWARDS CAMPAIGN'}
                </Text>
                <Text variant="title" style={{ marginTop: 2, fontSize: 17 }} numberOfLines={1}>
                  {spec.label}
                </Text>
              </View>
              <Pressable
                onPress={toggleMute}
                accessibilityRole="button"
                accessibilityLabel={muted ? 'Unmute soundtrack' : 'Mute soundtrack'}
                style={[styles.iconBtn, !muted && { borderWidth: 1, borderColor: `${themeAccent}88`, backgroundColor: `${themeAccent}22` }]}
              >
                <Ionicons name={muted ? 'volume-mute' : 'musical-notes'} size={18} color={colors.textPrimary} />
              </Pressable>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.iconBtn}>
                <Ionicons name="close" size={18} color={colors.textPrimary} />
              </Pressable>
            </View>

            {/* Film Switcher */}
            <View style={styles.tabs}>
              {([
                { id: 'hallyu-brand' as const, label: 'A · Hallyu Brand' },
                { id: 'awards-2026' as const, label: 'B · Fans Choice Awards' },
              ]).map((item) => {
                const active = adId === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => {
                      haptic.select();
                      abortRef.current?.abort();
                      lastSceneIdRef.current = null;
                      firedCuesRef.current.clear();
                      setAdId(item.id);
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
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Cut Length + Deliverable Aspect Ratio Switcher */}
            <View style={styles.switcherRow}>
              <View style={[styles.tabs, { flex: 1, minWidth: 248 }]}>
                {([
                  { id: 'full' as const, label: '36s Full' },
                  { id: 'cut15' as const, label: '15s Cut' },
                  { id: 'bumper6' as const, label: '6s Bumper' },
                ]).map((cItem) => {
                  const active = cut === cItem.id;
                  return (
                    <Pressable
                      key={cItem.id}
                      onPress={() => {
                        haptic.select();
                        abortRef.current?.abort();
                        lastSceneIdRef.current = null;
                        firedCuesRef.current.clear();
                        setCut(cItem.id);
                        setElapsedSec(0);
                        setPlaying(true);
                      }}
                      style={[styles.tabBtn, active && styles.tabBtnOn]}
                    >
                      <Text
                        variant="caption"
                        numberOfLines={1}
                        style={{
                          fontSize: 11.5,
                          fontFamily: active ? fonts.bold : fonts.medium,
                          color: active ? themeAccent : colors.textSecondary,
                        }}
                      >
                        {cItem.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.aspectTabs}>
                {(['9:16', '16:9', '1:1'] as const).map((asp) => {
                  const active = aspect === asp;
                  return (
                    <Pressable
                      key={asp}
                      onPress={() => {
                        haptic.select();
                        abortRef.current?.abort();
                        setAspect(asp);
                      }}
                      style={[styles.aspectBtn, active && styles.tabBtnOn]}
                    >
                      <Text variant="caption" style={{ fontSize: 11.5, fontFamily: fonts.bold, color: active ? '#fff' : colors.textSecondary }}>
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
                      const span = Math.max(0.4, sc.endSec - sc.startSec);
                      setElapsedSec(sc.startSec + span * 0.68);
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
                style={[styles.ctrlBtn, { width: 42, paddingHorizontal: 0 }]}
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
                style={[styles.ctrlBtn, { width: 42, paddingHorizontal: 0 }]}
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
                style={[styles.downloadBtn, { backgroundColor: currentReady ? '#22C55E' : themeAccent }, exporting && { opacity: 0.85 }]}
                accessibilityRole="button"
                accessibilityLabel="Save Motion Ad MP4"
              >
                {exporting ? (
                  <ActivityIndicator size="small" color="#0B0C10" />
                ) : (
                  <Ionicons name={currentReady ? 'checkmark-circle' : 'download-outline'} size={17} color="#0B0C10" />
                )}
                <Text variant="button" numberOfLines={1} style={{ color: '#0B0C10', fontSize: 13 }}>
                  {exporting
                    ? `${exportPct}%`
                    : currentReady
                      ? `Save ${currentReady.ext.toUpperCase()} (${(currentReady.bytes / (1024 * 1024)).toFixed(1)} MB)`
                      : `Export ${spec.durationSec}s (${aspect})`}
                </Text>
              </Pressable>
            </View>

            {Platform.OS === 'web' && currentReady ? (
              <View style={styles.readyBar}>
                {React.createElement(
                  'a',
                  {
                    href: currentReady.url,
                    download: currentReady.filename,
                    style: {
                      flex: 1,
                      color: '#34D399',
                      fontSize: 12,
                      fontWeight: '700',
                      textDecoration: 'underline',
                      fontFamily: 'system-ui, -apple-system, sans-serif',
                    },
                  },
                  `Tap here if download didn't start: ${currentReady.filename}`,
                )}
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' ? (
                  <Pressable
                    onPress={() => void shareReadyVideo(currentReady)}
                    style={styles.shareReadyBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Share or save video file"
                  >
                    <Ionicons name="share-outline" size={14} color="#fff" />
                    <Text variant="caption" style={{ color: '#fff', fontFamily: fonts.bold }}>
                      Share
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </View>
        </ScrollView>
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
    scene.motionMode === 'brand-reveal' ||
    scene.motionMode === 'brand-experience' ||
    scene.motionMode === 'brand-connection' ||
    scene.motionMode === 'awards-competition' ||
    scene.motionMode === 'awards-participation';

  const locked = sceneProgress >= 0.56;

  return (
    <>
      <LinearGradient
        colors={[scene.bgTopHex, scene.bgBottomHex]}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {scene.motionMode === 'awards-opening' || scene.motionMode === 'awards-finale' ? (
        <ExpoImage
          source={AWARDS_POSTER_IMG}
          contentFit="cover"
          contentPosition="top"
          style={[StyleSheet.absoluteFill, { opacity: 0.22 }]}
        />
      ) : null}
      <LinearGradient colors={['rgba(0,0,0,0.35)', 'rgba(0,0,0,0.75)', 'rgba(0,0,0,0.95)']} style={StyleSheet.absoluteFill} />

      <View style={styles.stageTop}>
        <View style={styles.progTrack}>
          <View style={[styles.progFill, { width: `${Math.round(totalProgress * 100)}%`, backgroundColor: scene.accentHex }]} />
        </View>
        <View style={styles.brandRow}>
          <View style={styles.logoMark}>
            <Text style={styles.logoText}>HALLYU</Text>
            <View style={[styles.logoDot, { backgroundColor: scene.motionMode.startsWith('brand') ? '#E11D48' : scene.accentHex }]} />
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
          style={[styles.sceneHeadline, { fontSize: aspect === '9:16' ? 21 : 23, lineHeight: 27 }]}
        >
          {scene.headline}
        </Text>
        {isPhoneScene ? (
          <View style={styles.nativePhoneCard}>
            <Text style={{ fontSize: 11, fontFamily: fonts.bold, color: scene.accentHex }}>
              {scene.motionMode === 'awards-competition'
                ? 'Grand Prize (Daesang) · Live Ballot'
                : scene.motionMode === 'awards-participation'
                  ? '48 Categories · Daily Vote Race'
                  : scene.motionMode === 'brand-reveal'
                    ? 'Home Feed · Spoiler Shield'
                    : scene.motionMode === 'brand-experience'
                      ? 'Explore · Create · Reviews · Polls'
                      : 'Communities & Live Discussions'}
            </Text>
            {scene.motionMode === 'awards-competition' ? (
              <View style={{ width: '100%', gap: 6, marginTop: 6 }}>
                <View style={styles.nativeVoteRow}>
                  <Text style={{ color: '#fff', fontSize: 11, fontFamily: fonts.semibold }}>
                    Agent Kim Reactivated · {locked ? '4,182 votes' : 'Ballot Open'}
                  </Text>
                  <View style={[styles.nativeVotePill, { backgroundColor: locked ? '#22C55E' : '#E8C677' }]}>
                    <Text style={{ color: locked ? '#fff' : '#1A1205', fontSize: 9.5, fontFamily: fonts.extrabold }}>
                      {locked ? 'VOTED ✓' : 'VOTE'}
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
        ) : scene.ctaLines?.length ? (
          <View style={{ alignItems: 'center', gap: 3, marginTop: 4 }}>
            {scene.ctaLines.map((ln) => (
              <Text key={ln} variant="caption" style={{ color: 'rgba(255,255,255,0.9)', fontFamily: fonts.bold }}>
                {ln}
              </Text>
            ))}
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
            <Text style={{ fontFamily: fonts.extrabold, fontSize: 11, letterSpacing: 0.7, color: '#0B0C10' }}>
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
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.x3,
  },
  sheetScrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#0C0D12',
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: space.x4,
    gap: space.x2 + 2,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  switcherRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, flexWrap: 'wrap' },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#15161D',
    borderRadius: radius.md,
    padding: 3,
    gap: 4,
  },
  aspectTabs: {
    flexDirection: 'row',
    backgroundColor: '#15161D',
    borderRadius: radius.md,
    padding: 3,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 33,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  aspectBtn: {
    minHeight: 33,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 9,
  },
  tabBtnOn: { backgroundColor: '#292B36' },
  stageCenter: { alignItems: 'center', justifyContent: 'center' },
  stage: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
    justifyContent: 'space-between',
    backgroundColor: '#030407',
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
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: radius.sm,
    backgroundColor: '#15161D',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: '#1B1C24',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  downloadBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: radius.full,
  },
  readyBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.45)',
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  shareReadyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radius.full,
  },
});
