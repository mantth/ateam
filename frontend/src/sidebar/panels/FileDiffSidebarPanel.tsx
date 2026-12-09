import { FileDiffPanel } from '../../components/FileDiffPanel';
import type { SidebarPanelProps } from '../types';

/**
 * File-diff plugin adapter: translates `params.agentId` into the agent
 * selection consumed by the generic diff panel.
 */
export default function FileDiffSidebarPanel({ team, agents, params }: SidebarPanelProps) {
  const requestedAgentId = typeof params?.agentId === 'string' ? params.agentId : null;
  return <FileDiffPanel team={team} agents={agents} requestedAgentId={requestedAgentId} />;
}
