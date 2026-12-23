import { createEffect, onCleanup } from 'solid-js';
import {
  Image,
  Text,
  View,
  useNsSolidHost,
  type NsSolidNode,
} from '@ns-experiment/solid';
import { formatUsd, type TradeSide } from '../models/market.js';
import { SPRING_SHEET, animateBatch } from '../services/animations.js';
import type { MarketStore } from '../services/market-store.js';
import type { ThemePalette } from '../services/theme.js';
import { CoinBadge } from './CoinBadge.js';
import { PositionCalculator } from './PositionCalculator.js';

export interface OrderSheetOverlayProps {
  readonly symbol: string;
  readonly side: TradeSide;
  readonly store: MarketStore;
  readonly palette: ThemePalette;
  readonly onClose: () => void;
}

/**
 * Spring-animated bottom Order Sheet (`SPRING_SHEET` over fading dim backdrop)
 * driven by 90Hz native Choreographer `"NSA1"` slabs.
 */
export function OrderSheetOverlay(props: OrderSheetOverlayProps) {
  const host = useNsSolidHost();
  let backdropNode: NsSolidNode | null = null;
  let sheetNode: NsSolidNode | null = null;
  let closing = false;

  const asset = () => props.store.assets[props.symbol];

  createEffect(() => {
    void props.symbol;
    if (!host) return;
    const handles = animateBatch(host, [
      {
        node: backdropNode,
        spec: {
          kind: 'timing',
          durationMs: 180,
          curve: 'easeOut',
          fill: 'forwards',
          from: { opacity: 0 },
          to: { opacity: 1 },
        },
      },
      {
        node: sheetNode,
        spec: {
          ...SPRING_SHEET,
          fill: 'forwards',
          from: { translateY: 340, scaleX: 0.96, scaleY: 0.96 },
          to: { translateY: 0, scaleX: 1, scaleY: 1 },
        },
      },
    ]);
    onCleanup(() => {
      for (const h of handles) h.cancel({ commit: true });
      host.kernel.flush();
    });
  });

  const dismiss = (): void => {
    if (closing) return;
    closing = true;
    if (!host) {
      props.onClose();
      return;
    }
    animateBatch(host, [
      {
        node: backdropNode,
        spec: {
          kind: 'timing',
          durationMs: 150,
          curve: 'easeIn',
          fill: 'forwards',
          from: { opacity: 1 },
          to: { opacity: 0 },
        },
      },
      {
        node: sheetNode,
        spec: {
          kind: 'timing',
          durationMs: 150,
          curve: 'easeIn',
          fill: 'forwards',
          from: { translateY: 0 },
          to: { translateY: 340 },
        },
      },
    ]);
    setTimeout(() => props.onClose(), 155);
  };

  return (
    <View
      testID="order-sheet-backdrop"
      ref={(el: NsSolidNode) => (backdropNode = el)}
      onTap={dismiss}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        right: 0,
        bottom: 0,
        backgroundColor: props.palette.backdrop,
        justifyContent: 'flex-end',
      }}
    >
      <View
        testID="order-sheet-panel"
        ref={(el: NsSolidNode) => (sheetNode = el)}
        onTap={() => {}}
        style={{
          width: '100%',
          backgroundColor: props.palette.surface,
          borderRadius: 22,
          borderWidth: 1,
          borderColor: props.palette.border,
          paddingTop: 10,
          paddingBottom: 24,
          paddingLeft: 16,
          paddingRight: 16,
          gap: 12,
        }}
      >
        {/* Drag Handle */}
        <View
          style={{
            width: 38,
            height: 4,
            borderRadius: 2,
            backgroundColor: props.palette.border,
            alignSelf: 'center',
          }}
        />

        {/* Sheet Header */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CoinBadge
              symbol={props.symbol}
              iconUrl={asset()?.iconUrl ?? ''}
              brandColor={asset()?.brandColor ?? props.palette.accent}
              size={34}
            />
            <View style={{ flexDirection: 'column', gap: 1 }}>
              <Text style={{ fontSize: 16, bold: true, color: props.palette.textPrimary }}>
                {`${asset()?.name ?? props.symbol} (${props.symbol})`}
              </Text>
              <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>
                {`Spot ${formatUsd(asset()?.price ?? 0)}`}
              </Text>
            </View>
          </View>

          <View
            testID="order-sheet-close"
            onTap={dismiss}
            style={{
              width: 34,
              height: 34,
              borderRadius: 17,
              backgroundColor: props.palette.surfaceElevated,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Image
              src="res://ic_close"
              stretch="aspectFit"
              tintColor={props.palette.textSecondary}
              style={{ width: 18, height: 18 }}
            />
          </View>
        </View>

        <PositionCalculator
          symbol={props.symbol}
          store={props.store}
          palette={props.palette}
          initialSide={props.side}
          onTradeSuccess={() => {
            props.onClose();
          }}
        />
      </View>
    </View>
  );
}
