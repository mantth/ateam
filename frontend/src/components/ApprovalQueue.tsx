import { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MessageSquareWarning,
  ArrowRight,
  Clock,
  ShieldAlert,
  Eye,
  Download,
} from 'lucide-react';
import { api } from '../api/client';
import type { Approval, ArtifactFile, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import { MarkdownBody } from './CodeDocRenderer';
import { FilePreviewModal } from './FilePreviewModal';

interface Props {
  team: Team;
  approvals: Approval[];
  onRefresh: () => void;
}

const STATUS_STYLE: Record<string, { key: TranslationKey; cls: string }> = {
  pending: {
    key: 'app_pending',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  },
  approved: {
    key: 'app_approved',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  rejected: {
    key: 'app_rejected',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  },
  changes_requested: {
    key: 'app_changes_requested',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
  },
};

export function ApprovalQueue({ team, approvals, onRefresh }: Props) {
  const { t } = usePreferences();
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<ArtifactFile | null>(null);
  const [error, setError] = useState('');

  const filtered =
    filter === 'pending'
      ? approvals.filter((a) => a.status === 'pending' || a.status === 'changes_requested')
      : approvals;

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
          <p className="text-xs text-slate-500 dark:text-slate-400">{t('approvalsSubtitle')}</p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs dark:border-slate-800 dark:bg-slate-900">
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

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {filtered.map((ap) => {
          const st = STATUS_STYLE[ap.status];
          const canReview = ap.status === 'pending' || ap.status === 'changes_requested';
          return (
            <div
              key={ap.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4 dark:border-slate-800 dark:bg-slate-900"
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
                  <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-400">
                    {ap.target_agent_name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <ShieldAlert className="h-3 w-3" />
                    {scopeLabel(ap.approver_scope)}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Clock className="h-3 w-3" />
                  {new Date(ap.created_at).toLocaleString()}
                </span>
              </div>

              {ap.message && (
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-2 dark:border-slate-800 dark:bg-slate-800/50">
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
                          className="inline-flex items-center overflow-hidden rounded-lg border border-slate-200 bg-white text-xs text-slate-700 transition hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-indigo-500"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            title={t('clickPreviewTip')}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 transition hover:bg-indigo-50 hover:text-indigo-700 dark:hover:bg-indigo-950/60 dark:hover:text-indigo-300"
                          >
                            <Eye className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
                            <span className="font-mono font-medium">{f.name}</span>
                            <span className="text-[10px] text-slate-400">v{f.version}</span>
                          </button>
                          <a
                            href={api.getFileDownloadUrl(team.id, f.id)}
                            target="_blank"
                            rel="noreferrer"
                            title={t('downloadOriginal')}
                            className="border-l border-slate-200 px-2 py-1 text-slate-400 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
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
                <div className="space-y-3 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <input
                    value={notes[ap.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))}
                    placeholder={t('reviewNotePlaceholder')}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-indigo-950"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      {t('rejectBtn')}
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'changes_requested')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50 dark:border-indigo-800/70 dark:bg-indigo-950/50 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      {t('requestChangesBtn')}
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'approved')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {t('approveDeliverBtn')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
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
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
            {filter === 'pending' ? t('noPendingApprovals') : t('noApprovalHistory')}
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
