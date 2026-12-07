import type { ThemeMode } from '../types/agrasandhani';

export const THEME_STORAGE_KEY = 'agrasandhani_theme_v2';

export interface ReadingModeDefinition {
  id: ThemeMode;
  label: string;
  shortLabel: string;
  description: string;
  swatchBg: string;
  swatchInk: string;
  swatchBorder: string;
  statusBarHex: string;
  isDark: boolean;
}

export const READING_MODES: ReadingModeDefinition[] = [
  {
    id: 'light',
    label: 'Minimal White',
    shortLabel: 'White',
    description: 'Crisp black & white with subtle blue actions',
    swatchBg: '#ffffff',
    swatchInk: '#0a0a0a',
    swatchBorder: '#d4d4d4',
    statusBarHex: '#ffffff',
    isDark: false,
  },
  {
    id: 'paper',
    label: 'Warm Paper',
    shortLabel: 'Paper',
    description: 'Soft archival paper for low-strain daytime reading',
    swatchBg: '#f7f3ea',
    swatchInk: '#1c1917',
    swatchBorder: '#dfd6c7',
    statusBarHex: '#f7f3ea',
    isDark: false,
  },
  {
    id: 'sepia',
    label: 'Sepia Study',
    shortLabel: 'Sepia',
    description: 'Warm book-page tone for extended reading sessions',
    swatchBg: '#efe5d3',
    swatchInk: '#2c2116',
    swatchBorder: '#d5c5ab',
    statusBarHex: '#efe5d3',
    isDark: false,
  },
  {
    id: 'slate',
    label: 'Soft Slate',
    shortLabel: 'Slate',
    description: 'Muted low-glare charcoal for evening study',
    swatchBg: '#181a1f',
    swatchInk: '#eceef2',
    swatchBorder: '#323640',
    statusBarHex: '#181a1f',
    isDark: true,
  },
  {
    id: 'dark',
    label: 'Midnight Ink',
    shortLabel: 'Dark',
    description: 'Deep black & white high-contrast night mode',
    swatchBg: '#09090b',
    swatchInk: '#fafafa',
    swatchBorder: '#27272a',
    statusBarHex: '#09090b',
    isDark: true,
  },
];

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return (
    value === 'light' ||
    value === 'paper' ||
    value === 'sepia' ||
    value === 'slate' ||
    value === 'dark'
  );
}

export function getReadingModeMeta(theme: ThemeMode): ReadingModeDefinition {
  return READING_MODES.find((m) => m.id === theme) ?? READING_MODES[0];
}

export function loadSavedTheme(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return isValidThemeMode(raw) ? raw : 'light';
  } catch {
    return 'light';
  }
}

export function saveGlobalTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore storage quota errors
  }
}
