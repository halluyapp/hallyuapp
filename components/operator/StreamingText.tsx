import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, View } from 'react-native';
import { colors } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { Markdown } from '../ui/Markdown';

/**
 * Renders Nari's reply as Markdown. When `animate` is on, the reply streams in word by word with a
 * glowing cursor (about 2.5s at most, however long the reply), then settles. Tap to show it all.
 */
export function StreamingText({ text, animate, onDone }: { text: string; animate: boolean; onDone?: () => void }) {
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(animate && !reduce ? 0 : Number.MAX_SAFE_INTEGER);
  const doneRef = useRef(false);

  useEffect(() => {
    if (!animate || reduce) {
      setShown(Number.MAX_SAFE_INTEGER);
      return;
    }
    const total = text.split(/(\s+)/).length;
    const step = Math.max(1, Math.ceil(total / 85));
    const t = setInterval(() => {
      setShown((n) => {
        const next = n + step;
        if (next >= total) {
          clearInterval(t);
          return Number.MAX_SAFE_INTEGER;
        }
        return next;
      });
    }, 28);
    return () => clearInterval(t);
  }, [animate, reduce, text]);

  const finished = shown === Number.MAX_SAFE_INTEGER;
  useEffect(() => {
    if (finished && !doneRef.current) {
      doneRef.current = true;
      onDone?.();
    }
  }, [finished, onDone]);

  const visible = finished ? text : text.split(/(\s+)/).slice(0, shown).join('');

  return (
    <Pressable
      disabled={finished}
      onPress={() => setShown(Number.MAX_SAFE_INTEGER)}
      accessibilityHint={finished ? undefined : 'Shows the whole reply'}
    >
      <Markdown source={visible} />
      {!finished ? <Cursor /> : null}
    </Pressable>
  );
}

function Cursor() {
  const a = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(a, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(a, { toValue: 0.4, duration: 420, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [a]);
  return (
    <View style={{ height: 14, justifyContent: 'center', marginTop: 2 }}>
      <Animated.View
        style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.textPrimary, opacity: a, transform: [{ scale: a }] }}
      />
    </View>
  );
}
