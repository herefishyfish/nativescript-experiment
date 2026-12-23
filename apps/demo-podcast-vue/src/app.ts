import './styles/theme.css';
import {
  runNativeScriptVueApp,
  type NsVueHostContext,
} from '@ns-experiment/vue';
import App from './App.vue';
import { createPodcastAppRouter } from './router/index.js';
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
  readonly backController: ReturnType<typeof createPodcastAppRouter>['backController'];
  destroy(): void;
}

/**
 * Mounts the full PulseCast Podcast & Live Radio Vue SFC app on a given or headless host.
 */
export async function mountPodcastApp(
  options: {
    hostContext?: NsVueHostContext | undefined;
    storeOptions?: CreatePodcastStoreOptions | undefined;
    viewport?: { width: number; height: number } | undefined;
  } = {},
): Promise<MountedPodcastApp> {
  initPodcastImageCache();
  const store = createPodcastStore(options.storeOptions);
  let createdRouterBundle: ReturnType<typeof createPodcastAppRouter> | null = null;

  const host = runNativeScriptVueApp(App, {
    headless: true,
    hostContext: options.hostContext,
    viewport: options.viewport ?? { width: 393, height: 800 },
    configureApp: (app, hostCtx) => {
      createdRouterBundle = createPodcastAppRouter(hostCtx);
      app.use(createdRouterBundle);
      app.provide(PODCAST_STORE_KEY, store);
    },
  });

  const routerBundle = createdRouterBundle as ReturnType<typeof createPodcastAppRouter> | null;
  if (!host || !routerBundle) {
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
    backController: routerBundle.backController,
    destroy(): void {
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

  const bootHost = runNativeScriptVueApp(App, {
    configureApp: (app, hostCtx) => {
      initPodcastImageCache();
      bootStore = createPodcastStore({ autoTickMs: 1000, offlineOnly: false });
      bootRouterBundle = createPodcastAppRouter(hostCtx);
      app.use(bootRouterBundle);
      app.provide(PODCAST_STORE_KEY, bootStore);
      void bootRouterBundle.router.push('/');
    },
  });

  const resolvedStore = bootStore as PodcastStore | null;
  const resolvedRouterBundle = bootRouterBundle as ReturnType<typeof createPodcastAppRouter> | null;
  if (bootHost && resolvedStore && resolvedRouterBundle) {
    const handle: MountedPodcastApp = {
      host: bootHost,
      store: resolvedStore,
      router: resolvedRouterBundle.router,
      backController: resolvedRouterBundle.backController,
      destroy(): void {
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
    resolvedRouterBundle?.backController.dispose();
    resolvedStore?.destroy();
    bootHost?.destroy();
  }
}
