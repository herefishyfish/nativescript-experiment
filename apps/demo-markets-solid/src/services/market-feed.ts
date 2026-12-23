import type {
  CandlePoint,
  FeedMode,
  MarketTickUpdate,
  Timeframe,
} from '../models/market.js';
import {
  BASE_TIMESTAMP_MS,
  generateDeterministicCandles,
  mulberry32,
} from './catalog.js';

export type FeedConnectionStatus = 'simulated' | 'connecting' | 'live' | 'fallback';

export interface MarketFeedCallbacks {
  readonly onTicks: (ticks: readonly MarketTickUpdate[]) => void;
  readonly onStatusChange?: ((status: FeedConnectionStatus, detail?: string) => void) | undefined;
}

export interface MarketFeedOptions {
  readonly symbols: readonly string[];
  readonly getPrice: (symbol: string) => number;
  readonly getVolume: (symbol: string) => number;
  readonly getBidDepth: (symbol: string) => number;
  readonly initialMode?: FeedMode | undefined;
  readonly tickIntervalMs?: number | undefined;
  readonly batchSize?: number | undefined;
  readonly seed?: number | undefined;
  /** Timeout in milliseconds for live REST candle fetches. */
  readonly fetchTimeoutMs?: number | undefined;
  /** Disable network sockets/fetch (useful in deterministic unit tests). */
  readonly offlineOnly?: boolean | undefined;
}

export interface MarketFeedController {
  readonly getMode: () => FeedMode;
  readonly getStatus: () => FeedConnectionStatus;
  setMode(mode: FeedMode): void;
  start(): void;
  stop(): void;
  /** Runs one deterministic simulation tick batch synchronously (ideal for tests & replay). */
  stepSimulation(batchSize?: number): readonly MarketTickUpdate[];
  /** Fetches REST candle history from Binance with automatic deterministic fallback. */
  fetchCandles(symbol: string, timeframe: Timeframe): Promise<CandlePoint[]>;
}

const BINANCE_WS_URL = 'wss://stream.binance.com:9443/ws/!miniTicker@arr';
const BINANCE_REST_KLINES = 'https://api.binance.com/api/v3/klines';
const DEFAULT_FETCH_TIMEOUT_MS = 8_000;

const TIMEFRAME_TO_BINANCE_INTERVAL: Readonly<Record<Timeframe, string>> = {
  '1H': '1m',
  '24H': '30m',
  '7D': '4h',
  '1M': '1d',
  '1Y': '1w',
};

interface BinanceMiniTicker {
  readonly s?: string;
  readonly c?: string;
  readonly o?: string;
  readonly h?: string;
  readonly l?: string;
  readonly q?: string;
  readonly E?: number;
}

/**
 * Parses a Binance `!miniTicker@arr` payload into normalized `MarketTickUpdate` entries
 * filtered to tracked USDT pairs.
 */
export function parseBinanceMiniTickerPayload(
  rawJson: string,
  trackedSymbols: ReadonlySet<string>,
): MarketTickUpdate[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const updates: MarketTickUpdate[] = [];
  for (const item of parsed as BinanceMiniTicker[]) {
    if (!item || typeof item.s !== 'string' || !item.s.endsWith('USDT')) continue;
    const symbol = item.s.slice(0, -4);
    if (!trackedSymbols.has(symbol)) continue;
    const price = Number.parseFloat(item.c ?? '');
    if (!Number.isFinite(price) || price <= 0) continue;
    const open24h = Number.parseFloat(item.o ?? '');
    const high24h = Number.parseFloat(item.h ?? '');
    const low24h = Number.parseFloat(item.l ?? '');
    const volume24h = Number.parseFloat(item.q ?? '');
    updates.push({
      symbol,
      price,
      open24h: Number.isFinite(open24h) && open24h > 0 ? open24h : undefined,
      high24h: Number.isFinite(high24h) && high24h > 0 ? high24h : undefined,
      low24h: Number.isFinite(low24h) && low24h > 0 ? low24h : undefined,
      volume24h: Number.isFinite(volume24h) && volume24h >= 0 ? volume24h : undefined,
      timestamp: typeof item.E === 'number' ? item.E : Date.now(),
    });
  }
  return updates;
}

