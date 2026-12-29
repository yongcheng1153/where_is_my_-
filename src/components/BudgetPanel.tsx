import { FormEvent, useMemo, useState } from 'react';
import { ArrowRight, Pencil } from 'lucide-react';
import { BudgetRule, Category, CurrencyConfig, Transaction } from '../types';
import {
  BudgetBurnStatus,
  DetailedBudgetItem,
  computeMonthBudgetOverview,
  formatBpPercent,
} from '../lib/analytics';
import { centsToDecimalString, formatCents, parseAmountToCents } from '../lib/money';
import { createId } from '../lib/seed';

interface BudgetPanelProps {
  month: string;
  categories: Category[];
  transactions: Transaction[];
  budgetRules: BudgetRule[];
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onSaveBudgetRule: (rule: BudgetRule) => Promise<void>;
  onJumpToLedger: (filter: { categoryId?: string; type?: 'expense' }) => void;
}

const STATUS_META: Record<BudgetBurnStatus, { label: string; colorClass: string; barColor: string }> = {
  'no-budget': { label: '未設定預算', colorClass: 'text-slate-500', barColor: 'bg-slate-300' },
  over: { label: '已超支', colorClass: 'text-[#B33A3A] font-semibold', barColor: 'bg-[#B33A3A]' },
  ahead: { label: '消耗偏快', colorClass: 'text-amber-700 font-semibold', barColor: 'bg-amber-600' },
  'on-track': { label: '進度正常', colorClass: 'text-[#0F5C4D]', barColor: 'bg-[#0F5C4D]' },
  'past-ok': { label: '已結算達標', colorClass: 'text-[#0F5C4D]', barColor: 'bg-[#0F5C4D]' },
  future: { label: '尚未開始', colorClass: 'text-slate-500', barColor: 'bg-slate-300' },
};

