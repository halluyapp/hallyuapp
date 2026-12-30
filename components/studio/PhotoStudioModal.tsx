import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';
import { colors, fonts, radius, space } from '../../constants/theme';
import { haptic } from '../../lib/hooks';
import { Button } from '../ui/Button';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

export type StudioFilterId = 'original' | 'kdrama_warm' | 'seoul_noir' | 'pastel_romance' | 'vintage' | 'cinema';
export type StudioAspectId = '4:5' | '1:1' | '16:9' | '9:16';
export type StudioTextStyleId = 'kdrama_sub' | 'editorial' | 'impact';
export type StudioTextPos = 'top' | 'center' | 'bottom';

interface FilterPreset {
  id: StudioFilterId;
  label: string;
  swatch: string;
  tintOverlay?: readonly [string, string];
  letterbox?: boolean;
  frameBorder?: string;
}

const FILTERS: readonly FilterPreset[] = [
  { id: 'original', label: 'Original', swatch: '#2E2E36' },
  { id: 'kdrama_warm', label: 'K-Drama Warm', swatch: '#D97706', tintOverlay: ['rgba(245,158,11,0.18)', 'rgba(120,53,15,0.28)'] },
  { id: 'seoul_noir', label: 'Seoul Noir', swatch: '#3B82F6', tintOverlay: ['rgba(15,23,42,0.34)', 'rgba(2,6,23,0.48)'] },
  { id: 'pastel_romance', label: 'Pastel', swatch: '#F472B6', tintOverlay: ['rgba(251,113,133,0.22)', 'rgba(192,132,252,0.2)'] },
  { id: 'vintage', label: 'Vintage', swatch: '#B45309', tintOverlay: ['rgba(180,83,9,0.26)', 'rgba(28,25,23,0.34)'], frameBorder: 'rgba(253,230,138,0.45)' },
  { id: 'cinema', label: 'Cinema 16:9', swatch: '#111116', tintOverlay: ['rgba(0,0,0,0.16)', 'rgba(0,0,0,0.26)'], letterbox: true },
] as const;

const ASPECTS: readonly { id: StudioAspectId; ratio: number }[] = [
  { id: '4:5', ratio: 4 / 5 },
  { id: '1:1', ratio: 1 },
  { id: '16:9', ratio: 16 / 9 },
  { id: '9:16', ratio: 9 / 16 },
] as const;

interface PhotoStudioModalProps {
  visible: boolean;
  imageUri: string | null;
  dramaStampLabel?: string;
  onClose: () => void;
  onSave: (editedUri: string) => void;
}

/**
 * Hallyu Studio v1 — full-screen photo studio with K-Drama mood filters, iconic yellow
 * subtitle overlays, aspect presets, drama/episode stamps, and real baked PNG export.
 */
