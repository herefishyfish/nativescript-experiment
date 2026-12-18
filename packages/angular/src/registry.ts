import { WidgetOpcode } from '@ns-experiment/kernel';
import { LEGACY_TAG_OPCODES } from './legacy.js';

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
      const resolved = resolverOrOpcode() as { opcode?: number; widgetOpcode?: number } | null | undefined;
      if (typeof resolved?.opcode === 'number') return resolved.opcode & 0xff;
      if (typeof resolved?.widgetOpcode === 'number') return resolved.widgetOpcode & 0xff;
    } catch {
      // Ignore resolver errors when inferring opcode
    }
  }
  return WidgetOpcode.VIEW;
}

/**
 * Registers a custom or MasonKit element name with `@ns-experiment/angular`, matching
 * `@nativescript/angular`'s `registerElement(name, resolver, meta)` signature.
 *
 * Registers original, lowercase, and kebab-case spellings automatically.
 */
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

/** Look up an opcode registered via `installMasonKit()` or `registerElement()`. */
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
