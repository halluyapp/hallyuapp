/**
 * The cinematic viewport: a dedicated film header for the playback chrome, letterboxed
 * frame on wide screens, full-bleed on phones. Owns scene mounting, the fade-through-black
 * chapter cut, entry + per-scene camera pushes, captions, and the pointer-events gate
 * (only the finale's CTA is interactive).
 */
import React, { useRef } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows } from '../../constants/theme';
import { SceneAppOpen } from './scenes/SceneAppOpen';
import { SceneComments } from './scenes/SceneComments';
import { SceneCreatePost } from './scenes/SceneCreatePost';
import { SceneExplore } from './scenes/SceneExplore';
import { SceneFeed } from './scenes/SceneFeed';
import { SceneFinale } from './scenes/SceneFinale';
import { SceneMessages } from './scenes/SceneMessages';
import { SceneNariStudio } from './scenes/SceneNariStudio';
import { SceneOnboarding } from './scenes/SceneOnboarding';
import { SceneOpening } from './scenes/SceneOpening';
import { SceneProfile } from './scenes/SceneProfile';
import { TourCaptions } from './TourCaptions';
import { clamp01, easeOutCubic, progress } from './tourScript';
import { useTourClock, useTourFrame } from './tourClock';

export interface StageFinaleProps {
  onGetStarted: () => void;
  onOpenFeed: () => void;
  onSignIn: () => void;
}

interface Props {
  finale: StageFinaleProps;
}

const PHONE_RATIO = 0.47; // width / height of the device-proportional viewport

export function TourStage({ finale }: Props) {
  const clock = useTourClock();
  const { sceneIndex, scene, reduceMotion } = clock;
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  // Reserve the film header (playback chrome) and gesture area.
  const headerH = insets.top + 64;
  const availableH = height - headerH - insets.bottom;
  const compact = width < 720;

  // Viewport: full-bleed on compact; a device-proportional film frame on wide layouts.
  const frameH = Math.min(availableH - 16, 900);
  let frameW = frameH * PHONE_RATIO;
  if (frameW > width - 28) frameW = width - 28;
  const frameHActual = frameW / PHONE_RATIO;

  const camera = useRef(new Animated.Value(1)).current;
  const entry = useRef(new Animated.Value(0)).current;

  useTourFrame((local) => {
    // Scene camera push from the script (disabled under reduced motion).
    if (scene.camera && !reduceMotion) {
      const t = easeOutCubic(clamp01(progress(local, scene.camera.fromMs, scene.camera.toMs)));
      camera.setValue(scene.camera.from + (scene.camera.to - scene.camera.from) * t);
    } else {
      camera.setValue(1);
    }
    // Entry: fade through black + settle from a slight push (pause-safe, clock-driven).
    entry.setValue(reduceMotion ? 1 : easeOutCubic(clamp01(progress(local, 0, 520))));
  });

  const entryStyle = reduceMotion
    ? { transform: [{ scale: camera }] }
    : {
        opacity: entry,
        transform: [
          { scale: entry.interpolate({ inputRange: [0, 1], outputRange: [1.045, 1] }) },
          { scale: camera },
        ],
      };

  const interactive = scene.interactiveFrom != null && clock.getLocalMs() >= scene.interactiveFrom;

  const renderScene = () => {
    switch (sceneIndex) {
      case 0:
        return <SceneOpening />;
      case 1:
        return <SceneAppOpen />;
      case 2:
        return <SceneOnboarding />;
      case 3:
        return <SceneFeed />;
      case 4:
        return <SceneCreatePost />;
      case 5:
        return <SceneComments />;
      case 6:
        return <SceneExplore />;
      case 7:
        return <SceneProfile />;
      case 8:
        return <SceneMessages />;
      case 9:
        return <SceneNariStudio />;
      case 10:
        return <SceneFinale {...finale} />;
      default:
        return null;
    }
  };

  return (
    <View style={styles.letterbox}>
      {/* Film header — playback chrome sits here (rendered by the orchestrator). */}
      <View style={{ height: headerH }} pointerEvents="none" />

      <View style={styles.frameArea}>
        <View
          style={[
            styles.viewport,
            compact
              ? { width: '100%', height: '100%', borderRadius: 0, borderWidth: 0 }
              : { width: frameW, height: Math.min(frameHActual, availableH - 16), borderRadius: radius.xl, ...shadows.float },
          ]}
        >
          <Animated.View
            key={sceneIndex}
            style={[StyleSheet.absoluteFill, entryStyle]}
            pointerEvents={interactive ? 'auto' : 'none'}
          >
            {renderScene()}
          </Animated.View>
          {/* Captions live inside the frame so they always sit above in-scene chrome. */}
          <TourCaptions />
        </View>
      </View>

      <View style={{ height: insets.bottom, backgroundColor: '#000000' }} />
    </View>
  );
}

const styles = StyleSheet.create({
  letterbox: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden',
  },
  frameArea: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  viewport: {
    overflow: 'hidden',
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
});
