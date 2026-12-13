import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CreateSheet, CREATE_TYPES } from '../../components/create/CreateSheet';
import { Poster } from '../../components/ui/Poster';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { colors, radius, space } from '../../constants/theme';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';

/**
 * Hallyu Cut — the studio hub the Create tab opens.
 *
 * One hero door into the cut flow (Record / Gallery), the six classic post types as
 * secondary doors (the existing CreateSheet), and device-local drafts — video drafts
 * first, because a cut in progress is the most expensive thing to lose.
 */
export default function StudioHub() {
  const router = useRouter();
  const { state, getDrama } = useApp();
  const [classic, setClassic] = useState(false);

  const drafts = [...state.drafts].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));

  const openCut = (mode: 'record' | 'gallery') => {
    haptic.light();
    router.push({ pathname: '/studio/capture', params: { mode } });
  };

  return (
    <Screen header={<TopBar mode="stack" title="Hallyu Cut" right={<Pressable onPress={() => { haptic.light(); router.push('/drafts'); }} style={styles.draftsBtn} accessibilityRole="button" accessibilityLabel="Drafts" hitSlop={8}><Ionicons name="document-text-outline" size={16} color={colors.textSecondary} /><Text variant="label" tone="secondary">Drafts</Text></Pressable>} />}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Hero — one clear door into the studio */}
        <Pressable onPress={() => openCut('record')} accessibilityRole="button" accessibilityLabel="New Cut — record or import clips" style={({ pressed }) => [styles.hero, pressed && styles.heroPressed]}>
          <LinearGradient colors={['rgba(225,29,72,0.28)', 'rgba(225,29,72,0.06)']} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
          <View style={styles.heroCircle}>
            <Ionicons name="add" size={30} color={colors.onAccent} />
          </View>
          <Text variant="titleLarge" style={styles.heroTitle}>
            New Cut
          </Text>
          <Text variant="body" tone="secondary" style={styles.heroSub}>
            Record a take or import from your gallery — then cut it on a real timeline.
          </Text>
          <View style={styles.heroActions}>
            <View style={styles.heroBtn}>
              <Ionicons name="videocam-outline" size={18} color={colors.textPrimary} />
              <Text variant="label">Record</Text>
            </View>
            <View style={styles.heroBtn}>
              <Ionicons name="images-outline" size={18} color={colors.textPrimary} />
              <Text variant="label">Gallery</Text>
            </View>
          </View>
        </Pressable>

        {/* Classic doors — every existing post type stays one tap away */}
        <Text variant="label" tone="tertiary" style={styles.section}>
          Start a post
        </Text>
        <View style={styles.chips}>
          {CREATE_TYPES.map((t) => (
            <Pressable
              key={t.type}
              onPress={() => {
                haptic.light();
                setClassic(true);
              }}
              style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colors.surface3 }]}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              accessibilityHint={t.hint}
            >
              <Ionicons name={t.icon} size={15} color={colors.textSecondary} />
              <Text variant="caption" tone="secondary">
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Drafts — cuts and posts waiting on this device */}
        {drafts.length ? (
          <>
            <View style={styles.sectionRow}>
              <Text variant="label" tone="tertiary" style={styles.section}>
                Drafts
              </Text>
              <Pressable onPress={() => router.push('/drafts')} hitSlop={8} accessibilityRole="button" accessibilityLabel="See all drafts">
                <Text variant="caption" tone="tertiary">
                  See all
                </Text>
              </Pressable>
            </View>
            {drafts.slice(0, 3).map((d) => {
              const meta = CREATE_TYPES.find((t) => t.type === d.type) ?? CREATE_TYPES[0]!;
              const drama = getDrama(d.context.dramaId);
              const preview = d.title || d.verdict || d.body || (d.images.length ? `${d.images.length} image${d.images.length > 1 ? 's' : ''}` : 'Empty draft');
              return (
                <Pressable
                  key={d.id}
                  onPress={() => {
                    haptic.light();
                    router.push({ pathname: '/create/[type]', params: { type: d.type, draftId: d.id } });
                  }}
                  style={({ pressed }) => [styles.draftRow, pressed && { backgroundColor: colors.surface2 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${meta.label} draft: ${preview}`}
                >
                  {drama ? (
                    <Poster drama={drama} width={40} rounded={4} />
                  ) : (
                    <View style={styles.draftIcon}>
                      <Ionicons name={meta.icon} size={18} color={colors.textSecondary} />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                      {meta.label}
                      {drama ? ` · ${drama.title}` : ''} · {timeAgo(d.updatedAt)}
                    </Text>
                    <Text variant="body" numberOfLines={1}>
                      {preview}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                </Pressable>
              );
            })}
          </>
        ) : null}

        <Text variant="caption" tone="tertiary" style={styles.footnote}>
          Cuts publish through the same video pipeline as Shorts — your creator access and monthly budget apply.
        </Text>
      </ScrollView>

      <CreateSheet visible={classic} onClose={() => setClassic(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: space.x4,
    paddingBottom: space.x8,
    gap: space.x3,
  },
  draftsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.full,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  hero: {
    borderRadius: radius.xl,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
    padding: space.x5,
    alignItems: 'center',
    overflow: 'hidden',
  },
  heroPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  heroCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.x3,
  },
  heroTitle: {
    fontWeight: '700',
    marginBottom: space.x1,
  },
  heroSub: {
    textAlign: 'center',
    maxWidth: 320,
    marginBottom: space.x4,
  },
  heroActions: {
    flexDirection: 'row',
    gap: space.x3,
  },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  section: {
    marginTop: space.x3,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    fontSize: 11,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  chips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: space.x2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  draftRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.lg,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  draftIcon: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footnote: {
    marginTop: space.x4,
    textAlign: 'center',
  },
});
