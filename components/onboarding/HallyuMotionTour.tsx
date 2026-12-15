/**
 * HallyuMotionTour — the cinematic, self-playing product introduction.
 *
 * A single continuous film in 11 choreographed scenes that opens the real Hallyu:
 * identity → registration → onboarding → feed → post creation → comments → explore →
 * profile → messages → Nari & Studio → the final call to action. Playback is automatic;
 * the viewer never taps through scenes.
 *
 * Architecture (components/tour/):
 *   • tourScript.ts  — the deterministic choreography bible (scene durations, cues, narration)
 *   • tourClock.tsx  — one rAF master clock that owns all time (pause/resume/restart/skip/seek)
 *   • TourStage      — viewport, chapter cuts, camera pushes, pointer gating
 *   • scenes/        — presentation replicas of the real screens, driven only by cues
 *   • narration.ts   — optional voiceover clips + caption fallback (TourCaptions)
 *
 * Nothing here touches Supabase, the store, or real navigation during playback: every
 * interaction (typing, reactions, publishing, messaging) is simulated presentation state.
 */
import React, { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { deviceTier } from '../../lib/deviceTier';
import type { TourQuality } from '../tour/tourScript';
import { TourControls } from '../tour/TourControls';
import { TourStage } from '../tour/TourStage';
import { useNarration } from '../tour/narration';
import { TourClockProvider, useTourClock } from '../tour/tourClock';

export interface HallyuMotionTourProps {
  /** Close the film and return to the previous screen (welcome / home). */
  onClose?: () => void;
  /** JOIN HALLYU — route to account creation. */
  onGetStarted: () => void;
  /** EXPLORE THE COMMUNITY — enter the live feed (guest-safe). */
  onOpenFeed: () => void;
  /** Sign-in entry point from the finale (defaults to onGetStarted). */
  onSignIn?: () => void;
}

/**
 * Opening quality. Phones start on the short film, because a long animation on a 2 GB device is
 * how the tour used to die. The chrome offers "Full film" at any time.
 */
function initialQuality(): TourQuality {
  if (Platform.OS === 'web') return 'standard';
  return deviceTier() === 'high' ? 'standard' : 'lite';
}

export function HallyuMotionTour(props: HallyuMotionTourProps) {
  const [quality] = useState<TourQuality>(initialQuality);
  return (
    <ErrorBoundary scope="Tour" silent={false} onReset={props.onClose}>
      <TourClockProvider quality={quality}>
        <TourFilm {...props} />
      </TourClockProvider>
    </ErrorBoundary>
  );
}

function TourFilm({ onClose, onGetStarted, onOpenFeed, onSignIn }: HallyuMotionTourProps) {
  const clock = useTourClock();
  const [muted, setMuted] = useState(false);
  const { scene, playing } = clock;
  const narration = scene.narration;

  // Voiceover: plays the scene's clip when one is registered; captions always render.
  useNarration({
    sceneId: scene.id,
    fromMs: narration?.at ?? 0,
    toMs: narration?.end ?? 0,
    playing,
    muted,
  });

  return (
    <View style={styles.root}>
      <TourStage finale={{ onGetStarted, onOpenFeed, onSignIn: onSignIn ?? onGetStarted }} />
      <TourControls muted={muted} onToggleMute={() => setMuted((m) => !m)} onClose={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
});
