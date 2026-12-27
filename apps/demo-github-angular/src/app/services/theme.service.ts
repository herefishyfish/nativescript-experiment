import { Injectable, computed, signal } from '@angular/core';

export type GitHubThemeMode = 'dark' | 'dim' | 'light';

export interface GitHubThemePalette {
  readonly mode: GitHubThemeMode;
  readonly label: string;
  readonly canvas: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentText: string;
  readonly openGreen: string;
  readonly openGreenBright: string;
  readonly openGreenSoft: string;
  readonly closedPurple: string;
  readonly closedPurpleBright: string;
  readonly closedPurpleSoft: string;
  readonly danger: string;
  readonly dangerSoft: string;
  readonly warning: string;
  readonly warningSoft: string;
  readonly navBg: string;
  readonly tabPillBg: string;
  readonly skeleton: string;
  readonly chipBg: string;
  readonly inputBg: string;
}

const PALETTES: Readonly<Record<GitHubThemeMode, GitHubThemePalette>> = {
  dark: {
    mode: 'dark',
    label: 'Obsidian Dark',
    canvas: '#0D1117',
    surface: '#161B22',
    surfaceElevated: '#21262D',
    border: '#30363D',
    textPrimary: '#F0F6FC',
    textSecondary: '#C9D1D9',
    textMuted: '#8B949E',
    accent: '#58A6FF',
    accentSoft: '#162B47',
    accentText: '#FFFFFF',
    openGreen: '#238636',
    openGreenBright: '#3FB950',
    openGreenSoft: '#122B1E',
    closedPurple: '#8957E5',
    closedPurpleBright: '#A371F7',
    closedPurpleSoft: '#24193D',
    danger: '#F85149',
    dangerSoft: '#3D1418',
    warning: '#D29922',
    warningSoft: '#342710',
    navBg: '#161B22',
    tabPillBg: '#1F3656',
    skeleton: '#21262D',
    chipBg: '#21262D',
    inputBg: '#0D1117',
  },
  dim: {
    mode: 'dim',
    label: 'GitHub Dim',
    canvas: '#1C2128',
    surface: '#22272E',
    surfaceElevated: '#2D333B',
    border: '#373E47',
    textPrimary: '#CDD9E5',
    textSecondary: '#ADBAC7',
    textMuted: '#768390',
    accent: '#539BF5',
    accentSoft: '#1E3350',
    accentText: '#FFFFFF',
    openGreen: '#347D39',
    openGreenBright: '#57AB5A',
    openGreenSoft: '#1D3324',
    closedPurple: '#986EE2',
    closedPurpleBright: '#B083F0',
    closedPurpleSoft: '#2E2346',
    danger: '#E5534B',
    dangerSoft: '#3E2225',
    warning: '#C69026',
    warningSoft: '#3B2F18',
    navBg: '#22272E',
    tabPillBg: '#243C5E',
    skeleton: '#2D333B',
    chipBg: '#2D333B',
    inputBg: '#1C2128',
  },
  light: {
    mode: 'light',
    label: 'Crisp Light',
    canvas: '#F6F8FA',
    surface: '#FFFFFF',
    surfaceElevated: '#F3F4F6',
    border: '#D0D7DE',
    textPrimary: '#1F2328',
    textSecondary: '#424A53',
    textMuted: '#656D76',
    accent: '#0969DA',
    accentSoft: '#DDF4FF',
    accentText: '#FFFFFF',
    openGreen: '#1A7F37',
    openGreenBright: '#1F883D',
    openGreenSoft: '#DAFBE1',
    closedPurple: '#8250DF',
    closedPurpleBright: '#8250DF',
    closedPurpleSoft: '#FBEFFF',
    danger: '#CF222E',
    dangerSoft: '#FFEBE9',
    warning: '#9A6700',
    warningSoft: '#FFF8C5',
    navBg: '#FFFFFF',
    tabPillBg: '#DDF4FF',
    skeleton: '#E5E7EB',
    chipBg: '#EFF1F3',
    inputBg: '#F6F8FA',
  },
};

export const THEME_OPTIONS: readonly { mode: GitHubThemeMode; label: string; swatch: string }[] = [
  { mode: 'dark', label: 'Obsidian', swatch: '#0D1117' },
  { mode: 'dim', label: 'Dim', swatch: '#22272E' },
  { mode: 'light', label: 'Light', swatch: '#F6F8FA' },
];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  readonly mode = signal<GitHubThemeMode>('dark');
  readonly palette = computed<GitHubThemePalette>(() => PALETTES[this.mode()]);

  setTheme(mode: GitHubThemeMode): void {
    this.mode.set(mode);
  }
}
