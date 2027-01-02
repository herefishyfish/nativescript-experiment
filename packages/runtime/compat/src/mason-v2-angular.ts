/**
 * `@nativescript/angular` Mason v2 integration (`installMasonV2` + `enableMasonComponentHosts`),
 * ported from `@triniwiz/nativescript-masonkit/angular/src/{install,component-host,element-registry}.ts`
 * with ZERO hard import of `@nativescript/angular`.
 *
 * Accepts either:
 * 1. A plain `registerElement` function (backward compatible with Dyad Mobile's
 *    `registerMasonElements(registerElement)` / `installMasonV2(registerElement)`), OR
 * 2. Full `InstallMasonV2Options` (`{ angular: { registerElement, isKnownView, EmulatedRenderer,
 *    PageRouterOutlet, ɵViewUtil }, componentHosts: { passthrough: [...] }, mason, web }`).
 */

import {
  MASON_V2_ELEMENTS,
  MasonView,
  masonContainerAngularMeta,
  registerMasonElements,
  type AngularRegisterElementFn,
} from './mason-v2.js';
import { ActionBar, Frame, Page, ProxyViewContainer } from './navigation/index.js';
import { View, type ViewBase } from './view.js';

const COMPONENT_HOST_TAG = 'mason-component-host';

const DEFAULT_PASSTHROUGH_ELEMENTS: readonly string[] = [
  'page-router-outlet',
  'ns-empty-outlet',
  'router-outlet',
];

/** How a passthrough Angular component selector can be matched. */
export type MasonPassthroughMatcher = string | RegExp | ((elementName: string) => boolean);

/** Structural subset of `@nativescript/angular` exports accepted without hard-importing it. */
export interface AngularMasonV2Adapter {
  registerElement: AngularRegisterElementFn;
  isKnownView?: (elementName: string) => boolean;
  EmulatedRenderer?: { prototype: object };
  PageRouterOutlet?: { prototype: object };
  ɵViewUtil?: {
    ViewUtil: {
      prototype: {
        createView(name: string): any;
      };
    };
  };
}

export interface MasonComponentHostOptions {
  /** Enable real `MasonComponentHost` boxes for unregistered Angular component selectors (default: `true`). */
  enabled?: boolean;
  /** Selectors kept as transparent `ProxyViewContainer`s. */
  passthrough?: MasonPassthroughMatcher[];
  /** Auto-detect routed page roots and hosts containing `Frame`/`Page`/`ActionBar` (default: `true`). */
  autoDetectPassthrough?: boolean;
  /** Keep the Angular root component host a transparent `ProxyViewContainer` (default: `true`). */
  rootAsPassthrough?: boolean;
}

export interface InstallMasonV2Options {
  /** Adapter providing `@nativescript/angular` hooks (`registerElement`, `isKnownView`, `ɵViewUtil`, `EmulatedRenderer`, `PageRouterOutlet`). */
  angular?: AngularMasonV2Adapter;
  /** Shorthand when only element registration is needed. */
  registerElement?: AngularRegisterElementFn;
  /** Include PascalCase Mason elements (`View`, `Text`, `Scroll`, `Img`, `Button`, `Input`, `TextArea`, `Br`, `Ul`, `Ol`, `Li`, ...). Default: `true`. */
  mason?: boolean;
  /** Include lowercase HTML elements (`div`, `span`, `p`, `h1`–`h6`, `code`, `pre`, `button`, `input`, `textarea`, `ul`, `ol`, `li`, ...). Default: `true`. */
  web?: boolean;
  /**
   * Component-host mode: turns unregistered Angular component host selectors into real
   * `MasonComponentHost extends MasonView` boxes instead of invisible `ProxyViewContainer`s.
   * Requires `angular.ɵViewUtil` and `angular.EmulatedRenderer`.
   */
  componentHosts?: boolean | MasonComponentHostOptions;
}

/* ---- Live Component-Host State ---- */

const componentHostConfig = {
  enabled: true,
  autoDetectPassthrough: true,
  rootAsPassthrough: true,
};

const passthroughNames = new Set<string>(DEFAULT_PASSTHROUGH_ELEMENTS);
const passthroughTests: Array<RegExp | ((name: string) => boolean)> = [];
const patchedViewUtilProtos = new WeakSet<object>();
const patchedRendererProtos = new WeakSet<object>();
const patchedOutletProtos = new WeakSet<object>();

let creatingPageRoot = false;
let creatingAppRoot = false;

/**
 * Real Mason v2 container backing Angular component host elements when
 * `enableMasonComponentHosts()` is active.
 */
