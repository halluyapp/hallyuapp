import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { CreateSheet, CREATE_TYPES } from '../../components/create/CreateSheet';
import { Chip } from '../../components/ui/Chip';
import { Dialog } from '../../components/ui/Dialog';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TextField } from '../../components/ui/TextField';
import { useToast } from '../../components/ui/Toast';
import { colors, radius, space } from '../../constants/theme';
import { timeAgo } from '../../lib/format';
import { haptic, useApp } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';
import { CUT_TEMPLATES, type CutTemplate } from '../../lib/studio/catalogs';
import { buildProjectFromTemplate, buildStarterDemoProject } from '../../lib/studio/demoCut';
import {
  clearAutosaveSnapshot,
  deleteStudioDraft,
  duplicateStudioDraft,
  listStudioDrafts,
  loadAutosaveSnapshot,
  renameStudioDraft,
  type StudioDraft,
} from '../../lib/studio/drafts';
import { clipDurationMs, formatDuration, type StudioProject } from '../../lib/studio/project';
import { startStudioProject } from '../../lib/studio/session';
import { probeDurationMs, STILL_DURATION_MS } from '../../lib/studio/probe';
import { applyUserTemplate, deleteUserTemplate, listUserTemplates, type UserTemplate } from '../../lib/studio/userTemplates';
import * as ImagePicker from 'expo-image-picker';

const CHIP_EMOJI: Record<string, string> = {
  reaction: '😍',
  post: '📝',
  discussion: '💬',
  review: '⭐',
  recommendation: '👍',
  short: '🎬',
};

const TEMPLATE_CATS: ('All' | CutTemplate['category'])[] = ['All', 'Drama', 'Action', 'Music', 'Social'];

/**
 * Hallyu Cut Hub:
 * - Seasonal-aware New Cut hero (Record / Gallery / Try 3-Clip Starter Cut)
 * - Crash-recovery prompt when an unsaved autosave snapshot exists
 * - 20 editable templates grouped by Drama, Action, Music & Social
 * - Multi-draft Saved Cuts rail with rename, duplicate & delete actions
 * - Classic post-type doors preserved identically
 */
