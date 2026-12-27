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

/** @ns-experiment (C11 kernel + N-API + MasonKit) implementation of benchmarks/SPEC.md. */

const TAG = 'NS_BENCH_V2';
const ITERS = 5;
const ACCENT = [0x6c5ce7ff, 0x0984e3ff, 0x00b894ff, 0xe84393ff, 0xfdcb6eff, 0xff6600ff, 0x38bdf8ff];
const BG_CANVAS = 0x0f172aff;
const BG_SURFACE = 0x1e293bff;
const TEXT_LIGHT = 0xf8fafcff;
const TEXT_WHITE = 0xffffffff;
const TEXT_CYAN = 0x38bdf8ff;
const STR_OVERFLOW_X = 108;
const STR_OVERFLOW_Y = 109;
const PROP_CORNER_RADIUS = 1;
const PROP_TEXT = 1;
const PROP_FONT_SIZE = 2;
const PROP_COLOR = 3;
const PROP_ALIGN = 4;
const PROP_BOLD = 6;

interface Row {
  row: NodeId;
  badge: NodeId;
  title: NodeId;
  value: NodeId;
}

function autoTitle(index: number): string {
  const mod = index % 3;
  if (mod === 0) return `Row #${index} — Auto text`;
  if (mod === 1) return `Benchmark Row #${index} — Measuring multi-line intrinsic text layout in NativeScript`;
  return `Benchmark Row #${index} — Auto-sized paragraph wrapping across multiple lines to exercise native text measurement, line breaking, and vertical relayout propagation`;
}

function computeAutoFixtureHash(count = 100): string {
  const lines: string[] = [];
  for (let i = 0; i < count; i++) lines.push(autoTitle(i));
  const str = lines.join('\n');
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    let cp = str.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < str.length) {
      const lo = str.charCodeAt(++i);
      cp = ((cp - 0xd800) << 10) + (lo - 0xdc00) + 0x10000;
    }
    if (cp < 0x80) {
      hash = Math.imul(hash ^ cp, 0x01000193) >>> 0;
    } else if (cp < 0x800) {
      hash = Math.imul(hash ^ (0xc0 | (cp >> 6)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | (cp & 0x3f)), 0x01000193) >>> 0;
    } else if (cp < 0x10000) {
      hash = Math.imul(hash ^ (0xe0 | (cp >> 12)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | ((cp >> 6) & 0x3f)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | (cp & 0x3f)), 0x01000193) >>> 0;
    } else {
      hash = Math.imul(hash ^ (0xf0 | (cp >> 18)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | ((cp >> 12) & 0x3f)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | ((cp >> 6) & 0x3f)), 0x01000193) >>> 0;
      hash = Math.imul(hash ^ (0x80 | (cp & 0x3f)), 0x01000193) >>> 0;
    }
  }
  return hash.toString(16).padStart(8, '0');
}

interface Runtime {
  installNapiBindings(): boolean;
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  getDensity(): number;
  snapshotStateJson(): string;
  afterNextFrame(done: unknown): void;
  probeNextFrame(done: unknown): void;
  getLastFrameTraversalNs(): number;
  reportFullyDrawn(): void;
}

interface AndroidGlobals {
  __nsExperimentNativeKernel?: NativeKernelAddon;
  android?: {
    os?: { Handler?: new (looper: unknown) => { post(r: unknown): boolean; postDelayed(r: unknown, ms: number): boolean }; Looper?: { getMainLooper(): unknown } };
    util?: { Log?: { i(tag: string, msg: string): number } };
  };
  java?: { lang?: { System?: { nanoTime(): number | bigint }; Runnable?: new (impl: { run(): void }) => unknown } };
  com?: { tns?: { NativeScriptApplication?: { getInstance(): unknown } } };
  org?: { nativescript?: { experiment?: { NsAndroidRuntime?: { getInstance(ctx: unknown): Runtime } } } };
}

