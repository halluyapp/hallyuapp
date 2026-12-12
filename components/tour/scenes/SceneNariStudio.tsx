/**
 * SCENE 10 — NARI AND HALLYU STUDIO.
 * First the real @Nari chat presentation (question → thinking → streamed answer),
 * then the real Hallyu Studio photo editor (filters, K-Drama subtitle, drama stamp,
 * simulated export). Both use the existing Hallyu surfaces — no invented AI interface.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { NARI_MODELS } from '../../../lib/api/aiGateway';
import { ThinkingIndicator } from '../../nari/ThinkingIndicator';
import { Text } from '../../ui/Text';
import { TopBar } from '../../ui/TopBar';
import { NARI_ANSWER, NARI_QUESTION, STUDIO_SUBTITLE, DEMO_ART } from '../demoData';
import { easeOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, cueWindow, useTypedText } from '../ui/bits';

/** Guarded: an empty model list must not crash the scene (module-scope access used to). */
const MODEL_LABEL = NARI_MODELS[0]?.label ?? 'Hallyu AI';

const FILTERS = [
  { id: 'original', label: 'Original', swatch: '#2E2E36' },
  { id: 'kdrama_warm', label: 'K-Drama Warm', swatch: '#D97706' },
  { id: 'seoul_noir', label: 'Seoul Noir', swatch: '#3B82F6' },
  { id: 'pastel', label: 'Pastel', swatch: '#F472B6' },
  { id: 'vintage', label: 'Vintage', swatch: '#B45309' },
  { id: 'cinema', label: 'Cinema 16:9', swatch: '#111116' },
];

