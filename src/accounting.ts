import { Account, BudgetRule, Category, Transaction } from '../types';
import { safeAddCents, safeSubCents, splitAmountCentsEvenly } from './money';
import { createId } from './seed';

export interface CategoryBreakdownItem {
  categoryId: string;
  categoryName: string;
  totalCents: number;
  count: number;
  /** Integer basis points (0–10000) */
  basisPoints: number;
}

export interface DailySummary {
  date: string;
  incomeCents: number;
  expenseCents: number;
  transferFeeCents: number;
  transferPrincipalCents: number;
  transactions: Transaction[];
}

export interface MonthProfitLoss {
  monthKey: string;
  incomeCents: number;
  expenseTransactionsCents: number;
  transferFeeCents: number;
  expenseCents: number;
  netCents: number;
  excludedTransferCents: number;
  transferCount: number;
}

export interface MonthlySummary {
  month: string; // YYYY-MM
  incomeCents: number;
  expenseTransactionsCents: number;
  transferFeeCents: number;
  totalExpenseCents: number;
  netProfitLossCents: number;
  transferPrincipalCents: number;
  transactionCount: number;
  transferCount: number;
  expenseByCategory: CategoryBreakdownItem[];
  incomeByCategory: CategoryBreakdownItem[];
}

export interface TrendMonthPoint {
  month: string;
  shortLabel: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface AccountBalanceBreakdown {
  accountId: string;
  accountName: string;
  initialBalanceCents: number;
  incomeCents: number;
  expenseCents: number;
  transferInCents: number;
  transferOutCents: number;
  currentBalanceCents: number;
}

export interface BudgetProgressItem {
  categoryId: string;
  categoryName: string;
  limitCents: number;
  rolloverFromPrevCents: number;
  effectiveLimitCents: number;
  spentCents: number;
  remainingCents: number;
  rollover: boolean;
}

export function getTodayDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function dateStringToISO(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return `${dateStr}T12:00:00.000Z`;
  }
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  return `${getTodayDateString()}T12:00:00.000Z`;
}

export function extractDateKey(occurredAtISO: string): string {
  return occurredAtISO.slice(0, 10);
}

export function extractMonthKey(occurredAtISO: string): string {
  return occurredAtISO.slice(0, 7);
}

export function getCurrentMonthString(): string {
  return getTodayDateString().slice(0, 7);
}

export function shiftMonth(monthStr: string, deltaMonths: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr);
  const monthIdx = Number(mStr) - 1;
  const dt = new Date(year, monthIdx + deltaMonths, 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonthsToISO(iso: string, deltaMonths: number): string {
  const dateKey = extractDateKey(iso);
  const [yStr, mStr, dStr] = dateKey.split('-');
  const targetMonth = shiftMonth(`${yStr}-${mStr}`, deltaMonths);
  const [tyStr, tmStr] = targetMonth.split('-');
  const ty = Number(tyStr);
  const tm = Number(tmStr);
  const maxDay = new Date(ty, tm, 0).getDate();
  const clampedDay = Math.min(Math.max(1, Number(dStr)), maxDay);
  const timeSuffix = iso.includes('T') ? iso.slice(10) : 'T12:00:00.000Z';
  return `${targetMonth}-${String(clampedDay).padStart(2, '0')}${timeSuffix}`;
}

export function formatMonthLabel(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  return `${yStr} 年 ${Number(mStr)} 月`;
}

export function formatShortMonthLabel(monthStr: string): string {
  const [, mStr] = monthStr.split('-');
  return `${Number(mStr)}月`;
}

export function formatDateHeader(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const [y, m, d] = parts.map(Number);
  const dt = new Date(y, m - 1, d);
  const weekdays = ['週日', '週一', '週二', '週三', '週四', '週五', '週六'];
  const weekday = weekdays[dt.getDay()] ?? '';
  const today = getTodayDateString();
  if (dateStr === today) {
    return `${m} 月 ${d} 日 · 今天`;
  }
  return `${m} 月 ${d} 日 · ${weekday}`;
}

/**
 * Generates N concrete monthly installment transactions from a total amount.
 * Uses pure integer division so sum(parts) === totalCents with zero floating error
 * and avoids inflating the purchase month's P&L.
 */
export function buildInstallmentTransactions(params: {
  base: Omit<Transaction, 'id' | 'amountCents' | 'occurredAtISO' | 'installment'>;
  totalAmountCents: number;
  startOccurredAtISO: string;
  installmentCount: number;
  groupId?: string;
}): Transaction[] {
  const parts = splitAmountCentsEvenly(params.totalAmountCents, params.installmentCount);
  const groupId = params.groupId ?? createId('inst');
  const now = new Date().toISOString();

  return parts.map((partCents, idx) => ({
    ...params.base,
    id: createId('tx'),
    amountCents: partCents,
    occurredAtISO: addMonthsToISO(params.startOccurredAtISO, idx),
    installment: {
      total: params.installmentCount,
      current: idx + 1,
      groupId,
    },
    createdAt: params.base.createdAt ?? now,
    updatedAt: params.base.updatedAt ?? now,
  }));
}

/**
 * Installment expansion engine for ledger/P&L calculations:
 * - Already-materialized installment groups (where multiple sibling rows share groupId) are returned as-is (NEVER double-counted).
 * - A single unexpanded anchor row (where installment.total > 1 and only 1 row exists for its groupId)
 *   is expanded into `total` monthly virtual entries splitting `amountCents` evenly in integer cents,
 *   so the purchase month only counts installment 1/N instead of inflating the full total.
 */
export function expandInstallments(transactions: Transaction[]): Transaction[] {
  const groupCounts = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.installment && tx.installment.total > 1 && tx.installment.groupId) {
      groupCounts.set(
        tx.installment.groupId,
        (groupCounts.get(tx.installment.groupId) ?? 0) + 1
      );
    }
  }

  const expanded: Transaction[] = [];
  for (const tx of transactions) {
    const inst = tx.installment;
    if (
      inst &&
      inst.total > 1 &&
      inst.groupId &&
      groupCounts.get(inst.groupId) === 1 &&
      inst.current === 0
    ) {
      const parts = splitAmountCentsEvenly(tx.amountCents, inst.total);
      for (let i = 0; i < inst.total; i += 1) {
        expanded.push({
          ...tx,
          id: `${tx.id}__v${i + 1}`,
          amountCents: parts[i],
          occurredAtISO: addMonthsToISO(tx.occurredAtISO, i),
          installment: {
            total: inst.total,
            current: i + 1,
            groupId: inst.groupId,
          },
        });
      }
    } else {
      expanded.push(tx);
    }
  }

  return expanded;
}

