import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  MessageSquarePlus,
  Bot,
  User,
  Cpu,
  CheckCheck,
  Clock,
  AlertCircle,
  Loader2,
  X,
  Upload,
  Search,
  Pencil,
  Trash2,
  Check,
  Eye,
  Download,
} from 'lucide-react';
import { api } from '../api/client';
import { ROLE_PRESETS, type Agent, type ArtifactFile, type Delivery, type Message, type Team, type TeamRole } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import { MarkdownBody } from './CodeDocRenderer';
import { FilePreviewModal } from './FilePreviewModal';

interface Props {
  team: Team;
  agents: Agent[];
  roles: TeamRole[];
  messages: Message[];
  files: ArtifactFile[];
  onRefresh: () => void;
}

const DELIVERY_CLS: Record<string, { key: TranslationKey; cls: string }> = {
  awaiting_approval: {
    key: 'del_awaiting_approval',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  },
  pending: {
    key: 'del_pending',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
  },
  delivered: {
    key: 'del_delivered',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  acked: {
    key: 'del_acked',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  rejected: {
    key: 'del_rejected',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  },
  changes_requested: {
    key: 'del_changes_requested',
    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/70',
  },
};

const FEEDBACK_CLS: Record<string, { key: TranslationKey; cls: string }> = {
  suggestion: {
    key: 'fb_suggestion',
    cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  question: {
    key: 'fb_question',
    cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  change_request: {
    key: 'fb_change_request',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  issue: {
    key: 'fb_issue',
    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  comment: {
    key: 'fb_comment',
    cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  praise: {
    key: 'fb_praise',
    cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

export function CollaborationFeed({ team, agents, roles, messages, files, onRefresh }: Props) {
  const { t } = usePreferences();

  // Dynamic role list: built-in presets + team custom role templates + any custom roles currently assigned to team agents
  const availableRoles = Array.from(
    new Set([
      ...Object.keys(ROLE_PRESETS),
      ...roles.map((r) => r.name),
      ...agents.map((a) => a.role).filter(Boolean),
    ]),
  );

  const [targetType, setTargetType] = useState<'team' | 'agent' | 'role'>('team');
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [targetRole, setTargetRole] = useState('developer');
  const [kind, setKind] = useState('doc_sync');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [attachedFileIds, setAttachedFileIds] = useState<string[]>([]);
  const [forceApproval, setForceApproval] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  // Server-side search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [searchKind, setSearchKind] = useState('all');
  const [filteredMessages, setFilteredMessages] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Message edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // In-page file preview modal
  const [previewFile, setPreviewFile] = useState<ArtifactFile | null>(null);

  // Per-message bidirectional feedback composer
  const [fbText, setFbText] = useState<Record<string, string>>({});
  const [fbKind, setFbKind] = useState<Record<string, string>>({});
  const [fbBusy, setFbBusy] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isFiltering = searchQuery.trim() !== '' || searchKind !== 'all';

  useEffect(() => {
    if (!isFiltering) {
      setFilteredMessages(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.listMessages(team.id, {
          q: searchQuery.trim() || undefined,
          kind: searchKind !== 'all' ? searchKind : undefined,
          limit: 80,
        });
        if (!cancelled) setFilteredMessages(res);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [team.id, searchQuery, searchKind, isFiltering, messages]);

  const displayedMessages = isFiltering ? filteredMessages ?? [] : messages;

  const toggleTargetAgent = (id: string) => {
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadFile(team.id, file, title || 'attachment');
      setAttachedFileIds((prev) => [...prev, uploaded.id]);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() && !title.trim() && attachedFileIds.length === 0) return;
    setSending(true);
    setError('');
    try {
      await api.sendMessage(team.id, {
        target_type: targetType,
        target_agent_ids: targetType === 'agent' ? selectedAgents : undefined,
        target_role: targetType === 'role' ? targetRole : undefined,
        kind,
        title: title.trim(),
        body: body.trim(),
        file_ids: attachedFileIds,
        force_approval: forceApproval,
      });
      setTitle('');
      setBody('');
      setAttachedFileIds([]);
      setForceApproval(false);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const startEdit = (msg: Message) => {
    setEditingId(msg.id);
    setEditTitle(msg.title);
    setEditBody(msg.body);
  };

  const handleSaveEdit = async (msgId: string) => {
    setEditBusy(true);
    setError('');
    try {
      await api.updateMessage(team.id, msgId, {
        title: editTitle,
        body: editBody,
      });
      setEditingId(null);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteMessage = async (msg: Message) => {
    if (!confirm(t('confirmDeleteMsg', { seq: msg.seq, title: msg.title || msg.id }))) {
      return;
    }
    setError('');
    try {
      await api.deleteMessage(team.id, msg.id);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleSubmitFeedback = async (messageId: string) => {
    const content = (fbText[messageId] || '').trim();
    if (!content) return;
    setFbBusy(messageId);
    setError('');
    try {
      await api.createFeedback(team.id, {
        message_id: messageId,
        kind: fbKind[messageId] || 'suggestion',
        content,
      });
      setFbText((prev) => ({ ...prev, [messageId]: '' }));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFbBusy(null);
    }
  };

  const fileById = new Map(files.map((f) => [f.id, f]));

  return (
    <div className="space-y-6">
      {/* Commander Composer */}
      <form
        onSubmit={handleSend}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Send className="h-3.5 w-3.5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                {t('composerTitle')}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {t('composerSubtitle')}
              </p>
            </div>
          </div>

          <select
            value={kind}
            onChange={(e) => setKind(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="doc_sync">{t('kind_doc_sync')}</option>
            <option value="handoff">{t('kind_handoff')}</option>
            <option value="task">{t('kind_task')}</option>
            <option value="question">{t('kind_question')}</option>
            <option value="update">{t('kind_update')}</option>
          </select>
        </div>

        {/* Target Selector */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500 dark:text-slate-400">{t('targetLabel')}</span>
          {(['team', 'agent', 'role'] as const).map((tt) => (
            <button
              key={tt}
              type="button"
              onClick={() => setTargetType(tt)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                targetType === tt
                  ? 'bg-slate-900 text-white dark:bg-indigo-600'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              {tt === 'team' ? t('targetTeam') : tt === 'agent' ? t('targetAgent') : t('targetRole')}
            </button>
          ))}

          {targetType === 'role' && (
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  @{r}
                </option>
              ))}
            </select>
          )}
        </div>

        {targetType === 'agent' && (
          <div className="flex flex-wrap gap-1.5">
            {agents.map((a) => {
              const active = selectedAgents.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleTargetAgent(a.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                    active
                      ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-700 dark:border-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${a.online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'}`}
                  />
                  <span className="font-mono">{a.name}</span>
                  {a.approval_mode === 'require_approval' && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400">
                      {t('needApprovalTag')}
                    </span>
                  )}
                </button>
              );
            })}
            {agents.length === 0 && (
              <span className="text-xs text-slate-400">{t('noSelectableAgents')}</span>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('msgTitlePlaceholder')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-950"
          />
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t('msgBodyPlaceholder')}
            className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs leading-relaxed outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-950"
          />
        </div>

        {/* Attached files */}
        {attachedFileIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachedFileIds.map((fid) => {
              const f = fileById.get(fid);
              return (
                <span
                  key={fid}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  <Paperclip className="h-3 w-3" />
                  {f ? f.name : fid}
                  <button
                    type="button"
                    onClick={() => setAttachedFileIds((p) => p.filter((x) => x !== fid))}
                    className="text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-200"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <input ref={fileInputRef} type="file" onChange={handleQuickUpload} className="hidden" />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              {t('uploadAttachment')}
            </button>

            {files.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value && !attachedFileIds.includes(e.target.value)) {
                    setAttachedFileIds((prev) => [...prev, e.target.value]);
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <option value="">{t('attachExistingFile')}</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} (v{f.version})
                  </option>
                ))}
              </select>
            )}

            <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
              <input
                type="checkbox"
                checked={forceApproval}
                onChange={(e) => setForceApproval(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              {t('forceApproval')}
            </label>
          </div>

          <button
            type="submit"
            disabled={sending || (targetType === 'agent' && selectedAgents.length === 0)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? t('sending') : t('sendMsg')}
          </button>
        </div>
      </form>

      {/* Server-side Message Search & Filter */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t('searchMsgPlaceholder')}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-8 text-xs outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={searchKind}
          onChange={(e) => setSearchKind(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value="all">{t('allKinds')}</option>
          <option value="doc_sync">{t('kind_doc_sync')}</option>
          <option value="handoff">{t('kind_handoff')}</option>
          <option value="task">{t('kind_task')}</option>
          <option value="question">{t('kind_question')}</option>
          <option value="update">{t('kind_update')}</option>
          <option value="feedback_notice">{t('kind_feedback_notice')}</option>
          <option value="approval_notice">{t('kind_approval_notice')}</option>
        </select>
        {searching && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
        {isFiltering && (
          <span className="text-[11px] text-slate-500 dark:text-slate-400">
            {t('matchedCount', { n: displayedMessages.length })}
          </span>
        )}
      </div>

      {/* Message Stream */}
      <div className="space-y-4">
        {displayedMessages.map((msg) => (
          <div
            key={msg.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3.5 dark:border-slate-800 dark:bg-slate-900"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    msg.sender_type === 'human'
                      ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400'
                      : msg.sender_type === 'system'
                        ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {msg.sender_type === 'human' ? (
                    <User className="h-4 w-4" />
                  ) : msg.sender_type === 'system' ? (
                    <Cpu className="h-4 w-4" />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {msg.sender_name}
                    </span>
                    {msg.sender_role && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                        {msg.sender_role}
                      </span>
                    )}
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {msg.kind}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">#{msg.seq}</span>
                    {msg.edited_at && (
                      <span
                        title={`${t('lastEditedAt')} ${new Date(msg.edited_at).toLocaleString()}`}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400"
                      >
                        {t('editedBadge')}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400 dark:text-slate-500">
                    {new Date(msg.created_at).toLocaleString()} · {t('targetPrefix')}
                    {msg.target_type === 'team'
                      ? t('targetAllTeam')
                      : msg.target_type === 'role'
                        ? `${t('targetRolePrefix')}${msg.target_role}`
                        : t('targetDirectAgent')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500">
                  {msg.id}
                </span>
                <button
                  type="button"
                  onClick={() => startEdit(msg)}
                  title={t('editMessage')}
                  className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMessage(msg)}
                  title={t('deleteMessage')}
                  className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Body (or Inline Editor) */}
            {editingId === msg.id ? (
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 dark:border-indigo-900/60 dark:bg-indigo-950/30">
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder={t('titlePlaceholder')}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <textarea
                  rows={3}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                  >
                    {t('cancel')}
                  </button>
                  <button
                    type="button"
                    disabled={editBusy}
                    onClick={() => handleSaveEdit(msg.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    {t('saveChanges')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {msg.title && (
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {msg.title}
                  </h4>
                )}
                {msg.body && <MarkdownBody content={msg.body} />}
              </div>
            )}

            {/* Attached Files (Click to Preview In-Page with Syntax Highlighting) */}
            {msg.files && msg.files.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {msg.files.map((f) => (
                  <div
                    key={f.id}
                    className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-700 transition hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500"
                  >
                    <button
                      type="button"
                      onClick={() => setPreviewFile(f)}
                      title={t('clickPreviewTip')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 transition hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                    >
                      <Eye className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                      <span className="font-mono font-medium">{f.name}</span>
                      <span className="font-mono text-[10px] text-slate-400">
                        v{f.version} · {(f.size_bytes / 1024).toFixed(1)}KB
                      </span>
                    </button>
                    <a
                      href={api.getFileDownloadUrl(team.id, f.id)}
                      target="_blank"
                      rel="noreferrer"
                      title={t('downloadOriginal')}
                      className="border-l border-slate-200 px-2 py-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                ))}
              </div>
            )}

            {/* Durable Delivery / Ack Matrix */}
            {msg.deliveries && msg.deliveries.length > 0 && (
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {t('deliverySectionTitle')}
                </div>
                <div className="flex flex-wrap gap-2">
                  {msg.deliveries.map((d: Delivery) => {
                    const b = DELIVERY_CLS[d.status];
                    const cls =
                      b?.cls ||
                      'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
                    const label = b ? t(b.key) : d.status;
                    return (
                      <div
                        key={d.id}
                        title={`delivery=${d.id} | attempts=${d.attempts}${d.ack_note ? ` | note=${d.ack_note}` : ''}`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${cls}`}
                      >
                        {d.status === 'acked' ? (
                          <CheckCheck className="h-3 w-3" />
                        ) : d.status === 'awaiting_approval' ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        <span className="font-mono font-semibold">
                          {d.recipient_name || d.recipient_agent_id}
                        </span>
                        <span>· {label}</span>
                        {d.attempts > 0 && (
                          <span className="opacity-70">
                            ({d.attempts}
                            {t('attemptsUnit')})
                          </span>
                        )}
                        {d.ack_note && (
                          <span className="max-w-44 truncate opacity-80">「{d.ack_note}」</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bidirectional Feedback & Suggestions */}
            <div className="border-t border-slate-100 pt-3 space-y-2.5 dark:border-slate-800">
              {msg.feedbacks && msg.feedbacks.length > 0 && (
                <div className="space-y-2">
                  {msg.feedbacks.map((fb) => {
                    const fk = FEEDBACK_CLS[fb.kind] || FEEDBACK_CLS.comment;
                    return (
                      <div
                        key={fb.id}
                        className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60"
                      >
                        <span
                          className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${fk.cls}`}
                        >
                          {t(fk.key)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                              {fb.author_name}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ({fb.author_type === 'human' ? t('humanTag') : 'Agent'}) ·{' '}
                              {new Date(fb.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                            {fb.content}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={fbKind[msg.id] || 'suggestion'}
                  onChange={(e) => setFbKind((p) => ({ ...p, [msg.id]: e.target.value }))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600 outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  <option value="suggestion">{t('fb_suggestion')}</option>
                  <option value="question">{t('fb_question')}</option>
                  <option value="change_request">{t('fb_change_request')}</option>
                  <option value="issue">{t('fb_issue')}</option>
                  <option value="comment">{t('fb_comment')}</option>
                </select>
                <input
                  value={fbText[msg.id] || ''}
                  onChange={(e) => setFbText((p) => ({ ...p, [msg.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmitFeedback(msg.id);
                    }
                  }}
                  placeholder={t('feedbackPlaceholder')}
                  className="min-w-52 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  disabled={fbBusy === msg.id || !(fbText[msg.id] || '').trim()}
                  onClick={() => handleSubmitFeedback(msg.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  {t('sendFeedback')}
                </button>
              </div>
            </div>
          </div>
        ))}

        {displayedMessages.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            {isFiltering ? t('noMatchingMessages') : t('noMessagesYet')}
          </div>
        )}
      </div>

      {previewFile && (
        <FilePreviewModal
          teamId={team.id}
          file={previewFile}
          onClose={() => setPreviewFile(null)}
          onFeedbackCreated={onRefresh}
        />
      )}
    </div>
  );
}
