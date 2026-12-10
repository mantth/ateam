import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import hljs from 'highlight.js/lib/common';
import dockerfile from 'highlight.js/lib/languages/dockerfile';
import nginx from 'highlight.js/lib/languages/nginx';
import protobuf from 'highlight.js/lib/languages/protobuf';
import powershell from 'highlight.js/lib/languages/powershell';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Check, Code2, Copy, Eye, FileWarning, Download } from 'lucide-react';
import type { ArtifactFile } from '../types';
import { usePreferences } from '../contexts/AppPreferencesContext';

hljs.registerLanguage('dockerfile', dockerfile);
hljs.registerLanguage('nginx', nginx);
hljs.registerLanguage('protobuf', protobuf);
hljs.registerLanguage('powershell', powershell);

const EXT_LANG_MAP: Record<string, string> = {
  go: 'go',
  ts: 'typescript',
  tsx: 'typescript',
  js: 'javascript',
  jsx: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  py: 'python',
  rs: 'rust',
  java: 'java',
  kt: 'kotlin',
  swift: 'swift',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  rb: 'ruby',
  php: 'php',
  sql: 'sql',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'ini',
  ini: 'ini',
  xml: 'xml',
  svg: 'xml',
  html: 'xml',
  htm: 'xml',
  css: 'css',
  scss: 'scss',
  less: 'less',
  sh: 'bash',
  bash: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  diff: 'diff',
  patch: 'diff',
  dockerfile: 'dockerfile',
  makefile: 'makefile',
  proto: 'protobuf',
  graphql: 'graphql',
  gql: 'graphql',
  conf: 'nginx',
  nginx: 'nginx',
  env: 'bash',
  txt: 'plaintext',
  log: 'plaintext',
  csv: 'plaintext',
};

const BINARY_EXTS = new Set([
  'png', 'jpg', 'jpeg', 'gif', 'webp', 'ico', 'bmp', 'pdf',
  'zip', 'tar', 'gz', 'tgz', '7z', 'rar', 'wasm', 'exe', 'bin', 'mp4', 'mp3', 'wav',
]);

export function detectFileKind(filename: string, contentType?: string): {
  isMarkdown: boolean;
  isText: boolean;
  language: string;
} {
  const lower = filename.toLowerCase();
  const base = lower.split('/').pop() || lower;
  if (base === 'dockerfile') {
    return { isMarkdown: false, isText: true, language: 'dockerfile' };
  }
  if (base === 'makefile') {
    return { isMarkdown: false, isText: true, language: 'makefile' };
  }

  const ext = base.includes('.') ? base.split('.').pop() || '' : '';
  if (BINARY_EXTS.has(ext)) {
    return { isMarkdown: false, isText: false, language: 'binary' };
  }
  if (ext === 'md' || ext === 'markdown' || ext === 'mdx' || contentType?.includes('markdown')) {
    return { isMarkdown: true, isText: true, language: 'markdown' };
  }
  if (EXT_LANG_MAP[ext]) {
    return { isMarkdown: false, isText: true, language: EXT_LANG_MAP[ext] };
  }
  if (
    contentType &&
    (contentType.startsWith('text/') ||
      contentType.includes('json') ||
      contentType.includes('yaml') ||
      contentType.includes('xml') ||
      contentType.includes('javascript') ||
      contentType.includes('typescript'))
  ) {
    return { isMarkdown: false, isText: true, language: 'plaintext' };
  }
  return { isMarkdown: false, isText: true, language: 'plaintext' };
}

function MarkdownTable({ children }: { children?: ReactNode }) {
  const [scrollbarVisible, setScrollbarVisible] = useState(true);
  const hideTimerRef = useRef<number | null>(null);

  const scheduleHide = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
    }
    hideTimerRef.current = window.setTimeout(() => {
      setScrollbarVisible(false);
      hideTimerRef.current = null;
    }, 5000);
  };

  useEffect(() => {
    scheduleHide();
    return () => {
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
      }
    };
  }, []);

  return (
    <div
      className={`md-table-wrap${scrollbarVisible ? ' md-table-scrollbar-visible' : ''}`}
      onScroll={() => {
        setScrollbarVisible(true);
        scheduleHide();
      }}
    >
      <table>{children}</table>
    </div>
  );
}

