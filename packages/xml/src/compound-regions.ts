import {
  assignBindingPath,
  evaluateBindingExpression,
  isCallLikeExpression,
  parseBindingAttribute,
  type XmlAncestorScope,
} from './bindings.js';
import type {
  MountFrameScope,
  MountedRegion,
  NsXmlElement,
  XmlRegionRendererHost,
} from './element.js';
import { applyLegacyContainerDefaults } from './legacy.js';
import {
  Observable,
  ObservableArray,
  isObservable,
  isObservableArray,
} from './observable.js';
import type { XmlAstNode, XmlElementNode } from './parser.js';
import {
  COMPONENT_SHELL_ATTRS,
  bindNonSpecialAttributes,
  bindReactiveValue,
  createReactiveTracker,
  evaluateTrackedBinding,
  findDirectPropertyElement,
  findNextRegionAnchor,
  getItemAt,
  getItemsLength,
  invokeAttributeHandler,
  isEventAttribute,
  isPropertyElement,
  resolveEvalScope,
} from './region-helpers.js';
import { getCompiledModuleAssets, type XmlCodeBehindExports } from './registry.js';

export interface CompoundRegionCallbacks {
  mountChildRegion(
    node: XmlAstNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement,
    findAnchor: () => NsXmlElement | null,
  ): MountedRegion | null;
  mountInnerRegion(
    node: XmlElementNode,
    scope: MountFrameScope,
    parentEl: NsXmlElement | null,
    findAnchor: () => NsXmlElement | null,
    isComponentHost?: boolean,
  ): MountedRegion;
}

export function createRepeaterRegion(
  renderer: XmlRegionRendererHost,
  node: XmlElementNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement | null,
  findAnchor: () => NsXmlElement | null,
  callbacks: CompoundRegionCallbacks,
): MountedRegion {
  const repeaterEl = renderer.createElement(node.tag, scope.stylesheet);
  if (scope.hasOwnBindingContext) repeaterEl.bindingContext = scope.ownBindingContext;
  if (parentEl) renderer.insertElement(parentEl, repeaterEl, findAnchor());

  const itemsLayoutProp = findDirectPropertyElement(node, 'itemsLayout');
  if (itemsLayoutProp) {
    const layoutNode = itemsLayoutProp.children.find((c): c is XmlElementNode => c.kind === 'element');
    if (layoutNode) {
      applyLegacyContainerDefaults(renderer.kernel, repeaterEl.id, layoutNode.tag);
      for (const [k, v] of Object.entries(layoutNode.attributes)) {
        renderer.setAttribute(repeaterEl, k, v);
      }
    }
  }

  const disposers: Array<() => void> = [];
  const updaters: Array<() => void> = [];
  disposers.push(
    repeaterEl._registerBindingContextObserver(() => {
      for (const u of updaters) u();
      syncItems();
    }),
  );

  bindNonSpecialAttributes(
    renderer,
    repeaterEl,
    node.attributes,
    new Set(['items', 'if']),
    scope,
    updaters,
    disposers,
  );

  const templateProp = findDirectPropertyElement(node, 'itemTemplate');
  const templateNodes: XmlAstNode[] = templateProp
    ? [...templateProp.children]
    : node.children.filter((c) => c.kind !== 'element' || isPropertyElement(c, node.tag) === null);

  const itemsAttr = node.attributes['items'];
  const itemsSpec = itemsAttr !== undefined ? parseBindingAttribute(itemsAttr) : null;

  let itemRegions: MountedRegion[] = [];
  let currentItemsSource: unknown = undefined;
  let disposed = false;

  const rebuildItems = (itemsVal: unknown): void => {
    if (disposed || repeaterEl.destroyed) return;
    for (const reg of itemRegions) reg.destroy();
    itemRegions = [];

    const count = getItemsLength(itemsVal);
    if (count <= 0) return;

    const parentCtx = repeaterEl.bindingContext;
    const baseParents: XmlAncestorScope[] = [
      { tag: repeaterEl.tag, bindingContext: parentCtx },
      ...scope.$parents,
    ];

    for (let idx = 0; idx < count; idx++) {
      const item = getItemAt(itemsVal, idx);
      const itemScope: MountFrameScope = {
        element: repeaterEl,
        ownBindingContext: item,
        hasOwnBindingContext: true,
        $value: item,
        $index: idx,
        $parent: parentCtx,
        $parents: baseParents,
        codeBehind: scope.codeBehind,
        converters: scope.converters,
        moduleName: scope.moduleName,
        stylesheet: scope.stylesheet,
        onMutate: scope.onMutate,
      };
      for (const tplNode of templateNodes) {
        const regionIdx = itemRegions.length;
        const reg = callbacks.mountChildRegion(tplNode, itemScope, repeaterEl, () =>
          findNextRegionAnchor(itemRegions, regionIdx + 1),
        );
        if (reg) itemRegions.push(reg);
      }
    }
  };

  const arrayChangeHandler = (): void => {
    if (!disposed) {
      rebuildItems(currentItemsSource);
      scope.onMutate?.();
    }
  };

  const tracker = createReactiveTracker(() => {
    if (!disposed) {
      syncItems();
      scope.onMutate?.();
    }
  });

  const syncItems = (): void => {
    if (disposed || repeaterEl.destroyed || !itemsSpec) return;
    const nextItems = evaluateTrackedBinding(itemsSpec, scope, repeaterEl, tracker);
    if (isObservableArray(currentItemsSource) && currentItemsSource !== nextItems) {
      currentItemsSource.off(ObservableArray.changeEvent, arrayChangeHandler);
    }
    currentItemsSource = nextItems;
    if (isObservableArray(currentItemsSource)) {
      currentItemsSource.on(ObservableArray.changeEvent, arrayChangeHandler);
    }
    rebuildItems(nextItems);
  };

  const unregCtx = repeaterEl._registerBindingContextObserver(() => syncItems());
  syncItems();

  return {
    getFirstNode: () => (repeaterEl.destroyed ? null : repeaterEl),
    update: () => {
      for (const u of updaters) u();
      syncItems();
    },
    destroy: () => {
      if (disposed) return;
      disposed = true;
      unregCtx();
      tracker.dispose();
      if (isObservableArray(currentItemsSource)) {
        currentItemsSource.off(ObservableArray.changeEvent, arrayChangeHandler);
      }
      currentItemsSource = undefined;
      for (const reg of itemRegions) reg.destroy();
      itemRegions = [];
      for (const d of disposers) d();
      renderer.destroyElement(repeaterEl);
    },
  };
}

