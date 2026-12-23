import type { Context, ReactNode } from 'react';
import {
  DEFAULT_TAG_OPCODES,
  MASON_VIEW_STYLE_PROPS,
  applyPropToKernel,
  forwardHeadlessGridTemplate,
  normalizeStyleKey,
} from '@ns-experiment/host';
import {
  WidgetOpcode,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  LEGACY_TAG_OPCODES,
  convertLegacyGridTracks,
  formatLegacyGridPlacement,
} from './legacy.js';

export interface NsReactInstance {
  readonly id: NodeId;
  readonly opcode: number;
  readonly type: string;
  readonly isText: boolean;
  readonly backendId?: number;
  parent: NsReactInstance | null;
  children: NsReactInstance[];
  props: Record<string, unknown>;
  text?: string;
}

export interface NsReactContainer {
  readonly root: NsReactInstance;
  viewport?: { width: number; height: number } | undefined;
}

export interface NsReactHostConfigOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  /**
   * Optional host hook notified after SAB ring flush whenever a node gains or
   * loses interactive `onTap`/`onClick` handlers (e.g. `NsAndroidRuntime.setNodeClickable`).
   */
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  /**
   * Optional hook invoked at the end of every commit flush after MasonKit layout
   * and SAB ring drain complete.
   */
  onAfterFlush?: ((drained: number) => void) | undefined;
}

export interface NsReactRootOptions extends NsReactHostConfigOptions {
  viewport?: { width: number; height: number } | undefined;
  rootStyle?: Record<string, unknown> | undefined;
  rootProps?: Record<string, unknown> | undefined;
  concurrent?: boolean | undefined;
  onUncaughtError?: ((error: unknown) => void) | undefined;
  onCaughtError?: ((error: unknown) => void) | undefined;
  onRecoverableError?: ((error: unknown) => void) | undefined;
}

export interface NsReactRoot {
  readonly container: NsReactContainer;
  readonly hostConfig: NsReactHostConfig;
  render(element: ReactNode): void;
  unmount(): void;
  flush(): number;
  flushSync<R>(fn: () => R): R;
}

export type NsReactUpdatePayload = ReadonlyArray<readonly [key: string, value: unknown]>;
export type NsReactTimeoutHandle = ReturnType<typeof setTimeout> | number;

