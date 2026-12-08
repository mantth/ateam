import { useEffect, useMemo, useRef, useState } from 'react';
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
  Eye,
  Download,
  CornerUpLeft,
  Square,
  ChevronDown,
  ChevronUp,
  AtSign,
  Users,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api/client';
import {
  ROLE_PRESETS,
  type Agent,
  type AgentRun,
  type ArtifactFile,
  type Delivery,
  type Message,
  type RunLogChunk,
  type Team,
  type TeamRole,
} from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import type { TranslationKey } from '../i18n/translations';
import { MarkdownBody } from './CodeDocRenderer';
import { FilePreviewModal } from './FilePreviewModal';

interface Props {
  team: Team;
  agents: Agent[];
  roles: TeamRole[];
  messages: Message[];
  files: ArtifactFile[];
  runs?: AgentRun[];
  liveLogs?: Record<string, RunLogChunk[]>;
  hasMoreMessages?: boolean;
  loadingOlderMessages?: boolean;
  onLoadOlder?: () => Promise<void> | void;
  onRefresh: () => void;
}

const DELIVERY_CLS: Record<string, { key: TranslationKey; cls: string }> = {
  awaiting_approval: {
    key: 'del_awaiting_approval',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/70',
  },
  pending: {
    key: 'del_pending',
    cls: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/70',
  },
  delivered: {
    key: 'del_delivered',
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/70',
  },
  acked: {
    key: 'del_acked',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/70',
  },
  rejected: {
    key: 'del_rejected',
    cls: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/70',
  },
  changes_requested: {
    key: 'del_changes_requested',
    cls: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/50 dark:text-purple-300 dark:border-purple-800/70',
  },
};

