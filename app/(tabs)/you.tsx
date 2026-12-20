import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ProfileView } from '../../components/profile/ProfileView';
import { Button } from '../../components/ui/Button';
import { IconButton } from '../../components/ui/IconButton';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { colors, radius, space } from '../../constants/theme';
import { useAuth } from '../../lib/auth';
import { useApp } from '../../lib/hooks';
import { withAlpha } from '../../lib/motion';
import { Snowfall } from '../../components/seasonal/Snowfall';

/** You — your profile as others see it, plus your shelves and the way into Settings. */
export default function You() {
  const router = useRouter();
  const auth = useAuth();
  const { me, state } = useApp();
  const drafts = state.drafts.length;

  if (auth.status !== 'signedIn') {
    const perks = [
      { icon: 'layers-outline' as const, title: 'Top 4 & shelves', sub: 'Pin the shows that define you' },
      { icon: 'shield-checkmark-outline' as const, title: 'Spoiler shields', sub: 'Locked to your exact episode' },
      { icon: 'trophy-outline' as const, title: 'Awards 2026', sub: 'Ballot synced across devices' },
    ];
    return (
      <Screen
        header={
          <TopBar
            mode="root"
            title="You"
            large
            right={
              <>
                <IconButton icon="trophy-outline" label="Hallyu Awards 2026" onPress={() => router.push('/awards')} />
                <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
              </>
            }
          />
        }
      >
        <View style={styles.guestWrap}>
          <LinearGradient
            pointerEvents="none"
            colors={[withAlpha(colors.accent, 0.14), withAlpha(colors.accent, 0.04), 'rgba(0,0,0,0)']}
            locations={[0, 0.55, 1]}
            style={styles.ambientGlow}
          />
          <View style={styles.guest}>
            <View style={styles.identityCard}>
              <View style={styles.identityHead}>
                <View style={[styles.mark, { borderColor: withAlpha(colors.accent, 0.45) }]}>
                  <Ionicons name="person" size={22} color={colors.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text variant="titleSmall" style={{ color: colors.textPrimary }}>Your Hallyu Pass</Text>
                  <Text variant="caption" tone="tertiary">Guest preview · Join to save everything</Text>
                </View>
              </View>
              <View style={styles.perkList}>
                {perks.map((p, idx) => (
                  <View key={p.title} style={[styles.perkRow, idx > 0 ? styles.perkDivider : null]}>
                    <Ionicons name={p.icon} size={17} color={colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text variant="label" style={{ color: colors.textPrimary }}>{p.title}</Text>
                      <Text variant="caption" tone="tertiary">{p.sub}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </View>

            <Text variant="headline" align="center" style={{ marginTop: space.x6 }}>
              Make Hallyu yours
            </Text>
            <Text variant="body" tone="secondary" align="center" style={{ marginTop: space.x2 }}>
              Track what you watch, keep spoilers away, follow your fandoms and post with your people.
            </Text>
            <View style={{ gap: space.x2 + 2, marginTop: space.x6, width: '100%' }}>
              <Button label="Create account" size="lg" block onPress={() => router.push('/(auth)/sign-up')} />
              <Button label="Sign in" variant="secondary" size="lg" block onPress={() => router.push('/(auth)/sign-in')} />
            </View>
            <Pressable
              onPress={() => router.push('/awards')}
              hitSlop={8}
              style={({ pressed }) => [styles.awardsLink, pressed ? { opacity: 0.7 } : null]}
              accessibilityRole="button"
            >
              <Ionicons name="trophy-outline" size={15} color="#E6C275" />
              <Text variant="label" style={{ color: '#E6C275' }}>Explore Hallyu Awards 2026</Text>
              <Ionicons name="chevron-forward" size={14} color="#E6C275" />
            </Pressable>
            <Text variant="caption" tone="tertiary" align="center" style={{ marginTop: space.x3 }}>
              Guest mode keeps working. Nothing you browse is lost when you join.
            </Text>
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen
      header={
        <TopBar
          mode="root"
          title={`@${me.handle}`}
          right={
            <>
              {drafts ? (
                <Pressable
                  onPress={() => router.push('/drafts')}
                  hitSlop={6}
                  style={({ pressed }) => [styles.drafts, pressed ? { opacity: 0.72 } : null]}
                  accessibilityRole="button"
                  accessibilityLabel={`${drafts} ${drafts === 1 ? 'draft' : 'drafts'}`}
                >
                  <Ionicons name="document-text-outline" size={16} color={colors.textPrimary} />
                  <Text variant="label">{drafts}</Text>
                </Pressable>
              ) : null}
              <IconButton icon="trophy-outline" label="Hallyu Awards 2026" onPress={() => router.push('/awards')} />
              <IconButton icon="film-outline" label="Hallyu TV" onPress={() => router.push('/watch')} />
              {/* One way in to every personal shelf. Library joins diary, watchlist, book shelf,
                  saved posts, collections and drafts, so the header stays short on phones. */}
              <IconButton icon="library-outline" label="Library" onPress={() => router.push('/library')} />
              <IconButton icon="settings-outline" label="Settings" onPress={() => router.push('/settings')} />
            </>
          }
        />
      }
    >
      <ProfileView user={me} isMe />
      <Snowfall intensity="light" />
    </Screen>
  );
}

const styles = StyleSheet.create({
  guestWrap: { flex: 1, justifyContent: 'center' },
  ambientGlow: { position: 'absolute', left: 0, right: 0, top: 0, height: 320 },
  guest: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.margin, paddingBottom: space.x12, maxWidth: 440, alignSelf: 'center', width: '100%' },
  identityCard: {
    width: '100%',
    borderRadius: radius.lg,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.1)',
    padding: space.x4,
  },
  identityHead: { flexDirection: 'row', alignItems: 'center', gap: space.x3, marginBottom: space.x3 },
  mark: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  perkList: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.08)', paddingTop: space.x2 },
  perkRow: { flexDirection: 'row', alignItems: 'center', gap: space.x3, paddingVertical: space.x2 + 2 },
  perkDivider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.055)' },
  awardsLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: space.x4, paddingVertical: space.x2 },
  drafts: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
});
