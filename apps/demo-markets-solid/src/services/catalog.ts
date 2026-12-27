import type {
  CandlePoint,
  CategoryFilter,
  MarketAsset,
  OrderbookLevel,
  OrderbookSnapshot,
  PortfolioHolding,
  Timeframe,
} from '../models/market.js';
import { getCoinBrandColor, getCoinIconUrl } from './theme.js';

interface SeedAssetSpec {
  readonly symbol: string;
  readonly name: string;
  readonly category: string;
  readonly price: number;
  readonly change24hPct: number;
  readonly volume24h: number;
  readonly bidDepthPct: number;
  readonly supply: number;
}

const SEED_SPECS: readonly SeedAssetSpec[] = [
  { symbol: 'BTC', name: 'Bitcoin', category: 'Layer 1', price: 94280.5, change24hPct: 2.84, volume24h: 38_420_000_000, bidDepthPct: 58, supply: 19_810_000 },
  { symbol: 'ETH', name: 'Ethereum', category: 'Layer 1', price: 3342.15, change24hPct: 1.92, volume24h: 19_250_000_000, bidDepthPct: 54, supply: 120_480_000 },
  { symbol: 'SOL', name: 'Solana', category: 'Layer 1', price: 198.4, change24hPct: 5.61, volume24h: 6_840_000_000, bidDepthPct: 62, supply: 486_500_000 },
  { symbol: 'BNB', name: 'BNB', category: 'Layer 1', price: 694.2, change24hPct: 0.78, volume24h: 2_190_000_000, bidDepthPct: 51, supply: 144_000_000 },
  { symbol: 'XRP', name: 'XRP', category: 'Layer 1', price: 2.34, change24hPct: -1.45, volume24h: 5_430_000_000, bidDepthPct: 45, supply: 57_600_000_000 },
  { symbol: 'ADA', name: 'Cardano', category: 'Layer 1', price: 0.962, change24hPct: 3.12, volume24h: 1_480_000_000, bidDepthPct: 57, supply: 35_200_000_000 },
  { symbol: 'AVAX', name: 'Avalanche', category: 'Layer 1', price: 39.85, change24hPct: 4.18, volume24h: 980_000_000, bidDepthPct: 60, supply: 411_000_000 },
  { symbol: 'DOGE', name: 'Dogecoin', category: 'Meme', price: 0.3415, change24hPct: -2.35, volume24h: 3_120_000_000, bidDepthPct: 43, supply: 147_600_000_000 },
  { symbol: 'DOT', name: 'Polkadot', category: 'Layer 1', price: 7.42, change24hPct: 1.15, volume24h: 410_000_000, bidDepthPct: 52, supply: 1_520_000_000 },
  { symbol: 'LINK', name: 'Chainlink', category: 'DeFi', price: 22.84, change24hPct: 6.42, volume24h: 1_240_000_000, bidDepthPct: 66, supply: 638_000_000 },
  { symbol: 'TON', name: 'Toncoin', category: 'Layer 1', price: 5.58, change24hPct: -0.62, volume24h: 365_000_000, bidDepthPct: 49, supply: 2_550_000_000 },
  { symbol: 'TRX', name: 'TRON', category: 'Layer 1', price: 0.251, change24hPct: 0.44, volume24h: 890_000_000, bidDepthPct: 51, supply: 86_200_000_000 },
  { symbol: 'SHIB', name: 'Shiba Inu', category: 'Meme', price: 0.0000224, change24hPct: -3.18, volume24h: 720_000_000, bidDepthPct: 41, supply: 589_000_000_000_000 },
  { symbol: 'LTC', name: 'Litecoin', category: 'Layer 1', price: 108.6, change24hPct: 1.33, volume24h: 645_000_000, bidDepthPct: 53, supply: 75_400_000 },
  { symbol: 'BCH', name: 'Bitcoin Cash', category: 'Layer 1', price: 462.3, change24hPct: -0.95, volume24h: 415_000_000, bidDepthPct: 47, supply: 19_800_000 },
  { symbol: 'UNI', name: 'Uniswap', category: 'DeFi', price: 13.95, change24hPct: 3.84, volume24h: 530_000_000, bidDepthPct: 59, supply: 600_000_000 },
  { symbol: 'NEAR', name: 'NEAR Protocol', category: 'AI & L1', price: 5.44, change24hPct: 4.55, volume24h: 495_000_000, bidDepthPct: 61, supply: 1_170_000_000 },
  { symbol: 'APT', name: 'Aptos', category: 'Layer 1', price: 9.82, change24hPct: 2.17, volume24h: 380_000_000, bidDepthPct: 55, supply: 572_000_000 },
  { symbol: 'SUI', name: 'Sui', category: 'Layer 1', price: 4.28, change24hPct: 8.12, volume24h: 1_960_000_000, bidDepthPct: 68, supply: 3_010_000_000 },
  { symbol: 'ATOM', name: 'Cosmos', category: 'Layer 1', price: 6.78, change24hPct: -1.12, volume24h: 295_000_000, bidDepthPct: 46, supply: 390_900_000 },
  { symbol: 'ARB', name: 'Arbitrum', category: 'DeFi', price: 0.812, change24hPct: 2.04, volume24h: 440_000_000, bidDepthPct: 54, supply: 4_210_000_000 },
  { symbol: 'OP', name: 'Optimism', category: 'DeFi', price: 1.88, change24hPct: 1.65, volume24h: 310_000_000, bidDepthPct: 53, supply: 1_350_000_000 },
  { symbol: 'FIL', name: 'Filecoin', category: 'AI & Storage', price: 5.21, change24hPct: -0.84, volume24h: 270_000_000, bidDepthPct: 48, supply: 618_000_000 },
  { symbol: 'ICP', name: 'Internet Computer', category: 'AI & Compute', price: 10.64, change24hPct: 0.92, volume24h: 215_000_000, bidDepthPct: 52, supply: 478_000_000 },
  { symbol: 'INJ', name: 'Injective', category: 'DeFi', price: 23.4, change24hPct: 5.08, volume24h: 340_000_000, bidDepthPct: 63, supply: 99_000_000 },
  { symbol: 'RENDER', name: 'Render', category: 'AI & GPU', price: 7.95, change24hPct: 7.25, volume24h: 580_000_000, bidDepthPct: 65, supply: 517_000_000 },
  { symbol: 'FET', name: 'Fetch.ai', category: 'AI & GPU', price: 1.48, change24hPct: 4.92, volume24h: 410_000_000, bidDepthPct: 61, supply: 2_430_000_000 },
  { symbol: 'AAVE', name: 'Aave', category: 'DeFi', price: 328.5, change24hPct: 3.45, volume24h: 625_000_000, bidDepthPct: 59, supply: 15_000_000 },
  { symbol: 'MKR', name: 'Maker', category: 'DeFi', price: 1584.0, change24hPct: -1.78, volume24h: 195_000_000, bidDepthPct: 44, supply: 890_000 },
  { symbol: 'STX', name: 'Stacks', category: 'Layer 1', price: 1.64, change24hPct: 2.38, volume24h: 185_000_000, bidDepthPct: 56, supply: 1_510_000_000 },
  { symbol: 'IMX', name: 'Immutable', category: 'Gaming', price: 1.42, change24hPct: -2.05, volume24h: 145_000_000, bidDepthPct: 42, supply: 1_720_000_000 },
  { symbol: 'HBAR', name: 'Hedera', category: 'Layer 1', price: 0.289, change24hPct: 6.18, volume24h: 860_000_000, bidDepthPct: 64, supply: 38_200_000_000 },
  { symbol: 'VET', name: 'VeChain', category: 'Layer 1', price: 0.0485, change24hPct: 1.88, volume24h: 170_000_000, bidDepthPct: 54, supply: 80_900_000_000 },
  { symbol: 'ALGO', name: 'Algorand', category: 'Layer 1', price: 0.365, change24hPct: -0.45, volume24h: 210_000_000, bidDepthPct: 49, supply: 8_350_000_000 },
  { symbol: 'GRT', name: 'The Graph', category: 'AI & Indexing', price: 0.228, change24hPct: 2.91, volume24h: 158_000_000, bidDepthPct: 56, supply: 9_550_000_000 },
  { symbol: 'THETA', name: 'Theta Network', category: 'AI & Media', price: 2.31, change24hPct: 0.62, volume24h: 112_000_000, bidDepthPct: 51, supply: 1_000_000_000 },
  { symbol: 'RUNE', name: 'THORChain', category: 'DeFi', price: 4.86, change24hPct: -3.42, volume24h: 245_000_000, bidDepthPct: 39, supply: 348_000_000 },
  { symbol: 'FTM', name: 'Fantom', category: 'Layer 1', price: 0.842, change24hPct: 4.02, volume24h: 320_000_000, bidDepthPct: 59, supply: 2_800_000_000 },
  { symbol: 'SEI', name: 'Sei', category: 'Layer 1', price: 0.452, change24hPct: 3.31, volume24h: 265_000_000, bidDepthPct: 58, supply: 4_200_000_000 },
  { symbol: 'TIA', name: 'Celestia', category: 'Layer 1', price: 5.18, change24hPct: -1.64, volume24h: 230_000_000, bidDepthPct: 45, supply: 485_000_000 },
  { symbol: 'JUP', name: 'Jupiter', category: 'DeFi', price: 0.915, change24hPct: 5.14, volume24h: 295_000_000, bidDepthPct: 62, supply: 1_350_000_000 },
  { symbol: 'PYTH', name: 'Pyth Network', category: 'DeFi', price: 0.384, change24hPct: 2.67, volume24h: 138_000_000, bidDepthPct: 55, supply: 3_620_000_000 },
  { symbol: 'WIF', name: 'dogwifhat', category: 'Meme', price: 2.14, change24hPct: -4.25, volume24h: 610_000_000, bidDepthPct: 38, supply: 998_900_000 },
  { symbol: 'PEPE', name: 'Pepe', category: 'Meme', price: 0.0000189, change24hPct: 3.92, volume24h: 1_820_000_000, bidDepthPct: 58, supply: 420_690_000_000_000 },
  { symbol: 'BONK', name: 'Bonk', category: 'Meme', price: 0.0000318, change24hPct: -1.88, volume24h: 490_000_000, bidDepthPct: 44, supply: 76_000_000_000_000 },
  { symbol: 'ENA', name: 'Ethena', category: 'DeFi', price: 0.985, change24hPct: 6.75, volume24h: 520_000_000, bidDepthPct: 65, supply: 3_030_000_000 },
  { symbol: 'ONDO', name: 'Ondo Finance', category: 'DeFi', price: 1.54, change24hPct: 4.35, volume24h: 370_000_000, bidDepthPct: 60, supply: 1_390_000_000 },
  { symbol: 'PENDLE', name: 'Pendle', category: 'DeFi', price: 5.32, change24hPct: 2.49, volume24h: 195_000_000, bidDepthPct: 56, supply: 164_000_000 },
  { symbol: 'TAO', name: 'Bittensor', category: 'AI & GPU', price: 512.8, change24hPct: 7.84, volume24h: 440_000_000, bidDepthPct: 67, supply: 7_420_000 },
  { symbol: 'AR', name: 'Arweave', category: 'AI & Storage', price: 17.65, change24hPct: 1.24, volume24h: 118_000_000, bidDepthPct: 52, supply: 65_650_000 },
  { symbol: 'KAS', name: 'Kaspa', category: 'Layer 1', price: 0.132, change24hPct: -0.78, volume24h: 142_000_000, bidDepthPct: 48, supply: 25_500_000_000 },
  { symbol: 'XLM', name: 'Stellar', category: 'Layer 1', price: 0.412, change24hPct: 3.56, volume24h: 790_000_000, bidDepthPct: 59, supply: 30_400_000_000 },
  { symbol: 'XMR', name: 'Monero', category: 'Layer 1', price: 196.4, change24hPct: 0.85, volume24h: 135_000_000, bidDepthPct: 52, supply: 18_450_000 },
  { symbol: 'ETC', name: 'Ethereum Classic', category: 'Layer 1', price: 27.9, change24hPct: -1.21, volume24h: 260_000_000, bidDepthPct: 46, supply: 150_200_000 },
  { symbol: 'CRO', name: 'Cronos', category: 'DeFi', price: 0.158, change24hPct: 1.42, volume24h: 92_000_000, bidDepthPct: 53, supply: 26_570_000_000 },
  { symbol: 'OKB', name: 'OKB', category: 'DeFi', price: 51.4, change24hPct: 0.35, volume24h: 64_000_000, bidDepthPct: 51, supply: 60_000_000 },
  { symbol: 'LDO', name: 'Lido DAO', category: 'DeFi', price: 1.94, change24hPct: 2.74, volume24h: 215_000_000, bidDepthPct: 57, supply: 896_000_000 },
  { symbol: 'QNT', name: 'Quant', category: 'DeFi', price: 112.5, change24hPct: -0.54, volume24h: 78_000_000, bidDepthPct: 49, supply: 14_540_000 },
  { symbol: 'FLR', name: 'Flare', category: 'Layer 1', price: 0.0268, change24hPct: 1.95, volume24h: 58_000_000, bidDepthPct: 54, supply: 57_000_000_000 },
  { symbol: 'KAVA', name: 'Kava', category: 'DeFi', price: 0.482, change24hPct: -1.08, volume24h: 49_000_000, bidDepthPct: 47, supply: 1_080_000_000 },
];

