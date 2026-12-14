import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Tiny tick used for snaps (playhead, beats, centre guides). */
export function snapTick() {
  if (Platform.OS === 'web') return;
  void Haptics.selectionAsync().catch(() => undefined);
}

/** Firmer bump for pick-up / drop of a clip. */
export function liftBump() {
  if (Platform.OS === 'web') return;
  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
}
