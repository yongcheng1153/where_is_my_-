import { CurrencyConfig } from '../types';
import { formatCents, parseAmountToCents, safeAddCents, safeSubCents } from './money';

export interface ExpressionResult {
  ok: boolean;
  /** Exact evaluated result in integer cents (only when ok === true and non-empty) */
  cents?: number;
  /** True when the expression contains at least one binary + or - operator */
  hasOperator: boolean;
  /** Human-readable error message when invalid */
  error?: string;
}

/** Normalize full-width or Unicode minus/plus characters into ASCII operators. */
export function normalizeExpression(raw: string): string {
  return raw
    .replaceAll('−', '-')
    .replaceAll('－', '-')
    .replaceAll('＋', '+')
    .replaceAll('，', '')
    .replaceAll(',', '')
    .replace(/\s+/g, '');
}

/**
 * Pure integer cents evaluator supporting `+` and `-` arithmetic expressions
 * (e.g. "120+45.5-20" -> 14550 cents). Zero floating-point arithmetic.
 */
export function evaluateCentsExpression(
  rawInput: string,
  minorDigits: number,
  options?: { allowZero?: boolean; allowNegative?: boolean }
): ExpressionResult {
  const normalized = normalizeExpression(rawInput);
  if (!normalized) {
    return { ok: false, hasOperator: false, error: '請輸入金額' };
  }

  // Strip trailing operator for intermediate preview clarity? Handle strictly on submit.
  const hasTrailingOp = /[+-]$/.test(normalized);
  if (hasTrailingOp) {
    return { ok: false, hasOperator: true, error: '運算式尚未完成' };
  }

  // Split into signed terms: e.g. "100+25.5-10" -> ["+100", "+25.5", "-10"]
  const tokens: Array<{ sign: 1 | -1; value: string }> = [];
  let cursor = 0;
  let currentSign: 1 | -1 = 1;

  if (normalized[0] === '+') {
    cursor = 1;
  } else if (normalized[0] === '-') {
    currentSign = -1;
    cursor = 1;
  }

  let buf = '';
  for (let i = cursor; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch === '+' || ch === '-') {
      if (!buf) {
        return { ok: false, hasOperator: true, error: '運算式格式有誤' };
      }
      tokens.push({ sign: currentSign, value: buf });
      buf = '';
      currentSign = ch === '+' ? 1 : -1;
    } else {
      buf += ch;
    }
  }
  if (!buf) {
    return { ok: false, hasOperator: tokens.length > 0, error: '運算式格式有誤' };
  }
  tokens.push({ sign: currentSign, value: buf });

  const hasOperator = tokens.length > 1 || normalized.startsWith('-');
  let total = 0;

  for (const token of tokens) {
    const parsed = parseAmountToCents(token.value, minorDigits, {
      allowZero: true,
      allowNegative: false,
    });
    if (!parsed.ok || parsed.cents === undefined) {
      return { ok: false, hasOperator, error: parsed.error ?? '數字格式有誤' };
    }
    try {
      total =
        token.sign === 1
          ? safeAddCents(total, parsed.cents)
          : safeSubCents(total, parsed.cents);
    } catch (err) {
      return {
        ok: false,
        hasOperator,
        error: err instanceof Error ? err.message : '金額超出安全整數範圍',
      };
    }
  }

  if (!(options?.allowNegative ?? false) && total < 0) {
    return { ok: false, hasOperator, error: '計算結果不可為負數' };
  }
  if (!(options?.allowZero ?? false) && total === 0) {
    return { ok: false, hasOperator, error: '金額必須大於 0' };
  }

  return { ok: true, cents: total, hasOperator };
}

export function formatExpressionDisplay(raw: string): string {
  return normalizeExpression(raw)
    .replaceAll('+', ' + ')
    .replaceAll('-', ' − ');
}

export function formatExpressionSummary(
  raw: string,
  currency: CurrencyConfig,
  hideZeroDecimals: boolean
): string | null {
  const res = evaluateCentsExpression(raw, currency.minorDigits, { allowZero: true });
  if (!res.ok || res.cents === undefined || !res.hasOperator) return null;
  return `= ${formatCents(res.cents, currency, { hideZeroDecimals })}`;
}
