export type ThemeId =
  | 'minimal'
  | 'warm-wood'
  | 'terminal'
  | 'picture-book'
  | 'minecraft';

export interface ThemeTokens {
  '--bg-canvas': string;
  '--bg-surface': string;
  '--bg-surface-muted': string;
  '--bg-header': string;
  '--bg-nav': string;
  '--border-subtle': string;
  '--border-strong': string;
  '--border-width': string;
  '--text-primary': string;
  '--text-secondary': string;
  '--text-muted': string;
  '--accent': string;
  '--accent-hover': string;
  '--accent-contrast': string;
  '--accent-soft': string;
  '--income': string;
  '--income-soft': string;
  '--expense': string;
  '--expense-soft': string;
  '--transfer': string;
  '--transfer-soft': string;
  '--warning': string;
  '--radius-card': string;
  '--radius-control': string;
  '--radius-pill': string;
  '--radius-sheet': string;
  '--shadow-card': string;
  '--shadow-elevated': string;
  '--shadow-btn': string;
  '--card-pad': string;
  '--row-min-h': string;
  '--section-gap': string;
  '--font-display': string;
  '--font-body': string;
  '--font-numeric': string;
  '--icon-radius': string;
  '--icon-border': string;
}

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  densityLabel: string;
  iconStyleLabel: string;
  tokens: ThemeTokens;
  previewSwatches: {
    canvas: string;
    surface: string;
    border: string;
    accent: string;
    income: string;
    expense: string;
    transfer: string;
    text: string;
    radius: string;
  };
}

export const THEME_STORAGE_KEY = 'cheng_ledger_theme_v1';
export const DEFAULT_THEME_ID: ThemeId = 'minimal';

