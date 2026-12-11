import { Color, EventData, GridLayout, Label, Page, Utils, View as CoreView } from '@nativescript/core';
import { Scroll, Text, View } from '@triniwiz/nativescript-masonkit';

const BENCH_TAG = 'NS_BENCH_RESULT';
const ACCENT_HEX = ['#6C5CE7', '#0984E3', '#00B894', '#E84393', '#FDCB6E', '#FF6600', '#38BDF8'];
const ACCENT_COLORS = ACCENT_HEX.map((h) => new Color(h));
const COLOR_CANVAS = new Color('#0F172A');
const COLOR_SURFACE = new Color('#1E293B');
const COLOR_WHITE = new Color('#FFFFFF');
const COLOR_LIGHT = new Color('#F8FAFC');
const COLOR_CYAN = new Color('#38BDF8');

interface RowRefs {
  row: View;
  badge: View;
  badgeText: Text;
  title: Text;
  value: Text;
}

function nowNs(): number {
  return Number(java.lang.System.nanoTime());
}

function nsToMs(ns: number): number {
  return ns / 1_000_000;
}

function logBench(msg: string): void {
  android.util.Log.i(BENCH_TAG, msg);
  console.log(`[${BENCH_TAG}] ${msg}`);
}

function measureAndLayout(scrollHost: Scroll, widthPx: number, heightPx: number): void {
  const nativeScroll = scrollHost.android as android.view.View;
  const wSpec = android.view.View.MeasureSpec.makeMeasureSpec(
    widthPx,
    android.view.View.MeasureSpec.EXACTLY,
  );
  const hSpec = android.view.View.MeasureSpec.makeMeasureSpec(
    heightPx,
    android.view.View.MeasureSpec.EXACTLY,
  );
  nativeScroll.measure(wSpec, hSpec);
  nativeScroll.layout(0, 0, nativeScroll.getMeasuredWidth(), nativeScroll.getMeasuredHeight());
}

function populateRows(stage: View, rowCount: number): RowRefs[] {
  const refs: RowRefs[] = new Array(rowCount);

  for (let i = 0; i < rowCount; i++) {
    const row = new View();
    const rs = row.style as any;
    rs.display = 'flex';
    rs.flexDirection = 'row';
    rs.alignItems = 'center';
    rs.flexShrink = 0;
    row.height = 56;
    row.padding = '8 10';
    row.marginBottom = 8;
    row.backgroundColor = COLOR_SURFACE;
    row.borderRadius = 10;

    const badge = new View();
    const bs = badge.style as any;
    bs.display = 'flex';
    bs.alignItems = 'center';
    bs.justifyContent = 'center';
    bs.flexShrink = 0;
    badge.width = 40;
    badge.height = 40;
    badge.backgroundColor = ACCENT_COLORS[i % ACCENT_COLORS.length];
    badge.borderRadius = 8;

    const badgeText = new Text();
    const bts = badgeText.style as any;
    badgeText.width = 40;
    badgeText.height = 20;
    badgeText.textContent = `R${i}`;
    bts.fontSize = 12;
    bts.fontWeight = 'bold';
    badgeText.color = COLOR_WHITE;
    bts.textAlignment = 'center';
    badge.addChild(badgeText);

    const title = new Text();
    const ts = title.style as any;
    ts.flexGrow = 1;
    title.height = 22;
    title.marginLeft = 10;
    title.textContent = `Benchmark Row #${i} — NativeScript`;
    ts.fontSize = 14;
    ts.fontWeight = 'bold';
    title.color = COLOR_LIGHT;

    const value = new Text();
    const vs = value.style as any;
    value.width = 72;
    value.height = 20;
    vs.flexShrink = 0;
    value.textContent = `${i * 3} ops`;
    vs.fontSize = 12;
    value.color = COLOR_CYAN;
    vs.textAlignment = 'right';

    row.addChild(badge);
    row.addChild(title);
    row.addChild(value);
    stage.addChild(row);

    refs[i] = { row, badge, badgeText, title, value };
  }

  return refs;
}

