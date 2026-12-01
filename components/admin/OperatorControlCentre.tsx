import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import {
  operatorApi,
  OperatorApiError,
  type OperatorAnalytics,
  type OperatorApproval,
  type OperatorAuditEntry,
  type OperatorCampaign,
  type OperatorCampaignAction,
  type OperatorConstitutionVersion,
  type OperatorContentDraft,
  type OperatorDepartment,
  type OperatorKnowledgeItem,
  type OperatorMemoryItem,
  type OperatorModelOption,
  type OperatorModerationCase,
  type OperatorModerationQueueItem,
  type OperatorOverview,
  type OperatorPolicy,
  type OperatorProvider,
  type OperatorResearchItem,
  type OperatorSchedule,
  type OperatorTool,
  type OperatorTask,
  type OperatorUsageRow,
  type OperatorWorker,
} from '../../lib/api/operator';
import { useLayout } from '../../lib/hooks';
import { ErrorState } from '../ui/States';
import { Text } from '../ui/Text';
import {
  COMMAND_SECTIONS,
  type SectionKey,
} from './operator/shared';
import {
  DepartmentsSection,
  OverviewSection,
  TasksSection,
  WorkspaceSection,
} from './operator/SectionsOps';
import {
  AutomationsSection,
  CampaignsSection,
  CommunitySection,
  ContentStudioSection,
} from './operator/SectionsGrowth';
import {
  ActivityLogsSection,
  IntelligenceSection,
  MemorySection,
  PermissionsSection,
  ProvidersSection,
  SettingsSection,
  ToolsSection,
} from './operator/SectionsGovernance';

interface CentreData {
  overview?: OperatorOverview;
  tasks?: OperatorTask[];
  departments?: { departments: OperatorDepartment[]; stats: Record<string, { total: number; failed: number; active: number }> };
  campaigns?: { campaigns: OperatorCampaign[]; actions: OperatorCampaignAction[] };
  content?: { drafts: OperatorContentDraft[]; published: Array<Record<string, unknown>> };
  moderation?: { queue: OperatorModerationQueueItem[]; cases: OperatorModerationCase[] };
  automations?: { schedules: OperatorSchedule[]; research: OperatorResearchItem[] };
  intelligence?: { analytics: OperatorAnalytics | null; usage: OperatorUsageRow[]; tasks: Array<Record<string, unknown>> };
  memory?: { memories: OperatorMemoryItem[]; knowledge: OperatorKnowledgeItem[] };
  providers?: { providers: OperatorProvider[]; recent_usage: OperatorUsageRow[]; models: OperatorModelOption[] };
  tools?: OperatorTool[];
  permissions?: { approvals: OperatorApproval[]; policy: OperatorPolicy | null; constitutions: OperatorConstitutionVersion[] };
  audit?: OperatorAuditEntry[];
  settings?: { policy: OperatorPolicy | null; workers: OperatorWorker[] };
}

