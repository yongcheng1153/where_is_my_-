import {
  Account,
  AccountType,
  AppSettings,
  BudgetRule,
  CURRENT_SCHEMA_VERSION,
  Category,
  CategoryKind,
  CurrencyCode,
  ImportMode,
  InstallmentInfo,
  StorageBackend,
  Transaction,
  TransactionType,
} from '../types';
import { dateStringToISO } from './accounting';
import { getCurrencyConfig } from './money';
import {
  buildDefaultAccounts,
  buildDefaultBudgetRules,
  buildDefaultCategories,
  buildSampleTransactions,
  DEFAULT_SETTINGS,
} from './seed';

const DB_NAME = 'cheng_ledger_db';
const DB_VERSION = CURRENT_SCHEMA_VERSION;
const LOCAL_STORAGE_KEY = 'cheng_ledger_fallback_v2';

const STORES = {
  accounts: 'accounts',
  categories: 'categories',
  transactions: 'transactions',
  budgetRules: 'budgetRules',
  settings: 'settings',
} as const;

let activeBackend: StorageBackend = 'indexeddb';
let dbPromise: Promise<IDBDatabase> | null = null;
let fallbackDisabled = false;

export function getStorageBackend(): StorageBackend {
  return activeBackend;
}

const VALID_ACCT_TYPES = new Set<AccountType>(['cash', 'bank', 'card', 'ewallet']);
const VALID_TX_TYPES = new Set<TransactionType>(['expense', 'income', 'transfer']);

/** Normalizes v1 or v2 raw Account objects cleanly without dropping existing user data. */
export function normalizeAccount(raw: unknown, fallbackCurrency: CurrencyCode = 'TWD', idx = 0): Account | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !r.name.trim()) return null;

  const rawType = typeof r.type === 'string' ? r.type : 'bank';
  const type: AccountType = VALID_ACCT_TYPES.has(rawType as AccountType)
    ? (rawType as AccountType)
    : 'bank'; // Maps legacy 'savings' -> 'bank'

  const rawBal =
    typeof r.initialBalanceCents === 'number' && Number.isSafeInteger(r.initialBalanceCents)
      ? r.initialBalanceCents
      : typeof r.initialBalanceMinor === 'number' && Number.isSafeInteger(r.initialBalanceMinor)
        ? r.initialBalanceMinor
        : 0;

  const isArchived =
    typeof r.isArchived === 'boolean'
      ? r.isArchived
      : typeof r.archived === 'boolean'
        ? r.archived
        : false;

  const now = new Date().toISOString();
  return {
    id: r.id,
    name: r.name.trim(),
    type,
    initialBalanceCents: rawBal,
    currency: typeof r.currency === 'string' ? getCurrencyConfig(r.currency).code : fallbackCurrency,
    isArchived,
    sortOrder: typeof r.sortOrder === 'number' ? r.sortOrder : idx,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
  };
}

/** Normalizes v1 or v2 raw Category objects cleanly. */
export function normalizeCategory(raw: unknown, idx = 0): Category | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const kind: CategoryKind | null =
    r.kind === 'expense' || r.kind === 'income' ? r.kind : null;
  if (typeof r.id !== 'string' || typeof r.name !== 'string' || !r.name.trim() || !kind) {
    return null;
  }

  const now = new Date().toISOString();
  return {
    id: r.id,
    name: r.name.trim(),
    kind,
    icon: typeof r.icon === 'string' && r.icon ? r.icon : kind === 'income' ? 'plus-circle' : 'tag',
    color: typeof r.color === 'string' && r.color ? r.color : kind === 'income' ? '#0F5C4D' : '#475569',
    monthlyBudgetCents:
      typeof r.monthlyBudgetCents === 'number' &&
      Number.isSafeInteger(r.monthlyBudgetCents) &&
      r.monthlyBudgetCents >= 0
        ? r.monthlyBudgetCents
        : 0,
    isArchived:
      typeof r.isArchived === 'boolean'
        ? r.isArchived
        : typeof r.archived === 'boolean'
          ? r.archived
          : false,
    sortOrder: typeof r.sortOrder === 'number' ? r.sortOrder : idx,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
  };
}

