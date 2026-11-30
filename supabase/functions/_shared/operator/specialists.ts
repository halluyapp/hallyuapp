// Modular Specialist Department Router & Registry (Hallyu AI 2.0).
import type { DepartmentSlug, RoutingPolicyKey } from './contracts.ts';
import { asArray, restSelect } from './rest.ts';

export interface DepartmentConfig {
  slug: DepartmentSlug;
  name: string;
  description: string;
  enabled: boolean;
  autonomyMode: 'autonomous' | 'supervised' | 'paused';
  allowedTools: string[];
  routingRole: RoutingPolicyKey;
}

const DEFAULT_DEPARTMENTS: Record<DepartmentSlug, DepartmentConfig> = {
  entertainment_intel: {
    slug: 'entertainment_intel',
    name: 'Entertainment Intelligence',
    description: 'Track K-drama, C-drama, anime, and film releases, verify facts, label rumors, and draft cited posts.',
    enabled: true,
    autonomyMode: 'supervised',
    allowedTools: ['research.search', 'research.web', 'research.read_page', 'research.save', 'research.corroborate', 'post.draft', 'post.create', 'post.publish', 'post.search'],
    routingRole: 'research',
  },
  community_management: {
    slug: 'community_management',
    name: 'Community Management',
    description: 'Read authorized threads, answer member inquiries, review moderation queue, and escalate sensitive actions.',
    enabled: true,
    autonomyMode: 'supervised',
    allowedTools: ['member.get', 'member.status', 'conversation.context', 'message.reply', 'comment.list', 'comment.reply', 'moderation.queue', 'moderation.rules', 'moderation.recommend', 'moderation.flag', 'moderation.hide', 'moderation.remove_content', 'moderation.suspend', 'moderation.ban', 'moderation.restore'],
    routingRole: 'primary_reasoning',
  },
  campaign_management: {
    slug: 'campaign_management',
    name: 'Campaign Management',
    description: 'Create, configure, schedule, publish, and analyze community campaigns, ballots, and announcements.',
    enabled: true,
    autonomyMode: 'supervised',
    allowedTools: ['campaign.list', 'campaign.create', 'campaign.update', 'campaign.publish', 'campaign.schedule', 'campaign.close', 'poll.create', 'post.create', 'post.publish', 'notification.send'],
    routingRole: 'primary_reasoning',
  },
  platform_intelligence: {
    slug: 'platform_intelligence',
    name: 'Platform Intelligence',
    description: 'Analyze registrations, engagement, world balance, retention, and anomalies via verified platform queries.',
    enabled: true,
    autonomyMode: 'autonomous',
    allowedTools: ['analytics.platform', 'analytics.trends', 'world.balance', 'post.search', 'post.inspect', 'research.search'],
    routingRole: 'fast_classification',
  },
  administrative_ops: {
    slug: 'administrative_ops',
    name: 'Administrative Assistance',
    description: 'Manage execution plans, schedules, memory governance, announcements, and human approvals.',
    enabled: true,
    autonomyMode: 'supervised',
    allowedTools: ['ops.task_list', 'ops.task_retry', 'ops.cancel_task', 'ops.health', 'schedule.list', 'schedule.create', 'schedule.update', 'memory.save', 'memory.search', 'memory.update', 'memory.delete', 'task.plan'],
    routingRole: 'primary_reasoning',
  },
};

export function classifyDepartment(taskType: string, text: string, explicitDepartment?: string | null): DepartmentSlug {
  if (explicitDepartment && explicitDepartment in DEFAULT_DEPARTMENTS) {
    return explicitDepartment as DepartmentSlug;
  }
  switch (taskType) {
    case 'entertainment_digest':
      return 'entertainment_intel';
    case 'moderation_sweep':
    case 'reply_member_dm':
    case 'reply_public_mention':
      return 'community_management';
    case 'engagement_report':
      return 'platform_intelligence';
    case 'publish_content':
      return 'entertainment_intel';
    default:
      break;
  }
  const lower = text.toLowerCase();
  if (/\b(campaign|ballot|award|nominat|contest|poll series|event promo|vote)\b/.test(lower)) {
    return 'campaign_management';
  }
  if (/\b(moderate|report queue|ban|suspend|spam|harassment|explicit|comment|restore)\b/.test(lower)) {
    return 'community_management';
  }
  if (/\b(k-?drama|c-?drama|anime|release|trailer|actor|actress|cast|rumor|news|research|premiere)\b/.test(lower)) {
    return 'entertainment_intel';
  }
  if (/\b(analytics|growth|retention|world balance|metrics|trend|stats|dau|wau)\b/.test(lower)) {
    return 'platform_intelligence';
  }
  return 'administrative_ops';
}

export async function loadDepartmentConfig(slug: DepartmentSlug): Promise<DepartmentConfig> {
  const res = await restSelect(
    'operator_department',
    `select=slug,name,description,enabled,autonomy_mode,allowed_tools,routing_role&slug=eq.${encodeURIComponent(slug)}&limit=1`,
  );
  if (res.ok && Array.isArray(res.data) && res.data.length > 0) {
    const row = res.data[0] as Record<string, unknown>;
    return {
      slug,
      name: String(row.name ?? DEFAULT_DEPARTMENTS[slug].name),
      description: String(row.description ?? DEFAULT_DEPARTMENTS[slug].description),
      enabled: row.enabled !== false,
      autonomyMode: (['autonomous', 'supervised', 'paused'].includes(String(row.autonomy_mode))
        ? String(row.autonomy_mode)
        : DEFAULT_DEPARTMENTS[slug].autonomyMode) as DepartmentConfig['autonomyMode'],
      allowedTools: asArray<string>(row.allowed_tools),
      routingRole: (String(row.routing_role ?? DEFAULT_DEPARTMENTS[slug].routingRole)) as RoutingPolicyKey,
    };
  }
  return DEFAULT_DEPARTMENTS[slug];
}

export function buildDepartmentInstruction(dept: DepartmentConfig): string {
  return `Active Specialist Department: ${dept.name} (${dept.slug}) · Mode: ${dept.autonomyMode}. Focus: ${dept.description}`;
}
