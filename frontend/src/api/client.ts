import type {
  Agent,
  AgentRun,
  Approval,
  ArtifactFile,
  DetectedRuntime,
  Feedback,
  HealthInfo,
  IDEClientInfo,
  IDESyncResult,
  Message,
  RuntimeType,
  Team,
  TeamRole,
  WorktreeStatus,
} from '../types';

const DEFAULT_TOKEN = 'ateam-commander-dev';

export interface DesktopConnectionInfo {
  is_desktop: boolean;
  base_url: string;
  mcp_url: string;
  admin_token: string;
  data_dir: string;
}

let desktopInfo: DesktopConnectionInfo | null = null;
let desktopInitPromise: Promise<DesktopConnectionInfo | null> | null = null;

export function initDesktopBridge(): Promise<DesktopConnectionInfo | null> {
  if (desktopInitPromise) return desktopInitPromise;
  desktopInitPromise = fetch('/ateam-desktop-config.json', { cache: 'no-store' })
    .then(async (res) => {
      if (!res.ok) return null;
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) return null;
      const data = (await res.json()) as DesktopConnectionInfo;
      if (data && data.is_desktop && data.base_url) {
        desktopInfo = data;
        if (data.admin_token) {
          setStoredToken(data.admin_token);
        }
        return data;
      }
      return null;
    })
    .catch(() => null);
  return desktopInitPromise;
}

export function getDesktopInfo(): DesktopConnectionInfo | null {
  return desktopInfo;
}

export async function pickLocalDirectory(title?: string): Promise<string | null> {
  if (!desktopInfo?.is_desktop) return null;
  const res = await fetch('/ateam-desktop/pick-directory', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title || 'Select Workspace Directory' }),
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { path?: string };
  return data.path || null;
}

export function getStoredToken(): string {
  if (desktopInfo?.admin_token) {
    return desktopInfo.admin_token;
  }
  return localStorage.getItem('ateam_token') || DEFAULT_TOKEN;
}

export function setStoredToken(token: string) {
  localStorage.setItem('ateam_token', token);
}

