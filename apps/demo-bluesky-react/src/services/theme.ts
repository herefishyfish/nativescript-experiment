import type { ThemeMode } from '../models/bluesky.js';

export interface ThemePalette {
  readonly mode: ThemeMode;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly like: string;
  readonly repost: string;
  readonly danger: string;
}

export const DIM_PALETTE: ThemePalette = {
  mode: 'dim',
  bg: '#161E27',
  surface: '#1E2936',
  surfaceElevated: '#263344',
  border: '#2B3B4E',
  textPrimary: '#F1F3F5',
  textSecondary: '#8C9FB4',
  textMuted: '#6A7E94',
  accent: '#208BFE',
  accentSoft: '#1B3554',
  like: '#F91880',
  repost: '#00BA7C',
  danger: '#F43F5E',
};

export const DARK_PALETTE: ThemePalette = {
  mode: 'dark',
  bg: '#000000',
  surface: '#11161D',
  surfaceElevated: '#1A222D',
  border: '#242E3B',
  textPrimary: '#F5F7FA',
  textSecondary: '#8B9CB0',
  textMuted: '#637589',
  accent: '#208BFE',
  accentSoft: '#0E243D',
  like: '#F91880',
  repost: '#00BA7C',
  danger: '#F43F5E',
};

export const LIGHT_PALETTE: ThemePalette = {
  mode: 'light',
  bg: '#FFFFFF',
  surface: '#F4F6F9',
  surfaceElevated: '#EBF0F5',
  border: '#DCE3EC',
  textPrimary: '#0B121C',
  textSecondary: '#54667B',
  textMuted: '#798A9E',
  accent: '#0085FF',
  accentSoft: '#E5F2FF',
  like: '#E11D48',
  repost: '#059669',
  danger: '#DC2626',
};

export function getPalette(mode: ThemeMode): ThemePalette {
  if (mode === 'light') return LIGHT_PALETTE;
  if (mode === 'dark') return DARK_PALETTE;
  return DIM_PALETTE;
}

const AVATAR_COLORS = [
  '#208BFE',
  '#7C3AED',
  '#DB2777',
  '#059669',
  '#D97706',
  '#0284C7',
  '#4F46E5',
  '#DC2626',
];

export function avatarColorForHandle(handle: string): string {
  let hash = 0;
  for (let i = 0; i < handle.length; i++) {
    hash = (hash * 31 + handle.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length]!;
}

export function formatCount(count: number): string {
  if (!count || count <= 0) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count);
}

export function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(1, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d`;
  return `${Math.floor(diffDay / 30)}mo`;
}

export function safeInitial(displayName: string | undefined, handle: string): string {
  const candidate = (displayName || handle || '?').trim();
  const alphaMatch = candidate.match(/[A-Za-z0-9\u3040-\u30ff\u4e00-\u9fff]/);
  if (alphaMatch) return alphaMatch[0].toUpperCase();
  const chars = Array.from(candidate);
  return (chars[0] || handle.slice(0, 1) || '?').toUpperCase();
}
