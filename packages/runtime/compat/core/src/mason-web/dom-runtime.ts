/**
 * Browser runtime install (`installMasonWeb`) and safe SSR-friendly DOM passthrough helpers
 * (`getWebSystemAppearance`, `onWebSystemAppearanceChange`, `getWebComputedStyle`,
 * `createWebResizeObserver`).
 */

import { MASON_WEB_BASE_CSS, MASON_WEB_STYLE_ID } from './constants.js';
import { transformMasonCssForWeb } from './css-transform.js';

export type WebSystemAppearance = 'light' | 'dark';

export interface MasonWebMediaQueryListLike {
  readonly matches: boolean;
  addEventListener?: ((type: string, listener: (ev: { matches: boolean }) => void) => void) | undefined;
  removeEventListener?: ((type: string, listener: (ev: { matches: boolean }) => void) => void) | undefined;
  addListener?: ((listener: (ev: { matches: boolean }) => void) => void) | undefined;
  removeListener?: ((listener: (ev: { matches: boolean }) => void) => void) | undefined;
}

export interface MasonWebComputedStyleLike {
  getPropertyValue(property: string): string;
  readonly [key: string]: unknown;
}

export interface MasonWebResizeObserverEntryLike {
  readonly target: unknown;
  readonly contentRect?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  } | undefined;
}

export interface MasonWebResizeObserverLike {
  observe(target: unknown, options?: unknown): void;
  unobserve(target: unknown): void;
  disconnect(): void;
}

export interface MasonWebWindowLike {
  matchMedia?: ((query: string) => MasonWebMediaQueryListLike) | undefined;
  getComputedStyle?: ((element: unknown, pseudoElt?: string | null) => MasonWebComputedStyleLike) | undefined;
  ResizeObserver?: (new (
    callback: (entries: readonly MasonWebResizeObserverEntryLike[], observer: MasonWebResizeObserverLike) => void,
  ) => MasonWebResizeObserverLike) | undefined;
}

export interface MasonWebStyleElementLike {
  id: string;
  textContent: string | null;
  remove?: () => void;
}

export interface MasonWebDomEventLike {
  readonly target?: unknown;
  readonly clientX?: number | undefined;
  readonly clientY?: number | undefined;
  readonly defaultPrevented?: boolean | undefined;
  readonly repeat?: boolean | undefined;
  readonly key?: string | undefined;
  preventDefault?: (() => void) | undefined;
}

export interface MasonWebElementContainerLike {
  firstChild?: MasonWebStyleElementLike | null | undefined;
  insertBefore?(node: MasonWebStyleElementLike, ref: MasonWebStyleElementLike | null): unknown;
  appendChild(node: MasonWebStyleElementLike): unknown;
}

export interface MasonWebDocumentLike {
  getElementById(id: string): MasonWebStyleElementLike | null;
  createElement(tag: string): MasonWebStyleElementLike;
  head?: MasonWebElementContainerLike | null;
  documentElement?: MasonWebElementContainerLike | null;
  addEventListener?: (type: string, listener: (ev: MasonWebDomEventLike) => void, capture?: boolean) => void;
  removeEventListener?: (type: string, listener: (ev: MasonWebDomEventLike) => void, capture?: boolean) => void;
}

export interface InstallMasonWebOptions {
  /** Inject a delegated browser `click` -> `tap` CustomEvent bridge (default: `true`). */
  normalizeTapEvents?: boolean | undefined;
  /** Also bridge keyboard `Enter`/`Space` activations on non-native interactive elements to `tap` (default: same as `normalizeTapEvents`, `true`). */
  normalizeKeyboardTap?: boolean | undefined;
  /** Extra CSS appended after `MASON_WEB_BASE_CSS` (normalized via `transformMasonCssForWeb`). */
  extraCss?: string | undefined;
}

interface WebCustomEventInit {
  bubbles?: boolean;
  cancelable?: boolean;
  detail?: Record<string, unknown>;
}

interface WebEventTargetLike {
  dispatchEvent(event: unknown): unknown;
  readonly tagName?: string | undefined;
  readonly isContentEditable?: boolean | undefined;
}

interface MasonWebGlobalScope extends MasonWebWindowLike {
  readonly document?: MasonWebDocumentLike | undefined;
  readonly CustomEvent?: (new (type: string, init?: WebCustomEventInit) => unknown) | undefined;
}

function getWebGlobalScope(): MasonWebGlobalScope {
  return globalThis;
}

function resolveWebWindow(win?: MasonWebWindowLike | null): MasonWebWindowLike {
  return win ?? getWebGlobalScope();
}

function isWebEventTarget(value: unknown): value is WebEventTargetLike {
  return (
    typeof value === 'object' &&
    value !== null &&
    'dispatchEvent' in value &&
    typeof (value as { dispatchEvent?: unknown }).dispatchEvent === 'function'
  );
}

/**
 * Detect the browser's active system color scheme via `matchMedia('(prefers-color-scheme: dark)')`.
 * Safe in SSR / headless environments (defaults to `'light'`).
 */