export function getApiBase(): string {
  return desktopInfo?.base_url ? desktopInfo.base_url.replace(/\/+$/, '') : '';
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(`${getApiBase()}${path}`, { ...init, headers });
  if (res.status === 204) {
    return undefined as unknown as T;
  }
  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const msg = (data as { error?: string })?.error || `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export const api = {
  health: () => request<HealthInfo>('/api/v1/health'),

  listLocalRuntimes: () =>
    request<{ runtimes: DetectedRuntime[] }>('/api/v1/local/runtimes').then((r) => r.runtimes || []),
  testLocalRuntime: (payload: { runtime_type: RuntimeType; binary_path?: string }) =>
    request<{ runtime: DetectedRuntime }>('/api/v1/local/runtimes/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then((r) => r.runtime),
  listIDEClients: () =>
    request<{ clients: IDEClientInfo[] }>('/api/v1/local/ide-clients').then((r) => r.clients || []),
  syncIDEConfig: (payload: { client_type: string; team_id: string; agent_id: string; server_url?: string }) =>
    request<IDESyncResult>('/api/v1/local/ide-config/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getAgentWorktree: (teamId: string, agentId: string) =>
    request<{ worktree: WorktreeStatus; error?: string }>(`/api/v1/teams/${teamId}/agents/${agentId}/worktree`),
  removeAgentWorktree: (teamId: string, agentId: string) =>
    request<{ ok: boolean }>(`/api/v1/teams/${teamId}/agents/${agentId}/worktree`, { method: 'DELETE' }),

  listTeams: () => request<{ teams: Team[] }>('/api/v1/teams').then((r) => r.teams || []),
  createTeam: (payload: { name: string; slug?: string; description?: string }) =>
    request<Team>('/api/v1/teams', { method: 'POST', body: JSON.stringify(payload) }),
  deleteTeam: (teamId: string) =>
    request<void>(`/api/v1/teams/${teamId}`, { method: 'DELETE' }),

  listRoles: (teamId: string) =>
    request<{ roles: TeamRole[] }>(`/api/v1/teams/${teamId}/roles`).then((r) => r.roles || []),
  createRole: (teamId: string, payload: { name: string; description?: string; permissions: string[] }) =>
    request<TeamRole>(`/api/v1/teams/${teamId}/roles`, { method: 'POST', body: JSON.stringify(payload) }),
  updateRole: (
    teamId: string,
    roleId: string,
    payload: { name: string; description?: string; permissions: string[] },
  ) =>
    request<TeamRole>(`/api/v1/teams/${teamId}/roles/${roleId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteRole: (teamId: string, roleId: string) =>
    request<void>(`/api/v1/teams/${teamId}/roles/${roleId}`, { method: 'DELETE' }),

  listAgents: (teamId: string) =>
    request<{ agents: Agent[] }>(`/api/v1/teams/${teamId}/agents`).then((r) => r.agents || []),
  createAgent: (
    teamId: string,
    payload: {
      name: string;
      role: string;
      permissions?: string[];
      description?: string;
      approval_mode: string;
      approver_scope: string;
      runtime_type?: RuntimeType;
      binary_path?: string;
      working_dir?: string;
      worktree_enabled?: boolean;
      auto_dispatch?: boolean;
      extra_args?: string[];
      max_hops?: number;
    },
  ) => request<Agent>(`/api/v1/teams/${teamId}/agents`, { method: 'POST', body: JSON.stringify(payload) }),
  updateAgent: (
    teamId: string,
    agentId: string,
    payload: Partial<{
      name: string;
      role: string;
      permissions: string[];
      description: string;
      approval_mode: string;
      approver_scope: string;
      runtime_type: RuntimeType;
      binary_path: string;
      working_dir: string;
      worktree_enabled: boolean;
      auto_dispatch: boolean;
      extra_args: string[];
      session_id: string;
      max_hops: number;
    }>,
  ) => request<Agent>(`/api/v1/teams/${teamId}/agents/${agentId}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  rotateAgentToken: (teamId: string, agentId: string) =>
    request<Agent>(`/api/v1/teams/${teamId}/agents/${agentId}/rotate-token`, { method: 'POST' }),
  dispatchAgent: (teamId: string, agentId: string) =>
    request<{ ok: boolean; agent_id: string }>(`/api/v1/teams/${teamId}/agents/${agentId}/dispatch`, {
      method: 'POST',
    }),
  deleteAgent: (teamId: string, agentId: string) =>
    request<void>(`/api/v1/teams/${teamId}/agents/${agentId}`, { method: 'DELETE' }),

  listAgentRuns: (
    teamId: string,
    params: { agent_id?: string; status?: string; limit?: number } = {},
  ) => {
    const sp = new URLSearchParams();
    if (params.agent_id) sp.set('agent_id', params.agent_id);
    if (params.status) sp.set('status', params.status);
    if (params.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return request<{ runs: AgentRun[] }>(`/api/v1/teams/${teamId}/runs${qs ? `?${qs}` : ''}`).then(
      (r) => r.runs || [],
    );
  },
  getAgentRunLogs: (teamId: string, runId: string) =>
    request<{ run_id: string; logs: string }>(`/api/v1/teams/${teamId}/runs/${runId}/logs`),
  cancelAgentRun: (teamId: string, runId: string) =>
    request<{ ok: boolean; run_id: string }>(`/api/v1/teams/${teamId}/runs/${runId}/cancel`, {
      method: 'POST',
    }),

  listMessages: (
    teamId: string,
    params: { q?: string; kind?: string; sender?: string; limit?: number; before_seq?: number; since_seq?: number } = {},
  ) => {
    const sp = new URLSearchParams();
    sp.set('limit', String(params.limit || 30));
    if (params.q) sp.set('q', params.q);
    if (params.kind && params.kind !== 'all') sp.set('kind', params.kind);
    if (params.sender) sp.set('sender', params.sender);
    if (params.before_seq && params.before_seq > 0) sp.set('before_seq', String(params.before_seq));
    if (params.since_seq && params.since_seq > 0) sp.set('since_seq', String(params.since_seq));
    return request<{ messages: Message[] }>(`/api/v1/teams/${teamId}/messages?${sp.toString()}`).then(
      (r) => r.messages || [],
    );
  },
  sendMessage: (
    teamId: string,
    payload: {
      target_type: 'agent' | 'role' | 'team';
      target_agent_ids?: string[];
      target_role?: string;
      kind: string;
      title: string;
      body: string;
      file_ids?: string[];
      parent_id?: string;
      force_approval?: boolean;
      bypass_approval?: boolean;
    },
  ) => request<Message>(`/api/v1/teams/${teamId}/messages`, { method: 'POST', body: JSON.stringify(payload) }),
  updateMessage: (
    teamId: string,
    messageId: string,
    payload: { title?: string; body?: string; kind?: string; file_ids?: string[] },
  ) =>
    request<Message>(`/api/v1/teams/${teamId}/messages/${messageId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  deleteMessage: (teamId: string, messageId: string) =>
    request<void>(`/api/v1/teams/${teamId}/messages/${messageId}`, { method: 'DELETE' }),

  listApprovals: (teamId: string, status = 'all') =>
    request<{ approvals: Approval[] }>(`/api/v1/teams/${teamId}/approvals?status=${status}`).then(
      (r) => r.approvals || [],
    ),
  reviewApproval: (
    teamId: string,
    approvalId: string,
    payload: { decision: 'approved' | 'rejected' | 'changes_requested'; note?: string },
  ) =>
    request<Approval>(`/api/v1/teams/${teamId}/approvals/${approvalId}/review`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listFiles: (
    teamId: string,
    params: { q?: string; name?: string; uploader?: string; limit?: number } = {},
  ) => {
    const sp = new URLSearchParams();
    if (params.q) sp.set('q', params.q);
    if (params.name) sp.set('name', params.name);
    if (params.uploader) sp.set('uploader', params.uploader);
    if (params.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return request<{ files: ArtifactFile[] }>(`/api/v1/teams/${teamId}/files${qs ? `?${qs}` : ''}`).then(
      (r) => r.files || [],
    );
  },
  uploadFile: (teamId: string, file: File, description?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (description) fd.append('description', description);
    return request<ArtifactFile>(`/api/v1/teams/${teamId}/files`, { method: 'POST', body: fd });
  },
  uploadTextFile: (teamId: string, payload: { name: string; content: string; description?: string; content_type?: string }) =>
    request<ArtifactFile>(`/api/v1/teams/${teamId}/files`, { method: 'POST', body: JSON.stringify(payload) }),
  getFileContentText: async (teamId: string, fileId: string): Promise<string> => {
    const token = getStoredToken();
    const res = await fetch(`${getApiBase()}/api/v1/teams/${teamId}/files/${fileId}/content`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  },
  getFileDownloadUrl: (teamId: string, fileId: string) =>
    `${getApiBase()}/api/v1/teams/${teamId}/files/${fileId}/content?download=1&token=${encodeURIComponent(getStoredToken())}`,
  deleteFile: (teamId: string, fileId: string) =>
    request<void>(`/api/v1/teams/${teamId}/files/${fileId}`, { method: 'DELETE' }),

  listFeedbacks: (teamId: string, params: { message_id?: string; file_id?: string } = {}) => {
    const q = new URLSearchParams();
    if (params.message_id) q.set('message_id', params.message_id);
    if (params.file_id) q.set('file_id', params.file_id);
    return request<{ feedbacks: Feedback[] }>(`/api/v1/teams/${teamId}/feedbacks?${q.toString()}`).then(
      (r) => r.feedbacks || [],
    );
  },
  createFeedback: (
    teamId: string,
    payload: { message_id?: string; file_id?: string; kind: string; content: string },
  ) => request<Feedback>(`/api/v1/teams/${teamId}/feedbacks`, { method: 'POST', body: JSON.stringify(payload) }),
};

export function createTeamWebSocket(teamId: string, onEvent: (ev: { type: string; team_id: string; payload: unknown }) => void) {
  const token = encodeURIComponent(getStoredToken());
  const base = getApiBase();
  let wsOrigin: string;
  if (base) {
    wsOrigin = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  } else {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    wsOrigin = `${proto}//${window.location.host}`;
  }
  const url = `${wsOrigin}/api/v1/ws?team_id=${encodeURIComponent(teamId)}&token=${token}`;
  const ws = new WebSocket(url);
  ws.onmessage = (evt) => {
    try {
      const parsed = JSON.parse(evt.data);
      onEvent(parsed);
    } catch {
      // ignore non-json frames
    }
  };
  return ws;
}
