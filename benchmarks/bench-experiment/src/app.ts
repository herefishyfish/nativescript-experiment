import {
  AlignItems,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  JustifyContent,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  computeLayout,
  createKernel,
  createNode,
  destroyNode,
  f32ToU32,
  flush,
  setHostBgColor,
  setRoot,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  type Kernel,
  type NativeKernelAddon,
  type NodeId,
} from '@ns-experiment/kernel';

const BENCH_TAG = 'NS_BENCH_RESULT';

// Packed 0xRRGGBBAA colors matching bench-core ACCENT_HEX
const ACCENT_RGBA = [
  0x6c5ce7ff, // #6C5CE7
  0x0984e3ff, // #0984E3
  0x00b894ff, // #00B894
  0xe84393ff, // #E84393
  0xfdcb6eff, // #FDCB6E
  0xff6600ff, // #FF6600
  0x38bdf8ff, // #38BDF8
];

const BG_CANVAS = 0x0f172aff;
const BG_SURFACE = 0x1e293bff;
const TEXT_LIGHT = 0xf8fafcff;
const TEXT_WHITE = 0xffffffff;
const TEXT_CYAN = 0x38bdf8ff;

// Universal MasonKit string style props
const STR_OVERFLOW_X = 108;
const STR_OVERFLOW_Y = 109;

// Widget numeric props matching NsAndroidRuntime.kt
const PROP_CORNER_RADIUS = 1;
const PROP_TEXT_STRING = 1;
const PROP_TEXT_FONT_SIZE = 2;
const PROP_TEXT_COLOR = 3;
const PROP_TEXT_ALIGN = 4;
const PROP_TEXT_BOLD = 6;

interface RowNodeRefs {
  row: NodeId;
  badge: NodeId;
  badgeText: NodeId;
  title: NodeId;
  value: NodeId;
}

interface AndroidGlobals {
  __nsExperimentNativeKernel?: NativeKernelAddon;
  android?: {
    os?: {
      Handler?: new (looper: unknown) => { postDelayed(r: unknown, delayMs: number): boolean };
      Looper?: { getMainLooper(): unknown };
    };
    util?: { Log?: { i(tag: string, msg: string): number } };
  };
  java?: {
    lang?: {
      System?: { nanoTime(): number | bigint };
      Runnable?: new (impl: { run(): void }) => unknown;
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance(): unknown };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: {
          getInstance(ctx: unknown): {
            installNapiBindings(): boolean;
            getViewportWidthDp(): number;
            getViewportHeightDp(): number;
            getDensity(): number;
            getNodeCount(): number;
            snapshotStateJson(): string;
            settleHostLayout(): void;
            isHostLaidOut(): boolean;
          };
        };
      };
    };
  };
}

const g = globalThis as unknown as AndroidGlobals;

function nowNs(): number {
  return Number(g.java?.lang?.System?.nanoTime?.() ?? Date.now() * 1_000_000);
}

function nsToMs(ns: number): number {
  return ns / 1_000_000;
}

