/**
 * Hall of Fame — all published winner recognitions, grouped by edition (§10/§13.6).
 * Empty until administrators publish verified results; no fabricated entries, ever.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar, Text } from '../../components/ui';
import { AwardsEmpty, AwardsHeading, GoldRule, NomineeCard, Notice } from '../../components/awards/kit';
import { palette, radius, space } from '../../constants/theme';
import { awardImageUrl, fetchHallOfFame, type AwardEdition, type AwardRecognition } from '../../lib/api/awards';

export default function HallOfFame() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editions, setEditions] = useState<AwardEdition[]>([]);
  const [winners, setWinners] = useState<AwardRecognition[]>([]);

  const load = useCallback(async () => {
    try {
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

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title="Hall of Fame" subtitle="Officially published winners" />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Notice tone="warn">{error}</Notice> : null}

        {!loading && winners.length === 0 ? (
          <AwardsEmpty
            title="No winners published yet"
            body="Winners appear here only after an administrator verifies totals and publishes each result. Nothing is pre-filled."
            actionLabel="Back to awards"
            onAction={() => router.push('/awards')}
          />
        ) : null}

        {winners.length > 0 ? (
          <View style={{ alignItems: 'center', gap: space.x2, marginBottom: space.x4 }}>
            <View style={styles.seal}>
              <Ionicons name="trophy" size={30} color={palette.amber500} />
            </View>
            <Text variant="headline" style={{ color: palette.amber500 }}>HALL OF FAME</Text>
            <GoldRule />
          </View>
        ) : null}

        {editions.map((ed) => {
          const list = byEdition.get(ed.id) ?? [];
          if (list.length === 0) return null;
          return (
            <View key={ed.id} style={{ marginBottom: space.x5 }}>
              <AwardsHeading title={`${ed.title} · ${ed.year}`} />
              {list.map((w) => (
                <View key={w.id} style={styles.row}>
                  <NomineeCard
                    name={w.nominee?.display_name ?? 'Winner'}
                    subtitle={w.category?.title}
                    image={awardImageUrl(w.nominee)}
                    disabled
                    onPress={() => router.push(`/awards/category/${w.category_id}`)}
                  />
                </View>
              ))}
            </View>
          );
        })}

        {winners.length > 0 ? (
          <View style={{ marginTop: space.x3 }}>
            <AwardsHeading title="Official recognition" />
            <Text variant="caption" tone="secondary" style={{ marginBottom: space.x2 }}>
              Results derive from trusted backend vote totals at publication time; live counters are never shown as final.
              Every published change is recorded in the campaign audit log.
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050505' },
  content: { padding: space.x4, paddingBottom: space.x8 },
  seal: {
    width: 64, height: 64, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center',
    backgroundColor: palette.ink850, borderWidth: 2, borderColor: palette.amber500,
  },
  row: {},
});
