import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, fonts, radius, space } from '../../constants/theme';
import {
  buildNariBeatCutTemplate,
  buildNariHookSuggestions,
  type NariBeatCutTemplate,
  STUDIO_MOODS,
  type StudioMood,
} from '../../lib/nariEditAssist';
import { haptic } from '../../lib/hooks';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';

interface NariEditAssistSheetProps {
  visible: boolean;
  dramaTitle?: string;
  episode?: number;
  onClose: () => void;
  onInsertCopy?: (headline: string, body: string) => void;
  onRecommendSong?: (query: string) => void;
  onApplyBeatCut?: (template: NariBeatCutTemplate) => void;
}

/**
 * Nari Creative Studio Assist:
 * Instant spoiler-safe hook drafts, OST/music mood matching, and 1-tap Hallyu Cut templates.
 */
export function NariEditAssistSheet({
  visible,
  dramaTitle,
  episode,
  onClose,
  onInsertCopy,
  onRecommendSong,
  onApplyBeatCut,
}: NariEditAssistSheetProps) {
  const [mood, setMood] = useState<StudioMood>('cliffhanger');
  const hooks = useMemo(
    () => buildNariHookSuggestions({ dramaTitle, episode, mood }),
    [dramaTitle, episode, mood],
  );
  const template = useMemo(
    () => buildNariBeatCutTemplate({ dramaTitle, mood }),
    [dramaTitle, mood],
  );
  const moodEntry = STUDIO_MOODS.find((m) => m.key === mood) ?? STUDIO_MOODS[0];

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Nari Creative Assist"
      subtitle={dramaTitle ? `Tailored for ${dramaTitle}${episode ? ` · Ep ${episode}` : ''}` : 'Spoiler-safe hooks, soundtrack vibes & Beat-Cut templates'}
    >
      <View style={styles.wrap}>
        {/* Mood selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moodRow}>
          {STUDIO_MOODS.map((m) => {
            const active = m.key === mood;
            return (
              <Pressable
                key={m.key}
                onPress={() => {
                  haptic.select();
                  setMood(m.key);
                }}
                style={[styles.moodBtn, active && styles.moodBtnActive]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text variant="caption" style={{ color: active ? colors.onAccent : colors.textSecondary, fontFamily: active ? fonts.bold : fonts.medium }}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {onApplyBeatCut ? (
          <Pressable
            onPress={() => {
              haptic.success();
              onApplyBeatCut(template);
            }}
            style={styles.beatCard}
            accessibilityRole="button"
            accessibilityLabel={`Apply ${template.label} template`}
          >
            <View style={styles.iconCircle}>
              <Ionicons name="flash" size={18} color={colors.accent} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="label" style={{ fontFamily: fonts.bold }}>
                Apply “{template.label}”
              </Text>
              <Text variant="caption" tone="secondary">
                {template.cards.length} timed beats · {template.subtitles.length} yellow subtitle cues · {template.lut.replace('_', ' ')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={colors.accent} />
          </Pressable>
        ) : null}

        {onRecommendSong ? (
          <Pressable
            onPress={() => {
              haptic.select();
              onRecommendSong(moodEntry.songQuery);
              onClose();
            }}
            style={styles.songCard}
            accessibilityRole="button"
            accessibilityLabel={`Find ${moodEntry.label} songs in Music Library`}
          >
            <Ionicons name="musical-notes" size={17} color={colors.warm} />
            <Text variant="caption" style={{ flex: 1 }}>
              Search Music Library for <Text variant="caption" style={{ fontFamily: fonts.bold }}>“{moodEntry.songQuery}”</Text>
            </Text>
            <Text variant="caption" tone="accent" style={{ fontFamily: fonts.bold }}>Browse</Text>
          </Pressable>
        ) : null}

        {onInsertCopy ? (
          <View style={{ gap: space.x2 }}>
            <Text variant="overline" tone="tertiary">SPOILER-SAFE DRAFTS</Text>
            {hooks.map((item) => (
              <Pressable
                key={item.label}
                onPress={() => {
                  haptic.success();
                  onInsertCopy(item.headline, item.body);
                  onClose();
                }}
                style={styles.hookCard}
                accessibilityRole="button"
                accessibilityLabel={`Use ${item.label} draft`}
              >
                <View style={styles.hookTop}>
                  <Text variant="caption" tone="accent" style={{ fontFamily: fonts.bold }}>{item.label}</Text>
                  <Text variant="caption" tone="tertiary">Tap to insert</Text>
                </View>
                <Text variant="label" style={{ fontFamily: fonts.bold }}>{item.headline}</Text>
                <Text variant="caption" tone="secondary" numberOfLines={3}>{item.body}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.x3 },
  moodRow: { gap: 8, paddingVertical: 2 },
  moodBtn: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.sm, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  moodBtnActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  beatCard: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3, borderRadius: radius.md, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.accent },
  iconCircle: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  songCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: space.x3, borderRadius: radius.md, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle },
  hookCard: { padding: space.x3, borderRadius: radius.md, backgroundColor: colors.surface1, borderWidth: 1, borderColor: colors.borderSubtle, gap: 4 },
  hookTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