export const INITIAL_PORTFOLIO_CASH_USD = 50_000;

export const INITIAL_HOLDINGS: readonly PortfolioHolding[] = [
  { symbol: 'BTC', quantity: 0.42, avgEntryPrice: 88_400 },
  { symbol: 'ETH', quantity: 4.5, avgEntryPrice: 3_120 },
  { symbol: 'SOL', quantity: 35, avgEntryPrice: 174.5 },
  { symbol: 'LINK', quantity: 220, avgEntryPrice: 19.2 },
];

export const INITIAL_STARRED_SYMBOLS: readonly string[] = [
  'BTC',
  'ETH',
  'SOL',
  'LINK',
  'SUI',
  'TAO',
];

export const BASE_TIMESTAMP_MS = Date.UTC(2025, 0, 15, 12, 0, 0);

/** Deterministic PRNG (Mulberry32) for repeatable offline simulation and Vitest assertions. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashSymbolSeed(symbol: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < symbol.length; i++) {
    h ^= symbol.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function classifyBucket(category: string): Exclude<CategoryFilter, 'All' | 'Starred'> | 'Other' {
  const lower = category.toLowerCase();
  if (lower.includes('ai')) return 'AI';
  if (lower.includes('meme')) return 'Meme';
  if (lower.includes('defi')) return 'DeFi';
  if (lower.includes('layer 1')) return 'L1';
  return 'Other';
}

function generateInitialSparkline(symbol: string, open24h: number, currentPrice: number, points = 10): number[] {
  const rand = mulberry32(hashSymbolSeed(symbol, 77));
  const series: number[] = [];
  for (let i = 0; i < points; i++) {
    const t = i / Math.max(1, points - 1);
    const trend = open24h + (currentPrice - open24h) * t;
    const jitter = i === points - 1 ? 0 : (rand() - 0.5) * Math.max(Math.abs(currentPrice - open24h) * 0.65, currentPrice * 0.015);
    series.push(Math.max(0.0000001, trend + jitter));
  }
  return series;
}

export function createInitialMarketAssets(): MarketAsset[] {
  return SEED_SPECS.map((spec) => {
    const open24h = spec.price / (1 + spec.change24hPct / 100);
    const spread = Math.abs(spec.price - open24h) + spec.price * 0.015;
    return {
      id: spec.symbol,
      symbol: spec.symbol,
      pair: `${spec.symbol}/USDT`,
      name: spec.name,
      category: spec.category,
      categoryBucket: classifyBucket(spec.category),
      iconUrl: getCoinIconUrl(spec.symbol),
      brandColor: getCoinBrandColor(spec.symbol),
      circulatingSupply: spec.supply,
      price: spec.price,
      open24h,
      change24hPct: spec.change24hPct,
      high24h: Math.max(spec.price, open24h) + spread * 0.4,
      low24h: Math.max(0.0000001, Math.min(spec.price, open24h) - spread * 0.4),
      volume24h: spec.volume24h,
      marketCapUsd: spec.price * spec.supply,
      bidDepthPct: spec.bidDepthPct,
      askDepthPct: 100 - spec.bidDepthPct,
      lastTickDir: spec.change24hPct > 0 ? 'up' : spec.change24hPct < 0 ? 'down' : 'flat',
      tickSeq: 0,
      sparkline: generateInitialSparkline(spec.symbol, open24h, spec.price, 10),
      updatedAt: BASE_TIMESTAMP_MS,
    };
  });
}

const TIMEFRAME_STEP_MS: Readonly<Record<Timeframe, number>> = {
  '1H': 90 * 1000,
  '24H': 36 * 60 * 1000,
  '7D': 4 * 60 * 60 * 1000,
  '1M': 18 * 60 * 60 * 1000,
  '1Y': 9 * 24 * 60 * 60 * 1000,
};

/**
 * Generates a deterministic 40-candle OHLCV history ending right at `currentPrice`,
 * used when offline, in headless Vitest, or while waiting for REST klines.
 */
