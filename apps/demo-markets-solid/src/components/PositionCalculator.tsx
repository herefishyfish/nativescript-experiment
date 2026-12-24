import { For, Show, createEffect, createMemo, createSignal, untrack } from 'solid-js';
import {
  Slider,
  Text,
  TextField,
  View,
  useNsSolidHost,
  type NsSolidValueEvent,
} from '@ns-experiment/solid';
import { formatPct, formatUsd, type TradeSide } from '../models/market.js';
import type { MarketStore, TradeResult } from '../services/market-store.js';
import type { ThemePalette } from '../services/theme.js';

const QUICK_ALLOCS: readonly { pct: number; label: string }[] = [
  { pct: 25, label: '25%' },
  { pct: 50, label: '50%' },
  { pct: 75, label: '75%' },
  { pct: 100, label: 'MAX' },
];

export interface PositionCalculatorProps {
  readonly symbol: string;
  readonly store: MarketStore;
  readonly palette: ThemePalette;
  readonly initialSide?: TradeSide | undefined;
  readonly onTradeSuccess?: ((res: TradeResult) => void) | undefined;
}

export function PositionCalculator(props: PositionCalculatorProps) {
  const host = useNsSolidHost();
  const initialSide: TradeSide = props.initialSide ?? 'buy';
  const computeDefaultNotional = (targetSide: TradeSide, pct: number): string => {
    const budget =
      targetSide === 'buy'
        ? untrack(() => props.store.cashBalance())
        : untrack(() => props.store.getHoldingPnl(props.symbol).marketValue);
    const nextUsd = (budget * pct) / 100;
    return nextUsd > 0 ? nextUsd.toFixed(2) : '0.00';
  };

  const [side, setSide] = createSignal<TradeSide>(initialSide);
  const [allocPct, setAllocPct] = createSignal<number>(25);
  const [amountText, setAmountText] = createSignal<string>(computeDefaultNotional(initialSide, 25));
  const [feedback, setFeedback] = createSignal<string>('');
  const [feedbackOk, setFeedbackOk] = createSignal<boolean>(true);
  const mountGuardUntil = Date.now() + 250;
  let userEditedInput = false;

  const asset = () => props.store.assets[props.symbol];
  const price = () => asset()?.price ?? 0;
  const holding = () => props.store.getHoldingPnl(props.symbol);

  const maxNotionalUsd = createMemo<number>(() => {
    if (side() === 'buy') {
      return props.store.cashBalance();
    }
    return holding().marketValue;
  });

  // Re-initialize default 25% notional ONLY when symbol or requested initialSide changes
  // (never clobbering user input on background price ticks).
  createEffect(() => {
    void props.symbol;
    const reqSide = props.initialSide;
    if (reqSide) {
      setSide(reqSide);
      const pct = untrack(() => allocPct());
      setAmountText(computeDefaultNotional(reqSide, pct));
    }
  });

  const parsedNotionalUsd = createMemo<number>(() => {
    const cleaned = amountText().replace(/[^0-9.]/g, '');
    const n = Number.parseFloat(cleaned);
    return Number.isFinite(n) && n > 0 ? n : 0;
  });

  const estimatedQuantity = createMemo<number>(() => {
    const p = price();
    return p > 0 ? parsedNotionalUsd() / p : 0;
  });

  const estimatedFee = createMemo<number>(() => parsedNotionalUsd() * 0.001);

  const projectedPositionQty = createMemo<number>(() => {
    const cur = holding().quantity;
    return side() === 'buy'
      ? cur + estimatedQuantity()
      : Math.max(0, cur - estimatedQuantity());
  });

  const projectedAvgCost = createMemo<number>(() => {
    const cur = holding();
    const qty = estimatedQuantity();
    const p = price();
    if (side() === 'sell') return cur.avgEntryPrice;
    const totalQty = cur.quantity + qty;
    if (totalQty <= 0) return p;
    return (cur.quantity * cur.avgEntryPrice + qty * p) / totalQty;
  });

  const applyAllocation = (pct: number): void => {
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    setAllocPct(clamped);
    const nextUsd = (maxNotionalUsd() * clamped) / 100;
    setAmountText(nextUsd.toFixed(2));
  };

  const switchSide = (next: TradeSide): void => {
    setSide(next);
    const budget = next === 'buy' ? props.store.cashBalance() : holding().marketValue;
    const nextUsd = (budget * allocPct()) / 100;
    setAmountText(nextUsd > 0 ? nextUsd.toFixed(2) : '0.00');
    setFeedback('');
  };

  const handleAmountChange = (ev: NsSolidValueEvent<string>): void => {
    const raw = String(ev?.value ?? ev?.text ?? '');
    // Guard against native Android EditText firing an initial empty "" textChange echo
    // when setInputType(decimal) runs during mount before the initial text value settles.
    const isNativeHost = Boolean(host && (host.isNativeNapiBackend || host.androidRuntime));
    if (
      raw.length === 0 &&
      !userEditedInput &&
      isNativeHost &&
      Date.now() < mountGuardUntil &&
      untrack(() => amountText()).length > 0
    ) {
      return;
    }
    userEditedInput = true;
    setAmountText(raw);
    const parsed = Number.parseFloat(raw.replace(/[^0-9.]/g, ''));
    const max = maxNotionalUsd();
    if (Number.isFinite(parsed) && max > 0) {
      const pct = Math.min(100, Math.max(0, Math.round((parsed / max) * 100)));
      setAllocPct(pct);
    }
  };

  const handleSliderChange = (ev: NsSolidValueEvent<number>): void => {
    const pct = Number(ev?.value ?? 0);
    if (Number.isFinite(pct)) {
      applyAllocation(pct);
    }
  };

  const handleExecute = (): void => {
    const res = props.store.executeTrade(props.symbol, side(), parsedNotionalUsd());
    setFeedbackOk(res.ok);
    setFeedback(res.message);
    if (res.ok) {
      const nextMax = side() === 'buy' ? props.store.cashBalance() : holding().marketValue;
      const nextUsd = (nextMax * allocPct()) / 100;
      setAmountText(nextUsd.toFixed(2));
      props.onTradeSuccess?.(res);
    }
  };

  return (
    <View
      testID="position-calculator"
      style={{
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* Available Balance Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ fontSize: 13, bold: true, color: props.palette.textSecondary }}>
          Order Ticket
        </Text>
        <Text testID="calc-available-label" style={{ fontSize: 12, color: props.palette.textSecondary }}>
          {side() === 'buy'
            ? `Available: ${formatUsd(props.store.cashBalance())}`
            : `Holdings: ${holding().quantity.toFixed(4)} ${props.symbol}`}
        </Text>
      </View>

      {/* Buy / Sell Segmented Pill Toggle */}
      <View
        style={{
          flexDirection: 'row',
          backgroundColor: props.palette.surfaceInput,
          borderRadius: 10,
          padding: 3,
          gap: 4,
          borderWidth: 1,
          borderColor: props.palette.border,
        }}
      >
        <View
          testID="calc-side-buy"
          onTap={() => switchSide('buy')}
          style={{
            flexGrow: 1,
            height: 36,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: side() === 'buy' ? props.palette.bull : props.palette.surfaceInput,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              bold: true,
              color: side() === 'buy' ? '#07090E' : props.palette.textSecondary,
            }}
          >
            {`Buy ${props.symbol}`}
          </Text>
        </View>
        <View
          testID="calc-side-sell"
          onTap={() => switchSide('sell')}
          style={{
            flexGrow: 1,
            height: 36,
            borderRadius: 8,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: side() === 'sell' ? props.palette.bear : props.palette.surfaceInput,
          }}
        >
          <Text
            style={{
              fontSize: 13,
              bold: true,
              color: side() === 'sell' ? '#FFFFFF' : props.palette.textSecondary,
            }}
          >
            {`Sell ${props.symbol}`}
          </Text>
        </View>
      </View>

      {/* Numeric Decimal TextField */}
      <View style={{ flexDirection: 'column', gap: 5 }}>
        <Text style={{ fontSize: 11, color: props.palette.textSecondary }}>
          Order Notional (USD)
        </Text>
        <TextField
          testID="calc-amount-input"
          value={amountText()}
          keyboardType="decimal"
          placeholder="0.00"
          onTextChange={handleAmountChange}
          onReturn={handleExecute}
          style={{
            height: 44,
            paddingLeft: 12,
            paddingRight: 12,
            backgroundColor: props.palette.surfaceInput,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: props.palette.border,
            color: props.palette.textPrimary,
            fontSize: 17,
          }}
          aria-label="Order amount in USD"
        />
      </View>

      {/* Quick Allocation Chips (25% / 50% / 75% / MAX) */}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <For each={QUICK_ALLOCS}>
          {(chip) => {
            const active = () => Math.round(allocPct()) === chip.pct;
            return (
              <View
                testID={`calc-chip-${chip.pct}`}
                onTap={() => applyAllocation(chip.pct)}
                style={{
                  flexGrow: 1,
                  height: 30,
                  borderRadius: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: active()
                    ? props.palette.accentSoft
                    : props.palette.surfaceElevated,
                  borderWidth: 1,
                  borderColor: active() ? props.palette.accent : props.palette.borderSubtle,
                }}
              >
                <Text
                  style={{
                    fontSize: 11,
                    bold: true,
                    color: active() ? props.palette.accent : props.palette.textSecondary,
                  }}
                >
                  {chip.label}
                </Text>
              </View>
            );
          }}
        </For>
      </View>

      {/* Allocation Percentage Slider */}
      <View style={{ flexDirection: 'column', gap: 2 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 11, color: props.palette.textSecondary }}>Allocation %</Text>
          <Text
            testID="calc-alloc-readout"
            style={{ fontSize: 12, bold: true, color: props.palette.accent }}
          >
            {`${Math.round(allocPct())}%`}
          </Text>
        </View>
        <Slider
          testID="calc-alloc-slider"
          minValue={0}
          maxValue={100}
          step={5}
          value={allocPct()}
          onValueChange={handleSliderChange}
          color={props.palette.accent}
          aria-label="Portfolio allocation percentage"
        />
      </View>

      {/* Live Preview Metrics Card */}
      <View
        style={{
          flexDirection: 'column',
          backgroundColor: props.palette.surfaceInput,
          borderRadius: 10,
          borderWidth: 1,
          borderColor: props.palette.borderSubtle,
          padding: 12,
          gap: 6,
        }}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>Est. Quantity</Text>
          <Text testID="calc-est-qty" style={{ fontSize: 12, bold: true, color: props.palette.textPrimary }}>
            {`${estimatedQuantity().toFixed(6)} ${props.symbol}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>Est. Fee (0.10%)</Text>
          <Text style={{ fontSize: 12, color: props.palette.textPrimary }}>{formatUsd(estimatedFee())}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>New Avg Entry</Text>
          <Text style={{ fontSize: 12, color: props.palette.textPrimary }}>{formatUsd(projectedAvgCost())}</Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>Projected Position</Text>
          <Text testID="calc-projected-qty" style={{ fontSize: 12, bold: true, color: props.palette.accent }}>
            {`${projectedPositionQty().toFixed(4)} ${props.symbol}`}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 12, color: props.palette.textSecondary }}>Portfolio P&L</Text>
          <Text
            testID="calc-portfolio-pnl"
            style={{
              fontSize: 12,
              bold: true,
              color: props.store.totalUnrealizedPnl() >= 0 ? props.palette.bull : props.palette.bear,
            }}
          >
            {`${formatUsd(props.store.totalUnrealizedPnl())} (${formatPct(props.store.totalUnrealizedPnlPct())})`}
          </Text>
        </View>
      </View>

      {/* Primary Execute CTA */}
      <View
        testID="calc-submit-btn"
        onTap={handleExecute}
        style={{
          height: 46,
          borderRadius: 12,
          backgroundColor: side() === 'buy' ? props.palette.bull : props.palette.bear,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          testID="calc-submit-btn-text"
          style={{
            fontSize: 15,
            bold: true,
            color: side() === 'buy' ? '#07090E' : '#FFFFFF',
          }}
        >
          {side() === 'buy'
            ? `Confirm Buy (${formatUsd(parsedNotionalUsd())})`
            : `Confirm Sell (${formatUsd(parsedNotionalUsd())})`}
        </Text>
      </View>

      <Show when={feedback().length > 0}>
        <Text
          testID="calc-feedback"
          style={{
            fontSize: 12,
            bold: true,
            color: feedbackOk() ? props.palette.bull : props.palette.bear,
          }}
        >
          {feedback()}
        </Text>
      </Show>
    </View>
  );
}
