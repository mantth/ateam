import { useMemo, useState, type ReactNode } from 'react';
import {
  Brain,
  CheckCircle2,
  ChevronDown,
  Circle,
  CircleSlash,
  Clock,
  FileText,
  FolderInput,
  Globe,
  ListTodo,
  Loader2,
  MessageSquare,
  Pencil,
  Search,
  Terminal,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { RunLogChunk } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';
import { MarkdownBody } from './CodeDocRenderer';

type TimelineKind = 'message' | 'thought' | 'tool' | 'plan' | 'system' | 'stderr';

interface PlanEntry {
  content: string;
  status: string;
  priority: string;
}

interface TimelineItem {
  key: string;
  type: TimelineKind;
  timestamp: string;
  text: string;
  delta?: boolean;
  title?: string;
  toolKind?: string;
  status?: string;
  rawInput?: unknown;
  rawOutput?: unknown;
  entries?: PlanEntry[];
}

function resolveKind(entry: RunLogChunk): TimelineKind {
  const kind = (entry.kind || '').toLowerCase();
  if (
    kind === 'message' ||
    kind === 'thought' ||
    kind === 'tool' ||
    kind === 'plan' ||
    kind === 'system' ||
    kind === 'stderr'
  ) {
    return kind;
  }
  const text = entry.text || '';
  if (text.startsWith('[thought]')) return 'thought';
  if (text.startsWith('[tool]')) return 'tool';
  if (text.startsWith('[plan]')) return 'plan';
  if (entry.stream === 'stderr') return 'stderr';
  if (entry.stream === 'system') return 'system';
  return 'message';
}

function cleanText(entry: RunLogChunk): string {
  let text = entry.text || '';
  for (const prefix of ['[thought] ', '[tool] ', '[plan] ', '[assistant] ', '[result] ', '[codex] ']) {
    if (text.startsWith(prefix)) {
      text = text.slice(prefix.length);
      break;
    }
  }
  return text;
}

function metaString(meta: Record<string, unknown> | undefined, ...keys: string[]): string {
  if (!meta) return '';
  for (const key of keys) {
    const value = meta[key];
    if (typeof value === 'string' && value) return value;
  }
  return '';
}

function metaValue(meta: Record<string, unknown> | undefined, ...keys: string[]): unknown {
  if (!meta) return undefined;
  for (const key of keys) {
    if (meta[key] !== undefined && meta[key] !== null) return meta[key];
  }
  return undefined;
}

function parsePlanEntries(value: unknown): PlanEntry[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const record = raw as Record<string, unknown>;
    if (typeof record.content !== 'string' || !record.content.trim()) return [];
    return [
      {
        content: record.content,
        status: typeof record.status === 'string' ? record.status : '',
        priority: typeof record.priority === 'string' ? record.priority : '',
      },
    ];
  });
}

