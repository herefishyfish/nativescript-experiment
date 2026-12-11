import {
  Color,
  EventData,
  GridLayout,
  ItemSpec,
  Label,
  Page,
  ScrollView,
  StackLayout,
  Utils,
} from '@nativescript/core';

const BENCH_TAG = 'NS_BENCH_RESULT';
const ACCENT_HEX = ['#6C5CE7', '#0984E3', '#00B894', '#E84393', '#FDCB6E', '#FF6600', '#38BDF8'];

interface RowRefs {
  row: GridLayout;
  badge: StackLayout;
  badgeText: Label;
  title: Label;
  value: Label;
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

function measureAndLayout(stage: StackLayout, widthPx: number): void {
  const nativeStage = stage.android as android.view.View;
  const wSpec = android.view.View.MeasureSpec.makeMeasureSpec(
    widthPx,
    android.view.View.MeasureSpec.EXACTLY,
  );
  const hSpec = android.view.View.MeasureSpec.makeMeasureSpec(
    0,
    android.view.View.MeasureSpec.UNSPECIFIED,
  );
  nativeStage.measure(wSpec, hSpec);
  nativeStage.layout(0, 0, nativeStage.getMeasuredWidth(), nativeStage.getMeasuredHeight());
}

function populateRows(stage: StackLayout, rowCount: number): RowRefs[] {
  const refs: RowRefs[] = new Array(rowCount);

  for (let i = 0; i < rowCount; i++) {
    const row = new GridLayout();
    row.addColumn(new ItemSpec(44, 'pixel'));
    row.addColumn(new ItemSpec(1, 'star'));
    row.addColumn(new ItemSpec(72, 'pixel'));
    row.height = 56;
    row.paddingTop = 8;
    row.paddingBottom = 8;
    row.paddingLeft = 10;
    row.paddingRight = 10;
    row.marginBottom = 8;
    row.backgroundColor = new Color('#1E293B');
    row.borderRadius = 10;

    const badge = new StackLayout();
    badge.width = 40;
    badge.height = 40;
    badge.borderRadius = 8;
    badge.verticalAlignment = 'middle';
    badge.horizontalAlignment = 'center';
    badge.backgroundColor = new Color(ACCENT_HEX[i % ACCENT_HEX.length]);
    GridLayout.setColumn(badge, 0);

    const badgeText = new Label();
    badgeText.text = `R${i}`;
    badgeText.fontSize = 12;
    badgeText.fontWeight = 'bold';
    badgeText.color = new Color('#FFFFFF');
    badgeText.textAlignment = 'center';
    badgeText.verticalAlignment = 'middle';
    badgeText.height = 40;
    badge.addChild(badgeText);

    const title = new Label();
    title.text = `Benchmark Row #${i} — NativeScript`;
    title.fontSize = 14;
    title.fontWeight = 'bold';
    title.color = new Color('#F8FAFC');
    title.verticalAlignment = 'middle';
    title.marginLeft = 10;
    GridLayout.setColumn(title, 1);

    const value = new Label();
    value.text = `${i * 3} ops`;
    value.fontSize = 12;
    value.color = new Color('#38BDF8');
    value.textAlignment = 'right';
    value.verticalAlignment = 'middle';
    GridLayout.setColumn(value, 2);

    row.addChild(badge);
    row.addChild(title);
    row.addChild(value);
    stage.addChild(row);

    refs[i] = { row, badge, badgeText, title, value };
  }

  return refs;
}

function verifyRows(
  stage: StackLayout,
  refs: RowRefs[],
  expectedLastValue: string,
): { ok: boolean; childCount: number; firstH: number; lastH: number; totalH: number } {
  const nativeStage = stage.android as android.view.ViewGroup;
  const childCount = nativeStage.getChildCount();
  const firstNative = refs[0].row.android as android.view.View;
  const lastNative = refs[refs.length - 1].row.android as android.view.View;
  const lastValNative = refs[refs.length - 1].value.android as android.widget.TextView;
  const firstW = firstNative.getMeasuredWidth();
  const firstH = firstNative.getMeasuredHeight();
  const lastW = lastNative.getMeasuredWidth();
  const lastH = lastNative.getMeasuredHeight();
  const totalH = nativeStage.getMeasuredHeight();
  const actualText = String(lastValNative.getText());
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
  const scrollHost = page.getViewById('scrollHost') as ScrollView;
  const stage = page.getViewById('benchStage') as StackLayout;

  // Defer one frame so Activity + DisplayMetrics are settled
  Utils.setTimeout(() => {
    try {
      const dm = Utils.android.getApplicationContext().getResources().getDisplayMetrics();
      const widthPx =
        (scrollHost.android as android.view.View)?.getWidth() > 0
          ? (scrollHost.android as android.view.View).getWidth()
          : dm.widthPixels;
      const density = dm.density || 1;
      const widthDp = Math.round(widthPx / density);

      // Warmup pass (untimed) so V8 JIT & Android classloading settle
      stage.removeChildren();
      const warmRefs = populateRows(stage, 20);
      measureAndLayout(stage, widthPx);
      const warmCheck = verifyRows(stage, warmRefs, '57 ops');

      const ITERS = 5;
      const mount100Ms: number[] = [];
      const mount500Ms: number[] = [];
      const batchUpdate100Ms: number[] = [];
      const singleUpdate1Ms: number[] = [];
      let errors = warmCheck.ok ? 0 : 1;

      for (let iter = 0; iter < ITERS; iter++) {
        // 1. Mount 100 nodes (20 rows x 5 views) — clear before timing
        stage.removeChildren();
        const t100Start = nowNs();
        const refs100 = populateRows(stage, 20);
        measureAndLayout(stage, widthPx);
        const t100Ms = nsToMs(nowNs() - t100Start);
        const c100 = verifyRows(stage, refs100, '57 ops');
        if (!c100.ok) errors++;
        mount100Ms.push(t100Ms);

        // 2. Mount 500 nodes (100 rows x 5 views) — clear before timing
        stage.removeChildren();
        const t500Start = nowNs();
        const refs500 = populateRows(stage, 100);
        measureAndLayout(stage, widthPx);
        const t500Ms = nsToMs(nowNs() - t500Start);
        const c500 = verifyRows(stage, refs500, '297 ops');
        if (!c500.ok) errors++;
        mount500Ms.push(t500Ms);

        // 3. Batch update 100 leaf values + 100 badge colors on the live 500-node tree
        const tBatchStart = nowNs();
        for (let i = 0; i < 100; i++) {
          refs500[i].value.text = `B${iter}-${i}`;
          refs500[i].badge.backgroundColor = new Color(ACCENT_HEX[(i + iter + 1) % ACCENT_HEX.length]);
        }
        measureAndLayout(stage, widthPx);
        const tBatchMs = nsToMs(nowNs() - tBatchStart);
        const cBatch = verifyRows(stage, refs500, `B${iter}-99`);
        if (!cBatch.ok) errors++;
        batchUpdate100Ms.push(tBatchMs);

        // 4. Single-node update on the live 500-node tree
        const tSingleStart = nowNs();
        refs500[99].value.text = `S${iter}-99`;
        measureAndLayout(stage, widthPx);
        const tSingleMs = nsToMs(nowNs() - tSingleStart);
        const cSingle = verifyRows(stage, refs500, `S${iter}-99`);
        if (!cSingle.ok) errors++;
        singleUpdate1Ms.push(tSingleMs);
      }

      const summary = {
        engine: 'nativescript-core-9.1',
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
      logBench(`DONE engine=nativescript-core-9.1 errors=${errors}`);
    } catch (err) {
      logBench(`ERROR ${(err as Error)?.stack ?? String(err)}`);
      statusLabel.text = `ERROR: ${String(err)}`;
    }
  }, 150);
}
