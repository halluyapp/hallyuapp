import React from 'react';
import { Text as RNText, TextProps as RNTextProps, StyleSheet } from 'react-native';
import { colors, type, TypeVariant } from '../../constants/theme';

export type TextTone = 'primary' | 'secondary' | 'tertiary' | 'disabled' | 'accent' | 'warm' | 'danger' | 'success' | 'onAccent' | 'onMedia' | 'info';

function getToneColor(tone: TextTone): string {
  switch (tone) {
    case 'primary': return colors.textPrimary;
    case 'secondary': return colors.textSecondary;
    case 'tertiary': return colors.textTertiary;
    case 'disabled': return colors.textDisabled;
    case 'accent': return colors.accentText;
    case 'warm': return colors.warm;
    case 'danger': return colors.danger;
    case 'success': return colors.success;
    case 'onAccent': return colors.onAccent;
    case 'onMedia': return colors.onMedia;
    case 'info': return colors.info;
  }
}

export interface TextProps extends RNTextProps {
  variant?: TypeVariant;
  tone?: TextTone;
  align?: 'left' | 'center' | 'right';
  numeric?: boolean; // tabular figures
}

export function Text({ variant = 'body', tone, align, numeric, style, ...rest }: TextProps) {
  return (
    <RNText
      {...rest}
      maxFontSizeMultiplier={rest.maxFontSizeMultiplier ?? (variant.startsWith('display') || variant === 'headline' ? 1.3 : 2)}
      style={[type[variant], tone ? { color: getToneColor(tone) } : null, align ? { textAlign: align } : null, numeric ? styles.numeric : null, style]}
    />
  );
}

const styles = StyleSheet.create({ numeric: { fontVariant: ['tabular-nums'] } });
