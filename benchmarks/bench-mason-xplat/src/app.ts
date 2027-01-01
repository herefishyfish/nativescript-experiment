import {
  MasonBatchEncoder,
  MasonBatchNodeKind,
  MasonBatchScrollFlag,
} from '@ns-experiment/layout-mason';
import {
  ARGB_BG,
  ARGB_MUTED,
  ARGB_SURFACE,
  buildScenario,
  type BatchBuildCtx,
  type Built,
} from './scenarios';
import { fixtureFor, type ScenarioFixture } from './shared/generate';
import { LOG_PREFIX, parseLaunchUrl, type AppId } from './shared/protocol';
import { runPlan, type BenchAdapter } from './shared/runner';
import { getScenario, type ScenarioId, type Size } from './shared/scenarios';
import { DIM, MasonStyleWriter } from './style-writer';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

interface NsHostRuntime {
  getHostContext(): any;
  setStandardRootView(view: any): void;
  reportFullyDrawn?(): void;
}

const APP_ID: AppId = 'bench-mason-xplat';
const LOG_TAG = 'XPLATBENCH';

// Permanent node IDs for app chrome (scenario IDs allocate from 16..65535 and reset on unmount)
const NODE_FRAME = 1;
const NODE_STATUS = 2;
const NODE_SCROLL = 3;
const SCENARIO_ID_BASE = 16;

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

function formatErr(err: any): string {
  const msg = String(err?.message ?? err);
  const stack = err?.stack ? String(err.stack) : '';
  return stack && !stack.includes(msg) ? `${msg}\n${stack}` : stack || msg;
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

  const waitPainted = (native: any): Promise<{ end: number; layout: number }> => {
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
          nextFrame(() => resolve({ end: now(), layout }));
        },
      });
      native.addOnLayoutChangeListener(listener);
    });
  };

  return { nextFrames, waitPainted };
}

/**
 * Reusable zero-copy DirectByteBuffer bridge to `NsMasonBatchAndroid.exec(ctx, cmdBuf, cmdLen, strBuf, strLen)`.
 * Allocates off-heap direct buffers ONCE and exposes them to V8 via `ArrayBuffer.from(directBuf)`
 * so flushing a `MasonBatchEncoder` does a single native memcpy + 1 JNI crossing (zero per-frame GC).
 */
class DirectBatchBridge {
  private cmdDirect: any = null;
  private cmdView: Uint8Array | null = null;
  private cmdCap = 0;

  private strDirect: any = null;
  private strView: Uint8Array | null = null;
  private strCap = 0;

  readonly zeroCopySupported: boolean;

  constructor(initialCmdCap = 512 * 1024, initialStrCap = 256 * 1024) {
    const abFrom = (ArrayBuffer as any).from;
    let supported = false;
    if (typeof abFrom === 'function') {
      try {
        this.allocCmd(initialCmdCap);
        this.allocStr(initialStrCap);
        supported = true;
      } catch {
        supported = false;
      }
    }
    this.zeroCopySupported = supported;
  }

  private allocCmd(cap: number): void {
    const direct = java.nio.ByteBuffer.allocateDirect(cap).order(java.nio.ByteOrder.LITTLE_ENDIAN);
    const ab: ArrayBuffer = (ArrayBuffer as any).from(direct);
    this.cmdDirect = direct;
    this.cmdView = new Uint8Array(ab);
    this.cmdCap = cap;
  }

  private allocStr(cap: number): void {
    const direct = java.nio.ByteBuffer.allocateDirect(cap).order(java.nio.ByteOrder.LITTLE_ENDIAN);
    const ab: ArrayBuffer = (ArrayBuffer as any).from(direct);
    this.strDirect = direct;
    this.strView = new Uint8Array(ab);
    this.strCap = cap;
  }

