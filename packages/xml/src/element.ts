import type { Kernel, LayoutBackendSpec, NodeId } from '@ns-experiment/kernel';
import type { XmlAncestorScope, XmlConverter } from './bindings.js';
import type { XmlCodeBehindExports } from './registry.js';
import type { CompiledStylesheet, StyledElementLike } from './styles.js';

export interface NsXmlEventData {
  readonly eventName: string;
  readonly object: NsXmlElement;
  readonly bindingContext: unknown;
  readonly value: unknown;
  readonly text: unknown;
  readonly target: unknown;
  readonly [key: string]: unknown;
}

export type NsXmlEventListener = (event: NsXmlEventData) => unknown;

export interface NsXmlPageLike {
  readonly element: NsXmlElement;
  readonly moduleName: string | null;
  readonly frame: NsXmlFrameLike;
}

export interface NsXmlFrameLike {
  readonly root: NsXmlElement;
  readonly currentPage: NsXmlPageLike | null;
  navigate(target: unknown): NsXmlPageLike;
  goBack(): boolean;
  canGoBack(): boolean;
}

export interface NsXmlRendererConfig {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  onMutate?: (() => void) | undefined;
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
  onFrameElement?: ((el: NsXmlElement, defaultPage: string | undefined) => void) | undefined;
}

export interface MountXmlOptions {
  readonly bindingContext?: unknown;
  readonly css?: string | undefined;
  readonly stylesheet?: CompiledStylesheet | null | undefined;
  readonly codeBehind?: XmlCodeBehindExports | undefined;
  readonly converters?: Readonly<Record<string, XmlConverter>> | undefined;
  readonly moduleName?: string | undefined;
  readonly isComponentHost?: boolean | undefined;
  readonly parentElement?: NsXmlElement | null | undefined;
  readonly page?: NsXmlPageLike | null | undefined;
  readonly frame?: NsXmlFrameLike | null | undefined;
  readonly onMutate?: (() => void) | undefined;
}

export interface MountedXmlTree {
  readonly root: NsXmlElement;
  update(): void;
  setBindingContext(ctx: unknown): void;
  destroy(): void;
}

/** @internal */
export interface MountFrameScope {
  readonly element: NsXmlElement | null;
  readonly ownBindingContext: unknown;
  readonly hasOwnBindingContext: boolean;
  readonly $value: unknown;
  readonly $index: number | undefined;
  readonly $parent: unknown;
  readonly $parents: readonly XmlAncestorScope[];
  readonly codeBehind: XmlCodeBehindExports | undefined;
  readonly converters: Readonly<Record<string, XmlConverter>> | undefined;
  readonly moduleName: string | undefined;
  readonly stylesheet: CompiledStylesheet | null;
  readonly onMutate: (() => void) | undefined;
}

/** @internal */
export interface MountedRegion {
  getFirstNode(): NsXmlElement | null;
  update(): void;
  destroy(): void;
}

/** @internal */
export interface XmlElementEventHost {
  addEventListener(el: NsXmlElement, eventName: string, handler: NsXmlEventListener): void;
  removeEventListener(el: NsXmlElement, eventName: string, handler?: NsXmlEventListener): void;
}

/** @internal */
export interface XmlRegionRendererHost extends XmlElementEventHost {
  readonly kernel: Kernel;
  readonly onMutateHook?: (() => void) | undefined;
  readonly onFrameElementHook?: ((el: NsXmlElement, defaultPage: string | undefined) => void) | undefined;
  createElement(
    tag: string,
    componentSheet?: CompiledStylesheet | null,
    backend?: LayoutBackendSpec,
  ): NsXmlElement;
  insertElement(parent: NsXmlElement, child: NsXmlElement, anchor?: NsXmlElement | null): void;
  destroyElement(el: NsXmlElement): void;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
  setAttribute(el: NsXmlElement, name: string, value: string): void;
  applyResolvedAttribute(el: NsXmlElement, name: string, value: unknown): void;
  syncElementStyles(el: NsXmlElement): void;
}

export class NsXmlElement implements StyledElementLike {
  readonly id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly backendId: number;
  elementId: string | null = null;
  parent: NsXmlElement | null = null;
  readonly children: NsXmlElement[] = [];
  readonly classes: Set<string> = new Set();
  readonly attributes: Map<string, string> = new Map();
  readonly inlineStyles: Map<string, unknown> = new Map();
  readonly listeners: Map<string, Set<NsXmlEventListener>> = new Map();
  text = '';
  destroyed = false;

  /** @internal */ readonly explicitStyleAttrs = new Map<string, unknown>();
  /** @internal */ appliedClassStyles = new Map<string, string>();
  /** @internal */ componentStylesheet: CompiledStylesheet | null = null;
  /** @internal */ isComponentHost = false;
  /** @internal */ readonly gridPlacement: {
    row?: unknown;
    rowSpan?: unknown;
    col?: unknown;
    colSpan?: unknown;
  } = {};
  /** @internal */ twoWayHandlers = new Map<string, (ev: NsXmlEventData) => void>();

  readonly #renderer: XmlElementEventHost;
  #hasOwnBindingContext = false;
  #ownBindingContext: unknown = undefined;
  #ownPage: NsXmlPageLike | null = null;
  #ownFrame: NsXmlFrameLike | null = null;
  #bindingContextListeners = new Set<() => void>();

  constructor(
    renderer: XmlElementEventHost,
    id: NodeId,
    opcode: number,
    tag: string,
    backendId = 0,
  ) {
    this.#renderer = renderer;
    this.id = id;
    this.opcode = opcode;
    this.tag = tag;
    this.backendId = backendId;
  }

  get bindingContext(): unknown {
    if (this.#hasOwnBindingContext) {
      return this.#ownBindingContext;
    }
    return this.parent ? this.parent.bindingContext : undefined;
  }

  set bindingContext(value: unknown) {
    this.#hasOwnBindingContext = true;
    this.#ownBindingContext = value;
    this._notifyBindingContextUpdated();
  }

  get hasOwnBindingContext(): boolean {
    return this.#hasOwnBindingContext;
  }

  get page(): NsXmlPageLike | null {
    return this.#ownPage ?? this.parent?.page ?? null;
  }

  set page(value: NsXmlPageLike | null) {
    this.#ownPage = value;
  }

  get frame(): NsXmlFrameLike | null {
    return this.#ownFrame ?? this.parent?.frame ?? this.page?.frame ?? null;
  }

  set frame(value: NsXmlFrameLike | null) {
    this.#ownFrame = value;
  }

  getViewById(id: string): NsXmlElement | undefined {
    if (!id) return undefined;
    if (this.elementId === id) return this;
    for (const child of this.children) {
      const found = child.getViewById(id);
      if (found) return found;
    }
    return undefined;
  }

  on(eventName: string, handler: NsXmlEventListener): void {
    this.#renderer.addEventListener(this, eventName, handler);
  }

  off(eventName: string, handler?: NsXmlEventListener): void {
    this.#renderer.removeEventListener(this, eventName, handler);
  }

  /** @internal */
  _registerBindingContextObserver(listener: () => void): () => void {
    this.#bindingContextListeners.add(listener);
    return () => {
      this.#bindingContextListeners.delete(listener);
    };
  }

  /** @internal */
  _notifyBindingContextUpdated(): void {
    for (const listener of [...this.#bindingContextListeners]) {
      listener();
    }
    for (const child of [...this.children]) {
      if (!child.#hasOwnBindingContext) {
        child._notifyBindingContextUpdated();
      }
    }
  }
}
