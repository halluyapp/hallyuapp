/**
 * Awards program screen — its categories with phase, deadline and nominee count (§5.2).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar, Text } from '../../../components/ui';
import {
  AwardsEmpty, AwardsHeading, CategoryCard, Countdown, Notice, StatusPill, type Phase,
} from '../../../components/awards/kit';
import { categoryPhase } from '../../../constants/awards';
import { palette, space } from '../../../constants/theme';
import { fetchAwardProgram, AwardsError, type AwardCategory, type AwardEdition, type AwardProgram } from '../../../lib/api/awards';

export default function ProgramScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [program, setProgram] = useState<AwardProgram | null>(null);
  const [edition, setEdition] = useState<AwardEdition | null>(null);
  const [categories, setCategories] = useState<AwardCategory[]>([]);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      setError(null);
      const res = await fetchAwardProgram(String(slug));
      setProgram(res.program);
      setEdition(res.edition);
      setCategories(res.categories);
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

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title={program?.title ?? 'Program'} subtitle={edition?.title} />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Notice tone="warn">{error}</Notice> : null}

        {!loading && !error && categories.length === 0 ? (
          <AwardsEmpty
            title="No categories published yet"
            body="Administrators add and publish categories for this program from the Awards dashboard."
            actionLabel="Campaign dashboard"
            onAction={() => router.push('/awards/admin')}
          />
        ) : null}

        {program ? (
          <View style={styles.header}>
            <View style={styles.headRow}>
              <StatusPill phase={anyOpen ? 'open' : categories.some((c) => c.status === 'published') ? 'published' : 'scheduled'} />
              <Text variant="caption" tone="secondary">{categories.length} categories</Text>
            </View>
            {program.description ? <Text variant="body" tone="secondary">{program.description}</Text> : null}
            {anyOpen ? (
              <View style={{ marginTop: space.x2 }}>
                <Countdown iso={openCloses} />
              </View>
            ) : null}
          </View>
        ) : null}

        <AwardsHeading title="Categories" />
        {categories.map((c) => {
          const phase: Phase = categoryPhase(c.status, c.opens_at, c.closes_at);
          return (
            <CategoryCard
              key={c.id}
              title={c.title}
              scope={c.scope}
              phase={phase}
              closesAt={c.closes_at}
              nomineeCount={c.nominee_limit}
              onPress={() => router.push(`/awards/category/${c.id}`)}
            />
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050505' },
  content: { padding: space.x4, paddingBottom: space.x8, gap: space.x2 },
  header: {
    backgroundColor: palette.ink900, borderRadius: 14, padding: space.x4,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.3)', gap: space.x2,
    marginBottom: space.x3,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
