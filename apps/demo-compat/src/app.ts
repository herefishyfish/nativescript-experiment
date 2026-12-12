/**
 * Legacy plugin hosting demo: three views written the way `@nativescript/core` plugins are written
 * (`createNativeView()` builds a real Android widget, `[prop.setNative]` writes to it), each keeping
 * its native handle in a different place. They mount inside a kernel/MasonKit tree unchanged.
 */
import { createKernel } from '@ns-experiment/kernel';
import {
  Property,
  View,
  createAndroidNativeViewBridge,
  installNativeViewBridge,
  type AndroidHostedViewRuntime,
} from '@ns-experiment/compat';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

const TAG = 'NS_COMPAT_VERIFY';
const log = (msg: string) => android.util.Log.i(TAG, msg);

interface Runtime extends AndroidHostedViewRuntime {
  installNapiBindings(): boolean;
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

/* ---- Plugin 1: native handle in an ES private field ---- */
const textProperty = new Property<NativeLabel, string>({ name: 'text', defaultValue: '' });

class NativeLabel extends View {
  declare text: string;
  #native: any;

  override createNativeView(): unknown {
    this.#native = new android.widget.TextView(this._context);
    this.#native.setTextSize(18);
    this.#native.setTextColor(android.graphics.Color.WHITE);
    this.#native.setGravity(android.view.Gravity.CENTER);
    return this.#native;
  }

  [textProperty.setNative](value: string): void {
    this.#native?.setText(value);
  }

  get textView(): any {
    return this.#native;
  }
}
textProperty.register(NativeLabel);

/* ---- Plugin 2: classic nativeViewProtected usage ---- */
const progressProperty = new Property<NativeProgress, number>({ name: 'progress', defaultValue: 0 });

class NativeProgress extends View {
  declare progress: number;

  override createNativeView(): unknown {
    const bar = new android.widget.ProgressBar(this._context, null, android.R.attr.progressBarStyleHorizontal);
    bar.setMax(100);
    return bar;
  }

  [progressProperty.setNative](value: number): void {
    (this.nativeViewProtected as any).setProgress(value);
  }
}
progressProperty.register(NativeProgress);

/* ---- Plugin 3: assigns this.nativeView inside createNativeView, keeps an _android alias ---- */
class NativeButton extends View {
  _android: any;
  onTap: (() => void) | null = null;

  override createNativeView(): unknown {
    this._android = new android.widget.Button(this._context);
    this._android.setText('Tap me (native Button)');
    this.nativeView = this._android;
    return this._android;
  }

  override initNativeView(): void {
    const self = this;
    this._android.setOnClickListener(
      new android.view.View.OnClickListener({
        onClick() {
          self.onTap?.();
        },
      }),
    );
  }
}

function bounds(view: any) {
  const loc = Array.create('int', 2);
  view.getLocationOnScreen(loc);
  return { x: loc[0], y: loc[1], w: view.getWidth(), h: view.getHeight(), shown: view.isShown() };
}

function bootstrap(): void {
  const runtime: Runtime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
    com.tns.NativeScriptApplication.getInstance(),
  );
  if (!runtime.installNapiBindings() || !(globalThis as any).__nsExperimentNativeKernel) {
    log('ERROR N-API kernel unavailable');
    return;
  }
  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  const kernel = createKernel({
    nativeAddon: (globalThis as any).__nsExperimentNativeKernel,
    useNativeUiBackend: true,
  });
  const w = Math.round(runtime.getViewportWidthDp() || 411);
  const h = Math.round(runtime.getViewportHeightDp() || 838);

  const root = new View();
  root.width = w;
  root.height = h;
  root.padding = 24;
  root.gap = 16;
  root.backgroundColor = '#0f172a';

  const label = new NativeLabel();
  label.height = 56;
  label.backgroundColor = '#334155';
  label.text = 'Legacy TextView in a #private field';

  const progress = new NativeProgress();
  progress.height = 24;
  progress.progress = 30;

  const button = new NativeButton();
  button.height = 56;

  root.addChild(label);
  root.addChild(progress);
  root.addChild(button);
  root.mount(kernel);

  const relayout = () => {
    kernel.computeLayout(root.nodeId as never, w, h);
    kernel.flush();
  };
  relayout();

  let taps = 0;
  button.onTap = () => {
    taps++;
    label.text = `Tapped ${taps}x`;
    progress.progress = Math.min(100, 30 + taps * 10);
    log(`TAP ${JSON.stringify({ taps, text: String(label.textView.getText()), progress: progress.nativeViewProtected && (progress.nativeViewProtected as any).getProgress() })}`);
  };

  runtime.afterNextFrame(
    new java.lang.Runnable({
      run() {
        const d = runtime.getDensity() || 1;
        const innerW = Math.round((w - 48) * d);
        // Each plugin view must fill exactly its own node box: full content width, its own height.
        const expect = (b: ReturnType<typeof bounds>, heightDp: number) =>
          b.shown && Math.abs(b.w - innerW) <= 2 && Math.abs(b.h - Math.round(heightDp * d)) <= 2;
        const result = {
          density: d,
          expectedW: innerW,
          label: bounds(label.textView),
          labelText: String(label.textView.getText()),
          progress: bounds(progress.nativeViewProtected),
          button: bounds(button._android),
          contextIsActivity: label._context instanceof android.app.Activity,
        };
        const ok =
          expect(result.label, 56) &&
          expect(result.progress, 24) &&
          expect(result.button, 56) &&
          result.labelText === 'Legacy TextView in a #private field' &&
          result.contextIsActivity;
        log(`RESULT ${JSON.stringify(result)}`);
        log(ok ? 'PASS' : 'FAIL');
      },
    }),
  );
}

bootstrap();
