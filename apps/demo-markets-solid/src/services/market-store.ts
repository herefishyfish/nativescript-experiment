import { batch, createMemo, createRoot, createSignal } from 'solid-js';
import { createStore } from 'solid-js/store';
import { ImageCacheIt } from '@ns-experiment/image-cache';
import type {
  AppTab,
  CandlePoint,
  CategoryFilter,
  FeedMode,
  MarketAsset,
  MarketTickUpdate,
  PortfolioHolding,
  SortDir,
  SortField,
  Timeframe,
  ToastNotice,
  TradeCelebrationState,
  TradeRecord,
  TradeSide,
} from '../models/market.js';
import {
  INITIAL_HOLDINGS,
  INITIAL_PORTFOLIO_CASH_USD,
  INITIAL_STARRED_SYMBOLS,
  createInitialMarketAssets,
  generateDeterministicCandles,
} from './catalog.js';
import {
  createMarketFeedController,
  type FeedConnectionStatus,
  type MarketFeedController,
} from './market-feed.js';
import { getThemePalette, type ThemeMode } from './theme.js';

export interface TradeResult {
  readonly ok: boolean;
  readonly message: string;
  readonly trade?: TradeRecord | undefined;
}

export interface OrderSheetState {
  readonly symbol: string;
  readonly side: TradeSide;
}

export interface CreateMarketStoreOptions {
  readonly initialMode?: FeedMode | undefined;
  readonly offlineOnly?: boolean | undefined;
  readonly tickIntervalMs?: number | undefined;
  readonly batchSize?: number | undefined;
  readonly seed?: number | undefined;
}

const FEE_RATE = 0.001; // 0.10% simulated taker fee

/**
 * Fine-grained Solid reactive store for live crypto tickers, sorting/filtering,
 * candle history, simulated portfolio holdings/P&L, themes, and trade overlays.
 *
 * Uses `createStore` keyed by symbol so ticking a single asset only updates the leaf
 * signals subscribed to that specific asset's fields without recreating rows or parents.
 */
