import { For, Show, createEffect, createMemo, createSignal, onCleanup, untrack } from 'solid-js';
import { attachPan } from '@ns-experiment/widget-gestures';
import {
  Button,
  Slider,
  Text,
  View,
  useNsSolidHost,
  type NsSolidNode,
  type NsSolidValueEvent,
} from '@ns-experiment/solid';
import {
  formatCompactVolume,
  formatPct,
  formatTimestampLabel,
  formatUsd,
  type CandlePoint,
  type ScrubReadout,
  type Timeframe,
} from '../models/market.js';
import { SPRING_SNAPPY, animateBatch } from '../services/animations.js';
import type { ThemePalette } from '../services/theme.js';

export const CHART_TIMEFRAMES: readonly Timeframe[] = ['1H', '24H', '7D', '1M', '1Y'];

export interface ChartBarMetric {
  readonly index: number;
  readonly heightDp: number;
  readonly isBullish: boolean;
  readonly candle: CandlePoint;
}

const PLOT_HEIGHT_DP = 152;
const MIN_BAR_HEIGHT_DP = 10;
const MAX_BAR_HEIGHT_DP = 138;

export function computeChartBars(
  candles: readonly CandlePoint[],
): {
  readonly minPrice: number;
  readonly maxPrice: number;
  readonly bars: readonly ChartBarMetric[];
} {
  if (candles.length === 0) {
    return { minPrice: 0, maxPrice: 0, bars: [] };
  }
  let minPrice = Infinity;
  let maxPrice = -Infinity;
  for (const c of candles) {
    if (c.low < minPrice) minPrice = c.low;
    if (c.high > maxPrice) maxPrice = c.high;
  }
  const range = Math.max(maxPrice - minPrice, maxPrice * 0.0001, 1e-8);
  const bars: ChartBarMetric[] = candles.map((candle, index) => {
    const norm = Math.max(0, Math.min(1, (candle.close - minPrice) / range));
    const heightDp = Math.round(
      MIN_BAR_HEIGHT_DP + norm * (MAX_BAR_HEIGHT_DP - MIN_BAR_HEIGHT_DP),
    );
    return {
      index,
      heightDp,
      isBullish: candle.close >= candle.open,
      candle,
    };
  });
  return { minPrice, maxPrice, bars };
}

export interface PriceChartViewProps {
  readonly symbol: string;
  readonly candles: readonly CandlePoint[];
  readonly timeframe: Timeframe;
  readonly palette: ThemePalette;
  readonly onTimeframeChange: (tf: Timeframe) => void;
  readonly onScrubChange?: ((readout: ScrubReadout | null) => void) | undefined;
}

/**
 * 40-candle native `View` (0xA0) bar chart with timeframe switcher (`1H`/`24H`/`7D`/`1M`/`1Y`),
 * staggered 90Hz Choreographer spring wave animation on timeframe switches,
 * real native `0xA8` Pan gesture scrubbing across candles, native `Slider` (0xAC)
 * scrubbing, and direct `onTap` bar selection.
 */
