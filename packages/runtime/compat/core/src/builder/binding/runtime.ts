/**
 * Runtime Binding Engine: reactive source hop subscriptions, two-way target
 * listeners, parent bindingContext tracking, and `bindingContextProperty`.
 */

import { Observable, type EventData, type PropertyChangeData } from '../../observable.js';
import {
  InheritedProperty,
  getRegisteredProperties,
  unsetValue,
} from '../../properties.js';
import { ViewBase } from '../../view.js';
import { evaluateBindingExpression } from './evaluator.js';
import { rewriteTwoWayExpression } from './parser.js';
import {
  isBlockedPropertyName,
  parsePropertyPath,
  readPathFromSegments,
  readPropertyValue,
  resolveParentView,
  writePathWithSegments,
} from './paths.js';
import {
  bindingConstants,
  emitBindingTraceError,
  getEventOrGestureName,
  isEventOrGesture,
  parentsRegex,
  type BindingOptions,
} from './types.js';

interface HopListenerRecord {
  target: Observable;
  eventName: string;
  handler: (data: PropertyChangeData) => void;
}

export interface ActiveBinding {
  options: BindingOptions;
  sourceProperties: readonly string[];
  sourceIsBindingContext: boolean;
  explicitSource: unknown;
  boundSource: unknown;
  hopListeners: HopListenerRecord[];
  parentContextListeners: Array<{ parent: ViewBase; handler: (data: PropertyChangeData) => void }>;
  targetListeners: HopListenerRecord[];
  boundEventHandler?: ((data: EventData) => void) | undefined;
  loadedHandler?: ((data: EventData) => void) | undefined;
  updating: boolean;
}

export const BINDINGS_MAP = Symbol('ns:bindingsMap');
export const PARENT_BC_HANDLER = Symbol('ns:parentBindingContextHandler');
export const PARENT_BC_HOST = Symbol('ns:parentBindingContextHost');
export const PENDING_PARENT_BC = Symbol('ns:pendingParentBindingContext');

export interface BindingHostInternals {
  [BINDINGS_MAP]?: Map<string, ActiveBinding>;
  [PARENT_BC_HOST]?: ViewBase | undefined;
  [PARENT_BC_HANDLER]?: ((data: PropertyChangeData) => void) | undefined;
  [PENDING_PARENT_BC]?: boolean;
}

export function getHostInternals(target: ViewBase): BindingHostInternals {
  return target as unknown as BindingHostInternals;
}

export function getBindingsMap(target: ViewBase): Map<string, ActiveBinding> {
  const host = getHostInternals(target);
  let map = host[BINDINGS_MAP];
  if (!map) {
    map = new Map<string, ActiveBinding>();
    host[BINDINGS_MAP] = map;
  }
  return map;
}

function isRegisteredViewProperty(target: ViewBase, propName: string): boolean {
  const registered = getRegisteredProperties(target);
  for (let i = 0; i < registered.length; i++) {
    if (registered[i]!.name === propName) {
      return true;
    }
  }
  return false;
}

function clearSourceListeners(target: ViewBase, entry: ActiveBinding): void {
  for (const rec of entry.hopListeners) {
    rec.target.off(rec.eventName, rec.handler);
  }
  entry.hopListeners.length = 0;

  for (const rec of entry.parentContextListeners) {
    rec.parent.off('bindingContextChange', rec.handler);
  }
  entry.parentContextListeners.length = 0;

  if (entry.loadedHandler) {
    target.off(ViewBase.loadedEvent, entry.loadedHandler);
    entry.loadedHandler = undefined;
  }
}

function clearTargetListeners(entry: ActiveBinding): void {
  for (const rec of entry.targetListeners) {
    rec.target.off(rec.eventName, rec.handler);
  }
  entry.targetListeners.length = 0;
}

function detachAllListeners(target: ViewBase, entry: ActiveBinding): void {
  clearSourceListeners(target, entry);
  clearTargetListeners(entry);
}

