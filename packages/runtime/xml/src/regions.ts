import { isTextAggregatingOpcode } from '@ns-experiment/host';
import { WidgetOpcode, type LayoutBackendSpec } from '@ns-experiment/kernel';
import {
  assignBindingPath,
  evaluateBindingSpec,
  parseBindingAttribute,
  type XmlAncestorScope,
} from './bindings.js';
import {
  createCustomComponentRegion,
  createRepeaterRegion,
  createTabViewRegion,
  type CompoundRegionCallbacks,
} from './compound-regions.js';
import type {
  MountFrameScope,
  MountXmlOptions,
  MountedRegion,
  MountedXmlTree,
  NsXmlElement,
  NsXmlFrameLike,
  NsXmlPageLike,
  XmlRegionRendererHost,
} from './element.js';
import type { XmlAstNode, XmlElementNode, XmlTextNode } from './parser.js';
import {
  NATIVESCRIPT_SCHEMA_URIS,
  bindReactiveValue,
  createEventHandler,
  createReactiveTracker,
  evaluateTrackedBinding,
  findDirectPropertyElement,
  findNextRegionAnchor,
  isEventAttribute,
  isPropertyElement,
  normalizeEventAttrName,
  resolveEvalScope,
} from './region-helpers.js';
import { resolveCustomComponentModule } from './registry.js';
import { compileStylesheet } from './styles.js';

/** Mounts a parsed `XmlElementNode` AST into a reactive `MountedXmlTree`. */
export function mountAstTree(
  renderer: XmlRegionRendererHost,
  ast: XmlElementNode,
  options: MountXmlOptions = {},
): MountedXmlTree {
  const compiledSheet =
    options.stylesheet ?? (options.css ? compileStylesheet(options.css) : null);

  const parentEl = options.parentElement ?? null;
  const ancestors: XmlAncestorScope[] = [];
  let cursor: NsXmlElement | null = parentEl;
  while (cursor) {
    if (cursor.hasOwnBindingContext || cursor === parentEl) {
      ancestors.push({ tag: cursor.tag, bindingContext: cursor.bindingContext });
    }
    cursor = cursor.parent;
  }

  const scope: MountFrameScope = {
    element: parentEl,
    ownBindingContext: options.bindingContext,
    hasOwnBindingContext: options.bindingContext !== undefined,
    $value: undefined,
    $index: undefined,
    $parent: parentEl?.bindingContext,
    $parents: ancestors,
    codeBehind: options.codeBehind,
    converters: options.converters,
    moduleName: options.moduleName,
    stylesheet: compiledSheet,
    onMutate: options.onMutate ?? renderer.onMutateHook,
  };

  const rootRegion = createElementRegion(
    renderer,
    ast,
    scope,
    parentEl,
    () => null,
    Boolean(options.isComponentHost),
    options.page ?? null,
    options.frame ?? null,
  );

  const root = rootRegion.getFirstNode();
  if (!root) throw new Error('Root XML element failed to mount');

  return {
    root,
    update: () => rootRegion.update(),
    setBindingContext: (ctx: unknown) => {
      root.bindingContext = ctx;
    },
    destroy: () => rootRegion.destroy(),
  };
}

function createCompoundCallbacks(renderer: XmlRegionRendererHost): CompoundRegionCallbacks {
  return {
    mountChildRegion: (node, scope, parentEl, findAnchor) =>
      createChildRegion(renderer, node, scope, parentEl, findAnchor),
    mountInnerRegion: (node, scope, parentEl, findAnchor, isComponentHost = false) =>
      createInnerElementOrComponentRegion(
        renderer,
        node,
        scope,
        parentEl,
        findAnchor,
        isComponentHost,
      ),
  };
}

function createChildRegion(
  renderer: XmlRegionRendererHost,
  node: XmlAstNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement,
  findAnchor: () => NsXmlElement | null,
): MountedRegion | null {
  if (node.kind === 'text') {
    if (isTextAggregatingOpcode(parentEl.opcode) || node.value.trim().length === 0) return null;
    return createTextElementRegion(renderer, node, scope, parentEl, findAnchor);
  }
  if (isPropertyElement(node, parentEl.tag)) return null;

  const ifAttr = node.attributes['if'];
  if (ifAttr !== undefined) {
    return createIfRegion(renderer, node, ifAttr, scope, parentEl, findAnchor);
  }
  return createInnerElementOrComponentRegion(renderer, node, scope, parentEl, findAnchor);
}

