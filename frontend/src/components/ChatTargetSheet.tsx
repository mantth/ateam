import { Check, Hash, Users } from 'lucide-react';
import type { Agent, ChatGroup, Project } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { EntityAvatar } from './EntityAvatar';
import { MobileSheet } from './MobileSheet';

interface Props {
  open: boolean;
  onClose: () => void;
  project: Project | null;
  groups: ChatGroup[];
  agents: Agent[];
  activeGroupId: string | null;
  dmAgentId: string | null;
  onOpenChatroom: () => void;
  onOpenGroup: (groupId: string) => void;
  onOpenAgent: (agentId: string) => void;
}

export function ChatTargetSheet({
  open,
  onClose,
  project,
  groups,
  agents,
  activeGroupId,
  dmAgentId,
  onOpenChatroom,
  onOpenGroup,
  onOpenAgent,
}: Props) {
  const { t } = usePreferences();
  const chatroomActive = !activeGroupId && !dmAgentId;

  const itemClass = (active: boolean) =>
    `flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm transition ${
      active
        ? 'bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
        : 'text-slate-700 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800'
    }`;

  return (
    <MobileSheet
      open={open}
      onClose={onClose}
      title={t('chatTargetTitle')}
      heightClassName="max-h-[72dvh]"
      bodyClassName="overflow-y-auto px-4 pb-4"
    >
      {project && (
        <div className="px-2 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
          {project.name}
        </div>
      )}

      <div className="space-y-0.5">
        <button type="button" onClick={onOpenChatroom} className={itemClass(chatroomActive)}>
          <Hash className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{t('navChatroom')}</span>
          {chatroomActive && <Check className="h-3.5 w-3.5 shrink-0" />}
        </button>

        {groups.length > 0 && (
          <>
            <div className="px-2 pb-0.5 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t('navGroups')}
            </div>
            {groups.map((group) => {
              const active = activeGroupId === group.id;
              return (
                <button
                  key={group.id}
                  type="button"
                  onClick={() => onOpenGroup(group.id)}
                  className={itemClass(active)}
                >
                  <Users className="h-4 w-4 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                  <span className="font-mono text-[10px] opacity-60">
                    {group.member_agent_ids.length}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </>
        )}

        {agents.length > 0 && (
          <>
            <div className="px-2 pb-0.5 pt-2.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {t('navDirectMessages')}
            </div>
            {agents.map((agent) => {
              const active = dmAgentId === agent.id;
              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => onOpenAgent(agent.id)}
                  className={itemClass(active)}
                >
                  <EntityAvatar
                    id={agent.id}
                    name={agent.name}
                    role={agent.role}
                    online={agent.online}
                    size="xs"
                  />
                  <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </>
        )}
      </div>
    </MobileSheet>
  );
}