function buildTimeline(entries: RunLogChunk[]): TimelineItem[] {
  const items: TimelineItem[] = [];
  const toolIndex = new Map<string, number>();
  const legacyToolIndex = new Map<string, number>();
  let planIndex = -1;

  entries.forEach((entry, index) => {
    const kind = resolveKind(entry);
    const text = cleanText(entry);

    if (kind === 'message' || kind === 'thought') {
      if (!text) return;
      const delta = entry.meta?.delta === true;
      const last = items[items.length - 1];
      if (last && last.type === kind) {
        if (kind === 'thought' || (last.delta && delta)) {
          last.text += text;
        } else {
          last.text += (last.text ? '\n' : '') + text;
        }
        last.delta = delta;
        last.timestamp = entry.timestamp;
        return;
      }
      items.push({
        key: `${kind}-${index}`,
        type: kind,
        text,
        delta,
        timestamp: entry.timestamp,
      });
      return;
    }

    if (kind === 'tool') {
      const meta = entry.meta;
      const metaTitle = metaString(meta, 'title');
      let title = metaTitle || (meta ? '' : text);
      let status = metaString(meta, 'status');
      let toolKind = metaString(meta, 'tool_kind', 'toolKind');
      const rawInput = metaValue(meta, 'raw_input', 'rawInput');
      const rawOutput = metaValue(meta, 'raw_output', 'rawOutput');
      const explicitID = metaString(meta, 'tool_call_id', 'toolCallId');

      if (!meta && title) {
        const match = title.match(/^(.*) \((pending|in_progress|completed|failed|canceled|cancelled)\)$/);
        if (match) {
          title = match[1];
          status = match[2];
        }
      }

      const titleKey = title || text;
      let existing: number | undefined;
      if (explicitID) {
        existing = toolIndex.get(explicitID);
      } else if (titleKey && status !== 'pending') {
        // Legacy logs have no tool call id; merge consecutive updates until a
        // new pending call with the same title starts.
        existing = legacyToolIndex.get(titleKey);
      }

      if (existing !== undefined) {
        const item = items[existing];
        if (title) item.title = title;
        if (status) item.status = status;
        if (toolKind) item.toolKind = toolKind;
        if (rawInput !== undefined) item.rawInput = rawInput;
        if (rawOutput !== undefined) item.rawOutput = rawOutput;
        item.timestamp = entry.timestamp;
        if (!item.text && title) item.text = title;
        if (!explicitID && titleKey) legacyToolIndex.set(titleKey, existing);
        return;
      }

      const itemIndex = items.length;
      if (explicitID) {
        toolIndex.set(explicitID, itemIndex);
      } else if (titleKey) {
        legacyToolIndex.set(titleKey, itemIndex);
      }
      items.push({
        key: explicitID ? `tool-${explicitID}` : `tool-${index}`,
        type: 'tool',
        title: title || toolKind,
        toolKind,
        status,
        rawInput,
        rawOutput,
        text,
        timestamp: entry.timestamp,
      });
      return;
    }

    if (kind === 'plan') {
      const planEntries = parsePlanEntries(entry.meta?.entries);
      if (planIndex >= 0) {
        const item = items[planIndex];
        if (text) item.text = text;
        if (planEntries.length > 0) item.entries = planEntries;
        item.timestamp = entry.timestamp;
        return;
      }
      planIndex = items.length;
      items.push({
        key: `plan-${index}`,
        type: 'plan',
        text,
        entries: planEntries,
        timestamp: entry.timestamp,
      });
      return;
    }

    if (!text) return;
    items.push({
      key: `${kind}-${index}`,
      type: kind === 'stderr' ? 'stderr' : 'system',
      text,
      timestamp: entry.timestamp,
    });
  });

  return items;
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour12: false });
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function toolInputDetail(rawInput: unknown): string {
  if (!rawInput || typeof rawInput !== 'object' || Array.isArray(rawInput)) return '';
  const record = rawInput as Record<string, unknown>;
  const keys = [
    'command',
    'cmd',
    'commandLine',
    'command_line',
    'path',
    'file_path',
    'filePath',
    'file',
    'target_file',
    'query',
    'pattern',
    'url',
    'uri',
  ];
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function Collapsible({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div
      className={`grid transition-all duration-200 ease-out ${
        open ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
      }`}
      aria-hidden={!open}
      inert={!open}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

function ToolKindGlyph({ kind, className }: { kind?: string; className?: string }) {
  switch (kind) {
    case 'read':
      return <FileText className={className} />;
    case 'edit':
      return <Pencil className={className} />;
    case 'delete':
      return <Trash2 className={className} />;
    case 'move':
      return <FolderInput className={className} />;
    case 'search':
      return <Search className={className} />;
    case 'execute':
      return <Terminal className={className} />;
    case 'think':
      return <Brain className={className} />;
    case 'fetch':
      return <Globe className={className} />;
    default:
      return <Wrench className={className} />;
  }
}

function toolKindLabel(
  t: ReturnType<typeof usePreferences>['t'],
  kind: string,
): string {
  switch (kind) {
    case 'read':
      return t('runLogToolKindRead');
    case 'edit':
      return t('runLogToolKindEdit');
    case 'delete':
      return t('runLogToolKindDelete');
    case 'move':
      return t('runLogToolKindMove');
    case 'search':
      return t('runLogToolKindSearch');
    case 'execute':
      return t('runLogToolKindExecute');
    case 'think':
      return t('runLogToolKindThink');
    case 'fetch':
      return t('runLogToolKindFetch');
    case 'other':
      return t('runLogToolKindOther');
    default:
      return '';
  }
}

function ToolStatusBadge({
  t,
  status,
  active,
}: {
  t: ReturnType<typeof usePreferences>['t'];
  status?: string;
  active: boolean;
}) {
  if (!status) return null;
  const normalized = status.toLowerCase().replace(/[-\s]+/g, '_');
  if (normalized === 'in_progress' || normalized === 'running') {
    if (!active) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
          <CircleSlash className="h-2.5 w-2.5" />
          {t('runLogStatusEnded')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-1.5 py-0.5 text-[10px] font-medium text-indigo-300">
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        {t('runLogStatusInProgress')}
      </span>
    );
  }
  if (normalized === 'completed' || normalized === 'complete' || normalized === 'success') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
        <CheckCircle2 className="h-2.5 w-2.5" />
        {t('runLogStatusCompleted')}
      </span>
    );
  }
  if (normalized === 'failed' || normalized === 'error') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-medium text-rose-300">
        <XCircle className="h-2.5 w-2.5" />
        {t('runLogStatusFailed')}
      </span>
    );
  }
  if (normalized === 'canceled' || normalized === 'cancelled') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
        <XCircle className="h-2.5 w-2.5" />
        {t('runLogStatusCanceled')}
      </span>
    );
  }
  if (normalized === 'pending') {
    if (!active) {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
          <CircleSlash className="h-2.5 w-2.5" />
          {t('runLogStatusEnded')}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-500/15 px-1.5 py-0.5 text-[10px] font-medium text-slate-400">
        <Clock className="h-2.5 w-2.5" />
        {t('runLogStatusPending')}
      </span>
    );
  }
  return null;
}

