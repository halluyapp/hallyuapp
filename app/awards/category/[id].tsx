/**
 * Award category — the ballot (§9): member auth gate, one vote per category, server-enforced
 * rules, configured standings, deadline states and canonical share links (§11).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar, Text, Button } from '../../../components/ui';
import {
  AwardsEmpty, AwardsHeading, Countdown, GoldRule, NomineeCard, Notice, StatusPill, shareAwardsUrl, type Phase,
} from '../../../components/awards/kit';
import { categoryPhase, formatWAT } from '../../../constants/awards';
import { palette, space } from '../../../constants/theme';
import {
  AwardsError, awardImageUrl, awardsShareUrl, castVote, fetchAwardCategory, fetchStandings, recordShare,
  type AwardCategory, type AwardNominee, type AwardProgram, type AwardStanding,
} from '../../../lib/api/awards';
import { supabase } from '../../../lib/api/client';
import { useAuth } from '../../../lib/auth';

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const auth = useAuth();
  const categoryId = String(id ?? '');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [category, setCategory] = useState<AwardCategory | null>(null);
  const [program, setProgram] = useState<AwardProgram | null>(null);
  const [nominees, setNominees] = useState<AwardNominee[]>([]);
  const [myVote, setMyVote] = useState<string | null>(null);
  const [standings, setStandings] = useState<AwardStanding[] | null>(null);
  const [winnerName, setWinnerName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  const isAuthenticated = Boolean(auth.user) && auth.status === 'signedIn';

  const load = useCallback(async () => {
    if (!categoryId) return;
    try {
      setError(null);
      const res = await fetchAwardCategory(categoryId);
      setCategory(res.category);
      setProgram(res.program);
      setNominees(res.nominees);

      const [{ data: voteRow }, { data: winner }] = await Promise.all([
        supabase!.from('award_votes').select('nominee_id').eq('category_id', categoryId).maybeSingle(),
        supabase!.from('award_recognitions')
          .select('nominee:award_nominees(display_name)')
          .eq('category_id', categoryId)
          .eq('kind', 'winner')
          .maybeSingle(),
      ]);
      setMyVote((voteRow as { nominee_id?: string } | null)?.nominee_id ?? null);
      setWinnerName(((winner as { nominee?: { display_name?: string } } | null)?.nominee?.display_name) ?? null);

      if (res.category.votes_visible && res.category.status !== 'draft' && res.category.status !== 'scheduled') {
        try {
          setStandings(await fetchStandings(categoryId));
        } catch {
          setStandings(null); // results not visible yet — surfaced as configured
        }
      } else {
        setStandings(null);
      }
    } catch (e) {
      setError(e instanceof AwardsError && e.code === 'not_found'
        ? 'This category is not available.'
        : e instanceof Error ? e.message : 'Could not load this category.');
    } finally {
      setLoading(false);
    }
  }, [categoryId]);

  useEffect(() => { void load(); }, [load]);

  const phase: Phase = category ? categoryPhase(category.status, category.opens_at, category.closes_at) : 'draft';
  const showStandings = Boolean(standings && standings.length > 0 && category?.votes_visible);

  const onVote = async (nominee: AwardNominee) => {
    if (!category || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await castVote({
        categoryId: category.id,
        nomineeId: nominee.id,
        returnTo: `/awards/category/${category.id}`,
        nomineeName: nominee.display_name,
        isAuthenticated,
      });
      if (!res.ok && res.needsAuth) {
        router.push('/(auth)/sign-in');
        return;
      }
      setMyVote(nominee.id);
      setFlash(res.ok && res.changed
        ? `Vote recorded for ${nominee.display_name}.`
        : `You already voted for ${nominee.display_name}.`);
      if (category.votes_visible) {
        try { setStandings(await fetchStandings(category.id)); } catch { /* keep prior */ }
      }
    } catch (e) {
      const code = e instanceof AwardsError ? e.code : 'vote_failed';
      const msg =
        code === 'vote_already_cast' ? 'You already voted in this category — editing is off for this ballot.'
        : code === 'voting_closed' ? 'Voting has closed for this category.'
        : code === 'voting_not_open' ? 'Voting is not open for this category yet.'
        : code === 'authentication_required' ? 'Sign in to cast your vote.'
        : e instanceof Error ? e.message : 'The vote could not be recorded.';
      setFlash(`⚠ ${msg}`);
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (!category) return;
    await shareAwardsUrl(
      awardsShareUrl(`/awards/category/${category.id}`),
      `Vote in “${category.title}” — Hallyu Awards`
    );
    await recordShare('category', category.id);
  };

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title={category?.title ?? 'Category'} subtitle={program?.title} />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Notice tone="warn">{error}</Notice> : null}
        {!loading && !category && !error ? (
          <AwardsEmpty title="Category unavailable" body="It may not be published yet. Check back when the campaign opens." />
        ) : null}

        {category ? (
          <View style={styles.header}>
            <View style={styles.headRow}>
              <StatusPill phase={phase} />
              <Text variant="caption" tone="secondary">{category.scope ?? program?.title}</Text>
            </View>
            {category.description ? <Text variant="body" tone="secondary">{category.description}</Text> : null}
            {phase === 'open' || phase === 'closing_soon' || phase === 'scheduled' ? (
              <View style={{ marginTop: space.x2 }}>
                <Countdown iso={phase === 'scheduled' ? category.opens_at : category.closes_at}
                  prefix={phase === 'scheduled' ? 'Voting opens' : 'Voting closes'} />
              </View>
            ) : null}
            <GoldRule style={{ marginTop: space.x3 }} />
          </View>
        ) : null}

        {phase === 'scheduled' ? (
          <Notice>Mark your calendar — voting opens {formatWAT(category?.opens_at)} (WAT).</Notice>
        ) : null}
        {phase === 'closed' || phase === 'verifying' ? (
          <Notice tone="warn">Voting has closed. Official totals are verified by an administrator before publication.</Notice>
        ) : null}
        {phase === 'published' && winnerName ? (
          <View style={styles.winnerCard}>
            <Ionicons name="trophy" size={22} color={palette.amber500} />
            <View style={{ flex: 1 }}>
              <Text variant="caption" style={{ color: palette.amber500, fontWeight: '700' }}>OFFICIAL WINNER</Text>
              <Text variant="headline">{winnerName}</Text>
              <Text variant="caption" tone="secondary">Published by an administrator after verification</Text>
            </View>
          </View>
        ) : null}

        {flash ? <Notice tone={flash.startsWith('⚠') ? 'warn' : 'info'}>{flash}</Notice> : null}

        {phase === 'draft' || phase === 'archived' ? (
          <AwardsEmpty title="Not part of the live ballot" body="This category is not currently accepting votes." />
        ) : (
          <>
            <AwardsHeading
              title="Nominees"
              subtitle={phase === 'open'
                ? `One vote per member · ${category?.allow_vote_edit ? 'you may change your vote while open' : 'your choice is final for this ballot'}`
                : 'Editorial summaries are provided for context.'}
            />
            {nominees.map((n, i) => (
              <NomineeCard
                key={n.id}
                index={i}
                name={n.display_name}
                subtitle={n.subtitle}
                editorial={n.editorial}
                image={awardImageUrl(n)}
                selected={myVote === n.id}
                voteCount={showStandings ? (standings!.find((s) => s.nominee_id === n.id)?.votes ?? 0) : null}
                pct={showStandings ? (standings!.find((s) => s.nominee_id === n.id)?.pct ?? null) : null}
                disabled={phase !== 'open' || busy}
                onPress={() => { void onVote(n); }}
                accessibilityHint={phase === 'open'
                  ? (isAuthenticated ? 'Casts your vote for this nominee' : 'Asks you to sign in, then returns you to this ballot')
                  : 'Voting is not open'}
              />
            ))}
            {phase === 'open' && !isAuthenticated ? (
              <Button label="Sign in to vote" onPress={() => router.push('/(auth)/sign-in')} block />
            ) : null}
          </>
        )}

        {showStandings ? (
          <View style={{ marginTop: space.x4 }}>
            <AwardsHeading
              title="Standings"
              subtitle="Live totals from trusted backend vote rows — configured for this category."
            />
            {standings!.map((s, i) => (
              <NomineeCard
                key={s.nominee_id}
                index={i}
                name={s.display_name}
                voteCount={s.votes}
                pct={s.pct}
                disabled
                selected={myVote === s.nominee_id}
              />
            ))}
          </View>
        ) : null}

        {category && category.status !== 'draft' ? (
          <View style={{ marginTop: space.x4, gap: space.x2 }}>
            <Button label="Share this ballot" onPress={() => { void onShare(); }} block />
            <Text variant="caption" tone="secondary" align="center">
              Links open this exact category page on every platform.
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
  header: {
    backgroundColor: palette.ink900, borderRadius: 14, padding: space.x4,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.3)', gap: space.x2,
    marginBottom: space.x3,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 },
  winnerCard: {
    flexDirection: 'row', gap: space.x3, alignItems: 'center', padding: space.x4,
    borderRadius: 14, backgroundColor: palette.ink850,
    borderWidth: 1, borderColor: 'rgba(214,178,94,0.55)', marginBottom: space.x3,
  },
});
