import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CircleDollarSign,
  LayoutDashboard,
  ListOrdered,
  PieChart,
  Plus,
  Wallet,
} from 'lucide-react';
import {
  Account,
  AppSettings,
  BudgetRule,
  Category,
  ImportMode,
  ImportPreview,
  NavTab,
  StorageBackend,
  Transaction,
} from './types';
import {
  applyImportAtomic,
  clearAllTransactions,
  deleteTransaction,
  loadSnapshot,
  putAccount,
  putBudgetRule,
  putCategory,
  putTransactions,
  resetToSampleData,
  updateSettings,
} from './lib/db';
import {
  computeAccountBalances,
  computeNetAssetsCents,
  getCurrentMonthString,
} from './lib/accounting';
import { getCurrencyConfig } from './lib/money';
import { DEFAULT_SETTINGS } from './lib/seed';
import { OverviewView } from './components/OverviewView';
import { LedgerFilterPreset, LedgerView } from './components/LedgerView';
import { AnalyticsView, LedgerCrossFilter } from './components/AnalyticsView';
import { AccountsView } from './components/AccountsView';
import { DataView } from './components/DataView';
import { DebugPanel } from './components/DebugPanel';
import { TransactionSheet } from './components/TransactionSheet';
import { UndoSnackbar } from './components/UndoSnackbar';
import {
  ThemeId,
  applyThemeToDocument,
  loadSavedThemeId,
  saveThemeId,
} from './lib/themeEngine';
import {
  buildShortcutDraftTransaction,
  clearUrlSearchQuery,
  hasProcessedShortcutTs,
  markShortcutTsProcessed,
  readShortcutQuery,
} from './lib/shortcutPrefill';

const DESKTOP_NAV_ITEMS: Array<{ id: NavTab; label: string }> = [
  { id: 'overview', label: '總覽' },
  { id: 'ledger', label: '明細' },
  { id: 'analytics', label: '分析' },
  { id: 'accounts', label: '帳戶' },
  { id: 'data', label: '資料' },
];