function MessageBlock({ item, markdown }: { item: TimelineItem; markdown: boolean }) {
  const { t } = usePreferences();
  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/60">
      <div className="flex items-center gap-2 border-b border-slate-800/60 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
        <MessageSquare className="h-3 w-3" />
        <span>{t('runLogMessage')}</span>
        {formatTime(item.timestamp) && (
          <time className="ml-auto font-mono text-[10px] font-normal normal-case tracking-normal opacity-70">
            {formatTime(item.timestamp)}
          </time>
        )}
      </div>
      {markdown ? (
        <div className="overflow-x-auto px-3.5 py-2.5">
          <MarkdownBody content={item.text} className="run-log-md" />
        </div>
      ) : (
        <pre className="whitespace-pre-wrap break-words px-3.5 py-2.5 font-mono text-[11px] leading-relaxed text-slate-200">
          {item.text}
        </pre>
      )}
    </div>
  );
}

function ThoughtBlock({ item }: { item: TimelineItem }) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(true);
  return (
    <div className="rounded-xl border border-indigo-900/50 bg-indigo-950/25">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        title={open ? t('runLogCollapse') : t('runLogExpand')}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-3 py-2 text-left"
      >
        <Brain className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-indigo-300">
          {t('runLogThought')}
        </span>
        <span className="ml-auto flex shrink-0 items-center gap-2">
          {formatTime(item.timestamp) && (
            <time className="font-mono text-[10px] text-indigo-300/50">
              {formatTime(item.timestamp)}
            </time>
          )}
          <ChevronDown
            className={`h-3 w-3 text-indigo-400/70 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </span>
      </button>
      <Collapsible open={open}>
        <div className="max-h-64 overflow-y-auto border-t border-indigo-900/40 px-3.5 py-2.5 text-[12px] leading-relaxed whitespace-pre-wrap break-words text-indigo-100/80">
          {item.text}
        </div>
      </Collapsible>
    </div>
  );
}

function ToolBlock({ item, active }: { item: TimelineItem; active: boolean }) {
  const { t } = usePreferences();
  const [open, setOpen] = useState(false);
  const hasDetails = item.rawInput !== undefined || item.rawOutput !== undefined;
  const label = toolKindLabel(t, item.toolKind || '');
  const title = item.title || item.text || t('runLogTool');
  const detail = toolInputDetail(item.rawInput);
  const displayTitle = detail && !title.includes(detail) ? `${title} · ${detail}` : title;

  return (
    <div className="rounded-xl border border-slate-800/80 bg-slate-900/40">
      <button
        type="button"
        onClick={() => hasDetails && setOpen((value) => !value)}
        title={hasDetails ? (open ? t('runLogCollapse') : t('runLogExpand')) : displayTitle}
        aria-expanded={hasDetails ? open : undefined}
        className={`flex w-full items-center gap-2.5 px-3 py-2 text-left ${
          hasDetails ? 'cursor-pointer' : 'cursor-default'
        }`}
      >
        <ToolKindGlyph kind={item.toolKind} className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-slate-200">
          {displayTitle}
        </span>
        {label && (
          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-400">
            {label}
          </span>
        )}
        <ToolStatusBadge t={t} status={item.status} active={active} />
        {formatTime(item.timestamp) && (
          <time className="shrink-0 font-mono text-[10px] text-slate-500">
            {formatTime(item.timestamp)}
          </time>
        )}
        {hasDetails && (
          <ChevronDown
            className={`h-3 w-3 shrink-0 text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        )}
      </button>
      {hasDetails && (
        <Collapsible open={open}>
          <div className="space-y-3 border-t border-slate-800/70 px-3.5 py-2.5">
            {item.rawInput !== undefined && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {t('runLogToolInput')}
                </div>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-300">
                  {formatValue(item.rawInput)}
                </pre>
              </div>
            )}
            {item.rawOutput !== undefined && (
              <div>
                <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                  {t('runLogToolOutput')}
                </div>
                <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/70 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-300">
                  {formatValue(item.rawOutput)}
                </pre>
              </div>
            )}
          </div>
        </Collapsible>
      )}
    </div>
  );
}

