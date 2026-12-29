import { ChangeEvent, useEffect, useRef, useState } from 'react';
import { ArrowRight, Download, FileJson, FileSpreadsheet, Upload } from 'lucide-react';
import {
  Account,
  AppSettings,
  BudgetRule,
  CURRENT_SCHEMA_VERSION,
  Category,
  CurrencyCode,
  ImportMode,
  ImportPreview,
  StorageBackend,
  Transaction,
} from '../types';
import { CURRENCY_LIST, getCurrencyConfig } from '../lib/money';
import {
  buildCsvExport,
  buildJsonBackup,
  parseCsvImport,
  parseJsonImport,
  triggerFileDownload,
} from '../lib/exportImport';
import { estimateStorageUsageBytes } from '../lib/db';
import { getTodayDateString } from '../lib/accounting';
import { ThemeId } from '../lib/themeEngine';
import { ThemeStudioPanel } from './ThemeStudioPanel';
import { PWAInstallButton } from './PWAInstallButton';

interface DataViewProps {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  settings: AppSettings;
  storageBackend: StorageBackend;
  activeThemeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  onApplyImport: (preview: ImportPreview, mode: ImportMode) => Promise<void>;
  onClearTransactions: () => Promise<void>;
  onResetSampleData: () => Promise<void>;
  onOpenDebug: () => void;
  onNotify: (message: string) => void;
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return '無法估算';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DataView({
  accounts,
  categories,
  transactions,
  budgetRules,
  settings,
  storageBackend,
  activeThemeId,
  onSelectTheme,
  onUpdateSettings,
  onApplyImport,
  onClearTransactions,
  onResetSampleData,
  onOpenDebug,
  onNotify,
}: DataViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [storageBytes, setStorageBytes] = useState<number | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>('merge');
  const [importing, setImporting] = useState(false);
  const [confirmAction, setConfirmAction] = useState<'clear' | 'reset' | null>(null);

  useEffect(() => {
    void estimateStorageUsageBytes().then(setStorageBytes);
  }, [transactions.length, accounts.length, categories.length, budgetRules.length]);

  const currency = getCurrencyConfig(settings.currency);

  const handleExportJson = () => {
    const content = buildJsonBackup({
      accounts,
      categories,
      transactions,
      budgetRules,
      settings,
    });
    const filename = `cheng-ledger-v${CURRENT_SCHEMA_VERSION}-${getTodayDateString()}.json`;
    triggerFileDownload(content, filename, 'application/json;charset=utf-8');
    onNotify(`已匯出 JSON 備份（Schema v${CURRENT_SCHEMA_VERSION}）`);
  };

  const handleExportCsv = () => {
    const content = buildCsvExport({
      accounts,
      categories,
      transactions,
      currency: settings.currency,
    });
    const filename = `cheng-ledger-transactions-${getTodayDateString()}.csv`;
    triggerFileDownload(content, filename, 'text/csv;charset=utf-8');
    onNotify('已匯出 CSV 明細（UTF-8 BOM）');
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const rawText = await file.text();
    const isJson = file.name.toLowerCase().endsWith('.json') || rawText.trim().startsWith('{');

    const result = isJson
      ? parseJsonImport({
          rawText,
          fileName: file.name,
          existingAccounts: accounts,
          existingCategories: categories,
          currentCurrency: settings.currency,
        })
      : parseCsvImport({
          rawText,
          fileName: file.name,
          existingAccounts: accounts,
          existingCategories: categories,
          currentCurrency: settings.currency,
        });

    setImportMode('merge');
    setPreview(result);
  };

  const handleCommitImport = async () => {
    if (!preview || preview.errors.length > 0) return;
    try {
      setImporting(true);
      await onApplyImport(preview, importMode);
      setPreview(null);
      onNotify(
        importMode === 'merge'
          ? `已合併匯入 ${preview.transactions.length} 筆交易`
          : `已覆蓋還原 ${preview.transactions.length} 筆交易`
      );
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">資料與設定</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            儲存層：{storageBackend === 'indexeddb' ? 'IndexedDB' : 'localStorage 備援'} · Schema v{CURRENT_SCHEMA_VERSION}
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenDebug}
          className="min-h-[40px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-1.5 self-start cursor-pointer"
        >
          開啟除錯驗證面板
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Phase 4 Style Rendering Engine & Theme Studio */}
      <ThemeStudioPanel
        activeThemeId={activeThemeId}
        onSelectTheme={onSelectTheme}
        onNotify={onNotify}
      />

      {/* Shortcut / Home Screen Icon Preview, Install & Download */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <img
            src="/pwa-512x512.png"
            alt="記$捷徑圖示縮圖"
            referrerPolicy="no-referrer"
            className="w-16 h-16 rounded-2xl border border-slate-200 object-cover shrink-0"
          />
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">捷徑與桌面圖示</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              已改為標準 PNG 圖示（192 / 512 / 180）與 Web App Manifest，支援 Chrome / Edge 桌面安裝及 iOS / Android 主畫面捷徑。
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <PWAInstallButton />
          <a
            href="/pwa-512x512.png"
            download="ji-dollar-shortcut-icon.png"
            onClick={() => onNotify('已開始下載 PNG 捷徑圖示')}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            下載 PNG
          </a>
        </div>
      </section>

      {/* Export & Import Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">匯出資料</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              JSON 保留帳戶、分類、交易、分期資訊、預算規則與 Schema v{CURRENT_SCHEMA_VERSION} 標記；CSV 使用 UTF-8 BOM 編碼方便以 Excel 或 Numbers 檢視。
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[48px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileJson className="w-4 h-4" />
              匯出 JSON 備份
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              className="min-h-[48px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              匯出 CSV 明細
            </button>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">匯入資料</h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              自動檢查 JSON 的 <span className="font-mono">schemaVersion</span>（支援 v1 自動升級至 v2；拒絕未知高版本），匯入前顯示驗證預覽。
            </p>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            onChange={handleFileChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[48px] px-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            選擇 JSON 或 CSV 檔案
          </button>
        </section>
      </div>

      {/* Import Validation Preview */}
      {preview && (
        <section className="bg-white border border-slate-300 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">匯入預覽確認</h2>
              <p className="text-xs text-slate-500 mt-0.5 font-mono truncate">
                {preview.fileName}
                {preview.detectedSchemaVersion !== undefined && ` · Schema v${preview.detectedSchemaVersion}`}
                {preview.migratedFromVersion !== undefined && ` → 自動遷移至 v${CURRENT_SCHEMA_VERSION}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              取消
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-sm bg-slate-50 rounded-xl p-3.5">
            <div>
              <p className="text-xs text-slate-500">交易筆數</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {preview.transactions.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">帳戶項目</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {preview.accounts.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">分類項目</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {preview.categories.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">預算規則</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {preview.budgetRules.length}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">略過列數</p>
              <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                {preview.skippedCount}
              </p>
            </div>
          </div>

          {preview.errors.length > 0 && (
            <div className="bg-[#B33A3A]/8 border border-[#B33A3A]/20 rounded-xl p-3.5 space-y-1">
              {preview.errors.map((err, i) => (
                <p key={i} className="text-xs font-medium text-[#B33A3A]">
                  {err}
                </p>
              ))}
            </div>
          )}

          {preview.warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 max-h-32 overflow-y-auto space-y-1">
              {preview.warnings.slice(0, 12).map((w, i) => (
                <p key={i} className="text-xs text-amber-900">
                  {w}
                </p>
              ))}
              {preview.warnings.length > 12 && (
                <p className="text-xs text-amber-700">
                  …還有 {preview.warnings.length - 12} 則提醒未展開
                </p>
              )}
            </div>
          )}

          {preview.errors.length === 0 && (
            <>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportMode('merge')}
                  className={`flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    importMode === 'merge'
                      ? 'border-[#0F5C4D] bg-[#0F5C4D]/5 text-slate-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <p className="text-sm font-semibold">合併匯入（建議）</p>
                  <p className="text-xs text-slate-500 mt-0.5">保留既有紀錄，依 ID 更新或新增項目</p>
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode('replace')}
                  disabled={preview.sourceType === 'csv'}
                  className={`flex-1 min-h-[44px] px-3.5 py-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                    importMode === 'replace'
                      ? 'border-[#B33A3A] bg-[#B33A3A]/5 text-slate-900'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  <p className="text-sm font-semibold">覆蓋還原</p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {preview.sourceType === 'csv'
                      ? 'CSV 不含完整帳戶設定，僅支援合併匯入'
                      : '清空現有資料後完整還原 JSON 備份'}
                  </p>
                </button>
              </div>

              <div className="flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="min-h-[44px] px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={handleCommitImport}
                  className={`min-h-[44px] px-5 rounded-xl text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-60 cursor-pointer ${
                    importMode === 'replace'
                      ? 'bg-[#B33A3A] hover:bg-[#992F2F]'
                      : 'bg-[#0F5C4D] hover:bg-[#0B4A3E]'
                  }`}
                >
                  <Download className="w-4 h-4 rotate-180" />
                  {importing
                    ? '匯入中…'
                    : importMode === 'replace'
                      ? '確認覆蓋還原'
                      : '確認合併匯入'}
                </button>
              </div>
            </>
          )}
        </section>
      )}

      {/* Currency & Display Settings */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">幣別與顯示偏好</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          <div>
            <label htmlFor="setting-currency" className="block text-xs font-medium text-slate-600 mb-1.5">
              預設幣別
            </label>
            <select
              id="setting-currency"
              value={settings.currency}
              onChange={(e) => {
                void onUpdateSettings({ currency: e.target.value as CurrencyCode });
                onNotify(`已切換顯示幣別為 ${e.target.value}`);
              }}
              className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
            >
              {CURRENCY_LIST.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1.5">
              最小運算單位：{currency.minorUnitName}
            </p>
          </div>

          <div className="flex items-start justify-between gap-4 pt-1 sm:pt-6">
            <div>
              <p className="text-sm font-medium text-slate-900">省略整數尾數 .00</p>
              <p className="text-xs text-slate-500 mt-0.5">
                開啟時 {currency.symbol}100.00 顯示為 {currency.symbol}100
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.hideZeroDecimals}
              onClick={() => {
                void onUpdateSettings({ hideZeroDecimals: !settings.hideZeroDecimals });
              }}
              className={`w-12 h-7 rounded-full shrink-0 p-0.5 transition-colors cursor-pointer ${
                settings.hideZeroDecimals ? 'bg-[#0F5C4D]' : 'bg-slate-300'
              }`}
            >
              <span
                className={`block w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
                  settings.hideZeroDecimals ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        </div>
      </section>

      {/* Storage Overview & Danger Zone */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="text-base font-semibold text-slate-900">本機資料庫摘要</h2>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            占用空間 {formatBytes(storageBytes)}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-3 border-y border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500">交易明細</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {transactions.length} 筆
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">帳戶總數</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {accounts.length} 個
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">分類總數</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {categories.length} 個
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">預算規則</p>
            <p className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
              {budgetRules.length} 條
            </p>
          </div>
        </div>

        {confirmAction === null ? (
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setConfirmAction('clear')}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-[#B33A3A] hover:bg-[#B33A3A]/5 transition-colors cursor-pointer"
            >
              清空所有交易明細
            </button>
            <button
              type="button"
              onClick={() => setConfirmAction('reset')}
              className="min-h-[42px] px-4 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              重置為範例帳本
            </button>
          </div>
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-800 font-medium">
              {confirmAction === 'clear'
                ? '確定清空所有交易紀錄？（帳戶與分類會保留）建議先匯出 JSON 備份。'
                : '確定以範例資料覆蓋目前所有帳戶、分類與交易紀錄？'}
            </p>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="min-h-[38px] px-3.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={async () => {
                  const action = confirmAction;
                  setConfirmAction(null);
                  if (action === 'clear') {
                    await onClearTransactions();
                    onNotify('已清空所有交易明細');
                  } else {
                    await onResetSampleData();
                    onNotify('已重置為範例帳本');
                  }
                }}
                className="min-h-[38px] px-3.5 rounded-lg bg-[#B33A3A] hover:bg-[#992F2F] text-white text-xs font-semibold cursor-pointer"
              >
                確認執行
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
