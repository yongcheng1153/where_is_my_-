import { CurrencyCode, CurrencyConfig } from '../types';

export const CURRENCIES: Record<CurrencyCode, CurrencyConfig> = {
  TWD: {
    code: 'TWD',
    symbol: 'NT$',
    label: '新台幣 (TWD)',
    minorUnitName: '分（1 元 = 100 分）',
    minorDigits: 2,
  },
  HKD: {
    code: 'HKD',
    symbol: 'HK$',
    label: '港幣 (HKD)',
    minorUnitName: '分（1 元 = 100 分）',
    minorDigits: 2,
  },
  USD: {
    code: 'USD',
    symbol: '$',
    label: '美元 (USD)',
    minorUnitName: 'cent（1 美元 = 100 cents）',
    minorDigits: 2,
  },
  CNY: {
    code: 'CNY',
    symbol: '¥',
    label: '人民幣 (CNY)',
    minorUnitName: '分（1 元 = 100 分）',
    minorDigits: 2,
  },
  EUR: {
    code: 'EUR',
    symbol: '€',
    label: '歐元 (EUR)',
    minorUnitName: 'cent（1 歐元 = 100 cents）',
    minorDigits: 2,
  },
  JPY: {
    code: 'JPY',
    symbol: '¥',
    label: '日圓 (JPY)',
    minorUnitName: '円（無小數）',
    minorDigits: 0,
  },
};

export const CURRENCY_LIST: CurrencyConfig[] = Object.values(CURRENCIES);

export function getCurrencyConfig(code: CurrencyCode | string | undefined): CurrencyConfig {
  if (code && code in CURRENCIES) {
    return CURRENCIES[code as CurrencyCode];
  }
  return CURRENCIES.TWD;
}

/** Integer power of 10 (e.g. 0 -> 1, 2 -> 100). */
function pow10(digits: number): number {
  let result = 1;
  for (let i = 0; i < digits; i += 1) {
    result *= 10;
  }
  return result;
}

export function assertSafeInteger(value: number, label = '金額'): number {
  if (!Number.isSafeInteger(value)) {
    throw new Error(`${label}超出安全整數範圍`);
  }
  return value;
}

export function safeAddMinor(a: number, b: number): number {
  return assertSafeInteger(a + b);
}

export function safeSubMinor(a: number, b: number): number {
  return assertSafeInteger(a - b);
}

export const safeAddCents = safeAddMinor;
export const safeSubCents = safeSubMinor;

/**
 * Splits a positive integer totalCents evenly into `partsCount` integer chunks.
 * Remainder cents are distributed (+1 cent) to the earliest installments so that
 * `sum(result) === totalCents` exactly with zero floating-point drift.
 */
export function splitAmountCentsEvenly(totalCents: number, partsCount: number): number[] {
  const safeTotal = assertSafeInteger(totalCents, '分期總額');
  if (!Number.isInteger(partsCount) || partsCount < 1) {
    throw new Error('分期期數必須為大於等於 1 的整數');
  }
  if (safeTotal < partsCount) {
    throw new Error('分期總額過小，無法平均分攤至每一期');
  }
  const base = Math.floor(safeTotal / partsCount);
  const remainder = safeTotal % partsCount;
  return Array.from({ length: partsCount }, (_, idx) => (idx < remainder ? base + 1 : base));
}

export interface ParseAmountResult {
  ok: boolean;
  minor?: number;
  cents?: number;
  error?: string;
}

/**
 * Strictly parses a decimal text string into an exact integer in minor units / cents
 * using pure string operations (never `parseFloat(x) * 100`).
 */
