import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Download,
  MessageSquarePlus,
  Plus,
  Check,
  Copy,
  Search,
  X,
  Trash2,
} from 'lucide-react';
import { api } from '../api/client';
import type { ArtifactFile, Feedback, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { useConfirm } from '../contexts/ConfirmContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { CodeDocRenderer } from './CodeDocRenderer';
import { FilePreviewModal } from './FilePreviewModal';
import { PopupSelect } from './PopupSelect';

interface Props {
  team: Team;
  files: ArtifactFile[];
  onRefresh: () => void;
}

export function FileVault({ team, files, onRefresh }: Props) {
  const { t } = usePreferences();
  const confirmDialog = useConfirm();
  const isMobile = useMediaQuery('(max-width: 767px)');

  const [selected, setSelected] = useState<ArtifactFile | null>(null);
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [fbContent, setFbContent] = useState('');
  const [fbKind, setFbKind] = useState('suggestion');
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [docName, setDocName] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docBody, setDocBody] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchedFiles, setSearchedFiles] = useState<ArtifactFile[] | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchedFiles(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.listFiles(team.id, { q, limit: 100 });
        if (!cancelled) setSearchedFiles(res);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [team.id, searchQuery, files]);

  const displayedFiles = searchQuery.trim() ? searchedFiles ?? [] : files;
  const previewFile = previewFileId
    ? files.find((file) => file.id === previewFileId) ||
      searchedFiles?.find((file) => file.id === previewFileId) ||
      null
    : null;

  useEffect(() => {
    if (isMobile) return;
    if (selected && !files.some((f) => f.id === selected.id)) {
      setSelected(files[0] || null);
      return;
    }
    if (!selected && files.length > 0) {
      setSelected(files[0]);
    }
  }, [files, selected, isMobile]);

  useEffect(() => {
    if (isMobile || !selected) return;
    let cancelled = false;
    setPreviewLoading(true);
    Promise.all([
      api.getFileContentText(team.id, selected.id).catch(() => ''),
      api.listFeedbacks(team.id, { file_id: selected.id }).catch(() => []),
    ]).then(([text, fbs]) => {
      if (cancelled) return;
      setPreviewText(text);
      setFeedbacks(fbs);
      setPreviewLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [team.id, selected, isMobile]);

  const handleUploadLocal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError('');
    try {
      const uploaded = await api.uploadFile(team.id, f, 'Web UI upload');
      onRefresh();
      if (!isMobile) setSelected(uploaded);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const uploaded = await api.uploadTextFile(team.id, {
        name: docName.trim() || 'spec.md',
        description: docDesc.trim(),
        content: docBody,
        content_type: 'text/markdown',
      });
      setDocName('');
      setDocDesc('');
      setDocBody('');
      setShowNewDoc(false);
      onRefresh();
      if (!isMobile) setSelected(uploaded);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleDeleteFile = async (f: ArtifactFile) => {
    const confirmed = await confirmDialog({
      title: t('deleteFile'),
      description: t('confirmDeleteFile', { name: f.name, version: f.version }),
      confirmLabel: t('dialogDelete'),
      tone: 'danger',
    });
    if (!confirmed) return;
    setDeletingId(f.id);
    setError('');
    try {
      await api.deleteFile(team.id, f.id);
      if (selected?.id === f.id) {
        setSelected(null);
        setPreviewText('');
        setFeedbacks([]);
      }
      if (previewFileId === f.id) setPreviewFileId(null);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingId(null);
    }
  };

  const handleAddFeedback = async () => {
    if (!selected || !fbContent.trim()) return;
    setError('');
    try {
      await api.createFeedback(team.id, {
        file_id: selected.id,
        kind: fbKind,
        content: fbContent.trim(),
      });
      setFbContent('');
      const fbs = await api.listFeedbacks(team.id, { file_id: selected.id });
      setFeedbacks(fbs);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const searchBox = (
    <div className="relative">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
      <input
        value={searchQuery}
        onChange={(e) => setSearchQuery(e.target.value)}
        placeholder={t('searchFilePlaceholder')}
        className="h-7 w-full rounded-xl border border-transparent bg-white pl-8 pr-8 text-xs outline-none focus:border-transparent lg:h-8 dark:border-transparent dark:bg-slate-900 dark:text-slate-100"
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
  );

  const renderFileCard = (f: ArtifactFile, active: boolean) => (
    <div
      key={f.id}
      onClick={() => (isMobile ? setPreviewFileId(f.id) : setSelected(f))}
      className={`cursor-pointer rounded-2xl border p-4 transition ${
        active
          ? 'border-transparent bg-indigo-50/40 dark:border-transparent dark:bg-indigo-950/40'
          : 'border-transparent bg-white hover:border-transparent dark:border-transparent dark:bg-slate-900 dark:hover:border-transparent'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileText className="h-4 w-4 shrink-0 text-slate-400" />
          <div className="min-w-0">
            <div className="truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {f.name}
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              v{f.version} · {(f.size_bytes / 1024).toFixed(1)} KB · {t('uploaderPrefix')}{' '}
              {f.uploader_name}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={(e) => {
              e.stopPropagation();
              navigator.clipboard.writeText(f.id);
              setCopiedId(f.id);
              setTimeout(() => setCopiedId(null), 1500);
            }}
            title={t('copyFileIdTip')}
            className="inline-flex min-w-0 max-w-[45%] items-center gap-1 rounded-md border border-transparent bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500 hover:text-indigo-600 dark:border-transparent dark:bg-slate-800 dark:text-slate-400 dark:hover:text-indigo-400"
          >
            {copiedId === f.id ? (
              <Check className="h-3 w-3 shrink-0 text-emerald-500" />
            ) : (
              <Copy className="h-3 w-3 shrink-0" />
            )}
            <span className="truncate">{f.id}</span>
          </button>
          <button
            type="button"
            disabled={deletingId === f.id}
            onClick={(e) => {
              e.stopPropagation();
              handleDeleteFile(f);
            }}
            title={t('deleteFile')}
            className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
      {f.description && (
        <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-2 dark:text-slate-400">
          {f.description}
        </p>
      )}
    </div>
  );

  const emptyState = (
    <div className="rounded-2xl border border-dashed border-transparent bg-white p-10 text-center text-xs text-slate-500 dark:border-transparent dark:bg-slate-900 dark:text-slate-400">
      {searchQuery.trim() ? t('noMatchingFiles') : t('noFilesYet')}
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-50">
            {t('vaultTitle')}
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <input ref={inputRef} type="file" onChange={handleUploadLocal} className="hidden" />
          <button
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-transparent dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <Upload className="h-3.5 w-3.5" />
            {t('uploadLocalFile')}
          </button>
          <button
            onClick={() => setShowNewDoc((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-transparent bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('newOnlineDoc')}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-transparent bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-transparent dark:bg-rose-950/50 dark:text-rose-300">
          {error}
        </div>
      )}

      {showNewDoc && (
        <form
          onSubmit={handleCreateDoc}
          className="rounded-2xl border border-transparent bg-white p-5 space-y-3 dark:border-transparent dark:bg-slate-900"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              required
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder={t('docNamePlaceholder')}
              className="rounded-lg border border-transparent bg-white px-3 py-2 text-xs outline-none focus:border-transparent dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
            />
            <input
              value={docDesc}
              onChange={(e) => setDocDesc(e.target.value)}
              placeholder={t('docDescPlaceholder')}
              className="rounded-lg border border-transparent bg-white px-3 py-2 text-xs outline-none focus:border-transparent dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <textarea
            required
            rows={5}
            value={docBody}
            onChange={(e) => setDocBody(e.target.value)}
            placeholder={t('docBodyPlaceholder')}
            className="w-full rounded-xl border border-transparent bg-white p-3 font-mono text-xs outline-none focus:border-transparent dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewDoc(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {t('cancel')}
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              {t('saveToVault')}
            </button>
          </div>
        </form>
      )}

      {isMobile ? (
        <div className="space-y-2.5">
          {searchBox}
          <div className="grid grid-cols-1 gap-2.5">
            {displayedFiles.map((f) => renderFileCard(f, false))}
            {displayedFiles.length === 0 && emptyState}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <div className="space-y-2.5 lg:col-span-5">
            {searchBox}
            {displayedFiles.map((f) => renderFileCard(f, selected?.id === f.id))}
            {displayedFiles.length === 0 && emptyState}
          </div>

          <div className="lg:col-span-7">
            {selected ? (
              <div className="rounded-2xl border border-transparent bg-white p-5 space-y-4 dark:border-transparent dark:bg-slate-900">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-transparent pb-3 dark:border-transparent">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {selected.name}
                      </h3>
                      <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        v{selected.version}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                      SHA256: {selected.sha256.slice(0, 16)}… ·{' '}
                      {new Date(selected.created_at).toLocaleString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={api.getFileDownloadUrl(team.id, selected.id)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-transparent bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-transparent dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('downloadOriginal')}
                    </a>
                    <button
                      type="button"
                      disabled={deletingId === selected.id}
                      onClick={() => handleDeleteFile(selected)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-transparent bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-40 dark:border-transparent dark:bg-rose-950/50 dark:text-rose-300 dark:hover:bg-rose-900/60"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      {t('deleteFile')}
                    </button>
                  </div>
                </div>

                <CodeDocRenderer
                  file={selected}
                  content={previewText}
                  loading={previewLoading}
                  downloadUrl={api.getFileDownloadUrl(team.id, selected.id)}
                  maxHeightClass="max-h-96"
                />

                {/* File-level Bidirectional Feedback */}
                <div className="border-t border-transparent pt-3 space-y-2.5 dark:border-transparent">
                  <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {t('docFeedbackTitle')}
                  </div>
                  {feedbacks.map((fb) => (
                    <div
                      key={fb.id}
                      className="rounded-xl bg-slate-50 px-3 py-2 text-xs dark:bg-slate-800/60"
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
                      <p className="mt-1 whitespace-pre-wrap text-slate-700 dark:text-slate-300">
                        {fb.content}
                      </p>
                    </div>
                  ))}
                  <div className="flex flex-wrap gap-2">
                    <PopupSelect
                      value={fbKind}
                      options={[
                        { value: 'suggestion', label: t('fb_suggestion') },
                        { value: 'change_request', label: t('fb_change_request') },
                        { value: 'question', label: t('fb_question') },
                      ]}
                      onChange={setFbKind}
                      ariaLabel={t('feedbackType')}
                      className="rounded-lg border border-transparent bg-white px-2 py-1.5 text-xs dark:border-transparent dark:bg-slate-800 dark:text-slate-200"
                    />
                    <input
                      value={fbContent}
                      onChange={(e) => setFbContent(e.target.value)}
                      placeholder={t('docFeedbackPlaceholder')}
                      className="min-w-[10rem] flex-1 rounded-lg border border-transparent bg-white px-3 py-1.5 text-xs outline-none focus:border-transparent dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
                    />
                    <button
                      onClick={handleAddFeedback}
                      disabled={!fbContent.trim()}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40 dark:bg-indigo-600 dark:hover:bg-indigo-500"
                    >
                      <MessageSquarePlus className="h-3.5 w-3.5" />
                      {t('submitBtn')}
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-transparent bg-white p-12 text-center text-xs text-slate-400 dark:border-transparent dark:bg-slate-900">
                {t('clickFileToPreview')}
              </div>
            )}
          </div>
        </div>
      )}

      {previewFile && (
        <FilePreviewModal
          teamId={team.id}
          file={previewFile}
          onClose={() => setPreviewFileId(null)}
          onFeedbackCreated={onRefresh}
        />
      )}
    </div>
  );
}
