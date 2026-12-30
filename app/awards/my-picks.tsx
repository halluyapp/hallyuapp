import type { ComponentRef } from 'react';
/**
 * Share my picks: turns your ballot into a 9:16 card for Instagram Stories, WhatsApp Status and TikTok.
 * The card shows up to six of your most recent picks with nominee art, your handle and a tagged invite
 * link, so every share brings friends straight to the ballot.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as Sharing from 'expo-sharing';
import { useRouter } from 'expo-router';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { AWARDS_POSTER, Eyebrow, GOLD, GOLD_SOFT, Serif } from '../../components/awards/event';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { useToast } from '../../components/ui/Toast';
import { AWARDS_WORLDS, filterCategoriesByWorld, type AwardsWorldFilter } from '../../constants/awards';
import { palette, radius, space } from '../../constants/theme';
import {
  awardImageUrl, awardsInviteUrl, awardsPaths, fetchAwardsEvent, fetchMyBallot, type AwardsEvent, type MyBallot,
} from '../../lib/api/awards';
import { useAuth } from '../../lib/auth';
import { haptic } from '../../lib/hooks';

const CARD_W = 324;
const CARD_H = 576;

interface Pick { categoryId: string; category: string; name: string; subtitle: string | null; image: string | null }

export default function MyPicksScreen() {
  const router = useRouter();
  const toast = useToast();
  const { status, user } = useAuth();
  const signedIn = status === 'signedIn';
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [event, setEvent] = useState<AwardsEvent | null>(null);
  const [ballot, setBallot] = useState<MyBallot>({ today: {}, total: {} });
  const [loading, setLoading] = useState(true);
  const [world, setWorld] = useState<AwardsWorldFilter>('all');
  const [busy, setBusy] = useState<null | 'share' | 'save'>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([fetchAwardsEvent(), fetchMyBallot(signedIn)])
      .then(([e, b]) => { if (alive) { setEvent(e); setBallot(b); } })
      .catch(() => undefined)
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [signedIn]);

  const allPicks = useMemo(() => {
    const picks = ballot.picks ?? ballot.today;
    const cats = event ? filterCategoriesByWorld(event.categories, world) : [];
    const out: Pick[] = [];
    for (const c of cats) {
      const nomineeId = picks[c.id];
      const n = nomineeId ? c.nominees.find((x) => x.id === nomineeId) : null;
      if (!n) continue;
      out.push({ categoryId: c.id, category: c.title, name: n.display_name, subtitle: n.subtitle ?? null, image: awardImageUrl(n, 'w342') });
    }
    return out;
  }, [ballot, event, world]);
  const picks = allPicks.slice(0, 6);

  const worldsWithPicks = useMemo(() => {
    const p = ballot.picks ?? ballot.today;
    return AWARDS_WORLDS.filter((w) => event && filterCategoriesByWorld(event.categories, w.key).some((c) => p[c.id]));
  }, [ballot, event]);

  const link = awardsInviteUrl('share_picks', world);
  const worldLabel = world === 'all' ? null : AWARDS_WORLDS.find((w) => w.key === world)?.label ?? null;
  const caption = `My Hallyu Awards 2026 picks${worldLabel ? ` (${worldLabel})` : ''} 🏆 Who are you voting for? Voting closes Dec 30. ${link}`;

  async function captureWeb(): Promise<Blob> {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const h2c = require('html2canvas');
    const html2canvas = (h2c.default ?? h2c) as typeof import('html2canvas').default;
    const canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
      useCORS: true, backgroundColor: '#050505', scale: 1080 / CARD_W, logging: false,
    });
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('Could not draw the card'))), 'image/png'));
  }

  async function captureNative(): Promise<string> {
    return await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile', width: 1080, height: 1920 });
  }

  async function onShare() {
    if (!cardRef.current || busy) return;
    setBusy('share');
    try {
      if (Platform.OS === 'web') {
        const blob = await captureWeb();
        const file = new File([blob], 'hallyu-awards-my-picks.png', { type: 'image/png' });
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
        if (nav.share && nav.canShare?.({ files: [file] })) {
          await nav.share({ files: [file], text: caption });
        } else {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = file.name;
          document.body.appendChild(a); a.click(); a.remove();
          try { await navigator.clipboard.writeText(caption); } catch { /* clipboard blocked */ }
          toast.show({ message: 'Card downloaded and caption copied. Post it to your Story!', icon: 'download-outline', tone: 'success' });
        }
      } else {
        const uri = await captureNative();
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Share my Hallyu Awards picks', UTI: 'public.png' });
        } else {
          await Share.share({ message: caption, url: uri });
        }
      }
      haptic.success();
    } catch (err) {
      if (!(err instanceof Error && /abort|cancel/i.test(err.message))) {
        toast.show({ message: err instanceof Error ? err.message : 'Could not share the card', tone: 'danger' });
      }
    } finally {
      setBusy(null);
    }
  }

  async function onSave() {
    if (!cardRef.current || busy) return;
    setBusy('save');
    try {
      if (Platform.OS === 'web') {
        const blob = await captureWeb();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'hallyu-awards-my-picks.png';
        document.body.appendChild(a); a.click(); a.remove();
      } else {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (!perm.granted) throw new Error('Allow photo access to save the card.');
        await MediaLibrary.saveToLibraryAsync(await captureNative());
      }
      toast.show({ message: 'Saved. Add it to your Story and tag your friends!', icon: 'images-outline', tone: 'success' });
      haptic.success();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not save the card', tone: 'danger' });
    } finally {
      setBusy(null);
    }
  }

  async function onCopyCaption() {
    try {
      if (Platform.OS === 'web') await navigator.clipboard.writeText(caption);
      else await Share.share({ message: caption });
      if (Platform.OS === 'web') toast.show({ message: 'Caption and link copied', icon: 'copy-outline', tone: 'success' });
    } catch { /* dismissed */ }
  }

  const empty = !loading && allPicks.length === 0;

  return (
    <Screen header={<TopBar mode="stack" title="Share my picks" />}>
      <ScrollView contentContainerStyle={styles.content}>
        {loading ? (
          <ActivityIndicator color={GOLD} style={{ marginTop: space.x6 }} />
        ) : empty ? (
          <View style={styles.emptyBox}>
            <Ionicons name="trophy-outline" size={40} color={GOLD} />
            <Serif size={26} style={{ textAlign: 'center' }}>{signedIn ? 'Vote first, then flex your ballot' : 'Sign in to share your picks'}</Serif>
            <Text variant="body" tone="secondary" style={{ textAlign: 'center' }}>
              {signedIn
                ? world === 'all' ? 'Pick a nominee in any category and your card fills itself in.' : 'You have no picks in this world yet. Try another world or cast a vote.'
                : 'Your card is built from the votes on your account.'}
            </Text>
            <Pressable onPress={() => router.push(signedIn ? awardsPaths.home() : '/(auth)/sign-in')} style={styles.primary} accessibilityRole="button">
              <Text variant="label" style={{ color: palette.ink1000 }}>{signedIn ? 'Go vote' : 'Sign in'}</Text>
            </Pressable>
          </View>
        ) : null}

        {!loading && worldsWithPicks.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.x2 }}>
            {[{ key: 'all' as AwardsWorldFilter, short: 'All worlds', accent: GOLD_SOFT }, ...worldsWithPicks.map((w) => ({ key: w.key as AwardsWorldFilter, short: w.label, accent: w.accent }))].map((w) => (
              <Pressable key={w.key} onPress={() => setWorld(w.key)} accessibilityRole="button" accessibilityState={{ selected: world === w.key }}
                style={[styles.chip, world === w.key && { borderColor: w.accent, backgroundColor: `${w.accent}22` }]}>
                <Text variant="caption" style={{ color: world === w.key ? w.accent : palette.white }}>{w.short}</Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {!loading && picks.length > 0 ? (
          <>
            <View style={styles.cardWrap}>
              <View ref={cardRef} collapsable={false} style={styles.card}>
                <ExpoImage source={AWARDS_POSTER} style={StyleSheet.absoluteFill} contentFit="cover" />
                <LinearGradient colors={['rgba(5,5,5,0.55)', 'rgba(5,5,5,0.92)', '#050505']} locations={[0, 0.32, 0.6]} style={StyleSheet.absoluteFill} />
                <View style={styles.cardHead}>
                  <Eyebrow style={{ fontSize: 10 }}>HALLYU AWARDS 2026</Eyebrow>
                  <Serif size={34}>My Picks</Serif>
                  <Text variant="caption" style={{ color: GOLD_SOFT }}>
                    {user?.handle ? `@${user.handle}` : 'Fan ballot'}{worldLabel ? ` · ${worldLabel}` : ''}
                  </Text>
                </View>
                <View style={styles.grid}>
                  {picks.map((p) => (
                    <View key={p.categoryId} style={styles.tile}>
                      {p.image ? (
                        <ExpoImage source={{ uri: p.image }} style={styles.tileImg} contentFit="cover" />
                      ) : (
                        <View style={[styles.tileImg, { backgroundColor: palette.ink850, alignItems: 'center', justifyContent: 'center' }]}>
                          <Ionicons name="trophy" size={22} color={GOLD} />
                        </View>
                      )}
                      <LinearGradient colors={['transparent', 'rgba(0,0,0,0.92)']} style={styles.tileShade} />
                      <View style={styles.tileText}>
                        <Text numberOfLines={1} style={styles.tileCat}>{p.category.toUpperCase()}</Text>
                        <Text numberOfLines={2} style={styles.tileName}>{p.name}</Text>
                      </View>
                    </View>
                  ))}
                </View>
                <View style={styles.cardFoot}>
                  <Text style={styles.footBig}>Who are you voting for?</Text>
                  <Text style={styles.footSmall}>Vote free until Dec 30 · Winners & Wrapped Dec 31, 8 PM WAT</Text>
                  <Text style={styles.footLink}>hallyuapp.vercel.app/awards</Text>
                </View>
              </View>
            </View>
            {allPicks.length > 6 ? (
              <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
                Showing your 6 latest of {allPicks.length} picks. Choose a world above to share a different set.
              </Text>
            ) : null}

            <Pressable onPress={onShare} disabled={!!busy} style={[styles.primary, busy && { opacity: 0.6 }]} accessibilityRole="button" accessibilityLabel="Share my picks card">
              {busy === 'share' ? <ActivityIndicator color={palette.ink1000} /> : <Ionicons name="share-social" size={18} color={palette.ink1000} />}
              <Text variant="label" style={{ color: palette.ink1000 }}>Share to Story or Status</Text>
            </Pressable>
            <View style={styles.row}>
              <Pressable onPress={onSave} disabled={!!busy} style={styles.secondary} accessibilityRole="button">
                <Ionicons name="download-outline" size={16} color={palette.white} />
                <Text variant="label">{busy === 'save' ? 'Saving…' : 'Save image'}</Text>
              </Pressable>
              <Pressable onPress={onCopyCaption} style={styles.secondary} accessibilityRole="button">
                <Ionicons name="copy-outline" size={16} color={palette.white} />
                <Text variant="label">Copy caption</Text>
              </Pressable>
            </View>
            <Text variant="caption" tone="tertiary" style={{ textAlign: 'center' }}>
              Tip: post it to your Instagram Story with the link sticker, or to WhatsApp Status. Friends who tap it land right on the ballot.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.x4, gap: space.x4, alignItems: 'stretch', paddingBottom: space.x8 },
  emptyBox: { alignItems: 'center', gap: space.x3, paddingVertical: space.x8, paddingHorizontal: space.x4 },
  chip: { paddingHorizontal: 14, height: 34, borderRadius: radius.full, borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', justifyContent: 'center' },
  cardWrap: { alignItems: 'center' },
  card: { width: CARD_W, height: CARD_H, borderRadius: 18, overflow: 'hidden', backgroundColor: '#050505', borderWidth: 1, borderColor: 'rgba(232,193,112,0.35)' },
  cardHead: { paddingHorizontal: 18, paddingTop: 22, gap: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingHorizontal: 14, marginTop: 14 },
  tile: { width: (CARD_W - 28 - 8) / 2, height: 112, borderRadius: 10, overflow: 'hidden', backgroundColor: palette.ink900 },
  tileImg: { width: '100%', height: '100%' },
  tileShade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 70 },
  tileText: { position: 'absolute', left: 8, right: 8, bottom: 6 },
  tileCat: { color: GOLD, fontSize: 8, letterSpacing: 1, fontWeight: '700' },
  tileName: { color: '#fff', fontSize: 12, fontWeight: '700', lineHeight: 15 },
  cardFoot: { position: 'absolute', left: 18, right: 18, bottom: 18, alignItems: 'center', gap: 3 },
  footBig: { color: '#fff', fontSize: 15, fontWeight: '800' },
  footSmall: { color: 'rgba(255,255,255,0.72)', fontSize: 10 },
  footLink: { color: GOLD_SOFT, fontSize: 11, fontWeight: '700', marginTop: 2 },
  primary: { flexDirection: 'row', gap: space.x2, alignItems: 'center', justifyContent: 'center', height: 50, borderRadius: radius.full, backgroundColor: GOLD, paddingHorizontal: space.x5 },
  row: { flexDirection: 'row', gap: space.x3 },
  secondary: { flex: 1, flexDirection: 'row', gap: space.x2, alignItems: 'center', justifyContent: 'center', height: 44, borderRadius: radius.full, borderWidth: 1, borderColor: 'rgba(255,255,255,0.16)' },
});
