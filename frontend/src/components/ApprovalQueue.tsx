import { useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  MessageSquareWarning,
  Paperclip,
  ArrowRight,
  Clock,
  ShieldAlert,
} from 'lucide-react';
import { api } from '../api/client';
import { APPROVER_SCOPE_OPTIONS, type Approval, type Team } from '../types';

interface Props {
  team: Team;
  approvals: Approval[];
  onRefresh: () => void;
}

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  pending: { label: '待审批', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: '已批准并投递', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: '已拒绝', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  changes_requested: { label: '退回修改', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
};

export function ApprovalQueue({ team, approvals, onRefresh }: Props) {
  const [filter, setFilter] = useState<'pending' | 'all'>('pending');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const filtered =
    filter === 'pending'
      ? approvals.filter((a) => a.status === 'pending' || a.status === 'changes_requested')
      : approvals;

  const handleReview = async (
    ap: Approval,
    decision: 'approved' | 'rejected' | 'changes_requested',
  ) => {
    setBusyId(ap.id);
    setError('');
    try {
      await api.reviewApproval(team.id, ap.id, {
        decision,
        note: notes[ap.id] || '',
      });
      setNotes((prev) => ({ ...prev, [ap.id]: '' }));
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">审批队列与人工介入</h2>
          <p className="text-xs text-slate-500">
            当目标 Agent 开启「要求审批」时，协作消息与文件会暂存于此；批准后立即释放到其持久收件箱，退回或拒绝会自动向发送方回传建议
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-200 bg-white p-1 text-xs">
          <button
            onClick={() => setFilter('pending')}
            className={`rounded-lg px-3 py-1 font-medium transition ${
              filter === 'pending' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            待处理 ({approvals.filter((a) => a.status === 'pending').length})
          </button>
          <button
            onClick={() => setFilter('all')}
            className={`rounded-lg px-3 py-1 font-medium transition ${
              filter === 'all' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            全部记录 ({approvals.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {filtered.map((ap) => {
          const st = STATUS_STYLE[ap.status] || { label: ap.status, cls: 'bg-slate-100 text-slate-600' };
          const canReview = ap.status === 'pending' || ap.status === 'changes_requested';
          return (
            <div
              key={ap.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full border px-2.5 py-0.5 font-medium ${st.cls}`}>
                    {st.label}
                  </span>
                  <span className="font-mono font-semibold text-slate-800">{ap.sender_name}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-mono font-semibold text-indigo-700">
                    {ap.target_agent_name}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                    <ShieldAlert className="h-3 w-3" />
                    {APPROVER_SCOPE_OPTIONS.find((o) => o.value === ap.approver_scope)?.label || ap.approver_scope}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Clock className="h-3 w-3" />
                  {new Date(ap.created_at).toLocaleString()}
                </span>
              </div>

              {ap.message && (
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="text-sm font-semibold text-slate-900">
                      {ap.message.title || '(无标题消息)'}
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      #{ap.message.seq} · {ap.message.kind}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                    {ap.message.body}
                  </p>
                  {ap.message.files && ap.message.files.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      {ap.message.files.map((f) => (
                        <a
                          key={f.id}
                          href={api.getFileDownloadUrl(team.id, f.id)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                        >
                          <Paperclip className="h-3 w-3" />
                          {f.name}
                          <span className="text-[10px] text-slate-400">v{f.version}</span>
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {canReview ? (
                <div className="space-y-3 border-t border-slate-100 pt-3">
                  <input
                    value={notes[ap.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [ap.id]: e.target.value }))}
                    placeholder="填写审批意见、反馈或修改建议（将自动双向推送给发送方 Agent）..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-xs outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                  />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'rejected')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      拒绝
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'changes_requested')}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-1.5 text-xs font-medium text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <MessageSquareWarning className="h-3.5 w-3.5" />
                      退回并提建议
                    </button>
                    <button
                      disabled={busyId === ap.id}
                      onClick={() => handleReview(ap, 'approved')}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      批准并投递到收件箱
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
                  <div>
                    审批人：<span className="font-medium text-slate-700">{ap.reviewer_name}</span>
                    {ap.review_note && (
                      <span className="ml-2 text-slate-600">· 意见：{ap.review_note}</span>
                    )}
                  </div>
                  {ap.reviewed_at && (
                    <span className="text-[11px] text-slate-400">
                      {new Date(ap.reviewed_at).toLocaleString()}
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}

        {filtered.length === 0 && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center text-sm text-slate-500">
            {filter === 'pending'
              ? '当前没有待审批的协作请求。当 Agent 开启「要求审批」并收到消息时会出现在这里。'
              : '暂无审批历史记录。'}
          </div>
        )}
      </div>
    </div>
  );
}