/** Normalizes v1 or v2 raw Transaction objects cleanly. */
export function normalizeTransaction(raw: unknown): Transaction | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const type =
    typeof r.type === 'string' && VALID_TX_TYPES.has(r.type as TransactionType)
      ? (r.type as TransactionType)
      : null;

  const amountCents =
    typeof r.amountCents === 'number' && Number.isSafeInteger(r.amountCents) && r.amountCents > 0
      ? r.amountCents
      : typeof r.amountMinor === 'number' && Number.isSafeInteger(r.amountMinor) && r.amountMinor > 0
        ? r.amountMinor
        : null;

  const rawDate =
    typeof r.occurredAtISO === 'string' && r.occurredAtISO
      ? r.occurredAtISO
      : typeof r.date === 'string' && r.date
        ? r.date
        : null;

  const accountId = typeof r.accountId === 'string' && r.accountId ? r.accountId : null;
  if (!type || !amountCents || !rawDate || !accountId || typeof r.id !== 'string' || !r.id) {
    return null;
  }

  if (type === 'transfer') {
    if (typeof r.toAccountId !== 'string' || !r.toAccountId || r.toAccountId === accountId) {
      return null;
    }
  }

  const feeCents =
    typeof r.feeCents === 'number' && Number.isSafeInteger(r.feeCents) && r.feeCents >= 0
      ? r.feeCents
      : typeof r.feeMinor === 'number' && Number.isSafeInteger(r.feeMinor) && r.feeMinor >= 0
        ? r.feeMinor
        : 0;

  let installment: InstallmentInfo | undefined;
  if (r.installment && typeof r.installment === 'object') {
    const inst = r.installment as Record<string, unknown>;
    if (
      typeof inst.total === 'number' &&
      Number.isInteger(inst.total) &&
      inst.total >= 1 &&
      typeof inst.current === 'number' &&
      Number.isInteger(inst.current) &&
      inst.current >= 0 &&
      typeof inst.groupId === 'string' &&
      inst.groupId
    ) {
      installment = {
        total: inst.total,
        current: inst.current,
        groupId: inst.groupId,
      };
    }
  }

  const tags = Array.isArray(r.tags)
    ? r.tags.filter((t): t is string => typeof t === 'string' && t.trim() !== '').map((t) => t.trim())
    : [];

  const now = new Date().toISOString();
  return {
    id: r.id,
    type,
    amountCents,
    feeCents: type === 'transfer' ? feeCents : 0,
    occurredAtISO: dateStringToISO(rawDate),
    accountId,
    toAccountId: type === 'transfer' ? (r.toAccountId as string) : undefined,
    categoryId: type !== 'transfer' && typeof r.categoryId === 'string' ? r.categoryId : undefined,
    note: typeof r.note === 'string' ? r.note : '',
    tags,
    installment,
    createdAt: typeof r.createdAt === 'string' ? r.createdAt : now,
    updatedAt: typeof r.updatedAt === 'string' ? r.updatedAt : now,
  };
}

export function normalizeBudgetRule(raw: unknown): BudgetRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (
    typeof r.id !== 'string' ||
    !r.id ||
    typeof r.monthKey !== 'string' ||
    !/^\d{4}-\d{2}$/.test(r.monthKey) ||
    typeof r.categoryId !== 'string' ||
    !r.categoryId ||
    typeof r.limitCents !== 'number' ||
    !Number.isSafeInteger(r.limitCents) ||
    r.limitCents < 0
  ) {
    return null;
  }
  return {
    id: r.id,
    monthKey: r.monthKey,
    categoryId: r.categoryId,
    limitCents: r.limitCents,
    rollover: r.rollover === true,
  };
}

export interface LedgerSnapshot {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings: AppSettings;
  storageBackend: StorageBackend;
}

