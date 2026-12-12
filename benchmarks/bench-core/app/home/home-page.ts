import { Application, Color, EventData, GridLayout, ItemSpec, Label, Page, StackLayout } from '@nativescript/core';

/** @nativescript/core 9.1 implementation of benchmarks/SPEC.md. */

const TAG = 'NS_BENCH_V2';
const ACCENT = ['#6C5CE7', '#0984E3', '#00B894', '#E84393', '#FDCB6E', '#FF6600', '#38BDF8'].map((c) => new Color(c));
const BG_SURFACE = new Color('#1E293B');
const TEXT_LIGHT = new Color('#F8FAFC');
const TEXT_WHITE = new Color('#FFFFFF');
const TEXT_CYAN = new Color('#38BDF8');
const ITERS = 5;

interface Row {
  row: GridLayout;
  badge: StackLayout;
  value: Label;
}

const handler = new android.os.Handler(android.os.Looper.getMainLooper());
const log = (msg: string) => android.util.Log.i(TAG, msg);
const nowNs = () => Number(java.lang.System.nanoTime());
const post = (fn: () => void) => handler.post(new java.lang.Runnable({ run: fn }));

function afterNextFrame(fn: () => void): void {
  android.view.Choreographer.getInstance().postFrameCallback(
    new android.view.Choreographer.FrameCallback({ doFrame: () => post(fn) }),
  );
}

/** syncMs = synchronous work; frameMs adds UI-thread time of the next frame (vsync idle excluded). */
function measure(work: () => void, done: (syncMs: number, frameMs: number) => void): void {
  const t0 = nowNs();
  work();
  const syncNs = nowNs() - t0;
  android.view.Choreographer.getInstance().postFrameCallback(
    new android.view.Choreographer.FrameCallback({
      doFrame: () => {
        const tA = nowNs();
        post(() => done(syncNs / 1e6, (syncNs + (nowNs() - tA)) / 1e6));
      },
    }),
  );
}

function buildRows(stage: StackLayout, count: number): Row[] {
  const rows: Row[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const row = new GridLayout();
    row.addColumn(new ItemSpec(40, 'pixel'));
    row.addColumn(new ItemSpec(1, 'star'));
    row.addColumn(new ItemSpec(72, 'pixel'));
    row.height = 56;
    row.paddingTop = 8;
    row.paddingBottom = 8;
    row.paddingLeft = 10;
    row.paddingRight = 10;
    row.marginBottom = 8;
    row.backgroundColor = BG_SURFACE;
    row.borderRadius = 10;

    const badge = new StackLayout();
    badge.width = 40;
    badge.height = 40;
    badge.borderRadius = 8;
    badge.verticalAlignment = 'middle';
    badge.backgroundColor = ACCENT[i % ACCENT.length];
    GridLayout.setColumn(badge, 0);

    const badgeText = new Label();
    badgeText.text = `R${i}`;
    badgeText.fontSize = 12;
    badgeText.fontWeight = 'bold';
    badgeText.color = TEXT_WHITE;
    badgeText.textAlignment = 'center';
    badgeText.height = 40;
    badge.addChild(badgeText);

    const title = new Label();
    title.text = `Benchmark Row #${i} — NativeScript`;
    title.fontSize = 14;
    title.fontWeight = 'bold';
    title.color = TEXT_LIGHT;
    title.height = 22;
    title.marginLeft = 10;
    title.verticalAlignment = 'middle';
    GridLayout.setColumn(title, 1);

    const value = new Label();
    value.text = `${i * 3} ops`;
    value.fontSize = 12;
    value.color = TEXT_CYAN;
    value.textAlignment = 'right';
    value.width = 72;
    value.height = 20;
    value.verticalAlignment = 'middle';
    GridLayout.setColumn(value, 2);

    row.addChild(badge);
    row.addChild(title);
    row.addChild(value);
    stage.addChild(row);
    rows[i] = { row, badge, value };
  }
  return rows;
}

let started = false;

export function onLoaded(args: EventData): void {
  if (started) return;
  started = true;
  const page = args.object as Page;
  const stage = page.getViewById('benchStage') as StackLayout;
  let rows: Row[] = [];
  let errors = 0;

  const nativeText = (l: Label) => String((l.android as android.widget.TextView).getText());
  const verify = (expectedLast: string, count: number) =>
    (stage.android as android.view.ViewGroup).getChildCount() === count &&
    rows.length === count &&
    nativeText(rows[count - 1].value) === expectedLast;

  const sample = (wl: string, iter: number, syncMs: number, frameMs: number, ok: boolean) => {
    if (!ok) errors++;
    if (iter >= 0) log(`SAMPLE ${JSON.stringify({ wl, iter, syncMs, frameMs, ok })}`);
  };

  type Step = (next: () => void) => void;
  const mount = (wl: string, iter: number, count: number): Step => (next) => {
    stage.removeChildren();
    afterNextFrame(() =>
      measure(
        () => {
          rows = buildRows(stage, count);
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
          rows[i].value.text = `B${iter}-${i}`;
          rows[i].badge.backgroundColor = ACCENT[(i + iter + 1) % ACCENT.length];
        }
      },
      (s, f) => {
        sample('batch100', iter, s, f, verify(`B${iter}-99`, 100));
        next();
      },
    );
  const single = (iter: number): Step => (next) =>
    measure(
      () => {
        rows[99].value.text = `S${iter}-99`;
      },
      (s, f) => {
        sample('single1', iter, s, f, verify(`S${iter}-99`, 100));
        next();
      },
    );
  const geom: Step = (next) => {
    const d = Number(stage.android.getResources().getDisplayMetrics().density);
    const first = rows[0].row.android as android.view.View;
    const last = rows[rows.length - 1].row.android as android.view.View;
    const nativeStage = stage.android as android.view.View;
    log(
      `GEOM ${JSON.stringify({
        rowW: Math.round(first.getWidth() / d),
        rowH: Math.round(first.getHeight() / d),
        lastRowTop: Math.round(last.getTop() / d),
        stageH: Math.round(nativeStage.getHeight() / d),
      })}`,
    );
    next();
  };

  afterNextFrame(() => {
    Application.android.foregroundActivity?.reportFullyDrawn();
    handler.postDelayed(
      new java.lang.Runnable({
        run: () => {
          try {
            const d = Number(stage.android.getResources().getDisplayMetrics().density);
            log(`META ${JSON.stringify({ engine: 'nativescript-core-9.1', density: d, widthDp: Math.round((stage.android as android.view.View).getWidth() / d) })}`);
            const steps: Step[] = [mount('mount500', -1, 100), batch(-1)];
            for (let iter = 0; iter < ITERS; iter++) {
              steps.push(mount('mount100', iter, 20), mount('mount500', iter, 100));
              if (iter === 0) steps.push(geom);
              steps.push(batch(iter), single(iter));
            }
            let idx = 0;
            const step = () => {
              if (idx < steps.length) {
                const s = steps[idx++];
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
