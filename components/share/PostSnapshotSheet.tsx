import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import React, { useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { colors, fonts, radius, space } from '../../constants/theme';
import { recordPostShare } from '../../lib/api/features';
import { extractOstFromBody } from '../../lib/api/ost';
import { compact } from '../../lib/format';
import { haptic } from '../../lib/hooks';
import type { Drama, Post, User } from '../../lib/model';
import { VerificationSeal } from '../recognition/VerificationSeal';
import { Avatar } from '../ui/Avatar';
import { Button } from '../ui/Button';
import { Poster } from '../ui/Poster';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { useToast } from '../ui/Toast';

export interface PostSnapshotSheetProps {
  visible: boolean;
  onClose: () => void;
  post: Post;
  author?: User;
  drama?: Drama;
}

type CardThemeKey = 'obsidian' | 'crimson' | 'editorial';

interface CardTheme {
  key: CardThemeKey;
  label: string;
  gradient: readonly [string, string, string];
  canvasBg: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  surface: string;
  border: string;
}

const CARD_THEMES: CardTheme[] = [
  {
    key: 'obsidian',
    label: 'Obsidian',
    gradient: ['#16151C', '#0C0C10', '#060608'],
    canvasBg: '#060608',
    textPrimary: '#F5F5F7',
    textSecondary: '#B5B5C0',
    textTertiary: '#7A7A85',
    surface: 'rgba(255,255,255,0.05)',
    border: 'rgba(255,255,255,0.11)',
  },
  {
    key: 'crimson',
    label: 'Cinema',
    gradient: ['#2B0E1A', '#130A11', '#070609'],
    canvasBg: '#070609',
    textPrimary: '#FAF8FA',
    textSecondary: '#C8B8C0',
    textTertiary: '#917C87',
    surface: 'rgba(255,255,255,0.06)',
    border: 'rgba(225,29,72,0.28)',
  },
  {
    key: 'editorial',
    label: 'Paper',
    gradient: ['#F9F8F6', '#F4F2EE', '#EFECE6'],
    canvasBg: '#EFECE6',
    textPrimary: '#121216',
    textSecondary: '#474752',
    textTertiary: '#767683',
    surface: 'rgba(18,18,22,0.05)',
    border: 'rgba(18,18,22,0.12)',
  },
];

export function formatSnapshotDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function validUri(v: unknown): v is string {
  return typeof v === 'string' && /^(https?:|file:|data:|blob:)/.test(v);
}

/**
 * "Save as image": renders the post as a sleek, X-style branded snapshot card with theme choices,
 * multi-image & video-poster support, poll preview, and one-tap PNG download / photo-library save.
 */
export function PostSnapshotSheet({ visible, onClose, post, author, drama }: PostSnapshotSheetProps) {
  const toast = useToast();
  const cardRef = useRef<View>(null);
  const [busy, setBusy] = useState(false);
  const [themeKey, setThemeKey] = useState<CardThemeKey>('obsidian');
  const theme = CARD_THEMES.find((t) => t.key === themeKey) ?? CARD_THEMES[0];

  const photos = useMemo(
    () => (post.images ?? []).filter(validUri).slice(0, 4),
    [post.images],
  );
  const videoPoster = validUri(post.video?.poster) ? post.video!.poster : null;
  const heading = post.title || post.verdict;
  const { textWithoutOst: cleanSnapshotBody, ost: snapshotOst } = useMemo(
    () => extractOstFromBody(post.body),
    [post.body],
  );
  const reactionTotal = useMemo(
    () => Object.values(post.reactions ?? {}).reduce((sum, n) => sum + (n || 0), 0),
    [post.reactions],
  );

  const save = async () => {
    if (!cardRef.current || busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const h2c = require('html2canvas');
        const html2canvas = (h2c.default ?? h2c) as typeof import('html2canvas').default;
        const scale = Math.min(3, Math.max(2, window.devicePixelRatio || 2));
        let canvas: HTMLCanvasElement;
        try {
          canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
            useCORS: true,
            allowTaint: false,
            backgroundColor: theme.canvasBg,
            scale,
            logging: false,
          });
        } catch {
          // Fallback if a cross-origin image refuses CORS headers: re-capture cleanly without tainted nodes.
          canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
            useCORS: true,
            backgroundColor: theme.canvasBg,
            scale,
            logging: false,
            ignoreElements: (el) => el.tagName === 'IMG',
          });
        }
        const dataUri = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUri;
        a.download = `hallyu-${author?.handle ?? 'post'}-${post.id.slice(0, 8)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast.show({ message: 'Post snapshot downloaded', icon: 'download-outline', tone: 'success' });
      } else {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (!perm.granted) throw new Error('Allow photo access to save images.');
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
        await MediaLibrary.saveToLibraryAsync(uri);
        toast.show({ message: 'Saved snapshot to your photos', icon: 'images-outline', tone: 'success' });
      }
      haptic.success();
      void recordPostShare(post.id, 'save_image').catch(() => {});
      onClose();
    } catch (err) {
      toast.show({ message: err instanceof Error ? err.message : 'Could not save the image', tone: 'danger' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Save post as image" subtitle="Ready to share anywhere">
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <View style={styles.container}>
        {/* Theme selector */}
        <View style={styles.themeRow} accessibilityRole="tablist">
          {CARD_THEMES.map((item) => {
            const active = item.key === themeKey;
            return (
              <Pressable
                key={item.key}
                onPress={() => {
                  haptic.select();
                  setThemeKey(item.key);
                }}
                accessibilityRole="tab"
                accessibilityLabel={`${item.label} theme`}
                accessibilityState={{ selected: active }}
                style={[styles.themeBtn, active ? styles.themeBtnActive : null]}
              >
                <View style={[styles.themeSwatch, { backgroundColor: item.gradient[0], borderColor: item.border }]} />
                <Text variant="label" tone={active ? 'primary' : 'secondary'}>
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Exportable card */}
        <View ref={cardRef} collapsable={false} style={[styles.canvas, { backgroundColor: theme.canvasBg, borderColor: theme.border }]}>
          <LinearGradient colors={theme.gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
            <View style={styles.authorRow}>
              <Avatar uri={author?.avatarUrl} name={author?.displayName ?? 'Member'} size="md" />
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Text variant="label" numberOfLines={1} style={{ fontFamily: fonts.bold, color: theme.textPrimary, fontSize: 15 }}>
                    {author?.displayName ?? 'Hallyu member'}
                  </Text>
                  <VerificationSeal tier={author?.verificationTier} verified={author?.verified} size={14} />
                </View>
                <Text variant="caption" numberOfLines={1} style={{ color: theme.textTertiary }}>
                  @{author?.handle ?? 'member'}
                </Text>
              </View>
              {post.rating ? (
                <View style={styles.rating}>
                  <Ionicons name="star" size={13} color={colors.warm} />
                  <Text variant="label" style={{ color: colors.warm }} numeric>
                    {post.rating.toFixed(1)}/10
                  </Text>
                </View>
              ) : null}
            </View>

            {heading ? (
              <Text variant="title" style={{ fontFamily: fonts.bold, color: theme.textPrimary, fontSize: 19, lineHeight: 25 }}>
                {heading}
              </Text>
            ) : null}

            {cleanSnapshotBody ? (
              <Text
                variant="body"
                style={[
                  styles.body,
                  cleanSnapshotBody.length > 700 ? styles.bodyLong : null,
                  { color: theme.textPrimary, fontFamily: fonts.medium },
                ]}
              >
                {cleanSnapshotBody}
              </Text>
            ) : null}

            {snapshotOst ? (
              <View style={[styles.dramaRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Ionicons name="musical-notes" size={16} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1} style={{ color: theme.textPrimary }}>
                    {snapshotOst.title}
                  </Text>
                  <Text variant="caption" numberOfLines={1} style={{ color: theme.textTertiary }}>
                    {snapshotOst.artist} · OST
                  </Text>
                </View>
              </View>
            ) : null}

            {photos.length === 1 ? (
              <ExpoImage source={{ uri: photos[0] }} style={styles.imageSingle} contentFit="cover" />
            ) : photos.length > 1 ? (
              <View style={styles.imageGrid}>
                {photos.map((uri, idx) => (
                  <ExpoImage key={`${uri}-${idx}`} source={{ uri }} style={styles.imageTile} contentFit="cover" />
                ))}
              </View>
            ) : videoPoster ? (
              <View style={styles.videoWrap}>
                <ExpoImage source={{ uri: videoPoster }} style={styles.imageSingle} contentFit="cover" />
                <View style={styles.videoPlayBadge}>
                  <Ionicons name="play" size={18} color="#fff" />
                </View>
              </View>
            ) : null}

            {post.poll ? (
              <View style={[styles.pollBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Text variant="label" style={{ color: theme.textPrimary, marginBottom: 4 }}>
                  {post.poll.question}
                </Text>
                {post.poll.options.slice(0, 4).map((opt, i) => {
                  const total = post.poll?.totalVotes || 0;
                  const votes = post.poll?.counts?.[i] ?? 0;
                  const pct = total > 0 ? Math.round((votes / total) * 100) : 0;
                  return (
                    <View key={`${opt}-${i}`} style={styles.pollRow}>
                      <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: theme.textSecondary }}>
                        {opt}
                      </Text>
                      {total > 0 ? (
                        <Text variant="caption" style={{ color: theme.textTertiary }} numeric>
                          {pct}%
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            ) : null}

            {drama ? (
              <View style={[styles.dramaRow, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                <Poster drama={drama} width={44} rounded={radius.xs} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1} style={{ color: theme.textPrimary }}>
                    {drama.title}
                  </Text>
                  <Text variant="caption" style={{ color: theme.textTertiary }}>
                    {drama.year}
                    {drama.rating ? ` · ★ ${drama.rating.toFixed(1)}` : ''}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={[styles.footer, { borderTopColor: theme.border }]}>
              <View style={{ gap: 2 }}>
                <Text variant="caption" style={{ color: theme.textTertiary }}>
                  {formatSnapshotDate(post.createdAt)}
                </Text>
                {reactionTotal > 0 || post.commentCount > 0 ? (
                  <Text variant="caption" style={{ color: theme.textSecondary }} numeric>
                    {[
                      reactionTotal > 0
                        ? `${compact(reactionTotal)} ${reactionTotal === 1 ? 'reaction' : 'reactions'}`
                        : null,
                      post.commentCount > 0
                        ? `${compact(post.commentCount)} ${post.commentCount === 1 ? 'reply' : 'replies'}`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                ) : null}
              </View>
              <View style={styles.brand}>
                <Text variant="overline" style={{ color: theme.textPrimary, letterSpacing: 1.6, fontFamily: fonts.extrabold }}>
                  HALLYU
                </Text>
                <View style={styles.brandDot} />
              </View>
            </View>
          </LinearGradient>
        </View>

        <Button
          label={busy ? 'Rendering image…' : Platform.OS === 'web' ? 'Download PNG image' : 'Save to photo library'}
          icon="download-outline"
          loading={busy}
          block
          onPress={() => void save()}
        />
        </View>
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingBottom: space.x2,
    alignItems: 'center',
  },
  container: {
    width: '100%',
    maxWidth: 500,
    gap: space.x4,
  },
  themeRow: {
    flexDirection: 'row',
    gap: space.x2,
    backgroundColor: colors.surface1,
    padding: 4,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  themeBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.sm,
    paddingHorizontal: space.x2,
  },
  themeBtnActive: {
    backgroundColor: colors.surface3,
  },
  themeSwatch: {
    width: 12,
    height: 12,
    borderRadius: 6,
    borderWidth: 1,
  },
  canvas: {
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: 1,
  },
  card: { padding: space.x5, gap: space.x3 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  body: { fontSize: 16, lineHeight: 24 },
  bodyLong: { fontSize: 14.5, lineHeight: 22 },
  imageSingle: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  imageGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  imageTile: { width: '48.5%', aspectRatio: 4 / 3, borderRadius: radius.sm },
  videoWrap: { position: 'relative' },
  videoPlayBadge: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pollBox: {
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  pollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.x2,
  },
  dramaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.x1,
    paddingTop: space.x3,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  brandDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent },
});
