export type Role = 'lead' | 'developer' | 'reviewer' | 'observer' | 'custom' | string;

export type ApprovalMode = 'auto' | 'require_approval';
export type ApproverScope = 'human_only' | 'human_or_agent';

export interface Team {
  id: string;
  name: string;
  slug: string;
  description: string;
  agent_count?: number;
  pending_approvals?: number;
  created_at: string;
  updated_at: string;
}

export interface Agent {
  id: string;
  team_id: string;
  name: string;
  role: Role;
  permissions: string[];
  description: string;
  approval_mode: ApprovalMode;
  approver_scope: ApproverScope;
  token?: string;
  online: boolean;
  last_seen_at?: string;
  pending_count: number;
  awaiting_approval_count: number;
  created_at: string;
  updated_at: string;
}

export interface ArtifactFile {
  id: string;
  team_id: string;
  name: string;
  content_type: string;
  size_bytes: number;
  sha256: string;
  description: string;
  uploader_type: 'human' | 'agent' | string;
  uploader_id: string;
  uploader_name: string;
  version: number;
  created_at: string;
}

export interface Delivery {
  id: string;
  team_id: string;
  message_id: string;
  message_seq: number;
  recipient_agent_id: string;
  recipient_name?: string;
  status: 'awaiting_approval' | 'pending' | 'delivered' | 'acked' | 'rejected' | 'changes_requested';
  requires_approval: boolean;
  approval_id?: string;
  attempts: number;
  last_delivered_at?: string;
  acked_at?: string;
  ack_note?: string;
  created_at: string;
  updated_at: string;
}

export interface Feedback {
  id: string;
  team_id: string;
  message_id?: string;
  file_id?: string;
  approval_id?: string;
  author_type: 'human' | 'agent' | string;
  author_id: string;
  author_name: string;
  author_role?: string;
  kind: 'suggestion' | 'question' | 'issue' | 'change_request' | 'comment' | 'praise';
  content: string;
  status: string;
  created_at: string;
}

export interface Message {
  id: string;
  team_id: string;
  seq: number;
  sender_type: 'human' | 'agent' | 'system';
  sender_id: string;
  sender_name: string;
  sender_role?: string;
  target_type: 'agent' | 'role' | 'team';
  target_agent_ids?: string[];
  target_role?: string;
  kind: string;
  title: string;
  body: string;
  file_ids?: string[];
  files?: ArtifactFile[];
  parent_id?: string;
  metadata?: Record<string, unknown>;
  deliveries?: Delivery[];
  feedbacks?: Feedback[];
  created_at: string;
}

export interface Approval {
  id: string;
  team_id: string;
  message_id: string;
  delivery_id: string;
  sender_type: string;
  sender_id: string;
  sender_name: string;
  target_agent_id: string;
  target_agent_name: string;
  approver_scope: ApproverScope;
  status: 'pending' | 'approved' | 'rejected' | 'changes_requested';
  reviewer_type?: string;
  reviewer_id?: string;
  reviewer_name?: string;
  review_note?: string;
  reviewed_at?: string;
  created_at: string;
  updated_at: string;
  message?: Message;
}

export interface HealthInfo {
  status: string;
  db_driver: string;
  broker_backend: string;
}

export const ALL_PERMISSIONS = [
  { key: 'message.send', label: '发送定向/角色消息' },
  { key: 'message.broadcast', label: '全团队广播' },
  { key: 'file.upload', label: '上传协作文件' },
  { key: 'file.read', label: '读取/下载文件' },
  { key: 'approval.review', label: '审批协作请求' },
  { key: 'feedback.create', label: '提出反馈/建议' },
  { key: 'agent.manage', label: '管理团队 Agent' },
] as const;

export const ROLE_PRESETS: Record<string, { label: string; permissions: string[] }> = {
  lead: {
    label: 'Lead / 架构师',
    permissions: ALL_PERMISSIONS.map((p) => p.key),
  },
  developer: {
    label: 'Developer / 开发者',
    permissions: ['message.send', 'message.broadcast', 'file.upload', 'file.read', 'feedback.create'],
  },
  reviewer: {
    label: 'Reviewer / 审核者',
    permissions: ['message.send', 'file.upload', 'file.read', 'approval.review', 'feedback.create'],
  },
  observer: {
    label: 'Observer / 观察者',
    permissions: ['file.read', 'feedback.create'],
  },
};
