export type ThemeMode = 'dark' | 'light';

export interface ThemePalette {
  readonly mode: ThemeMode;
  readonly canvas: string;
  readonly surface: string;
  readonly card: string;
  readonly cardElevated: string;
  readonly border: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentSecondary: string;
  readonly emerald: string;
  readonly liveRed: string;
  readonly amber: string;
  readonly onAccent: string;
  readonly overlayBackdrop: string;
  readonly skeletonBg: string;
}

export const MIDNIGHT_DARK_PALETTE: ThemePalette = Object.freeze({
  mode: 'dark',
  canvas: '#0A0B0F',
  surface: '#11141E',
  card: '#141824',
  cardElevated: '#1C2233',
  border: '#232A3E',
  textPrimary: '#F8FAFC',
  textSecondary: '#9CA3AF',
  textMuted: '#6B7280',
  accent: '#38BDF8',
  accentSecondary: '#A855F7',
  emerald: '#10B981',
  liveRed: '#F43F5E',
  amber: '#F59E0B',
  onAccent: '#0A0B0F',
  overlayBackdrop: '#000000B8',
  skeletonBg: '#1E2436',
});

export const WARM_STUDIO_LIGHT_PALETTE: ThemePalette = Object.freeze({
  mode: 'light',
  canvas: '#F7F5F0',
  surface: '#FFFFFF',
  card: '#FFFFFF',
  cardElevated: '#EFECE6',
  border: '#E2DDD3',
  textPrimary: '#111827',
  textSecondary: '#4B5563',
  textMuted: '#6B7280',
  accent: '#0284C7',
  accentSecondary: '#7C3AED',
  emerald: '#059669',
  liveRed: '#E11D48',
  amber: '#D97706',
  onAccent: '#FFFFFF',
  overlayBackdrop: '#00000080',
  skeletonBg: '#E6E1D8',
});

export function getThemePalette(mode: ThemeMode): ThemePalette {
  return mode === 'light' ? WARM_STUDIO_LIGHT_PALETTE : MIDNIGHT_DARK_PALETTE;
}

/**
 * Converts a `#RRGGBB` hex color and alpha (`0..1`) into `#RRGGBBAA` for MasonKit / Vue renderer.
 */
export function withAlpha(hex: string, alpha: number): string {
  const clean = hex.trim().replace(/^#/, '');
  if (clean.length !== 6) return hex;
  const a = Math.max(0, Math.min(255, Math.round(alpha * 255)))
    .toString(16)
    .padStart(2, '0');
  return `#${clean}${a}`;
}
