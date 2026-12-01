import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { filterMessagesByQuery } from '../../lib/ai/parsers';
import type { OperatorConversation } from '../../lib/api/operator';
import { timeAgo } from '../../lib/format';
import type { DirectMessage } from '../../lib/model';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';
import { TextField } from '../ui/TextField';

export function AiHistorySheet({
  visible,
  onClose,
  messages,
  onJumpToMessage,
  isAdmin,
  conversations,
  onOpenOperator,
}: {
  visible: boolean;
  onClose: () => void;
  messages: DirectMessage[];
  onJumpToMessage: (index: number) => void;
  isAdmin: boolean;
  conversations?: OperatorConversation[];
  onOpenOperator?: (conversationId?: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'thread' | 'sessions'>('thread');

  const matches = useMemo(() => filterMessagesByQuery(messages, query).slice(-60).reverse(), [messages, query]);

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      detent="full"
      title="Conversation Search & History"
      subtitle="Jump to any message or switch operator session"
      scroll={false}
    >
      <View style={{ flex: 1, gap: space.x3 }}>
        <TextField
          value={query}
          onChangeText={setQuery}
          placeholder="Search messages in conversation…"
          leading="search-outline"
          autoCapitalize="none"
          autoCorrect={false}
        />

        {isAdmin && conversations ? (
          <View style={styles.tabRow}>
            <Pressable
              onPress={() => setMode('thread')}
              style={[styles.tabBtn, mode === 'thread' && styles.tabBtnActive]}
            >
              <Text variant="label" tone={mode === 'thread' ? 'primary' : 'secondary'}>
                This Thread ({matches.length})
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setMode('sessions')}
              style={[styles.tabBtn, mode === 'sessions' && styles.tabBtnActive]}
            >
              <Text variant="label" tone={mode === 'sessions' ? 'primary' : 'secondary'}>
                Operator Sessions ({conversations.length})
              </Text>
            </Pressable>
          </View>
        ) : null}

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: space.x2, paddingBottom: space.x8 }}>
          {mode === 'sessions' && isAdmin && conversations ? (
            conversations.length === 0 ? (
              <Text variant="bodySmall" tone="tertiary" align="center" style={{ paddingVertical: space.x6 }}>
                No recorded operator sessions yet.
              </Text>
            ) : (
              conversations.map((conv) => (
                <Pressable
                  key={conv.id}
                  onPress={() => {
                    onClose();
                    onOpenOperator?.(conv.id);
                  }}
                  style={styles.resultRow}
                >
                  <View style={styles.rowTop}>
                    <Text variant="label" numberOfLines={1} style={{ flex: 1 }}>
                      {conv.subject || conv.channel.replace(/_/g, ' ')}
                    </Text>
                    <Text variant="caption" tone="tertiary">
                      {conv.last_inbound_at ? timeAgo(conv.last_inbound_at) : timeAgo(conv.created_at)}
                    </Text>
                  </View>
                  <Text variant="caption" tone="secondary">
                    {conv.channel}
                    {conv.member_handle ? ` · @${conv.member_handle}` : ''}
                    {conv.preferred_model ? ` · ${conv.preferred_model}` : ''}
                  </Text>
                </Pressable>
              ))
            )
          ) : matches.length === 0 ? (
            <Text variant="bodySmall" tone="tertiary" align="center" style={{ paddingVertical: space.x6 }}>
              {query.trim() ? 'No messages match that search.' : 'No messages yet in this conversation.'}
            </Text>
          ) : (
            matches.map((m) => (
              <Pressable
                key={m.id}
                onPress={() => {
                  onJumpToMessage(m.originalIndex);
                  onClose();
                }}
                style={styles.resultRow}
              >
                <View style={styles.rowTop}>
                  <Ionicons name="chatbubble-outline" size={13} color={colors.accent} />
                  <Text variant="caption" tone="tertiary" style={{ flex: 1 }}>
                    {timeAgo(m.createdAt)}
                  </Text>
                  <Ionicons name="return-down-forward-outline" size={14} color={colors.textTertiary} />
                </View>
                <Text variant="bodySmall" numberOfLines={3}>
                  {m.body}
                </Text>
              </Pressable>
            ))
          )}
        </ScrollView>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tabRow: {
    flexDirection: 'row',
    gap: space.x2,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
  },
  tabBtnActive: {
    borderColor: colors.accent,
    backgroundColor: colors.accentSoft,
  },
  resultRow: {
    backgroundColor: colors.surface1,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    gap: 4,
  },
  rowTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
