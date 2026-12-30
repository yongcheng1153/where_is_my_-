import { FormEvent, useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronDown, ChevronUp, Trash2, X } from 'lucide-react';
import {
  Account,
  Category,
  CurrencyConfig,
  Transaction,
  TransactionType,
} from '../types';
import {
  buildInstallmentTransactions,
  dateStringToISO,
  extractDateKey,
  getTodayDateString,
} from '../lib/accounting';
import {
  evaluateCentsExpression,
  formatExpressionDisplay,
  formatExpressionSummary,
} from '../lib/calculator';
import {
  centsToDecimalString,
  formatCents,
  parseAmountToCents,
  splitAmountCentsEvenly,
} from '../lib/money';
import {
  getFrequentTags,
  getLastUsedAccountId,
  getLastUsedToAccountId,
  saveLastUsedAccounts,
  sortCategoriesByFrequency,
} from '../lib/preferences';
import { createId } from '../lib/seed';
import { useBodyScrollLock } from '../lib/useBodyScrollLock';
import { TransactionKeypad } from './TransactionKeypad';

interface TransactionSheetProps {
  open: boolean;
  editingTransaction: Transaction | null;
  /** Optional template pre-filled when duplicating the last transaction or from URL shortcut */
  templateTransaction?: Transaction | null;
  /** Distinguishes duplicating a previous transaction from confirming a URL shortcut draft */
  prefillSource?: 'duplicate' | 'shortcut';
  /** Optional account default (e.g. currently selected pill on home) */
  defaultAccountId?: string | null;
  accounts: Account[];
  categories: Category[];
  /** Historical transactions used to rank categories and tags by frequency */
  allTransactions: Transaction[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onClose: () => void;
  onSave: (txs: Transaction[]) => Promise<void>;
  onDelete: (tx: Transaction) => Promise<void>;
}

const TYPE_TABS: Array<{ value: TransactionType; label: string }> = [
  { value: 'expense', label: '支出' },
  { value: 'income', label: '收入' },
  { value: 'transfer', label: '轉帳' },
];

export function TransactionSheet({
  open,
  editingTransaction,
  templateTransaction,
  prefillSource = 'duplicate',
  defaultAccountId,
  accounts,
  categories,
  allTransactions,
  currency,
  hideZeroDecimals,
  onClose,
  onSave,
  onDelete,
}: TransactionSheetProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((a) => !a.isArchived),
    [accounts]
  );

