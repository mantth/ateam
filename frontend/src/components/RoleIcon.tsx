import type { LucideIcon } from 'lucide-react';
import {
  Bot,
  BrainCircuit,
  BriefcaseBusiness,
  Bug,
  ChartColumn,
  ClipboardCheck,
  CloudCog,
  CodeXml,
  Coins,
  Crown,
  Database,
  DraftingCompass,
  Eye,
  FileText,
  GraduationCap,
  Headset,
  HeartHandshake,
  Languages,
  Layers2,
  Lightbulb,
  ListChecks,
  Megaphone,
  MessagesSquare,
  Microscope,
  Monitor,
  PenTool,
  Rocket,
  Scale,
  Server,
  Settings2,
  ShieldCheck,
  Smartphone,
  TrendingUp,
  Users,
} from 'lucide-react';

export type RoleIconKey =
  | 'lead'
  | 'architect'
  | 'developer'
  | 'frontend'
  | 'backend'
  | 'fullstack'
  | 'mobile'
  | 'designer'
  | 'product'
  | 'project'
  | 'qa'
  | 'devops'
  | 'security'
  | 'data'
  | 'ai'
  | 'database'
  | 'docs'
  | 'research'
  | 'marketing'
  | 'sales'
  | 'support'
  | 'operations'
  | 'legal'
  | 'finance'
  | 'hr'
  | 'reviewer'
  | 'observer'
  | 'consultant'
  | 'founder'
  | 'mentor'
  | 'localization'
  | 'community'
  | 'customer-success'
  | 'default';

/**
 * Inline SVG role-icon library.
 *
 * Icons follow the app's lucide line style (24x24, currentColor, round caps),
 * so they inherit text color and work inside avatars, chips, and dark surfaces.
 */
export const ROLE_ICON_LIBRARY: Record<RoleIconKey, { icon: LucideIcon; label: string }> = {
  lead: { icon: Crown, label: 'Lead' },
  architect: { icon: DraftingCompass, label: 'Architect' },
  developer: { icon: CodeXml, label: 'Developer' },
  frontend: { icon: Monitor, label: 'Frontend' },
  backend: { icon: Server, label: 'Backend' },
  fullstack: { icon: Layers2, label: 'Full-stack' },
  mobile: { icon: Smartphone, label: 'Mobile' },
  designer: { icon: PenTool, label: 'Designer' },
  product: { icon: Lightbulb, label: 'Product' },
  project: { icon: ListChecks, label: 'Project' },
  qa: { icon: Bug, label: 'QA' },
  devops: { icon: CloudCog, label: 'DevOps' },
  security: { icon: ShieldCheck, label: 'Security' },
  data: { icon: ChartColumn, label: 'Data' },
  ai: { icon: BrainCircuit, label: 'AI / ML' },
  database: { icon: Database, label: 'Database' },
  docs: { icon: FileText, label: 'Documentation' },
  research: { icon: Microscope, label: 'Research' },
  marketing: { icon: Megaphone, label: 'Marketing' },
  sales: { icon: TrendingUp, label: 'Sales' },
  support: { icon: Headset, label: 'Support' },
  operations: { icon: Settings2, label: 'Operations' },
  legal: { icon: Scale, label: 'Legal' },
  finance: { icon: Coins, label: 'Finance' },
  hr: { icon: Users, label: 'People / HR' },
  reviewer: { icon: ClipboardCheck, label: 'Reviewer' },
  observer: { icon: Eye, label: 'Observer' },
  consultant: { icon: BriefcaseBusiness, label: 'Consultant' },
  founder: { icon: Rocket, label: 'Founder' },
  mentor: { icon: GraduationCap, label: 'Mentor' },
  localization: { icon: Languages, label: 'Localization' },
  community: { icon: MessagesSquare, label: 'Community' },
  'customer-success': { icon: HeartHandshake, label: 'Customer Success' },
  default: { icon: Bot, label: 'Agent' },
};

