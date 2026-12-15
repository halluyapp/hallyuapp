/**
 * Hallyu Awards home — campaign status, programs, countdown, recent winners, Hall of Fame (§5).
 * Empty by design until an administrator activates a campaign (§2/§3).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Image, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text, TopBar } from '../../components/ui';
import {
  AwardsEmpty, AwardsHeading, Countdown, GoldRule, NomineeCard, Notice, ProgramCard,
  StatusPill, type Phase,
} from '../../components/awards/kit';
import { formatWAT } from '../../constants/awards';
import { palette, radius, space } from '../../constants/theme';
import { awardImageUrl, fetchAwardsHome, type AwardRecognition, type AwardCategory } from '../../lib/api/awards';
import { buildWebUrl } from '../../lib/links';

const POSTER = buildWebUrl('/hallyu-awards-2026-official-poster.png');

export default function AwardsHome() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAwardsHome>> | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const next = await fetchAwardsHome();
      setData(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the awards right now.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const edition = data?.edition ?? null;
  const programs = data?.programs ?? [];
  const categoriesByProgram = data?.categoriesByProgram ?? {};
  const winners = data?.recentWinners ?? [];

  const editionPhase: Phase = edition
    ? (['open', 'closing_soon', 'closed', 'verifying', 'published', 'archived', 'scheduled'].includes(edition.status)
        ? edition.status
        : 'draft')
    : 'draft';

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title="Hallyu Awards" subtitle={edition ? `${edition.title}` : undefined} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={palette.gray500} />}
      >
        <View style={styles.hero}>
          {Platform.OS === 'web' ? (
            <Image source={{ uri: POSTER }} style={styles.poster} resizeMode="cover" accessibilityLabel="Official Hallyu Awards 2026 poster" />
          ) : (
            <View style={[styles.poster, styles.posterFallback]}>
              <Ionicons name="trophy" size={44} color={palette.amber500} />
              <Text variant="title" style={{ color: palette.amber500, marginTop: space.x2 }}>HALLYU AWARDS</Text>
            </View>
          )}
          <View style={styles.heroOverlay}>
            <StatusPill phase={editionPhase} />
            <Text variant="headline" style={styles.heroTitle}>HALLYU AWARDS</Text>
            <GoldRule />
            {edition ? (
              <View style={{ marginTop: space.x2, gap: 2 }}>
                <Text variant="caption" tone="secondary">{edition.title} · {edition.timezone === 'Africa/Lagos' ? 'WAT' : edition.timezone}</Text>
                <Countdown iso={editionPhase === 'open' || editionPhase === 'closing_soon' || editionPhase === 'scheduled' ? edition.closes_at : null} prefix={editionPhase === 'scheduled' ? 'Opens' : 'Voting closes'} />
              </View>
            ) : null}
          </View>
        </View>

        {error ? <Notice tone="warn">{error}</Notice> : null}

        {!loading && !edition ? (
          <AwardsEmpty
            title="The campaign hasn't opened yet"
            body="An administrator activates each edition and its programs from the Awards dashboard. Categories, nominees and deadlines are all configured there — nothing is pre-filled."
            actionLabel="Open campaign dashboard"
            onAction={() => router.push('/awards/admin')}
          />
        ) : null}

        {programs.length > 0 ? (
          <View style={styles.section}>
            <AwardsHeading title="Programs" subtitle="Three families, one architecture: monthly, annual and fans' choice." />
            {programs.map((p) => {
              const cats: AwardCategory[] = categoriesByProgram[p.id] ?? [];
              const phase: Phase = cats.some((c) => c.status === 'open')
                ? 'open'
                : cats.some((c) => c.status === 'closed')
                  ? 'closed'
                  : cats.some((c) => c.status === 'published')
                    ? 'published'
                    : 'scheduled';
              return (
                <ProgramCard
                  key={p.id}
                  title={p.title}
                  description={p.description}
                  categoryCount={cats.length}
                  status={phase}
                  onPress={() => router.push(`/awards/program/${p.slug}`)}
                />
              );
            })}
          </View>
        ) : null}

        {winners.length > 0 ? (
          <View style={styles.section}>
            <AwardsHeading title="Latest winners" subtitle="Officially published results only." />
            {winners.map((w: AwardRecognition) => (
              <NomineeCard
                key={w.id}
                name={w.nominee?.display_name ?? 'Winner'}
                subtitle={w.category?.title}
                editorial={w.edition ? `${w.edition.title} · ${w.edition.year}` : undefined}
                image={awardImageUrl(w.nominee)}
                disabled
                onPress={() => router.push(`/awards/category/${w.category_id}`)}
              />
            ))}
          </View>
        ) : null}

        <View style={styles.section}>
          <AwardsHeading title="Hall of Fame" />
          <ProgramCard
            title="All published results"
            description="Every officially published winner, preserved by edition and category."
            categoryCount={winners.length}
            status="published"
            onPress={() => router.push('/awards/hall-of-fame')}
          />
          <Notice>
            Voting is free, one vote per member per category. Results come from verified backend totals — never client counters.
          </Notice>
          {edition ? (
            <Text variant="caption" tone="secondary" style={{ marginTop: space.x2 }}>
              Campaign timezone {edition.timezone}; deadlines display in WAT (spec: {formatWAT(edition.closes_at)}).
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050505' },
  content: { padding: space.x4, paddingBottom: space.x8, gap: space.x4 },
  hero: {
    borderRadius: radius.lg, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(214,178,94,0.35)', backgroundColor: palette.ink900,
  },
  poster: { width: '100%', aspectRatio: 3 / 4, maxHeight: 420 },
  posterFallback: { alignItems: 'center', justifyContent: 'center' },
  heroOverlay: { padding: space.x4, gap: space.x2, backgroundColor: 'rgba(5,5,5,0.82)' },
  heroTitle: { color: palette.white, letterSpacing: 1.2, fontWeight: '800' },
  section: { gap: space.x2 },
});
