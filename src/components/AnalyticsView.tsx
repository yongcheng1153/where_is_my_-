import { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  Account,
  BudgetRule,
  Category,
  CurrencyConfig,
  Transaction,
  TransactionType,
} from '../types';
import {
  computeAccountStructure,
  computeCashflowMetrics,
  computeDailySeries,
  formatBpPercent,
} from '../lib/analytics';
import { computeSixMonthTrend, formatMonthLabel } from '../lib/accounting';
import { formatCents } from '../lib/money';
import { MonthPicker } from './MonthPicker';
import { CategoryDonutPanel } from './CategoryDonutPanel';
import { BudgetPanel } from './BudgetPanel';

export interface LedgerCrossFilter {
  month?: string;
  accountId?: string;
  categoryId?: string;
  type?: 'all' | TransactionType;
  date?: string;
}

interface AnalyticsViewProps {
  month: string;
  onMonthChange: (nextMonth: string) => void;
  accounts: Account[];
  balances: Record<string, number>;
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onSaveBudgetRule: (rule: BudgetRule) => Promise<void>;
  onJumpToLedger: (filter: LedgerCrossFilter) => void;
}

type MobileAnalyticsTab = 'category' | 'trend' | 'cashflow' | 'accounts' | 'budget';

const MOBILE_TABS: Array<{ id: MobileAnalyticsTab; label: string }> = [
  { id: 'category', label: '類別' },
  { id: 'trend', label: '趨勢' },
  { id: 'cashflow', label: '現金流' },
  { id: 'accounts', label: '帳戶' },
  { id: 'budget', label: '預算' },
];