// First match wins. Put more specific roles before generic ones
// (e.g. "product designer" before "product", "frontend developer" before "developer").
const ROLE_MATCHERS: Array<{ key: RoleIconKey; pattern: RegExp }> = [
  { key: 'fullstack', pattern: /full[\s_-]?stack|全栈/i },
  { key: 'architect', pattern: /architect|架构/i },
  { key: 'lead', pattern: /tech(?:nical)?\s*lead|team\s*lead|engineering\s*manager|lead|研发经理|技术经理|组长|主管/i },
  { key: 'mobile', pattern: /mobile|ios|android|flutter|react\s*native|移动端|客户端/i },
  {
    key: 'frontend',
    pattern: /front[\s_-]?end|前端|web\s*(?:dev|engineer)|ui\s*engineer|react|vue|angular|svelte/i,
  },
  {
    key: 'backend',
    pattern: /back[\s_-]?end|后端|server[\s_-]?side|api\s*engineer|golang|node(?:\.js)?|\bjava\b|django|spring\s*boot|ruby\s*on\s*rails/i,
  },
  {
    key: 'devops',
    pattern: /devops|sre|site[\s_-]?reliability|platform\s*engineer|cloud\s*(?:engineer|architect|platform)|infra(?:structure)?|运维|基础设施|云平台/i,
  },
  { key: 'security', pattern: /security|secops|pentest|安全|渗透/i },
  { key: 'qa', pattern: /\bqa\b|quality[\s_-]?assurance|tester|testing|测试|质量/i },
  { key: 'database', pattern: /database|dba|数据库/i },
  {
    key: 'data',
    pattern: /data\s*(?:scien|analy|engineer)|data|analytics|analyst|数据|分析/i,
  },
  { key: 'ai', pattern: /\bai\b|\bml\b|machine\s*learning|deep\s*learning|算法|人工智能|模型/i },
  { key: 'designer', pattern: /design|ui\/ux|\bux\b|\bui\b|设计师|交互|视觉/i },
  {
    key: 'product',
    pattern: /product\s*(?:manager|owner)|产品经理|产品负责人/i,
  },
  {
    key: 'project',
    pattern: /project\s*(?:manager|lead)|program\s*manager|scrum|agile|项目经理|项目管理|协调/i,
  },
  { key: 'research', pattern: /research|研究员|研究/i },
  { key: 'docs', pattern: /tech(?:nical)?\s*writer|documentation|\bdocs?\b|文档|写作/i },
  { key: 'marketing', pattern: /marketing|growth|市场|增长|品牌/i },
  { key: 'sales', pattern: /sales|business\s*development|\bbd\b|销售|商务/i },
  { key: 'support', pattern: /support|customer\s*service|客服|售后|helpdesk/i },
  { key: 'operations', pattern: /operations|运营/i },
  { key: 'legal', pattern: /legal|法务|合规/i },
  { key: 'finance', pattern: /finance|accounting|财务|会计/i },
  { key: 'hr', pattern: /\bhr\b|human\s*resources|people\s*ops|人事|招聘/i },
  { key: 'reviewer', pattern: /review|audit|审核|审查/i },
  { key: 'observer', pattern: /observe|observation|观察/i },
  { key: 'consultant', pattern: /consultant|consulting|顾问/i },
  { key: 'founder', pattern: /founder|entrepreneur|创业/i },
  { key: 'mentor', pattern: /mentor|teacher|instructor|导师|讲师|教练/i },
  { key: 'localization', pattern: /translat|localization|i18n|翻译|本地化/i },
  { key: 'community', pattern: /community|社区/i },
  { key: 'customer-success', pattern: /customer\s*success|客户成功/i },
  { key: 'lead', pattern: /owner|负责人/i },
  { key: 'developer', pattern: /developer|engineer|programmer|开发|程序|工程/i },
  { key: 'project', pattern: /manager|管理/i },
];

export function resolveRoleIconKey(role?: string | null): RoleIconKey {
  const value = (role || '').trim();
  if (!value) return 'default';
  for (const matcher of ROLE_MATCHERS) {
    if (matcher.pattern.test(value)) return matcher.key;
  }
  return 'default';
}

interface RoleIconProps {
  role?: string | null;
  className?: string;
  strokeWidth?: number;
}

/**
 * Render a role icon by any built-in or custom role string.
 * Unknown roles fall back to the neutral Agent icon.
 */
export function RoleIcon({ role, className = 'h-4 w-4', strokeWidth = 1.8 }: RoleIconProps) {
  const spec = ROLE_ICON_LIBRARY[resolveRoleIconKey(role)];
  const Icon = spec.icon;
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
