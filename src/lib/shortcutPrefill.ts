import { Account, CurrencyConfig, Transaction } from '../types';
import { parseAmountToCents } from './money';
import { createId } from './seed';
import { dateStringToISO, getTodayDateString } from './accounting';

export const PROCESSED_SHORTCUT_TS_KEY = 'cheng_ledger_processed_ts_v1';
export const MAX_PROCESSED_TS = 20;

export interface ParsedShortcutQuery {
  hasPayload: boolean;
  amountRaw: string;
  merchant: string;
  card: string;
  ts: string;
  src: string;
}

export function readShortcutQuery(search: string): ParsedShortcutQuery {
  const params = new URLSearchParams(search);
  const amountRaw = (params.get('amount') ?? '').trim();
  const merchant = (params.get('merchant') ?? '').trim();
  const card = (params.get('card') ?? '').trim();
  const ts = (params.get('ts') ?? '').trim();
  const src = (params.get('src') ?? '').trim();
  return {
    hasPayload: Boolean(amountRaw || merchant),
    amountRaw,
    merchant,
    card,
    ts,
    src,
  };
}

export function loadProcessedShortcutTimestamps(): string[] {
  try {
    const raw = window.localStorage.getItem(PROCESSED_SHORTCUT_TS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function hasProcessedShortcutTs(ts: string): boolean {
  if (!ts) return false;
  const list = loadProcessedShortcutTimestamps();
  return list.includes(ts);
}

export function markShortcutTsProcessed(ts: string): string[] {
  if (!ts) return loadProcessedShortcutTimestamps();
  const existing = loadProcessedShortcutTimestamps().filter((item) => item !== ts);
  const next = [...existing, ts].slice(-MAX_PROCESSED_TS);
  try {
    window.localStorage.setItem(PROCESSED_SHORTCUT_TS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota/access errors.
  }
  return next;
}

/**
 * Parses a URL `amount` parameter into an exact non-negative integer in minor units / cents
 * using pure string parsing (never floating-point `parseFloat(x) * 100`).
 * Returns 0 when empty or unparseable so the confirmation sheet can stay open for manual entry.
 */
export function parseShortcutAmountToCents(rawAmount: string, currency: CurrencyConfig): number {
  const trimmed = rawAmount.trim();
  if (!trimmed) return 0;

  let cleaned = trimmed
    .replaceAll(',', '')
    .replaceAll(' ', '')
    .replace(/^(NT|HK|US|CN|JP)?\$/i, '')
    .replace(/^(TWD|HKD|USD|CNY|JPY|EUR)/i, '')
    .replace(/^[¥€元]+/i, '')
    .replace(/[元]+$/i, '')
    .trim();

  // Accept negative inputs from card notifications by storing expense amount as positive integer cents.
  if (cleaned.startsWith('-')) {
    cleaned = cleaned.slice(1).trim();
  }

  // For zero-decimal currencies (e.g. JPY), strip harmless trailing ".00".
  if (currency.minorDigits === 0 && /^\d+\.0+$/.test(cleaned)) {
    cleaned = cleaned.replace(/\.0+$/, '');
  }

  const parsed = parseAmountToCents(cleaned, currency.minorDigits, { allowZero: false });
  if (parsed.ok && parsed.cents !== undefined && parsed.cents > 0) {
    return parsed.cents;
  }
  return 0;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\-_/·•()（）[\]【】'"]+/g, '');
}

function bigramDice(a: string, b: string): number {
  if (a.length < 2 || b.length < 2) return 0;
  const setA = new Map<string, number>();
  for (let i = 0; i < a.length - 1; i += 1) {
    const bg = a.slice(i, i + 2);
    setA.set(bg, (setA.get(bg) ?? 0) + 1);
  }
  let hits = 0;
  for (let i = 0; i < b.length - 1; i += 1) {
    const bg = b.slice(i, i + 2);
    const count = setA.get(bg) ?? 0;
    if (count > 0) {
      hits += 1;
      setA.set(bg, count - 1);
    }
  }
  return (2 * hits) / (a.length - 1 + (b.length - 1));
}

/**
 * Fuzzy-matches a `card` query parameter against active (non-archived) accounts.
 * Returns matched account ID or '' if no confident match exists.
 */
export function matchAccountByCard(card: string, accounts: Account[]): string {
  const rawCard = card.trim();
  if (!rawCard) return '';

  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const candidates = activeAccounts.length > 0 ? activeAccounts : accounts;
  if (candidates.length === 0) return '';

  const normCard = normalizeForMatch(rawCard);
  if (!normCard) return '';

  const cardDigitsMatch = rawCard.match(/\d{4}/g);
  const last4 = cardDigitsMatch ? cardDigitsMatch[cardDigitsMatch.length - 1] : null;

  let bestId = '';
  let bestScore = 0;

  for (const acct of candidates) {
    const normAcct = normalizeForMatch(acct.name);
    if (!normAcct) continue;

    let score = 0;

    if (normAcct === normCard) {
      score = 100;
    } else if (
      (normCard.length >= 2 && normAcct.includes(normCard)) ||
      (normAcct.length >= 2 && normCard.includes(normAcct))
    ) {
      const lengthRatio =
        Math.min(normAcct.length, normCard.length) / Math.max(normAcct.length, normCard.length);
      score = 78 + lengthRatio * 18;
    } else if (last4 && acct.name.normalize('NFKC').includes(last4)) {
      score = 75;
    } else {
      const dice = bigramDice(normAcct, normCard);
      if (dice >= 0.4) {
        score = 40 + dice * 30;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestId = acct.id;
    }
  }

  if (bestId) return bestId;

  // Brand/keyword fallback for card-type accounts when no account name matched directly.
  if (/(信用卡|credit|visa|master(card)?|jcb|amex|card)/i.test(rawCard)) {
    const firstCardAcct = candidates.find((a) => a.type === 'card');
    if (firstCardAcct) return firstCardAcct.id;
  }

  return '';
}

export function buildTagsFromSource(src: string): string[] {
  const normalized = src.trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (normalized === 'applepay') {
    return ['Apple Pay'];
  }
  return [];
}

export function buildShortcutDraftTransaction(
  query: ParsedShortcutQuery,
  accounts: Account[],
  currency: CurrencyConfig
): { draft: Transaction; matchedAccountName: string | null } {
  const amountCents = parseShortcutAmountToCents(query.amountRaw, currency);
  const matchedAccountId = matchAccountByCard(query.card, accounts);
  const matchedAccountName = matchedAccountId
    ? accounts.find((a) => a.id === matchedAccountId)?.name ?? null
    : null;
  const tags = buildTagsFromSource(query.src);
  const now = new Date().toISOString();

  const draft: Transaction = {
    id: createId('tx_draft'),
    type: 'expense',
    amountCents,
    feeCents: 0,
    occurredAtISO: dateStringToISO(getTodayDateString()),
    accountId: matchedAccountId,
    categoryId: undefined,
    note: query.merchant,
    tags,
    createdAt: now,
    updatedAt: now,
  };

  return { draft, matchedAccountName };
}

export function clearUrlSearchQuery(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  window.history.replaceState(null, '', window.location.pathname + window.location.hash);
}
