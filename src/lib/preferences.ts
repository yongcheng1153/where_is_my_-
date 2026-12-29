import { Category, CategoryKind, Transaction } from '../types';

const LAST_ACCOUNT_KEY = 'cheng_ledger_last_account_id';
const LAST_TO_ACCOUNT_KEY = 'cheng_ledger_last_to_account_id';

export function getLastUsedAccountId(): string | null {
  try {
    return window.localStorage.getItem(LAST_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function getLastUsedToAccountId(): string | null {
  try {
    return window.localStorage.getItem(LAST_TO_ACCOUNT_KEY);
  } catch {
    return null;
  }
}

export function saveLastUsedAccounts(accountId: string, toAccountId?: string): void {
  try {
    window.localStorage.setItem(LAST_ACCOUNT_KEY, accountId);
    if (toAccountId) {
      window.localStorage.setItem(LAST_TO_ACCOUNT_KEY, toAccountId);
    }
  } catch {
    // Ignore restricted storage errors.
  }
}

/**
 * Sorts categories of a given kind by historical usage frequency (descending),
 * breaking ties by category sortOrder so frequent categories sit right under the thumb.
 */
export function sortCategoriesByFrequency(
  categories: Category[],
  transactions: Transaction[],
  kind: CategoryKind,
  ensureIncludeId?: string
): Category[] {
  const freq = new Map<string, number>();
  for (const tx of transactions) {
    if (tx.type !== kind || !tx.categoryId) continue;
    freq.set(tx.categoryId, (freq.get(tx.categoryId) ?? 0) + 1);
  }

  const list = categories.filter(
    (c) => c.kind === kind && (!c.isArchived || c.id === ensureIncludeId)
  );

  return list.sort((a, b) => {
    const fa = freq.get(a.id) ?? 0;
    const fb = freq.get(b.id) ?? 0;
    if (fb !== fa) return fb - fa;
    return (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
  });
}

/** Returns most frequently used tags across historical transactions. */
export function getFrequentTags(transactions: Transaction[], limit = 8): string[] {
  const freq = new Map<string, number>();
  for (const tx of transactions) {
    for (const tag of tx.tags ?? []) {
      const clean = tag.trim();
      if (!clean) continue;
      freq.set(clean, (freq.get(clean) ?? 0) + 1);
    }
  }

  const ranked = Array.from(freq.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);

  if (ranked.length >= 4) {
    return ranked.slice(0, limit);
  }

  // Provide quiet everyday starter tags only when history is sparse.
  const defaults = ['外食', '通勤', '必買', '報帳', '聚餐'];
  const merged = [...ranked];
  for (const d of defaults) {
    if (merged.length >= limit) break;
    if (!merged.includes(d)) merged.push(d);
  }
  return merged;
}
