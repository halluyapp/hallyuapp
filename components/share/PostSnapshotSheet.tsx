import { Ionicons } from '@expo/vector-icons';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as MediaLibrary from 'expo-media-library';
import React, { useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { colors, fonts, radius, space } from '../../constants/theme';
import { recordPostShare } from '../../lib/api/features';
import { haptic } from '../../lib/hooks';
import type { Drama, Post, User } from '../../lib/model';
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

function postedOn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { hour: 'numeric', minute: '2-digit', month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * "Save as image": renders the post as a clean, branded card and saves a picture of it —
 * to the photo library on phones, or as a PNG download on the web.
 */
export function PostSnapshotSheet({ visible, onClose, post, author, drama }: PostSnapshotSheetProps) {
  const toast = useToast();
  const cardRef = useRef<View>(null);
  const [busy, setBusy] = useState(false);
  const image = post.images?.find((i): i is string => typeof i === 'string' && /^(https?:|file:|data:|blob:)/.test(i));
  const heading = post.title || post.verdict;

  const save = async () => {
    if (!cardRef.current || busy) return;
    setBusy(true);
    try {
      if (Platform.OS === 'web') {
        // html2canvas directly so remote photos load with CORS and the canvas can be exported.
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const h2c = require('html2canvas');
        const html2canvas = (h2c.default ?? h2c) as typeof import('html2canvas').default;
        const canvas = await html2canvas(cardRef.current as unknown as HTMLElement, {
          useCORS: true,
          backgroundColor: '#050507',
          scale: Math.min(3, Math.max(2, window.devicePixelRatio || 2)),
          logging: false,
        });
        const dataUri = canvas.toDataURL('image/png');
        const a = document.createElement('a');
        a.href = dataUri;
        a.download = `hallyu-${author?.handle ?? 'post'}-${post.id.slice(0, 8)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        toast.show({ message: 'Image downloaded', icon: 'download-outline', tone: 'success' });
      } else {
        const perm = await MediaLibrary.requestPermissionsAsync(true);
        if (!perm.granted) throw new Error('Allow photo access to save images.');
        const uri = await captureRef(cardRef, { format: 'png', quality: 1, result: 'tmpfile' });
        await MediaLibrary.saveToLibraryAsync(uri);
        toast.show({ message: 'Saved to your photos', icon: 'images-outline', tone: 'success' });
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
    <Sheet visible={visible} onClose={onClose} title="Save as image">
      <View style={{ gap: space.x4 }}>
        <View ref={cardRef} collapsable={false} style={styles.canvas}>
          <LinearGradient colors={['#17121F', '#0B0B10', '#050507']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.card}>
            <View style={styles.authorRow}>
              <Avatar uri={author?.avatarUrl} name={author?.displayName ?? 'Member'} size="md" />
              <View style={{ flex: 1 }}>
                <Text variant="label" numberOfLines={1} style={{ fontFamily: fonts.bold }}>
                  {author?.displayName ?? 'Hallyu member'}
                </Text>
                <Text variant="caption" tone="tertiary" numberOfLines={1}>
                  @{author?.handle ?? 'member'}
                </Text>
              </View>
              {post.rating ? (
                <View style={styles.rating}>
                  <Ionicons name="star" size={12} color={colors.warm} />
                  <Text variant="label" style={{ color: colors.warm }}>
                    {post.rating.toFixed(1)}
                  </Text>
                </View>
              ) : null}
            </View>

            {heading ? (
              <Text variant="title" style={{ fontFamily: fonts.bold }}>
                {heading}
              </Text>
            ) : null}
            {post.body ? (
              <Text variant="body" style={styles.body} numberOfLines={14}>
                {post.body}
              </Text>
            ) : null}

            {image ? (
              <ExpoImage source={{ uri: image }} style={styles.image} contentFit="cover" />
            ) : drama ? (
              <View style={styles.dramaRow}>
                <Poster drama={drama} width={52} rounded={radius.xs} />
                <View style={{ flex: 1 }}>
                  <Text variant="label" numberOfLines={1}>
                    {drama.title}
                  </Text>
                  <Text variant="caption" tone="tertiary">
                    {drama.year}
                  </Text>
                </View>
              </View>
            ) : null}

            <View style={styles.footer}>
              <Text variant="caption" tone="tertiary">
                {postedOn(post.createdAt)}
              </Text>
              <View style={styles.brand}>
                <View style={styles.brandDot} />
                <Text variant="overline" style={{ color: colors.textPrimary, letterSpacing: 1.4 }}>
                  HALLYU
                </Text>
              </View>
            </View>
          </LinearGradient>
        </View>

        <Button label={busy ? 'Saving…' : Platform.OS === 'web' ? 'Download image' : 'Save to photos'} icon="download-outline" loading={busy} onPress={() => void save()} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  canvas: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#050507' },
  card: { padding: space.x5, gap: space.x3 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3 },
  rating: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  body: { fontSize: 16, lineHeight: 23, color: colors.textPrimary },
  image: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.md },
  dramaRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3, padding: space.x3, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.05)' },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.x2, paddingTop: space.x3, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  brandDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});
