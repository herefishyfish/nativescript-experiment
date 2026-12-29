import {
  DisplayMode,
  EdgeMask,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  createKernel,
  createNode,
  flush,
  removeChild,
  setHostBgColor,
  setRoot,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetPropF32,
  setWidgetStringProp,
  type NativeKernelAddon,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  MASON_CREATE_FLAGS,
  RGBA_BG,
  RGBA_MUTED,
  RGBA_SURFACE,
  TEXT_PROP_COLOR,
  TEXT_PROP_FONT_SIZE,
  TEXT_PROP_MAX_LINES,
  TEXT_PROP_TEXT,
  buildScenario,
  type Built,
} from './scenarios';
import { fixtureFor, type ScenarioFixture } from './shared/generate';
import { LOG_PREFIX, parseLaunchUrl, type AppId } from './shared/protocol';
import { runPlan, type BenchAdapter } from './shared/runner';
import { getScenario, type ScenarioId, type Size } from './shared/scenarios';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

interface MasonAndroidRuntime {
  installNapiBindings(): boolean;
  getHostContext(): any;
  getDensity(): number;
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  getNativeView(nodeId: number): any;
  layoutGetRect(nodeId: number, outRect: any): boolean;
  getRegisteredBackendNames(): any;
  getNodeCount(): number;
  snapshotStateJson(): string;
  reportFullyDrawn?(): void;
}

const APP_ID: AppId = 'bench-mason-xplat';
const LOG_TAG = 'XPLATBENCH';

const CORE_SCENARIOS: readonly ScenarioId[] = [
  'nested-chain',
  'tree-fanout',
  'flex-wrap-tiles',
  'grid-dashboard',
  'text-flow',
  'styled-cards',
  'relayout-resize',
  'relayout-style',
  'insert-remove',
];

function log(msg: string): void {
  android.util.Log.i(LOG_TAG, msg);
}

function now(): number {
  return Number(java.lang.System.nanoTime()) / 1e6;
}

function gc(): void {
  const g = globalThis as any;
  if (typeof g.__collect === 'function') g.__collect();
  else if (typeof g.gc === 'function') g.gc();
  java.lang.Runtime.getRuntime().gc();
}

function installTimers(handler: any): void {
  const g = globalThis as any;
  if (typeof g.setTimeout === 'function') return;
  let nextId = 1;
  const tasks = new Map<number, any>();
  g.setTimeout = (fn: (...args: any[]) => void, ms = 0, ...args: any[]) => {
    const id = nextId++;
    const r = new java.lang.Runnable({
      run() {
        tasks.delete(id);
        fn(...args);
      },
    });
    tasks.set(id, r);
    const delay = Math.max(0, Math.floor(Number(ms) || 0));
    if (delay === 0) handler.post(r);
    else handler.postDelayed(r, delay);
    return id;
  };
  g.clearTimeout = (id: number) => {
    const r = tasks.get(id);
    if (r) {
      tasks.delete(id);
      handler.removeCallbacks(r);
    }
  };
}

function createAndroidHttp(): NonNullable<BenchAdapter['http']> {
  const policy = new android.os.StrictMode.ThreadPolicy.Builder().permitAll().build();
  android.os.StrictMode.setThreadPolicy(policy);

  return (url, init) =>
    Promise.resolve().then(() => {
      const conn = new java.net.URL(url).openConnection();
      conn.setConnectTimeout(15000);
      conn.setReadTimeout(30000);
      const method = init?.method ?? 'GET';
      conn.setRequestMethod(method);
      if (init?.headers) {
        for (const [k, v] of Object.entries(init.headers)) {
          conn.setRequestProperty(k, v);
        }
      }
      if (init?.body !== undefined) {
        conn.setDoOutput(true);
        const bytes = new java.lang.String(init.body).getBytes('UTF-8');
        conn.setFixedLengthStreamingMode(bytes.length);
        const os = conn.getOutputStream();
        os.write(bytes);
        os.flush();
        os.close();
      }
      const status = Number(conn.getResponseCode());
      const ok = status >= 200 && status < 300;
      const stream = ok ? conn.getInputStream() : conn.getErrorStream();
      let text = '';
      if (stream) {
        const br = new java.io.BufferedReader(new java.io.InputStreamReader(stream, 'UTF-8'));
        const sb = new java.lang.StringBuilder();
        let line: string | null;
        while ((line = br.readLine()) !== null) {
          sb.append(line);
        }
        br.close();
        text = String(sb.toString());
      }
      conn.disconnect();
      return {
        ok,
        status,
        async json() {
          return text ? JSON.parse(text) : {};
        },
      };
    });
}