export default function StudioHub() {
  useSeasonal();
  const router = useRouter();
  const toast = useToast();
  const { state } = useApp();

  const [classic, setClassic] = useState(false);
  const [cutDrafts, setCutDrafts] = useState<StudioDraft[]>([]);
  const [autosave, setAutosave] = useState<{ project: StudioProject; savedAt: number } | null>(null);
  const [tplCat, setTplCat] = useState<'All' | CutTemplate['category']>('All');

  const [renameTarget, setRenameTarget] = useState<StudioDraft | null>(null);
  const [renameText, setRenameText] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StudioDraft | null>(null);

  const refreshDrafts = async () => {
    const [list, snap] = await Promise.all([listStudioDrafts(), loadAutosaveSnapshot()]);
    setCutDrafts(list);
    // Offer recovery if autosave is newer than the newest explicit save (or no saved draft matches its timestamp)
    const latestSaved = list[0]?.savedAt ?? 0;
    if (snap && snap.project.clips.length > 0 && snap.savedAt > latestSaved + 1500) {
      setAutosave(snap);
    } else {
      setAutosave(null);
    }
  };

  useEffect(() => {
    void refreshDrafts();
  }, []);

  const postDrafts = useMemo(() => [...state.drafts].sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? '')), [state.drafts]);
  const templates = useMemo(
    () => (tplCat === 'All' ? CUT_TEMPLATES : CUT_TEMPLATES.filter((t) => t.category === tplCat)),
    [tplCat],
  );

  const openCut = (mode: 'record' | 'gallery') => {
    haptic.light();
    router.push({ pathname: '/studio/capture', params: { mode } });
  };

  const launchStarterCut = () => {
    haptic.light();
    startStudioProject(buildStarterDemoProject());
    router.push('/studio/edit');
  };

  const launchTemplate = (tpl: CutTemplate) => {
    haptic.light();
    startStudioProject(buildProjectFromTemplate(tpl));
    toast.show({ message: `Loaded “${tpl.label}” template — swap clips or tweak anything`, tone: 'success' });
    router.push('/studio/edit');
  };

  const [myTemplates, setMyTemplates] = useState<UserTemplate[]>([]);
  const [fillingTpl, setFillingTpl] = useState(false);
  const [tplToDelete, setTplToDelete] = useState<UserTemplate | null>(null);
  useFocusEffect(
    React.useCallback(() => {
      void listUserTemplates().then(setMyTemplates);
    }, []),
  );

  // "Use template": pick your clips, they drop into the slots in order.
  const fillTemplate = async (t: UserTemplate) => {
    haptic.light();
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.show({ message: 'Photo library access is needed to use a template', tone: 'danger' });
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.All,
      allowsMultipleSelection: true,
      orderedSelection: true,
      selectionLimit: t.slots.length,
      quality: 1,
    });
    if (res.canceled || !res.assets?.length) return;
    setFillingTpl(true);
    try {
      const media = [];
      for (const a of res.assets) {
        const still = a.type === 'image';
        media.push({ uri: a.uri, still, durationMs: still ? STILL_DURATION_MS : await probeDurationMs(a.uri, false) });
      }
      startStudioProject(applyUserTemplate(t, media));
      toast.show({
        message: media.length < t.slots.length ? `Filled ${t.slots.length} slots with your ${media.length} clips (reused in order)` : `“${t.name}” ready with your clips`,
        tone: 'success',
      });
      router.push('/studio/edit');
    } catch (err) {
      toast.show({ message: (err as Error)?.message || 'Could not use this template', tone: 'danger' });
    } finally {
      setFillingTpl(false);
    }
  };

  const resumeCut = (d: StudioDraft) => {
    haptic.light();
    startStudioProject(d.project);
    router.push('/studio/edit');
  };

  const recoverAutosave = () => {
    if (!autosave) return;
    haptic.light();
    startStudioProject(autosave.project);
    setAutosave(null);
    router.push('/studio/edit');
  };

  const dismissAutosave = async () => {
    await clearAutosaveSnapshot();
    setAutosave(null);
  };

  const handleDuplicate = async (d: StudioDraft) => {
    await duplicateStudioDraft(d.id);
    await refreshDrafts();
    toast.show({ message: 'Draft duplicated', tone: 'success' });
  };

  const handleRenameConfirm = async () => {
    if (!renameTarget) return;
    await renameStudioDraft(renameTarget.id, renameText);
    setRenameTarget(null);
    await refreshDrafts();
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await deleteStudioDraft(deleteTarget.id);
    setDeleteTarget(null);
    await refreshDrafts();
    toast.show({ message: 'Cut draft deleted', tone: 'default' });
  };

  const draftDuration = (d: StudioDraft) => {
    const total = d.project.clips.reduce((sum, c) => sum + clipDurationMs(c), 0);
    return formatDuration(total);
  };

  return (
    <Screen
      header={
        <View style={styles.header}>
          <View style={styles.brand}>
            <View style={[styles.brandMark, { backgroundColor: colors.accentSoft, borderColor: colors.accent }]}>
              <Ionicons name="film-outline" size={18} color={colors.accent} />
            </View>
            <Text variant="titleLarge" style={styles.brandTitle}>
              Hallyu Cut
            </Text>
          </View>
          <Pressable
            onPress={() => {
              haptic.light();
              router.push('/drafts');
            }}
            style={styles.draftsBtn}
            accessibilityRole="button"
            accessibilityLabel="Post Drafts"
            hitSlop={8}
          >
            <Ionicons name="document-text-outline" size={16} color={colors.textSecondary} />
            <Text variant="label" tone="secondary">
              Post Drafts
            </Text>
          </Pressable>
        </View>
      }
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Crash Recovery Banner */}
        {autosave ? (
          <View style={[styles.recoveryCard, { borderColor: colors.accent }]}>
            <Ionicons name="refresh-circle" size={24} color={colors.accent} />
            <View style={{ flex: 1 }}>
              <Text variant="label">Recover unsaved edit?</Text>
              <Text variant="caption" tone="secondary" numberOfLines={1}>
                {autosave.project.name || 'Untitled Cut'} · {autosave.project.clips.length} clips · {timeAgo(new Date(autosave.savedAt).toISOString())}
              </Text>
            </View>
            <Pressable onPress={() => void dismissAutosave()} style={styles.recDismiss} accessibilityLabel="Dismiss recovery">
              <Text variant="caption" tone="tertiary">Discard</Text>
            </Pressable>
            <Pressable onPress={recoverAutosave} style={[styles.recResume, { backgroundColor: colors.accent }]} accessibilityLabel="Recover unsaved edit">
              <Text variant="caption" style={{ color: '#fff', fontWeight: '700' }}>Recover</Text>
            </Pressable>
          </View>
        ) : null}

        {/* Hero */}
        <View style={styles.heroWrap}>
          <LinearGradient
            colors={[colors.accentSoft, 'transparent']}
            locations={[0, 1]}
            style={styles.heroGlow}
            pointerEvents="none"
          />
          <View style={[styles.hero, { borderColor: colors.accentSoft }]}>
            <Text variant="titleLarge" style={styles.heroTitle}>
              New Cut
            </Text>
            <Text variant="bodySmall" tone="secondary" style={styles.heroSub}>
              Record clips, pull from your gallery, or test-drive a 3-clip starter timeline
            </Text>
            <View style={styles.heroActions}>
              <Pressable
                onPress={() => openCut('record')}
                style={({ pressed }) => [styles.heroBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                accessibilityRole="button"
                accessibilityLabel="Record"
              >
                <Ionicons name="videocam" size={17} color="#fff" />
                <Text variant="label" style={styles.heroBtnText}>Record</Text>
              </Pressable>
              <Pressable
                onPress={() => openCut('gallery')}
                style={({ pressed }) => [styles.heroBtn, pressed && { backgroundColor: 'rgba(255,255,255,0.14)' }]}
                accessibilityRole="button"
                accessibilityLabel="Gallery"
              >
                <Ionicons name="images" size={17} color="#fff" />
                <Text variant="label" style={styles.heroBtnText}>Gallery</Text>
              </Pressable>
            </View>
            <Pressable
              onPress={launchStarterCut}
              style={[styles.starterBtn, { borderColor: colors.accent, backgroundColor: colors.accent }]}
              accessibilityRole="button"
              accessibilityLabel="Load 3-Clip Starter Cut"
            >
              <Ionicons name="play-circle-outline" size={16} color="#fff" />
              <Text variant="label" style={{ color: '#fff', fontWeight: '700' }}>Try 3-Clip Starter Cut</Text>
            </Pressable>
          </View>
          <View style={[styles.heroCircle, { backgroundColor: colors.accent, shadowColor: colors.accent }]} pointerEvents="none">
            <Ionicons name="color-filter-outline" size={26} color="#fff" />
          </View>
        </View>

        {/* All Saved Cuts Multi-Draft Rail */}
        {cutDrafts.length ? (
          <>
            <Text variant="titleSmall" style={styles.section}>
              Saved Cuts ({cutDrafts.length})
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftRail}>
              {cutDrafts.map((d) => (
                <View key={d.id} style={styles.cutCard}>
                  <Pressable
                    onPress={() => resumeCut(d)}
                    accessibilityRole="button"
                    accessibilityLabel={`Continue cut ${d.project.name ?? 'Untitled Cut'}, ${draftDuration(d)}`}
                  >
                    <View style={styles.cutThumb}>
                      {d.thumb ? (
                        <Image source={{ uri: d.thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <View style={styles.cutThumbFallback}>
                          <Ionicons name="film-outline" size={26} color={colors.textTertiary} />
                        </View>
                      )}
                      <View style={styles.durationBadge}>
                        <Text variant="caption" style={styles.durationText}>{draftDuration(d)}</Text>
                      </View>
                    </View>
                    <View style={styles.cutMeta}>
                      <Text variant="bodySmall" numberOfLines={1} style={styles.cutName}>
                        {d.project.name ?? 'Untitled Cut'}
                      </Text>
                      <Ionicons name="play" size={15} color={colors.accent} />
                    </View>
                    <Text variant="caption" tone="tertiary">
                      {d.project.clips.length} clips · {timeAgo(new Date(d.savedAt).toISOString())}
                    </Text>
                  </Pressable>
                  <View style={styles.cardActions}>
                    <Pressable
                      onPress={() => {
                        setRenameTarget(d);
                        setRenameText(d.project.name ?? '');
                      }}
                      hitSlop={6}
                      accessibilityLabel={`Rename ${d.project.name ?? 'cut'}`}
                    >
                      <Ionicons name="pencil-outline" size={14} color={colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleDuplicate(d)}
                      hitSlop={6}
                      accessibilityLabel={`Duplicate ${d.project.name ?? 'cut'}`}
                    >
                      <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
                    </Pressable>
                    <Pressable
                      onPress={() => setDeleteTarget(d)}
                      hitSlop={6}
                      accessibilityLabel={`Delete ${d.project.name ?? 'cut'}`}
                    >
                      <Ionicons name="trash-outline" size={14} color={colors.danger} />
                    </Pressable>
                  </View>
                </View>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* My templates — saved from your own edits */}
        {myTemplates.length ? (
          <>
            <Text variant="titleSmall" style={styles.section}>
              My templates ({myTemplates.length})
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftRail}>
              {myTemplates.map((t) => (
                <Pressable
                  key={t.id}
                  onPress={() => void fillTemplate(t)}
                  onLongPress={() => setTplToDelete(t)}
                  disabled={fillingTpl}
                  style={({ pressed }) => [styles.tplCard, pressed && { opacity: 0.9 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`Use template ${t.name}`}
                  accessibilityHint="Pick your clips to drop them into this edit. Long-press to delete."
                >
                  <View style={styles.tplHeader}>
                    <View style={[styles.tplBadge, { backgroundColor: colors.accentSoft }]}>
                      <Text variant="caption" style={{ color: colors.accent, fontWeight: '700' }}>Mine</Text>
                    </View>
                    <Ionicons name="albums-outline" size={15} color={colors.accent} />
                  </View>
                  <Text variant="label" numberOfLines={1}>{t.name}</Text>
                  <Text variant="caption" tone="secondary" numberOfLines={2}>
                    {t.slots.length} {t.slots.length === 1 ? 'clip' : 'clips'} · {formatDuration(t.totalMs)}
                  </Text>
                  <Text variant="caption" tone="accent" style={{ marginTop: 'auto', fontWeight: '700' }}>
                    Use template
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}

        {/* 20 Editable Templates */}
        <Text variant="titleSmall" style={styles.section}>
          Templates ({templates.length})
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.catRow}>
          {TEMPLATE_CATS.map((c) => (
            <Chip key={c} label={c} selected={tplCat === c} onPress={() => setTplCat(c)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftRail}>
          {templates.map((t) => (
            <Pressable
              key={t.id}
              onPress={() => launchTemplate(t)}
              style={({ pressed }) => [styles.tplCard, pressed && { opacity: 0.9 }]}
              accessibilityRole="button"
              accessibilityLabel={`Use template ${t.label}`}
            >
              <View style={styles.tplHeader}>
                <View style={[styles.tplBadge, { backgroundColor: colors.accentSoft }]}>
                  <Text variant="caption" style={{ color: colors.accent, fontWeight: '700' }}>{t.category}</Text>
                </View>
                <Ionicons name={t.icon as keyof typeof Ionicons.glyphMap} size={15} color={colors.accent} />
              </View>
              <Text variant="label" numberOfLines={1}>{t.label}</Text>
              <Text variant="caption" tone="secondary" numberOfLines={2}>{t.blurb}</Text>
              <Text variant="caption" tone="tertiary" style={{ marginTop: 'auto' }}>
                3 starter clips · Editable
              </Text>
            </Pressable>
          ))}
        </ScrollView>

        {/* Classic post doors */}
        <Text variant="titleSmall" style={styles.section}>
          Start a post
        </Text>
        <View style={styles.chips}>
          {CREATE_TYPES.map((t) => (
            <Pressable
              key={t.type}
              onPress={() => {
                haptic.light();
                setClassic(true);
              }}
              style={({ pressed }) => [styles.chip, pressed && { backgroundColor: colors.surface3 }]}
              accessibilityRole="button"
              accessibilityLabel={t.label}
              accessibilityHint={t.hint}
            >
              <Text style={styles.chipEmoji}>{CHIP_EMOJI[t.type] ?? '✨'}</Text>
              <Text variant="caption" tone="secondary">{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Post drafts */}
        {postDrafts.length ? (
          <>
            <Text variant="titleSmall" style={styles.section}>
              Post Drafts
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.draftRail}>
              {postDrafts.slice(0, 6).map((d) => {
                const preview = d.title || d.verdict || d.body || (d.images.length ? `${d.images.length} image${d.images.length > 1 ? 's' : ''}` : 'Empty draft');
                return (
                  <Pressable
                    key={d.id}
                    onPress={() => {
                      haptic.light();
                      router.push({ pathname: '/create/[type]', params: { type: d.type, draftId: d.id } });
                    }}
                    style={({ pressed }) => [styles.cutCard, pressed && { opacity: 0.9 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.type} draft: ${preview}`}
                  >
                    <View style={styles.cutThumb}>
                      {d.images[0] ? (
                        <Image source={{ uri: d.images[0] }} style={StyleSheet.absoluteFill} contentFit="cover" />
                      ) : (
                        <View style={styles.cutThumbFallback}>
                          <Ionicons name="create-outline" size={24} color={colors.textTertiary} />
                        </View>
                      )}
                    </View>
                    <View style={styles.cutMeta}>
                      <Text variant="bodySmall" numberOfLines={1} style={styles.cutName}>{preview}</Text>
                      <Ionicons name="play" size={15} color={colors.accent} />
                    </View>
                    <Text variant="caption" tone="tertiary">{d.type} · {timeAgo(d.updatedAt)}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </>
        ) : null}
      </ScrollView>

      <CreateSheet visible={classic} onClose={() => setClassic(false)} />

      <Dialog
        visible={Boolean(renameTarget)}
        title="Rename Cut Draft"
        onCancel={() => setRenameTarget(null)}
        onConfirm={() => void handleRenameConfirm()}
        confirmLabel="Save"
      >
        <TextField value={renameText} onChangeText={setRenameText} placeholder="Cut title" label="Draft Name" maxLength={40} />
      </Dialog>

      <Dialog
        visible={Boolean(tplToDelete)}
        title="Delete template?"
        onCancel={() => setTplToDelete(null)}
        onConfirm={() => {
          const t = tplToDelete;
          setTplToDelete(null);
          if (!t) return;
          void deleteUserTemplate(t.id).then(() => listUserTemplates().then(setMyTemplates));
        }}
        confirmLabel="Delete"
      >
        <Text variant="bodySmall" tone="secondary">Delete “{tplToDelete?.name}” from this device? Edits you already made with it stay.</Text>
      </Dialog>

      <Dialog
        visible={Boolean(deleteTarget)}
        title="Delete Saved Cut?"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteConfirm()}
        confirmLabel="Delete"
      >
        <Text variant="bodySmall" tone="secondary">
          Delete “{deleteTarget?.project.name || 'Untitled Cut'}” from this device? This cannot be undone.
        </Text>
      </Dialog>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  brandMark: {
    width: 34,
    height: 34,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandTitle: { fontWeight: '800' },
  draftsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.full,
    backgroundColor: colors.glass,
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  content: { paddingHorizontal: space.x4, paddingBottom: space.x8, gap: space.x2 },
  recoveryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.x3,
    marginTop: space.x2,
  },
  recDismiss: { paddingHorizontal: space.x2, paddingVertical: space.x1 },
  recResume: { paddingHorizontal: space.x3, paddingVertical: space.x2, borderRadius: radius.full },
  heroWrap: { marginTop: space.x4, marginBottom: space.x2 },
  heroGlow: {
    position: 'absolute',
    left: -space.x4,
    right: -space.x4,
    top: -space.x6,
    height: 190,
    borderRadius: radius.xl,
  },
  hero: {
    marginTop: space.x5,
    borderRadius: radius.xl,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    paddingVertical: space.x6,
    paddingHorizontal: space.x5,
    alignItems: 'center',
    gap: space.x2,
  },
  heroCircle: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#0A0A0C',
    shadowOpacity: 0.6,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  heroTitle: { fontWeight: '800', marginTop: space.x3 },
  heroSub: { textAlign: 'center', maxWidth: 320 },
  heroActions: { flexDirection: 'row', gap: space.x3, marginTop: space.x3 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    minWidth: 124,
    paddingHorizontal: space.x5,
    paddingVertical: space.x3,
    borderRadius: radius.full,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: colors.glassBorder,
  },
  heroBtnText: { color: '#fff' },
  starterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginTop: space.x2,
    paddingHorizontal: space.x4,
    paddingVertical: space.x2,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  section: { marginTop: space.x4, fontWeight: '700' },
  catRow: { gap: space.x2, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  chipEmoji: { fontSize: 14 },
  draftRail: { gap: space.x3, paddingVertical: space.x2, paddingRight: space.x4 },
  cutCard: {
    width: 172,
    backgroundColor: colors.surface1,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x2,
    gap: space.x1,
  },
  cutThumb: {
    width: '100%',
    height: 98,
    borderRadius: radius.sm,
    overflow: 'hidden',
    backgroundColor: colors.surface2,
    justifyContent: 'flex-end',
  },
  cutThumbFallback: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  durationBadge: {
    position: 'absolute',
    right: 6,
    bottom: 6,
    backgroundColor: 'rgba(10,10,12,0.8)',
    borderRadius: radius.xs,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  durationText: { color: '#fff', fontSize: 11, fontWeight: '700' },
  cutMeta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2, marginTop: 2 },
  cutName: { flex: 1, fontWeight: '600' },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: space.x3,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: colors.borderSubtle,
  },
  tplCard: {
    width: 196,
    minHeight: 118,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x3,
    gap: 5,
  },
  tplHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tplBadge: { borderRadius: radius.xs, paddingHorizontal: 6, paddingVertical: 2 },
});
