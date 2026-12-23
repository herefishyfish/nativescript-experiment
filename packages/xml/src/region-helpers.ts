import { NODE_ID_NULL } from '@ns-experiment/kernel';
import {
  evaluateBindingExpression,
  evaluateBindingSpec,
  isCallLikeExpression,
  parseBindingAttribute,
  type BindingEvalScope,
  type BindingSpec,
  type XmlAncestorScope,
} from './bindings.js';
import type {
  MountFrameScope,
  MountedRegion,
  NsXmlElement,
  NsXmlEventData,
  NsXmlEventListener,
  XmlRegionRendererHost,
} from './element.js';
import {
  Observable,
  ObservableArray,
  isObservable,
  isObservableArray,
  type PropertyChangeData,
} from './observable.js';
import type { XmlElementNode } from './parser.js';

export const EVENT_ATTR_NAMES = new Set<string>([
  'tap', 'click', 'doubleTap', 'longPress', 'pan', 'pinch', 'rotation', 'swipe', 'touch',
  'textChange', 'input', 'returnPress', 'focusChange', 'blur', 'checkedChange', 'valueChange',
  'loaded', 'unloaded', 'navigatingTo', 'navigatedTo', 'navigatingFrom', 'navigatedFrom',
  'selectedIndexChanged', 'itemTap',
]);

export const COMPONENT_SHELL_ATTRS = new Set<string>([
  'id', 'class', 'style', 'row', 'rowSpan', 'row-span', 'col', 'column', 'colSpan', 'col-span',
  'columnSpan', 'column-span', 'gridColumn', 'grid-column', 'gridRow', 'grid-row', 'dock',
  'left', 'top', 'right', 'bottom', 'horizontalAlignment', 'horizontal-alignment',
  'verticalAlignment', 'vertical-alignment', 'width', 'height', 'minWidth', 'min-width',
  'minHeight', 'min-height', 'maxWidth', 'max-width', 'maxHeight', 'max-height',
  'margin', 'marginTop', 'margin-top', 'marginRight', 'margin-right', 'marginBottom',
  'margin-bottom', 'marginLeft', 'margin-left', 'marginHorizontal', 'margin-horizontal',
  'marginVertical', 'margin-vertical', 'flex', 'flexGrow', 'flex-grow', 'flexShrink',
  'flex-shrink', 'flexBasis', 'flex-basis', 'alignSelf', 'align-self', 'position', 'visibility',
  'opacity', 'testId', 'testID', 'accessibilityIdentifier', 'accessible', 'accessibilityEnabled',
  'accessibilityLabel', 'aria-label', 'accessibilityHint', 'role', 'accessibilityRole',
]);

export const NATIVESCRIPT_SCHEMA_URIS = new Set<string>([
  'http://schemas.nativescript.org/tns.xsd',
  'https://schemas.nativescript.org/tns.xsd',
  'http://www.nativescript.org/tns.xsd',
]);

export function isEventAttribute(attrName: string): boolean {
  if (EVENT_ATTR_NAMES.has(attrName)) return true;
  if (attrName.length > 2 && attrName.startsWith('on')) {
    const c = attrName.charCodeAt(2);
    return c >= 65 && c <= 90;
  }
  return false;
}

export function normalizeEventAttrName(attrName: string): string {
  if (attrName.length > 2 && attrName.startsWith('on')) {
    const c = attrName.charCodeAt(2);
    if (c >= 65 && c <= 90) return attrName[2]!.toLowerCase() + attrName.slice(3);
  }
  return attrName;
}

export function isPropertyElement(el: XmlElementNode, ownerTag: string): string | null {
  const prefixDot = `${ownerTag}.`;
  if (el.tag.startsWith(prefixDot)) return el.tag.slice(prefixDot.length);
  const dotIdx = el.tag.indexOf('.');
  if (dotIdx > 0 && el.tag.slice(0, dotIdx).toLowerCase() === ownerTag.toLowerCase()) {
    return el.tag.slice(dotIdx + 1);
  }
  return null;
}

export function findDirectPropertyElement(owner: XmlElementNode, propName: string): XmlElementNode | null {
  const target = propName.toLowerCase();
  for (const child of owner.children) {
    if (child.kind !== 'element') continue;
    const prop = isPropertyElement(child, owner.tag);
    if (prop && prop.toLowerCase() === target) return child;
  }
  return null;
}

export function findNextRegionAnchor(
  regions: readonly MountedRegion[],
  startIndex: number,
): NsXmlElement | null {
  for (let i = startIndex; i < regions.length; i++) {
    const first = regions[i]?.getFirstNode();
    if (first && !first.destroyed && first.id !== NODE_ID_NULL) return first;
  }
  return null;
}

