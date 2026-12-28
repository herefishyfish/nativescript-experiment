/**
 * Windows 11 Fluent-inspired Dark & Light color palettes and reactive theme controller.
 */

export type ThemeMode = 'dark' | 'light';

export interface ThemePalette {
  readonly mode: ThemeMode;
  readonly windowBg: string;
  readonly railBg: string;
  readonly canvasBg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly surfaceSubtle: string;
  readonly stageBg: string;
  readonly statusBarBg: string;
  readonly border: string;
  readonly borderStrong: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly textOnAccent: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSoft: string;
  readonly secondaryBtnBg: string;
  readonly secondaryBtnText: string;
  readonly danger: string;
  readonly dangerSoft: string;
  readonly success: string;
  readonly successSoft: string;
  readonly warning: string;
  readonly purple: string;
  readonly cyan: string;
  readonly teal: string;
  readonly pink: string;
  readonly inputBg: string;
  readonly navActiveBg: string;
  readonly navActiveText: string;
  readonly navIdleBg: string;
  readonly navIdleText: string;
}

export const FLUENT_DARK: ThemePalette = {
  mode: 'dark',
  windowBg: '#1C1E26',
  railBg: '#181A22',
  canvasBg: '#20232D',
  surface: '#272B38',
  surfaceElevated: '#2F3445',
  surfaceSubtle: '#222633',
  stageBg: '#161922',
  statusBarBg: '#14161D',
  border: '#353B4E',
  borderStrong: '#4A526B',
  textPrimary: '#F5F7FA',
  textSecondary: '#CBD2E0',
  textMuted: '#8D96AA',
  textOnAccent: '#FFFFFF',
  accent: '#4CC2FF',
  accentHover: '#67CDFF',
  accentSoft: '#1D3A4F',
  secondaryBtnBg: '#32384A',
  secondaryBtnText: '#F0F4FA',
  danger: '#F87171',
  dangerSoft: '#452229',
  success: '#34D399',
  successSoft: '#193B32',
  warning: '#FBBF24',
  purple: '#A78BFA',
  cyan: '#38BDF8',
  teal: '#2DD4BF',
  pink: '#F472B6',
  inputBg: '#191C26',
  navActiveBg: '#28364A',
  navActiveText: '#67CDFF',
  navIdleBg: 'transparent',
  navIdleText: '#CBD2E0',
};

export const FLUENT_LIGHT: ThemePalette = {
  mode: 'light',
  windowBg: '#F3F4F8',
  railBg: '#EAECEF',
  canvasBg: '#F6F7FA',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceSubtle: '#EFF1F6',
  stageBg: '#E6E9F2',
  statusBarBg: '#E2E5EE',
  border: '#D5DAE6',
  borderStrong: '#B8C0D4',
  textPrimary: '#1A1D26',
  textSecondary: '#3E4659',
  textMuted: '#667085',
  textOnAccent: '#FFFFFF',
  accent: '#0067C0',
  accentHover: '#005AA8',
  accentSoft: '#DCEEFF',
  secondaryBtnBg: '#E6E9F2',
  secondaryBtnText: '#1A1D26',
  danger: '#C42B1C',
  dangerSoft: '#FDE7E9',
  success: '#0F7B0F',
  successSoft: '#DFF6DD',
  warning: '#9D5D00',
  purple: '#6B46C1',
  cyan: '#0284C7',
  teal: '#0D9488',
  pink: '#DB2777',
  inputBg: '#FFFFFF',
  navActiveBg: '#DCEEFF',
  navActiveText: '#005AA8',
  navIdleBg: 'transparent',
  navIdleText: '#3E4659',
};

export type ThemeListener = (palette: ThemePalette) => void;

export class ThemeController {
  private _mode: ThemeMode;
  private readonly _listeners = new Set<ThemeListener>();

  constructor(initialMode: ThemeMode = 'dark') {
    this._mode = initialMode;
  }

  get mode(): ThemeMode {
    return this._mode;
  }

  get palette(): ThemePalette {
    return this._mode === 'dark' ? FLUENT_DARK : FLUENT_LIGHT;
  }

  setMode(mode: ThemeMode): void {
    if (this._mode === mode) {
      return;
    }
    this._mode = mode;
    const p = this.palette;
    for (const listener of this._listeners) {
      listener(p);
    }
  }

  toggle(): ThemeMode {
    const next: ThemeMode = this._mode === 'dark' ? 'light' : 'dark';
    this.setMode(next);
    return next;
  }

  /** Register a theme binder and immediately invoke it with the current palette. */
  bind(listener: ThemeListener): () => void {
    this._listeners.add(listener);
    listener(this.palette);
    return () => {
      this._listeners.delete(listener);
    };
  }
}