function sortSnapshot(snap: LedgerSnapshot): LedgerSnapshot {
  return {
    ...snap,
    accounts: [...snap.accounts].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    ),
    categories: [...snap.categories].sort(
      (a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || (a.createdAt ?? '').localeCompare(b.createdAt ?? '')
    ),
    transactions: [...snap.transactions].sort((a, b) =>
      b.occurredAtISO.localeCompare(a.occurredAtISO) || (b.createdAt ?? '').localeCompare(a.createdAt ?? '')
    ),
  };
}

/* ---------------- localStorage Fallback ---------------- */

function readLocalFallback(): LedgerSnapshot {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<LedgerSnapshot>;
      const currency = parsed.settings?.currency ?? DEFAULT_SETTINGS.currency;
      const accounts = Array.isArray(parsed.accounts)
        ? parsed.accounts.map((a, i) => normalizeAccount(a, currency, i)).filter((x): x is Account => x !== null)
        : [];
      const categories = Array.isArray(parsed.categories)
        ? parsed.categories.map((c, i) => normalizeCategory(c, i)).filter((x): x is Category => x !== null)
        : [];
      const transactions = Array.isArray(parsed.transactions)
        ? parsed.transactions.map((t) => normalizeTransaction(t)).filter((x): x is Transaction => x !== null)
        : [];
      const budgetRules = Array.isArray(parsed.budgetRules)
        ? parsed.budgetRules.map((b) => normalizeBudgetRule(b)).filter((x): x is BudgetRule => x !== null)
        : [];
      const settings: AppSettings = {
        currency,
        hideZeroDecimals: parsed.settings?.hideZeroDecimals ?? true,
        seeded: parsed.settings?.seeded ?? true,
        schemaVersion: CURRENT_SCHEMA_VERSION,
      };
      return sortSnapshot({
        accounts,
        categories,
        transactions,
        budgetRules,
        settings,
        storageBackend: 'localstorage',
      });
    }
  } catch {
    // Fall through to seed creation.
  }

  const seeded: LedgerSnapshot = {
    accounts: buildDefaultAccounts(DEFAULT_SETTINGS.currency),
    categories: buildDefaultCategories(),
    transactions: buildSampleTransactions(),
    budgetRules: buildDefaultBudgetRules(),
    settings: { ...DEFAULT_SETTINGS, seeded: true, schemaVersion: CURRENT_SCHEMA_VERSION },
    storageBackend: 'localstorage',
  };
  writeLocalFallback(seeded);
  return sortSnapshot(seeded);
}

function writeLocalFallback(snap: LedgerSnapshot): void {
  window.localStorage.setItem(
    LOCAL_STORAGE_KEY,
    JSON.stringify({
      accounts: snap.accounts,
      categories: snap.categories,
      transactions: snap.transactions,
      budgetRules: snap.budgetRules,
      settings: snap.settings,
    })
  );
}

/* ---------------- IndexedDB Core ---------------- */

function isIndexedDbSupported(): boolean {
  return !fallbackDisabled && typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openDatabase(): Promise<IDBDatabase> {
  if (!isIndexedDbSupported()) {
    activeBackend = 'localstorage';
    return Promise.reject(new Error('IndexedDB unavailable'));
  }

  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORES.accounts)) {
          db.createObjectStore(STORES.accounts, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.categories)) {
          db.createObjectStore(STORES.categories, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORES.transactions)) {
          const txStore = db.createObjectStore(STORES.transactions, { keyPath: 'id' });
          txStore.createIndex('occurredAtISO', 'occurredAtISO', { unique: false });
          txStore.createIndex('type', 'type', { unique: false });
          txStore.createIndex('accountId', 'accountId', { unique: false });
        } else {
          const txStore = request.transaction!.objectStore(STORES.transactions);
          if (!txStore.indexNames.contains('occurredAtISO')) {
            txStore.createIndex('occurredAtISO', 'occurredAtISO', { unique: false });
          }
        }
        if (!db.objectStoreNames.contains(STORES.budgetRules)) {
          const ruleStore = db.createObjectStore(STORES.budgetRules, { keyPath: 'id' });
          ruleStore.createIndex('monthKey', 'monthKey', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => {
        activeBackend = 'indexeddb';
        resolve(request.result);
      };
      request.onerror = () => {
        dbPromise = null;
        fallbackDisabled = true;
        activeBackend = 'localstorage';
        reject(request.error ?? new Error('無法開啟本機資料庫 IndexedDB'));
      };
      request.onblocked = () => {
        dbPromise = null;
        fallbackDisabled = true;
        activeBackend = 'localstorage';
        reject(new Error('IndexedDB 被其他分頁鎖定'));
      };
    } catch (err) {
      dbPromise = null;
      fallbackDisabled = true;
      activeBackend = 'localstorage';
      reject(err);
    }
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('資料庫操作失敗'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('資料庫交易失敗'));
    tx.onabort = () => reject(tx.error ?? new Error('資料庫交易已中止'));
  });
}

