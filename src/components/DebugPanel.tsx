import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { FileJson, Upload } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  Account,
  AccountType,
  AppSettings,
  BudgetRule,
  CURRENT_SCHEMA_VERSION,
  Category,
  CurrencyConfig,
  ImportMode,
  ImportPreview,
  StorageBackend,
  Transaction,
  TransactionType,
} from '../types';
import {
  buildInstallmentTransactions,
  computeAccountBalanceBreakdowns,
  computeBudgetProgress,
  computeMonthProfitLoss,
  dateStringToISO,
  expandInstallments,
  extractDateKey,
  getTodayDateString,
} from '../lib/accounting';
import { buildJsonBackup, parseJsonImport, triggerFileDownload } from '../lib/exportImport';
import { formatCents, parseAmountToCents, safeAddCents } from '../lib/money';
import { createId } from '../lib/seed';
import { MonthPicker } from './MonthPicker';

interface DebugPanelProps {
  month: string;
  onMonthChange: (month: string) => void;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings: AppSettings;
  currency: CurrencyConfig;
  storageBackend: StorageBackend;
  onSaveAccount: (account: Account) => Promise<void>;
  onSaveTransactions: (txs: Transaction[]) => Promise<void>;
  onApplyImport: (preview: ImportPreview, mode: ImportMode) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function DebugPanel({
  month,
  onMonthChange,
  accounts,
  categories,
  transactions,
  budgetRules,
  settings,
  currency,
  storageBackend,
  onSaveAccount,
  onSaveTransactions,
  onApplyImport,
  onNotify,
}: DebugPanelProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Quick account form
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState<AccountType>('bank');
  const [acctInitText, setAcctInitText] = useState('0');
  const [acctErr, setAcctErr] = useState<string | null>(null);

  // Quick transaction form
  const [txType, setTxType] = useState<TransactionType>('expense');
  const [txAmountText, setTxAmountText] = useState('');
  const [txDate, setTxDate] = useState(getTodayDateString());
  const [txAccountId, setTxAccountId] = useState(accounts[0]?.id ?? '');
  const [txToAccountId, setTxToAccountId] = useState(accounts[1]?.id ?? accounts[0]?.id ?? '');
  const [txCategoryId, setTxCategoryId] = useState(
    categories.find((c) => c.kind === 'expense')?.id ?? ''
  );
  const [txInstallments, setTxInstallments] = useState('1');
  const [txNote, setTxNote] = useState('');
  const [txTags, setTxTags] = useState('debug');
  const [txErr, setTxErr] = useState<string | null>(null);

  // Inline JSON import status
  const [importStatus, setImportStatus] = useState<{
    preview: ImportPreview;
    error?: string;
  } | null>(null);

  const expanded = useMemo(() => expandInstallments(transactions), [transactions]);
  const accountBreakdowns = useMemo(
    () => computeAccountBalanceBreakdowns(accounts, expanded),
    [accounts, expanded]
  );
  const monthPnl = useMemo(
    () => computeMonthProfitLoss(month, expanded),
    [month, expanded]
  );
  const budgetProgress = useMemo(
    () => computeBudgetProgress(month, categories, expanded, budgetRules),
    [month, categories, expanded, budgetRules]
  );

  // Group installment rows to verify total sum === original amountCents (no double counting)
  const installmentGroups = useMemo(() => {
    const groups = new Map<string, Transaction[]>();
    for (const tx of expanded) {
      if (!tx.installment || tx.installment.total <= 1) continue;
      const list = groups.get(tx.installment.groupId) ?? [];
      list.push(tx);
      groups.set(tx.installment.groupId, list);
    }
    return Array.from(groups.entries()).map(([groupId, rows]) => {
      const sorted = [...rows].sort(
        (a, b) => (a.installment?.current ?? 0) - (b.installment?.current ?? 0)
      );
      const sumCents = sorted.reduce((acc, r) => safeAddCents(acc, r.amountCents), 0);
      const currentMonthCents = sorted
        .filter((r) => r.occurredAtISO.startsWith(month))
        .reduce((acc, r) => safeAddCents(acc, r.amountCents), 0);
      return {
        groupId,
        note: sorted[0]?.note ?? '',
        totalPeriods: sorted[0]?.installment?.total ?? sorted.length,
        rows: sorted,
        sumCents,
        currentMonthCents,
      };
    });
  }, [expanded, month]);

  const activeCategoryChoices = categories.filter(
    (c) => c.kind === (txType === 'income' ? 'income' : 'expense') && !c.isArchived
  );

  const handleQuickAddAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAcctErr(null);
    if (!acctName.trim()) {
      setAcctErr('請輸入帳戶名稱');
      return;
    }
    const parsed = parseAmountToCents(acctInitText || '0', currency.minorDigits, {
      allowNegative: true,
      allowZero: true,
    });
    if (!parsed.ok || parsed.cents === undefined) {
      setAcctErr(parsed.error ?? '期初餘額格式錯誤');
      return;
    }
    const now = new Date().toISOString();
    await onSaveAccount({
      id: createId('acct'),
      name: acctName.trim(),
      type: acctType,
      initialBalanceCents: parsed.cents,
      currency: currency.code,
      isArchived: false,
      sortOrder: accounts.length,
      createdAt: now,
      updatedAt: now,
    });
    setAcctName('');
    setAcctInitText('0');
    onNotify('已透過除錯面板新增帳戶');
  };

