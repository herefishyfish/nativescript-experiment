import { WidgetOpcode } from '@ns-experiment/kernel';
import { LEGACY_TAG_OPCODES } from './legacy.js';
import { parseXml, type XmlElementNode } from './parser.js';
import { compileStylesheet, type CompiledStylesheet } from './styles.js';

const NS_ELEMENT_REGISTRY_SYMBOL = Symbol.for('@ns-experiment/element-registry');

interface GlobalElementRegistry {
  [NS_ELEMENT_REGISTRY_SYMBOL]?: Map<string, number>;
}

function toKebabCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function getSharedRegistry(): Map<string, number> {
  const g = globalThis as unknown as GlobalElementRegistry;
  let map = g[NS_ELEMENT_REGISTRY_SYMBOL];
  if (!map) {
    map = new Map<string, number>();
    g[NS_ELEMENT_REGISTRY_SYMBOL] = map;
  }
  return map;
}

/** Built-in semantic HTML & NativeScript/MasonKit tag-to-opcode mapping. */
export const DEFAULT_TAG_OPCODES: Readonly<Record<string, number>> = {
  ...LEGACY_TAG_OPCODES,

  // Container / View elements (0xA0)
  view: WidgetOpcode.VIEW,
  View: WidgetOpcode.VIEW,
  div: WidgetOpcode.VIEW,
  main: WidgetOpcode.VIEW,
  section: WidgetOpcode.VIEW,
  header: WidgetOpcode.VIEW,
  footer: WidgetOpcode.VIEW,
  nav: WidgetOpcode.VIEW,
  article: WidgetOpcode.VIEW,
  aside: WidgetOpcode.VIEW,

  // Text elements (0xA1)
  text: WidgetOpcode.TEXT,
  Text: WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Label: WidgetOpcode.TEXT,
  span: WidgetOpcode.TEXT,
  Span: WidgetOpcode.TEXT,
  p: WidgetOpcode.TEXT,
  h1: WidgetOpcode.TEXT,
  h2: WidgetOpcode.TEXT,
  h3: WidgetOpcode.TEXT,
  h4: WidgetOpcode.TEXT,
  h5: WidgetOpcode.TEXT,
  h6: WidgetOpcode.TEXT,

  // Image elements (0xA2)
  image: WidgetOpcode.IMAGE,
  Image: WidgetOpcode.IMAGE,
  img: WidgetOpcode.IMAGE,
  Img: WidgetOpcode.IMAGE,

  // Scroll containers (0xA3)
  scroll: WidgetOpcode.SCROLL,
  Scroll: WidgetOpcode.SCROLL,
  ScrollView: WidgetOpcode.SCROLL,
  'scroll-view': WidgetOpcode.SCROLL,

  // Interactive Button (0xAA)
  button: WidgetOpcode.BUTTON,
  Button: WidgetOpcode.BUTTON,

  // Native Form Controls (0xA4 Input, 0xAB Switch, 0xAC Slider)
  input: WidgetOpcode.INPUT,
  Input: WidgetOpcode.INPUT,
  TextField: WidgetOpcode.INPUT,
  textfield: WidgetOpcode.INPUT,
  'text-field': WidgetOpcode.INPUT,
  switch: WidgetOpcode.SWITCH,
  Switch: WidgetOpcode.SWITCH,
  slider: WidgetOpcode.SLIDER,
  Slider: WidgetOpcode.SLIDER,

  // Additional standard widget opcodes
  list: 0xa5,
  List: 0xa5,
  canvas: 0xa6,
  Canvas: 0xa6,
  navigation: 0xa7,
  Navigation: 0xa7,
};

function inferOpcode(name: string, resolverOrOpcode?: (() => unknown) | number): number {
  if (typeof resolverOrOpcode === 'number') {
    return resolverOrOpcode & 0xff;
  }
  const direct = DEFAULT_TAG_OPCODES[name] ?? DEFAULT_TAG_OPCODES[name.toLowerCase()];
  if (direct !== undefined) {
    return direct;
  }
  if (typeof resolverOrOpcode === 'function') {
    try {
      const resolved = resolverOrOpcode() as
        | { opcode?: number; widgetOpcode?: number }
        | null
        | undefined;
      if (typeof resolved?.opcode === 'number') return resolved.opcode & 0xff;
      if (typeof resolved?.widgetOpcode === 'number') return resolved.widgetOpcode & 0xff;
    } catch {
      // Ignore resolver errors when inferring opcode
    }
  }
  return WidgetOpcode.VIEW;
}

/** Registers a custom or MasonKit element name -> widget opcode. */
export function registerElement(
  name: string,
  resolver?: (() => unknown) | number,
  _meta?: unknown,
): void {
  const opcode = inferOpcode(name, resolver);
  const registry = getSharedRegistry();
  registry.set(name, opcode);
  registry.set(name.toLowerCase(), opcode);
  registry.set(toKebabCase(name), opcode);
}

/** Look up an opcode registered via `registerElement()`. */
export function getRegisteredElementOpcode(name: string): number | undefined {
  const registry = getSharedRegistry();
  return (
    registry.get(name) ??
    registry.get(name.toLowerCase()) ??
    registry.get(toKebabCase(name))
  );
}

/** Returns the shared registered elements map. */
export function getRegisteredElements(): ReadonlyMap<string, number> {
  return getSharedRegistry();
}

/* ============================================================================
 * XML Module Registry (`.xml` + `.css` + `.ts` code-behind)
 * ============================================================================ */