export function getWebSystemAppearance(
  win?: MasonWebWindowLike | null,
): WebSystemAppearance {
  const targetWin = resolveWebWindow(win);
  if (typeof targetWin.matchMedia !== 'function') {
    return 'light';
  }
  try {
    return targetWin.matchMedia('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

/**
 * Subscribe to browser `prefers-color-scheme: dark` changes.
 * Returns a safe unsubscribe callback (no-op in SSR/headless environments).
 */
export function onWebSystemAppearanceChange(
  listener: (appearance: WebSystemAppearance) => void,
  win?: MasonWebWindowLike | null,
): () => void {
  const targetWin = resolveWebWindow(win);
  if (typeof targetWin.matchMedia !== 'function') {
    return () => {};
  }
  const mql = targetWin.matchMedia('(prefers-color-scheme: dark)');
  if (!mql) {
    return () => {};
  }
  const handler = (ev: { matches: boolean }): void => {
    listener(ev.matches ? 'dark' : 'light');
  };
  if (typeof mql.addEventListener === 'function') {
    mql.addEventListener('change', handler);
    return () => {
      mql.removeEventListener?.('change', handler);
    };
  }
  if (typeof mql.addListener === 'function') {
    mql.addListener(handler);
    return () => {
      mql.removeListener?.(handler);
    };
  }
  return () => {};
}

/**
 * Safe passthrough for `window.getComputedStyle(element, pseudoElt)`.
 * Returns `null` when running outside a browser or when `element` is nullish.
 */
export function getWebComputedStyle(
  element: unknown,
  pseudoElt?: string | null,
  win?: MasonWebWindowLike | null,
): MasonWebComputedStyleLike | null {
  if (!element) return null;
  const targetWin = resolveWebWindow(win);
  if (typeof targetWin.getComputedStyle !== 'function') {
    return null;
  }
  try {
    return targetWin.getComputedStyle(element, pseudoElt ?? null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Safe passthrough for `new ResizeObserver(callback)`.
 * Returns a no-op observer when `ResizeObserver` is unavailable (e.g. SSR/Node).
 */
export function createWebResizeObserver(
  callback: (entries: readonly MasonWebResizeObserverEntryLike[], observer: MasonWebResizeObserverLike) => void,
  win?: MasonWebWindowLike | null,
): MasonWebResizeObserverLike {
  const targetWin = resolveWebWindow(win);
  const Ctor = targetWin.ResizeObserver;
  if (typeof Ctor === 'function') {
    return new Ctor(callback);
  }
  return {
    observe() {},
    unobserve() {},
    disconnect() {},
  };
}

const installedTapDocs = new WeakSet<object>();
const NATIVE_KEY_ACTIVATION_TAGS = new Set([
  'INPUT',
  'TEXTAREA',
  'SELECT',
  'OPTION',
  'BUTTON',
  'A',
  'SUMMARY',
]);

function dispatchWebTapCustomEvent(target: unknown, detail: Record<string, unknown>): void {
  if (!isWebEventTarget(target)) return;
  const CustomEvCtor = getWebGlobalScope().CustomEvent;
  if (typeof CustomEvCtor === 'function') {
    target.dispatchEvent(
      new CustomEvCtor('tap', {
        bubbles: true,
        cancelable: true,
        detail,
      }),
    );
  }
}

/**
 * Install Mason Web Compat into a browser `Document`:
 * - Injects `MASON_WEB_BASE_CSS` as `<style id="ns-mason-web-base">` once (idempotent)
 * - Optionally bridges browser `click` events AND keyboard `Enter`/`Space` accessibility
 *   activations to bubbling `tap` CustomEvents for shared templates
 */
export function installMasonWeb(
  doc?: MasonWebDocumentLike | null,
  options: InstallMasonWebOptions = {},
): MasonWebStyleElementLike | null {
  const targetDoc = doc ?? getWebGlobalScope().document ?? null;
  if (!targetDoc) {
    return null;
  }

  let styleEl = targetDoc.getElementById(MASON_WEB_STYLE_ID);
  const fullCss = options.extraCss
    ? `${MASON_WEB_BASE_CSS}\n${transformMasonCssForWeb(options.extraCss)}`
    : MASON_WEB_BASE_CSS;

  if (!styleEl) {
    styleEl = targetDoc.createElement('style');
    styleEl.id = MASON_WEB_STYLE_ID;
    styleEl.textContent = fullCss;
    const mountParent = targetDoc.head ?? targetDoc.documentElement;
    if (mountParent) {
      if (typeof mountParent.insertBefore === 'function') {
        mountParent.insertBefore(styleEl, mountParent.firstChild ?? null);
      } else {
        mountParent.appendChild(styleEl);
      }
    }
  } else if (options.extraCss && styleEl.textContent !== fullCss) {
    styleEl.textContent = fullCss;
  }

  const shouldBridgeTap = options.normalizeTapEvents ?? true;
  const shouldBridgeKeyboard = options.normalizeKeyboardTap ?? shouldBridgeTap;
  if (
    (shouldBridgeTap || shouldBridgeKeyboard) &&
    typeof targetDoc.addEventListener === 'function' &&
    !installedTapDocs.has(targetDoc)
  ) {
    installedTapDocs.add(targetDoc);
    if (shouldBridgeTap) {
      targetDoc.addEventListener('click', (ev: MasonWebDomEventLike) => {
        dispatchWebTapCustomEvent(ev?.target, {
          originalEvent: ev,
          clientX: ev?.clientX ?? 0,
          clientY: ev?.clientY ?? 0,
        });
      });
    }
    if (shouldBridgeKeyboard) {
      targetDoc.addEventListener('keydown', (ev: MasonWebDomEventLike) => {
        if (!ev || ev.defaultPrevented || ev.repeat) return;
        const key = ev.key;
        if (key !== 'Enter' && key !== ' ' && key !== 'Spacebar') return;
        const target = ev.target;
        if (!isWebEventTarget(target)) return;
        const tagName = typeof target.tagName === 'string' ? target.tagName.toUpperCase() : '';
        if (NATIVE_KEY_ACTIVATION_TAGS.has(tagName) || target.isContentEditable) return;
        if ((key === ' ' || key === 'Spacebar') && typeof ev.preventDefault === 'function') {
          ev.preventDefault();
        }
        dispatchWebTapCustomEvent(target, {
          originalEvent: ev,
          keyboard: true,
          key,
          clientX: 0,
          clientY: 0,
        });
      });
    }
  }

  return styleEl;
}