export function generateDeterministicCandles(
  symbol: string,
  currentPrice: number,
  timeframe: Timeframe = '24H',
  count = 40,
  endTimestampMs = BASE_TIMESTAMP_MS,
): CandlePoint[] {
  const stepMs = TIMEFRAME_STEP_MS[timeframe];
  const salt = timeframe.charCodeAt(0) * 37 + timeframe.charCodeAt(timeframe.length - 1) * 13;
  const rand = mulberry32(hashSymbolSeed(symbol, salt));

  const rawCloses: number[] = [];
  let cursor = 100;
  const volScale =
    timeframe === '1H'
      ? 0.45
      : timeframe === '24H'
        ? 1.5
        : timeframe === '7D'
          ? 2.8
          : timeframe === '1M'
            ? 4.4
            : 6.8;

  for (let i = 0; i < count; i++) {
    const wave = Math.sin((i / count) * Math.PI * 2.5 + (salt % 5)) * volScale * 0.35;
    const shock = (rand() - 0.485) * volScale;
    cursor = Math.max(18, cursor + wave + shock);
    rawCloses.push(cursor);
  }

  const finalRaw = rawCloses[rawCloses.length - 1] ?? 100;
  const scale = currentPrice / finalRaw;

  const candles: CandlePoint[] = [];
  let prevClose = (rawCloses[0] ?? 100) * scale;
  for (let i = 0; i < count; i++) {
    const close = (rawCloses[i] ?? finalRaw) * scale;
    const open = i === 0 ? close * (1 + (rand() - 0.5) * 0.008) : prevClose;
    const wickUp = Math.abs(close - open) * (0.25 + rand() * 0.65) + close * 0.002;
    const wickDown = Math.abs(close - open) * (0.25 + rand() * 0.65) + close * 0.002;
    const high = Math.max(open, close) + wickUp;
    const low = Math.max(0.0000001, Math.min(open, close) - wickDown);
    const volume = (1 + rand() * 4.5) * 1_000_000;
    const timestamp = endTimestampMs - (count - 1 - i) * stepMs;
    candles.push({ timestamp, open, high, low, close, volume });
    prevClose = close;
  }

  return candles;
}

