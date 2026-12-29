import { Account, BudgetRule, Category, Transaction } from '../types';
import {
  expandInstallments,
  extractDateKey,
  getTodayDateString,
  shiftMonth,
} from './accounting';
import { safeAddCents, safeSubCents } from './money';

export type BudgetBurnStatus =
  | 'no-budget'
  | 'over'
  | 'ahead'
  | 'on-track'
  | 'past-ok'
  | 'future';

export interface DetailedBudgetItem {
  categoryId: string;
  categoryName: string;
  color: string;
  ruleId?: string;
  /** Base limit set for this month (from BudgetRule or category.monthlyBudgetCents) */
  baseLimitCents: number;
  rollover: boolean;
  /** Unused positive remainder rolled over from the previous month when rollover is enabled */
  rolloverFromPrevCents: number;
  /** baseLimitCents + rolloverFromPrevCents */
  effectiveLimitCents: number;
  spentCents: number;
  /** effectiveLimitCents - spentCents (may be negative when overspent) */
  remainingCents: number;
  /** Integer basis points (10000 = 100.00%); null when effectiveLimitCents === 0 */
  burnRateBp: number | null;
  /** Integer cents available per remaining day; null if past month or no budget */
  dailyAvailableCents: number | null;
  status: BudgetBurnStatus;
}

export interface MonthBudgetOverview {
  monthKey: string;
  daysInMonth: number;
  elapsedDays: number;
  remainingDays: number;
  /** Integer basis points (0..10000) representing calendar progress through the month */
  timeProgressBp: number;
  isCurrentMonth: boolean;
  isPastMonth: boolean;
  isFutureMonth: boolean;
  totalBaseLimitCents: number;
  totalRolloverCents: number;
  totalEffectiveLimitCents: number;
  totalSpentCents: number;
  totalRemainingCents: number;
  /** null when totalEffectiveLimitCents === 0 */
  totalBurnRateBp: number | null;
  totalDailyAvailableCents: number | null;
  items: DetailedBudgetItem[];
}

export interface DailySeriesPoint {
  day: number;
  dateKey: string;
  incomeCents: number;
  expenseCents: number;
  netCents: number;
}

export interface CashflowMetrics {
  monthKey: string;
  incomeCents: number;
  expenseCents: number;
  netInflowCents: number;
  excludedTransferCents: number;
  /** Basis points (expense / income * 10000); null when incomeCents === 0 */
  expenseToIncomeBp: number | null;
  /** Basis points ((income - expense) / income * 10000); null when incomeCents === 0 */
  savingsRateBp: number | null;
}

export interface AccountStructureItem {
  accountId: string;
  name: string;
  type: Account['type'];
  balanceCents: number;
  isLiability: boolean;
  /** Share of total assets (for positive) or total liabilities (for negative), in basis points; null if denominator === 0 */
  shareBp: number | null;
}

export interface AccountStructureSummary {
  totalAssetsCents: number;
  totalLiabilitiesCents: number;
  /** Absolute value of unpaid credit card balances (cards with negative balance) */
  cardPendingCents: number;
  netAssetsCents: number;
  /** cardPendingCents / totalAssetsCents in basis points; null if totalAssetsCents === 0 */
  cardToAssetsBp: number | null;
  /** totalLiabilitiesCents / totalAssetsCents in basis points; null if totalAssetsCents === 0 */
  liabilityToAssetsBp: number | null;
  assetItems: AccountStructureItem[];
  liabilityItems: AccountStructureItem[];
}

export interface CategoryShareItem {
  categoryId: string;
  categoryName: string;
  color: string;
  totalCents: number;
  count: number;
  /** Basis points of total expense; null when denominator is 0 */
  shareBp: number | null;
}

export function getDaysInMonth(monthKey: string): number {
  const [yStr, mStr] = monthKey.split('-');
  return new Date(Number(yStr), Number(mStr), 0).getDate();
}

export function formatBpPercent(bp: number | null, decimals = 1): string {
  if (bp === null || !Number.isFinite(bp)) return '—';
  const sign = bp < 0 ? '−' : '';
  const abs = Math.abs(bp);
  const whole = Math.floor(abs / 100);
  if (decimals <= 0) return `${sign}${whole}%`;
  const dec = Math.floor((abs % 100) / 10);
  return `${sign}${whole}.${dec}%`;
}

