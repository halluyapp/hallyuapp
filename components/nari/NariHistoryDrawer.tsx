import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../constants/theme';
import type { NariThread } from '../../lib/api/nariChat';
import { haptic, useReduceMotion } from '../../lib/hooks';
import { Text } from '../ui/Text';
import { NariOrb } from './NariOrb';

type Group = { label: string; items: NariThread[] };

/** ChatGPT-style buckets: Today, Yesterday, Previous 7 days, Previous 30 days, then by month. */
function groupThreads(threads: NariThread[]): Group[] {
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const DAY = 86_400_000;
  const order: string[] = [];
  const map = new Map<string, NariThread[]>();
  for (const t of threads) {
    const ts = new Date(t.updated_at).getTime();
    let label: string;
    if (ts >= startToday) label = 'Today';
    else if (ts >= startToday - DAY) label = 'Yesterday';
    else if (ts >= startToday - 7 * DAY) label = 'Previous 7 days';
    else if (ts >= startToday - 30 * DAY) label = 'Previous 30 days';
    else label = new Date(ts).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    if (!map.has(label)) {
      map.set(label, []);
      order.push(label);
    }
    map.get(label)!.push(t);
  }
  return order.map((label) => ({ label, items: map.get(label)! }));
}

export function NariHistoryDrawer({
  open,
  onClose,
  threads,
  loading,
  activeId,
  onOpenThread,
  onNewChat,
  onRename,
  onDelete,
}: {
  open: boolean;
  onClose: () => void;
  threads: NariThread[];
  loading: boolean;
  activeId: string | null;
  onOpenThread: (t: NariThread) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(340, Math.round(width * 0.84));
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(-panelW)).current;
  const [visible, setVisible] = useState(open);
  const [query, setQuery] = useState('');
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; title: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setVisible(true);
      x.setValue(-panelW);
      Animated.timing(x, { toValue: 0, duration: reduce ? 1 : 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    } else if (visible) {
      Animated.timing(x, { toValue: -panelW, duration: reduce ? 1 : 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(() => {
        setVisible(false);
        setMenuFor(null);
        setRenaming(null);
        setConfirmDelete(null);
        setQuery('');
      });
    }
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? threads.filter((t) => t.title.toLowerCase().includes(q)) : threads;
  }, [query, threads]);
  const groups = useMemo(() => groupThreads(filtered), [filtered]);

  const scrim = x.interpolate({ inputRange: [-panelW, 0], outputRange: [0, 1], extrapolate: 'clamp' });

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(0,0,0,0.6)', opacity: scrim }]}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close chat history" />
        </Animated.View>
        <Animated.View style={[styles.panel, { width: panelW, paddingTop: insets.top + space.x3, paddingBottom: insets.bottom + space.x3, transform: [{ translateX: x }] }]}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={16} color={colors.textTertiary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search chats"
              placeholderTextColor={colors.textTertiary}
              style={styles.search}
              accessibilityLabel="Search chats"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityRole="button" accessibilityLabel="Clear search">
                <Ionicons name="close-circle" size={16} color={colors.textTertiary} />
              </Pressable>
            ) : null}
          </View>

          <Pressable
            onPress={() => {
              haptic.select();
              onNewChat();
            }}
            style={({ pressed }) => [styles.newChat, pressed ? { backgroundColor: colors.surface2 } : null]}
            accessibilityRole="button"
            accessibilityLabel="New chat"
          >
            <NariOrb size={26} />
            <Text variant="label" style={{ flex: 1 }}>
              New chat
            </Text>
            <Ionicons name="create-outline" size={18} color={colors.textSecondary} />
          </Pressable>

          {loading && threads.length === 0 ? (
            <View style={{ padding: space.x8, alignItems: 'center' }}>
              <ActivityIndicator color={colors.textSecondary} />
            </View>
          ) : groups.length === 0 ? (
            <View style={{ padding: space.x8, alignItems: 'center', gap: space.x2 }}>
              <Ionicons name="chatbubbles-outline" size={26} color={colors.textTertiary} />
              <Text variant="caption" tone="secondary" align="center">
                {query ? 'No chats match that search.' : 'Your chats with Nari will show up here.'}
              </Text>
            </View>
          ) : (
            <ScrollView contentContainerStyle={{ paddingBottom: space.x6 }} keyboardShouldPersistTaps="handled">
              {groups.map((g) => (
                <View key={g.label} style={{ marginTop: space.x4 }}>
                  <Text variant="caption" tone="tertiary" style={styles.groupLabel}>
                    {g.label}
                  </Text>
                  {g.items.map((t) => {
                    const active = t.id === activeId;
                    if (renaming?.id === t.id) {
                      return (
                        <View key={t.id} style={[styles.row, styles.rowActive]}>
                          <TextInput
                            value={renaming.title}
                            onChangeText={(title) => setRenaming({ id: t.id, title })}
                            autoFocus
                            selectTextOnFocus
                            style={styles.renameInput}
                            returnKeyType="done"
                            onSubmitEditing={() => {
                              const title = renaming.title.trim();
                              setRenaming(null);
                              if (title && title !== t.title) void onRename(t.id, title);
                            }}
                            onBlur={() => setRenaming(null)}
                            accessibilityLabel="Chat name"
                          />
                        </View>
                      );
                    }
                    return (
                      <View key={t.id}>
                        <View style={[styles.row, active ? styles.rowActive : null]}>
                          <Pressable
                            onPress={() => onOpenThread(t)}
                            onLongPress={() => {
                              haptic.medium();
                              setMenuFor(t.id);
                            }}
                            style={({ pressed }) => [{ flex: 1 }, pressed ? { opacity: 0.75 } : null]}
                            accessibilityRole="button"
                            accessibilityLabel={`Open chat ${t.title}`}
                            accessibilityHint="Long press for rename and delete"
                          >
                            <Text variant="bodySmall" numberOfLines={1}>
                              {t.title}
                            </Text>
                          </Pressable>
                          <Pressable onPress={() => setMenuFor(menuFor === t.id ? null : t.id)} hitSlop={8} accessibilityRole="button" accessibilityLabel="Chat options">
                            <Ionicons name="ellipsis-horizontal" size={16} color={colors.textTertiary} />
                          </Pressable>
                        </View>
                        {menuFor === t.id ? (
                          <View style={styles.menu}>
                            {confirmDelete === t.id ? (
                              <>
                                <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
                                  Delete this chat?
                                </Text>
                                <Pressable onPress={() => setConfirmDelete(null)} style={styles.menuBtn} accessibilityRole="button">
                                  <Text variant="label" tone="secondary">
                                    Keep
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => {
                                    setConfirmDelete(null);
                                    setMenuFor(null);
                                    void onDelete(t.id);
                                  }}
                                  style={styles.menuBtn}
                                  accessibilityRole="button"
                                  accessibilityLabel="Confirm delete"
                                >
                                  <Text variant="label" style={{ color: colors.danger }}>
                                    Delete
                                  </Text>
                                </Pressable>
                              </>
                            ) : (
                              <>
                                <Pressable
                                  onPress={() => {
                                    setMenuFor(null);
                                    setRenaming({ id: t.id, title: t.title });
                                  }}
                                  style={styles.menuBtn}
                                  accessibilityRole="button"
                                >
                                  <Ionicons name="pencil-outline" size={14} color={colors.textSecondary} />
                                  <Text variant="label" tone="secondary">
                                    Rename
                                  </Text>
                                </Pressable>
                                <Pressable onPress={() => setConfirmDelete(t.id)} style={styles.menuBtn} accessibilityRole="button">
                                  <Ionicons name="trash-outline" size={14} color={colors.danger} />
                                  <Text variant="label" style={{ color: colors.danger }}>
                                    Delete
                                  </Text>
                                </Pressable>
                              </>
                            )}
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#0C0C0E',
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.borderStrong,
    paddingHorizontal: space.x2,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginHorizontal: space.x1,
    paddingHorizontal: space.x3,
    borderRadius: radius.full,
    backgroundColor: colors.surface2,
    height: 40,
  },
  search: { flex: 1, color: colors.textPrimary, fontSize: 15, paddingVertical: 0 },
  newChat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x3,
    marginTop: space.x3,
    paddingHorizontal: space.x3,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  groupLabel: { paddingHorizontal: space.x3, marginBottom: 4, fontSize: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    paddingHorizontal: space.x3,
    paddingVertical: 10,
    borderRadius: radius.md,
  },
  rowActive: { backgroundColor: colors.surface2 },
  renameInput: { flex: 1, color: colors.textPrimary, fontSize: 15, paddingVertical: 0 },
  menu: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.x2,
    marginHorizontal: space.x2,
    marginBottom: 4,
    paddingHorizontal: space.x2,
    paddingVertical: 4,
    borderRadius: radius.md,
    backgroundColor: colors.surface1,
  },
  menuBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: space.x2, paddingVertical: 6 },
});