export const THEMES: ThemeDefinition[] = [
  {
    id: 'minimal',
    name: '極簡帳本',
    subtitle: '高留白、細線框、低干擾的瑞士編輯感帳本',
    isDark: false,
    densityLabel: '舒朗',
    iconStyleLabel: '圓角細線',
    tokens: {
      '--bg-canvas': '#F6F7F8',
      '--bg-surface': '#FFFFFF',
      '--bg-surface-muted': '#F1F5F9',
      '--bg-header': 'rgba(255, 255, 255, 0.92)',
      '--bg-nav': 'rgba(255, 255, 255, 0.96)',
      '--border-subtle': '#E2E8F0',
      '--border-strong': '#CBD5E1',
      '--border-width': '1px',
      '--text-primary': '#0F172A',
      '--text-secondary': '#475569',
      '--text-muted': '#64748B',
      '--accent': '#0F5C4D',
      '--accent-hover': '#0B4A3E',
      '--accent-contrast': '#FFFFFF',
      '--accent-soft': 'rgba(15, 92, 77, 0.10)',
      '--income': '#0F5C4D',
      '--income-soft': 'rgba(15, 92, 77, 0.10)',
      '--expense': '#B33A3A',
      '--expense-soft': 'rgba(179, 58, 58, 0.10)',
      '--transfer': '#334155',
      '--transfer-soft': '#F1F5F9',
      '--warning': '#B45309',
      '--radius-card': '16px',
      '--radius-control': '12px',
      '--radius-pill': '9999px',
      '--radius-sheet': '24px',
      '--shadow-card': 'none',
      '--shadow-elevated': '0 16px 40px rgba(15, 23, 42, 0.14)',
      '--shadow-btn': '0 4px 12px rgba(15, 92, 77, 0.22)',
      '--card-pad': '20px',
      '--row-min-h': '64px',
      '--section-gap': '20px',
      '--font-display': '"Manrope", "Noto Sans TC", system-ui, sans-serif',
      '--font-body': '"Manrope", "Noto Sans TC", system-ui, sans-serif',
      '--font-numeric': '"IBM Plex Mono", ui-monospace, monospace',
      '--icon-radius': '12px',
      '--icon-border': '0px solid transparent',
    },
    previewSwatches: {
      canvas: '#F6F7F8',
      surface: '#FFFFFF',
      border: '#E2E8F0',
      accent: '#0F5C4D',
      income: '#0F5C4D',
      expense: '#B33A3A',
      transfer: '#334155',
      text: '#0F172A',
      radius: '12px',
    },
  },
  {
    id: 'warm-wood',
    name: '暖木手帳',
    subtitle: '和紙暖調底色、圓潤邊角與柔和書寫陰影',
    isDark: false,
    densityLabel: '寬適',
    iconStyleLabel: '圓形紙印',
    tokens: {
      '--bg-canvas': '#F3ECE1',
      '--bg-surface': '#FFFDF8',
      '--bg-surface-muted': '#EFE7DA',
      '--bg-header': 'rgba(255, 253, 248, 0.94)',
      '--bg-nav': 'rgba(255, 253, 248, 0.96)',
      '--border-subtle': '#E2D6C3',
      '--border-strong': '#CBB89E',
      '--border-width': '1px',
      '--text-primary': '#2E231B',
      '--text-secondary': '#5E4B3C',
      '--text-muted': '#7B6654',
      '--accent': '#6E452C',
      '--accent-hover': '#583520',
      '--accent-contrast': '#FFFDF8',
      '--accent-soft': 'rgba(110, 69, 44, 0.11)',
      '--income': '#2F6649',
      '--income-soft': 'rgba(47, 102, 73, 0.12)',
      '--expense': '#9E3E30',
      '--expense-soft': 'rgba(158, 62, 48, 0.11)',
      '--transfer': '#5C4A3A',
      '--transfer-soft': '#EFE7DA',
      '--warning': '#9A5B13',
      '--radius-card': '22px',
      '--radius-control': '14px',
      '--radius-pill': '9999px',
      '--radius-sheet': '28px',
      '--shadow-card': '0 4px 16px rgba(72, 48, 28, 0.07), 0 1px 2px rgba(72, 48, 28, 0.04)',
      '--shadow-elevated': '0 18px 42px rgba(56, 36, 20, 0.18)',
      '--shadow-btn': '0 6px 16px rgba(110, 69, 44, 0.25)',
      '--card-pad': '22px',
      '--row-min-h': '68px',
      '--section-gap': '22px',
      '--font-display': '"Noto Serif TC", "Noto Sans TC", serif',
      '--font-body': '"Manrope", "Noto Sans TC", sans-serif',
      '--font-numeric': '"IBM Plex Mono", ui-monospace, monospace',
      '--icon-radius': '9999px',
      '--icon-border': '1px solid #E2D6C3',
    },
    previewSwatches: {
      canvas: '#F3ECE1',
      surface: '#FFFDF8',
      border: '#D9C9B2',
      accent: '#6E452C',
      income: '#2F6649',
      expense: '#9E3E30',
      transfer: '#5C4A3A',
      text: '#2E231B',
      radius: '18px',
    },
  },
  {
    id: 'terminal',
    name: '高對比金融終端',
    subtitle: '深色底、等寬數字對齊、緊湊高密度監控版面',
    isDark: true,
    densityLabel: '緊湊',
    iconStyleLabel: '方正銳角',
    tokens: {
      '--bg-canvas': '#090E14',
      '--bg-surface': '#111923',
      '--bg-surface-muted': '#192431',
      '--bg-header': 'rgba(13, 20, 28, 0.94)',
      '--bg-nav': 'rgba(13, 20, 28, 0.97)',
      '--border-subtle': '#233140',
      '--border-strong': '#334659',
      '--border-width': '1px',
      '--text-primary': '#F1F5F9',
      '--text-secondary': '#CBD5E1',
      '--text-muted': '#8FA1B5',
      '--accent': '#22C58B',
      '--accent-hover': '#19AD79',
      '--accent-contrast': '#04120D',
      '--accent-soft': 'rgba(34, 197, 139, 0.16)',
      '--income': '#34D399',
      '--income-soft': 'rgba(52, 211, 153, 0.15)',
      '--expense': '#FB7185',
      '--expense-soft': 'rgba(251, 113, 133, 0.16)',
      '--transfer': '#7DD3FC',
      '--transfer-soft': 'rgba(125, 211, 252, 0.14)',
      '--warning': '#FBBF24',
      '--radius-card': '8px',
      '--radius-control': '6px',
      '--radius-pill': '6px',
      '--radius-sheet': '12px',
      '--shadow-card': 'none',
      '--shadow-elevated': '0 20px 50px rgba(0, 0, 0, 0.65)',
      '--shadow-btn': '0 0 0 1px rgba(34, 197, 139, 0.45)',
      '--card-pad': '15px',
      '--row-min-h': '54px',
      '--section-gap': '14px',
      '--font-display': '"IBM Plex Mono", "Noto Sans TC", monospace',
      '--font-body': '"IBM Plex Mono", "Noto Sans TC", monospace',
      '--font-numeric': '"IBM Plex Mono", ui-monospace, monospace',
      '--icon-radius': '4px',
      '--icon-border': '1px solid #2A3B4C',
    },
    previewSwatches: {
      canvas: '#090E14',
      surface: '#111923',
      border: '#2B3B4C',
      accent: '#22C58B',
      income: '#34D399',
      expense: '#FB7185',
      transfer: '#7DD3FC',
      text: '#F1F5F9',
      radius: '4px',
    },
  },
  {
    id: 'picture-book',
    name: '日系繪本風',
    subtitle: '和紙白平塗淺色底、可愛簡約、無漸層清晰描邊',
    isDark: false,
    densityLabel: '輕快',
    iconStyleLabel: '平塗圓貼',
    tokens: {
      '--bg-canvas': '#FAF8F2', // 和紙白（純平塗，無漸層）
      '--bg-surface': '#FFFFFF',
      '--bg-surface-muted': '#F2EFE6',
      '--bg-header': '#FAF8F2',
      '--bg-nav': '#FFFFFF',
      '--border-subtle': '#DCD4C2',
      '--border-strong': '#3E3A36',
      '--border-width': '2px',
      '--text-primary': '#332E29',
      '--text-secondary': '#574F46',
      '--text-muted': '#6E6459',
      '--accent': '#457A60',
      '--accent-hover': '#36634D',
      '--accent-contrast': '#FFFFFF',
      '--accent-soft': '#E6F1EB',
      '--income': '#397356',
      '--income-soft': '#E6F1EB',
      '--expense': '#B84A43',
      '--expense-soft': '#FBE9E7',
      '--transfer': '#466482',
      '--transfer-soft': '#E8EFF5',
      '--warning': '#A66318',
      '--radius-card': '20px',
      '--radius-control': '16px',
      '--radius-pill': '9999px',
      '--radius-sheet': '26px',
      '--shadow-card': '0 3px 0 #E6DFD0', // 平塗硬邊，無漸層無模糊
      '--shadow-elevated': '0 6px 0 #D8D0BE',
      '--shadow-btn': '0 3px 0 #2C513F',
      '--card-pad': '18px',
      '--row-min-h': '64px',
      '--section-gap': '18px',
      '--font-display': '"Zen Maru Gothic", "Noto Sans TC", sans-serif',
      '--font-body': '"Zen Maru Gothic", "Noto Sans TC", sans-serif',
      '--font-numeric': '"IBM Plex Mono", ui-monospace, monospace',
      '--icon-radius': '14px',
      '--icon-border': '2px solid #DCD4C2',
    },
    previewSwatches: {
      canvas: '#FAF8F2',
      surface: '#FFFFFF',
      border: '#3E3A36',
      accent: '#457A60',
      income: '#397356',
      expense: '#B84A43',
      transfer: '#466482',
      text: '#332E29',
      radius: '16px',
    },
  },
  {
    id: 'minecraft',
    name: 'Minecraft 方塊風',
    subtitle: '橡木與石磚像素質感、晴朗日光、銳利方格零模糊',
    isDark: false,
    densityLabel: '方塊緊實',
    iconStyleLabel: '16px 方磚',
    tokens: {
      '--bg-canvas': '#B8D7EE',
      '--bg-surface': '#EFECE2',
      '--bg-surface-muted': '#DFD8C6',
      '--bg-header': '#9E7347', // Oak wood plank daylight header
      '--bg-nav': '#8D8D8D', // Stone brick bar
      '--border-subtle': '#6E6E6E',
      '--border-strong': '#2F2F2F',
      '--border-width': '2px',
      '--text-primary': '#1E1B16',
      '--text-secondary': '#40392E',
      '--text-muted': '#574F42',
      '--accent': '#38762B', // Grass block green (high contrast with white)
      '--accent-hover': '#2B5E20',
      '--accent-contrast': '#FFFFFF',
      '--accent-soft': '#DCEBD6',
      '--income': '#2B6E1F',
      '--income-soft': '#D8ECD2',
      '--expense': '#9E2222', // Redstone crimson
      '--expense-soft': '#F3D8D8',
      '--transfer': '#215B78', // Diamond-slate
      '--transfer-soft': '#D5E7F0',
      '--warning': '#915800',
      '--radius-card': '0px',
      '--radius-control': '0px',
      '--radius-pill': '0px',
      '--radius-sheet': '0px',
      '--shadow-card': 'inset 2px 2px 0 rgba(255,255,255,0.65), inset -2px -2px 0 rgba(0,0,0,0.22), 0 3px 0 rgba(0,0,0,0.18)',
      '--shadow-elevated': 'inset 2px 2px 0 rgba(255,255,255,0.7), inset -2px -2px 0 rgba(0,0,0,0.32), 0 6px 0 rgba(0,0,0,0.30)',
      '--shadow-btn': 'inset 2px 2px 0 rgba(255,255,255,0.38), inset -2px -2px 0 rgba(0,0,0,0.35)',
      '--card-pad': '16px',
      '--row-min-h': '60px',
      '--section-gap': '16px',
      '--font-display': '"Silkscreen", "IBM Plex Mono", "Noto Sans TC", monospace',
      '--font-body': '"IBM Plex Mono", "Noto Sans TC", monospace',
      '--font-numeric': '"IBM Plex Mono", ui-monospace, monospace',
      '--icon-radius': '0px',
      '--icon-border': '2px solid #4A4A4A',
    },
    previewSwatches: {
      canvas: '#B8D7EE',
      surface: '#EFECE2',
      border: '#2F2F2F',
      accent: '#38762B',
      income: '#2B6E1F',
      expense: '#9E2222',
      transfer: '#215B78',
      text: '#1E1B16',
      radius: '0px',
    },
  },
];