function PlanBlock({ item, active }: { item: TimelineItem; active: boolean }) {
  const { t } = usePreferences();
  const entries = item.entries || [];
  return (
    <div className="rounded-xl border border-emerald-900/40 bg-emerald-950/15">
      <div className="flex items-center gap-2 border-b border-emerald-900/30 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300/80">
        <ListTodo className="h-3 w-3" />
        <span>{t('runLogPlan')}</span>
        {formatTime(item.timestamp) && (
          <time className="ml-auto font-mono text-[10px] font-normal normal-case tracking-normal opacity-70">
            {formatTime(item.timestamp)}
          </time>
        )}
      </div>
      {entries.length > 0 ? (
        <ul className="space-y-1.5 px-3.5 py-2.5">
          {entries.map((entry, index) => {
            const status = entry.status.toLowerCase().replace(/[-\s]+/g, '_');
            const done = status === 'completed' || status === 'complete' || status === 'success';
            const active = status === 'in_progress' || status === 'running';
            return (
              <li key={index} className="flex items-start gap-2 text-[12px] leading-relaxed">
                {done ? (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                ) : active && status === 'in_progress' ? (
                  <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-indigo-400" />
                ) : status === 'in_progress' ? (
                  <CircleSlash className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />
                ) : (
                  <Circle className="mt-0.5 h-3 w-3 shrink-0 text-slate-600" />
                )}
                <span
                  className={
                    done
                      ? 'text-slate-500 line-through'
                      : active
                        ? 'text-slate-100'
                        : 'text-slate-300'
                  }
                >
                  {entry.content}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="px-3.5 py-2.5 text-[12px] text-slate-300">{item.text}</div>
      )}
    </div>
  );
}

function SystemRow({ item }: { item: TimelineItem }) {
  const isError = item.type === 'stderr';
  if (isError) {
    return (
      <div className="rounded-lg border border-rose-950/70 bg-rose-950/30 px-3 py-2 text-[11px] leading-relaxed">
        <div className="mb-1 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-rose-400/80">
          <XCircle className="h-3 w-3" />
          <span>stderr</span>
          {formatTime(item.timestamp) && (
            <time className="ml-auto font-mono text-[10px] font-normal normal-case tracking-normal opacity-70">
              {formatTime(item.timestamp)}
            </time>
          )}
        </div>
        <div className="whitespace-pre-wrap break-words text-rose-200/90">{item.text}</div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-2 px-1 py-0.5 text-[11px] leading-relaxed text-slate-500">
      <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-600" />
      <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{item.text}</span>
      {formatTime(item.timestamp) && (
        <time className="shrink-0 font-mono text-[10px] opacity-60">{formatTime(item.timestamp)}</time>
      )}
    </div>
  );
}

export function RunLogTimeline({
  entries,
  markdown = false,
  active = false,
}: {
  entries: RunLogChunk[];
  markdown?: boolean;
  active?: boolean;
}) {
  const { t } = usePreferences();
  const items = useMemo(() => buildTimeline(entries), [entries]);

  if (items.length === 0) {
    return <div className="text-[11px] text-slate-500">{t('runLogNoOutput')}</div>;
  }

  return (
    <div className="space-y-1.5">
      {items.map((item) => {
        if (item.type === 'message') {
          return <MessageBlock key={item.key} item={item} markdown={markdown} />;
        }
        if (item.type === 'thought') return <ThoughtBlock key={item.key} item={item} />;
        if (item.type === 'tool') return <ToolBlock key={item.key} item={item} active={active} />;
        if (item.type === 'plan') return <PlanBlock key={item.key} item={item} active={active} />;
        return <SystemRow key={item.key} item={item} />;
      })}
    </div>
  );
}
