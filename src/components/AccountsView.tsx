import { FormEvent, useState } from 'react';
import { Archive, Pencil, Plus, RotateCcw } from 'lucide-react';
import {
  ACCOUNT_TYPE_LABELS,
  Account,
  AccountType,
  Category,
  CategoryKind,
  CurrencyConfig,
} from '../types';
import { centsToDecimalString, formatCents, parseAmountToCents } from '../lib/money';
import { createId } from '../lib/seed';

interface AccountsViewProps {
  accounts: Account[];
  categories: Category[];
  balances: Record<string, number>;
  netAssetsCents: number;
  currency: CurrencyConfig;
  hideZeroDecimals: boolean;
  onSaveAccount: (account: Account) => Promise<void>;
  onSaveCategory: (category: Category) => Promise<void>;
}

const ACCOUNT_TYPES: AccountType[] = ['cash', 'bank', 'card', 'ewallet'];

export function AccountsView({
  accounts,
  categories,
  balances,
  netAssetsCents,
  currency,
  hideZeroDecimals,
  onSaveAccount,
  onSaveCategory,
}: AccountsViewProps) {
  const [subTab, setSubTab] = useState<'accounts' | 'categories'>('accounts');

  const [editingAcctId, setEditingAcctId] = useState<string | null>(null);
  const [acctFormOpen, setAcctFormOpen] = useState(false);
  const [acctName, setAcctName] = useState('');
  const [acctType, setAcctType] = useState<AccountType>('bank');
  const [acctInitText, setAcctInitText] = useState('0');
  const [acctError, setAcctError] = useState<string | null>(null);

  const [catKind, setCatKind] = useState<CategoryKind>('expense');
  const [newCatName, setNewCatName] = useState('');
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatName, setEditingCatName] = useState('');
  const [catError, setCatError] = useState<string | null>(null);

  const openNewAccountForm = () => {
    setEditingAcctId(null);
    setAcctName('');
    setAcctType('bank');
    setAcctInitText('0');
    setAcctError(null);
    setAcctFormOpen(true);
  };

  const openEditAccountForm = (acct: Account) => {
    setEditingAcctId(acct.id);
    setAcctName(acct.name);
    setAcctType(acct.type);
    setAcctInitText(
      centsToDecimalString(acct.initialBalanceCents, currency.minorDigits, {
        trimZeroDecimals: true,
      })
    );
    setAcctError(null);
    setAcctFormOpen(true);
  };

  const handleSubmitAccount = async (e: FormEvent) => {
    e.preventDefault();
    setAcctError(null);

    const trimmed = acctName.trim();
    if (!trimmed) {
      setAcctError('請輸入帳戶名稱');
      return;
    }

    const parsed = parseAmountToCents(acctInitText || '0', currency.minorDigits, {
      allowNegative: true,
      allowZero: true,
    });
    if (!parsed.ok || parsed.cents === undefined) {
      setAcctError(`期初餘額錯誤：${parsed.error ?? '請輸入有效數字'}`);
      return;
    }

    const now = new Date().toISOString();
    const existing = editingAcctId ? accounts.find((a) => a.id === editingAcctId) : undefined;
    const record: Account = {
      id: existing?.id ?? createId('acct'),
      name: trimmed,
      type: acctType,
      initialBalanceCents: parsed.cents,
      currency: existing?.currency ?? currency.code,
      isArchived: existing?.isArchived ?? false,
      sortOrder: existing?.sortOrder ?? accounts.length,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await onSaveAccount(record);
    setAcctFormOpen(false);
    setEditingAcctId(null);
  };

  const handleToggleArchiveAccount = async (acct: Account) => {
    await onSaveAccount({
      ...acct,
      isArchived: !acct.isArchived,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatError(null);
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setCatError('請輸入分類名稱');
      return;
    }
    const duplicate = categories.some(
      (c) => c.kind === catKind && c.name.trim() === trimmed && !c.isArchived
    );
    if (duplicate) {
      setCatError('已有相同名稱的分類');
      return;
    }

    const now = new Date().toISOString();
    await onSaveCategory({
      id: createId('cat'),
      name: trimmed,
      kind: catKind,
      icon: catKind === 'income' ? 'plus-circle' : 'tag',
      color: catKind === 'income' ? '#0F5C4D' : '#475569',
      monthlyBudgetCents: 0,
      isArchived: false,
      sortOrder: categories.filter((c) => c.kind === catKind).length,
      createdAt: now,
      updatedAt: now,
    });
    setNewCatName('');
  };

  const handleSaveCategoryRename = async (cat: Category) => {
    const trimmed = editingCatName.trim();
    if (!trimmed) return;
    await onSaveCategory({
      ...cat,
      name: trimmed,
      updatedAt: new Date().toISOString(),
    });
    setEditingCatId(null);
    setEditingCatName('');
  };

  const handleToggleArchiveCategory = async (cat: Category) => {
    await onSaveCategory({
      ...cat,
      isArchived: !cat.isArchived,
      updatedAt: new Date().toISOString(),
    });
  };

  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const archivedAccounts = accounts.filter((a) => a.isArchived);
  const visibleCategories = categories.filter((c) => c.kind === catKind);

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">帳戶與分類</h1>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
            啟用帳戶淨資產 {formatCents(netAssetsCents, currency, { hideZeroDecimals })}
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSubTab('accounts')}
            className={`min-h-[36px] px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'accounts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            帳戶管理
          </button>
          <button
            type="button"
            onClick={() => setSubTab('categories')}
            className={`min-h-[36px] px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              subTab === 'categories' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            收支分類
          </button>
        </div>
      </div>

      {subTab === 'accounts' ? (
        <div className="space-y-4">
          {acctFormOpen ? (
            <form
              onSubmit={handleSubmitAccount}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-base font-semibold text-slate-900">
                  {editingAcctId ? '編輯帳戶' : '新增帳戶'}
                </h2>
                <button
                  type="button"
                  onClick={() => setAcctFormOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  取消
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label htmlFor="acct-name" className="block text-xs font-medium text-slate-600 mb-1">
                    帳戶名稱
                  </label>
                  <input
                    id="acct-name"
                    type="text"
                    value={acctName}
                    onChange={(e) => setAcctName(e.target.value)}
                    placeholder="例如：玉山銀行"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
                  />
                </div>
                <div>
                  <label htmlFor="acct-type" className="block text-xs font-medium text-slate-600 mb-1">
                    類型
                  </label>
                  <select
                    id="acct-type"
                    value={acctType}
                    onChange={(e) => setAcctType(e.target.value as AccountType)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
                  >
                    {ACCOUNT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {ACCOUNT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="acct-init" className="block text-xs font-medium text-slate-600 mb-1">
                    期初餘額（{currency.symbol}）
                  </label>
                  <input
                    id="acct-init"
                    type="text"
                    inputMode="decimal"
                    value={acctInitText}
                    onChange={(e) => setAcctInitText(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
                  />
                </div>
              </div>

              {acctError && (
                <p role="alert" className="text-xs font-medium text-[#B33A3A]">
                  {acctError}
                </p>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {editingAcctId ? '儲存變更' : '建立帳戶'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={openNewAccountForm}
              className="w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-medium text-slate-900 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              新增帳戶
            </button>
          )}

          <section className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {activeAccounts.map((acct) => {
              const bal = balances[acct.id] ?? acct.initialBalanceCents;
              return (
                <div
                  key={acct.id}
                  className="px-4 py-4 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-[15px] font-semibold text-slate-900 truncate">
                      {acct.name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {ACCOUNT_TYPE_LABELS[acct.type]} · 期初{' '}
                      <span className="font-mono tabular-nums">
                        {formatCents(acct.initialBalanceCents, currency, { hideZeroDecimals })}
                      </span>
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-base font-semibold font-mono tabular-nums mr-1 ${
                        bal < 0 ? 'text-[#B33A3A]' : 'text-slate-900'
                      }`}
                    >
                      {formatCents(bal, currency, { hideZeroDecimals })}
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditAccountForm(acct)}
                      aria-label={`編輯 ${acct.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleArchiveAccount(acct)}
                      aria-label={`封存 ${acct.name}`}
                      className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                    >
                      <Archive className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </section>

          {archivedAccounts.length > 0 && (
            <section className="space-y-2">
              <h2 className="text-xs font-medium text-slate-500 px-1">已封存帳戶</h2>
              <div className="bg-white/80 border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
                {archivedAccounts.map((acct) => (
                  <div
                    key={acct.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 text-slate-500"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{acct.name}</p>
                      <p className="text-xs">{ACCOUNT_TYPE_LABELS[acct.type]}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleToggleArchiveAccount(acct)}
                      className="min-h-[38px] px-3 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      還原
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex p-1 bg-slate-100 rounded-xl self-start">
              <button
                type="button"
                onClick={() => setCatKind('expense')}
                className={`min-h-[36px] px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  catKind === 'expense' ? 'bg-white text-[#B33A3A] shadow-xs' : 'text-slate-600'
                }`}
              >
                支出分類
              </button>
              <button
                type="button"
                onClick={() => setCatKind('income')}
                className={`min-h-[36px] px-4 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  catKind === 'income' ? 'bg-white text-[#0F5C4D] shadow-xs' : 'text-slate-600'
                }`}
              >
                收入分類
              </button>
            </div>
          </div>

          <form
            onSubmit={handleAddCategory}
            className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              placeholder={`新增${catKind === 'expense' ? '支出' : '收入'}分類名稱`}
              className="flex-1 h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30 focus:border-[#0F5C4D]"
            />
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-xl bg-[#0F5C4D] hover:bg-[#0B4A3E] text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              新增分類
            </button>
          </form>

          {catError && (
            <p role="alert" className="text-xs font-medium text-[#B33A3A] px-1">
              {catError}
            </p>
          )}

          <section className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {visibleCategories.map((cat) => (
              <div
                key={cat.id}
                className={`px-4 py-3 flex items-center justify-between gap-3 ${
                  cat.isArchived ? 'text-slate-400 bg-slate-50/60' : 'text-slate-900'
                }`}
              >
                {editingCatId === cat.id ? (
                  <div className="flex-1 flex items-center gap-2">
                    <input
                      type="text"
                      value={editingCatName}
                      onChange={(e) => setEditingCatName(e.target.value)}
                      autoFocus
                      className="flex-1 h-10 px-3 rounded-lg bg-slate-50 border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F5C4D]/30"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveCategoryRename(cat)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0F5C4D] text-white text-xs font-semibold cursor-pointer"
                    >
                      儲存
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingCatId(null)}
                      className="min-h-[38px] px-2.5 rounded-lg text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      取消
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0">
                      <span className="text-sm font-medium truncate block">
                        {cat.name}
                        {cat.isArchived && <span className="text-xs ml-2">（已封存）</span>}
                      </span>
                      {cat.kind === 'expense' && cat.monthlyBudgetCents > 0 && (
                        <span className="text-xs text-slate-500 font-mono tabular-nums">
                          月預算 {formatCents(cat.monthlyBudgetCents, currency, { hideZeroDecimals })}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(cat.id);
                          setEditingCatName(cat.name);
                        }}
                        aria-label={`重新命名 ${cat.name}`}
                        className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArchiveCategory(cat)}
                        aria-label={cat.isArchived ? `還原 ${cat.name}` : `封存 ${cat.name}`}
                        className="w-10 h-10 flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                      >
                        {cat.isArchived ? (
                          <RotateCcw className="w-4 h-4" />
                        ) : (
                          <Archive className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
