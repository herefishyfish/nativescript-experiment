import {
  RendererFactory2,
  Sanitizer,
  type ListenerOptions,
  type Renderer2,
  type RendererStyleFlags2,
  type RendererType2,
  type SecurityContext,
} from '@angular/core';
import { compileStylesheet, nowMs, type CompiledStylesheet } from '@ns-experiment/host';
import { computeLayout, flush, type Kernel, type NodeId } from '@ns-experiment/kernel';
import {
  NsAngularRenderer,
  isNsAngularNode,
  type NsAngularNode,
  type NsAngularRendererOptions,
} from './renderer.js';

/** Pass-through native `Sanitizer` for non-DOM NativeScript V8 runtimes. */
export class NsNativeSanitizer extends Sanitizer {
  override sanitize(_context: SecurityContext, value: {} | string | null): string | null {
    return value === null || value === undefined ? null : String(value);
  }
}

/**
 * Component-scoped `Renderer2` delegating all operations to `NsAngularRenderer`
 * while attaching the component's compiled CSS stylesheet to every element it creates.
 */
class ScopedNsAngularRenderer implements Renderer2 {
  readonly data: Record<string, unknown> = Object.create(null);

  constructor(
    private readonly delegate: NsAngularRenderer,
    private readonly sheet: CompiledStylesheet,
  ) {}

  destroy(): void { this.delegate.destroy(); }
  createElement(name: string, namespace?: string | null): NsAngularNode {
    return this.delegate.createElement(name, namespace, this.sheet);
  }
  createComment(value: string): NsAngularNode { return this.delegate.createComment(value); }
  createText(value: string): NsAngularNode { return this.delegate.createText(value); }
  destroyNode = (node: NsAngularNode | null): void => { this.delegate.destroyNode(node); };
  appendChild(parent: NsAngularNode, newChild: NsAngularNode): void {
    this.delegate.appendChild(parent, newChild);
  }
  insertBefore(
    parent: NsAngularNode,
    newChild: NsAngularNode,
    refChild: NsAngularNode | null,
    isMove?: boolean,
  ): void {
    this.delegate.insertBefore(parent, newChild, refChild, isMove);
  }
  removeChild(
    parent: NsAngularNode | null,
    oldChild: NsAngularNode,
    isHostElement?: boolean,
    requireSync?: boolean,
  ): void {
    this.delegate.removeChild(parent, oldChild, isHostElement, requireSync);
  }
  selectRootElement(selectorOrNode: string | NsAngularNode, preserveContent?: boolean): NsAngularNode {
    return this.delegate.selectRootElement(selectorOrNode, preserveContent);
  }
  parentNode(node: NsAngularNode): NsAngularNode | null { return this.delegate.parentNode(node); }
  nextSibling(node: NsAngularNode): NsAngularNode | null { return this.delegate.nextSibling(node); }
  setAttribute(el: NsAngularNode, name: string, value: string, namespace?: string | null): void {
    this.delegate.setAttribute(el, name, value, namespace);
  }
  removeAttribute(el: NsAngularNode, name: string, namespace?: string | null): void {
    this.delegate.removeAttribute(el, name, namespace);
  }
  addClass(el: NsAngularNode, name: string): void { this.delegate.addClass(el, name); }
  removeClass(el: NsAngularNode, name: string): void { this.delegate.removeClass(el, name); }
  setStyle(el: NsAngularNode, style: string, value: unknown, flags?: RendererStyleFlags2): void {
    this.delegate.setStyle(el, style, value, flags);
  }
  removeStyle(el: NsAngularNode, style: string, flags?: RendererStyleFlags2): void {
    this.delegate.removeStyle(el, style, flags);
  }
  setProperty(el: NsAngularNode, name: string, value: unknown): void {
    this.delegate.setProperty(el, name, value);
  }
  setValue(node: NsAngularNode, value: string): void { this.delegate.setValue(node, value); }
  listen(
    target: 'window' | 'document' | 'body' | NsAngularNode,
    eventName: string,
    callback: (event: unknown) => boolean | void,
    options?: ListenerOptions,
  ): () => void {
    return this.delegate.listen(target, eventName, callback, options);
  }
}

/**
 * Angular `RendererFactory2`-compatible factory creating `NsAngularRenderer`
 * instances and flushing queued SAB mutations in a single call at `end()`.
 */
export class NsAngularRendererFactory implements RendererFactory2 {
  private readonly defaultRenderer: NsAngularRenderer;
  private readonly kernel: Kernel;
  private readonly onAfterFlush?: ((drained: number) => void) | undefined;
  private readonly compiledStylesById = new Map<string, CompiledStylesheet>();
  private readonly scopedRenderersById = new Map<string, ScopedNsAngularRenderer>();
  private rootId: NodeId | null = null;
  private viewport: { width: number; height: number } | null = null;
  private _lastFlushed = 0;
  private _totalFlushed = 0;
  private _endCount = 0;
  private _lastFlushMs = 0;

  constructor(kernel: Kernel, options: NsAngularRendererOptions = {}) {
    this.kernel = kernel;
    this.onAfterFlush = options.onAfterFlush;
    this.defaultRenderer = new NsAngularRenderer(kernel, options);
  }

  get lastFlushed(): number { return this._lastFlushed; }
  get totalFlushed(): number { return this._totalFlushed; }
  get endCount(): number { return this._endCount; }
  get lastFlushMs(): number { return this._lastFlushMs; }
  get lastFlushUs(): number { return Math.round(this._lastFlushMs * 1000); }

  setViewport(rootId: NodeId, width: number, height: number): void {
    this.rootId = rootId;
    this.viewport = { width, height };
  }

  createRenderer(hostElement: NsAngularNode | null, type: RendererType2 | null): NsAngularRenderer {
    if (!type || !type.styles || type.styles.length === 0) return this.defaultRenderer;

    let sheet = this.compiledStylesById.get(type.id);
    if (!sheet) {
      sheet = compileStylesheet(type.styles);
      this.compiledStylesById.set(type.id, sheet);
    }
    if (hostElement && isNsAngularNode(hostElement)) {
      this.defaultRenderer.attachComponentStylesheet(hostElement, sheet);
    }
    let scoped = this.scopedRenderersById.get(type.id);
    if (!scoped) {
      scoped = new ScopedNsAngularRenderer(this.defaultRenderer, sheet);
      this.scopedRenderersById.set(type.id, scoped);
    }
    return scoped as unknown as NsAngularRenderer;
  }

  begin(): void {
    // Mutations stream lock-free into the SAB ring during change detection.
  }

  end(): number {
    if (this.rootId !== null && this.viewport !== null) {
      computeLayout(this.kernel, this.rootId, this.viewport.width, this.viewport.height);
    }
    const t0 = nowMs();
    const drained = flush(this.kernel);
    this._lastFlushMs = Math.max(0, nowMs() - t0);
    this.defaultRenderer.flushClickableChanges();
    this._lastFlushed = drained;
    this._totalFlushed += drained;
    this._endCount++;
    this.onAfterFlush?.(drained);
    return drained;
  }
}