export function computeMonthTimeProgress(monthKey: string, todayStr = getTodayDateString()) {
  const daysInMonth = getDaysInMonth(monthKey);
  const todayMonth = todayStr.slice(0, 7);
  const isCurrentMonth = monthKey === todayMonth;
  const isPastMonth = monthKey < todayMonth;
  const isFutureMonth = monthKey > todayMonth;

  let elapsedDays = daysInMonth;
  let remainingDays = 0;

  if (isCurrentMonth) {
    const todayDay = Math.min(daysInMonth, Math.max(1, Number(todayStr.slice(8, 10))));
    elapsedDays = todayDay;
    remainingDays = daysInMonth - todayDay + 1; // Includes today
  } else if (isFutureMonth) {
    elapsedDays = 0;
    remainingDays = daysInMonth;
  }

  const timeProgressBp = daysInMonth > 0 ? Math.round((elapsedDays * 10000) / daysInMonth) : 0;

  return {
    daysInMonth,
    elapsedDays,
    remainingDays,
    timeProgressBp,
    isCurrentMonth,
    isPastMonth,
    isFutureMonth,
  };
}

/**
 * Computes full monthly budget status with optional rollover from previous month,
 * exact Burn Rate vs calendar time progress, and remaining daily allowance.
 * Safely guards all divide-by-zero cases (no budget / past month).
 */
export function computeMonthBudgetOverview(
  monthKey: string,
  categories: Category[],
  transactions: Transaction[],
  budgetRules: BudgetRule[],
  todayStr = getTodayDateString()
): MonthBudgetOverview {
  const ledger = expandInstallments(transactions);
  const prevMonthKey = shiftMonth(monthKey, -1);
  const time = computeMonthTimeProgress(monthKey, todayStr);

  const sumExpenseByCategory = (targetMonth: string): Map<string, number> => {
    const map = new Map<string, number>();
    for (const tx of ledger) {
      if (tx.type !== 'expense' || !tx.categoryId) continue;
      if (!tx.occurredAtISO.startsWith(targetMonth)) continue;
      map.set(tx.categoryId, safeAddCents(map.get(tx.categoryId) ?? 0, tx.amountCents));
    }
    return map;
  };

  const currSpentMap = sumExpenseByCategory(monthKey);
  const prevSpentMap = sumExpenseByCategory(prevMonthKey);

  const expenseCategories = categories.filter((c) => c.kind === 'expense' && !c.isArchived);

  let totalBaseLimitCents = 0;
  let totalRolloverCents = 0;
  let totalEffectiveLimitCents = 0;
  let totalSpentCents = 0;

  const items: DetailedBudgetItem[] = expenseCategories.map((cat) => {
    const rule = budgetRules.find((r) => r.monthKey === monthKey && r.categoryId === cat.id);
    const prevRule = budgetRules.find(
      (r) => r.monthKey === prevMonthKey && r.categoryId === cat.id
    );

    const baseLimitCents = rule ? rule.limitCents : cat.monthlyBudgetCents;
    const rollover = rule ? rule.rollover : false;

    let rolloverFromPrevCents = 0;
    if (rollover) {
      const prevLimit = prevRule ? prevRule.limitCents : cat.monthlyBudgetCents;
      const prevRemaining = safeSubCents(prevLimit, prevSpentMap.get(cat.id) ?? 0);
      rolloverFromPrevCents = Math.max(0, prevRemaining);
    }

    const effectiveLimitCents = safeAddCents(baseLimitCents, rolloverFromPrevCents);
    const spentCents = currSpentMap.get(cat.id) ?? 0;
    const remainingCents = safeSubCents(effectiveLimitCents, spentCents);

    const burnRateBp =
      effectiveLimitCents > 0
        ? Math.round((spentCents * 10000) / effectiveLimitCents)
        : null;

    let dailyAvailableCents: number | null = null;
    if (effectiveLimitCents > 0 && time.remainingDays > 0) {
      dailyAvailableCents =
        remainingCents > 0 ? Math.floor(remainingCents / time.remainingDays) : 0;
    }

    let status: BudgetBurnStatus = 'on-track';
    if (effectiveLimitCents <= 0) {
      status = 'no-budget';
    } else if (spentCents > effectiveLimitCents) {
      status = 'over';
    } else if (time.isPastMonth) {
      status = 'past-ok';
    } else if (time.isFutureMonth) {
      status = 'future';
    } else if (burnRateBp !== null && burnRateBp > time.timeProgressBp) {
      status = 'ahead';
    }

    totalBaseLimitCents = safeAddCents(totalBaseLimitCents, baseLimitCents);
    totalRolloverCents = safeAddCents(totalRolloverCents, rolloverFromPrevCents);
    totalEffectiveLimitCents = safeAddCents(totalEffectiveLimitCents, effectiveLimitCents);
    totalSpentCents = safeAddCents(totalSpentCents, spentCents);

    return {
      categoryId: cat.id,
      categoryName: cat.name,
      color: cat.color || '#475569',
      ruleId: rule?.id,
      baseLimitCents,
      rollover,
      rolloverFromPrevCents,
      effectiveLimitCents,
      spentCents,
      remainingCents,
      burnRateBp,
      dailyAvailableCents,
      status,
    };
  });

  // Sort: budgeted/overspent/active first, then unbudgeted
  items.sort((a, b) => {
    const aActive = a.effectiveLimitCents > 0 || a.spentCents > 0 ? 1 : 0;
    const bActive = b.effectiveLimitCents > 0 || b.spentCents > 0 ? 1 : 0;
    if (bActive !== aActive) return bActive - aActive;
    if (b.spentCents !== a.spentCents) return b.spentCents - a.spentCents;
    return b.effectiveLimitCents - a.effectiveLimitCents;
  });

  const totalRemainingCents = safeSubCents(totalEffectiveLimitCents, totalSpentCents);
  const totalBurnRateBp =
    totalEffectiveLimitCents > 0
      ? Math.round((totalSpentCents * 10000) / totalEffectiveLimitCents)
      : null;

  const totalDailyAvailableCents =
    totalEffectiveLimitCents > 0 && time.remainingDays > 0
      ? totalRemainingCents > 0
        ? Math.floor(totalRemainingCents / time.remainingDays)
        : 0
      : null;

  return {
    monthKey,
    ...time,
    totalBaseLimitCents,
    totalRolloverCents,
    totalEffectiveLimitCents,
    totalSpentCents,
    totalRemainingCents,
    totalBurnRateBp,
    totalDailyAvailableCents,
    items,
  };
}