function createFrameTools() {
  const choreographer = android.view.Choreographer.getInstance();

  const nextFrame = (cb: () => void) => {
    choreographer.postFrameCallback(
      new android.view.Choreographer.FrameCallback({
        doFrame() {
          cb();
        },
      }),
    );
  };

  const nextFrames = (n = 1): Promise<void> =>
    new Promise((resolve) => {
      let left = n;
      const tick = () => {
        if (--left <= 0) resolve();
        else nextFrame(tick);
      };
      nextFrame(tick);
    });

  const waitPainted = (native: any): Promise<{ end: number; marks: { layout: number } }> => {
    if (!native || typeof native.addOnLayoutChangeListener !== 'function') {
      return Promise.reject(new Error('sentinel has no Android native View'));
    }
    return new Promise((resolve) => {
      let fired = false;
      const listener = new android.view.View.OnLayoutChangeListener({
        onLayoutChange() {
          if (fired) return;
          fired = true;
          const layout = now();
          native.removeOnLayoutChangeListener(listener);
          nextFrame(() => resolve({ end: now(), marks: { layout } }));
        },
      });
      native.addOnLayoutChangeListener(listener);
    });
  };

  return { nextFrames, waitPainted };
}

interface TreeStats {
  totalViews: number;
  collapsedViews: number;
  collapsedSamples: string[];
}

function inspectNativeTree(rootNative: any): TreeStats {
  let totalViews = 0;
  let collapsedViews = 0;
  const collapsedSamples: string[] = [];
  const stack: any[] = [rootNative];
  while (stack.length > 0) {
    const v = stack.pop();
    if (!v) continue;
    totalViews++;
    const w = Number(v.getWidth());
    const h = Number(v.getHeight());
    if (w <= 0 || h <= 0) {
      collapsedViews++;
      if (collapsedSamples.length < 5) {
        collapsedSamples.push(`${v.getClass().getSimpleName()}(${w}x${h})`);
      }
    }
    if (v instanceof android.view.ViewGroup) {
      const n = Number(v.getChildCount());
      for (let i = n - 1; i >= 0; i--) {
        stack.push(v.getChildAt(i));
      }
    }
  }
  return { totalViews, collapsedViews, collapsedSamples };
}

function viewBounds(v: any) {
  const loc = Array.create('int', 2);
  v.getLocationOnScreen(loc);
  return {
    x: Number(loc[0]),
    y: Number(loc[1]),
    top: Number(v.getTop()),
    w: Number(v.getWidth()),
    h: Number(v.getHeight()),
    shown: Boolean(v.isShown()),
  };
}

function readNodeRectDp(runtime: MasonAndroidRuntime, nodeId: NodeId): { x: number; y: number; w: number; h: number } | null {
  const arr = Array.create('float', 4);
  if (!runtime.layoutGetRect(nodeId, arr)) return null;
  return {
    x: Number(arr[0]),
    y: Number(arr[1]),
    w: Number(arr[2]),
    h: Number(arr[3]),
  };
}

function readMasonStats(scrollView: any): {
  rustNodes: number;
  dirtyRects: number;
  measureCalls: number;
  measureCacheHits: number;
  flattenedNodes: number;
  layoutUs: number;
} | null {
  try {
    const host = scrollView?.getContentHost?.() ?? scrollView?.contentHost;
    const backend = host?.getBackend$app_release?.() ?? host?.getBackend?.() ?? host?.backend;
    const stats = backend?.getLastStats?.();
    if (stats && Number(stats.length) >= 6) {
      return {
        rustNodes: Number(stats[0]),
        dirtyRects: Number(stats[1]),
        measureCalls: Number(stats[2]),
        measureCacheHits: Number(stats[3]),
        flattenedNodes: Number(stats[4]),
        layoutUs: Number(stats[5]),
      };
    }
  } catch {
    // Fallback below via snapshotStateJson if internal Kotlin accessor is mangled in release
  }
  return null;
}