/**
 * Computes detailed real-time balance breakdown for each account:
 * currentBalanceCents = initialBalanceCents + 收入 - 支出 + 轉入 - 轉出 (含手續費)
 */
export function computeAccountBalanceBreakdowns(
  accounts: Account[],
  transactions: Transaction[]
): AccountBalanceBreakdown[] {
  const ledger = expandInstallments(transactions);
  const map = new Map<string, AccountBalanceBreakdown>();

  for (const acct of accounts) {
    map.set(acct.id, {
      accountId: acct.id,
      accountName: acct.name,
      initialBalanceCents: acct.initialBalanceCents,
      incomeCents: 0,
      expenseCents: 0,
      transferInCents: 0,
      transferOutCents: 0,
      currentBalanceCents: acct.initialBalanceCents,
    });
  }

  for (const tx of ledger) {
    if (tx.type === 'income') {
      const row = map.get(tx.accountId);
      if (row) {
        row.incomeCents = safeAddCents(row.incomeCents, tx.amountCents);
        row.currentBalanceCents = safeAddCents(row.currentBalanceCents, tx.amountCents);
      }
    } else if (tx.type === 'expense') {
      const row = map.get(tx.accountId);
      if (row) {
        row.expenseCents = safeAddCents(row.expenseCents, tx.amountCents);
        row.currentBalanceCents = safeSubCents(row.currentBalanceCents, tx.amountCents);
      }
    } else if (tx.type === 'transfer') {
      const fee = tx.feeCents ?? 0;
      const outTotal = safeAddCents(tx.amountCents, fee);
      const src = map.get(tx.accountId);
      if (src) {
        src.transferOutCents = safeAddCents(src.transferOutCents, outTotal);
        src.currentBalanceCents = safeSubCents(src.currentBalanceCents, outTotal);
      }
      if (tx.toAccountId) {
        const dst = map.get(tx.toAccountId);
        if (dst) {
          dst.transferInCents = safeAddCents(dst.transferInCents, tx.amountCents);
          dst.currentBalanceCents = safeAddCents(dst.currentBalanceCents, tx.amountCents);
        }
      }
    }
  }

  return accounts.map((acct) => map.get(acct.id)!);
}

export function computeAccountBalances(
  accounts: Account[],
  transactions: Transaction[]
): Record<string, number> {
  const balances: Record<string, number> = {};
  for (const row of computeAccountBalanceBreakdowns(accounts, transactions)) {
    balances[row.accountId] = row.currentBalanceCents;
  }
  return balances;
}

