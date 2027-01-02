/**
 * Shared entry normalization, root-view resolution (`resolveRootFromEntry`),
 * bundle CSS loading, and root-view replacement teardown helpers shared across
 * Android, Windows, Linux, iOS, and Headless drop-in bootloaders.
 */

import { Application, type ApplicationRunEntry } from '@ns-experiment/core/application';
import { Builder } from '@ns-experiment/compat/builder';
import { addTaggedAdditionalCSS } from '@ns-experiment/compat/css/css-tree';
import { ProxyViewContainer } from '@ns-experiment/compat/navigation';
import { ViewBase } from '@ns-experiment/compat/view';

interface BundlerGlobals {
  moduleExists?: (name: string) => boolean;
  loadModule?: (name: string) => unknown;
}

export function normalizeRunEntry(
  entry?: string | ApplicationRunEntry,
  fallback?: ApplicationRunEntry,
): ApplicationRunEntry {
  if (typeof entry === 'string') {
    return { moduleName: entry };
  }
  return entry ?? fallback ?? {};
}

/**
 * Single canonical root-view resolver replacing the 6 duplicated resolution blocks
 * across Android, Windows, Linux, iOS, and `resetRootView`.
 */
export function resolveRootFromEntry(
  entry: ApplicationRunEntry,
  launchRoot?: unknown,
): unknown {
  if (launchRoot !== undefined) {
    return launchRoot;
  }
  if (entry.root !== undefined) {
    return entry.root;
  }
  if (typeof entry.create === 'function') {
    return entry.create();
  }
  if (typeof entry.moduleName === 'string' && entry.moduleName.length > 0) {
    return Builder.createViewFromEntry(entry);
  }
  return undefined;
}

export function loadAppCssFromBundle(): void {
  const g = globalThis as unknown as BundlerGlobals;
  const cssFile = Application.getCssFileName() || './app.css';
  const candidates = [cssFile, cssFile.replace(/^\.\//, ''), 'app.css', './app.css'];
  for (const name of candidates) {
    if (typeof g.moduleExists === 'function' && g.moduleExists(name) && typeof g.loadModule === 'function') {
      try {
        const mod = g.loadModule(name);
        const cssText =
          typeof mod === 'string'
            ? mod
            : mod && typeof mod === 'object' && typeof (mod as { default?: unknown }).default === 'string'
              ? (mod as { default: string }).default
              : undefined;
        if (cssText) {
          addTaggedAdditionalCSS(cssText, '__app_css__');
          return;
        }
      } catch {
        // Continue trying fallback candidates.
      }
    }
  }
}

export function teardownReplacedRootView(prevRoot: unknown, nextRoot: unknown): void {
  if (prevRoot && prevRoot !== nextRoot && prevRoot instanceof ViewBase) {
    try {
      if (prevRoot.isLoaded) prevRoot.callUnloaded();
      if (prevRoot._isAddedToNativeVisualTree) prevRoot._tearDownUI(true);
    } catch {
      // Ignore teardown errors on replaced root.
    }
  }
}

export function resolveNativeContent(view: ViewBase): unknown {
  if (view.nativeViewProtected != null) {
    return view.nativeViewProtected;
  }
  if (view instanceof ProxyViewContainer) {
    const count = view.getChildrenCount();
    for (let i = 0; i < count; i++) {
      const child = view.getChildAt(i);
      if (child) {
        const resolved = resolveNativeContent(child);
        if (resolved != null) return resolved;
      }
    }
  }
  return undefined;
}
