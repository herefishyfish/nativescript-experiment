import { describe, expect, it, vi } from 'vitest';
import {
  A11yProp,
  JsKernelBackend,
  Opcode,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type HostAdapter,
  type NodeId,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import { FORMATTED_STRING_PROP_ID, SPAN_TAP_EVENT } from '@ns-experiment/core';
import { GESTURES_WIDGET_OPCODE, GestureProp, GestureState, GestureType } from '@ns-experiment/widget-gestures';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import {
  createNsSolidHostContext,
  type NavigationContextValue,
  type NsSolidNode,
} from '@ns-experiment/solid';
import { MarketsApp, type MarketRouteParams } from '../src/MarketsApp.js';
import { formatUsd, type ScrubReadout } from '../src/models/market.js';
import {
  createMarketFeedController,
  parseBinanceMiniTickerPayload,
} from '../src/services/market-feed.js';
import { createMarketStore } from '../src/services/market-store.js';

interface TestHarness {
  readonly host: ReturnType<typeof createNsSolidHostContext>;
  readonly backend: JsKernelBackend;
  readonly texts: Map<NodeId, string>;
  readonly formattedTexts: Map<NodeId, string>;
  readonly testIds: Map<string, NodeId>;
  readonly createdIds: NodeId[];
  readonly destroyedIds: NodeId[];
  readonly inputOps: Array<{ id: NodeId; propId: number; val: number | string }>;
  readonly sliderOps: Array<{ id: NodeId; propId: number; val: number }>;
  readonly gestureOps: Array<{ id: NodeId; propId: number; gestureType: number }>;
  readonly imageSrcs: Map<NodeId, string>;
  readonly animSubmits: Array<{ nodeId: NodeId; byteLength: number }>;
  readonly bgColors: Map<NodeId, number>;
  getNodeIdByTestId(testId: string): NodeId;
  getTextByTestId(testId: string): string;
}

function createAppTestHarness(): TestHarness {
  const texts = new Map<NodeId, string>();
  const formattedTexts = new Map<NodeId, string>();
  const testIds = new Map<string, NodeId>();
  const idToTestId = new Map<NodeId, string>();
  const createdIds: NodeId[] = [];
  const destroyedIds: NodeId[] = [];
  const inputOps: Array<{ id: NodeId; propId: number; val: number | string }> = [];
  const sliderOps: Array<{ id: NodeId; propId: number; val: number }> = [];
  const gestureOps: Array<{ id: NodeId; propId: number; gestureType: number }> = [];
  const imageSrcs = new Map<NodeId, string>();
  const animSubmits: Array<{ nodeId: NodeId; byteLength: number }> = [];
  const bgColors = new Map<NodeId, number>();

  const hostAdapter: HostAdapter = {
    createView(id) {
      createdIds.push(id);
    },
    destroyView(id) {
      destroyedIds.push(id);
      const oldTid = idToTestId.get(id);
      if (oldTid && testIds.get(oldTid) === id) {
        testIds.delete(oldTid);
      }
      idToTestId.delete(id);
      texts.delete(id);
      bgColors.delete(id);
      imageSrcs.delete(id);
    },
    attachChild() {},
    detachChild() {},
    applyFrame() {},
    dispatchOp(opcode, nodeId, propId, arg0, _arg1, slab) {
      if (opcode === Opcode.HOST_SET_A11Y_STR && propId === A11yProp.IDENTIFIER && slab) {
        const tid = decodeSlabUtf8(slab);
        testIds.set(tid, nodeId);
        idToTestId.set(nodeId, tid);
      } else if (opcode === Opcode.HOST_SET_BG_COLOR) {
        bgColors.set(nodeId, arg0 >>> 0);
      } else if (opcode === Opcode.HOST_ANIM_SUBMIT) {
        animSubmits.push({ nodeId, byteLength: slab?.byteLength ?? 0 });
      }
    },
  };

  const kernel = createKernel({
    layout: createMasonLayoutEngine(),
    host: hostAdapter,
    widgets: new Map<number, WidgetHandler>([
      [
        WidgetOpcode.TEXT,
        (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          else if (propId === FORMATTED_STRING_PROP_ID && slab) {
            formattedTexts.set(id, decodeSlabUtf8(slab));
          }
        },
      ],
      [
        GESTURES_WIDGET_OPCODE,
        (id, propId, arg0) => {
          gestureOps.push({ id, propId, gestureType: arg0 });
        },
      ],
      [
        WidgetOpcode.BUTTON,
        (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
        },
      ],
      [
        WidgetOpcode.IMAGE,
        (id, propId, _a0, _a1, slab) => {
          if (propId === 1 && slab) imageSrcs.set(id, decodeSlabUtf8(slab));
        },
      ],
      [
        WidgetOpcode.INPUT,
        (id, propId, arg0, _a1, slab) => {
          inputOps.push({ id, propId, val: slab ? decodeSlabUtf8(slab) : arg0 });
        },
      ],
      [
        WidgetOpcode.SLIDER,
        (id, propId, arg0) => {
          sliderOps.push({ id, propId, val: propId <= 4 ? u32ToF32(arg0) : arg0 });
        },
      ],
    ]),
  });

  const host = createNsSolidHostContext({
    kernel,
    viewport: { width: 393, height: 852 },
    autoFlush: false,
  });

  return {
    host,
    backend: kernel.backend as JsKernelBackend,
    texts,
    formattedTexts,
    testIds,
    createdIds,
    destroyedIds,
    inputOps,
    sliderOps,
    gestureOps,
    imageSrcs,
    animSubmits,
    bgColors,
    getNodeIdByTestId(testId: string): NodeId {
      const id = testIds.get(testId);
      if (id === undefined) {
        throw new Error(`Missing node for testID="${testId}"`);
      }
      return id;
    },
    getTextByTestId(testId: string): string {
      return texts.get(this.getNodeIdByTestId(testId)) ?? '';
    },
  };
}

describe('apps/demo-markets-solid — Flagship Pulse Markets', () => {
  it('streams 60 assets, renders vector icons + coin URLs, and fires targeted 90Hz per-row Choreographer flash without rebuilding parents', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 42 });
    store.setSort('symbol', 'asc');

    let watchlistEl: NsSolidNode | undefined;
    harness.host.mount(() => (
      <MarketsApp
        store={store}
        autoStartFeed={false}
        onWatchlistContainer={(el) => (watchlistEl = el)}
      />
    ));

    expect(store.allSymbols.length).toBe(60);
    expect(watchlistEl).toBeDefined();
    expect(harness.backend.getChildren(watchlistEl!.id).length).toBe(60);

    // Viewport regression check: root shell & 3-tab bottom bar MUST stay within 393x852 viewport!
    const rootRect = harness.host.getRect(harness.getNodeIdByTestId('markets-app-root'));
    const tabBarRect = harness.host.getRect(harness.getNodeIdByTestId('bottom-tab-bar'));
    expect(rootRect.height).toBeLessThanOrEqual(852);
    expect(tabBarRect.height).toBeGreaterThan(0);
    expect(tabBarRect.y + tabBarRect.height).toBeLessThanOrEqual(853);

    // Verify bespoke Android vector drawables + remote coin icons are wired (zero blank squares)
    const srcs = [...harness.imageSrcs.values()];
    expect(srcs).toContain('res://ic_bolt');
    expect(srcs).toContain('res://ic_trending');
    expect(srcs).toContain('res://ic_pie');
    expect(srcs).toContain('res://ic_swap');
    expect(srcs).toContain('res://ic_search');
    expect(srcs.some((s) => s.includes('assets.coincap.io/assets/icons/btc@2x.png'))).toBe(true);

    // Verify live WebSocket beacon submitted an "NSA1" Choreographer pulse animation
    const beaconId = harness.getNodeIdByTestId('live-beacon-dot');
    expect(harness.animSubmits.some((a) => a.nodeId === beaconId && a.byteLength > 0)).toBe(true);

    const btcRowIdBefore = harness.getNodeIdByTestId('ticker-row-BTC');
    const btcPriceNodeIdBefore = harness.getNodeIdByTestId('ticker-price-BTC');
    const dogeRowIdBefore = harness.getNodeIdByTestId('ticker-row-DOGE');
    const dogePriceNodeId = harness.getNodeIdByTestId('ticker-price-DOGE');
    const createdBefore = harness.createdIds.length;
    const destroyedBefore = harness.destroyedIds.length;
    const animsBefore = harness.animSubmits.length;

    // Fine-grained tick on a single non-holding asset (DOGE)
    store.updateSingleAssetPrice('DOGE', 0.3455);
    const drained = harness.host.renderer.flush();

    // ZERO nodes created or destroyed, parent list & row IDs completely untouched!
    expect(harness.createdIds.length).toBe(createdBefore);
    expect(harness.destroyedIds.length).toBe(destroyedBefore);
    expect(harness.getNodeIdByTestId('ticker-row-BTC')).toBe(btcRowIdBefore);
    expect(harness.getNodeIdByTestId('ticker-price-BTC')).toBe(btcPriceNodeIdBefore);
    expect(harness.getNodeIdByTestId('ticker-row-DOGE')).toBe(dogeRowIdBefore);
    expect(harness.texts.get(dogePriceNodeId)).toBe('$0.3455');
    // Exactly ONE targeted per-row "NSA1" tick-flash animation fired for DOGE!
    expect(harness.animSubmits.length).toBe(animsBefore + 1);
    expect(drained).toBeGreaterThanOrEqual(2);
    expect(drained).toBeLessThanOrEqual(10);

    // Verify deterministic multi-asset tick stream & Binance WS parser
    const ticks = store.feed.stepSimulation(15);
    harness.host.flush();
    expect(ticks.length).toBe(15);
    expect(store.tickCount()).toBe(16);

    const parsed = parseBinanceMiniTickerPayload(
      JSON.stringify([
        { s: 'BTCUSDT', c: '96500.00', o: '92000.00', h: '97000.00', l: '91000.00', q: '42000000000', E: 1700000000000 },
        { s: 'UNKNOWNUSDT', c: '1.00', o: '1.00', h: '1.00', l: '1.00', q: '100' },
      ]),
      new Set(store.allSymbols),
    );
    expect(parsed.length).toBe(1);
    expect(parsed[0]!.symbol).toBe('BTC');
    expect(parsed[0]!.price).toBe(96500);

    // Deterministic ICU-free USD formatting (prevents 13-decimal floats on Android V8)
    expect(formatUsd(116292.59355304179)).toBe('$116,292.59');
    expect(formatUsd(50000)).toBe('$50,000.00');
    expect(formatUsd(-4793.093553041792)).toBe('-$4,793.09');
    expect(formatUsd(0.0000224)).toBe('$0.000022');

    // Theme switcher toggles OLED Dark <-> Light Fintech cleanly
    expect(store.themeMode()).toBe('oled');
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('theme-toggle-btn'), 'tap');
    harness.host.flush();
    expect(store.themeMode()).toBe('light');

    harness.host.destroy();
    store.dispose();
  });

  it('keeps exact kernel child order during live <For> sorting (symbol, price, 24h %, volume), category pills, and search', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 99 });

    let watchlistEl: NsSolidNode | undefined;
    harness.host.mount(() => (
      <MarketsApp
        store={store}
        autoStartFeed={false}
        onWatchlistContainer={(el) => (watchlistEl = el)}
      />
    ));

    const initialRowIds = new Map<string, NodeId>();
    for (const sym of store.allSymbols) {
      initialRowIds.set(sym, harness.getNodeIdByTestId(`ticker-row-${sym}`));
    }

    const assertKernelOrderMatchesVisible = (): void => {
      const expectedIds = store.visibleSymbols().map((sym) => harness.getNodeIdByTestId(`ticker-row-${sym}`));
      const actualIds = [...harness.backend.getChildren(watchlistEl!.id)];
      expect(actualIds).toEqual(expectedIds);
    };

    expect(store.visibleSymbols()[0]).toBe('BTC');
    assertKernelOrderMatchesVisible();

    // Sort by symbol asc -> AAVE first
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('sort-symbol'), 'tap');
    harness.host.flush();
    expect(store.visibleSymbols()[0]).toBe('AAVE');
    assertKernelOrderMatchesVisible();

    // Sort by price desc -> BTC highest first
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('sort-price'), 'tap');
    harness.host.flush();
    expect(store.visibleSymbols()[0]).toBe('BTC');
    assertKernelOrderMatchesVisible();

    // Sort by price asc -> PEPE lowest first
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('sort-price'), 'tap');
    harness.host.flush();
    expect(store.visibleSymbols()[0]).toBe('PEPE');
    assertKernelOrderMatchesVisible();

    // Sort by 24h % desc -> SUI (+8.12%) first
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('sort-change24hPct'), 'tap');
    harness.host.flush();
    expect(store.visibleSymbols()[0]).toBe('SUI');
    assertKernelOrderMatchesVisible();

    // All 60 rows reordered in-place without recreating ANY row node!
    for (const sym of store.allSymbols) {
      expect(harness.getNodeIdByTestId(`ticker-row-${sym}`)).toBe(initialRowIds.get(sym));
    }

    // Live price shock overtakes #1 in 24h % sort -> live <For> anchor reorder
    store.updateSingleAssetPrice('ADA', store.assets['ADA']!.open24h * 1.25);
    harness.host.flush();
    expect(store.visibleSymbols()[0]).toBe('ADA');
    assertKernelOrderMatchesVisible();

    // Category filter pill ('AI') narrows cleanly
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('cat-pill-AI'), 'tap');
    harness.host.flush();
    expect(store.visibleSymbols().length).toBeGreaterThan(0);
    expect(store.visibleSymbols().length).toBeLessThan(12);
    assertKernelOrderMatchesVisible();

    // Reset to All + search filter
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('cat-pill-All'), 'tap');
    harness.host.flush();
    const searchId = harness.getNodeIdByTestId('search-input');
    harness.host.dispatchNodeEvent(searchId, 'textChange', {
      nodeId: searchId,
      eventName: 'textChange',
      value: 'DeFi',
      text: 'DeFi',
      target: { value: 'DeFi' },
    });
    harness.host.flush();
    expect(store.visibleSymbols().length).toBeGreaterThan(0);
    assertKernelOrderMatchesVisible();

    harness.host.destroy();
    store.dispose();
  });

  it('renders Asset Detail 40-candle chart with staggered timeframe wave, Orderbook depth, Star spring, and Slider/tap scrub', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 7 });

    let lastScrub: ScrubReadout | null = null;

    harness.host.mount(() => (
      <MarketsApp
        store={store}
        autoStartFeed={false}
        onScrubChange={(r) => (lastScrub = r)}
      />
    ));

    // Tap BTC row to navigate into Asset Detail
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('ticker-row-BTC'), 'tap');
    harness.host.flush();

    expect(store.selectedSymbol()).toBe('BTC');
    expect(harness.testIds.has('detail-orderbook-card')).toBe(true);
    expect(harness.testIds.has('detail-stats-grid')).toBe(true);
    expect(harness.testIds.has('detail-sticky-cta')).toBe(true);

    // Viewport regression check: Asset Detail shell & sticky Buy/Sell bar MUST stay within 393x852!
    const detailRect = harness.host.getRect(harness.getNodeIdByTestId('asset-detail-screen'));
    const ctaRect = harness.host.getRect(harness.getNodeIdByTestId('detail-sticky-cta'));
    expect(detailRect.height).toBeLessThanOrEqual(852);
    expect(ctaRect.height).toBeGreaterThan(0);
    expect(ctaRect.y + ctaRect.height).toBeLessThanOrEqual(853);

    // Verify 40 native View (0xA0) candle bars rendered
    const barsContainerId = harness.getNodeIdByTestId('price-chart-bars');
    const candles = store.getCandles('BTC', '24H');
    expect(candles.length).toBe(40);
    expect(harness.backend.getChildren(barsContainerId).length).toBe(40);
    expect(harness.backend.getWidgetOpcode(harness.getNodeIdByTestId('chart-bar-0'))).toBe(WidgetOpcode.VIEW);

    // Switch timeframe (24H -> 7D) and verify staggered 40-bar Choreographer wave animation submits!
    const animsBeforeTf = harness.animSubmits.length;
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('tf-btn-7D'), 'tap');
    harness.host.flush();
    expect(store.timeframe()).toBe('7D');
    expect(harness.animSubmits.length).toBeGreaterThanOrEqual(animsBeforeTf + 40);

    // Scrub to candle index 12 via native Slider (0xAC)
    const scrubSliderId = harness.getNodeIdByTestId('chart-scrub-slider');
    expect(harness.backend.getWidgetOpcode(scrubSliderId)).toBe(WidgetOpcode.SLIDER);
    harness.host.dispatchNodeEvent(scrubSliderId, 'valueChange', {
      nodeId: scrubSliderId,
      eventName: 'valueChange',
      value: 12,
      text: '12',
      target: { value: 12 },
    });
    harness.host.flush();

    expect(lastScrub).not.toBeNull();
    expect(lastScrub!.index).toBe(12);
    expect(harness.getTextByTestId('chart-scrub-timestamp')).toContain('Scrub #13/40:');
    expect(harness.getTextByTestId('chart-scrub-index-label')).toBe('Bar 13 / 40');
    expect(harness.bgColors.get(harness.getNodeIdByTestId('chart-bar-fill-12'))).toBe(0x38bdf8ff);

    // Direct tap on bar #25 jumps scrub selection
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('chart-bar-25'), 'tap');
    harness.host.flush();
    expect(lastScrub!.index).toBe(25);
    expect(harness.bgColors.get(harness.getNodeIdByTestId('chart-bar-fill-25'))).toBe(0x38bdf8ff);

    // Star toggle fires bouncy animation & toggles starred state
    const wasStarred = store.isStarred('BTC');
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('detail-star-btn'), 'tap');
    harness.host.flush();
    expect(store.isStarred('BTC')).toBe(!wasStarred);

    // Hardware Back returns to Markets
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(store.selectedSymbol()).toBeNull();
    expect(harness.testIds.has('watchlist-list')).toBe(true);

    harness.host.destroy();
    store.dispose();
  });

  it('executes Buy/Sell via Spring Order Sheet + Trade Tab, firing 90Hz CelebrationFx burst, Toast, and updating Portfolio allocation', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 11 });

    harness.host.mount(() => <MarketsApp store={store} autoStartFeed={false} />);

    // Open SOL Asset Detail -> tap sticky Buy CTA to open Spring OrderSheetOverlay
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('ticker-row-SOL'), 'tap');
    harness.host.flush();
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('detail-open-buy'), 'tap');
    harness.host.flush();

    expect(harness.testIds.has('order-sheet-panel')).toBe(true);

    // Verify numeric TextField uses keyboardType="decimal" (propId=3, value=5)
    // AND pre-populates the default 25% notional ($12,500.00) on open ready for 1-tap Buy!
    const amountInputId = harness.getNodeIdByTestId('calc-amount-input');
    expect(harness.inputOps).toContainEqual({ id: amountInputId, propId: 3, val: 5 });
    expect(harness.inputOps).toContainEqual({ id: amountInputId, propId: 1, val: '12500.00' });
    expect(harness.getTextByTestId('calc-submit-btn-text')).toContain('$12,500.00');

    const initialCash = store.cashBalance();
    const initialSolQty = store.holdings['SOL']!.quantity;
    const solPrice = store.assets['SOL']!.price;

    // Tap 50% quick chip -> $25,000.00
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('calc-chip-50'), 'tap');
    harness.host.flush();
    expect(harness.getTextByTestId('calc-alloc-readout')).toBe('50%');
    expect(harness.getTextByTestId('calc-submit-btn-text')).toContain('$25,000.00');

    // Override with exact decimal TextField input: $10,000
    harness.host.dispatchNodeEvent(amountInputId, 'textChange', {
      nodeId: amountInputId,
      eventName: 'textChange',
      value: '10000',
      text: '10000',
      target: { value: '10000' },
    });
    harness.host.flush();
    expect(harness.getTextByTestId('calc-alloc-readout')).toBe('20%');

    // Confirm Buy -> closes Order Sheet, triggers 90Hz CelebrationFx (10 anims) + Floating Toast!
    const animsBeforeFill = harness.animSubmits.length;
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('calc-submit-btn'), 'tap');
    harness.host.flush();

    const expectedBoughtQty = 10_000 / solPrice;
    expect(store.holdings['SOL']!.quantity).toBeCloseTo(initialSolQty + expectedBoughtQty, 5);
    expect(store.cashBalance()).toBeCloseTo(initialCash - 10_010, 2);
    expect(store.trades().length).toBe(1);
    expect(harness.testIds.has('order-sheet-panel')).toBe(false);
    expect(harness.testIds.has('trade-celebration-fx')).toBe(true);
    expect(harness.bgColors.get(harness.getNodeIdByTestId('celebration-center-badge'))).toBe(0x00e5a0ff);
    expect(harness.testIds.has('floating-toast')).toBe(true);
    expect(harness.bgColors.get(harness.getNodeIdByTestId('floating-toast'))).toBe(0x111827ff);
    expect(harness.getTextByTestId('floating-toast-text')).toContain('Bought');
    expect(harness.animSubmits.length).toBeGreaterThanOrEqual(animsBeforeFill + 10);

    // Return to main shell and switch to Trade tab -> Sell 50% of SOL via Slider
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('detail-back-btn'), 'tap');
    harness.host.flush();
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('tab-trade'), 'tap');
    harness.host.flush();
    expect(harness.testIds.has('trade-tab-view')).toBe(true);

    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('calc-side-sell'), 'tap');
    harness.host.flush();
    const sliderId = harness.getNodeIdByTestId('calc-alloc-slider');
    harness.host.dispatchNodeEvent(sliderId, 'valueChange', {
      nodeId: sliderId,
      eventName: 'valueChange',
      value: 50,
      text: '50',
      target: { value: 50 },
    });
    harness.host.flush();
    const qtyBeforeSell = store.holdings['SOL']!.quantity;
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('calc-submit-btn'), 'tap');
    harness.host.flush();
    expect(store.holdings['SOL']!.quantity).toBeCloseTo(qtyBeforeSell * 0.5, 3);
    expect(store.trades().length).toBe(2);

    // Switch to Portfolio tab -> verify segmented allocation bar, holdings, and fills timeline
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('tab-portfolio'), 'tap');
    harness.host.flush();
    expect(store.activeTab()).toBe('portfolio');
    expect(harness.testIds.has('portfolio-tab-view')).toBe(true);
    expect(harness.testIds.has('portfolio-allocation-bar')).toBe(true);
    expect(harness.testIds.has('holding-row-SOL')).toBe(true);
    expect(harness.getTextByTestId('summary-cash-balance')).toContain('$');

    harness.host.destroy();
    store.dispose();
  });

  it('produces strictly unique trade IDs past the 50-trade history cap even within the same millisecond', () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1_735_000_000_000);
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 13 });
    try {
      const generatedIds: string[] = [];
      for (let i = 0; i < 65; i++) {
        const res = store.executeTrade('BTC', 'buy', 100);
        expect(res.ok).toBe(true);
        expect(res.trade).toBeDefined();
        generatedIds.push(res.trade!.id);
      }

      // All 65 trade IDs generated across the 50-trade cap boundary must be strictly unique
      expect(new Set(generatedIds).size).toBe(65);
      expect(store.trades().length).toBe(50);
      expect(new Set(store.trades().map((t) => t.id)).size).toBe(50);
    } finally {
      store.dispose();
      nowSpy.mockRestore();
    }
  });

  it('aborts stalled live candle fetches on timeout and falls back to deterministic candles', async () => {
    const originalFetch = globalThis.fetch;
    let aborted = false;

    globalThis.fetch = ((_input: string | URL | Request, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(new Error('Aborted due to timeout'));
        });
      });
    }) as typeof fetch;

    try {
      const feed = createMarketFeedController(
        {
          symbols: ['BTC'],
          getPrice: () => 95_000,
          getVolume: () => 1_000_000,
          getBidDepth: () => 50,
          initialMode: 'live',
          offlineOnly: false,
          fetchTimeoutMs: 25,
        },
        { onTicks: () => {} },
      );

      const candles = await feed.fetchCandles('BTC', '24H');
      expect(aborted).toBe(true);
      expect(candles.length).toBe(40);
      feed.stop();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('supports dual-mode <NavigationStack> drill-down preserving watchlist nodes, LIFO Order Sheet back-interception, and opaque Order Sheet backdrop/panel colors', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 21 });
    let nav!: NavigationContextValue<MarketRouteParams>;
    let watchlistEl: NsSolidNode | undefined;

    harness.host.mount(() => (
      <MarketsApp
        store={store}
        autoStartFeed={false}
        onWatchlistContainer={(el) => (watchlistEl = el)}
        onNavigationReady={(n) => (nav = n)}
      />
    ));

    expect(nav).toBeDefined();
    expect(nav.depth()).toBe(1);
    expect(nav.canGoBack()).toBe(false);

    // Record underlying watchlist NodeIds BEFORE pushing onto <NavigationStack>
    const watchlistIdBefore = watchlistEl!.id;
    const btcRowIdBefore = harness.getNodeIdByTestId('ticker-row-BTC');
    const ethRowIdBefore = harness.getNodeIdByTestId('ticker-row-ETH');

    // Push BTC Asset Detail onto <NavigationStack>
    harness.host.dispatchNodeEvent(btcRowIdBefore, 'tap');
    harness.host.flush();
    expect(nav.depth()).toBe(2);
    expect(store.selectedSymbol()).toBe('BTC');
    // Underlying Markets tab & 60-pair watchlist stayed mounted with exact same NodeIds!
    expect(harness.getNodeIdByTestId('watchlist-list')).toBe(watchlistIdBefore);
    expect(harness.getNodeIdByTestId('ticker-row-BTC')).toBe(btcRowIdBefore);
    expect(harness.getNodeIdByTestId('ticker-row-ETH')).toBe(ethRowIdBefore);

    // Drill down from BTC Asset Detail into related L1 peer ETH -> depth 3
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('related-pair-ETH'), 'tap');
    harness.host.flush();
    expect(nav.depth()).toBe(3);
    expect(store.selectedSymbol()).toBe('ETH');

    // Open Order Sheet on ETH -> pushed onto <NavigationStack> as opaque modal screen (depth 4)
    harness.host.dispatchNodeEvent(harness.getNodeIdByTestId('detail-open-buy'), 'tap');
    harness.host.flush();
    expect(nav.depth()).toBe(4);
    expect(nav.activeEntry()?.route).toBe('order-sheet');
    expect(nav.activeEntry()?.transition).toBe('modal');
    const backdropId = harness.getNodeIdByTestId('order-sheet-backdrop');
    const panelId = harness.getNodeIdByTestId('order-sheet-panel');
    expect(harness.bgColors.get(backdropId)).toBe(0x07090eff);
    expect(harness.bgColors.get(panelId)).toBe(0x111827ff);

    // 1st Hardware Back pops modal Order Sheet ONLY (ETH Asset Detail stays mounted underneath)
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(store.orderSheet()).toBeNull();
    expect(harness.testIds.has('order-sheet-panel')).toBe(false);
    expect(nav.depth()).toBe(3);
    expect(store.selectedSymbol()).toBe('ETH');

    // 2nd Hardware Back pops ETH -> reveals BTC
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(nav.depth()).toBe(2);
    expect(store.selectedSymbol()).toBe('BTC');

    // 3rd Hardware Back pops BTC -> returns to Markets with preserved watchlist NodeIds!
    expect(harness.host.triggerBack()).toBe(true);
    harness.host.flush();
    expect(nav.depth()).toBe(1);
    expect(nav.canGoBack()).toBe(false);
    expect(store.selectedSymbol()).toBeNull();
    expect(harness.getNodeIdByTestId('watchlist-list')).toBe(watchlistIdBefore);
    expect(harness.getNodeIdByTestId('ticker-row-BTC')).toBe(btcRowIdBefore);

    // 4th Hardware Back at root returns false (yields to Android exit)
    expect(harness.host.triggerBack()).toBe(false);

    harness.host.destroy();
    store.dispose();
  });

  it('wires native 0xA8 Pan chart scrubbing, doubleTap Star + CelebrationFx, FormattedString (propId=120) live tape + spanTap, and connecting ActivityIndicator', () => {
    const harness = createAppTestHarness();
    const store = createMarketStore({ offlineOnly: true, initialMode: 'simulator', seed: 31 });
    let lastScrub: ScrubReadout | null = null;

    harness.host.mount(() => (
      <MarketsApp
        store={store}
        autoStartFeed={false}
        onScrubChange={(r) => (lastScrub = r)}
      />
    ));

    // 1. Live trade tape / pulse alert emits native FormattedString JSON (propId = 120)
    const tapeNodeId = harness.getNodeIdByTestId('live-tape-rich-text');
    const tapeJson = harness.formattedTexts.get(tapeNodeId);
    expect(tapeJson).toBeDefined();
    const tapeSpans = JSON.parse(tapeJson!) as Array<{ t: string; link?: string }>;
    expect(tapeSpans.some((s) => s.t.includes('PULSE ALERT'))).toBe(true);
    const assetLinkSpan = tapeSpans.find((s) => s.link?.startsWith('asset:'));
    expect(assetLinkSpan).toBeDefined();
    const linkedSym = assetLinkSpan!.link!.slice('asset:'.length);

    // Tapping clickable rich span navigates straight into Asset Detail for that coin!
    harness.host.dispatchNodeValueEvent(tapeNodeId, SPAN_TAP_EVENT, assetLinkSpan!.link!);
    harness.host.flush();
    expect(store.selectedSymbol()).toBe(linkedSym);

    // 2. Native 0xA8 Pan recognizer enabled on 40-candle chart -> dragging updates ScrubReadout
    const barsId = harness.getNodeIdByTestId('price-chart-bars');
    expect(harness.gestureOps).toContainEqual({
      id: barsId,
      propId: GestureProp.ENABLE_RECOGNIZER,
      gestureType: GestureType.PAN,
    });
    const barsRect = harness.host.getRect(barsId);
    const midX = Math.round((barsRect.width > 20 ? barsRect.width : 340) * 0.5);
    harness.host.dispatchNodeValueEvent(
      barsId,
      'gesture',
      JSON.stringify({ type: GestureType.PAN, name: 'pan', state: GestureState.CHANGED, x: midX, y: 60 }),
    );
    harness.host.flush();
    expect(lastScrub).not.toBeNull();
    expect(lastScrub!.index).toBeGreaterThanOrEqual(16);
    expect(lastScrub!.index).toBeLessThanOrEqual(23);
    expect(harness.getTextByTestId('chart-scrub-timestamp')).toContain(`Scrub #${lastScrub!.index + 1}/40:`);

    // 3. Native 0xA8 Double-Tap recognizer enabled on Asset Detail hero -> toggles Star + fires CelebrationFx!
    const heroId = harness.getNodeIdByTestId('detail-hero-header');
    expect(harness.gestureOps).toContainEqual({
      id: heroId,
      propId: GestureProp.ENABLE_RECOGNIZER,
      gestureType: GestureType.DOUBLE_TAP,
    });
    const wasStarred = store.isStarred(linkedSym);
    harness.host.dispatchNodeValueEvent(
      heroId,
      'gesture',
      JSON.stringify({ type: GestureType.DOUBLE_TAP, name: 'doubleTap', state: GestureState.ENDED, x: 120, y: 24 }),
    );
    harness.host.flush();
    expect(store.isStarred(linkedSym)).toBe(!wasStarred);
    expect(harness.testIds.has('trade-celebration-fx')).toBe(true);

    // 4. Executing a trade updates the live tape to rich BUY FormattedString spans
    store.executeTrade(linkedSym, 'buy', 1000);
    harness.host.flush();
    const fillTapeJson = harness.formattedTexts.get(tapeNodeId);
    expect(fillTapeJson).toContain('FILL BUY');
    expect(fillTapeJson).toContain(`$${linkedSym}`);

    harness.host.destroy();
    store.dispose();
  });
});
