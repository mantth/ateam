import { lazy } from 'react';
import { FileDiff, SquareTerminal } from 'lucide-react';
import type { SidebarPanelDefinition } from './types';

/**
 * Right-sidebar plugin registry.
 *
 * Register additional panels here. The first entry (by `order`) is the
 * default panel when the sidebar is opened without an explicit id.
 */
const TerminalSidebarPanel = lazy(() => import('./panels/TerminalSidebarPanel'));
const FileDiffSidebarPanel = lazy(() => import('./panels/FileDiffSidebarPanel'));

const registeredPanels: SidebarPanelDefinition[] = [
  {
    id: 'terminal',
    titleKey: 'navTerminal',
    descriptionKey: 'pluginDescriptionTerminal',
    icon: SquareTerminal,
    component: TerminalSidebarPanel,
    order: 10,
    widthClass: 'xl:w-[440px] 2xl:w-[500px]',
  },
  {
    id: 'file-diff',
    titleKey: 'navFileDiff',
    descriptionKey: 'pluginDescriptionFileDiff',
    icon: FileDiff,
    component: FileDiffSidebarPanel,
    order: 20,
    widthClass: 'xl:w-[560px] 2xl:w-[680px]',
  },
];

export const sidebarPanels = [...registeredPanels].sort(
  (a, b) => (a.order ?? 100) - (b.order ?? 100),
);

export const defaultSidebarPanelId = sidebarPanels[0]?.id ?? null;

export function findSidebarPanel(panelId: string | null): SidebarPanelDefinition | null {
  return sidebarPanels.find((panel) => panel.id === panelId) ?? sidebarPanels[0] ?? null;
}
