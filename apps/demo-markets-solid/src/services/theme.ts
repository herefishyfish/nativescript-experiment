export type ThemeMode = 'oled' | 'light';

export interface ThemePalette {
  readonly mode: ThemeMode;
  readonly canvas: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly surfaceInput: string;
  readonly border: string;
  readonly borderSubtle: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly bull: string;
  readonly bullSoft: string;
  readonly bear: string;
  readonly bearSoft: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly gold: string;
  readonly goldSoft: string;
  readonly tabBarBg: string;
  readonly backdrop: string;
  readonly onAccent: string;
}

const OLED_PALETTE: ThemePalette = Object.freeze({
  mode: 'oled',
  canvas: '#07090E',
  surface: '#111622',
  surfaceElevated: '#171E2E',
  surfaceInput: '#0C101A',
  border: '#1D2538',
  borderSubtle: '#141B2B',
  textPrimary: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',
  bull: '#00E5A0',
  bullSoft: '#0B2D24',
  bear: '#FF4D6D',
  bearSoft: '#33121C',
  accent: '#38BDF8',
  accentSoft: '#0E2438',
  gold: '#F59E0B',
  goldSoft: '#2D210B',
  tabBarBg: '#0B0F19',
  backdrop: 'rgba(0, 0, 0, 0.72)',
  onAccent: '#07090E',
});

const LIGHT_PALETTE: ThemePalette = Object.freeze({
  mode: 'light',
  canvas: '#F4F6FA',
  surface: '#FFFFFF',
  surfaceElevated: '#EEF2F7',
  surfaceInput: '#EDF2F7',
  border: '#DCE3EE',
  borderSubtle: '#E6ECF5',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#64748B',
  bull: '#00A870',
  bullSoft: '#DCFCE7',
  bear: '#E11D48',
  bearSoft: '#FFE4E6',
  accent: '#0284C7',
  accentSoft: '#E0F2FE',
  gold: '#D97706',
  goldSoft: '#FEF3C7',
  tabBarBg: '#FFFFFF',
  backdrop: 'rgba(15, 23, 42, 0.55)',
  onAccent: '#FFFFFF',
});

export function getThemePalette(mode: ThemeMode): ThemePalette {
  return mode === 'light' ? LIGHT_PALETTE : OLED_PALETTE;
}

const BRAND_COLORS: Readonly<Record<string, string>> = {
  BTC: '#F7931A',
  ETH: '#627EEA',
  SOL: '#9945FF',
  BNB: '#F3BA2F',
  XRP: '#23292F',
  ADA: '#0033AD',
  AVAX: '#E84142',
  DOGE: '#C2A633',
  DOT: '#E6007A',
  LINK: '#2A5ADA',
  TON: '#0098EA',
  TRX: '#EF0027',
  SHIB: '#FFA409',
  LTC: '#345D9D',
  BCH: '#0AC18E',
  UNI: '#FF007A',
  NEAR: '#00C08B',
  APT: '#16A394',
  SUI: '#4DA2FF',
  ATOM: '#2E3148',
  ARB: '#28A0F0',
  OP: '#FF0420',
  FIL: '#0090FF',
  ICP: '#29ABE2',
  INJ: '#00B2FF',
  RENDER: '#EC4899',
  FET: '#1D2951',
  AAVE: '#B6509E',
  MKR: '#1AAB9B',
  STX: '#5546FF',
  IMX: '#00BFFF',
  HBAR: '#222222',
  VET: '#15BDFF',
  ALGO: '#1F2937',
  GRT: '#6747ED',
  THETA: '#2AB8E6',
  RUNE: '#33FF99',
  FTM: '#1969FF',
  SEI: '#9B1C1C',
  TIA: '#7B2BF9',
  JUP: '#19FB9B',
  PYTH: '#6B4EFF',
  WIF: '#B45309',
  PEPE: '#3B9C3E',
  BONK: '#F97316',
  ENA: '#334155',
  ONDO: '#0EA5E9',
  PENDLE: '#2563EB',
  TAO: '#111827',
  AR: '#27272A',
  KAS: '#49EACB',
  XLM: '#14B6E7',
  XMR: '#FF6600',
  ETC: '#328332',
  CRO: '#103F68',
  OKB: '#1E293B',
  LDO: '#00A3FF',
  QNT: '#1D4ED8',
  FLR: '#E62058',
  KAVA: '#FF564F',
};

const FALLBACK_COLORS = [
  '#38BDF8',
  '#818CF8',
  '#00E5A0',
  '#F59E0B',
  '#EC4899',
  '#A855F7',
  '#14B8A6',
];

export function getCoinBrandColor(symbol: string): string {
  const exact = BRAND_COLORS[symbol];
  if (exact) return exact;
  let hash = 0;
  for (let i = 0; i < symbol.length; i++) {
    hash = (hash * 31 + symbol.charCodeAt(i)) | 0;
  }
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length]!;
}

/** High-resolution public crypto icon CDN (128px transparent PNGs) cached via ImageCacheIt. */
export function getCoinIconUrl(symbol: string): string {
  return `https://assets.coincap.io/assets/icons/${symbol.toLowerCase()}@2x.png`;
}

export const ALLOCATION_SEGMENT_COLORS = [
  '#F7931A',
  '#627EEA',
  '#9945FF',
  '#38BDF8',
  '#00E5A0',
  '#EC4899',
  '#64748B',
] as const;
