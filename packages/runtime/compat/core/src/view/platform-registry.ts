/**
 * Dependency-inversion registry (`ViewPlatformRegistry`) decoupling `ViewBase`
 * from static runtime imports of `css-tree.ts`, `style.ts`, `sab-android.ts`,
 * `windows-winui.ts`, and `mason-css.ts`.
 *
 * Uses `import type` ONLY so importing `ViewBase` directly pulls in zero CSS
 * engine, zero Android SAB bridge, zero WinUI 3 host, and zero Mason CSS code.
 */

import type { CssScope } from '../css/css-tree.js';
import type { Style } from '../css/style.js';
import type { StandardSabSession } from '../sab-android.js';
import type { WindowsNativeWindow } from '../windows-winui.js';
import type { ViewBase } from './view-base.js';

export interface ViewCssRuntimeHooks {
  createCssScope(): CssScope;
  clearViewActiveCssScopeEntry(view: ViewBase): void;
  hasAnyCssScopesOrAppCss(): boolean;
  getActiveCssScope(view: ViewBase): CssScope | undefined;
  getApplicationCssVersion(): number;
  getSharedApplicationCssScope(): CssScope;
  getPseudoClasses(view: ViewBase): Set<string>;
  addPseudoClass(view: ViewBase, name: string, scope?: CssScope): void;
  deletePseudoClass(view: ViewBase, name: string, scope?: CssScope): void;
  goToVisualState(view: ViewBase, state: string | null | undefined, scope?: CssScope): void;
  addVisualState(view: ViewBase, state: string, scope?: CssScope): void;
  removeVisualState(view: ViewBase, state: string, scope?: CssScope): void;
}

export interface ViewStyleRuntimeHooks {
  createStyle(view: ViewBase): Style;
  flushPendingCssVarRefreshes(): void;
  parseCssColorValue(raw: string): unknown;
}

export interface ViewAndroidSabHooks {
  readonly BACKEND_MASON: number;
  readonly MASON_SAB_OPCODE_VIEW: number;
  readonly STANDARD_SAB_OPCODE_VIEW_HOST: number;
  getActiveStandardSabSession(): StandardSabSession | null;
  isSabBuiltin(fn: unknown): boolean;
  markSabBuiltin<T extends (...args: any[]) => any>(fn: T): T;
}

export interface ViewWinUIHooks {
  isWindowsWinUIRuntime(): boolean;
  getActiveNativeWindow(): WindowsNativeWindow | null;
  createWinUIGrid(): unknown;
  isWinUIPanel(native: unknown): boolean;
  attachWinUIChild(parentNative: unknown, childNative: unknown, atIndex?: number): void;
  detachWinUIChild(parentNative: unknown, childNative: unknown): void;
}

export interface ViewMasonCssHooks {
  clearMasonCssCache(view: ViewBase): void;
  queueMasonCssSync(view: ViewBase, propName: string): void;
  syncMasonViewCssNow(view: ViewBase): void;
}

export interface ViewPlatformRegistryState {
  css: ViewCssRuntimeHooks | null;
  style: ViewStyleRuntimeHooks | null;
  androidSab: ViewAndroidSabHooks | null;
  winui: ViewWinUIHooks | null;
  masonCss: ViewMasonCssHooks | null;
}

const registryState: ViewPlatformRegistryState = {
  css: null,
  style: null,
  androidSab: null,
  winui: null,
  masonCss: null,
};

const EMPTY_PSEUDO_CLASSES = new Set<string>();

/** Shared SAB built-in marker key (`_sabBuiltin`) matching `sab/protocol.ts` without importing it. */
const SAB_BUILTIN_KEY = '_sabBuiltin' as const;

export function markViewSabBuiltin<T extends (...args: any[]) => any>(fn: T): T {
  (fn as unknown as Record<string, boolean>)[SAB_BUILTIN_KEY] = true;
  return fn;
}

export function isViewSabBuiltin(fn: unknown): boolean {
  return typeof fn === 'function' && (fn as unknown as Record<string, boolean>)[SAB_BUILTIN_KEY] === true;
}

export const ViewPlatformRegistry = {
  registerCssHooks(hooks: ViewCssRuntimeHooks | null): void {
    registryState.css = hooks;
  },
  getCssHooks(): ViewCssRuntimeHooks | null {
    return registryState.css;
  },

  registerStyleHooks(hooks: ViewStyleRuntimeHooks | null): void {
    registryState.style = hooks;
  },
  getStyleHooks(): ViewStyleRuntimeHooks | null {
    return registryState.style;
  },

  registerAndroidSabHooks(hooks: ViewAndroidSabHooks | null): void {
    registryState.androidSab = hooks;
  },
  getAndroidSabHooks(): ViewAndroidSabHooks | null {
    return registryState.androidSab;
  },

  registerWinUIHooks(hooks: ViewWinUIHooks | null): void {
    registryState.winui = hooks;
  },
  getWinUIHooks(): ViewWinUIHooks | null {
    return registryState.winui;
  },

  registerMasonCssHooks(hooks: ViewMasonCssHooks | null): void {
    registryState.masonCss = hooks;
  },
  getMasonCssHooks(): ViewMasonCssHooks | null {
    return registryState.masonCss;
  },

  getEmptyPseudoClasses(): Set<string> {
    return EMPTY_PSEUDO_CLASSES;
  },
} as const;

export function registerViewCssHooks(hooks: ViewCssRuntimeHooks | null): void {
  ViewPlatformRegistry.registerCssHooks(hooks);
}

export function registerViewStyleHooks(hooks: ViewStyleRuntimeHooks | null): void {
  ViewPlatformRegistry.registerStyleHooks(hooks);
}

export function registerViewAndroidSabHooks(hooks: ViewAndroidSabHooks | null): void {
  ViewPlatformRegistry.registerAndroidSabHooks(hooks);
}

export function registerViewWinUIHooks(hooks: ViewWinUIHooks | null): void {
  ViewPlatformRegistry.registerWinUIHooks(hooks);
}

export function registerViewMasonCssHooks(hooks: ViewMasonCssHooks | null): void {
  ViewPlatformRegistry.registerMasonCssHooks(hooks);
}
