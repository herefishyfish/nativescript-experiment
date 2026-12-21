import { createElement, type ReactElement, type ReactNode, type ReactPortal } from 'react';
import {
  Application,
  type CollectionItemActionEvent,
  type CollectionItemTapEvent,
  type CollectionLoadMoreEvent,
  type CollectionTemplateDefinition,
  type CollectionTemplateMap,
} from '@nativescript/core';
import {
  WidgetOpcode,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
  type LayoutBackendSpec,
} from '@nativescript/core/ns-kernel';
import {
  ContentView,
  ScrollView,
  StackLayout,
  attachActivityRootContainer,
  createNsReactHostContext,
  getActiveNsReactHostContext,
  type AndroidRuntimeBridge,
  type CreateNsReactHostContextOptions,
  type NsReactHostContext,
  type NsReactStyle,
} from '@ns-experiment/react';
import {
  NativeCollectionView,
  type NativeCollectionViewHandle,
  type NativeCollectionViewProps,
} from './NativeCollectionView.js';

export * from '@ns-experiment/react';
export {
  NativeCollectionView,
  type NativeCollectionViewHandle,
  type NativeCollectionViewProps,
};

const REACT_PORTAL_TYPE = Symbol.for('react.portal');

const registeredElements = new Map<string, () => unknown>();
const registeredCustomTags: Record<string, number> = {};

export function registerElement(elementName: string, resolver: () => unknown): void {
  const name = String(elementName ?? '').trim();
  if (!name) return;
  registeredElements.set(name, resolver);
  registeredElements.set(name.toLowerCase(), resolver);
  registeredCustomTags[name] = WidgetOpcode.VIEW;
  registeredCustomTags[name.toLowerCase()] = WidgetOpcode.VIEW;
}

export function getRegisteredElementResolver(elementName: string): (() => unknown) | undefined {
  return registeredElements.get(elementName) ?? registeredElements.get(elementName.toLowerCase());
}

export const StyleSheet = {
  create<T extends Record<string, NsReactStyle>>(styles: T): T {
    return styles;
  },
};

export interface ListViewProps<TItem = Record<string, unknown>> {
  readonly items?: readonly TItem[] | undefined;
  readonly templates?: readonly CollectionTemplateDefinition[] | CollectionTemplateMap | undefined;
  readonly cellFactory?: ((item: TItem, index: number) => ReactNode) | undefined;
  readonly renderItem?: ((item: TItem, index: number) => ReactNode) | undefined;
  readonly backgroundColor?: string | undefined;
  readonly loadMoreThreshold?: number | undefined;
  readonly recyclePoolSize?: number | undefined;
  readonly style?: NsReactStyle | undefined;
  readonly onItemTap?: ((event: CollectionItemTapEvent<TItem> | { index: number; item: TItem }) => void) | undefined;
  readonly onItemAction?: ((event: CollectionItemActionEvent<TItem>) => void) | undefined;
  readonly onLoadMore?: ((event: CollectionLoadMoreEvent) => void) | undefined;
}

export function ListView<TItem = Record<string, unknown>>(props: ListViewProps<TItem>): ReactElement {
  const {
    items = [],
    templates,
    cellFactory,
    renderItem,
    backgroundColor,
    loadMoreThreshold,
    recyclePoolSize,
    style,
    onItemTap,
    onItemAction,
    onLoadMore,
  } = props;

  if (templates) {
    return createElement(NativeCollectionView<TItem>, {
      templates,
      items,
      backgroundColor,
      loadMoreThreshold,
      recyclePoolSize,
      style,
      onItemTap: onItemTap as ((event: CollectionItemTapEvent<TItem>) => void) | undefined,
      onItemAction,
      onLoadMore,
    });
  }

  const factory = cellFactory ?? renderItem;
  return createElement(
    ScrollView,
    { style: { flexGrow: 1, width: '100%', backgroundColor, ...style } },
    createElement(
      StackLayout,
      { width: '100%' },
      items.map((item, index) =>
        createElement(
          ContentView,
          {
            key: index,
            onTap: onItemTap ? () => onItemTap({ index, item }) : undefined,
          },
          factory ? factory(item, index) : null,
        ),
      ),
    ),
  );
}

