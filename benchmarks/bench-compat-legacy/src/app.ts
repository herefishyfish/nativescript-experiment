import {
  GridLayout,
  Label,
  ScrollView,
  View,
  createAndroidNativeViewBridge,
  flushStandardSab,
  getActiveStandardSabSession,
  installNativeViewBridge,
  mountAndroidStandardRoot,
  type AndroidHostedViewRuntime,
} from '@ns-experiment/compat';
import { buildScenario, type Built } from './scenarios';
import { fixtureFor, type ScenarioFixture } from './shared/generate';
import { LOG_PREFIX, parseLaunchUrl, type AppId } from './shared/protocol';
import { runPlan, type BenchAdapter } from './shared/runner';
import { getScenario, type ScenarioId, type Size } from './shared/scenarios';
import { colors } from './shared/tokens';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

interface CompatAndroidRuntime extends AndroidHostedViewRuntime {
  getDensity(): number;
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  reportFullyDrawn?(): void;
}

const APP_ID: AppId = 'bench-compat-legacy';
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
  // Permit localhost HTTP calls between timed cases (never inside mount/mutate/unmount).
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

  const waitPainted = (sentinel: View): Promise<{ end: number; marks: { layout: number } }> => {
    const native = sentinel.nativeViewProtected as any;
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

function startApp(activity: any, runtime: CompatAndroidRuntime, handler: any): void {
  installTimers(handler);
  installNativeViewBridge(createAndroidNativeViewBridge(runtime));

  const status = new Label();
  status.text = `${APP_ID} · ready`;
  status.fontSize = 11;
  status.color = colors.muted;
  status.padding = '4 8';
  status.backgroundColor = colors.surface;
  status.maxLines = 1;

  const scroll = new ScrollView();
  scroll.backgroundColor = colors.bg;

  const root = new GridLayout();
  root.rows = '24,*';
  root.columns = '*';
  root.backgroundColor = colors.bg;
  GridLayout.setRow(status, 0);
  GridLayout.setRow(scroll, 1);
  root.addChild(status);
  root.addChild(scroll);

  // Zero-MasonKit SAB-batched Standard Android root mount (`BACKEND_STANDARD = 1`)!
  mountAndroidStandardRoot(root, runtime);
  runtime.reportFullyDrawn?.();
  const sabSession = getActiveStandardSabSession();
  const registeredBackends: string[] = [];
  if (typeof runtime.getRegisteredBackendNames === 'function') {
    const arr = runtime.getRegisteredBackendNames() as any;
    const len = Number(arr?.length ?? 0);
    for (let i = 0; i < len; i++) registeredBackends.push(String(arr[i]));
  }
  log(
    `${LOG_PREFIX}_BOOT ${JSON.stringify({
      sabActive: sabSession !== null,
      sabFlushes: sabSession?.flushCount ?? 0,
      sabOps: sabSession?.totalFlushedOps ?? 0,
      backends: registeredBackends,
    })}`,
  );

  const setStatus = (t: string) => {
    status.text = t;
  };
  const setBody = (view: View) => {
    scroll.content = view;
    flushStandardSab();
  };
  const clearBody = () => {
    scroll.content = null;
    flushStandardSab();
  };

  const { nextFrames, waitPainted } = createFrameTools();
  const http = createAndroidHttp();

  let current: Built | null = null;
  const dm = activity.getResources().getDisplayMetrics();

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
        compat: 'ns-experiment-compat-legacy',
        layouts: 'NsLegacyLayouts.kt (zero-MasonKit)',
        androidRuntime: '@nativescript/android 9.1.3',
      },
      screenWidth: Number(dm.widthPixels) / Number(dm.density),
    }),
    align: () => nextFrames(1),
    async mount(f: ScenarioFixture) {
      current?.cleanup?.();
      current = buildScenario(f);
      const built = now();
      setBody(current.root);
      const attached = now();
      const painted = await waitPainted(current.sentinel);
      return {
        end: painted.end,
        marks: { built, attached, ...painted.marks },
      };
    },
    async mutate(_f: ScenarioFixture, name: string) {
      if (!current?.mutate) return;
      const paintedPromise = waitPainted(current.sentinel);
      current.mutate(name);
      flushStandardSab();
      return paintedPromise;
    },
    async unmount() {
      current?.cleanup?.();
      current = null;
      clearBody();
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
      const stats = inspectNativeTree(current!.root.nativeViewProtected);
      const sentinelBefore = viewBounds(current!.sentinel.nativeViewProtected);
      const targetBefore = current!.inspectTarget
        ? viewBounds(current!.inspectTarget.nativeViewProtected)
        : null;
      const childCountBefore =
        current!.inspectTarget?.nativeViewProtected instanceof android.view.ViewGroup
          ? Number(current!.inspectTarget.nativeViewProtected.getChildCount())
          : null;

      let mutationOk = true;
      const mutationDetails: Record<string, unknown> = {};

      for (const m of def.mutations) {
        await nextFrames(1);
        const mt0 = now();
        await adapter.mutate(f, m);
        const mutMs = Number((now() - mt0).toFixed(2));
        const sb = viewBounds(current!.sentinel.nativeViewProtected);
        const tb = current!.inspectTarget ? viewBounds(current!.inspectTarget.nativeViewProtected) : null;
        const cc =
          current!.inspectTarget?.nativeViewProtected instanceof android.view.ViewGroup
            ? Number(current!.inspectTarget.nativeViewProtected.getChildCount())
            : null;
        mutationDetails[m] = { ms: mutMs, sentinel: sb, targetW: tb?.w, childCount: cc };

        if (m === 'shrink' && targetBefore && tb) {
          const ratio = tb.w / targetBefore.w;
          if (Math.abs(ratio - 0.8) > 0.02) mutationOk = false;
        } else if (m === 'grow' && targetBefore && tb) {
          if (Math.abs(tb.w - targetBefore.w) > 2) mutationOk = false;
        } else if (m === 'restyle') {
          if (sb.top <= sentinelBefore.top) mutationOk = false;
        } else if (m === 'restore') {
          if (Math.abs(sb.top - sentinelBefore.top) > 2) mutationOk = false;
        } else if (m === 'insert' && childCountBefore !== null && cc !== null) {
          if (cc !== childCountBefore + 100 || sb.top <= sentinelBefore.top) mutationOk = false;
        } else if (m === 'remove' && childCountBefore !== null && cc !== null) {
          if (cc !== childCountBefore || Math.abs(sb.top - sentinelBefore.top) > 2) mutationOk = false;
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
        collapsedViews: stats.collapsedViews,
        collapsedSamples: stats.collapsedSamples,
        sentinel: sentinelBefore,
        mutations: mutationDetails,
      };
      reports.push(entry);
      log(`${LOG_PREFIX}_VERIFY ${JSON.stringify(entry)}`);
      await adapter.unmount();
    }
    const activeSab = getActiveStandardSabSession();
    setStatus(`${APP_ID} · verify ${allOk ? 'PASS' : 'FAIL'} (${reports.length} scenarios)`);
    log(
      `${LOG_PREFIX}_VERIFY_DONE ${JSON.stringify({
        ok: allOk,
        count: reports.length,
        sabActive: activeSab !== null,
        sabFlushes: activeSab?.flushCount ?? 0,
        sabOps: activeSab?.totalFlushedOps ?? 0,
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
        const stats = inspectNativeTree(current!.root.nativeViewProtected);
        setStatus(`${APP_ID} · ${cmd.scenario}/${cmd.size} · ${ms} ms`);
        log(`${LOG_PREFIX}_SHOW ${JSON.stringify({ scenario: cmd.scenario, size: cmd.size, hash: f.hash, ms: Number(ms), ...stats })}`);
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
  const runtime: CompatAndroidRuntime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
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