export function MarkdownBody({ content, className = '' }: { content: string; className?: string }) {
  return (
    <div className={`md-prose ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeHighlight]}
        components={{
          table: ({ children }) => <MarkdownTable>{children}</MarkdownTable>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}

interface CodeDocRendererProps {
  file: ArtifactFile;
  content: string;
  loading?: boolean;
  downloadUrl: string;
  maxHeightClass?: string;
}

export function CodeDocRenderer({
  file,
  content,
  loading = false,
  downloadUrl,
  maxHeightClass = 'max-h-[60vh]',
}: CodeDocRendererProps) {
  const { t } = usePreferences();
  const { isMarkdown, isText, language } = useMemo(
    () => detectFileKind(file.name, file.content_type),
    [file.name, file.content_type],
  );
  const [viewMode, setViewMode] = useState<'rendered' | 'source'>(isMarkdown ? 'rendered' : 'source');
  const [copied, setCopied] = useState(false);

  const effectiveMode = isMarkdown ? viewMode : 'source';

  const highlightedLines = useMemo(() => {
    if (!isText || loading) return [];
    let html = '';
    try {
      if (language && language !== 'plaintext' && hljs.getLanguage(language)) {
        html = hljs.highlight(content, { language, ignoreIllegals: true }).value;
      } else if (content.length <= 200_000) {
        html = hljs.highlightAuto(content).value;
      } else {
        html = escapeHtml(content);
      }
    } catch {
      html = escapeHtml(content);
    }
    return html.split('\n');
  }, [content, isText, language, loading]);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  if (loading) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-transparent bg-slate-50 text-xs text-slate-400 dark:border-transparent dark:bg-slate-900">
        {t('loadingFile')}
      </div>
    );
  }

  if (!isText) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-transparent bg-slate-50 p-10 text-center dark:border-transparent dark:bg-slate-900">
        <FileWarning className="h-8 w-8 text-slate-400" />
        <div className="text-xs text-slate-600 dark:text-slate-400">
          {t('binaryNotSupported', { mime: file.content_type })}
        </div>
        <a
          href={downloadUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"
        >
          <Download className="h-3.5 w-3.5" />
          {t('downloadOriginal')}
        </a>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-transparent bg-white dark:border-transparent dark:bg-slate-900">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-transparent bg-slate-50 px-3.5 py-2 dark:border-transparent dark:bg-slate-800/70">
        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="rounded bg-slate-200/80 px-1.5 py-0.5 font-mono font-medium uppercase text-slate-700 dark:bg-slate-700 dark:text-slate-200">
            {language}
          </span>
          <span className="font-mono">
            {content.split('\n').length} {t('linesUnit')}
          </span>
          <span>·</span>
          <span className="font-mono">{(file.size_bytes / 1024).toFixed(1)} KB</span>
        </div>

        <div className="flex items-center gap-1.5">
          {isMarkdown && (
            <div className="flex rounded-lg border border-transparent bg-white p-0.5 text-[11px] dark:border-transparent dark:bg-slate-900">
              <button
                type="button"
                onClick={() => setViewMode('rendered')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  effectiveMode === 'rendered'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Eye className="h-3 w-3" />
                {t('renderedView')}
              </button>
              <button
                type="button"
                onClick={() => setViewMode('source')}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition ${
                  effectiveMode === 'source'
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Code2 className="h-3 w-3" />
                {t('sourceView')}
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 rounded-lg border border-transparent bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-transparent dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            {copied ? t('copied') : t('copyAll')}
          </button>
        </div>
      </div>

      {/* Body */}
      {effectiveMode === 'rendered' ? (
        <div className={`${maxHeightClass} overflow-y-auto bg-white p-5 dark:bg-slate-900`}>
          <MarkdownBody content={content} />
        </div>
      ) : (
        <div className={`${maxHeightClass} overflow-auto bg-[#0d1117] py-3 font-mono text-xs leading-relaxed text-[#e6edf3]`}>
          <table className="w-full border-collapse">
            <tbody>
              {highlightedLines.map((lineHtml, idx) => (
                <tr key={idx} className="hover:bg-white/[0.04]">
                  <td className="w-11 select-none pr-3 pl-3 text-right align-top text-[11px] text-slate-500">
                    {idx + 1}
                  </td>
                  <td
                    className="pr-4 whitespace-pre hljs"
                    style={{ background: 'transparent', padding: '0 1rem 0 0' }}
                    dangerouslySetInnerHTML={{ __html: lineHtml || ' ' }}
                  />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
