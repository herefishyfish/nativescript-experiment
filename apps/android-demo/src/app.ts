import {
  DisplayMode,
  EdgeMask,
  FlexDirection,
  HostVisibility,
  NODE_ID_NULL,
  StyleUnit,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type HostAdapter,
  type Kernel,
  type NativeKernelAddon,
  type NodeId,
  type Rect,
  type WidgetHandler,
} from '@ns-experiment/kernel';
import {
  createMasonLayoutEngine,
  setDisplay,
  setFlexDirection,
  setGap,
  setHeight,
  setPadding,
  setWidth,
} from '@ns-experiment/layout-mason';
import { createView, setViewBorder, setViewCornerRadius } from '@ns-experiment/widget-view';
import {
  TextAlign,
  createText,
  setTextAlign,
  setTextColor,
  setTextContent,
  setTextFontSize,
  setTextMaxLines,
} from '@ns-experiment/widget-text';
import {
  ImageStretch,
  createImage,
  setImageSrc,
  setImageStretch,
  setImageTintColor,
} from '@ns-experiment/widget-image';
import { runCoreVerificationSuite, type CoreSuiteReport } from './core-suite-runner.js';

export const VERIFY_TAG = 'NS_EXPERIMENT_ANDROID_VERIFY';

/** Minimal structural surface of Kotlin `org.nativescript.experiment.NsAndroidRuntime`. */
export interface AndroidRuntimeBridge {
  installNapiBindings(): boolean;
  attachRootContainer(activity: unknown): unknown;
  setRootNodeId(nodeId: number): void;
  createView(nodeId: number, widgetOpcode: number, flags: number): void;
  destroyView(nodeId: number): void;
  attachChild(parentId: number, childId: number, index: number): void;
  detachChild(parentId: number, childId: number): void;
  applyFrame(nodeId: number, x: number, y: number, width: number, height: number): void;
  dispatchHostOp(opcode: number, propId: number, nodeId: number, arg0: number, arg1: number): void;
  onWidgetProp(opcode: number, nodeId: number, propId: number, arg0: number, arg1: number): void;
  onWidgetStringPropStr(opcode: number, nodeId: number, propId: number, value: string): void;
  verifyRenderedTree(): boolean;
  snapshotStateJson(): string;
  emitVerificationLog(tag?: string): void;
}

export interface DemoSceneNodes {
  readonly root: NodeId;
  readonly headerCard: NodeId;
  readonly titleText: NodeId;
  readonly subtitleText: NodeId;
  readonly heroImage: NodeId;
  readonly statusText: NodeId;
}

export interface DemoRunResult {
  readonly kernel: Kernel;
  readonly nodes: DemoSceneNodes;
  readonly rects: Record<keyof DemoSceneNodes, Rect>;
  readonly commandsDrained: number;
  readonly napiAvailable: boolean;
  readonly nativeRenderVerified: boolean;
  readonly coreSuite: CoreSuiteReport;
  readonly passed: boolean;
}

interface AndroidGlobalBindings {
  __nsExperimentNativeKernel?: NativeKernelAddon & { ns_kernel_abi_version?: () => number };
  android?: {
    util?: { Log?: { i(tag: string, msg: string): number; e(tag: string, msg: string): number } };
    app?: {
      Application?: {
        ActivityLifecycleCallbacks: new (impl: Record<string, (...args: unknown[]) => void>) => unknown;
      };
    };
  };
  com?: {
    tns?: {
      NativeScriptApplication?: { getInstance(): { registerActivityLifecycleCallbacks(cb: unknown): void } };
    };
  };
  org?: {
    nativescript?: {
      experiment?: {
        NsAndroidRuntime?: { getInstance(context: unknown): AndroidRuntimeBridge };
      };
    };
  };
}

function logVerify(message: string, isError = false): void {
  const line = `[${VERIFY_TAG}] ${message}`;
  const g = globalThis as unknown as AndroidGlobalBindings;
  const androidLog = g.android?.util?.Log;
  if (androidLog) {
    if (isError) {
      androidLog.e(VERIFY_TAG, line);
    } else {
      androidLog.i(VERIFY_TAG, line);
    }
  }
  if (isError) {
    console.error(line);
  } else {
    console.log(line);
  }
}

/**
 * Adapts `org.nativescript.experiment.NsAndroidRuntime` to `@ns-experiment/kernel`'s
 * `HostAdapter` + `WidgetHandler` contracts for View (`0xA0`), Text (`0xA1`), and Image (`0xA2`).
 */
