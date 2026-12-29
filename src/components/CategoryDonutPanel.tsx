import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Account, Category, CurrencyConfig, Transaction } from '../types';
import { computeExpenseCategoryShares, formatBpPercent } from '../lib/analytics';
import { expandInstallments, extractDateKey } from '../lib/accounting';
import { formatCents } from '../lib/money';

interface CategoryDonutPanelProps {
  month: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onJumpToLedger: (filter: { categoryId?: string; type?: 'expense' | 'income' | 'transfer' }) => void;
}

export function CategoryDonutPanel({
  month,
  accounts,
  categories,
  transactions,
  currency,
  hideZeroDecimals,
  onJumpToLedger,
}: CategoryDonutPanelProps) {
  const [activeCategoryId, setActiveCategoryId] = useState<string | null>(null);

  const { totalExpenseCents, items } = useMemo(
    () => computeExpenseCategoryShares(month, transactions, categories),
    [month, transactions, categories]
  );

  const accountsById = useMemo(() => new Map(accounts.map((a) => [a.id, a])), [accounts]);
  const categoriesById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const activeItem = activeCategoryId
    ? items.find((i) => i.categoryId === activeCategoryId) ?? null
    : null;

  // Top 3 largest expense records for the month (or for the clicked category slice)
  const topThreeExpenses = useMemo(() => {
    const expanded = expandInstallments(transactions);
    const list = expanded.filter((tx) => {
      if (!tx.occurredAtISO.startsWith(month)) return false;
      if (tx.type !== 'expense') return false;
      if (activeCategoryId && activeCategoryId !== '__transfer_fee__') {
        if ((tx.categoryId ?? 'uncategorized') !== activeCategoryId) return false;
      }
      return true;
    });
    return list.sort((a, b) => b.amountCents - a.amountCents).slice(0, 3);
  }, [transactions, month, activeCategoryId]);

  // SVG donut geometry
  const radius = 64;
  const strokeWidth = 22;
  const circumference = 2 * Math.PI * radius;

  const segments = useMemo(() => {
    let cumulative = 0;
    return items.map((item) => {
      const fraction = totalExpenseCents > 0 ? item.totalCents / totalExpenseCents : 0;
      const dashLength = fraction * circumference;
      const offset = -cumulative * circumference;
      cumulative += fraction;
      return { item, dashLength, offset };
    });
  }, [items, totalExpenseCents, circumference]);

  const canFilterByCategory = (catId: string | null) =>
    catId !== null && catId !== '__transfer_fee__' && catId !== 'uncategorized';

  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">類別佔比</h2>
          <p className="text-xs text-slate-500 mt-0.5">點擊環形區塊或列表可聯動篩選明細</p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-500">
          {formatCents(totalExpenseCents, currency, { hideZeroDecimals })}
        </span>
      </div>

      {totalExpenseCents === 0 ? (
        <div className="py-12 text-center space-y-2">
          <div className="w-28 h-28 mx-auto rounded-full border-[14px] border-slate-100 flex items-center justify-center">
            <span className="text-xs font-mono text-slate-400">0%</span>
          </div>
          <p className="text-sm font-medium text-slate-600 pt-2">本月尚無支出紀錄</p>
          <p className="text-xs text-slate-400">無支出可計算類別佔比（轉帳不計入支出）</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-[180px_1fr] items-center gap-5">
            {/* Donut SVG */}
            <div className="relative w-[176px] h-[176px] mx-auto shrink-0">
              <svg
                viewBox="0 0 176 176"
                className="w-full h-full -rotate-90"
                role="img"
                aria-label="本月支出類別佔比環形圖"
              >
                <circle
                  cx="88"
                  cy="88"
                  r={radius}
                  fill="none"
                  stroke="#F1F5F9"
                  strokeWidth={strokeWidth}
                />
                {segments.map(({ item, dashLength, offset }) => {
                  const isActive = activeCategoryId === item.categoryId;
                  const dimmed = activeCategoryId !== null && !isActive;
                  return (
                    <circle
                      key={item.categoryId}
                      cx="88"
                      cy="88"
                      r={radius}
                      fill="none"
                      stroke={item.color}
                      strokeWidth={isActive ? strokeWidth + 5 : strokeWidth}
                      strokeDasharray={`${Math.max(1.5, dashLength)} ${circumference}`}
                      strokeDashoffset={offset}
                      strokeOpacity={dimmed ? 0.3 : 1}
                      className="transition-all duration-150 cursor-pointer"
                      onClick={() =>
                        setActiveCategoryId((prev) =>
                          prev === item.categoryId ? null : item.categoryId
                        )
                      }
                    >
                      <title>
                        {`${item.categoryName}：${formatCents(item.totalCents, currency, { hideZeroDecimals })}（${formatBpPercent(item.shareBp)}）`}
                      </title>
                    </circle>
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-5">
                <p className="text-[11px] font-medium text-slate-500 truncate max-w-full">
                  {activeItem ? activeItem.categoryName : '本月總支出'}
                </p>
                <p className="text-sm font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                  {formatCents(activeItem ? activeItem.totalCents : totalExpenseCents, currency, {
                    hideZeroDecimals,
                  })}
                </p>
                {activeItem && (
                  <p className="text-[11px] font-mono tabular-nums text-slate-500">
                    {formatBpPercent(activeItem.shareBp)}
                  </p>
                )}
              </div>
            </div>

            {/* Interactive Category Legend */}
            <div className="space-y-1">
              {items.slice(0, 6).map((item) => {
                const isActive = activeCategoryId === item.categoryId;
                return (
                  <button
                    key={item.categoryId}
                    type="button"
                    onClick={() =>
                      setActiveCategoryId((prev) =>
                        prev === item.categoryId ? null : item.categoryId
                      )
                    }
                    className={`w-full min-h-[40px] px-2.5 py-1.5 rounded-xl flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                      isActive ? 'bg-slate-100' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-slate-800 truncate">
                        {item.categoryName}
                      </span>
                      <span className="text-[11px] text-slate-400 shrink-0">{item.count} 筆</span>
                    </span>
                    <span className="text-xs font-mono tabular-nums text-slate-900 shrink-0">
                      {formatCents(item.totalCents, currency, { hideZeroDecimals })}
                      <span className="text-slate-400 ml-1.5 inline-block w-10 text-right">
                        {formatBpPercent(item.shareBp)}
                      </span>
                    </span>
                  </button>
                );
              })}

              {canFilterByCategory(activeCategoryId) && (
                <button
                  type="button"
                  onClick={() =>
                    onJumpToLedger({ categoryId: activeCategoryId!, type: 'expense' })
                  }
                  className="mt-2 w-full min-h-[40px] px-3 rounded-xl bg-[#0F5C4D]/10 hover:bg-[#0F5C4D]/15 text-[#0F5C4D] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  查看「{activeItem?.categoryName}」全部明細
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Top 3 Largest Expense Items */}
          <div className="pt-4 border-t border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-600">
                {activeItem ? `${activeItem.categoryName} · 前三大支出` : '本月前三大支出明細'}
              </h3>
              {activeItem && (
                <button
                  type="button"
                  onClick={() => setActiveCategoryId(null)}
                  className="text-[11px] text-slate-500 hover:text-slate-900 cursor-pointer"
                >
                  顯示全部
                </button>
              )}
            </div>

            {topThreeExpenses.length === 0 ? (
              <p className="text-xs text-slate-400 py-2">無符合的單筆支出紀錄</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {topThreeExpenses.map((tx, idx) => {
                  const catName = tx.categoryId
                    ? categoriesById.get(tx.categoryId)?.name ?? '未分類'
                    : '未分類';
                  const acctName = accountsById.get(tx.accountId)?.name ?? '未知帳戶';
                  return (
                    <button
                      key={tx.id}
                      type="button"
                      onClick={() =>
                        onJumpToLedger({
                          categoryId: tx.categoryId,
                          type: 'expense',
                        })
                      }
                      className="w-full min-h-[48px] py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 -mx-1 px-1 rounded-lg transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex items-center gap-2.5">
                        <span className="text-xs font-mono text-slate-400 w-4 shrink-0">
                          {idx + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 truncate">
                            {tx.note.trim() || catName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {catName} · {acctName} · {extractDateKey(tx.occurredAtISO).slice(5).replace('-', '/')}
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-semibold font-mono tabular-nums text-[#B33A3A] shrink-0">
                        −{formatCents(tx.amountCents, currency, { hideZeroDecimals })}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
