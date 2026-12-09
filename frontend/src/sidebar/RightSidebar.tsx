import { Suspense } from 'react';
import { PanelRightClose, PanelRightOpen } from 'lucide-react';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { Agent, Team } from '../types';
import { sidebarPanels } from './registry';
import type { SidebarPanelParams } from './types';

interface Props {
  open: boolean;
  activePanelId: string | null;
  params: SidebarPanelParams | null;
  team: Team;
  agents: Agent[];
  onOpenPanel: (panelId: string, params?: SidebarPanelParams) => void;
  onClose: () => void;
  onExpand: () => void;
}

export function RightSidebar({
  open,
  activePanelId,
  params,
  team,
  agents,
  onOpenPanel,
  onClose,
  onExpand,
}: Props) {
  const { t, disabledSidebarPanels } = usePreferences();
  const visiblePanels = sidebarPanels.filter(
    (panel) => !disabledSidebarPanels.includes(panel.id),
  );
  const activePanel =
    visiblePanels.find((panel) => panel.id === activePanelId) ?? visiblePanels[0] ?? null;

  if (!activePanel) return null;

  if (!open) {
    return (
      <div className="flex w-10 shrink-0 flex-col items-center gap-1 rounded-2xl bg-white py-2 dark:bg-slate-900">
        <button
          type="button"
          onClick={onExpand}
          title={t('sidebarExpand')}
          className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 transition hover:bg-indigo-100 dark:bg-indigo-950/60 dark:text-indigo-300 dark:hover:bg-indigo-900/60"
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
        <div className="my-1 h-px w-6 bg-slate-200 dark:bg-slate-800" />
        {visiblePanels.map((panel) => (
          <button
            key={panel.id}
            type="button"
            onClick={() => onOpenPanel(panel.id)}
            title={t(panel.titleKey)}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
          >
            <panel.icon className="h-4 w-4" />
          </button>
        ))}
      </div>
    );
  }

  const ActivePanel = activePanel.component;
  const widthClass = activePanel.widthClass ?? 'xl:w-[440px] 2xl:w-[500px]';

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-slate-950/40 backdrop-blur-xs xl:hidden"
        onClick={onClose}
      />
      <aside
        className={`fixed inset-y-0 right-0 z-40 flex w-[min(94vw,520px)] flex-col bg-slate-50 p-2 shadow-2xl transition-colors dark:bg-slate-950 xl:static xl:z-auto xl:shrink-0 xl:bg-transparent xl:p-0 xl:shadow-none ${widthClass}`}
      >
        <div className="flex shrink-0 items-center gap-2 rounded-2xl bg-white p-1.5 dark:bg-slate-900">
          <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {visiblePanels.map((panel) => {
              const isActive = panel.id === activePanel.id;
              return (
                <button
                  key={panel.id}
                  type="button"
                  onClick={() => onOpenPanel(panel.id)}
                  title={t(panel.titleKey)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${
                    isActive
                      ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200'
                  }`}
                >
                  <panel.icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{t(panel.titleKey)}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onClose}
            title={t('sidebarCollapse')}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:text-slate-500 dark:hover:bg-slate-800 dark:hover:text-slate-300"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-2 flex min-h-0 flex-1 flex-col">
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center rounded-2xl bg-white text-xs text-slate-400 dark:bg-slate-900 dark:text-slate-500">
                {t('sidebarLoading')}
              </div>
            }
          >
            <ActivePanel
              key={activePanel.id}
              team={team}
              agents={agents}
              params={params}
              onClose={onClose}
            />
          </Suspense>
        </div>
      </aside>
    </>
  );
}
