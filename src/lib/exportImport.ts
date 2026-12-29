import {
  Account,
  AppSettings,
  BudgetRule,
  CURRENT_SCHEMA_VERSION,
  Category,
  CategoryKind,
  CurrencyCode,
  ImportPreview,
  LedgerBackupPayload,
  Transaction,
  TransactionType,
} from '../types';
import { dateStringToISO } from './accounting';
import { normalizeAccount, normalizeBudgetRule, normalizeCategory, normalizeTransaction } from './db';
import { centsToDecimalString, getCurrencyConfig, parseAmountToCents } from './money';
import { createId } from './seed';

const DATE_OR_ISO_RE = /^\d{4}-\d{2}-\d{2}/;

function isValidDateInput(value: string): boolean {
  if (!DATE_OR_ISO_RE.test(value)) return false;
  const datePart = value.slice(0, 10);
  const [y, m, d] = datePart.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d;
}

export function buildJsonBackup(params: {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings: AppSettings;
}): string {
  const payload: LedgerBackupPayload = {
    format: 'cheng-ledger-backup',
    schemaVersion: CURRENT_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    settings: {
      currency: params.settings.currency,
      hideZeroDecimals: params.settings.hideZeroDecimals,
    },
    accounts: params.accounts,
    categories: params.categories,
    transactions: params.transactions,
    budgetRules: params.budgetRules,
  };
  return JSON.stringify(payload, null, 2);
}

/** Escape cell for RFC 4180 CSV and neutralize spreadsheet formula injection. */
function escapeCsvCell(value: string | number | undefined | null): string {
  const raw = value === undefined || value === null ? '' : String(value);
  const safeFormula =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safeFormula)) {
    return `"${safeFormula.replaceAll('"', '""')}"`;
  }
  return safeFormula;
}

