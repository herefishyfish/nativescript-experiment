export type TradeSide = 'buy' | 'sell';
export type SortField = 'symbol' | 'price' | 'change24hPct' | 'volume24h';
export type SortDir = 'asc' | 'desc';
export type AppTab = 'markets' | 'portfolio' | 'trade';
export type FeedMode = 'simulator' | 'live';
export type Timeframe = '1H' | '24H' | '7D' | '1M' | '1Y';
export type TickDirection = 'up' | 'down' | 'flat';
export type CategoryFilter = 'All' | 'Starred' | 'L1' | 'DeFi' | 'AI' | 'Meme';

export interface MarketAsset {
  readonly id: string;
  readonly symbol: string;
  readonly pair: string;
  readonly name: string;
  readonly category: string;
  readonly categoryBucket: Exclude<CategoryFilter, 'All' | 'Starred'> | 'Other';
  readonly iconUrl: string;
  readonly brandColor: string;
  readonly circulatingSupply: number;
  price: number;
  open24h: number;
  change24hPct: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  marketCapUsd: number;
  bidDepthPct: number;
  askDepthPct: number;
  lastTickDir: TickDirection;
  tickSeq: number;
  sparkline: readonly number[];
  updatedAt: number;
}

export interface CandlePoint {
  readonly timestamp: number;
  readonly open: number;
  readonly high: number;
  readonly low: number;
  readonly close: number;
  readonly volume: number;
}

export interface OrderbookLevel {
  readonly price: number;
  readonly size: number;
  readonly depthPct: number;
}

export interface OrderbookSnapshot {
  readonly bids: readonly OrderbookLevel[];
  readonly asks: readonly OrderbookLevel[];
  readonly spreadUsd: number;
  readonly spreadPct: number;
}

export interface PortfolioHolding {
  readonly symbol: string;
  quantity: number;
  avgEntryPrice: number;
}

export interface TradeRecord {
  readonly id: string;
  readonly symbol: string;
  readonly side: TradeSide;
  readonly quantity: number;
  readonly price: number;
  readonly notionalUsd: number;
  readonly feeUsd: number;
  readonly timestamp: number;
}

export interface MarketTickUpdate {
  readonly symbol: string;
  readonly price: number;
  readonly open24h?: number | undefined;
  readonly high24h?: number | undefined;
  readonly low24h?: number | undefined;
  readonly volume24h?: number | undefined;
  readonly bidDepthPct?: number | undefined;
  readonly timestamp: number;
}

export interface ScrubReadout {
  readonly index: number;
  readonly candle: CandlePoint;
  readonly deltaPct: number;
  readonly normalizedX: number;
}

export interface TradeCelebrationState {
  readonly id: number;
  readonly side: TradeSide;
  readonly symbol: string;
}

export interface ToastNotice {
  readonly id: number;
  readonly message: string;
  readonly tone: 'bull' | 'bear' | 'accent';
}

function addThousandsCommas(fixedStr: string): string {
  const dotIdx = fixedStr.indexOf('.');
  const intPart = dotIdx === -1 ? fixedStr : fixedStr.slice(0, dotIdx);
  const fracPart = dotIdx === -1 ? '' : fixedStr.slice(dotIdx);
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + fracPart;
}

export function formatUsd(value: number): string {
  if (!Number.isFinite(value) || value === 0) return '$0.00';
  const abs = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (abs >= 1000) {
    return `${sign}$${addThousandsCommas(abs.toFixed(2))}`;
  }
  if (abs >= 1) {
    return `${sign}$${abs.toFixed(2)}`;
  }
  if (abs >= 0.01) {
    return `${sign}$${abs.toFixed(4)}`;
  }
  return `${sign}$${abs.toFixed(6)}`;
}

export function formatCompactVolume(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '$0';
  if (value >= 1_000_000_000_000) return `$${(value / 1_000_000_000_000).toFixed(2)}T`;
  if (value >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}K`;
  return `$${value.toFixed(0)}`;
}

export function formatCompactSupply(value: number, symbol: string): string {
  if (!Number.isFinite(value) || value <= 0) return `0 ${symbol}`;
  if (value >= 1_000_000_000_000) return `${(value / 1_000_000_000_000).toFixed(1)}T ${symbol}`;
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B ${symbol}`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M ${symbol}`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K ${symbol}`;
  return `${value.toFixed(0)} ${symbol}`;
}

export function formatPct(pct: number): string {
  if (!Number.isFinite(pct)) return '0.00%';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2)}%`;
}

export function formatTimestampLabel(tsMs: number): string {
  const d = new Date(tsMs);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  const mon = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  return `${mon}/${day} ${hh}:${mm} UTC`;
}
