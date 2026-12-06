import { useState } from 'react';
import { Check, Copy, Terminal, Plug, Globe, X } from 'lucide-react';
import type { Agent, Team } from '../types';

interface Props {
  agent: Agent;
  team: Team;
  onClose: () => void;
}

export function ConnectModal({ agent, team, onClose }: Props) {
  const [tab, setTab] = useState<'mcp-stdio' | 'mcp-http' | 'cli'>('mcp-stdio');
  const [copied, setCopied] = useState(false);

  const serverUrl = `${window.location.protocol}//${window.location.hostname}:8080`;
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

  const cliSnippet = `# 配置环境变量（仅需配置一次）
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

# 5. 对任意消息/文件提交双向反馈或建议
./bin/ateam feedback --message <message_id> --kind suggestion --content "建议增加分页参数"`;

  const activeText =
    tab === 'mcp-stdio' ? mcpStdioConfig : tab === 'mcp-http' ? mcpHttpSnippet : cliSnippet;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              接入指南 · <span className="font-mono text-indigo-600">{agent.name}</span>
            </h3>
            <p className="mt-0.5 text-xs text-slate-500">
              所属隔离团队：{team.name} (<span className="font-mono">{team.id}</span>) · 角色：{agent.role}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="p-6">
          <div className="mb-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
            <div className="min-w-0">
              <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Agent 专属 Token（团队隔离凭据）
              </div>
              <div className="truncate font-mono text-xs text-slate-800">{token}</div>
            </div>
            <button
              onClick={async () => {
                await navigator.clipboard.writeText(token);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="ml-3 shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              复制 Token
            </button>
          </div>

          <div className="mb-3 flex gap-2 border-b border-slate-200 pb-3">
            <button
              onClick={() => setTab('mcp-stdio')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'mcp-stdio'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Plug className="h-3.5 w-3.5" />
              MCP Stdio（推荐）
            </button>
            <button
              onClick={() => setTab('mcp-http')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'mcp-http'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              MCP HTTP JSON-RPC
            </button>
            <button
              onClick={() => setTab('cli')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                tab === 'cli'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Terminal className="h-3.5 w-3.5" />
              CLI 命令行
            </button>
          </div>

          <div className="relative">
            <pre className="max-h-72 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
              {activeText}
            </pre>
            <button
              onClick={handleCopy}
              className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-slate-700"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? '已复制' : '复制配置'}
            </button>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            提示：通过 MCP Stdio 连接后，Agent 会自动上报在线心跳，并获得 <span className="font-mono">send_message</span>、
            <span className="font-mono">poll_inbox</span>、<span className="font-mono">ack_message</span>、
            <span className="font-mono">upload_file</span>、<span className="font-mono">submit_feedback</span>、
            <span className="font-mono">review_approval</span> 等 13 个原生协作工具。
          </p>
        </div>
      </div>
    </div>
  );
}