export function AnalyticsView({
  month,
  onMonthChange,
  accounts,
  balances,
  categories,
  transactions,
  budgetRules,
  currency,
  hideZeroDecimals,
  onSaveBudgetRule,
  onJumpToLedger,
}: AnalyticsViewProps) {
  const [activeTab, setActiveTab] = useState<MobileAnalyticsTab>('category');
  const [trendGranularity, setTrendGranularity] = useState<'daily' | 'monthly'>('daily');

  const dailySeries = useMemo(
    () => computeDailySeries(month, transactions),
    [month, transactions]
  );

  const monthlySeries = useMemo(
    () => computeSixMonthTrend(month, transactions),
    [month, transactions]
  );

  const cashflow = useMemo(
    () => computeCashflowMetrics(month, transactions),
    [month, transactions]
  );

  const accountStructure = useMemo(
    () => computeAccountStructure(accounts, balances),
    [accounts, balances]
  );

  const maxDailyCents = Math.max(
    1,
    ...dailySeries.map((d) => Math.max(d.incomeCents, d.expenseCents))
  );
  const maxMonthlyCents = Math.max(
    1,
    ...monthlySeries.map((m) => Math.max(m.incomeCents, m.expenseCents))
  );

  const renderTrendPanel = () => (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900">時間趨勢</h2>
          <p className="text-xs text-slate-500 mt-0.5">點擊柱狀可直接查看當日或當月明細</p>
        </div>

        <div className="inline-flex p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => setTrendGranularity('daily')}
            className={`min-h-[34px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              trendGranularity === 'daily' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            每日
          </button>
          <button
            type="button"
            onClick={() => setTrendGranularity('monthly')}
            className={`min-h-[34px] px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              trendGranularity === 'monthly' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            每月
          </button>
        </div>
      </div>

      <div className="flex items-center gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0F5C4D]" aria-hidden="true" />
          收入
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#B33A3A]/85" aria-hidden="true" />
          支出
        </span>
        <span className="text-slate-400">（不含轉帳本金）</span>
      </div>

      {trendGranularity === 'daily' ? (
        <div className="overflow-x-auto no-scrollbar pb-1">
          <svg
            viewBox={`0 0 ${dailySeries.length * 18 + 16} 164`}
            className="w-full min-w-[460px] h-48"
            role="img"
            aria-label={`${formatMonthLabel(month)}每日收支對比圖`}
          >
            <line x1="8" y1="18" x2={dailySeries.length * 18 + 8} y2="18" stroke="#F1F5F9" />
            <line x1="8" y1="74" x2={dailySeries.length * 18 + 8} y2="74" stroke="#F1F5F9" />
            <line x1="8" y1="130" x2={dailySeries.length * 18 + 8} y2="130" stroke="#CBD5E1" />

            {dailySeries.map((d, i) => {
              const x = i * 18 + 12;
              const incH =
                d.incomeCents > 0
                  ? Math.max(4, Math.round((d.incomeCents / maxDailyCents) * 110))
                  : 0;
              const expH =
                d.expenseCents > 0
                  ? Math.max(4, Math.round((d.expenseCents / maxDailyCents) * 110))
                  : 0;
              const hasAny = incH > 0 || expH > 0;

              return (
                <g
                  key={d.dateKey}
                  className={hasAny ? 'cursor-pointer' : ''}
                  onClick={() => {
                    if (hasAny) onJumpToLedger({ month, date: d.dateKey });
                  }}
                >
                  <title>
                    {`${d.dateKey} — 收入 ${formatCents(d.incomeCents, currency, { hideZeroDecimals })} / 支出 ${formatCents(d.expenseCents, currency, { hideZeroDecimals })}`}
                  </title>
                  <rect x={x} y={130 - incH} width="5" height={incH} rx="1.5" fill="#0F5C4D" />
                  <rect x={x + 6} y={130 - expH} width="5" height={expH} rx="1.5" fill="#B33A3A" fillOpacity="0.88" />
                  {(d.day === 1 || d.day % 5 === 0 || d.day === dailySeries.length) && (
                    <text
                      x={x + 5.5}
                      y="150"
                      textAnchor="middle"
                      fontSize="10"
                      fill="#64748B"
                    >
                      {d.day}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      ) : (
        <svg
          viewBox="0 0 360 164"
          className="w-full h-48 overflow-visible"
          role="img"
          aria-label="近六個月收支對比圖"
        >
          <line x1="0" y1="18" x2="360" y2="18" stroke="#F1F5F9" />
          <line x1="0" y1="74" x2="360" y2="74" stroke="#F1F5F9" />
          <line x1="0" y1="130" x2="360" y2="130" stroke="#CBD5E1" />

          {monthlySeries.map((pt, idx) => {
            const groupX = idx * 60 + 30;
            const incH =
              pt.incomeCents > 0
                ? Math.max(4, Math.round((pt.incomeCents / maxMonthlyCents) * 110))
                : 0;
            const expH =
              pt.expenseCents > 0
                ? Math.max(4, Math.round((pt.expenseCents / maxMonthlyCents) * 110))
                : 0;
            const isSelected = pt.month === month;

            return (
              <g
                key={pt.month}
                className="cursor-pointer"
                onClick={() => {
                  onMonthChange(pt.month);
                  onJumpToLedger({ month: pt.month });
                }}
              >
                <title>
                  {`${pt.month} — 收入 ${formatCents(pt.incomeCents, currency, { hideZeroDecimals })} / 支出 ${formatCents(pt.expenseCents, currency, { hideZeroDecimals })}`}
                </title>
                {isSelected && (
                  <rect x={groupX - 24} y="10" width="48" height="120" rx="8" fill="#F8FAFC" />
                )}
                <rect
                  x={groupX - 16}
                  y={130 - incH}
                  width="13"
                  height={incH}
                  rx="3"
                  fill="#0F5C4D"
                  fillOpacity={isSelected ? 1 : 0.72}
                />
                <rect
                  x={groupX + 3}
                  y={130 - expH}
                  width="13"
                  height={expH}
                  rx="3"
                  fill="#B33A3A"
                  fillOpacity={isSelected ? 0.92 : 0.68}
                />
                <text
                  x={groupX}
                  y="150"
                  textAnchor="middle"
                  fontSize="11"
                  fontWeight={isSelected ? '600' : '400'}
                  fill={isSelected ? '#0F172A' : '#64748B'}
                >
                  {pt.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </section>
  );

  const renderCashflowPanel = () => {
    const flowMax = Math.max(1, cashflow.incomeCents, cashflow.expenseCents);
    const incWidth = Math.round((cashflow.incomeCents / flowMax) * 100);
    const expWidth = Math.round((cashflow.expenseCents / flowMax) * 100);
    const hasIncome = cashflow.incomeCents > 0;

    return (
      <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-5">
        <div>
          <h2 className="text-base font-semibold text-slate-900">現金流與儲蓄率</h2>
          <p className="text-xs text-slate-500 mt-0.5">只計入收入與支出，排除帳戶間轉帳本金</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-slate-100">
          <div>
            <p className="text-xs text-slate-500">本月淨流入</p>
            <p
              className={`text-2xl font-bold font-mono tabular-nums mt-1 ${
                cashflow.netInflowCents > 0
                  ? 'text-[#0F5C4D]'
                  : cashflow.netInflowCents < 0
                    ? 'text-[#B33A3A]'
                    : 'text-slate-900'
              }`}
            >
              {formatCents(cashflow.netInflowCents, currency, {
                showSign: true,
                hideZeroDecimals,
              })}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">儲蓄率</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatBpPercent(cashflow.savingsRateBp)}
            </p>
            {!hasIncome && (
              <p className="text-[11px] text-slate-400 mt-0.5">本月無收入，無法計算</p>
            )}
          </div>
          <div>
            <p className="text-xs text-slate-500">支出 / 收入比</p>
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
              {formatBpPercent(cashflow.expenseToIncomeBp)}
            </p>
            {!hasIncome && (
              <p className="text-[11px] text-slate-400 mt-0.5">分母為 0</p>
            )}
          </div>
        </div>

        {/* Clickable horizontal flow comparison bars */}
        <div className="space-y-3.5">
          <button
            type="button"
            onClick={() => onJumpToLedger({ month, type: 'income' })}
            className="w-full text-left group cursor-pointer"
          >
            <div className="flex items-baseline justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700 group-hover:text-[#0F5C4D] inline-flex items-center gap-1">
                收入流入
                <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100" />
              </span>
              <span className="font-mono tabular-nums text-[#0F5C4D] font-semibold">
                {formatCents(cashflow.incomeCents, currency, {
                  showSign: cashflow.incomeCents > 0,
                  hideZeroDecimals,
                })}
              </span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#0F5C4D] rounded-full"
                style={{ width: `${cashflow.incomeCents > 0 ? Math.max(2, incWidth) : 0}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onJumpToLedger({ month, type: 'expense' })}
            className="w-full text-left group cursor-pointer"
          >
            <div className="flex items-baseline justify-between text-xs mb-1.5">
              <span className="font-medium text-slate-700 group-hover:text-[#B33A3A] inline-flex items-center gap-1">
                支出流出
                <ArrowRight className="w-3 h-3 opacity-0 group-hover:opacity-100" />
              </span>
              <span className="font-mono tabular-nums text-[#B33A3A] font-semibold">
                {cashflow.expenseCents > 0
                  ? formatCents(-cashflow.expenseCents, currency, { hideZeroDecimals })
                  : formatCents(0, currency, { hideZeroDecimals })}
              </span>
            </div>
            <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#B33A3A]/88 rounded-full"
                style={{ width: `${cashflow.expenseCents > 0 ? Math.max(2, expWidth) : 0}%` }}
              />
            </div>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onJumpToLedger({ month, type: 'transfer' })}
          className="text-xs text-slate-500 hover:text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 cursor-pointer"
        >
          <span>已排除轉帳流動本金</span>
          <span className="font-mono tabular-nums text-slate-700 font-medium inline-flex items-center gap-1">
            {formatCents(cashflow.excludedTransferCents, currency, { hideZeroDecimals })}
            <ArrowRight className="w-3 h-3" />
          </span>
        </button>
      </section>
    );
  };

  const renderAccountStructurePanel = () => (
    <section className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold text-slate-900">帳戶與負債結構</h2>
        <p className="text-xs text-slate-500 mt-0.5">點擊任一帳戶可檢視該帳戶本月明細</p>
      </div>

      <div className="grid grid-cols-3 gap-3 pb-4 border-b border-slate-100">
        <div>
          <p className="text-xs text-slate-500">總資產</p>
          <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#0F5C4D] mt-1">
            {formatCents(accountStructure.totalAssetsCents, currency, { hideZeroDecimals })}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">負債 / 信用卡待繳</p>
          <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-[#B33A3A] mt-1">
            {accountStructure.totalLiabilitiesCents > 0
              ? formatCents(-accountStructure.totalLiabilitiesCents, currency, { hideZeroDecimals })
              : formatCents(0, currency, { hideZeroDecimals })}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
            佔資產 {formatBpPercent(accountStructure.cardToAssetsBp)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">淨資產</p>
          <p className="text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 mt-1">
            {formatCents(accountStructure.netAssetsCents, currency, { hideZeroDecimals })}
          </p>
        </div>
      </div>

      {/* Assets stacked bar */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-600">資產帳戶分布</h3>
        {accountStructure.totalAssetsCents === 0 ? (
          <p className="text-xs text-slate-400 py-2">目前無正向資產餘額，無法計算佔比。</p>
        ) : (
          <div className="space-y-2">
            {accountStructure.assetItems.map((item) => {
              const barW =
                item.shareBp !== null ? Math.max(2, Math.min(100, item.shareBp / 100)) : 0;
              return (
                <button
                  key={item.accountId}
                  type="button"
                  onClick={() => onJumpToLedger({ month, accountId: item.accountId })}
                  className="w-full text-left hover:bg-slate-50 -mx-1 px-1 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                    <span className="font-medium text-slate-800 truncate">
                      {item.name}
                      <span className="text-slate-400 font-normal ml-1.5">
                        {ACCOUNT_TYPE_LABELS[item.type]}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-900 shrink-0">
                      {formatCents(item.balanceCents, currency, { hideZeroDecimals })}
                      <span className="text-slate-400 ml-1.5 inline-block w-11 text-right">
                        {formatBpPercent(item.shareBp)}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#0F5C4D] rounded-full" style={{ width: `${barW}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Liabilities / Unpaid Credit Card section */}
      <div className="space-y-2.5 pt-3 border-t border-slate-100">
        <div className="flex items-baseline justify-between">
          <h3 className="text-xs font-semibold text-slate-600">負債與信用卡待繳明細</h3>
          <span className="text-[11px] font-mono tabular-nums text-slate-400">
            信用卡待繳 {formatCents(accountStructure.cardPendingCents, currency, { hideZeroDecimals })}
          </span>
        </div>

        {accountStructure.liabilityItems.length === 0 ? (
          <p className="text-xs text-slate-500 py-1">目前無待繳負債餘額</p>
        ) : (
          <div className="space-y-2">
            {accountStructure.liabilityItems.map((item) => {
              const barW =
                item.shareBp !== null ? Math.max(2, Math.min(100, item.shareBp / 100)) : 0;
              return (
                <button
                  key={item.accountId}
                  type="button"
                  onClick={() => onJumpToLedger({ month, accountId: item.accountId })}
                  className="w-full text-left hover:bg-slate-50 -mx-1 px-1 py-1.5 rounded-lg transition-colors cursor-pointer"
                >
                  <div className="flex items-baseline justify-between gap-2 text-xs mb-1">
                    <span className="font-medium text-slate-800 truncate">
                      {item.name}
                      <span className="text-slate-400 font-normal ml-1.5">
                        {item.type === 'card' ? '待繳卡費' : '負餘額帳戶'}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-[#B33A3A] font-semibold shrink-0">
                      {formatCents(item.balanceCents, currency, { hideZeroDecimals })}
                      <span className="text-slate-400 font-normal ml-1.5 inline-block w-11 text-right">
                        {formatBpPercent(item.shareBp)}
                      </span>
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-[#B33A3A]/88 rounded-full" style={{ width: `${barW}%` }} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">分析與預算</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            所有圖表皆排除轉帳本金並支援點擊聯動明細
          </p>
        </div>
        <MonthPicker month={month} onChange={onMonthChange} />
      </div>

      {/* Mobile Tab Switcher (prevents cramped charts on narrow viewports) */}
      <div
        className="grid grid-cols-5 gap-1 p-1 bg-slate-200/75 rounded-xl lg:hidden"
        role="tablist"
        aria-label="分析分頁"
      >
        {MOBILE_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[40px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Desktop Top Mode Switch: 圖表分析 (2x2 Grid) | 預算管理 */}
      <div className="hidden lg:inline-flex p-1 bg-slate-200/75 rounded-xl">
        <button
          type="button"
          onClick={() => {
            if (activeTab === 'budget') setActiveTab('category');
          }}
          className={`min-h-[38px] px-5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab !== 'budget' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          圖表分析
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('budget')}
          className={`min-h-[38px] px-5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
            activeTab === 'budget' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
          }`}
        >
          預算管理與結轉
        </button>
      </div>

      {/* Mobile single active panel */}
      <div className="lg:hidden">
        {activeTab === 'category' && (
          <CategoryDonutPanel
            month={month}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            currency={currency}
            hideZeroDecimals={hideZeroDecimals}
            onJumpToLedger={(f) => onJumpToLedger({ month, ...f })}
          />
        )}
        {activeTab === 'trend' && renderTrendPanel()}
        {activeTab === 'cashflow' && renderCashflowPanel()}
        {activeTab === 'accounts' && renderAccountStructurePanel()}
        {activeTab === 'budget' && (
          <BudgetPanel
            month={month}
            categories={categories}
            transactions={transactions}
            budgetRules={budgetRules}
            currency={currency}
            hideZeroDecimals={hideZeroDecimals}
            onSaveBudgetRule={onSaveBudgetRule}
            onJumpToLedger={(f) => onJumpToLedger({ month, ...f })}
          />
        )}
      </div>

      {/* Desktop spacious 2x2 Grid OR Budget Workspace */}
      <div className="hidden lg:block">
        {activeTab === 'budget' ? (
          <BudgetPanel
            month={month}
            categories={categories}
            transactions={transactions}
            budgetRules={budgetRules}
            currency={currency}
            hideZeroDecimals={hideZeroDecimals}
            onSaveBudgetRule={onSaveBudgetRule}
            onJumpToLedger={(f) => onJumpToLedger({ month, ...f })}
          />
        ) : (
          <div className="grid grid-cols-2 gap-6 items-stretch">
            <CategoryDonutPanel
              month={month}
              accounts={accounts}
              categories={categories}
              transactions={transactions}
              currency={currency}
              hideZeroDecimals={hideZeroDecimals}
              onJumpToLedger={(f) => onJumpToLedger({ month, ...f })}
            />
            {renderTrendPanel()}
            {renderCashflowPanel()}
            {renderAccountStructurePanel()}
          </div>
        )}
      </div>
    </div>
  );
}
