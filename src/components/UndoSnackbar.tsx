import { RotateCcw, X } from 'lucide-react';

interface UndoSnackbarProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoSnackbar({ message, onUndo, onDismiss }: UndoSnackbarProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="ledger-toast fixed left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:min-w-[340px] sm:max-w-md z-50 bottom-[calc(72px+env(safe-area-inset-bottom,0px))] md:bottom-[max(1.5rem,env(safe-area-inset-bottom,0px))] shadow-xl overflow-hidden animate-fade-in"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-3">
        <span className="text-sm font-medium truncate">{message}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            className="min-h-[38px] px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            復原
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="關閉提示"
            className="w-8 h-8 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="h-0.5 bg-white/15 w-full">
        <div key={message} className="h-full bg-[#34D399] animate-undo-bar" />
      </div>
    </div>
  );
}