/**
 * Creates a dual-mode market data feed supporting:
 * 1. Public Binance WebSocket stream (`!miniTicker@arr`) + REST klines history
 * 2. Deterministic multi-tick/sec simulator with automatic fallback when offline/in tests
 */
export function createMarketFeedController(
  options: MarketFeedOptions,
  callbacks: MarketFeedCallbacks,
): MarketFeedController {
  const trackedSet = new Set(options.symbols);
  const rand = mulberry32(options.seed ?? 0x51a7c0de);
  const tickIntervalMs = options.tickIntervalMs ?? 380;
  const defaultBatchSize = options.batchSize ?? 6;
  const fetchTimeoutMs = options.fetchTimeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;

  let mode: FeedMode = options.initialMode ?? 'simulator';
  let status: FeedConnectionStatus = 'simulated';
  let running = false;
  let simTimer: ReturnType<typeof setInterval> | null = null;
  let socket: WebSocket | null = null;
  let simCursor = 0;
  let simClockMs = BASE_TIMESTAMP_MS;

  const setStatus = (next: FeedConnectionStatus, detail?: string): void => {
    status = next;
    callbacks.onStatusChange?.(next, detail);
  };

  const stopSocket = (): void => {
    if (socket) {
      try {
        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;
        socket.close();
      } catch {
        // Ignore close errors in headless environments
      }
      socket = null;
    }
  };

  const stopSimulatorTimer = (): void => {
    if (simTimer !== null) {
      clearInterval(simTimer);
      simTimer = null;
    }
  };

  const stepSimulation = (batchSize = defaultBatchSize): readonly MarketTickUpdate[] => {
    const count = Math.min(batchSize, options.symbols.length);
    if (count <= 0) return [];
    simClockMs += tickIntervalMs;
    const updates: MarketTickUpdate[] = [];
    for (let i = 0; i < count; i++) {
      const symbol = options.symbols[(simCursor + i) % options.symbols.length]!;
      const prevPrice = options.getPrice(symbol);
      if (!Number.isFinite(prevPrice) || prevPrice <= 0) continue;
      const pctMove = (rand() - 0.49) * 0.0113;
      const nextPrice = Math.max(0.0000001, prevPrice * (1 + pctMove));
      const prevVol = options.getVolume(symbol);
      const nextVol = prevVol + Math.abs(pctMove) * prevVol * 0.025 + rand() * 85_000;
      const prevBid = options.getBidDepth(symbol);
      const nextBid = Math.min(
        82,
        Math.max(18, Math.round(prevBid + (pctMove >= 0 ? 1 : -1) * (1 + rand() * 3))),
      );
      updates.push({
        symbol,
        price: nextPrice,
        volume24h: nextVol,
        bidDepthPct: nextBid,
        timestamp: simClockMs,
      });
    }
    simCursor = (simCursor + count) % Math.max(1, options.symbols.length);
    if (updates.length > 0) {
      callbacks.onTicks(updates);
    }
    return updates;
  };

  const startSimulatorTimer = (fallbackReason?: string): void => {
    stopSimulatorTimer();
    setStatus(fallbackReason ? 'fallback' : 'simulated', fallbackReason);
    simTimer = setInterval(() => {
      stepSimulation();
    }, tickIntervalMs);
  };

  const connectLiveSocket = (): void => {
    stopSocket();
    stopSimulatorTimer();
    if (options.offlineOnly || typeof globalThis.WebSocket !== 'function') {
      startSimulatorTimer('WebSocket unavailable — deterministic simulator active');
      return;
    }

    setStatus('connecting', 'Connecting to Binance stream...');
    try {
      const ws = new globalThis.WebSocket(BINANCE_WS_URL);
      socket = ws;
      ws.onopen = () => {
        if (socket !== ws) return;
        setStatus('live', 'Binance !miniTicker@arr');
      };
      ws.onmessage = (event: MessageEvent) => {
        if (socket !== ws) return;
        const data = typeof event.data === 'string' ? event.data : '';
        const updates = parseBinanceMiniTickerPayload(data, trackedSet);
        if (updates.length > 0) {
          callbacks.onTicks(updates);
        }
      };
      ws.onerror = () => {
        if (socket !== ws) return;
        stopSocket();
        if (running) {
          startSimulatorTimer('Live WS unreachable — auto-fallback to simulator');
        }
      };
      ws.onclose = () => {
        if (socket !== ws) return;
        socket = null;
        if (running && mode === 'live') {
          startSimulatorTimer('Live WS closed — auto-fallback to simulator');
        }
      };
    } catch {
      startSimulatorTimer('Live WS init failed — auto-fallback to simulator');
    }
  };

  const start = (): void => {
    if (running) return;
    running = true;
    if (mode === 'live') {
      connectLiveSocket();
    } else {
      startSimulatorTimer();
    }
  };

  const stop = (): void => {
    running = false;
    stopSocket();
    stopSimulatorTimer();
  };

  const setMode = (nextMode: FeedMode): void => {
    if (mode === nextMode) return;
    mode = nextMode;
    if (!running) {
      setStatus(mode === 'simulator' ? 'simulated' : 'connecting');
      return;
    }
    if (mode === 'live') {
      connectLiveSocket();
    } else {
      stopSocket();
      startSimulatorTimer();
    }
  };

  const fetchCandles = async (
    symbol: string,
    timeframe: Timeframe,
  ): Promise<CandlePoint[]> => {
    const currentPrice = options.getPrice(symbol) || 100;
    if (options.offlineOnly || mode === 'simulator' || typeof globalThis.fetch !== 'function') {
      return generateDeterministicCandles(symbol, currentPrice, timeframe, 40);
    }

    const interval = TIMEFRAME_TO_BINANCE_INTERVAL[timeframe];
    const url = `${BINANCE_REST_KLINES}?symbol=${encodeURIComponent(symbol)}USDT&interval=${interval}&limit=40`;
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    const timeoutId = controller
      ? setTimeout(() => {
          controller.abort();
        }, fetchTimeoutMs)
      : undefined;
    try {
      const res = await globalThis.fetch(
        url,
        controller ? { signal: controller.signal } : undefined,
      );
      if (!res.ok) {
        return generateDeterministicCandles(symbol, currentPrice, timeframe, 40);
      }
      const rows = (await res.json()) as unknown;
      if (!Array.isArray(rows) || rows.length === 0) {
        return generateDeterministicCandles(symbol, currentPrice, timeframe, 40);
      }
      const candles: CandlePoint[] = [];
      for (const row of rows) {
        if (!Array.isArray(row) || row.length < 6) continue;
        const ts = Number(row[0]);
        const open = Number.parseFloat(String(row[1]));
        const high = Number.parseFloat(String(row[2]));
        const low = Number.parseFloat(String(row[3]));
        const close = Number.parseFloat(String(row[4]));
        const volume = Number.parseFloat(String(row[5]));
        if (
          Number.isFinite(ts) &&
          Number.isFinite(open) &&
          Number.isFinite(high) &&
          Number.isFinite(low) &&
          Number.isFinite(close)
        ) {
          candles.push({
            timestamp: ts,
            open,
            high,
            low,
            close,
            volume: Number.isFinite(volume) ? volume : 0,
          });
        }
      }
      return candles.length >= 4
        ? candles
        : generateDeterministicCandles(symbol, currentPrice, timeframe, 40);
    } catch {
      return generateDeterministicCandles(symbol, currentPrice, timeframe, 40);
    } finally {
      if (timeoutId !== undefined) {
        clearTimeout(timeoutId);
      }
    }
  };

  return {
    getMode: () => mode,
    getStatus: () => status,
    setMode,
    start,
    stop,
    stepSimulation,
    fetchCandles,
  };
}