export function createMarketStore(options: CreateMarketStoreOptions = {}) {
  return createRoot((dispose) => {
    const initialList = createInitialMarketAssets();
    const initialMap: Record<string, MarketAsset> = {};
    const allSymbols: string[] = [];
    for (const asset of initialList) {
      initialMap[asset.symbol] = asset;
      allSymbols.push(asset.symbol);
    }

    const initialHoldingsMap: Record<string, PortfolioHolding> = {};
    for (const h of INITIAL_HOLDINGS) {
      initialHoldingsMap[h.symbol] = { ...h };
    }

    const [assets, setAssets] = createStore<Record<string, MarketAsset>>(initialMap);
    const [holdings, setHoldings] = createStore<Record<string, PortfolioHolding>>(initialHoldingsMap);
    const [holdingSymbols, setHoldingSymbols] = createSignal<string[]>(
      INITIAL_HOLDINGS.map((h) => h.symbol),
    );
    const [starredSet, setStarredSet] = createSignal<ReadonlySet<string>>(
      new Set(INITIAL_STARRED_SYMBOLS),
    );
    const [cashBalance, setCashBalance] = createSignal<number>(INITIAL_PORTFOLIO_CASH_USD);
    const [trades, setTrades] = createSignal<readonly TradeRecord[]>([]);

    const [themeMode, setThemeMode] = createSignal<ThemeMode>('oled');
    const palette = createMemo(() => getThemePalette(themeMode()));
    const toggleTheme = (): void => {
      setThemeMode((m) => (m === 'oled' ? 'light' : 'oled'));
    };

    const [activeTab, setActiveTab] = createSignal<AppTab>('markets');
    const [categoryFilter, setCategoryFilter] = createSignal<CategoryFilter>('All');
    const [searchQuery, setSearchQuery] = createSignal<string>('');
    const [sortField, setSortField] = createSignal<SortField>('volume24h');
    const [sortDir, setSortDir] = createSignal<SortDir>('desc');
    const [selectedSymbol, setSelectedSymbol] = createSignal<string | null>(null);
    const [tradeSymbol, setTradeSymbol] = createSignal<string>('BTC');
    const [timeframe, setTimeframe] = createSignal<Timeframe>('24H');
    const [candlesByKey, setCandlesByKey] = createSignal<Record<string, readonly CandlePoint[]>>({});

    const [orderSheet, setOrderSheet] = createSignal<OrderSheetState | null>(null);
    const [celebration, setCelebration] = createSignal<TradeCelebrationState | null>(null);
    const [toast, setToast] = createSignal<ToastNotice | null>(null);
    let overlaySeq = 0;
    let nextTradeSeq = 0;
    let toastTimer: ReturnType<typeof setTimeout> | null = null;

    const showToast = (message: string, tone: ToastNotice['tone'] = 'accent'): void => {
      if (toastTimer) clearTimeout(toastTimer);
      overlaySeq += 1;
      const id = overlaySeq;
      setToast({ id, message, tone });
      toastTimer = setTimeout(() => {
        setToast((cur) => (cur?.id === id ? null : cur));
      }, 2800);
    };

    const triggerCelebration = (side: TradeSide, symbol: string): void => {
      overlaySeq += 1;
      setCelebration({ id: overlaySeq, side, symbol });
    };

    const [feedMode, setFeedModeSignal] = createSignal<FeedMode>(options.initialMode ?? 'simulator');
    const [feedStatus, setFeedStatus] = createSignal<FeedConnectionStatus>('simulated');
    const [feedStatusDetail, setFeedStatusDetail] = createSignal<string>('60 pairs streaming');
    const [tickCount, setTickCount] = createSignal<number>(0);
    const [sortVersion, setSortVersion] = createSignal<number>(0);

    // Pre-warm Glide image cache for coin icons on Android (safe no-op in headless Vitest)
    if (!options.offlineOnly && ImageCacheIt.isAvailable()) {
      try {
        ImageCacheIt.enableAutoMM();
        const iconUrls = initialList.slice(0, 24).map((a) => a.iconUrl);
        ImageCacheIt.prefetch(iconUrls, { width: 40, height: 40 });
      } catch {
        // Ignore on headless hosts
      }
    }

    const applyTicks = (updates: readonly MarketTickUpdate[]): void => {
      if (updates.length === 0) return;
      batch(() => {
        for (const u of updates) {
          const cur = assets[u.symbol];
          if (!cur) continue;
          const dir = u.price > cur.price ? 'up' : u.price < cur.price ? 'down' : 'flat';
          const open24h = u.open24h ?? cur.open24h;
          const change24hPct = open24h > 0 ? ((u.price - open24h) / open24h) * 100 : cur.change24hPct;
          const high24h = Math.max(u.high24h ?? cur.high24h, u.price);
          const low24h = Math.min(u.low24h ?? cur.low24h, u.price);
          const bidDepthPct = u.bidDepthPct ?? cur.bidDepthPct;
          const nextSpark = [...cur.sparkline.slice(1), u.price];

          setAssets(u.symbol, 'price', u.price);
          setAssets(u.symbol, 'open24h', open24h);
          setAssets(u.symbol, 'change24hPct', change24hPct);
          setAssets(u.symbol, 'high24h', high24h);
          setAssets(u.symbol, 'low24h', low24h);
          setAssets(u.symbol, 'marketCapUsd', u.price * cur.circulatingSupply);
          if (u.volume24h !== undefined) {
            setAssets(u.symbol, 'volume24h', u.volume24h);
          }
          setAssets(u.symbol, 'bidDepthPct', bidDepthPct);
          setAssets(u.symbol, 'askDepthPct', 100 - bidDepthPct);
          setAssets(u.symbol, 'lastTickDir', dir);
          setAssets(u.symbol, 'sparkline', nextSpark);
          setAssets(u.symbol, 'tickSeq', cur.tickSeq + 1);
          setAssets(u.symbol, 'updatedAt', u.timestamp);
        }
        setTickCount((n) => n + updates.length);
        if (sortField() !== 'symbol') {
          setSortVersion((v) => v + 1);
        }
      });
    };

    const updateSingleAssetPrice = (symbol: string, nextPrice: number): void => {
      const cur = assets[symbol];
      if (!cur || !Number.isFinite(nextPrice) || nextPrice <= 0) return;
      batch(() => {
        const dir = nextPrice > cur.price ? 'up' : nextPrice < cur.price ? 'down' : 'flat';
        const change24hPct = cur.open24h > 0 ? ((nextPrice - cur.open24h) / cur.open24h) * 100 : cur.change24hPct;
        setAssets(symbol, 'price', nextPrice);
        setAssets(symbol, 'change24hPct', change24hPct);
        setAssets(symbol, 'marketCapUsd', nextPrice * cur.circulatingSupply);
        setAssets(symbol, 'lastTickDir', dir);
        setAssets(symbol, 'tickSeq', cur.tickSeq + 1);
        setTickCount((n) => n + 1);
        if (sortField() !== 'symbol') {
          setSortVersion((v) => v + 1);
        }
      });
    };

    const feed: MarketFeedController = createMarketFeedController(
      {
        symbols: allSymbols,
        getPrice: (sym) => assets[sym]?.price ?? 0,
        getVolume: (sym) => assets[sym]?.volume24h ?? 0,
        getBidDepth: (sym) => assets[sym]?.bidDepthPct ?? 50,
        initialMode: options.initialMode ?? 'simulator',
        tickIntervalMs: options.tickIntervalMs,
        batchSize: options.batchSize,
        seed: options.seed,
        offlineOnly: options.offlineOnly,
      },
      {
        onTicks: applyTicks,
        onStatusChange: (status, detail) => {
          batch(() => {
            setFeedStatus(status);
            if (detail) setFeedStatusDetail(detail);
          });
        },
      },
    );

    const setFeedMode = (mode: FeedMode): void => {
      setFeedModeSignal(mode);
      feed.setMode(mode);
      showToast(mode === 'live' ? 'Connecting Binance live feed...' : 'Deterministic 60-pair simulator active', 'accent');
    };

    const isStarred = (symbol: string): boolean => starredSet().has(symbol);

    const toggleStar = (symbol: string): boolean => {
      const next = new Set(starredSet());
      let added = false;
      if (next.has(symbol)) {
        next.delete(symbol);
      } else {
        next.add(symbol);
        added = true;
      }
      setStarredSet(next);
      showToast(added ? `Added ${symbol} to Starred` : `Removed ${symbol} from Starred`, 'accent');
      return added;
    };

    const toggleSort = (field: SortField): void => {
      batch(() => {
        if (sortField() === field) {
          setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
        } else {
          setSortField(field);
          setSortDir(field === 'symbol' ? 'asc' : 'desc');
        }
        setSortVersion((v) => v + 1);
      });
    };

    const setSort = (field: SortField, dir: SortDir): void => {
      batch(() => {
        setSortField(field);
        setSortDir(dir);
        setSortVersion((v) => v + 1);
      });
    };

    const topMovers = createMemo<string[]>((prev) => {
      sortVersion();
      const next = [...allSymbols]
        .sort((a, b) => Math.abs(assets[b]!.change24hPct) - Math.abs(assets[a]!.change24hPct))
        .slice(0, 6);
      if (prev && prev.length === next.length && prev.every((s, i) => s === next[i])) {
        return prev;
      }
      return next;
    });

    const visibleSymbols = createMemo<string[]>((prev) => {
      const q = searchQuery().trim().toLowerCase();
      const cat = categoryFilter();
      const stars = starredSet();
      const field = sortField();
      const dir = sortDir();
      if (field !== 'symbol') {
        sortVersion();
      }

      const filtered = allSymbols.filter((sym) => {
        const a = assets[sym];
        if (!a) return false;
        if (cat === 'Starred' && !stars.has(sym)) return false;
        if (cat !== 'All' && cat !== 'Starred' && a.categoryBucket !== cat) return false;
        if (q.length > 0) {
          return (
            a.symbol.toLowerCase().includes(q) ||
            a.name.toLowerCase().includes(q) ||
            a.category.toLowerCase().includes(q)
          );
        }
        return true;
      });

      const mult = dir === 'asc' ? 1 : -1;
      filtered.sort((sa, sb) => {
        const a = assets[sa]!;
        const b = assets[sb]!;
        let cmp = 0;
        if (field === 'symbol') {
          cmp = a.symbol.localeCompare(b.symbol);
        } else if (field === 'price') {
          cmp = a.price - b.price;
        } else if (field === 'change24hPct') {
          cmp = a.change24hPct - b.change24hPct;
        } else {
          cmp = a.volume24h - b.volume24h;
        }
        if (cmp === 0) return a.symbol.localeCompare(b.symbol);
        return cmp * mult;
      });

      if (
        prev &&
        prev.length === filtered.length &&
        prev.every((s, idx) => s === filtered[idx])
      ) {
        return prev;
      }
      return filtered;
    });

    const getCandles = (symbol: string, tf: Timeframe = timeframe()): readonly CandlePoint[] => {
      const key = `${symbol}:${tf}`;
      const cached = candlesByKey()[key];
      if (cached && cached.length > 0) return cached;
      const price = assets[symbol]?.price ?? 100;
      return generateDeterministicCandles(symbol, price, tf, 40);
    };

    const loadCandles = async (symbol: string, tf: Timeframe = timeframe()): Promise<readonly CandlePoint[]> => {
      const key = `${symbol}:${tf}`;
      const candles = await feed.fetchCandles(symbol, tf);
      setCandlesByKey((prev) => ({ ...prev, [key]: candles }));
      return candles;
    };

    const selectAsset = (symbol: string | null): void => {
      setSelectedSymbol(symbol);
      if (symbol) {
        setTradeSymbol(symbol);
        void loadCandles(symbol, timeframe());
      }
    };

    const totalHoldingsValue = createMemo<number>(() => {
      let sum = 0;
      for (const sym of holdingSymbols()) {
        const h = holdings[sym];
        const a = assets[sym];
        if (h && a && h.quantity > 0) {
          sum += h.quantity * a.price;
        }
      }
      return sum;
    });

    const totalCostBasis = createMemo<number>(() => {
      let sum = 0;
      for (const sym of holdingSymbols()) {
        const h = holdings[sym];
        if (h && h.quantity > 0) {
          sum += h.quantity * h.avgEntryPrice;
        }
      }
      return sum;
    });

    const totalPortfolioValue = createMemo<number>(() => cashBalance() + totalHoldingsValue());
    const totalUnrealizedPnl = createMemo<number>(() => totalHoldingsValue() - totalCostBasis());
    const totalUnrealizedPnlPct = createMemo<number>(() => {
      const basis = totalCostBasis();
      return basis > 0 ? (totalUnrealizedPnl() / basis) * 100 : 0;
    });

    const getHoldingPnl = (symbol: string): {
      quantity: number;
      avgEntryPrice: number;
      marketValue: number;
      costBasis: number;
      pnlUsd: number;
      pnlPct: number;
    } => {
      const h = holdings[symbol];
      const a = assets[symbol];
      if (!h || !a || h.quantity <= 0) {
        return { quantity: 0, avgEntryPrice: 0, marketValue: 0, costBasis: 0, pnlUsd: 0, pnlPct: 0 };
      }
      const marketValue = h.quantity * a.price;
      const costBasis = h.quantity * h.avgEntryPrice;
      const pnlUsd = marketValue - costBasis;
      const pnlPct = costBasis > 0 ? (pnlUsd / costBasis) * 100 : 0;
      return {
        quantity: h.quantity,
        avgEntryPrice: h.avgEntryPrice,
        marketValue,
        costBasis,
        pnlUsd,
        pnlPct,
      };
    };

    const executeTrade = (
      symbol: string,
      side: TradeSide,
      notionalUsd: number,
    ): TradeResult => {
      const asset = assets[symbol];
      if (!asset || asset.price <= 0) {
        return { ok: false, message: `Unknown asset ${symbol}` };
      }
      if (!Number.isFinite(notionalUsd) || notionalUsd <= 0) {
        return { ok: false, message: 'Enter an amount greater than $0.00' };
      }

      const feeUsd = notionalUsd * FEE_RATE;
      const quantity = notionalUsd / asset.price;
      const timestamp = Date.now();
      let result: TradeResult = { ok: false, message: 'Trade failed' };

      batch(() => {
        if (side === 'buy') {
          const totalCost = notionalUsd + feeUsd;
          if (totalCost > cashBalance() + 0.01) {
            result = { ok: false, message: 'Insufficient simulated USD cash balance' };
            return;
          }
          const nextCash = Math.max(0, cashBalance() - totalCost);
          setCashBalance(nextCash);

          const existing = holdings[symbol];
          if (existing && existing.quantity > 0) {
            const newQty = existing.quantity + quantity;
            const newAvg =
              (existing.quantity * existing.avgEntryPrice + quantity * asset.price) / newQty;
            setHoldings(symbol, 'quantity', newQty);
            setHoldings(symbol, 'avgEntryPrice', newAvg);
          } else {
            setHoldings(symbol, {
              symbol,
              quantity,
              avgEntryPrice: asset.price,
            });
            if (!holdingSymbols().includes(symbol)) {
              setHoldingSymbols((prev) => [...prev, symbol]);
            }
          }

          nextTradeSeq += 1;
          const record: TradeRecord = {
            id: `tr-${timestamp}-${nextTradeSeq}`,
            symbol,
            side,
            quantity,
            price: asset.price,
            notionalUsd,
            feeUsd,
            timestamp,
          };
          setTrades((prev) => [record, ...prev.slice(0, 49)]);
          result = {
            ok: true,
            message: `Bought ${quantity.toFixed(4)} ${symbol} @ $${asset.price.toFixed(2)}`,
            trade: record,
          };
        } else {
          const existing = holdings[symbol];
          if (!existing || existing.quantity <= 0) {
            result = { ok: false, message: `No ${symbol} position to sell` };
            return;
          }
          const maxNotional = existing.quantity * asset.price;
          const sellNotional = Math.min(notionalUsd, maxNotional);
          const sellQty = Math.min(existing.quantity, sellNotional / asset.price);
          const sellFee = sellNotional * FEE_RATE;
          const proceeds = Math.max(0, sellNotional - sellFee);
          const remainingQty = existing.quantity - sellQty;

          setCashBalance((c) => c + proceeds);
          if (remainingQty <= 1e-8) {
            setHoldings(symbol, 'quantity', 0);
            setHoldingSymbols((prev) => prev.filter((s) => s !== symbol));
          } else {
            setHoldings(symbol, 'quantity', remainingQty);
          }

          nextTradeSeq += 1;
          const record: TradeRecord = {
            id: `tr-${timestamp}-${nextTradeSeq}`,
            symbol,
            side,
            quantity: sellQty,
            price: asset.price,
            notionalUsd: sellNotional,
            feeUsd: sellFee,
            timestamp,
          };
          setTrades((prev) => [record, ...prev.slice(0, 49)]);
          result = {
            ok: true,
            message: `Sold ${sellQty.toFixed(4)} ${symbol} @ $${asset.price.toFixed(2)}`,
            trade: record,
          };
        }
      });

      if (result.ok) {
        triggerCelebration(side, symbol);
        showToast(result.message, side === 'buy' ? 'bull' : 'bear');
      } else {
        showToast(result.message, 'bear');
      }

      return result;
    };

    return {
      allSymbols,
      assets,
      holdings,
      holdingSymbols,
      cashBalance,
      trades,
      themeMode,
      setThemeMode,
      toggleTheme,
      palette,
      activeTab,
      setActiveTab,
      categoryFilter,
      setCategoryFilter,
      searchQuery,
      setSearchQuery,
      sortField,
      sortDir,
      toggleSort,
      setSort,
      topMovers,
      visibleSymbols,
      selectedSymbol,
      selectAsset,
      tradeSymbol,
      setTradeSymbol,
      starredSet,
      isStarred,
      toggleStar,
      timeframe,
      setTimeframe: (tf: Timeframe) => {
        setTimeframe(tf);
        const sym = selectedSymbol();
        if (sym) void loadCandles(sym, tf);
      },
      getCandles,
      loadCandles,
      orderSheet,
      openOrderSheet: (symbol: string, side: TradeSide) => setOrderSheet({ symbol, side }),
      closeOrderSheet: () => setOrderSheet(null),
      celebration,
      triggerCelebration,
      clearCelebration: (id: number) => setCelebration((cur) => (cur?.id === id ? null : cur)),
      toast,
      showToast,
      dismissToast: () => setToast(null),
      feedMode,
      setFeedMode,
      feedStatus,
      feedStatusDetail,
      tickCount,
      feed,
      applyTicks,
      updateSingleAssetPrice,
      totalHoldingsValue,
      totalCostBasis,
      totalPortfolioValue,
      totalUnrealizedPnl,
      totalUnrealizedPnlPct,
      getHoldingPnl,
      executeTrade,
      dispose: () => {
        if (toastTimer) clearTimeout(toastTimer);
        feed.stop();
        dispose();
      },
    };
  });
}

export type MarketStore = ReturnType<typeof createMarketStore>;
