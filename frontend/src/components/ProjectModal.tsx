import { useState } from 'react';
import { FolderKanban, X } from 'lucide-react';
import { api } from '../api/client';
import type { Project, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';

interface Props {
  team: Team;
  project?: Project | null;
  onClose: () => void;
  onSaved: (project: Project) => void;
}

export function ProjectModal({ team, project = null, onClose, onSaved }: Props) {
  const { t } = usePreferences();
  const [name, setName] = useState(project?.name || '');
  const [key, setKey] = useState(project?.key || '');
  const [description, setDescription] = useState(project?.description || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (!name.trim()) {
      setError(t('projectNameRequired'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const saved = project
        ? await api.updateProject(team.id, project.id, {
            name: name.trim(),
            description: description.trim(),
          })
        : await api.createProject(team.id, {
            name: name.trim(),
            key: key.trim() || undefined,
            description: description.trim(),
          });
      onSaved(saved);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mobile-sheet-overlay fixed inset-0 z-50 m-0 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <form
        onSubmit={submit}
        className="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-white shadow-[0_16px_44px_-20px_rgba(0,0,0,0.24)] sm:rounded-2xl dark:bg-slate-900"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <span className="rounded-xl bg-indigo-50 p-2 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300">
              <FolderKanban className="h-4 w-4" />
            </span>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
              {project ? t('projectEditTitle') : t('projectCreateTitle')}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label={t('cancel')}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {error && (
            <div className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {error}
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('projectNameLabel')}
            </label>
            <input
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('projectNamePlaceholder')}
              className="w-full rounded-lg border border-transparent bg-white px-3 py-2 text-xs outline-none dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('projectKeyLabel')}
            </label>
            {project ? (
              <input
                readOnly
                value={project.key}
                title={t('projectKeyImmutable')}
                className="w-full rounded-lg border border-transparent bg-slate-50 px-3 py-2 font-mono text-xs text-slate-500 outline-none dark:border-transparent dark:bg-slate-800 dark:text-slate-400"
              />
            ) : (
              <input
                value={key}
                onChange={(e) => setKey(e.target.value)}
                placeholder={t('projectKeyPlaceholder')}
                title={t('projectKeyTip')}
                className="w-full rounded-lg border border-transparent bg-white px-3 py-2 font-mono text-xs outline-none dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
              />
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('projectDescLabel')}
            </label>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('projectDescPlaceholder')}
              className="w-full rounded-lg border border-transparent bg-white px-3 py-2 text-xs outline-none dark:border-transparent dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl px-3.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {busy ? '…' : project ? t('projectSave') : t('projectCreateBtn')}
          </button>
        </div>
      </form>
    </div>
  );
}