export function createPortal(
  children: ReactNode,
  container: unknown,
  key: string | null = null,
): ReactPortal {
  return {
    $$typeof: REACT_PORTAL_TYPE,
    key: key === null ? null : String(key),
    children,
    containerInfo: container,
    implementation: null,
  } as unknown as ReactPortal;
}

export function unstable_batchedUpdates<A = undefined, R = void>(
  fn: (a: A) => R,
  a?: A,
): R {
  const active = getActiveNsReactHostContext();
  if (active) {
    return active.flushSync(() => fn(a as A));
  }
  return fn(a as A);
}

export type ContainerTag = string | number;

const DEFAULT_RENDER_TAG = '__default__';
const APP_START_TAG = '__ns_react_start__';
const mountedRoots = new Map<ContainerTag, NsReactHostContext>();

let activeStartHost: NsReactHostContext | null = null;
let pendingStartElement: ReactNode | undefined;
let pendingStartOptions: StartOptions | undefined;
let startListenersRegistered = false;
let mountedActivityRef: unknown = null;

function resolveAndroidRuntimeFromContext(ctx: unknown): AndroidRuntimeBridge | null {
  const g = globalThis as unknown as {
    org?: {
      nativescript?: {
        experiment?: {
          NsAndroidRuntime?: { getInstance(context: unknown): AndroidRuntimeBridge };
        };
      };
    };
  };
  const factory = g.org?.nativescript?.experiment?.NsAndroidRuntime;
  if (!factory || !ctx) return null;
  const appCtx =
    typeof (ctx as { getApplicationContext?: () => unknown }).getApplicationContext === 'function'
      ? (ctx as { getApplicationContext: () => unknown }).getApplicationContext()
      : ctx;
  return factory.getInstance(appCtx);
}

function logStart(message: string, isError = false): void {
  const line = `[NS_EXPERIMENT_REACT_ANDROID] ${message}`;
  const g = globalThis as unknown as {
    android?: {
      util?: { Log?: { i(tag: string, msg: string): number; e(tag: string, msg: string): number } };
    };
  };
  if (g.android?.util?.Log) {
    if (isError) g.android.util.Log.e('NS_EXPERIMENT_REACT_ANDROID', line);
    else g.android.util.Log.i('NS_EXPERIMENT_REACT_ANDROID', line);
  }
  if (isError) console.error(line);
  else console.log(line);
}

function mountStartedElement(
  appElement: ReactNode,
  options: StartOptions,
  activity?: unknown,
): NsReactHostContext {
  const existing = mountedRoots.get(APP_START_TAG);
  if (existing && (!activity || activity === mountedActivityRef)) {
    existing.render(appElement);
    activeStartHost = existing;
    return existing;
  }
  if (existing) {
    existing.destroy();
    mountedRoots.delete(APP_START_TAG);
  }

  let androidRuntime = options.androidRuntime ?? null;
  if (!androidRuntime && activity) {
    androidRuntime = resolveAndroidRuntimeFromContext(activity);
  }

  const backendSpec = options.backend ?? 'standard';
  if (backendSpec !== undefined) {
    setDefaultLayoutBackend(backendSpec, androidRuntime);
  }

  if (androidRuntime) {
    if (activity) {
      attachActivityRootContainer(androidRuntime, activity);
      mountedActivityRef = activity;
    }
    const napiOk = androidRuntime.installNapiBindings();
    if (getActiveWireRegistry() === null) {
      syncWireRegistry();
    }
    const defaultBackendId = androidRuntime.getDefaultBackendId?.() ?? getDefaultLayoutBackendId();
    const backends = androidRuntime.getRegisteredBackendNames?.() ?? [];
    logStart(
      `DROPIN_START napi_installed=${napiOk} backends=[${Array.from(backends).join(',')}] defaultBackend=${defaultBackendId}`,
    );
  } else if (getActiveWireRegistry() === null) {
    syncWireRegistry();
  }

  const hostContext = createNsReactHostContext({
    ...options,
    androidRuntime,
    customTags: {
      ...registeredCustomTags,
      ...(options.customTags ?? {}),
    },
  });

  hostContext.render(appElement);
  mountedRoots.set(APP_START_TAG, hostContext);
  activeStartHost = hostContext;

  if (androidRuntime) {
    const rect = hostContext.getRect(hostContext.root.id);
    logStart(
      `DROPIN_MOUNT root=${Math.round(rect.width)}x${Math.round(rect.height)} nodes=${hostContext.activeNodeCount} drained=${hostContext.totalFlushed} napi_ui=${hostContext.isNativeNapiBackend}`,
    );
  }
  return hostContext;
}

