/**
 * The ceremony — before the night: countdown + the sealed running order. On the night (admin sets
 * the edition live): winners appear one award at a time as the host reveals them, newest on top.
 * Afterwards it is the results page for the season.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, TopBar } from '../../components/ui';
import { AwardsEmpty, shareAwardsUrl } from '../../components/awards/kit';
import { AWARDS_POSTER, BigCountdown, Eyebrow, GOLD, GOLD_SOFT, Serif, stageLabel } from '../../components/awards/event';
import { fonts, palette, radius, space } from '../../constants/theme';
import { awardImageUrl, awardsPaths, awardsShareUrl, eventStage, fetchAwardsEvent, type AwardsEvent } from '../../lib/api/awards';
import { haptic } from '../../lib/hooks';

export default function CeremonyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const w = Math.min(winW, 720);
  const heroPadTop = winW >= 768
    ? Math.min(340, Math.max(insets.top + 64, Math.round(w * 0.56)))
    : Math.max(insets.top + 64, Math.round(w * 0.88));
  const [event, setEvent] = useState<AwardsEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const glow = useRef(new Animated.Value(0)).current;

  const load = useCallback(async () => {
    try {
      const ev = await fetchAwardsEvent();
      const fresh = Object.keys(ev.winners).filter((k) => !seen.current.has(k));
      if (seen.current.size > 0 && fresh.length > 0) {
        haptic.success();
        glow.setValue(1);
        Animated.timing(glow, { toValue: 0, duration: 2200, useNativeDriver: true }).start();
      }
      Object.keys(ev.winners).forEach((k) => seen.current.add(k));
      setEvent(ev);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the ceremony.');
    }
  }, [glow]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const stage = eventStage(event?.edition ?? null);
  // Poll while the show is live (and in the last hour before it) so reveals land without refresh.
  useEffect(() => {
    if (stage !== 'live' && stage !== 'countdown') return;
    const id = setInterval(() => void load(), stage === 'live' ? 6000 : 30000);
    return () => clearInterval(id);
  }, [stage, load]);

  const running = useMemo(() => {
    const cats = [...(event?.categories ?? [])];
    return cats.sort((a, b) => (a.reveal_order ?? 99) - (b.reveal_order ?? 99));
  }, [event]);
  const revealed = running
    .filter((c) => event?.winners[c.id])
    .sort((a, b) => new Date(b.revealed_at ?? event!.winners[b.id].created_at).getTime() - new Date(a.revealed_at ?? event!.winners[a.id].created_at).getTime());
  const latest = revealed[0] ?? null;
  const edition = event?.edition ?? null;
  const s = stageLabel(stage);

  return (
    <View style={styles.root}>
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom + space.x8 }} showsVerticalScrollIndicator={false}>
        <View style={[styles.hero, { paddingTop: heroPadTop }]}>
          <Image source={AWARDS_POSTER} contentFit="cover" contentPosition="top" style={[styles.heroImg, { height: Math.round(w * 1.79) }]} />
          <LinearGradient colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.92)', '#000', '#000']} locations={[0, 0.08, 0.3, 0.48, 0.6, 1]} style={[styles.heroImg, { height: Math.round(w * 1.79) }]} />
          <Eyebrow color={s.color} style={{ textAlign: 'center' }}>{s.label}</Eyebrow>
          <Serif size={34} style={{ textAlign: 'center', marginTop: 6 }}>The Ceremony</Serif>
          <Text variant="bodySmall" style={{ color: 'rgba(255,255,255,0.75)', textAlign: 'center', marginTop: 6 }}>
            {stage === 'live' ? 'Winners are being revealed right now. Stay on this screen — each envelope opens live.'
              : stage === 'results' ? 'Every envelope is open. These are your Hallyu Awards 2026 winners.'
              : `${running.length || 53} envelopes. One night. Every winner chosen by fans.`}
          </Text>
          {stage === 'voting' || stage === 'closing' || stage === 'countdown' ? (
            <View style={{ marginTop: space.x5 }}>
              <BigCountdown iso={edition?.ceremony_at} label="The show begins in" />
            </View>
          ) : null}
          {(stage === 'voting' || stage === 'closing') ? (
            <Pressable onPress={() => router.push(awardsPaths.home())} style={styles.cta}>
              <LinearGradient colors={[GOLD_SOFT, GOLD]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <Text variant="button" style={{ color: '#1A1205' }}>Voting is still open · Cast your votes</Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <View style={{ padding: space.x4 }}><AwardsEmpty title="Connection lost" body={error} actionLabel="Retry" onAction={() => void load()} /></View> : null}

        {latest && event ? (
          <Animated.View style={[styles.latest, { transform: [{ scale: glow.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }] }]}>
            {awardImageUrl(event.winners[latest.id].nominee ?? null) ? (
              <Image source={{ uri: awardImageUrl(event.winners[latest.id].nominee ?? null)! }} contentFit="cover" style={StyleSheet.absoluteFill} />
            ) : null}
            <LinearGradient colors={['rgba(0,0,0,0.1)', 'rgba(0,0,0,0.55)', 'rgba(0,0,0,0.96)']} style={StyleSheet.absoluteFill} />
            <View style={styles.latestBody}>
              <View style={styles.justPill}><Ionicons name="sparkles" size={11} color="#1A1205" /><Text style={styles.justText}>{stage === 'live' ? 'JUST ANNOUNCED' : 'LAST AWARD OF THE NIGHT'}</Text></View>
              <Text variant="label" style={{ color: GOLD_SOFT, marginTop: space.x3 }}>{latest.title}</Text>
              <Serif size={32} numberOfLines={2}>{event.winners[latest.id].nominee?.display_name}</Serif>
              {event.winners[latest.id].nominee?.subtitle ? <Text variant="caption" style={{ color: 'rgba(255,255,255,0.7)' }}>{event.winners[latest.id].nominee?.subtitle}</Text> : null}
              <Pressable
                onPress={() => void shareAwardsUrl(awardsShareUrl(awardsPaths.category(latest.id)), `🏆 ${event.winners[latest.id].nominee?.display_name} wins ${latest.title} at the Hallyu Awards 2026!`)}
                style={styles.shareBtn}
              >
                <Ionicons name="share-social-outline" size={15} color={palette.white} />
                <Text variant="label" style={{ color: palette.white }}>Share the win</Text>
              </Pressable>
            </View>
          </Animated.View>
        ) : null}

        <View style={styles.list}>
          <Eyebrow>Running order</Eyebrow>
          {running.length === 0 && !error ? <Text variant="caption" tone="secondary">The running order will appear here.</Text> : null}
          {running.map((c, i) => {
            const w = event?.winners[c.id];
            const img = w ? awardImageUrl(w.nominee ?? null) : null;
            return (
              <Pressable key={c.id} onPress={() => router.push(awardsPaths.category(c.id))} style={[styles.row, w && styles.rowOpen]}>
                <Text numeric style={[styles.num, w && { color: GOLD }]}>{String(i + 1).padStart(2, '0')}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="label" style={{ color: palette.white }} numberOfLines={1}>{c.title}</Text>
                  {w ? (
                    <Text variant="caption" numberOfLines={1} style={{ color: GOLD_SOFT }}>{w.nominee?.display_name}</Text>
                  ) : (
                    <Text variant="caption" tone="secondary">{c.nominees.length} nominees · sealed</Text>
                  )}
                </View>
                {w ? (
                  img ? <Image source={{ uri: img }} style={styles.thumb} contentFit="cover" /> : <Ionicons name="trophy" size={18} color={GOLD} />
                ) : (
                  <View style={styles.seal}><Ionicons name="mail-outline" size={15} color={GOLD} /></View>
                )}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
      <View style={[styles.top, { paddingTop: insets.top }]} pointerEvents="box-none">
        <TopBar mode="stack" transparent safeTop={false} title="" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.ink1000 },
  hero: { paddingHorizontal: space.x5, paddingBottom: space.x5, overflow: 'hidden', backgroundColor: '#000' },
  heroImg: { position: 'absolute', top: 0, left: 0, right: 0, width: '100%' },
  cta: { marginTop: space.x5, height: 52, borderRadius: radius.full, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  latest: { marginHorizontal: space.x4, marginTop: space.x4, height: 420, maxWidth: 960, width: '100%', alignSelf: 'center', borderRadius: radius.xl, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(217,178,95,0.6)', backgroundColor: palette.ink900 },
  latestBody: { position: 'absolute', left: space.x4, right: space.x4, bottom: space.x4 },
  justPill: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', backgroundColor: GOLD, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.full },
  justText: { fontFamily: fonts.bold, fontSize: 10, letterSpacing: 1, color: '#1A1205' },
  shareBtn: { flexDirection: 'row', gap: 6, alignItems: 'center', alignSelf: 'flex-start', marginTop: space.x3, paddingHorizontal: 14, height: 38, borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.35)' },
  list: { margin: space.x4, gap: space.x2, maxWidth: 960, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3, borderRadius: radius.lg, backgroundColor: palette.ink900, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.06)' },
  rowOpen: { borderColor: 'rgba(217,178,95,0.45)' },
  num: { width: 26, fontFamily: fonts.display, fontSize: 17, color: palette.gray500 },
  thumb: { width: 40, height: 52, borderRadius: 6 },
  seal: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(217,178,95,0.1)' },
  top: { position: 'absolute', top: 0, left: 0, right: 0 },
});
