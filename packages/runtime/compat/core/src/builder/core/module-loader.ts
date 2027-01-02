/**
 * Built-in core element map, module/CSS path resolution with global fallback,
 * platform-tag helpers, and the page-factory / code-module registry.
 */

import { loadCssFile } from '../../css/css-tree.js';
import {
  AbsoluteLayout,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  LayoutBase,
  RootLayout,
  StackLayout,
  WrapLayout,
} from '../../layouts/index.js';
import {
  ActionBar,
  ActionItem,
  Frame,
  NavigationButton,
  Page,
  Placeholder,
  ProxyViewContainer,
  TabView,
  TabViewItem,
} from '../../navigation/index.js';
import { Repeater } from '../../repeater.js';
import { View, ViewBase } from '../../view.js';
import {
  ActivityIndicator,
  Button,
  DatePicker,
  FormattedString,
  HtmlView,
  Image,
  Label,
  ListPicker,
  ListView,
  Progress,
  ScrollView,
  SearchBar,
  SegmentedBar,
  SegmentedBarItem,
  Slider,
  Span,
  Switch,
  TextBase,
  TextField,
  TextView,
  TimePicker,
  WebView,
} from '../../widgets.js';
import {
  clearResolverCache,
  loadRegisteredModule,
  resolveModuleName,
  sanitizeModuleName,
} from '../module-name-resolver.js';
import { asBuilderViewHost, type PageFactory } from './types.js';

export const LEGACY_SHORT_BARRELS = new Set<string>([
  'text/formatted-string',
  'text/span',
  'ui/text-base/formatted-string',
  'ui/text-base/span',
  'ui/action-bar',
  'ui/activity-indicator',
  'ui/button',
  'ui/content-view',
  'ui/date-picker',
  'ui/frame',
  'ui/html-view',
  'ui/image',
  'ui/label',
  'ui/layouts/absolute-layout',
  'ui/layouts/dock-layout',
  'ui/layouts/grid-layout',
  'ui/layouts/stack-layout',
  'ui/layouts/flexbox-layout',
  'ui/layouts/wrap-layout',
  'ui/list-picker',
  'ui/page',
  'ui/placeholder',
  'ui/progress',
  'ui/proxy-view-container',
  'ui/repeater',
  'ui/scroll-view',
  'ui/search-bar',
  'ui/segmented-bar',
  'ui/slider',
  'ui/switch',
  'ui/tab-view',
  'ui/web-view',
  'ui/text-field',
  'ui/text-view',
  'ui/time-picker',
  'ui/list-view',
]);

export type ViewCtor = new () => ViewBase;

let cachedCoreElements: Record<string, ViewCtor> | null = null;

export function getCoreElements(): Record<string, ViewCtor> {
  if (cachedCoreElements === null) {
    cachedCoreElements = {
      View,
      LayoutBase,
      ContentView,
      StackLayout,
      GridLayout,
      RootLayout,
      FlexboxLayout,
      DockLayout,
      WrapLayout,
      AbsoluteLayout,
      TextBase,
      Label,
      Button,
      Image,
      ScrollView,
      TextField,
      TextView,
      Switch,
      Slider,
      Progress,
      ActivityIndicator,
      ListView,
      ListPicker,
      DatePicker,
      TimePicker,
      Repeater,
      FormattedString,
      Span,
      HtmlView,
      WebView,
      SearchBar,
      SegmentedBar,
      SegmentedBarItem,
      Page,
      Frame,
      ActionBar,
      ActionItem,
      NavigationButton,
      TabView,
      TabViewItem,
      ProxyViewContainer,
      Placeholder,
    };
  }
  return cachedCoreElements;
}

interface GlobalModuleLoaderHost {
  loadModule?: (name: string, isExtension?: boolean) => unknown;
  registerModule?: (name: string, loader: (name: string) => unknown) => void;
  _unregisterModule?: (name: string) => void;
  moduleExists?: (name: string) => boolean;
  getRegisteredModules?: () => string[];
}

function getGlobalModuleHost(): GlobalModuleLoaderHost {
  return globalThis as GlobalModuleLoaderHost;
}

export function normalizeBuilderModulePath(modulePath: string): string {
  let clean = sanitizeModuleName(modulePath);
  while (clean.startsWith('./')) {
    clean = clean.substring(2);
  }
  return clean;
}

export function applyCssFileToView(view: ViewBase, cssFileName: string): void {
  if (view instanceof Page) {
    view.addCssFile(cssFileName);
    return;
  }
  const withMethod = asBuilderViewHost(view);
  if (typeof withMethod.addCssFile === 'function') {
    withMethod.addCssFile(cssFileName);
    return;
  }
  const loaded = loadCssFile(cssFileName);
  if (loaded && loaded.content) {
    view.addCss(loaded.content, loaded.resolvedPath);
  }
}

