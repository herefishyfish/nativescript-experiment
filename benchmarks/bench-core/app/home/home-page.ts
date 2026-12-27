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
  title: Label;
  value: Label;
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

function buildRows(stage: StackLayout, count: number, autoText: boolean): Row[] {
  const rows: Row[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const row = new GridLayout();
    row.addColumn(new ItemSpec(40, 'pixel'));
    row.addColumn(new ItemSpec(1, 'star'));
    row.addColumn(new ItemSpec(autoText ? 1 : 72, autoText ? 'auto' : 'pixel'));
    if (autoText) {
      row.minHeight = 56;
    } else {
      row.height = 56;
    }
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
    title.text = autoText ? autoTitle(i) : `Benchmark Row #${i} — NativeScript`;
    title.fontSize = 14;
    title.fontWeight = 'bold';
    title.color = TEXT_LIGHT;
    if (autoText) {
      title.textWrap = true;
    } else {
      title.height = 22;
    }
    title.marginLeft = 10;
    title.verticalAlignment = 'middle';
    GridLayout.setColumn(title, 1);

    const value = new Label();
    value.text = `${i * 3} ops`;
    value.fontSize = 12;
    value.color = TEXT_CYAN;
    value.textAlignment = 'right';
    if (autoText) {
      value.minWidth = 56;
      value.marginLeft = 8;
    } else {
      value.width = 72;
      value.height = 20;
    }
    value.verticalAlignment = 'middle';
    GridLayout.setColumn(value, 2);

    row.addChild(badge);
    row.addChild(title);
    row.addChild(value);
    stage.addChild(row);
    rows[i] = { row, badge, title, value };
  }
  return rows;
}

let started = false;

export function onLoaded(args: EventData): void {
  if (started) return;
  started = true;
  const page = args.object as Page;
  const stage = page.getViewById('benchStage') as StackLayout;
  const variantExtra = Application.android.startActivity?.getIntent?.()?.getStringExtra?.('variant');
  const autoText = variantExtra === 'auto-text';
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
          rows = buildRows(stage, count, autoText);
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
            rows[i].value.text = `B${iter}-${i} (+${(i % 5) * 123})`;
            rows[i].title.text = autoTitle(i + iter + 1);
          } else {
            rows[i].value.text = `B${iter}-${i}`;
          }
          rows[i].badge.backgroundColor = ACCENT[(i + iter + 1) % ACCENT.length];
        }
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
          rows[99].value.text = `S${iter}-99 (+999)`;
          rows[99].title.text = autoTitle(99 + iter + 2);
        } else {
          rows[99].value.text = `S${iter}-99`;
        }
      },
      (s, f) => {
        const expected = autoText ? `S${iter}-99 (+999)` : `S${iter}-99`;
        sample(autoText ? 'auto_single1' : 'single1', iter, s, f, verify(expected, 100));
        next();
      },
    );
  const geom: Step = (next) => {
    const d = Number(stage.android.getResources().getDisplayMetrics().density);
    const first = rows[0].row.android as android.view.View;
    const last = rows[rows.length - 1].row.android as android.view.View;
    const nativeStage = stage.android as android.view.View;
    const payload: Record<string, unknown> = {
      rowW: Math.round(first.getWidth() / d),
      rowH: Math.round(first.getHeight() / d),
      lastRowTop: Math.round(last.getTop() / d),
      stageH: Math.round(nativeStage.getHeight() / d),
    };
    if (autoText) {
      const r1 = rows[1].row.android as android.view.View;
      const r2 = rows[2].row.android as android.view.View;
      payload.autoRowH0 = Math.round(first.getHeight() / d);
      payload.autoRowH1 = Math.round(r1.getHeight() / d);
      payload.autoRowH2 = Math.round(r2.getHeight() / d);
      payload.fixtureHash = computeAutoFixtureHash(100);
    }
    log(`GEOM ${JSON.stringify(payload)}`);
    next();
  };

  afterNextFrame(() => {
    Application.android.foregroundActivity?.reportFullyDrawn();
    handler.postDelayed(
      new java.lang.Runnable({
        run: () => {
          try {
            const d = Number(stage.android.getResources().getDisplayMetrics().density);
            const variant = autoText ? 'auto-text' : 'fixed';
            const m100 = autoText ? 'auto_mount100' : 'mount100';
            const m500 = autoText ? 'auto_mount500' : 'mount500';
            log(`META ${JSON.stringify({ engine: 'nativescript-core-9.1', variant, density: d, widthDp: Math.round((stage.android as android.view.View).getWidth() / d) })}`);
            const steps: Step[] = [mount(m500, -1, 100), batch(-1)];
            for (let iter = 0; iter < ITERS; iter++) {
              steps.push(mount(m100, iter, 20), mount(m500, iter, 100));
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