export interface NsReactHostConfig {
  readonly rendererVersion: string;
  readonly rendererPackageName: string;
  readonly extraDevToolsConfig: null;
  readonly supportsMutation: true;
  readonly supportsPersistence: false;
  readonly supportsHydration: false;
  readonly isPrimaryRenderer: true;
  readonly supportsMicrotasks: true;
  readonly warnsIfNotActing: false;
  readonly noTimeout: -1;
  readonly NotPendingTransition: null;
  readonly HostTransitionContext: Context<null>;
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  readonly activeNodeCount: number;
  now(): number;
  bindToConsole(methodName: string, args: unknown[], badgeName: string): () => void;
  scheduleTimeout(fn: (...args: unknown[]) => unknown, delay?: number): NsReactTimeoutHandle;
  cancelTimeout(id: NsReactTimeoutHandle): void;
  scheduleMicrotask(fn: () => unknown): void;
  setCurrentUpdatePriority(newPriority: number): void;
  getCurrentUpdatePriority(): number;
  resolveUpdatePriority(): number;
  resetFormInstance(form: NsReactInstance): void;
  requestPostPaintCallback(callback: (time: number) => void): void;
  shouldAttemptEagerTransition(): boolean;
  trackSchedulerEvent(): void;
  resolveEventType(): null | string;
  resolveEventTimeStamp(): number;
  maySuspendCommit(type: string, props: Record<string, unknown>): boolean;
  maySuspendCommitOnUpdate(
    type: string,
    oldProps: Record<string, unknown>,
    newProps: Record<string, unknown>,
  ): boolean;
  maySuspendCommitInSyncRender(type: string, props: Record<string, unknown>): boolean;
  preloadInstance(
    instance: NsReactInstance,
    type: string,
    props: Record<string, unknown>,
  ): boolean;
  startSuspendingCommit(): null;
  suspendInstance(
    state: null,
    instance: NsReactInstance,
    type: string,
    props: Record<string, unknown>,
  ): void;
  suspendOnActiveViewTransition(state: null, rootContainer: NsReactContainer): void;
  waitForCommitToBeReady(state: null, timeoutOffset: number): null;
  getSuspendedCommitReason(state: null, rootContainer: NsReactContainer): null;
  getPublicInstance(instance: NsReactInstance): NsReactInstance;
  createContainer(viewport?: { width: number; height: number }): NsReactContainer;
  getRootHostContext(rootContainer?: NsReactContainer): Record<string, never>;
  getChildHostContext(
    parentContext: Record<string, never>,
    type?: string,
    rootContainer?: NsReactContainer,
  ): Record<string, never>;
  shouldSetTextContent(type: string, props: Record<string, unknown>): boolean;
  resetTextContent(instance: NsReactInstance): void;
  createInstance(
    type: string,
    props: Record<string, unknown>,
    rootContainer?: NsReactContainer,
  ): NsReactInstance;
  createTextInstance(text: string, rootContainer?: NsReactContainer): NsReactInstance;
  appendInitialChild(parent: NsReactInstance, child: NsReactInstance): void;
  appendChild(parent: NsReactInstance, child: NsReactInstance): void;
  appendChildToContainer(container: NsReactContainer, child: NsReactInstance): void;
  insertBefore(parent: NsReactInstance, child: NsReactInstance, beforeChild: NsReactInstance): void;
  insertInContainerBefore(
    container: NsReactContainer,
    child: NsReactInstance,
    beforeChild: NsReactInstance,
  ): void;
  removeChild(parent: NsReactInstance, child: NsReactInstance): void;
  removeChildFromContainer(container: NsReactContainer, child: NsReactInstance): void;
  clearContainer(container: NsReactContainer): void;
  detachDeletedInstance(node: NsReactInstance): void;
  diffProps(
    type: string,
    oldProps: Record<string, unknown>,
    newProps: Record<string, unknown>,
  ): NsReactUpdatePayload | null;
  commitUpdate(
    instance: NsReactInstance,
    type: string,
    prevProps: Record<string, unknown>,
    nextProps: Record<string, unknown>,
    internalHandle?: unknown,
  ): void;
  commitTextUpdate(textInstance: NsReactInstance, oldText: string, newText: string): void;
  commitMount(instance: NsReactInstance, type: string, props: Record<string, unknown>): void;
  hideInstance(instance: NsReactInstance): void;
  unhideInstance(instance: NsReactInstance, props: Record<string, unknown>): void;
  hideTextInstance(textInstance: NsReactInstance): void;
  unhideTextInstance(textInstance: NsReactInstance, text: string): void;
  prepareForCommit(container?: NsReactContainer): null;
  resetAfterCommit(container: NsReactContainer): number;
  finalizeInitialChildren(): false;
  preparePortalMount(container: NsReactContainer): void;
  beforeActiveInstanceBlur(): void;
  afterActiveInstanceBlur(): void;
  prepareScopeUpdate(scopeInstance: unknown, instance: unknown): void;
  getInstanceFromScope(scopeInstance: unknown): null;
  getInstanceFromNode(node: unknown): null;
  getNodeById(nodeId: NodeId): NsReactInstance | undefined;
  getActiveNodeCount(): number;
  flushClickableChanges(): void;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  createElement(type: string, props?: Record<string, unknown>): NsReactInstance;
  createTextNode(text: string): NsReactInstance;
  insertNode(parent: NsReactInstance, child: NsReactInstance, anchor?: NsReactInstance): void;
  removeNode(parent: NsReactInstance, child: NsReactInstance): void;
  setProp(instance: NsReactInstance, name: string, value: unknown): void;
  flush(): number;
}

export const TAG_OPCODES: Readonly<Record<string, number>> = Object.freeze({
  ...DEFAULT_TAG_OPCODES,
  ...LEGACY_TAG_OPCODES,
});

export interface StyleDiffPayload {
  readonly removed: readonly string[];
  readonly changed: ReadonlyArray<readonly [string, unknown]>;
}

export function isDirectTextChildren(children: unknown): boolean {
  if (typeof children === 'string' || typeof children === 'number') return true;
  if (Array.isArray(children) && children.length > 0) {
    let hasText = false;
    for (const item of children) {
      if (typeof item === 'string' || typeof item === 'number') {
        hasText = true;
      } else if (item === null || item === undefined || typeof item === 'boolean') {
        continue;
      } else {
        return false;
      }
    }
    return hasText;
  }
  return false;
}

