import { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { SheetGrabber, useExpandableSheet } from './ExpandableSheet';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Remove',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const drag = useExpandableSheet({ open, onClose: onCancel });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 animate-ft-backdrop"
      onClick={onCancel}
    >
      <div
        ref={drag.sheetRef}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        aria-describedby="confirm-dialog-desc"
        onClick={(e) => e.stopPropagation()}
        style={{
          ...drag.panelStyle,
          backgroundColor: 'var(--ft-sheet-bg)',
          color: 'var(--ft-fg)',
          borderColor: 'var(--ft-line)',
        }}
        className="liquid-sheet relative w-full sm:max-w-xs rounded-t-3xl sm:rounded-3xl border shadow-2xl px-5 pb-5 pt-6 space-y-4 animate-ft-sheet-up"
      >
        <SheetGrabber drag={drag} />
        <div
          {...drag.grabberProps}
          className="flex items-start justify-between gap-2 touch-none select-none"
        >
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-2xl bg-[#E14B32]/15 text-[#E14B32] flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4.5 h-4.5" />
            </span>
            <h2 id="confirm-dialog-title" className="font-display text-2xl leading-tight">
              {title}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close confirmation"
            className="p-1 rounded-full hover:bg-black/10 transition shrink-0"
          >
            <X className="w-4 h-4 opacity-70" />
          </button>
        </div>

        <p
          id="confirm-dialog-desc"
          style={{ color: 'var(--ft-fg-muted)' }}
          className="text-sm leading-relaxed"
        >
          {message}
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            style={{
              backgroundColor: 'var(--ft-surface-raised)',
              borderColor: 'var(--ft-line)',
              color: 'var(--ft-fg)',
            }}
            className="h-10 rounded-xl border text-xs font-medium hover:brightness-95 active:scale-[0.98] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1D4ED8]"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-10 rounded-xl bg-[#E14B32] text-white text-xs font-medium hover:brightness-95 active:scale-[0.98] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E14B32]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