/** Synthesizes live side-by-side Bids & Asks orderbook levels anchored to live price & bid pressure. */
export function generateOrderbookSnapshot(
  symbol: string,
  price: number,
  bidDepthPct: number,
  tickSeq: number,
): OrderbookSnapshot {
  const rand = mulberry32(hashSymbolSeed(symbol, 409 + tickSeq));
  const tickStep = Math.max(price * 0.00035, 0.000001);
  const bidBias = Math.max(0.4, Math.min(1.8, bidDepthPct / 50));
  const askBias = Math.max(0.4, Math.min(1.8, (100 - bidDepthPct) / 50));

  const rawBids: { price: number; size: number }[] = [];
  const rawAsks: { price: number; size: number }[] = [];
  let maxSize = 0.0001;

  for (let i = 0; i < 5; i++) {
    const bidP = Math.max(0.0000001, price - tickStep * (i + 0.5));
    const askP = price + tickStep * (i + 0.5);
    const baseUsd = (18_000 + rand() * 65_000) * (1 + i * 0.22);
    const bidSize = (baseUsd * bidBias) / Math.max(price, 0.000001);
    const askSize = (baseUsd * askBias) / Math.max(price, 0.000001);
    rawBids.push({ price: bidP, size: bidSize });
    rawAsks.push({ price: askP, size: askSize });
    if (bidSize > maxSize) maxSize = bidSize;
    if (askSize > maxSize) maxSize = askSize;
  }

  const bids: OrderbookLevel[] = rawBids.map((b) => ({
    price: b.price,
    size: b.size,
    depthPct: Math.max(12, Math.min(100, Math.round((b.size / maxSize) * 100))),
  }));
  const asks: OrderbookLevel[] = rawAsks.map((a) => ({
    price: a.price,
    size: a.size,
    depthPct: Math.max(12, Math.min(100, Math.round((a.size / maxSize) * 100))),
  }));

  const topBid = bids[0]!.price;
  const topAsk = asks[0]!.price;
  const spreadUsd = Math.max(0, topAsk - topBid);
  const spreadPct = price > 0 ? (spreadUsd / price) * 100 : 0;

  return { bids, asks, spreadUsd, spreadPct };
}