export function PriceChartView(props: PriceChartViewProps) {
  const host = useNsSolidHost();
  const [scrubIndex, setScrubIndex] = createSignal<number | null>(null);
  let barsContainerNode: NsSolidNode | null = null;
  const barFillNodes: (NsSolidNode | null)[] = [];

  const chartData = createMemo(() => computeChartBars(props.candles));
  const maxIndex = createMemo(() => Math.max(0, props.candles.length - 1));

  const activeIndex = createMemo<number>(() => {
    const idx = scrubIndex();
    const max = maxIndex();
    if (idx === null) return max;
    return Math.min(max, Math.max(0, idx));
  });

  const activeCandle = createMemo<CandlePoint | null>(() => {
    const list = props.candles;
    if (list.length === 0) return null;
    return list[activeIndex()] ?? list[list.length - 1] ?? null;
  });

  const openCandle = createMemo<CandlePoint | null>(() => props.candles[0] ?? null);

  const activeDeltaPct = createMemo<number>(() => {
    const first = openCandle();
    const cur = activeCandle();
    if (!first || !cur || first.open <= 0) return 0;
    return ((cur.close - first.open) / first.open) * 100;
  });

  const isPositive = createMemo(() => activeDeltaPct() >= 0);

  // Staggered 90Hz Choreographer spring wave whenever timeframe or symbol changes
  // (untrack chartData so live market price ticks don't collapse and re-animate all 40 bars)
  createEffect(() => {
    void props.timeframe;
    void props.symbol;
    const count = untrack(() => chartData().bars.length);
    if (!host || count === 0) return;

    const entries = [];
    for (let i = 0; i < count; i++) {
      const node = barFillNodes[i];
      if (!node) continue;
      entries.push({
        node,
        spec: {
          ...SPRING_SNAPPY,
          delayMs: Math.min(260, i * 6),
          fill: 'both' as const,
          from: { scaleY: 0.25, translateY: 16, opacity: 0.35 },
          to: { scaleY: 1, translateY: 0, opacity: 1 },
        },
      });
    }
    const handles = animateBatch(host, entries);
    onCleanup(() => {
      for (const h of handles) h.cancel({ commit: true });
      host.kernel.flush();
    });
  });

  const selectIndex = (rawIdx: number): void => {
    const list = props.candles;
    if (list.length === 0) return;
    const clamped = Math.min(list.length - 1, Math.max(0, Math.round(rawIdx)));
    setScrubIndex(clamped);
    const candle = list[clamped]!;
    const first = list[0]!;
    const deltaPct = first.open > 0 ? ((candle.close - first.open) / first.open) * 100 : 0;
    const normalizedX = list.length > 1 ? clamped / (list.length - 1) : 1;
    props.onScrubChange?.({ index: clamped, candle, deltaPct, normalizedX });
  };

  const resetScrub = (): void => {
    setScrubIndex(null);
    props.onScrubChange?.(null);
  };

  const handleSliderChange = (ev: NsSolidValueEvent<number>): void => {
    const val = Number(ev?.value ?? maxIndex());
    if (Number.isFinite(val)) {
      selectIndex(val);
    }
  };

  // Attach native 0xA8 Pan gesture directly on the 40-candle plot area for live finger scrubbing
  createEffect(() => {
    const plotNode = barsContainerNode;
    if (!host || !plotNode) return;
    const disposePan = attachPan(host, plotNode.id, (ev) => {
      const count = props.candles.length;
      if (count <= 1) return;
      const rect = host.getRect(plotNode.id);
      const plotWidth = rect.width > 20 ? rect.width : 340;
      const innerWidth = Math.max(1, plotWidth - 12);
      const normX = Math.max(0, Math.min(1, (ev.x - 6) / innerWidth));
      selectIndex(Math.round(normX * (count - 1)));
    });
    if (host.platform !== 'headless') {
      host.flush(false);
    }
    onCleanup(() => {
      disposePan();
      if (host.platform !== 'headless') {
        host.flush(false);
      }
    });
  });

  return (
    <View
      testID="price-chart-card"
      style={{
        flexDirection: 'column',
        backgroundColor: props.palette.surface,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: props.palette.border,
        boxShadow: '0 4px 14px rgba(0, 0, 0, 0.28)',
        padding: 14,
        gap: 10,
      }}
    >
      {/* Scrub / Live Price Inspection Readout */}
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <View style={{ flexDirection: 'column', gap: 2 }}>
          <Text
            testID="chart-scrub-price"
            style={{ fontSize: 22, bold: true, color: props.palette.textPrimary }}
          >
            {activeCandle() ? formatUsd(activeCandle()!.close) : '$0.00'}
          </Text>
          <Text
            testID="chart-scrub-timestamp"
            style={{ fontSize: 11, color: props.palette.textSecondary }}
          >
            {scrubIndex() !== null && activeCandle()
              ? `Scrub #${activeIndex() + 1}/${props.candles.length}: ${formatTimestampLabel(activeCandle()!.timestamp)}`
              : activeCandle()
                ? `${props.timeframe} Close · ${formatTimestampLabel(activeCandle()!.timestamp)}`
                : 'No data'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View
            style={{
              paddingLeft: 10,
              paddingRight: 10,
              paddingTop: 5,
              paddingBottom: 5,
              borderRadius: 8,
              backgroundColor: isPositive() ? props.palette.bullSoft : props.palette.bearSoft,
            }}
          >
            <Text
              testID="chart-scrub-delta"
              style={{
                fontSize: 13,
                bold: true,
                color: isPositive() ? props.palette.bull : props.palette.bear,
              }}
            >
              {formatPct(activeDeltaPct())}
            </Text>
          </View>
          <Show when={scrubIndex() !== null}>
            <Button
              testID="chart-scrub-reset"
              style={{
                height: 28,
                paddingLeft: 10,
                paddingRight: 10,
                borderRadius: 8,
                backgroundColor: props.palette.accentSoft,
                color: props.palette.accent,
                fontSize: 11,
                bold: true,
              }}
              onTap={resetScrub}
            >
              Live
            </Button>
          </Show>
        </View>
      </View>

      {/* Timeframe Switcher (1H, 24H, 7D, 1M, 1Y) */}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <For each={CHART_TIMEFRAMES}>
          {(tf) => {
            const active = () => props.timeframe === tf;
            return (
              <View
                testID={`tf-btn-${tf}`}
                onTap={() => {
                  setScrubIndex(null);
                  props.onTimeframeChange(tf);
                }}
                style={{
                  flexGrow: 1,
                  height: 30,
                  borderRadius: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active() ? props.palette.accentSoft : props.palette.surfaceElevated,
                  borderWidth: 1,
                  borderColor: active() ? props.palette.accent : props.palette.borderSubtle,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    bold: active(),
                    color: active() ? props.palette.accent : props.palette.textSecondary,
                  }}
                >
                  {tf}
                </Text>
              </View>
            );
          }}
        </For>
      </View>

      {/* Native View 40-Candle Bar Plot Area (0xA8 Pan Scrubbable) */}
      <ns-view
        testID="price-chart-bars"
        ref={(el: NsSolidNode) => (barsContainerNode = el)}
        style={{
          flexDirection: 'row',
          alignItems: 'flex-end',
          height: PLOT_HEIGHT_DP,
          backgroundColor: props.palette.surfaceInput,
          borderRadius: 10,
          padding: 6,
          gap: 2,
        }}
        aria-label={`${props.symbol} historical price bar chart`}
      >
        <For each={chartData().bars}>
          {(bar) => (
            <ns-view
              testID={`chart-bar-${bar.index}`}
              onTap={() => selectIndex(bar.index)}
              style={{
                flexGrow: 1,
                height: MAX_BAR_HEIGHT_DP,
                flexDirection: 'column',
                justifyContent: 'flex-end',
                alignItems: 'stretch',
              }}
            >
              <ns-view
                testID={`chart-bar-fill-${bar.index}`}
                ref={(el: NsSolidNode) => {
                  barFillNodes[bar.index] = el;
                }}
                style={{
                  height: bar.heightDp,
                  borderRadius: 2,
                  backgroundColor:
                    scrubIndex() === bar.index
                      ? props.palette.accent
                      : bar.isBullish
                        ? props.palette.bull
                        : props.palette.bear,
                }}
              />
            </ns-view>
          )}
        </For>
      </ns-view>

      {/* Native Slider Time Scrubber (0xAC) */}
      <View style={{ flexDirection: 'column', gap: 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 10, color: props.palette.textSecondary }}>
            Drag Chart or Slider to Scrub
          </Text>
          <Text
            testID="chart-scrub-index-label"
            style={{ fontSize: 10, bold: true, color: props.palette.accent }}
          >
            {`Bar ${activeIndex() + 1} / ${props.candles.length}`}
          </Text>
        </View>
        <Slider
          testID="chart-scrub-slider"
          minValue={0}
          maxValue={Math.max(1, maxIndex())}
          step={1}
          value={activeIndex()}
          onValueChange={handleSliderChange}
          color={props.palette.accent}
          aria-label="Scrub historical candle timeline"
        />
      </View>

      {/* Clean 2-Row OHLCV & Range Footer */}
      <View style={{ flexDirection: 'column', gap: 4 }}>
        <View
          style={{
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <Text testID="chart-range-low" style={{ fontSize: 11, color: props.palette.textSecondary }}>
            {`Low ${formatUsd(chartData().minPrice)}`}
          </Text>
          <Text testID="chart-range-high" style={{ fontSize: 11, color: props.palette.textSecondary }}>
            {`High ${formatUsd(chartData().maxPrice)}`}
          </Text>
        </View>
        <Text
          testID="chart-ohlc-summary"
          style={{ fontSize: 11, color: props.palette.textPrimary, textAlign: 'center' }}
        >
          {activeCandle()
            ? `O ${formatUsd(activeCandle()!.open)} · H ${formatUsd(activeCandle()!.high)} · L ${formatUsd(activeCandle()!.low)} · V ${formatCompactVolume(activeCandle()!.volume)}`
            : ''}
        </Text>
      </View>
    </View>
  );
}
