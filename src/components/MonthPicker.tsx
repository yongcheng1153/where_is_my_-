import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatMonthLabel, shiftMonth } from '../lib/accounting';

interface MonthPickerProps {
  month: string;
  onChange: (nextMonth: string) => void;
}

export function MonthPicker({ month, onChange }: MonthPickerProps) {
  return (
    <div className="inline-flex items-center gap-1 bg-white border border-slate-200 rounded-xl p-1">
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, -1))}
        aria-label="上個月"
        className="w-9 h-9 min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <span className="px-2.5 text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap min-w-[104px] text-center">
        {formatMonthLabel(month)}
      </span>
      <button
        type="button"
        onClick={() => onChange(shiftMonth(month, 1))}
        aria-label="下個月"
        className="w-9 h-9 min-w-[36px] flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 active:bg-slate-200/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );
}
