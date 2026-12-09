import { useEffect, useState } from 'react';
import { Check, Copy, Terminal, Plug, Globe, X, Wand2 } from 'lucide-react';
import { api, getApiBase } from '../api/client';
import type { Agent, IDEClientInfo, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';

interface Props {
  agent: Agent;
  team: Team;
  onClose: () => void;
}

export function ConnectModal({ agent, team, onClose }: Props) {
  const { t, lang } = usePreferences();
  const isZh = lang === 'zh';
  const [tab, setTab] = useState<'mcp-stdio' | 'mcp-http' | 'cli'>('mcp-stdio');
  const [copied, setCopied] = useState(false);
  const [ideClients, setIdeClients] = useState<IDEClientInfo[]>([]);
  const [syncingClient, setSyncingClient] = useState<string | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const [syncError, setSyncError] = useState('');

  useEffect(() => {
    api
      .listIDEClients()
      .then(setIdeClients)
      .catch(() => {});
  }, []);

  const handleSyncIDE = async (clientType: string) => {
    setSyncingClient(clientType);
    setSyncMessage('');
    setSyncError('');
    try {
      const res = await api.syncIDEConfig({
        client_type: clientType,
        team_id: team.id,
        agent_id: agent.id,
      });
      setSyncMessage(
        isZh
          ? `已写入 ${res.config_path}（服务名：${res.server_key}${res.backup_path ? '，原文件已备份' : ''}）`
          : `Synced to ${res.config_path} (key: ${res.server_key}${res.backup_path ? ', backup created' : ''})`,
      );
      api.listIDEClients().then(setIdeClients).catch(() => {});
    } catch (err) {
      setSyncError((err as Error).message);
    } finally {
      setSyncingClient(null);
    }
  };

  const serverUrl = getApiBase() || `${window.location.protocol}//${window.location.host}`;
  const token = agent.token || '<AGENT_TOKEN>';

  const mcpStdioConfig = JSON.stringify(
    {
      mcpServers: {
        [`ateam-${agent.name}`]: {
          command: '/home/songsong/ateam/bin/ateam',
          args: ['mcp', '--server', serverUrl, '--token', token],
        },
      },
    },
    null,
    2,
  );

  const mcpHttpSnippet = JSON.stringify(
    {
      mcpServers: {
        [`ateam-${agent.name}`]: {
          type: 'http',
          url: `${serverUrl}/mcp`,
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      },
    },
    null,
    2,
  );

  const cliSnippet =
    lang === 'en'
      ? `# Set environment variables once
export ATEAM_SERVER="${serverUrl}"
export ATEAM_TOKEN="${token}"

# 1. Pull offline backlog & unconsumed messages
./bin/ateam inbox

# 2. Watch incoming messages with online heartbeat
./bin/ateam watch

# 3. Send collaboration handoff with a file attachment
./bin/ateam send --to @team --kind doc_sync --title "API Contract v2" --body "Updated OpenAPI spec" --file ./spec.md

# 4. Acknowledge (ACK) or requeue (NACK)
./bin/ateam ack <delivery_id> --note "Implemented and tested"

# 5. Search messages/files or submit bidirectional feedback
./bin/ateam search --q "OpenAPI"
./bin/ateam feedback --message <message_id> --kind suggestion --content "Add cursor pagination"`
      : `# 配置环境变量（仅需配置一次）
export ATEAM_SERVER="${serverUrl}"
export ATEAM_TOKEN="${token}"

# 1. 拉取离线积压与未消费消息（自动恢复离线期间的投递）
./bin/ateam inbox

# 2. 持续监听新协作消息并保持在线心跳
./bin/ateam watch

# 3. 投递协作消息与附件给团队成员
./bin/ateam send --to @team --kind doc_sync --title "接口契约更新" --body "已更新 OpenAPI 文档" --file ./spec.md

# 4. 确认消费 (ACK) 或 退回重消费 (NACK)
./bin/ateam ack <delivery_id> --note "已完成代码实现"

# 5. 服务端检索消息或提交双向反馈建议
./bin/ateam search --q "OpenAPI"
./bin/ateam feedback --message <message_id> --kind suggestion --content "建议增加分页参数"`;

  const activeText =
    tab === 'mcp-stdio' ? mcpStdioConfig : tab === 'mcp-http' ? mcpHttpSnippet : cliSnippet;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-transparent bg-white shadow-[0_16px_44px_-20px_rgba(0,0,0,0.24)] dark:border-transparent dark:bg-slate-900"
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
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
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

          <div className="mb-3 flex flex-wrap gap-2 border-b border-transparent pb-3 dark:border-transparent">
            <button
              onClick={() => setTab('mcp-stdio')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'mcp-stdio'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              {t('mcpStdioTab')}
            </button>
            <button
              onClick={() => setTab('mcp-http')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'mcp-http'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              {t('mcpHttpTab')}
            </button>
            <button
              onClick={() => setTab('cli')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'cli'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              {t('cliTab')}
            </button>
          </div>

          <div className="relative">
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100 border border-transparent">
              {activeText}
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

          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{t('connectTip')}</p>

          {ideClients.length > 0 && (
            <div className="mt-4 rounded-xl border border-transparent bg-indigo-50/40 p-3.5 dark:border-transparent dark:bg-indigo-950/20">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-indigo-800 dark:text-indigo-300">
                <Wand2 className="h-3.5 w-3.5" />
                {isZh ? '同步到本机 IDE' : 'Sync to Local IDE'}
              </div>
              <div className="flex flex-wrap gap-2">
                {ideClients.map((client) => (
                  <button
                    key={client.type}
                    type="button"
                    disabled={syncingClient === client.type}
                    onClick={() => handleSyncIDE(client.type)}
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
        </div>
      </div>
    </div>
  );
}