export function getItemsLength(items: unknown): number {
  if (!items) return 0;
  if (Array.isArray(items) || isObservableArray(items)) return items.length;
  if (typeof items === 'object' && 'length' in items && typeof (items as { length: unknown }).length === 'number') {
    return (items as { length: number }).length;
  }
  return 0;
}

export function getItemAt(items: unknown, index: number): unknown {
  if (!items) return undefined;
  if (isObservableArray(items)) return items.getItem(index);
  if (Array.isArray(items)) return items[index];
  if (typeof items === 'object') {
    const withGetItem = items as { getItem?: (i: number) => unknown };
    if (typeof withGetItem.getItem === 'function') return withGetItem.getItem(index);
    return Reflect.get(items, index);
  }
  return undefined;
}

export function resolveEvalScope(
  scope: MountFrameScope,
  targetEl: NsXmlElement | null,
  onReadObservable?: (obs: Observable, propName?: string) => void,
  eventArg?: unknown,
): BindingEvalScope {
  const bindingContext = scope.hasOwnBindingContext
    ? scope.ownBindingContext
    : targetEl
      ? targetEl.bindingContext
      : scope.element?.bindingContext;

  const $parent =
    scope.$parent !== undefined
      ? scope.$parent
      : targetEl?.parent
        ? targetEl.parent.bindingContext
        : scope.element?.bindingContext;

  const parents: XmlAncestorScope[] = [...scope.$parents];
  if (parents.length === 0 && targetEl) {
    let cur = targetEl.parent;
    while (cur) {
      if (cur.hasOwnBindingContext || cur.tag) {
        parents.push({ tag: cur.tag, bindingContext: cur.bindingContext });
      }
      cur = cur.parent;
    }
  }

  return {
    bindingContext,
    $value: scope.$value,
    $index: scope.$index,
    $parent,
    $parents: parents,
    $event: eventArg,
    codeBehind: scope.codeBehind,
    converters: scope.converters,
    onReadObservable,
  };
}

export function createReactiveTracker(onChanged: () => void): {
  syncSubscriptions: (nextMap: Map<Observable, Set<string> | null>) => void;
  dispose: () => void;
} {
  const subscribed = new Map<Observable, Set<string> | null>();
  const listener = (data: PropertyChangeData): void => {
    const props = subscribed.get(data.object);
    if (props !== undefined && (props === null || props.has(data.propertyName))) onChanged();
  };
  const arrayListener = (): void => onChanged();

  return {
    syncSubscriptions(nextMap: Map<Observable, Set<string> | null>): void {
      for (const oldObs of [...subscribed.keys()]) {
        if (!nextMap.has(oldObs)) {
          oldObs.off(Observable.propertyChangeEvent, listener);
          if (isObservableArray(oldObs)) oldObs.off(ObservableArray.changeEvent, arrayListener);
          subscribed.delete(oldObs);
        }
      }
      for (const [obs, props] of nextMap) {
        if (!subscribed.has(obs)) {
          obs.on(Observable.propertyChangeEvent, listener);
          if (isObservableArray(obs)) obs.on(ObservableArray.changeEvent, arrayListener);
        }
        subscribed.set(obs, props === null ? null : new Set(props));
      }
    },
    dispose(): void {
      for (const obs of subscribed.keys()) {
        obs.off(Observable.propertyChangeEvent, listener);
        if (isObservableArray(obs)) obs.off(ObservableArray.changeEvent, arrayListener);
      }
      subscribed.clear();
    },
  };
}

export function evaluateTrackedBinding(
  spec: BindingSpec,
  scope: MountFrameScope,
  targetEl: NsXmlElement | null,
  tracker: { syncSubscriptions: (nextMap: Map<Observable, Set<string> | null>) => void },
): unknown {
  const observed = new Map<Observable, Set<string> | null>();
  const onRead = (obs: Observable, propName?: string): void => {
    if (propName === undefined) {
      observed.set(obs, null);
      return;
    }
    const existing = observed.get(obs);
    if (existing === null) return;
    if (existing) existing.add(propName);
    else observed.set(obs, new Set([propName]));
  };
  const evalScope = resolveEvalScope(scope, targetEl, onRead);
  const result = evaluateBindingSpec(spec, evalScope);
  if (isObservable(evalScope.bindingContext) && !observed.has(evalScope.bindingContext)) {
    observed.set(evalScope.bindingContext, null);
  }
  tracker.syncSubscriptions(observed);
  return result;
}

