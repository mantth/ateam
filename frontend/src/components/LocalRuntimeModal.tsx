import { useEffect, useState } from 'react';
import { CheckCircle2, Cpu, FolderOpen, Play, RefreshCw, X, XCircle } from 'lucide-react';
import { api, getDesktopInfo, pickLocalDirectory } from '../api/client';
import type { Agent, DetectedRuntime, RuntimeType, Team } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';

interface Props {
  team: Team;
  agent: Agent;
  onClose: () => void;
  onSaved: () => void;
}

export function LocalRuntimeModal({ team, agent, onClose, onSaved }: Props) {
  const { lang } = usePreferences();
  const isZh = lang === 'zh';

  const [runtimes, setRuntimes] = useState<DetectedRuntime[]>([]);
  const [loadingDetect, setLoadingDetect] = useState(false);

  const [runtimeType, setRuntimeType] = useState<RuntimeType>(agent.runtime_type || 'external');
  const [binaryPath, setBinaryPath] = useState(agent.binary_path || '');
  const [workingDir, setWorkingDir] = useState(agent.working_dir || '');
  const [autoDispatch, setAutoDispatch] = useState(Boolean(agent.auto_dispatch));
  const [worktreeEnabled, setWorktreeEnabled] = useState(Boolean(agent.worktree_enabled));
  const [extraArgsText, setExtraArgsText] = useState((agent.extra_args || []).join(' '));
  const [maxHops, setMaxHops] = useState(agent.max_hops || 6);

  const [testResult, setTestResult] = useState<DetectedRuntime | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const detect = async () => {
    setLoadingDetect(true);
    try {
      const list = await api.listLocalRuntimes();
      setRuntimes(list);
    } catch {
      // ignore
    } finally {
      setLoadingDetect(false);
    }
  };

  useEffect(() => {
    detect();
  }, []);

  const handleTest = async () => {
    if (runtimeType === 'external') return;
    setTesting(true);
    setTestResult(null);
    setError('');
    try {
      const res = await api.testLocalRuntime({
        runtime_type: runtimeType,
        binary_path: binaryPath.trim() || undefined,
      });
      setTestResult(res);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const parsedArgs = extraArgsText
        .trim()
        .split(/\s+/)
        .filter(Boolean);
      await api.updateAgent(team.id, agent.id, {
        runtime_type: runtimeType,
        binary_path: binaryPath.trim(),
        working_dir: workingDir.trim(),
        auto_dispatch: runtimeType !== 'external' && autoDispatch,
        worktree_enabled: worktreeEnabled,
        extra_args: parsedArgs,
        max_hops: Number(maxHops) || 6,
      });
      onSaved();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isZh ? `本地运行时配置 · ${agent.name}` : `Local Runtime · ${agent.name}`}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 p-5">
          {/* Detected Local Runtimes Overview */}
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950/60">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {isZh ? '本机已探测运行时' : 'Detected Local Runtimes'}
              </span>
              <button
                type="button"
                onClick={detect}
                className="inline-flex items-center gap-1 text-[11px] text-indigo-600 hover:underline dark:text-indigo-400"
              >
                <RefreshCw className={`h-3 w-3 ${loadingDetect ? 'animate-spin' : ''}`} />
                {isZh ? '重新扫描' : 'Rescan'}
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {runtimes.map((rt) => (
                <button
                  key={rt.type}
                  type="button"
                  onClick={() => {
                    setRuntimeType(rt.type);
                    if (rt.binary_path && !binaryPath) {
                      setBinaryPath(rt.binary_path);
                    }
                  }}
                  className={`rounded-lg border p-2 text-left text-[11px] transition ${
                    runtimeType === rt.type
                      ? 'border-indigo-500 bg-indigo-50/70 dark:border-indigo-500 dark:bg-indigo-950/40'
                      : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {rt.label}
                    </span>
                    {rt.available ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                    {rt.available ? rt.version || rt.binary_path || 'ready' : isZh ? '未检测到' : 'not found'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isZh ? '运行模式' : 'Runtime Mode'}
              </label>
              <select
                value={runtimeType}
                onChange={(e) => setRuntimeType(e.target.value as RuntimeType)}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              >
                <option value="external">
                  {isZh ? '外部接入（MCP / CLI 手动连接）' : 'External (MCP / CLI)'}
                </option>
                <option value="claude_code">Claude Code CLI (claude)</option>
                <option value="codex">OpenAI Codex CLI (codex)</option>
                <option value="acp">
                  {isZh ? 'ACP 协议 Agent (Agent Client Protocol)' : 'ACP Agent (Agent Client Protocol)'}
                </option>
                <option value="custom_cmd">
                  {isZh ? '自定义本地命令 (custom_cmd)' : 'Custom Local Command'}
                </option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                {isZh ? '防循环最大跳数 (Max Hops)' : 'Loop Guard (Max Hops)'}
              </label>
              <input
                type="number"
                min={1}
                max={50}
                value={maxHops}
                onChange={(e) => setMaxHops(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          </div>

          {runtimeType === 'acp' && (
            <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3 dark:border-indigo-900/50 dark:bg-indigo-950/20">
              <div className="mb-1.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300">
                {isZh ? 'ACP 快捷预设（点击自动填入命令与参数）' : 'ACP Quick Presets'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Gemini CLI (--acp)', bin: 'gemini', args: '--acp' },
                  { label: 'OpenCode (acp)', bin: 'opencode', args: 'acp' },
                  { label: 'Claude Code ACP', bin: 'claude-code-acp', args: '' },
                  { label: 'Codex ACP', bin: 'codex-acp', args: '' },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setBinaryPath(preset.bin);
                      setExtraArgsText(preset.args);
                    }}
                    className="rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-300 dark:hover:bg-indigo-950/60"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {runtimeType !== 'external' && (
            <>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isZh ? '可执行文件路径（留空使用 PATH 默认）' : 'Binary Path (optional)'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={binaryPath}
                    onChange={(e) => setBinaryPath(e.target.value)}
                    placeholder={
                      runtimeType === 'claude_code'
                        ? 'claude'
                        : runtimeType === 'codex'
                          ? 'codex'
                          : runtimeType === 'acp'
                            ? 'gemini / opencode / claude-code-acp'
                            : '/usr/local/bin/my-agent'
                    }
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={testing}
                    onClick={handleTest}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {testing ? (isZh ? '检测中...' : 'Testing...') : isZh ? '测试' : 'Test'}
                  </button>
                </div>
                {testResult && (
                  <p
                    className={`mt-1 text-[11px] ${
                      testResult.available ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {testResult.available
                      ? `OK: ${testResult.binary_path} (${testResult.version || 'available'})`
                      : `Unavailable: ${testResult.error || 'binary not found'}`}
                  </p>
                )}
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isZh ? '本地工作目录 (Working Directory)' : 'Working Directory'}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={workingDir}
                    onChange={(e) => setWorkingDir(e.target.value)}
                    placeholder="/path/to/your/project"
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                  />
                  {getDesktopInfo()?.is_desktop && (
                    <button
                      type="button"
                      onClick={async () => {
                        const chosen = await pickLocalDirectory(
                          isZh ? '选择 Agent 本地工作目录' : 'Select Agent Workspace Directory',
                        );
                        if (chosen) setWorkingDir(chosen);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {isZh ? '浏览' : 'Browse'}
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {isZh
                    ? '附加参数（空格分隔，自定义命令支持 {{prompt}} {{mcp_url}} {{mcp_config}}）'
                    : 'Extra Args (space-separated; custom_cmd supports {{prompt}} {{mcp_url}} {{mcp_config}})'}
                </label>
                <input
                  type="text"
                  value={extraArgsText}
                  onChange={(e) => setExtraArgsText(e.target.value)}
                  placeholder={
                    runtimeType === 'custom_cmd'
                      ? '-c "echo {{prompt}}"'
                      : '--model sonnet'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={autoDispatch}
                    onChange={(e) => setAutoDispatch(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  {isZh ? '收到协作消息时自动唤醒执行 (Auto Dispatch)' : 'Auto Dispatch on new delivery'}
                </label>

                <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={worktreeEnabled}
                    onChange={(e) => setWorktreeEnabled(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  {isZh ? '启用 Git Worktree 隔离（独立分支防冲突）' : 'Git Worktree isolation (dedicated branch)'}
                </label>
              </div>

              {agent.session_id && (
                <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] dark:border-slate-700 dark:bg-slate-800/60">
                  <div className="min-w-0 truncate text-slate-600 dark:text-slate-300">
                    {isZh ? '当前复用会话 ID：' : 'Active Session ID: '}
                    <span className="font-mono text-indigo-600 dark:text-indigo-400">
                      {agent.session_id}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await api.updateAgent(team.id, agent.id, { session_id: '' });
                      onSaved();
                    }}
                    className="ml-2 shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {isZh ? '重置会话' : 'Reset Session'}
                  </button>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isZh ? '取消' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? (isZh ? '保存中...' : 'Saving...') : isZh ? '保存配置' : 'Save Runtime'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
