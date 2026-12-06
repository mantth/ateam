import { useState } from 'react';
import {
  Bot,
  KeyRound,
  Plug,
  Plus,
  Shield,
  ShieldCheck,
  Trash2,
  Zap,
  Inbox,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { api } from '../api/client';
import {
  ALL_PERMISSIONS,
  APPROVER_SCOPE_OPTIONS,
  ROLE_PRESETS,
  type Agent,
  type ApprovalMode,
  type ApproverScope,
  type Team,
} from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import { ConnectModal } from './ConnectModal';

interface Props {
  team: Team;
  agents: Agent[];
  onRefresh: () => void;
}

export function AgentRoster({ team, agents, onRefresh }: Props) {
  const { t } = usePreferences();

  const [showCreate, setShowCreate] = useState(false);
  const [connectAgent, setConnectAgent] = useState<Agent | null>(null);
  const [editingPermsId, setEditingPermsId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [role, setRole] = useState('developer');
  const [perms, setPerms] = useState<string[]>(ROLE_PRESETS.developer.permissions);
  const [description, setDescription] = useState('');
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('auto');
  const [approverScope, setApproverScope] = useState<ApproverScope>('any_member');

  const permLabel = (key: string) => t(`perm_${key}` as TranslationKey);
  const roleLabel = (key: string) => t(`role_${key}` as TranslationKey);
  const scopeLabel = (val: string) => t(`scope_${val}_label` as TranslationKey);
  const scopeDesc = (val: string) => t(`scope_${val}_desc` as TranslationKey);

  const handleRoleChange = (nextRole: string) => {
    setRole(nextRole);
    if (ROLE_PRESETS[nextRole]) {
      setPerms([...ROLE_PRESETS[nextRole].permissions]);
    }
  };

  const togglePerm = (list: string[], setList: (v: string[]) => void, perm: string) => {
    if (list.includes(perm)) {
      setList(list.filter((p) => p !== perm));
    } else {
      setList([...list, perm]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const created = await api.createAgent(team.id, {
        name: name.trim(),
        role,
        permissions: perms,
        description: description.trim(),
        approval_mode: approvalMode,
        approver_scope: approverScope,
      });
      setName('');
      setDescription('');
      setShowCreate(false);
      onRefresh();
      setConnectAgent(created);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleTogglePolicy = async (agent: Agent) => {
    setBusyId(agent.id);
    setError('');
    try {
      const nextMode: ApprovalMode =
        agent.approval_mode === 'auto' ? 'require_approval' : 'auto';
      await api.updateAgent(team.id, agent.id, { approval_mode: nextMode });
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleChangeScope = async (agent: Agent, nextScope: ApproverScope) => {
    setBusyId(agent.id);
    setError('');
    try {
      await api.updateAgent(team.id, agent.id, { approver_scope: nextScope });
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleAgentPerm = async (agent: Agent, permKey: string) => {
    setBusyId(agent.id);
    setError('');
    try {
      const nextPerms = agent.permissions.includes(permKey)
        ? agent.permissions.filter((p) => p !== permKey)
        : [...agent.permissions, permKey];
      await api.updateAgent(team.id, agent.id, { permissions: nextPerms });
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleRotateToken = async (agent: Agent) => {
    if (!confirm(t('confirmRotateToken', { name: agent.name }))) return;
    setBusyId(agent.id);
    try {
      const updated = await api.rotateAgentToken(team.id, agent.id);
      onRefresh();
      setConnectAgent(updated);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (agent: Agent) => {
    if (!confirm(t('confirmDeleteAgent', { name: agent.name }))) return;
    setBusyId(agent.id);
    try {
      await api.deleteAgent(team.id, agent.id);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            {t('rosterTitle')}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('rosterSubtitle')}</p>
        </div>
        <button
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" />
          {t('registerAgentBtn')}
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4 dark:border-indigo-900/70 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {t('registerAgentFormTitle')}
            </h3>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              {t('cancel')}
            </button>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('agentNameLabel')}
              </label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('agentNamePlaceholder')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('rolePresetLabel')}
              </label>
              <select
                value={role}
                onChange={(e) => handleRoleChange(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {Object.keys(ROLE_PRESETS).map((k) => (
                  <option key={k} value={k}>
                    {roleLabel(k)}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('approvalModeLabel')}
              </label>
              <select
                value={approvalMode}
                onChange={(e) => setApprovalMode(e.target.value as ApprovalMode)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="auto">{t('modeAutoOption')}</option>
                <option value="require_approval">{t('modeRequireOption')}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('agentDescLabel')}
              </label>
              <input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={t('agentDescPlaceholder')}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('approverScopeLabel')}
              </label>
              <select
                value={approverScope}
                onChange={(e) => setApproverScope(e.target.value as ApproverScope)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                {APPROVER_SCOPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {scopeLabel(opt.value)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('permissionsLabel')}
            </label>
            <div className="flex flex-wrap gap-2">
              {ALL_PERMISSIONS.map((p) => {
                const active = perms.includes(p.key);
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => togglePerm(perms, setPerms, p.key)}
                    className={`rounded-lg border px-2.5 py-1 text-xs transition ${
                      active
                        ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-700 dark:border-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                    }`}
                  >
                    {permLabel(p.key)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700"
            >
              {t('createAndGetToken')}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {agents.map((agent) => {
          const isAuto = agent.approval_mode === 'auto';
          const isExpanded = editingPermsId === agent.id;
          return (
            <div
              key={agent.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="relative flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <Bot className="h-5 w-5" />
                      <span
                        title={agent.online ? t('online') : t('offlineTip')}
                        className={`absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                          agent.online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {agent.name}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {agent.role}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                            agent.online
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400'
                              : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {agent.online ? t('online') : t('offline')}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {agent.description || t('noDescription')}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setConnectAgent(agent)}
                    title={t('connectMcpCliTip')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                  >
                    <Plug className="h-3.5 w-3.5" />
                    {t('connectMcpCli')}
                  </button>
                </div>

                {/* Live Durable Queue Metrics */}
                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <Inbox className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                      {t('pendingInboxLabel')}
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {agent.pending_count}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/50">
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                      <Clock className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                      {t('awaitingApprovalLabel')}
                    </span>
                    <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {agent.awaiting_approval_count}
                    </span>
                  </div>
                </div>

                {/* Agent-level Collaboration Policy Switch */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="flex items-center gap-2">
                    {isAuto ? (
                      <Zap className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <ShieldCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                    )}
                    <div>
                      <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                        {isAuto ? t('policyAutoTitle') : t('policyRequireTitle')}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {isAuto ? t('policyAutoDesc') : scopeDesc(agent.approver_scope)}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!isAuto && (
                      <select
                        disabled={busyId === agent.id}
                        value={agent.approver_scope}
                        onChange={(e) => handleChangeScope(agent, e.target.value as ApproverScope)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                      >
                        {APPROVER_SCOPE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {scopeLabel(opt.value)}
                          </option>
                        ))}
                      </select>
                    )}
                    <button
                      disabled={busyId === agent.id}
                      onClick={() => handleTogglePolicy(agent)}
                      className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                        isAuto
                          ? 'bg-amber-100 text-amber-800 hover:bg-amber-200 dark:bg-amber-950/70 dark:text-amber-300 dark:hover:bg-amber-900/70'
                          : 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70'
                      }`}
                    >
                      {isAuto ? t('switchToRequire') : t('switchToAuto')}
                    </button>
                  </div>
                </div>

                {/* Permissions */}
                <div className="mt-3">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      <Shield className="h-3 w-3" />
                      {t('permsCountLabel')} ({agent.permissions.length})
                    </span>
                    <button
                      onClick={() => setEditingPermsId(isExpanded ? null : agent.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
                    >
                      <SlidersHorizontal className="h-3 w-3" />
                      {isExpanded ? t('collapsePerms') : t('editPerms')}
                    </button>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {isExpanded
                      ? ALL_PERMISSIONS.map((p) => {
                          const has = agent.permissions.includes(p.key);
                          return (
                            <button
                              key={p.key}
                              disabled={busyId === agent.id}
                              onClick={() => handleToggleAgentPerm(agent, p.key)}
                              className={`rounded-md border px-2 py-0.5 text-[11px] transition ${
                                has
                                  ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-700 dark:border-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                                  : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                              }`}
                            >
                              {has ? '✓ ' : '+ '}
                              {permLabel(p.key)}
                            </button>
                          );
                        })
                      : agent.permissions.map((p) => (
                          <span
                            key={p}
                            className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {p}
                          </span>
                        ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-[11px] text-slate-400 dark:border-slate-800">
                <span className="font-mono">ID: {agent.id}</span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleRotateToken(agent)}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  >
                    <KeyRound className="h-3 w-3" />
                    {t('rotateToken')}
                  </button>
                  <button
                    onClick={() => handleDelete(agent)}
                    className="inline-flex items-center gap-1 text-rose-500 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3 w-3" />
                    {t('removeAgent')}
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {agents.length === 0 && (
          <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            {t('noAgentsYet')}
          </div>
        )}
      </div>

      {connectAgent && (
        <ConnectModal agent={connectAgent} team={team} onClose={() => setConnectAgent(null)} />
      )}
    </div>
  );
}