export function bindReactiveValue(
  spec: BindingSpec,
  targetEl: NsXmlElement | null,
  scope: MountFrameScope,
  onValue: (value: unknown) => void,
): { update: () => void; dispose: () => void } {
  let disposed = false;
  const tracker = createReactiveTracker(() => {
    if (!disposed) {
      evaluate();
      scope.onMutate?.();
    }
  });
  const evaluate = (): void => {
    if (disposed || (targetEl && targetEl.destroyed)) return;
    onValue(evaluateTrackedBinding(spec, scope, targetEl, tracker));
  };
  evaluate();
  return {
    update: evaluate,
    dispose: () => {
      disposed = true;
      tracker.dispose();
    },
  };
}

function resolveMethodByName(
  name: string,
  scope: BindingEvalScope,
): { fn: (...args: unknown[]) => unknown; owner: unknown } | null {
  const ctx = scope.bindingContext;
  if (ctx && (typeof ctx === 'object' || typeof ctx === 'function')) {
    const candidate = isObservable(ctx) ? ctx.get(name) : Reflect.get(ctx, name);
    if (typeof candidate === 'function') {
      return { fn: candidate as (...args: unknown[]) => unknown, owner: ctx };
    }
  }
  if (Array.isArray(scope.$parents)) {
    for (const entry of scope.$parents) {
      const anc =
        typeof entry === 'object' && entry !== null && 'bindingContext' in entry
          ? (entry as XmlAncestorScope).bindingContext
          : entry;
      if (anc && (typeof anc === 'object' || typeof anc === 'function')) {
        const candidate = isObservable(anc) ? anc.get(name) : Reflect.get(anc, name);
        if (typeof candidate === 'function') {
          return { fn: candidate as (...args: unknown[]) => unknown, owner: anc };
        }
      }
    }
  }
  if (scope.codeBehind) {
    const cbFn = Reflect.get(scope.codeBehind, name);
    if (typeof cbFn === 'function') {
      return { fn: cbFn as (...args: unknown[]) => unknown, owner: scope.codeBehind };
    }
  }
  return null;
}

export function invokeAttributeHandler(
  rawAttrValue: string,
  scope: MountFrameScope,
  el: NsXmlElement | null,
  eventArg: unknown,
): unknown {
  const spec = parseBindingAttribute(rawAttrValue);
  const evalScope = resolveEvalScope(scope, el, undefined, eventArg);

  if (spec.kind === 'expression') {
    if (isCallLikeExpression(spec.expression)) {
      return evaluateBindingExpression(spec.expression, evalScope);
    }
    const fn = evaluateBindingExpression(spec.expression, evalScope);
    if (typeof fn === 'function') {
      return (fn as (...args: unknown[]) => unknown).call(evalScope.bindingContext, eventArg);
    }
    return undefined;
  }

  if (spec.kind === 'literal') {
    const trimmed = spec.value.trim();
    if (!trimmed) return undefined;
    if (isCallLikeExpression(trimmed)) {
      return evaluateBindingExpression(trimmed, evalScope);
    }
    const resolved = resolveMethodByName(trimmed, evalScope);
    if (resolved) return resolved.fn.call(resolved.owner, eventArg);
  }
  return undefined;
}

export function createEventHandler(
  el: NsXmlElement,
  rawAttrValue: string,
  scope: MountFrameScope,
): NsXmlEventListener {
  return (eventArg: NsXmlEventData) => {
    invokeAttributeHandler(rawAttrValue, scope, el, eventArg);
  };
}

export function bindNonSpecialAttributes(
  renderer: XmlRegionRendererHost,
  el: NsXmlElement,
  attrs: Readonly<Record<string, string>>,
  skip: ReadonlySet<string>,
  scope: MountFrameScope,
  updaters: Array<() => void>,
  disposers: Array<() => void>,
): void {
  for (const [attrName, rawVal] of Object.entries(attrs)) {
    if (skip.has(attrName)) continue;
    if (isEventAttribute(attrName)) {
      const eventName = normalizeEventAttrName(attrName);
      const handler = createEventHandler(el, rawVal, scope);
      renderer.addEventListener(el, eventName, handler);
      disposers.push(() => renderer.removeEventListener(el, eventName, handler));
      continue;
    }
    const spec = parseBindingAttribute(rawVal);
    if (spec.kind === 'literal') {
      renderer.setAttribute(el, attrName, spec.value);
    } else {
      const b = bindReactiveValue(spec, el, scope, (val) => {
        renderer.applyResolvedAttribute(el, attrName, val);
      });
      updaters.push(b.update);
      disposers.push(b.dispose);
    }
  }
}