const g = globalThis as unknown as AndroidGlobals;
const log = (msg: string) => g.android?.util?.Log?.i(TAG, msg);
const nowNs = () => Number(g.java?.lang?.System?.nanoTime?.() ?? Date.now() * 1e6);

function buildRows(kernel: Kernel, stage: NodeId, count: number, autoText: boolean): Row[] {
  const rows: Row[] = new Array(count);
  const r10 = f32ToU32(10);
  const r8 = f32ToU32(8);
  const f14 = f32ToU32(14);
  const f12 = f32ToU32(12);
  for (let i = 0; i < count; i++) {
    const row = createNode(kernel, WidgetOpcode.VIEW);
    setStyleI32(kernel, row, StyleProp.DISPLAY, DisplayMode.FLEX);
    setStyleI32(kernel, row, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    setStyleI32(kernel, row, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
    setStyleF32(kernel, row, StyleProp.FLEX_SHRINK, 0);
    if (autoText) {
      setStyleF32(kernel, row, StyleProp.MIN_HEIGHT, 56, StyleUnit.POINTS);
      setStyleF32(kernel, row, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
    } else {
      setStyleF32(kernel, row, StyleProp.HEIGHT, 56, StyleUnit.POINTS);
    }
    setStyleEdgesF32(kernel, row, StyleProp.PADDING, 8, EdgeMask.VERTICAL);
    setStyleEdgesF32(kernel, row, StyleProp.PADDING, 10, EdgeMask.HORIZONTAL);
    setStyleEdgesF32(kernel, row, StyleProp.MARGIN, 8, EdgeMask.BOTTOM);
    setHostBgColor(kernel, row, BG_SURFACE);
    setWidgetProp(kernel, row, WidgetOpcode.VIEW, PROP_CORNER_RADIUS, r10);

    const badge = createNode(kernel, WidgetOpcode.VIEW);
    setStyleI32(kernel, badge, StyleProp.DISPLAY, DisplayMode.FLEX);
    setStyleI32(kernel, badge, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
    setStyleI32(kernel, badge, StyleProp.JUSTIFY_CONTENT, JustifyContent.CENTER);
    setStyleF32(kernel, badge, StyleProp.WIDTH, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badge, StyleProp.HEIGHT, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badge, StyleProp.FLEX_SHRINK, 0);
    setHostBgColor(kernel, badge, ACCENT[i % ACCENT.length]!);
    setWidgetProp(kernel, badge, WidgetOpcode.VIEW, PROP_CORNER_RADIUS, r8);

    const badgeText = createNode(kernel, WidgetOpcode.TEXT);
    setStyleF32(kernel, badgeText, StyleProp.WIDTH, 40, StyleUnit.POINTS);
    setStyleF32(kernel, badgeText, StyleProp.HEIGHT, 20, StyleUnit.POINTS);
    setWidgetStringProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_TEXT, `R${i}`);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_FONT_SIZE, f12);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_COLOR, TEXT_WHITE);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_ALIGN, 1);
    setWidgetProp(kernel, badgeText, WidgetOpcode.TEXT, PROP_BOLD, 1);
    appendChild(kernel, badge, badgeText);

    const title = createNode(kernel, WidgetOpcode.TEXT);
    setStyleF32(kernel, title, StyleProp.FLEX_GROW, 1);
    setStyleF32(kernel, title, StyleProp.FLEX_SHRINK, 1);
    if (autoText) {
      setStyleF32(kernel, title, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
    } else {
      setStyleF32(kernel, title, StyleProp.HEIGHT, 22, StyleUnit.POINTS);
    }
    setStyleEdgesF32(kernel, title, StyleProp.MARGIN, 10, EdgeMask.LEFT);
    setWidgetStringProp(kernel, title, WidgetOpcode.TEXT, PROP_TEXT, autoText ? autoTitle(i) : `Benchmark Row #${i} — NativeScript`);
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_FONT_SIZE, f14);
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_COLOR, TEXT_LIGHT);
    setWidgetProp(kernel, title, WidgetOpcode.TEXT, PROP_BOLD, 1);

    const value = createNode(kernel, WidgetOpcode.TEXT);
    if (autoText) {
      setStyleF32(kernel, value, StyleProp.MIN_WIDTH, 56, StyleUnit.POINTS);
      setStyleF32(kernel, value, StyleProp.WIDTH, 0, StyleUnit.AUTO);
      setStyleF32(kernel, value, StyleProp.HEIGHT, 0, StyleUnit.AUTO);
      setStyleEdgesF32(kernel, value, StyleProp.MARGIN, 8, EdgeMask.LEFT);
    } else {
      setStyleF32(kernel, value, StyleProp.WIDTH, 72, StyleUnit.POINTS);
      setStyleF32(kernel, value, StyleProp.HEIGHT, 20, StyleUnit.POINTS);
    }
    setStyleF32(kernel, value, StyleProp.FLEX_SHRINK, 0);
    setWidgetStringProp(kernel, value, WidgetOpcode.TEXT, PROP_TEXT, `${i * 3} ops`);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_FONT_SIZE, f12);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_COLOR, TEXT_CYAN);
    setWidgetProp(kernel, value, WidgetOpcode.TEXT, PROP_ALIGN, 2);

    appendChild(kernel, row, badge);
    appendChild(kernel, row, title);
    appendChild(kernel, row, value);
    appendChild(kernel, stage, row);
    rows[i] = { row, badge, title, value };
  }
  return rows;
}

