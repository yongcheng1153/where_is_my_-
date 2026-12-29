import { useMemo } from 'react';
import { ArrowRight, Plus } from 'lucide-react';
import { Account, Category, CurrencyConfig, Transaction } from '../types';
import {
  computeMonthlySummary,
  computeSixMonthTrend,
  expandInstallments,
  formatMonthLabel,
  getTodayDateString,
} from '../lib/accounting';
import { formatCents, safeAddCents } from '../lib/money';
import { MonthPicker } from './MonthPicker';
import { TransactionRow } from './TransactionRow';

interface OverviewViewProps {
  month: string;
  onMonthChange: (nextMonth: string) => void;
  selectedAccountId: string;
  onSelectAccount: (accountId: string) => void;
  accounts: Account[];
  balances: Record<string, number>;
  categories: Category[];
  transactions: Transaction[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  netAssetsCents: number;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onDuplicateTransaction: (tx: Transaction) => void;
  onViewAllLedger: () => void;
  onQuickAdd: () => void;
  onResetSampleData: () => void;
}

export function OverviewView({
  month,
  onMonthChange,
  selectedAccountId,
  onSelectAccount,
  accounts,
  balances,
  categories,
  transactions,
  currency,
  hideZeroDecimals,
  netAssetsCents,
  onEditTransaction,
  onDeleteTransaction,
  onDuplicateTransaction,
  onViewAllLedger,
  onQuickAdd,
  onResetSampleData,
}: OverviewViewProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts]
  );

  const expanded = useMemo(() => expandInstallments(transactions), [transactions]);

  // Filter transactions when an account pill is active
  const scopedTransactions = useMemo(() => {
    if (selectedAccountId === 'all') return expanded;
    return expanded.filter(
      (tx) => tx.accountId === selectedAccountId || tx.toAccountId === selectedAccountId
    );
  }, [expanded, selectedAccountId]);

  const summary = useMemo(
    () => computeMonthlySummary(month, scopedTransactions, categories),
    [month, scopedTransactions, categories]
  );

  const trend = useMemo(
    () => computeSixMonthTrend(month, scopedTransactions),
    [month, scopedTransactions]
  );

  // Today's expense (strictly excludes transfer principal; includes transfer fee)
  const todayStr = getTodayDateString();
  const todayExpenseCents = useMemo(() => {
    let total = 0;
    for (const tx of scopedTransactions) {
      if (!tx.occurredAtISO.startsWith(todayStr)) continue;
      if (tx.type === 'expense') {
        total = safeAddCents(total, tx.amountCents);
      } else if (tx.type === 'transfer' && (tx.feeCents ?? 0) > 0) {
        total = safeAddCents(total, tx.feeCents ?? 0);
      }
    }
    return total;
  }, [scopedTransactions, todayStr]);

  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const categoriesById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const recentMonthTransactions = useMemo(
    () =>
      scopedTransactions
        .filter((tx) => tx.occurredAtISO.startsWith(month))
        .sort((a, b) => b.occurredAtISO.localeCompare(a.occurredAtISO))
        .slice(0, 6),
    [scopedTransactions, month]
  );

  const selectedAccount =
    selectedAccountId === 'all' ? null : accountsById.get(selectedAccountId) ?? null;

  const displayedBalanceCents = selectedAccount
    ? balances[selectedAccount.id] ?? selectedAccount.initialBalanceCents
    : netAssetsCents;

  const maxTrendCents = Math.max(
    1,
    ...trend.map((pt) => Math.max(pt.incomeCents, pt.expenseCents))
  );

  const netColor =
    summary.netProfitLossCents > 0
      ? 'text-[#0F5C4D]'
      : summary.netProfitLossCents < 0
        ? 'text-[#B33A3A]'
        : 'text-slate-900';

  const netLabel =
    summary.netProfitLossCents > 0
      ? '盈餘'
      : summary.netProfitLossCents < 0
        ? '超支'
        : '平衡';

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">財務總覽</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            {selectedAccount ? `${selectedAccount.name}餘額 ` : '淨資產 '}
            {formatCents(displayedBalanceCents, currency, { hideZeroDecimals })}
          </p>
        </div>
        <MonthPicker month={month} onChange={onMonthChange} />
      </div>

      {/* Interactive Account Switcher Pills (Thumb-zone horizontal scroll) */}
      <div
        className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 md:mx-0 md:px-0"
        role="group"
        aria-label="切換檢視帳戶"
      >
        <button
          type="button"
          onClick={() => onSelectAccount('all')}
          className={`min-h-[40px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedAccountId === 'all'
              ? 'bg-slate-900 text-white'
              : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
          }`}
        >
          全部帳戶
        </button>
        {activeAccounts.map((acct) => {
          const active = selectedAccountId === acct.id;
          return (
            <button
              key={acct.id}
              type="button"
              onClick={() => onSelectAccount(acct.id)}
              className={`min-h-[40px] px-4 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{acct.name}</span>
              <span
                className={`font-mono tabular-nums text-[11px] ${
                  active ? 'opacity-80' : 'text-slate-400'
                }`}
              >
                {formatCents(balances[acct.id] ?? acct.initialBalanceCents, currency, {
                  hideZeroDecimals: true,
                })}
              </span>
            </button>
          );
        })}
      </div>

      {/* Primary Hero Card: 本月結餘 + 今日支出 */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 md:p-6">
        <div className="flex items-start justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500">
              {formatMonthLabel(month)}結餘 · {netLabel}
              {selectedAccount ? ` · ${selectedAccount.name}` : ''}
            </p>
            <p
              className={`text-3xl md:text-4xl font-bold font-mono tabular-nums tracking-tight mt-1.5 ${netColor}`}
            >
              {formatCents(summary.netProfitLossCents, currency, {
                showSign: true,
                hideZeroDecimals,
              })}
            </p>
          </div>

          <div className="text-right shrink-0 pl-3 border-l border-slate-100">
            <p className="text-xs font-medium text-slate-500">今日支出</p>
            <p className="text-xl md:text-2xl font-bold font-mono tabular-nums text-[#B33A3A] mt-1.5">
              {todayExpenseCents > 0
                ? formatCents(-todayExpenseCents, currency, { hideZeroDecimals })
                : formatCents(0, currency, { hideZeroDecimals })}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4 pt-4">
          <div>
            <p className="text-xs text-slate-500">本月收入</p>
            <p className="text-base md:text-lg font-semibold font-mono tabular-nums text-[#0F5C4D] mt-1">
              {formatCents(summary.incomeCents, currency, {
                showSign: summary.incomeCents > 0,
                hideZeroDecimals,
              })}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">本月支出</p>
            <p className="text-base md:text-lg font-semibold font-mono tabular-nums text-[#B33A3A] mt-1">
              {summary.totalExpenseCents > 0
                ? formatCents(-summary.totalExpenseCents, currency, { hideZeroDecimals })
                : formatCents(0, currency, { hideZeroDecimals })}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">轉帳（不計損益）</p>
            <p className="text-base md:text-lg font-semibold font-mono tabular-nums text-slate-700 mt-1">
              {formatCents(summary.transferPrincipalCents, currency, { hideZeroDecimals })}
            </p>
          </div>
        </div>
      </section>

      {/* Desktop 2-column insights grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex items-baseline justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">支出分類分布</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              共 {formatCents(summary.totalExpenseCents, currency, { hideZeroDecimals })}
            </span>
          </div>

          {summary.expenseByCategory.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <p className="text-sm text-slate-500">
                {selectedAccount ? `${selectedAccount.name}本月尚無支出` : '本月尚無支出紀錄'}
              </p>
              <button
                type="button"
                onClick={onQuickAdd}
                className="mt-3 min-h-[40px] px-4 py-2 text-xs font-medium text-[#0F5C4D] bg-[#0F5C4D]/10 hover:bg-[#0F5C4D]/15 rounded-xl transition-colors cursor-pointer"
              >
                記下一筆支出
              </button>
            </div>
          ) : (
            <div className="space-y-3.5">
              {summary.expenseByCategory.slice(0, 6).map((item) => {
                const percentInt = Math.floor(item.basisPoints / 100);
                const percentDec = Math.floor((item.basisPoints % 100) / 10);
                const barWidth = Math.max(2, Math.min(100, item.basisPoints / 100));

                return (
                  <div key={item.categoryId}>
                    <div className="flex items-baseline justify-between gap-3 text-sm mb-1.5">
                      <span className="text-slate-800 font-medium truncate">
                        {item.categoryName}
                        <span className="text-xs text-slate-400 font-normal ml-1.5">
                          {item.count} 筆
                        </span>
                      </span>
                      <span className="font-mono tabular-nums text-slate-900 shrink-0 text-[13px]">
                        {formatCents(item.totalCents, currency, { hideZeroDecimals })}
                        <span className="text-slate-400 ml-2 inline-block w-11 text-right">
                          {percentInt}.{percentDec}%
                        </span>
                      </span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#B33A3A]/85 rounded-full"
                        style={{ width: `${barWidth}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-base font-semibold text-slate-900">近六月收支趨勢</h2>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#0F5C4D]" aria-hidden="true" />
                收入
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#B33A3A]/85" aria-hidden="true" />
                支出
              </span>
            </div>
          </div>

          <div className="flex-1 flex flex-col justify-end min-h-[180px]">
            <svg
              viewBox="0 0 360 156"
              className="w-full h-44 overflow-visible"
              role="img"
              aria-label="近六個月收入與支出比較長條圖（不含轉帳本金）"
            >
              <line x1="0" y1="20" x2="360" y2="20" stroke="var(--border-subtle)" strokeWidth="1" />
              <line x1="0" y1="74" x2="360" y2="74" stroke="var(--border-subtle)" strokeWidth="1" />
              <line x1="0" y1="128" x2="360" y2="128" stroke="var(--border-strong)" strokeWidth="1" />

              {trend.map((pt, idx) => {
                const groupX = idx * 60 + 30;
                const incH =
                  pt.incomeCents > 0
                    ? Math.max(4, Math.round((pt.incomeCents / maxTrendCents) * 108))
                    : 0;
                const expH =
                  pt.expenseCents > 0
                    ? Math.max(4, Math.round((pt.expenseCents / maxTrendCents) * 108))
                    : 0;
                const isSelected = pt.month === month;

                return (
                  <g
                    key={pt.month}
                    onClick={() => onMonthChange(pt.month)}
                    className="cursor-pointer"
                  >
                    <title>
                      {`${pt.month} — 收入 ${formatCents(pt.incomeCents, currency, { hideZeroDecimals })} / 支出 ${formatCents(pt.expenseCents, currency, { hideZeroDecimals })}`}
                    </title>
                    {isSelected && (
                      <rect
                        x={groupX - 24}
                        y="10"
                        width="48"
                        height="118"
                        rx="6"
                        fill="var(--bg-surface-muted)"
                      />
                    )}
                    <rect
                      x={groupX - 16}
                      y={128 - incH}
                      width="13"
                      height={incH}
                      rx="2"
                      fill="var(--income)"
                      fillOpacity={isSelected ? 1 : 0.72}
                    />
                    <rect
                      x={groupX + 3}
                      y={128 - expH}
                      width="13"
                      height={expH}
                      rx="2"
                      fill="var(--expense)"
                      fillOpacity={isSelected ? 0.94 : 0.65}
                    />
                    <text
                      x={groupX}
                      y="147"
                      textAnchor="middle"
                      fontSize="11"
                      fontWeight={isSelected ? '600' : '400'}
                      fill={isSelected ? 'var(--text-primary)' : 'var(--text-muted)'}
                    >
                      {pt.shortLabel}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="text-[11px] text-slate-400 mt-1 text-center">
              點擊月份柱狀可切換檢視 · 不含轉帳本金
            </p>
          </div>
        </section>
      </div>

      {/* Recent Transactions */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">本月最近明細</h2>
            <p className="text-[11px] text-slate-400 mt-0.5 md:hidden">
              左滑刪除 · 長按可複製到今天
            </p>
          </div>
          <button
            type="button"
            onClick={onViewAllLedger}
            className="min-h-[36px] px-2 inline-flex items-center gap-1 text-xs font-medium text-[#0F5C4D] hover:underline cursor-pointer whitespace-nowrap"
          >
            查看全部
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {recentMonthTransactions.length === 0 ? (
          <div className="px-4 py-12 text-center space-y-3">
            <p className="text-sm font-medium text-slate-700">
              {transactions.length === 0
                ? '還沒有任何記帳紀錄'
                : `${formatMonthLabel(month)}${selectedAccount ? `「${selectedAccount.name}」` : ''}暫無明細`}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onQuickAdd}
                className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                新增第一筆紀錄
              </button>
              {transactions.length === 0 && (
                <button
                  type="button"
                  onClick={onResetSampleData}
                  className="min-h-[44px] px-4 py-2.5 text-xs font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl transition-colors cursor-pointer"
                >
                  載入範例帳本
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {recentMonthTransactions.map((tx) => (
              <TransactionRow
                key={tx.id}
                transaction={tx}
                accountsById={accountsById}
                categoriesById={categoriesById}
                currency={currency}
                hideZeroDecimals={hideZeroDecimals}
                onSelect={onEditTransaction}
                onDelete={onDeleteTransaction}
                onDuplicate={onDuplicateTransaction}
                showDate
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
