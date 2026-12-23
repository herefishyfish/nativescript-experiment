import type { Kernel, NodeId, Rect } from '@ns-experiment/kernel';
import type { XmlElementNode } from './parser.js';
import {
  getCompiledModuleAssets,
  normalizeXmlModuleName,
  resolveXmlModule,
  type XmlCodeBehindExports,
  type XmlModuleEntry,
} from './registry.js';
import type {
  MountedXmlTree,
  NsXmlElement,
  NsXmlEventListener,
  NsXmlFrameLike,
  NsXmlPageLike,
  NsXmlRenderer,
} from './renderer.js';

export interface XmlHostController {
  readonly kernel?: Kernel | undefined;
  readonly viewport?: { readonly width: number; readonly height: number } | undefined;
  readonly isNativeNapiBackend?: boolean | undefined;
  readonly lastFlushMs?: number | undefined;
  readonly lastFlushUs?: number | undefined;
  readonly lastFlushed?: number | undefined;
  readonly totalFlushed?: number | undefined;
  readonly flushCount?: number | undefined;
  setBackHandler(handler: (() => void) | null): void;
  flush(): number;
  getActiveNodeCount?(): number;
  getRect?(nodeId: NodeId): Rect;
  registerAfterFlush?(hook: (drained: number) => void): () => void;
  registerViewportListener?(hook: (width: number, height: number) => void): () => void;
  registerNodeValueListener?(
    nodeId: NodeId | number,
    listener: (eventName: string, rawValue: string) => void,
  ): () => void;
  registerAnimationEventListener?(
    listener: (animId: number, event: 'start' | 'finish' | 'cancel', nodeId: number) => void,
  ): () => void;
  runLayoutBenchmark?(nodeCount: number): {
    readonly nodeCount: number;
    readonly sabCommands: number;
    readonly jsElapsedMs: number;
    readonly cmdsPerMs: number;
    readonly napiElapsedMs: number | null;
    readonly napiDrained: number;
    readonly isNativeUiBackend: boolean;
  };
}

export interface XmlNavigationEntry {
  readonly moduleName?: string | undefined;
  readonly xml?: string | undefined;
  readonly css?: string | undefined;
  readonly codeBehind?: XmlCodeBehindExports | undefined;
  readonly context?: unknown;
  readonly bindingContext?: unknown;
  readonly clearHistory?: boolean | undefined;
  readonly backstackVisible?: boolean | undefined;
}

export interface XmlBackstackEntry {
  readonly moduleName: string | null;
  readonly xml?: string | undefined;
  readonly ast?: XmlElementNode | undefined;
  readonly css?: string | undefined;
  readonly codeBehind?: XmlCodeBehindExports | undefined;
  readonly context: unknown;
  readonly bindingContext?: unknown;
  readonly backstackVisible: boolean;
}

export interface XmlNavigatedData {
  readonly eventName: string;
  readonly object: NsXmlElement;
  readonly page: NsXmlPage;
  readonly context: unknown;
  readonly isBackNavigation: boolean;
}

export interface NsXmlFrameOptions {
  readonly rootElement?: NsXmlElement | undefined;
  readonly parentElement?: NsXmlElement | null | undefined;
  readonly host?: XmlHostController | null | undefined;
  readonly autoFlush?: boolean | undefined;
}

/** Represents a mounted XML page inside an `NsXmlFrame`. */
export class NsXmlPage implements NsXmlPageLike {
  readonly element: NsXmlElement;
  readonly moduleName: string | null;
  readonly frame: NsXmlFrame;
  readonly navigationContext: unknown;
  readonly host: XmlHostController | null;

  constructor(
    element: NsXmlElement,
    moduleName: string | null,
    frame: NsXmlFrame,
    navigationContext: unknown,
    host: XmlHostController | null,
  ) {
    this.element = element;
    this.moduleName = moduleName;
    this.frame = frame;
    this.navigationContext = navigationContext;
    this.host = host;
  }

  get bindingContext(): unknown {
    return this.element.bindingContext;
  }

  set bindingContext(value: unknown) {
    this.element.bindingContext = value;
  }

