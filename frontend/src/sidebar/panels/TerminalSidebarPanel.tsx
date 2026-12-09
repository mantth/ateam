import { useEffect, useState } from 'react';
import { TerminalPanel } from '../../components/TerminalPanel';
import type { SidebarPanelProps } from '../types';

/**
 * Terminal plugin adapter: keeps the host generic while translating
 * `params.agentId` into the terminal panel's selection state.
 */
export default function TerminalSidebarPanel({ team, agents, params }: SidebarPanelProps) {
  const requestedAgentId = typeof params?.agentId === 'string' ? params.agentId : null;
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(requestedAgentId);

  useEffect(() => {
    if (requestedAgentId) {
      setSelectedAgentId(requestedAgentId);
    }
  }, [requestedAgentId]);

  return (
    <TerminalPanel
      team={team}
      agents={agents}
      selectedAgentId={selectedAgentId}
      onSelectAgent={setSelectedAgentId}
      compact
    />
  );
}
