import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Chip, ChipRow } from '../../components/ui/Chip';
import { Screen } from '../../components/ui/Screen';
import { Text } from '../../components/ui/Text';
import { TopBar } from '../../components/ui/TopBar';
import { colors, radius, space } from '../../constants/theme';
import { DramaRail } from '../../components/drama/DramaCard';
import { tropeCatalogTitles } from '../../lib/api/features';
import { FANDOMS, HUBS, TROPES, hubById } from '../../lib/fandoms';
import type { Drama } from '../../lib/model';

/**
 * A hub is a shelf that crosses worlds: Boys Love holds Thai, Korean and Japanese BL side by side.
 * The hub page is the landing spot for that shelf. It carries the blurb, the tropes that belong to
 * it and the worlds that feed it, and every tap ends in search, which shows the world on each card.
 */
const HUB_TROPES: Record<string, string[]> = {
  bl: ['Boys Love', 'Enemies to lovers', 'Friends to lovers', 'Slow burn', 'School life', 'Office romance'],
  gl: ['Girls Love', 'Slow burn', 'Friends to lovers', 'Found family', 'School life'],
  romance: ['Romance', 'Enemies to lovers', 'Second chance', 'Contract marriage', 'Fake dating', 'Love triangle'],
  thriller: ['Thriller', 'Mystery', 'Crime', 'Revenge', 'Action'],
  historical: ['Historical', 'Reincarnation', 'Time travel', 'Melodrama', 'Family'],
  revenge: ['Revenge', 'Melodrama', 'Crime', 'Thriller'],
  fantasy: ['Fantasy', 'Reincarnation', 'Time travel', 'Isekai'],
  isekai: ['Isekai', 'Fantasy', 'Time travel', 'Reincarnation'],
  crime: ['Crime', 'Mystery', 'Legal', 'Action'],
  school: ['School life', 'Romance', 'Friends to lovers', 'Slice of life', 'Comedy'],
  medical: ['Medical', 'Melodrama', 'Romance'],
  comedy: ['Comedy', 'Slice of life', 'Found family', 'Family'],
};

// Which tagger trope feeds each hub shelf. Only shelves with a real tag appear here.
const HUB_TROPE_ID: Record<string, string> = {
  bl: 'bl',
  gl: 'gl',
  fantasy: 'fantasy',
  historical: 'historical',
  revenge: 'revenge',
  isekai: 'isekai',
  school: 'school-life',
  thriller: 'revenge',
  romance: 'friends-to-lovers',
  crime: 'revenge',
  comedy: 'found-family',
  medical: 'second-chance',
};

export default function HubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const hub = hubById(id ?? '');
  const tropes = (hub ? HUB_TROPES[hub.id] ?? [] : []).filter((t) => (TROPES as readonly string[]).includes(t));
  const tropeId = hub ? HUB_TROPE_ID[hub.id] : undefined;
  const [tagged, setTagged] = useState<Drama[]>([]);

  useEffect(() => {
    let alive = true;
    if (!tropeId) {
      setTagged([]);
      return;
    }
    void tropeCatalogTitles(tropeId, 12)
      .then((rows) => {
        if (alive) setTagged(rows);
      })
      .catch(() => {
        if (alive) setTagged([]);
      });
    return () => {
      alive = false;
    };
  }, [tropeId]);

  if (!hub) {
    return (
      <Screen header={<TopBar mode="stack" title="Hub" />}>
        <View style={{ padding: space.margin, gap: space.x2 }}>
          <Text variant="title">That hub is not open yet.</Text>
          <Text variant="body" tone="secondary">
            Try one of the {HUBS.length} hubs: {HUBS.map((h) => h.label).join(', ')}.
          </Text>
        </View>
      </Screen>
    );
  }

  const search = (q: string) => router.push({ pathname: '/search', params: { q } });

  return (
    <Screen header={<TopBar mode="stack" title={hub.label} />}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.hero, { borderColor: `${hub.tint}55` }]}>
          <View style={[styles.spark, { backgroundColor: `${hub.tint}22` }]}>
            <Ionicons name="layers-outline" size={22} color={hub.tint} />
          </View>
          <Text variant="display">{hub.label}</Text>
          <Text variant="body" tone="secondary">
            {hub.blurb}
          </Text>
          <Text variant="caption" tone="tertiary">
            A hub gathers titles from every world. Each result keeps its own world label, so a Thai BL still reads as a Thai drama.
          </Text>
          <Pressable
            onPress={() => search(hub.query)}
            accessibilityRole="button"
            accessibilityLabel={`See every ${hub.label} title`}
            style={({ pressed }) => [styles.cta, { backgroundColor: hub.tint, opacity: pressed ? 0.85 : 1 }]}
          >
            <Ionicons name="search-outline" size={16} color={colors.canvas} />
            <Text variant="label" style={{ color: colors.canvas }}>
              See every title in {hub.label}
            </Text>
          </Pressable>
        </View>

        {tagged.length ? (
          <View style={styles.section}>
            <View style={styles.rowHead}>
              <Text variant="caption" tone="tertiary" style={styles.label}>
                Tagged titles
              </Text>
              <Pressable onPress={() => search(hub.query)} accessibilityRole="button">
                <Text variant="caption" style={{ color: hub.tint }}>
                  See all
                </Text>
              </Pressable>
            </View>
            <DramaRail dramas={tagged} size="m" />
          </View>
        ) : null}

        {tropes.length ? (
          <View style={styles.section}>
            <Text variant="caption" tone="tertiary" style={styles.label}>
              Tropes in this hub
            </Text>
            <ChipRow>
              {tropes.map((t) => (
                <Chip key={t} label={t} size="sm" onPress={() => search(t)} accessibilityLabel={`Search ${t}`} />
              ))}
            </ChipRow>
          </View>
        ) : null}

        <View style={styles.section}>
          <Text variant="caption" tone="tertiary" style={styles.label}>
            Worlds that feed it
          </Text>
          <ChipRow>
            {FANDOMS.map((f) => (
              <Chip
                key={f.id}
                label={`${f.flag} ${f.short}`}
                size="sm"
                onPress={() => router.push(`/world/${f.id}`)}
                accessibilityLabel={`Open the ${f.label} world`}
              />
            ))}
          </ChipRow>
        </View>

        <View style={styles.section}>
          <Text variant="caption" tone="tertiary" style={styles.label}>
            Every hub
          </Text>
          <ChipRow>
            {HUBS.map((h) => (
              <Chip
                key={h.id}
                label={h.label}
                size="sm"
                selected={h.id === hub.id}
                onPress={() => router.replace(`/hub/${h.id}`)}
                accessibilityLabel={`Open the ${h.label} hub`}
              />
            ))}
          </ChipRow>
        </View>

        <Text variant="caption" tone="tertiary">
          Hubs are how members who came for one thing find the next. Nothing is locked to a hub: the same title can sit in several.
        </Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: space.x4, gap: space.x5 },
  hero: {
    gap: space.x3,
    padding: space.x4,
    borderRadius: radius.lg,
    borderWidth: 1,
    backgroundColor: colors.surface1,
  },
  spark: { width: 48, height: 48, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center' },
  cta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.x2,
    height: 44,
    borderRadius: radius.full,
    marginTop: space.x1,
  },
  section: { gap: space.x2 },
  rowHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { textTransform: 'uppercase', letterSpacing: 0.6 },
});
