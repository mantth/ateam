import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, HelpCircle, ShieldAlert, X } from 'lucide-react';
import { usePreferences } from './AppPreferencesContext';

export type ConfirmTone = 'danger' | 'warning' | 'default';

export interface ConfirmOptions {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: ConfirmTone;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

interface PendingConfirm extends ConfirmOptions {
  resolve: (value: boolean) => void;
}

const ConfirmContext = createContext<ConfirmFn | null>(null);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const { t } = usePreferences();
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    return new Promise<boolean>((resolve) => {
      const previous = pendingRef.current;
      if (previous) previous.resolve(false);
      const next = { ...options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const close = useCallback((value: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    setPending(null);
    current?.resolve(value);
  }, []);

  const tone = pending?.tone ?? 'danger';
  const confirmLabel =
    pending?.confirmLabel ?? (tone === 'danger' ? t('dialogDelete') : t('dialogConfirm'));
  const cancelLabel = pending?.cancelLabel ?? t('cancel');

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending &&
        createPortal(
          <ConfirmDialog
            title={pending.title}
            description={pending.description}
            confirmLabel={confirmLabel}
            cancelLabel={cancelLabel}
            tone={tone}
            onConfirm={() => close(true)}
            onCancel={() => close(false)}
          />,
          document.body,
        )}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): ConfirmFn {
  const context = useContext(ConfirmContext);
  if (!context) {
    throw new Error('useConfirm must be used within ConfirmProvider');
  }
  return context;
}

interface ConfirmDialogProps {
  title: string;
  description?: string;
  confirmLabel: string;
  cancelLabel: string;
  tone: ConfirmTone;
  onConfirm: () => void;
  onCancel: () => void;
}

const TONE_STYLE: Record<
  ConfirmTone,
  { iconBox: string; icon: string; confirmButton: string; accent: string }
> = {
  danger: {
    iconBox: 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300',
    icon: 'text-rose-600 dark:text-rose-300',
    confirmButton: 'bg-rose-600 text-white hover:bg-rose-700',
    accent: 'from-rose-500/10',
  },
  warning: {
    iconBox: 'bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-300',
    icon: 'text-amber-600 dark:text-amber-300',
    confirmButton: 'bg-amber-500 text-white hover:bg-amber-600',
    accent: 'from-amber-500/10',
  },
  default: {
    iconBox: 'bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-300',
    icon: 'text-indigo-600 dark:text-indigo-300',
    confirmButton: 'bg-indigo-600 text-white hover:bg-indigo-700',
    accent: 'from-indigo-500/10',
  },
};

function ConfirmDialog({
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<Element | null>(null);
  const style = TONE_STYLE[tone];

  useEffect(() => {
    previousFocusRef.current = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => cancelRef.current?.focus(), 0);

    return () => {
      window.clearTimeout(timer);
      document.body.style.overflow = previousOverflow;
      if (previousFocusRef.current instanceof HTMLElement) {
        previousFocusRef.current.focus();
      }
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCancel();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = panelRef.current?.querySelectorAll<HTMLElement>('button:not([disabled])');
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  const Icon = tone === 'danger' ? AlertTriangle : tone === 'warning' ? ShieldAlert : HelpCircle;

  return (
    <div
      className="confirm-backdrop mobile-sheet-overlay fixed inset-0 z-[100] m-0 flex items-end justify-center bg-slate-950/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        className="confirm-panel w-full max-w-md overflow-hidden rounded-t-2xl bg-white shadow-[0_24px_80px_-24px_rgba(15,23,42,0.55)] sm:rounded-2xl dark:bg-slate-900"
      >
        <div className={`bg-gradient-to-br ${style.accent} to-transparent`}>
          <div className="flex items-start gap-3.5 px-5 py-5">
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${style.iconBox}`}
            >
              <Icon className={`h-5 w-5 ${style.icon}`} strokeWidth={2} />
            </span>
            <div className="min-w-0 flex-1 pt-0.5">
              <h3
                id={titleId}
                className="text-sm font-semibold leading-5 text-slate-900 dark:text-slate-50"
              >
                {title}
              </h3>
              {description && (
                <p
                  id={descriptionId}
                  className="mt-2 whitespace-pre-line text-xs leading-relaxed text-slate-500 dark:text-slate-400"
                >
                  {description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label={cancelLabel}
              title={cancelLabel}
              className="shrink-0 rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-transparent bg-slate-50/80 px-5 py-3.5 dark:bg-slate-950/40">
          <button
            ref={cancelRef}
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-transparent bg-white px-3.5 py-1.5 text-xs font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-800 dark:border-transparent dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-slate-100"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-1.5 text-xs font-semibold transition ${style.confirmButton}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
