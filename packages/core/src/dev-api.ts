import type { ApplicationEventData, ApplicationManager } from './application/index.js';

export interface DevApiWindowLike {
  readonly role?: string | undefined;
  readonly isPrimary?: boolean | undefined;
  readonly rootView?: unknown;
  on?(event: string, callback: (args: { window?: DevApiWindowLike }) => void): void;
  off?(event: string, callback: (args: { window?: DevApiWindowLike }) => void): void;
}

export interface NsCoreWindowInfo {
  readonly window: DevApiWindowLike | null;
  readonly rootView: unknown | null;
  readonly modals: unknown[];
}

export interface NsCoreEvents {
  windowOpen: { window: DevApiWindowLike };
  windowClose: { window: DevApiWindowLike };
  contentLoaded: { window: DevApiWindowLike; rootView: unknown | null };
}

export interface NativeScriptCoreDevApi {
  readonly apiVersion: 1;
  getWindows(): NsCoreWindowInfo[];
  getBindingContext(view: { bindingContext?: unknown } | null | undefined): unknown;
  on<K extends keyof NsCoreEvents>(event: K, callback: (data: NsCoreEvents[K]) => void): () => void;
}

type DevApiAppLike = Pick<ApplicationManager, 'getRootView' | 'on' | 'off'> & {
  getWindows?: () => DevApiWindowLike[];
  _getWindows?: () => DevApiWindowLike[];
  windowOpenEvent?: string;
  windowCloseEvent?: string;
};

interface WindowEventDataLike extends ApplicationEventData {
  window?: DevApiWindowLike;
}

const VIEW_WINDOW_ROLES = ['application', 'embedded'];

function isViewWindow(window: DevApiWindowLike): boolean {
  return !window.role || VIEW_WINDOW_ROLES.includes(window.role);
}

function getAppWindows(app: DevApiAppLike): DevApiWindowLike[] {
  return app.getWindows?.() ?? app._getWindows?.() ?? [];
}

function modalsOf(rootView: unknown, window: DevApiWindowLike | null): unknown[] {
  const rv = rootView as { _getRootModalViews?: () => Array<{ getNativeWindow?: () => unknown }> } | null | undefined;
  const modals = rv?._getRootModalViews?.() ?? [];
  return window ? modals.filter((modal) => modal?.getNativeWindow?.() === window) : [...modals];
}

export function createDevApi(app: DevApiAppLike): NativeScriptCoreDevApi {
  const listeners: { [K in keyof NsCoreEvents]: Set<(data: NsCoreEvents[K]) => void> } = {
    windowOpen: new Set(),
    windowClose: new Set(),
    contentLoaded: new Set(),
  };
  const watchedWindows = new Set<DevApiWindowLike>();
  let watching = false;

  const emit = <K extends keyof NsCoreEvents>(event: K, data: NsCoreEvents[K]): void => {
    for (const callback of [...listeners[event]]) {
      try {
        callback(data);
      } catch (error) {
        console.error(`nscore: a "${event}" listener threw`, error);
      }
    }
  };

  const onContentLoaded = (args: { window?: DevApiWindowLike }): void => {
    if (!args?.window) return;
    emit('contentLoaded', { window: args.window, rootView: args.window.rootView ?? null });
  };

  const watchWindow = (window: DevApiWindowLike): void => {
    if (watchedWindows.has(window) || !isViewWindow(window)) {
      return;
    }
    watchedWindows.add(window);
    window.on?.('contentLoaded', onContentLoaded);
  };

  const unwatchWindow = (window: DevApiWindowLike): void => {
    if (!watchedWindows.has(window)) {
      return;
    }
    watchedWindows.delete(window);
    window.off?.('contentLoaded', onContentLoaded);
  };

  const openEvt = app.windowOpenEvent ?? 'windowOpen';
  const closeEvt = app.windowCloseEvent ?? 'windowClose';

  const onWindowOpen = (args: WindowEventDataLike): void => {
    const win = args?.window;
    if (!win) return;
    watchWindow(win);
    if (isViewWindow(win)) {
      emit('windowOpen', { window: win });
    }
  };

  const onWindowClose = (args: WindowEventDataLike): void => {
    const win = args?.window;
    if (!win) return;
    unwatchWindow(win);
    if (isViewWindow(win)) {
      emit('windowClose', { window: win });
    }
  };

  const hasAnyListeners = (): boolean =>
    listeners.windowOpen.size > 0 || listeners.windowClose.size > 0 || listeners.contentLoaded.size > 0;

  const startWatching = (): void => {
    if (watching) {
      return;
    }
    watching = true;
    getAppWindows(app).forEach(watchWindow);
    app.on(openEvt, onWindowOpen);
    app.on(closeEvt, onWindowClose);
  };

  const stopWatchingIfIdle = (): void => {
    if (!watching || hasAnyListeners()) {
      return;
    }
    watching = false;
    app.off(openEvt, onWindowOpen);
    app.off(closeEvt, onWindowClose);
    for (const win of [...watchedWindows]) {
      unwatchWindow(win);
    }
  };

  return {
    apiVersion: 1,
    getWindows(): NsCoreWindowInfo[] {
      const windows = getAppWindows(app);
      if (!windows.length) {
        const rootView = app.getRootView() ?? null;
        return rootView ? [{ window: null, rootView, modals: modalsOf(rootView, null) }] : [];
      }
      return [...windows]
        .sort((a, b) => Number(Boolean(b.isPrimary)) - Number(Boolean(a.isPrimary)))
        .map((window) => {
          const rootView = window.rootView ?? null;
          return { window, rootView, modals: modalsOf(rootView, window) };
        });
    },
    getBindingContext(view): unknown {
      return view?.bindingContext;
    },
    on<K extends keyof NsCoreEvents>(event: K, callback: (data: NsCoreEvents[K]) => void): () => void {
      startWatching();
      listeners[event].add(callback);
      return () => {
        listeners[event].delete(callback);
        stopWatchingIfIdle();
      };
    },
  };
}

/**
 * Publishes `globalThis.nscore` for `app`. Development builds only.
 */
export function installDevApi(app: DevApiAppLike): void {
  const g = globalThis as Record<string, unknown>;
  if (!g['nscore']) {
    g['nscore'] = createDevApi(app);
  }
}

export function uninstallDevApi(): void {
  delete (globalThis as Record<string, unknown>)['nscore'];
}