/**
 * Computes Profit & Loss for a specific month ("YYYY-MM").
 * Strictly includes ONLY expense and income (plus optional transfer fee);
 * transfer principal is ALWAYS excluded from P&L.
 */
export function computeMonthProfitLoss(
  monthKey: string,
  transactions: Transaction[]
): MonthProfitLoss {
  const ledger = expandInstallments(transactions);
  let incomeCents = 0;
  let expenseTransactionsCents = 0;
  let transferFeeCents = 0;
  let excludedTransferCents = 0;
  let transferCount = 0;

  for (const tx of ledger) {
    if (!tx.occurredAtISO.startsWith(monthKey)) continue;

    if (tx.type === 'income') {
      incomeCents = safeAddCents(incomeCents, tx.amountCents);
    } else if (tx.type === 'expense') {
      expenseTransactionsCents = safeAddCents(expenseTransactionsCents, tx.amountCents);
    } else if (tx.type === 'transfer') {
      transferCount += 1;
      excludedTransferCents = safeAddCents(excludedTransferCents, tx.amountCents);
      const fee = tx.feeCents ?? 0;
      if (fee > 0) {
        transferFeeCents = safeAddCents(transferFeeCents, fee);
      }
    }
  }

  const expenseCents = safeAddCents(expenseTransactionsCents, transferFeeCents);
  const netCents = safeSubCents(incomeCents, expenseCents);

  return {
    monthKey,
    incomeCents,
    expenseTransactionsCents,
    transferFeeCents,
    expenseCents,
    netCents,
    excludedTransferCents,
    transferCount,
  };
}

export function computeMonthlySummary(
  month: string,
  transactions: Transaction[],
  categories: Category[]
): MonthlySummary {
  const ledger = expandInstallments(transactions);
  const pnl = computeMonthProfitLoss(month, ledger);
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  let transactionCount = 0;
  const expenseBuckets = new Map<string, { totalCents: number; count: number }>();
  const incomeBuckets = new Map<string, { totalCents: number; count: number }>();

  for (const tx of ledger) {
    if (!tx.occurredAtISO.startsWith(month)) continue;
    transactionCount += 1;

    if (tx.type === 'income') {
      const catId = tx.categoryId ?? 'uncategorized-income';
      const prev = incomeBuckets.get(catId) ?? { totalCents: 0, count: 0 };
      incomeBuckets.set(catId, {
        totalCents: safeAddCents(prev.totalCents, tx.amountCents),
        count: prev.count + 1,
      });
    } else if (tx.type === 'expense') {
      const catId = tx.categoryId ?? 'uncategorized-expense';
      const prev = expenseBuckets.get(catId) ?? { totalCents: 0, count: 0 };
      expenseBuckets.set(catId, {
        totalCents: safeAddCents(prev.totalCents, tx.amountCents),
        count: prev.count + 1,
      });
    } else if (tx.type === 'transfer' && (tx.feeCents ?? 0) > 0) {
      const prev = expenseBuckets.get('__transfer_fee__') ?? { totalCents: 0, count: 0 };
      expenseBuckets.set('__transfer_fee__', {
        totalCents: safeAddCents(prev.totalCents, tx.feeCents ?? 0),
        count: prev.count + 1,
      });
    }
  }

  const buildBreakdown = (
    buckets: Map<string, { totalCents: number; count: number }>,
    denominatorCents: number,
    fallbackLabel: string
  ): CategoryBreakdownItem[] => {
    const items: CategoryBreakdownItem[] = [];
    for (const [categoryId, info] of buckets.entries()) {
      const categoryName =
        categoryId === '__transfer_fee__'
          ? '轉帳手續費'
          : categoryMap.get(categoryId) ?? fallbackLabel;
      const basisPoints =
        denominatorCents > 0 ? Math.round((info.totalCents * 10000) / denominatorCents) : 0;
      items.push({
        categoryId,
        categoryName,
        totalCents: info.totalCents,
        count: info.count,
        basisPoints,
      });
    }
    return items.sort((a, b) => b.totalCents - a.totalCents);
  };

  return {
    month,
    incomeCents: pnl.incomeCents,
    expenseTransactionsCents: pnl.expenseTransactionsCents,
    transferFeeCents: pnl.transferFeeCents,
    totalExpenseCents: pnl.expenseCents,
    netProfitLossCents: pnl.netCents,
    transferPrincipalCents: pnl.excludedTransferCents,
    transactionCount,
    transferCount: pnl.transferCount,
    expenseByCategory: buildBreakdown(expenseBuckets, pnl.expenseCents, '未分類支出'),
    incomeByCategory: buildBreakdown(incomeBuckets, pnl.incomeCents, '未分類收入'),
  };
}

