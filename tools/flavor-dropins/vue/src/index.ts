import type { App, Component, Directive, Plugin } from '@vue/runtime-core';
import { Application } from '@nativescript/core';
import {
  WidgetOpcode,
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
  type LayoutBackendSpec,
} from '@nativescript/core/ns-kernel';
import {
  DEFAULT_TAG_OPCODES,
  attachActivityRootContainer,
  logVerify,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  type AndroidRuntimeBridge,
} from '@ns-experiment/host';
import {
  VERIFY_TAG,
  createNsVueHostContext,
  type CreateNsVueHostContextOptions,
  type NsVueElement,
  type NsVueHostContext,
} from '@ns-experiment/vue';

export * from '@ns-experiment/vue';

const registeredElements = new Map<string, () => unknown>();
const registeredCustomTags: Record<string, number> = {};

function toKebabCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function inferElementOpcode(name: string, resolverOrOpcode?: (() => unknown) | number): number {
  if (typeof resolverOrOpcode === 'number') {
    return resolverOrOpcode & 0xff;
  }
  const direct = DEFAULT_TAG_OPCODES[name] ?? DEFAULT_TAG_OPCODES[name.toLowerCase()];
  if (direct !== undefined) {
    return direct;
  }
  if (typeof resolverOrOpcode === 'function') {
    try {
      const resolved = resolverOrOpcode() as { opcode?: number; widgetOpcode?: number } | null | undefined;
      if (typeof resolved?.opcode === 'number') return resolved.opcode & 0xff;
      if (typeof resolved?.widgetOpcode === 'number') return resolved.widgetOpcode & 0xff;
    } catch {
      // Ignore resolver errors when inferring opcode.
    }
  }
  return WidgetOpcode.VIEW;
}

/**
 * Registers a custom element name for `nativescript-vue`, matching standard
 * `registerElement(name, resolver, meta)` usage.
 */
export function registerElement(
  elementName: string,
  resolver?: (() => unknown) | number,
  _meta?: unknown,
): void {
  const name = String(elementName ?? '').trim();
  if (!name) return;
  const lower = name.toLowerCase();
  const kebab = toKebabCase(name);
  if (typeof resolver === 'function') {
    registeredElements.set(name, resolver);
    registeredElements.set(lower, resolver);
    registeredElements.set(kebab, resolver);
  }
  const opcode = inferElementOpcode(name, resolver);
  registeredCustomTags[name] = opcode;
  registeredCustomTags[lower] = opcode;
  registeredCustomTags[kebab] = opcode;
}

export function getRegisteredElementResolver(elementName: string): (() => unknown) | undefined {
  return (
    registeredElements.get(elementName) ??
    registeredElements.get(elementName.toLowerCase()) ??
    registeredElements.get(toKebabCase(elementName))
  );
}

export function getRegisteredElementOpcode(elementName: string): number | undefined {
  return (
    registeredCustomTags[elementName] ??
    registeredCustomTags[elementName.toLowerCase()] ??
    registeredCustomTags[toKebabCase(elementName)] ??
    DEFAULT_TAG_OPCODES[elementName] ??
    DEFAULT_TAG_OPCODES[elementName.toLowerCase()]
  );
}

export function isKnownView(elementName: string): boolean {
  return getRegisteredElementOpcode(elementName) !== undefined;
}

export type VueContainerTag = string | number;

const APP_START_TAG = '__ns_vue_start__';
const mountedHosts = new Map<VueContainerTag, NsVueHostContext>();

let activeStartHost: NsVueHostContext | null = null;
let pendingRootComponent: Component | undefined;
let pendingStartOptions: StartVueOptions | undefined;
let startListenersRegistered = false;
let mountedActivityRef: unknown = null;

