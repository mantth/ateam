import { useEffect, useMemo, useState } from 'react';
import { Check, Loader2, Search, Trash2, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { ROLE_PRESETS, type Agent, type ChatGroup, type Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { useConfirm } from '../contexts/ConfirmContext';
import type { TranslationKey } from '../i18n/translations';
import { EntityAvatar } from './EntityAvatar';
import { RoleIcon } from './RoleIcon';

interface Props {
  team: Team;
  agents: Agent[];
  group?: ChatGroup | null;
  onClose: () => void;
  onSaved: (group: ChatGroup) => void;
  onDeleted: (group: ChatGroup) => void;
}

export function ChatGroupModal({ team, agents, group = null, onClose, onSaved, onDeleted }: Props) {
  const { lang, t } = usePreferences();
  const confirmDialog = useConfirm();
  const isZh = lang === 'zh';

  const [name, setName] = useState(group?.name || '');
  const [description, setDescription] = useState(group?.description || '');
  const [selectedIds, setSelectedIds] = useState<string[]>(group?.member_agent_ids || []);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setName(group?.name || '');
    setDescription(group?.description || '');
    setSelectedIds(group?.member_agent_ids || []);
    setQuery('');
    setError('');
  }, [group?.id, group?.name, group?.description, group?.member_agent_ids]);

  const normalizedQuery = query.trim().toLowerCase();
  const matchingAgents = useMemo(() => {
    if (!normalizedQuery) return agents;
    return agents.filter((agent) => {
      const roleLabel =
        agent.role in ROLE_PRESETS ? t(`role_${agent.role}` as TranslationKey) : agent.role;
      return (
        agent.name.toLowerCase().includes(normalizedQuery) ||
        agent.role.toLowerCase().includes(normalizedQuery) ||
        roleLabel.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [agents, normalizedQuery, t]);

  const toggleMember = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const formatRoleLabel = (role: string) =>
    role in ROLE_PRESETS ? t(`role_${role}` as TranslationKey) : role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError(t('groupNameRequired'));
      return;
    }
    if (selectedIds.length === 0) {
      setError(t('groupMemberRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: trimmedName,
        description: description.trim(),
        member_agent_ids: selectedIds,
      };
      const saved = group
        ? await api.updateChatGroup(team.id, group.id, payload)
        : await api.createChatGroup(team.id, payload);
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!group || busy) return;
    const confirmed = await confirmDialog({
      title: t('groupDelete'),
      description: t('groupDeleteConfirm', { name: group.name }),
      confirmLabel: t('dialogDelete'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusy(true);
    setError('');
    try {
      await api.deleteChatGroup(team.id, group.id);
      onDeleted(group);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="mobile-sheet-overlay fixed inset-0 z-50 m-0 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_16px_44px_-20px_rgba(0,0,0,0.24)] sm:rounded-2xl dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3 px-6 pb-3 pt-5">
          <div>
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-slate-50">
              <Users className="h-4 w-4 text-indigo-500" />
              {group ? t('groupEditTitle') : t('groupCreateTitle')}
            </h3>
            <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              {t('groupCreateHint')}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-50 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-6 pb-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('groupNameLabel')}
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('groupNamePlaceholder')}
              className="w-full rounded-xl border border-transparent bg-slate-50 px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-transparent focus:bg-white dark:border-transparent dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('groupDescLabel')}
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('groupDescPlaceholder')}
              className="w-full resize-none rounded-xl border border-transparent bg-slate-50 px-3.5 py-2 text-xs text-slate-800 outline-none focus:border-transparent focus:bg-white dark:border-transparent dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
            />
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('groupMembersLabel')}
                <span className="ml-1 text-[10px] font-normal text-slate-400">
                  {t('groupSelectedCount', { n: selectedIds.length })}
                </span>
              </label>
              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                {t('groupMembersHint')}
              </span>
            </div>

            <div className="overflow-hidden rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div className="relative border-b border-slate-200/60 p-2 dark:border-slate-700/60">
                <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('groupSearchMembers')}
                  className="h-7 w-full rounded-lg border border-transparent bg-white pl-7 pr-2 text-[11px] text-slate-700 outline-none focus:border-transparent lg:h-8 dark:border-transparent dark:bg-slate-900 dark:text-slate-200"
                />
              </div>

              <div className="max-h-56 overflow-y-auto p-1">
                {matchingAgents.length === 0 ? (
                  <div className="px-2 py-6 text-center text-[11px] text-slate-400">
                    {agents.length === 0 ? t('noSelectableAgents') : t('groupNoMatchingMembers')}
                  </div>
                ) : (
                  matchingAgents.map((agent) => {
                    const active = selectedIds.includes(agent.id);
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => toggleMember(agent.id)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition ${
                          active
                            ? 'bg-indigo-50 dark:bg-indigo-950/60'
                            : 'hover:bg-white dark:hover:bg-slate-900'
                        }`}
                      >
                        <EntityAvatar
                          id={agent.id}
                          name={agent.name}
                          role={agent.role}
                          online={agent.online}
                          size="xs"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[11px] font-medium text-slate-700 dark:text-slate-200">
                            {agent.name}
                          </span>
                          <span className="flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
                            <RoleIcon role={agent.role} className="h-2.5 w-2.5" />
                            {formatRoleLabel(agent.role)}
                            <span>·</span>
                            <span>{agent.online ? t('online') : isZh ? '离线' : 'Offline'}</span>
                          </span>
                        </span>
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                            active
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 dark:border-slate-600'
                          }`}
                        >
                          {active && <Check className="h-3 w-3" />}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {t('apiErrorPrefix')}
              {error}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 px-6 py-3 dark:border-slate-800">
          {group ? (
            <button
              type="button"
              onClick={() => void handleDelete()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('groupDelete')}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-xl px-3.5 py-2 text-xs text-slate-500 transition hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {group ? t('groupSave') : t('groupCreateBtn')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