export class MasonComponentHost extends MasonView {
  /** Original Angular component selector from the template (e.g. `'dp-side-panel'`). */
  masonHostElementName?: string;
  tagName?: string;
  customCSSName?: string;

  override addChild(child: ViewBase): void {
    inspectComponentHostChild(this, child);
    super.addChild(child);
  }

  override insertChild(child: ViewBase, atIndex: number): void {
    inspectComponentHostChild(this, child);
    super.insertChild(child, atIndex);
  }
}

function needsTransparentParent(child: unknown): boolean {
  if (child instanceof Frame || child instanceof Page) {
    return true;
  }
  if (child instanceof ProxyViewContainer) {
    const count = child.getChildrenCount();
    for (let i = 0; i < count; i++) {
      if (needsTransparentParent(child.getChildAt(i))) {
        return true;
      }
    }
  }
  return false;
}

function inspectComponentHostChild(host: MasonComponentHost, child: unknown): void {
  if (!componentHostConfig.autoDetectPassthrough || !host.masonHostElementName) {
    return;
  }
  if (!(child instanceof View)) {
    return;
  }
  if (needsTransparentParent(child) || child instanceof ActionBar) {
    learnPassthroughElement(host.masonHostElementName);
  }
}

function learnPassthroughElement(elementName: string): void {
  const lower = elementName.toLowerCase();
  if (passthroughNames.has(lower)) {
    return;
  }
  passthroughNames.add(lower);
}

/** Check whether `elementName` is currently configured or learned as a transparent passthrough. */
export function isMasonPassthroughElement(elementName: string): boolean {
  if (passthroughNames.has(elementName.toLowerCase())) {
    return true;
  }
  for (let i = 0; i < passthroughTests.length; i++) {
    const matcher = passthroughTests[i]!;
    if (matcher instanceof RegExp ? matcher.test(elementName) : matcher(elementName)) {
      return true;
    }
  }
  return false;
}

function toAngularCssType(elementName: string): string {
  return elementName.toLowerCase().replace('-', '');
}

function applyComponentHostOptions(options: MasonComponentHostOptions): void {
  if (options.enabled !== undefined) {
    componentHostConfig.enabled = options.enabled;
  }
  if (options.autoDetectPassthrough !== undefined) {
    componentHostConfig.autoDetectPassthrough = options.autoDetectPassthrough;
  }
  if (options.rootAsPassthrough !== undefined) {
    componentHostConfig.rootAsPassthrough = options.rootAsPassthrough;
  }
  if (options.passthrough) {
    for (let i = 0; i < options.passthrough.length; i++) {
      const matcher = options.passthrough[i]!;
      if (typeof matcher === 'string') {
        passthroughNames.add(matcher.toLowerCase());
      } else {
        passthroughTests.push(matcher);
      }
    }
  }
}

function patchPageRouterOutlet(adapter: AngularMasonV2Adapter): void {
  const proto = adapter.PageRouterOutlet?.prototype as Record<string, unknown> | undefined;
  if (!proto || patchedOutletProtos.has(proto)) return;
  const original = proto['activateOnGoForward'];
  if (typeof original !== 'function') return;
  patchedOutletProtos.add(proto);

  proto['activateOnGoForward'] = function (this: unknown, ...args: unknown[]) {
    creatingPageRoot = true;
    try {
      return (original as (...a: unknown[]) => unknown).apply(this, args);
    } finally {
      creatingPageRoot = false;
    }
  };
}

/**
 * Enable Mason v2 component-host mode on `@nativescript/angular` without hard-importing it.
 *
 * Unregistered Angular component selectors become real `MasonComponentHost` (`MasonView`) boxes
 * while passthrough selectors, router outlets, the app root, and auto-detected `Frame`/`Page`/
 * `ActionBar` hosts stay transparent `ProxyViewContainer`s.
 */
