import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { colors, radius, space } from '../../constants/theme';
import { Text } from '../ui/Text';

export type ExportPhase = 'export' | 'upload' | 'insert' | 'attach' | 'verify';

interface Props {
  visible: boolean;
  phase: ExportPhase;
  /** 0..1 progress of the current heavy phase (export or upload). */
  fraction: number;
  title: string;
  /** "1080p · 28 seconds" style note under the completed export step. */
  exportNote?: string | null;
  bytesSent?: number | null;
  bytesTotal?: number | null;
  etaSec?: number | null;
  onCancel: () => void;
}

const STEPS: { key: ExportPhase; label: string }[] = [
  { key: 'export', label: 'Exporting timeline' },
  { key: 'upload', label: 'Uploading your video' },
  { key: 'insert', label: 'Creating your post' },
  { key: 'attach', label: 'Attaching your file' },
  { key: 'verify', label: 'Confirming with the server' },
];

const RING = 150;
const CIRC = Math.PI * (RING - 14);

const fmtMb = (bytes: number) => `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

/**
 * The "Export and Publish" progress card from the locked mockup: ring progress,
 * stage line, the five-step checklist with connectors, Cancel + keep-open note.
 */
export function ExportProgress({ visible, phase, fraction, title, exportNote, bytesSent, bytesTotal, etaSec, onCancel }: Props) {
  if (!visible) return null;
  const activeIndex = STEPS.findIndex((s) => s.key === phase);
  const pct = Math.round(Math.max(0, Math.min(1, fraction)) * 100);

  const sub =
    bytesSent != null && bytesTotal != null
      ? `${fmtMb(bytesSent)} of ${fmtMb(bytesTotal)}${etaSec != null ? ` · ${etaSec}s left` : ''}`
      : exportNote ?? null;

  return (
    <View style={styles.scrim} accessibilityViewIsModal>
      <Text variant="overline" style={styles.overline}>
        Export and publish
      </Text>

      <View style={styles.card}>
        {/* Ring */}
        <View style={styles.ringWrap}>
          <Svg width={RING} height={RING}>
            <Circle cx={RING / 2} cy={RING / 2} r={(RING - 14) / 2} stroke="rgba(225,29,72,0.22)" strokeWidth={12} fill="none" />
            <Circle
              cx={RING / 2}
              cy={RING / 2}
              r={(RING - 14) / 2}
              stroke={colors.accent}
              strokeWidth={12}
              fill="none"
              strokeLinecap="round"
              strokeDasharray={`${CIRC}`}
              strokeDashoffset={`${CIRC * (1 - Math.max(0, Math.min(1, fraction)))}`}
              transform={`rotate(-90 ${RING / 2} ${RING / 2})`}
            />
          </Svg>
          <View style={styles.ringCenter}>
            <Text variant="display" style={styles.pct}>
              {pct}%
            </Text>
          </View>
        </View>

        <Text variant="titleSmall" style={styles.stageTitle}>
          {title}
        </Text>
        {sub ? (
          <Text variant="caption" tone="secondary" align="center">
            {sub}
          </Text>
        ) : null}

        {/* Steps */}
        <View style={styles.steps}>
          {STEPS.map((s, i) => {
            const state = i < activeIndex ? 'done' : i === activeIndex ? 'active' : 'todo';
            const stepSub = state === 'done' && s.key === 'export' ? exportNote : state === 'active' && s.key === 'upload' && bytesSent != null && bytesTotal != null ? sub : null;
            return (
              <View key={s.key} style={styles.stepWrap}>
                <View style={styles.stepRow}>
                  <View style={styles.iconCol}>
                    {state === 'done' ? (
                      <Ionicons name="checkmark-circle" size={20} color={colors.success} />
                    ) : state === 'active' ? (
                      <View style={styles.activeDot}>
                        <Ionicons name="pulse" size={12} color="#fff" />
                      </View>
                    ) : (
                      <View style={styles.todoDot} />
                    )}
                    {i < STEPS.length - 1 ? <View style={[styles.connector, state === 'done' ? styles.connectorDone : null]} /> : null}
                  </View>
                  <View style={styles.stepBody}>
                    <Text variant="body" tone={state === 'todo' ? 'tertiary' : 'primary'}>
                      {s.label}
                    </Text>
                    {stepSub && stepSub !== sub ? (
                      <Text variant="caption" tone="secondary">
                        {stepSub}
                      </Text>
                    ) : null}
                    {state === 'done' && s.key === 'export' && exportNote ? (
                      <Text variant="caption" tone="secondary">
                        {exportNote}
                      </Text>
                    ) : null}
                  </View>
                </View>
              </View>
            );
          })}
        </View>

        <Pressable onPress={onCancel} style={styles.cancelBtn} accessibilityRole="button" accessibilityLabel="Cancel export">
          <Text variant="label">Cancel</Text>
        </Pressable>
        <Text variant="caption" tone="tertiary" style={styles.footnote}>
          Keep Hallyu open while we finish
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.78)',
    zIndex: 60,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.x5,
  },
  overline: {
    color: 'rgba(255,255,255,0.55)',
    letterSpacing: 3,
    fontWeight: '800',
    marginBottom: space.x4,
    textTransform: 'uppercase',
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: 'rgba(24,24,28,0.94)',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.xl,
    padding: space.x5,
    alignItems: 'center',
    gap: space.x2,
  },
  ringWrap: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center', marginVertical: space.x2 },
  ringCenter: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  pct: { color: '#fff', fontWeight: '800' },
  stageTitle: { textAlign: 'center', marginTop: space.x2 },
  steps: { alignSelf: 'stretch', marginTop: space.x4, gap: 0 },
  stepWrap: {},
  stepRow: { flexDirection: 'row', gap: space.x3 },
  iconCol: { alignItems: 'center', width: 22 },
  activeDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  todoDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: colors.textTertiary, marginTop: 1 },
  connector: { width: 2, flex: 1, minHeight: 18, backgroundColor: colors.surface3, marginVertical: 2 },
  connectorDone: { backgroundColor: colors.success },
  stepBody: { flex: 1, paddingBottom: space.x3, gap: 1 },
  cancelBtn: {
    marginTop: space.x3,
    paddingHorizontal: space.x6,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    borderWidth: 1.5,
    borderColor: colors.borderStrong,
    backgroundColor: colors.surface2,
  },
  footnote: { marginTop: space.x2 },
});