export function buildCsvExport(params: {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  currency: CurrencyCode;
}): string {
  const currencyConfig = getCurrencyConfig(params.currency);
  const accountNameMap = new Map(params.accounts.map((a) => [a.id, a.name]));
  const categoryNameMap = new Map(params.categories.map((c) => [c.id, c.name]));

  const header = [
    'schemaVersion',
    'id',
    'occurredAtISO',
    'type',
    'amount',
    'amountCents',
    'fee',
    'feeCents',
    'currency',
    'account',
    'toAccount',
    'category',
    'note',
    'tags',
    'installmentTotal',
    'installmentCurrent',
    'installmentGroupId',
  ];

  const sorted = [...params.transactions].sort((a, b) =>
    a.occurredAtISO.localeCompare(b.occurredAtISO)
  );

  const lines = [header.join(',')];

  for (const tx of sorted) {
    const feeCents = tx.feeCents ?? 0;
    const row = [
      CURRENT_SCHEMA_VERSION,
      tx.id,
      tx.occurredAtISO,
      tx.type,
      centsToDecimalString(tx.amountCents, currencyConfig.minorDigits),
      tx.amountCents,
      feeCents > 0 ? centsToDecimalString(feeCents, currencyConfig.minorDigits) : '0',
      feeCents,
      currencyConfig.code,
      accountNameMap.get(tx.accountId) ?? tx.accountId,
      tx.toAccountId ? accountNameMap.get(tx.toAccountId) ?? tx.toAccountId : '',
      tx.categoryId ? categoryNameMap.get(tx.categoryId) ?? tx.categoryId : '',
      tx.note,
      (tx.tags ?? []).join('|'),
      tx.installment?.total ?? '',
      tx.installment?.current ?? '',
      tx.installment?.groupId ?? '',
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Robust RFC 4180 CSV parser. */
function parseCsvRows(text: string): string[][] {
  const normalized = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

function unescapeFormulaPrefix(value: string): string {
  if (value.length >= 2 && value[0] === "'" && /^[=+\-@\t\r]/.test(value[1])) {
    return value.slice(1);
  }
  return value;
}

export function parseJsonImport(params: {
  rawText: string;
  fileName: string;
  existingAccounts: Account[];
  existingCategories: Category[];
  currentCurrency: CurrencyCode;
}): ImportPreview {
  const warnings: string[] = [];
  const errors: string[] = [];
  const accounts: Account[] = [];
  const categories: Category[] = [];
  const transactions: Transaction[] = [];
  const budgetRules: BudgetRule[] = [];
  let skippedCount = 0;

  let parsed: unknown;
  try {
    parsed = JSON.parse(params.rawText);
  } catch {
    return {
      sourceType: 'json',
      fileName: params.fileName,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings: [],
      errors: ['JSON 格式無效，無法解析檔案內容。'],
    };
  }

  if (!parsed || typeof parsed !== 'object') {
    return {
      sourceType: 'json',
      fileName: params.fileName,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings: [],
      errors: ['備份檔案結構不正確（預期為 JSON 物件）。'],
    };
  }

  const obj = parsed as Record<string, unknown>;

  // Strict Schema Version check
  const rawVersion = obj.schemaVersion;
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    return {
      sourceType: 'json',
      fileName: params.fileName,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings: [],
      errors: ['缺少有效的 schemaVersion 欄位，已中止匯入以避免破壞既有資料。'],
    };
  }

  if (rawVersion > CURRENT_SCHEMA_VERSION) {
    return {
      sourceType: 'json',
      fileName: params.fileName,
      detectedSchemaVersion: rawVersion,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings: [],
      errors: [
        `此備份檔的 Schema 版本為 v${rawVersion}，高於目前應用程式支援的 v${CURRENT_SCHEMA_VERSION}，請先更新應用程式再匯入。`,
      ],
    };
  }

  const migratedFromVersion = rawVersion < CURRENT_SCHEMA_VERSION ? rawVersion : undefined;
  if (migratedFromVersion !== undefined) {
    warnings.push(`偵測到舊版 Schema v${migratedFromVersion}，已自動轉換欄位至 v${CURRENT_SCHEMA_VERSION}。`);
  }

  const existingAcctIds = new Set(params.existingAccounts.map((a) => a.id));
  const existingCatIds = new Set(params.existingCategories.map((c) => c.id));
  let newAccountsCount = 0;
  let newCategoriesCount = 0;

  if (Array.isArray(obj.accounts)) {
    obj.accounts.forEach((item, idx) => {
      const normalized = normalizeAccount(item, params.currentCurrency, idx);
      if (!normalized) {
        skippedCount += 1;
        warnings.push(`帳戶第 ${idx + 1} 筆欄位無效，已略過。`);
        return;
      }
      if (!existingAcctIds.has(normalized.id)) newAccountsCount += 1;
      accounts.push(normalized);
    });
  }

  if (Array.isArray(obj.categories)) {
    obj.categories.forEach((item, idx) => {
      const normalized = normalizeCategory(item, idx);
      if (!normalized) {
        skippedCount += 1;
        warnings.push(`分類第 ${idx + 1} 筆欄位無效，已略過。`);
        return;
      }
      if (!existingCatIds.has(normalized.id)) newCategoriesCount += 1;
      categories.push(normalized);
    });
  }

  if (Array.isArray(obj.transactions)) {
    obj.transactions.forEach((item, idx) => {
      const normalized = normalizeTransaction(item);
      if (!normalized) {
        skippedCount += 1;
        warnings.push(`交易第 ${idx + 1} 筆欄位不完整或金額非正整數最小單位，已略過。`);
        return;
      }
      transactions.push(normalized);
    });
  }

  if (Array.isArray(obj.budgetRules)) {
    obj.budgetRules.forEach((item, idx) => {
      const normalized = normalizeBudgetRule(item);
      if (!normalized) {
        skippedCount += 1;
        warnings.push(`預算規則第 ${idx + 1} 筆格式無效，已略過。`);
        return;
      }
      budgetRules.push(normalized);
    });
  }

  let settings: ImportPreview['settings'];
  if (obj.settings && typeof obj.settings === 'object') {
    const s = obj.settings as Record<string, unknown>;
    settings = {};
    if (typeof s.currency === 'string') {
      settings.currency = getCurrencyConfig(s.currency).code;
    }
    if (typeof s.hideZeroDecimals === 'boolean') {
      settings.hideZeroDecimals = s.hideZeroDecimals;
    }
  }

  if (
    accounts.length === 0 &&
    categories.length === 0 &&
    transactions.length === 0 &&
    budgetRules.length === 0
  ) {
    errors.push('檔案中沒有可匯入的帳戶、分類、交易或預算規則。');
  }

  return {
    sourceType: 'json',
    fileName: params.fileName,
    detectedSchemaVersion: rawVersion,
    migratedFromVersion,
    accounts,
    categories,
    transactions,
    budgetRules,
    settings,
    newAccountsCount,
    newCategoriesCount,
    skippedCount,
    warnings,
    errors,
  };
}

function normalizeTxType(raw: string): TransactionType | null {
  const v = raw.trim().toLowerCase();
  if (v === 'expense' || v === '支出') return 'expense';
  if (v === 'income' || v === '收入') return 'income';
  if (v === 'transfer' || v === '轉帳' || v === '轉賬') return 'transfer';
  return null;
}

export function parseCsvImport(params: {
  rawText: string;
  fileName: string;
  existingAccounts: Account[];
  existingCategories: Category[];
  currentCurrency: CurrencyCode;
}): ImportPreview {
  const rows = parseCsvRows(params.rawText);
  if (rows.length < 2) {
    return {
      sourceType: 'csv',
      fileName: params.fileName,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings: [],
      errors: ['CSV 內容不足，至少需要標題列與一筆資料列。'],
    };
  }

  const currencyConfig = getCurrencyConfig(params.currentCurrency);
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const colIdx = (names: string[]): number => {
    for (const n of names) {
      const i = header.indexOf(n.toLowerCase());
      if (i !== -1) return i;
    }
    return -1;
  };

  const idxSchema = colIdx(['schemaversion', 'schema_version']);
  const idxId = colIdx(['id']);
  const idxDate = colIdx(['occurredatiso', 'date', '日期']);
  const idxType = colIdx(['type', '類型']);
  const idxAmount = colIdx(['amount', '金額']);
  const idxAmountCents = colIdx(['amountcents', 'amountminor', 'amount_cents', '最小單位金額']);
  const idxFee = colIdx(['fee', '手續費']);
  const idxFeeCents = colIdx(['feecents', 'feeminor', 'fee_cents']);
  const idxAccount = colIdx(['account', 'accountid', '帳戶', '轉出帳戶']);
  const idxToAccount = colIdx(['toaccount', 'toaccountid', '轉入帳戶', '目標帳戶']);
  const idxCategory = colIdx(['category', 'categoryid', '分類']);
  const idxNote = colIdx(['note', 'memo', '備註']);
  const idxTags = colIdx(['tags', '標籤']);
  const idxInstTotal = colIdx(['installmenttotal']);
  const idxInstCurrent = colIdx(['installmentcurrent']);
  const idxInstGroup = colIdx(['installmentgroupid']);

  const errors: string[] = [];
  const warnings: string[] = [];

  if (idxDate === -1 || idxType === -1 || (idxAmount === -1 && idxAmountCents === -1)) {
    errors.push('CSV 缺少必要欄位（需包含 occurredAtISO/date/日期、type/類型、amount/金額 或 amountCents）。');
    return {
      sourceType: 'csv',
      fileName: params.fileName,
      accounts: [],
      categories: [],
      transactions: [],
      budgetRules: [],
      newAccountsCount: 0,
      newCategoriesCount: 0,
      skippedCount: 0,
      warnings,
      errors,
    };
  }

  let detectedSchemaVersion: number | undefined;
  let migratedFromVersion: number | undefined;
  if (idxSchema !== -1) {
    const rawVer = (rows[1][idxSchema] ?? '').trim();
    if (/^\d+$/.test(rawVer)) {
      const v = Number(rawVer);
      if (v > CURRENT_SCHEMA_VERSION) {
        return {
          sourceType: 'csv',
          fileName: params.fileName,
          detectedSchemaVersion: v,
          accounts: [],
          categories: [],
          transactions: [],
          budgetRules: [],
          newAccountsCount: 0,
          newCategoriesCount: 0,
          skippedCount: 0,
          warnings: [],
          errors: [`CSV Schema 版本為 v${v}，高於目前支援版本 v${CURRENT_SCHEMA_VERSION}。`],
        };
      }
      detectedSchemaVersion = v;
      if (v < CURRENT_SCHEMA_VERSION) migratedFromVersion = v;
    }
  } else {
    warnings.push('CSV 未標記 schemaVersion，將以相容模式自動轉換至 v2。');
    migratedFromVersion = 1;
  }

  const now = new Date().toISOString();
  const acctByName = new Map(params.existingAccounts.map((a) => [a.name.trim(), a]));
  const acctById = new Map(params.existingAccounts.map((a) => [a.id, a]));
  const catByKey = new Map(params.existingCategories.map((c) => [`${c.kind}:${c.name.trim()}`, c]));
  const catById = new Map(params.existingCategories.map((c) => [c.id, c]));

  const newAccounts: Account[] = [];
  const newCategories: Category[] = [];
  const transactions: Transaction[] = [];
  let skippedCount = 0;

  const ensureAccount = (rawName: string): Account => {
    const clean = unescapeFormulaPrefix(rawName).trim() || '未命名帳戶';
    const existing = acctById.get(clean) ?? acctByName.get(clean);
    if (existing) return existing;

    const created: Account = {
      id: createId('acct'),
      name: clean,
      type: 'bank',
      initialBalanceCents: 0,
      currency: params.currentCurrency,
      isArchived: false,
      sortOrder: params.existingAccounts.length + newAccounts.length,
      createdAt: now,
      updatedAt: now,
    };
    acctById.set(created.id, created);
    acctByName.set(created.name, created);
    newAccounts.push(created);
    return created;
  };

  const ensureCategory = (rawName: string, kind: CategoryKind): Category => {
    const clean =
      unescapeFormulaPrefix(rawName).trim() || (kind === 'expense' ? '其他支出' : '其他收入');
    const existing = catById.get(clean) ?? catByKey.get(`${kind}:${clean}`);
    if (existing && existing.kind === kind) return existing;

    const created: Category = {
      id: createId('cat'),
      name: clean,
      kind,
      icon: kind === 'income' ? 'plus-circle' : 'tag',
      color: kind === 'income' ? '#0F5C4D' : '#475569',
      monthlyBudgetCents: 0,
      isArchived: false,
      sortOrder: params.existingCategories.length + newCategories.length,
      createdAt: now,
      updatedAt: now,
    };
    catById.set(created.id, created);
    catByKey.set(`${kind}:${created.name}`, created);
    newCategories.push(created);
    return created;
  };

  for (let i = 1; i < rows.length; i += 1) {
    const row = rows[i];
    const lineNo = i + 1;

    const dateVal = (row[idxDate] ?? '').trim();
    if (!isValidDateInput(dateVal)) {
      skippedCount += 1;
      warnings.push(`第 ${lineNo} 列日期格式無效（需 ISO 或 YYYY-MM-DD），已略過。`);
      continue;
    }

    const typeVal = normalizeTxType(row[idxType] ?? '');
    if (!typeVal) {
      skippedCount += 1;
      warnings.push(`第 ${lineNo} 列類型無法辨識，已略過。`);
      continue;
    }

    let amountCents: number | undefined;
    if (idxAmountCents !== -1 && (row[idxAmountCents] ?? '').trim() !== '') {
      const rawCents = (row[idxAmountCents] ?? '').trim();
      if (/^\d+$/.test(rawCents) && Number.isSafeInteger(Number(rawCents)) && Number(rawCents) > 0) {
        amountCents = Number(rawCents);
      }
    }
    if (amountCents === undefined && idxAmount !== -1) {
      const parsedAmount = parseAmountToCents(row[idxAmount] ?? '', currencyConfig.minorDigits);
      if (parsedAmount.ok && parsedAmount.cents) {
        amountCents = parsedAmount.cents;
      }
    }

    if (!amountCents || amountCents <= 0) {
      skippedCount += 1;
      warnings.push(`第 ${lineNo} 列金額無效或小於等於 0，已略過。`);
      continue;
    }

    let feeCents = 0;
    if (typeVal === 'transfer') {
      if (idxFeeCents !== -1 && (row[idxFeeCents] ?? '').trim() !== '') {
        const rawFee = (row[idxFeeCents] ?? '').trim();
        if (/^\d+$/.test(rawFee) && Number.isSafeInteger(Number(rawFee))) {
          feeCents = Number(rawFee);
        }
      } else if (idxFee !== -1 && (row[idxFee] ?? '').trim() !== '') {
        const parsedFee = parseAmountToCents(row[idxFee] ?? '', currencyConfig.minorDigits, {
          allowZero: true,
        });
        if (parsedFee.ok && parsedFee.cents !== undefined) {
          feeCents = parsedFee.cents;
        }
      }
    }

    const accountName = idxAccount !== -1 ? row[idxAccount] ?? '' : '';
    const sourceAccount = ensureAccount(accountName || (params.existingAccounts[0]?.name ?? '現金'));

    let toAccountId: string | undefined;
    let categoryId: string | undefined;
    if (typeVal === 'transfer') {
      const toRaw = idxToAccount !== -1 ? (row[idxToAccount] ?? '').trim() : '';
      if (!toRaw) {
        skippedCount += 1;
        warnings.push(`第 ${lineNo} 列轉帳缺少目標帳戶，已略過。`);
        continue;
      }
      const targetAccount = ensureAccount(toRaw);
      if (targetAccount.id === sourceAccount.id) {
        skippedCount += 1;
        warnings.push(`第 ${lineNo} 列轉出與轉入帳戶相同，已略過。`);
        continue;
      }
      toAccountId = targetAccount.id;
    } else {
      const catRaw = idxCategory !== -1 ? row[idxCategory] ?? '' : '';
      const cat = ensureCategory(catRaw, typeVal);
      categoryId = cat.id;
    }

    const rawTags = idxTags !== -1 ? unescapeFormulaPrefix(row[idxTags] ?? '') : '';
    const tags = rawTags
      ? rawTags
          .split('|')
          .map((t) => t.trim())
          .filter(Boolean)
      : [];

    let installment: Transaction['installment'];
    if (idxInstTotal !== -1 && idxInstCurrent !== -1 && idxInstGroup !== -1) {
      const total = Number((row[idxInstTotal] ?? '').trim());
      const current = Number((row[idxInstCurrent] ?? '').trim());
      const groupId = (row[idxInstGroup] ?? '').trim();
      if (Number.isInteger(total) && total > 1 && Number.isInteger(current) && current >= 0 && groupId) {
        installment = { total, current, groupId };
      }
    }

    const idVal = idxId !== -1 ? (row[idxId] ?? '').trim() : '';
    const noteVal = idxNote !== -1 ? unescapeFormulaPrefix(row[idxNote] ?? '') : '';

    transactions.push({
      id: idVal || createId('tx'),
      type: typeVal,
      amountCents,
      feeCents: typeVal === 'transfer' ? feeCents : 0,
      occurredAtISO: dateStringToISO(dateVal),
      accountId: sourceAccount.id,
      toAccountId,
      categoryId,
      note: noteVal,
      tags,
      installment,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (transactions.length === 0) {
    errors.push('CSV 中沒有任何符合格式的有效交易列。');
  }

  return {
    sourceType: 'csv',
    fileName: params.fileName,
    detectedSchemaVersion,
    migratedFromVersion,
    accounts: newAccounts,
    categories: newCategories,
    transactions,
    budgetRules: [],
    newAccountsCount: newAccounts.length,
    newCategoriesCount: newCategories.length,
    skippedCount,
    warnings,
    errors,
  };
}
