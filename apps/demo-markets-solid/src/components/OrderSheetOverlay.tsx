import {
  Image,
  Scroll,
  Text,
  View,
} from '@ns-experiment/solid';
import { formatUsd, type TradeSide } from '../models/market.js';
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
 * Full-screen opaque modal Order Sheet screen pushed onto `<NavigationStack>`
 * with `transition: 'modal'` (90Hz Choreographer `translateY` spring + native
 * hardware-back dismissal via `NavBackCoordinator`).
 */
export function OrderSheetOverlay(props: OrderSheetOverlayProps) {
  const asset = () => props.store.assets[props.symbol];

  return (
    <View
      testID="order-sheet-backdrop"
      style={{
        flexDirection: 'column',
        width: '100%',
        height: '100%',
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        minHeight: 0,
        overflow: 'hidden',
        backgroundColor: props.palette.canvas,
      }}
    >
      {/* Modal Header Bar */}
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
          backgroundColor: props.palette.surface,
          borderWidth: 1,
          borderColor: props.palette.borderSubtle,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <CoinBadge
            symbol={props.symbol}
            iconUrl={asset()?.iconUrl ?? ''}
            brandColor={asset()?.brandColor ?? props.palette.accent}
            size={36}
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
          onTap={props.onClose}
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: props.palette.surfaceElevated,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Image
            src="res://ic_close"
            stretch="aspectFit"
            tintColor={props.palette.textPrimary}
            style={{ width: 18, height: 18 }}
          />
        </View>
      </View>

      {/* Scrollable Modal Order Ticket Body */}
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
            paddingBottom: 28,
            gap: 12,
          }}
        >
          <View
            testID="order-sheet-panel"
            style={{
              width: '100%',
              flexDirection: 'column',
              flexShrink: 0,
              backgroundColor: props.palette.mode === 'light' ? '#FFFFFF' : '#111827',
              borderRadius: 18,
              borderWidth: 1,
              borderColor: props.palette.border,
              boxShadow: '0 6px 18px rgba(0, 0, 0, 0.36)',
              padding: 16,
              gap: 12,
            }}
          >
            <PositionCalculator
              symbol={props.symbol}
              store={props.store}
              palette={props.palette}
              initialSide={props.side}
              onTradeSuccess={props.onClose}
            />
          </View>
        </View>
      </Scroll>
    </View>
  );
}
