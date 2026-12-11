import { useRouter } from 'expo-router';
import React, { useMemo } from 'react';
import { Linking } from 'react-native';
import { colors, fonts, TypeVariant } from '../../constants/theme';
import { parseRichTokens } from '../../lib/postTextFormat';
import { Text, TextTone } from '../ui/Text';

interface RichTextProps {
  text: string;
  variant?: TypeVariant;
  tone?: TextTone;
  numberOfLines?: number;
}

/**
 * Editorial body text with **bold** emphasis, tappable @mentions (→ profile),
 * clean subtle #topics (→ search), and links (→ browser).
 */
export function RichText({ text, variant = 'body', tone, numberOfLines }: RichTextProps) {
  const router = useRouter();
  const safeText = typeof text === 'string' ? text : '';
  const tokens = useMemo(() => parseRichTokens(safeText), [safeText]);
  return (
    <Text variant={variant} tone={tone} numberOfLines={numberOfLines}>
      {tokens.map((tok, i) => {
        if (tok.type === 'bold') {
          return (
            <Text key={i} variant={variant} style={{ fontFamily: fonts.bold, color: colors.textPrimary }}>
              {tok.value}
            </Text>
          );
        }
        if (tok.type === 'mention') {
          return (
            <Text
              key={i}
              variant={variant}
              tone="accent"
              style={{ fontFamily: fonts.semibold }}
              onPress={() => router.push(`/user/${tok.handle}`)}
              accessibilityRole="link"
            >
              {tok.value}
            </Text>
          );
        }
        if (tok.type === 'hashtag') {
          return (
            <Text
              key={i}
              variant={variant}
              tone="secondary"
              style={{ fontFamily: fonts.semibold }}
              onPress={() => router.push({ pathname: '/search', params: { q: tok.value } })}
              accessibilityRole="link"
            >
              {tok.tag}
            </Text>
          );
        }
        if (tok.type === 'url') {
          return (
            <Text
              key={i}
              variant={variant}
              tone="info"
              onPress={() => Linking.openURL(tok.value).catch(() => {})}
              accessibilityRole="link"
            >
              {tok.display}
            </Text>
          );
        }
        return tok.value;
      })}
    </Text>
  );
}