function applyBindingValue(target: ViewBase, entry: ActiveBinding, nextValue: unknown): void {
  if (entry.updating) {
    return;
  }

  const prop = entry.options.targetProperty;
  if (isEventOrGesture(prop, target)) {
    const eventName = getEventOrGestureName(prop);
    if (entry.boundEventHandler) {
      target.off(eventName, entry.boundEventHandler);
      entry.boundEventHandler = undefined;
    }
    if (typeof nextValue === 'function') {
      const handler = nextValue as (data: EventData) => void;
      entry.boundEventHandler = handler;
      target.on(eventName, handler, target.bindingContext);
    }
    return;
  }

  const valueToApply =
    (nextValue === null || nextValue === undefined) && isRegisteredViewProperty(target, prop)
      ? unsetValue
      : nextValue;

  entry.updating = true;
  try {
    if (
      target instanceof Observable &&
      !isRegisteredViewProperty(target, prop) &&
      !(prop in target)
    ) {
      target.set(prop, valueToApply);
    } else {
      (target as unknown as Record<string, unknown>)[prop] = valueToApply;
    }
  } catch (ex) {
    emitBindingTraceError(`Binding error while setting property ${prop}: ${String(ex)}`);
  } finally {
    entry.updating = false;
  }
}

function attachTargetTwoWayListeners(target: ViewBase, entry: ActiveBinding): void {
  clearTargetListeners(entry);

  if (entry.options.twoWay !== true || isEventOrGesture(entry.options.targetProperty, target)) {
    return;
  }

  const targetProp = entry.options.targetProperty;
  const handleTargetChange = (data: PropertyChangeData): void => {
    if (entry.updating || entry.boundSource === undefined || entry.boundSource === null) {
      return;
    }
    if (data.origin === 'inherited') {
      return;
    }
    if (data.eventName === Observable.propertyChangeEvent && data.propertyName !== targetProp) {
      return;
    }
    if (targetProp === 'bindingContext' && data.value !== target.bindingContext) {
      return;
    }

    let nextValue = data.value;
    if (entry.options.expression) {
      const srcProp = entry.options.sourceProperty ?? '';
      const updateExpr = srcProp
        ? rewriteTwoWayExpression(
            entry.options.expression,
            srcProp,
            bindingConstants.newPropertyValueKey,
          )
        : entry.options.expression;
      const changedModel = Object.create(null) as Record<string, unknown>;
      changedModel[bindingConstants.bindingValueKey] = nextValue;
      changedModel[bindingConstants.newPropertyValueKey] = nextValue;
      if (srcProp && !srcProp.includes('.') && !isBlockedPropertyName(srcProp)) {
        changedModel[srcProp] = nextValue;
      }
      nextValue = evaluateBindingExpression(
        updateExpr,
        entry.boundSource,
        target,
        nextValue,
        true,
        changedModel,
      );
    }

    entry.updating = true;
    try {
      writePathWithSegments(entry.boundSource, entry.sourceProperties, nextValue, target);
    } finally {
      entry.updating = false;
    }
  };

  const specificEvent = `${targetProp}Change`;
  target.on(specificEvent, handleTargetChange);
  entry.targetListeners.push({ target, eventName: specificEvent, handler: handleTargetChange });

  target.on(Observable.propertyChangeEvent, handleTargetChange);
  entry.targetListeners.push({
    target,
    eventName: Observable.propertyChangeEvent,
    handler: handleTargetChange,
  });
}

function scheduleLoadedRebind(target: ViewBase, entry: ActiveBinding): void {
  if (entry.loadedHandler) {
    return;
  }
  const onLoaded = (): void => {
    entry.loadedHandler = undefined;
    const activeSource = entry.sourceIsBindingContext
      ? entry.options.targetProperty === 'bindingContext'
        ? target.parent?.bindingContext
        : target.bindingContext
      : entry.explicitSource;
    if (activeSource !== undefined && activeSource !== null) {
      bindEntryToSource(target, entry, activeSource);
    }
  };
  entry.loadedHandler = onLoaded;
  target.once(ViewBase.loadedEvent, onLoaded);
}

