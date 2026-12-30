import { useState } from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Download, Palette } from 'lucide-react';
import {
  THEMES,
  ThemeDefinition,
  ThemeId,
  buildThemeExportJson,
  downloadThemeJson,
  getThemeDefinition,
} from '../lib/themeEngine';

interface ThemeStudioPanelProps {
  activeThemeId: ThemeId;
  onSelectTheme: (id: ThemeId) => void;
  onNotify: (message: string) => void;
}

export function ThemeStudioPanel({
  activeThemeId,
  onSelectTheme,
  onNotify,
}: ThemeStudioPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const activeTheme = getThemeDefinition(activeThemeId);
  const exportJson = showJson ? buildThemeExportJson(activeThemeId) : '';

  const handleExport = () => {
    downloadThemeJson(activeThemeId);
    onNotify(`已匯出「${activeTheme.name}」主題設定 JSON`);
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(buildThemeExportJson(activeThemeId));
      onNotify(`已複製「${activeTheme.name}」主題 JSON`);
    } catch {
      onNotify('瀏覽器未允許剪貼簿存取，請改用下載 JSON');
    }
  };

  const handleCopyCssTokens = async () => {
    const lines = [
      `:root[data-theme="${activeTheme.id}"] {`,
      ...Object.entries(activeTheme.tokens).map(([k, v]) => `  ${k}: ${v};`),
      `}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(lines);
      onNotify(`已複製「${activeTheme.name}」CSS Variables`);
    } catch {
      onNotify('瀏覽器未允許剪貼簿存取，請改用下載 JSON');
    }
  };

  return (
    <section
      className="ledger-card overflow-hidden"
      aria-labelledby="theme-studio-title"
    >
      {/* Accordion Header Toggle */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="theme-studio-content"
        className="w-full p-5 min-h-[44px] flex items-center justify-between gap-3 text-left cursor-pointer transition-opacity hover:opacity-85"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="theme-studio-title"
              className="text-base font-semibold text-slate-900 inline-flex items-center gap-2"
            >
              <Palette className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
              視覺風格引擎與主題切換
            </h2>
            <span
              className="text-[11px] font-medium px-2 py-0.5 border inline-flex items-center gap-1.5 shrink-0"
              style={{
                backgroundColor: 'var(--bg-surface-muted)',
                borderColor: 'var(--border-subtle)',
                borderRadius: 'var(--radius-control)',
                color: 'var(--text-secondary)',
              }}
            >
              <span
                className="w-2 h-2 inline-block shrink-0 border border-black/15"
                style={{
                  backgroundColor: activeTheme.previewSwatches.accent,
                  borderRadius: activeTheme.id === 'minecraft' ? '0px' : '9999px',
                }}
              />
              {activeTheme.name}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            所有色彩、字體階層、圓角、邊框、陰影與卡片密度均由 CSS Custom Properties 驅動；切換後自動儲存並跨重新整理保留。
          </p>
        </div>

        <span
          className="w-8 h-8 shrink-0 inline-flex items-center justify-center border"
          style={{
            borderColor: 'var(--border-subtle)',
            borderRadius: 'var(--radius-control)',
            color: 'var(--text-secondary)',
            backgroundColor: 'var(--bg-surface-muted)',
          }}
          aria-hidden="true"
        >
          {isOpen ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </span>
      </button>

      {/* Accordion Collapsible Content */}
      {isOpen && (
        <div
          id="theme-studio-content"
          className="px-5 pb-5 pt-4 space-y-5 border-t"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          {/* Actions Bar */}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleExport}
              className="min-h-[40px] px-3.5 ledger-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              匯出主題 JSON
            </button>
            <button
              type="button"
              onClick={() => void handleCopyCssTokens()}
              className="min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Copy className="w-3.5 h-3.5" />
              複製 CSS
            </button>
          </div>

      {/* Theme Cards Grid (5 built-in themes) */}
      <div
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3"
        role="radiogroup"
        aria-label="選擇介面主題風格"
      >
        {THEMES.map((theme) => (
          <ThemePreviewCard
            key={theme.id}
            theme={theme}
            active={theme.id === activeThemeId}
            onSelect={() => onSelectTheme(theme.id)}
          />
        ))}
      </div>

      {/* Live Semantic & Contrast Preview Bar (Never relies on color alone) */}
      <div
        className="p-3.5 space-y-2.5 border"
        style={{
          backgroundColor: 'var(--bg-surface-muted)',
          borderColor: 'var(--border-subtle)',
          borderRadius: 'var(--radius-control)',
        }}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
            目前主題語意與對比預覽：{activeTheme.name}
          </p>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            密度：{activeTheme.densityLabel} · 圖示：{activeTheme.iconStyleLabel} · 符號＋文字雙重辨識
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <div
            className="px-3 py-2 flex items-center justify-between border"
            style={{
              backgroundColor: 'var(--income-soft)',
              borderColor: 'var(--border-subtle)',
              borderRadius: 'var(--radius-control)',
            }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              ↙ 收入
            </span>
            <span
              className="text-xs font-bold font-mono tabular-nums"
              style={{ color: 'var(--income)' }}
            >
              +NT$5,000
            </span>
          </div>

          <div
            className="px-3 py-2 flex items-center justify-between border"
            style={{
              backgroundColor: 'var(--expense-soft)',
              borderColor: 'var(--border-subtle)',
              borderRadius: 'var(--radius-control)',
            }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              ↗ 支出
            </span>
            <span
              className="text-xs font-bold font-mono tabular-nums"
              style={{ color: 'var(--expense)' }}
            >
              −NT$185
            </span>
          </div>

          <div
            className="px-3 py-2 flex items-center justify-between border"
            style={{
              backgroundColor: 'var(--transfer-soft)',
              borderColor: 'var(--border-subtle)',
              borderRadius: 'var(--radius-control)',
            }}
          >
            <span className="text-xs font-medium" style={{ color: 'var(--text-primary)' }}>
              ⇄ 轉帳
            </span>
            <span
              className="text-xs font-bold font-mono tabular-nums"
              style={{ color: 'var(--transfer)' }}
            >
              ⇄NT$1,500
            </span>
          </div>
        </div>
      </div>

      {/* Collapsible Raw JSON Preview */}
      <div className="border-t pt-3" style={{ borderColor: 'var(--border-subtle)' }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setShowJson((prev) => !prev)}
            className="min-h-[36px] text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            style={{ color: 'var(--text-secondary)' }}
          >
            {showJson ? (
              <ChevronUp className="w-3.5 h-3.5" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            {showJson ? '收合目前主題設定 JSON' : '預覽目前主題設定 JSON'}
          </button>

          {showJson && (
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="min-h-[32px] px-2.5 text-[11px] font-medium inline-flex items-center gap-1 border cursor-pointer"
              style={{
                borderColor: 'var(--border-subtle)',
                borderRadius: 'var(--radius-control)',
                color: 'var(--text-secondary)',
                backgroundColor: 'var(--bg-surface)',
              }}
            >
              <Copy className="w-3 h-3" />
              複製 JSON
            </button>
          )}
        </div>

        {showJson && (
          <pre
            className="mt-2.5 p-3.5 text-[11px] font-mono leading-relaxed overflow-x-auto max-h-64 border"
            style={{
              backgroundColor: 'var(--bg-surface-muted)',
              borderColor: 'var(--border-subtle)',
              borderRadius: 'var(--radius-control)',
              color: 'var(--text-primary)',
            }}
          >
            {exportJson}
          </pre>
        )}
          </div>
        </div>
      )}
    </section>
  );
}

interface ThemePreviewCardProps {
  theme: ThemeDefinition;
  active: boolean;
  onSelect: () => void;
}

function ThemePreviewCard({ theme, active, onSelect }: ThemePreviewCardProps) {
  const s = theme.previewSwatches;

  // Authentic mini material texture preview for textured themes (zero blur)
  const miniCanvasStyle: React.CSSProperties =
    theme.id === 'minecraft'
      ? {
          backgroundColor: '#9DA4AB',
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 16 16' shape-rendering='crispEdges'%3E%3Crect width='16' height='16' fill='%239DA4AB'/%3E%3Crect x='0' y='0' width='16' height='1' fill='%23727980'/%3E%3Crect x='0' y='8' width='16' height='1' fill='%23727980'/%3E%3Crect x='7' y='0' width='1' height='8' fill='%23727980'/%3E%3Crect x='15' y='8' width='1' height='8' fill='%23727980'/%3E%3C/svg%3E\")",
          backgroundSize: '32px 32px',
          imageRendering: 'pixelated',
          borderColor: s.border,
          borderRadius: '0px',
        }
      : theme.id === 'warm-wood'
        ? {
            backgroundColor: s.canvas,
            backgroundImage: 'radial-gradient(rgba(110, 69, 44, 0.14) 1px, transparent 1px)',
            backgroundSize: '10px 10px',
            borderColor: s.border,
            borderRadius: s.radius,
          }
        : {
            backgroundColor: s.canvas,
            borderColor: s.border,
            borderRadius: s.radius,
          };

  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className="text-left p-3.5 transition-all cursor-pointer flex flex-col gap-2.5 border focus-visible:outline-none focus-visible:ring-2"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: active ? 'var(--accent)' : 'var(--border-subtle)',
        borderWidth: active ? '2px' : 'var(--border-width)',
        borderRadius: 'var(--radius-control)',
        boxShadow: active ? 'var(--shadow-card)' : 'none',
      }}
    >
      {/* Mini Live Swatch Frame */}
      <div
        className="theme-swatch-preview w-full h-20 p-2 border flex flex-col justify-between overflow-hidden"
        style={miniCanvasStyle}
      >
        {/* Top mini bar */}
        <div className="flex items-center justify-between gap-1.5">
          <div
            className="h-2.5 w-12"
            style={{
              backgroundColor: theme.id === 'minecraft' ? '#9E7347' : s.accent,
              borderRadius: theme.id === 'minecraft' ? '0px' : '9999px',
              border: theme.id === 'minecraft' ? '1px solid #4A3219' : 'none',
            }}
          />
          <div className="flex items-center gap-1">
            <span
              className="w-2.5 h-2.5 inline-block border border-black/15"
              style={{
                backgroundColor: s.income,
                borderRadius: theme.id === 'minecraft' ? '0px' : '9999px',
              }}
            />
            <span
              className="w-2.5 h-2.5 inline-block border border-black/15"
              style={{
                backgroundColor: s.expense,
                borderRadius: theme.id === 'minecraft' ? '0px' : '9999px',
              }}
            />
            <span
              className="w-2.5 h-2.5 inline-block border border-black/15"
              style={{
                backgroundColor: s.transfer,
                borderRadius: theme.id === 'minecraft' ? '0px' : '9999px',
              }}
            />
          </div>
        </div>

        {/* Mini Ledger Card */}
        <div
          className="px-2 py-1.5 border flex items-center justify-between gap-2"
          style={{
            backgroundColor: s.surface,
            borderColor: s.border,
            borderRadius: theme.id === 'minecraft' ? '0px' : '6px',
            boxShadow:
              theme.id === 'picture-book'
                ? '0 2px 0 #E6DFD0'
                : theme.id === 'minecraft'
                  ? 'inset 1px 1px 0 rgba(255,255,255,0.6), inset -1px -1px 0 rgba(0,0,0,0.22)'
                  : 'none',
          }}
        >
          <span
            className="text-[10px] font-bold truncate"
            style={{ color: s.text }}
          >
            午餐便當
          </span>
          <span
            className="text-[10px] font-mono font-bold tabular-nums shrink-0"
            style={{ color: s.expense }}
          >
            −$120
          </span>
        </div>
      </div>

      {/* Theme Label & Metadata */}
      <div className="space-y-1 flex-1 flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-sm font-bold leading-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {theme.name}
          </span>
          {active && (
            <span
              className="text-[11px] font-semibold inline-flex items-center gap-0.5 shrink-0"
              style={{ color: 'var(--accent)' }}
            >
              <Check className="w-3.5 h-3.5" strokeWidth={2.5} />
              目前使用
            </span>
          )}
        </div>

        <p
          className="text-[11px] leading-relaxed"
          style={{ color: 'var(--text-secondary)' }}
        >
          {theme.subtitle}
        </p>

        <p
          className="text-[11px] pt-0.5"
          style={{ color: 'var(--text-muted)' }}
        >
          {theme.isDark ? '深色' : '淺色'} · 密度{theme.densityLabel} · {theme.iconStyleLabel}
        </p>
      </div>
    </button>
  );
}