interface SnapNode {
  id: number;
  androidBounds?: { left: number; top: number; right: number; bottom: number };
  text?: string;
}

function bootstrap(): void {
  const runtime = g.org?.nativescript?.experiment?.NsAndroidRuntime?.getInstance(
    g.com?.tns?.NativeScriptApplication?.getInstance(),
  );
  const Runnable = g.java?.lang?.Runnable;
  const HandlerCtor = g.android?.os?.Handler;
  const looper = g.android?.os?.Looper?.getMainLooper();
  if (!runtime || !Runnable || !HandlerCtor || !looper) {
    log('ERROR runtime, Runnable, or Handler unavailable');
    return;
  }
  if (!runtime.installNapiBindings() || !g.__nsExperimentNativeKernel) {
    log('ERROR N-API kernel unavailable');
    return;
  }
  const handler = new HandlerCtor(looper);
  const post = (fn: () => void) => handler.post(new Runnable({ run: fn }));
  const afterNextFrame = (fn: () => void) => runtime.afterNextFrame(new Runnable({ run: fn }));

  // Default ring capacity: overflow now drains synchronously instead of dropping commands.
  const kernel = createKernel({ nativeAddon: g.__nsExperimentNativeKernel, useNativeUiBackend: true });
  const density = runtime.getDensity() || 1;
  const w = Math.max(320, Math.round(runtime.getViewportWidthDp() || 411));
  const h = Math.max(600, Math.round(runtime.getViewportHeightDp() || 838));

  const root = createNode(kernel, WidgetOpcode.VIEW);
  setRoot(kernel, root);
  setStyleI32(kernel, root, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, root, StyleProp.WIDTH, w, StyleUnit.POINTS);
  setStyleF32(kernel, root, StyleProp.HEIGHT, h, StyleUnit.POINTS);
  setWidgetStringProp(kernel, root, WidgetOpcode.VIEW, STR_OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, root, WidgetOpcode.VIEW, STR_OVERFLOW_Y, 'hidden');
  setHostBgColor(kernel, root, BG_CANVAS);

  const scroll = createNode(kernel, WidgetOpcode.SCROLL);
  setStyleI32(kernel, scroll, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, scroll, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, scroll, StyleProp.FLEX_GROW, 1);
  setStyleF32(kernel, scroll, StyleProp.FLEX_SHRINK, 1);
  setStyleF32(kernel, scroll, StyleProp.FLEX_BASIS, 0, StyleUnit.POINTS);
  setStyleF32(kernel, scroll, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setWidgetStringProp(kernel, scroll, WidgetOpcode.VIEW, STR_OVERFLOW_X, 'hidden');
  setWidgetStringProp(kernel, scroll, WidgetOpcode.VIEW, STR_OVERFLOW_Y, 'scroll');
  setHostBgColor(kernel, scroll, BG_CANVAS);

  const stage = createNode(kernel, WidgetOpcode.VIEW);
  setStyleI32(kernel, stage, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, stage, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, stage, StyleProp.FLEX_SHRINK, 0);
  setStyleEdgesF32(kernel, stage, StyleProp.PADDING, 12, EdgeMask.ALL);
  setHostBgColor(kernel, stage, BG_CANVAS);
  appendChild(kernel, scroll, stage);
  appendChild(kernel, root, scroll);
  computeLayout(kernel, root, w, h);
  flush(kernel);

  let autoText = false;
  try {
    const rtAny = runtime as unknown as { getCurrentActivity?: () => { getIntent?: () => { getStringExtra?: (k: string) => string | null } } };
    const variantExtra = rtAny.getCurrentActivity?.()?.getIntent?.()?.getStringExtra?.('variant');
    autoText = variantExtra === 'auto-text';
  } catch {
    autoText = false;
  }

  let rows: Row[] = [];
  let errors = 0;

  const snapshot = () => {
    const snap = JSON.parse(runtime.snapshotStateJson()) as { nodes: SnapNode[] };
    const byId = new Map<number, SnapNode>();
    for (const n of snap.nodes) byId.set(n.id, n);
    return byId;
  };
  const verify = (expectedLast: string, count: number) => {
    const byId = snapshot();
    const last = rows[count - 1];
    return rows.length === count && last !== undefined && byId.get(last.value)?.text === expectedLast &&
      (byId.get(last.row)?.androidBounds?.bottom ?? 0) > 0;
  };
  const sample = (wl: string, iter: number, syncMs: number, frameMs: number, ok: boolean) => {
    if (!ok) errors++;
    if (iter >= 0) log(`SAMPLE ${JSON.stringify({ wl, iter, syncMs, frameMs, ok })}`);
  };
  const measure = (work: () => void, done: (syncMs: number, frameMs: number) => void) => {
    const t0 = nowNs();
    work();
    const syncNs = nowNs() - t0;
    runtime.probeNextFrame(
      new Runnable({ run: () => done(syncNs / 1e6, (syncNs + Number(runtime.getLastFrameTraversalNs())) / 1e6) }),
    );
  };

  type Step = (next: () => void) => void;
  const mount = (wl: string, iter: number, count: number): Step => (next) => {
    for (const r of rows) destroyNode(kernel, r.row);
    rows = [];
    computeLayout(kernel, root, w, h);
    flush(kernel);
    afterNextFrame(() =>
      measure(
        () => {
          rows = buildRows(kernel, stage, count, autoText);
          computeLayout(kernel, root, w, h);
          flush(kernel);
        },
        (s, f) => {
          sample(wl, iter, s, f, verify(`${(count - 1) * 3} ops`, count));
          next();
        },
      ),
    );
  };
  const batch = (iter: number): Step => (next) =>
    measure(
      () => {
        for (let i = 0; i < 100; i++) {
          if (autoText) {
            setWidgetStringProp(kernel, rows[i]!.value, WidgetOpcode.TEXT, PROP_TEXT, `B${iter}-${i} (+${(i % 5) * 123})`);
            setWidgetStringProp(kernel, rows[i]!.title, WidgetOpcode.TEXT, PROP_TEXT, autoTitle(i + iter + 1));
          } else {
            setWidgetStringProp(kernel, rows[i]!.value, WidgetOpcode.TEXT, PROP_TEXT, `B${iter}-${i}`);
          }
          setHostBgColor(kernel, rows[i]!.badge, ACCENT[(i + iter + 1) % ACCENT.length]!);
        }
        computeLayout(kernel, root, w, h);
        flush(kernel);
      },
      (s, f) => {
        const expected = autoText ? `B${iter}-99 (+${(99 % 5) * 123})` : `B${iter}-99`;
        sample(autoText ? 'auto_batch100' : 'batch100', iter, s, f, verify(expected, 100));
        next();
      },
    );
  const single = (iter: number): Step => (next) =>
    measure(
      () => {
        if (autoText) {
          setWidgetStringProp(kernel, rows[99]!.value, WidgetOpcode.TEXT, PROP_TEXT, `S${iter}-99 (+999)`);
          setWidgetStringProp(kernel, rows[99]!.title, WidgetOpcode.TEXT, PROP_TEXT, autoTitle(99 + iter + 2));
        } else {
          setWidgetStringProp(kernel, rows[99]!.value, WidgetOpcode.TEXT, PROP_TEXT, `S${iter}-99`);
        }
        computeLayout(kernel, root, w, h);
        flush(kernel);
      },
      (s, f) => {
        const expected = autoText ? `S${iter}-99 (+999)` : `S${iter}-99`;
        sample(autoText ? 'auto_single1' : 'single1', iter, s, f, verify(expected, 100));
        next();
      },
    );
  const geom: Step = (next) => {
    const byId = snapshot();
    const b = (id: NodeId) => byId.get(id)?.androidBounds ?? { left: 0, top: 0, right: 0, bottom: 0 };
    const first = b(rows[0]!.row);
    const last = b(rows[rows.length - 1]!.row);
    const st = b(stage);
    const baseGeom: Record<string, unknown> = {
      rowW: Math.round((first.right - first.left) / density),
      rowH: Math.round((first.bottom - first.top) / density),
      lastRowTop: Math.round(last.top / density),
      stageH: Math.round((st.bottom - st.top) / density),
    };
    if (autoText) {
      const r1 = b(rows[1]!.row);
      const r2 = b(rows[2]!.row);
      baseGeom.autoRowH0 = Math.round((first.bottom - first.top) / density);
      baseGeom.autoRowH1 = Math.round((r1.bottom - r1.top) / density);
      baseGeom.autoRowH2 = Math.round((r2.bottom - r2.top) / density);
      baseGeom.fixtureHash = computeAutoFixtureHash(100);
    }
    log(`GEOM ${JSON.stringify(baseGeom)}`);
    next();
  };

  afterNextFrame(() => {
    runtime.reportFullyDrawn();
    handler.postDelayed(
      new Runnable({
        run: () => {
          try {
            const variant = autoText ? 'auto-text' : 'fixed';
            const m100 = autoText ? 'auto_mount100' : 'mount100';
            const m500 = autoText ? 'auto_mount500' : 'mount500';
            log(`META ${JSON.stringify({ engine: 'ns-experiment', variant, density, widthDp: w })}`);
            const steps: Step[] = [mount(m500, -1, 100), batch(-1)];
            for (let iter = 0; iter < ITERS; iter++) {
              steps.push(mount(m100, iter, 20), mount(m500, iter, 100));
              if (iter === 0) steps.push(geom);
              steps.push(batch(iter), single(iter));
            }
            let idx = 0;
            const step = () => {
              if (idx < steps.length) {
                const s = steps[idx++]!;
                post(() => s(step));
              } else {
                log(`DONE ${JSON.stringify({ errors })}`);
              }
            };
            step();
          } catch (err) {
            log(`ERROR ${String((err as Error)?.stack ?? err).replace(/\n/g, ' ')}`);
          }
        },
      }),
      150,
    );
  });
}

bootstrap();