const FEEDBACK_CLS: Record<string, { key: TranslationKey; cls: string }> = {
  suggestion: {
    key: 'fb_suggestion',
    cls: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  question: {
    key: 'fb_question',
    cls: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  change_request: {
    key: 'fb_change_request',
    cls: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  issue: {
    key: 'fb_issue',
    cls: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
  comment: {
    key: 'fb_comment',
    cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  praise: {
    key: 'fb_praise',
    cls: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
};

export function CollaborationFeed({
  team,
  agents,
  roles,
  messages,
  files,
  runs = [],
  liveLogs = {},
  hasMoreMessages = false,
  loadingOlderMessages = false,
  onLoadOlder,
  onRefresh,
}: Props) {
  const { lang, sendShortcut, t } = usePreferences();
  const isZh = lang === 'zh';

  const availableRoles = useMemo(
    () =>
      Array.from(
        new Set([
          ...Object.keys(ROLE_PRESETS),
          ...roles.map((r) => r.name),
          ...agents.map((a) => a.role).filter(Boolean),
        ]),
      ),
    [roles, agents],
  );

  const agentById = useMemo(() => {
    const map = new Map<string, Agent>();
    for (const a of agents) map.set(a.id, a);
    return map;
  }, [agents]);

  const messageById = useMemo(() => {
    const map = new Map<string, Message>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  // Composer state
  const [targetType, setTargetType] = useState<'team' | 'agent' | 'role'>('team');
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [targetRole, setTargetRole] = useState('developer');
  const [kind, setKind] = useState('task');
  const [project, setProject] = useState('');
  const [title, setTitle] = useState('');
  const [showTitleInput, setShowTitleInput] = useState(false);
  const [body, setBody] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [attachedFileIds, setAttachedFileIds] = useState<string[]>([]);
  const [showVaultPicker, setShowVaultPicker] = useState(false);
  const [forceApproval, setForceApproval] = useState(false);
  const [approverScope, setApproverScope] = useState('');
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const knownProjects = useMemo(() => {
    const set = new Set<string>();
    for (const m of messages) {
      if (m.project) set.add(m.project);
    }
    return Array.from(set);
  }, [messages]);

  // @mention autocomplete
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [searchKind, setSearchKind] = useState('all');
  const [filteredMessages, setFilteredMessages] = useState<Message[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Edit / Delete / Feedback / Preview
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editBody, setEditBody] = useState('');
  const [editRequeue, setEditRequeue] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);
  const [openFeedbackMsgId, setOpenFeedbackMsgId] = useState<string | null>(null);
  const [fbKind, setFbKind] = useState('suggestion');
  const [fbContent, setFbContent] = useState('');
  const [previewFile, setPreviewFile] = useState<ArtifactFile | null>(null);
  const [expandedRunIds, setExpandedRunIds] = useState<Record<string, boolean>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const lastTeamIdRef = useRef<string>('');
  const lastMaxSeqRef = useRef<number>(0);
  const pendingScrollRestoreRef = useRef<number | null>(null);

  // Server-side search
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q && searchKind === 'all') {
      setFilteredMessages(null);
      setSearching(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.listMessages(team.id, { q, kind: searchKind, limit: 100 });
        if (!cancelled) setFilteredMessages(res);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [team.id, searchQuery, searchKind, messages.length]);

  // Chronological order (oldest -> newest) for chatroom feel
  const chronologicalMessages = useMemo(() => {
    const src = filteredMessages !== null ? filteredMessages : messages;
    return [...src].sort((a, b) => a.seq - b.seq);
  }, [filteredMessages, messages]);

  const activeRuns = useMemo(() => runs.filter((r) => r.status === 'running'), [runs]);

  const triggerLoadOlder = () => {
    if (!onLoadOlder || !hasMoreMessages || loadingOlderMessages || filteredMessages !== null) return;
    const el = scrollContainerRef.current;
    if (el) {
      pendingScrollRestoreRef.current = el.scrollHeight;
    }
    void onLoadOlder();
  };

  // Preserve scroll position when older messages are prepended; auto-scroll only on team switch or newer seq
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (pendingScrollRestoreRef.current !== null && el) {
      const prevHeight = pendingScrollRestoreRef.current;
      pendingScrollRestoreRef.current = null;
      const diff = el.scrollHeight - prevHeight;
      if (diff > 0) {
        el.scrollTop += diff;
      }
      return;
    }

    const latestSeq =
      chronologicalMessages.length > 0
        ? chronologicalMessages[chronologicalMessages.length - 1].seq
        : 0;
    const switchedTeam = lastTeamIdRef.current !== team.id;
    const hasNewerMessage = latestSeq > lastMaxSeqRef.current;

    if (switchedTeam) {
      lastTeamIdRef.current = team.id;
      lastMaxSeqRef.current = latestSeq;
      bottomRef.current?.scrollIntoView({ behavior: 'auto' });
    } else if (hasNewerMessage || activeRuns.length > 0) {
      lastMaxSeqRef.current = Math.max(lastMaxSeqRef.current, latestSeq);
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [chronologicalMessages, activeRuns.length, team.id]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [body]);

  const toggleAgentSelection = (id: string) => {
    setTargetType('agent');
    setSelectedAgents((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const quickTargetAgent = (agent: Agent) => {
    setTargetType('agent');
    setSelectedAgents((prev) => (prev.includes(agent.id) ? prev : [...prev, agent.id]));
    textareaRef.current?.focus();
  };

  const handleBodyChange = (val: string) => {
    setBody(val);
    const match = val.match(/(?:^|\s)@([^\s@]*)$/);
    if (match) {
      setMentionQuery(match[1].toLowerCase());
    } else {
      setMentionQuery(null);
    }
  };

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];
    const list: { id: string; label: string; sub: string; isTeam?: boolean; agent?: Agent }[] = [];
    if ('team'.includes(mentionQuery) || 'all'.includes(mentionQuery) || mentionQuery === '') {
      list.push({
        id: '__team__',
        label: '@team',
        sub: isZh ? '全团队广播' : 'Broadcast to team',
        isTeam: true,
      });
    }
    for (const a of agents) {
      if (a.name.toLowerCase().includes(mentionQuery) || a.role.toLowerCase().includes(mentionQuery)) {
        list.push({
          id: a.id,
          label: `@${a.name}`,
          sub: `${a.role} · ${a.runtime_type && a.runtime_type !== 'external' ? a.runtime_type : 'MCP'}`,
          agent: a,
        });
      }
    }
    return list.slice(0, 6);
  }, [mentionQuery, agents, isZh]);

  const applyMention = (cand: (typeof mentionCandidates)[number]) => {
    const nextBody = body.replace(/(?:^|\s)@([^\s@]*)$/, (m) => {
      const prefix = m.startsWith(' ') ? ' ' : '';
      return `${prefix}${cand.label} `;
    });
    setBody(nextBody);
    setMentionQuery(null);
    if (cand.isTeam) {
      setTargetType('team');
      setSelectedAgents([]);
    } else if (cand.agent) {
      setTargetType('agent');
      setSelectedAgents((prev) => (prev.includes(cand.agent!.id) ? prev : [...prev, cand.agent!.id]));
    }
    textareaRef.current?.focus();
  };

  const handleSend = async () => {
    if (!body.trim() || sending) return;
    if (targetType === 'agent' && selectedAgents.length === 0) {
      setError(isZh ? '请至少选择一个目标 Agent' : 'Please select at least one target agent');
      return;
    }
    setSending(true);
    setError('');
    try {
      await api.sendMessage(team.id, {
        target_type: targetType,
        target_agent_ids: targetType === 'agent' ? selectedAgents : undefined,
        target_role: targetType === 'role' ? targetRole : undefined,
        project: project.trim() || undefined,
        kind,
        title: title.trim(),
        body: body.trim(),
        file_ids: attachedFileIds.length > 0 ? attachedFileIds : undefined,
        parent_id: replyTo?.id || undefined,
        force_approval: forceApproval || undefined,
        approver_scope: forceApproval && approverScope ? approverScope : undefined,
      });
      setTitle('');
      setBody('');
      setReplyTo(null);
      setAttachedFileIds([]);
      setForceApproval(false);
      setApproverScope('');
      setMentionQuery(null);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape' && mentionQuery !== null) {
      setMentionQuery(null);
      return;
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      if (mentionQuery !== null && mentionCandidates.length > 0 && !e.shiftKey) {
        e.preventDefault();
        applyMention(mentionCandidates[0]);
        return;
      }
      const shouldSend =
        sendShortcut === 'ctrl_enter' ? e.ctrlKey || e.metaKey : !e.shiftKey;
      if (shouldSend) {
        e.preventDefault();
        handleSend();
      }
    }
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const uploaded = await api.uploadFile(team.id, file, '');
      setAttachedFileIds((prev) => (prev.includes(uploaded.id) ? prev : [...prev, uploaded.id]));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSaveEdit = async (msgId: string) => {
    if (!editBody.trim()) return;
    setSavingEdit(true);
    setError('');
    try {
      await api.updateMessage(team.id, msgId, {
        title: editTitle.trim(),
        body: editBody.trim(),
        requeue: editRequeue || undefined,
      });
      setEditingMsgId(null);
      setEditRequeue(false);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteMsg = async (msg: Message) => {
    const label = msg.title || msg.body.slice(0, 24) || t('untitledMessage');
    if (!confirm(t('confirmDeleteMsg', { seq: msg.seq, title: label }))) return;
    setDeletingMsgId(msg.id);
    setError('');
    try {
      await api.deleteMessage(team.id, msg.id);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setDeletingMsgId(null);
    }
  };

  const handleCreateFeedback = async (msgId: string) => {
    if (!fbContent.trim()) return;
    setError('');
    try {
      await api.createFeedback(team.id, {
        message_id: msgId,
        kind: fbKind,
        content: fbContent.trim(),
      });
      setFbContent('');
      setOpenFeedbackMsgId(null);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleCancelRun = async (runId: string) => {
    try {
      await api.cancelAgentRun(team.id, runId);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const formatRoleLabel = (role?: string) => {
    if (!role) return '';
    if (role in ROLE_PRESETS) {
      return t(`role_${role}` as TranslationKey);
    }
    return role;
  };

  const formatKindLabel = (k?: string) => {
    if (!k) return '';
    const key = `kind_${k}` as TranslationKey;
    const translated = t(key);
    return translated === key ? k : translated;
  };

  const renderDeliveryChip = (d: Delivery) => {
    const info = DELIVERY_CLS[d.status] || {
      key: 'del_pending' as TranslationKey,
      cls: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
    const statusText = t(info.key);
    return (
      <span
        key={d.id}
        title={d.ack_note ? `${d.recipient_name || d.recipient_agent_id}: ${d.ack_note}` : `${d.recipient_name || d.recipient_agent_id} · ${statusText}`}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium ${info.cls}`}
      >
        {d.status === 'acked' ? (
          <CheckCheck className="h-2.5 w-2.5" />
        ) : d.status === 'awaiting_approval' ? (
          <Clock className="h-2.5 w-2.5" />
        ) : (
          <AlertCircle className="h-2.5 w-2.5" />
        )}
        <span>{d.recipient_name || d.recipient_agent_id}</span>
        <span className="opacity-75">· {statusText}</span>
      </span>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900">
      {/* Top Chatroom Channel Bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 border-b border-slate-200 bg-slate-50/80 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900/90">
        {/* Online / Click-to-mention Agent Strip */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            <Users className="h-3.5 w-3.5" />
            {isZh ? '成员' : 'Members'}:
          </span>
          {agents.map((a) => {
            const isSelected = targetType === 'agent' && selectedAgents.includes(a.id);
            return (
              <button
                key={a.id}
                type="button"
                onClick={() => quickTargetAgent(a)}
                title={
                  isZh
                    ? `点击 @${a.name}（${a.online ? '在线' : '离线'}）`
                    : `Click to mention @${a.name} (${a.online ? 'Online' : 'Offline'})`
                }
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    a.online ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                  }`}
                />
                <span>{a.name}</span>
              </button>
            );
          })}
        </div>

        {/* Compact Search & Filter */}
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isZh ? '搜索消息...' : 'Search chat...'}
              className="w-40 rounded-lg border border-slate-200 bg-white py-1 pl-7 pr-6 text-xs text-slate-700 outline-none focus:border-indigo-500 sm:w-48 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
          <select
            value={searchKind}
            onChange={(e) => setSearchKind(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="all">{isZh ? '全部类型' : 'All kinds'}</option>
            <option value="task">{t('kind_task')}</option>
            <option value="handoff">{t('kind_handoff')}</option>
            <option value="doc_sync">{t('kind_doc_sync')}</option>
            <option value="question">{t('kind_question')}</option>
            <option value="update">{t('kind_update')}</option>
          </select>
        </div>
      </div>

      {/* Scrollable Chatroom Message Stream */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => {
          if (e.currentTarget.scrollTop < 64) {
            triggerLoadOlder();
          }
        }}
        className="flex-1 space-y-4 overflow-y-auto bg-slate-50/40 px-5 py-4 dark:bg-slate-950/40"
      >
        {filteredMessages === null && chronologicalMessages.length > 0 && (
          <div className="flex justify-center pb-1">
            {loadingOlderMessages ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                <Loader2 className="h-3 w-3 animate-spin" />
                {isZh ? '正在加载更早消息...' : 'Loading older messages...'}
              </span>
            ) : hasMoreMessages ? (
              <button
                type="button"
                onClick={triggerLoadOlder}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-medium text-indigo-600 transition hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-900 dark:text-indigo-400 dark:hover:bg-indigo-950/50"
              >
                <ChevronUp className="h-3 w-3" />
                {isZh ? '加载更早消息' : 'Load older messages'}
              </button>
            ) : (
              <span className="text-[10px] text-slate-400 dark:text-slate-500">
                {isZh ? '已加载全部历史消息' : 'Beginning of conversation'}
              </span>
            )}
          </div>
        )}

        {searching && (
          <div className="flex items-center justify-center gap-1.5 py-2 text-xs text-slate-400">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {isZh ? '搜索中...' : 'Searching...'}
          </div>
        )}

        {chronologicalMessages.length === 0 && activeRuns.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400 dark:text-slate-500">
            <Bot className="mb-2 h-8 w-8 opacity-40" />
            <p>{isZh ? '还没有协作消息，在下方输入框发一条消息唤醒团队吧。' : 'No messages yet. Send a message below to start collaborating.'}</p>
          </div>
        )}

        {chronologicalMessages.map((msg) => {
          const isHuman = msg.sender_type === 'human';
          const isSystem = msg.sender_type === 'system';
          const senderAgent = !isHuman && !isSystem ? agentById.get(msg.sender_id) : undefined;
          const parentMsg = msg.parent_id ? messageById.get(msg.parent_id) : undefined;
          const isEditing = editingMsgId === msg.id;

          // System Notice: centered compact pill
          if (isSystem) {
            return (
              <div key={msg.id} className="flex justify-center">
                <div className="max-w-xl rounded-xl border border-slate-200/80 bg-white/80 px-3.5 py-2 text-center text-[11px] text-slate-600 shadow-2xs dark:border-slate-800 dark:bg-slate-900/80 dark:text-slate-400">
                  <div className="flex items-center justify-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                    <Cpu className="h-3 w-3 text-indigo-500" />
                    <span>{msg.title || formatKindLabel(msg.kind)}</span>
                  </div>
                  {msg.body && (
                    <div className="mt-1 text-left">
                      <MarkdownBody content={msg.body} />
                    </div>
                  )}
                </div>
              </div>
            );
          }

          return (
            <div
              key={msg.id}
              className={`group flex items-start gap-2.5 ${isHuman ? 'flex-row-reverse' : 'flex-row'}`}
            >
              {/* Avatar */}
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold shadow-2xs ${
                  isHuman
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-200 bg-white text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-indigo-400'
                }`}
              >
                {isHuman ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
              </div>

              {/* Bubble Column */}
              <div className={`flex max-w-[80%] flex-col ${isHuman ? 'items-end' : 'items-start'}`}>
                {/* Sender Meta Header */}
                <div
                  className={`mb-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 ${
                    isHuman ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {msg.sender_name}
                  </span>
                  {msg.sender_role && !isHuman && (
                    <span className="rounded bg-slate-200/70 px-1.5 py-0.2 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {formatRoleLabel(msg.sender_role)}
                    </span>
                  )}
                  {msg.project && (
                    <span className="rounded bg-emerald-50 px-1.5 py-0.2 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                      {msg.project}
                    </span>
                  )}
                  <span className="text-[10px] opacity-65">
                    {new Date(msg.created_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  {msg.edited_at && (
                    <span className="text-[10px] italic opacity-60">
                      ({isZh ? '已编辑' : 'edited'})
                    </span>
                  )}
                </div>

                {/* Message Bubble */}
                <div
                  className={`w-full rounded-2xl px-4 py-2.5 text-[13.5px] shadow-2xs ${
                    isHuman
                      ? 'rounded-tr-sm bg-indigo-600 text-white dark:border dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100'
                      : 'rounded-tl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                  }`}
                >
                  {/* Quoted Parent Message */}
                  {parentMsg && (
                    <div
                      className={`mb-2 rounded-lg border-l-2 px-2.5 py-1 text-[11px] ${
                        isHuman
                          ? 'border-indigo-300 bg-indigo-700/50 text-indigo-100'
                          : 'border-indigo-400 bg-slate-50 text-slate-500 dark:bg-slate-800/70 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-semibold">{parentMsg.sender_name}</span>:{' '}
                      <span className="line-clamp-1">{parentMsg.title || parentMsg.body}</span>
                    </div>
                  )}

                  {/* Optional Title & Kind */}
                  {(msg.title || (msg.kind && msg.kind !== 'update')) && !isEditing && (
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span
                        className={`rounded px-1.5 py-0.2 text-[10px] font-semibold uppercase ${
                          isHuman
                            ? 'bg-white/20 text-white'
                            : 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        }`}
                      >
                        {t(`kind_${msg.kind}` as TranslationKey) || msg.kind}
                      </span>
                      {msg.title && (
                        <span className="font-bold">{msg.title}</span>
                      )}
                    </div>
                  )}

                  {/* Body or Inline Edit */}
                  {isEditing ? (
                    <div className="space-y-2 text-slate-800 dark:text-slate-100">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder={isZh ? '标题（可选）' : 'Title (optional)'}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <textarea
                        rows={3}
                        value={editBody}
                        onChange={(e) => setEditBody(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          {msg.deliveries?.some(
                            (d) => d.status === 'delivered' || d.status === 'acked',
                          ) && (
                            <label
                              className={`inline-flex cursor-pointer items-center gap-1.5 ${
                                isHuman ? 'text-indigo-100 dark:text-slate-300' : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={editRequeue}
                                onChange={(e) => setEditRequeue(e.target.checked)}
                                className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                              />
                              <span>
                                {isZh ? '修订后重新投递（重跑）' : 'Requeue for re-processing'}
                              </span>
                            </label>
                          )}
                          {msg.deliveries?.some((d) => d.status === 'changes_requested') && (
                            <span
                              className={`text-[10px] ${
                                isHuman ? 'text-amber-200 dark:text-amber-300' : 'text-amber-600 dark:text-amber-400'
                              }`}
                            >
                              {isZh ? '保存后将自动重新提交审批' : 'Saving will resubmit for approval'}
                            </span>
                          )}
                        </div>
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsgId(null);
                              setEditRequeue(false);
                            }}
                            className="rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                          >
                            {t('cancel')}
                          </button>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(msg.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white"
                          >
                            <Check className="h-3 w-3" />
                            {isZh ? '保存' : 'Save'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className={isHuman ? 'prose-invert [&_a]:text-indigo-100 [&_code]:bg-white/15 [&_code]:text-white' : ''}>
                      <MarkdownBody content={msg.body} />
                    </div>
                  )}

                  {/* Attached Files */}
                  {msg.files && msg.files.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {msg.files.map((f) => (
                        <div
                          key={f.id}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] ${
                            isHuman
                              ? 'border-white/25 bg-white/10 text-white'
                              : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                          }`}
                        >
                          <Paperclip className="h-3 w-3 shrink-0" />
                          <span className="max-w-[160px] truncate font-mono">{f.name}</span>
                          <button
                            type="button"
                            onClick={() => setPreviewFile(f)}
                            title={isZh ? '预览' : 'Preview'}
                            className="opacity-80 hover:opacity-100"
                          >
                            <Eye className="h-3 w-3" />
                          </button>
                          <a
                            href={api.getFileDownloadUrl(team.id, f.id)}
                            title={isZh ? '下载' : 'Download'}
                            className="opacity-80 hover:opacity-100"
                          >
                            <Download className="h-3 w-3" />
                          </a>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Delivery Chips & Hover Actions Row */}
                <div
                  className={`mt-1 flex items-center gap-1.5 ${
                    isHuman ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {msg.deliveries && msg.deliveries.length > 0 && (
                    <div
                      className={`flex flex-wrap items-center gap-1.5 ${
                        isHuman ? 'justify-end' : 'justify-start'
                      }`}
                    >
                      {msg.deliveries.map((d) => renderDeliveryChip(d))}
                    </div>
                  )}

                  <div className="pointer-events-none inline-flex shrink-0 items-center gap-1 opacity-0 transition group-hover:pointer-events-auto group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => {
                        setReplyTo(msg);
                        if (!isHuman && senderAgent) {
                          setTargetType('agent');
                          setSelectedAgents([senderAgent.id]);
                        }
                        textareaRef.current?.focus();
                      }}
                      title={isZh ? '回复此消息' : 'Reply'}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <CornerUpLeft className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setOpenFeedbackMsgId(openFeedbackMsgId === msg.id ? null : msg.id)
                      }
                      title={isZh ? '添加反馈/评论' : 'Add feedback'}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <MessageSquarePlus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMsgId(msg.id);
                        setEditTitle(msg.title || '');
                        setEditBody(msg.body || '');
                      }}
                      title={isZh ? '编辑' : 'Edit'}
                      className="rounded p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={deletingMsgId === msg.id}
                      onClick={() => handleDeleteMsg(msg)}
                      title={isZh ? '删除' : 'Delete'}
                      className="rounded p-1 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>

                {/* Inline Feedback Thread */}
                {msg.feedbacks && msg.feedbacks.length > 0 && (
                  <div className="mt-1.5 w-full space-y-1">
                    {msg.feedbacks.map((fb) => {
                      const fStyle = FEEDBACK_CLS[fb.kind] || FEEDBACK_CLS.comment;
                      return (
                        <div
                          key={fb.id}
                          className="rounded-xl border border-slate-200/70 bg-white/90 px-3 py-1.5 text-[11px] text-slate-700 dark:border-slate-800 dark:bg-slate-900/90 dark:text-slate-300"
                        >
                          <span className={`mr-1.5 rounded px-1.5 py-0.2 text-[10px] font-medium ${fStyle.cls}`}>
                            {t(fStyle.key)}
                          </span>
                          <span className="font-semibold">{fb.author_name}:</span> {fb.content}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Quick Feedback Input */}
                {openFeedbackMsgId === msg.id && (
                  <div className="mt-1.5 flex w-full items-center gap-1.5 rounded-xl border border-indigo-200 bg-white p-2 shadow-xs dark:border-indigo-900/60 dark:bg-slate-900">
                    <select
                      value={fbKind}
                      onChange={(e) => setFbKind(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800"
                    >
                      <option value="suggestion">{t('fb_suggestion')}</option>
                      <option value="question">{t('fb_question')}</option>
                      <option value="change_request">{t('fb_change_request')}</option>
                      <option value="issue">{t('fb_issue')}</option>
                      <option value="comment">{t('fb_comment')}</option>
                      <option value="praise">{t('fb_praise')}</option>
                    </select>
                    <input
                      type="text"
                      value={fbContent}
                      onChange={(e) => setFbContent(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          handleCreateFeedback(msg.id);
                        }
                      }}
                      placeholder={isZh ? '输入反馈建议，按 Enter 提交...' : 'Write feedback, press Enter...'}
                      className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => handleCreateFeedback(msg.id)}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-indigo-700"
                    >
                      {isZh ? '提交' : 'Send'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Live Local Agent "Working / Typing" Bubbles */}
        {activeRuns.map((run) => {
          const chunks = liveLogs[run.id] || [];
          const expanded = Boolean(expandedRunIds[run.id]);
          const latestChunk = chunks[chunks.length - 1];
          return (
            <div key={run.id} className="flex items-start gap-2.5">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-200 bg-indigo-50 text-indigo-600 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-400">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
              <div className="max-w-[80%] rounded-2xl rounded-tl-sm border border-indigo-200 bg-indigo-50/60 px-3.5 py-2.5 text-xs dark:border-indigo-900/60 dark:bg-indigo-950/30">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-800 dark:text-indigo-300">
                    <span>{run.agent_name || run.agent_id}</span>
                    <span className="text-[11px] font-normal opacity-80">
                      {isZh ? '正在处理中...' : 'working...'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {chunks.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedRunIds((prev) => ({ ...prev, [run.id]: !expanded }))
                        }
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-indigo-700 hover:bg-indigo-100 dark:text-indigo-300 dark:hover:bg-indigo-900/50"
                      >
                        {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                        {expanded ? (isZh ? '收起' : 'Hide') : `${chunks.length} ${isZh ? '行日志' : 'lines'}`}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleCancelRun(run.id)}
                      className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-0.5 text-[10px] font-medium text-white hover:bg-rose-700"
                    >
                      <Square className="h-2.5 w-2.5" />
                      {isZh ? '停止' : 'Stop'}
                    </button>
                  </div>
                </div>
                {expanded ? (
                  <div className="mt-2 max-h-48 overflow-y-auto rounded-lg bg-slate-950 p-2.5 font-mono text-[10px] text-slate-200">
                    {chunks.slice(-40).map((c, idx) => (
                      <div key={idx} className={c.stream === 'stderr' ? 'text-rose-400' : ''}>
                        {c.text}
                      </div>
                    ))}
                  </div>
                ) : (
                  latestChunk && (
                    <div className="mt-1 truncate font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {latestChunk.text}
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })}

        <div ref={bottomRef} />
      </div>

      {/* Error Toast */}
      {error && (
        <div className="flex items-center justify-between border-t border-rose-200 bg-rose-50 px-4 py-1.5 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300">
          <span>{error}</span>
          <button onClick={() => setError('')} className="ml-2 hover:opacity-70">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Sticky Bottom Chat Composer */}
      <div className="relative border-t border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        {/* @mention Autocomplete Popup */}
        {mentionQuery !== null && mentionCandidates.length > 0 && (
          <div className="absolute bottom-full left-4 z-20 mb-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg dark:border-slate-700 dark:bg-slate-900">
            {mentionCandidates.map((cand) => (
              <button
                key={cand.id}
                type="button"
                onClick={() => applyMention(cand)}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-indigo-50 dark:hover:bg-indigo-950/50"
              >
                <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {cand.label}
                </span>
                <span className="text-[10px] text-slate-400">{cand.sub}</span>
              </button>
            ))}
          </div>
        )}

        {/* Reply Banner */}
        {replyTo && (
          <div className="mb-2 flex items-center justify-between rounded-lg border-l-2 border-indigo-500 bg-indigo-50/60 px-3 py-1.5 text-[11px] text-slate-700 dark:bg-indigo-950/30 dark:text-slate-300">
            <div className="truncate">
              <span className="font-semibold text-indigo-700 dark:text-indigo-300">
                {isZh ? '回复' : 'Replying to'} {replyTo.sender_name}:
              </span>{' '}
              {replyTo.title || replyTo.body}
            </div>
            <button
              type="button"
              onClick={() => setReplyTo(null)}
              className="ml-2 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {/* Compact Target & Options Bar */}
        <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setTargetType('team');
                setSelectedAgents([]);
              }}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                targetType === 'team'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {isZh ? '全团队' : 'Everyone'}
            </button>
            <button
              type="button"
              onClick={() => setTargetType('agent')}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                targetType === 'agent'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {isZh ? '指定成员' : 'Members'}
            </button>
            <button
              type="button"
              onClick={() => setTargetType('role')}
              className={`rounded-md px-2 py-0.5 font-medium transition ${
                targetType === 'role'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
              }`}
            >
              {isZh ? '按角色' : 'Role'}
            </button>
          </div>

          {targetType === 'agent' && (
            <div className="flex flex-wrap items-center gap-1">
              {agents.map((a) => {
                const active = selectedAgents.includes(a.id);
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleAgentSelection(a.id)}
                    className={`rounded-md border px-2 py-0.5 font-medium transition ${
                      active
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-200 text-slate-500 hover:border-slate-300 dark:border-slate-700 dark:text-slate-400'
                    }`}
                  >
                    @{a.name}
                  </button>
                );
              })}
            </div>
          )}

          {targetType === 'role' && (
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              className="rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[11px] dark:border-slate-700 dark:bg-slate-800"
            >
              {availableRoles.map((r) => (
                <option key={r} value={r}>
                  {formatRoleLabel(r)}
                </option>
              ))}
            </select>
          )}

          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <input
              type="text"
              list="ateam-project-list"
              value={project}
              onChange={(e) => setProject(e.target.value)}
              placeholder={isZh ? '项目标识（可选）' : 'Project (optional)'}
              title={isZh ? '指定所属项目，防止跨项目误消费并按项目串行排队' : 'Tag message with a project for scoped FIFO delivery'}
              className="w-28 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            />
            {knownProjects.length > 0 && (
              <datalist id="ateam-project-list">
                {knownProjects.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
            )}

            <select
              value={kind}
              onChange={(e) => setKind(e.target.value)}
              className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              <option value="task">{t('kind_task')}</option>
              <option value="handoff">{t('kind_handoff')}</option>
              <option value="doc_sync">{t('kind_doc_sync')}</option>
              <option value="question">{t('kind_question')}</option>
              <option value="update">{t('kind_update')}</option>
            </select>

            <button
              type="button"
              onClick={() => setShowTitleInput((v) => !v)}
              className={`rounded-lg border px-2 py-0.5 transition ${
                showTitleInput || title
                  ? 'border-indigo-400 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              {isZh ? '标题' : 'Title'}
            </button>

            <button
              type="button"
              onClick={() => {
                setForceApproval((v) => {
                  if (v) setApproverScope('');
                  return !v;
                });
              }}
              title={isZh ? '发送前需要审批通过' : 'Require approval before delivery'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 transition ${
                forceApproval
                  ? 'border-amber-400 bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400'
              }`}
            >
              <ShieldAlert className="h-3 w-3" />
              {isZh ? '需审批' : 'Approve'}
            </button>

            {forceApproval && (
              <select
                value={approverScope}
                onChange={(e) => setApproverScope(e.target.value)}
                title={isZh ? '指定审批人范围' : 'Choose who can approve'}
                className="rounded-lg border border-amber-300 bg-amber-50/70 px-2 py-0.5 text-[11px] text-amber-800 outline-none dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
              >
                <option value="">{isZh ? '默认（自动避开接收方自审）' : 'Default (no self-approval)'}</option>
                <option value="human_only">{t('scope_human_only_label')}</option>
                <option value="human_or_agent">{t('scope_human_or_agent_label')}</option>
                <option value="any_member">{t('scope_any_member_label')}</option>
                <option value="target_self">{t('scope_target_self_label')}</option>
              </select>
            )}
          </div>
        </div>

        {/* Optional Title Input */}
        {showTitleInput && (
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={isZh ? '消息主题 / 任务标题（可选）' : 'Message subject / task title (optional)'}
            className="mb-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800"
          />
        )}

        {/* Attached Files Preview */}
        {attachedFileIds.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5">
            {attachedFileIds.map((fid) => {
              const f = files.find((x) => x.id === fid);
              return (
                <span
                  key={fid}
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                >
                  <Paperclip className="h-3 w-3" />
                  <span className="max-w-[140px] truncate font-mono">{f?.name || fid}</span>
                  <button
                    type="button"
                    onClick={() => setAttachedFileIds((prev) => prev.filter((x) => x !== fid))}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              );
            })}
          </div>
        )}

        {/* File Vault Quick Picker */}
        {showVaultPicker && files.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2 dark:border-slate-700 dark:bg-slate-800/70">
            {files.slice(0, 12).map((f) => {
              const picked = attachedFileIds.includes(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() =>
                    setAttachedFileIds((prev) =>
                      picked ? prev.filter((x) => x !== f.id) : [...prev, f.id],
                    )
                  }
                  className={`rounded-md border px-2 py-0.5 font-mono text-[10px] ${
                    picked
                      ? 'border-indigo-500 bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                      : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {picked ? '✓ ' : '+ '}
                  {f.name}
                </button>
              );
            })}
          </div>
        )}

        {/* Main Input Box (Enter to Send, Shift+Enter for newline) */}
        <div className="flex items-end gap-2">
          <input ref={fileInputRef} type="file" onChange={handleUploadFile} className="hidden" />
          <div className="flex items-center gap-1 pb-1">
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              title={isZh ? '上传本地文件附件' : 'Upload attachment'}
              className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            </button>
            {files.length > 0 && (
              <button
                type="button"
                onClick={() => setShowVaultPicker((v) => !v)}
                title={isZh ? '从文件库引用' : 'Attach from File Vault'}
                className={`rounded-xl border p-2 transition ${
                  showVaultPicker
                    ? 'border-indigo-400 bg-indigo-50 text-indigo-600 dark:bg-indigo-950/50 dark:text-indigo-300'
                    : 'border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800'
                }`}
              >
                <Paperclip className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                handleBodyChange(body + (body && !body.endsWith(' ') ? ' @' : '@'));
                textareaRef.current?.focus();
              }}
              title={isZh ? '提及 Agent (@)' : 'Mention Agent (@)'}
              className="rounded-xl border border-slate-200 p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-700 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
            >
              <AtSign className="h-4 w-4" />
            </button>
          </div>

          <textarea
            ref={textareaRef}
            rows={1}
            value={body}
            onChange={(e) => handleBodyChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              isZh
                ? sendShortcut === 'ctrl_enter'
                  ? '输入协作消息（支持 Markdown 与 @提及，Ctrl/Cmd+Enter 发送，Enter 换行）...'
                  : '输入协作消息（支持 Markdown 与 @提及，Enter 发送，Shift+Enter 换行）...'
                : sendShortcut === 'ctrl_enter'
                  ? 'Message your agents (Markdown & @mentions, Ctrl/Cmd+Enter to send)...'
                  : 'Message your agents (Markdown & @mentions, Enter to send, Shift+Enter for newline)...'
            }
            className="max-h-40 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-[13.5px] leading-relaxed text-slate-800 outline-none focus:border-indigo-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:bg-slate-800"
          />

          <button
            type="button"
            disabled={sending || !body.trim()}
            onClick={handleSend}
            className="inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
            {isZh ? '发送' : 'Send'}
          </button>
        </div>
      </div>

      {previewFile && (
        <FilePreviewModal
          teamId={team.id}
          file={previewFile}
          onClose={() => setPreviewFile(null)}
        />
      )}
    </div>
  );
}