async function readSettings(db: IDBDatabase): Promise<AppSettings> {
  const tx = db.transaction(STORES.settings, 'readonly');
  const rows = (await reqToPromise(tx.objectStore(STORES.settings).getAll())) as Array<{
    key: string;
    value: unknown;
  }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return {
    currency: (map.get('currency') as AppSettings['currency']) ?? DEFAULT_SETTINGS.currency,
    hideZeroDecimals:
      typeof map.get('hideZeroDecimals') === 'boolean'
        ? (map.get('hideZeroDecimals') as boolean)
        : DEFAULT_SETTINGS.hideZeroDecimals,
    seeded: map.get('seeded') === true,
    schemaVersion:
      typeof map.get('schemaVersion') === 'number'
        ? (map.get('schemaVersion') as number)
        : 1,
  };
}

export async function loadSnapshot(): Promise<LedgerSnapshot> {
  let db: IDBDatabase;
  try {
    db = await openDatabase();
  } catch {
    return readLocalFallback();
  }

  const settings = await readSettings(db);

  if (!settings.seeded) {
    const accounts = buildDefaultAccounts(settings.currency);
    const categories = buildDefaultCategories();
    const transactions = buildSampleTransactions();
    const budgetRules = buildDefaultBudgetRules();

    const tx = db.transaction(
      [STORES.accounts, STORES.categories, STORES.transactions, STORES.budgetRules, STORES.settings],
      'readwrite'
    );
    const acctStore = tx.objectStore(STORES.accounts);
    const catStore = tx.objectStore(STORES.categories);
    const entryStore = tx.objectStore(STORES.transactions);
    const ruleStore = tx.objectStore(STORES.budgetRules);
    const setStore = tx.objectStore(STORES.settings);

    const [cAcct, cCat, cTx, cRule] = await Promise.all([
      reqToPromise(acctStore.count()),
      reqToPromise(catStore.count()),
      reqToPromise(entryStore.count()),
      reqToPromise(ruleStore.count()),
    ]);

    if (cAcct === 0) for (const acct of accounts) acctStore.put(acct);
    if (cCat === 0) for (const cat of categories) catStore.put(cat);
    if (cTx === 0) for (const entry of transactions) entryStore.put(entry);
    if (cRule === 0) for (const rule of budgetRules) ruleStore.put(rule);

    setStore.put({ key: 'currency', value: settings.currency });
    setStore.put({ key: 'hideZeroDecimals', value: settings.hideZeroDecimals });
    setStore.put({ key: 'seeded', value: true });
    setStore.put({ key: 'schemaVersion', value: DB_VERSION });

    await txDone(tx);
  }

  const readTx = db.transaction(
    [STORES.accounts, STORES.categories, STORES.transactions, STORES.budgetRules],
    'readonly'
  );
  const [rawAccts, rawCats, rawTxs, rawRules] = await Promise.all([
    reqToPromise(readTx.objectStore(STORES.accounts).getAll()),
    reqToPromise(readTx.objectStore(STORES.categories).getAll()),
    reqToPromise(readTx.objectStore(STORES.transactions).getAll()),
    reqToPromise(readTx.objectStore(STORES.budgetRules).getAll()),
  ]);
  const latestSettings = await readSettings(db);

  // Seamless v1 -> v2 field migration in IndexedDB preserving all existing records.
  const needsMigration = latestSettings.schemaVersion < DB_VERSION;
  const accounts = (rawAccts as unknown[])
    .map((a, idx) => normalizeAccount(a, latestSettings.currency, idx))
    .filter((x): x is Account => x !== null);
  const categories = (rawCats as unknown[])
    .map((c, idx) => normalizeCategory(c, idx))
    .filter((x): x is Category => x !== null);
  const transactions = (rawTxs as unknown[])
    .map((t) => normalizeTransaction(t))
    .filter((x): x is Transaction => x !== null);
  const budgetRules = (rawRules as unknown[])
    .map((b) => normalizeBudgetRule(b))
    .filter((x): x is BudgetRule => x !== null);

  if (needsMigration) {
    const migTx = db.transaction(
      [STORES.accounts, STORES.categories, STORES.transactions, STORES.budgetRules, STORES.settings],
      'readwrite'
    );
    for (const a of accounts) migTx.objectStore(STORES.accounts).put(a);
    for (const c of categories) migTx.objectStore(STORES.categories).put(c);
    for (const t of transactions) migTx.objectStore(STORES.transactions).put(t);
    for (const b of budgetRules) migTx.objectStore(STORES.budgetRules).put(b);
    migTx.objectStore(STORES.settings).put({ key: 'schemaVersion', value: DB_VERSION });
    await txDone(migTx);
  }

  return sortSnapshot({
    accounts,
    categories,
    transactions,
    budgetRules,
    settings: { ...latestSettings, schemaVersion: DB_VERSION },
    storageBackend: 'indexeddb',
  });
}