export function createTabViewRegion(
  renderer: XmlRegionRendererHost,
  node: XmlElementNode,
  scope: MountFrameScope,
  parentEl: NsXmlElement | null,
  findAnchor: () => NsXmlElement | null,
  callbacks: CompoundRegionCallbacks,
): MountedRegion {
  const tabViewEl = renderer.createElement(node.tag, scope.stylesheet);
  if (scope.hasOwnBindingContext) tabViewEl.bindingContext = scope.ownBindingContext;
  if (parentEl) renderer.insertElement(parentEl, tabViewEl, findAnchor());

  const disposers: Array<() => void> = [];
  const updaters: Array<() => void> = [];
  disposers.push(
    tabViewEl._registerBindingContextObserver(() => {
      for (const u of updaters) u();
    }),
  );

  const itemsProp = findDirectPropertyElement(node, 'items');
  const tabItemNodes: XmlElementNode[] = (itemsProp ? itemsProp.children : node.children).filter(
    (c): c is XmlElementNode =>
      c.kind === 'element' &&
      (c.tag.toLowerCase() === 'tabviewitem' || c.tag.toLowerCase() === 'tab-view-item'),
  );

  const headerBar = renderer.createElement('StackLayout', scope.stylesheet);
  renderer.applyResolvedAttribute(headerBar, 'orientation', 'horizontal');
  renderer.applyResolvedAttribute(headerBar, 'height', 44);
  renderer.insertElement(tabViewEl, headerBar, null);

  const contentHost = renderer.createElement('StackLayout', scope.stylesheet);
  renderer.applyResolvedAttribute(contentHost, 'flexGrow', 1);
  renderer.insertElement(tabViewEl, contentHost, null);

  let selectedIndex = 0;
  const selectedAttr = node.attributes['selectedIndex'];
  const selectedSpec = selectedAttr !== undefined ? parseBindingAttribute(selectedAttr) : null;

  const tabPanels: NsXmlElement[] = [];
  const panelRegions: MountedRegion[] = [];

  const updateActiveTab = (nextIdx: number): void => {
    const clamped = Math.max(0, Math.min(tabPanels.length - 1, nextIdx));
    selectedIndex = clamped;
    tabPanels.forEach((panel, idx) => {
      renderer.applyResolvedAttribute(panel, 'display', idx === clamped ? 'flex' : 'none');
    });
  };

  const childScope: MountFrameScope = {
    ...scope,
    element: tabViewEl,
    hasOwnBindingContext: false,
    ownBindingContext: undefined,
  };

  tabItemNodes.forEach((itemNode, idx) => {
    const btn = renderer.createElement('Button', scope.stylesheet);
    renderer.applyResolvedAttribute(btn, 'text', itemNode.attributes['title'] ?? `Tab ${idx + 1}`);
    renderer.applyResolvedAttribute(btn, 'flexGrow', 1);
    renderer.addEventListener(btn, 'tap', () => {
      const oldIdx = selectedIndex;
      updateActiveTab(idx);
      if (selectedSpec?.kind === 'expression' && selectedSpec.twoWay) {
        assignBindingPath(resolveEvalScope(scope, tabViewEl), selectedSpec.expression, idx);
      }
      if (oldIdx !== idx) {
        renderer.dispatchNodeEvent(tabViewEl.id, 'selectedIndexChanged', {
          oldIndex: oldIdx,
          newIndex: idx,
          value: idx,
        });
      }
      scope.onMutate?.();
    });
    renderer.insertElement(headerBar, btn, null);

    const panel = renderer.createElement('StackLayout', scope.stylesheet);
    renderer.applyResolvedAttribute(panel, 'flexGrow', 1);
    renderer.insertElement(contentHost, panel, null);
    tabPanels.push(panel);

    for (const childAst of itemNode.children) {
      const reg = callbacks.mountChildRegion(childAst, childScope, panel, () => null);
      if (reg) panelRegions.push(reg);
    }
  });

  bindNonSpecialAttributes(
    renderer,
    tabViewEl,
    node.attributes,
    new Set(['if', 'selectedIndex']),
    scope,
    updaters,
    disposers,
  );

  if (selectedSpec) {
    if (selectedSpec.kind === 'literal') {
      const parsed = Number.parseInt(selectedSpec.value, 10);
      updateActiveTab(Number.isFinite(parsed) ? parsed : 0);
    } else {
      const b = bindReactiveValue(selectedSpec, tabViewEl, scope, (val) => {
        const parsed = Number(val);
        updateActiveTab(Number.isFinite(parsed) ? Math.trunc(parsed) : 0);
      });
      updaters.push(b.update);
      disposers.push(b.dispose);
    }
  } else {
    updateActiveTab(0);
  }

  return {
    getFirstNode: () => (tabViewEl.destroyed ? null : tabViewEl),
    update: () => {
      for (const u of updaters) u();
      for (const r of panelRegions) r.update();
    },
    destroy: () => {
      for (const r of panelRegions) r.destroy();
      for (const d of disposers) d();
      renderer.destroyElement(tabViewEl);
    },
  };
}

