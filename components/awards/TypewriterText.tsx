import React, { useEffect, useState } from 'react';
import type { TextStyle } from 'react-native';
import { Text } from '../ui/Text';

export interface TypewriterTextProps {
  text: string;
  /** Milliseconds per character. */
  speedMs?: number;
  /** Initial pause before typing begins. */
  delayMs?: number;
  style?: TextStyle | TextStyle[];
  color?: string;
  numberOfLines?: number;
  onComplete?: () => void;
}

/**
 * Smooth cinematic typewriter text reveal. Re-runs cleanly whenever `text` changes.
 */
export function TypewriterText({
  text,
  speedMs = 28,
  delayMs = 120,
  style,
  color,
  numberOfLines,
  onComplete,
}: TypewriterTextProps) {
  const [shown, setShown] = useState(0);

  useEffect(() => {
    setShown(0);
    if (!text) {
      onComplete?.();
      return;
    }
    let idx = 0;
    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startTimer = setTimeout(() => {
      intervalId = setInterval(() => {
        idx += 1;
        setShown(idx);
        if (idx >= text.length) {
          if (intervalId) clearInterval(intervalId);
          onComplete?.();
        }
      }, speedMs);
    }, delayMs);

    return () => {
      clearTimeout(startTimer);
      if (intervalId) clearInterval(intervalId);
    };
    // Intentionally omit onComplete from deps so inline callbacks don't restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, speedMs, delayMs]);

  const done = shown >= text.length;
  return (
    <Text numberOfLines={numberOfLines} style={[color ? { color } : undefined, style]}>
      {text.slice(0, shown)}
      {!done ? '▍' : ''}
    </Text>
  );
}