export type XmlCodeBehindExports = Readonly<Record<string, unknown>>;

export interface XmlModuleEntry {
  readonly xml?: string | undefined;
  readonly ast?: XmlElementNode | undefined;
  readonly css?: string | undefined;
  readonly codeBehind?: XmlCodeBehindExports | undefined;
}

interface CompiledXmlModuleCache {
  ast?: XmlElementNode | undefined;
  stylesheet?: CompiledStylesheet | null | undefined;
}

const xmlModules = new Map<string, XmlModuleEntry>();
const xmlModuleCache = new WeakMap<XmlModuleEntry, CompiledXmlModuleCache>();

/**
 * Normalizes module names so `'home/home-page'`, `'./home/home-page'`,
 * `'home\\home-page.xml'`, and `'home/home-page.xml'` resolve identically.
 */
export function normalizeXmlModuleName(name: string): string {
  const slashNormalized = name.trim().replace(/\\/g, '/').replace(/\.xml$/i, '');
  const segments = slashNormalized.split('/');
  const resolved: string[] = [];

  for (const seg of segments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (resolved.length > 0 && resolved[resolved.length - 1] !== '..') {
        resolved.pop();
      } else {
        resolved.push('..');
      }
      continue;
    }
    resolved.push(seg);
  }
  return resolved.join('/');
}

/** Resolves a relative target path (e.g. `../shared/demo-topbar`) from `fromModule`. */
export function resolveRelativeXmlModuleName(
  fromModule: string | null | undefined,
  target: string,
): string {
  const cleanTarget = target.trim().replace(/\\/g, '/');
  if (!fromModule || (!cleanTarget.startsWith('./') && !cleanTarget.startsWith('../'))) {
    return normalizeXmlModuleName(cleanTarget);
  }
  const normalizedFrom = normalizeXmlModuleName(fromModule);
  const lastSlash = normalizedFrom.lastIndexOf('/');
  const baseDir = lastSlash >= 0 ? normalizedFrom.slice(0, lastSlash) : '';
  return normalizeXmlModuleName(baseDir ? `${baseDir}/${cleanTarget}` : cleanTarget);
}

/** Registers a single XML module entry (`.xml`/`.ast`, optional `.css`, optional code-behind). */
export function registerXmlModule(name: string, entry: XmlModuleEntry): void {
  const key = normalizeXmlModuleName(name);
  xmlModules.set(key, entry);
}

/** Registers a map of XML module entries at once (e.g. generated by `nsXmlPlugin`). */
export function registerXmlModules(entries: Readonly<Record<string, XmlModuleEntry>>): void {
  for (const [name, entry] of Object.entries(entries)) {
    registerXmlModule(name, entry);
  }
}

/** Resolves a registered XML module entry by normalized path/name. */
export function resolveXmlModule(name: string): XmlModuleEntry | undefined {
  return xmlModules.get(normalizeXmlModuleName(name));
}

/** Returns `true` if an XML module is registered under `name`. */
export function hasXmlModule(name: string): boolean {
  return xmlModules.has(normalizeXmlModuleName(name));
}

/** Clears all registered XML modules (useful in isolated tests). */
export function clearXmlModules(): void {
  xmlModules.clear();
}

/** Returns the cached parsed `XmlElementNode` AST and compiled `CompiledStylesheet` for a module. */
export function getCompiledModuleAssets(
  entry: XmlModuleEntry,
  moduleName?: string,
): { ast: XmlElementNode | null; stylesheet: CompiledStylesheet | null } {
  let cache = xmlModuleCache.get(entry);
  if (!cache) {
    cache = {};
    xmlModuleCache.set(entry, cache);
  }
  if (cache.ast === undefined) {
    if (entry.ast) {
      cache.ast = entry.ast;
    } else if (entry.xml !== undefined) {
      cache.ast = parseXml(entry.xml, moduleName ? `${moduleName}.xml` : '<xml>');
    }
  }
  if (cache.stylesheet === undefined) {
    cache.stylesheet = entry.css ? compileStylesheet(entry.css) : null;
  }
  return {
    ast: cache.ast ?? null,
    stylesheet: cache.stylesheet ?? null,
  };
}

/**
 * Resolves a custom XML component module from an element's `prefix`, `namespaceUri`,
 * and `tag` relative to the owning `fromModule`.
 */
export function resolveCustomComponentModule(
  fromModule: string | null | undefined,
  namespaceUri: string | null,
  tag: string,
): { moduleName: string; entry: XmlModuleEntry } | undefined {
  const candidates: string[] = [];
  const kebabTag = toKebabCase(tag);

  if (namespaceUri) {
    const cleanNs = namespaceUri.replace(/\/+$/, '');
    candidates.push(resolveRelativeXmlModuleName(fromModule, `${cleanNs}/${tag}`));
    if (kebabTag !== tag) {
      candidates.push(resolveRelativeXmlModuleName(fromModule, `${cleanNs}/${kebabTag}`));
    }
    candidates.push(normalizeXmlModuleName(`${cleanNs}/${tag}`));
    if (kebabTag !== tag) {
      candidates.push(normalizeXmlModuleName(`${cleanNs}/${kebabTag}`));
    }
  }

  candidates.push(normalizeXmlModuleName(tag));
  if (kebabTag !== tag) {
    candidates.push(normalizeXmlModuleName(kebabTag));
  }

  for (const candidate of candidates) {
    const entry = xmlModules.get(candidate);
    if (entry) {
      return { moduleName: candidate, entry };
    }
  }
  return undefined;
}
