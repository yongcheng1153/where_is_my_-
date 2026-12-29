import { useRef, useState } from 'react';
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Copy, Trash2 } from 'lucide-react';
import { Account, Category, CurrencyConfig, Transaction } from '../types';
import { extractDateKey } from '../lib/accounting';
import { formatCents } from '../lib/money';

interface TransactionRowProps {
  transaction: Transaction;
  accountsById: Map<string, Account>;
  categoriesById: Map<string, Category>;
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onSelect: (tx: Transaction) => void;
  onDelete?: (tx: Transaction) => void;
  onDuplicate?: (tx: Transaction) => void;
  showDate?: boolean;
}

const SWIPE_REVEAL_PX = 84;
const SWIPE_DELETE_THRESHOLD_PX = 148;
const LONG_PRESS_MS = 520;

export function TransactionRow({
  transaction,
  accountsById,
  categoriesById,
  currency,
  hideZeroDecimals,
  onSelect,
  onDelete,
  onDuplicate,
  showDate = false,
}: TransactionRowProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const pointerDownRef = useRef(false);
  const horizontalLockedRef = useRef(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressTriggeredRef = useRef(false);
  const movedSignificantlyRef = useRef(false);

  const sourceAcct = accountsById.get(transaction.accountId)?.name ?? '未知帳戶';
  const toAcct = transaction.toAccountId
    ? accountsById.get(transaction.toAccountId)?.name ?? '未知帳戶'
    : '';
  const categoryName = transaction.categoryId
    ? categoriesById.get(transaction.categoryId)?.name ?? '未分類'
    : '';

  const isTransfer = transaction.type === 'transfer';
  const isIncome = transaction.type === 'income';
  const feeCents = transaction.feeCents ?? 0;

  const primaryTitle = isTransfer
    ? `${sourceAcct} → ${toAcct}`
    : transaction.note.trim() || categoryName || (isIncome ? '收入' : '支出');

  const metaParts: string[] = [];
  if (isTransfer) {
    metaParts.push('轉帳（不計損益）');
    if (transaction.note.trim()) metaParts.push(transaction.note.trim());
  } else {
    if (transaction.note.trim() && categoryName) metaParts.push(categoryName);
    metaParts.push(sourceAcct);
  }
  if (transaction.installment && transaction.installment.total > 1) {
    metaParts.push(`分期 ${transaction.installment.current}/${transaction.installment.total}`);
  }
  if (transaction.tags && transaction.tags.length > 0) {
    metaParts.push(transaction.tags.map((t) => `#${t}`).join(' '));
  }
  if (showDate) {
    metaParts.push(extractDateKey(transaction.occurredAtISO).slice(5).replace('-', '/'));
  }

  const amountDisplay = isTransfer
    ? `⇄ ${formatCents(transaction.amountCents, currency, { hideZeroDecimals })}`
    : isIncome
      ? formatCents(transaction.amountCents, currency, { showSign: true, hideZeroDecimals })
      : formatCents(-transaction.amountCents, currency, { hideZeroDecimals });

  const amountColor = isTransfer
    ? 'text-slate-700'
    : isIncome
      ? 'text-[#0F5C4D]'
      : 'text-[#B33A3A]';

  const iconBg = isTransfer
    ? 'bg-slate-100 text-slate-600'
    : isIncome
      ? 'bg-[#0F5C4D]/10 text-[#0F5C4D]'
      : 'bg-[#B33A3A]/10 text-[#B33A3A]';

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    pointerDownRef.current = true;
    horizontalLockedRef.current = false;
    movedSignificantlyRef.current = false;
    longPressTriggeredRef.current = false;
    setDragging(true);

    if (onDuplicate) {
      clearLongPress();
      longPressTimerRef.current = window.setTimeout(() => {
        if (!movedSignificantlyRef.current) {
          longPressTriggeredRef.current = true;
          if (typeof navigator !== 'undefined' && navigator.vibrate) {
            navigator.vibrate(15);
          }
          onDuplicate(transaction);
        }
      }, LONG_PRESS_MS);
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!pointerDownRef.current || !onDelete) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;

    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) {
      movedSignificantlyRef.current = true;
      clearLongPress();
    }

    if (!horizontalLockedRef.current) {
      if (Math.abs(dy) > Math.abs(dx)) {
        // User is scrolling vertically; bail out of horizontal swipe.
        pointerDownRef.current = false;
        setDragging(false);
        return;
      }
      if (Math.abs(dx) > 10) {
        horizontalLockedRef.current = true;
      }
    }

    if (horizontalLockedRef.current) {
      const next = Math.min(0, Math.max(-180, dx + (offsetX < -20 ? -SWIPE_REVEAL_PX : 0)));
      setOffsetX(next);
    }
  };

  const handleTouchEnd = () => {
    clearLongPress();
    if (!pointerDownRef.current) {
      setDragging(false);
      return;
    }
    pointerDownRef.current = false;
    setDragging(false);

    if (onDelete && offsetX <= -SWIPE_DELETE_THRESHOLD_PX) {
      setOffsetX(0);
      onDelete(transaction);
      return;
    }
    if (onDelete && offsetX <= -SWIPE_REVEAL_PX / 2) {
      setOffsetX(-SWIPE_REVEAL_PX);
    } else {
      setOffsetX(0);
    }
  };

  const handleRowClick = () => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (offsetX < -10) {
      setOffsetX(0);
      return;
    }
    onSelect(transaction);
  };

  return (
    <div className="relative overflow-hidden bg-white select-none group">
      {/* Revealed Swipe-Left Delete Action (touch devices) */}
      {onDelete && (
        <div className="absolute inset-y-0 right-0 flex items-stretch">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setOffsetX(0);
              onDelete(transaction);
            }}
            aria-label="刪除此筆紀錄"
            className="w-[84px] bg-[#B33A3A] hover:bg-[#992F2F] text-white text-xs font-semibold flex flex-col items-center justify-center gap-1 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" />
            刪除
          </button>
        </div>
      )}

      {/* Main Draggable Row Surface */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: dragging ? 'none' : 'transform 180ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="relative bg-white flex items-center"
      >
        <button
          type="button"
          onClick={handleRowClick}
          className="flex-1 min-w-0 min-h-[64px] px-4 py-3 flex items-center gap-3.5 text-left hover:bg-slate-50/90 active:bg-slate-100/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F5C4D]/40"
        >
          <div
            className={`w-9 h-9 ledger-icon-box shrink-0 flex items-center justify-center ${iconBg}`}
            aria-hidden="true"
          >
            {isTransfer ? (
              <ArrowLeftRight className="w-4 h-4" strokeWidth={2} />
            ) : isIncome ? (
              <ArrowDownLeft className="w-4 h-4" strokeWidth={2} />
            ) : (
              <ArrowUpRight className="w-4 h-4" strokeWidth={2} />
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-medium text-slate-900 truncate leading-snug">
              {primaryTitle}
            </p>
            <p className="text-xs text-slate-500 truncate mt-0.5 leading-relaxed">
              {metaParts.join(' · ')}
            </p>
          </div>

          <div className="text-right shrink-0 pl-2">
            <p className={`text-[15px] font-semibold font-mono tabular-nums whitespace-nowrap ${amountColor}`}>
              {amountDisplay}
            </p>
            {isTransfer && feeCents > 0 && (
              <p className="text-[11px] font-mono tabular-nums text-[#B33A3A] mt-0.5 whitespace-nowrap">
                手續費 −{formatCents(feeCents, currency, { hideZeroDecimals })}
              </p>
            )}
          </div>
        </button>

        {/* Subtle desktop/accessible action buttons (duplicate & delete) */}
        {(onDuplicate || onDelete) && (
          <div className="hidden md:flex items-center pr-2 gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
            {onDuplicate && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDuplicate(transaction);
                }}
                title="複製到今天"
                aria-label="複製這筆紀錄到今天"
                className="w-9 h-9 rounded-lg text-slate-400 hover:text-slate-900 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <Copy className="w-4 h-4" />
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(transaction);
                }}
                title="刪除"
                aria-label="刪除此筆紀錄"
                className="w-9 h-9 rounded-lg text-slate-400 hover:text-[#B33A3A] hover:bg-[#B33A3A]/10 flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
