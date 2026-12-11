import { Platform } from 'react-native';
import ExpoFontLoader from 'expo-font/build/ExpoFontLoader';
import { guardWebFontLoader } from './webFontGuard';

export function installWebFontGuard(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  const docFonts = typeof document !== 'undefined' ? document.fonts : undefined;
  guardWebFontLoader(ExpoFontLoader, docFonts);
}

installWebFontGuard();