/** Daily income vs expense series for every day of `monthKey` (excluding transfer principal). */
export function computeDailySeries(
  monthKey: string,
  transactions: Transaction[]
): DailySeriesPoint[] {
  const ledger = expandInstallments(transactions);
  const daysInMonth = getDaysInMonth(monthKey);
  const points: DailySeriesPoint[] = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const dateKey = `${monthKey}-${String(day).padStart(2, '0')}`;
    return { day, dateKey, incomeCents: 0, expenseCents: 0, netCents: 0 };
  });

  for (const tx of ledger) {
    if (!tx.occurredAtISO.startsWith(monthKey)) continue;
    const dayNum = Number(extractDateKey(tx.occurredAtISO).slice(8, 10));
    const idx = dayNum - 1;
    if (idx < 0 || idx >= daysInMonth) continue;

    if (tx.type === 'income') {
      points[idx].incomeCents = safeAddCents(points[idx].incomeCents, tx.amountCents);
    } else if (tx.type === 'expense') {
      points[idx].expenseCents = safeAddCents(points[idx].expenseCents, tx.amountCents);
    } else if (tx.type === 'transfer' && (tx.feeCents ?? 0) > 0) {
      points[idx].expenseCents = safeAddCents(points[idx].expenseCents, tx.feeCents ?? 0);
    }
  }

  for (const pt of points) {
    pt.netCents = safeSubCents(pt.incomeCents, pt.expenseCents);
  }

  return points;
}

/** Cashflow & savings ratio metrics with safe zero-income handling. */
export function computeCashflowMetrics(
  monthKey: string,
  transactions: Transaction[]
): CashflowMetrics {
  const ledger = expandInstallments(transactions);
  let incomeCents = 0;
  let expenseCents = 0;
  let excludedTransferCents = 0;

  for (const tx of ledger) {
    if (!tx.occurredAtISO.startsWith(monthKey)) continue;
    if (tx.type === 'income') {
      incomeCents = safeAddCents(incomeCents, tx.amountCents);
    } else if (tx.type === 'expense') {
      expenseCents = safeAddCents(expenseCents, tx.amountCents);
    } else if (tx.type === 'transfer') {
      excludedTransferCents = safeAddCents(excludedTransferCents, tx.amountCents);
      if ((tx.feeCents ?? 0) > 0) {
        expenseCents = safeAddCents(expenseCents, tx.feeCents ?? 0);
      }
    }
  }

  const netInflowCents = safeSubCents(incomeCents, expenseCents);
  const expenseToIncomeBp =
    incomeCents > 0 ? Math.round((expenseCents * 10000) / incomeCents) : null;
  const savingsRateBp =
    incomeCents > 0 ? Math.round((netInflowCents * 10000) / incomeCents) : null;

  return {
    monthKey,
    incomeCents,
    expenseCents,
    netInflowCents,
    excludedTransferCents,
    expenseToIncomeBp,
    savingsRateBp,
  };
}