function logBench(msg: string): void {
  g.android?.util?.Log?.i(BENCH_TAG, msg);
  console.log(`[${BENCH_TAG}] ${msg}`);
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function clearRows(kernel: Kernel, existing: RowNodeRefs[]): void {
  for (let i = 0; i < existing.length; i++) {
    destroyNode(kernel, existing[i]!.row);
  }
  if (existing.length > 0) {
    flush(kernel);
  }
}

function populateRows(
  kernel: Kernel,
  rootId: NodeId,
  stageId: NodeId,
  rowCount: number,
  viewportW: number,
  viewportH: number,
): RowNodeRefs[] {
  const refs: RowNodeRefs[] = new Array(rowCount);
  const radius10 = f32ToU32(10);
  const radius8 = f32ToU32(8);
  const font14 = f32ToU32(14);
  const font12 = f32ToU32(12);

  for (let i = 0; i < rowCount; i++) {
    const row = createNode(kernel, WidgetOpcode.VIEW);
    setStyleI32(kernel, row, StyleProp.DISPLAY, DisplayMode.FLEX);
    setStyleI32(kernel, row, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    setStyleI32(kernel, row, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
    setStyleF32(kernel, row, StyleProp.FLEX_SHRINK, 0);
    setStyleF32(kernel, row, StyleProp.HEIGHT, 56, StyleUnit.POINTS);
    setStyleEdgesF32(kernel, row, StyleProp.PADDING, 8, EdgeMask.VERTICAL);
    setStyleEdgesF32(kernel, row, StyleProp.PADDING, 10, EdgeMask.HORIZONTAL);
    setStyleEdgesF32(kernel, row, StyleProp.MARGIN, 8, EdgeMask.BOTTOM);
    setHostBgColor(kernel, row, BG_SURFACE);
    setWidgetProp(kernel, row, WidgetOpcode.VIEW, PROP_CORNER_RADIUS, radius10);

    const badge = createNode(kernel, WidgetOpcode.VIEW);
    setStyleI32(kernel, badge, StyleProp.DISPLAY, DisplayMode.FLEX);
    setStyleI32(kernel, badge, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
    setStyleI32(kernel, badge, StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
    setStyleF32(kernel, badge, StyleProp.WIDTH, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badge, StyleProp.HEIGHT, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badge, StyleProp.FLEX_SHRINK, 0);
    setHostBgColor(kernel, badge, ACCENT_RGBA[i % ACCENT_RGBA.length]!);
    setWidgetProp(kernel, badge, WidgetOpcode.VIEW, PROP_CORNER_RADIUS, radius8);

    const badgeText = createNode(kernel, WidgetOpcode.TEXT);
    setStyleF32(kernel, badgeText, StyleProp.WIDTH, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badgeText, StyleProp.HEIGHT, 20, StyleUnit.POINTS);
    setWidgetStringProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT_STRING, `R${i}`);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT_FONT_SIZE, font12);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT_COLOR, TEXT_WHITE);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT_ALIGN, 1);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT_BOLD, 1);
    appendChild(kernel, badge, badgeText);

    const title = createNode(kernel, WidgetOpcode.TEXT);
    setStyleF32(kernel, title, StyleProp.FLEX_GROW, 1);
    setStyleF32(kernel, title, StyleProp.HEIGHT, 22, StyleUnit.POINTS);
    setStyleEdgesF32(kernel, title, StyleProp.MARGIN, 10, EdgeMask.LEFT);
    setWidgetStringProp(
      kernel,
      title,
      WidgetOpcode.TEXT,
      PROP_TEXT_STRING,
      `Benchmark Row #${i} — NativeScript`,
    );
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_TEXT_FONT_SIZE, font14);
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_TEXT_COLOR, TEXT_LIGHT);
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_TEXT_BOLD, 1);

    const value = createNode(kernel, WidgetOpcode.TEXT);
    setStyleF32(kernel, value, StyleProp.WIDTH, 72, StyleUnit.POINTS);
    setStyleF32(kernel, value, StyleProp.HEIGHT, 20, StyleUnit.POINTS);
    setStyleF32(kernel, value, StyleProp.FLEX_SHRINK, 0);
    setWidgetStringProp(kernel, value, WidgetOpcode.TEXT, PROP_TEXT_STRING, `${i * 3} ops`);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_TEXT_FONT_SIZE, font12);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_TEXT_COLOR, TEXT_CYAN);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_TEXT_ALIGN, 2);

    appendChild(kernel, row, badge);
    appendChild(kernel, row, title);
    appendChild(kernel, row, value);
    appendChild(kernel, stageId, row);

    refs[i] = { row, badge, badgeText, title, value };
  }

  computeLayout(kernel, rootId, viewportW, viewportH);
  flush(kernel);
  return refs;
}

interface SnapshotNode {
  id: number;
  rect?: { width: number; height: number };
  androidBounds?: { left: number; top: number; right: number; bottom: number };
  text?: string;
}

