import { useEffect, useState } from 'react';
import {
  Braces,
  Check,
  Code2,
  Copy,
  Globe,
  Link2,
  Loader2,
  Plug,
  Terminal,
  Wand2,
  Wrench,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { api } from '../api/client';
import type { AccessPlugin, Agent, IDEClientInfo, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { MobileSheet } from './MobileSheet';

const ACCESS_ICONS: Record<string, LucideIcon> = {
  plug: Plug,
  globe: Globe,
  terminal: Terminal,
  code: Code2,
  braces: Braces,
  wrench: Wrench,
  link: Link2,
};

function accessIcon(name: string): LucideIcon {
  return ACCESS_ICONS[name] || Plug;
}

interface Props {
  agent: Agent;
  team: Team;
  onClose: () => void;
}

export function ConnectModal({ agent, team, onClose }: Props) {
  const { t, lang } = usePreferences();
  const isZh = lang === 'zh';
  const isMobile = useMediaQuery('(max-width: 767px)');
  const [plugins, setPlugins] = useState<AccessPlugin[]>([]);
  const [syncTargets, setSyncTargets] = useState<IDEClientInfo[]>([]);
  const [activePluginId, setActivePluginId] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  const [syncingClient, setSyncingClient] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    api
      .getAgentAccess(team.id, agent.id, lang)
      .then(({ plugins: nextPlugins, syncTargets: nextTargets }) => {
        if (cancelled) return;
        setPlugins(nextPlugins);
        setSyncTargets(nextTargets);
        setActivePluginId((current) =>
          nextPlugins.some((plugin) => plugin.id === current)
            ? current
            : nextPlugins[0]?.id || '',
        );
      })
      .catch((err) => {
        if (!cancelled) setLoadError((err as Error).message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [team.id, agent.id, lang]);

  const handleSyncIDE = async (target: IDEClientInfo) => {
    setSyncingClient(target.type);
    setSyncMessage('');
    setSyncError('');
    try {
      const res = await api.syncAgentAccess(team.id, agent.id, target.type);
      setSyncMessage(
        isZh
          ? `已写入 ${res.config_path}（服务名：${res.server_key}${res.backup_path ? '，原文件已备份' : ''}）`
          : `Synced to ${res.config_path} (key: ${res.server_key}${res.backup_path ? ', backup created' : ''})`,
      );
      setSyncTargets((prev) =>
        prev.map((item) =>
          item.type === target.type ? { ...item, detected: true, exists: true } : item,
        ),
      );
    } catch (err) {
      setSyncError((err as Error).message);
    } finally {
      setSyncingClient(null);
    }
  };

  const token = agent.token || '<AGENT_TOKEN>';
  const activePlugin =
    plugins.find((plugin) => plugin.id === activePluginId) || plugins[0] || null;

  const handleCopy = async () => {
    if (!activePlugin) return;
    await navigator.clipboard.writeText(activePlugin.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const title = `${t('connectGuideTitle')} · ${agent.name}`;
  const content = (
    <>
      <div className="mb-4 flex items-center justify-between rounded-xl border border-transparent bg-slate-50 px-3.5 py-2.5 dark:border-transparent dark:bg-slate-800/70">
        <div className="min-w-0">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {t('agentTokenTitle')}
          </div>
          <div className="truncate font-mono text-xs text-slate-800 dark:text-slate-200">
            {token}
          </div>
        </div>
        <button
          onClick={async () => {
            await navigator.clipboard.writeText(token);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="ml-3 shrink-0 rounded-lg border border-transparent bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-transparent dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {t('copyToken')}
        </button>
      </div>

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : activePlugin ? (
        <>
          <div className="mb-3 flex flex-wrap gap-2 border-b border-transparent pb-3 dark:border-transparent">
            {plugins.map((plugin) => {
              const Icon = accessIcon(plugin.icon);
              return (
                <button
                  key={plugin.id}
                  onClick={() => {
                    setActivePluginId(plugin.id);
                    setCopied(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    activePlugin.id === plugin.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {plugin.label}
                </button>
              );
            })}
          </div>

          <div className="relative">
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 border border-transparent">
              {activePlugin.content}
            </pre>
            <button
              onClick={handleCopy}
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? t('copied') : t('copyConfig')}
            </button>
          </div>
        </>
      ) : loadError ? (
        <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
          {loadError}
        </div>
      ) : null}

      {syncTargets.length > 0 && (
        <div className="mt-4 rounded-xl border border-transparent bg-indigo-50/40 p-3.5 dark:border-transparent dark:bg-indigo-950/20">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
            <Wand2 className="h-3.5 w-3.5" />
            {isZh ? '同步到本机 IDE' : 'Sync to Local IDE'}
          </div>
          <div className="flex flex-wrap gap-2">
            {syncTargets.map((client) => (
              <button
                key={client.type}
                type="button"
                disabled={syncingClient === client.type}
                onClick={() => handleSyncIDE(client)}
                title={client.config_path}
                className="inline-flex items-center gap-1.5 rounded-lg border border-transparent bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-50 disabled:opacity-50 dark:border-transparent dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
              >
                <span>
                  {syncingClient === client.type
                    ? isZh
                      ? '写入中...'
                      : 'Syncing...'
                    : `${isZh ? '写入' : 'Sync'} ${client.label}`}
                </span>
                {client.detected && (
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                )}
              </button>
            ))}
          </div>
          {syncMessage && (
            <p className="mt-2 break-all text-[11px] text-emerald-700 dark:text-emerald-400">
              {syncMessage}
            </p>
          )}
          {syncError && (
            <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400">{syncError}</p>
          )}
        </div>
      )}
    </>
  );

  if (isMobile) {
    return (
      <MobileSheet
        open
        onClose={onClose}
        title={title}
        ariaLabel={title}
        bodyClassName="overflow-y-auto px-4 py-4"
      >
        <div className="mb-4 text-[11px] text-slate-500 dark:text-slate-400">
          {t('teamInfoPrefix')}
          {team.name} · <span className="font-mono">{team.id}</span> · {t('rolePrefix')}
          {agent.role}
        </div>
        {content}
      </MobileSheet>
    );
  }

  return (
    <div
      onClick={onClose}
      className="mobile-sheet-overlay fixed inset-0 z-50 m-0 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl border border-transparent bg-white shadow-[0_16px_44px_-20px_rgba(0,0,0,0.24)] sm:rounded-2xl dark:border-transparent dark:bg-slate-900"
      >
        <div className="flex items-center justify-between border-b border-transparent px-6 py-4 dark:border-transparent">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-50">
              {t('connectGuideTitle')} ·{' '}
              <span className="font-mono text-slate-700 dark:text-slate-300">{agent.name}</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t('teamInfoPrefix')}
              {team.name} · <span className="font-mono">{team.id}</span> · {t('rolePrefix')}
              {agent.role}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">{content}</div>
      </div>
    </div>
  );
}