  const handleQuickAddTx = async (e: FormEvent) => {
    e.preventDefault();
    setTxErr(null);
    const parsed = parseAmountToCents(txAmountText, currency.minorDigits);
    if (!parsed.ok || !parsed.cents) {
      setTxErr(parsed.error ?? '金額格式錯誤');
      return;
    }
    if (!txAccountId) {
      setTxErr('請選擇帳戶');
      return;
    }
    if (txType === 'transfer' && (!txToAccountId || txToAccountId === txAccountId)) {
      setTxErr('轉帳目標帳戶需與轉出帳戶不同');
      return;
    }

    const tags = txTags
      .split(/[,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    const occurredAtISO = dateStringToISO(txDate);
    const now = new Date().toISOString();
    const nInst = Number(txInstallments);

    if (txType === 'expense' && Number.isInteger(nInst) && nInst > 1) {
      if (nInst > 60) {
        setTxErr('分期期數上限為 60 期');
        return;
      }
      if (parsed.cents < nInst) {
        setTxErr('總額過小，無法拆分為多期整數');
        return;
      }
      const rows = buildInstallmentTransactions({
        base: {
          type: 'expense',
          feeCents: 0,
          accountId: txAccountId,
          categoryId: txCategoryId || undefined,
          note: txNote.trim() || `分期測試 ${nInst} 期`,
          tags,
          createdAt: now,
          updatedAt: now,
        },
        totalAmountCents: parsed.cents,
        startOccurredAtISO: occurredAtISO,
        installmentCount: nInst,
      });
      await onSaveTransactions(rows);
      setTxAmountText('');
      setTxNote('');
      setTxInstallments('1');
      onMonthChange(txDate.slice(0, 7));
      onNotify(`已建立 ${rows.length} 期分期明細（總額 ${formatCents(parsed.cents, currency, { hideZeroDecimals: false })}）`);
      return;
    }

    const entry: Transaction = {
      id: createId('tx'),
      type: txType,
      amountCents: parsed.cents,
      feeCents: 0,
      occurredAtISO,
      accountId: txAccountId,
      toAccountId: txType === 'transfer' ? txToAccountId : undefined,
      categoryId: txType !== 'transfer' ? txCategoryId || undefined : undefined,
      note: txNote.trim(),
      tags,
      createdAt: now,
      updatedAt: now,
    };
    await onSaveTransactions([entry]);
    setTxAmountText('');
    setTxNote('');
    onMonthChange(txDate.slice(0, 7));
    onNotify(`已新增 ${txType} 測試交易`);
  };

  const handleExportJson = () => {
    const content = buildJsonBackup({ accounts, categories, transactions, budgetRules, settings });
    triggerFileDownload(
      content,
      `cheng-ledger-debug-v${CURRENT_SCHEMA_VERSION}-${getTodayDateString()}.json`,
      'application/json;charset=utf-8'
    );
    onNotify('已匯出 JSON（含 schemaVersion）');
  };

  const handlePickJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const rawText = await file.text();
    const preview = parseJsonImport({
      rawText,
      fileName: file.name,
      existingAccounts: accounts,
      existingCategories: categories,
      currentCurrency: settings.currency,
    });
    setImportStatus({ preview });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">除錯驗證面板</h1>
          <p className="text-xs text-slate-500 mt-0.5 font-mono">
            Storage: {storageBackend === 'indexeddb' ? 'IndexedDB' : 'localStorage fallback'} · Schema v{CURRENT_SCHEMA_VERSION} · 原始筆數 {transactions.length}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <MonthPicker month={month} onChange={onMonthChange} />
          <button
            type="button"
            onClick={handleExportJson}
            className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileJson className="w-3.5 h-3.5" />
            匯出 JSON
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            onChange={handlePickJson}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            匯入 JSON
          </button>
        </div>
      </div>

      {/* Inline JSON import schema check result */}
      {importStatus && (
        <section className="bg-white border border-slate-300 rounded-2xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                JSON 匯入驗證：{importStatus.preview.fileName}
              </p>
              <p className="text-xs text-slate-500 font-mono mt-0.5">
                偵測版本：v{importStatus.preview.detectedSchemaVersion ?? '?'} · 帳戶 {importStatus.preview.accounts.length} · 分類 {importStatus.preview.categories.length} · 交易 {importStatus.preview.transactions.length} · 預算 {importStatus.preview.budgetRules.length}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setImportStatus(null)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              關閉
            </button>
          </div>
          {importStatus.preview.errors.length > 0 && (
            <p className="text-xs font-medium text-[#B33A3A]">
              {importStatus.preview.errors.join(' ')}
            </p>
          )}
          {importStatus.preview.warnings.length > 0 && (
            <p className="text-xs text-amber-800">
              {importStatus.preview.warnings.slice(0, 4).join(' / ')}
            </p>
          )}
          {importStatus.preview.errors.length === 0 && (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onApplyImport(importStatus.preview, 'merge');
                  setImportStatus(null);
                  onNotify('已合併匯入 JSON');
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer"
              >
                合併匯入
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onApplyImport(importStatus.preview, 'replace');
                  setImportStatus(null);
                  onNotify('已覆蓋還原 JSON');
                }}
                className="min-h-[38px] px-4 rounded-lg bg-[#B33A3A] text-white text-xs font-semibold cursor-pointer"
              >
                覆蓋還原
              </button>
            </div>
          )}
        </section>
      )}

