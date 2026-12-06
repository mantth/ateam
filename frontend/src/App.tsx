import { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  FolderGit2,
  MessageSquare,
  Plus,
  RefreshCw,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  KeyRound,
  Layers,
} from 'lucide-react';
import { api, createTeamWebSocket, getStoredToken, setStoredToken } from './api/client';
import type { Agent, Approval, ArtifactFile, HealthInfo, Message, Team } from './types';
import { CollaborationFeed } from './components/CollaborationFeed';
import { ApprovalQueue } from './components/ApprovalQueue';
import { AgentRoster } from './components/AgentRoster';
import { FileVault } from './components/FileVault';

type Tab = 'feed' | 'approvals' | 'agents' | 'files';

export default function App() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<string>('');
  const [activeTab, setActiveTab] = useState<Tab>('feed');

  const [agents, setAgents] = useState<Agent[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [approvals, setApprovals] = useState<Approval[]>([]);
  const [files, setFiles] = useState<ArtifactFile[]>([]);
  const [health, setHealth] = useState<HealthInfo | null>(null);

  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Create team modal
  const [showCreateTeam, setShowCreateTeam] = useState(false);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamDesc, setNewTeamDesc] = useState('');

  // Token config modal
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [tokenDraft, setTokenDraft] = useState(getStoredToken());

  const selectedTeam = teams.find((t) => t.id === selectedTeamId) || null;
  const pendingApprovalCount = approvals.filter((a) => a.status === 'pending').length;

  const loadTeams = useCallback(async () => {
    try {
      const [ts, h] = await Promise.all([api.listTeams(), api.health().catch(() => null)]);
      setTeams(ts);
      if (h) setHealth(h);
      setSelectedTeamId((prev) => {
        if (prev && ts.some((t) => t.id === prev)) return prev;
        return ts[0]?.id || '';
      });
      setError('');
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  const loadTeamData = useCallback(async (teamId: string) => {
    if (!teamId) return;
    setLoading(true);
    try {
      const [ag, ms, ap, fl] = await Promise.all([
        api.listAgents(teamId),
        api.listMessages(teamId, 80),
        api.listApprovals(teamId, 'all'),
        api.listFiles(teamId),
      ]);
      setAgents(ag);
      setMessages(ms);
      setApprovals(ap);
      setFiles(fl);
      setError('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTeams();
  }, [loadTeams]);

  useEffect(() => {
    if (!selectedTeamId) return;
    loadTeamData(selectedTeamId);

    // Live WebSocket updates for team isolation channel
    let ws: WebSocket | null = null;
    let reconnectTimer: number | undefined;
    let closed = false;

    const connect = () => {
      if (closed) return;
      ws = createTeamWebSocket(selectedTeamId, () => {
        loadTeamData(selectedTeamId);
        loadTeams();
      });
      ws.onopen = () => setWsConnected(true);
      ws.onclose = () => {
        setWsConnected(false);
        if (!closed) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
      ws.onerror = () => {
        setWsConnected(false);
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (ws) ws.close();
    };
  }, [selectedTeamId, loadTeamData, loadTeams]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    try {
      const created = await api.createTeam({
        name: newTeamName.trim(),
        description: newTeamDesc.trim(),
      });
      setNewTeamName('');
      setNewTeamDesc('');
      setShowCreateTeam(false);
      await loadTeams();
      setSelectedTeamId(created.id);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSaveToken = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredToken(tokenDraft.trim());
    setShowTokenModal(false);
    loadTeams();
  };

  const refreshAll = useCallback(() => {
    loadTeams();
    if (selectedTeamId) loadTeamData(selectedTeamId);
  }, [loadTeams, loadTeamData, selectedTeamId]);

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Left Sidebar */}
      <aside className="flex w-68 shrink-0 flex-col border-r border-slate-200 bg-white">
        {/* Brand */}
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-slate-900">ATeam Hub</div>
              <div className="text-[11px] text-slate-400">多 Agent 协作总线</div>
            </div>
          </div>
          <span
            title={wsConnected ? 'WebSocket 实时事件已连接' : 'WebSocket 重连中'}
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${
              wsConnected ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
            }`}
          >
            {wsConnected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {wsConnected ? '实时' : '离线'}
          </span>
        </div>

        {/* Team Isolation Switcher */}
        <div className="border-b border-slate-100 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              隔离团队 ({teams.length})
            </span>
            <button
              onClick={() => setShowCreateTeam(true)}
              className="inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50"
            >
              <Plus className="h-3 w-3" />
              新建
            </button>
          </div>
          <div className="space-y-1">
            {teams.map((t) => {
              const active = t.id === selectedTeamId;
              return (
                <button
                  key={t.id}
                  onClick={() => setSelectedTeamId(t.id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-left text-xs transition ${
                    active
                      ? 'bg-indigo-50 font-semibold text-indigo-700'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{t.name}</span>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {(t.pending_approvals || 0) > 0 && (
                      <span className="rounded-full bg-amber-500 px-1.5 py-0.2 text-[10px] font-bold text-white">
                        {t.pending_approvals}
                      </span>
                    )}
                    <span className="font-mono text-[10px] opacity-60">{t.agent_count ?? 0}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-1 p-3">
          <button
            onClick={() => setActiveTab('feed')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
              activeTab === 'feed'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <MessageSquare className="h-4 w-4" />
              协作消息流
            </span>
            <span className="font-mono text-[11px] opacity-70">{messages.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('approvals')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
              activeTab === 'approvals'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4" />
              审批队列
            </span>
            {pendingApprovalCount > 0 && (
              <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white">
                {pendingApprovalCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('agents')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
              activeTab === 'agents'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bot className="h-4 w-4" />
              Agent 成员与权限
            </span>
            <span className="font-mono text-[11px] opacity-70">
              {agents.filter((a) => a.online).length}/{agents.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('files')}
            className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-medium transition ${
              activeTab === 'files'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <FolderGit2 className="h-4 w-4" />
              协作文件库
            </span>
            <span className="font-mono text-[11px] opacity-70">{files.length}</span>
          </button>
        </nav>

        {/* Runtime Info & Auth */}
        <div className="border-t border-slate-100 p-4 space-y-2 text-[11px] text-slate-500">
          {health && (
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span>DB: {health.db_driver}</span>
              <span>Bus: {health.broker_backend}</span>
            </div>
          )}
          <button
            onClick={() => {
              setTokenDraft(getStoredToken());
              setShowTokenModal(true);
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
          >
            <KeyRound className="h-3.5 w-3.5" />
            指挥官凭据配置
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-y-auto">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white/90 px-8 py-4 backdrop-blur-sm">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base font-bold text-slate-900">
                {selectedTeam ? selectedTeam.name : '请选择或创建团队'}
              </h1>
              {selectedTeam && (
                <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] text-slate-500">
                  {selectedTeam.id}
                </span>
              )}
            </div>
            {selectedTeam?.description && (
              <p className="mt-0.5 text-xs text-slate-500">{selectedTeam.description}</p>
            )}
          </div>
          <button
            onClick={refreshAll}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            刷新
          </button>
        </header>

        <div className="mx-auto max-w-5xl px-8 py-6">
          {error && (
            <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700">
              接口请求失败：{error}
            </div>
          )}

          {selectedTeam ? (
            <>
              {activeTab === 'feed' && (
                <CollaborationFeed
                  team={selectedTeam}
                  agents={agents}
                  messages={messages}
                  files={files}
                  onRefresh={refreshAll}
                />
              )}
              {activeTab === 'approvals' && (
                <ApprovalQueue
                  team={selectedTeam}
                  approvals={approvals}
                  onRefresh={refreshAll}
                />
              )}
              {activeTab === 'agents' && (
                <AgentRoster team={selectedTeam} agents={agents} onRefresh={refreshAll} />
              )}
              {activeTab === 'files' && (
                <FileVault team={selectedTeam} files={files} onRefresh={refreshAll} />
              )}
            </>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-14 text-center">
              <p className="text-sm text-slate-600">还没有团队工作区</p>
              <button
                onClick={() => setShowCreateTeam(true)}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                创建第一个隔离团队
              </button>
            </div>
          )}
        </div>
      </main>

      {/* Create Team Modal */}
      {showCreateTeam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateTeam}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">新建隔离团队</h3>
            <p className="text-xs text-slate-500">
              不同团队之间的 Agent 凭据、消息流、文件库和审批队列完全隔离。
            </p>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">团队名称 *</label>
              <input
                required
                value={newTeamName}
                onChange={(e) => setNewTeamName(e.target.value)}
                placeholder="例如：支付引擎研发组"
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700">团队描述</label>
              <textarea
                rows={2}
                value={newTeamDesc}
                onChange={(e) => setNewTeamDesc(e.target.value)}
                placeholder="项目目标或协作范围..."
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateTeam(false)}
                className="rounded-xl px-3.5 py-2 text-xs text-slate-500 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                创建团队
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Token Config Modal */}
      {showTokenModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveToken}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-4"
          >
            <h3 className="text-base font-semibold text-slate-900">指挥官访问 Token</h3>
            <p className="text-xs text-slate-500">
              默认开发凭据为 <span className="font-mono">ateam-commander-dev</span>（可通过后端环境变量{' '}
              <span className="font-mono">ATEAM_ADMIN_TOKEN</span> 自定义）。
            </p>
            <input
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3.5 py-2 font-mono text-xs outline-none focus:border-indigo-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowTokenModal(false)}
                className="rounded-xl px-3.5 py-2 text-xs text-slate-500 hover:bg-slate-100"
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
              >
                保存并重连
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
