import {
  For,
  Match,
  Show,
  Switch as SolidSwitch,
  createEffect,
  createMemo,
  onCleanup,
  onMount,
  untrack,
} from 'solid-js';
import type { FormattedSpan } from '@ns-experiment/core';
import {
  Image,
  NavBackCoordinator,
  NavigationStack,
  Scroll,
  Text,
  TextField,
  View,
  useNsSolidHost,
  type NavigationContextValue,
  type NsSolidNode,
  type NsSolidValueEvent,
} from '@ns-experiment/solid';
import {
  formatCompactVolume,
  formatPct,
  formatUsd,
  type AppTab,
  type CategoryFilter,
  type ScrubReadout,
  type SortField,
  type TradeSide,
} from './models/market.js';
import {
  SPRING_BOUNCY,
  animateNode,
  flashTickBadge,
  startPulseAnimation,
} from './services/animations.js';
import { createMarketStore, type MarketStore } from './services/market-store.js';
import { ALLOCATION_SEGMENT_COLORS } from './services/theme.js';
import { CelebrationFx } from './components/CelebrationFx.js';
import { CoinBadge } from './components/CoinBadge.js';
import { NativeActivityIndicator } from './components/NativeActivityIndicator.js';
import { OrderSheetOverlay } from './components/OrderSheetOverlay.js';
import { PositionCalculator } from './components/PositionCalculator.js';
import { RichText } from './components/RichText.js';
import { SparklineBars } from './components/SparklineBars.js';
import { ToastOverlay } from './components/ToastOverlay.js';
import { AssetDetailScreen } from './screens/AssetDetailScreen.js';

export interface MarketRouteParams {
  readonly symbol?: string | undefined;
  readonly side?: TradeSide | undefined;
}

export interface MarketsAppProps {
  /** Optional externally constructed store (used in deterministic tests). */
  readonly store?: MarketStore | undefined;
  /** Whether to auto-start the streaming interval on mount. Default: `true`. */
  readonly autoStartFeed?: boolean | undefined;
  readonly onScrubChange?: ((readout: ScrubReadout | null) => void) | undefined;
  readonly onWatchlistContainer?: ((node: NsSolidNode) => void) | undefined;
  readonly onNavigationReady?: ((nav: NavigationContextValue<MarketRouteParams>) => void) | undefined;
}

const SORT_COLUMNS: readonly { field: SortField; label: string }[] = [
  { field: 'symbol', label: 'Symbol' },
  { field: 'price', label: 'Price' },
  { field: 'change24hPct', label: '24h %' },
  { field: 'volume24h', label: 'Vol' },
];

const CATEGORY_FILTERS: readonly CategoryFilter[] = [
  'All',
  'Starred',
  'L1',
  'DeFi',
  'AI',
  'Meme',
];

const BOTTOM_TABS: readonly { key: AppTab; label: string; icon: string }[] = [
  { key: 'markets', label: 'Markets', icon: 'res://ic_trending' },
  { key: 'portfolio', label: 'Portfolio', icon: 'res://ic_pie' },
  { key: 'trade', label: 'Trade', icon: 'res://ic_swap' },
];

const QUICK_TRADE_SYMBOLS = ['BTC', 'ETH', 'SOL', 'LINK', 'SUI', 'TAO', 'AVAX', 'AAVE'] as const;