function verifyRows(
  runtime: { getNodeCount(): number; snapshotStateJson(): string },
  kernel: Kernel,
  stageId: NodeId,
  refs: RowNodeRefs[],
  expectedLastValue: string,
): { ok: boolean; nodeCount: number; firstH: number; lastH: number; totalH: number } {
  const firstRect = kernel.getBoundingClientRect(refs[0]!.row);
  const lastRect = kernel.getBoundingClientRect(refs[refs.length - 1]!.row);
  const stageRect = kernel.getBoundingClientRect(stageId);
  const expectedNodeCount = refs.length * 5 + 6; // root, header, title, status, scroll, stage + rows*5
  const nodeCount = runtime.getNodeCount();

  // Verify real laid-out Android View bounds & updated native text via snapshot (outside timed region)
  const snap = JSON.parse(runtime.snapshotStateJson()) as { nodes: SnapshotNode[] };
  const byId = new Map<number, SnapshotNode>();
  for (const n of snap.nodes) byId.set(n.id, n);
  const firstNode = byId.get(refs[0]!.row);
  const lastNode = byId.get(refs[refs.length - 1]!.row);
  const lastValNode = byId.get(refs[refs.length - 1]!.value);
  const firstAndroidH = (firstNode?.androidBounds?.bottom ?? 0) - (firstNode?.androidBounds?.top ?? 0);
  const lastAndroidH = (lastNode?.androidBounds?.bottom ?? 0) - (lastNode?.androidBounds?.top ?? 0);

  const ok =
    nodeCount === expectedNodeCount &&
    firstRect.width > 0 &&
    firstRect.height > 0 &&
    lastRect.width > 0 &&
    lastRect.height > 0 &&
    firstAndroidH > 0 &&
    lastAndroidH > 0 &&
    stageRect.height > firstRect.height &&
    lastValNode?.text === expectedLastValue;

  return { ok, nodeCount, firstH: firstRect.height, lastH: lastRect.height, totalH: stageRect.height };
}

