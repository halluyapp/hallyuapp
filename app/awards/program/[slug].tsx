/**
 * Awards program screen — unified obsidian & gold ceremonial hub with responsive poster cards.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TopBar, Text } from '../../../components/ui';
import { AwardsEmpty, Notice } from '../../../components/awards/kit';
import { AWARDS_POSTER, BigCountdown, CategoryPosterCard, Eyebrow, Reveal, SectionTitle, Serif } from '../../../components/awards/event';
import { categoryPhase } from '../../../constants/awards';
import { palette, space } from '../../../constants/theme';
import {
  AwardsError, awardsPaths, fetchAwardProgram, fetchAwardsEvent,
  type AwardCategory, type AwardEdition, type AwardNominee, type AwardProgram,
} from '../../../lib/api/awards';

export default function ProgramScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [program, setProgram] = useState<AwardProgram | null>(null);
  const [edition, setEdition] = useState<AwardEdition | null>(null);
  const [categories, setCategories] = useState<(AwardCategory & { nominees: AwardNominee[] })[]>([]);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      setError(null);
      const [res, ev] = await Promise.all([
        fetchAwardProgram(String(slug)),
        fetchAwardsEvent().catch(() => null),
      ]);
      setProgram(res.program);
      setEdition(res.edition);
      const nomineesByCat = new Map<string, AwardNominee[]>();
      for (const c of ev?.categories ?? []) {
        nomineesByCat.set(c.id, c.nominees);
      }
      setCategories(
        res.categories.map((c) => ({
          ...c,
          nominees: nomineesByCat.get(c.id) ?? [],
        })),
      );
    } catch (e) {
      setError(e instanceof AwardsError && e.code === 'not_found'
        ? 'This program is not available.'
        : e instanceof Error ? e.message : 'Could not load this program.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => { void load(); }, [load]);

  const openCloses = categories.find((c) => c.status === 'open' || c.status === 'closed')?.closes_at
    ?? edition?.closes_at ?? null;
  const anyOpen = categories.some((c) => categoryPhase(c.status, c.opens_at, c.closes_at) === 'open');
  const gridCols = width >= 1080 ? 3 : 2;
  const gridGap = width >= 720 ? space.x4 : space.x3;
  const containerW = Math.min(width, 1180);
  const gridCardW = Math.floor((containerW - space.x4 * 2 - gridGap * (gridCols - 1)) / gridCols);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { paddingTop: insets.top + (width >= 720 ? 112 : 88) }]}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={[StyleSheet.absoluteFill, { opacity: 0.3 }]} />
          <LinearGradient colors={['rgba(0,0,0,0.6)', 'rgba(0,0,0,0.35)', palette.ink1000]} style={StyleSheet.absoluteFill} />
          <Reveal style={{ width: '100%', maxWidth: 720, alignSelf: 'center', alignItems: 'center' }}>
            <Eyebrow>{edition?.title ?? 'Hallyu Awards 2026'}</Eyebrow>
            <Serif size={width >= 720 ? 40 : 32} style={{ textAlign: 'center', marginTop: 6 }}>{program?.title ?? 'Awards Program'}</Serif>
            {program?.description ? (
              <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 6 }}>
                {program.description}
              </Text>
            ) : null}
            {anyOpen && openCloses ? (
              <View style={{ marginTop: space.x4 }}>
                <BigCountdown iso={openCloses} label="Voting closes in" />
              </View>
            ) : null}
          </Reveal>
        </View>

        <View style={styles.container}>
          {error ? <View style={{ padding: space.x4 }}><Notice tone="warn">{error}</Notice></View> : null}

          {!loading && !error && categories.length === 0 ? (
            <View style={{ padding: space.x4 }}>
              <AwardsEmpty
                title="No categories published yet"
                body="Administrators add and publish categories for this program from the Awards dashboard."
                actionLabel="Back to Awards"
                onAction={() => router.push(awardsPaths.home())}
              />
            </View>
          ) : null}

          {categories.length > 0 ? (
            <>
              <SectionTitle
                eyebrow={anyOpen ? 'Live Voting' : 'Official Slate'}
                title="Categories"
                right={<Text variant="caption" tone="secondary">{categories.length} award{categories.length === 1 ? '' : 's'}</Text>}
              />
              <View style={[styles.posterGrid, { gap: gridGap }]}>
                {categories.map((c, idx) => (
                  <CategoryPosterCard
                    key={c.id}
                    index={idx}
                    width={gridCardW}
                    category={c}
                    onPress={() => router.push(awardsPaths.category(c.id))}
                  />
                ))}
              </View>
            </>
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
  container: { width: '100%', maxWidth: 1180, alignSelf: 'center' },
  posterGrid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: space.x4 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0 },
});