  getViewById(id: string): NsXmlElement | undefined {
    return this.element.getViewById(id);
  }

  on(eventName: string, handler: NsXmlEventListener): void {
    this.element.on(eventName, handler);
  }

  off(eventName: string, handler?: NsXmlEventListener): void {
    this.element.off(eventName, handler);
  }
}

interface ActivePageRecord {
  readonly entry: XmlBackstackEntry;
  readonly page: NsXmlPage;
  readonly tree: MountedXmlTree;
  readonly ast: XmlElementNode | null;
  readonly codeBehind: XmlCodeBehindExports | undefined;
}

/**
 * Navigation container managing a `<Frame>` / `<Page>` stack, lifecycle hooks
 * (`navigatingTo`, `loaded`, `navigatedTo`, `navigatingFrom`, `unloaded`),
 * kernel tree disposal on replace/pop, and Android hardware Back integration.
 */
export class NsXmlFrame implements NsXmlFrameLike {
  readonly root: NsXmlElement;
  readonly #renderer: NsXmlRenderer;
  readonly #host: XmlHostController | null;
  readonly #autoFlush: boolean;
  readonly #backstack: XmlBackstackEntry[] = [];
  #current: ActivePageRecord | null = null;
  #destroyed = false;

  constructor(renderer: NsXmlRenderer, options: NsXmlFrameOptions = {}) {
    this.#renderer = renderer;
    this.#host = options.host ?? null;
    this.#autoFlush = options.autoFlush ?? true;
    this.root = options.rootElement ?? renderer.createElement('Frame');
    this.root.frame = this;
    if (options.parentElement && this.root.parent !== options.parentElement) {
      renderer.insertElement(options.parentElement, this.root);
    }
  }

  get currentPage(): NsXmlPage | null {
    return this.#current?.page ?? null;
  }

  get backstack(): readonly XmlBackstackEntry[] {
    return this.#backstack;
  }

  get depth(): number {
    return this.#backstack.length + (this.#current ? 1 : 0);
  }

  canGoBack(): boolean {
    return this.#backstack.length > 0;
  }

  navigate(target: string | XmlNavigationEntry): NsXmlPage {
    if (this.#destroyed) {
      throw new Error('Cannot navigate on a destroyed NsXmlFrame');
    }

    const normalizedEntry = this.#resolveEntry(target);
    const outgoing = this.#current;

    if (outgoing) {
      this.#fireLifecycle(outgoing, 'navigatingFrom', false);
      this.#fireLifecycle(outgoing, 'unloaded', false);
      outgoing.tree.destroy();
      this.#current = null;
    }

    if (normalizedEntry.clearHistory) {
      this.#backstack.length = 0;
    } else if (outgoing && outgoing.entry.backstackVisible) {
      this.#backstack.push(outgoing.entry);
    }

    return this.#mountEntry(normalizedEntry.entry, false);
  }

  goBack(): boolean {
    if (this.#destroyed || this.#backstack.length === 0) {
      return false;
    }

    const previous = this.#backstack.pop()!;
    const outgoing = this.#current;

    if (outgoing) {
      this.#fireLifecycle(outgoing, 'navigatingFrom', true);
      this.#fireLifecycle(outgoing, 'unloaded', true);
      outgoing.tree.destroy();
      this.#current = null;
    }

    this.#mountEntry(previous, true);
    return true;
  }

