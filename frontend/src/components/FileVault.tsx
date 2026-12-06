import { useEffect, useRef, useState } from 'react';
import {
  FileText,
  Upload,
  Download,
  MessageSquarePlus,
  Plus,
  Check,
  Copy,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import type { ArtifactFile, Feedback, Team } from '../types';

interface Props {
  team: Team;
  files: ArtifactFile[];
  onRefresh: () => void;
}

export function FileVault({ team, files, onRefresh }: Props) {
  const [selected, setSelected] = useState<ArtifactFile | null>(null);
  const [previewText, setPreviewText] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [fbContent, setFbContent] = useState('');
  const [fbKind, setFbKind] = useState('suggestion');
  const [showNewDoc, setShowNewDoc] = useState(false);
  const [docName, setDocName] = useState('');
  const [docDesc, setDocDesc] = useState('');
  const [docBody, setDocBody] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchedFiles, setSearchedFiles] = useState<ArtifactFile[] | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchedFiles(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.listFiles(team.id, { q, limit: 100 });
        if (!cancelled) setSearchedFiles(res);
      } catch (err) {
        if (!cancelled) setError((err as Error).message);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [team.id, searchQuery, files]);

  const displayedFiles = searchQuery.trim() ? searchedFiles ?? [] : files;

  useEffect(() => {
    if (!selected && files.length > 0) {
      setSelected(files[0]);
    }
  }, [files, selected]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setPreviewLoading(true);
    Promise.all([
      api.getFileContentText(team.id, selected.id).catch(() => '(二进制或无法预览的文件)'),
      api.listFeedbacks(team.id, { file_id: selected.id }).catch(() => []),
    ]).then(([text, fbs]) => {
      if (cancelled) return;
      setPreviewText(text);
      setFeedbacks(fbs);
      setPreviewLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [team.id, selected]);

  const handleUploadLocal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError('');
    try {
      const uploaded = await api.uploadFile(team.id, f, '通过 Web 控制台上传');
      onRefresh();
      setSelected(uploaded);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const handleCreateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const uploaded = await api.uploadTextFile(team.id, {
        name: docName.trim() || 'spec.md',
        description: docDesc.trim(),
        content: docBody,
        content_type: 'text/markdown',
      });
      setDocName('');
      setDocDesc('');
      setDocBody('');
      setShowNewDoc(false);
      onRefresh();
      setSelected(uploaded);
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const handleAddFeedback = async () => {
    if (!selected || !fbContent.trim()) return;
    setError('');
    try {
      await api.createFeedback(team.id, {
        file_id: selected.id,
        kind: fbKind,
        content: fbContent.trim(),
      });
      setFbContent('');
      const fbs = await api.listFeedbacks(team.id, { file_id: selected.id });
      setFeedbacks(fbs);
      onRefresh();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">团队协作文件库</h2>
          <p className="text-xs text-slate-500">
            按团队严格隔离，支持版本递增、SHA-256 校验，Agent 可直接通过 MCP/CLI 上传、拉取并针对文档提出反馈
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={inputRef} type="file" onChange={handleUploadLocal} className="hidden" />
          <button
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Upload className="h-3.5 w-3.5" />
            上传本地文件
          </button>
          <button
            onClick={() => setShowNewDoc((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-3.5 w-3.5" />
            在线新建文档
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {showNewDoc && (
        <form
          onSubmit={handleCreateDoc}
          className="rounded-2xl border border-indigo-200 bg-white p-5 space-y-3 shadow-2xs"
        >
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <input
              required
              value={docName}
              onChange={(e) => setDocName(e.target.value)}
              placeholder="文件名，例如 requirements.md / openapi.yaml"
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
            <input
              value={docDesc}
              onChange={(e) => setDocDesc(e.target.value)}
              placeholder="文档说明（可选）"
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs outline-none focus:border-indigo-500"
            />
          </div>
          <textarea
            required
            rows={5}
            value={docBody}
            onChange={(e) => setDocBody(e.target.value)}
            placeholder="输入文档内容..."
            className="w-full rounded-xl border border-slate-200 p-3 font-mono text-xs outline-none focus:border-indigo-500"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewDoc(false)}
              className="rounded-lg px-3 py-1.5 text-xs text-slate-500 hover:bg-slate-100"
            >
              取消
            </button>
            <button
              type="submit"
              className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
            >
              保存到团队文件库
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* File List + Search */}
        <div className="space-y-2.5 lg:col-span-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="服务端检索文件名、描述或上传者..."
              className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-8 text-xs outline-none focus:border-indigo-500"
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
          {displayedFiles.map((f) => {
            const active = selected?.id === f.id;
            return (
              <div
                key={f.id}
                onClick={() => setSelected(f)}
                className={`cursor-pointer rounded-2xl border p-4 transition ${
                  active
                    ? 'border-indigo-300 bg-indigo-50/40 shadow-2xs'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileText className="h-4 w-4 shrink-0 text-indigo-600" />
                    <div className="min-w-0">
                      <div className="truncate font-mono text-xs font-semibold text-slate-900">
                        {f.name}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        v{f.version} · {(f.size_bytes / 1024).toFixed(1)} KB · 上传者 {f.uploader_name}
                      </div>
                    </div>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      navigator.clipboard.writeText(f.id);
                      setCopiedId(f.id);
                      setTimeout(() => setCopiedId(null), 1500);
                    }}
                    title="复制文件 ID 供 Agent 引用"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-500 hover:text-indigo-600"
                  >
                    {copiedId === f.id ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    {f.id}
                  </button>
                </div>
                {f.description && (
                  <p className="mt-1.5 text-[11px] text-slate-500 line-clamp-2">{f.description}</p>
                )}
              </div>
            );
          })}
          {displayedFiles.length === 0 && (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
              {searchQuery.trim() ? '未检索到匹配的协作文件。' : '当前团队还没有协作文件。'}
            </div>
          )}
        </div>

        {/* File Preview & Feedback */}
        <div className="lg:col-span-7">
          {selected ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-mono text-sm font-semibold text-slate-900">
                      {selected.name}
                    </h3>
                    <span className="rounded-md bg-indigo-50 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-700">
                      v{selected.version}
                    </span>
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                    SHA256: {selected.sha256.slice(0, 16)}… · {new Date(selected.created_at).toLocaleString()}
                  </div>
                </div>
                <a
                  href={api.getFileDownloadUrl(team.id, selected.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Download className="h-3.5 w-3.5" />
                  下载原文件
                </a>
              </div>

              <pre className="max-h-80 overflow-auto rounded-xl bg-slate-950 p-4 font-mono text-xs leading-relaxed text-slate-100">
                {previewLoading ? '加载中...' : previewText}
              </pre>

              {/* File-level Bidirectional Feedback */}
              <div className="border-t border-slate-100 pt-3 space-y-2.5">
                <div className="text-xs font-medium text-slate-700">
                  文档反馈与评审意见 ({feedbacks.length})
                </div>
                {feedbacks.map((fb) => (
                  <div key={fb.id} className="rounded-xl bg-slate-50 px-3 py-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-semibold text-slate-800">{fb.author_name}</span>
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] text-indigo-700">
                        {fb.kind}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(fb.created_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-slate-700">{fb.content}</p>
                  </div>
                ))}
                <div className="flex gap-2">
                  <select
                    value={fbKind}
                    onChange={(e) => setFbKind(e.target.value)}
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs outline-none"
                  >
                    <option value="suggestion">建议</option>
                    <option value="change_request">修改意见</option>
                    <option value="question">提问</option>
                  </select>
                  <input
                    value={fbContent}
                    onChange={(e) => setFbContent(e.target.value)}
                    placeholder="对该文档提出建议（将通知上传者 Agent）..."
                    className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-indigo-500"
                  />
                  <button
                    onClick={handleAddFeedback}
                    disabled={!fbContent.trim()}
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-40"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    提交
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-12 text-center text-xs text-slate-400">
              点击左侧文件即可预览内容与评审意见
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
