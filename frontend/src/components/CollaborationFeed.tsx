import { useEffect, useRef, useState } from 'react';
import {
  Send,
  Paperclip,
  MessageSquarePlus,
  Bot,
  User,
  Cpu,
  CheckCheck,
  Clock,
  AlertCircle,
  Loader2,
  X,
  Upload,
  Search,
  Pencil,
  Trash2,
  Check,
} from 'lucide-react';
import { api } from '../api/client';
import type { Agent, ArtifactFile, Delivery, Message, Team } from '../types';

interface Props {
  team: Team;
  agents: Agent[];
  messages: Message[];
  files: ArtifactFile[];
  onRefresh: () => void;
}

const DELIVERY_BADGE: Record<string, { label: string; cls: string }> = {
  awaiting_approval: { label: '待审批', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  pending: { label: '待消费(持久队列)', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  delivered: { label: '已拉取未ACK', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  acked: { label: '已消费 ACK', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: '已拒绝', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  changes_requested: { label: '需修改', cls: 'bg-purple-50 text-purple-700 border-purple-200' },
};

const FEEDBACK_KINDS: Record<string, { label: string; cls: string }> = {
  suggestion: { label: '建议', cls: 'bg-indigo-50 text-indigo-700' },
  question: { label: '提问', cls: 'bg-sky-50 text-sky-700' },
  change_request: { label: '修改意见', cls: 'bg-amber-50 text-amber-700' },
  issue: { label: '问题', cls: 'bg-rose-50 text-rose-700' },
  comment: { label: '评论', cls: 'bg-slate-100 text-slate-700' },
  praise: { label: '认可', cls: 'bg-emerald-50 text-emerald-700' },
};

export function CollaborationFeed({ team, agents, messages, files, onRefresh }: Props) {
  const [targetType, setTargetType] = useState<'team' | 'agent' | 'role'>('team');
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [targetRole, setTargetRole] = useState('developer');
  const [kind, setKind] = useState('doc_sync');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [attachedFileIds, setAttachedFileIds] = useState<string[]>([]);
  const [forceApproval, setForceApproval] = useState(false);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  // Server-side search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [searchKind, setSearchKind] = useState('all');
  const [filteredMessages, setFilteredMessages] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Message edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editBusy, setEditBusy] = useState(false);

  // Per-message bidirectional feedback composer
  const [fbText, setFbText] = useState<Record<string, string>>({});
  const [fbKind, setFbKind] = useState<Record<string, string>>({});
  const [fbBusy, setFbBusy] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const isFiltering = searchQuery.trim() !== '' || searchKind !== 'all';

  useEffect(() => {
    if (!isFiltering) {
      setFilteredMessages(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.listMessages(team.id, {
          q: searchQuery.trim() || undefined,
          kind: searchKind !== 'all' ? searchKind : undefined,
          limit: 80,
        });
        if (!cancelled) setFilteredMessages(res);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [team.id, searchQuery, searchKind, isFiltering, messages]);

  const displayedMessages = isFiltering ? filteredMessages ?? [] : messages;

  const startEdit = (msg: Message) => {
    setEditingId(msg.id);
    setEditTitle(msg.title);
    setEditBody(msg.body);
  };

  const handleSaveEdit = async (msgId: string) => {
    setEditBusy(true);
    setError('');
    try {
      await api.updateMessage(team.id, msgId, {
        title: editTitle,
        body: editBody,
      });
      setEditingId(null);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setEditBusy(false);
    }
  };

  const handleDeleteMessage = async (msg: Message) => {
    if (!confirm(`确定删除消息 #${msg.seq}「${msg.title || msg.id}」吗？关联投递与审批将一并清理。`)) {
      return;
    }
    setError('');
    try {
      await api.deleteMessage(team.id, msg.id);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const toggleTargetAgent = (id: string) => {
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadFile(team.id, file, title || '协作附件');
      setAttachedFileIds((prev) => [...prev, uploaded.id]);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim() && !title.trim() && attachedFileIds.length === 0) return;
    setSending(true);
    setError('');
    try {
      await api.sendMessage(team.id, {
        target_type: targetType,
        target_agent_ids: targetType === 'agent' ? selectedAgents : undefined,
        target_role: targetType === 'role' ? targetRole : undefined,
        kind,
        title: title.trim(),
        body: body.trim(),
        file_ids: attachedFileIds,
        force_approval: forceApproval,
      });
      setTitle('');
      setBody('');
      setAttachedFileIds([]);
      setForceApproval(false);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const handleSubmitFeedback = async (messageId: string) => {
    const content = (fbText[messageId] || '').trim();
    if (!content) return;
    setFbBusy(messageId);
    setError('');
    try {
      await api.createFeedback(team.id, {
        message_id: messageId,
        kind: fbKind[messageId] || 'suggestion',
        content,
      });
      setFbText((prev) => ({ ...prev, [messageId]: '' }));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFbBusy(null);
    }
  };

  const fileById = new Map(files.map((f) => [f.id, f]));

  return (
    <div className="space-y-6">
      {/* Commander Composer */}
      <form
        onSubmit={handleSend}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Send className="h-3.5 w-3.5" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900">派发协作消息 / 同步需求文档</h3>
              <p className="text-[11px] text-slate-500">
                消息将持久化并按目标 Agent 的「自动处理 / 要求审批」配置投递，离线 Agent 上线后自动重新消费
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500"
            >
              <option value="doc_sync">文档同步 (doc_sync)</option>
              <option value="handoff">任务交接 (handoff)</option>
              <option value="task">任务派发 (task)</option>
              <option value="question">提问讨论 (question)</option>
              <option value="update">进度更新 (update)</option>
            </select>
          </div>
        </div>

        {/* Target Selector */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">投递目标：</span>
          {(['team', 'agent', 'role'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTargetType(t)}
              className={`rounded-lg px-2.5 py-1 font-medium transition ${
                targetType === t
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {t === 'team' ? '全团队广播' : t === 'agent' ? '指定 Agent' : '按角色投递'}
            </button>
          ))}

          {targetType === 'role' && (
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs outline-none"
            >
              <option value="lead">lead</option>
              <option value="developer">developer</option>
              <option value="reviewer">reviewer</option>
              <option value="observer">observer</option>
            </select>
          )}
        </div>

        {targetType === 'agent' && (
          <div className="flex flex-wrap gap-1.5">
            {agents.map((a) => {
              const active = selectedAgents.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  onClick={() => toggleTargetAgent(a.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition ${
                    active
                      ? 'border-indigo-300 bg-indigo-50 font-medium text-indigo-700'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${a.online ? 'bg-emerald-500' : 'bg-slate-300'}`}
                  />
                  <span className="font-mono">{a.name}</span>
                  {a.approval_mode === 'require_approval' && (
                    <span className="text-[10px] text-amber-600">[需审批]</span>
                  )}
                </button>
              );
            })}
            {agents.length === 0 && (
              <span className="text-xs text-slate-400">暂无可选 Agent，请先在成员页注册</span>
            )}
          </div>
        )}

        <div className="space-y-2.5">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="消息标题（例如：用户模块 OpenAPI v2 变更同步）"
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-medium outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
          <textarea
            rows={3}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="输入需求说明、上下文、变更要点（支持 Markdown）..."
            className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs leading-relaxed outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
          />
        </div>

        {/* Attached files */}
        {attachedFileIds.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachedFileIds.map((fid) => {
              const f = fileById.get(fid);
              return (
                <span
                  key={fid}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs text-indigo-700"
                >
                  <Paperclip className="h-3 w-3" />
                  {f ? f.name : fid}
                  <button
                    type="button"
                    onClick={() => setAttachedFileIds((p) => p.filter((x) => x !== fid))}
                    className="text-indigo-400 hover:text-indigo-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            {error}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleQuickUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              上传协作附件
            </button>

            {files.length > 0 && (
              <select
                value=""
                onChange={(e) => {
                  if (e.target.value && !attachedFileIds.includes(e.target.value)) {
                    setAttachedFileIds((prev) => [...prev, e.target.value]);
                  }
                }}
                className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 outline-none"
              >
                <option value="">+ 引用文件库已有文档</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} (v{f.version})
                  </option>
                ))}
              </select>
            )}

            <label className="ml-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600">
              <input
                type="checkbox"
                checked={forceApproval}
                onChange={(e) => setForceApproval(e.target.checked)}
                className="rounded border-slate-300 text-indigo-600"
              />
              强制走审批流程
            </label>
          </div>

          <button
            type="submit"
            disabled={sending || (targetType === 'agent' && selectedAgents.length === 0)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
            {sending ? '投递中...' : '发送协作消息'}
          </button>
        </div>
      </form>

      {/* Server-side Message Search & Filter */}
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-2xs">
        <div className="relative flex-1 min-w-52">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="服务端检索消息标题、正文或发送者..."
            className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-8 text-xs outline-none focus:border-indigo-500 focus:bg-white"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <select
          value={searchKind}
          onChange={(e) => setSearchKind(e.target.value)}
          className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 outline-none focus:border-indigo-500"
        >
          <option value="all">全部类型</option>
          <option value="doc_sync">文档同步 (doc_sync)</option>
          <option value="handoff">任务交接 (handoff)</option>
          <option value="task">任务派发 (task)</option>
          <option value="question">提问讨论 (question)</option>
          <option value="update">进度更新 (update)</option>
          <option value="feedback_notice">反馈通知</option>
          <option value="approval_notice">审批通知</option>
        </select>
        {searching && <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />}
        {isFiltering && (
          <span className="text-[11px] text-slate-500">匹配 {displayedMessages.length} 条</span>
        )}
      </div>

      {/* Message Stream */}
      <div className="space-y-4">
        {displayedMessages.map((msg) => (
          <div
            key={msg.id}
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3.5"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div
                  className={`flex h-8 w-8 items-center justify-center rounded-xl ${
                    msg.sender_type === 'human'
                      ? 'bg-indigo-50 text-indigo-600'
                      : msg.sender_type === 'system'
                        ? 'bg-amber-50 text-amber-600'
                        : 'bg-slate-100 text-slate-700'
                  }`}
                >
                  {msg.sender_type === 'human' ? (
                    <User className="h-4 w-4" />
                  ) : msg.sender_type === 'system' ? (
                    <Cpu className="h-4 w-4" />
                  ) : (
                    <Bot className="h-4 w-4" />
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {msg.sender_name}
                    </span>
                    {msg.sender_role && (
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">
                        {msg.sender_role}
                      </span>
                    )}
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700">
                      {msg.kind}
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">#{msg.seq}</span>
                    {msg.edited_at && (
                      <span
                        title={`最后编辑于 ${new Date(msg.edited_at).toLocaleString()}`}
                        className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500"
                      >
                        已编辑
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {new Date(msg.created_at).toLocaleString()} · 目标：
                    {msg.target_type === 'team'
                      ? '全团队'
                      : msg.target_type === 'role'
                        ? `角色 @${msg.target_role}`
                        : '定向 Agent'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[10px] text-slate-400">{msg.id}</span>
                <button
                  type="button"
                  onClick={() => startEdit(msg)}
                  title="编辑消息"
                  className="rounded-md p-1 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMessage(msg)}
                  title="删除消息"
                  className="rounded-md p-1 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Body (or Inline Editor) */}
            {editingId === msg.id ? (
              <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3">
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="标题"
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium outline-none focus:border-indigo-500"
                />
                <textarea
                  rows={3}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-indigo-500"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingId(null)}
                    className="rounded-lg px-2.5 py-1 text-xs text-slate-500 hover:bg-slate-100"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={editBusy}
                    onClick={() => handleSaveEdit(msg.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Check className="h-3 w-3" />
                    保存修改
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                {msg.title && <h4 className="text-sm font-semibold text-slate-900">{msg.title}</h4>}
                <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                  {msg.body}
                </p>
              </div>
            )}

            {/* Attached Files */}
            {msg.files && msg.files.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {msg.files.map((f) => (
                  <a
                    key={f.id}
                    href={api.getFileDownloadUrl(team.id, f.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                  >
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="font-medium">{f.name}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      v{f.version} · {(f.size_bytes / 1024).toFixed(1)}KB
                    </span>
                  </a>
                ))}
              </div>
            )}

            {/* Durable Delivery / Ack Matrix */}
            {msg.deliveries && msg.deliveries.length > 0 && (
              <div className="rounded-xl border border-slate-100 bg-slate-50/80 px-3.5 py-2.5">
                <div className="mb-1.5 text-[11px] font-medium text-slate-500">
                  持久化投递与消费状态（离线 Agent 上线后自动重新消费）
                </div>
                <div className="flex flex-wrap gap-2">
                  {msg.deliveries.map((d: Delivery) => {
                    const b = DELIVERY_BADGE[d.status] || {
                      label: d.status,
                      cls: 'bg-slate-100 text-slate-600 border-slate-200',
                    };
                    return (
                      <div
                        key={d.id}
                        title={`delivery=${d.id} | attempts=${d.attempts}${d.ack_note ? ` | note=${d.ack_note}` : ''}`}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] ${b.cls}`}
                      >
                        {d.status === 'acked' ? (
                          <CheckCheck className="h-3 w-3" />
                        ) : d.status === 'awaiting_approval' ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <Clock className="h-3 w-3" />
                        )}
                        <span className="font-mono font-semibold">
                          {d.recipient_name || d.recipient_agent_id}
                        </span>
                        <span>· {b.label}</span>
                        {d.attempts > 0 && (
                          <span className="opacity-70">({d.attempts}次)</span>
                        )}
                        {d.ack_note && (
                          <span className="max-w-44 truncate opacity-80">「{d.ack_note}」</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Bidirectional Feedback & Suggestions */}
            <div className="border-t border-slate-100 pt-3 space-y-2.5">
              {msg.feedbacks && msg.feedbacks.length > 0 && (
                <div className="space-y-2">
                  {msg.feedbacks.map((fb) => {
                    const fk = FEEDBACK_KINDS[fb.kind] || FEEDBACK_KINDS.comment;
                    return (
                      <div
                        key={fb.id}
                        className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                      >
                        <span className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${fk.cls}`}>
                          {fk.label}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-semibold text-slate-800">
                              {fb.author_name}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              ({fb.author_type === 'human' ? '人工' : 'Agent'}) ·{' '}
                              {new Date(fb.created_at).toLocaleTimeString()}
                            </span>
                          </div>
                          <p className="mt-0.5 whitespace-pre-wrap text-slate-700">{fb.content}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={fbKind[msg.id] || 'suggestion'}
                  onChange={(e) => setFbKind((p) => ({ ...p, [msg.id]: e.target.value }))}
                  className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600 outline-none"
                >
                  <option value="suggestion">提建议</option>
                  <option value="question">提问</option>
                  <option value="change_request">修改意见</option>
                  <option value="issue">反馈问题</option>
                  <option value="comment">普通评论</option>
                </select>
                <input
                  value={fbText[msg.id] || ''}
                  onChange={(e) => setFbText((p) => ({ ...p, [msg.id]: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmitFeedback(msg.id);
                    }
                  }}
                  placeholder="发表人工反馈或建议（自动双向通知关联 Agent 的持久收件箱）..."
                  className="min-w-52 flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  disabled={fbBusy === msg.id || !(fbText[msg.id] || '').trim()}
                  onClick={() => handleSubmitFeedback(msg.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" />
                  发送反馈
                </button>
              </div>
            </div>
          </div>
        ))}

        {displayedMessages.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            {isFiltering
              ? '未检索到匹配的协作消息。'
              : '该团队暂无协作消息。你可以在上方直接派发任务或让接入的 Agent 通过 CLI / MCP 发送消息。'}
          </div>
        )}
      </div>
    </div>
  );
}
