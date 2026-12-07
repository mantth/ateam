import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  Globe,
  HardDrive,
  Keyboard,
  Languages,
  Loader2,
  Moon,
  Pencil,
  Plus,
  RefreshCw,
  Server,
  Sun,
  Trash2,
  User,
  Wifi,
  WifiOff,
  XCircle,
} from 'lucide-react';
import {
  api,
  getActiveProfileId,
  getDesktopInfo,
  getServerProfiles,
  getStoredToken,
  LOCAL_PROFILE_ID,
  saveServerProfiles,
  setActiveProfileId,
  setStoredToken,
  testServerConnection,
  type ServerProfile,
} from '../api/client';
import type { DetectedRuntime, HealthInfo, IDEClientInfo } from '../types';
import { usePreferences, type SendShortcut } from '../contexts/AppPreferencesContext';

interface Props {
  health: HealthInfo | null;
  wsConnected: boolean;
  onConnectionChanged: () => void;
}

export function SettingsPanel({ health, wsConnected, onConnectionChanged }: Props) {
  const {
    lang,
    setLang,
    theme,
    setTheme,
    sendShortcut,
    setSendShortcut,
    messagePageSize,
    setMessagePageSize,
    actorName,
    setActorName,
  } = usePreferences();
  const isZh = lang === 'zh';
  const desktop = getDesktopInfo();

  const [profiles, setProfiles] = useState<ServerProfile[]>(() => getServerProfiles());
  const [activeId, setActiveId] = useState<string>(() => getActiveProfileId());
  const [localWebToken, setLocalWebToken] = useState<string>(() =>
    localStorage.getItem('ateam_token') || 'ateam-commander-dev',
  );
  const [copiedKey, setCopiedKey] = useState('');

  // Add / Edit Remote Profile form
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formToken, setFormToken] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  // Runtime & IDE scan
  const [runtimes, setRuntimes] = useState<DetectedRuntime[]>([]);
  const [ideClients, setIdeClients] = useState<IDEClientInfo[]>([]);
  const [scanning, setScanning] = useState(false);

  const scanLocalEnv = async () => {
    setScanning(true);
    try {
      const [rts, ides] = await Promise.all([
        api.listLocalRuntimes().catch(() => []),
        api.listIDEClients().catch(() => []),
      ]);
      setRuntimes(rts);
      setIdeClients(ides);
    } finally {
      setScanning(false);
    }
  };

  useEffect(() => {
    scanLocalEnv();
  }, [activeId]);

  const handleSelectProfile = (id: string) => {
    setActiveProfileId(id);
    setActiveId(id);
    onConnectionChanged();
  };

  const handleSaveLocalToken = () => {
    const trimmed = localWebToken.trim();
    if (!trimmed) return;
    localStorage.setItem('ateam_token', trimmed);
    if (activeId === LOCAL_PROFILE_ID) {
      setStoredToken(trimmed);
      onConnectionChanged();
    }
  };

  const openAddForm = () => {
    setEditingId(null);
    setFormName('');
    setFormUrl('');
    setFormToken('');
    setTestResult(null);
    setShowForm(true);
  };

  const openEditForm = (p: ServerProfile) => {
    setEditingId(p.id);
    setFormName(p.name);
    setFormUrl(p.baseUrl);
    setFormToken(p.token);
    setTestResult(null);
    setShowForm(true);
  };

  const handleTestForm = async () => {
    if (!formUrl.trim()) return;
    setTesting(true);
    setTestResult(null);
    const res = await testServerConnection(formUrl, formToken);
    setTesting(false);
    if (res.ok) {
      setTestResult({
        ok: true,
        message: isZh
          ? `连接成功（DB: ${res.health?.db_driver || '-'}，Bus: ${res.health?.broker_backend || '-'}，身份: ${res.actorName || 'Commander'}）`
          : `Connected (DB: ${res.health?.db_driver || '-'}, Bus: ${res.health?.broker_backend || '-'}, Actor: ${res.actorName || 'Commander'})`,
      });
    } else {
      setTestResult({ ok: false, message: res.error || 'Connection failed' });
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = formName.trim();
    const cleanUrl = formUrl.trim().replace(/\/+$/, '');
    const cleanToken = formToken.trim();
    if (!cleanName || !cleanUrl) return;

    let next: ServerProfile[];
    let targetId = editingId;
    if (editingId) {
      next = profiles.map((p) =>
        p.id === editingId ? { ...p, name: cleanName, baseUrl: cleanUrl, token: cleanToken } : p,
      );
    } else {
      targetId = `srv_${Date.now().toString(36)}`;
      next = [...profiles, { id: targetId, name: cleanName, baseUrl: cleanUrl, token: cleanToken }];
    }
    saveServerProfiles(next);
    setProfiles(next);
    setShowForm(false);
    setEditingId(null);
    setTestResult(null);

    if (targetId && activeId === targetId) {
      onConnectionChanged();
    }
  };

  const handleDeleteProfile = (p: ServerProfile) => {
    if (
      !confirm(
        isZh
          ? `确定移除远程后端配置「${p.name}」吗？`
          : `Remove remote server profile "${p.name}"?`,
      )
    ) {
      return;
    }
    const next = profiles.filter((x) => x.id !== p.id);
    saveServerProfiles(next);
    setProfiles(next);
    if (activeId === p.id) {
      handleSelectProfile(LOCAL_PROFILE_ID);
    }
  };

  const copyText = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1500);
  };

  return (
    <div className="space-y-6 pb-8">
      {/* 1. Backend Server Profiles */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Server className="h-4 w-4 text-indigo-500" />
              {isZh ? '后端服务器连接（本地 / 远程管理平台）' : 'Backend Server Connections (Local / Remote)'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {isZh
                ? '可随时在本地引擎与任意远程 ATeam 服务端之间切换，将当前客户端作为统一管理平台使用。'
                : 'Switch between your local engine and any remote ATeam server to use this app as a unified management console.'}
            </p>
          </div>
          <button
            type="button"
            onClick={openAddForm}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            {isZh ? '添加远程后端' : 'Add Remote Server'}
          </button>
        </div>

        <div className="space-y-2.5">
          {/* Built-in Local Profile */}
          <div
            className={`rounded-xl border p-3.5 transition ${
              activeId === LOCAL_PROFILE_ID
                ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/80 dark:bg-indigo-950/30'
                : 'border-slate-200 bg-slate-50/50 dark:border-slate-800 dark:bg-slate-800/30'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400">
                  <HardDrive className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                    <span>
                      {desktop?.is_desktop
                        ? isZh
                          ? '本地内嵌引擎（Wails 桌面端）'
                          : 'Local Embedded Engine (Wails Desktop)'
                        : isZh
                          ? '当前站点默认后端'
                          : 'Default Current-Origin Server'}
                    </span>
                    {activeId === LOCAL_PROFILE_ID && (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.2 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300">
                        {isZh ? '当前使用' : 'Active'}
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {desktop?.is_desktop ? desktop.base_url : window.location.origin}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {desktop?.mcp_url && (
                  <button
                    type="button"
                    onClick={() => copyText('mcp', desktop.mcp_url)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                  >
                    {copiedKey === 'mcp' ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
                    {isZh ? '复制 MCP 地址' : 'Copy MCP URL'}
                  </button>
                )}
                {activeId !== LOCAL_PROFILE_ID && (
                  <button
                    type="button"
                    onClick={() => handleSelectProfile(LOCAL_PROFILE_ID)}
                    className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    {isZh ? '切回本地' : 'Switch to Local'}
                  </button>
                )}
              </div>
            </div>

            {!desktop?.is_desktop && (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-200/70 pt-2.5 dark:border-slate-800">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isZh ? '默认后端 Token：' : 'Local Token:'}
                </span>
                <input
                  type="password"
                  value={localWebToken}
                  onChange={(e) => setLocalWebToken(e.target.value)}
                  className="min-w-[200px] flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-800"
                />
                <button
                  type="button"
                  onClick={handleSaveLocalToken}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                >
                  {isZh ? '更新 Token' : 'Update Token'}
                </button>
              </div>
            )}
          </div>

          {/* Saved Remote Profiles */}
          {profiles.map((p) => {
            const isActive = activeId === p.id;
            return (
              <div
                key={p.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3.5 transition ${
                  isActive
                    ? 'border-indigo-500 bg-indigo-50/40 dark:border-indigo-500/80 dark:bg-indigo-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400">
                    <Globe className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-slate-100">
                      <span className="truncate">{p.name}</span>
                      {isActive && (
                        <span className="rounded-full bg-indigo-100 px-2 py-0.2 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                          {isZh ? '已连接' : 'Active'}
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {p.baseUrl}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {!isActive && (
                    <button
                      type="button"
                      onClick={() => handleSelectProfile(p.id)}
                      className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700"
                    >
                      {isZh ? '连接' : 'Connect'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEditForm(p)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                    title={isZh ? '编辑' : 'Edit'}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteProfile(p)}
                    className="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/50 dark:hover:text-rose-400"
                    title={isZh ? '删除' : 'Delete'}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Add / Edit Remote Server Form */}
        {showForm && (
          <form
            onSubmit={handleSaveProfile}
            className="mt-4 space-y-3 rounded-xl border border-indigo-200 bg-slate-50/70 p-4 dark:border-indigo-900/50 dark:bg-slate-800/40"
          >
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {editingId
                ? isZh
                  ? '编辑远程后端配置'
                  : 'Edit Remote Backend'
                : isZh
                  ? '新增远程 ATeam 后端'
                  : 'Add Remote ATeam Backend'}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {isZh ? '节点名称' : 'Profile Name'}
                </label>
                <input
                  type="text"
                  required
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder={isZh ? '例如：生产集群 / 公司内网服务器' : 'e.g. Prod Cluster / Staging'}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  {isZh ? '后端服务地址 (Base URL)' : 'Server Base URL'}
                </label>
                <input
                  type="url"
                  required
                  value={formUrl}
                  onChange={(e) => setFormUrl(e.target.value)}
                  placeholder="https://ateam.example.com or http://192.168.1.10:8080"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isZh ? '指挥官 / 访问 Token (Bearer Token)' : 'Commander / Access Token'}
              </label>
              <input
                type="password"
                required
                value={formToken}
                onChange={(e) => setFormToken(e.target.value)}
                placeholder="ateam-commander-dev"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
              />
            </div>

            {testResult && (
              <div
                className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs ${
                  testResult.ok
                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{testResult.message}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                disabled={testing || !formUrl.trim()}
                onClick={handleTestForm}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
              >
                {testing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Wifi className="h-3.5 w-3.5" />}
                {isZh ? '测试连接' : 'Test Connection'}
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  {isZh ? '取消' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
                >
                  {isZh ? '保存节点' : 'Save Profile'}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      {/* 2. Appearance & Language */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Sun className="h-4 w-4 text-amber-500" />
          {isZh ? '外观与语言' : 'Appearance & Language'}
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <div className="mb-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              {isZh ? '主题模式' : 'Theme'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  theme === 'light'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Sun className="h-4 w-4" />
                {isZh ? '浅色模式' : 'Light'}
              </button>
              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  theme === 'dark'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <Moon className="h-4 w-4" />
                {isZh ? '纯黑暗色' : 'Obsidian Dark'}
              </button>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Languages className="h-3.5 w-3.5 text-indigo-500" />
              {isZh ? '界面语言' : 'Interface Language'}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setLang('zh')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  lang === 'zh'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                简体中文
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                  lang === 'en'
                    ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Chatroom & Collaboration Preferences */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-4 flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
          <Keyboard className="h-4 w-4 text-indigo-500" />
          {isZh ? '聊天室与协作偏好' : 'Chatroom & Collaboration Preferences'}
        </h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <User className="h-3.5 w-3.5 text-slate-400" />
              {isZh ? '指挥官显示名称 (X-Actor-Name)' : 'Commander Display Name'}
            </label>
            <input
              type="text"
              value={actorName}
              onChange={(e) => setActorName(e.target.value)}
              placeholder="Human Commander"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isZh ? '消息发送快捷键' : 'Send Message Shortcut'}
            </label>
            <select
              value={sendShortcut}
              onChange={(e) => setSendShortcut(e.target.value as SendShortcut)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="enter">
                {isZh ? 'Enter 发送 / Shift+Enter 换行' : 'Enter to send / Shift+Enter newline'}
              </option>
              <option value="ctrl_enter">
                {isZh ? 'Ctrl/Cmd + Enter 发送 / Enter 换行' : 'Ctrl/Cmd+Enter to send / Enter newline'}
              </option>
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {isZh ? '渐进加载每页消息数' : 'Messages Per Page'}
            </label>
            <select
              value={messagePageSize}
              onChange={(e) => setMessagePageSize(Number(e.target.value))}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              {[20, 30, 50, 80].map((n) => (
                <option key={n} value={n}>
                  {n} {isZh ? '条 / 页' : 'msgs / page'}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* 4. System Status & Detected Local Runtimes */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
            <Cpu className="h-4 w-4 text-indigo-500" />
            {isZh ? '当前后端状态与已探测运行时' : 'Backend Status & Detected Runtimes'}
          </h2>
          <button
            type="button"
            disabled={scanning}
            onClick={scanLocalEnv}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
            {isZh ? '重新扫描' : 'Rescan'}
          </button>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4 text-xs">
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">WebSocket</div>
            <div className="mt-1 flex items-center gap-1.5 font-semibold">
              {wsConnected ? (
                <>
                  <Wifi className="h-3.5 w-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-400">{isZh ? '已连接' : 'Live'}</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5 text-slate-400" />
                  <span className="text-slate-500">{isZh ? '离线' : 'Offline'}</span>
                </>
              )}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Database</div>
            <div className="mt-1 font-mono font-semibold text-slate-800 dark:text-slate-200">
              {health?.db_driver || '-'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Event Bus</div>
            <div className="mt-1 font-mono font-semibold text-slate-800 dark:text-slate-200">
              {health?.broker_backend || '-'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Token</div>
            <div className="mt-1 truncate font-mono text-[11px] text-slate-700 dark:text-slate-300">
              {getStoredToken() ? `${getStoredToken().slice(0, 10)}...` : '-'}
            </div>
          </div>
        </div>

        {runtimes.length > 0 && (
          <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
            {runtimes.map((rt) => (
              <div
                key={rt.type}
                className="rounded-xl border border-slate-200 bg-slate-50/60 p-3 text-xs dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">{rt.label}</span>
                  {rt.available ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-slate-400" />
                  )}
                </div>
                <div className="mt-1 truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                  {rt.available ? rt.version || rt.binary_path || 'ready' : isZh ? '未安装' : 'Not found'}
                </div>
              </div>
            ))}
          </div>
        )}

        {ideClients.length > 0 && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            {ideClients.map((c) => (
              <span
                key={c.type}
                title={c.config_path}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <span className={`h-1.5 w-1.5 rounded-full ${c.detected ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                <span>{c.label}</span>
                <span className="font-mono text-[10px] opacity-65">
                  {c.exists ? (isZh ? '已配置' : 'configured') : c.detected ? (isZh ? '已检测' : 'detected') : (isZh ? '未检测' : 'not found')}
                </span>
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
