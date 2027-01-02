/**
 * `@nativescript/core/ui/builder`-compatible XML-to-View `Builder`
 * (`parse`, `parseMultipleTemplates`, `createViewFromEntry`, `load`),
 * `loadCustomComponent`, `getComponentModule`, `setPropertyValue`,
 * `registerPageFactory`, and `getExports`.
 *
 * Zero MasonKit dependency; builds real compat `Page`/`Frame`/`ActionBar`/
 * `TabView`/`StackLayout`/`GridLayout`/`FlexboxLayout`/`DockLayout`/
 * `WrapLayout`/`AbsoluteLayout`/`Label`/`Button`/`Image`/`ScrollView` trees
 * with full `bindingContext` inheritance and event wiring.
 */

import { loadCssFile } from '../css/css-tree.js';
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
} from '../layouts/index.js';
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
  setFramePageFactory,
  type ViewEntry,
} from '../navigation/index.js';
import { CssProperty, getRegisteredProperties } from '../properties.js';
import { getElementRegistration } from '../registry.js';
import { Repeater } from '../repeater.js';
import { View, ViewBase } from '../view.js';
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
  setListViewTemplateParsers,
} from '../widgets.js';
import {
  bindingConstants,
  ensureViewBaseBindingSupport,
  getBindingOptions,
  getCompiledBinding,
  isEventOrGesture,
} from './binding-builder.js';
import {
  clearResolverCache,
  loadRegisteredModule,
  resolveModuleName,
  sanitizeModuleName,
} from './module-name-resolver.js';
import {
  ParserEventType,
  XmlParser,
  type ParserEvent,
  type Position,
} from './xml-parser.js';

ensureViewBaseBindingSupport();

export type Template = () => View;

export interface KeyedTemplate {
  key: string;
  createView: Template;
}

export interface ComponentModule {
  component: ViewBase;
  exports: Record<string, unknown> | undefined;
}

export interface LoadOptions {
  path: string;
  name: string;
  attributes?: Record<string, string> | undefined;
  exports?: Record<string, unknown> | undefined;
  page?: Page | undefined;
}

export type PageFactory = (exports: unknown, moduleName: string, xmlModule: string) => View;

export const defaultNameSpaceMatcher = /tns\.xsd$/i;

const CODE_FILE = 'codeFile';
const CSS_FILE = 'cssFile';
const IMPORT = 'import';
const KNOWN_FUNCTIONS = 'knownFunctions';

