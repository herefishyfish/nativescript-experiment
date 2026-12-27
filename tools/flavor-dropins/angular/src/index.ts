import {
  makeEnvironmentProviders,
  type ApplicationRef,
  type EnvironmentProviders,
  type NgModuleRef,
  type Type,
} from '@angular/core';
import { Application } from '@nativescript/core';
import {
  getActiveWireRegistry,
  getDefaultLayoutBackendId,
  setDefaultLayoutBackend,
  syncWireRegistry,
} from '@nativescript/core/ns-kernel';
import {
  attachActivityRootContainer,
  logVerify,
  readRegisteredBackendNames,
  resolveAndroidRuntime,
  type AndroidRuntimeBridge,
} from '@ns-experiment/host';
import {
  NS_FORMS_DIRECTIVES,
  NsRouterLink,
  PageRouterOutlet,
  VERIFY_TAG,
  bootstrapApplication,
  ensureNativeAngularGlobals,
  getActiveNsHostContext,
  runNativeScriptAngularApp as baseRunNativeScriptAngularApp,
  type NativeScriptApplicationConfig,
  type NsHostContext,
  type RunNativeScriptAngularAppOptions,
} from '@ns-experiment/angular';

export * from '@ns-experiment/angular';

export const NS_ROUTER_DIRECTIVES = [PageRouterOutlet, NsRouterLink] as const;

/**
 * Zero-DOM no-op animations provider for Angular apps migrating from
 * `@nativescript/angular`'s `provideNativeScriptAnimations()`.
 */
export function provideNativeScriptAnimations(): EnvironmentProviders {
  return makeEnvironmentProviders([]);
}

/**
 * Convenience standalone-compatible directive/module aliases expected by
 * standard `@nativescript/angular` applications.
 */
export const NativeScriptCommonModule = NS_ROUTER_DIRECTIVES;
export const NativeScriptFormsModule = NS_FORMS_DIRECTIVES;
export const NativeScriptRouterModule = NS_ROUTER_DIRECTIVES;
export const NativeScriptModule = [...NS_ROUTER_DIRECTIVES, ...NS_FORMS_DIRECTIVES] as const;

export interface PlatformNativeScriptRef {
  bootstrapApplication<T>(
    rootComponent: Type<T>,
    config?: NativeScriptApplicationConfig,
  ): Promise<ApplicationRef>;
}

/**
 * Drop-in `platformNativeScript()` adapter backed by `@nativescript/core/ns-kernel`.
 */
export function platformNativeScript(): PlatformNativeScriptRef {
  return {
    bootstrapApplication<T>(
      rootComponent: Type<T>,
      config?: NativeScriptApplicationConfig,
    ): Promise<ApplicationRef> {
      return bootstrapApplication(rootComponent, config);
    },
  };
}

export interface DropinRunNativeScriptAngularAppOptions extends RunNativeScriptAngularAppOptions {
  readonly activity?: unknown;
}

let pendingAngularOptions: DropinRunNativeScriptAngularAppOptions | undefined;
let angularListenersRegistered = false;
let mountedActivityRef: unknown = null;
let activeAngularHost: NsHostContext | null = null;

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

function bootAngularWithActivity(
  options: DropinRunNativeScriptAngularAppOptions,
  activity?: unknown,
): Promise<ApplicationRef | NgModuleRef<unknown> | void> {
  ensureNativeAngularGlobals();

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

  return baseRunNativeScriptAngularApp({
    ...options,
    backend: undefined,
    androidRuntime,
  }).then((res) => {
    activeAngularHost = getActiveNsHostContext();
    return res;
  });
}

function ensureAngularLifecycleListeners(): void {
  if (angularListenersRegistered) return;
  angularListenersRegistered = true;

  Application.on('activityCreated', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (!act || !pendingAngularOptions) return;
    void bootAngularWithActivity(pendingAngularOptions, act);
  });

  Application.on('activityBackPressed', (args) => {
    const ev = args as { cancel?: boolean };
    if (activeAngularHost?.triggerBack()) {
      ev.cancel = true;
    }
  });

  Application.on('activityDestroyed', (args) => {
    const ev = args as { android?: unknown; activity?: unknown };
    const act = ev.android ?? ev.activity;
    if (act && act === mountedActivityRef) {
      activeAngularHost?.destroy();
      activeAngularHost = null;
      mountedActivityRef = null;
    }
  });
}

/**
 * Drop-in `runNativeScriptAngularApp` wiring Android Activity lifecycle events
 * and sharing the single `@nativescript/core/ns-kernel` SAB kernel + wire registry.
 */
export function runNativeScriptAngularApp(
  options: DropinRunNativeScriptAngularAppOptions,
): Promise<ApplicationRef | NgModuleRef<unknown> | void> {
  pendingAngularOptions = options;
  ensureAngularLifecycleListeners();

  if (options.androidRuntime || options.headless) {
    return bootAngularWithActivity(options, options.activity);
  }

  const startActivity =
    options.activity ??
    (Application.android as { startActivity?: unknown } | undefined)?.startActivity;
  if (startActivity) {
    return bootAngularWithActivity(options, startActivity);
  }

  return Promise.resolve();
}
