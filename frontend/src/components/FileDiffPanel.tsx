import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  FileDiff,
  FileText,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { api } from '../api/client';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import type { Agent, AgentDiffSummary, AgentFileDiff, FileDiffFile, Team } from '../types';
import { PopupSelect } from './PopupSelect';

interface Props {
  team: Team;
  agents: Agent[];
  requestedAgentId?: string | null;
}

const MAX_RENDER_LINES = 5000;

const STATUS_META: Record<string, { key: TranslationKey; cls: string }> = {
  modified: {
    key: 'diffStatusModified',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  added: {
    key: 'diffStatusAdded',
    cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  deleted: {
    key: 'diffStatusDeleted',
    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  renamed: {
    key: 'diffStatusRenamed',
    cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  copied: {
    key: 'diffStatusCopied',
    cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  untracked: {
    key: 'diffStatusUntracked',
    cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  conflicted: {
    key: 'diffStatusConflicted',
    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  type_changed: {
    key: 'diffStatusTypeChanged',
    cls: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
  },
};

function statusMeta(status: string) {
  return (
    STATUS_META[status] || {
      key: 'diffStatusModified' as TranslationKey,
      cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
    }
  );
}

function DiffPatch({ patch }: { patch: string }) {
  const lines = patch.split('\n');
  const visible = lines.slice(0, MAX_RENDER_LINES);
  return (
    <div className="min-w-full font-mono text-[10.5px] leading-[1.55]">
      {visible.map((line, index) => {
        let cls = 'text-slate-600 dark:text-slate-300';
        if (line.startsWith('+++') || line.startsWith('---')) {
          cls = 'text-slate-400 dark:text-slate-500';
        } else if (line.startsWith('@@')) {
          cls = 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300';
        } else if (line.startsWith('+')) {
          cls = 'bg-emerald-50/80 text-emerald-700 dark:bg-emerald-950/35 dark:text-emerald-300';
        } else if (line.startsWith('-')) {
          cls = 'bg-rose-50/80 text-rose-700 dark:bg-rose-950/35 dark:text-rose-300';
        } else if (
          line.startsWith('diff --git') ||
          line.startsWith('index ') ||
          line.startsWith('new file') ||
          line.startsWith('deleted file') ||
          line.startsWith('similarity index') ||
          line.startsWith('rename from') ||
          line.startsWith('rename to')
        ) {
          cls = 'text-slate-400 dark:text-slate-500';
        }
        return (
          <div key={index} className={`whitespace-pre px-3 ${cls}`}>
            {line || ' '}
          </div>
        );
      })}
      {lines.length > MAX_RENDER_LINES && (
        <div className="px-3 py-2 text-[10px] italic text-slate-400">
          … {lines.length - MAX_RENDER_LINES} more lines
        </div>
      )}
    </div>
  );
}

export function FileDiffPanel({ team, agents, requestedAgentId = null }: Props) {
  const { t } = usePreferences();

  const workspaceAgents = useMemo(
    () => agents.filter((agent) => Boolean(agent.working_dir?.trim())),
    [agents],
  );
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(requestedAgentId);
  const [summary, setSummary] = useState<AgentDiffSummary | null>(null);
  const [selectedPath, setSelectedPath] = useState('');
  const [fileDiff, setFileDiff] = useState<AgentFileDiff | null>(null);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [reloadToken, setReloadToken] = useState(0);
  const [error, setError] = useState('');
  const diffScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (requestedAgentId) setSelectedAgentId(requestedAgentId);
  }, [requestedAgentId]);

  const effectiveAgentId =
    selectedAgentId && workspaceAgents.some((agent) => agent.id === selectedAgentId)
      ? selectedAgentId
      : workspaceAgents[0]?.id || null;

  useEffect(() => {
    if (effectiveAgentId && effectiveAgentId !== selectedAgentId) {
      setSelectedAgentId(effectiveAgentId);
    }
  }, [effectiveAgentId, selectedAgentId]);

  const selectedAgent = workspaceAgents.find((agent) => agent.id === effectiveAgentId) || null;

  useEffect(() => {
    setSummary(null);
    setSelectedPath('');
    setFileDiff(null);
    setError('');
  }, [effectiveAgentId, team.id]);

  useEffect(() => {
    if (!effectiveAgentId) return;
    let cancelled = false;
    setLoadingSummary(true);
    setError('');
    api
      .getAgentDiff(team.id, effectiveAgentId)
      .then((diff) => {
        if (cancelled) return;
        setSummary(diff);
        setSelectedPath((prev) => {
          if (prev && diff.files.some((file) => file.path === prev)) return prev;
          return diff.files[0]?.path || '';
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setSummary(null);
        setError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoadingSummary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [team.id, effectiveAgentId, reloadToken]);

  useEffect(() => {
    if (!effectiveAgentId || !selectedPath) {
      setFileDiff(null);
      return;
    }
    let cancelled = false;
    setLoadingFile(true);
    setError('');
    api
      .getAgentFileDiff(team.id, effectiveAgentId, selectedPath)
      .then((diff) => {
        if (!cancelled) setFileDiff(diff);
      })
      .catch((err) => {
        if (!cancelled) {
          setFileDiff(null);
          setError((err as Error).message);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFile(false);
      });
    return () => {
      cancelled = true;
    };
  }, [team.id, effectiveAgentId, selectedPath, reloadToken]);

  useEffect(() => {
    if (diffScrollRef.current) diffScrollRef.current.scrollTop = 0;
  }, [fileDiff?.path, selectedPath]);

  const selectedFile = summary?.files.find((file) => file.path === selectedPath) || null;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden rounded-2xl bg-white dark:bg-slate-900">
      <div className="shrink-0 space-y-2 border-b border-slate-100 px-3 py-2.5 dark:border-slate-800">
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <PopupSelect
              value={effectiveAgentId || ''}
              options={workspaceAgents.map((agent) => ({
                value: agent.id,
                label: agent.name,
              }))}
              onChange={(value) => setSelectedAgentId(value || null)}
              ariaLabel={t('navAgents')}
              placeholder={t('diffNoWorkspaceAgents')}
              disabled={workspaceAgents.length === 0}
              className="w-full rounded-lg border border-transparent bg-slate-50 py-1.5 pl-2.5 pr-2.5 text-xs font-medium text-slate-700 dark:border-transparent dark:bg-slate-800 dark:text-slate-200"
            />
          </div>
          <button
            type="button"
            onClick={() => setReloadToken((v) => v + 1)}
            disabled={!effectiveAgentId || loadingSummary}
            title={t('diffRefresh')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 disabled:opacity-40 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingSummary ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {summary && (
          <div className="flex min-w-0 items-center gap-1.5 text-[10px]">
            <div className="flex min-w-0 items-center gap-1.5 overflow-hidden">
              <span
                title={summary.branch || 'HEAD'}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-slate-100 px-1.5 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
              >
                <GitBranch className="h-2.5 w-2.5" />
                {summary.branch || 'HEAD'}
              </span>
              {summary.worktree_enabled && (
                <span
                  title={summary.worktree_exists ? t('diffWorktree') : t('diffWorktreePending')}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 font-medium text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300"
                >
                  <FolderGit2 className="h-2.5 w-2.5" />
                  {summary.worktree_exists ? t('diffWorktree') : t('diffWorktreePending')}
                </span>
              )}
              {summary.commits_ahead > 0 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                  <GitCommitHorizontal className="h-2.5 w-2.5" />
                  {t('diffCommitsAhead', { n: summary.commits_ahead })}
                </span>
              )}
            </div>
            <div
              className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-400 dark:text-slate-500"
              title={summary.workspace_path || summary.working_dir}
            >
              {summary.workspace_path || summary.working_dir}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mx-3 mt-2 flex shrink-0 items-start gap-1.5 rounded-xl bg-rose-50 px-2.5 py-2 text-[10px] text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span className="break-all">{error}</span>
        </div>
      )}

      {workspaceAgents.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
          <FileDiff className="h-8 w-8 opacity-40" />
          <p>{t('diffNoWorkspaceAgentsHint')}</p>
        </div>
      ) : loadingSummary && !summary ? (
        <div className="flex flex-1 items-center justify-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          {t('diffLoading')}
        </div>
      ) : summary ? (
        <>
          <div className="shrink-0 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-[10px] text-slate-400 dark:text-slate-500">
              <span className="inline-flex items-center gap-1">
                <FileText className="h-3 w-3" />
                {t('diffFilesCount', { n: summary.files.length })}
              </span>
              <span className="inline-flex items-center gap-2 font-mono">
                <span className="inline-flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400">
                  <Plus className="h-2.5 w-2.5" />
                  {summary.additions}
                </span>
                <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400">
                  <Minus className="h-2.5 w-2.5" />
                  {summary.deletions}
                </span>
              </span>
            </div>

            {summary.files.length === 0 ? (
              <div className="px-3 pb-4 pt-2 text-center text-[11px] text-slate-400">
                <p className="font-medium text-slate-500 dark:text-slate-400">{t('diffNoChanges')}</p>
                <p className="mt-1">{t('diffNoChangesHint')}</p>
              </div>
            ) : (
              <div className="max-h-[178px] space-y-0.5 overflow-y-auto px-2 pb-2">
                {summary.files.map((file) => (
                  <FileRow
                    key={file.path}
                    file={file}
                    active={file.path === selectedPath}
                    onClick={() => setSelectedPath(file.path)}
                  />
                ))}
                {summary.truncated && (
                  <div className="px-2 py-1 text-[10px] text-amber-600 dark:text-amber-400">
                    {t('diffFileListTruncated', { n: summary.files.length })}
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {selectedFile ? (
              <>
                <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 dark:border-slate-800">
                  <span className="truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
                    {selectedFile.old_path && selectedFile.old_path !== selectedFile.path
                      ? `${selectedFile.old_path} → ${selectedFile.path}`
                      : selectedFile.path}
                  </span>
                  <span className="shrink-0 font-mono text-[10px] text-slate-400">
                    <span className="text-emerald-600 dark:text-emerald-400">+{selectedFile.additions}</span>{' '}
                    <span className="text-rose-600 dark:text-rose-400">-{selectedFile.deletions}</span>
                  </span>
                </div>

                {fileDiff?.truncated && (
                  <div className="shrink-0 bg-amber-50 px-3 py-1 text-[10px] text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                    {t('diffTruncated')}
                  </div>
                )}

                <div
                  ref={diffScrollRef}
                  className="min-h-0 flex-1 overflow-auto bg-slate-50/60 py-1 dark:bg-slate-950/40"
                >
                  {loadingFile ? (
                    <div className="flex h-full items-center justify-center gap-1.5 text-xs text-slate-400">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      {t('diffLoadingFile')}
                    </div>
                  ) : fileDiff?.binary ? (
                    <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
                      <FileText className="h-7 w-7 opacity-40" />
                      <p>{t('diffBinaryFile')}</p>
                    </div>
                  ) : fileDiff?.patch ? (
                    <DiffPatch patch={fileDiff.patch} />
                  ) : (
                    <div className="flex h-full items-center justify-center px-4 text-center text-xs text-slate-400">
                      {t('diffNoPatch')}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
                <FileDiff className="h-7 w-7 opacity-40" />
                <p>{t('diffSelectFile')}</p>
              </div>
            )}
          </div>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
          <AlertCircle className="h-7 w-7 opacity-40" />
          <p>{selectedAgent ? t('diffLoadFailed') : t('diffNoWorkspaceAgentsHint')}</p>
        </div>
      )}
    </div>
  );
}

function FileRow({
  file,
  active,
  onClick,
}: {
  file: FileDiffFile;
  active: boolean;
  onClick: () => void;
}) {
  const { t } = usePreferences();
  const meta = statusMeta(file.status);
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-left transition ${
        active
          ? 'bg-indigo-50 dark:bg-indigo-950/50'
          : 'hover:bg-slate-50 dark:hover:bg-slate-800/70'
      }`}
    >
      <span
        className={`inline-flex w-12 shrink-0 justify-center rounded px-1 py-0.5 text-[9px] font-semibold ${meta.cls}`}
      >
        {t(meta.key)}
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
        {file.path}
      </span>
      <span className="shrink-0 font-mono text-[9px]">
        <span className="text-emerald-600 dark:text-emerald-400">+{file.additions}</span>{' '}
        <span className="text-rose-600 dark:text-rose-400">-{file.deletions}</span>
      </span>
    </button>
  );
}