function expressionUsesParent(expr: string | undefined): boolean {
  return Boolean(
    expr &&
      (expr.includes(bindingConstants.parentValueKey) ||
        expr.includes(bindingConstants.parentsValueKey)),
  );
}

function wireExpressionParentListeners(target: ViewBase, entry: ActiveBinding): boolean {
  const expr = entry.options.expression;
  if (!expr || !expressionUsesParent(expr)) {
    return true;
  }

  let allResolved = true;
  const parentsTokens = expr.match(parentsRegex) ?? [];
  const seenParents = new Set<ViewBase>();

  const hookParent = (parentView: ViewBase | null): void => {
    if (!parentView) {
      allResolved = false;
      return;
    }
    if (seenParents.has(parentView)) {
      return;
    }
    seenParents.add(parentView);

    const onParentBcChanged = (): void => {
      if (entry.updating) return;
      bindEntryToSource(target, entry, entry.boundSource);
    };
    parentView.on('bindingContextChange', onParentBcChanged);
    entry.parentContextListeners.push({ parent: parentView, handler: onParentBcChanged });

    const parentCtx = parentView.bindingContext;
    if (parentCtx instanceof Observable) {
      const onParentCtxProp = (): void => {
        if (entry.updating) return;
        evaluateAndApply(target, entry, entry.boundSource);
      };
      parentCtx.on(Observable.propertyChangeEvent, onParentCtxProp);
      entry.hopListeners.push({
        target: parentCtx,
        eventName: Observable.propertyChangeEvent,
        handler: onParentCtxProp,
      });
    }
  };

  let remainingExpr = expr;
  for (const token of parentsTokens) {
    remainingExpr = remainingExpr.replace(token, '');
    hookParent(resolveParentView(target, token).view);
  }
  if (remainingExpr.includes(bindingConstants.parentValueKey)) {
    hookParent(resolveParentView(target, bindingConstants.parentValueKey).view);
  }

  return allResolved;
}

function evaluateAndApply(target: ViewBase, entry: ActiveBinding, source: unknown): void {
  const { options } = entry;
  let value: unknown;

  if (options.compiled) {
    if (typeof options.compiled.evaluate === 'function') {
      value = options.compiled.evaluate(source, target);
    } else if (typeof options.compiled.get === 'function') {
      value = options.compiled.get(source, source);
    }
  } else if (options.expression) {
    value = evaluateBindingExpression(options.expression, source, target, source, false);
  } else {
    const read = readPathFromSegments(source, entry.sourceProperties, target);
    if (!read.found && read.invalidProperty !== undefined) {
      emitBindingTraceError(
        `Property: '${read.invalidProperty}' is invalid or does not exist. SourceProperty: '${options.sourceProperty}'`,
      );
      return;
    }
    value = read.value;
  }

  applyBindingValue(target, entry, value);
}

