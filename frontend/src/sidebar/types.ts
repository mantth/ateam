import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../i18n/translations';
import type { Agent, Team } from '../types';

/**
 * Arbitrary parameters passed when opening a sidebar panel.
 * The host passes them through untouched; each plugin owns their shape.
 */
export interface SidebarPanelParams {
  [key: string]: unknown;
}

export interface SidebarPanelProps {
  team: Team;
  agents: Agent[];
  params: SidebarPanelParams | null;
  onClose: () => void;
}

/**
 * A right-sidebar plugin.
 *
 * To add a panel (e.g. file diff / preview):
 * 1. Create a component that accepts SidebarPanelProps.
 * 2. Add a definition to sidebar/registry.ts with a unique id, title key, icon,
 *    and the (preferably lazy-loaded) component.
 * No changes to App.tsx or the sidebar host are required.
 */
export interface SidebarPanelDefinition {
  id: string;
  titleKey: TranslationKey;
  descriptionKey?: TranslationKey;
  icon: LucideIcon;
  component: ComponentType<SidebarPanelProps>;
  /** Lower numbers render first. */
  order?: number;
  /**
   * Tailwind width classes applied to the expanded panel at xl+.
   * Keep classes as literal strings so Tailwind can detect them.
   */
  widthClass?: string;
}
