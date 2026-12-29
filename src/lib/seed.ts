import {
  Account,
  AppSettings,
  BudgetRule,
  CURRENT_SCHEMA_VERSION,
  Category,
  CurrencyCode,
  Transaction,
} from '../types';
import { addMonthsToISO, getCurrentMonthString, getTodayDateString, shiftMonth } from './accounting';
import { splitAmountCentsEvenly } from './money';

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildDefaultAccounts(
  currency: CurrencyCode = 'TWD',
  now = new Date().toISOString()
): Account[] {
  return [
    {
      id: 'acct_cash',
      name: '現金',
      type: 'cash',
      initialBalanceCents: 350000, // 3,500.00
      currency,
      isArchived: false,
      sortOrder: 0,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acct_bank',
      name: '主要銀行',
      type: 'bank',
      initialBalanceCents: 6850000, // 68,500.00
      currency,
      isArchived: false,
      sortOrder: 1,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acct_ewallet',
      name: '悠遊卡 / 行動支付',
      type: 'ewallet',
      initialBalanceCents: 82000, // 820.00
      currency,
      isArchived: false,
      sortOrder: 2,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'acct_card',
      name: '信用卡',
      type: 'card',
      initialBalanceCents: 0,
      currency,
      isArchived: false,
      sortOrder: 3,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function buildDefaultCategories(now = new Date().toISOString()): Category[] {
  const expensePresets = [
    { name: '餐飲', icon: 'utensils', color: '#B33A3A', budget: 1200000 },
    { name: '交通', icon: 'train', color: '#334155', budget: 300000 },
    { name: '日用品', icon: 'shopping-bag', color: '#0F5C4D', budget: 500000 },
    { name: '居住與帳單', icon: 'home', color: '#475569', budget: 1600000 },
    { name: '娛樂', icon: 'gamepad', color: '#7C3AED', budget: 400000 },
    { name: '醫療健康', icon: 'heart-pulse', color: '#0D9488', budget: 200000 },
    { name: '學習', icon: 'book', color: '#2563EB', budget: 300000 },
  ];

  const incomePresets = [
    { name: '薪資', icon: 'briefcase', color: '#0F5C4D' },
    { name: '獎金', icon: 'gift', color: '#0D6E5C' },
    { name: '投資收益', icon: 'trending-up', color: '#0F766E' },
    { name: '其他收入', icon: 'plus-circle', color: '#475569' },
  ];

  const expenses: Category[] = expensePresets.map((p, idx) => ({
    id: `cat_exp_${idx + 1}`,
    name: p.name,
    kind: 'expense',
    icon: p.icon,
    color: p.color,
    monthlyBudgetCents: p.budget,
    isArchived: false,
    sortOrder: idx,
    createdAt: now,
    updatedAt: now,
  }));

  const incomes: Category[] = incomePresets.map((p, idx) => ({
    id: `cat_inc_${idx + 1}`,
    name: p.name,
    kind: 'income',
    icon: p.icon,
    color: p.color,
    monthlyBudgetCents: 0,
    isArchived: false,
    sortOrder: idx,
    createdAt: now,
    updatedAt: now,
  }));

  return [...expenses, ...incomes];
}

export function buildDefaultBudgetRules(): BudgetRule[] {
  const monthKey = getCurrentMonthString();
  return [
    {
      id: `br_${monthKey}_cat_exp_1`,
      monthKey,
      categoryId: 'cat_exp_1',
      limitCents: 1200000,
      rollover: false,
    },
    {
      id: `br_${monthKey}_cat_exp_3`,
      monthKey,
      categoryId: 'cat_exp_3',
      limitCents: 500000,
      rollover: true,
    },
  ];
}

function clampDayISO(monthStr: string, day: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const maxDay = new Date(y, m, 0).getDate();
  const safeDay = Math.min(Math.max(1, day), maxDay);
  return `${monthStr}-${String(safeDay).padStart(2, '0')}T12:00:00.000Z`;
}

export function buildSampleTransactions(now = new Date().toISOString()): Transaction[] {
  const today = getTodayDateString();
  const currentMonth = today.slice(0, 7);
  const currentDay = Number(today.slice(8, 10));
  const prevMonth = shiftMonth(currentMonth, -1);

  const dISO = (offsetFromToday: number): string => {
    const day = Math.max(1, currentDay - offsetFromToday);
    return clampDayISO(currentMonth, day);
  };

  // Sample 3-period installment: NT$10,000 -> 333334 + 333333 + 333333 = 1000000 cents exact.
  const installmentParts = splitAmountCentsEvenly(1000000, 3);
  const installmentStartISO = clampDayISO(currentMonth, 10);
  const installmentGroupId = 'inst_sample_appliance';

  const installmentRows: Transaction[] = installmentParts.map((cents, idx) => ({
    id: `tx_sample_inst_${idx + 1}`,
    type: 'expense',
    amountCents: cents,
    feeCents: 0,
    occurredAtISO: addMonthsToISO(installmentStartISO, idx),
    accountId: 'acct_card',
    categoryId: 'cat_exp_3',
    note: `家電分期 3 期（範例 ${idx + 1}/3）`,
    tags: ['分期', '範例'],
    installment: {
      total: 3,
      current: idx + 1,
      groupId: installmentGroupId,
    },
    createdAt: now,
    updatedAt: now,
  }));

  return [
    {
      id: 'tx_sample_1',
      type: 'income',
      amountCents: 5200000, // 52,000.00
      feeCents: 0,
      occurredAtISO: clampDayISO(currentMonth, 5),
      accountId: 'acct_bank',
      categoryId: 'cat_inc_1',
      note: '本月薪資（範例）',
      tags: ['固定收入', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_2',
      type: 'expense',
      amountCents: 1450000, // 14,500.00
      feeCents: 0,
      occurredAtISO: clampDayISO(currentMonth, 6),
      accountId: 'acct_bank',
      categoryId: 'cat_exp_4',
      note: '房租（範例）',
      tags: ['固定支出', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_3',
      type: 'transfer',
      amountCents: 150000, // 1,500.00 — excluded from P&L
      feeCents: 0,
      occurredAtISO: dISO(3),
      accountId: 'acct_bank',
      toAccountId: 'acct_ewallet',
      note: '悠遊卡自動加值（範例）',
      tags: ['儲值', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_4',
      type: 'expense',
      amountCents: 18500, // 185.00
      feeCents: 0,
      occurredAtISO: dISO(2),
      accountId: 'acct_cash',
      categoryId: 'cat_exp_1',
      note: '午餐便當與飲品（範例）',
      tags: ['午餐', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_5',
      type: 'expense',
      amountCents: 42550, // 425.50
      feeCents: 0,
      occurredAtISO: dISO(1),
      accountId: 'acct_card',
      categoryId: 'cat_exp_3',
      note: '超市生鮮採買（範例）',
      tags: ['採買', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_6',
      type: 'expense',
      amountCents: 3500, // 35.00
      feeCents: 0,
      occurredAtISO: `${today}T08:45:00.000Z`,
      accountId: 'acct_ewallet',
      categoryId: 'cat_exp_2',
      note: '捷運通勤（範例）',
      tags: ['通勤', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_7',
      type: 'transfer',
      amountCents: 1000000, // 10,000.00 — excluded from P&L
      feeCents: 1500, // 15.00 fee — counted in expense
      occurredAtISO: dISO(4),
      accountId: 'acct_bank',
      toAccountId: 'acct_cash',
      note: '跨行提領現金（範例）',
      tags: ['領現', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    ...installmentRows,
    {
      id: 'tx_sample_8',
      type: 'income',
      amountCents: 5150000, // 51,500.00
      feeCents: 0,
      occurredAtISO: clampDayISO(prevMonth, 5),
      accountId: 'acct_bank',
      categoryId: 'cat_inc_1',
      note: '上月薪資（範例）',
      tags: ['固定收入', '範例'],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'tx_sample_9',
      type: 'expense',
      amountCents: 2480000, // 24,800.00
      feeCents: 0,
      occurredAtISO: clampDayISO(prevMonth, 12),
      accountId: 'acct_bank',
      categoryId: 'cat_exp_4',
      note: '上月房租與生活支出（範例）',
      tags: ['範例'],
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export const DEFAULT_SETTINGS: AppSettings = {
  currency: 'TWD',
  hideZeroDecimals: true,
  seeded: false,
  schemaVersion: CURRENT_SCHEMA_VERSION,
};