const LEGACY_SHORT_BARRELS = new Set<string>([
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

type ViewCtor = new () => ViewBase;

let cachedCoreElements: Readonly<Record<string, ViewCtor>> | null = null;

function getCoreElements(): Readonly<Record<string, ViewCtor>> {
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
  return globalThis as unknown as GlobalModuleLoaderHost;
}

function normalizeBuilderModulePath(modulePath: string): string {
  let clean = sanitizeModuleName(modulePath);
  while (clean.startsWith('./')) {
    clean = clean.substring(2);
  }
  return clean;
}

function applyCssFileToView(view: ViewBase, cssFileName: string): void {
  if (view instanceof Page) {
    view.addCssFile(cssFileName);
    return;
  }
  const withMethod = view as unknown as { addCssFile?: (f: string) => void };
  if (typeof withMethod.addCssFile === 'function') {
    withMethod.addCssFile(cssFileName);
    return;
  }
  const loaded = loadCssFile(cssFileName);
  if (loaded && loaded.content) {
    view.addCss(loaded.content, loaded.resolvedPath);
  }
}

function resolveModuleWithFallback(modulePath: string, ext: string): string | null {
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

function loadModuleWithFallback(name: string, isExtension = false): unknown {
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

function toPascalCase(name: string): string {
  return name
    .split('-')
    .filter((segment) => segment.length > 0)
    .map((segment) => segment[0]!.toUpperCase() + segment.substring(1))
    .join('');
}

function getCurrentPlatform(): string {
  const g = globalThis as { __APPLE__?: boolean; android?: unknown };
  if (g.__APPLE__) {
    return 'ios';
  }
  return 'android';
}

function isPlatformName(value: string | undefined): boolean {
  if (!value) {
    return false;
  }
  const lower = value.toLowerCase();
  return lower === 'android' || lower === 'ios' || lower === 'visionos' || lower === 'apple';
}

function isCurrentPlatform(value: string): boolean {
  const lower = value.toLowerCase();
  const current = getCurrentPlatform();
  if (lower === 'apple') {
    return current === 'ios' || current === 'visionos';
  }
  return lower === current;
}

function isBindingAttribute(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false;
  }
  const trimmed = value.trim();
  return trimmed.startsWith('{{') && trimmed.endsWith('}}') && trimmed.length >= 4;
}

function getBindingExpressionFromAttribute(value: string): string {
  const trimmed = value.trim();
  return trimmed.slice(2, -2).trim();
}

function isKnownFunction(name: string, instance: unknown): boolean {
  if (!instance || typeof instance !== 'object') {
    return false;
  }
  const ctor = (instance as { constructor?: Record<string, unknown> }).constructor;
  if (!ctor || !(KNOWN_FUNCTIONS in ctor)) {
    return false;
  }
  const known = ctor[KNOWN_FUNCTIONS];
  return Array.isArray(known) && known.includes(name);
}

function applyInlineStyle(instance: ViewBase, styleText: string): void {
  const registered = getRegisteredProperties(instance);
  for (const part of styleText.split(';')) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) {
      continue;
    }
    const cssName = part.slice(0, colonIdx).trim().toLowerCase();
    const rawValue = part.slice(colonIdx + 1).trim();
    if (!cssName || !rawValue) {
      continue;
    }
    let applied = false;
    for (const prop of registered) {
      if (prop instanceof CssProperty && (prop.cssName === cssName || prop.name === cssName)) {
        (instance as unknown as Record<string, unknown>)[prop.name] = rawValue;
        applied = true;
        break;
      }
    }
    if (!applied) {
      const camel = cssName.replace(/-([a-z])/g, (_, ch: string) => ch.toUpperCase());
      (instance as unknown as Record<string, unknown>)[camel] = rawValue;
    }
  }
}

export function setPropertyValue(
  instance: any,
  _instanceModule: unknown,
  exports: Record<string, unknown> | undefined,
  propertyName: string,
  propertyValue: unknown,
  bindingKey?: string,
): void {
  if (propertyName === 'xmlns' || propertyName.startsWith('xmlns:')) {
    return;
  }
  if (propertyName === CODE_FILE || propertyName === CSS_FILE || propertyName === IMPORT) {
    return;
  }

  if (propertyName === 'class') {
    instance.className = propertyValue;
    return;
  }

  if (propertyName === 'style' && typeof propertyValue === 'string' && instance instanceof ViewBase) {
    applyInlineStyle(instance, propertyValue);
    return;
  }

  if (isBindingAttribute(propertyValue) && typeof instance.bind === 'function') {
    const bindOptions = getBindingOptions(
      propertyName,
      getBindingExpressionFromAttribute(propertyValue),
    );
    instance.bind(
      {
        sourceProperty: bindOptions.sourceProperty,
        targetProperty: bindOptions.targetProperty,
        expression: bindOptions.expression,
        twoWay: bindOptions.twoWay,
        compiled: bindingKey ? getCompiledBinding(bindingKey) : undefined,
      },
      bindOptions.source,
    );
    return;
  }

  if (isEventOrGesture(propertyName, instance)) {
    const handler =
      exports && typeof propertyValue === 'string' ? exports[propertyValue] : undefined;
    if (typeof handler === 'function' && typeof instance.on === 'function') {
      instance.on(propertyName, handler);
    }
    return;
  }

  if (
    isKnownFunction(propertyName, instance) &&
    exports &&
    typeof propertyValue === 'string' &&
    typeof exports[propertyValue] === 'function'
  ) {
    instance[propertyName] = exports[propertyValue];
    return;
  }

  instance[propertyName] = propertyValue;
}

function createComponentInstance(
  elementName: string,
  namespace: string | undefined,
): { instance: ViewBase; instanceModule: Record<string, unknown> } {
  const pascalName = toPascalCase(elementName);

  if (typeof namespace === 'string' && !LEGACY_SHORT_BARRELS.has(namespace)) {
    const cleanNs = normalizeBuilderModulePath(namespace);
    const candidates: string[] = [cleanNs];
    if (elementName) {
      const byElement = `${cleanNs}/${elementName}`;
      if (!candidates.includes(byElement)) {
        candidates.push(byElement);
      }
    }
    if (pascalName && pascalName !== elementName) {
      const byPascal = `${cleanNs}/${pascalName}`;
      if (!candidates.includes(byPascal)) {
        candidates.push(byPascal);
      }
    }
    candidates.push(`${cleanNs}/index`);

    // Support directory package.json "main" entry (e.g., ui/root-view/mymodule/package.json)
    const pkgRaw = loadModuleWithFallback(`${cleanNs}/package.json`, true);
    if (pkgRaw) {
      try {
        const pkg =
          typeof pkgRaw === 'string'
            ? (JSON.parse(pkgRaw) as { main?: string })
            : (pkgRaw as { main?: string });
        if (pkg && typeof pkg.main === 'string' && pkg.main.trim()) {
          const mainEntry = normalizeBuilderModulePath(`${cleanNs}/${pkg.main}`);
          if (mainEntry && !candidates.includes(mainEntry)) {
            candidates.unshift(mainEntry);
          }
        }
      } catch {
        // Ignore malformed package.json
      }
    }

    let lastResolved: string | null = null;
    for (const candidate of candidates) {
      const resolved = resolveModuleWithFallback(candidate, '');
      if (resolved) {
        lastResolved = resolved;
      }
      const mod = (
        resolved
          ? loadModuleWithFallback(resolved, false)
          : loadModuleWithFallback(candidate, false)
      ) as Record<string, unknown> | undefined;
      if (!mod || typeof mod !== 'object') {
        continue;
      }
      const ctor =
        mod[pascalName] ??
        mod[elementName] ??
        (typeof mod['default'] === 'function' ? mod['default'] : undefined);
      if (typeof ctor === 'function') {
        return {
          instance: new (ctor as ViewCtor)(),
          instanceModule: mod,
        };
      }
    }

    throw new Error(
      `Module '${lastResolved || namespace}' not found for element '${namespace}:${elementName}'.`,
    );
  }

  // Prefer user-registered element overrides via `registerElement`, then built-in CORE_ELEMENTS
  const registration =
    getElementRegistration(elementName) ?? getElementRegistration(pascalName);
  if (registration) {
    const Ctor = registration.resolver();
    const instance = new Ctor();
    instance._widgetOpcode = registration.widgetOpcode;
    return {
      instance,
      instanceModule: { [pascalName]: Ctor },
    };
  }

  const coreElements = getCoreElements();
  const BuiltinCtor = coreElements[pascalName];
  if (BuiltinCtor) {
    return {
      instance: new BuiltinCtor(),
      instanceModule: coreElements as unknown as Record<string, unknown>,
    };
  }

  // Fallback: check global `loadModule('@nativescript/core/ui')` if installed by a host
  const uiBarrel = loadModuleWithFallback('@nativescript/core/ui', false) as
    | Record<string, unknown>
    | undefined;
  const barrelCtor = uiBarrel?.[pascalName];
  if (typeof barrelCtor === 'function') {
    return {
      instance: new (barrelCtor as ViewCtor)(),
      instanceModule: uiBarrel!,
    };
  }

  throw new Error(`Module '${elementName}' not found for element '${elementName}'.`);
}

function applyComponentAttributes(
  instance: ViewBase,
  instanceModule: Record<string, unknown>,
  moduleExports: Record<string, unknown> | undefined,
  attributes: Record<string, string> | undefined,
  bindingKey?: string,
): void {
  if (!attributes) {
    return;
  }
  const currentOs = getCurrentPlatform();
  for (const rawAttr of Object.keys(attributes)) {
    const attrValue = attributes[rawAttr]!;
    const attrKey = bindingKey ? bindingKey + rawAttr : undefined;
    let attr = rawAttr;

    if (attr === 'xmlns' || attr.startsWith('xmlns:')) {
      continue;
    }

    if (attr.includes(':')) {
      const [platformPrefix, rest] = attr.split(':', 2);
      const trimmedPrefix = (platformPrefix ?? '').trim().toLowerCase();
      if (isPlatformName(trimmedPrefix)) {
        if (trimmedPrefix === currentOs || (trimmedPrefix === 'apple' && currentOs === 'ios')) {
          attr = (rest ?? '').trim();
        } else {
          continue;
        }
      }
    }

    if (attr.includes('.')) {
      let subObj: any = instance;
      const parts = attr.split('.');
      const leaf = parts[parts.length - 1]!;
      for (let i = 0; i < parts.length - 1; i++) {
        if (subObj !== undefined && subObj !== null) {
          subObj = subObj[parts[i]!];
        }
      }
      if (subObj !== undefined && subObj !== null) {
        setPropertyValue(subObj, instanceModule, moduleExports, leaf, attrValue, attrKey);
      } else if (parts.length === 2 && parts[0] === 'style') {
        setPropertyValue(instance, instanceModule, moduleExports, leaf, attrValue, attrKey);
      }
    } else {
      setPropertyValue(instance, instanceModule, moduleExports, attr, attrValue, attrKey);
    }
  }
}

export function getComponentModule(
  elementName: string,
  namespace: string | undefined,
  attributes: Record<string, string> | undefined,
  moduleExports: Record<string, unknown> | undefined,
  moduleNamePath?: string,
  isRootComponent = false,
  bindingKey?: string,
): ComponentModule {
  const { instance, instanceModule } = createComponentInstance(elementName, namespace);

  let effectiveExports = moduleExports;
  if (attributes) {
    const codeFileAttr = attributes[CODE_FILE] || attributes[IMPORT];
    if (codeFileAttr) {
      const resolvedCode = resolveModuleWithFallback(sanitizeModuleName(codeFileAttr), '');
      if (resolvedCode) {
        effectiveExports = loadModuleWithFallback(resolvedCode, false) as Record<string, unknown>;
        instance.exports = effectiveExports;
      } else {
        throw new Error(`Code file with path "${codeFileAttr}" cannot be found!`);
      }
    }
  }

  if (isRootComponent) {
    let cssApplied = false;
    if (attributes && attributes[CSS_FILE]) {
      const resolvedCss = resolveModuleWithFallback(
        normalizeBuilderModulePath(attributes[CSS_FILE]),
        'css',
      );
      if (resolvedCss) {
        (instance as unknown as { _explicitCssFile?: string })._explicitCssFile = resolvedCss;
        applyCssFileToView(instance, resolvedCss);
        cssApplied = true;
      } else {
        throw new Error(`Css file with path "${attributes[CSS_FILE]}" cannot be found!`);
      }
    }
    if (moduleNamePath && !cssApplied) {
      const resolvedCss = resolveModuleWithFallback(normalizeBuilderModulePath(moduleNamePath), 'css');
      if (resolvedCss) {
        applyCssFileToView(instance, resolvedCss);
      }
    }
  }

  applyComponentAttributes(instance, instanceModule, effectiveExports, attributes, bindingKey);

  return { component: instance, exports: instanceModule };
}

export function getExports(instance: unknown): Record<string, unknown> | undefined {
  if (!instance || typeof instance !== 'object') {
    return undefined;
  }
  if (!(instance instanceof ViewBase)) {
    return (
      ((instance as { exports?: Record<string, unknown> }).exports ??
        (instance as Record<string, unknown>)) ||
      undefined
    );
  }
  let exportObject = instance.exports as Record<string, unknown> | undefined;
  let parent = instance.parent;
  while (exportObject === undefined && parent) {
    exportObject = parent.exports as Record<string, unknown> | undefined;
    parent = parent.parent;
  }
  return exportObject;
}

/* ============================================================================
 * Page Factory Registry & Module Loader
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

function loadCodeModule(resolvedCodeModuleName: string): Record<string, unknown> | undefined {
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

function loadInternal(
  moduleName: string,
  moduleExports: Record<string, unknown> | undefined,
): ComponentModule {
  let componentModule: ComponentModule | null = null;
  const resolvedXmlModule = resolveModuleWithFallback(moduleName, 'xml');

  if (resolvedXmlModule) {
    const cleanKey = resolvedXmlModule.startsWith('./')
      ? resolvedXmlModule.substring(2)
      : resolvedXmlModule;
    const factory = pageFactories.get(cleanKey);
    if (factory) {
      componentModule = {
        component: factory(moduleExports, moduleName, resolvedXmlModule),
        exports: moduleExports,
      };
    } else {
      const loaded = loadModuleWithFallback(resolvedXmlModule, true);
      const xmlText =
        typeof loaded === 'string'
          ? loaded
          : loaded &&
              typeof loaded === 'object' &&
              typeof (loaded as { default?: unknown }).default === 'string'
            ? (loaded as { default: string }).default
            : undefined;
      if (typeof xmlText === 'string') {
        componentModule = parseInternal(xmlText, moduleExports, resolvedXmlModule, moduleName);
      }
    }
  }

  if (!componentModule) {
    throw new Error('Failed to load component from module: ' + moduleName);
  }

  const componentView = componentModule.component;
  if (componentView) {
    if (moduleExports !== undefined && componentView.exports === undefined) {
      componentView.exports = moduleExports;
    }
    componentView._moduleName = moduleName;
  }

  return componentModule;
}

export function loadCustomComponent(
  componentNamespace: string,
  componentName?: string,
  attributes?: Record<string, string>,
  context?: Record<string, unknown>,
  parentPage?: View,
  isRootComponent = true,
  moduleNamePath?: string,
  bindingKey?: string,
): ComponentModule {
  let resolvedParentPage = parentPage;
  if (!resolvedParentPage && context && '_parentPage' in context) {
    resolvedParentPage = context['_parentPage'] as View | undefined;
    delete context['_parentPage'];
  }

  const sanitizedNs = normalizeBuilderModulePath(componentNamespace);
  const moduleName = componentName ? `${sanitizedNs}/${componentName}` : sanitizedNs;
  const resolvedCode = resolveModuleWithFallback(moduleName, '');
  const resolvedXml = resolveModuleWithFallback(moduleName, 'xml');
  let resolvedCss = resolveModuleWithFallback(moduleName, 'css');

  let result: ComponentModule;
  if (resolvedXml) {
    const subExports: Record<string, unknown> =
      (resolvedCode ? loadCodeModule(resolvedCode) : context) ?? {};
    subExports['_parentPage'] = resolvedParentPage;
    result = loadInternal(moduleName, subExports);
    const explicitCss = (result.component as unknown as { _explicitCssFile?: string })
      ._explicitCssFile;
    if (explicitCss) {
      resolvedCss = explicitCss;
    }
    if (result.component && attributes) {
      for (const attr of Object.keys(attributes)) {
        setPropertyValue(
          result.component,
          subExports,
          context,
          attr,
          attributes[attr],
          bindingKey ? bindingKey + attr : undefined,
        );
      }
    }
  } else {
    result = getComponentModule(
      componentName ?? '',
      sanitizedNs,
      attributes,
      context,
      moduleNamePath,
      isRootComponent,
      bindingKey,
    );
    if (!resolvedCss) {
      resolvedCss = resolveModuleWithFallback(sanitizedNs, 'css');
    }
  }

  if (resolvedCss) {
    if (resolvedParentPage instanceof ViewBase) {
      applyCssFileToView(resolvedParentPage, resolvedCss);
    } else if (isRootComponent && result.component instanceof ViewBase) {
      applyCssFileToView(result.component, resolvedCss);
    }
  }

  return result;
}

/* ============================================================================
 * XML -> View Tree State Machine (XmlStringParser -> PlatformFilter -> ComponentParser)
 * ============================================================================ */

interface ComplexPropertyScope {
  parent: ComponentModule;
  name: string;
  items: unknown[];
  parser?: MultiTemplateParser | undefined;
}

interface TemplatePropertyConfig {
  context: Record<string, unknown> | undefined;
  parent: ComponentModule;
  name: string;
  elementName: string;
  xmlModule?: string | undefined;
}

interface XmlStateConsumer {
  parse(args: ParserEvent): XmlStateConsumer;
}

class TemplateParser implements XmlStateConsumer {
  public key = '';
  private readonly _recorded: ParserEvent[] = [];
  private _nestingLevel = 0;
  private _state: 'expecting' | 'parsing' | 'finished' = 'expecting';

  constructor(
    private readonly _parent: XmlStateConsumer,
    private readonly _config: TemplatePropertyConfig,
    private readonly _setTemplateProperty = true,
  ) {}

  parse(args: ParserEvent): XmlStateConsumer {
    if (args.eventType === ParserEventType.StartElement) {
      if (this._state === 'expecting') {
        this._state = 'parsing';
      } else if (this._state === 'finished') {
        throw new Error(
          'Template must have exactly one root element but multiple elements were found.',
        );
      }
      this._nestingLevel++;
      this._recorded.push(args);
      return this;
    }

    if (args.eventType === ParserEventType.EndElement) {
      if (this._nestingLevel > 0) {
        this._nestingLevel--;
        this._recorded.push(args);
        if (this._nestingLevel === 0) {
          this._state = 'finished';
        }
        return this;
      }

      // Closing delimiter of the enclosing `<X.itemTemplate>` or `<template>`
      if (this._state === 'expecting') {
        throw new Error('Template must have exactly one root element but none was found.');
      }

      if (this._setTemplateProperty) {
        const tpl = this.buildTemplate();
        (this._config.parent.component as unknown as Record<string, unknown>)[
          this._config.name
        ] = tpl;
        return this._parent.parse(args);
      }

      // Inside MultiTemplateParser (`</template>`)
      return this._parent;
    }

    if (this._state === 'parsing') {
      this._recorded.push(args);
    }
    return this;
  }

  buildTemplate(): Template {
    const recorded = this._recorded.slice();
    const context = this._config.context;
    const xmlModule = this._config.xmlModule;
    return (): View => {
      const ui = new ComponentParser(context, undefined, xmlModule);
      let state: XmlStateConsumer = ui;
      for (const evt of recorded) {
        state = state.parse(evt);
      }
      return ui.rootComponentModule?.component as View;
    };
  }
}

class MultiTemplateParser implements XmlStateConsumer {
  private readonly _childParsers: TemplateParser[] = [];
  private _value: KeyedTemplate[] = [];

  get value(): KeyedTemplate[] {
    return this._value;
  }

  constructor(
    private readonly _parent: XmlStateConsumer,
    private readonly _config: TemplatePropertyConfig,
  ) {}

  parse(args: ParserEvent): XmlStateConsumer {
    if (args.eventType === ParserEventType.StartElement && args.elementName === 'template') {
      const childParser = new TemplateParser(this, this._config, false);
      childParser.key = args.attributes?.['key'] ?? '';
      this._childParsers.push(childParser);
      return childParser;
    }

    if (args.eventType === ParserEventType.EndElement && args.elementName) {
      const name = ComponentParser.getComplexPropertyName(args.elementName);
      if (name === this._config.name) {
        this._value = this._childParsers.map((p) => ({
          key: p.key,
          createView: p.buildTemplate(),
        }));
        return this._parent.parse(args);
      }
    }

    return this;
  }
}

function attachChildToParent(parent: ViewBase, elementName: string, child: ViewBase): void {
  const parentAny = parent as unknown as {
    _addChildFromBuilder?: (name: string, value: unknown) => void;
  };
  if (typeof parentAny._addChildFromBuilder === 'function') {
    parentAny._addChildFromBuilder(elementName, child);
    return;
  }
  if (parent instanceof ContentView) {
    parent.content = child;
    return;
  }
  if (parent instanceof LayoutBase || typeof parent.addChild === 'function') {
    parent.addChild(child);
  }
}

class ComponentParser implements XmlStateConsumer {
  public rootComponentModule: ComponentModule | null = null;

  private _context: Record<string, unknown> | undefined;
  private _currentRootView: View | undefined;
  private readonly _parents: ComponentModule[] = [];
  private readonly _complexProperties: ComplexPropertyScope[] = [];

  constructor(
    context: Record<string, unknown> | undefined,
    private readonly _moduleName?: string,
    private readonly _xmlModule?: string,
  ) {
    this._context = context;
  }

  private _buildComponent(args: ParserEvent): ComponentModule {
    const elementName = args.elementName ?? '';
    const cleanXml = this._xmlModule?.startsWith('./')
      ? this._xmlModule.substring(2)
      : this._xmlModule;
    const bindingKey =
      cleanXml && args.position
        ? `${cleanXml}:${args.position.line}:${args.position.column}:`
        : undefined;

    if (args.prefix && args.namespace) {
      return loadCustomComponent(
        args.namespace,
        elementName,
        args.attributes,
        this._context,
        this._currentRootView,
        !this._currentRootView,
        this._moduleName,
        bindingKey,
      );
    }

    let namespace = args.namespace;
    if (defaultNameSpaceMatcher.test(namespace || '')) {
      namespace = undefined;
    }

    return getComponentModule(
      elementName,
      namespace,
      args.attributes,
      this._context,
      this._moduleName,
      !this._currentRootView,
      bindingKey,
    );
  }

  parse(args: ParserEvent): XmlStateConsumer {
    const parent = this._parents[this._parents.length - 1];
    const complexProperty = this._complexProperties[this._complexProperties.length - 1];

    if (args.eventType === ParserEventType.StartElement) {
      const elementName = args.elementName ?? '';
      if (ComponentParser.isComplexProperty(elementName)) {
        const name = ComponentParser.getComplexPropertyName(elementName);
        if (!parent) {
          throw new Error(`Complex property "${elementName}" cannot be root element.`);
        }
        const scope: ComplexPropertyScope = {
          parent,
          name,
          items: [],
        };
        this._complexProperties.push(scope);

        if (Builder.knownTemplates.has(name)) {
          return new TemplateParser(this, {
            context: getExports(parent.component) ?? this._context,
            parent,
            name,
            elementName,
            xmlModule: this._xmlModule,
          });
        }

        if (Builder.knownMultiTemplates.has(name)) {
          const parser = new MultiTemplateParser(this, {
            context: getExports(parent.component) ?? this._context,
            parent,
            name,
            elementName,
            xmlModule: this._xmlModule,
          });
          scope.parser = parser;
          return parser;
        }
      } else {
        const componentModule = this._buildComponent(args);

        if (parent) {
          if (complexProperty && complexProperty.parent === parent) {
            ComponentParser._addToComplexProperty(parent, complexProperty, componentModule);
          } else {
            attachChildToParent(parent.component, elementName, componentModule.component);
          }
        } else if (this._parents.length === 0) {
          this.rootComponentModule = componentModule;
          this._currentRootView = componentModule.component as View;
          if (this._currentRootView.exports) {
            this._context = this._currentRootView.exports as Record<string, unknown>;
          }
        }

        this._parents.push(componentModule);
      }
    } else if (args.eventType === ParserEventType.EndElement) {
      const elementName = args.elementName ?? '';
      if (ComponentParser.isComplexProperty(elementName)) {
        if (complexProperty && parent) {
          if (complexProperty.parser) {
            (parent.component as unknown as Record<string, unknown>)[complexProperty.name] =
              complexProperty.parser.value;
          } else if (Builder.knownCollections.has(complexProperty.name)) {
            const parentAny = parent.component as unknown as {
              _addArrayFromBuilder?: (name: string, items: unknown[]) => void;
            };
            if (typeof parentAny._addArrayFromBuilder === 'function') {
              parentAny._addArrayFromBuilder(complexProperty.name, complexProperty.items);
            } else {
              (parent.component as unknown as Record<string, unknown>)[complexProperty.name] =
                complexProperty.items;
            }
            complexProperty.items = [];
          }
        }
        this._complexProperties.pop();
      } else {
        this._parents.pop();
        if (this._parents.length === 0 && this._currentRootView) {
          if (this._currentRootView instanceof Page) {
            this._currentRootView._applyCssToSubtree();
          } else {
            this._currentRootView._onCssStateChange();
          }
        }
      }
    }

    return this;
  }

  static isComplexProperty(name: string): boolean {
    return typeof name === 'string' && name.indexOf('.') !== -1;
  }

  static getComplexPropertyName(fullName: string): string {
    const parts = fullName.split('.');
    return parts[parts.length - 1] ?? fullName;
  }

  private static _addToComplexProperty(
    parent: ComponentModule,
    complexProperty: ComplexPropertyScope,
    elementModule: ComponentModule,
  ): void {
    const parentComp = parent.component as unknown as Record<string, unknown>;
    if (Builder.knownCollections.has(complexProperty.name)) {
      complexProperty.items.push(elementModule.component);
    } else if (complexProperty.name in parentComp) {
      parentComp[complexProperty.name] = elementModule.component;
    } else if (typeof parentComp['_addChildFromBuilder'] === 'function') {
      (parentComp['_addChildFromBuilder'] as (n: string, v: unknown) => void)(
        complexProperty.name,
        elementModule.component,
      );
    } else {
      parentComp[complexProperty.name] = elementModule.component;
    }
  }
}

function parseInternal(
  value: string,
  context: Record<string, unknown> | undefined,
  xmlModule?: string,
  moduleName?: string,
): ComponentModule | null {
  const ui = new ComponentParser(context, moduleName, xmlModule);
  let state: XmlStateConsumer = ui;
  let currentPlatformContext: string | undefined;

  const formatPos = (e: unknown, p: Position): Error => {
    const base = e instanceof Error ? e : new Error(String(e));
    const err = new Error(`Parsing XML at ${p.line}:${p.column}: ${base.message}`);
    (err as { cause?: unknown }).cause = base;
    return err;
  };

  const parser = new XmlParser(
    (event: ParserEvent) => {
      try {
        if (event.eventType === ParserEventType.StartElement && isPlatformName(event.elementName)) {
          if (currentPlatformContext) {
            throw new Error(
              `Already in '${currentPlatformContext}' platform context and cannot switch to '${event.elementName}' platform! Platform tags cannot be nested.`,
            );
          }
          currentPlatformContext = event.elementName;
          return;
        }
        if (event.eventType === ParserEventType.EndElement && isPlatformName(event.elementName)) {
          currentPlatformContext = undefined;
          return;
        }
        if (currentPlatformContext && !isCurrentPlatform(currentPlatformContext)) {
          return;
        }
        state = state.parse(event);
      } catch (e) {
        throw formatPos(e, event.position);
      }
    },
    (error: Error, pos: Position) => {
      throw formatPos(error, pos);
    },
    true,
  );

  parser.parse(value);
  return ui.rootComponentModule;
}

/* ============================================================================
 * Public Builder Facade
 * ============================================================================ */

export class Builder {
  static knownTemplates: Set<string> = new Set(['itemTemplate', 'stickyHeaderTemplate']);
  static knownMultiTemplates: Set<string> = new Set(['itemTemplates']);
  static knownCollections: Set<string> = new Set(['items', 'spans', 'actionItems']);

  static createViewFromEntry(entry: ViewEntry): View {
    if (entry.create) {
      const view = entry.create();
      if (!view) {
        throw new Error('Failed to create View with entry.create() function.');
      }
      return view;
    }

    if (entry.moduleName) {
      const moduleName = normalizeBuilderModulePath(entry.moduleName);
      const resolvedCodeModuleName = resolveModuleWithFallback(moduleName, '');
      const moduleExports = resolvedCodeModuleName
        ? loadCodeModule(resolvedCodeModuleName)
        : undefined;

      if (moduleExports && typeof moduleExports['createPage'] === 'function') {
        const view = (moduleExports['createPage'] as () => View)();
        const resolvedCss = resolveModuleWithFallback(moduleName, 'css');
        if (resolvedCss && view instanceof ViewBase) {
          applyCssFileToView(view, resolvedCss);
        }
        return view;
      }

      const componentModule = loadInternal(moduleName, moduleExports);
      return componentModule.component as View;
    }

    throw new Error('Failed to load page XML file for module: ' + String(entry.moduleName));
  }

  static parse(value: string | Template, context?: unknown): View {
    if (typeof value === 'function') {
      return value();
    }
    const exports = context ? getExports(context) : undefined;
    const componentModule = parseInternal(value, exports);
    return (componentModule?.component as View) ?? (undefined as unknown as View);
  }

  static load(pathOrOptions: string | LoadOptions, context?: Record<string, unknown>): View {
    let componentModule: ComponentModule;
    if (typeof pathOrOptions === 'string') {
      const moduleName = normalizeBuilderModulePath(pathOrOptions);
      componentModule = loadInternal(moduleName, context);
    } else {
      componentModule = loadCustomComponent(
        pathOrOptions.path,
        pathOrOptions.name,
        pathOrOptions.attributes,
        pathOrOptions.exports,
        pathOrOptions.page,
        true,
      );
    }
    return componentModule.component as View;
  }

  static parseMultipleTemplates(value: string, context?: unknown): KeyedTemplate[] {
    const exports = context ? getExports(context) : undefined;
    const dummyComponent = `<View><View.itemTemplates>${value}</View.itemTemplates></View>`;
    const parsed = parseInternal(dummyComponent, exports);
    return (
      ((parsed?.component as unknown as Record<string, unknown>)?.[
        'itemTemplates'
      ] as KeyedTemplate[]) ?? []
    );
  }
}

export function parse(value: string | Template, context?: unknown): View {
  return Builder.parse(value, context);
}

export function parseMultipleTemplates(value: string, context?: unknown): KeyedTemplate[] {
  return Builder.parseMultipleTemplates(value, context);
}

export function load(pathOrOptions: string | LoadOptions, context?: Record<string, unknown>): View {
  return Builder.load(pathOrOptions, context);
}

export function createViewFromEntry(entry: ViewEntry): View {
  return Builder.createViewFromEntry(entry);
}

// Wire `Frame.navigate({ moduleName })` to `Builder.createViewFromEntry`.
setFramePageFactory((entry) => Builder.createViewFromEntry(entry));

// Wire `ListView` XML `itemTemplate` / `itemTemplates` parsing to `Builder`.
setListViewTemplateParsers(
  (value, context) => Builder.parse(value, context),
  (value, context) => Builder.parseMultipleTemplates(value, context),
);