export function enableMasonComponentHosts(
  options: MasonComponentHostOptions = {},
  angular?: AngularMasonV2Adapter,
): boolean {
  applyComponentHostOptions(options);

  if (!angular) {
    return false;
  }

  angular.registerElement(COMPONENT_HOST_TAG, () => MasonComponentHost, masonContainerAngularMeta);
  patchPageRouterOutlet(angular);

  const ViewUtilCtor = angular.ɵViewUtil?.ViewUtil;
  const viewUtilProto = ViewUtilCtor?.prototype as
    | { createView?: (name: string) => any }
    | undefined;
  const knownFn = angular.isKnownView;

  if (!viewUtilProto || typeof viewUtilProto.createView !== 'function') {
    return false;
  }

  const isKnown = (name: string): boolean => {
    if (typeof knownFn === 'function') {
      return Boolean(knownFn(name));
    }
    const lower = name.toLowerCase();
    return (
      lower === COMPONENT_HOST_TAG ||
      MASON_V2_ELEMENTS.some((e) => e.tag.toLowerCase() === lower)
    );
  };

  if (!patchedViewUtilProtos.has(viewUtilProto)) {
    patchedViewUtilProtos.add(viewUtilProto);
    const originalCreateView = viewUtilProto.createView;

    viewUtilProto.createView = function (this: unknown, name: string) {
      const unregistered = !isKnown(name);

      let isAppRoot = false;
      if (unregistered && creatingAppRoot) {
        creatingAppRoot = false;
        isAppRoot = true;
      }

      let isPageRoot = false;
      if (unregistered && creatingPageRoot) {
        creatingPageRoot = false;
        isPageRoot = true;
        passthroughNames.add(name.toLowerCase());
      }

      if (
        !componentHostConfig.enabled ||
        !unregistered ||
        isPageRoot ||
        isMasonPassthroughElement(name) ||
        (componentHostConfig.rootAsPassthrough && isAppRoot)
      ) {
        const view = originalCreateView.call(this, name);
        if (unregistered && view && typeof view === 'object') {
          view.customCSSName = name;
          if (componentHostConfig.enabled) {
            view.cssType = toAngularCssType(name);
          }
        }
        return view;
      }

      const host = originalCreateView.call(this, COMPONENT_HOST_TAG) as MasonComponentHost & {
        nodeName: string;
        tagName: string;
        cssType: string;
        customCSSName: string;
      };
      host.nodeName = name;
      host.tagName = name;
      host.cssType = toAngularCssType(name);
      host.customCSSName = name;
      host.masonHostElementName = name;
      return host;
    };
  }

  const emulatedProto = angular.EmulatedRenderer?.prototype;
  const rendererProto = (emulatedProto ? Object.getPrototypeOf(emulatedProto) : null) as
    | {
        createElement?: (this: { viewUtil: { createView(name: string): any } }, name: string, ns?: string) => any;
        selectRootElement?: (...args: unknown[]) => unknown;
      }
    | null;

  if (rendererProto && !patchedRendererProtos.has(rendererProto)) {
    patchedRendererProtos.add(rendererProto);

    if (typeof rendererProto.selectRootElement === 'function') {
      const origSelectRoot = rendererProto.selectRootElement;
      rendererProto.selectRootElement = function (this: unknown, ...args: unknown[]) {
        creatingAppRoot = true;
        try {
          return origSelectRoot.apply(this, args);
        } finally {
          creatingAppRoot = false;
        }
      };
    }

    if (typeof rendererProto.createElement === 'function') {
      const origCreateElement = rendererProto.createElement;
      rendererProto.createElement = function (name: string, namespace?: string) {
        if (isKnown(name)) {
          return origCreateElement.call(this, name, namespace);
        }
        return this.viewUtil.createView(name);
      };
    }
  }

  return true;
}

/** Reset component-host passthrough configuration (primarily for test isolation). */
export function resetMasonComponentHostConfig(): void {
  componentHostConfig.enabled = true;
  componentHostConfig.autoDetectPassthrough = true;
  componentHostConfig.rootAsPassthrough = true;
  passthroughNames.clear();
  for (const name of DEFAULT_PASSTHROUGH_ELEMENTS) {
    passthroughNames.add(name);
  }
  passthroughTests.length = 0;
  creatingPageRoot = false;
  creatingAppRoot = false;
}

/**
 * Install Mason v2 into `@nativescript/angular` with full `installMasonKit` ergonomics.
 *
 * Accepts either:
 * - `installMasonV2(registerElement)` (backward compatible with Dyad Mobile)
 * - `installMasonV2({ angular: { registerElement, isKnownView, EmulatedRenderer, PageRouterOutlet, ɵViewUtil }, componentHosts: { passthrough: [...] }, mason, web })`
 */
export function installMasonV2(
  arg: AngularRegisterElementFn | InstallMasonV2Options,
): void {
  if (typeof arg === 'function') {
    registerMasonElements(arg);
    return;
  }

  const registerFn = arg.angular?.registerElement ?? arg.registerElement;
  if (registerFn) {
    const regOpts: { mason?: boolean; web?: boolean } = {};
    if (arg.mason !== undefined) regOpts.mason = arg.mason;
    if (arg.web !== undefined) regOpts.web = arg.web;
    registerMasonElements(registerFn, regOpts);
  }

  const { componentHosts = true } = arg;
  if (componentHosts === false) {
    enableMasonComponentHosts({ enabled: false }, arg.angular);
  } else {
    enableMasonComponentHosts(componentHosts === true ? {} : componentHosts, arg.angular);
  }
}