  exec(context: any, batchClass: any, commands: Uint8Array, strings: Uint8Array): number {
    const cmdLen = commands.byteLength;
    const strLen = strings.byteLength;

    if (this.zeroCopySupported) {
      if (cmdLen > this.cmdCap) {
        let next = Math.max(this.cmdCap * 2, 65536);
        while (next < cmdLen) next *= 2;
        this.allocCmd(next);
      }
      this.cmdView!.set(commands, 0);

      if (strLen > 0) {
        if (strLen > this.strCap) {
          let next = Math.max(this.strCap * 2, 32768);
          while (next < strLen) next *= 2;
          this.allocStr(next);
        }
        this.strView!.set(strings, 0);
        return Number(batchClass.exec(context, this.cmdDirect, cmdLen, this.strDirect, strLen));
      }
      return Number(batchClass.exec(context, this.cmdDirect, cmdLen, null, 0));
    }

    // Fallback via execBytes (single JNI crossing using ByteArray)
    const cmdArr = Array.create('byte', cmdLen);
    for (let i = 0; i < cmdLen; i++) cmdArr[i] = (commands[i]! << 24) >> 24;
    if (strLen > 0) {
      const strArr = Array.create('byte', strLen);
      for (let i = 0; i < strLen; i++) strArr[i] = (strings[i]! << 24) >> 24;
      return Number(batchClass.execBytes(context, cmdArr, cmdLen, strArr, strLen));
    }
    return Number(batchClass.execBytes(context, cmdArr, cmdLen, null, 0));
  }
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

function startApp(activity: any, runtime: NsHostRuntime, handler: any): void {
  installTimers(handler);

  const NsMasonBatch = org.nativescript.mason.NsMasonBatchAndroid;
  if (!NsMasonBatch) {
    throw new Error('org.nativescript.mason.NsMasonBatchAndroid not found in APK metadata');
  }

  const dm = activity.getResources().getDisplayMetrics();
  const density = Math.max(1, Number(dm.density) || 1);
  const screenWidthPx = Number(dm.widthPixels) || 1080;
  const screenHeightPx = Number(dm.heightPixels) || 2400;

  NsMasonBatch.clear();
  NsMasonBatch.setDeviceScale(density);

  // Reusable encoder & zero-copy DirectByteBuffer bridge (zero per-iteration allocations)
  const enc = new MasonBatchEncoder(512 * 1024, 256 * 1024);
  const sw = new MasonStyleWriter(enc, density);
  const bridge = new DirectBatchBridge(512 * 1024, 256 * 1024);
  const rectScratch = Array.create('float', 4);

  let nextNodeId = SCENARIO_ID_BASE;
  const buildCtx: BatchBuildCtx = {
    enc,
    sw,
    allocId() {
      return nextNodeId++;
    },
  };

  let batchFlushes = 0;
  let batchCommands = 0;

  const flushBatch = (): number => {
    const cmdCount = enc.commandCount;
    if (cmdCount === 0) return 0;
    const { commands, strings } = enc.finish();
    const res = bridge.exec(activity, NsMasonBatch, commands, strings);
    enc.reset();
    if (res < 0) {
      throw new Error(`NsMasonBatchAndroid.exec failed with code ${res} (cmds=${cmdCount})`);
    }
    batchFlushes++;
    batchCommands += res;
    return res;
  };

  const readNodeRectPx = (nodeId: number): { x: number; y: number; w: number; h: number } | null => {
    if (!NsMasonBatch.getRect(nodeId, rectScratch)) return null;
    return {
      x: Number(rectScratch[0]),
      y: Number(rectScratch[1]),
      w: Number(rectScratch[2]),
      h: Number(rectScratch[3]),
    };
  };

  // Boot app chrome in ONE 1-crossing batch:
  // frame (100% x 100%, flex column) -> [status (24dp), scroll (flex: 1)]
  enc.createNode(NODE_FRAME, MasonBatchNodeKind.View);
  sw.begin(NODE_FRAME)
    .boxLayout()
    .size(DIM.Percent, 1, DIM.Percent, 1)
    .bgColor(ARGB_BG)
    .commit();

  enc.createNode(NODE_STATUS, MasonBatchNodeKind.Text);
  sw.begin(NODE_STATUS)
    .heightDp(24)
    .flexShrink0()
    .pad(4, 8, 4, 8)
    .bgColor(ARGB_SURFACE)
    .font(11, ARGB_MUTED, false)
    .lineClamp(1)
    .commit();
  enc.setText(NODE_STATUS, `${APP_ID} · ready`);

  enc.createNode(NODE_SCROLL, MasonBatchNodeKind.Scroll);
  sw.begin(NODE_SCROLL).flex1().bgColor(ARGB_BG).commit();
  enc.setScrollOptions(NODE_SCROLL, MasonBatchScrollFlag.ScrollY, 0, 0, false);

  enc.insertChild(NODE_FRAME, NODE_STATUS, -1);
  enc.insertChild(NODE_FRAME, NODE_SCROLL, -1);
  enc.layoutRoot(NODE_FRAME, screenWidthPx, screenHeightPx, density);
  flushBatch();

  const frameNative = NsMasonBatch.getView(NODE_FRAME);
  const scrollNative = NsMasonBatch.getView(NODE_SCROLL);
  if (!frameNative || !scrollNative) {
    throw new Error('Failed to materialize Mason chrome views from NsMasonBatchAndroid');
  }
  runtime.setStandardRootView(frameNative);
  runtime.reportFullyDrawn?.();

  log(
    `${LOG_PREFIX}_BOOT ${JSON.stringify({
      masonBatchActive: true,
      protocolVersion: Number(NsMasonBatch.PROTOCOL_VERSION),
      zeroCopyDirectBuffer: bridge.zeroCopySupported,
      batchFlushes,
      batchCommands,
      density,
    })}`,
  );

  let lastStatus = `${APP_ID} · ready`;
  const setStatus = (t: string) => {
    if (t === lastStatus) return;
    lastStatus = t;
    enc.setText(NODE_STATUS, t);
    flushBatch();
  };

  const { nextFrames, waitPainted } = createFrameTools();
  const http = createAndroidHttp();

  let current: Built | null = null;
  let currentSentinelNative: any = null;

  const clearCurrent = () => {
    if (!current) return;
    enc.removeChild(NODE_SCROLL, current.root);
    current.destroyAll();
    flushBatch();
    current = null;
    currentSentinelNative = null;
    nextNodeId = SCENARIO_ID_BASE;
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
        engine: 'Modular MasonKit AAR (MASON_BATCH_PROTOCOL v1, binary 920B style buffer)',
        backend: bridge.zeroCopySupported
          ? 'NsMasonBatchAndroid.exec (DirectByteBuffer zero-copy, 1-crossing)'
          : 'NsMasonBatchAndroid.execBytes (1-crossing)',
        androidRuntime: '@nativescript/android 9.2.0',
      },
      screenWidth: screenWidthPx / density,
    }),
    align: () => nextFrames(1),
    async mount(f: ScenarioFixture) {
      if (current) clearCurrent();
      const tStart = now();
      current = buildScenario(buildCtx, f);
      enc.insertChild(NODE_SCROLL, current.root, -1);
      const tBuilt = now();
      flushBatch();
      if (current.alphaNodes) {
        for (let i = 0; i < current.alphaNodes.length; i++) {
          const v = NsMasonBatch.getView(current.alphaNodes[i]!);
          if (v) v.setAlpha(0.85);
        }
      }
      const tAttached = now();
      currentSentinelNative = NsMasonBatch.getView(current.sentinel);
      const painted = await waitPainted(currentSentinelNative);
      return {
        end: painted.end,
        marks: { built: tBuilt, attached: tAttached, layout: painted.layout },
        phases: {
          encodeMs: tBuilt - tStart,
          execMs: tAttached - tBuilt,
          layoutMs: painted.layout - tAttached,
          drawMs: painted.end - painted.layout,
        },
      };
    },
    async mutate(_f: ScenarioFixture, name: string) {
      if (!current?.mutate || !currentSentinelNative) return;
      const tStart = now();
      const paintedPromise = waitPainted(currentSentinelNative);
      current.mutate(name);
      const tBuilt = now();
      flushBatch();
      const tAttached = now();
      const painted = await paintedPromise;
      return {
        end: painted.end,
        marks: { built: tBuilt, attached: tAttached, layout: painted.layout },
        phases: {
          encodeMs: tBuilt - tStart,
          execMs: tAttached - tBuilt,
          layoutMs: painted.layout - tAttached,
          drawMs: painted.end - painted.layout,
        },
      };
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
      const mountTiming = await adapter.mount(f);
      const mountMs = Number((now() - t0).toFixed(2));

      const stats = inspectNativeTree(scrollNative);
      const sentinelBefore = viewBounds(currentSentinelNative);
      const sentinelRect = readNodeRectPx(current!.sentinel);
      const rootRect = readNodeRectPx(current!.root);
      const targetBefore = current!.inspectTarget
        ? readNodeRectPx(current!.inspectTarget)
        : null;
      const inspectView = current!.inspectTarget
        ? NsMasonBatch.getView(current!.inspectTarget)
        : null;
      const targetChildCountBefore =
        inspectView instanceof android.view.ViewGroup ? Number(inspectView.getChildCount()) : -1;

      let mutationOk = true;
      const mutationDetails: Record<string, unknown> = {};

      for (const m of def.mutations) {
        await nextFrames(1);
        const mt0 = now();
        const mutTiming = await adapter.mutate(f, m);
        const mutMs = Number((now() - mt0).toFixed(2));
        const sb = viewBounds(currentSentinelNative);
        const tb = current!.inspectTarget ? readNodeRectPx(current!.inspectTarget) : null;
        const targetCC =
          inspectView instanceof android.view.ViewGroup ? Number(inspectView.getChildCount()) : -1;
        mutationDetails[m] = {
          ms: mutMs,
          phases: mutTiming?.phases,
          sentinel: sb,
          targetWPx: tb?.w,
          targetChildCount: targetCC,
        };

        if (m === 'shrink' && targetBefore && tb) {
          const ratio = tb.w / targetBefore.w;
          if (Math.abs(ratio - 0.8) > 0.02) mutationOk = false;
        } else if (m === 'grow' && targetBefore && tb) {
          if (Math.abs(tb.w - targetBefore.w) > 3) mutationOk = false;
        } else if (m === 'restyle') {
          if (sb.top <= sentinelBefore.top) mutationOk = false;
        } else if (m === 'restore') {
          if (Math.abs(sb.top - sentinelBefore.top) > 3) mutationOk = false;
        } else if (m === 'insert') {
          if (targetCC !== targetChildCountBefore + 100 || sb.top <= sentinelBefore.top) {
            mutationOk = false;
          }
        } else if (m === 'remove') {
          if (targetCC !== targetChildCountBefore || Math.abs(sb.top - sentinelBefore.top) > 3) {
            mutationOk = false;
          }
        }
      }

      const rectOk =
        rootRect !== null &&
        rootRect.w > 0 &&
        rootRect.h > 0 &&
        sentinelRect !== null &&
        sentinelRect.w > 0 &&
        sentinelRect.h > 0;

      const ok =
        stats.totalViews > 1 &&
        stats.collapsedViews === 0 &&
        sentinelBefore.w > 0 &&
        sentinelBefore.h > 0 &&
        sentinelBefore.top > 0 &&
        sentinelBefore.shown &&
        rectOk &&
        mutationOk;
      if (!ok) allOk = false;

      const entry = {
        scenario: sc,
        size,
        hash: f.hash,
        ok,
        mountMs,
        phases: mountTiming?.phases,
        totalViews: stats.totalViews,
        collapsedViews: stats.collapsedViews,
        collapsedSamples: stats.collapsedSamples,
        sentinel: sentinelBefore,
        rootRect,
        targetRect: targetBefore,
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
        masonBatchActive: true,
        zeroCopyDirectBuffer: bridge.zeroCopySupported,
        batchFlushes,
        batchCommands,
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
      log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: formatErr(err) })}`);
    });
  } else if (cmd?.mode === 'show') {
    const f = fixtureFor(cmd.scenario, cmd.size);
    setStatus(`${APP_ID} · ${cmd.scenario}/${cmd.size}`);
    const t0 = now();
    adapter
      .mount(f)
      .then((timing) => {
        const ms = (now() - t0).toFixed(1);
        const stats = inspectNativeTree(scrollNative);
        setStatus(`${APP_ID} · ${cmd.scenario}/${cmd.size} · ${ms} ms`);
        log(
          `${LOG_PREFIX}_SHOW ${JSON.stringify({
            scenario: cmd.scenario,
            size: cmd.size,
            hash: f.hash,
            ms: Number(ms),
            phases: timing?.phases,
            ...stats,
          })}`,
        );
      })
      .catch((err) => {
        log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: formatErr(err) })}`);
      });
  } else {
    const size: Size = cmd?.mode === 'verify' ? cmd.size : 'S';
    runVerification(size).catch((err) => {
      log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: formatErr(err) })}`);
    });
  }
}

function bootstrap(): void {
  const runtime: NsHostRuntime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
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
        log(`${LOG_PREFIX}_ERROR ${JSON.stringify({ error: formatErr(err) })}`);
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