export async function putTransactions(entries: Transaction[]): Promise<void> {
  if (entries.length === 0) return;
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.transactions, 'readwrite');
    const store = tx.objectStore(STORES.transactions);
    for (const entry of entries) store.put(entry);
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    const map = new Map(snap.transactions.map((t) => [t.id, t]));
    for (const entry of entries) map.set(entry.id, entry);
    writeLocalFallback({ ...snap, transactions: Array.from(map.values()) });
  }
}

export async function putTransaction(entry: Transaction): Promise<void> {
  await putTransactions([entry]);
}

export async function deleteTransaction(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.transactions, 'readwrite');
    tx.objectStore(STORES.transactions).delete(id);
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    writeLocalFallback({
      ...snap,
      transactions: snap.transactions.filter((t) => t.id !== id),
    });
  }
}

export async function putAccount(account: Account): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.accounts, 'readwrite');
    tx.objectStore(STORES.accounts).put(account);
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    const map = new Map(snap.accounts.map((a) => [a.id, a]));
    map.set(account.id, account);
    writeLocalFallback({ ...snap, accounts: Array.from(map.values()) });
  }
}

export async function putCategory(category: Category): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.categories, 'readwrite');
    tx.objectStore(STORES.categories).put(category);
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    const map = new Map(snap.categories.map((c) => [c.id, c]));
    map.set(category.id, category);
    writeLocalFallback({ ...snap, categories: Array.from(map.values()) });
  }
}

export async function putBudgetRule(rule: BudgetRule): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.budgetRules, 'readwrite');
    tx.objectStore(STORES.budgetRules).put(rule);
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    const map = new Map(snap.budgetRules.map((b) => [b.id, b]));
    map.set(rule.id, rule);
    writeLocalFallback({ ...snap, budgetRules: Array.from(map.values()) });
  }
}

export async function updateSettings(patch: Partial<AppSettings>): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.settings, 'readwrite');
    const store = tx.objectStore(STORES.settings);
    for (const [key, value] of Object.entries(patch)) {
      store.put({ key, value });
    }
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    writeLocalFallback({ ...snap, settings: { ...snap.settings, ...patch } });
  }
}