function createInnerElementOrComponentRegion(
  renderer: XmlRegionRendererHost,
  node: XmlElementNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement | null,
  findAnchor: () => NsXmlElement | null,
  isComponentHost = false,
  page: NsXmlPageLike | null = null,
  frame: NsXmlFrameLike | null = null,
): MountedRegion {
  if (
    node.prefix !== null &&
    (!node.namespaceUri || !NATIVESCRIPT_SCHEMA_URIS.has(node.namespaceUri))
  ) {
    const resolved = resolveCustomComponentModule(scope.moduleName, node.namespaceUri, node.tag);
    if (resolved) {
      return createCustomComponentRegion(
        renderer,
        node,
        resolved.moduleName,
        resolved.entry,
        scope,
        parentEl,
        findAnchor,
        createCompoundCallbacks(renderer),
      );
    }
  }

  const lower = node.tag.toLowerCase();
  if (lower === 'repeater') {
    return createRepeaterRegion(
      renderer,
      node,
      scope,
      parentEl,
      findAnchor,
      createCompoundCallbacks(renderer),
    );
  }
  if (lower === 'tabview' || lower === 'tab-view') {
    return createTabViewRegion(
      renderer,
      node,
      scope,
      parentEl,
      findAnchor,
      createCompoundCallbacks(renderer),
    );
  }
  return createElementRegion(renderer, node, scope, parentEl, findAnchor, isComponentHost, page, frame);
}

function createIfRegion(
  renderer: XmlRegionRendererHost,
  node: XmlElementNode,
  ifAttrRaw: string,
  scope: MountFrameScope,
  parentEl: NsXmlElement,
  findAnchor: () => NsXmlElement | null,
): MountedRegion {
  const spec = parseBindingAttribute(ifAttrRaw);
  let inner: MountedRegion | null = null;
  let disposed = false;

  const tracker = createReactiveTracker(() => {
    if (!disposed) {
      evaluate();
      scope.onMutate?.();
    }
  });

  const evaluate = (): void => {
    if (disposed) return;
    const cond = Boolean(evaluateTrackedBinding(spec, scope, parentEl, tracker));
    if (cond && !inner) {
      const strippedAttrs: Record<string, string> = {};
      for (const [k, v] of Object.entries(node.attributes)) {
        if (k !== 'if') strippedAttrs[k] = v;
      }
      inner = createInnerElementOrComponentRegion(
        renderer,
        { ...node, attributes: strippedAttrs },
        scope,
        parentEl,
        findAnchor,
      );
    } else if (!cond && inner) {
      inner.destroy();
      inner = null;
    } else if (cond && inner) {
      inner.update();
    }
  };

  const unregParentCtx = parentEl._registerBindingContextObserver(() => evaluate());
  evaluate();

  return {
    getFirstNode: () => inner?.getFirstNode() ?? null,
    update: () => evaluate(),
    destroy: () => {
      if (disposed) return;
      disposed = true;
      unregParentCtx();
      tracker.dispose();
      inner?.destroy();
      inner = null;
    },
  };
}

function createTextElementRegion(
  renderer: XmlRegionRendererHost,
  node: XmlTextNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement,
  findAnchor: () => NsXmlElement | null,
): MountedRegion {
  const el = renderer.createElement('text', scope.stylesheet);
  const spec = parseBindingAttribute(node.value);
  let disposed = false;

  const tracker = createReactiveTracker(() => {
    if (!disposed) {
      apply();
      scope.onMutate?.();
    }
  });

  const apply = (): void => {
    if (disposed || el.destroyed) return;
    const val = evaluateTrackedBinding(spec, scope, el, tracker);
    const str = val === null || val === undefined ? '' : String(val);
    if (el.text !== str) renderer.applyResolvedAttribute(el, 'text', str);
  };

  renderer.insertElement(parentEl, el, findAnchor());
  const unregCtx = el._registerBindingContextObserver(() => apply());
  apply();

  return {
    getFirstNode: () => (el.destroyed ? null : el),
    update: () => apply(),
    destroy: () => {
      if (disposed) return;
      disposed = true;
      unregCtx();
      tracker.dispose();
      renderer.destroyElement(el);
    },
  };
}