  destroy(): void {
    if (this.#destroyed) return;
    this.#destroyed = true;
    this.#host?.setBackHandler(null);
    this.#backstack.length = 0;
    if (this.#current) {
      this.#fireLifecycle(this.#current, 'navigatingFrom', false);
      this.#fireLifecycle(this.#current, 'unloaded', false);
      this.#current.tree.destroy();
      this.#current = null;
    }
    if (!this.root.destroyed) {
      this.#renderer.destroyElement(this.root);
    }
  }

  #resolveEntry(target: string | XmlNavigationEntry): {
    entry: XmlBackstackEntry;
    clearHistory: boolean;
  } {
    if (typeof target === 'string') {
      const normalizedName = normalizeXmlModuleName(target);
      const registered = resolveXmlModule(normalizedName);
      if (!registered) {
        throw new Error(`XML page module "${target}" is not registered`);
      }
      return {
        entry: {
          moduleName: normalizedName,
          xml: registered.xml,
          ast: registered.ast,
          css: registered.css,
          codeBehind: registered.codeBehind,
          context: undefined,
          backstackVisible: true,
        },
        clearHistory: false,
      };
    }

    const normalizedName = target.moduleName ? normalizeXmlModuleName(target.moduleName) : null;
    const registered = normalizedName ? resolveXmlModule(normalizedName) : undefined;
    if (normalizedName && !registered && target.xml === undefined) {
      throw new Error(`XML page module "${target.moduleName}" is not registered`);
    }

    return {
      entry: {
        moduleName: normalizedName,
        xml: target.xml ?? registered?.xml,
        ast: registered?.ast,
        css: target.css ?? registered?.css,
        codeBehind: target.codeBehind ?? registered?.codeBehind,
        context: target.context,
        bindingContext: target.bindingContext,
        backstackVisible: target.backstackVisible ?? true,
      },
      clearHistory: Boolean(target.clearHistory),
    };
  }

  #mountEntry(entry: XmlBackstackEntry, isBackNavigation: boolean): NsXmlPage {
    const moduleEntry: XmlModuleEntry = {
      xml: entry.xml,
      ast: entry.ast,
      css: entry.css,
      codeBehind: entry.codeBehind,
    };
    const assets = getCompiledModuleAssets(moduleEntry, entry.moduleName ?? undefined);
    if (!assets.ast) {
      throw new Error(
        `XML page "${entry.moduleName ?? '<inline>'}" has no XML template to mount`,
      );
    }

    const tree = this.#renderer.mountAst(assets.ast, {
      parentElement: this.root,
      stylesheet: assets.stylesheet,
      codeBehind: entry.codeBehind,
      moduleName: entry.moduleName ?? undefined,
      frame: this,
      bindingContext: entry.bindingContext,
    });

    const page = new NsXmlPage(
      tree.root,
      entry.moduleName,
      this,
      entry.context,
      this.#host,
    );
    tree.root.page = page;
    tree.root.frame = this;

    const record: ActivePageRecord = {
      entry,
      page,
      tree,
      ast: assets.ast,
      codeBehind: entry.codeBehind,
    };
    this.#current = record;

    this.#fireLifecycle(record, 'navigatingTo', isBackNavigation);

    // Fallback: if neither entry.bindingContext nor codeBehind assigned bindingContext,
    // propagate navigation `context` as bindingContext when provided.
    if (!tree.root.hasOwnBindingContext && entry.context !== undefined) {
      tree.root.bindingContext = entry.context;
    }

    this.#fireLifecycle(record, 'loaded', isBackNavigation);
    this.#fireLifecycle(record, 'navigatedTo', isBackNavigation);

    this.#syncBackHandler();
    if (this.#host && this.#autoFlush) {
      this.#host.flush();
    }

    return page;
  }

  #syncBackHandler(): void {
    if (!this.#host) return;
    if (this.canGoBack()) {
      this.#host.setBackHandler(() => {
        this.goBack();
      });
    } else {
      this.#host.setBackHandler(null);
    }
  }

  #fireLifecycle(
    record: ActivePageRecord,
    eventName: string,
    isBackNavigation: boolean,
  ): void {
    const payload: XmlNavigatedData = {
      eventName,
      object: record.page.element,
      page: record.page,
      context: record.page.navigationContext,
      isBackNavigation,
    };

    // Dispatches XML attribute handlers (e.g. navigatingTo="onNavigatingTo") + programmatic listeners
    this.#renderer.dispatchNodeEvent(record.page.element.id, eventName, payload);

    // Also invoke canonical code-behind export (e.g. `export function navigatedTo(args)`) if not already bound by XML attr
    const xmlAttr = record.ast?.attributes[eventName]?.trim();
    if (record.codeBehind && xmlAttr !== eventName) {
      const fn = Reflect.get(record.codeBehind, eventName);
      if (typeof fn === 'function') {
        (fn as (args: XmlNavigatedData) => unknown).call(record.codeBehind, payload);
      }
    }
  }
}
