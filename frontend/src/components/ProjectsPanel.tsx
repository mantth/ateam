import { FolderKanban, MessagesSquare, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useConfirm } from '../contexts/ConfirmContext';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { Project, Team } from '../types';

interface Props {
  team: Team;
  projects: Project[];
  activeProjectKey: string;
  onOpenProject: (project: Project) => void;
  onCreate: () => void;
  onEdit: (project: Project) => void;
  onDelete: (project: Project) => Promise<void>;
}

export function ProjectsPanel({
  team,
  projects,
  activeProjectKey,
  onOpenProject,
  onCreate,
  onEdit,
  onDelete,
}: Props) {
  const { t } = usePreferences();
  const confirmDialog = useConfirm();

  const handleDelete = async (project: Project) => {
    const ok = await confirmDialog({
      title: t('projectDelete'),
      description: t('projectDeleteConfirm', { name: project.name }),
      tone: 'danger',
      confirmLabel: t('delete'),
    });
    if (!ok) return;
    await onDelete(project);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
          {t('projectsTitle')} · {team.name}
        </h2>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <Plus className="h-3.5 w-3.5" />
          {t('newProjectBtn')}
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 px-4 py-10 text-center text-xs text-slate-400 dark:border-slate-800 dark:text-slate-500">
          {t('noProjectsYet')}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 2xl:grid-cols-3">
          {projects.map((project) => {
            const active = project.key === activeProjectKey;
            return (
              <button
                key={project.id}
                type="button"
                onClick={() => onOpenProject(project)}
                className={`group flex flex-col rounded-2xl border p-4 text-left transition ${
                  active
                    ? 'border-indigo-200 bg-indigo-50/60 dark:border-indigo-900/70 dark:bg-indigo-950/30'
                    : 'border-transparent bg-white hover:border-slate-200 dark:bg-slate-900 dark:hover:border-slate-700'
                }`}
              >
                <span className="flex w-full items-start justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      className={`rounded-lg p-1.5 ${
                        active
                          ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      <FolderKanban className="h-3.5 w-3.5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                        {project.name}
                      </span>
                      <span className="block truncate font-mono text-[10px] text-slate-400 dark:text-slate-500">
                        {project.key}
                      </span>
                    </span>
                  </span>
                  {active && (
                    <span className="shrink-0 rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300">
                      {t('projectActive')}
                    </span>
                  )}
                </span>

                {project.description && (
                  <span className="mt-3 line-clamp-2 text-[11px] text-slate-500 dark:text-slate-400">
                    {project.description}
                  </span>
                )}

                <span className="mt-3 flex w-full items-center justify-between gap-2">
                  <span className="flex items-center gap-3 text-[10px] text-slate-400 dark:text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3 w-3" />
                      {t('projectAgentsCount', { n: project.agent_count ?? 0 })}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MessagesSquare className="h-3 w-3" />
                      {t('projectMessagesCount', { n: project.message_count ?? 0 })}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 opacity-60 transition group-hover:opacity-100">
                    <span
                      role="button"
                      tabIndex={0}
                      title={t('edit')}
                      onClick={(event) => {
                        event.stopPropagation();
                        onEdit(project);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          onEdit(project);
                        }
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3 w-3" />
                    </span>
                    {projects.length > 1 && (project.agent_count ?? 0) === 0 && (project.message_count ?? 0) === 0 && (
                    <span
                      role="button"
                      tabIndex={0}
                      title={t('projectDelete')}
                      onClick={(event) => {
                        event.stopPropagation();
                        void handleDelete(project);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          event.stopPropagation();
                          void handleDelete(project);
                        }
                      }}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white hover:text-rose-600 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
