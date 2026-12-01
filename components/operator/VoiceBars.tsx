import React from 'react';
import { View } from 'react-native';

/** The "voice mode" glyph: four rounded bars, like an audio level meter. */
export function VoiceGlyph({ size = 18, color }: { size?: number; color: string }) {
  const heights = [0.45, 0.9, 0.65, 0.35];
  const w = Math.max(2, Math.round(size / 7));
  return (
    <View style={{ width: size, height: size, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: w * 0.7 }}>
      {heights.map((h, i) => (
        <View key={i} style={{ width: w, height: size * h, borderRadius: w, backgroundColor: color }} />
      ))}
    </View>
  );
}

/** Live recording waveform: the newest level on the right, scrolling left as you speak. */
export function LiveWaveform({ levels, color, height = 28 }: { levels: number[]; color: string; height?: number }) {
  return (
    <View style={{ flex: 1, height, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, overflow: 'hidden' }}>
      {levels.map((l, i) => (
        <View
          key={i}
          style={{ width: 3, borderRadius: 2, height: Math.max(3, Math.min(1, l * 1.4) * height), backgroundColor: color, opacity: 0.45 + Math.min(1, l) * 0.55 }}
        />
      ))}
    </View>
  );
}