export async function applyImportAtomic(params: {
  mode: ImportMode;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings?: Partial<Pick<AppSettings, 'currency' | 'hideZeroDecimals'>>;
}): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(
      [STORES.accounts, STORES.categories, STORES.transactions, STORES.budgetRules, STORES.settings],
      'readwrite'
    );
    const acctStore = tx.objectStore(STORES.accounts);
    const catStore = tx.objectStore(STORES.categories);
    const entryStore = tx.objectStore(STORES.transactions);
    const ruleStore = tx.objectStore(STORES.budgetRules);
    const setStore = tx.objectStore(STORES.settings);

    if (params.mode === 'replace') {
      acctStore.clear();
      catStore.clear();
      entryStore.clear();
      ruleStore.clear();
    }

    for (const acct of params.accounts) acctStore.put(acct);
    for (const cat of params.categories) catStore.put(cat);
    for (const entry of params.transactions) entryStore.put(entry);
    for (const rule of params.budgetRules) ruleStore.put(rule);

    if (params.settings?.currency) {
      setStore.put({ key: 'currency', value: params.settings.currency });
    }
    if (typeof params.settings?.hideZeroDecimals === 'boolean') {
      setStore.put({ key: 'hideZeroDecimals', value: params.settings.hideZeroDecimals });
    }
    setStore.put({ key: 'seeded', value: true });
    setStore.put({ key: 'schemaVersion', value: DB_VERSION });

    await txDone(tx);
  } catch {
    const base = readLocalFallback();
    if (params.mode === 'replace') {
      writeLocalFallback({
        accounts: params.accounts,
        categories: params.categories,
        transactions: params.transactions,
        budgetRules: params.budgetRules,
        settings: {
          ...base.settings,
          ...params.settings,
          seeded: true,
          schemaVersion: DB_VERSION,
        },
        storageBackend: 'localstorage',
      });
    } else {
      const accts = new Map(base.accounts.map((a) => [a.id, a]));
      for (const a of params.accounts) accts.set(a.id, a);
      const cats = new Map(base.categories.map((c) => [c.id, c]));
      for (const c of params.categories) cats.set(c.id, c);
      const txs = new Map(base.transactions.map((t) => [t.id, t]));
      for (const t of params.transactions) txs.set(t.id, t);
      const rules = new Map(base.budgetRules.map((b) => [b.id, b]));
      for (const b of params.budgetRules) rules.set(b.id, b);

      writeLocalFallback({
        accounts: Array.from(accts.values()),
        categories: Array.from(cats.values()),
        transactions: Array.from(txs.values()),
        budgetRules: Array.from(rules.values()),
        settings: {
          ...base.settings,
          ...params.settings,
          seeded: true,
          schemaVersion: DB_VERSION,
        },
        storageBackend: 'localstorage',
      });
    }
  }
}

export async function clearAllTransactions(): Promise<void> {
  try {
    const db = await openDatabase();
    const tx = db.transaction(STORES.transactions, 'readwrite');
    tx.objectStore(STORES.transactions).clear();
    await txDone(tx);
  } catch {
    const snap = readLocalFallback();
    writeLocalFallback({ ...snap, transactions: [] });
  }
}

export async function resetToSampleData(currency: AppSettings['currency']): Promise<void> {
  await applyImportAtomic({
    mode: 'replace',
    accounts: buildDefaultAccounts(currency),
    categories: buildDefaultCategories(),
    transactions: buildSampleTransactions(),
    budgetRules: buildDefaultBudgetRules(),
    settings: { currency, hideZeroDecimals: true },
  });
}

export async function estimateStorageUsageBytes(): Promise<number | null> {
  if (activeBackend === 'localstorage') {
    try {
      const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY) ?? '';
      return new Blob([raw]).size;
    } catch {
      return null;
    }
  }
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
    try {
      const est = await navigator.storage.estimate();
      return typeof est.usage === 'number' ? est.usage : null;
    } catch {
      return null;
    }
  }
  return null;
}