export function parseAmountToMinor(
  rawInput: string,
  minorDigits: number,
  options?: { allowNegative?: boolean; allowZero?: boolean }
): ParseAmountResult {
  const allowNegative = options?.allowNegative ?? false;
  const allowZero = options?.allowZero ?? false;

  const cleaned = rawInput.trim().replaceAll(',', '').replaceAll(' ', '');
  if (!cleaned) {
    return { ok: false, error: '請輸入金額' };
  }

  let isNegative = false;
  let body = cleaned;
  if (body.startsWith('-')) {
    if (!allowNegative) {
      return { ok: false, error: '金額不可為負數' };
    }
    isNegative = true;
    body = body.slice(1);
  } else if (body.startsWith('+')) {
    body = body.slice(1);
  }

  if (!/^\d+(\.\d+)?$/.test(body)) {
    return { ok: false, error: '請輸入有效的數字格式' };
  }

  const [wholePart, fracPart = ''] = body.split('.');
  if (fracPart.length > minorDigits) {
    if (minorDigits === 0) {
      return { ok: false, error: '此幣別不支援小數' };
    }
    return { ok: false, error: `最多支援 ${minorDigits} 位小數（以最小單位精確儲存）` };
  }

  const scale = pow10(minorDigits);
  const wholeInt = Number(wholePart);
  if (!Number.isSafeInteger(wholeInt)) {
    return { ok: false, error: '金額超出安全整數範圍' };
  }

  const paddedFrac = fracPart.padEnd(minorDigits, '0');
  const fracInt = minorDigits === 0 ? 0 : Number(paddedFrac);

  const absMinor = wholeInt * scale + fracInt;
  if (!Number.isSafeInteger(absMinor)) {
    return { ok: false, error: '金額超出安全整數範圍' };
  }

  const minor = isNegative && absMinor !== 0 ? -absMinor : absMinor;

  if (!allowZero && minor === 0) {
    return { ok: false, error: '金額必須大於 0' };
  }

  return { ok: true, minor, cents: minor };
}

export const parseAmountToCents = parseAmountToMinor;

/** Converts an integer minor unit to a plain unformatted decimal string (e.g. 125050 -> "1250.50"). */
export function minorToDecimalString(
  amountMinor: number,
  minorDigits: number,
  options?: { trimZeroDecimals?: boolean }
): string {
  const safe = assertSafeInteger(amountMinor);
  const isNegative = safe < 0;
  const abs = Math.abs(safe);

  if (minorDigits === 0) {
    return `${isNegative ? '-' : ''}${abs}`;
  }

  const scale = pow10(minorDigits);
  const whole = Math.floor(abs / scale);
  const frac = abs % scale;

  if (options?.trimZeroDecimals && frac === 0) {
    return `${isNegative ? '-' : ''}${whole}`;
  }

  const fracStr = String(frac).padStart(minorDigits, '0');
  return `${isNegative ? '-' : ''}${whole}.${fracStr}`;
}

export const centsToDecimalString = minorToDecimalString;

function addThousandsSeparators(integerStr: string): string {
  return integerStr.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

export interface FormatMinorOptions {
  showSign?: boolean;
  hideZeroDecimals?: boolean;
  includeSymbol?: boolean;
}

/** Formats an integer minor-unit / cents amount cleanly without floating-point arithmetic. */
export function formatMinor(
  amountMinor: number,
  currency: CurrencyConfig,
  options?: FormatMinorOptions
): string {
  const safe = Number.isSafeInteger(amountMinor) ? amountMinor : Math.trunc(amountMinor);
  const showSign = options?.showSign ?? false;
  const hideZeroDecimals = options?.hideZeroDecimals ?? true;
  const includeSymbol = options?.includeSymbol ?? true;

  const isNegative = safe < 0;
  const abs = Math.abs(safe);
  const scale = pow10(currency.minorDigits);
  const whole = Math.floor(abs / scale);
  const frac = currency.minorDigits === 0 ? 0 : abs % scale;

  const wholeFormatted = addThousandsSeparators(String(whole));
  let numberStr = wholeFormatted;

  if (currency.minorDigits > 0 && !(hideZeroDecimals && frac === 0)) {
    const fracStr = String(frac).padStart(currency.minorDigits, '0');
    numberStr = `${wholeFormatted}.${fracStr}`;
  }

  const signPrefix = isNegative ? '−' : showSign && safe > 0 ? '+' : '';
  const symbolPrefix = includeSymbol ? currency.symbol : '';

  return `${signPrefix}${symbolPrefix}${numberStr}`;
}

export const formatCents = formatMinor;
