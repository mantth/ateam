import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';

interface Props {
  open: boolean;
  onClose: () => void;
  title: string;
  ariaLabel?: string;
  children: ReactNode;
  footer?: ReactNode;
  heightClassName?: string;
  bodyClassName?: string;
}

export function MobileSheet({
  open,
  onClose,
  title,
  ariaLabel,
  children,
  footer,
  heightClassName = 'h-[85dvh]',
  bodyClassName = '',
}: Props) {
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const startYRef = useRef<number | null>(null);
  const dragYRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (open) return;
    setDragY(0);
    setDragging(false);
    startYRef.current = null;
    dragYRef.current = 0;
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="mobile-sheet-overlay fixed inset-0 z-[60] flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-xs md:hidden"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={ariaLabel || title}
        onClick={(event) => event.stopPropagation()}
        className={`mobile-sheet-panel flex w-full max-w-3xl flex-col overflow-hidden rounded-t-2xl bg-white shadow-2xl dark:bg-slate-900 ${heightClassName}`}
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: dragging ? 'none' : 'transform 200ms ease-out',
        }}
      >
        <div
          className="flex shrink-0 flex-col px-4 pt-2"
          style={{ touchAction: 'none' }}
          onTouchStart={(event) => {
            startYRef.current = event.touches[0]?.clientY ?? null;
            dragYRef.current = 0;
            setDragging(true);
          }}
          onTouchMove={(event) => {
            if (startYRef.current === null) return;
            const delta = Math.max(0, (event.touches[0]?.clientY ?? 0) - startYRef.current);
            dragYRef.current = delta;
            setDragY(delta);
          }}
          onTouchEnd={() => {
            startYRef.current = null;
            setDragging(false);
            if (dragYRef.current > 100) {
              onClose();
            } else {
              setDragY(0);
            }
            dragYRef.current = 0;
          }}
          onTouchCancel={() => {
            startYRef.current = null;
            setDragging(false);
            setDragY(0);
            dragYRef.current = 0;
          }}
        >
          <span className="mx-auto h-1.5 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
          <div className="flex items-center justify-between gap-3 py-2.5">
            <h2 className="min-w-0 truncate text-sm font-semibold text-slate-900 dark:text-slate-50">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>

        {footer && (
          <div
            className="shrink-0 border-t border-slate-100 px-4 pt-3 dark:border-slate-800"
            style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