export function createCustomComponentRegion(
  renderer: XmlRegionRendererHost,
  callSiteNode: XmlElementNode,
  componentModuleName: string,
  entry: {
    readonly xml?: string | undefined;
    readonly ast?: XmlElementNode | undefined;
    readonly css?: string | undefined;
    readonly codeBehind?: XmlCodeBehindExports | undefined;
  },
  parentScope: MountFrameScope,
  parentEl: NsXmlElement | null,
  findAnchor: () => NsXmlElement | null,
  callbacks: CompoundRegionCallbacks,
): MountedRegion {
  const assets = getCompiledModuleAssets(entry, componentModuleName);
  if (!assets.ast) {
    throw new Error(`XML component "${componentModuleName}" has no XML template`);
  }

  const componentContext = new Observable();
  const disposers: Array<() => void> = [];
  const propUpdaters: Array<() => void> = [];

  const isCallbackProp = (attrName: string, rawVal: string): boolean =>
    isEventAttribute(attrName) ||
    /^(?:on[A-Z]|.*[Tt]ap$|.*[Cc]lick$|.*[Cc]hange$|.*[Pp]ress$)/.test(attrName) ||
    isCallLikeExpression(rawVal);

  for (const [attrName, rawVal] of Object.entries(callSiteNode.attributes)) {
    if (attrName === 'if') continue;
    const spec = parseBindingAttribute(rawVal);

    if (spec.kind === 'literal') {
      if (isCallbackProp(attrName, spec.value)) {
        componentContext.set(attrName, (...args: unknown[]) =>
          invokeAttributeHandler(spec.value, parentScope, parentEl, args[0]),
        );
      } else {
        const candidateFn = evaluateBindingExpression(spec.value, resolveEvalScope(parentScope, parentEl));
        if (typeof candidateFn === 'function') {
          componentContext.set(attrName, (...args: unknown[]) =>
            invokeAttributeHandler(spec.value, parentScope, parentEl, args[0]),
          );
        } else {
          componentContext.set(attrName, spec.value);
        }
      }
      continue;
    }

    const b = bindReactiveValue(spec, parentEl, parentScope, (val) => {
      componentContext.set(attrName, val);
    });
    propUpdaters.push(b.update);
    disposers.push(b.dispose);
  }

  if (typeof entry.codeBehind?.['createViewModel'] === 'function') {
    const customVm = (entry.codeBehind['createViewModel'] as (ctx: Observable) => unknown)(
      componentContext,
    );
    if (customVm && typeof customVm === 'object' && !isObservable(customVm)) {
      for (const [k, v] of Object.entries(customVm)) componentContext.set(k, v);
    }
  }

  const componentScope: MountFrameScope = {
    element: parentEl,
    ownBindingContext: componentContext,
    hasOwnBindingContext: true,
    $value: undefined,
    $index: undefined,
    $parent: parentEl?.bindingContext,
    $parents: parentEl
      ? [{ tag: parentEl.tag, bindingContext: parentEl.bindingContext }, ...parentScope.$parents]
      : parentScope.$parents,
    codeBehind: entry.codeBehind,
    converters: parentScope.converters,
    moduleName: componentModuleName,
    stylesheet: assets.stylesheet,
    onMutate: parentScope.onMutate,
  };

  const innerRegion = callbacks.mountInnerRegion(
    assets.ast,
    componentScope,
    parentEl,
    findAnchor,
    true,
  );

  const componentRoot = innerRegion.getFirstNode();
  if (componentRoot) {
    for (const [attrName, rawVal] of Object.entries(callSiteNode.attributes)) {
      if (!COMPONENT_SHELL_ATTRS.has(attrName)) continue;
      const spec = parseBindingAttribute(rawVal);
      const applyShell = (val: unknown): void => {
        if (attrName === 'class') {
          for (const tok of String(val ?? '').split(/\s+/).filter(Boolean)) {
            componentRoot.classes.add(tok);
          }
          renderer.syncElementStyles(componentRoot);
        } else {
          renderer.applyResolvedAttribute(componentRoot, attrName, val);
        }
      };
      if (spec.kind === 'literal') {
        applyShell(spec.value);
      } else {
        const b = bindReactiveValue(spec, parentEl, parentScope, applyShell);
        propUpdaters.push(b.update);
        disposers.push(b.dispose);
      }
    }
  }

  if (parentEl) {
    disposers.push(
      parentEl._registerBindingContextObserver(() => {
        for (const u of propUpdaters) u();
      }),
    );
  }

  return {
    getFirstNode: () => innerRegion.getFirstNode(),
    update: () => {
      for (const u of propUpdaters) u();
      innerRegion.update();
    },
    destroy: () => {
      for (const d of disposers) d();
      innerRegion.destroy();
    },
  };
}