function wireSourceHops(
  target: ViewBase,
  entry: ActiveBinding,
  startObject: unknown,
  startHopIndex: number,
): void {
  const segments = entry.sourceProperties;
  if (segments.length === 0) {
    if (startObject instanceof Observable && entry.options.expression) {
      const handler = (): void => {
        if (!entry.updating) {
          evaluateAndApply(target, entry, entry.boundSource);
        }
      };
      startObject.on(Observable.propertyChangeEvent, handler);
      entry.hopListeners.push({
        target: startObject,
        eventName: Observable.propertyChangeEvent,
        handler,
      });
    }
    return;
  }

  let current: unknown = startObject;

  for (let i = startHopIndex; i < segments.length; i++) {
    const seg = segments[i]!;
    let currentChanged = false;

    if (seg === bindingConstants.bindingValueKey) {
      currentChanged = true;
    } else if (
      seg === bindingConstants.parentValueKey ||
      seg.startsWith(bindingConstants.parentsValueKey)
    ) {
      const resolved = resolveParentView(target, seg);
      if (resolved.view) {
        const parentView = resolved.view;
        const onParentBcChanged = (): void => {
          if (!entry.updating) {
            bindEntryToSource(target, entry, entry.boundSource);
          }
        };
        parentView.on('bindingContextChange', onParentBcChanged);
        entry.parentContextListeners.push({ parent: parentView, handler: onParentBcChanged });
        current = parentView.bindingContext;
      } else {
        scheduleLoadedRebind(target, entry);
        return;
      }
      currentChanged = true;
    }

    if (current === null || current === undefined) {
      return;
    }

    if (current instanceof Observable) {
      const hopIndex = i;
      const expectedProp = seg;
      const isWildcardValueHop =
        expectedProp === bindingConstants.bindingValueKey && hopIndex === segments.length - 1;
      const shouldListen = !currentChanged || isWildcardValueHop;

      if (shouldListen) {
        const hopHandler = (data: PropertyChangeData): void => {
          if (entry.updating) return;
          if (
            !isWildcardValueHop &&
            !entry.options.expression &&
            data.propertyName !== expectedProp
          ) {
            return;
          }
          if (
            !isWildcardValueHop &&
            entry.options.expression &&
            hopIndex > 0 &&
            data.propertyName !== expectedProp
          ) {
            return;
          }

          if (entry.options.expression) {
            if (hopIndex < segments.length - 1 && data.propertyName === expectedProp) {
              bindEntryToSource(target, entry, entry.boundSource);
              return;
            }
            evaluateAndApply(target, entry, entry.boundSource);
            return;
          }

          if (hopIndex === segments.length - 1) {
            applyBindingValue(target, entry, data.value);
            return;
          }

          const tailSegments = segments.slice(hopIndex + 1);
          const read = readPathFromSegments(data.value, tailSegments, target);
          applyBindingValue(target, entry, read.value);

          clearSourceListeners(target, entry);
          wireSourceHops(target, entry, entry.boundSource, 0);
        };

        current.on(Observable.propertyChangeEvent, hopHandler);
        entry.hopListeners.push({
          target: current,
          eventName: Observable.propertyChangeEvent,
          handler: hopHandler,
        });

        if (current._isViewBase && !isWildcardValueHop && expectedProp) {
          const changeEvent = `${expectedProp}Change`;
          current.on(changeEvent, hopHandler);
          entry.hopListeners.push({
            target: current,
            eventName: changeEvent,
            handler: hopHandler,
          });
        }
      }
    }

    if (!currentChanged && i < segments.length - 1) {
      current = readPropertyValue(current, seg).value;
    }
  }
}

export function bindEntryToSource(
  target: ViewBase,
  entry: ActiveBinding,
  source: unknown,
): void {
  clearSourceListeners(target, entry);
  entry.boundSource = source;

  if (source === undefined || source === null) {
    if (!entry.sourceIsBindingContext) {
      evaluateAndApply(target, entry, source);
    }
    return;
  }

  const parentsReady = wireExpressionParentListeners(target, entry);
  if (parentsReady) {
    evaluateAndApply(target, entry, source);
  } else {
    scheduleLoadedRebind(target, entry);
  }

  wireSourceHops(target, entry, source, 0);
}

function clearEntryBinding(target: ViewBase, entry: ActiveBinding): void {
  clearSourceListeners(target, entry);
  entry.boundSource = undefined;
  applyBindingValue(target, entry, undefined);
}

export function attachParentBindingContextListener(target: ViewBase): void {
  const host = getHostInternals(target);
  const prevParent = host[PARENT_BC_HOST];
  const prevHandler = host[PARENT_BC_HANDLER];
  if (prevParent && prevHandler) {
    prevParent.off('bindingContextChange', prevHandler);
    host[PARENT_BC_HOST] = undefined;
    host[PARENT_BC_HANDLER] = undefined;
  }

  const parent = target.parent;
  if (!parent) {
    host[PENDING_PARENT_BC] = true;
    return;
  }

  host[PENDING_PARENT_BC] = false;
  const handler = (data: PropertyChangeData): void => {
    if (data.value !== parent.bindingContext) return;
    const map = getBindingsMap(target);
    const bcEntry = map.get('bindingContext');
    if (bcEntry && bcEntry.sourceIsBindingContext) {
      const nextCtx = parent.bindingContext;
      if (nextCtx === undefined || nextCtx === null) {
        clearEntryBinding(target, bcEntry);
      } else {
        bindEntryToSource(target, bcEntry, nextCtx);
      }
    }
  };

  host[PARENT_BC_HOST] = parent;
  host[PARENT_BC_HANDLER] = handler;
  parent.on('bindingContextChange', handler);
}