function resolveRuntimeFromActivity(ctx: unknown): AndroidRuntimeBridge | null {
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

export interface StartVueOptions extends CreateNsVueHostContextOptions {
  readonly backend?: LayoutBackendSpec | undefined;
  readonly props?: Record<string, unknown> | undefined;
  readonly configureApp?: ((app: App<NsVueElement>, host: NsVueHostContext) => void) | undefined;
  readonly headless?: boolean | undefined;
  readonly activity?: unknown;
}

function mountStartedVueApp(
  rootComponent: Component,
  options: StartVueOptions,
  activity?: unknown,
): NsVueHostContext {
  const existing = mountedHosts.get(APP_START_TAG);
  if (existing && (!activity || activity === mountedActivityRef)) {
    existing.mount(rootComponent, options.props, options.configureApp);
    activeStartHost = existing;
    return existing;
  }
  if (existing) {
    existing.destroy();
    mountedHosts.delete(APP_START_TAG);
  }

  let androidRuntime = options.androidRuntime ?? null;
  if (!androidRuntime && activity) {
    androidRuntime = resolveRuntimeFromActivity(activity);
  }
  if (!androidRuntime) {
    androidRuntime = resolveAndroidRuntime(null);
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
    const backends = readRegisteredBackendNames(androidRuntime);
    logVerify(
      VERIFY_TAG,
      `DROPIN_START napi_installed=${napiOk} backends=[${backends.join(',')}] defaultBackend=${defaultBackendId}`,
    );
  } else if (getActiveWireRegistry() === null) {
    syncWireRegistry();
  }

  const hostContext = createNsVueHostContext({
    ...options,
    backend: undefined,
    androidRuntime,
    customTags: {
      ...registeredCustomTags,
      ...(options.customTags ?? {}),
    },
  });

  hostContext.mount(rootComponent, options.props, options.configureApp);
  mountedHosts.set(APP_START_TAG, hostContext);
  activeStartHost = hostContext;

  if (androidRuntime) {
    const rect = hostContext.getRect(hostContext.root.id);
    logVerify(
      VERIFY_TAG,
      `DROPIN_MOUNT root=${Math.round(rect.width)}x${Math.round(rect.height)} nodes=${hostContext.getActiveNodeCount()} drained=${hostContext.totalFlushed} napi_ui=${hostContext.isNativeNapiBackend}`,
    );
  }
  return hostContext;
}

function ensureVueStartLifecycleListeners(): void {
  if (startListenersRegistered) return;
  startListenersRegistered = true;

  Application.on('activityCreated', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (!act || pendingRootComponent === undefined) return;
    try {
      mountStartedVueApp(pendingRootComponent, pendingStartOptions ?? {}, act);
    } catch (err) {
      logVerify(
        VERIFY_TAG,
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
      const existing = mountedHosts.get(APP_START_TAG);
      if (existing) {
        existing.destroy();
        mountedHosts.delete(APP_START_TAG);
      }
      if (activeStartHost === existing) {
        activeStartHost = null;
      }
      mountedActivityRef = null;
    }
  });
}

/**
 * Starts a Vue 3 root component on NativeScript via the shared `@nativescript/core/ns-kernel`.
 */
export function start(
  rootComponent: Component,
  options: StartVueOptions = {},
): NsVueHostContext | null {
  pendingRootComponent = rootComponent;
  pendingStartOptions = options;
  ensureVueStartLifecycleListeners();

  if (options.androidRuntime || options.headless) {
    return mountStartedVueApp(rootComponent, options, options.activity);
  }

  const startActivity =
    options.activity ??
    (Application.android as { startActivity?: unknown } | undefined)?.startActivity;
  if (startActivity) {
    return mountStartedVueApp(rootComponent, options, startActivity);
  }

  return null;
}

export function unmountNativeScriptApp(containerTag: VueContainerTag = APP_START_TAG): boolean {
  const existing = mountedHosts.get(containerTag);
  if (!existing) {
    return false;
  }
  mountedHosts.delete(containerTag);
  if (activeStartHost === existing) {
    activeStartHost = null;
  }
  existing.destroy();
  return true;
}

export interface NativeScriptVueDropinApp {
  use(plugin: Plugin, ...options: unknown[]): NativeScriptVueDropinApp;
  provide<T>(key: unknown, value: T): NativeScriptVueDropinApp;
  component(name: string, component: Component): NativeScriptVueDropinApp;
  directive(name: string, directive: Directive): NativeScriptVueDropinApp;
  registerElement(elementName: string, resolver?: (() => unknown) | number, meta?: unknown): NativeScriptVueDropinApp;
  start(options?: StartVueOptions): NsVueHostContext | null;
  mount(options?: StartVueOptions): NsVueHostContext | null;
  unmount(): boolean;
  readonly hostContext: NsVueHostContext | null;
}

/**
 * Standard `nativescript-vue` v3 `createApp(App).use(...).start()` entry point.
 */
export function createApp(
  rootComponent: Component,
  rootProps?: Record<string, unknown>,
): NativeScriptVueDropinApp {
  const pendingConfigure: Array<(app: App<NsVueElement>) => void> = [];
  let mountedHost: NsVueHostContext | null = null;

  const dropinApp: NativeScriptVueDropinApp = {
    use(plugin: Plugin, ...options: unknown[]) {
      pendingConfigure.push((app) => {
        app.use(plugin, ...options);
      });
      return dropinApp;
    },
    provide<T>(key: unknown, value: T) {
      pendingConfigure.push((app) => {
        app.provide(key as string | symbol, value);
      });
      return dropinApp;
    },
    component(name: string, component: Component) {
      pendingConfigure.push((app) => {
        app.component(name, component);
      });
      return dropinApp;
    },
    directive(name: string, directive: Directive) {
      pendingConfigure.push((app) => {
        app.directive(name, directive);
      });
      return dropinApp;
    },
    registerElement(elementName: string, resolver?: (() => unknown) | number, meta?: unknown) {
      registerElement(elementName, resolver, meta);
      return dropinApp;
    },
    start(options: StartVueOptions = {}) {
      const mergedConfigure = (app: App<NsVueElement>, host: NsVueHostContext) => {
        for (const fn of pendingConfigure) {
          fn(app);
        }
        options.configureApp?.(app, host);
      };
      mountedHost = start(rootComponent, {
        ...options,
        props: rootProps ?? options.props,
        configureApp: mergedConfigure,
      });
      return mountedHost;
    },
    mount(options: StartVueOptions = {}) {
      return dropinApp.start(options);
    },
    unmount() {
      if (mountedHost) {
        mountedHost.destroy();
        mountedHost = null;
        return true;
      }
      return unmountNativeScriptApp();
    },
    get hostContext() {
      return mountedHost ?? activeStartHost;
    },
  };

  return dropinApp;
}
