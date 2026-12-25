/**
 * Hall of Fame — all published winner recognitions, grouped by edition.
 * Empty until administrators publish verified results; no fabricated entries, ever.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Skeleton, TopBar, Text } from '../../components/ui';
import { AwardsEmpty, Notice, shareAwardsUrl } from '../../components/awards/kit';
import { AWARDS_POSTER, Eyebrow, GOLD, GOLD_SOFT, NomineeTile, Reveal, SectionTitle, Serif } from '../../components/awards/event';
import { palette, radius, space } from '../../constants/theme';
import { awardsPaths, awardsShareUrl, fetchHallOfFame, type AwardEdition, type AwardRecognition } from '../../lib/api/awards';

export default function HallOfFame() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editions, setEditions] = useState<AwardEdition[]>([]);
  const [winners, setWinners] = useState<AwardRecognition[]>([]);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await fetchHallOfFame();
      setEditions(res.editions);
      setWinners(res.winners);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the Hall of Fame.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const byEdition = new Map<string, AwardRecognition[]>();
  for (const w of winners) {
    const key = w.edition ? `${w.edition.id}` : 'unfiled';
    const list = byEdition.get(key) ?? [];
    list.push(w);
    byEdition.set(key, list);
  }

  const maxW = Math.min(width, 1120);
  const cols = width >= 960 ? 4 : width >= 640 ? 3 : 2;
  const tileW = Math.floor((maxW - space.x4 * 2 - space.x3 * (cols - 1)) / cols);
  const heroPadTop = insets.top + (width >= 720 ? 110 : 88);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { paddingTop: heroPadTop }]}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={[StyleSheet.absoluteFill, { opacity: 0.32 }]} />
          <LinearGradient colors={['rgba(0,0,0,0.65)', 'rgba(0,0,0,0.38)', palette.ink1000]} style={StyleSheet.absoluteFill} />
          <Reveal style={{ alignItems: 'center', maxWidth: 680, alignSelf: 'center' }}>
            <View style={styles.seal}>
              <Ionicons name="trophy" size={28} color="#1A1205" />
            </View>
            <Eyebrow style={{ marginTop: space.x3 }}>Official Archive</Eyebrow>
            <Serif size={width >= 720 ? 42 : 34} style={{ textAlign: 'center', marginTop: 6 }}>Hall of Fame</Serif>
            <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.72)', textAlign: 'center', marginTop: 6 }}>
              Verified champions etched into Hallyu history after each live ceremony.
            </Text>
            <View style={{ flexDirection: 'row', gap: space.x2, marginTop: space.x4, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Pressable
                onPress={() => void shareAwardsUrl(awardsShareUrl('/awards/hall-of-fame'), '🏆 Explore the official Hallyu Awards Hall of Fame — Class of 2026!')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: 1, borderColor: 'rgba(217,178,95,0.55)', backgroundColor: 'rgba(217,178,95,0.12)' }}
              >
                <Ionicons name="share-social-outline" size={15} color={GOLD_SOFT} />
                <Text variant="label" style={{ color: GOLD_SOFT }}>Share Hall of Fame</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/awards/ceremony')}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.28)' }}
              >
                <Ionicons name="sparkles-outline" size={15} color={palette.white} />
                <Text variant="label" style={{ color: palette.white }}>Ceremony Wrap</Text>
              </Pressable>
            </View>
          </Reveal>
        </View>

        <View style={styles.wrap}>
          {error ? <Notice tone="warn">{error}</Notice> : null}

          {loading ? (
            <View style={{ paddingHorizontal: space.x4, gap: space.x3 }}>
              <Skeleton height={160} radius={radius.xl} />
            </View>
          ) : winners.length === 0 ? (
            <View style={{ paddingHorizontal: space.x4 }}>
              <AwardsEmpty
                title="No winners published yet"
                body="Winners appear here only after an administrator verifies totals and publishes each result. Nothing is pre-filled."
                actionLabel="Back to awards"
                onAction={() => router.push(awardsPaths.home())}
              />
            </View>
          ) : null}

          {editions.map((ed) => {
            const list = byEdition.get(ed.id) ?? [];
            if (list.length === 0) return null;
            return (
              <View key={ed.id}>
                <SectionTitle
                  eyebrow={`Season ${ed.year}`}
                  title={ed.title}
                  right={<Text variant="caption" style={{ color: GOLD_SOFT }}>{list.length} honoree{list.length === 1 ? '' : 's'}</Text>}
                />
                <View style={styles.grid}>
                  {list.map((w, idx) => {
                    const nominee = {
                      id: w.winner_nominee_id,
                      category_id: w.category_id,
                      kind: 'title' as const,
                      display_name: w.nominee?.display_name ?? 'Verified Winner',
                      subtitle: w.category?.title ?? w.nominee?.subtitle ?? null,
                      editorial: null,
                      image_path: w.nominee?.image_path ?? null,
                      tmdb_id: w.nominee?.tmdb_id ?? null,
                      tmdb_media_type: w.nominee?.tmdb_media_type ?? null,
                      sort: idx,
                      external_ref: null,
                      archived: false,
                    };
                    return (
                      <NomineeTile
                        key={w.id}
                        index={idx}
                        width={tileW}
                        leading
                        nominee={nominee}
                        onPress={() => router.push(awardsPaths.category(w.category_id))}
                      />
                    );
                  })}
                </View>
              </View>
            );
          })}

          {winners.length > 0 ? (
            <View style={styles.noteCard}>
              <Eyebrow>Official verification</Eyebrow>
              <Text variant="caption" tone="secondary" style={{ marginTop: 6 }}>
                Results derive from verified server ballot totals at publication time. Every published seal is permanently logged.
              </Text>
            </View>
          ) : null}
        </View>
      </ScrollView>

      <View style={[styles.topBar, { paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title="" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  hero: { paddingHorizontal: space.x4, paddingBottom: space.x5, overflow: 'hidden', backgroundColor: '#000' },
  seal: {
    width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    backgroundColor: GOLD, borderWidth: 1.5, borderColor: '#FFF5D6',
  },
  wrap: { width: '100%', maxWidth: 1120, alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x3, paddingHorizontal: space.x4 },
  noteCard: { margin: space.x4, marginTop: space.x6, padding: space.x4, borderRadius: radius.xl, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(217,178,95,0.28)' },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0 },
});
