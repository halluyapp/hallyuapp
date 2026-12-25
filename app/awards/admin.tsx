/**
 * Hallyu Awards campaign dashboard — role-gated (§13): overview, deadline countdowns,
 * category lifecycle controls with audit trails, result verification/publication, creation of
 * editions/programs/categories/nominees, announcement drafts. NO nominees, categories or
 * winners are ever seeded here; administrators create everything (§2/§3/§13).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { TopBar, Text, Button, EmptyState, Chip } from '../../components/ui';
import { AwardsHeading, GoldRule, Notice, StatusPill, type Phase } from '../../components/awards/kit';
import { AWARDS_DEFAULT_CLOSE_ISO, formatWAT } from '../../constants/awards';
import { palette, radius, space } from '../../constants/theme';
import {
  AwardsError, adminAuditLog, adminCreate, adminExtendDeadline, adminListCategories,
  adminListEditions, adminOverview, adminPublishResult, adminSetStatus, adminCloseVoting, adminReveal, adminSetCeremonyLive,
  type AwardsAdminOverview, type AwardCategory, type AwardEdition, type AwardProgram,
} from '../../lib/api/awards';
import { supabase } from '../../lib/api/client';
import { useApp } from '../../lib/hooks';
import { hasAdminAccess } from '../../lib/roles';

type Section = 'ceremony' | 'overview' | 'categories' | 'create' | 'announcements' | 'audit';

export default function AwardsAdmin() {
  const router = useRouter();
  const { me } = useApp();
  const isAdmin = hasAdminAccess(me.role);

  const [section, setSection] = useState<Section>('ceremony');
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<AwardsAdminOverview | null>(null);
  const [editions, setEditions] = useState<AwardEdition[]>([]);
  const [programs, setPrograms] = useState<AwardProgram[]>([]);
  const [categories, setCategories] = useState<(AwardCategory & { program: AwardProgram })[]>([]);
  const [audit, setAudit] = useState<Awaited<ReturnType<typeof adminAuditLog>>>([]);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);

  // create forms
  const [edForm, setEdForm] = useState({ slug: '', title: '', year: '2026', closes_at: AWARDS_DEFAULT_CLOSE_ISO });
  const [pgForm, setPgForm] = useState({ editionId: '', family: 'annual', slug: '', title: '' });
  const [ctForm, setCtForm] = useState({ programId: '', slug: '', title: '', limit: '7', closes_at: AWARDS_DEFAULT_CLOSE_ISO });
  const [nmForm, setNmForm] = useState({ categoryId: '', display_name: '', subtitle: '', kind: 'title' });
  const [anForm, setAnForm] = useState({ type: 'campaign', title: '', body: '' });

  const load = useCallback(async () => {
    if (!isAdmin) return;
    try {
      setError(null);
      const [ov, eds, cats, log] = await Promise.all([
        adminOverview(), adminListEditions(), adminListCategories(), adminAuditLog(30),
      ]);
      setOverview(ov);
      setEditions(eds);
      setCategories(cats);
      setAudit(log);
      const { data: progs } = await supabase!.from('award_programs').select('*').order('sort');
      setPrograms((progs ?? []) as unknown as AwardProgram[]);
      if (!pgForm.editionId && eds[0]) setPgForm((f) => ({ ...f, editionId: eds[0].id }));
      if (!ctForm.programId && (progs ?? [])[0]) setCtForm((f) => ({ ...f, programId: ((progs ?? [])[0] as AwardProgram).id }));
      if (!nmForm.categoryId && cats[0]) setNmForm((f) => ({ ...f, categoryId: cats[0].id }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load campaign data.');
    }
  }, [isAdmin, pgForm.editionId, ctForm.programId, nmForm.categoryId]);

  useEffect(() => { void load(); }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isAdmin) {
    return (
      <View style={styles.root}>
        <TopBar mode="stack" title="Campaign dashboard" />
        <EmptyState
          icon="lock-closed-outline"
          title="Administrator access required"
          body="The Hallyu Awards campaign dashboard is limited to administrators and the CEO."
        />
      </View>
    );
  }

  const run = async (fn: () => Promise<void>, ok?: string) => {
    setBusy(true);
    setFlash(null);
    setError(null);
    try {
      await fn();
      setFlash(ok ?? 'Done.');
      await load();
    } catch (e) {
      const msg = e instanceof AwardsError
        ? `${e.code}: ${e.message}`
        : e instanceof Error ? e.message : 'Action failed.';
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (c: AwardCategory, status: string) =>
    run(() => adminSetStatus(c.id, status, `dashboard:${section}`), `“${c.title}” → ${status}`);

  const extend = (c: AwardCategory, iso: string) => {
    const t = Date.parse(iso);
    if (!Number.isFinite(t)) { setError('Enter a valid deadline, e.g. 2026-12-30T21:00:00+01:00'); return; }
    run(() => adminExtendDeadline(c.id, new Date(t).toISOString(), 'dashboard extend'), `Deadline for “${c.title}” set to ${formatWAT(new Date(t).toISOString())}`);
  };

  const publish = (c: AwardCategory, winner: string, ru1?: string, ru2?: string) =>
    run(async () => {
      if (!winner) throw new AwardsError('winner_required', 'Select a winner before publishing.');
      await adminPublishResult({ categoryId: c.id, winner, ru1: ru1 || null, ru2: ru2 || null });
    }, `Result published for “${c.title}”.`);

  const liveEdition = editions.find((e) => e.status !== 'draft' && e.status !== 'archived') ?? editions[0] ?? null;
  const showOrder = categories
    .filter((c) => c.status !== 'archived' && c.status !== 'draft' && (!liveEdition || c.program?.edition_id === liveEdition.id))
    .sort((a, b) => (a.reveal_order ?? 99) - (b.reveal_order ?? 99));
  const nextReveal = showOrder.find((c) => c.status !== 'published') ?? null;

  const NAV: { id: Section; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { id: 'ceremony', label: 'Ceremony', icon: 'mic-outline' },
    { id: 'overview', label: 'Overview', icon: 'grid-outline' },
    { id: 'categories', label: 'Categories', icon: 'list-outline' },
    { id: 'create', label: 'Create', icon: 'add-circle-outline' },
    { id: 'announcements', label: 'Notices', icon: 'megaphone-outline' },
    { id: 'audit', label: 'Audit', icon: 'time-outline' },
  ];

  return (
    <View style={styles.root}>
      <TopBar mode="stack" title="Campaign dashboard" subtitle="Hallyu Awards · Africa/Lagos" />
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.nav}>
          {NAV.map((n) => (
            <Chip key={n.id} label={n.label} selected={section === n.id} onPress={() => setSection(n.id)} />
          ))}
        </View>

        {flash ? <Notice>{flash}</Notice> : null}
        {error ? <Notice tone="warn">{error}</Notice> : null}

        {section === 'ceremony' ? (
          <>
            <AwardsHeading title="Ceremony control room" subtitle={liveEdition ? `${liveEdition.title} · voting closes ${formatWAT(liveEdition.closes_at)} · show ${formatWAT(liveEdition.ceremony_at)}` : 'No edition yet'} />
            {liveEdition ? (
              <View style={{ gap: space.x2 }}>
                <Text variant="caption" tone="secondary">
                  Run of show: 1) close voting (or let it close on its own at the deadline) · 2) go live · 3) reveal each award in order — the winner is
                  computed from the votes, published and pushed to everyone watching the ceremony screen · 4) end the show.
                </Text>
                <View style={{ flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' }}>
                  <Button
                    label={confirmClose ? 'Tap again to close all voting' : 'Close voting now'}
                    variant="secondary"
                    disabled={busy}
                    onPress={() => {
                      if (!confirmClose) { setConfirmClose(true); return; }
                      setConfirmClose(false);
                      void run(async () => { const n = await adminCloseVoting(liveEdition.id, 'ceremony control room'); setFlash(`Voting closed in ${n} awards.`); }, 'Voting closed.');
                    }}
                  />
                  <Button
                    label={liveEdition.ceremony_live ? 'End the live show' : 'Go live'}
                    disabled={busy}
                    onPress={() => void run(() => adminSetCeremonyLive(liveEdition.id, !liveEdition.ceremony_live), liveEdition.ceremony_live ? 'The show has ended.' : 'You are live. The ceremony screen now shows reveals in real time.')}
                  />
                  <Button label="Open ceremony screen" variant="ghost" onPress={() => router.push('/awards/ceremony')} />
                </View>
                <View style={{ flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' }}>
                  <Button
                    label="Preview 2026 Wrapped"
                    variant="secondary"
                    icon="sparkles-outline"
                    onPress={() => router.push('/wrapped?preview=1')}
                  />
                  <Button
                    label="Preview Ceremony Show"
                    variant="secondary"
                    icon="trophy-outline"
                    onPress={() => router.push('/awards/ceremony?preview=1&mode=reveal')}
                  />
                  <Button
                    label="Open Hall of Fame"
                    variant="ghost"
                    icon="ribbon-outline"
                    onPress={() => router.push('/awards/hall-of-fame')}
                  />
                </View>
                {nextReveal ? (
                  <View style={styles.nextCard}>
                    <Text variant="caption" style={{ color: palette.amber500, fontWeight: '700' }}>NEXT ENVELOPE</Text>
                    <Text variant="title">{nextReveal.title}</Text>
                    <Text variant="caption" tone="secondary">{nextReveal.status === 'open' ? 'Still open — revealing closes voting for this award first.' : `Status: ${nextReveal.status}`}</Text>
                    <Button label={`Reveal winner · ${nextReveal.title}`} disabled={busy} onPress={() => void run(async () => { await adminReveal(nextReveal.id); }, `Winner revealed for “${nextReveal.title}”.`)} />
                  </View>
                ) : (
                  <Notice tone="gold">Every envelope is open. End the live show when you're ready — the ceremony page becomes the results page.</Notice>
                )}
                {showOrder.map((c, i) => (
                  <View key={c.id} style={styles.orderRow}>
                    <Text variant="caption" numeric style={{ width: 22, color: palette.gray500 }}>{String(i + 1).padStart(2, '0')}</Text>
                    <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>{c.title}</Text>
                    <StatusPill phase={(c.status === 'published' ? 'published' : c.status === 'open' ? 'open' : 'closed') as Phase} />
                  </View>
                ))}
              </View>
            ) : (
              <EmptyState icon="trophy-outline" title="No edition" body="Create an edition first." />
            )}
          </>
        ) : null}

        {section === 'overview' ? (
          <>
            <AwardsHeading title="Overview" subtitle="Trusted backend figures only." />
            <View style={styles.cards}>
              {[
                ['Editions', overview?.editions ?? 0],
                ['Open categories', overview?.open_categories ?? 0],
                ['Pending verification', overview?.pending_verification ?? 0],
                ['Published results', overview?.published_results ?? 0],
                ['Total votes', overview?.total_votes ?? 0],
              ].map(([label, value]) => (
                <View key={String(label)} style={styles.stat}>
                  <Text variant="headline" numeric>{String(value)}</Text>
                  <Text variant="caption" tone="secondary">{label}</Text>
                </View>
              ))}
            </View>

            <AwardsHeading title="Upcoming deadlines (7 days)" />
            {(overview?.upcoming_deadlines ?? []).length === 0 ? (
              <Text variant="caption" tone="secondary">No deadlines in the next 7 days.</Text>
            ) : (
              overview!.upcoming_deadlines.map((d) => (
                <View key={d.category_id} style={styles.row}>
                  <View style={{ flex: 1 }}>
                    <Text variant="title" numberOfLines={1}>{d.title}</Text>
                    <Text variant="caption" tone="secondary">Closes {formatWAT(d.closes_at)}</Text>
                  </View>
                  <StatusPill phase="open" />
                </View>
              ))
            )}

            <AwardsHeading title="Editions" />
            {editions.map((ed) => (
              <View key={ed.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text variant="title">{ed.title} · {ed.year}</Text>
                  <Text variant="caption" tone="secondary">{ed.slug} · closes {formatWAT(ed.closes_at)}</Text>
                </View>
                <View style={styles.chipRow}>
                  {(['draft', 'scheduled', 'open', 'closed', 'published'] as const).map((s) => (
                    <Chip
                      key={s}
                      label={s}
                      selected={ed.status === s}
                      onPress={() => run(async () => {
                        const { error: uErr } = await supabase!.from('award_editions').update({ status: s }).eq('id', ed.id);
                        if (uErr) throw new AwardsError(uErr.code ?? 'update_failed', uErr.message);
                      }, `Edition “${ed.title}” → ${s}`)}
                    />
                  ))}
                </View>
              </View>
            ))}
            {editions.length === 0 ? <Text variant="caption" tone="secondary">No editions yet — create one under Create.</Text> : null}
          </>
        ) : null}

        {section === 'categories' ? (
          <>
            <AwardsHeading title="Categories" subtitle="Lifecycle: draft → scheduled → open → closed → verifying → published." />
            {categories.map((c) => {
              const isOpen = expanded === c.id;
              return (
                <View key={c.id} style={styles.catCard}>
                  <View style={styles.row}>
                    <View style={{ flex: 1 }}>
                      <Text variant="title">{c.title}</Text>
                      <Text variant="caption" tone="secondary">
                        {c.program?.title} · {c.nominee_limit} slot{c.nominee_limit === 1 ? '' : 's'} · closes {formatWAT(c.closes_at)}
                      </Text>
                    </View>
                    <StatusPill phase={c.status as Phase} />
                  </View>
                  <View style={[styles.chipRow, { marginTop: space.x2 }]}>
                    {(['open', 'closed', 'verifying'] as const).map((s) => (
                      <Chip key={s} label={`mark ${s}`} selected={false} onPress={() => setStatus(c, s)} />
                    ))}
                    <Chip label={isOpen ? 'hide controls' : 'controls'} selected={isOpen} onPress={() => setExpanded(isOpen ? null : c.id)} />
                  </View>
                  {isOpen ? (
                    <View style={{ gap: space.x2, marginTop: space.x3 }}>
                      <Text variant="caption" tone="secondary">Extend deadline (ISO, WAT offset):</Text>
                      <View style={styles.inline}>
                        <TextInput
                          style={styles.input}
                          defaultValue={c.closes_at ?? AWARDS_DEFAULT_CLOSE_ISO}
                          onChangeText={(v) => setCtForm((f) => ({ ...f, closes_at: v }))}
                          accessibilityLabel={`New deadline for ${c.title}`}
                          autoCapitalize="none"
                        />
                        <Button label="Extend" onPress={() => extend(c, ctForm.closes_at)} disabled={busy} />
                      </View>
                      {c.status === 'closed' || c.status === 'verifying' ? (
                        <PublishControl busy={busy} onPublish={(w, r1, r2) => publish(c, w, r1, r2)} categoryId={c.id} />
                      ) : (
                        <Text variant="caption" tone="secondary">
                          Publication unlocks after the category is closed or verifying — totals freeze at verification.
                        </Text>
                      )}
                    </View>
                  ) : null}
                </View>
              );
            })}
            {categories.length === 0 ? <Text variant="caption" tone="secondary">No categories yet — create them under Create.</Text> : null}
          </>
        ) : null}

        {section === 'create' ? (
          <>
            <AwardsHeading title="Create edition" />
            <View style={styles.inline}>
              <TextInput style={styles.input} placeholder="slug (e.g. 2026-annual)" placeholderTextColor={palette.gray500}
                value={edForm.slug} onChangeText={(v) => setEdForm({ ...edForm, slug: v })} autoCapitalize="none" accessibilityLabel="Edition slug" />
              <TextInput style={styles.input} placeholder="title" placeholderTextColor={palette.gray500}
                value={edForm.title} onChangeText={(v) => setEdForm({ ...edForm, title: v })} accessibilityLabel="Edition title" />
              <TextInput style={[styles.input, { width: 80 }]} placeholder="year" placeholderTextColor={palette.gray500}
                value={edForm.year} onChangeText={(v) => setEdForm({ ...edForm, year: v })} keyboardType="number-pad" accessibilityLabel="Edition year" />
            </View>
            <TextInput style={styles.input} placeholder={AWARDS_DEFAULT_CLOSE_ISO} placeholderTextColor={palette.gray500}
              value={edForm.closes_at} onChangeText={(v) => setEdForm({ ...edForm, closes_at: v })} autoCapitalize="none" accessibilityLabel="Edition closing deadline" />
            <Button label="Create edition (draft)" disabled={busy || !edForm.slug || !edForm.title} onPress={() => run(async () => {
              await adminCreate.edition({
                slug: edForm.slug.trim(), title: edForm.title.trim(), year: Number(edForm.year) || 2026,
                closes_at: new Date(Date.parse(edForm.closes_at) || Date.parse(AWARDS_DEFAULT_CLOSE_ISO)).toISOString(),
              });
            }, 'Edition created as draft — activate it from Overview.')} />

            <AwardsHeading title="Create program" />
            <View style={styles.chipRow}>
              {editions.map((ed) => (
                <Chip key={ed.id} label={`${ed.year} ${ed.slug}`} selected={pgForm.editionId === ed.id}
                  onPress={() => setPgForm({ ...pgForm, editionId: ed.id })} />
              ))}
            </View>
            <View style={styles.chipRow}>
              {(['monthly', 'annual', 'fans_choice'] as const).map((f) => (
                <Chip key={f} label={f} selected={pgForm.family === f} onPress={() => setPgForm({ ...pgForm, family: f })} />
              ))}
            </View>
            <View style={styles.inline}>
              <TextInput style={styles.input} placeholder="slug" placeholderTextColor={palette.gray500}
                value={pgForm.slug} onChangeText={(v) => setPgForm({ ...pgForm, slug: v })} autoCapitalize="none" accessibilityLabel="Program slug" />
              <TextInput style={styles.input} placeholder="title" placeholderTextColor={palette.gray500}
                value={pgForm.title} onChangeText={(v) => setPgForm({ ...pgForm, title: v })} accessibilityLabel="Program title" />
            </View>
            <Button label="Create program" disabled={busy || !pgForm.editionId || !pgForm.slug || !pgForm.title}
              onPress={() => run(async () => {
                await adminCreate.program({ edition_id: pgForm.editionId, family: pgForm.family, slug: pgForm.slug.trim(), title: pgForm.title.trim() });
              }, 'Program created.')} />

            <AwardsHeading title="Create category" />
            <View style={styles.chipRow}>
              {programs.map((p) => (
                <Chip key={p.id} label={p.title} selected={ctForm.programId === p.id}
                  onPress={() => setCtForm({ ...ctForm, programId: p.id })} />
              ))}
            </View>
            <View style={styles.inline}>
              <TextInput style={styles.input} placeholder="slug" placeholderTextColor={palette.gray500}
                value={ctForm.slug} onChangeText={(v) => setCtForm({ ...ctForm, slug: v })} autoCapitalize="none" accessibilityLabel="Category slug" />
              <TextInput style={styles.input} placeholder="title" placeholderTextColor={palette.gray500}
                value={ctForm.title} onChangeText={(v) => setCtForm({ ...ctForm, title: v })} accessibilityLabel="Category title" />
              <TextInput style={[styles.input, { width: 70 }]} placeholder="slots" placeholderTextColor={palette.gray500}
                value={ctForm.limit} onChangeText={(v) => setCtForm({ ...ctForm, limit: v })} keyboardType="number-pad" accessibilityLabel="Nominee slots" />
            </View>
            <TextInput style={styles.input} placeholder={AWARDS_DEFAULT_CLOSE_ISO} placeholderTextColor={palette.gray500}
              value={ctForm.closes_at} onChangeText={(v) => setCtForm({ ...ctForm, closes_at: v })} autoCapitalize="none" accessibilityLabel="Category closing deadline" />
            <Button label="Create category (draft)" disabled={busy || !ctForm.programId || !ctForm.slug || !ctForm.title}
              onPress={() => run(async () => {
                await adminCreate.category({
                  program_id: ctForm.programId, slug: ctForm.slug.trim(), title: ctForm.title.trim(),
                  nominee_limit: Number(ctForm.limit) || 7,
                  closes_at: new Date(Date.parse(ctForm.closes_at) || Date.parse(AWARDS_DEFAULT_CLOSE_ISO)).toISOString(),
                });
              }, 'Category created as draft — mark it open when you are ready.')} />

            <AwardsHeading title="Add nominee" />
            <View style={styles.chipRow}>
              {categories.slice(0, 24).map((c) => (
                <Chip key={c.id} label={c.title} selected={nmForm.categoryId === c.id}
                  onPress={() => setNmForm({ ...nmForm, categoryId: c.id })} />
              ))}
            </View>
            <View style={styles.chipRow}>
              {(['title', 'person', 'character', 'production', 'soundtrack', 'other'] as const).map((k) => (
                <Chip key={k} label={k} selected={nmForm.kind === k} onPress={() => setNmForm({ ...nmForm, kind: k })} />
              ))}
            </View>
            <View style={styles.inline}>
              <TextInput style={styles.input} placeholder="display name" placeholderTextColor={palette.gray500}
                value={nmForm.display_name} onChangeText={(v) => setNmForm({ ...nmForm, display_name: v })} accessibilityLabel="Nominee display name" />
              <TextInput style={styles.input} placeholder="subtitle (optional)" placeholderTextColor={palette.gray500}
                value={nmForm.subtitle} onChangeText={(v) => setNmForm({ ...nmForm, subtitle: v })} accessibilityLabel="Nominee subtitle" />
            </View>
            <Button label="Add nominee" disabled={busy || !nmForm.categoryId || !nmForm.display_name}
              onPress={() => run(async () => {
                await adminCreate.nominee({
                  category_id: nmForm.categoryId, display_name: nmForm.display_name.trim(),
                  subtitle: nmForm.subtitle.trim() || null, kind: nmForm.kind,
                });
              }, 'Nominee added.')} />
          </>
        ) : null}

        {section === 'announcements' ? (
          <>
            <AwardsHeading title="Draft announcement" subtitle="Saved as draft — sending is a separate, audited step." />
            <View style={styles.chipRow}>
              {(['campaign', 'deadline', 'extension', 'results', 'winner', 'custom'] as const).map((t) => (
                <Chip key={t} label={t} selected={anForm.type === t} onPress={() => setAnForm({ ...anForm, type: t })} />
              ))}
            </View>
            <TextInput style={styles.input} placeholder="Title" placeholderTextColor={palette.gray500}
              value={anForm.title} onChangeText={(v) => setAnForm({ ...anForm, title: v })} accessibilityLabel="Announcement title" />
            <TextInput style={[styles.input, styles.multiline]} placeholder="Body — use verified configuration and published results only" placeholderTextColor={palette.gray500}
              value={anForm.body} onChangeText={(v) => setAnForm({ ...anForm, body: v })} multiline accessibilityLabel="Announcement body" />
            <Button label="Save draft" disabled={busy || anForm.title.trim().length < 3 || anForm.body.trim().length < 10}
              onPress={() => run(async () => {
                await adminCreate.announcement({ type: anForm.type, title: anForm.title.trim(), body: anForm.body.trim() });
                setAnForm({ ...anForm, title: '', body: '' });
              }, 'Announcement saved as draft.')} />
          </>
        ) : null}

        {section === 'audit' ? (
          <>
            <AwardsHeading title="Audit log" subtitle="Every lifecycle change records actor, before/after and reason (§13.5)." />
            {audit.length === 0 ? <Text variant="caption" tone="secondary">No recorded actions yet.</Text> : null}
            {audit.map((a) => (
              <View key={a.id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text variant="title" numberOfLines={1}>{a.action}</Text>
                  <Text variant="caption" tone="secondary">
                    {a.subject_type ?? '—'} · {a.actor_kind}{a.reason ? ` · ${a.reason}` : ''} · {new Date(a.created_at).toLocaleString()}
                  </Text>
                </View>
              </View>
            ))}
          </>
        ) : null}

        <View style={{ marginTop: space.x5, alignItems: 'center', gap: space.x2 }}>
          <GoldRule />
          <Button label="Back to awards" onPress={() => router.push('/awards')} />
        </View>
      </ScrollView>
    </View>
  );
}

function PublishControl({ busy, onPublish, categoryId }: {
  busy: boolean;
  onPublish: (winner: string, ru1?: string, ru2?: string) => void;
  categoryId: string;
}) {
  const [nominees, setNominees] = useState<{ id: string; display_name: string }[]>([]);
  const [winner, setWinner] = useState('');
  const [ru1, setRu1] = useState('');
  const [ru2, setRu2] = useState('');

  useEffect(() => {
    let alive = true;
    supabase!.from('award_nominees').select('id, display_name')
      .eq('category_id', categoryId).eq('archived', false)
      .then(({ data }) => { if (alive) setNominees((data ?? []) as { id: string; display_name: string }[]); });
    return () => { alive = false; };
  }, [categoryId]);

  if (nominees.length === 0) {
    return <Text variant="caption" tone="secondary">Add nominees before publishing a result.</Text>;
  }

  const picker = (value: string, set: (v: string) => void, label: string) => (
    <View style={{ gap: 4 }}>
      <Text variant="caption" tone="secondary">{label}</Text>
      <View style={styles.chipRow}>
        {nominees.map((n) => (
          <Chip key={n.id} label={n.display_name} selected={value === n.id} onPress={() => set(value === n.id ? '' : n.id)} />
        ))}
      </View>
    </View>
  );

  return (
    <View style={{ gap: space.x2 }}>
      {picker(winner, setWinner, 'Winner (required) — pick only after verifying totals')}
      {picker(ru1, setRu1, 'Runner-up 1 (optional)')}
      {picker(ru2, setRu2, 'Runner-up 2 (optional)')}
      <Button label="Verify & publish official result" disabled={busy || !winner} onPress={() => onPublish(winner, ru1, ru2)} />
    </View>
  );
}

const styles = StyleSheet.create({
  nextCard: { gap: 6, padding: space.x3, borderRadius: radius.lg, backgroundColor: palette.ink900, borderWidth: 1, borderColor: 'rgba(232,163,61,0.5)', marginVertical: space.x2 },
  orderRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(255,255,255,0.06)' },
  root: { flex: 1, backgroundColor: '#050505' },
  content: { padding: space.x4, paddingBottom: space.x8, gap: space.x3 },
  nav: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  stat: {
    flexGrow: 1, minWidth: 104, backgroundColor: palette.ink900, borderRadius: radius.md,
    padding: space.x3, gap: 2, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.3)',
  },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3,
    backgroundColor: palette.ink900, borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.08)',
  },
  catCard: {
    padding: space.x3, backgroundColor: palette.ink900, borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(214,178,94,0.3)',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  inline: { flexDirection: 'row', gap: space.x2, alignItems: 'center' },
  input: {
    flex: 1, backgroundColor: palette.ink850, borderRadius: radius.sm, paddingHorizontal: space.x3,
    paddingVertical: space.x2, color: palette.white, fontSize: 14,
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)',
  },
  multiline: { minHeight: 96, textAlignVertical: 'top', paddingTop: space.x3 },
});