function ensureStartLifecycleListeners(): void {
  if (startListenersRegistered) return;
  startListenersRegistered = true;

  Application.on('activityCreated', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (!act || pendingStartElement === undefined) return;
    try {
      mountStartedElement(pendingStartElement, pendingStartOptions ?? {}, act);
    } catch (err) {
      logStart(
        `FAIL dropin_start ${err instanceof Error ? (err.stack ?? err.message) : String(err)}`,
        true,
      );
      throw err;
    }
  });

  Application.on('activityBackPressed', (args) => {
    const ev = args as { cancel?: boolean };
    if (activeStartHost?.triggerBack()) {
      ev.cancel = true;
    }
  });

  Application.on('activityDestroyed', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (act && act === mountedActivityRef) {
      const existing = mountedRoots.get(APP_START_TAG);
      if (existing) {
        existing.destroy();
        mountedRoots.delete(APP_START_TAG);
      }
      if (activeStartHost === existing) {
        activeStartHost = null;
      }
      mountedActivityRef = null;
    }
  });
}

export interface StartOptions extends CreateNsReactHostContextOptions {
  readonly backend?: LayoutBackendSpec | undefined;
  readonly headless?: boolean | undefined;
  readonly activity?: unknown;
}

export function start(appElement: ReactNode, options: StartOptions = {}): NsReactHostContext | null {
  pendingStartElement = appElement;
  pendingStartOptions = options;
  ensureStartLifecycleListeners();

  if (options.androidRuntime || options.headless) {
    return mountStartedElement(appElement, options, options.activity);
  }

  const startActivity =
    options.activity ??
    (Application.android as { startActivity?: unknown } | undefined)?.startActivity;
  if (startActivity) {
    return mountStartedElement(appElement, options, startActivity);
  }

  return null;
}

export interface RenderOptions extends CreateNsReactHostContextOptions {}

export function render(
  element: ReactNode,
  container?: unknown,
  callback?: () => void,
  containerTag: ContainerTag = DEFAULT_RENDER_TAG,
): NsReactHostContext {
  const existing = mountedRoots.get(containerTag);
  if (existing) {
    existing.render(element);
    callback?.();
    return existing;
  }

  const opts: RenderOptions =
    container && typeof container === 'object' ? (container as RenderOptions) : {};
  const hostContext = createNsReactHostContext({
    ...opts,
    customTags: {
      ...registeredCustomTags,
      ...(opts.customTags ?? {}),
    },
  });
  hostContext.render(element);
  mountedRoots.set(containerTag, hostContext);
  callback?.();
  return hostContext;
}

export function unmountComponentAtNode(containerTag: ContainerTag = DEFAULT_RENDER_TAG): boolean {
  const existing = mountedRoots.get(containerTag);
  if (!existing) {
    return false;
  }
  mountedRoots.delete(containerTag);
  if (activeStartHost === existing) {
    activeStartHost = null;
  }
  existing.destroy();
  return true;
}
