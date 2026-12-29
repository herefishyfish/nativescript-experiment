import { InjectionToken, type ApplicationRef } from '@angular/core';
import type { Kernel, NativeKernelAddon, NodeId, Rect } from '@ns-experiment/kernel';
import type {
  AndroidRuntimeBridge,
  HostPlatform,
  NsLayoutBenchmarkResult,
  PlatformHostCapabilities,
  PlatformHostDriver,
  PlatformHostUiEvent,
  PlatformHostViewport,
} from '@ns-experiment/host';
import type {
  NsAngularNode,
  NsAngularRenderer,
  NsAngularRendererFactory,
} from './renderer.js';

export {
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_BUTTON,
  OP_WIDGET_INPUT,
  OP_WIDGET_SCROLL,
  OP_WIDGET_SLIDER,
  OP_WIDGET_SWITCH,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  createAndroidHostBindings,
  type AndroidRuntimeBridge,
  type HostPlatform,
  type NsLayoutBenchmarkResult,
  type PlatformHostCapabilities,
  type PlatformHostDriver,
  type PlatformHostUiEvent,
  type PlatformHostViewport,
} from '@ns-experiment/host';

/**
 * Injectable host runtime context hiding `@ns-experiment/kernel`, MasonKit, and
 * `NsAndroidRuntime` behind `@ns-experiment/angular` while still allowing diagnostics
 * and benchmark screens to query live layout rects, SAB counters, and N-API timing.
 */
export interface NsHostContext {
  readonly kernel: Kernel;
  readonly factory: NsAngularRendererFactory;
  readonly renderer: NsAngularRenderer;
  readonly root: NsAngularNode;
  readonly driver: PlatformHostDriver | null;
  readonly platform: HostPlatform;
  readonly androidRuntime: AndroidRuntimeBridge | null;
  readonly nativeAddon: NativeKernelAddon | null;
  /** True when UI frames flush in ONE single C11 N-API `ns_kernel_flush()` call. */
  readonly isNativeNapiBackend: boolean;
  readonly viewport: { width: number; height: number };
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  appRef: ApplicationRef | null;
  getRect(nodeId: NodeId): Rect;
  getNativeViewClass(nodeId: NodeId | number): string | null;
  setViewport(width: number, height: number): number;
  flush(): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  dispatchNodeValueEvent(nodeId: NodeId, eventName: string, rawValue: string): boolean;
  registerNodeValueListener(
    nodeId: NodeId,
    listener: (eventName: string, rawValue: string) => void,
  ): () => void;
  registerAnimationEventListener(
    listener: (animId: number, event: 'start' | 'finish' | 'cancel', nodeId: number) => void,
  ): () => void;
  setBackHandler(handler: (() => void) | null): void;
  triggerBack(): boolean;
  getFragmentHostSupport(): boolean;
  layoutSubtreeRoot(nodeId: NodeId, widthDp: number, heightDp: number): void;
  registerAfterFlush(hook: (drained: number) => void): () => void;
  registerViewportListener(hook: (width: number, height: number) => void): () => void;
  runLayoutBenchmark(nodeCount: number): NsLayoutBenchmarkResult;
  destroy(): void;
}

export const NS_HOST_CONTEXT = new InjectionToken<NsHostContext>('NS_HOST_CONTEXT');
