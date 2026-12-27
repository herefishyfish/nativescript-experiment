import { DEFAULT_TAG_OPCODES } from '@ns-experiment/host';
import { WidgetOpcode } from '@ns-experiment/kernel';

export { DEFAULT_TAG_OPCODES } from '@ns-experiment/host';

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