export function MarketsApp(props: MarketsAppProps = {}) {
  const host = useNsSolidHost();
  const ownsStore = !props.store;
  const store = props.store ?? createMarketStore({ initialMode: 'simulator' });
  const palette = () => store.palette();
  const backCoordinator = new NavBackCoordinator(host);

  let beaconNode: NsSolidNode | null = null;
  let navRef: NavigationContextValue<MarketRouteParams> | null = null;
  const tabPillNodes: Partial<Record<AppTab, NsSolidNode>> = {};

  // Bridge store.openOrderSheet / store.closeOrderSheet onto <NavigationStack> as a
  // 100% opaque modal screen (`transition: 'modal'`) with native hardware-back dismissal.
  createEffect(() => {
    const sheet = store.orderSheet();
    const nav = navRef;
    if (!nav) return;
    const topRoute = untrack(() => nav.activeEntry()?.route);
    if (sheet && topRoute !== 'order-sheet') {
      nav.push(
        'order-sheet',
        { symbol: sheet.symbol, side: sheet.side },
        { transition: 'modal' },
      );
    } else if (!sheet && topRoute === 'order-sheet') {
      nav.pop(1, { transition: 'modal' });
    }
  });

  onMount(() => {
    if (props.autoStartFeed !== false) {
      store.feed.start();
    }
    const pulseHandle = startPulseAnimation(host, beaconNode, 850);
    onCleanup(() => {
      pulseHandle?.cancel({ commit: false });
      host?.kernel.flush();
    });
  });

  onCleanup(() => {
    backCoordinator.dispose();
    if (ownsStore) {
      store.dispose();
    } else {
      store.feed.stop();
    }
  });

  // Spring pop on active bottom tab indicator whenever tab changes
  createEffect(() => {
    const active = store.activeTab();
    const pill = tabPillNodes[active];
    if (!host || !pill) return;
    animateNode(host, pill, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { scaleX: 0.78, scaleY: 0.78 },
      to: { scaleX: 1, scaleY: 1 },
    });
  });

  // Portfolio allocation segments for visual stacked bar
  const allocationSegments = createMemo(() => {
    const total = Math.max(1, store.totalPortfolioValue());
    const segs: Array<{ label: string; pct: number; color: string }> = [];
    const held = store.holdingSymbols();
    for (let i = 0; i < held.length; i++) {
      const sym = held[i]!;
      const val = store.getHoldingPnl(sym).marketValue;
      const pct = Math.max(2, Math.round((val / total) * 100));
      segs.push({
        label: sym,
        pct,
        color: store.assets[sym]?.brandColor ?? ALLOCATION_SEGMENT_COLORS[i % ALLOCATION_SEGMENT_COLORS.length]!,
      });
    }
    const cashPct = Math.max(2, Math.round((store.cashBalance() / total) * 100));
    segs.push({ label: 'USD', pct: cashPct, color: '#64748B' });
    return segs;
  });

  // Rich FormattedString (propId = 120) live trade tape / top-mover alert copy
  const liveTapeSpans = createMemo<readonly FormattedSpan[]>(() => {
    const p = palette();
    const latestTrade = store.trades()[0];
    if (latestTrade) {
      const isBuy = latestTrade.side === 'buy';
      return [
        {
          text: isBuy ? ' FILL BUY ' : ' FILL SELL ',
          color: isBuy ? p.bull : p.bear,
          backgroundColor: isBuy ? p.bullSoft : p.bearSoft,
          bold: true,
        },
        { text: ' ', color: p.textSecondary },
        {
          text: `${latestTrade.quantity.toFixed(4)} `,
          color: p.textPrimary,
          monospace: true,
          bold: true,
        },
        {
          text: `$${latestTrade.symbol}`,
          color: p.accent,
          bold: true,
          underline: true,
          link: `asset:${latestTrade.symbol}`,
        },
        {
          text: ` @ ${formatUsd(latestTrade.price)} (${formatUsd(latestTrade.notionalUsd)})`,
          color: p.textSecondary,
        },
      ];
    }
    const topSym = store.topMovers()[0] ?? 'BTC';
    const topAsset = store.assets[topSym];
    const pct = topAsset?.change24hPct ?? 0;
    const isUp = pct >= 0;
    return [
      {
        text: ' PULSE ALERT ',
        color: p.accent,
        backgroundColor: p.accentSoft,
        bold: true,
      },
      { text: ' ', color: p.textSecondary },
      {
        text: `$${topSym}`,
        color: p.textPrimary,
        bold: true,
        underline: true,
        link: `asset:${topSym}`,
      },
      { text: ' leads 24h flow ', color: p.textSecondary },
      {
        text: formatPct(pct),
        color: isUp ? p.bull : p.bear,
        bold: true,
      },
      {
        text: ` · ${formatUsd(topAsset?.price ?? 0)} · Vol ${formatCompactVolume(topAsset?.volume24h ?? 0)}`,
        color: p.textSecondary,
        monospace: true,
      },
    ];
  });

  return (
    <View
      testID="markets-app-root"
      style={{
        position: 'relative',
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        minHeight: 0,
        overflow: 'hidden',
        backgroundColor: palette().canvas,
      }}
    >
      <NavigationStack<MarketRouteParams>
        testID="markets-nav-stack"
        initialRoute="tabs"
        backCoordinator={backCoordinator}
        screenBackgroundColor={palette().canvas}
        onChange={(active) => {
          if (active?.route === 'order-sheet') {
            return;
          }
          if (store.orderSheet()) {
            store.closeOrderSheet();
          }
          const sym = active?.route === 'asset-detail' ? (active.params.symbol ?? null) : null;
          store.selectAsset(sym);
        }}
        renderScreen={(entry, nav) => {
          navRef = nav;
          if (entry.route === 'order-sheet') {
            return (
              <OrderSheetOverlay
                symbol={entry.params.symbol ?? 'BTC'}
                side={entry.params.side ?? 'buy'}
                store={store}
                palette={palette()}
                onClose={() => store.closeOrderSheet()}
              />
            );
          }
          if (entry.route === 'asset-detail') {
            return (
              <AssetDetailScreen
                symbol={entry.params.symbol ?? 'BTC'}
                store={store}
                onBack={() => nav.pop()}
                onScrubChange={props.onScrubChange}
              />
            );
          }
          props.onNavigationReady?.(nav);
          const openAssetDetail = (sym: string): void => {
            nav.push('asset-detail', { symbol: sym }, { transition: 'slide' });
          };
          return (
          <View
            style={{
              flexDirection: 'column',
              width: '100%',
              height: '100%',
              flexGrow: 1,
              flexShrink: 1,
              flexBasis: 0,
              minHeight: 0,
              overflow: 'hidden',
            }}
          >
            {/* Top Brand & Live Status Header */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexShrink: 0,
                paddingLeft: 14,
                paddingRight: 14,
                paddingTop: 12,
                paddingBottom: 10,
                backgroundColor: palette().surface,
                borderWidth: 1,
                borderColor: palette().borderSubtle,
              }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    backgroundColor: palette().accentSoft,
                    borderWidth: 1,
                    borderColor: palette().accent,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Image
                    src="res://ic_bolt"
                    stretch="aspectFit"
                    tintColor={palette().accent}
                    style={{ width: 20, height: 20 }}
                  />
                </View>
                <View style={{ flexDirection: 'column', gap: 1 }}>
                  <Text testID="app-title" style={{ fontSize: 17, bold: true, color: palette().textPrimary }}>
                    Pulse Markets
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Show
                      when={store.feedStatus() === 'connecting'}
                      fallback={
                        <View
                          testID="live-beacon-dot"
                          ref={(el: NsSolidNode) => (beaconNode = el)}
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: 4,
                            backgroundColor:
                              store.feedStatus() === 'live' ? palette().bull : palette().accent,
                          }}
                        />
                      }
                    >
                      <NativeActivityIndicator
                        testID="feed-connecting-spinner"
                        busy={true}
                        color={palette().accent}
                        size={14}
                      />
                    </Show>
                    <Text testID="feed-status-label" style={{ fontSize: 10, color: palette().textSecondary }}>
                      {`${store.feedStatus() === 'live' ? 'LIVE WS' : store.feedStatus() === 'connecting' ? 'CONNECTING' : 'SIM'} · ${store.allSymbols.length} pairs · ${store.tickCount()} ticks`}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View
                  testID="feed-mode-pill"
                  onTap={() =>
                    store.setFeedMode(store.feedMode() === 'simulator' ? 'live' : 'simulator')
                  }
                  style={{
                    height: 30,
                    paddingLeft: 10,
                    paddingRight: 10,
                    borderRadius: 8,
                    backgroundColor:
                      store.feedMode() === 'simulator' ? palette().accentSoft : palette().bullSoft,
                    borderWidth: 1,
                    borderColor:
                      store.feedMode() === 'simulator' ? palette().accent : palette().bull,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      bold: true,
                      color:
                        store.feedMode() === 'simulator' ? palette().accent : palette().bull,
                    }}
                  >
                    {store.feedMode() === 'simulator' ? 'SIM' : 'LIVE'}
                  </Text>
                </View>

                <View
                  testID="theme-toggle-btn"
                  onTap={() => store.toggleTheme()}
                  style={{
                    width: 32,
                    height: 30,
                    borderRadius: 8,
                    backgroundColor: palette().surfaceElevated,
                    borderWidth: 1,
                    borderColor: palette().border,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Image
                    src="res://ic_settings"
                    stretch="aspectFit"
                    tintColor={palette().textSecondary}
                    style={{ width: 16, height: 16 }}
                  />
                </View>
              </View>
            </View>

            {/* Active Tab Body */}
            <View
              style={{
                flexDirection: 'column',
                flexGrow: 1,
                flexShrink: 1,
                flexBasis: 0,
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              <SolidSwitch>
                {/* TAB 1: MARKETS */}
                <Match when={store.activeTab() === 'markets'}>
                  <Scroll
                    orientation="vertical"
                    style={{
                      width: '100%',
                      flexGrow: 1,
                      flexShrink: 1,
                      flexBasis: 0,
                      minHeight: 0,
                      overflowY: 'scroll',
                      overflowX: 'hidden',
                    }}
                  >
                    <View
                      style={{
                        flexDirection: 'column',
                        width: '100%',
                        flexShrink: 0,
                        padding: 14,
                        gap: 12,
                        paddingBottom: 22,
                      }}
                    >
                      {/* Hero Total Balance Card */}
                      <View
                        testID="portfolio-summary-banner"
                        style={{
                          flexDirection: 'column',
                          flexShrink: 0,
                          backgroundColor: palette().surface,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: palette().border,
                          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
                          padding: 14,
                          gap: 10,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flexDirection: 'column', gap: 2 }}>
                            <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                              Total Balance
                            </Text>
                            <Text
                              testID="summary-total-equity"
                              style={{ fontSize: 24, bold: true, color: palette().textPrimary }}
                            >
                              {formatUsd(store.totalPortfolioValue())}
                            </Text>
                          </View>

                          <View
                            style={{
                              paddingLeft: 10,
                              paddingRight: 10,
                              paddingTop: 5,
                              paddingBottom: 5,
                              borderRadius: 10,
                              backgroundColor:
                                store.totalUnrealizedPnl() >= 0
                                  ? palette().bullSoft
                                  : palette().bearSoft,
                            }}
                          >
                            <Text
                              testID="summary-unrealized-pnl"
                              style={{
                                fontSize: 12,
                                bold: true,
                                color:
                                  store.totalUnrealizedPnl() >= 0
                                    ? palette().bull
                                    : palette().bear,
                              }}
                            >
                              {`${formatUsd(store.totalUnrealizedPnl())} (${formatPct(store.totalUnrealizedPnlPct())})`}
                            </Text>
                          </View>
                        </View>

                        {/* Quick Action Pills */}
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <View
                            testID="hero-quick-buy"
                            onTap={() => store.openOrderSheet('BTC', 'buy')}
                            style={{
                              flexGrow: 1,
                              height: 34,
                              borderRadius: 9,
                              backgroundColor: palette().bull,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Text style={{ fontSize: 12, bold: true, color: '#07090E' }}>
                              Quick Buy
                            </Text>
                          </View>
                          <View
                            testID="hero-quick-sell"
                            onTap={() => store.openOrderSheet('BTC', 'sell')}
                            style={{
                              flexGrow: 1,
                              height: 34,
                              borderRadius: 9,
                              backgroundColor: palette().surfaceElevated,
                              borderWidth: 1,
                              borderColor: palette().border,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Text style={{ fontSize: 12, bold: true, color: palette().textPrimary }}>
                              Sell
                            </Text>
                          </View>
                          <View
                            testID="step-tick-btn"
                            onTap={() => store.feed.stepSimulation()}
                            style={{
                              paddingLeft: 12,
                              paddingRight: 12,
                              height: 34,
                              borderRadius: 9,
                              backgroundColor: palette().accentSoft,
                              borderWidth: 1,
                              borderColor: palette().accent,
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <Text style={{ fontSize: 12, bold: true, color: palette().accent }}>
                              Tick
                            </Text>
                          </View>
                        </View>
                      </View>

                      {/* Rich FormattedString Live Trade Tape & Market Alert Strip */}
                      <View
                        testID="live-tape-banner"
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          flexShrink: 0,
                          backgroundColor: palette().surface,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: palette().borderSubtle,
                          paddingTop: 8,
                          paddingBottom: 8,
                          paddingLeft: 10,
                          paddingRight: 10,
                        }}
                      >
                        <RichText
                          testID="live-tape-rich-text"
                          spans={liveTapeSpans()}
                          style={{
                            flexGrow: 1,
                            fontSize: 11,
                            color: palette().textSecondary,
                          }}
                          onSpanTap={(link) => {
                            if (link.startsWith('asset:')) {
                              openAssetDetail(link.slice('asset:'.length));
                            }
                          }}
                        />
                      </View>

                      {/* Top Movers Horizontal Spotlight Strip */}
                      <View style={{ flexDirection: 'column', flexShrink: 0, gap: 8 }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                            Top Movers (24h)
                          </Text>
                          <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                            Live Volatility
                          </Text>
                        </View>
                        <Scroll
                          orientation="horizontal"
                          style={{
                            width: '100%',
                            minWidth: 0,
                            height: 114,
                            flexDirection: 'row',
                            flexShrink: 0,
                            overflowX: 'scroll',
                            overflowY: 'hidden',
                          }}
                        >
                          <View
                            testID="top-movers-strip"
                            style={{ flexDirection: 'row', flexShrink: 0, gap: 8 }}
                          >
                            <For each={store.topMovers()}>
                              {(sym) => {
                                const a = () => store.assets[sym]!;
                                const isUp = () => a().change24hPct >= 0;
                                return (
                                  <View
                                    testID={`mover-card-${sym}`}
                                    onTap={() => openAssetDetail(sym)}
                                    style={{
                                      width: 146,
                                      height: 108,
                                      flexShrink: 0,
                                      borderRadius: 14,
                                      backgroundColor: palette().surface,
                                      borderWidth: 1,
                                      borderColor: palette().border,
                                      boxShadow: '0 3px 10px rgba(0, 0, 0, 0.24)',
                                      padding: 10,
                                      flexDirection: 'column',
                                      justifyContent: 'space-between',
                                    }}
                                  >
                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                      <CoinBadge
                                        symbol={sym}
                                        iconUrl={a().iconUrl}
                                        brandColor={a().brandColor}
                                        size={26}
                                      />
                                      <View
                                        style={{
                                          paddingLeft: 6,
                                          paddingRight: 6,
                                          paddingTop: 2,
                                          paddingBottom: 2,
                                          borderRadius: 6,
                                          backgroundColor: isUp()
                                            ? palette().bullSoft
                                            : palette().bearSoft,
                                        }}
                                      >
                                        <Text
                                          style={{
                                            fontSize: 10,
                                            bold: true,
                                            color: isUp() ? palette().bull : palette().bear,
                                          }}
                                        >
                                          {formatPct(a().change24hPct)}
                                        </Text>
                                      </View>
                                    </View>

                                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
                                      <View style={{ flexDirection: 'column', gap: 1 }}>
                                        <Text style={{ fontSize: 12, bold: true, color: palette().textPrimary }}>
                                          {sym}
                                        </Text>
                                        <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                                          {formatUsd(a().price)}
                                        </Text>
                                      </View>
                                      <SparklineBars
                                        values={a().sparkline}
                                        color={isUp() ? palette().bull : palette().bear}
                                        width={42}
                                        height={22}
                                        barCount={8}
                                      />
                                    </View>
                                  </View>
                                );
                              }}
                            </For>
                          </View>
                        </Scroll>
                      </View>

                      {/* Category Filter Pills */}
                      <Scroll
                        orientation="horizontal"
                        style={{
                          width: '100%',
                          minWidth: 0,
                          height: 34,
                          flexDirection: 'row',
                          flexShrink: 0,
                          overflowX: 'scroll',
                          overflowY: 'hidden',
                        }}
                      >
                        <View style={{ flexDirection: 'row', flexShrink: 0, gap: 6 }}>
                          <For each={CATEGORY_FILTERS}>
                            {(cat) => {
                              const active = () => store.categoryFilter() === cat;
                              return (
                                <View
                                  testID={`cat-pill-${cat}`}
                                  onTap={() => store.setCategoryFilter(cat)}
                                  style={{
                                    height: 30,
                                    flexShrink: 0,
                                    paddingLeft: 12,
                                    paddingRight: 12,
                                    borderRadius: 15,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 4,
                                    backgroundColor: active()
                                      ? palette().accentSoft
                                      : palette().surface,
                                    borderWidth: 1,
                                    borderColor: active()
                                      ? palette().accent
                                      : palette().border,
                                  }}
                                >
                                  <Show when={cat === 'Starred'}>
                                    <Image
                                      src="res://ic_star_filled"
                                      stretch="aspectFit"
                                      tintColor={active() ? palette().accent : palette().gold}
                                      style={{ width: 12, height: 12 }}
                                    />
                                  </Show>
                                  <Text
                                    style={{
                                      fontSize: 11,
                                      bold: active(),
                                      color: active()
                                        ? palette().accent
                                        : palette().textSecondary,
                                    }}
                                  >
                                    {cat}
                                  </Text>
                                </View>
                              );
                            }}
                          </For>
                        </View>
                      </Scroll>

                      {/* Search Bar with Vector Search Icon */}
                      <View
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          height: 40,
                          paddingLeft: 10,
                          paddingRight: 10,
                          gap: 8,
                          backgroundColor: palette().surface,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: palette().border,
                        }}
                      >
                        <Image
                          src="res://ic_search"
                          stretch="aspectFit"
                          tintColor={palette().textMuted}
                          style={{ width: 18, height: 18 }}
                        />
                        <TextField
                          testID="search-input"
                          placeholder="Search 60 pairs (BTC, AI, DeFi)..."
                          value={store.searchQuery()}
                          onTextChange={(ev: NsSolidValueEvent<string>) =>
                            store.setSearchQuery(String(ev?.value ?? ev?.text ?? ''))
                          }
                          style={{
                            flexGrow: 1,
                            height: 36,
                            color: palette().textPrimary,
                            fontSize: 13,
                          }}
                          aria-label="Search crypto assets"
                        />
                      </View>

                      {/* Sort Column Controls with Vector Arrows */}
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        <For each={SORT_COLUMNS}>
                          {(col) => {
                            const active = () => store.sortField() === col.field;
                            return (
                              <View
                                testID={`sort-${col.field}`}
                                onTap={() => store.toggleSort(col.field)}
                                style={{
                                  flexGrow: 1,
                                  height: 30,
                                  borderRadius: 8,
                                  flexDirection: 'row',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 4,
                                  backgroundColor: active()
                                    ? palette().accentSoft
                                    : palette().surface,
                                  borderWidth: 1,
                                  borderColor: active()
                                    ? palette().accent
                                    : palette().borderSubtle,
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 11,
                                    bold: active(),
                                    color: active()
                                      ? palette().accent
                                      : palette().textSecondary,
                                  }}
                                >
                                  {col.label}
                                </Text>
                                <Show when={active()}>
                                  <Image
                                    src={
                                      store.sortDir() === 'asc'
                                        ? 'res://ic_arrow_up'
                                        : 'res://ic_arrow_down'
                                    }
                                    stretch="aspectFit"
                                    tintColor={palette().accent}
                                    style={{ width: 12, height: 12 }}
                                  />
                                </Show>
                              </View>
                            );
                          }}
                        </For>
                      </View>

                      {/* 60-Pair Fine-Grained Live <For> Watchlist */}
                      <ns-view
                        testID="watchlist-list"
                        ref={(el: NsSolidNode) => props.onWatchlistContainer?.(el)}
                        style={{ flexDirection: 'column', flexShrink: 0, gap: 8 }}
                      >
                        <For each={store.visibleSymbols()}>
                          {(symbol) => {
                            let priceBadgeNode: NsSolidNode | null = null;
                            let lastAnimatedSeq = store.assets[symbol]!.tickSeq;
                            createEffect(() => {
                              const seq = store.assets[symbol]!.tickSeq;
                              if (seq > lastAnimatedSeq) {
                                lastAnimatedSeq = seq;
                                flashTickBadge(host, priceBadgeNode);
                              }
                            });

                            return (
                              <ns-view
                                testID={`ticker-row-${symbol}`}
                                onTap={() => openAssetDetail(symbol)}
                                style={{
                                  flexDirection: 'row',
                                  flexShrink: 0,
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  backgroundColor: palette().surface,
                                  borderRadius: 14,
                                  borderWidth: 1,
                                  borderColor: palette().border,
                                  paddingTop: 10,
                                  paddingBottom: 10,
                                  paddingLeft: 12,
                                  paddingRight: 12,
                                  gap: 8,
                                }}
                              >
                                {/* Left: Coin Emblem + Symbol/Name */}
                                <ns-view style={{ flexDirection: 'row', alignItems: 'center', gap: 10, width: 122 }}>
                                  <CoinBadge
                                    symbol={symbol}
                                    iconUrl={store.assets[symbol]!.iconUrl}
                                    brandColor={store.assets[symbol]!.brandColor}
                                    size={34}
                                  />
                                  <ns-view style={{ flexDirection: 'column', gap: 1 }}>
                                    <ns-text
                                      testID={`ticker-symbol-${symbol}`}
                                      style={{ fontSize: 14, bold: true, color: palette().textPrimary }}
                                    >
                                      {symbol}
                                    </ns-text>
                                    <ns-text style={{ fontSize: 10, color: palette().textSecondary }}>
                                      {store.assets[symbol]!.name}
                                    </ns-text>
                                  </ns-view>
                                </ns-view>

                                {/* Center: 10-Bar Real Native View Mini Sparkline */}
                                <SparklineBars
                                  values={store.assets[symbol]!.sparkline}
                                  color={
                                    store.assets[symbol]!.change24hPct >= 0
                                      ? palette().bull
                                      : palette().bear
                                  }
                                  width={54}
                                  height={24}
                                  barCount={10}
                                />

                                {/* Right: Live Price + Per-Row Choreographer Tick-Flash % Pill */}
                                <ns-view
                                  ref={(el: NsSolidNode) => (priceBadgeNode = el)}
                                  style={{
                                    flexDirection: 'column',
                                    alignItems: 'flex-end',
                                    gap: 3,
                                    minWidth: 96,
                                  }}
                                >
                                  <ns-text
                                    testID={`ticker-price-${symbol}`}
                                    style={{ fontSize: 14, bold: true, color: palette().textPrimary }}
                                  >
                                    {formatUsd(store.assets[symbol]!.price)}
                                  </ns-text>
                                  <ns-view
                                    style={{
                                      paddingLeft: 7,
                                      paddingRight: 7,
                                      paddingTop: 2,
                                      paddingBottom: 2,
                                      borderRadius: 6,
                                      backgroundColor:
                                        store.assets[symbol]!.change24hPct >= 0
                                          ? palette().bullSoft
                                          : palette().bearSoft,
                                    }}
                                  >
                                    <ns-text
                                      testID={`ticker-change-${symbol}`}
                                      style={{
                                        fontSize: 11,
                                        bold: true,
                                        color:
                                          store.assets[symbol]!.change24hPct >= 0
                                            ? palette().bull
                                            : palette().bear,
                                      }}
                                    >
                                      {formatPct(store.assets[symbol]!.change24hPct)}
                                    </ns-text>
                                  </ns-view>
                                </ns-view>
                              </ns-view>
                            );
                          }}
                        </For>
                      </ns-view>
                    </View>
                  </Scroll>
                </Match>

                {/* TAB 2: PORTFOLIO */}
                <Match when={store.activeTab() === 'portfolio'}>
                  <Scroll
                    orientation="vertical"
                    style={{
                      width: '100%',
                      flexGrow: 1,
                      flexShrink: 1,
                      flexBasis: 0,
                      minHeight: 0,
                      overflowY: 'scroll',
                      overflowX: 'hidden',
                    }}
                  >
                    <View
                      testID="portfolio-tab-view"
                      style={{
                        flexDirection: 'column',
                        width: '100%',
                        flexShrink: 0,
                        padding: 14,
                        gap: 12,
                        paddingBottom: 24,
                      }}
                    >
                      {/* Portfolio Hero + Segmented Allocation Bar */}
                      <View
                        style={{
                          flexDirection: 'column',
                          backgroundColor: palette().surface,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: palette().border,
                          boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
                          padding: 14,
                          gap: 12,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flexDirection: 'column', gap: 2 }}>
                            <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                              Total Equity
                            </Text>
                            <Text style={{ fontSize: 24, bold: true, color: palette().textPrimary }}>
                              {formatUsd(store.totalPortfolioValue())}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                            <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                              Cash USD
                            </Text>
                            <Text
                              testID="summary-cash-balance"
                              style={{ fontSize: 15, bold: true, color: palette().accent }}
                            >
                              {formatUsd(store.cashBalance())}
                            </Text>
                          </View>
                        </View>

                        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                          <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                            {`Cost Basis ${formatUsd(store.totalCostBasis())}`}
                          </Text>
                          <Text
                            style={{
                              fontSize: 11,
                              bold: true,
                              color:
                                store.totalUnrealizedPnl() >= 0 ? palette().bull : palette().bear,
                            }}
                          >
                            {`P&L ${formatUsd(store.totalUnrealizedPnl())} (${formatPct(store.totalUnrealizedPnlPct())})`}
                          </Text>
                        </View>

                        {/* Visual Segmented Allocation Bar */}
                        <View
                          testID="portfolio-allocation-bar"
                          style={{
                            flexDirection: 'row',
                            height: 10,
                            borderRadius: 5,
                            overflow: 'hidden',
                            gap: 2,
                          }}
                        >
                          <For each={allocationSegments()}>
                            {(seg) => (
                              <View
                                style={{
                                  flexGrow: seg.pct,
                                  height: 10,
                                  backgroundColor: seg.color,
                                }}
                              />
                            )}
                          </For>
                        </View>

                        {/* Allocation Legend */}
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                          <For each={allocationSegments()}>
                            {(seg) => (
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <View
                                  style={{
                                    width: 8,
                                    height: 8,
                                    borderRadius: 4,
                                    backgroundColor: seg.color,
                                  }}
                                />
                                <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                                  {`${seg.label} ${seg.pct}%`}
                                </Text>
                              </View>
                            )}
                          </For>
                        </View>
                      </View>

                      {/* Holdings List */}
                      <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                        Active Positions
                      </Text>
                      <For each={store.holdingSymbols()}>
                        {(symbol) => {
                          const pos = () => store.getHoldingPnl(symbol);
                          const a = () => store.assets[symbol];
                          return (
                            <View
                              testID={`holding-row-${symbol}`}
                              onTap={() => openAssetDetail(symbol)}
                              style={{
                                flexDirection: 'row',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                backgroundColor: palette().surface,
                                borderRadius: 14,
                                borderWidth: 1,
                                borderColor: palette().border,
                                boxShadow: '0 3px 10px rgba(0, 0, 0, 0.22)',
                                padding: 12,
                              }}
                            >
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                                <CoinBadge
                                  symbol={symbol}
                                  iconUrl={a()?.iconUrl ?? ''}
                                  brandColor={a()?.brandColor ?? palette().accent}
                                  size={34}
                                />
                                <View style={{ flexDirection: 'column', gap: 2 }}>
                                  <Text style={{ fontSize: 14, bold: true, color: palette().textPrimary }}>
                                    {`${symbol} · ${pos().quantity.toFixed(4)}`}
                                  </Text>
                                  <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                                    {`Avg ${formatUsd(pos().avgEntryPrice)} · Spot ${formatUsd(a()?.price ?? 0)}`}
                                  </Text>
                                </View>
                              </View>

                              <View style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                                <Text testID={`holding-val-${symbol}`} style={{ fontSize: 14, bold: true, color: palette().textPrimary }}>
                                  {formatUsd(pos().marketValue)}
                                </Text>
                                <View
                                  style={{
                                    paddingLeft: 7,
                                    paddingRight: 7,
                                    paddingTop: 2,
                                    paddingBottom: 2,
                                    borderRadius: 6,
                                    backgroundColor:
                                      pos().pnlUsd >= 0 ? palette().bullSoft : palette().bearSoft,
                                  }}
                                >
                                  <Text
                                    testID={`holding-pnl-${symbol}`}
                                    style={{
                                      fontSize: 11,
                                      bold: true,
                                      color: pos().pnlUsd >= 0 ? palette().bull : palette().bear,
                                    }}
                                  >
                                    {`${formatUsd(pos().pnlUsd)} (${formatPct(pos().pnlPct)})`}
                                  </Text>
                                </View>
                              </View>
                            </View>
                          );
                        }}
                      </For>

                      {/* Recent Fills Timeline */}
                      <Show when={store.trades().length > 0}>
                        <View style={{ flexDirection: 'column', gap: 8, marginTop: 4 }}>
                          <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                            Recent Simulated Fills
                          </Text>
                          <For each={store.trades()}>
                            {(tr) => (
                              <View
                                testID={`trade-fill-${tr.id}`}
                                style={{
                                  flexDirection: 'row',
                                  justifyContent: 'space-between',
                                  alignItems: 'center',
                                  backgroundColor: palette().surface,
                                  borderRadius: 12,
                                  borderWidth: 1,
                                  borderColor: palette().borderSubtle,
                                  padding: 10,
                                }}
                              >
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                  <View
                                    style={{
                                      width: 26,
                                      height: 26,
                                      borderRadius: 13,
                                      backgroundColor:
                                        tr.side === 'buy'
                                          ? palette().bullSoft
                                          : palette().bearSoft,
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                    }}
                                  >
                                    <Image
                                      src={
                                        tr.side === 'buy'
                                          ? 'res://ic_arrow_up'
                                          : 'res://ic_arrow_down'
                                      }
                                      stretch="aspectFit"
                                      tintColor={
                                        tr.side === 'buy' ? palette().bull : palette().bear
                                      }
                                      style={{ width: 14, height: 14 }}
                                    />
                                  </View>
                                  <RichText
                                    testID={`trade-fill-rich-${tr.id}`}
                                    spans={[
                                      {
                                        text: `${tr.side.toUpperCase()} `,
                                        color: tr.side === 'buy' ? palette().bull : palette().bear,
                                        bold: true,
                                      },
                                      {
                                        text: `${tr.quantity.toFixed(4)} `,
                                        color: palette().textPrimary,
                                        monospace: true,
                                      },
                                      {
                                        text: tr.symbol,
                                        color: palette().accent,
                                        bold: true,
                                        link: `asset:${tr.symbol}`,
                                      },
                                    ]}
                                    style={{
                                      fontSize: 12,
                                      color: palette().textPrimary,
                                    }}
                                    onSpanTap={(link) => {
                                      if (link.startsWith('asset:')) {
                                        openAssetDetail(link.slice('asset:'.length));
                                      }
                                    }}
                                  />
                                </View>
                                <Text style={{ fontSize: 12, color: palette().textSecondary }}>
                                  {`${formatUsd(tr.notionalUsd)} @ ${formatUsd(tr.price)}`}
                                </Text>
                              </View>
                            )}
                          </For>
                        </View>
                      </Show>
                    </View>
                  </Scroll>
                </Match>

                {/* TAB 3: TRADE */}
                <Match when={store.activeTab() === 'trade'}>
                  <Scroll
                    orientation="vertical"
                    style={{
                      width: '100%',
                      flexGrow: 1,
                      flexShrink: 1,
                      flexBasis: 0,
                      minHeight: 0,
                      overflowY: 'scroll',
                      overflowX: 'hidden',
                    }}
                  >
                    <View
                      testID="trade-tab-view"
                      style={{
                        flexDirection: 'column',
                        width: '100%',
                        flexShrink: 0,
                        padding: 14,
                        gap: 12,
                        paddingBottom: 24,
                      }}
                    >
                      <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                        Select Pair to Trade
                      </Text>
                      <Scroll
                        orientation="horizontal"
                        style={{
                          width: '100%',
                          minWidth: 0,
                          height: 44,
                          flexDirection: 'row',
                          flexShrink: 0,
                          overflowX: 'scroll',
                          overflowY: 'hidden',
                        }}
                      >
                        <View style={{ flexDirection: 'row', flexShrink: 0, gap: 8 }}>
                          <For each={QUICK_TRADE_SYMBOLS}>
                            {(sym) => {
                              const active = () => store.tradeSymbol() === sym;
                              const a = () => store.assets[sym]!;
                              return (
                                <View
                                  testID={`trade-pair-${sym}`}
                                  onTap={() => store.setTradeSymbol(sym)}
                                  style={{
                                    height: 38,
                                    flexShrink: 0,
                                    paddingLeft: 8,
                                    paddingRight: 12,
                                    borderRadius: 19,
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    backgroundColor: active()
                                      ? palette().accentSoft
                                      : palette().surface,
                                    borderWidth: 1,
                                    borderColor: active() ? palette().accent : palette().border,
                                  }}
                                >
                                  <CoinBadge
                                    symbol={sym}
                                    iconUrl={a().iconUrl}
                                    brandColor={a().brandColor}
                                    size={22}
                                  />
                                  <Text
                                    style={{
                                      fontSize: 12,
                                      bold: active(),
                                      color: active()
                                        ? palette().accent
                                        : palette().textPrimary,
                                    }}
                                  >
                                    {sym}
                                  </Text>
                                </View>
                              );
                            }}
                          </For>
                        </View>
                      </Scroll>

                      <View
                        style={{
                          flexDirection: 'column',
                          backgroundColor: palette().surface,
                          borderRadius: 16,
                          borderWidth: 1,
                          borderColor: palette().border,
                          padding: 14,
                          gap: 12,
                        }}
                      >
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <CoinBadge
                              symbol={store.tradeSymbol()}
                              iconUrl={store.assets[store.tradeSymbol()]?.iconUrl ?? ''}
                              brandColor={store.assets[store.tradeSymbol()]?.brandColor ?? palette().accent}
                              size={36}
                            />
                            <View style={{ flexDirection: 'column', gap: 1 }}>
                              <Text style={{ fontSize: 16, bold: true, color: palette().textPrimary }}>
                                {store.assets[store.tradeSymbol()]?.pair ?? store.tradeSymbol()}
                              </Text>
                              <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                                {`Vol ${formatCompactVolume(store.assets[store.tradeSymbol()]?.volume24h ?? 0)}`}
                              </Text>
                            </View>
                          </View>
                          <Text style={{ fontSize: 18, bold: true, color: palette().textPrimary }}>
                            {formatUsd(store.assets[store.tradeSymbol()]?.price ?? 0)}
                          </Text>
                        </View>

                        <PositionCalculator
                          symbol={store.tradeSymbol()}
                          store={store}
                          palette={palette()}
                        />
                      </View>
                    </View>
                  </Scroll>
                </Match>
              </SolidSwitch>
            </View>

            {/* 3-Tab Bottom Navigation Bar with Crisp Vector Icons & Spring Active Pill */}
            <View
              testID="bottom-tab-bar"
              style={{
                flexDirection: 'row',
                flexShrink: 0,
                backgroundColor: palette().tabBarBg,
                borderWidth: 1,
                borderColor: palette().border,
                paddingTop: 8,
                paddingBottom: 18,
                paddingLeft: 12,
                paddingRight: 12,
                gap: 8,
              }}
            >
              <For each={BOTTOM_TABS}>
                {(tab) => {
                  const active = () => store.activeTab() === tab.key;
                  return (
                    <View
                      testID={`tab-${tab.key}`}
                      onTap={() => store.setActiveTab(tab.key)}
                      style={{
                        flexGrow: 1,
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3,
                      }}
                    >
                      <View
                        ref={(el: NsSolidNode) => {
                          tabPillNodes[tab.key] = el;
                        }}
                        style={{
                          paddingLeft: 16,
                          paddingRight: 16,
                          paddingTop: 4,
                          paddingBottom: 4,
                          borderRadius: 12,
                          backgroundColor: active() ? palette().accentSoft : 'transparent',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Image
                          src={tab.icon}
                          stretch="aspectFit"
                          tintColor={active() ? palette().accent : palette().textSecondary}
                          style={{ width: 20, height: 20 }}
                        />
                      </View>
                      <Text
                        style={{
                          fontSize: 10,
                          bold: active(),
                          color: active() ? palette().accent : palette().textSecondary,
                        }}
                      >
                        {tab.label}
                      </Text>
                    </View>
                  );
                }}
              </For>
            </View>
          </View>
          );
        }}
      />

      {/* 90Hz Choreographer Trade-Filled Celebration Particle Burst */}
      <Show when={store.celebration()}>
        {(burst) => (
          <CelebrationFx
            burst={burst()}
            onDone={(id) => store.clearCelebration(id)}
          />
        )}
      </Show>

      {/* Floating Spring Toast */}
      <Show when={store.toast()}>
        {(notice) => (
          <ToastOverlay
            toast={notice()}
            palette={palette()}
            onDismiss={() => store.dismissToast()}
          />
        )}
      </Show>
    </View>
  );
}
