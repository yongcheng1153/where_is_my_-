import { Delete } from 'lucide-react';

interface TransactionKeypadProps {
  value: string;
  minorDigits: number;
  hasOperator: boolean;
  onChange: (next: string) => void;
  onEvaluateOrSubmit: () => void;
}

export function TransactionKeypad({
  value,
  minorDigits,
  hasOperator,
  onChange,
  onEvaluateOrSubmit,
}: TransactionKeypadProps) {
  const appendDigit = (digit: string) => {
    const clean = value.replace(/\s+/g, '');
    // Find current active number segment after the last operator
    const lastOpIdx = Math.max(clean.lastIndexOf('+'), clean.lastIndexOf('-'));
    const segment = clean.slice(lastOpIdx + 1);

    if (digit === '.') {
      if (minorDigits === 0) return;
      if (segment.includes('.')) return;
      if (!segment) {
        onChange(`${clean}0.`);
      } else {
        onChange(`${clean}.`);
      }
      return;
    }

    // Prevent typing beyond currency decimal digits
    if (segment.includes('.')) {
      const decimals = segment.split('.')[1] ?? '';
      if (decimals.length >= minorDigits) return;
    }

    // Replace lone leading zero in the active segment
    if (segment === '0' && digit !== '.') {
      onChange(`${clean.slice(0, lastOpIdx + 1)}${digit}`);
      return;
    }

    onChange(`${clean}${digit}`);
  };

  const appendOperator = (op: '+' | '-') => {
    if (!value) {
      if (op === '-') onChange('-');
      return;
    }
    if (/[+-]$/.test(value)) {
      onChange(`${value.slice(0, -1)}${op}`);
      return;
    }
    onChange(`${value}${op}`);
  };

  const handleBackspace = () => {
    if (!value) return;
    onChange(value.slice(0, -1));
  };

  const handleClear = () => {
    onChange('');
  };

  const keyBase =
    'min-h-[48px] h-12 rounded-xl font-mono text-lg font-medium flex items-center justify-center select-none transition-transform active:scale-[0.96] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F5C4D]/40';

  return (
    <div
      className="grid grid-cols-4 gap-2 pt-1"
      role="group"
      aria-label="自訂金額數字鍵盤"
    >
      <button type="button" onClick={() => appendDigit('7')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        7
      </button>
      <button type="button" onClick={() => appendDigit('8')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        8
      </button>
      <button type="button" onClick={() => appendDigit('9')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        9
      </button>
      <button
        type="button"
        onClick={handleBackspace}
        aria-label="退格"
        className={`${keyBase} bg-slate-200/80 hover:bg-slate-300/80 text-slate-700`}
      >
        <Delete className="w-5 h-5" />
      </button>

      <button type="button" onClick={() => appendDigit('4')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        4
      </button>
      <button type="button" onClick={() => appendDigit('5')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        5
      </button>
      <button type="button" onClick={() => appendDigit('6')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        6
      </button>
      <button
        type="button"
        onClick={() => appendOperator('-')}
        aria-label="減去"
        className={`${keyBase} bg-slate-200/80 hover:bg-slate-300/80 text-slate-900 text-xl font-semibold`}
      >
        −
      </button>

      <button type="button" onClick={() => appendDigit('1')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        1
      </button>
      <button type="button" onClick={() => appendDigit('2')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        2
      </button>
      <button type="button" onClick={() => appendDigit('3')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        3
      </button>
      <button
        type="button"
        onClick={() => appendOperator('+')}
        aria-label="加上"
        className={`${keyBase} bg-slate-200/80 hover:bg-slate-300/80 text-slate-900 text-xl font-semibold`}
      >
        +
      </button>

      <button
        type="button"
        onClick={() => appendDigit('.')}
        disabled={minorDigits === 0}
        className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900 disabled:opacity-35 disabled:cursor-not-allowed`}
      >
        .
      </button>
      <button type="button" onClick={() => appendDigit('0')} className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-900`}>
        0
      </button>
      <button
        type="button"
        onClick={handleClear}
        className={`${keyBase} bg-slate-100 hover:bg-slate-200/80 text-slate-600 text-sm font-sans font-semibold`}
      >
        清除
      </button>
      <button
        type="button"
        onClick={onEvaluateOrSubmit}
        className={`${keyBase} bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-sm font-sans font-semibold`}
      >
        {hasOperator ? '=' : '儲存'}
      </button>
    </div>
  );
}
