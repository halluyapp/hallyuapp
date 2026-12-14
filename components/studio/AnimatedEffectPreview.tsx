import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { drawAnimatedPreviewSample } from '../../lib/studio/render/frame';

interface Props {
  mode: 'effect' | 'transition' | 'filter';
  itemId: string;
  sampleUri?: string | null;
  params?: Record<string, number>;
  /** Only animate actively while visible in the gallery viewport. */
  active?: boolean;
  width?: number;
  height?: number;
}

const imageCache = new Map<string, HTMLImageElement>();

function loadSampleImg(uri?: string | null): HTMLImageElement | null {
  if (typeof window === 'undefined' || !uri) return null;
  const hit = imageCache.get(uri);
  if (hit) return hit;
  const img = new window.Image();
  img.crossOrigin = 'anonymous';
  img.src = uri;
  imageCache.set(uri, img);
  return img;
}

/**
 * Animated demonstration preview tile for Filters, Effects & Transitions.
 * Renders real procedural animations onto a compact canvas on Web (and native-safe
 * animated motion fallback on mobile) and automatically pauses when off-screen or
 * when system Reduce Motion is enabled.
 */
export function AnimatedEffectPreview({
  mode,
  itemId,
  sampleUri,
  params,
  active = true,
  width = 104,
  height = 68,
}: Props) {
  const [reduceMotion, setReduceMotion] = useState(false);
  const [inView, setInView] = useState(true);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pulseAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (mounted) setReduceMotion(v);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (v) => setReduceMotion(v));
    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, []);

  // Track viewport visibility on web to pause off-screen animations cleanly
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof IntersectionObserver === 'undefined') return;
    const el = hostRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        setInView(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.1 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  // Web Canvas animated render loop (~16 fps cap for mobile CPU/GPU friendliness)
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const sampleImg = loadSampleImg(sampleUri);
    const shouldAnimate = active && inView && !reduceMotion && mode !== 'filter';
    let raf = 0;
    let lastDraw = 0;
    const t0 = performance.now();

    const paint = (tMs: number) => {
      drawAnimatedPreviewSample(ctx, width, height, mode, itemId, tMs, sampleImg, params);
    };

    paint(800);
    if (!shouldAnimate) {
      // Redraw once image loads if still pending
      if (sampleImg && !sampleImg.complete) {
        const onLoad = () => paint(800);
        sampleImg.addEventListener('load', onLoad, { once: true });
        return () => sampleImg.removeEventListener('load', onLoad);
      }
      return;
    }

    const tick = (now: number) => {
      if (now - lastDraw >= 62) {
        lastDraw = now;
        paint(Math.max(0, now - t0));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [active, height, inView, itemId, mode, params, reduceMotion, sampleUri, width]);

  // Native fallback animation (looping shimmer/motion transform)
  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (!active || reduceMotion || mode === 'filter') {
      pulseAnim.setValue(0.5);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [active, mode, pulseAnim, reduceMotion]);

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.wrap, { width, height }]}>
        <div
          ref={hostRef}
          style={{ width: '100%', height: '100%', display: 'flex', borderRadius: radius.xs, overflow: 'hidden' }}
        >
          <canvas ref={canvasRef} width={width} height={height} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
      </View>
    );
  }

  const translateX = pulseAnim.interpolate({
    inputRange: [0, 1],
    outputRange: mode === 'transition' ? [-14, 14] : [-4, 4],
  });
  const opacity = pulseAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.75, 1, 0.75] });

  return (
    <View style={[styles.wrap, { width, height }]}>
      <Animated.View style={[styles.nativeMotion, { opacity, transform: [{ translateX }] }]}>
        {sampleUri ? (
          <Image source={{ uri: sampleUri }} style={StyleSheet.absoluteFillObject} resizeMode="cover" />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, styles.nativeGrad]} />
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: radius.xs,
    overflow: 'hidden',
    backgroundColor: colors.surface3,
  },
  nativeMotion: {
    flex: 1,
    width: '120%',
    marginLeft: '-10%',
  },
  nativeGrad: {
    backgroundColor: '#3B1D3D',
  },
});