function startApp(activity: any, runtime: MasonAndroidRuntime, handler: any): void {
  installTimers(handler);

  const g = globalThis as any;
  if (!runtime.installNapiBindings() || !g.__nsExperimentNativeKernel) {
    throw new Error('Failed to install N-API kernel bindings for bench-mason-xplat');
  }

  const nativeAddon: NativeKernelAddon = g.__nsExperimentNativeKernel;
  const kernel = createKernel({
    nativeAddon,
    useNativeUiBackend: true,
    capacity: 65536,
    slabCapacity: 2 * 1024 * 1024,
  });

  let sabFlushes = 0;
  let sabOps = 0;
  const flushSab = (): number => {
    const ops = flush(kernel);
    if (ops > 0) {
      sabFlushes++;
      sabOps += ops;
    }
    return ops;
  };

  // Root shell: flex column (width 100%, height 100%) -> [status (24dp), scroll (flex: 1)]
  const root = createNode(kernel, WidgetOpcode.VIEW, MASON_CREATE_FLAGS);
  setRoot(kernel, root);
  setStyleI32(kernel, root, StyleProp.DISPLAY, DisplayMode.FLEX);
  setStyleI32(kernel, root, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
  setStyleF32(kernel, root, StyleProp.WIDTH, 100, StyleUnit.PERCENT);
  setStyleF32(kernel, root, StyleProp.HEIGHT, 100, StyleUnit.PERCENT);
  setHostBgColor(kernel, root, RGBA_BG);

  const status = createNode(kernel, WidgetOpcode.TEXT, MASON_CREATE_FLAGS);
  setStyleF32(kernel, status, StyleProp.HEIGHT, 24, StyleUnit.POINTS);
  setStyleF32(kernel, status, StyleProp.FLEX_SHRINK, 0, StyleUnit.POINTS);
  setStyleEdgesF32(kernel, status, StyleProp.PADDING, 4, EdgeMask.VERTICAL);
  setStyleEdgesF32(kernel, status, StyleProp.PADDING, 8, EdgeMask.HORIZONTAL);
  setHostBgColor(kernel, status, RGBA_SURFACE);
  setWidgetStringProp(kernel, status, WidgetOpcode.TEXT, TEXT_PROP_TEXT, `${APP_ID} · ready`);
  setWidgetPropF32(kernel, status, WidgetOpcode.TEXT, TEXT_PROP_FONT_SIZE, 11);
  setWidgetProp(kernel, status, WidgetOpcode.TEXT, TEXT_PROP_COLOR, RGBA_MUTED);
  setWidgetProp(kernel, status, WidgetOpcode.TEXT, TEXT_PROP_MAX_LINES, 1);

  const scroll = createNode(kernel, WidgetOpcode.SCROLL, MASON_CREATE_FLAGS);
  setStyleF32(kernel, scroll, StyleProp.FLEX_GROW, 1, StyleUnit.POINTS);
  setStyleF32(kernel, scroll, StyleProp.FLEX_SHRINK, 1, StyleUnit.POINTS);
  setStyleF32(kernel, scroll, StyleProp.FLEX_BASIS, 0, StyleUnit.POINTS);
  setStyleF32(kernel, scroll, StyleProp.MIN_HEIGHT, 0, StyleUnit.POINTS);
  setHostBgColor(kernel, scroll, RGBA_BG);

  appendChild(kernel, root, status);
  appendChild(kernel, root, scroll);
  flushSab();
  runtime.reportFullyDrawn?.();

  const registeredBackends: string[] = [];
  if (typeof runtime.getRegisteredBackendNames === 'function') {
    const arr = runtime.getRegisteredBackendNames() as any;
    const len = Number(arr?.length ?? 0);
    for (let i = 0; i < len; i++) registeredBackends.push(String(arr[i]));
  }
  log(
    `${LOG_PREFIX}_BOOT ${JSON.stringify({
      sabActive: true,
      sabFlushes,
      sabOps,
      backends: registeredBackends,
    })}`,
  );

  const scrollNative = runtime.getNativeView(scroll);
  const contentHostNative = scrollNative?.getContentHost?.() ?? scrollNative?.contentHost ?? scrollNative;

  const setStatus = (t: string) => {
    setWidgetStringProp(kernel, status, WidgetOpcode.TEXT, TEXT_PROP_TEXT, t);
    flushSab();
  };

  const { nextFrames, waitPainted } = createFrameTools();
  const http = createAndroidHttp();

  let current: Built | null = null;
  let currentSentinelNative: any = null;
  const dm = activity.getResources().getDisplayMetrics();

  const clearCurrent = () => {
    if (!current) return;
    removeChild(kernel, scroll, current.root);
    current.destroyAll();
    current = null;
    currentSentinelNative = null;
    flushSab();
  };

  const adapter: BenchAdapter = {
    app: APP_ID,
    now,
    gc,
    log,
    http,
    info: () => ({
      platform: 'android',
      osVersion: String(android.os.Build.VERSION.RELEASE),
      deviceModel: `${android.os.Build.MANUFACTURER} ${android.os.Build.MODEL}`,
      framework: {
        engine: 'ns-mason-core v2.1.0 (headless Rust/Taffy, zero-AAR)',
        backend: 'NsMasonBackend (BACKEND_MASON=2, SAB)',
        androidRuntime: '@nativescript/android 9.2.0',
      },
      screenWidth: Number(dm.widthPixels) / Number(dm.density),
    }),
    align: () => nextFrames(1),
    async mount(f: ScenarioFixture) {
      if (current) clearCurrent();
      current = buildScenario(kernel, f);
      const built = now();
      appendChild(kernel, scroll, current.root);
      flushSab();
      const attached = now();
      currentSentinelNative = runtime.getNativeView(current.sentinel);
      const painted = await waitPainted(currentSentinelNative);
      return {
        end: painted.end,
        marks: { built, attached, ...painted.marks },
      };
    },
    async mutate(_f: ScenarioFixture, name: string) {
      if (!current?.mutate || !currentSentinelNative) return;
      const paintedPromise = waitPainted(currentSentinelNative);
      current.mutate(name);
      flushSab();
      return paintedPromise;
    },
    async unmount() {
      clearCurrent();
      await nextFrames(2);
    },
  };

  const runVerification = async (size: Size) => {
    const reports: Record<string, unknown>[] = [];
    let allOk = true;
    for (const sc of CORE_SCENARIOS) {
      const f = fixtureFor(sc, size);
      const def = getScenario(sc);
      setStatus(`${APP_ID} · verify ${sc}/${size}`);
      await nextFrames(1);
      const t0 = now();
      await adapter.mount(f);
      const mountMs = Number((now() - t0).toFixed(2));

      const stats = inspectNativeTree(contentHostNative);
      const sentinelBefore = viewBounds(currentSentinelNative);
      const targetBefore = current!.inspectTarget
        ? readNodeRectDp(runtime, current!.inspectTarget)
        : null;
      const hostChildCountBefore = Number(contentHostNative.getChildCount());
      const masonStats = readMasonStats(scrollNative);
      const totalRustNodes = Number(runtime.getNodeCount());
      // Snapshot count of flattened nodes (does not materialize views)
      let flattenedCount = masonStats?.flattenedNodes ?? -1;
      if (flattenedCount < 0) {
        try {
          const snap = JSON.parse(String(runtime.snapshotStateJson())) as {
            nodes?: { flattened?: boolean }[];
          };
          flattenedCount = (snap.nodes ?? []).filter((n) => n.flattened).length;
        } catch {
          flattenedCount = -1;
        }
      }

      let mutationOk = true;
      const mutationDetails: Record<string, unknown> = {};

      for (const m of def.mutations) {
        await nextFrames(1);
        const mt0 = now();
        await adapter.mutate(f, m);
        const mutMs = Number((now() - mt0).toFixed(2));
        const sb = viewBounds(currentSentinelNative);
        const tb = current!.inspectTarget ? readNodeRectDp(runtime, current!.inspectTarget) : null;
        const hostCC = Number(contentHostNative.getChildCount());
        mutationDetails[m] = {
          ms: mutMs,
          sentinel: sb,
          targetWDp: tb?.w,
          hostChildCount: hostCC,
        };

        if (m === 'shrink' && targetBefore && tb) {
          const ratio = tb.w / targetBefore.w;
          if (Math.abs(ratio - 0.8) > 0.02) mutationOk = false;
        } else if (m === 'grow' && targetBefore && tb) {
          if (Math.abs(tb.w - targetBefore.w) > 2) mutationOk = false;
        } else if (m === 'restyle') {
          if (sb.top <= sentinelBefore.top) mutationOk = false;
        } else if (m === 'restore') {
          if (Math.abs(sb.top - sentinelBefore.top) > 2) mutationOk = false;
        } else if (m === 'insert') {
          if (hostCC !== hostChildCountBefore + 100 || sb.top <= sentinelBefore.top) {
            mutationOk = false;
          }
        } else if (m === 'remove') {
          if (hostCC !== hostChildCountBefore || Math.abs(sb.top - sentinelBefore.top) > 2) {
            mutationOk = false;
          }
        }
      }

      const ok =
        stats.totalViews > 1 &&
        stats.collapsedViews === 0 &&
        sentinelBefore.w > 0 &&
        sentinelBefore.h > 0 &&
        sentinelBefore.top > 0 &&
        sentinelBefore.shown &&
        mutationOk;
      if (!ok) allOk = false;

      const entry = {
        scenario: sc,
        size,
        hash: f.hash,
        ok,
        mountMs,
        totalViews: stats.totalViews,
        rustNodes: totalRustNodes,
        flattenedNodes: flattenedCount,
        collapsedViews: stats.collapsedViews,
        collapsedSamples: stats.collapsedSamples,
        sentinel: sentinelBefore,
        masonStats,
        mutations: mutationDetails,
      };
      reports.push(entry);
      log(`${LOG_PREFIX}_VERIFY ${JSON.stringify(entry)}`);
      await adapter.unmount();
    }
    setStatus(`${APP_ID} · verify ${allOk ? 'PASS' : 'FAIL'} (${reports.length} scenarios)`);
    log(
      `${LOG_PREFIX}_VERIFY_DONE ${JSON.stringify({
        ok: allOk,
        count: reports.length,
        sabActive: true,
        sabFlushes,
        sabOps,
        backends: registeredBackends,
      })}`,
    );
  };

  const launchUrl = activity.getIntent()?.getDataString();
  const cmd = parseLaunchUrl(launchUrl ? String(launchUrl) : null);

  if (cmd?.mode === 'run') {
    runPlan(adapter, cmd.host, cmd.runId, (s) => {
      if (s.iteration === 0) {
        setStatus(`${APP_ID} · ${s.phase} ${s.caseIndex + 1}/${s.caseCount} ${s.label}`);
      }
    }).catch((err) => {
      log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: String(err?.stack ?? err) })}`);
    });
  } else if (cmd?.mode === 'show') {
    const f = fixtureFor(cmd.scenario, cmd.size);
    setStatus(`${APP_ID} · ${cmd.scenario}/${cmd.size}`);
    const t0 = now();
    adapter
      .mount(f)
      .then(() => {
        const ms = (now() - t0).toFixed(1);
        const stats = inspectNativeTree(contentHostNative);
        setStatus(`${APP_ID} · ${cmd.scenario}/${cmd.size} · ${ms} ms`);
        log(
          `${LOG_PREFIX}_SHOW ${JSON.stringify({
            scenario: cmd.scenario,
            size: cmd.size,
            hash: f.hash,
            ms: Number(ms),
            ...stats,
          })}`,
        );
      })
      .catch((err) => {
        log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: String(err?.stack ?? err) })}`);
      });
  } else {
    const size: Size = cmd?.mode === 'verify' ? cmd.size : 'S';
    runVerification(size).catch((err) => {
      log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: String(err?.stack ?? err) })}`);
    });
  }
}

function bootstrap(): void {
  const runtime: MasonAndroidRuntime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
    com.tns.NativeScriptApplication.getInstance(),
  );
  const handler = new android.os.Handler(android.os.Looper.getMainLooper());

  let attempts = 0;
  const waitForActivity = () => {
    const ctx = runtime.getHostContext();
    if (ctx instanceof android.app.Activity) {
      try {
        startApp(ctx, runtime, handler);
      } catch (err: any) {
        log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: String(err?.stack ?? err) })}`);
      }
      return;
    }
    if (++attempts < 200) {
      handler.postDelayed(new java.lang.Runnable({ run: waitForActivity }), 10);
    } else {
      log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: 'Timed out waiting for NsExperimentMainActivity' })}`);
    }
  };
  handler.post(new java.lang.Runnable({ run: waitForActivity }));
}

bootstrap();