  const [type, setType] = useState<TransactionType>('expense');
  const [amountExpr, setAmountExpr] = useState('');
  const [feeText, setFeeText] = useState('');
  const [date, setDate] = useState(getTodayDateString());
  const [accountId, setAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [note, setNote] = useState('');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [customTagInput, setCustomTagInput] = useState('');
  const [installmentCountText, setInstallmentCountText] = useState('1');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [showKeypad, setShowKeypad] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectableAccounts = useMemo(() => {
    if (!editingTransaction) return activeAccounts;
    const ids = new Set(activeAccounts.map((a) => a.id));
    const extras = accounts.filter(
      (a) =>
        !ids.has(a.id) &&
        (a.id === editingTransaction.accountId || a.id === editingTransaction.toAccountId)
    );
    return [...activeAccounts, ...extras];
  }, [activeAccounts, accounts, editingTransaction]);

  // Categories sorted strictly by historical usage frequency
  const sortedCategories = useMemo(() => {
    if (type === 'transfer') return [];
    return sortCategoriesByFrequency(
      categories,
      allTransactions,
      type,
      editingTransaction?.categoryId
    );
  }, [categories, allTransactions, type, editingTransaction]);

  // Frequently used tags for 1-tap toggle
  const frequentTags = useMemo(() => getFrequentTags(allTransactions, 8), [allTransactions]);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setShowKeypad(true);
    setCustomTagInput('');

    const sourceTx = editingTransaction ?? templateTransaction ?? null;
    if (sourceTx) {
      const lastUsedAcct = getLastUsedAccountId();
      const fallbackAcct =
        (defaultAccountId && activeAccounts.some((a) => a.id === defaultAccountId)
          ? defaultAccountId
          : null) ??
        (lastUsedAcct && activeAccounts.some((a) => a.id === lastUsedAcct)
          ? lastUsedAcct
          : null) ??
        activeAccounts[0]?.id ??
        accounts[0]?.id ??
        '';
      setType(sourceTx.type);
      setAmountExpr(
        sourceTx.amountCents > 0
          ? centsToDecimalString(sourceTx.amountCents, currency.minorDigits, {
              trimZeroDecimals: true,
            })
          : ''
      );
      setFeeText(
        sourceTx.feeCents && sourceTx.feeCents > 0
          ? centsToDecimalString(sourceTx.feeCents, currency.minorDigits, {
              trimZeroDecimals: true,
            })
          : ''
      );
      // When duplicating or confirming a shortcut draft, always default to TODAY.
      setDate(editingTransaction ? extractDateKey(sourceTx.occurredAtISO) : getTodayDateString());
      setAccountId(sourceTx.accountId || fallbackAcct);
      setToAccountId(sourceTx.toAccountId ?? '');
      setCategoryId(sourceTx.categoryId ?? '');
      setNote(sourceTx.note);
      setSelectedTags([...(sourceTx.tags ?? [])]);
      setInstallmentCountText('1');
      setShowAdvanced(Boolean(sourceTx.feeCents && sourceTx.feeCents > 0));
    } else {
      const lastUsedAcct = getLastUsedAccountId();
      const lastUsedToAcct = getLastUsedToAccountId();
      const validDefault =
        (defaultAccountId && activeAccounts.some((a) => a.id === defaultAccountId)
          ? defaultAccountId
          : null) ??
        (lastUsedAcct && activeAccounts.some((a) => a.id === lastUsedAcct)
          ? lastUsedAcct
          : null) ??
        activeAccounts[0]?.id ??
        accounts[0]?.id ??
        '';
      const validDst =
        (lastUsedToAcct && lastUsedToAcct !== validDefault && activeAccounts.some((a) => a.id === lastUsedToAcct)
          ? lastUsedToAcct
          : null) ??
        activeAccounts.find((a) => a.id !== validDefault)?.id ??
        '';
      const topExpenseCats = sortCategoriesByFrequency(categories, allTransactions, 'expense');

      setType('expense');
      setAmountExpr('');
      setFeeText('');
      setDate(getTodayDateString());
      setAccountId(validDefault);
      setToAccountId(validDst);
      setCategoryId(topExpenseCats[0]?.id ?? '');
      setNote('');
      setSelectedTags([]);
      setInstallmentCountText('1');
      setShowAdvanced(false);
    }
  }, [
    open,
    editingTransaction,
    templateTransaction,
    defaultAccountId,
    activeAccounts,
    accounts,
    categories,
    allTransactions,
    currency.minorDigits,
  ]);

  useEffect(() => {
    if (!open || type === 'transfer') return;
    const valid = sortedCategories.some((c) => c.id === categoryId);
    if (!valid) {
      setCategoryId(sortedCategories[0]?.id ?? '');
    }
  }, [open, type, sortedCategories, categoryId]);

  useEffect(() => {
    if (!open || type !== 'transfer') return;
    if (!toAccountId || toAccountId === accountId) {
      const alt = selectableAccounts.find((a) => a.id !== accountId)?.id ?? '';
      setToAccountId(alt);
    }
  }, [open, type, accountId, toAccountId, selectableAccounts]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  useBodyScrollLock(open);

  if (!open) return null;

  const evalResult = amountExpr.trim()
    ? evaluateCentsExpression(amountExpr, currency.minorDigits)
    : { ok: false, hasOperator: false, error: undefined };

  const exprSummary = formatExpressionSummary(amountExpr, currency, hideZeroDecimals);

  const parsedInstallments = Number(installmentCountText);
  const installmentPreview =
    !editingTransaction &&
    type === 'expense' &&
    evalResult.ok &&
    evalResult.cents &&
    Number.isInteger(parsedInstallments) &&
    parsedInstallments > 1 &&
    parsedInstallments <= 60 &&
    evalResult.cents >= parsedInstallments
      ? splitAmountCentsEvenly(evalResult.cents, parsedInstallments)
      : null;

  const handleToggleTag = (tag: string) => {
    setSelectedTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const handleAddCustomTag = () => {
    const cleaned = customTagInput.replace(/^#/, '').trim();
    if (!cleaned) return;
    if (!selectedTags.includes(cleaned)) {
      setSelectedTags((prev) => [...prev, cleaned]);
    }
    setCustomTagInput('');
  };

  const handleSwapTransferAccounts = () => {
    const prevSrc = accountId;
    setAccountId(toAccountId);
    setToAccountId(prevSrc);
  };

  const commitSave = async () => {
    setErrorMsg(null);

    const parsed = evaluateCentsExpression(amountExpr, currency.minorDigits);
    if (!parsed.ok || !parsed.cents) {
      setErrorMsg(parsed.error ?? '請輸入有效金額');
      return;
    }

    if (!accountId) {
      setErrorMsg('請選擇帳戶');
      return;
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setErrorMsg('請選擇有效日期');
      return;
    }

    let feeCents = 0;
    if (type === 'transfer') {
      if (!toAccountId) {
        setErrorMsg('請選擇轉入帳戶');
        return;
      }
      if (toAccountId === accountId) {
        setErrorMsg('轉出與轉入帳戶不可相同');
        return;
      }
      if (feeText.trim()) {
        const parsedFee = parseAmountToCents(feeText, currency.minorDigits, { allowZero: true });
        if (!parsedFee.ok || parsedFee.cents === undefined) {
          setErrorMsg(`手續費格式錯誤：${parsedFee.error ?? '請檢查數值'}`);
          return;
        }
        feeCents = parsedFee.cents;
      }
    }

    // Merge any pending custom tag typed without pressing enter
    const pendingTag = customTagInput.replace(/^#/, '').trim();
    const finalTags = pendingTag && !selectedTags.includes(pendingTag)
      ? [...selectedTags, pendingTag]
      : selectedTags;

    const now = new Date().toISOString();
    const occurredAtISO = editingTransaction
      ? date === extractDateKey(editingTransaction.occurredAtISO)
        ? editingTransaction.occurredAtISO
        : dateStringToISO(date)
      : dateStringToISO(date);

    // Remember last-used account(s) for next quick entry
    saveLastUsedAccounts(accountId, type === 'transfer' ? toAccountId : undefined);

    if (!editingTransaction && type === 'expense' && parsedInstallments > 1) {
      if (!Number.isInteger(parsedInstallments) || parsedInstallments > 60) {
        setErrorMsg('分期期數需為 1 至 60 之間的整數');
        return;
      }
      if (parsed.cents < parsedInstallments) {
        setErrorMsg('總金額過小，無法平均分攤至每一期');
        return;
      }
      const rows = buildInstallmentTransactions({
        base: {
          type: 'expense',
          feeCents: 0,
          accountId,
          categoryId: categoryId || undefined,
          note: note.trim(),
          tags: finalTags,
          createdAt: now,
          updatedAt: now,
        },
        totalAmountCents: parsed.cents,
        startOccurredAtISO: occurredAtISO,
        installmentCount: parsedInstallments,
      });
      try {
        setSaving(true);
        await onSave(rows);
        onClose();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : '儲存失敗，請再試一次');
      } finally {
        setSaving(false);
      }
      return;
    }

    const record: Transaction = {
      id: editingTransaction?.id ?? createId('tx'),
      type,
      amountCents: parsed.cents,
      feeCents: type === 'transfer' ? feeCents : 0,
      occurredAtISO,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      categoryId: type !== 'transfer' ? categoryId || undefined : undefined,
      note: note.trim(),
      tags: finalTags,
      installment: editingTransaction?.installment,
      createdAt: editingTransaction?.createdAt ?? now,
      updatedAt: now,
    };

    try {
      setSaving(true);
      await onSave([record]);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '儲存失敗，請再試一次');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await commitSave();
  };

  const handleKeypadPrimary = () => {
    if (evalResult.hasOperator) {
      const evaluated = evaluateCentsExpression(amountExpr, currency.minorDigits, { allowZero: true });
      if (evaluated.ok && evaluated.cents !== undefined) {
        setAmountExpr(
          centsToDecimalString(evaluated.cents, currency.minorDigits, { trimZeroDecimals: true })
        );
        setErrorMsg(null);
      } else {
        setErrorMsg(evaluated.error ?? '運算式有誤');
      }
      return;
    }
    void commitSave();
  };

  const handleDeleteClick = async () => {
    if (!editingTransaction) return;
    try {
      setSaving(true);
      await onDelete(editingTransaction);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '刪除失敗，請再試一次');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center overscroll-none animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-sheet-title"
    >
      {/* Dedicated backdrop swallows background touch-scroll without affecting inner form scroll */}
      <div
        className="absolute inset-0 bg-slate-900/45 backdrop-blur-[2px] touch-none"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative w-full md:max-w-lg bg-white rounded-t-3xl md:rounded-2xl max-h-[94dvh] flex flex-col overflow-hidden overscroll-none animate-sheet-up shadow-xl">
        {/* Mobile grab handle */}
        <div className="md:hidden pt-2 pb-1 flex justify-center shrink-0 touch-none">
          <div className="w-10 h-1 rounded-full bg-slate-300" aria-hidden="true" />
        </div>

        {/* Sheet Header */}
        <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0 touch-none">
          <div className="min-w-0">
            <h2 id="tx-sheet-title" className="text-base font-semibold text-slate-900">
              {editingTransaction
                ? '編輯紀錄'
                : templateTransaction
                  ? prefillSource === 'shortcut'
                    ? '確認新增紀錄'
                    : '複製上一筆'
                  : '記一筆'}
            </h2>
            {!editingTransaction && templateTransaction && prefillSource === 'shortcut' && (
              <p className="text-[11px] text-slate-500 mt-0.5">
                已依網址參數預填（尚未寫入帳本，請確認後儲存）
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            {editingTransaction && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDeleteClick}
                aria-label="刪除此筆紀錄"
                className="w-10 h-10 flex items-center justify-center rounded-xl text-[#B33A3A] hover:bg-[#B33A3A]/10 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉視窗"
              className="w-10 h-10 -mr-2 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Form Fields */}
        <form
          id="tx-form"
          onSubmit={handleSubmit}
          className="overflow-y-auto overscroll-contain px-5 py-3.5 space-y-3.5 flex-1"
        >
          {/* Type Switcher */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl">
            {TYPE_TABS.map((tab) => {
              const active = type === tab.value;
              const activeStyle =
                tab.value === 'expense'
                  ? 'bg-white text-[#B33A3A] shadow-xs'
                  : tab.value === 'income'
                    ? 'bg-white text-[#0F5C4D] shadow-xs'
                    : 'bg-white text-slate-900 shadow-xs';
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setType(tab.value)}
                  className={`min-h-[40px] text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                    active ? activeStyle : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Amount Display Input (supports hardware typing & custom keypad) */}
          <div className="bg-slate-50 border border-slate-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-2 focus-within:ring-2 focus-within:ring-[#0F5C4D]/30 focus-within:border-[#0F5C4D]">
            <span className="text-base font-mono text-slate-400 shrink-0">{currency.symbol}</span>
            <input
              type="text"
              inputMode="none"
              value={amountExpr ? formatExpressionDisplay(amountExpr) : ''}
              onChange={(e) => setAmountExpr(e.target.value.replaceAll(' ', '').replaceAll('−', '-'))}
              onFocus={() => setShowKeypad(true)}
              placeholder={currency.minorDigits === 0 ? '0' : '0.00'}
              aria-label="交易金額（支援加減運算）"
              className="flex-1 min-w-0 bg-transparent text-right text-2xl font-bold font-mono tabular-nums text-slate-900 placeholder:text-slate-300 focus:outline-none"
            />
            {exprSummary && (
              <span className="text-xs font-mono tabular-nums font-semibold text-[#0F5C4D] whitespace-nowrap shrink-0">
                {exprSummary}
              </span>
            )}
          </div>

          {/* Category Quick Selection (Sorted by Historical Frequency) */}
          {type !== 'transfer' ? (
            <div>
              <div className="flex items-baseline justify-between mb-1.5">
                <span className="text-xs font-medium text-slate-500">分類（依常用順序）</span>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {sortedCategories.map((cat) => {
                  const selected = categoryId === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(cat.id)}
                      className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      {cat.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-end gap-2">
              <div className="min-w-0">
                <label htmlFor="tx-src-acct" className="block text-xs font-medium text-slate-500 mb-1">
                  轉出帳戶
                </label>
                <select
                  id="tx-src-acct"
                  value={accountId}
                  onChange={(e) => setAccountId(e.target.value)}
                  className="w-full min-w-0 h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
                >
                  {selectableAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={handleSwapTransferAccounts}
                aria-label="對調轉出與轉入帳戶"
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeftRight className="w-4 h-4" />
              </button>
              <div className="min-w-0">
                <label htmlFor="tx-dst-acct" className="block text-xs font-medium text-slate-500 mb-1">
                  轉入帳戶
                </label>
                <select
                  id="tx-dst-acct"
                  value={toAccountId}
                  onChange={(e) => setToAccountId(e.target.value)}
                  className="w-full min-w-0 h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
                >
                  {selectableAccounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Compact Date + Account Row */}
          <div
            className={`grid gap-2.5 ${
              type === 'transfer' ? 'grid-cols-1' : 'grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]'
            }`}
          >
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              aria-label="交易日期"
              className="block w-full min-w-0 max-w-full h-11 px-2.5 sm:px-3 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-xs md:font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
            />
            {type !== 'transfer' && (
              <select
                value={accountId}
                onChange={(e) => setAccountId(e.target.value)}
                aria-label="選擇帳戶"
                className="w-full min-w-0 max-w-full h-11 px-2.5 sm:px-3 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
              >
                {selectableAccounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Note input (hides custom keypad while typing text so OS keyboard has room) */}
          <input
            type="text"
            value={note}
            onFocus={() => setShowKeypad(false)}
            onChange={(e) => setNote(e.target.value)}
            placeholder={type === 'transfer' ? '備註（轉帳本金不計入損益）' : '寫點備註，例如：午餐便當…'}
            maxLength={120}
            className="w-full min-w-0 h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
          />

          {/* Quick-Select Frequent Tags */}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {Array.from(new Set([...frequentTags, ...selectedTags])).map((tag) => {
              const active = selectedTags.includes(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleToggleTag(tag)}
                  className={`min-h-[34px] px-3 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F5C4D]/12 text-[#0F5C4D] border-[#0F5C4D]/35'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  #{tag}
                </button>
              );
            })}
          </div>

          {/* Collapsible Advanced Options (Custom Tag / Transfer Fee / Installment) */}
          <div>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-xs font-medium text-slate-500 hover:text-slate-800 inline-flex items-center gap-1 cursor-pointer py-1"
            >
              {showAdvanced ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              更多選項（{type === 'transfer' ? '手續費、自訂標籤' : '分期期數、自訂標籤'}）
            </button>

            {showAdvanced && (
              <div className="mt-2 space-y-2.5 pt-2.5 border-t border-slate-100">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customTagInput}
                    onFocus={() => setShowKeypad(false)}
                    onChange={(e) => setCustomTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomTag();
                      }
                    }}
                    placeholder="自訂新標籤"
                    className="flex-1 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomTag}
                    className="h-10 px-3.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    加入
                  </button>
                </div>

                {type === 'transfer' && (
                  <input
                    type="text"
                    inputMode="decimal"
                    value={feeText}
                    onFocus={() => setShowKeypad(false)}
                    onChange={(e) => setFeeText(e.target.value)}
                    placeholder="轉帳手續費（選填，計入支出）"
                    className="w-full h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums"
                  />
                )}

                {!editingTransaction && type === 'expense' && (
                  <div className="flex items-center justify-between gap-3">
                    <label htmlFor="tx-inst" className="text-xs text-slate-600">
                      分期攤提期數（1 = 不分期）
                    </label>
                    <input
                      id="tx-inst"
                      type="number"
                      min={1}
                      max={60}
                      value={installmentCountText}
                      onFocus={() => setShowKeypad(false)}
                      onChange={(e) => setInstallmentCountText(e.target.value)}
                      className="w-24 h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-xs font-mono tabular-nums text-right"
                    />
                  </div>
                )}

                {installmentPreview && (
                  <p className="text-[11px] font-mono tabular-nums text-slate-600 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                    拆為 {installmentPreview.length} 期逐月入帳 · 首期 {formatCents(installmentPreview[0], currency, { hideZeroDecimals })}
                  </p>
                )}
              </div>
            )}
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="text-xs font-medium text-[#B33A3A] bg-[#B33A3A]/8 border border-[#B33A3A]/20 rounded-xl px-3.5 py-2"
            >
              {errorMsg}
            </p>
          )}
        </form>

        {/* Pinned Bottom Custom Keypad or Save Bar (respects iOS/Android safe-area-inset) */}
        <div className="px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] border-t border-slate-100 bg-white shrink-0 overscroll-none">
          {showKeypad ? (
            <TransactionKeypad
              value={amountExpr}
              minorDigits={currency.minorDigits}
              hasOperator={evalResult.hasOperator}
              onChange={(next) => {
                setAmountExpr(next);
                if (errorMsg) setErrorMsg(null);
              }}
              onEvaluateOrSubmit={handleKeypadPrimary}
            />
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowKeypad(true)}
                className="min-h-[48px] px-4 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                數字鍵盤
              </button>
              <button
                type="submit"
                form="tx-form"
                disabled={saving}
                className="flex-1 min-h-[48px] rounded-xl bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-sm font-semibold transition-colors disabled:opacity-60 cursor-pointer"
              >
                {saving
                  ? '儲存中…'
                  : editingTransaction
                    ? '儲存變更'
                    : installmentPreview
                      ? `建立 ${installmentPreview.length} 期分期`
                      : '儲存紀錄'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
