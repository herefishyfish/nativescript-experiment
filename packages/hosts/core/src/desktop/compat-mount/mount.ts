import type { NodeId, Rect } from '@ns-experiment/kernel';
import { parseDesktopColorRgba } from '../protocol.js';
import {
  createDesktopRuntime,
  type DesktopHostDescriptor,
  type DesktopHostEvent,
  type DesktopRuntimeStats,
} from '../runtime.js';
import { routeDesktopHostEvent } from './event-router.js';
import { getChildrenOf, resolveViewOpcode } from './prop-mappers.js';
import {
  syncLayoutProps,
  syncVisualAndTransformProps,
  syncWidgetProps,
} from './sync-props.js';
import type {
  CompatViewNode,
  DesktopCompatAppHandle,
  DesktopCompatMountOptions,
  DesktopThemeFallbacks,
  SyncedState,
} from './types.js';

/**
 * Shared SAB encoder & event router mounting a `@ns-experiment/compat` view tree onto
 * any desktop native host implementing the shared C++17 desktop engine.
 */
export function mountDesktopCompatRoot(
  descriptor: DesktopHostDescriptor,
  initialRootView: unknown,
  options: DesktopCompatMountOptions = {},
): DesktopCompatAppHandle {
  const ownsRuntime = !options.runtime;
  const runtime = options.runtime ?? createDesktopRuntime(descriptor, options);
  const producer = runtime.producer;

  let rootView = initialRootView as CompatViewNode;
  let darkMode = options.darkMode ?? true;
  let syncScheduled = false;
  let closed = false;

  const viewToState = new Map<CompatViewNode, SyncedState>();
  const nodeIdToView = new Map<NodeId, CompatViewNode>();
  let mountedRootId: NodeId = 0 as NodeId;

  const isLinux = descriptor.platform === 'linux';
  const theme: DesktopThemeFallbacks = {
    isLinux,
    darkTextFallback: parseDesktopColorRgba(descriptor.defaultDarkTextColor, 0xf3f4f6ff),
    lightTextFallback: parseDesktopColorRgba(
      descriptor.defaultLightTextColor,
      isLinux ? 0x1e1e24ff : 0x111827ff,
    ),
    darkAccentFallback: parseDesktopColorRgba(
      descriptor.defaultDarkAccentColor,
      isLinux ? 0x3584e4ff : 0x0078d4ff,
    ),
    lightAccentFallback: parseDesktopColorRgba(
      descriptor.defaultLightAccentColor,
      isLinux ? 0x1c71d8ff : 0x0078d4ff,
    ),
  };

  const syncViewSubtree = (view: CompatViewNode, visited: Set<CompatViewNode>): NodeId => {
    visited.add(view);
    const op = resolveViewOpcode(view);
    let st = viewToState.get(view);
    if (!st) {
      const id = producer.createNode(op, 0);
      st = { nodeId: id, opcode: op, childrenIds: [], props: new Map() };
      viewToState.set(view, st);
      nodeIdToView.set(id, view);
      if (!view.isLoaded) view.onLoaded?.();
    }
    const id = st.nodeId;

    syncLayoutProps(producer, id, op, view, st);
    const { isSwitch, isProgress, rawBg } = syncVisualAndTransformProps(producer, id, op, view, st);
    syncWidgetProps(
      producer,
      id,
      op,
      view,
      st,
      isSwitch,
      isProgress,
      rawBg,
      theme,
      darkMode,
      descriptor,
    );

    // 6. Recurse & reconcile children order
    const kids = getChildrenOf(view);
    const nextChildIds: NodeId[] = [];
    for (let i = 0; i < kids.length; i++) {
      nextChildIds.push(syncViewSubtree(kids[i]!, visited));
    }

    let orderChanged = nextChildIds.length !== st.childrenIds.length;
    if (!orderChanged) {
      for (let i = 0; i < nextChildIds.length; i++) {
        if (nextChildIds[i] !== st.childrenIds[i]) {
          orderChanged = true;
          break;
        }
      }
    }
    if (orderChanged) {
      for (const oldId of st.childrenIds) {
        producer.removeChild(id, oldId);
      }
      for (const cid of nextChildIds) {
        producer.appendChild(id, cid);
      }
      st.childrenIds = nextChildIds;
    }

    return id;
  };

  const syncNow = (): DesktopRuntimeStats => {
    syncScheduled = false;
    if (closed || !runtime.isOpen) return runtime.getStats();

    const visited = new Set<CompatViewNode>();
    const nextRootId = syncViewSubtree(rootView, visited);

    if (nextRootId !== mountedRootId) {
      producer.setRoot(nextRootId);
      mountedRootId = nextRootId;
    }

    // Prune unmounted nodes
    for (const [view, st] of Array.from(viewToState.entries())) {
      if (!visited.has(view)) {
        producer.destroyNode(st.nodeId);
        viewToState.delete(view);
        nodeIdToView.delete(st.nodeId);
      }
    }

    const hadCommands = runtime.ring.available > 0;
    if (hadCommands) {
      runtime.flush();
      runtime.render();
    }

    const stats = runtime.getStats();
    if (hadCommands) {
      options.onFrameStats?.(stats);
    }
    return stats;
  };

  const scheduleSync = (): void => {
    if (syncScheduled || closed) return;
    syncScheduled = true;
    queueMicrotask(() => {
      if (!closed && syncScheduled) {
        syncNow();
      }
    });
  };

  // Route C++ native host events back to compat views
  const unsubEvents = runtime.onEvent((ev: DesktopHostEvent) => {
    routeDesktopHostEvent(ev, {
      runtime,
      options,
      nodeIdToView,
      viewToState,
      markClosed: () => {
        closed = true;
      },
      scheduleSync,
    });
  });

  // Initial sync + 60fps reactive diff sync so direct view mutations update automatically
  syncNow();
  const syncTimer = setInterval(() => {
    if (closed || !runtime.isOpen) {
      clearInterval(syncTimer);
      return;
    }
    syncNow();
  }, Math.max(8, options.frameIntervalMs ?? 16));

  return {
    runtime,
    get rootView() {
      return rootView;
    },
    syncNow,
    scheduleSync,
    setRootView(nextRoot: unknown) {
      rootView = nextRoot as CompatViewNode;
      syncNow();
    },
    setDarkMode(dark: boolean) {
      darkMode = dark;
      runtime.setDarkMode(dark);
      // Force re-evaluation of default theme colors on dark/light flip
      for (const st of viewToState.values()) {
        st.props.delete('tcol');
        st.props.delete('pcol');
        st.props.delete('acc');
      }
      syncNow();
    },
    setTitle(title: string) {
      runtime.setTitle(title);
    },
    captureScreenshot(pngPath: string) {
      syncNow();
      runtime.captureScreenshot(pngPath);
    },
    clickView(view: unknown): boolean {
      syncNow();
      const st = viewToState.get(view as CompatViewNode);
      if (!st) return false;
      const rect = runtime.getNodeRect(st.nodeId);
      if (!rect || rect.width <= 0 || rect.height <= 0) return false;
      runtime.simulateClick(rect.x + rect.width * 0.5, rect.y + rect.height * 0.5);
      syncNow();
      return true;
    },
    getViewRect(view: unknown): Rect | null {
      syncNow();
      const st = viewToState.get(view as CompatViewNode);
      if (!st) return null;
      return runtime.getNodeRect(st.nodeId);
    },
    getStats() {
      return runtime.getStats();
    },
    async waitFrames(frames = 2) {
      syncNow();
      await runtime.waitFrames(frames);
      syncNow();
    },
    runUntilClosed() {
      return runtime.runUntilClosed();
    },
    close() {
      closed = true;
      clearInterval(syncTimer);
      unsubEvents();
      if (ownsRuntime) {
        runtime.close();
      }
    },
  };
}
