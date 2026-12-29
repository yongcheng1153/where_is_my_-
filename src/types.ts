export type CurrencyCode = 'TWD' | 'HKD' | 'USD' | 'CNY' | 'JPY' | 'EUR';

export interface CurrencyConfig {
  code: CurrencyCode;
  symbol: string;
  label: string;
  minorUnitName: string;
  minorDigits: number; // e.g. 2 for cents/分, 0 for JPY
}

export type AccountType = 'cash' | 'bank' | 'card' | 'ewallet';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  /** Signed safe integer in smallest currency unit (分 / 最小單位) */
  initialBalanceCents: number;
  currency: CurrencyCode;
  isArchived: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type CategoryKind = 'expense' | 'income';

export interface Category {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  /** Safe integer in smallest currency unit (0 = no budget limit) */
  monthlyBudgetCents: number;
  isArchived?: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type TransactionType = 'expense' | 'income' | 'transfer';

export interface InstallmentInfo {
  total: number;
  current: number;
  groupId: string;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  /** Strictly positive safe integer in smallest currency unit (分 / 最小單位) */
  amountCents: number;
  /** Optional bank/transfer fee (>= 0 integer cents); counted toward expense P&L while transfer principal is excluded */
  feeCents?: number;
  /** ISO-8601 timestamp (e.g. "2026-12-28T14:30:00.000Z" or "2026-12-28T00:00:00.000Z") */
  occurredAtISO: string;
  /** Source account for expense/transfer, destination account for income */
  accountId: string;
  /** Destination account ID (only for type === 'transfer') */
  toAccountId?: string;
  /** Category ID (for type === 'expense' | 'income'; omitted for transfer) */
  categoryId?: string;
  note: string;
  tags: string[];
  installment?: InstallmentInfo;
  createdAt?: string;
  updatedAt?: string;
}

export interface BudgetRule {
  id: string;
  /** Calendar month key "YYYY-MM" */
  monthKey: string;
  categoryId: string;
  /** Safe integer limit in smallest currency unit */
  limitCents: number;
  rollover: boolean;
}

export const CURRENT_SCHEMA_VERSION = 2;

export interface AppSettings {
  currency: CurrencyCode;
  hideZeroDecimals: boolean;
  seeded: boolean;
  schemaVersion: number;
}

export interface LedgerBackupPayload {
  format: 'cheng-ledger-backup';
  schemaVersion: number;
  exportedAt: string;
  settings: Pick<AppSettings, 'currency' | 'hideZeroDecimals'>;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
}

export type ImportMode = 'merge' | 'replace';

export interface ImportPreview {
  sourceType: 'json' | 'csv';
  fileName: string;
  detectedSchemaVersion?: number;
  migratedFromVersion?: number;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings?: Partial<Pick<AppSettings, 'currency' | 'hideZeroDecimals'>>;
  newAccountsCount: number;
  newCategoriesCount: number;
  skippedCount: number;
  warnings: string[];
  errors: string[];
}

export type NavTab = 'overview' | 'ledger' | 'analytics' | 'accounts' | 'data' | 'debug';

export type StorageBackend = 'indexeddb' | 'localstorage';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  cash: '現金',
  bank: '銀行帳戶',
  card: '信用卡',
  ewallet: '電子票證 / 行動支付',
};

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: '支出',
  income: '收入',
  transfer: '轉帳',
};
