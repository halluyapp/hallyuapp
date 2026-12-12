import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/ui/Button';
import { Screen } from '../components/ui/Screen';
import { Text } from '../components/ui/Text';
import { TopBar } from '../components/ui/TopBar';
import { colors, radius, space } from '../constants/theme';
import { useAuth } from '../lib/auth';
import { useApp } from '../lib/hooks';

interface ShelfLink {
  href: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  body: string;
  count?: number;
  unit?: string;
  tint: string;
}

/**
 * Library — one way in to every personal shelf: the diary, the watchlist, books, saved posts,
 * collections and drafts. Each shelf keeps its own screen. This page only joins them.
 */
export default function Library() {
  const router = useRouter();
  const auth = useAuth();
  const { state } = useApp();
  const drafts = state.drafts.length;
  const saves = state.saves.length;

  const header = <TopBar mode="stack" title="Library" onBack={() => router.back()} subtitle="Everything you keep" />;

  if (auth.status !== 'signedIn') {
    return (
      <Screen header={header}>
        <View style={styles.guest}>
          <View style={styles.mark}>
            <Ionicons name="library-outline" size={28} color={colors.textPrimary} />
          </View>
          <Text variant="headline" align="center" style={{ marginTop: space.x4 }}>
            Your library
          </Text>
          <Text variant="body" tone="secondary" align="center" style={{ marginTop: space.x2 }}>
            Sign in to keep a diary, a watchlist, a book shelf and saved posts. All of it stays private to you.
          </Text>
          <View style={{ gap: space.x2, marginTop: space.x6, width: '100%' }}>
            <Button label="Create account" size="lg" block onPress={() => router.push('/(auth)/sign-up')} />
            <Button label="Sign in" variant="secondary" size="lg" block onPress={() => router.push('/(auth)/sign-in')} />
          </View>
        </View>
      </Screen>
    );
  }

  const groups: { title: string; links: ShelfLink[] }[] = [
    {
      title: 'Watching',
      links: [
        {
          href: '/diary',
          icon: 'calendar-outline',
          title: 'Diary',
          body: 'Every episode and film you finished, on the day you watched it.',
          tint: '#FB7185',
        },
        {
          href: '/watchlist',
          icon: 'tv-outline',
          title: 'Watchlist',
          body: 'Titles you plan to watch, with new-episode reminders.',
          tint: '#38BDF8',
        },
      ],
    },
    {
      title: 'Reading',
      links: [
        {
          href: '/shelf',
          icon: 'library-outline',
          title: 'Book shelf',
          body: 'Search Open Library, log pages and track what you read.',
          tint: '#FBBF24',
        },
      ],
    },
    {
      title: 'Saved',
      links: [
        {
          href: '/saved',
          icon: 'bookmark-outline',
          title: 'Saved posts',
          body: 'Posts you kept for later. Only you can see them.',
          count: saves,
          unit: saves === 1 ? 'post' : 'posts',
          tint: '#F472B6',
        },
        {
          href: '/collections',
          icon: 'albums-outline',
          title: 'Collections',
          body: 'Group titles by mood, trope or your own theme.',
          tint: '#A78BFA',
        },
        {
          href: '/drafts',
          icon: 'document-text-outline',
          title: 'Drafts',
          body: 'Posts you started but did not publish yet.',
          count: drafts,
          unit: drafts === 1 ? 'draft' : 'drafts',
          tint: '#34D399',
        },
      ],
    },
  ];

  return (
    <Screen header={header}>
      <ScrollView contentContainerStyle={styles.content}>
        {groups.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text variant="caption" tone="tertiary" style={styles.groupLabel}>
              {group.title}
            </Text>
            <View style={styles.cards}>
              {group.links.map((link) => (
                <Pressable
                  key={link.href}
                  onPress={() => router.push(link.href as never)}
                  accessibilityRole="button"
                  accessibilityLabel={`${link.title}. ${link.body}`}
                  style={({ pressed }) => [styles.card, pressed ? { opacity: 0.85 } : null]}
                >
                  <View style={[styles.iconWrap, { backgroundColor: `${link.tint}22` }]}>
                    <Ionicons name={link.icon} size={20} color={link.tint} />
                  </View>
                  <View style={styles.cardBody}>
                    <View style={styles.cardTitleRow}>
                      <Text variant="titleSmall">{link.title}</Text>
                      {typeof link.count === 'number' && link.count > 0 ? (
                        <Text variant="caption" tone="tertiary">
                          {link.count} {link.unit}
                        </Text>
                      ) : null}
                    </View>
                    <Text variant="bodySmall" tone="secondary">
                      {link.body}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
                </Pressable>
              ))}
            </View>
          </View>
        ))}

        <Text variant="caption" tone="tertiary">
          Every shelf here is private. Other members never see your diary, your watchlist or your saved posts.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.x4, gap: space.x6 },
  group: { gap: space.x2 },
  groupLabel: { textTransform: 'uppercase', letterSpacing: 0.6 },
  cards: { gap: space.x2 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    padding: space.x3,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
  },
  iconWrap: { width: 40, height: 40, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, gap: 2 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x2 },
  guest: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.x8, maxWidth: 480, alignSelf: 'center', width: '100%' },
  mark: { width: 64, height: 64, borderRadius: 32, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
});