export function BudgetPanel({
  month,
  categories,
  transactions,
  budgetRules,
  currency,
  hideZeroDecimals,
  onSaveBudgetRule,
  onJumpToLedger,
}: BudgetPanelProps) {
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [limitText, setLimitText] = useState('');
  const [editRollover, setEditRollover] = useState(false);
  const [editErr, setEditErr] = useState<string | null>(null);

  const overview = useMemo(
    () => computeMonthBudgetOverview(month, categories, transactions, budgetRules),
    [month, categories, transactions, budgetRules]
  );

  const startEdit = (item: DetailedBudgetItem) => {
    setEditingCatId(item.categoryId);
    setLimitText(
      item.baseLimitCents > 0
        ? centsToDecimalString(item.baseLimitCents, currency.minorDigits, {
            trimZeroDecimals: true,
          })
        : ''
    );
    setEditRollover(item.rollover);
    setEditErr(null);
  };

  const handleSaveRule = async (e: FormEvent, item: DetailedBudgetItem) => {
    e.preventDefault();
    setEditErr(null);

    const parsed = parseAmountToCents(limitText.trim() || '0', currency.minorDigits, {
      allowZero: true,
      allowNegative: false,
    });
    if (!parsed.ok || parsed.cents === undefined) {
      setEditErr(parsed.error ?? '預算金額格式錯誤');
      return;
    }

    const rule: BudgetRule = {
      id: item.ruleId ?? createId(`br_${month}`),
      monthKey: month,
      categoryId: item.categoryId,
      limitCents: parsed.cents,
      rollover: editRollover,
    };
    await onSaveBudgetRule(rule);
    setEditingCatId(null);
  };

  const handleQuickToggleRollover = async (item: DetailedBudgetItem) => {
    const rule: BudgetRule = {
      id: item.ruleId ?? createId(`br_${month}`),
      monthKey: month,
      categoryId: item.categoryId,
      limitCents: item.baseLimitCents,
      rollover: !item.rollover,
    };
    await onSaveBudgetRule(rule);
  };

  const timePct = Math.min(100, Math.max(0, overview.timeProgressBp / 100));
  const totalBurnPct =
    overview.totalBurnRateBp !== null
      ? Math.min(100, Math.max(0, overview.totalBurnRateBp / 100))
      : 0;

  return (
    <div className="space-y-5">
      {/* Overall Month Budget Summary & Burn Rate vs Time Progress */}
      <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">本月總預算進度</h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {overview.isPastMonth
                ? `本月已結束（共 ${overview.daysInMonth} 天）`
                : overview.isFutureMonth
                  ? `未來月份（共 ${overview.daysInMonth} 天）`
                  : `已過 ${overview.elapsedDays} / ${overview.daysInMonth} 天 · 剩餘 ${overview.remainingDays} 天（含今日）`}
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-600">
            時間進度 {formatBpPercent(overview.timeProgressBp)} vs 消耗率{' '}
            <strong className="text-slate-900">{formatBpPercent(overview.totalBurnRateBp)}</strong>
          </span>
        </div>

        {/* Dual Track Comparison */}
        {overview.totalEffectiveLimitCents <= 0 ? (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-center">
            <p className="text-sm font-medium text-slate-700">尚未設定本月預算上限</p>
            <p className="text-xs text-slate-500 mt-1">
              請於下方各類別點擊編輯，設定每月預算金額與是否結轉上月餘額。
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="relative h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  overview.totalSpentCents > overview.totalEffectiveLimitCents
                    ? 'bg-[#B33A3A]'
                    : overview.isCurrentMonth &&
                        overview.totalBurnRateBp !== null &&
                        overview.totalBurnRateBp > overview.timeProgressBp
                      ? 'bg-amber-600'
                      : 'bg-[#0F5C4D]'
                }`}
                style={{ width: `${totalBurnPct}%` }}
              />
              {/* Calendar time marker line */}
              {!overview.isFutureMonth && (
                <div
                  className="ledger-time-marker absolute top-0 bottom-0 w-0.5"
                  style={{ left: `calc(${timePct}% - 1px)` }}
                  title={`當月時間進度 ${formatBpPercent(overview.timeProgressBp)}`}
                />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>直線標示當月時間進度（{formatBpPercent(overview.timeProgressBp)}）</span>
              {overview.totalRolloverCents > 0 && (
                <span className="font-mono tabular-nums text-[#0F5C4D]">
                  含上月結轉 +{formatCents(overview.totalRolloverCents, currency, { hideZeroDecimals })}
                </span>
              )}
            </div>
          </div>
        )}

        {/* 4 Key KPI Readouts */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-3 border-t border-slate-100">
          <div>
            <p className="text-xs text-slate-500">已用金額</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[#B33A3A] mt-0.5">
              {formatCents(overview.totalSpentCents, currency, { hideZeroDecimals })}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">總預算（含結轉）</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {overview.totalEffectiveLimitCents > 0
                ? formatCents(overview.totalEffectiveLimitCents, currency, { hideZeroDecimals })
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">剩餘金額</p>
            <p
              className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${
                overview.totalEffectiveLimitCents <= 0
                  ? 'text-slate-400'
                  : overview.totalRemainingCents < 0
                    ? 'text-[#B33A3A]'
                    : 'text-[#0F5C4D]'
              }`}
            >
              {overview.totalEffectiveLimitCents > 0
                ? formatCents(overview.totalRemainingCents, currency, {
                    showSign: true,
                    hideZeroDecimals,
                  })
                : '—'}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500">剩餘日均可用</p>
            <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
              {overview.totalDailyAvailableCents !== null
                ? formatCents(overview.totalDailyAvailableCents, currency, { hideZeroDecimals })
                : '—'}
            </p>
          </div>
        </div>
      </section>

      {/* Per-Category Budget Rules */}
      <section className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50/70 flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900">各類別預算與結轉規則</h3>
          <span className="text-xs text-slate-500">點擊類別可查看支出明細</span>
        </div>

        {overview.items.map((item) => {
          const isEditing = editingCatId === item.categoryId;
          const meta = STATUS_META[item.status];
          const barPct =
            item.burnRateBp !== null ? Math.min(100, Math.max(0, item.burnRateBp / 100)) : 0;

          return (
            <div key={item.categoryId} className="p-4 sm:px-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onJumpToLedger({ categoryId: item.categoryId, type: 'expense' })}
                  className="min-w-0 text-left group cursor-pointer"
                >
                  <p className="text-sm font-semibold text-slate-900 inline-flex items-center gap-1.5 group-hover:text-[#0F5C4D] transition-colors">
                    <span>{item.categoryName}</span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={meta.colorClass}>{meta.label}</span>
                    {item.rollover && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#0F5C4D]">
                          結轉開啟
                          {item.rolloverFromPrevCents > 0 &&
                            ` (+${formatCents(item.rolloverFromPrevCents, currency, { hideZeroDecimals })})`}
                        </span>
                      </>
                    )}
                  </p>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.rollover}
                    aria-label={`${item.categoryName} 結轉開關`}
                    onClick={() => void handleQuickToggleRollover(item)}
                    className={`min-h-[34px] px-2.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      item.rollover
                        ? 'bg-[#0F5C4D]/10 text-[#0F5C4D] border-[#0F5C4D]/30'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    結轉 {item.rollover ? '開' : '關'}
                  </button>
                  <button
                    type="button"
                    onClick={() => (isEditing ? setEditingCatId(null) : startEdit(item))}
                    aria-label={`設定 ${item.categoryName} 預算`}
                    className="w-9 h-9 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {isEditing ? (
                <form
                  onSubmit={(e) => void handleSaveRule(e, item)}
                  className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row gap-2.5 sm:items-center">
                    <div className="flex-1">
                      <label className="block text-[11px] font-medium text-slate-500 mb-1">
                        {month} 預算上限（{currency.symbol}，填 0 代表不設限）
                      </label>
                      <input
                        type="text"
                        inputMode="decimal"
                        autoFocus
                        value={limitText}
                        onChange={(e) => setLimitText(e.target.value)}
                        placeholder="0"
                        className="w-full h-10 px-3 rounded-lg bg-white border border-slate-200 text-sm font-mono tabular-nums"
                      />
                    </div>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer pt-2 sm:pt-4">
                      <input
                        type="checkbox"
                        checked={editRollover}
                        onChange={(e) => setEditRollover(e.target.checked)}
                        className="w-4 h-4 accent-[#0F5C4D]"
                      />
                      自動結轉上月未用餘額
                    </label>
                  </div>
                  {editErr && <p className="text-xs text-[#B33A3A]">{editErr}</p>}
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 bg-white text-xs text-slate-600 cursor-pointer"
                    >
                      取消
                    </button>
                    <button
                      type="submit"
                      className="min-h-[36px] px-4 rounded-lg bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer"
                    >
                      儲存預算
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  {item.effectiveLimitCents > 0 && (
                    <div className="relative h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${meta.barColor}`}
                        style={{ width: `${barPct}%` }}
                      />
                      {!overview.isFutureMonth && (
                        <div
                          className="ledger-time-marker absolute top-0 bottom-0 w-0.5 opacity-80"
                          style={{ left: `calc(${timePct}% - 1px)` }}
                        />
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums text-slate-600">
                    <div>
                      <span className="font-sans text-slate-400">已用 </span>
                      <span className="text-slate-900 font-medium">
                        {formatCents(item.spentCents, currency, { hideZeroDecimals })}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-slate-400">剩餘 </span>
                      <span
                        className={
                          item.effectiveLimitCents <= 0
                            ? 'text-slate-400'
                            : item.remainingCents < 0
                              ? 'text-[#B33A3A] font-semibold'
                              : 'text-[#0F5C4D] font-medium'
                        }
                      >
                        {item.effectiveLimitCents > 0
                          ? formatCents(item.remainingCents, currency, {
                              showSign: true,
                              hideZeroDecimals,
                            })
                          : '—'}
                      </span>
                    </div>
                    <div>
                      <span className="font-sans text-slate-400">消耗率 </span>
                      <span>{formatBpPercent(item.burnRateBp)}</span>
                    </div>
                    <div className="sm:text-right">
                      <span className="font-sans text-slate-400">日均可用 </span>
                      <span>
                        {item.dailyAvailableCents !== null
                          ? formatCents(item.dailyAvailableCents, currency, { hideZeroDecimals })
                          : '—'}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
