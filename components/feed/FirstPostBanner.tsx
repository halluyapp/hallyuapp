import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { withAlpha } from '../../lib/motion';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';

export interface FirstPostBannerProps {
  onCreatePost: () => void;
  onCreateShort: () => void;
  onDismiss: () => void;
}

/**
 * Dismissible dark-cinema prompt shown at the top of Home for signed-in members with zero posts.
 * Disappears automatically once they publish a post or tap dismiss.
 */
export function FirstPostBanner({ onCreatePost, onCreateShort, onDismiss }: FirstPostBannerProps) {
  return (
    <LinearGradient
      colors={[withAlpha(colors.accent, 0.16), colors.surface1]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={styles.card}
    >
      <View style={styles.headerRow}>
        <View style={styles.iconBadge}>
          <Ionicons name="create-outline" size={18} color={colors.accent} />
        </View>
        <View style={styles.copy}>
          <Text variant="titleSmall">Would you like to make your first post?</Text>
          <Text variant="bodySmall" tone="secondary" style={styles.subtitle}>
            Share a drama reaction, photo, poll, or Short — no creator approval needed.
          </Text>
        </View>
        <Pressable
          onPress={onDismiss}
          hitSlop={10}
          style={styles.dismissBtn}
          accessibilityRole="button"
          accessibilityLabel="Dismiss first post prompt"
        >
          <Ionicons name="close" size={18} color={colors.textTertiary} />
        </Pressable>
      </View>

      <View style={styles.actions}>
        <Button
          label="Make your first post"
          size="sm"
          icon="add-circle-outline"
          onPress={onCreatePost}
        />
        <Button
          label="Post a Short"
          size="sm"
          variant="secondary"
          icon="videocam-outline"
          onPress={onCreateShort}
        />
      </View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: space.margin,
    marginBottom: space.x3,
    padding: space.x4,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: withAlpha(colors.accent, 0.32),
    gap: space.x3,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.x3,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: withAlpha(colors.accent, 0.16),
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  copy: {
    flex: 1,
  },
  subtitle: {
    marginTop: 2,
  },
  dismissBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    flexWrap: 'wrap',
  },
});
