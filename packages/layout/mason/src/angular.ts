import { WidgetOpcode } from '@ns-experiment/kernel';

export interface MasonKitElementDescriptor {
  readonly tag: string;
  readonly opcode: number;
  readonly isContainer: boolean;
}

export interface ComponentHostOptions {
  readonly enabled?: boolean | undefined;
  readonly passthrough?: readonly string[] | undefined;
}

export interface RegisterElementsOptions {
  /** Include PascalCase MasonKit tags (`View`, `Text`, `Img`, `Scroll`, `Button`). Default: true. */
  readonly mason?: boolean | undefined;
  /** Include semantic HTML web-shaped tags (`div`, `main`, `section`, `header`, `footer`, `span`, `button`, `img`, etc.). Default: true. */
  readonly web?: boolean | undefined;
}

export interface InstallMasonKitOptions extends RegisterElementsOptions {
  /**
   * Component-host mode: make Angular component host elements real MasonKit views.
   * Mirrors `@triniwiz/nativescript-masonkit/angular`'s `InstallMasonKitOptions`.
   */
  readonly componentHosts?: boolean | ComponentHostOptions | undefined;
}

/** Shared global registry key synchronized with `@ns-experiment/angular`'s `registerElement()`. */
export const NS_ELEMENT_REGISTRY_SYMBOL = Symbol.for('@ns-experiment/element-registry');
export const NS_MASON_CONFIG_SYMBOL = Symbol.for('@ns-experiment/masonkit-angular-config');

interface GlobalMasonRegistry {
  [NS_ELEMENT_REGISTRY_SYMBOL]?: Map<string, number>;
  [NS_MASON_CONFIG_SYMBOL]?: {
    installed: boolean;
    passthroughHosts: Set<string>;
  };
}

const MASON_CORE_ELEMENTS: readonly MasonKitElementDescriptor[] = [
  { tag: 'View', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'Text', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'Img', opcode: WidgetOpcode.IMAGE, isContainer: false },
  { tag: 'Image', opcode: WidgetOpcode.IMAGE, isContainer: false },
  { tag: 'Scroll', opcode: WidgetOpcode.SCROLL, isContainer: true },
  { tag: 'ScrollView', opcode: WidgetOpcode.SCROLL, isContainer: true },
  { tag: 'Button', opcode: WidgetOpcode.BUTTON, isContainer: false },
  { tag: 'Input', opcode: 0xa4, isContainer: false },
  { tag: 'List', opcode: 0xa5, isContainer: true },
  { tag: 'Canvas', opcode: 0xa6, isContainer: false },
];

const MASON_WEB_ELEMENTS: readonly MasonKitElementDescriptor[] = [
  { tag: 'div', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'main', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'section', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'header', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'footer', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'nav', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'article', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'aside', opcode: WidgetOpcode.VIEW, isContainer: true },
  { tag: 'span', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'p', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'label', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h1', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h2', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h3', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h4', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h5', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'h6', opcode: WidgetOpcode.TEXT, isContainer: false },
  { tag: 'img', opcode: WidgetOpcode.IMAGE, isContainer: false },
  { tag: 'scroll', opcode: WidgetOpcode.SCROLL, isContainer: true },
  { tag: 'button', opcode: WidgetOpcode.BUTTON, isContainer: false },
  { tag: 'input', opcode: 0xa4, isContainer: false },
  { tag: 'list', opcode: 0xa5, isContainer: true },
  { tag: 'canvas', opcode: 0xa6, isContainer: false },
];

export const MASON_KIT_ELEMENTS: readonly MasonKitElementDescriptor[] = [
  ...MASON_CORE_ELEMENTS,
  ...MASON_WEB_ELEMENTS,
];

function toKebabCase(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
}

function getSharedRegistry(): Map<string, number> {
  const g = globalThis as unknown as GlobalMasonRegistry;
  let map = g[NS_ELEMENT_REGISTRY_SYMBOL];
  if (!map) {
    map = new Map<string, number>();
    g[NS_ELEMENT_REGISTRY_SYMBOL] = map;
  }
  return map;
}

function getSharedConfig(): { installed: boolean; passthroughHosts: Set<string> } {
  const g = globalThis as unknown as GlobalMasonRegistry;
  let cfg = g[NS_MASON_CONFIG_SYMBOL];
  if (!cfg) {
    cfg = { installed: false, passthroughHosts: new Set<string>() };
    g[NS_MASON_CONFIG_SYMBOL] = cfg;
  }
  return cfg;
}

export function getMasonKitElements(
  options: RegisterElementsOptions = {},
): readonly MasonKitElementDescriptor[] {
  const includeMason = options.mason ?? true;
  const includeWeb = options.web ?? true;
  const out: MasonKitElementDescriptor[] = [];
  if (includeMason) out.push(...MASON_CORE_ELEMENTS);
  if (includeWeb) out.push(...MASON_WEB_ELEMENTS);
  return out;
}

/**
 * Registers MasonKit's native + web-shaped elements (`<Scroll>`, `<main>`, `<header>`,
 * `<section>`, `<footer>`, `<div>`, `<span>`, `<button>`, `<img>`, `<View>`, `<Text>`, etc.)
 * into the shared `@ns-experiment/angular` element registry. Idempotent.
 */
export function registerMasonKitElements(options: RegisterElementsOptions = {}): void {
  const registry = getSharedRegistry();
  for (const desc of getMasonKitElements(options)) {
    registry.set(desc.tag, desc.opcode);
    registry.set(desc.tag.toLowerCase(), desc.opcode);
    registry.set(toKebabCase(desc.tag), desc.opcode);
  }
}

/**
 * Install MasonKit's Angular integration.
 *
 * Call this in `app.ts` / `main.ts` before `runNativeScriptAngularApp()`, matching
 * `@triniwiz/nativescript-masonkit/angular`:
 *
 * ```ts
 * import { installMasonKit } from '@triniwiz/nativescript-masonkit/angular';
 *
 * installMasonKit();
 * ```
 */
export function installMasonKit(options: InstallMasonKitOptions = {}): void {
  registerMasonKitElements(options);
  const cfg = getSharedConfig();
  cfg.installed = true;
  cfg.passthroughHosts.clear();
  if (typeof options.componentHosts === 'object' && options.componentHosts?.passthrough) {
    for (const tag of options.componentHosts.passthrough) {
      cfg.passthroughHosts.add(tag.toLowerCase());
    }
  }
}

export function isMasonKitInstalled(): boolean {
  return getSharedConfig().installed;
}

export function getMasonKitTagMap(): ReadonlyMap<string, number> {
  return getSharedRegistry();
}