/** Account asset & liability structure with unpaid credit card share. */
export function computeAccountStructure(
  accounts: Account[],
  balances: Record<string, number>
): AccountStructureSummary {
  const active = accounts.filter((a) => !a.isArchived);
  let totalAssetsCents = 0;
  let totalLiabilitiesCents = 0;
  let cardPendingCents = 0;

  const rawAssets: Array<{ acct: Account; balanceCents: number }> = [];
  const rawLiabilities: Array<{ acct: Account; balanceCents: number }> = [];

  for (const acct of active) {
    const bal = balances[acct.id] ?? acct.initialBalanceCents;
    if (bal < 0) {
      const absDebt = Math.abs(bal);
      totalLiabilitiesCents = safeAddCents(totalLiabilitiesCents, absDebt);
      if (acct.type === 'card') {
        cardPendingCents = safeAddCents(cardPendingCents, absDebt);
      }
      rawLiabilities.push({ acct, balanceCents: bal });
    } else {
      totalAssetsCents = safeAddCents(totalAssetsCents, bal);
      rawAssets.push({ acct, balanceCents: bal });
    }
  }

  rawAssets.sort((a, b) => b.balanceCents - a.balanceCents);
  rawLiabilities.sort((a, b) => a.balanceCents - b.balanceCents);

  const assetItems: AccountStructureItem[] = rawAssets.map(({ acct, balanceCents }) => ({
    accountId: acct.id,
    name: acct.name,
    type: acct.type,
    balanceCents,
    isLiability: false,
    shareBp: totalAssetsCents > 0 ? Math.round((balanceCents * 10000) / totalAssetsCents) : null,
  }));

  const liabilityItems: AccountStructureItem[] = rawLiabilities.map(({ acct, balanceCents }) => ({
    accountId: acct.id,
    name: acct.name,
    type: acct.type,
    balanceCents,
    isLiability: true,
    shareBp:
      totalLiabilitiesCents > 0
        ? Math.round((Math.abs(balanceCents) * 10000) / totalLiabilitiesCents)
        : null,
  }));

  return {
    totalAssetsCents,
    totalLiabilitiesCents,
    cardPendingCents,
    netAssetsCents: safeSubCents(totalAssetsCents, totalLiabilitiesCents),
    cardToAssetsBp:
      totalAssetsCents > 0 ? Math.round((cardPendingCents * 10000) / totalAssetsCents) : null,
    liabilityToAssetsBp:
      totalAssetsCents > 0 ? Math.round((totalLiabilitiesCents * 10000) / totalAssetsCents) : null,
    assetItems,
    liabilityItems,
  };
}

const CHART_PALETTE = [
  '#0F5C4D',
  '#B33A3A',
  '#334155',
  '#2563EB',
  '#B45309',
  '#6D28D9',
  '#0E7490',
  '#64748B',
];

/** Expense category share list for the donut chart with deterministic accessible colors. */
export function computeExpenseCategoryShares(
  monthKey: string,
  transactions: Transaction[],
  categories: Category[]
): { totalExpenseCents: number; items: CategoryShareItem[] } {
  const ledger = expandInstallments(transactions);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const buckets = new Map<string, { totalCents: number; count: number }>();
  let totalExpenseCents = 0;

  for (const tx of ledger) {
    if (!tx.occurredAtISO.startsWith(monthKey)) continue;
    if (tx.type === 'expense') {
      totalExpenseCents = safeAddCents(totalExpenseCents, tx.amountCents);
      const id = tx.categoryId ?? 'uncategorized';
      const prev = buckets.get(id) ?? { totalCents: 0, count: 0 };
      buckets.set(id, {
        totalCents: safeAddCents(prev.totalCents, tx.amountCents),
        count: prev.count + 1,
      });
    } else if (tx.type === 'transfer' && (tx.feeCents ?? 0) > 0) {
      const fee = tx.feeCents ?? 0;
      totalExpenseCents = safeAddCents(totalExpenseCents, fee);
      const prev = buckets.get('__transfer_fee__') ?? { totalCents: 0, count: 0 };
      buckets.set('__transfer_fee__', {
        totalCents: safeAddCents(prev.totalCents, fee),
        count: prev.count + 1,
      });
    }
  }

  const sorted = Array.from(buckets.entries()).sort((a, b) => b[1].totalCents - a[1].totalCents);

  const items: CategoryShareItem[] = sorted.map(([categoryId, info], idx) => {
    const cat = catMap.get(categoryId);
    const categoryName =
      categoryId === '__transfer_fee__'
        ? '轉帳手續費'
        : cat?.name ?? '未分類支出';
    return {
      categoryId,
      categoryName,
      color: CHART_PALETTE[idx % CHART_PALETTE.length],
      totalCents: info.totalCents,
      count: info.count,
      shareBp:
        totalExpenseCents > 0
          ? Math.round((info.totalCents * 10000) / totalExpenseCents)
          : null,
    };
  });

  return { totalExpenseCents, items };
}
