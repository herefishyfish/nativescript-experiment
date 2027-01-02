import './styles/theme.css';
import { installAndroidV8Globals, installGlobals } from '@ns-experiment/core';
import {
  runNativeScriptVueApp,
  type NsVueHostContext,
  type NsVueStackRouter,
  type PlatformHostDriver,
} from '@ns-experiment/vue';
import App from './App.vue';
import { createPodcastAppRouter, createPodcastStackRouter } from './router/index.js';
import { initPodcastImageCache } from './services/image-prefetch.js';
import {
  PODCAST_STORE_KEY,
  createPodcastStore,
  type CreatePodcastStoreOptions,
  type PodcastStore,
} from './services/store.js';

export { App };

export interface MountedPodcastApp {
  readonly host: NsVueHostContext;
  readonly store: PodcastStore;
  readonly router: ReturnType<typeof createPodcastAppRouter>['router'];
  readonly stackRouter: NsVueStackRouter;
  readonly backController: ReturnType<typeof createPodcastAppRouter>['backController'];
  destroy(): void;
}

/**
 * Mounts the full PulseCast Podcast & Live Radio Vue SFC app on a desktop driver,
 * explicit host context, or headless host (never invoking `installAndroidV8Globals()`).
 */
export async function mountPodcastApp(
  options: {
    driver?: PlatformHostDriver | null | undefined;
    hostContext?: NsVueHostContext | undefined;
    storeOptions?: CreatePodcastStoreOptions | undefined;
    viewport?: { width: number; height: number } | undefined;
  } = {},
): Promise<MountedPodcastApp> {
  if (options.driver) {
    installGlobals();
  }
  initPodcastImageCache();
  const store = createPodcastStore({
    desktopPlayback: Boolean(options.driver),
    ...options.storeOptions,
  });
  let createdRouterBundle: ReturnType<typeof createPodcastAppRouter> | null = null;
  let createdStackRouter: NsVueStackRouter | null = null;

  const host = runNativeScriptVueApp(App, {
    headless: !options.driver && !options.hostContext,
    driver: options.driver,
    hostContext: options.hostContext,
    viewport: options.viewport ?? { width: 393, height: 800 },
    configureApp: (app, hostCtx) => {
      createdRouterBundle = createPodcastAppRouter(hostCtx);
      createdStackRouter = createPodcastStackRouter(hostCtx, createdRouterBundle.backController);
      app.use(createdRouterBundle);
      app.use(createdStackRouter);
      app.provide(PODCAST_STORE_KEY, store);
    },
  });

  const routerBundle = createdRouterBundle as ReturnType<typeof createPodcastAppRouter> | null;
  const stackRouter = createdStackRouter as NsVueStackRouter | null;
  if (!host || !routerBundle || !stackRouter) {
    stackRouter?.dispose();
    routerBundle?.backController.dispose();
    store.destroy();
    host?.destroy();
    throw new Error('Failed to bootstrap Podcast Vue app host context');
  }

  await routerBundle.router.push('/');
  await routerBundle.router.isReady();
  host.flush();

  return {
    host,
    store,
    router: routerBundle.router,
    stackRouter,
    backController: routerBundle.backController,
    destroy(): void {
      stackRouter.dispose();
      routerBundle.backController.dispose();
      store.destroy();
      host.destroy();
    },
  };
}

function isVitestEnvironment(): boolean {
  if (typeof globalThis !== 'undefined' && '__vitest_worker__' in globalThis) {
    return true;
  }
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return Boolean(proc?.env?.VITEST);
}

function isAndroidNativeScriptRuntime(): boolean {
  const g = globalThis as {
    com?: { tns?: { NativeScriptApplication?: { getInstance?: () => unknown } } };
    org?: { nativescript?: { experiment?: { NsAndroidRuntime?: unknown } } };
  };
  return Boolean(
    g.com?.tns?.NativeScriptApplication?.getInstance?.() &&
      g.org?.nativescript?.experiment?.NsAndroidRuntime,
  );
}

let autoBootHandle: MountedPodcastApp | null = null;

export function getAutoBootedPodcastApp(): MountedPodcastApp | null {
  return autoBootHandle;
}

export function disposeAutoBootedPodcastApp(): void {
  autoBootHandle?.destroy();
  autoBootHandle = null;
}

// Auto-boot only on Android NativeScript runtime and never under Vitest/Node imports
if (isAndroidNativeScriptRuntime() && !isVitestEnvironment()) {
  let bootStore: PodcastStore | null = null;
  let bootRouterBundle: ReturnType<typeof createPodcastAppRouter> | null = null;
  let bootStackRouter: NsVueStackRouter | null = null;

  const bootHost = runNativeScriptVueApp(App, {
    configureApp: (app, hostCtx) => {
      installAndroidV8Globals();
      initPodcastImageCache();
      bootStore = createPodcastStore({ autoTickMs: 1000, offlineOnly: false });
      bootRouterBundle = createPodcastAppRouter(hostCtx);
      bootStackRouter = createPodcastStackRouter(hostCtx, bootRouterBundle.backController);
      app.use(bootRouterBundle);
      app.use(bootStackRouter);
      app.provide(PODCAST_STORE_KEY, bootStore);
      void bootRouterBundle.router.push('/');
    },
  });

  const resolvedStore = bootStore as PodcastStore | null;
  const resolvedRouterBundle = bootRouterBundle as ReturnType<typeof createPodcastAppRouter> | null;
  const resolvedStackRouter = bootStackRouter as NsVueStackRouter | null;
  if (bootHost && resolvedStore && resolvedRouterBundle && resolvedStackRouter) {
    const handle: MountedPodcastApp = {
      host: bootHost,
      store: resolvedStore,
      router: resolvedRouterBundle.router,
      stackRouter: resolvedStackRouter,
      backController: resolvedRouterBundle.backController,
      destroy(): void {
        resolvedStackRouter.dispose();
        resolvedRouterBundle.backController.dispose();
        resolvedStore.destroy();
        bootHost.destroy();
        if (autoBootHandle === handle) {
          autoBootHandle = null;
        }
      },
    };
    autoBootHandle = handle;
  } else {
    resolvedStackRouter?.dispose();
    resolvedRouterBundle?.backController.dispose();
    resolvedStore?.destroy();
    bootHost?.destroy();
  }
}