export function resolveModuleWithFallback(modulePath: string, ext: string): string | null {
  const cleanPath = modulePath.startsWith('./') ? modulePath.substring(2) : modulePath;
  let resolved = resolveModuleName(cleanPath, ext);
  if (resolved) {
    return resolved;
  }

  const g = getGlobalModuleHost();
  const dottedExt = ext ? (ext.startsWith('.') ? ext : `.${ext}`) : '';

  // If new modules were registered globally after an earlier cached miss, retry once.
  if (typeof g.getRegisteredModules === 'function') {
    const names = g.getRegisteredModules();
    const hasPotentialMatch = names.some((n) => {
      const norm = n.startsWith('./') ? n.substring(2) : n;
      return norm.startsWith(cleanPath) && (!dottedExt || norm.endsWith(dottedExt));
    });
    if (hasPotentialMatch) {
      clearResolverCache();
      resolved = resolveModuleName(cleanPath, ext);
      if (resolved) {
        return resolved;
      }
    }
  }

  if (typeof g.moduleExists === 'function') {
    const candidate = dottedExt ? `${cleanPath}${dottedExt}` : cleanPath;
    if (g.moduleExists(candidate)) {
      return candidate;
    }
    if (!candidate.startsWith('./') && g.moduleExists(`./${candidate}`)) {
      return `./${candidate}`;
    }
    if (!dottedExt) {
      for (const codeExt of ['.js', '.ts', '.mjs']) {
        const withExt = `${cleanPath}${codeExt}`;
        if (g.moduleExists(withExt)) {
          return withExt;
        }
        if (g.moduleExists(`./${withExt}`)) {
          return `./${withExt}`;
        }
      }
    }
  }

  if (!dottedExt) {
    for (const codeExt of ['js', 'ts', 'mjs']) {
      const codeResolved = resolveModuleName(cleanPath, codeExt);
      if (codeResolved) {
        return codeResolved;
      }
    }
  }

  return null;
}

export function loadModuleWithFallback(name: string, isExtension = false): unknown {
  const fromRegistry = loadRegisteredModule(name);
  if (fromRegistry !== undefined && fromRegistry !== null) {
    return fromRegistry;
  }
  const clean = name.startsWith('./') ? name.substring(2) : name;
  if (clean !== name) {
    const fromCleanRegistry = loadRegisteredModule(clean);
    if (fromCleanRegistry !== undefined && fromCleanRegistry !== null) {
      return fromCleanRegistry;
    }
  }
  const g = getGlobalModuleHost();
  if (typeof g.loadModule === 'function') {
    const direct = g.loadModule(name, isExtension);
    if (direct !== undefined && direct !== null) {
      return direct;
    }
    if (clean !== name) {
      const byClean = g.loadModule(clean, isExtension);
      if (byClean !== undefined && byClean !== null) {
        return byClean;
      }
    } else {
      const byRel = g.loadModule(`./${clean}`, isExtension);
      if (byRel !== undefined && byRel !== null) {
        return byRel;
      }
    }
  }
  return undefined;
}

export function toPascalCase(name: string): string {
  return name
    .split('-')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment[0]!.toUpperCase() + segment.substring(1))
    .join('');
}

export function getCurrentPlatform(): string {
  const g = globalThis as { __APPLE__?: boolean; android?: unknown };
  if (g.__APPLE__) {
    return 'ios';
  }
  return 'android';
}

export function isPlatformName(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  return lower === 'android' || lower === 'ios' || lower === 'visionos' || lower === 'apple';
}

export function isCurrentPlatform(value: string): boolean {
  const lower = value.toLowerCase();
  const current = getCurrentPlatform();
  if (lower === 'apple') {
    return current === 'ios' || current === 'visionos';
  }
  return lower === current;
}

/* ============================================================================
 * Page Factory Registry & Code Module Loader
 * ============================================================================ */

const pageFactories = new Map<string, PageFactory>();
const pageCodeModules = new Map<string, string>();
const ownedCodeModules = new Map<string, unknown>();

export function registerPageFactory(
  xmlModule: string,
  factory?: PageFactory,
  codeModule?: string,
  codeExports?: unknown,
): void {
  const owned = pageCodeModules.get(xmlModule);
  if (owned !== undefined) {
    pageCodeModules.delete(xmlModule);
    ownedCodeModules.delete(owned);
  }
  if (factory) {
    pageFactories.set(xmlModule, factory);
    if (codeModule) {
      pageCodeModules.set(xmlModule, codeModule);
      ownedCodeModules.set(codeModule, codeExports);
    }
  } else {
    pageFactories.delete(xmlModule);
  }
}

export function getPageFactory(cleanKey: string): PageFactory | undefined {
  return pageFactories.get(cleanKey);
}

export function loadCodeModule(
  resolvedCodeModuleName: string,
): Record<string, unknown> | undefined {
  const cleanName = resolvedCodeModuleName.startsWith('./')
    ? resolvedCodeModuleName.substring(2)
    : resolvedCodeModuleName;
  if (ownedCodeModules.has(cleanName)) {
    return ownedCodeModules.get(cleanName) as Record<string, unknown> | undefined;
  }
  return loadModuleWithFallback(resolvedCodeModuleName, false) as
    | Record<string, unknown>
    | undefined;
}