export function getThemeDefinition(id: ThemeId | string | null | undefined): ThemeDefinition {
  const found = THEMES.find((t) => t.id === id);
  return found ?? THEMES[0];
}

export function loadSavedThemeId(): ThemeId {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && THEMES.some((t) => t.id === saved)) {
      return saved as ThemeId;
    }
  } catch {
    // Ignore storage access errors.
  }
  return DEFAULT_THEME_ID;
}

export function saveThemeId(id: ThemeId): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // Ignore storage access errors.
  }
}

export function applyThemeToDocument(themeId: ThemeId): ThemeDefinition {
  const def = getThemeDefinition(themeId);
  const root = document.documentElement;
  root.setAttribute('data-theme', def.id);
  for (const [prop, val] of Object.entries(def.tokens)) {
    root.style.setProperty(prop, val);
  }
  return def;
}

export interface ThemeExportPayload {
  format: 'cheng-ledger-theme';
  version: 1;
  exportedAt: string;
  themeId: ThemeId;
  name: string;
  subtitle: string;
  isDark: boolean;
  tokens: ThemeTokens;
}

export function buildThemeExportJson(themeId: ThemeId): string {
  const def = getThemeDefinition(themeId);
  const payload: ThemeExportPayload = {
    format: 'cheng-ledger-theme',
    version: 1,
    exportedAt: new Date().toISOString(),
    themeId: def.id,
    name: def.name,
    subtitle: def.subtitle,
    isDark: def.isDark,
    tokens: def.tokens,
  };
  return JSON.stringify(payload, null, 2);
}

export function downloadThemeJson(themeId: ThemeId): void {
  const json = buildThemeExportJson(themeId);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `cheng-ledger-theme-${themeId}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