export function PhotoStudioModal({ visible, imageUri, dramaStampLabel, onClose, onSave }: PhotoStudioModalProps) {
  const toast = useToast();
  const canvasRef = useRef<ComponentRef<typeof View>>(null);

  const [filterId, setFilterId] = useState<StudioFilterId>('original');
  const [aspectId, setAspectId] = useState<StudioAspectId>('4:5');
  const [overlayText, setOverlayText] = useState('');
  const [textStyleId, setTextStyleId] = useState<StudioTextStyleId>('kdrama_sub');
  const [textPos, setTextPos] = useState<StudioTextPos>('bottom');
  const [showStamp, setShowStamp] = useState(Boolean(dramaStampLabel));
  const [saving, setSaving] = useState(false);

  const activeFilter = FILTERS.find((f) => f.id === filterId) ?? FILTERS[0]!;
  const activeAspect = ASPECTS.find((a) => a.id === aspectId) ?? ASPECTS[0]!;

  const handleSave = async () => {
    if (!imageUri || !canvasRef.current || saving) return;
    setSaving(true);
    try {
      if (Platform.OS === 'web') {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const h2c = require('html2canvas');
        const html2canvas = (h2c.default ?? h2c) as typeof import('html2canvas').default;
        const canvas = await html2canvas(canvasRef.current as unknown as HTMLElement, {
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#000000',
          scale: 2,
          logging: false,
        });
        const dataUri = canvas.toDataURL('image/png');
        haptic.success();
        onSave(dataUri);
        onClose();
      } else {
        const uri = await captureRef(canvasRef, { format: 'png', quality: 0.95, result: 'tmpfile' });
        haptic.success();
        onSave(uri);
        onClose();
      }
    } catch (err) {
      toast.show({
        message: err instanceof Error ? err.message : 'Could not render edited photo',
        tone: 'danger',
      });
    } finally {
      setSaving(false);
    }
  };

  const resetAll = () => {
    haptic.select();
    setFilterId('original');
    setAspectId('4:5');
    setOverlayText('');
    setTextStyleId('kdrama_sub');
    setTextPos('bottom');
    setShowStamp(Boolean(dramaStampLabel));
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.root}>
        {/* Top Bar */}
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel="Cancel studio edit">
            <Ionicons name="close" size={22} color={colors.textPrimary} />
          </Pressable>
          <View style={{ alignItems: 'center' }}>
            <Text variant="titleSmall">Hallyu Studio</Text>
            <Text variant="caption" tone="tertiary">Filters · Subtitles · Stamps</Text>
          </View>
          <Button label={saving ? 'Saving…' : 'Apply'} size="sm" loading={saving} onPress={() => void handleSave()} />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* Interactive Live Canvas */}
          <View style={styles.stageWrap}>
            <View
              ref={canvasRef}
              collapsable={false}
              style={[
                styles.canvasFrame,
                { aspectRatio: activeAspect.ratio },
                activeFilter.frameBorder ? { borderColor: activeFilter.frameBorder, borderWidth: 3 } : null,
              ]}
            >
              {imageUri ? (
                <ExpoImage source={{ uri: imageUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              ) : (
                <LinearGradient colors={['#24141D', '#101017', '#060609']} style={StyleSheet.absoluteFill} />
              )}

              {/* Mood Filter Color Grade */}
              {activeFilter.tintOverlay ? (
                <LinearGradient
                  colors={activeFilter.tintOverlay}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                  pointerEvents="none"
                />
              ) : null}

              {/* Cinema Letterbox Bars */}
              {activeFilter.letterbox ? (
                <>
                  <View style={styles.letterboxTop} pointerEvents="none" />
                  <View style={styles.letterboxBottom} pointerEvents="none" />
                </>
              ) : null}

              {/* Drama / Episode Translucent Stamp */}
              {showStamp ? (
                <View style={styles.stampBadge}>
                  <View style={styles.stampDot} />
                  <Text style={styles.stampText} numberOfLines={1}>
                    {dramaStampLabel || 'HALLYU STUDIO'}
                  </Text>
                </View>
              ) : null}

              {/* Text / K-Drama Subtitle Overlay */}
              {overlayText.trim() ? (
                <View
                  style={[
                    styles.textOverlayAnchor,
                    textPos === 'top'
                      ? styles.posTop
                      : textPos === 'center'
                        ? styles.posCenter
                        : styles.posBottom,
                  ]}
                  pointerEvents="none"
                >
                  <View style={textStyleId === 'kdrama_sub' ? styles.kdramaSubBox : styles.editorialBox}>
                    <Text
                      style={[
                        textStyleId === 'kdrama_sub'
                          ? styles.kdramaSubText
                          : textStyleId === 'impact'
                            ? styles.impactText
                            : styles.editorialText,
                      ]}
                    >
                      {overlayText}
                    </Text>
                  </View>
                </View>
              ) : null}
            </View>
          </View>

          {/* Controls Deck */}
          <View style={styles.deck}>
            {/* 1. Mood Filters */}
            <View style={styles.controlGroup}>
              <View style={styles.groupHeader}>
                <Text variant="overline">Mood Filter</Text>
                <Pressable onPress={resetAll} hitSlop={8} accessibilityRole="button" accessibilityLabel="Reset studio settings">
                  <Text variant="caption" tone="accent">Reset</Text>
                </Pressable>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {FILTERS.map((f) => {
                  const on = f.id === filterId;
                  return (
                    <Pressable
                      key={f.id}
                      onPress={() => {
                        haptic.select();
                        setFilterId(f.id);
                      }}
                      style={[styles.filterBtn, on && styles.filterBtnActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                      accessibilityLabel={`${f.label} filter`}
                    >
                      <View style={[styles.swatch, { backgroundColor: f.swatch }]} />
                      <Text variant="caption" style={{ color: on ? colors.textPrimary : colors.textSecondary, fontFamily: on ? fonts.bold : fonts.medium }}>
                        {f.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>

            {/* 2. Text / K-Drama Subtitle Overlay */}
            <View style={styles.controlGroup}>
              <Text variant="overline">Subtitle / Caption Overlay</Text>
              <TextInput
                value={overlayText}
                onChangeText={(t) => setOverlayText(t.slice(0, 120))}
                placeholder="Type a K-Drama subtitle or scene quote…"
                placeholderTextColor={colors.textTertiary}
                style={styles.textInput}
                selectionColor={colors.accent}
                keyboardAppearance="dark"
                accessibilityLabel="Overlay text"
              />
              <View style={styles.inlineBtnRow}>
                {(
                  [
                    { id: 'kdrama_sub', label: 'Yellow Sub' },
                    { id: 'editorial', label: 'Editorial' },
                    { id: 'impact', label: 'Bold Title' },
                  ] as const
                ).map((s) => {
                  const on = textStyleId === s.id;
                  return (
                    <Pressable
                      key={s.id}
                      onPress={() => {
                        haptic.select();
                        setTextStyleId(s.id);
                      }}
                      style={[styles.segBtn, on && styles.segBtnActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <Text variant="caption" style={{ color: on ? colors.textPrimary : colors.textSecondary, fontFamily: on ? fonts.bold : fonts.medium }}>
                        {s.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              <View style={styles.inlineBtnRow}>
                {(['top', 'center', 'bottom'] as const).map((pos) => {
                  const on = textPos === pos;
                  return (
                    <Pressable
                      key={pos}
                      onPress={() => {
                        haptic.select();
                        setTextPos(pos);
                      }}
                      style={[styles.segBtn, on && styles.segBtnActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <Text variant="caption" style={{ color: on ? colors.textPrimary : colors.textSecondary, textTransform: 'capitalize' }}>
                        {pos}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* 3. Frame Aspect & Drama Stamp */}
            <View style={styles.controlGroup}>
              <Text variant="overline">Frame & Stamp</Text>
              <View style={styles.inlineBtnRow}>
                {ASPECTS.map((a) => {
                  const on = a.id === aspectId;
                  return (
                    <Pressable
                      key={a.id}
                      onPress={() => {
                        haptic.select();
                        setAspectId(a.id);
                      }}
                      style={[styles.segBtn, on && styles.segBtnActive]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: on }}
                    >
                      <Text variant="caption" style={{ color: on ? colors.textPrimary : colors.textSecondary, fontFamily: on ? fonts.bold : fonts.medium }}>
                        {a.id}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  onPress={() => {
                    haptic.select();
                    setShowStamp((v) => !v);
                  }}
                  style={[styles.segBtn, showStamp && styles.segBtnActive]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: showStamp }}
                >
                  <Ionicons name={showStamp ? 'bookmark' : 'bookmark-outline'} size={13} color={showStamp ? colors.accent : colors.textSecondary} />
                  <Text variant="caption" style={{ color: showStamp ? colors.textPrimary : colors.textSecondary }}>
                    Stamp
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x4,
    paddingVertical: space.x3,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.borderSubtle,
  },
  headerBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface1,
  },
  body: {
    padding: space.x4,
    paddingBottom: space.x12,
    gap: space.x5,
    maxWidth: 680,
    width: '100%',
    alignSelf: 'center',
  },
  stageWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#070709',
    borderRadius: radius.lg,
    padding: space.x3,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  canvasFrame: {
    width: '100%',
    maxWidth: 360,
    maxHeight: 420,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#000',
    position: 'relative',
  },
  letterboxTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '11%',
    backgroundColor: '#000',
  },
  letterboxBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '11%',
    backgroundColor: '#000',
  },
  stampBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(0,0,0,0.62)',
    maxWidth: '75%',
  },
  stampDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  stampText: {
    color: '#FFFFFF',
    fontFamily: fonts.bold,
    fontSize: 11,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  textOverlayAnchor: {
    position: 'absolute',
    left: 14,
    right: 14,
    alignItems: 'center',
  },
  posTop: { top: 44 },
  posCenter: { top: '42%' },
  posBottom: { bottom: 26 },
  kdramaSubBox: {
    backgroundColor: 'rgba(0,0,0,0.68)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  kdramaSubText: {
    color: '#FDE047',
    fontFamily: fonts.bold,
    fontSize: 16,
    lineHeight: 22,
    textAlign: 'center',
  },
  editorialBox: {
    backgroundColor: 'rgba(0,0,0,0.44)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  editorialText: {
    color: '#FFFFFF',
    fontFamily: fonts.semibold,
    fontSize: 17,
    lineHeight: 23,
    textAlign: 'center',
  },
  impactText: {
    color: '#FFFFFF',
    fontFamily: fonts.extrabold,
    fontSize: 20,
    lineHeight: 25,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    textAlign: 'center',
  },
  deck: {
    gap: space.x4,
  },
  controlGroup: {
    gap: space.x2,
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  filterBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.surface2,
  },
  swatch: {
    width: 14,
    height: 14,
    borderRadius: 7,
  },
  textInput: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: colors.textPrimary,
    fontFamily: fonts.medium,
    fontSize: 15,
  },
  inlineBtnRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  segBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  segBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.surface3,
  },
});