export function SceneNariStudio() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const nariPhase = local < 10_800;
  const studioPhase = local >= 10_800;

  const answer = useTypedText(NARI_ANSWER, 4_200, 9_900);
  const subtitle = useTypedText(STUDIO_SUBTITLE, 12_400, 14_200);

  const studioUp = useRef(new Animated.Value(0)).current;
  const exporting = useRef(new Animated.Value(0)).current;
  useTourFrame((t) => {
    studioUp.setValue(easeOutCubic(progress(t, 10_800, 11_300)));
    if (!reduceMotion) exporting.setValue((t * 0.4) % 360);
    if (reduceMotion) studioUp.setValue(t >= 10_800 ? 1 : 0);
  });

  const warmOn = on('filter');
  const exportingOn = on('export') && !on('saved');
  const tapExport = cueWindow(local, 15_200, 900);

  return (
    <View style={styles.root}>
      {/* ── @Nari chat ──────────────────────────────────────────────── */}
      {nariPhase ? (
        <View style={StyleSheet.absoluteFill}>
          <TopBar
            mode="stack"
            title="Nari"
            subtitle={`${MODEL_LABEL} · real-time streaming`}
            left={<Ionicons name="menu" size={20} color={colors.textPrimary} style={{ marginLeft: space.x3 }} />}
            right={
              <View style={styles.headerRight}>
                <Ionicons name="create-outline" size={17} color={colors.textPrimary} />
                <View style={styles.modelChip}>
                  <Ionicons name="sparkles" size={11} color={colors.accent} />
                  <Text variant="caption" style={{ color: colors.accent, fontFamily: 'Pretendard-Bold', fontSize: 11 }}>
                    {MODEL_LABEL}
                  </Text>
                </View>
              </View>
            }
          />

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.nariThread}>
            <View style={styles.userMsg}>
              <Text variant="body">{NARI_QUESTION}</Text>
            </View>

            {on('thinking') && !on('answer') ? (
              <View style={styles.nariMsg}>
                <ThinkingIndicator label="Nari is thinking" />
              </View>
            ) : null}

            {on('answer') ? (
              <View style={styles.nariMsg}>
                <View style={styles.nariHead}>
                  <View style={styles.nariOrb}>
                    <Ionicons name="sparkles" size={13} color={colors.accentText} />
                  </View>
                  <Text variant="label" tone="accent">Nari</Text>
                </View>
                <Text variant="body" style={{ color: colors.textPrimary }}>
                  {answer}
                  {local < 9_900 ? <Text style={{ color: colors.accent }}>▌</Text> : null}
                </Text>
                <View style={styles.nariActions}>
                  <Ionicons name="copy-outline" size={15} color={colors.textTertiary} />
                  <Ionicons name="refresh-outline" size={15} color={colors.textTertiary} />
                  <Ionicons name="thumbs-up-outline" size={15} color={colors.textTertiary} />
                </View>
              </View>
            ) : null}
          </ScrollView>

          <View style={styles.nariComposer}>
            <View style={styles.composerInput}>
              <Text variant="body" tone="tertiary" style={{ flex: 1 }}>Message Nari</Text>
              <Ionicons name="mic-outline" size={18} color={colors.textTertiary} />
            </View>
            <View style={styles.sendBtn}>
              <Ionicons name="arrow-up" size={18} color={colors.textTertiary} />
            </View>
          </View>
          <Text variant="caption" tone="tertiary" align="center" style={{ paddingBottom: space.x2 }}>
            Nari can make mistakes. Check important info.
          </Text>
        </View>
      ) : null}

      {/* ── Hallyu Studio ───────────────────────────────────────────── */}
      {studioPhase ? (
        <Animated.View
          style={[
            StyleSheet.absoluteFill,
            styles.studio,
            {
              opacity: studioUp,
              transform: [{ translateY: studioUp.interpolate({ inputRange: [0, 1], outputRange: [220, 0] }) }],
            },
          ]}
        >
          <View style={styles.studioHead}>
            <View>
              <Text variant="title">Hallyu Studio</Text>
              <Text variant="caption" tone="tertiary">Filters · Subtitles · Stamps</Text>
            </View>
            <View style={styles.studioClose}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </View>
          </View>

          {/* Canvas */}
          <View style={styles.canvas}>
            <Image source={DEMO_ART.postArt1} style={StyleSheet.absoluteFill} contentFit="cover" />
            {/* K-Drama Warm tint overlay */}
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFillObject, { backgroundColor: 'rgba(245,158,11,0.18)', opacity: warmOn ? 1 : 0 }]}
            />
            {/* Drama stamp */}
            {on('stamp') ? (
              <View style={styles.stamp}>
                <View style={styles.stampDot} />
                <Text style={styles.stampText}>CRASH LANDING · EP 12</Text>
              </View>
            ) : null}
            {/* Yellow K-Drama subtitle overlay */}
            {subtitle ? (
              <View style={styles.subtitleBar}>
                <Text style={styles.subtitleText}>{subtitle}</Text>
              </View>
            ) : null}
          </View>

          {/* Filter chips */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {FILTERS.map((f) => {
              const sel = f.id === 'kdrama_warm' ? warmOn : false;
              return (
                <View key={f.id} style={[styles.filterChip, sel && styles.filterChipOn]}>
                  <View style={[styles.swatch, { backgroundColor: f.swatch }]} />
                  <Text variant="caption" style={{ color: sel ? colors.textPrimary : colors.textSecondary, fontFamily: 'Pretendard-SemiBold' }}>
                    {f.label}
                  </Text>
                </View>
              );
            })}
          </ScrollView>

          {/* Subtitle overlay controls */}
          <View style={styles.subRow}>
            <View style={styles.subField}>
              <Text variant="body" numberOfLines={1} style={{ color: subtitle ? '#FDE047' : colors.textTertiary, flex: 1 }}>
                {subtitle || 'Type a K-Drama subtitle or scene quote…'}
              </Text>
            </View>
            <View style={styles.aspectChip}>
              <Text variant="caption" tone="secondary">4:5</Text>
            </View>
          </View>

          {/* Export */}
          <View style={styles.exportRow}>
            <View style={{ flex: 1 }}>
              <CueRing show={tapExport} />
              <View style={[styles.exportBtn, exportingOn && styles.exportBtnBusy]}>
                {exportingOn ? (
                  <Animated.View style={{ transform: [{ rotate: exporting.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }] }}>
                    <Ionicons name="sync-outline" size={17} color={colors.onAccent} />
                  </Animated.View>
                ) : (
                  <Ionicons name="download-outline" size={17} color={colors.onAccent} />
                )}
                <Text variant="button" style={{ color: colors.onAccent }}>
                  {on('saved') ? 'Saved' : exportingOn ? 'Exporting…' : 'Export to Photos'}
                </Text>
              </View>
            </View>
          </View>

          {on('saved') ? (
            <Animated.View style={styles.savedToast}>
              <Ionicons name="checkmark-circle" size={15} color={colors.success} />
              <Text variant="label">Saved to your photos</Text>
            </Animated.View>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modelChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accentSoft,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  nariThread: { paddingHorizontal: space.margin, gap: space.x3, paddingBottom: space.x4 },
  userMsg: {
    alignSelf: 'flex-end',
    maxWidth: '86%',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.4)',
    borderRadius: 16,
    borderBottomRightRadius: 6,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
  },
  nariMsg: {
    alignSelf: 'flex-start',
    maxWidth: '92%',
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: 16,
    borderBottomLeftRadius: 6,
    paddingHorizontal: space.x3,
    paddingVertical: space.x3,
    gap: 8,
  },
  nariHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  nariOrb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.accentSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nariActions: { flexDirection: 'row', gap: space.x4, paddingTop: 2 },
  nariComposer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.margin,
    paddingTop: space.x2,
  },
  composerInput: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    minHeight: 44,
    backgroundColor: colors.surface1,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.x4,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studio: { backgroundColor: colors.canvas, paddingTop: space.x4 },
  studioHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.margin,
    marginBottom: space.x3,
  },
  studioClose: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  canvas: {
    marginHorizontal: space.margin,
    height: 300,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    justifyContent: 'space-between',
  },
  stamp: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    margin: space.x3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  stampDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
  stampText: { color: '#F5F5F7', fontFamily: 'Pretendard-Bold', fontSize: 10.5, letterSpacing: 0.8 },
  subtitleBar: {
    marginHorizontal: space.x4,
    marginBottom: space.x4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignSelf: 'center',
    maxWidth: '92%',
  },
  subtitleText: { color: '#FDE047', fontFamily: 'Pretendard-Bold', fontSize: 14, lineHeight: 19, textAlign: 'center' },
  filterRow: { gap: space.x2, paddingHorizontal: space.margin, paddingVertical: space.x3 },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  filterChipOn: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  swatch: { width: 14, height: 14, borderRadius: 7, borderWidth: 1, borderColor: 'rgba(255,255,255,0.25)' },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: space.x2, paddingHorizontal: space.margin },
  subField: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    paddingHorizontal: space.x3,
    justifyContent: 'center',
  },
  aspectChip: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  exportRow: { flexDirection: 'row', paddingHorizontal: space.margin, marginTop: space.x4 },
  exportBtn: {
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  exportBtnBusy: { backgroundColor: colors.accentPressed },
  savedToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: space.margin,
    marginTop: space.x3,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: 'rgba(52,211,153,0.4)',
    borderRadius: radius.md,
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    justifyContent: 'center',
  },
});