function bootstrap(): void {
  const appInstance = g.com?.tns?.NativeScriptApplication?.getInstance();
  const runtime = g.org?.nativescript?.experiment?.NsAndroidRuntime?.getInstance(appInstance);
  if (!runtime) {
    logBench('ERROR NsAndroidRuntime unavailable');
    return;
  }

  const napiOk = runtime.installNapiBindings();
  const nativeAddon = g.__nsExperimentNativeKernel;
  if (!napiOk || !nativeAddon) {
    logBench(`ERROR N-API unavailable napiOk=${napiOk}`);
    return;
  }

  const kernel = createKernel({
    nativeAddon,
    useNativeUiBackend: true,
    capacity: 16384,
    slabCapacity: 512 * 1024,
  });

  const initialW = Math.max(320, Math.round(runtime.getViewportWidthDp() || 411));
  const initialH = Math.max(600, Math.round(runtime.getViewportHeightDp() || 838));

  // Build static shell (root -> header + scroll -> stage)
  const rootId = createNode(kernel, WidgetOpcode.VIEW);
  setRoot(kernel, rootId);
  setStyleI32(kernel, rootId, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, rootId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, rootId, StyleProp.WIDTH, initialW, StyleUnit.POINTS);
  setStyleF32(kernel, rootId, StyleProp.HEIGHT, initialH, StyleUnit.POINTS);
  setStyleF32(kernel, rootId, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, rootId, WidgetOpcode.VIEW, STR_OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, rootId, WidgetOpcode.VIEW, STR_OVERFLOW_Y, 'hidden');
  setHostBgColor(kernel, rootId, BG_CANVAS);

  const headerId = createNode(kernel, WidgetOpcode.VIEW);
  setStyleI32(kernel, headerId, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, headerId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, headerId, StyleProp.FLEX_SHRINK, 0);
  setStyleEdgesF32(kernel, headerId, StyleProp.PADDING, 14, EdgeMask.ALL);
  setHostBgColor(kernel, headerId, BG_SURFACE);

  const headerTitle = createNode(kernel, WidgetOpcode.TEXT);
  setStyleF32(kernel, headerTitle, StyleProp.HEIGHT, 24, StyleUnit.POINTS);
  setWidgetStringProp(kernel, headerTitle, WidgetOpcode.TEXT, PROP_TEXT_STRING, 'ns-experiment Benchmark (N-API + MasonKit)');
  setWidgetProp(kernel, headerTitle, WidgetOpcode.TEXT, PROP_TEXT_FONT_SIZE, f32ToU32(18));
  setWidgetProp(kernel, headerTitle, WidgetOpcode.TEXT, PROP_TEXT_COLOR, TEXT_LIGHT);
  setWidgetProp(kernel, headerTitle, WidgetOpcode.TEXT, PROP_TEXT_BOLD, 1);

  const headerStatus = createNode(kernel, WidgetOpcode.TEXT);
  setStyleF32(kernel, headerStatus, StyleProp.HEIGHT, 34, StyleUnit.POINTS);
  setStyleEdgesF32(kernel, headerStatus, StyleProp.MARGIN, 4, EdgeMask.TOP);
  setWidgetStringProp(kernel, headerStatus, WidgetOpcode.TEXT, PROP_TEXT_STRING, 'Running benchmark...');
  setWidgetProp(kernel, headerStatus, WidgetOpcode.TEXT, PROP_TEXT_FONT_SIZE, f32ToU32(12));
  setWidgetProp(kernel, headerStatus, WidgetOpcode.TEXT, PROP_TEXT_COLOR, TEXT_CYAN);

  appendChild(kernel, headerId, headerTitle);
  appendChild(kernel, headerId, headerStatus);

  const scrollId = createNode(kernel, WidgetOpcode.SCROLL);
  setStyleI32(kernel, scrollId, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, scrollId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, scrollId, StyleProp.FLEX_GROW, 1);
  setStyleF32(kernel, scrollId, StyleProp.FLEX_SHRINK, 1);
  setStyleF32(kernel, scrollId, StyleProp.FLEX_BASIS, 0, StyleUnit.POINTS);
  setStyleF32(kernel, scrollId, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, scrollId, WidgetOpcode.VIEW, STR_OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, scrollId, WidgetOpcode.VIEW, STR_OVERFLOW_Y, 'scroll');
  setHostBgColor(kernel, scrollId, BG_CANVAS);

  const stageId = createNode(kernel, WidgetOpcode.VIEW);
  setStyleI32(kernel, stageId, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, stageId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, stageId, StyleProp.FLEX_SHRINK, 0);
  setStyleEdgesF32(kernel, stageId, StyleProp.PADDING, 12, EdgeMask.ALL);
  setHostBgColor(kernel, stageId, BG_CANVAS);

  appendChild(kernel, scrollId, stageId);
  appendChild(kernel, rootId, headerId);
  appendChild(kernel, rootId, scrollId);
  computeLayout(kernel, rootId, initialW, initialH);
  flush(kernel);

  // Defer 150ms onto Android Main Looper so Activity + safe-area viewport settle (matches bench-core)
  const runBench = () => {
    try {
      const density = runtime.getDensity() || 1;
      const widthDp = Math.max(320, Math.round(runtime.getViewportWidthDp() || initialW));
      const heightDp = Math.max(600, Math.round(runtime.getViewportHeightDp() || initialH));
      const widthPx = Math.round(widthDp * density);

      setStyleF32(kernel, rootId, StyleProp.WIDTH, widthDp, StyleUnit.POINTS);
      setStyleF32(kernel, rootId, StyleProp.HEIGHT, heightDp, StyleUnit.POINTS);
      computeLayout(kernel, rootId, widthDp, heightDp);
      flush(kernel);

      // Warmup pass (untimed)
      let currentRefs = populateRows(kernel, rootId, stageId, 20, widthDp, heightDp);
      const warmCheck = verifyRows(runtime, kernel, stageId, currentRefs, '57 ops');

      const ITERS = 5;
      const mount100Ms: number[] = [];
      const mount500Ms: number[] = [];
      const batchUpdate100Ms: number[] = [];
      const singleUpdate1Ms: number[] = [];
      let errors = warmCheck.ok ? 0 : 1;

      for (let iter = 0; iter < ITERS; iter++) {
        // 1. Mount 100 nodes (20 rows x 5 views) — clear before timing
        clearRows(kernel, currentRefs);
        const t100Start = nowNs();
        currentRefs = populateRows(kernel, rootId, stageId, 20, widthDp, heightDp);
        runtime.settleHostLayout();
        const t100Ms = nsToMs(nowNs() - t100Start);
        const c100 = verifyRows(runtime, kernel, stageId, currentRefs, '57 ops');
        if (!c100.ok) errors++;
        mount100Ms.push(t100Ms);

        // 2. Mount 500 nodes (100 rows x 5 views) — clear before timing
        clearRows(kernel, currentRefs);
        const t500Start = nowNs();
        currentRefs = populateRows(kernel, rootId, stageId, 100, widthDp, heightDp);
        runtime.settleHostLayout();
        const t500Ms = nsToMs(nowNs() - t500Start);
        const c500 = verifyRows(runtime, kernel, stageId, currentRefs, '297 ops');
        if (!c500.ok) errors++;
        mount500Ms.push(t500Ms);

        // 3. Batch update 100 leaf values + 100 badge colors on live 500-node tree
        const tBatchStart = nowNs();
        for (let i = 0; i < 100; i++) {
          setWidgetStringProp(
            kernel,
            currentRefs[i]!.value,
            WidgetOpcode.TEXT,
            PROP_TEXT_STRING,
            `B${iter}-${i}`,
          );
          setHostBgColor(
            kernel,
            currentRefs[i]!.badge,
            ACCENT_RGBA[(i + iter + 1) % ACCENT_RGBA.length]!,
          );
        }
        computeLayout(kernel, rootId, widthDp, heightDp);
        flush(kernel);
        runtime.settleHostLayout();
        const tBatchMs = nsToMs(nowNs() - tBatchStart);
        const cBatch = verifyRows(runtime, kernel, stageId, currentRefs, `B${iter}-99`);
        if (!cBatch.ok) errors++;
        batchUpdate100Ms.push(tBatchMs);

        // 4. Single-node update on live 500-node tree
        const tSingleStart = nowNs();
        setWidgetStringProp(
          kernel,
          currentRefs[99]!.value,
          WidgetOpcode.TEXT,
          PROP_TEXT_STRING,
          `S${iter}-99`,
        );
        computeLayout(kernel, rootId, widthDp, heightDp);
        flush(kernel);
        runtime.settleHostLayout();
        const tSingleMs = nsToMs(nowNs() - tSingleStart);
        const cSingle = verifyRows(runtime, kernel, stageId, currentRefs, `S${iter}-99`);
        if (!cSingle.ok) errors++;
        singleUpdate1Ms.push(tSingleMs);
      }

      const summary = {
        engine: 'ns-experiment-napi-masonkit',
        // Timed regions include the host Android measure/layout pass (settleHostLayout), like the
        // pure-Android baseline's synchronous measure()/layout().
        includesHostLayout: true,
        widthPx,
        widthDp,
        density,
        iterations: ITERS,
        errors,
        mount100Ms: mount100Ms.map((v) => Number(v.toFixed(3))),
        mount500Ms: mount500Ms.map((v) => Number(v.toFixed(3))),
        batchUpdate100Ms: batchUpdate100Ms.map((v) => Number(v.toFixed(3))),
        singleUpdate1Ms: singleUpdate1Ms.map((v) => Number(v.toFixed(3))),
        median: {
          mount100Ms: Number(median(mount100Ms).toFixed(3)),
          mount500Ms: Number(median(mount500Ms).toFixed(3)),
          batchUpdate100Ms: Number(median(batchUpdate100Ms).toFixed(3)),
          singleUpdate1Ms: Number(median(singleUpdate1Ms).toFixed(3)),
        },
      };

      const statusMsg =
        `100n: ${summary.median.mount100Ms}ms | 500n: ${summary.median.mount500Ms}ms | ` +
        `batch100: ${summary.median.batchUpdate100Ms}ms | single1: ${summary.median.singleUpdate1Ms}ms | err=${errors}`;
      setWidgetStringProp(kernel, headerStatus, WidgetOpcode.TEXT, PROP_TEXT_STRING, statusMsg);
      computeLayout(kernel, rootId, widthDp, heightDp);
      flush(kernel);

      logBench(`JSON ${JSON.stringify(summary)}`);
      logBench(`DONE engine=ns-experiment-napi-masonkit errors=${errors}`);
    } catch (err) {
      logBench(`ERROR ${(err as Error)?.stack ?? String(err)}`);
    }
  };

  const HandlerCtor = g.android?.os?.Handler;
  const mainLooper = g.android?.os?.Looper?.getMainLooper();
  const RunnableCtor = g.java?.lang?.Runnable;
  if (HandlerCtor && mainLooper && RunnableCtor) {
    const handler = new HandlerCtor(mainLooper);
    // Start only after the host container's first Android layout pass: before it, the root has
    // no real window size, so every timed layout runs against a provisional size and the first
    // traversal after the run redoes it (outside the timed region).
    let waitedMs = 0;
    const startWhenLaidOut = () => {
      if (runtime.isHostLaidOut() || waitedMs >= 5000) {
        handler.postDelayed(new RunnableCtor({ run: runBench }), 150);
        return;
      }
      waitedMs += 16;
      handler.postDelayed(new RunnableCtor({ run: startWhenLaidOut }), 16);
    };
    startWhenLaidOut();
  } else {
    runBench();
  }
}

bootstrap();
