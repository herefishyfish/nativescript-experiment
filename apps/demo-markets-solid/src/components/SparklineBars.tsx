import { Index, createMemo } from 'solid-js';

export interface SparklineBarsProps {
  readonly values: readonly number[];
  readonly color: string;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly barCount?: number | undefined;
}

/**
 * Real native `View` mini sparkline bar chart used inside Top Movers cards (8 bars)
 * and every live watchlist row (10 bars).
 */
export function SparklineBars(props: SparklineBarsProps) {
  const width = () => props.width ?? 54;
  const height = () => props.height ?? 24;

  const heights = createMemo<number[]>(() => {
    const src = props.values;
    const count = props.barCount ?? src.length;
    if (src.length === 0 || count <= 0) return [];
    const slice = src.length > count ? src.slice(src.length - count) : src;
    let min = Infinity;
    let max = -Infinity;
    for (const v of slice) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const range = Math.max(max - min, max * 0.0005, 1e-8);
    const maxH = Math.max(8, height() - 2);
    const minH = 3;
    return slice.map((v) => {
      const norm = Math.max(0, Math.min(1, (v - min) / range));
      return Math.round(minH + norm * (maxH - minH));
    });
  });

  return (
    <ns-view
      style={{
        flexDirection: 'row',
        alignItems: 'flex-end',
        width: width(),
        height: height(),
        gap: 2,
      }}
    >
      <Index each={heights()}>
        {(barH) => (
          <ns-view
            style={{
              flexGrow: 1,
              height: barH(),
              borderRadius: 1,
              backgroundColor: props.color,
            }}
          />
        )}
      </Index>
    </ns-view>
  );
}