const UNDO_TIMEOUT_MS = 5000;
const FAB_LONG_PRESS_MS = 500;

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [activeThemeId, setActiveThemeId] = useState<ThemeId>(loadSavedThemeId);
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthString);
  const [homeAccountId, setHomeAccountId] = useState<string>('all');
  const [ledgerPreset, setLedgerPreset] = useState<LedgerFilterPreset | null>(null);

  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgetRules, setBudgetRules] = useState<BudgetRule[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [storageBackend, setStorageBackend] = useState<StorageBackend>('indexeddb');

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [sheetOpen, setSheetOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [templateTx, setTemplateTx] = useState<Transaction | null>(null);
  const [prefillSource, setPrefillSource] = useState<'duplicate' | 'shortcut'>('duplicate');

  const initialSearchRef = useRef<string>(
    typeof window !== 'undefined' ? window.location.search : ''
  );
  const shortcutHandledRef = useRef(false);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const [pendingUndo, setPendingUndo] = useState<{
    tx: Transaction;
    message: string;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const fabTimerRef = useRef<number | null>(null);
  const fabLongPressedRef = useRef(false);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  const handleSelectTheme = useCallback(
    (id: ThemeId) => {
      const def = applyThemeToDocument(id);
      saveThemeId(id);
      setActiveThemeId(def.id);
      notify(`已切換主題為「${def.name}」`);
    },
    [notify]
  );

  useEffect(() => {
    applyThemeToDocument(activeThemeId);
  }, [activeThemeId]);

  const refreshSnapshot = useCallback(async () => {
    try {
      const snap = await loadSnapshot();
      setAccounts(snap.accounts);
      setCategories(snap.categories);
      setTransactions(snap.transactions);
      setBudgetRules(snap.budgetRules);
      setSettings(snap.settings);
      setStorageBackend(snap.storageBackend);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : '無法讀取本機資料庫');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSnapshot();
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
      if (fabTimerRef.current) window.clearTimeout(fabTimerRef.current);
    };
  }, [refreshSnapshot]);

  const currency = useMemo(() => getCurrencyConfig(settings.currency), [settings.currency]);

  const balances = useMemo(
    () => computeAccountBalances(accounts, transactions),
    [accounts, transactions]
  );

  const netAssetsCents = useMemo(
    () => computeNetAssetsCents(accounts, balances),
    [accounts, balances]
  );

  const latestTransaction = useMemo(() => {
    if (transactions.length === 0) return null;
    return [...transactions].sort((a, b) =>
      (b.createdAt ?? b.occurredAtISO).localeCompare(a.createdAt ?? a.occurredAtISO)
    )[0];
  }, [transactions]);

  const openNewTransaction = () => {
    setEditingTx(null);
    setTemplateTx(null);
    setPrefillSource('duplicate');
    setSheetOpen(true);
  };

  const openDuplicateTransaction = (tx: Transaction) => {
    setEditingTx(null);
    setTemplateTx(tx);
    setPrefillSource('duplicate');
    setSheetOpen(true);
    notify('已載入複製內容（預設今日日期）');
  };

  const openEditTransaction = (tx: Transaction) => {
    setEditingTx(tx);
    setTemplateTx(null);
    setPrefillSource('duplicate');
    setSheetOpen(true);
  };

  // Startup URL query prefill (amount, merchant, card, ts, src) -> opens confirmation sheet only.
  useEffect(() => {
    if (loading || loadError || shortcutHandledRef.current) return;
    shortcutHandledRef.current = true;

    const query = readShortcutQuery(initialSearchRef.current);
    if (!query.hasPayload) return;

    if (query.ts && hasProcessedShortcutTs(query.ts)) {
      clearUrlSearchQuery();
      notify('此筆快捷紀錄先前已處理過');
      return;
    }

    if (query.ts) {
      markShortcutTsProcessed(query.ts);
    }

    const { draft, matchedAccountName } = buildShortcutDraftTransaction(
      query,
      accounts,
      currency
    );

    setEditingTx(null);
    setTemplateTx(draft);
    setPrefillSource('shortcut');
    setSheetOpen(true);

    clearUrlSearchQuery();

    const hints: string[] = [];
    if (matchedAccountName) hints.push(`已比對帳戶「${matchedAccountName}」`);
    if (draft.tags.length > 0) hints.push(`已標籤 #${draft.tags.join(' #')}`);
    notify(
      hints.length > 0
        ? `請確認預填交易（${hints.join(' · ')}）`
        : '已預填快捷交易，請確認後儲存'
    );
  }, [loading, loadError, accounts, currency, notify]);

  const handleSaveTransactions = async (txs: Transaction[]) => {
    await putTransactions(txs);
    await refreshSnapshot();
    if (txs.length > 0) {
      setSelectedMonth(txs[0].occurredAtISO.slice(0, 7));
    }
    if (txs.length > 1) {
      notify(`已建立 ${txs.length} 期分期明細`);
    } else {
      notify(editingTx ? '已更新紀錄' : '已新增紀錄');
    }
  };

  const handleDeleteWithUndo = async (tx: Transaction) => {
    await deleteTransaction(tx.id);
    await refreshSnapshot();

    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    const label =
      tx.note.trim() ||
      (tx.type === 'transfer' ? '轉帳紀錄' : tx.type === 'income' ? '收入紀錄' : '支出紀錄');
    setPendingUndo({ tx, message: `已刪除「${label}」` });
    undoTimerRef.current = window.setTimeout(() => {
      setPendingUndo(null);
    }, UNDO_TIMEOUT_MS);
  };

  const handleUndoDelete = async () => {
    if (!pendingUndo) return;
    const txToRestore = pendingUndo.tx;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setPendingUndo(null);
    await putTransactions([txToRestore]);
    await refreshSnapshot();
    notify('已復原刪除的紀錄');
  };

  const handleDismissUndo = () => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setPendingUndo(null);
  };

  const handleSaveAccount = async (account: Account) => {
    await putAccount(account);
    await refreshSnapshot();
    notify('已儲存帳戶');
  };

  const handleSaveCategory = async (category: Category) => {
    await putCategory(category);
    await refreshSnapshot();
    notify('已儲存分類');
  };

  const handleSaveBudgetRule = async (rule: BudgetRule) => {
    await putBudgetRule(rule);
    await refreshSnapshot();
    notify('已儲存預算規則');
  };

  const handleJumpToLedger = (filter: LedgerCrossFilter) => {
    if (filter.month) setSelectedMonth(filter.month);
    setLedgerPreset({
      accountId: filter.accountId,
      categoryId: filter.categoryId,
      type: filter.type,
      date: filter.date,
      nonce: Date.now(),
    });
    setActiveTab('ledger');
  };

  const handleUpdateSettings = async (patch: Partial<AppSettings>) => {
    await updateSettings(patch);
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyImport = async (preview: ImportPreview, mode: ImportMode) => {
    await applyImportAtomic({
      mode,
      accounts: preview.accounts,
      categories: preview.categories,
      transactions: preview.transactions,
      budgetRules: preview.budgetRules,
      settings: preview.settings,
    });
    await refreshSnapshot();
  };

  const handleClearTransactions = async () => {
    await clearAllTransactions();
    setHomeAccountId('all');
    await refreshSnapshot();
  };

  const handleResetSampleData = async () => {
    await resetToSampleData(settings.currency);
    setHomeAccountId('all');
    await refreshSnapshot();
    notify('已載入範例帳本');
  };

  const handleFabPointerDown = () => {
    fabLongPressedRef.current = false;
    if (!latestTransaction) return;
    if (fabTimerRef.current) window.clearTimeout(fabTimerRef.current);
    fabTimerRef.current = window.setTimeout(() => {
      fabLongPressedRef.current = true;
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        navigator.vibrate(15);
      }
      openDuplicateTransaction(latestTransaction);
    }, FAB_LONG_PRESS_MS);
  };

  const handleFabPointerUpOrLeave = () => {
    if (fabTimerRef.current) {
      window.clearTimeout(fabTimerRef.current);
      fabTimerRef.current = null;
    }
  };

  const handleFabClick = () => {
    if (fabLongPressedRef.current) {
      fabLongPressedRef.current = false;
      return;
    }
    openNewTransaction();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <p className="text-sm text-slate-500">載入本機帳本…</p>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-sm w-full ledger-card p-6 text-center space-y-3">
          <h1 className="text-base font-semibold text-slate-900">無法開啟本機資料庫</h1>
          <p className="text-xs text-slate-600 leading-relaxed">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void refreshSnapshot();
            }}
            className="min-h-[44px] px-5 ledger-btn-primary text-sm font-semibold cursor-pointer"
          >
            重試
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Desktop Top Bar (3-zone contract, 5 links) + Compact Mobile Header */}
      <header className="ledger-header sticky top-0 z-30 backdrop-blur-md pt-safe pl-safe pr-safe">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-13 md:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            aria-label="記$"
            className="text-lg font-bold tracking-tight text-slate-900 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>記</span>
            <CircleDollarSign
              className="brand-coin-icon w-[20px] h-[20px] shrink-0"
              strokeWidth={2.2}
              aria-hidden="true"
            />
          </button>

          <nav className="hidden md:flex items-center gap-7" aria-label="主導覽">
            {DESKTOP_NAV_ITEMS.map((item) => {
              const active =
                activeTab === item.id || (item.id === 'data' && activeTab === 'debug');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`py-1 text-sm whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    active
                      ? 'header-nav-active border-[#0F5C4D] text-slate-900 font-semibold'
                      : 'border-transparent text-slate-600 hover:text-slate-900 font-medium'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={handleFabClick}
              onPointerDown={handleFabPointerDown}
              onPointerUp={handleFabPointerUpOrLeave}
              onPointerLeave={handleFabPointerUpOrLeave}
              title="點擊新增；長按複製上一筆"
              className="min-h-[40px] px-4 ledger-btn-primary text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              記一筆
            </button>
          </div>

          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'data' ? 'overview' : 'data')}
            className="md:hidden min-h-[40px] px-2 text-xs font-medium text-slate-600 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {activeTab === 'data' || activeTab === 'debug' ? '返回總覽' : '主題 / 資料'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-6xl mx-auto px-4 md:px-6 pt-5 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] md:py-8 pl-safe pr-safe">
        {activeTab === 'overview' && (
          <OverviewView
            month={selectedMonth}
            onMonthChange={setSelectedMonth}
            selectedAccountId={homeAccountId}
            onSelectAccount={setHomeAccountId}
            accounts={accounts}
            balances={balances}
            categories={categories}
            transactions={transactions}
            currency={currency}
            hideZeroDecimals={settings.hideZeroDecimals}
            netAssetsCents={netAssetsCents}
            onEditTransaction={openEditTransaction}
            onDeleteTransaction={handleDeleteWithUndo}
            onDuplicateTransaction={openDuplicateTransaction}
            onViewAllLedger={() => {
              setLedgerPreset(null);
              setActiveTab('ledger');
            }}
            onQuickAdd={openNewTransaction}
            onResetSampleData={handleResetSampleData}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerView
            month={selectedMonth}
            onMonthChange={setSelectedMonth}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            currency={currency}
            hideZeroDecimals={settings.hideZeroDecimals}
            presetFilter={ledgerPreset}
            onEditTransaction={openEditTransaction}
            onDeleteTransaction={handleDeleteWithUndo}
            onDuplicateTransaction={openDuplicateTransaction}
            onQuickAdd={openNewTransaction}
          />
        )}

        {activeTab === 'analytics' && (
          <AnalyticsView
            month={selectedMonth}
            onMonthChange={setSelectedMonth}
            accounts={accounts}
            balances={balances}
            categories={categories}
            transactions={transactions}
            budgetRules={budgetRules}
            currency={currency}
            hideZeroDecimals={settings.hideZeroDecimals}
            onSaveBudgetRule={handleSaveBudgetRule}
            onJumpToLedger={handleJumpToLedger}
          />
        )}

        {activeTab === 'accounts' && (
          <AccountsView
            accounts={accounts}
            categories={categories}
            balances={balances}
            netAssetsCents={netAssetsCents}
            currency={currency}
            hideZeroDecimals={settings.hideZeroDecimals}
            onSaveAccount={handleSaveAccount}
            onSaveCategory={handleSaveCategory}
          />
        )}

        {activeTab === 'data' && (
          <DataView
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            budgetRules={budgetRules}
            settings={settings}
            storageBackend={storageBackend}
            activeThemeId={activeThemeId}
            onSelectTheme={handleSelectTheme}
            onUpdateSettings={handleUpdateSettings}
            onApplyImport={handleApplyImport}
            onClearTransactions={handleClearTransactions}
            onResetSampleData={handleResetSampleData}
            onOpenDebug={() => setActiveTab('debug')}
            onNotify={notify}
          />
        )}

        {activeTab === 'debug' && (
          <DebugPanel
            month={selectedMonth}
            onMonthChange={setSelectedMonth}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            budgetRules={budgetRules}
            settings={settings}
            currency={currency}
            storageBackend={storageBackend}
            onSaveAccount={handleSaveAccount}
            onSaveTransactions={handleSaveTransactions}
            onApplyImport={handleApplyImport}
            onNotify={notify}
          />
        )}
      </main>

      {/* Mobile Fixed Bottom Navigation (60px + safe-area-inset-bottom) */}
      <nav
        aria-label="底部導覽"
        className="ledger-nav md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-md pb-safe pl-safe pr-safe"
      >
        <div className="grid grid-cols-5 items-center h-[60px] px-1">
          <MobileTabButton
            active={activeTab === 'overview'}
            label="總覽"
            icon={<LayoutDashboard className="w-5 h-5" />}
            onClick={() => setActiveTab('overview')}
          />
          <MobileTabButton
            active={activeTab === 'ledger'}
            label="明細"
            icon={<ListOrdered className="w-5 h-5" />}
            onClick={() => setActiveTab('ledger')}
          />
          <div className="flex items-center justify-center">
            <button
              type="button"
              onClick={handleFabClick}
              onPointerDown={handleFabPointerDown}
              onPointerUp={handleFabPointerUpOrLeave}
              onPointerLeave={handleFabPointerUpOrLeave}
              onContextMenu={(e) => e.preventDefault()}
              aria-label="記一筆（長按複製上一筆）"
              title="點擊新增；長按複製上一筆"
              className="w-13 h-13 -mt-3 ledger-btn-primary active:scale-95 flex items-center justify-center transition-all cursor-pointer select-none"
            >
              <Plus className="w-6 h-6" strokeWidth={2.5} />
            </button>
          </div>
          <MobileTabButton
            active={activeTab === 'analytics'}
            label="分析"
            icon={<PieChart className="w-5 h-5" />}
            onClick={() => setActiveTab('analytics')}
          />
          <MobileTabButton
            active={activeTab === 'accounts'}
            label="帳戶"
            icon={<Wallet className="w-5 h-5" />}
            onClick={() => setActiveTab('accounts')}
          />
        </div>
      </nav>

      <TransactionSheet
        open={sheetOpen}
        editingTransaction={editingTx}
        templateTransaction={templateTx}
        prefillSource={prefillSource}
        defaultAccountId={homeAccountId !== 'all' ? homeAccountId : null}
        accounts={accounts}
        categories={categories}
        allTransactions={transactions}
        currency={currency}
        hideZeroDecimals={settings.hideZeroDecimals}
        onClose={() => {
          setSheetOpen(false);
          setTemplateTx(null);
          setPrefillSource('duplicate');
        }}
        onSave={handleSaveTransactions}
        onDelete={handleDeleteWithUndo}
      />

      {pendingUndo && (
        <UndoSnackbar
          message={pendingUndo.message}
          onUndo={() => void handleUndoDelete()}
          onDismiss={handleDismissUndo}
        />
      )}

      {!pendingUndo && toast && (
        <div
          role="status"
          aria-live="polite"
          className="ledger-toast fixed bottom-[calc(76px+env(safe-area-inset-bottom,0px))] md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 text-xs font-medium shadow-lg whitespace-nowrap animate-fade-in"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

interface MobileTabButtonProps {
  active: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}

function MobileTabButton({ active, label, icon, onClick }: MobileTabButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`min-h-[44px] h-full flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
        active ? 'text-[#0F5C4D]' : 'text-slate-500 hover:text-slate-800'
      }`}
    >
      {icon}
      <span className={`text-[11px] leading-tight ${active ? 'font-semibold' : 'font-medium'}`}>
        {label}
      </span>
    </button>
  );
}