      {/* Quick Create Forms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Quick Add Account */}
        <form
          onSubmit={handleQuickAddAccount}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <h2 className="text-sm font-semibold text-slate-900">快速新增帳戶 (Account)</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={acctName}
              onChange={(e) => setAcctName(e.target.value)}
              placeholder="帳戶名稱"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            />
            <select
              value={acctType}
              onChange={(e) => setAcctType(e.target.value as AccountType)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            >
              {(Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]).map((t) => (
                <option key={t} value={t}>
                  {t} ({ACCOUNT_TYPE_LABELS[t]})
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="decimal"
              value={acctInitText}
              onChange={(e) => setAcctInitText(e.target.value)}
              placeholder="期初金額"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums"
            />
          </div>
          {acctErr && <p className="text-xs text-[#B33A3A]">{acctErr}</p>}
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            新增帳戶
          </button>
        </form>

        {/* Quick Add Transaction (expense / income / transfer + installment) */}
        <form
          onSubmit={handleQuickAddTx}
          className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">快速新增交易 (Transaction)</h2>
            <div className="inline-flex p-0.5 bg-slate-100 rounded-lg">
              {(['expense', 'income', 'transfer'] as TransactionType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setTxType(t);
                    if (t !== 'transfer') {
                      const firstCat = categories.find((c) => c.kind === t && !c.isArchived);
                      if (firstCat) setTxCategoryId(firstCat.id);
                    }
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                    txType === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              inputMode="decimal"
              value={txAmountText}
              onChange={(e) => setTxAmountText(e.target.value)}
              placeholder={`金額 (${currency.symbol})`}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums"
            />
            <input
              type="date"
              value={txDate}
              onChange={(e) => setTxDate(e.target.value)}
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums"
            />
            <select
              value={txAccountId}
              onChange={(e) => setTxAccountId(e.target.value)}
              className="h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm col-span-2 sm:col-span-1"
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {txType === 'transfer' ? `出：${a.name}` : a.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {txType === 'transfer' ? (
              <select
                value={txToAccountId}
                onChange={(e) => setTxToAccountId(e.target.value)}
                className="h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              >
                {accounts.map((a) => (
                  <option key={a.id} value={a.id}>
                    入：{a.name}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={txCategoryId}
                onChange={(e) => setTxCategoryId(e.target.value)}
                className="h-10 px-2.5 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              >
                {activeCategoryChoices.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}

            <input
              type="text"
              value={txNote}
              onChange={(e) => setTxNote(e.target.value)}
              placeholder="備註"
              className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
            />

            {txType === 'expense' ? (
              <input
                type="number"
                min={1}
                max={60}
                value={txInstallments}
                onChange={(e) => setTxInstallments(e.target.value)}
                placeholder="分期期數"
                aria-label="分期期數"
                className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums"
              />
            ) : (
              <input
                type="text"
                value={txTags}
                onChange={(e) => setTxTags(e.target.value)}
                placeholder="標籤（逗號分隔）"
                className="h-10 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm"
              />
            )}
          </div>

          {txErr && <p className="text-xs text-[#B33A3A]">{txErr}</p>}
          <button
            type="submit"
            className="min-h-[40px] px-4 rounded-xl bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer"
          >
            {txType === 'expense' && Number(txInstallments) > 1
              ? `建立 ${txInstallments} 期分期交易`
              : `新增 ${txType} 交易`}
          </button>
        </form>
      </div>

      {/* Verification Table 1: Monthly P&L */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          {month} 損益驗證（只計 expense 與 income，排除 transfer 本金）
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm font-mono tabular-nums">
          <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-[11px] font-sans text-slate-500">收入 (income)</p>
            <p className="font-semibold text-[#0F5C4D] mt-1">
              {monthPnl.incomeCents.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500">
              {formatCents(monthPnl.incomeCents, currency, { hideZeroDecimals: false })}
            </p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-[11px] font-sans text-slate-500">支出 (expense)</p>
            <p className="font-semibold text-[#B33A3A] mt-1">
              {monthPnl.expenseTransactionsCents.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500">
              {formatCents(monthPnl.expenseTransactionsCents, currency, { hideZeroDecimals: false })}
            </p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-[11px] font-sans text-slate-500">轉帳手續費</p>
            <p className="font-semibold text-[#B33A3A] mt-1">
              {monthPnl.transferFeeCents.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500">計入支出</p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-[11px] font-sans text-slate-500">本月損益 (Net)</p>
            <p className="font-semibold text-slate-900 mt-1">
              {monthPnl.netCents.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500">
              {formatCents(monthPnl.netCents, currency, { showSign: true, hideZeroDecimals: false })}
            </p>
          </div>
          <div className="bg-slate-50 rounded-xl p-3">
            <p className="text-[11px] font-sans text-slate-500">已排除轉帳 (transfer)</p>
            <p className="font-semibold text-slate-600 mt-1">
              {monthPnl.excludedTransferCents.toLocaleString('en-US')}
            </p>
            <p className="text-[11px] text-slate-500">{monthPnl.transferCount} 筆</p>
          </div>
        </div>
      </section>

      {/* Verification Table 2: Real-time Account Balances */}
      <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">
            帳戶即時餘額驗算（initialBalanceCents + 收入 − 支出 + 轉入 − 轉出）
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs font-mono tabular-nums">
            <thead className="bg-slate-50 text-slate-500 font-sans border-b border-slate-100">
              <tr>
                <th className="text-left font-medium px-4 py-2.5">帳戶</th>
                <th className="text-right font-medium px-3 py-2.5">期初</th>
                <th className="text-right font-medium px-3 py-2.5">+ 收入</th>
                <th className="text-right font-medium px-3 py-2.5">− 支出</th>
                <th className="text-right font-medium px-3 py-2.5">+ 轉入</th>
                <th className="text-right font-medium px-3 py-2.5">− 轉出</th>
                <th className="text-right font-medium px-4 py-2.5">即時餘額 (cents)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {accountBreakdowns.map((row) => (
                <tr key={row.accountId}>
                  <td className="px-4 py-2.5 font-sans font-medium text-slate-900 whitespace-nowrap">
                    {row.accountName}
                  </td>
                  <td className="px-3 py-2.5 text-right text-slate-600">{row.initialBalanceCents}</td>
                  <td className="px-3 py-2.5 text-right text-[#0F5C4D]">{row.incomeCents}</td>
                  <td className="px-3 py-2.5 text-right text-[#B33A3A]">{row.expenseCents}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">{row.transferInCents}</td>
                  <td className="px-3 py-2.5 text-right text-slate-700">{row.transferOutCents}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                    {row.currentBalanceCents} ({formatCents(row.currentBalanceCents, currency, { hideZeroDecimals: false })})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Verification Table 3: Installment Amortization Groups */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">
          分期攤提展開檢查（確認逐月分攤且無重複灌水）
        </h2>
        {installmentGroups.length === 0 ? (
          <p className="text-xs text-slate-500">目前尚無分期交易，可於上方輸入期數 &gt; 1 進行驗證。</p>
        ) : (
          <div className="space-y-3">
            {installmentGroups.map((g) => (
              <div key={g.groupId} className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">
                    {g.groupId} · {g.note}
                  </span>
                  <span className="font-mono tabular-nums text-slate-600">
                    全期加總 {g.sumCents} ({formatCents(g.sumCents, currency, { hideZeroDecimals: false })}) · 計入 {month} 損益 {g.currentMonthCents}
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] font-mono tabular-nums text-slate-700">
                  {g.rows.map((r) => (
                    <span
                      key={r.id}
                      className={`px-2 py-1 rounded-md border ${
                        r.occurredAtISO.startsWith(month)
                          ? 'bg-white border-[#0F5C4D]/40 text-[#0F5C4D] font-semibold'
                          : 'bg-white border-slate-200 text-slate-600'
                      }`}
                    >
                      {r.installment?.current}/{r.installment?.total} · {extractDateKey(r.occurredAtISO)} · {r.amountCents}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* BudgetRule verification summary */}
      {budgetProgress.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-slate-900">BudgetRule 預算計算檢查（{month}）</h2>
          <div className="divide-y divide-slate-100 text-xs font-mono tabular-nums">
            {budgetProgress.map((b) => (
              <div key={b.categoryId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span className="font-sans font-medium text-slate-900">
                  {b.categoryName} {b.rollover ? '（滾動結轉）' : ''}
                </span>
                <span className="text-slate-600">
                  上限 {b.effectiveLimitCents} · 已支 {b.spentCents} · 剩餘 {b.remainingCents}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