export function detachParentBindingContextListener(target: ViewBase): void {
  const host = getHostInternals(target);
  const prevParent = host[PARENT_BC_HOST];
  const prevHandler = host[PARENT_BC_HANDLER];
  if (prevParent && prevHandler) {
    prevParent.off('bindingContextChange', prevHandler);
  }
  host[PARENT_BC_HOST] = undefined;
  host[PARENT_BC_HANDLER] = undefined;
  host[PENDING_PARENT_BC] = false;
}

export function bindViewProperty(
  target: ViewBase,
  options: BindingOptions,
  hasExplicitSource: boolean,
  source?: unknown,
): void {
  const targetProperty = options.targetProperty;
  unbindViewProperty(target, targetProperty);

  const map = getBindingsMap(target);
  const sourceIsBindingContext = !hasExplicitSource || source === undefined;
  const entry: ActiveBinding = {
    options,
    sourceProperties: parsePropertyPath(options.sourceProperty),
    sourceIsBindingContext,
    explicitSource: source,
    boundSource: undefined,
    hopListeners: [],
    parentContextListeners: [],
    targetListeners: [],
    updating: false,
  };
  map.set(targetProperty, entry);

  attachTargetTwoWayListeners(target, entry);

  let activeSource: unknown;
  if (sourceIsBindingContext) {
    if (targetProperty === 'bindingContext') {
      attachParentBindingContextListener(target);
      activeSource = target.parent ? target.parent.bindingContext : target.bindingContext;
    } else {
      activeSource = target.bindingContext;
    }
  } else {
    activeSource = source;
  }

  bindEntryToSource(target, entry, activeSource);
}

export function unbindViewProperty(target: ViewBase, property: string): void {
  const map = getHostInternals(target)[BINDINGS_MAP];
  if (!map) return;
  const entry = map.get(property);
  if (!entry) return;
  detachAllListeners(target, entry);
  if (entry.boundEventHandler && isEventOrGesture(property, target)) {
    target.off(getEventOrGestureName(property), entry.boundEventHandler);
  }
  if (entry.sourceIsBindingContext && property === 'bindingContext') {
    detachParentBindingContextListener(target);
  }
  map.delete(property);
}

function updateBindingsForContext(target: ViewBase, newContext: unknown): void {
  const host = getHostInternals(target);
  const map = host[BINDINGS_MAP];
  if (!map || map.size === 0) return;

  const bcEntry = map.get('bindingContext');
  if (bcEntry && bcEntry.sourceIsBindingContext && host[PENDING_PARENT_BC] && target.parent) {
    attachParentBindingContextListener(target);
    const parentCtx = target.parent.bindingContext;
    if (parentCtx !== undefined && parentCtx !== null) {
      bindEntryToSource(target, bcEntry, parentCtx);
      return;
    }
  }

  for (const entry of map.values()) {
    if (!entry.sourceIsBindingContext) continue;
    if (entry.options.targetProperty === 'bindingContext') continue;
    if (target.bindingContext !== newContext) return;
    if (newContext === undefined || newContext === null) {
      clearEntryBinding(target, entry);
    } else {
      bindEntryToSource(target, entry, newContext);
    }
  }
}

export const bindingContextProperty = new InheritedProperty<ViewBase, unknown>({
  name: 'bindingContext',
  defaultValue: undefined,
  valueChanged(target, _oldValue, newValue) {
    updateBindingsForContext(target, newValue);
  },
});
