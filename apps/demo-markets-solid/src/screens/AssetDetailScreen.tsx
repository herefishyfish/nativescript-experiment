import { For, Show, createEffect, createMemo, onCleanup } from 'solid-js';
import { attachDoubleTap } from '@ns-experiment/widget-gestures';
import {
  Image,
  Scroll,
  Text,
  View,
  useNsSolidHost,
  useOptionalNavigation,
  type NsSolidNode,
} from '@ns-experiment/solid';
import {
  formatCompactSupply,
  formatCompactVolume,
  formatPct,
  formatUsd,
  type ScrubReadout,
} from '../models/market.js';
import { SPRING_BOUNCY, animateNode } from '../services/animations.js';
import { generateOrderbookSnapshot } from '../services/catalog.js';
import type { MarketStore } from '../services/market-store.js';
import { CoinBadge } from '../components/CoinBadge.js';
import { PriceChartView } from '../components/PriceChartView.js';

export interface AssetDetailScreenProps {
  readonly symbol: string;
  readonly store: MarketStore;
  readonly onBack?: (() => void) | undefined;
  readonly onScrubChange?: ((readout: ScrubReadout | null) => void) | undefined;
}

export function AssetDetailScreen(props: AssetDetailScreenProps) {
  const host = useNsSolidHost();
  const nav = useOptionalNavigation<{ symbol?: string }>();
  let heroHeaderNode: NsSolidNode | null = null;
  let starNode: NsSolidNode | null = null;

  const palette = () => props.store.palette();
  const asset = () => props.store.assets[props.symbol];
  const candles = () => props.store.getCandles(props.symbol, props.store.timeframe());
  const holding = () => props.store.getHoldingPnl(props.symbol);
  const starred = () => props.store.isStarred(props.symbol);

  const orderbook = createMemo(() => {
    const a = asset();
    if (!a) return generateOrderbookSnapshot(props.symbol, 100, 50, 0);
    return generateOrderbookSnapshot(a.symbol, a.price, a.bidDepthPct, a.tickSeq);
  });

  const relatedSymbols = createMemo(() => {
    const cur = asset();
    const bucket = cur?.categoryBucket;
    const peers: string[] = [];
    for (const sym of props.store.allSymbols) {
      if (sym === props.symbol) continue;
      if (!bucket || props.store.assets[sym]?.categoryBucket === bucket) {
        peers.push(sym);
        if (peers.length >= 6) break;
      }
    }
    return peers;
  });

  const handleBack = (): void => {
    if (nav && nav.canGoBack()) {
      nav.pop();
    } else {
      props.onBack?.();
    }
  };

  const handleToggleStar = (withCelebration = false): void => {
    const added = props.store.toggleStar(props.symbol);
    animateNode(host, starNode, {
      ...SPRING_BOUNCY,
      fill: 'forwards',
      from: { scaleX: 0.65, scaleY: 0.65, rotate: -18 },
      to: { scaleX: 1, scaleY: 1, rotate: 0 },
    });
    if (withCelebration) {
      props.store.triggerCelebration(added ? 'buy' : 'sell', props.symbol);
    }
  };

  // Attach native 0xA8 Double-Tap recognizer on the hero header to toggle Star with CelebrationFx
  createEffect(() => {
    const hero = heroHeaderNode;
    if (!host || !hero) return;
    const disposeDoubleTap = attachDoubleTap(host, hero.id, () => {
      handleToggleStar(true);
    });
    if (host.isNativeNapiBackend || host.androidRuntime) {
      host.flush(false);
    }
    onCleanup(() => {
      disposeDoubleTap();
      if (host.isNativeNapiBackend || host.androidRuntime) {
        host.flush(false);
      }
    });
  });

  return (
    <View
      testID="asset-detail-screen"
      style={{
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
      {/* Top Header Bar (0xA8 double-tap to Star with CelebrationFx) */}
      <View
        testID="detail-hero-header"
        ref={(el: NsSolidNode) => (heroHeaderNode = el)}
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexShrink: 0,
          paddingLeft: 14,
          paddingRight: 14,
          paddingTop: 12,
          paddingBottom: 10,
          borderColor: palette().borderSubtle,
          borderWidth: 1,
          backgroundColor: palette().surface,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            testID="detail-back-btn"
            onTap={handleBack}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: palette().surfaceElevated,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Image
              src="res://ic_back"
              stretch="aspectFit"
              tintColor={palette().textPrimary}
              style={{ width: 20, height: 20 }}
            />
          </View>
          <CoinBadge
            symbol={props.symbol}
            iconUrl={asset()?.iconUrl ?? ''}
            brandColor={asset()?.brandColor ?? palette().accent}
            size={36}
          />
          <View style={{ flexDirection: 'column', gap: 1 }}>
            <Text testID="detail-symbol" style={{ fontSize: 16, bold: true, color: palette().textPrimary }}>
              {asset()?.pair ?? props.symbol}
            </Text>
            <Text style={{ fontSize: 11, color: palette().textSecondary }}>
              {`${asset()?.name ?? ''} · ${asset()?.category ?? ''}`}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 1 }}>
            <Text testID="detail-live-price" style={{ fontSize: 15, bold: true, color: palette().textPrimary }}>
              {formatUsd(asset()?.price ?? 0)}
            </Text>
            <Text
              testID="detail-live-change"
              style={{
                fontSize: 11,
                bold: true,
                color: (asset()?.change24hPct ?? 0) >= 0 ? palette().bull : palette().bear,
              }}
            >
              {formatPct(asset()?.change24hPct ?? 0)}
            </Text>
          </View>

          <View
            testID="detail-star-btn"
            ref={(el: NsSolidNode) => (starNode = el)}
            onTap={() => handleToggleStar(false)}
            style={{
              width: 36,
              height: 36,
              borderRadius: 18,
              backgroundColor: starred() ? palette().goldSoft : palette().surfaceElevated,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Image
              src={starred() ? 'res://ic_star_filled' : 'res://ic_star'}
              stretch="aspectFit"
              tintColor={starred() ? palette().gold : palette().textSecondary}
              style={{ width: 20, height: 20 }}
            />
          </View>
        </View>
      </View>

      {/* Scrollable Body */}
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
            paddingBottom: 24,
          }}
        >
          {/* 40-Candle Interactive Bar Chart + Timeframes + Staggered Wave + Slider */}
          <PriceChartView
            symbol={props.symbol}
            candles={candles()}
            timeframe={props.store.timeframe()}
            palette={palette()}
            onTimeframeChange={(tf) => props.store.setTimeframe(tf)}
            onScrubChange={props.onScrubChange}
          />

          {/* Your Position Card (when held) */}
          <Show when={holding().quantity > 0}>
            <View
              testID="detail-position-card"
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                backgroundColor: palette().surface,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: palette().border,
                boxShadow: '0 3px 10px rgba(0, 0, 0, 0.24)',
                padding: 14,
              }}
            >
              <View style={{ flexDirection: 'column', gap: 2 }}>
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                  Your Position
                </Text>
                <Text testID="detail-holding-value" style={{ fontSize: 16, bold: true, color: palette().textPrimary }}>
                  {`${holding().quantity.toFixed(4)} ${props.symbol}`}
                </Text>
                <Text style={{ fontSize: 11, color: palette().textSecondary }}>
                  {`Avg Entry ${formatUsd(holding().avgEntryPrice)}`}
                </Text>
              </View>
              <View style={{ flexDirection: 'column', alignItems: 'flex-end', gap: 3 }}>
                <Text style={{ fontSize: 16, bold: true, color: palette().textPrimary }}>
                  {formatUsd(holding().marketValue)}
                </Text>
                <View
                  style={{
                    paddingLeft: 8,
                    paddingRight: 8,
                    paddingTop: 3,
                    paddingBottom: 3,
                    borderRadius: 6,
                    backgroundColor: holding().pnlUsd >= 0 ? palette().bullSoft : palette().bearSoft,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 11,
                      bold: true,
                      color: holding().pnlUsd >= 0 ? palette().bull : palette().bear,
                    }}
                  >
                    {`${formatUsd(holding().pnlUsd)} (${formatPct(holding().pnlPct)})`}
                  </Text>
                </View>
              </View>
            </View>
          </Show>

          {/* Live Bid / Ask Orderbook Depth Card */}
          <View
            testID="detail-orderbook-card"
            style={{
              flexDirection: 'column',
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
              <Text style={{ fontSize: 14, bold: true, color: palette().textPrimary }}>
                Live Orderbook Depth
              </Text>
              <Text testID="detail-orderbook-spread" style={{ fontSize: 11, color: palette().accent, bold: true }}>
                {`Spread ${formatUsd(orderbook().spreadUsd)} (${orderbook().spreadPct.toFixed(3)}%)`}
              </Text>
            </View>

            {/* Aggregate Pressure Bar */}
            <View
              style={{
                flexDirection: 'row',
                height: 6,
                borderRadius: 3,
                backgroundColor: palette().bear,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: `${asset()?.bidDepthPct ?? 50}%`,
                  height: 6,
                  backgroundColor: palette().bull,
                }}
              />
            </View>

            {/* Side-by-Side Bids (Mint) & Asks (Coral) */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {/* Bids Column */}
              <View style={{ flexGrow: 1, flexDirection: 'column', gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 10, bold: true, color: palette().bull }}>
                    {`BIDS ${asset()?.bidDepthPct ?? 50}%`}
                  </Text>
                  <Text style={{ fontSize: 10, color: palette().textMuted }}>Price</Text>
                </View>
                <For each={orderbook().bids}>
                  {(lvl) => (
                    <View
                      style={{
                        position: 'relative',
                        height: 22,
                        borderRadius: 4,
                        backgroundColor: palette().surfaceInput,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingLeft: 6,
                        paddingRight: 6,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          position: 'absolute',
                          right: 0,
                          top: 0,
                          bottom: 0,
                          width: `${lvl.depthPct}%`,
                          backgroundColor: palette().bullSoft,
                        }}
                      />
                      <Text style={{ fontSize: 10, color: palette().textSecondary }}>
                        {lvl.size >= 100 ? lvl.size.toFixed(0) : lvl.size.toFixed(2)}
                      </Text>
                      <Text style={{ fontSize: 11, bold: true, color: palette().bull }}>
                        {formatUsd(lvl.price)}
                      </Text>
                    </View>
                  )}
                </For>
              </View>

              {/* Asks Column */}
              <View style={{ flexGrow: 1, flexDirection: 'column', gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ fontSize: 10, color: palette().textMuted }}>Price</Text>
                  <Text style={{ fontSize: 10, bold: true, color: palette().bear }}>
                    {`ASKS ${asset()?.askDepthPct ?? 50}%`}
                  </Text>
                </View>
                <For each={orderbook().asks}>
                  {(lvl) => (
                    <View
                      style={{
                        position: 'relative',
                        height: 22,
                        borderRadius: 4,
                        backgroundColor: palette().surfaceInput,
                        flexDirection: 'row',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        paddingLeft: 6,
                        paddingRight: 6,
                        overflow: 'hidden',
                      }}
                    >
                      <View
                        style={{
                          position: 'absolute',
                          left: 0,
                          top: 0,
                          bottom: 0,
                          width: `${lvl.depthPct}%`,
                          backgroundColor: palette().bearSoft,
                        }}
                      />
                      <Text style={{ fontSize: 11, bold: true, color: palette().bear }}>
                        {formatUsd(lvl.price)}
                      </Text>
                      <Text style={{ fontSize: 10, color: palette().textSecondary }}>
                        {lvl.size >= 100 ? lvl.size.toFixed(0) : lvl.size.toFixed(2)}
                      </Text>
                    </View>
                  )}
                </For>
              </View>
            </View>
          </View>

          {/* Market Stats 2x2 Grid */}
          <View
            testID="detail-stats-grid"
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 8,
            }}
          >
            <View
              style={{
                flexDirection: 'column',
                backgroundColor: palette().surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: palette().border,
                padding: 12,
                gap: 3,
              }}
            >
              <Text style={{ fontSize: 10, color: palette().textSecondary }}>Market Cap</Text>
              <Text style={{ fontSize: 14, bold: true, color: palette().textPrimary }}>
                {formatCompactVolume(asset()?.marketCapUsd ?? 0)}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'column',
                backgroundColor: palette().surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: palette().border,
                padding: 12,
                gap: 3,
              }}
            >
              <Text style={{ fontSize: 10, color: palette().textSecondary }}>24h Volume</Text>
              <Text style={{ fontSize: 14, bold: true, color: palette().textPrimary }}>
                {formatCompactVolume(asset()?.volume24h ?? 0)}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'column',
                backgroundColor: palette().surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: palette().border,
                padding: 12,
                gap: 3,
              }}
            >
              <Text style={{ fontSize: 10, color: palette().textSecondary }}>24h High / Low</Text>
              <Text style={{ fontSize: 12, bold: true, color: palette().textPrimary }}>
                {`${formatUsd(asset()?.high24h ?? 0)} / ${formatUsd(asset()?.low24h ?? 0)}`}
              </Text>
            </View>
            <View
              style={{
                flexDirection: 'column',
                backgroundColor: palette().surface,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: palette().border,
                padding: 12,
                gap: 3,
              }}
            >
              <Text style={{ fontSize: 10, color: palette().textSecondary }}>Circulating Supply</Text>
              <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                {formatCompactSupply(asset()?.circulatingSupply ?? 0, props.symbol)}
              </Text>
            </View>
          </View>

          {/* Related Pairs — Multi-Level Stack Push Drill-Down */}
          <Show when={relatedSymbols().length > 0}>
            <View
              testID={`detail-related-section-${props.symbol}`}
              style={{
                flexDirection: 'column',
                flexShrink: 0,
                gap: 8,
              }}
            >
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ fontSize: 13, bold: true, color: palette().textPrimary }}>
                  {`Related ${asset()?.categoryBucket ?? 'Market'} Pairs`}
                </Text>
                <Show when={nav && nav.depth() > 2}>
                  <View
                    testID="detail-pop-root-btn"
                    onTap={() => nav?.popToRoot()}
                    style={{
                      paddingLeft: 8,
                      paddingRight: 8,
                      paddingTop: 3,
                      paddingBottom: 3,
                      borderRadius: 8,
                      backgroundColor: palette().accentSoft,
                      borderWidth: 1,
                      borderColor: palette().accent,
                    }}
                  >
                    <Text style={{ fontSize: 10, bold: true, color: palette().accent }}>
                      Back to Markets
                    </Text>
                  </View>
                </Show>
              </View>
              <Scroll
                orientation="horizontal"
                style={{
                  width: '100%',
                  minWidth: 0,
                  height: 50,
                  flexDirection: 'row',
                  flexShrink: 0,
                  overflowX: 'scroll',
                  overflowY: 'hidden',
                }}
              >
                <View style={{ flexDirection: 'row', flexShrink: 0, gap: 8 }}>
                  <For each={relatedSymbols()}>
                    {(peerSym) => {
                      const peer = () => props.store.assets[peerSym]!;
                      const up = () => peer().change24hPct >= 0;
                      return (
                        <View
                          testID={`related-pair-${peerSym}`}
                          onTap={() =>
                            nav?.push('asset-detail', { symbol: peerSym }, { transition: 'shared-axis-x' })
                          }
                          style={{
                            height: 44,
                            flexShrink: 0,
                            paddingLeft: 8,
                            paddingRight: 12,
                            borderRadius: 12,
                            backgroundColor: palette().surface,
                            borderWidth: 1,
                            borderColor: palette().border,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <CoinBadge
                            symbol={peerSym}
                            iconUrl={peer().iconUrl}
                            brandColor={peer().brandColor}
                            size={24}
                          />
                          <View style={{ flexDirection: 'column', gap: 1 }}>
                            <Text style={{ fontSize: 12, bold: true, color: palette().textPrimary }}>
                              {peerSym}
                            </Text>
                            <Text
                              style={{
                                fontSize: 10,
                                bold: true,
                                color: up() ? palette().bull : palette().bear,
                              }}
                            >
                              {formatPct(peer().change24hPct)}
                            </Text>
                          </View>
                        </View>
                      );
                    }}
                  </For>
                </View>
              </Scroll>
            </View>
          </Show>
        </View>
      </Scroll>

      {/* Sticky Bottom Buy / Sell CTA Bar */}
      <View
        testID="detail-sticky-cta"
        style={{
          flexDirection: 'row',
          flexShrink: 0,
          gap: 10,
          paddingLeft: 14,
          paddingRight: 14,
          paddingTop: 10,
          paddingBottom: 18,
          backgroundColor: palette().tabBarBg,
          borderWidth: 1,
          borderColor: palette().border,
        }}
      >
        <View
          testID="detail-open-buy"
          onTap={() => props.store.openOrderSheet(props.symbol, 'buy')}
          style={{
            flexGrow: 1,
            height: 46,
            borderRadius: 12,
            backgroundColor: palette().bull,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 15, bold: true, color: '#07090E' }}>
            {`Buy ${props.symbol}`}
          </Text>
        </View>
        <View
          testID="detail-open-sell"
          onTap={() => props.store.openOrderSheet(props.symbol, 'sell')}
          style={{
            flexGrow: 1,
            height: 46,
            borderRadius: 12,
            backgroundColor: palette().bear,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text style={{ fontSize: 15, bold: true, color: '#FFFFFF' }}>
            {`Sell ${props.symbol}`}
          </Text>
        </View>
      </View>
    </View>
  );
}
