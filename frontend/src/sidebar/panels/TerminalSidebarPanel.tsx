import { TerminalPanel } from '../../components/TerminalPanel';
import type { SidebarPanelProps } from '../types';

/**
 * Right-sidebar terminal: a generic local shell for arbitrary commands.
 * It intentionally ignores agent runtime settings and terminal commands;
 * private-chat CLI terminals use the agent-aware panel instead.
 */
export default function TerminalSidebarPanel({ team }: SidebarPanelProps) {
  return (
    <TerminalPanel
      team={team}
      agents={[]}
      selectedAgentId={null}
      onSelectAgent={() => undefined}
      compact
      shell
    />
  );
}
