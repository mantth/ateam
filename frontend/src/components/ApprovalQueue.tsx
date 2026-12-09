import { useMemo, useState } from 'react';
import { useConfirm } from '../contexts/ConfirmContext';
import {
  CheckCircle2,
  XCircle,
  MessageSquareWarning,
  ArrowRight,
  Clock,
  ShieldAlert,
  Eye,
  Download,
  Trash2,
  Filter,
  Hash,
  MessageSquare,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import type { Approval, ArtifactFile, ChatGroup, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import { MarkdownBody } from './CodeDocRenderer';
import { FilePreviewModal } from './FilePreviewModal';

interface Props {
  team: Team;
  approvals: Approval[];
  groups: ChatGroup[];
  onRefresh: () => void;
}

type ApprovalSourceKind = 'chatroom' | 'dm' | 'group' | 'unknown';

interface ApprovalSource {
  kind: ApprovalSourceKind;
  key: string;
  label: string;
}

const STATUS_STYLE: Record<string, { key: TranslationKey; cls: string }> = {
  pending: {
    key: 'app_pending',
    cls: 'bg-amber-50 text-amber-700 border-transparent dark:bg-amber-950/50 dark:text-amber-300 dark:border-transparent',
  },
  approved: {
    key: 'app_approved',
    cls: 'bg-emerald-50 text-emerald-700 border-transparent dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-transparent',
  },
  rejected: {
    key: 'app_rejected',
    cls: 'bg-rose-50 text-rose-700 border-transparent dark:bg-rose-950/50 dark:text-rose-300 dark:border-transparent',
  },
  changes_requested: {
    key: 'app_changes_requested',
    cls: 'bg-indigo-50 text-indigo-700 border-transparent dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-transparent',
  },
};

const SOURCE_ICON = {
  chatroom: Hash,
  dm: MessageSquare,
  group: Users,
  unknown: ShieldAlert,
} as const;

export function ApprovalQueue({ team, approvals, groups, onRefresh }: Props) {
  const { t } = usePreferences();
  const confirmDialog = useConfirm();
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [sourceFilter, setSourceFilter] = useState('all');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<ArtifactFile | null>(null);
  const [error, setError] = useState('');

  const groupNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const group of groups) map.set(group.id, group.name);
    return map;
  }, [groups]);

  const sourceOf = (ap: Approval): ApprovalSource => {
    const msg = ap.message;
    if (!msg) {
      return {
        kind: 'unknown',
        key: 'unknown',
        label: t('approvalSourceUnknown'),
      };
    }
    if (msg.group_id) {
      const name = groupNameById.get(msg.group_id) || msg.group_id;
      return {
        kind: 'group',
        key: `group:${msg.group_id}`,
        label: `${t('approvalSourceGroup')} · ${name}`,
      };
    }
    if (msg.target_type === 'agent' && (msg.target_agent_ids?.length ?? 0) === 1) {
      return {
        kind: 'dm',
        key: 'dm',
        label: `${t('approvalSourceDm')} · ${ap.target_agent_name}`,
      };
    }
    return {
      kind: 'chatroom',
      key: 'chatroom',
      label: t('approvalSourceChatroom'),
    };
  };

  const sourceOptions = useMemo(() => {
    const groupSources = new Map<string, string>();
    let hasChatroom = false;
    let hasDm = false;
    let hasUnknown = false;
    for (const ap of approvals) {
      const src = sourceOf(ap);
      if (src.kind === 'group') groupSources.set(src.key, src.label);
      else if (src.kind === 'chatroom') hasChatroom = true;
      else if (src.kind === 'dm') hasDm = true;
      else hasUnknown = true;
    }
    const options = [{ value: 'all', label: t('approvalSourceAll') }];
    if (hasChatroom) options.push({ value: 'chatroom', label: t('approvalSourceChatroom') });
    if (hasDm) options.push({ value: 'dm', label: t('approvalSourceDm') });
    for (const [value, label] of groupSources) options.push({ value, label });
    if (hasUnknown) options.push({ value: 'unknown', label: t('approvalSourceUnknown') });
    return options;
  }, [approvals, groupNameById, t]);

  const activeSourceFilter = sourceOptions.some((option) => option.value === sourceFilter)
    ? sourceFilter
    : 'all';

  const filtered = approvals
    .filter((a) => (filter === 'pending' ? a.status === 'pending' || a.status === 'changes_requested' : true))
    .filter((a) => activeSourceFilter === 'all' || sourceOf(a).key === activeSourceFilter);

  const handleReview = async (
    ap: Approval,
    decision: 'approved' | 'rejected' | 'changes_requested',
  ) => {
    setBusyId(ap.id);
    setError('');
    try {
      await api.reviewApproval(team.id, ap.id, {
        decision,
        note: notes[ap.id] || '',
      });
      setNotes((prev) => ({ ...prev, [ap.id]: '' }));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (ap: Approval) => {
    const confirmed = await confirmDialog({
      title: t('deleteApproval'),
      description: t('confirmDeleteApproval'),
      confirmLabel: t('dialogDelete'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setBusyId(ap.id);
    setError('');
    try {
      await api.deleteApproval(team.id, ap.id);
      setNotes((prev) => ({ ...prev, [ap.id]: '' }));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  const scopeLabel = (scope: string) => {
    const k = `scope_${scope}_label` as TranslationKey;
    return t(k);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            {t('approvalsTitle')}
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-white px-2.5 py-1.5 text-xs text-slate-600 dark:border-transparent dark:bg-slate-900 dark:text-slate-300">
            <Filter className="h-3.5 w-3.5 text-slate-400" />
            <select
              value={activeSourceFilter}
              onChange={(e) => setSourceFilter(e.target.value)}
              aria-label={t('approvalSourceFilter')}
              className="max-w-[13rem] bg-transparent text-xs outline-none"
            >
              {sourceOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex rounded-xl border border-transparent bg-white p-1 text-xs dark:border-transparent dark:bg-slate-900">
            <button
              onClick={() => setFilter('pending')}
              className={`rounded-lg px-3 py-1 font-medium transition ${
                filter === 'pending'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t('pendingTab')} ({approvals.filter((a) => a.status === 'pending').length})
            </button>
            <button
              onClick={() => setFilter('all')}
              className={`rounded-lg px-3 py-1 font-medium transition ${
                filter === 'all'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
            >
              {t('allRecordsTab')} ({approvals.length})
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-transparent bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-transparent dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {filtered.map((ap) => {
          const st = STATUS_STYLE[ap.status];
          const canReview = ap.status === 'pending' || ap.status === 'changes_requested';
          const source = sourceOf(ap);
          const SourceIcon = SOURCE_ICON[source.kind];
          return (
            <div
              key={ap.id}
              className="rounded-2xl border border-transparent bg-white p-5 space-y-4 dark:border-transparent dark:bg-slate-900"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span
                    className={`rounded-full border px-2.5 py-0.5 font-medium ${
                      st?.cls || 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {st ? t(st.key) : ap.status}
                  </span>
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {ap.sender_name}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {ap.target_agent_name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <ShieldAlert className="h-3 w-3" />
                    {scopeLabel(ap.approver_scope)}
                  </span>
                  <span
                    className="inline-flex max-w-full items-center gap-1 rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"
                    title={source.label}
                  >
                    <SourceIcon className="h-3 w-3 shrink-0" />
                    <span className="truncate">{source.label}</span>
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                    <Clock className="h-3 w-3" />
                    {new Date(ap.created_at).toLocaleString()}
                  </span>
                  <button
                    type="button"
                    disabled={busyId === ap.id}
                    onClick={() => handleDelete(ap)}
                    title={t('deleteApprovalTip')}
                    aria-label={t('deleteApproval')}
                    className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {ap.message && (
                <div className="rounded-xl border border-transparent bg-slate-50 p-4 space-y-2 dark:border-transparent dark:bg-slate-800/50">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {ap.message.title || t('untitledMessage')}
                    </div>
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t(`kind_${ap.message.kind}` as TranslationKey) || ap.message.kind}
                    </span>
                  </div>
                  {ap.message.body && <MarkdownBody content={ap.message.body} />}
                  {ap.message.files && ap.message.files.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ap.message.files.map((f) => (
                        <div
                          key={f.id}
                          className="inline-flex items-center overflow-hidden rounded-lg border border-transparent bg-white text-xs text-slate-700 transition hover:border-transparent dark:border-transparent dark:bg-slate-900 dark:text-slate-200 dark:hover:border-transparent"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            title={t('clickPreviewTip')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 transition hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5 text-slate-400" />
                            <span className="font-mono font-medium">{f.name}</span>
                            <span className="text-[10px] text-slate-400">v{f.version}</span>
                          </button>
                          <a
                            href={api.getFileDownloadUrl(team.id, f.id)}
                            target="_blank"
                            rel="noreferrer"
                            title={t('downloadOriginal')}
                            className="border-l border-transparent px-2 py-1 text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:border-transparent dark:hover:bg-slate-800 dark:hover:text-slate-200"
                          >
                            <Download className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {canReview ? (
                <div className="space-y-3 border-t border-transparent pt-3 dark:border-transparent">
                  <input
                    value={notes[ap.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))}
                    placeholder={t('reviewNotePlaceholder')}
                    className="w-full rounded-xl border border-transparent bg-white px-3.5 py-2 text-xs outline-none focus:border-transparent focus:ring-2 focus:ring-indigo-100 dark:border-transparent dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-950"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-transparent dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {t('rejectBtn')}
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'changes_requested')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-indigo-50 px-3.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-transparent dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      {t('requestChangesBtn')}
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'approved')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('approveDeliverBtn')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-transparent pt-3 text-xs text-slate-500 dark:border-transparent dark:text-slate-400">
                  <div>
                    {t('reviewerLabel')}
                    <span className="font-medium text-slate-700 dark:text-slate-200">
                      {ap.reviewer_name}
                    </span>
                    {ap.review_note && (
                      <span className="ml-2 text-slate-600 dark:text-slate-300">
                        · {t('reviewNoteLabel')}
                        {ap.review_note}
                      </span>
                    )}
                  </div>
                  {ap.reviewed_at && (
                    <span className="text-[11px] text-slate-400">
                      {new Date(ap.reviewed_at).toLocaleString()}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-transparent bg-white p-12 text-center text-sm text-slate-500 dark:border-transparent dark:bg-slate-900 dark:text-slate-400">
            {activeSourceFilter !== 'all'
              ? t('noApprovalsForSource')
              : filter === 'pending'
                ? t('noPendingApprovals')
                : t('noApprovalHistory')}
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