export function groupTransactionsByDate(transactions: Transaction[]): DailySummary[] {
  const sorted = [...transactions].sort((a, b) => {
    const da = extractDateKey(a.occurredAtISO);
    const db = extractDateKey(b.occurredAtISO);
    if (da !== db) return db.localeCompare(da);
    return b.occurredAtISO.localeCompare(a.occurredAtISO);
  });

  const groups: DailySummary[] = [];
  let current: DailySummary | null = null;

  for (const tx of sorted) {
    const dateKey = extractDateKey(tx.occurredAtISO);
    if (!current || current.date !== dateKey) {
      current = {
        date: dateKey,
        incomeCents: 0,
        expenseCents: 0,
        transferFeeCents: 0,
        transferPrincipalCents: 0,
        transactions: [],
      };
      groups.push(current);
    }

    current.transactions.push(tx);
    if (tx.type === 'income') {
      current.incomeCents = safeAddCents(current.incomeCents, tx.amountCents);
    } else if (tx.type === 'expense') {
      current.expenseCents = safeAddCents(current.expenseCents, tx.amountCents);
    } else if (tx.type === 'transfer') {
      current.transferPrincipalCents = safeAddCents(current.transferPrincipalCents, tx.amountCents);
      const fee = tx.feeCents ?? 0;
      if (fee > 0) {
        current.transferFeeCents = safeAddCents(current.transferFeeCents, fee);
      }
    }
  }

  return groups;
}

export function computeSixMonthTrend(
  endMonth: string,
  transactions: Transaction[]
): TrendMonthPoint[] {
  const ledger = expandInstallments(transactions);
  const points: TrendMonthPoint[] = [];
  for (let offset = -5; offset <= 0; offset += 1) {
    const m = shiftMonth(endMonth, offset);
    const pnl = computeMonthProfitLoss(m, ledger);
    points.push({
      month: m,
      shortLabel: formatShortMonthLabel(m),
      incomeCents: pnl.incomeCents,
      expenseCents: pnl.expenseCents,
      netCents: pnl.netCents,
    });
  }
  return points;
}

export function computeNetAssetsCents(
  accounts: Account[],
  balances: Record<string, number>
): number {
  let total = 0;
  for (const account of accounts) {
    if (account.isArchived) continue;
    total = safeAddCents(total, balances[account.id] ?? 0);
  }
  return total;
}

/** Calculates per-category monthly budget progress honoring BudgetRule rollover. */
export function computeBudgetProgress(
  monthKey: string,
  categories: Category[],
  transactions: Transaction[],
  budgetRules: BudgetRule[]
): BudgetProgressItem[] {
  const ledger = expandInstallments(transactions);
  const prevMonthKey = shiftMonth(monthKey, -1);

  const spentMap = (mk: string) => {
    const map = new Map<string, number>();
    for (const tx of ledger) {
      if (tx.type !== 'expense' || !tx.categoryId) continue;
      if (!tx.occurredAtISO.startsWith(mk)) continue;
      map.set(tx.categoryId, safeAddCents(map.get(tx.categoryId) ?? 0, tx.amountCents));
    }
    return map;
  };

  const currSpent = spentMap(monthKey);
  const prevSpent = spentMap(prevMonthKey);

  return categories
    .filter((c) => c.kind === 'expense' && !c.isArchived)
    .map((cat) => {
      const rule = budgetRules.find((r) => r.monthKey === monthKey && r.categoryId === cat.id);
      const prevRule = budgetRules.find(
        (r) => r.monthKey === prevMonthKey && r.categoryId === cat.id
      );
      const limitCents = rule?.limitCents ?? cat.monthlyBudgetCents;
      const rollover = rule?.rollover ?? false;

      let rolloverFromPrevCents = 0;
      if (rollover) {
        const prevLimit = prevRule?.limitCents ?? cat.monthlyBudgetCents;
        const diff = safeSubCents(prevLimit, prevSpent.get(cat.id) ?? 0);
        rolloverFromPrevCents = Math.max(0, diff);
      }

      const effectiveLimitCents = safeAddCents(limitCents, rolloverFromPrevCents);
      const spentCents = currSpent.get(cat.id) ?? 0;
      const remainingCents = safeSubCents(effectiveLimitCents, spentCents);

      return {
        categoryId: cat.id,
        categoryName: cat.name,
        limitCents,
        rolloverFromPrevCents,
        effectiveLimitCents,
        spentCents,
        remainingCents,
        rollover,
      };
    })
    .filter((item) => item.effectiveLimitCents > 0 || item.spentCents > 0);
}
