import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import React, { forwardRef } from 'react';
import { Platform, Pressable, StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';

interface SearchFieldProps extends TextInputProps {
  style?: StyleProp<ViewStyle>;
  onClear?: () => void;
  /** render as a non-editable button (Explore → Search) */
  asButton?: boolean;
  onPressButton?: () => void;
}

export const SearchField = forwardRef<ComponentRef<typeof TextInput>, SearchFieldProps>(function SearchField({ style, onClear, asButton, onPressButton, value, ...rest }, ref) {
  if (asButton) {
    return (
      <Pressable onPress={onPressButton} accessibilityRole="search" accessibilityLabel={rest.placeholder ?? 'Search'} style={[styles.box, style]}>
        <Ionicons name="search" size={18} color={colors.textTertiary} />
        <View style={{ flex: 1 }}>
          <TextInputLike text={rest.placeholder ?? 'Search'} />
        </View>
      </Pressable>
    );
  }
  return (
    <View style={[styles.box, style]}>
      <Ionicons name="search" size={18} color={colors.textTertiary} />
      <TextInput ref={ref} {...rest} value={value} placeholderTextColor={colors.textTertiary} selectionColor={colors.accent} cursorColor={colors.accent} keyboardAppearance="dark" returnKeyType={rest.returnKeyType ?? 'search'} autoCorrect={false} style={styles.input} accessibilityRole="search" />
      {value ? (
        <Pressable onPress={onClear ?? (() => rest.onChangeText?.(''))} hitSlop={10} accessibilityRole="button" accessibilityLabel="Clear search">
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </Pressable>
      ) : null}
    </View>
  );
});

function TextInputLike({ text }: { text: string }) {
  return <TextInput editable={false} pointerEvents="none" value={text} style={[styles.input, { color: colors.textTertiary }]} />;
}

const styles = StyleSheet.create({
  box: { minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: space.x2, height: 44, borderRadius: radius.full, backgroundColor: colors.glass, paddingHorizontal: space.x3, borderWidth: 1, borderColor: colors.glassBorder },
  // minWidth 0 lets the field shrink beside header buttons; web drops the browser focus rectangle
  // (the pill border already shows focus).
  input: { flex: 1, minWidth: 0, color: colors.textPrimary, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 0, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null) },
});
