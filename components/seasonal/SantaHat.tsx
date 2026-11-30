import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

/**
 * A small Santa hat, drawn as vector so it stays crisp at any size.
 * Callers position it (usually absolutely, tilted over an avatar or a wordmark letter).
 */
export function SantaHat({ size = 22, style }: { size?: number; style?: StyleProp<ViewStyle> }) {
  return (
    <View pointerEvents="none" style={style} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 32 32">
        {/* body of the hat, flopping to the right */}
        <Path d="M5 23 C7 13 12 6 19 5 C24 4.5 27 8 28 13 C26 11 23 10.5 21 12 C22.5 15 23 19 23.5 23 Z" fill="#DC2626" />
        <Path d="M19 5 C24 4.5 27 8 28 13 C26.5 11.6 24.6 11 23 11.3 C22.6 8.6 21.2 6.4 19 5 Z" fill="#B91C1C" />
        {/* fur trim */}
        <Path d="M3 22.5 C3 20.6 4.4 19.5 6.2 19.5 L23.8 19.5 C25.6 19.5 27 20.6 27 22.5 C27 24.4 25.6 25.5 23.8 25.5 L6.2 25.5 C4.4 25.5 3 24.4 3 22.5 Z" fill="#F8FAFC" />
        {/* pom-pom */}
        <Circle cx="28" cy="14" r="3.2" fill="#F8FAFC" />
      </Svg>
    </View>
  );
}