function verifyRows(
  stage: View,
  refs: RowRefs[],
  expectedLastValue: string,
): { ok: boolean; childCount: number; firstH: number; lastH: number; totalH: number } {
  const nativeStage = stage.android as android.view.ViewGroup;
  const childCount = nativeStage.getChildCount();
  const firstNative = refs[0].row.android as android.view.View;
  const lastNative = refs[refs.length - 1].row.android as android.view.View;
  const firstW = firstNative.getRight() - firstNative.getLeft();
  const firstH = firstNative.getBottom() - firstNative.getTop();
  const lastW = lastNative.getRight() - lastNative.getLeft();
  const lastH = lastNative.getBottom() - lastNative.getTop();
  const totalH = nativeStage.getBottom() - nativeStage.getTop();
  const actualText = String(
    (refs[refs.length - 1].value.android as any)?.getTextContent?.() ??
      refs[refs.length - 1].value.textContent,
  );
  const ok =
    childCount === refs.length &&
    firstW > 0 &&
    firstH > 0 &&
    lastW > 0 &&
    lastH > 0 &&
    totalH > firstH &&
    actualText === expectedLastValue;
  return { ok, childCount, firstH, lastH, totalH };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

let benchStarted = false;

export function onLoaded(args: EventData): void {
  if (benchStarted) return;
  benchStarted = true;

  const page = args.object as Page;
  const statusLabel = page.getViewById('headerStatus') as Label;
  const scrollSlot = page.getViewById('scrollSlot') as GridLayout;

  const scrollHost = new Scroll();
  scrollHost.backgroundColor = COLOR_CANVAS;
  const stage = new View();
  const ss = stage.style as any;
  ss.display = 'flex';
  ss.flexDirection = 'column';
  stage.padding = 12;
  stage.backgroundColor = COLOR_CANVAS;
  scrollHost.addChild(stage);
  scrollSlot.addChild(scrollHost as unknown as CoreView);

  Utils.setTimeout(() => {
    try {
      const dm = Utils.android.getApplicationContext().getResources().getDisplayMetrics();
      const nativeScroll = scrollHost.android as android.view.View;
      const widthPx = nativeScroll?.getWidth() > 0 ? nativeScroll.getWidth() : dm.widthPixels;
      const heightPx = nativeScroll?.getHeight() > 0 ? nativeScroll.getHeight() : dm.heightPixels;
      const density = dm.density || 1;
      const widthDp = Math.round(widthPx / density);

      // Warmup pass (untimed)
      stage.removeChildren();
      const warmRefs = populateRows(stage, 20);
      measureAndLayout(scrollHost, widthPx, heightPx);
      const warmCheck = verifyRows(stage, warmRefs, '57 ops');

      const ITERS = 5;
      const mount100Ms: number[] = [];
      const mount500Ms: number[] = [];
      const batchUpdate100Ms: number[] = [];
      const singleUpdate1Ms: number[] = [];
      let errors = warmCheck.ok ? 0 : 1;

      for (let iter = 0; iter < ITERS; iter++) {
        // 1. Mount 100 nodes (20 rows x 5 MasonKit views)
        stage.removeChildren();
        const t100Start = nowNs();
        const refs100 = populateRows(stage, 20);
        measureAndLayout(scrollHost, widthPx, heightPx);
        const t100Ms = nsToMs(nowNs() - t100Start);
        const c100 = verifyRows(stage, refs100, '57 ops');
        if (!c100.ok) errors++;
        mount100Ms.push(t100Ms);

        // 2. Mount 500 nodes (100 rows x 5 MasonKit views)
        stage.removeChildren();
        const t500Start = nowNs();
        const refs500 = populateRows(stage, 100);
        measureAndLayout(scrollHost, widthPx, heightPx);
        const t500Ms = nsToMs(nowNs() - t500Start);
        const c500 = verifyRows(stage, refs500, '297 ops');
        if (!c500.ok) errors++;
        mount500Ms.push(t500Ms);

        // 3. Batch update 100 leaf values + 100 badge colors on live 500-node MasonKit tree
        const tBatchStart = nowNs();
        for (let i = 0; i < 100; i++) {
          refs500[i].value.textContent = `B${iter}-${i}`;
          refs500[i].badge.backgroundColor = ACCENT_COLORS[(i + iter + 1) % ACCENT_COLORS.length];
        }
        measureAndLayout(scrollHost, widthPx, heightPx);
        const tBatchMs = nsToMs(nowNs() - tBatchStart);
        const cBatch = verifyRows(stage, refs500, `B${iter}-99`);
        if (!cBatch.ok) errors++;
        batchUpdate100Ms.push(tBatchMs);

        // 4. Single-node update on live 500-node MasonKit tree
        const tSingleStart = nowNs();
        refs500[99].value.textContent = `S${iter}-99`;
        measureAndLayout(scrollHost, widthPx, heightPx);
        const tSingleMs = nsToMs(nowNs() - tSingleStart);
        const cSingle = verifyRows(stage, refs500, `S${iter}-99`);
        if (!cSingle.ok) errors++;
        singleUpdate1Ms.push(tSingleMs);
      }

      const summary = {
        engine: 'nativescript-core-9.1+masonkit-1.0.0-rc.3',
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

      statusLabel.text =
        `100n: ${summary.median.mount100Ms}ms | 500n: ${summary.median.mount500Ms}ms | ` +
        `batch100: ${summary.median.batchUpdate100Ms}ms | single1: ${summary.median.singleUpdate1Ms}ms | err=${errors}`;

      logBench(`JSON ${JSON.stringify(summary)}`);
      logBench(`DONE engine=nativescript-core-9.1+masonkit errors=${errors}`);
    } catch (err) {
      logBench(`ERROR ${(err as Error)?.stack ?? String(err)}`);
      statusLabel.text = `ERROR: ${String(err)}`;
    }
  }, 150);
}