export function createAndroidHostBindings(runtime: AndroidRuntimeBridge): {
  host: HostAdapter;
  widgets: Record<number, WidgetHandler>;
} {
  const host: HostAdapter = {
    createView(nodeId, widgetOpcode, flags) {
      runtime.createView(nodeId, widgetOpcode, flags);
    },
    destroyView(nodeId) {
      runtime.destroyView(nodeId);
    },
    attachChild(parentId, childId, index) {
      runtime.attachChild(parentId, childId, index);
    },
    detachChild(parentId, childId) {
      runtime.detachChild(parentId, childId);
    },
    applyFrame(nodeId, rect) {
      runtime.applyFrame(nodeId, rect.x, rect.y, rect.width, rect.height);
    },
    dispatchOp(opcode, nodeId, propId, arg0, arg1) {
      runtime.dispatchHostOp(opcode, propId, nodeId, arg0, arg1);
    },
  };

  const makeWidgetHandler = (opcode: number): WidgetHandler => {
    return (nodeId, propId, arg0, arg1, slabBytes) => {
      if (slabBytes !== undefined) {
        runtime.onWidgetStringPropStr(opcode, nodeId, propId, decodeSlabUtf8(slabBytes));
      } else {
        runtime.onWidgetProp(opcode, nodeId, propId, arg0, arg1);
      }
    };
  };

  return {
    host,
    widgets: {
      [WidgetOpcode.VIEW]: makeWidgetHandler(WidgetOpcode.VIEW),
      [WidgetOpcode.TEXT]: makeWidgetHandler(WidgetOpcode.TEXT),
      [WidgetOpcode.IMAGE]: makeWidgetHandler(WidgetOpcode.IMAGE),
    },
  };
}

/**
 * Builds and flushes the `View` + `Text` + `Image` MasonKit demo tree over the
 * lock-free `SharedArrayBuffer` command ring, verifies computed rects, and runs
 * the core test suite.
 */
