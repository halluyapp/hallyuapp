import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, space } from '../../constants/theme';
import type { OperatorActiveModelInfo, OperatorModelOption } from '../../lib/api/operator';
import { withAlpha } from '../../lib/motion';
import { useSeasonal } from '../../lib/seasonal';
import { Sheet } from '../ui/Sheet';
import { Text } from '../ui/Text';

export function AiModelSelectorSheet({
  visible,
  onClose,
  loading,
  switching,
  canSwitchModel,
  activeModel,
  availableModels,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  loading: boolean;
  switching: boolean;
  canSwitchModel: boolean;
  activeModel: OperatorActiveModelInfo | null;
  availableModels: OperatorModelOption[];
  onSelect: (provider: string, model: string) => void;
}) {
  const insets = useSafeAreaInsets();
  useSeasonal();

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Nari Intelligence & Routing"
      subtitle={
        canSwitchModel
          ? 'Select primary provider & model route for Nari operations'
          : 'Active intelligence provider & capabilities'
      }
    >
      <View style={{ gap: space.x3, paddingBottom: insets.bottom + space.x4 }}>
        <View style={styles.policyNotice}>
          <Ionicons name="shield-checkmark-outline" size={16} color={colors.accent} />
          <Text variant="caption" tone="secondary" style={{ flex: 1 }}>
            Provider-isolated credentials with observable routing telemetry. Cross-provider fallback runs only if explicitly authorized by policy and is always disclosed in the task trace.
          </Text>
        </View>

        {loading ? (
          <View style={{ alignItems: 'center', paddingVertical: space.x6 }}>
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : availableModels.length === 0 ? (
          <Text variant="bodySmall" tone="secondary" align="center" style={{ paddingVertical: space.x4 }}>
            No model catalog rows available. Ask an administrator to check provider health.
          </Text>
        ) : (
          availableModels.map((opt) => {
            const isActiveProvider = activeModel?.provider === opt.provider;
            const healthy = opt.health === 'healthy' || opt.health === 'ok' || opt.health === 'available';
            return (
              <View key={opt.provider} style={styles.providerCard}>
                <View style={styles.providerHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x2 }}>
                    <Ionicons
                      name={isActiveProvider ? 'radio-button-on' : 'radio-button-off'}
                      size={18}
                      color={isActiveProvider ? colors.accent : colors.textTertiary}
                    />
                    <Text variant="titleSmall" style={{ fontWeight: '700' }}>
                      {opt.label}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.healthBadge,
                      { backgroundColor: healthy ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)' },
                    ]}
                  >
                    <Text
                      variant="caption"
                      style={{ color: healthy ? colors.success : colors.warm, fontSize: 11, fontWeight: '700' }}
                    >
                      {opt.health.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={{ gap: space.x2 }}>
                  {opt.models.map((mod) => {
                    const isCurrent = isActiveProvider && activeModel?.model_id === mod;
                    const detail = opt.model_details?.find((d) => d.model_id === mod);
                    const caps: string[] = [];
                    if (detail?.supports_tools) caps.push('Tools');
                    if (detail?.supports_vision) caps.push('Vision');
                    if (detail?.supports_audio) caps.push('Audio');
                    if (detail?.supports_reasoning) caps.push('Reasoning');
                    if (detail?.context_window) caps.push(`${Math.round(detail.context_window / 1000)}k ctx`);

                    return (
                      <Pressable
                        key={mod}
                        disabled={!canSwitchModel || switching}
                        onPress={() => onSelect(opt.provider, mod)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: isCurrent }}
                        style={[
                          styles.modelRow,
                          isCurrent && { borderColor: colors.accent, backgroundColor: withAlpha(colors.accent, 0.08) },
                        ]}
                      >
                        <View style={{ flex: 1, gap: 2 }}>
                          <Text variant="bodySmall" style={{ fontWeight: isCurrent ? '700' : '500' }}>
                            {detail?.label || mod}
                          </Text>
                          <Text variant="caption" tone="tertiary" style={{ fontSize: 11 }}>
                            {mod}
                            {caps.length ? ` · ${caps.join(' · ')}` : ''}
                          </Text>
                        </View>
                        {isCurrent ? (
                          <View style={[styles.activeTag, { backgroundColor: colors.accentSoft }]}>
                            <Text variant="caption" style={{ color: colors.accentText, fontWeight: '700', fontSize: 11 }}>
                              ACTIVE
                            </Text>
                          </View>
                        ) : canSwitchModel ? (
                          <Text variant="caption" tone="secondary" style={{ fontSize: 11 }}>
                            Select
                          </Text>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            );
          })
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  policyNotice: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.x2,
    backgroundColor: colors.surface1,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderSubtle,
  },
  providerCard: {
    backgroundColor: colors.surface1,
    padding: space.x3,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.borderStrong,
    gap: space.x2,
  },
  providerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  healthBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  modelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: space.x2 + 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  modelRowSelected: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(225, 29, 72, 0.08)',
  },
  activeTag: {
    backgroundColor: colors.accentSoft,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
});
