import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CreateSheet, CREATE_TYPES } from '../../components/create/CreateSheet';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { colors, radius, space } from '../../constants/theme';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import { loadStudioDraft, type StudioDraft } from '../../lib/studio/drafts';
import { updateStudioProject } from '../../lib/studio/session';

/** Emoji per classic post type, as shown in the locked hub mockup. */
const CHIP_EMOJI: Record<string, string> = {
  reaction: '😍',
  post: '📝',
  discussion: '💬',
  review: '⭐',
  recommendation: '👍',
  short: '🎬',
};

/**
 * Hallyu Cut — the studio hub the Create tab opens, rebuilt to the locked mockup:
 * clapper header + Drafts pill, the red-glow New Cut hero with Record/Gallery doors,
 * emoji "Start a post" chips, and a horizontal Drafts rail where a saved cut comes
 * back first (thumb, duration badge, red play).
 */
export default function StudioHub() {
  const router = useRouter();
  const { state, getDrama } = useApp();
  const [classic, setClassic] = useState(false);
  const [cutDraft, setCutDraft] = useState<StudioDraft | null>(null);

  useEffect(() => {
    let alive = true;
    loadStudioDraft().then((d) => {
      if (alive) setCutDraft(d);
    });
    return () => {
      alive = false;
    };
  }, []);

  const drafts = [...state.drafts].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''));

  const openCut = (mode: 'record' | 'gallery') => {
    haptic.light();
    router.push({ pathname: '/studio/capture', params: { mode } });
  };

  const resumeCut = () => {
    if (!cutDraft) return;
    haptic.light();
    updateStudioProject(() => cutDraft.project);
    router.push('/studio/edit');
  };

  const draftDuration = (d: StudioDraft) => {
    const total = d.project.clips.reduce((sum, c) => sum + (c.outMs - c.inMs) / c.speed, 0);
    const t = Math.max(0, Math.round(total / 1000));
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <Ionicons name="film-outline" size={18} color={colors.accent} />
            </View>
            <Text variant="titleLarge" style={styles.brandTitle}>
              Hallyu Cut
            </Text>
          </View>
          <Pressable
            onPress={() => {
              haptic.light();
              router.push('/drafts');
            }}
            style={styles.draftsBtn}
            accessibilityRole="button"
            accessibilityLabel="Drafts"
            hitSlop={8}
          >
            <Ionicons name="document-text-outline" size={16} color={colors.textSecondary} />
            <Text variant="label" tone="secondary">
              Drafts
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Hero — red glow behind, record circle straddling the card edge */}
        <View style={styles.heroWrap}>
          <LinearGradient
            colors={['rgba(225,29,72,0.55)', 'rgba(225,29,72,0.12)', 'transparent']}
            locations={[0, 0.55, 1]}
            style={styles.heroGlow}
            pointerEvents="none"
          />
          <Pressable
            onPress={() => openCut('record')}
            accessibilityRole="button"
            accessibilityLabel="New Cut — record or import clips"
            style={({ pressed }) => [styles.hero, pressed && styles.heroPressed]}
          >
            <Text variant="titleLarge" style={styles.heroTitle}>
              New Cut
            </Text>
            <Text variant="bodySmall" tone="secondary" style={styles.heroSub}>
              Record a take or import from your gallery
            </Text>
            <View style={styles.heroActions}>
              <Pressable
                onPress={() => openCut('record')}
                style={({ pressed }) => [styles.heroBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                accessibilityRole="button"
                accessibilityLabel="Record"
              >
                <Ionicons name="videocam" size={17} color="#fff" />
                <Text variant="label" style={styles.heroBtnText}>
                  Record
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openCut('gallery')}
                style={({ pressed }) => [styles.heroBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                accessibilityRole="button"
                accessibilityLabel="Gallery"
              >
                <Ionicons name="images" size={17} color="#fff" />
                <Text variant="label" style={styles.heroBtnText}>
                  Gallery
                </Text>
              </Pressable>
            </View>
          </Pressable>
          <View style={styles.heroCircle} pointerEvents="none">
            <Ionicons name="color-filter-outline" size={26} color="#fff" />
          </View>
        </View>

        {/* Classic doors — every existing post type stays one tap away */}
        <Text variant="titleSmall" style={styles.section}>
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
              <Text style={styles.chipEmoji}>{CHIP_EMOJI[t.type] ?? '✨'}</Text>
              <Text variant="caption" tone="secondary">
                {t.label}
              </Text>
            </Pressable>
          ))}
        </View>

        {/* Drafts — a saved cut first, then post drafts, as a horizontal rail */}
        {cutDraft || drafts.length ? (
          <>
            <Text variant="titleSmall" style={styles.section}>
              Drafts
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftRail}>
              {cutDraft ? (
                <Pressable
                  onPress={resumeCut}
                  style={({ pressed }) => [styles.cutCard, pressed && { opacity: 0.9 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Continue cut ${cutDraft.project.name ?? 'Untitled Cut'}, ${draftDuration(cutDraft)}`}
                >
                  <View style={styles.cutThumb}>
                    {cutDraft.thumb ? (
                      <Image source={{ uri: cutDraft.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
                    ) : (
                      <View style={styles.cutThumbFallback}>
                        <Ionicons name="film-outline" size={26} color={colors.textTertiary} />
                      </View>
                    )}
                    <View style={styles.durationBadge}>
                      <Text variant="caption" style={styles.durationText}>
                        {draftDuration(cutDraft)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.cutMeta}>
                    <Text variant="bodySmall" numberOfLines={1} style={styles.cutName}>
                      {cutDraft.project.name ?? 'Untitled Cut'}
                    </Text>
                    <Ionicons name="play" size={15} color={colors.accent} />
                  </View>
                  <Text variant="caption" tone="tertiary">
                    Cut · {timeAgo(new Date(cutDraft.savedAt).toISOString())}
                  </Text>
                </Pressable>
              ) : null}

              {drafts.slice(0, 4).map((d) => {
                const preview = d.title || d.verdict || d.body || (d.images.length ? `${d.images.length} image${d.images.length > 1 ? 's' : ''}` : 'Empty draft');
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => {
                      haptic.light();
                      router.push({ pathname: '/create/[type]', params: { type: d.type, draftId: d.id } });
                    }}
                    style={({ pressed }) => [styles.cutCard, pressed && { opacity: 0.9 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.type} draft: ${preview}`}
                  >
                    <View style={styles.cutThumb}>
                      {d.images[0] ? (
                        <Image source={{ uri: d.images[0] }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <View style={styles.cutThumbFallback}>
                          <Ionicons name="create-outline" size={24} color={colors.textTertiary} />
                        </View>
                      )}
                    </View>
                    <View style={styles.cutMeta}>
                      <Text variant="bodySmall" numberOfLines={1} style={styles.cutName}>
                        {preview}
                      </Text>
                      <Ionicons name="play" size={15} color={colors.accent} />
                    </View>
                    <Text variant="caption" tone="tertiary">
                      {d.type} · {timeAgo(d.updatedAt)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>

      <CreateSheet visible={classic} onClose={() => setClassic(false)} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(225,29,72,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { fontWeight: '800' },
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
  content: { paddingHorizontal: space.x4, paddingBottom: space.x8, gap: space.x2 },
  heroWrap: { marginTop: space.x4, marginBottom: space.x2 },
  heroGlow: {
    position: 'absolute',
    left: -space.x4,
    right: -space.x4,
    top: -space.x6,
    height: 190,
    borderRadius: radius.xl,
  },
  hero: {
    marginTop: space.x5,
    borderRadius: radius.xl,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
    paddingVertical: space.x6,
    paddingHorizontal: space.x5,
    alignItems: 'center',
    gap: space.x2,
  },
  heroPressed: { opacity: 0.94, transform: [{ scale: 0.995 }] },
  heroCircle: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#0A0A0C',
    shadowColor: colors.accent,
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  heroTitle: { fontWeight: '800', marginTop: space.x3 },
  heroSub: { textAlign: 'center', maxWidth: 300 },
  heroActions: { flexDirection: 'row', gap: space.x3, marginTop: space.x4 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    minWidth: 128,
    paddingHorizontal: space.x5,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  heroBtnText: { color: '#fff' },
  section: { marginTop: space.x5, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipEmoji: { fontSize: 14 },
  draftRail: { gap: space.x3, paddingVertical: space.x2, paddingRight: space.x4 },
  cutCard: {
    width: 168,
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x2,
    gap: space.x1,
  },
  cutThumb: {
    width: '100%',
    height: 104,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    justifyContent: 'flex-end',
  },
  cutThumbFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(10,10,12,0.8)',
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  durationText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  cutMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2, marginTop: 2 },
  cutName: { flex: 1, fontWeight: '600' },
});
