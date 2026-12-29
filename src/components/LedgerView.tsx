import { useEffect, useMemo, useState } from 'react';
import { Plus, RotateCcw, Search, X } from 'lucide-react';
import { Account, Category, CurrencyConfig, Transaction, TransactionType } from '../types';
import { expandInstallments, formatDateHeader, groupTransactionsByDate } from '../lib/accounting';
import { formatCents, safeAddCents, safeSubCents } from '../lib/money';
import { MonthPicker } from './MonthPicker';
import { TransactionRow } from './TransactionRow';

type FilterType = 'all' | TransactionType;

export interface LedgerFilterPreset {
  accountId?: string;
  categoryId?: string;
  type?: FilterType;
  date?: string;
  nonce: number;
}

interface LedgerViewProps {
  month: string;
  onMonthChange: (nextMonth: string) => void;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  presetFilter?: LedgerFilterPreset | null;
  onEditTransaction: (tx: Transaction) => void;
  onDeleteTransaction: (tx: Transaction) => void;
  onDuplicateTransaction: (tx: Transaction) => void;
  onQuickAdd: () => void;
}

const FILTER_OPTIONS: Array<{ value: FilterType; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
  { value: 'transfer', label: '轉帳' },
];

export function LedgerView({
  month,
  onMonthChange,
  accounts,
  categories,
  transactions,
  currency,
  hideZeroDecimals,
  presetFilter,
  onEditTransaction,
  onDeleteTransaction,
  onDuplicateTransaction,
  onQuickAdd,
}: LedgerViewProps) {
  const [filterType, setFilterType] = useState<FilterType>('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [query, setQuery] = useState('');

  // Apply cross-filter preset when navigating from Analytics / Budget charts
  useEffect(() => {
    if (!presetFilter) return;
    setFilterType(presetFilter.type ?? 'all');
    setAccountFilter(presetFilter.accountId ?? 'all');
    setCategoryFilter(presetFilter.categoryId ?? 'all');
    setDateFilter(presetFilter.date ?? '');
    setQuery('');
  }, [presetFilter]);

  const accountsById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a])),
    [accounts]
  );
  const categoriesById = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const hasActiveFilters =
    filterType !== 'all' ||
    accountFilter !== 'all' ||
    categoryFilter !== 'all' ||
    dateFilter !== '' ||
    query.trim() !== '';

  const clearAllFilters = () => {
    setFilterType('all');
    setAccountFilter('all');
    setCategoryFilter('all');
    setDateFilter('');
    setQuery('');
  };

  const expanded = useMemo(() => expandInstallments(transactions), [transactions]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return expanded.filter((tx) => {
      if (!tx.occurredAtISO.startsWith(month)) return false;
      if (dateFilter && !tx.occurredAtISO.startsWith(dateFilter)) return false;
      if (filterType !== 'all' && tx.type !== filterType) return false;
      if (accountFilter !== 'all') {
        if (tx.accountId !== accountFilter && tx.toAccountId !== accountFilter) return false;
      }
      if (categoryFilter !== 'all') {
        if (tx.categoryId !== categoryFilter) return false;
      }
      if (q) {
        const acctName = accountsById.get(tx.accountId)?.name ?? '';
        const toAcctName = tx.toAccountId ? accountsById.get(tx.toAccountId)?.name ?? '' : '';
        const catName = tx.categoryId ? categoriesById.get(tx.categoryId)?.name ?? '' : '';
        const tagsStr = (tx.tags ?? []).join(' ');
        const haystack = `${tx.note} ${acctName} ${toAcctName} ${catName} ${tagsStr}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [expanded, month, dateFilter, filterType, accountFilter, categoryFilter, query, accountsById, categoriesById]);

  const dailyGroups = useMemo(() => groupTransactionsByDate(filtered), [filtered]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfer = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income = safeAddCents(income, tx.amountCents);
      else if (tx.type === 'expense') expense = safeAddCents(expense, tx.amountCents);
      else {
        transfer = safeAddCents(transfer, tx.amountCents);
        if ((tx.feeCents ?? 0) > 0) expense = safeAddCents(expense, tx.feeCents ?? 0);
      }
    }
    return { income, expense, transfer };
  }, [filtered]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-xl font-bold text-slate-900 tracking-tight">收支明細</h1>
        <MonthPicker
          month={month}
          onChange={(next) => {
            setDateFilter('');
            onMonthChange(next);
          }}
        />
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_auto] gap-2.5">
          <div className="relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜尋備註、標籤、分類或帳戶..."
              className="w-full h-11 pl-9 pr-9 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="清除搜尋"
                className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="篩選帳戶"
            className="h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 sm:w-40 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
          >
            <option value="all">所有帳戶</option>
            {accounts.map((acct) => (
              <option key={acct.id} value={acct.id}>
                {acct.name}
                {acct.isArchived ? '（已封存）' : ''}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="篩選類別"
            className="h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 sm:w-40 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
          >
            <option value="all">所有類別</option>
            <optgroup label="支出類別">
              {categories
                .filter((c) => c.kind === 'expense')
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.isArchived ? '（已封存）' : ''}
                  </option>
                ))}
            </optgroup>
            <optgroup label="收入類別">
              {categories
                .filter((c) => c.kind === 'income')
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                    {cat.isArchived ? '（已封存）' : ''}
                  </option>
                ))}
            </optgroup>
          </select>
        </div>

        {/* Active single-date cross-filter banner when jumped from daily bar chart */}
        {dateFilter && (
          <div className="flex items-center justify-between gap-2 text-xs bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
            <span className="text-slate-700 font-mono tabular-nums">
              已篩選單日：{dateFilter}
            </span>
            <button
              type="button"
              onClick={() => setDateFilter('')}
              className="text-[#0F5C4D] font-medium hover:underline cursor-pointer"
            >
              顯示全月
            </button>
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="grid grid-cols-4 sm:inline-flex gap-1 p-1 bg-slate-100 rounded-xl flex-1 sm:flex-initial">
              {FILTER_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFilterType(opt.value)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    filterType === opt.value
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[36px] px-3 rounded-xl text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                清除篩選
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-500">
            <span>共 {filtered.length} 筆</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#0F5C4D]">
              入 {formatCents(totals.income, currency, { hideZeroDecimals })}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#B33A3A]">
              出 {formatCents(totals.expense, currency, { hideZeroDecimals })}
            </span>
            {totals.transfer > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-slate-600">
                  轉 {formatCents(totals.transfer, currency, { hideZeroDecimals })}（不計損益）
                </span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Grouped Transaction Feed */}
      {dailyGroups.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl px-4 py-14 text-center space-y-3">
          <p className="text-sm font-semibold text-slate-800">
            {hasActiveFilters ? '沒有符合篩選條件的紀錄' : '這個月份還沒有任何明細'}
          </p>
          <p className="text-xs text-slate-500">
            {hasActiveFilters
              ? '可以清除篩選條件查看完整紀錄，或直接新增一筆。'
              : '點擊下方按鈕快速新增第一筆收入、支出或轉帳。'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="min-h-[44px] px-4 py-2.5 text-sm font-medium text-slate-700 border border-slate-200 hover:bg-slate-50 rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                清除篩選條件
              </button>
            )}
            <button
              type="button"
              onClick={onQuickAdd}
              className="min-h-[44px] px-5 py-2.5 text-sm font-semibold text-white bg-[#0F5C4D] hover:bg-[#0B4A3E] rounded-xl inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {hasActiveFilters ? '新增紀錄' : '新增第一筆紀錄'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {dailyGroups.map((group) => {
            const totalDayExpense = safeAddCents(group.expenseCents, group.transferFeeCents);
            const dayNetCents = safeSubCents(group.incomeCents, totalDayExpense);
            return (
              <section
                key={group.date}
                className="bg-white border border-slate-200 rounded-2xl overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-slate-50/80 border-b border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-700 tabular-nums">
                    {formatDateHeader(group.date)}
                  </span>
                  <div className="flex items-center gap-2.5 text-xs font-mono tabular-nums">
                    {group.incomeCents > 0 && (
                      <span className="text-[#0F5C4D]">
                        +{formatCents(group.incomeCents, currency, { hideZeroDecimals })}
                      </span>
                    )}
                    {totalDayExpense > 0 && (
                      <span className="text-[#B33A3A]">
                        −{formatCents(totalDayExpense, currency, { hideZeroDecimals })}
                      </span>
                    )}
                    {group.incomeCents > 0 && totalDayExpense > 0 && (
                      <span className="text-slate-500 border-l border-slate-200 pl-2">
                        小計 {formatCents(dayNetCents, currency, { showSign: true, hideZeroDecimals })}
                      </span>
                    )}
                    {group.incomeCents === 0 && totalDayExpense === 0 && group.transferPrincipalCents > 0 && (
                      <span className="text-slate-500">僅轉帳（不計損益）</span>
                    )}
                  </div>
                </div>
                <div className="divide-y divide-slate-100">
                  {group.transactions.map((tx) => (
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
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