function createElementRegion(
  renderer: XmlRegionRendererHost,
  node: XmlElementNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement | null,
  findAnchor: () => NsXmlElement | null,
  isComponentHost = false,
  page: NsXmlPageLike | null = null,
  frame: NsXmlFrameLike | null = null,
): MountedRegion {
  const rawBackendAttr = node.attributes['backend'];
  let resolvedBackend: LayoutBackendSpec | undefined;
  if (rawBackendAttr !== undefined) {
    const backendSpec = parseBindingAttribute(rawBackendAttr);
    if (backendSpec.kind === 'literal') {
      resolvedBackend = backendSpec.value as LayoutBackendSpec;
    } else {
      const evalVal = evaluateBindingSpec(backendSpec, resolveEvalScope(scope, parentEl));
      if (evalVal !== null && evalVal !== undefined) resolvedBackend = evalVal as LayoutBackendSpec;
    }
  }

  const el = renderer.createElement(node.tag, scope.stylesheet, resolvedBackend);
  if (rawBackendAttr !== undefined) el.attributes.set('backend', rawBackendAttr);
  el.isComponentHost = isComponentHost;
  if (scope.hasOwnBindingContext) el.bindingContext = scope.ownBindingContext;
  if (page) el.page = page;
  if (frame) el.frame = frame;

  if (parentEl) renderer.insertElement(parentEl, el, findAnchor());
  if (isComponentHost) renderer.syncElementStyles(el);

  const disposers: Array<() => void> = [];
  const childRegions: MountedRegion[] = [];
  const updaters: Array<() => void> = [];

  disposers.push(
    el._registerBindingContextObserver(() => {
      for (const u of updaters) u();
    }),
  );

  const lowerTag = node.tag.toLowerCase();
  const isActionBar = lowerTag === 'actionbar' || lowerTag === 'action-bar';
  const hasExplicitLabelOrTitleView =
    isActionBar &&
    node.children.some(
      (c) =>
        c.kind === 'element' &&
        (c.tag.toLowerCase() === 'label' ||
          c.tag.toLowerCase() === 'actionbar.titleview' ||
          c.tag.toLowerCase() === 'action-bar.title-view'),
    );

  let actionBarTitleEl: NsXmlElement | null = null;
  if (isActionBar && node.attributes['title'] !== undefined && !hasExplicitLabelOrTitleView) {
    actionBarTitleEl = renderer.createElement('Label', scope.stylesheet);
    renderer.applyResolvedAttribute(actionBarTitleEl, 'fontSize', 18);
    renderer.applyResolvedAttribute(actionBarTitleEl, 'fontWeight', 'bold');
    renderer.applyResolvedAttribute(actionBarTitleEl, 'flexGrow', 1);
  }

  for (const [attrName, rawVal] of Object.entries(node.attributes)) {
    if (attrName === 'if' || attrName === 'backend') continue;

    if (isEventAttribute(attrName)) {
      const eventName = normalizeEventAttrName(attrName);
      const handler = createEventHandler(el, rawVal, scope);
      renderer.addEventListener(el, eventName, handler);
      disposers.push(() => renderer.removeEventListener(el, eventName, handler));
      continue;
    }

    const spec = parseBindingAttribute(rawVal);

    if (isActionBar && attrName === 'title' && actionBarTitleEl) {
      const bindTitle = bindReactiveValue(spec, el, scope, (val) => {
        if (actionBarTitleEl && !actionBarTitleEl.destroyed) {
          renderer.applyResolvedAttribute(
            actionBarTitleEl,
            'text',
            val === null || val === undefined ? '' : String(val),
          );
        }
      });
      updaters.push(bindTitle.update);
      disposers.push(bindTitle.dispose);
      continue;
    }

    if (spec.kind === 'literal') {
      renderer.setAttribute(el, attrName, spec.value);
      continue;
    }

    if (spec.kind === 'expression' && spec.twoWay) {
      if (el.opcode === WidgetOpcode.INPUT && (attrName === 'text' || attrName === 'value')) {
        el.twoWayHandlers.set('textChange', (ev) => {
          const nextVal = ev.text !== undefined ? ev.text : ev.value;
          assignBindingPath(resolveEvalScope(scope, el), spec.expression, nextVal ?? '');
        });
      } else if (el.opcode === WidgetOpcode.SWITCH && attrName === 'checked') {
        el.twoWayHandlers.set('checkedChange', (ev) => {
          assignBindingPath(resolveEvalScope(scope, el), spec.expression, Boolean(ev.value));
        });
      } else if (el.opcode === WidgetOpcode.SLIDER && attrName === 'value') {
        el.twoWayHandlers.set('valueChange', (ev) => {
          const num = Number(ev.value);
          if (Number.isFinite(num)) {
            assignBindingPath(resolveEvalScope(scope, el), spec.expression, num);
          }
        });
      }
    }

    let hasLast = false;
    let lastVal: unknown = undefined;
    const binding = bindReactiveValue(spec, el, scope, (nextVal) => {
      if (hasLast && Object.is(lastVal, nextVal)) return;
      hasLast = true;
      lastVal = nextVal;
      renderer.applyResolvedAttribute(el, attrName, nextVal);
    });
    updaters.push(binding.update);
    disposers.push(binding.dispose);
  }

  const childScope: MountFrameScope = {
    ...scope,
    element: el,
    hasOwnBindingContext: false,
    ownBindingContext: undefined,
  };

  const mountPropChildren = (propEl: XmlElementNode | null): void => {
    if (!propEl) return;
    for (const propChild of propEl.children) {
      if (propChild.kind === 'element') {
        const regionIdx = childRegions.length;
        const reg = createChildRegion(renderer, propChild, childScope, el, () =>
          findNextRegionAnchor(childRegions, regionIdx + 1),
        );
        if (reg) childRegions.push(reg);
      }
    }
  };

  mountPropChildren(findDirectPropertyElement(node, 'actionBar'));
  if (isActionBar) mountPropChildren(findDirectPropertyElement(node, 'titleView'));

  if (isTextAggregatingOpcode(el.opcode)) {
    const textChildren = node.children.filter((c): c is XmlTextNode => c.kind === 'text');
    if (textChildren.length > 0 && node.attributes['text'] === undefined) {
      const segments = new Array<string>(textChildren.length).fill('');
      textChildren.forEach((tc, idx) => {
        const spec = parseBindingAttribute(tc.value);
        if (spec.kind === 'literal') {
          segments[idx] = spec.value;
          return;
        }
        const binding = bindReactiveValue(spec, el, scope, (val) => {
          segments[idx] = val === null || val === undefined ? '' : String(val);
          renderer.applyResolvedAttribute(el, 'text', segments.join(''));
        });
        updaters.push(binding.update);
        disposers.push(binding.dispose);
      });
      renderer.applyResolvedAttribute(el, 'text', segments.join(''));
    }
  } else {
    for (const childAst of node.children) {
      const regionIdx = childRegions.length;
      const reg = createChildRegion(renderer, childAst, childScope, el, () =>
        findNextRegionAnchor(childRegions, regionIdx + 1),
      );
      if (reg) childRegions.push(reg);
    }
    if (actionBarTitleEl) renderer.insertElement(el, actionBarTitleEl, null);
  }

  if (lowerTag === 'frame') {
    renderer.onFrameElementHook?.(el, node.attributes['defaultPage']);
  }

  const isManagedByFrame = frame !== null || page !== null;
  if (lowerTag !== 'page' || !isManagedByFrame) {
    if (node.attributes['loaded'] !== undefined) {
      renderer.dispatchNodeEvent(el.id, 'loaded');
    }
  }

  return {
    getFirstNode: () => (el.destroyed ? null : el),
    update: () => {
      for (const u of updaters) u();
      for (const c of childRegions) c.update();
    },
    destroy: () => {
      for (const reg of [...childRegions]) reg.destroy();
      childRegions.length = 0;
      for (const d of disposers) d();
      disposers.length = 0;
      if (actionBarTitleEl && !actionBarTitleEl.destroyed) renderer.destroyElement(actionBarTitleEl);
      renderer.destroyElement(el);
    },
  };
}
