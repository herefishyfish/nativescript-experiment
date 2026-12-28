/**
 * GNOME / Adwaita-inspired Dark & Light color palettes and reactive theme controller.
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

export const ADWAITA_DARK: ThemePalette = {
  mode: 'dark',
  windowBg: '#1E1E24',
  railBg: '#19191F',
  canvasBg: '#222229',
  surface: '#2A2A32',
  surfaceElevated: '#33333E',
  surfaceSubtle: '#25252D',
  stageBg: '#17171D',
  statusBarBg: '#15151A',
  border: '#3B3B47',
  borderStrong: '#515162',
  textPrimary: '#F6F6FA',
  textSecondary: '#D1D1DC',
  textMuted: '#9595A8',
  textOnAccent: '#FFFFFF',
  accent: '#3584E4',
  accentHover: '#62A0EA',
  accentSoft: '#1E3654',
  secondaryBtnBg: '#343440',
  secondaryBtnText: '#F2F2F7',
  danger: '#E01B24',
  dangerSoft: '#451E24',
  success: '#33D17A',
  successSoft: '#193B2C',
  warning: '#F6D32D',
  purple: '#C061CB',
  cyan: '#62A0EA',
  teal: '#2EC27E',
  pink: '#F66151',
  inputBg: '#1A1A21',
  navActiveBg: '#243A57',
  navActiveText: '#78AEED',
  navIdleBg: 'transparent',
  navIdleText: '#D1D1DC',
};

export const ADWAITA_LIGHT: ThemePalette = {
  mode: 'light',
  windowBg: '#FAFAFA',
  railBg: '#EFEFF3',
  canvasBg: '#FAFAFA',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceSubtle: '#F2F2F6',
  stageBg: '#EAEAF0',
  statusBarBg: '#E6E6EE',
  border: '#D5D5DF',
  borderStrong: '#B8B8C7',
  textPrimary: '#1E1E24',
  textSecondary: '#41414E',
  textMuted: '#6C6C7D',
  textOnAccent: '#FFFFFF',
  accent: '#1C71D8',
  accentHover: '#1A5FB4',
  accentSoft: '#DCEBFA',
  secondaryBtnBg: '#E8E8F0',
  secondaryBtnText: '#1E1E24',
  danger: '#C01C28',
  dangerSoft: '#FDE4E6',
  success: '#26A269',
  successSoft: '#DCF6E8',
  warning: '#AE7B03',
  purple: '#813D9C',
  cyan: '#1C71D8',
  teal: '#26A269',
  pink: '#C01C28',
  inputBg: '#FFFFFF',
  navActiveBg: '#DCEBFA',
  navActiveText: '#1C71D8',
  navIdleBg: 'transparent',
  navIdleText: '#41414E',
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
    return this._mode === 'dark' ? ADWAITA_DARK : ADWAITA_LIGHT;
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
