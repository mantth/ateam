import { useEffect, useState } from 'react';
import { Download, FileCode2, MessageSquarePlus, X } from 'lucide-react';
import { api } from '../api/client';
import type { ArtifactFile, Feedback } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { CodeDocRenderer } from './CodeDocRenderer';
import { MobileSheet } from './MobileSheet';
import { PopupSelect } from './PopupSelect';

interface Props {
  teamId: string;
  file: ArtifactFile;
  onClose: () => void;
  onFeedbackCreated?: () => void;
}

export function FilePreviewModal({ teamId, file, onClose, onFeedbackCreated }: Props) {
  const { t } = usePreferences();
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [fbKind, setFbKind] = useState('suggestion');
  const [fbText, setFbText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (isMobile) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isMobile]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    Promise.all([
      api.getFileContentText(teamId, file.id),
      api.listFeedbacks(teamId, { file_id: file.id }).catch(() => []),
    ])
      .then(([text, fbs]) => {
        if (cancelled) return;
        setContent(text);
        setFeedbacks(fbs);
      })
      .catch((err) => {
        if (!cancelled) setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId, file.id]);

  const handleSubmitFeedback = async () => {
    if (!fbText.trim()) return;
    setSubmitting(true);
    try {
      await api.createFeedback(teamId, {
        file_id: file.id,
        kind: fbKind,
        content: fbText.trim(),
      });
      setFbText('');
      const fbs = await api.listFeedbacks(teamId, { file_id: file.id });
      setFeedbacks(fbs);
      onFeedbackCreated?.();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  const downloadUrl = api.getFileDownloadUrl(teamId, file.id);

  const contentBlock = error ? (
    <div className="rounded-xl border border-transparent bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-transparent dark:bg-rose-950/50 dark:text-rose-300">
      {t('loadFileError')}
      {error}
    </div>
  ) : (
    <CodeDocRenderer
      file={file}
      content={content}
      loading={loading}
      downloadUrl={downloadUrl}
      maxHeightClass={isMobile ? 'max-h-[46vh]' : 'max-h-[52vh]'}
    />
  );

  const feedbackBlock = (
    <div className="rounded-xl border border-transparent bg-slate-50/70 p-3.5 space-y-2.5 dark:border-transparent dark:bg-slate-800/40">
      <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
        {t('previewFeedbackTitle')}
      </div>
      {feedbacks.length > 0 && (
        <div className="space-y-1.5 max-h-32 overflow-y-auto">
          {feedbacks.map((fb) => (
            <div
              key={fb.id}
              className="rounded-lg border border-transparent bg-white px-3 py-2 text-xs dark:border-transparent dark:bg-slate-900"
            >
              <div className="flex items-center gap-1.5">
                <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                  {fb.author_name}
                </span>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  {fb.kind}
                </span>
                <span className="text-[10px] text-slate-400">
                  {new Date(fb.created_at).toLocaleString()}
                </span>
              </div>
              <p className="mt-0.5 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                {fb.content}
              </p>
            </div>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <PopupSelect
          value={fbKind}
          options={[
            { value: 'suggestion', label: t('fb_suggestion') },
            { value: 'change_request', label: t('fb_change_request') },
            { value: 'question', label: t('fb_question') },
            { value: 'issue', label: t('fb_issue') },
          ]}
          onChange={setFbKind}
          ariaLabel={t('feedbackType')}
          className="shrink-0 rounded-lg border border-transparent bg-white px-2 py-1.5 text-xs dark:border-transparent dark:bg-slate-900 dark:text-slate-200"
        />
        <input
          value={fbText}
          onChange={(e) => setFbText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSubmitFeedback();
            }
          }}
          placeholder={t('previewFeedbackPlaceholder')}
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-white px-3 py-1.5 text-xs outline-none focus:border-transparent dark:border-transparent dark:bg-slate-900 dark:text-slate-100"
        />
        <button
          type="button"
          disabled={submitting || !fbText.trim()}
          onClick={handleSubmitFeedback}
          className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-indigo-600 dark:hover:bg-indigo-500"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          {t('sendBtn')}
        </button>
      </div>
    </div>
  );

  if (isMobile) {
    return (
      <MobileSheet
        open
        onClose={onClose}
        title={`${file.name} · v${file.version}`}
        ariaLabel={file.name}
        bodyClassName="overflow-y-auto px-4 py-4 space-y-4"
        footer={
          <a
            href={downloadUrl}
            target="_blank"
            rel="noreferrer"
            className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Download className="h-4 w-4" />
            {t('downloadBtn')}
          </a>
        }
      >
        <div className="text-[11px] text-slate-500 dark:text-slate-400">
          {t('uploaderPrefix')}: {file.uploader_name} ·{' '}
          {new Date(file.created_at).toLocaleString()}
          {file.description ? ` · ${file.description}` : ''}
        </div>
        {contentBlock}
        {feedbackBlock}
      </MobileSheet>
    );
  }

  return (
    <div
      onClick={onClose}
      className="mobile-sheet-overlay fixed inset-0 z-50 m-0 flex items-end justify-center bg-slate-900/65 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={file.name}
        className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-transparent bg-white shadow-[0_16px_44px_-20px_rgba(0,0,0,0.24)] sm:rounded-2xl dark:border-transparent dark:bg-slate-900"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-transparent px-5 py-3.5 dark:border-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
              <FileCode2 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="truncate font-mono text-sm font-semibold text-slate-900 dark:text-slate-50">
                  {file.name}
                </h3>
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                  v{file.version}
                </span>
              </div>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {t('uploaderPrefix')}: {file.uploader_name} ·{' '}
                {new Date(file.created_at).toLocaleString()}
                {file.description ? ` · ${file.description}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-transparent bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-transparent dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              {t('downloadBtn')}
            </a>
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {contentBlock}
          {feedbackBlock}
        </div>
      </div>
    </div>
  );
}