export function mountDemoScene(options: {
  viewportWidth?: number;
  viewportHeight?: number;
  androidRuntime?: AndroidRuntimeBridge | null;
  nativeAddon?: NativeKernelAddon | null;
} = {}): DemoRunResult {
  const viewportWidth = options.viewportWidth ?? 360;
  const viewportHeight = options.viewportHeight ?? 640;
  const androidRuntime = options.androidRuntime ?? null;

  const mason = createMasonLayoutEngine();
  const androidBindings = androidRuntime ? createAndroidHostBindings(androidRuntime) : null;

  const kernel = createKernel({
    layout: mason,
    host: androidBindings?.host,
    widgets: androidBindings?.widgets,
  });

  // 1. Root View container (360x640 vertical flex with padding=16, gap=12)
  const root = createView(kernel);
  setDisplay(kernel, root, DisplayMode.FLEX);
  setFlexDirection(kernel, root, FlexDirection.COLUMN);
  setWidth(kernel, root, viewportWidth, StyleUnit.POINTS);
  setHeight(kernel, root, viewportHeight, StyleUnit.POINTS);
  setPadding(kernel, root, 16, EdgeMask.ALL);
  setGap(kernel, root, 12);
  kernel.setHostBgColor(root, 0x0f172aff);
  kernel.setHostVisibility(root, HostVisibility.VISIBLE);

  // 2. Header Card View (height=96, padding=12, rounded + cyan border)
  const headerCard = createView(kernel);
  setDisplay(kernel, headerCard, DisplayMode.FLEX);
  setFlexDirection(kernel, headerCard, FlexDirection.COLUMN);
  setHeight(kernel, headerCard, 96, StyleUnit.POINTS);
  setPadding(kernel, headerCard, 12, EdgeMask.ALL);
  setGap(kernel, headerCard, 6);
  kernel.setHostBgColor(headerCard, 0x1e293bff);
  setViewCornerRadius(kernel, headerCard, 12);
  setViewBorder(kernel, headerCard, 2, 0x38bdf8ff);

  // 3. Title & Subtitle Text widgets inside Header Card
  const titleText = createText(kernel);
  setHeight(kernel, titleText, 32, StyleUnit.POINTS);
  setTextContent(kernel, titleText, 'NativeScript Experiment — Android');
  setTextFontSize(kernel, titleText, 20);
  setTextColor(kernel, titleText, 0xf8fafcff);
  setTextAlign(kernel, titleText, TextAlign.LEFT);
  setTextMaxLines(kernel, titleText, 2);

  const subtitleText = createText(kernel);
  setHeight(kernel, subtitleText, 24, StyleUnit.POINTS);
  setTextContent(kernel, subtitleText, 'SAB Ring + MasonKit + N-API v8');
  setTextFontSize(kernel, subtitleText, 14);
  setTextColor(kernel, subtitleText, 0x94a3b8ff);
  setTextAlign(kernel, subtitleText, TextAlign.LEFT);

  // 4. Hero Image widget (`res://ns_experiment_logo`, 128x128)
  const heroImage = createImage(kernel);
  setWidth(kernel, heroImage, 128, StyleUnit.POINTS);
  setHeight(kernel, heroImage, 128, StyleUnit.POINTS);
  setImageSrc(kernel, heroImage, 'res://ns_experiment_logo');
  setImageStretch(kernel, heroImage, ImageStretch.ASPECT_FIT);
  setImageTintColor(kernel, heroImage, 0x38bdf8ff);

  // 5. Status Text widget
  const statusText = createText(kernel);
  setHeight(kernel, statusText, 28, StyleUnit.POINTS);
  setTextContent(kernel, statusText, 'Status: MasonKit + SAB Verified');
  setTextFontSize(kernel, statusText, 16);
  setTextColor(kernel, statusText, 0x34d399ff);
  setTextAlign(kernel, statusText, TextAlign.CENTER);

  // Assemble tree topology & compute layout in one zero-copy SAB batch
  kernel.appendChild(headerCard, titleText);
  kernel.appendChild(headerCard, subtitleText);
  kernel.appendChild(root, headerCard);
  kernel.appendChild(root, heroImage);
  kernel.appendChild(root, statusText);
  kernel.setRoot(root);
  kernel.computeLayout(root, viewportWidth, viewportHeight);

  const commandsDrained = kernel.flush();
  if (androidRuntime) {
    androidRuntime.setRootNodeId(root);
  }

  const nodes: DemoSceneNodes = {
    root,
    headerCard,
    titleText,
    subtitleText,
    heroImage,
    statusText,
  };

  const rects: Record<keyof DemoSceneNodes, Rect> = {
    root: kernel.getBoundingClientRect(root),
    headerCard: kernel.getBoundingClientRect(headerCard),
    titleText: kernel.getBoundingClientRect(titleText),
    subtitleText: kernel.getBoundingClientRect(subtitleText),
    heroImage: kernel.getBoundingClientRect(heroImage),
    statusText: kernel.getBoundingClientRect(statusText),
  };

  const layoutOk =
    rects.root.width === viewportWidth &&
    rects.root.height === viewportHeight &&
    rects.headerCard.x === 16 &&
    rects.headerCard.y === 16 &&
    rects.headerCard.height === 96 &&
    rects.titleText.x === 12 &&
    rects.titleText.y === 12 &&
    rects.subtitleText.y === 50 &&
    rects.heroImage.x === 16 &&
    rects.heroImage.y === 124 &&
    rects.heroImage.width === 128 &&
    rects.heroImage.height === 128 &&
    rects.statusText.x === 16 &&
    rects.statusText.y === 264 &&
    rects.statusText.height === 28;

  logVerify(
    `${layoutOk ? 'PASS' : 'FAIL'} mason_sab_scene drained=${commandsDrained} ` +
      `root=${rects.root.width}x${rects.root.height} ` +
      `header=(${rects.headerCard.x},${rects.headerCard.y},${rects.headerCard.width}x${rects.headerCard.height}) ` +
      `image=(${rects.heroImage.x},${rects.heroImage.y},${rects.heroImage.width}x${rects.heroImage.height}) ` +
      `status=(${rects.statusText.x},${rects.statusText.y},${rects.statusText.width}x${rects.statusText.height})`,
    !layoutOk,
  );

  const g = globalThis as unknown as AndroidGlobalBindings;
  const nativeAddon = options.nativeAddon ?? g.__nsExperimentNativeKernel ?? null;
  const napiAvailable = nativeAddon !== null;

  let nativeRenderVerified = true;
  if (androidRuntime) {
    nativeRenderVerified = androidRuntime.verifyRenderedTree();
    androidRuntime.emitVerificationLog(VERIFY_TAG);
  }

  const coreSuite = runCoreVerificationSuite(nativeAddon);
  logVerify(
    `${coreSuite.failed === 0 ? 'PASS' : 'FAIL'} core_suite passed=${coreSuite.passed} failed=${coreSuite.failed} napi=${napiAvailable}`,
    coreSuite.failed > 0,
  );
  for (const r of coreSuite.results) {
    if (!r.passed) {
      logVerify(`FAIL case=${r.name} error=${r.error ?? 'unknown'}`, true);
    }
  }

  const passed = layoutOk && nativeRenderVerified && coreSuite.failed === 0;
  logVerify(`${passed ? 'PASS' : 'FAIL'} ALL_CHECKS_COMPLETE`, !passed);

  return {
    kernel,
    nodes,
    rects,
    commandsDrained,
    napiAvailable,
    nativeRenderVerified,
    coreSuite,
    passed,
  };
}

/**
 * Boots the `@ns-experiment/android-demo` inside `@nativescript/android@9.1.3`.
 * Attaches to `NativeScriptApplication`'s activity lifecycle so zero legacy
 * `@nativescript/core` bootstrap is required.
 */
export function bootAndroidDemo(): void {
  const g = globalThis as unknown as AndroidGlobalBindings;
  const nsApp = g.com?.tns?.NativeScriptApplication?.getInstance();
  const runtimeFactory = g.org?.nativescript?.experiment?.NsAndroidRuntime;

  if (!nsApp || !runtimeFactory) {
    // Non-Android / headless execution
    return;
  }

  const runtime = runtimeFactory.getInstance(nsApp);
  const napiOk = runtime.installNapiBindings();
  logVerify(`BOOT napi_installed=${napiOk}`);

  // Mount immediately during Application.onCreate(); NsExperimentMainActivity.onCreate()
  // automatically attaches the mounted rootNodeId tree into its FrameLayout container.
  mountDemoScene({ androidRuntime: runtime });
}

// Auto-boot when loaded as the @nativescript/android application entry point.
bootAndroidDemo();
