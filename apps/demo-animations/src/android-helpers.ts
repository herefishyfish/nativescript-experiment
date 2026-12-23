/**
 * Small Android UI-thread helpers and segregated test-runner interfaces for `demo-animations`.
 */
import type { StackLayout } from '@ns-experiment/compat';
import type { Kernel } from '@ns-experiment/kernel';
import type { AnimationEngine } from '@ns-experiment/widget-animations';

declare const android: any;
declare const java: any;

export interface AndroidAnimRuntime {
  installNapiBindings(): boolean;
  getHostContext(): unknown;
  registerHostedView(nativeView: unknown): number;
  setLegacyRootView?(nativeView: unknown): void;
  getNativeView(nodeId: number): any;
  setUiEventListener(listener: unknown): void;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

export interface TestCaseResult {
  readonly index: number;
  readonly suite: string;
  readonly name: string;
  readonly passed: boolean;
  readonly durationMs: number;
  readonly detail: string;
}

export interface AnimationTestEnv {
  readonly runtime: AndroidAnimRuntime;
  readonly density: number;
  readonly kernel: Kernel;
  readonly engine: AnimationEngine<number>;
  readonly nativeSandbox: any;
  readonly compatSandbox: StackLayout;
  readonly getNativeEventCount: () => number;
}

export function delayMs(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const handler = new android.os.Handler(android.os.Looper.getMainLooper());
    handler.postDelayed(
      new java.lang.Runnable({
        run() {
          resolve();
        },
      }),
      Math.max(0, Math.round(ms)),
    );
  });
}

export function nextFrame(runtime: AndroidAnimRuntime): Promise<void> {
  return new Promise((resolve) => {
    runtime.afterNextFrame(
      new java.lang.Runnable({
        run() {
          resolve();
        },
      }),
    );
  });
}

export function readViewBgArgb(view: any): number {
  const bg = view?.getBackground?.();
  if (bg == null) return 0;
  if (typeof bg.getColor === 'function') {
    const c = bg.getColor();
    if (typeof c === 'number') return c >>> 0;
    if (c != null && typeof c.getDefaultColor === 'function') {
      return Number(c.getDefaultColor()) >>> 0;
    }
  }
  return 0;
}

export function assertNear(
  label: string,
  actual: number,
  expected: number,
  tol = 2.0,
): void {
  const diff = Math.abs(actual - expected);
  if (!Number.isFinite(actual) || diff > tol) {
    throw new Error(
      `${label}: expected=${expected.toFixed(2)} actual=${actual.toFixed(2)} diff=${diff.toFixed(2)}`,
    );
  }
}

export function assertTrue(label: string, cond: boolean, detail?: string): void {
  if (!cond) {
    throw new Error(detail ? `${label}: ${detail}` : label);
  }
}

export function createSandboxNode(
  env: AnimationTestEnv,
  widthDp = 44,
  heightDp = 24,
  bgRgba = 0x38bdf8ff,
): { nodeId: number; view: any } {
  const nodeId = env.kernel.createNode(0xa0, 1); // WidgetOpcode.VIEW, LayoutBackendId.STANDARD
  env.kernel.setHostBgColor(nodeId, bgRgba);
  env.kernel.flush();
  const view = env.runtime.getNativeView(nodeId);
  assertTrue('createSandboxNode.view', view != null, `nodeId=${nodeId}`);
  const lp = new android.widget.LinearLayout.LayoutParams(
    Math.round(widthDp * env.density),
    Math.round(heightDp * env.density),
  );
  lp.setMargins(2, 2, 2, 2);
  env.nativeSandbox.addView(view, lp);
  return { nodeId, view };
}

export function destroySandboxNode(env: AnimationTestEnv, nodeId: number, view: any): void {
  try {
    if (view != null && typeof view.getParent === 'function') {
      const parent = view.getParent();
      if (parent != null && typeof parent.removeView === 'function') {
        parent.removeView(view);
      }
    }
  } catch {
    // ignore cleanup errors
  }
  env.kernel.destroyNode(nodeId);
  env.kernel.flush();
}