export function extractDirectTextChildren(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children);
  if (Array.isArray(children)) {
    let out = '';
    for (const item of children) {
      if (typeof item === 'string' || typeof item === 'number') out += String(item);
    }
    return out;
  }
  return '';
}

export function hasExplicitPosition(props: Record<string, unknown>): boolean {
  if (props['position'] !== undefined) return true;
  const style = props['style'];
  if (style && typeof style === 'object') {
    return (style as Record<string, unknown>)['position'] !== undefined;
  }
  return false;
}

export function isInteractiveClickable(props: Record<string, unknown>): boolean {
  return (
    typeof props['onTap'] === 'function' ||
    typeof props['onClick'] === 'function' ||
    typeof props['tap'] === 'function'
  );
}

export function isEventHandlerPropKey(key: string): boolean {
  if (key === 'tap') return true;
  if (key.length <= 2 || !key.startsWith('on')) return false;
  const code = key.charCodeAt(2);
  return code >= 65 && code <= 90;
}

export function diffStyleObjects(oldStyle: unknown, newStyle: unknown): StyleDiffPayload | null {
  const prev =
    typeof oldStyle === 'object' && oldStyle !== null
      ? (oldStyle as Record<string, unknown>)
      : null;
  const next =
    typeof newStyle === 'object' && newStyle !== null
      ? (newStyle as Record<string, unknown>)
      : null;
  if (prev === next) return null;

  const removed: string[] = [];
  const changed: Array<readonly [string, unknown]> = [];

  if (prev) {
    for (const k of Object.keys(prev)) {
      if (prev[k] !== undefined && (!next || next[k] === undefined)) removed.push(k);
    }
  }
  if (next) {
    for (const k of Object.keys(next)) {
      const nv = next[k];
      if (nv === undefined) continue;
      if (!Object.is(prev ? prev[k] : undefined, nv)) changed.push([k, nv]);
    }
  }

  if (removed.length === 0 && changed.length === 0) return null;
  return { removed, changed };
}

export function applyReactProp(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  key: string,
  value: unknown,
  allProps?: Record<string, unknown>,
): void {
  if (key === 'children' || key === 'key' || key === 'ref') return;
  if (key === 'style') {
    if (typeof value === 'object' && value !== null) {
      for (const [sk, sv] of Object.entries(value as Record<string, unknown>)) {
        if (sv !== undefined) applyReactProp(kernel, nodeId, opcode, sk, sv, allProps);
      }
    }
    return;
  }
  if (value === undefined || value === null) return;

  const norm = normalizeStyleKey(key);

  if (norm === 'columns') {
    const str = convertLegacyGridTracks(value);
    if (str) {
      forwardHeadlessGridTemplate(kernel, nodeId, str);
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS, str);
    }
    return;
  }
  if (norm === 'rows') {
    const str = convertLegacyGridTracks(value);
    if (str) {
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS, str);
    }
    return;
  }
  if (norm === 'row' || norm === 'rowSpan') {
    const rowVal = norm === 'row' ? value : allProps?.['row'];
    const spanVal = norm === 'rowSpan' ? value : (allProps?.['rowSpan'] ?? allProps?.['row-span']);
    const placement = formatLegacyGridPlacement(rowVal, spanVal);
    if (placement) {
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_ROW, placement);
    }
    return;
  }
  if (norm === 'col' || norm === 'column' || norm === 'colSpan' || norm === 'columnSpan') {
    const colVal =
      norm === 'col' || norm === 'column' ? value : (allProps?.['col'] ?? allProps?.['column']);
    const spanVal =
      norm === 'colSpan' || norm === 'columnSpan'
        ? value
        : (allProps?.['colSpan'] ??
            allProps?.['col-span'] ??
            allProps?.['columnSpan'] ??
            allProps?.['column-span']);
    const placement = formatLegacyGridPlacement(colVal, spanVal);
    if (placement) {
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_COLUMN, placement);
    }
    return;
  }

  applyPropToKernel(kernel, nodeId, opcode, key, value);
}