function errorMessage(error: unknown): string {
  if (error instanceof OperatorApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Could not connect to Operator Command Centre backend.';
}

export function OperatorControlCentre() {
  const { width } = useLayout();
  const isWide = width >= 920;

  const [section, setSection] = useState<SectionKey>('overview');
  const [data, setData] = useState<CentreData>({});
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadSection = useCallback(async (target: SectionKey, opts?: { silent?: boolean; auditAction?: string }) => {
    if (!opts?.silent) setLoading(true);
    setError(null);
    try {
      switch (target) {
        case 'overview': {
          const overview = await operatorApi.overview();
          setData((prev) => ({ ...prev, overview }));
          break;
        }
        case 'workspace':
          break;
        case 'tasks': {
          const res = await operatorApi.tasks(undefined, 80);
          setData((prev) => ({ ...prev, tasks: res.tasks }));
          break;
        }
        case 'departments': {
          const res = await operatorApi.departments();
          setData((prev) => ({ ...prev, departments: res }));
          break;
        }
        case 'campaigns': {
          const res = await operatorApi.campaigns();
          setData((prev) => ({ ...prev, campaigns: res }));
          break;
        }
        case 'content': {
          const res = await operatorApi.contentList();
          setData((prev) => ({ ...prev, content: res }));
          break;
        }
        case 'community': {
          const res = await operatorApi.moderation();
          setData((prev) => ({ ...prev, moderation: res }));
          break;
        }
        case 'automations': {
          const [scheds, res] = await Promise.all([operatorApi.schedules(), operatorApi.research()]);
          setData((prev) => ({ ...prev, automations: { schedules: scheds.schedules, research: res.research } }));
          break;
        }
        case 'intelligence': {
          const res = await operatorApi.intelligence();
          setData((prev) => ({ ...prev, intelligence: res }));
          break;
        }
        case 'memory': {
          const res = await operatorApi.memories();
          setData((prev) => ({ ...prev, memory: res }));
          break;
        }
        case 'providers': {
          const [provRes, modelsRes] = await Promise.all([
            operatorApi.providers(),
            operatorApi.models().catch(() => ({ models: [] as OperatorModelOption[] })),
          ]);
          setData((prev) => ({ ...prev, providers: { ...provRes, models: modelsRes.models ?? [] } }));
          break;
        }
        case 'tools': {
          const res = await operatorApi.tools();
          setData((prev) => ({ ...prev, tools: res.tools }));
          break;
        }
        case 'permissions': {
          const [appRes, polRes, constRes] = await Promise.all([
            operatorApi.approvals(),
            operatorApi.policy(),
            operatorApi.constitutions().catch(() => ({ versions: [] as OperatorConstitutionVersion[] })),
          ]);
          setData((prev) => ({
            ...prev,
            permissions: { approvals: appRes.approvals, policy: polRes.policy, constitutions: constRes.versions },
          }));
          break;
        }
        case 'audit': {
          const res = await operatorApi.audit({ filterAction: opts?.auditAction, limit: 100 });
          setData((prev) => ({ ...prev, audit: res.audit }));
          break;
        }
        case 'settings': {
          const [polRes, healthRes] = await Promise.all([operatorApi.policy(), operatorApi.health()]);
          setData((prev) => ({
            ...prev,
            settings: { policy: polRes.policy, workers: healthRes.workers },
          }));
          break;
        }
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadSection(section);
  }, [section, loadSection]);

  const reloadCurrent = useCallback(
    (auditAction?: string) => {
      void loadSection(section, { silent: true, auditAction });
    },
    [loadSection, section],
  );

  const currentMeta = COMMAND_SECTIONS.find((s) => s.key === section) ?? COMMAND_SECTIONS[0];
  const groups = ['CORE', 'GROWTH & STUDIO', 'INTELLIGENCE', 'GOVERNANCE'] as const;

  return (
    <View style={styles.root}>
      {!isWide ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.mobileBar}
          contentContainerStyle={{ gap: 6, paddingHorizontal: space.x2, alignItems: 'center' }}
        >
          {COMMAND_SECTIONS.map((s) => {
            const active = section === s.key;
            return (
              <Pressable
                key={s.key}
                onPress={() => setSection(s.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={[styles.mobileTab, active && styles.mobileTabActive]}
              >
                <Ionicons name={s.icon} size={14} color={active ? colors.onAccent : colors.textSecondary} />
                <Text
                  variant="caption"
                  style={{ color: active ? colors.onAccent : colors.textSecondary, fontWeight: '700', fontSize: 12 }}
                >
                  {s.short}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <View style={styles.bodyRow}>
        {isWide ? (
          <View style={styles.rail}>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: space.x3, paddingBottom: space.x6 }}>
              {groups.map((grp) => (
                <View key={grp} style={{ gap: 3 }}>
                  <Text variant="overline" tone="tertiary" style={{ paddingHorizontal: space.x2, marginBottom: 2 }}>
                    {grp}
                  </Text>
                  {COMMAND_SECTIONS.filter((s) => s.group === grp).map((item) => {
                    const active = section === item.key;
                    return (
                      <Pressable
                        key={item.key}
                        onPress={() => setSection(item.key)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: active }}
                        style={[styles.railItem, active && styles.railItemActive]}
                      >
                        <Ionicons
                          name={item.icon}
                          size={16}
                          color={active ? colors.accentText : colors.textSecondary}
                        />
                        <Text
                          variant="label"
                          style={{ color: active ? colors.textPrimary : colors.textSecondary, fontSize: 13 }}
                          numberOfLines={1}
                        >
                          {item.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </ScrollView>
          </View>
        ) : null}

        <ScrollView
          style={{ flex: 1 }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true);
                reloadCurrent();
              }}
              tintColor={colors.accent}
            />
          }
          contentContainerStyle={{ gap: space.x3, paddingBottom: space.x8 }}
        >
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name={currentMeta.icon} size={18} color={colors.accent} />
              <Text variant="title">{currentMeta.label}</Text>
            </View>
            <Text variant="caption" tone="secondary">
              {currentMeta.subtitle}
            </Text>
          </View>

          {loading ? (
            <View style={{ alignItems: 'center', paddingVertical: space.x12 }}>
              <ActivityIndicator color={colors.accent} />
            </View>
          ) : error ? (
            <ErrorState title="Command Centre error" body={error} onRetry={() => void loadSection(section)} />
          ) : section === 'overview' ? (
            <OverviewSection overview={data.overview} onNavigate={setSection} onReload={() => reloadCurrent()} />
          ) : section === 'workspace' ? (
            <WorkspaceSection onNavigate={setSection} />
          ) : section === 'tasks' ? (
            <TasksSection tasks={data.tasks ?? []} onReload={() => reloadCurrent()} />
          ) : section === 'departments' ? (
            <DepartmentsSection
              departments={data.departments?.departments ?? []}
              stats={data.departments?.stats ?? {}}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'campaigns' ? (
            <CampaignsSection
              campaigns={data.campaigns?.campaigns ?? []}
              actions={data.campaigns?.actions ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'content' ? (
            <ContentStudioSection
              drafts={data.content?.drafts ?? []}
              published={data.content?.published ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'community' ? (
            <CommunitySection
              queue={data.moderation?.queue ?? []}
              cases={data.moderation?.cases ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'automations' ? (
            <AutomationsSection
              schedules={data.automations?.schedules ?? []}
              research={data.automations?.research ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'intelligence' ? (
            <IntelligenceSection
              analytics={data.intelligence?.analytics ?? null}
              usage={data.intelligence?.usage ?? []}
              tasks={data.intelligence?.tasks ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'memory' ? (
            <MemorySection
              memories={data.memory?.memories ?? []}
              knowledge={data.memory?.knowledge ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'providers' ? (
            <ProvidersSection
              providers={data.providers?.providers ?? []}
              models={data.providers?.models ?? []}
              recentUsage={data.providers?.recent_usage ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'tools' ? (
            <ToolsSection tools={data.tools ?? []} onReload={() => reloadCurrent()} />
          ) : section === 'permissions' ? (
            <PermissionsSection
              approvals={data.permissions?.approvals ?? []}
              policy={data.permissions?.policy ?? null}
              constitutions={data.permissions?.constitutions ?? []}
              onReload={() => reloadCurrent()}
            />
          ) : section === 'audit' ? (
            <ActivityLogsSection audit={data.audit ?? []} onSearch={(q) => reloadCurrent(q)} />
          ) : (
            <SettingsSection
              policy={data.settings?.policy ?? null}
              workers={data.settings?.workers ?? []}
              onReload={() => reloadCurrent()}
            />
          )}
        </ScrollView>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    gap: space.x3,
  },
  mobileBar: {
    maxHeight: 44,
    marginBottom: 4,
  },
  mobileTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: space.x3,
    paddingVertical: 7,
    borderRadius: radius.sm,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  mobileTabActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  bodyRow: {
    flex: 1,
    flexDirection: 'row',
    gap: space.x4,
  },
  rail: {
    width: 224,
    backgroundColor: colors.surface1,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    padding: space.x2 + 2,
  },
  railItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: space.x2 + 2,
    paddingVertical: 8,
    borderRadius: radius.sm,
  },
  railItemActive: {
    backgroundColor: colors.accentSoft,
  },
  sectionHeader: {
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.md,
    padding: space.x3,
    gap: 2,
  },
});
