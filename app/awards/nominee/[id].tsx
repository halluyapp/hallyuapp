/**
 * Nominee detail — context, editorial summary, phase-aware vote and share (§5.3/§9/§11).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { TopBar, Text, Button } from '../../../components/ui';
import {
  AwardsEmpty, AwardsHeading, NomineeCard, Notice, StatusPill, shareAwardsUrl, type Phase,
} from '../../../components/awards/kit';
import { categoryPhase, formatAwardSubtitle, isPendingEligibility, needsCreditConfirmation } from '../../../constants/awards';
import { palette, space } from '../../../constants/theme';
import {
  AwardsError, awardImageUrl, awardsShareUrl, castVote, fetchAwardNominee, recordShare,
  type AwardCategory, type AwardEdition, type AwardNominee, type AwardProgram,
} from '../../../lib/api/awards';
import { useAuth } from '../../../lib/auth';

export default function NomineeScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const auth = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nominee, setNominee] = useState<AwardNominee | null>(null);
  const [category, setCategory] = useState<AwardCategory | null>(null);
  const [program, setProgram] = useState<AwardProgram | null>(null);
  const [edition, setEdition] = useState<AwardEdition | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isAuthenticated = Boolean(auth.user) && auth.status === 'signedIn';

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetchAwardNominee(String(id));
      setNominee(res.nominee);
      setCategory(res.category);
      setProgram(res.program);
      setEdition(res.edition);
    } catch (e) {
      setError(e instanceof AwardsError && e.code === 'not_found'
        ? 'This nominee is not available.'
        : e instanceof Error ? e.message : 'Could not load this nominee.');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void load(); }, [load]);

  const phase: Phase = category ? categoryPhase(category.status, category.opens_at, category.closes_at) : 'draft';

  const onVote = async () => {
    if (!nominee || !category || busy) return;
    setBusy(true);
    setFlash(null);
    try {
      const res = await castVote({
        categoryId: category.id,
        nomineeId: nominee.id,
        returnTo: `/awards/nominee/${nominee.id}`,
        nomineeName: nominee.display_name,
        isAuthenticated,
      });
      if (!res.ok && res.needsAuth) {
        router.push('/(auth)/sign-in');
        return;
      }
      setFlash(`Vote recorded for ${nominee.display_name}.`);
    } catch (e) {
      const code = e instanceof AwardsError ? e.code : 'vote_failed';
      setFlash(code === 'already_today' || code === 'vote_already_cast'
        ? '⚠ You already voted in this category today. Come back tomorrow.'
        : code === 'voting_closed' ? '⚠ Voting has closed for this category.'
        : `⚠ ${e instanceof Error ? e.message : 'The vote could not be recorded.'}`);
    } finally {
      setBusy(false);
    }
  };

  const onShare = async () => {
    if (!nominee) return;
    await shareAwardsUrl(
      awardsShareUrl(`/awards/nominee/${nominee.id}`),
      `${nominee.display_name} — Hallyu Awards nominee`
    );
    await recordShare('nominee', nominee.id);
  };

  const image = awardImageUrl(nominee);
  const cleanSub = formatAwardSubtitle(nominee?.subtitle);
  const pending = isPendingEligibility(nominee?.display_name, nominee?.subtitle);
  const confirmCredit = needsCreditConfirmation(nominee?.subtitle);

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title="Nominee" subtitle={category?.title} />
      <ScrollView contentContainerStyle={styles.content}>
        {error ? <Notice tone="warn">{error}</Notice> : null}
        {!loading && !nominee && !error ? (
          <AwardsEmpty title="Nominee unavailable" body="This entry may not be published yet." />
        ) : null}

        {nominee ? (
          <>
            <View style={styles.card}>
              <NomineeCard
                name={nominee.display_name}
                subtitle={cleanSub}
                image={image}
                disabled
              />
              <View style={styles.meta}>
                <StatusPill phase={phase} />
                <Text variant="caption" tone="secondary">{program?.title} · {edition?.title}</Text>
              </View>
              {pending ? (
                <Notice tone="warn">Still airing across the 25 December deadline · final eligibility pending verification.</Notice>
              ) : null}
              {confirmCredit ? (
                <Notice tone="info">Official studio credit (artist / performer) is pending final confirmation.</Notice>
              ) : null}
              {nominee.editorial ? (
                <>
                  <AwardsHeading title="Editorial summary" />
                  <Text variant="body" tone="secondary">{nominee.editorial}</Text>
                </>
              ) : null}
            </View>

            {flash ? <Notice tone={flash.startsWith('⚠') ? 'warn' : 'info'}>{flash}</Notice> : null}

            {(phase === 'open' || phase === 'closing_soon') ? (
              <Button
                label={isAuthenticated ? `Vote for ${nominee.display_name}` : 'Sign in to vote'}
                onPress={() => { void onVote(); }}
                loading={busy}
                block
              />
            ) : (
              <Notice>
                {phase === 'scheduled' ? 'Voting has not opened for this category yet.'
                  : phase === 'published' ? 'This category has been officially published.'
                  : phase === 'closed' || phase === 'verifying' ? 'Voting has closed for this category.'
                  : 'This category is not part of the live ballot.'}
              </Notice>
            )}

            <View style={{ gap: space.x2, marginTop: space.x3 }}>
              <Button label="Open the full ballot" onPress={() => router.push(`/awards/category/${nominee.category_id}`)} block />
              <Button label="Share this nominee" onPress={() => { void onShare(); }} block />
            </View>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#050505' },
  content: { padding: space.x4, paddingBottom: space.x8 },
  card: {
    backgroundColor: palette.ink900, borderRadius: 14, padding: space.x3, gap: space.x3,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.3)', marginBottom: space.x3,
  },
  meta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2, flexWrap: 'wrap' },
});
