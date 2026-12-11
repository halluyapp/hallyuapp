/**
 * SCENE 05 — CREATING A POST.
 * The real Create hub (six doors) → the real composer (type row, body, media, drama tag)
 * → the real publish progress stages → back to the feed where the post lands.
 * All simulated: no publish pipeline, no storage upload, no backend mutation.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useRef } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../../constants/theme';
import { CREATE_TYPES } from '../../create/CreateSheet';
import { Poster } from '../../ui/Poster';
import { Text } from '../../ui/Text';
import { TopBar, Wordmark } from '../../ui/TopBar';
import { COMPOSED_POST_TEXT, DEMO_ART, DEMO_POSTS, DemoPost, dramaById, userByHandle } from '../demoData';
import { easeOutCubic, progress } from '../tourScript';
import { useTourClock, useTourFrame } from '../tourClock';
import { CueRing, DemoTabBar, PressFlash, TourToast, useTypedText, cueWindow } from '../ui/bits';
import { DemoPostCard } from '../ui/DemoPostCard';

const BODY = COMPOSED_POST_TEXT;
const PHOTOS = [DEMO_ART.postArt1, DEMO_ART.postArt2, DEMO_ART.goblin, DEMO_ART.glory];

export function SceneCreatePost() {
  const { on, getLocalMs, reduceMotion } = useTourClock();
  const local = getLocalMs();

  const sheetPhase = local < 2_400;
  const composerPhase = local >= 2_400 && local < 15_000;
  const feedPhase = local >= 15_000;

  const sheetUp = useRef(new Animated.Value(0)).current;
  const screenIn = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;
  useTourFrame((t) => {
    sheetUp.setValue(easeOutCubic(progress(t, 100, 700)));
    screenIn.setValue(easeOutCubic(progress(t, 2_400, 2_800)));
    if (!reduceMotion) spin.setValue((t * 0.36) % 360);
    if (reduceMotion) {
      sheetUp.setValue(t >= 100 ? 1 : 0);
      screenIn.setValue(t >= 2_400 ? 1 : 0);
    }
  });

  const body = useTypedText(BODY, 3_000, 8_400);
  const photoPicked = on('pick-photo');
  const tagged = on('tagged');
  const loading = on('stage-upload') || on('stage-publish') || on('stage-confirm');
  const stage = on('stage-confirm') ? 'Confirming' : on('stage-publish') ? 'Publishing' : on('stage-upload') ? 'Uploading' : null;

  const tapPick = cueWindow(local, 1_800, 900);
  const tapPhoto = cueWindow(local, 10_200, 900);
  const tapPublish = cueWindow(local, 12_800, 900);

  const publishedPost: DemoPost = {
    id: 'demo-new-post',
    type: 'post',
    authorId: 'demo-mina',
    createdAt: new Date().toISOString(),
    body: BODY,
    spoiler: 'none',
    context: { dramaId: 'crash-landing-on-you', season: 1, episode: 12 },
    images: photoPicked ? [DEMO_ART.postArt1] : undefined,
    hashtags: ['kdrama', 'episode12'],
    mentions: [],
    reactions: { loved: 6, cried: 0, screamed: 2, swooned: 1, laughed: 4, furious: 0 },
    commentCount: 3,
    saveCount: 2,
    shareCount: 1,
  };

  return (
    <View style={styles.root}>
      {/* ── Create hub sheet ─────────────────────────────────────────── */}
      {sheetPhase ? (
        <>
          <View style={styles.behind} />
          <DemoTabBar active="home" createFlash={tapPick} />
          <Animated.View style={[styles.sheet, { transform: [{ translateY: sheetUp.interpolate({ inputRange: [0, 1], outputRange: [560, 0] }) }] }]}>
            <View style={styles.grabber} />
            <Text variant="title">Create</Text>
            <Text variant="caption" tone="secondary" style={{ marginTop: 2, marginBottom: space.x3 }}>
              What kind of post is this?
            </Text>

            <View style={styles.pollBanner}>
              <Ionicons name="stats-chart-outline" size={18} color={colors.accentText} />
              <View style={{ flex: 1 }}>
                <Text variant="label">Run a quick poll</Text>
                <Text variant="caption" tone="secondary">Two choices, live results in your feed</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
            </View>

            {CREATE_TYPES.map((t) => (
              <View key={t.type}>
                {t.type === 'post' ? <CueRing show={tapPick} /> : null}
                <PressFlash show={t.type === 'post' && tapPick} style={t.type === 'post' ? undefined : styles.hiddenFlash}>
                  <View style={styles.typeRow}>
                    <View style={styles.typeIcon}>
                      <Ionicons name={t.icon} size={19} color={colors.accentText} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text variant="titleSmall">{t.label}</Text>
                      <Text variant="caption" tone="secondary">{t.hint}</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
                  </View>
                </PressFlash>
              </View>
            ))}
          </Animated.View>
        </>
      ) : null}

      {/* ── Composer ─────────────────────────────────────────────────── */}
      {composerPhase ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { opacity: screenIn, transform: [{ translateX: screenIn.interpolate({ inputRange: [0, 1], outputRange: [80, 0] }) }] }]}>
          <TopBar
            mode="stack"
            title="Post"
            right={
              <View>
                <CueRing show={tapPublish} />
                <PressFlash show={tapPublish}>
                  <View style={[styles.postBtn, (!body || loading) && styles.postBtnOff]}>
                    <Text variant="label" style={{ color: !body || loading ? colors.textTertiary : colors.onAccent }}>
                      Post
                    </Text>
                  </View>
                </PressFlash>
              </View>
            }
          />

          <View style={styles.composer}>
            {/* Type row */}
            <View style={styles.typeChips}>
              {CREATE_TYPES.slice(0, 5).map((t) => (
                <View key={t.type} style={[styles.typeChip, t.type === 'post' && styles.typeChipOn]}>
                  <Ionicons name={t.icon} size={13} color={t.type === 'post' ? colors.onAccent : colors.textSecondary} />
                  <Text variant="caption" style={{ color: t.type === 'post' ? colors.onAccent : colors.textSecondary, fontFamily: 'Pretendard-SemiBold' }}>
                    {t.label}
                  </Text>
                </View>
              ))}
            </View>

            {/* Body */}
            <View style={styles.textarea}>
              <Text variant="body" style={{ color: body ? colors.textPrimary : colors.textTertiary }}>
                {body || 'What’s on your mind? Tag a drama so fans of the show find it.'}
                {body && local < 8_400 ? <Text style={{ color: colors.accent }}>|</Text> : null}
              </Text>
            </View>

            {/* Attached media */}
            {photoPicked ? (
              <Animated.View style={styles.attachRow}>
                <Image source={DEMO_ART.postArt1} style={styles.attachThumb} contentFit="cover" />
                <View style={{ flex: 1 }}>
                  <Text variant="label">1 photo attached</Text>
                  <Text variant="caption" tone="secondary">Tap to edit in Hallyu Studio</Text>
                </View>
                <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
              </Animated.View>
            ) : null}

            {/* Drama / episode tag */}
            {tagged ? (
              <View style={styles.tagRow}>
                <Poster drama={dramaById('crash-landing-on-you')} width={30} rounded={4} />
                <View style={{ flex: 1 }}>
                  <Text variant="caption" tone="secondary">Posting about</Text>
                  <Text variant="label" numberOfLines={1}>Crash Landing on You · Ep 12</Text>
                </View>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              </View>
            ) : null}

            {/* Composer toolbar */}
            <View style={styles.toolbar}>
              <View>
                <CueRing show={cueWindow(local, 8_800, 900)} />
                <View style={styles.toolBtn}>
                  <Ionicons name="image-outline" size={20} color={colors.textSecondary} />
                </View>
              </View>
              <View style={styles.toolBtn}>
                <Ionicons name="videocam-outline" size={20} color={colors.textSecondary} />
              </View>
              <View>
                <CueRing show={cueWindow(local, 11_400, 900)} />
                <View style={styles.toolBtn}>
                  <Ionicons name="pricetag-outline" size={20} color={colors.textSecondary} />
                </View>
              </View>
              <View style={styles.toolBtn}>
                <Ionicons name="list-outline" size={20} color={colors.textSecondary} />
              </View>
              <View style={{ flex: 1 }} />
              <Text variant="caption" tone="tertiary" numeric>
                {body.length}/5000
              </Text>
            </View>
          </View>

          {/* Media picker sheet */}
          {on('picker') && !photoPicked ? (
            <Animated.View style={styles.pickerSheet}>
              <View style={styles.grabber} />
              <Text variant="titleSmall" style={{ marginBottom: space.x3 }}>Select photo</Text>
              <View style={styles.photoGrid}>
                {PHOTOS.map((src, i) => (
                  <View key={i}>
                    {i === 0 ? <CueRing show={tapPhoto} /> : null}
                    <Image source={src} style={[styles.photoCell, i === 0 && tapPhoto && { opacity: 0.7 }]} contentFit="cover" />
                  </View>
                ))}
              </View>
              <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: space.x3 }}>
                Recent · Camera · Albums
              </Text>
            </Animated.View>
          ) : null}

          {/* Publish progress (real stage vocabulary) */}
          {loading ? (
            <View style={styles.progressOverlay}>
              <View style={styles.progressCard}>
                <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 360], outputRange: ['0deg', '360deg'] }) }], marginBottom: space.x2 }}>
                  <Ionicons name="sync-outline" size={26} color={colors.accentText} />
                </Animated.View>
                <Text variant="titleSmall">{stage}</Text>
                <Text variant="caption" tone="secondary">Attaching drama · Uploading media · Confirming</Text>
                <View style={styles.stagePips}>
                  {['Uploading', 'Publishing', 'Confirming'].map((s, i) => {
                    const reached = stage === 'Confirming' ? i <= 2 : stage === 'Publishing' ? i <= 1 : stage === 'Uploading' ? i <= 0 : false;
                    return <View key={s} style={[styles.pip, reached && styles.pipOn]} />;
                  })}
                </View>
              </View>
            </View>
          ) : null}
        </Animated.View>
      ) : null}

      {/* ── Back to the feed with the published post ─────────────────── */}
      {feedPhase ? (
        <Animated.View style={[StyleSheet.absoluteFill, styles.screen, { opacity: screenIn.interpolate({ inputRange: [0, 1], outputRange: [0, 1] }) }]}>
          <TopBar mode="root" center={<Wordmark />} />
          <View style={styles.feedList}>
            <DemoPostCard
              post={publishedPost}
              author={userByHandle('mina')}
              drama={dramaById('crash-landing-on-you')}
              enterRise
            />
            <DemoPostCard post={DEMO_POSTS[0]!} author={userByHandle('soojin')} drama={dramaById('crash-landing-on-you')} />
          </View>
          <DemoTabBar active="home" />
          <TourToast show={on('done')} text="Posted to your feed" />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas, overflow: 'hidden' },
  screen: { backgroundColor: colors.canvas },
  behind: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface2,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    paddingHorizontal: space.margin,
    paddingTop: space.x2,
    paddingBottom: space.x6,
  },
  grabber: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.borderStrong, alignSelf: 'center', marginBottom: space.x3 },
  pollBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.accentSoft,
    borderRadius: radius.md,
    padding: space.x3,
    marginBottom: space.x3,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.35)',
  },
  typeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    paddingVertical: space.x3,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  hiddenFlash: { opacity: 1 },
  typeIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composer: { paddingHorizontal: space.margin, paddingTop: space.x3, gap: space.x4, flex: 1 },
  typeChips: { flexDirection: 'row', gap: space.x2, flexWrap: 'wrap' },
  typeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  typeChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  textarea: {
    minHeight: 140,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    padding: space.x3,
  },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    padding: space.x2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  attachThumb: { width: 46, height: 46, borderRadius: radius.sm },
  tagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    padding: space.x3,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: space.x3, marginTop: 'auto', paddingBottom: space.x4 },
  toolBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  postBtn: { paddingHorizontal: 16, height: 34, borderRadius: radius.md, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  postBtnOff: { backgroundColor: colors.surface3 },
  pickerSheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.surface2,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: space.margin,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  photoCell: { width: 74, height: 74, borderRadius: radius.sm, backgroundColor: colors.surface3 },
  progressOverlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.62)', alignItems: 'center', justifyContent: 'center' },
  progressCard: {
    backgroundColor: colors.surface2,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x6,
    alignItems: 'center',
    gap: space.x2,
    minWidth: 240,
  },
  stagePips: { flexDirection: 'row', gap: 6, marginTop: space.x3 },
  pip: { width: 22, height: 4, borderRadius: 2, backgroundColor: colors.surface3 },
  pipOn: { backgroundColor: colors.accent },
  feedList: { paddingHorizontal: space.margin, paddingTop: space.x2, flex: 1 },
});
