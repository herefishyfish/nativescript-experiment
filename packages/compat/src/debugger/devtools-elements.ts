/**
 * `@nativescript/core/debugger/devtools-elements`-compatible DOM & CSS inspector
 * implementation: `DOMNode` (`ViewNode` alias), `getNodeById`, `registerInspectorEvents`,
 * `attachDOMInspectorCommandCallbacks`, `attachDOMInspectorEventCallbacks`, and
 * `attachCSSInspectorCommandCallbacks`.
 *
 * Wires `ensureDomNode()`, `domNode`, child-tree notifications, and property-change
 * inspector callbacks cleanly onto `ViewBase` / `Property` prototypes without touching
 * `view.ts` or `properties.ts`.
 *
 * Zero MasonKit dependency; works identically headlessly in Node/Vitest and on Android.
 */

import { PercentLength } from '../core-types.js';
import { Frame } from '../navigation/frame.js';
import {
  CssProperty,
  Property,
  getRegisteredProperties,
  unsetValue,
  type PropertyHost,
} from '../properties.js';
import { ViewBase } from '../view.js';

export interface CSSComputedStyleProperty {
  name: string;
  value: string;
}

export interface InspectorEvents {
  childNodeInserted(parentId: number, lastId: number, node: string | DOMNode | Record<string, unknown>): void;
  childNodeRemoved(parentId: number, nodeId: number): void;
  attributeModified(nodeId: number, attrName: string, attrValue: string): void;
  attributeRemoved(nodeId: number, attrName: string): void;
}

export interface InspectorCommands {
  getDocument(): Record<string, unknown> | undefined;
  removeNode(nodeId: number): void;
  getComputedStylesForNode(nodeId: number): CSSComputedStyleProperty[];
  setAttributeAsText(nodeId: number, text: string, name: string): void;
}

const ELEMENT_NODE_TYPE = 1;
const ROOT_NODE_TYPE = 9;

const PROPERTY_BLACKLIST = new Set<string>([
  'effectivePaddingLeft',
  'effectivePaddingBottom',
  'effectivePaddingRight',
  'effectivePaddingTop',
  'effectiveBorderTopWidth',
  'effectiveBorderRightWidth',
  'effectiveBorderBottomWidth',
  'effectiveBorderLeftWidth',
  'effectiveMinWidth',
  'effectiveMinHeight',
  'effectiveMaxWidth',
  'effectiveMaxHeight',
  'effectiveWidth',
  'effectiveHeight',
  'effectiveMarginLeft',
  'effectiveMarginTop',
  'effectiveMarginRight',
  'effectiveMarginBottom',
  'effectiveRowGap',
  'effectiveColumnGap',
  'nodeName',
  'nodeType',
  'decodeWidth',
  'decodeHeight',
  'ng-reflect-items',
  'domNode',
  'touchListenerIsSet',
  'bindingContext',
  'nativeView',
  'nativeViewProtected',
  'kernelHost',
  'nodeId',
  'parent',
  'isLoaded',
  'defaultVisualState',
  'hasActionBar',
  'accessibilityAnnouncePageEnabled',
]);

const registeredDomNodes = new Map<number, DOMNode>();
const explicitUndefinedProps = new WeakMap<object, Set<string>>();

let inspectorFrontendInstance: InspectorEvents | undefined;
let rootViewProvider: (() => ViewBase | undefined) | null = null;
let hooksInstalled = false;

export function setDevToolsRootViewProvider(provider: (() => ViewBase | undefined) | null): void {
  rootViewProvider = provider;
}

export function getNodeById(id: number): DOMNode | undefined {
  return registeredDomNodes.get(id);
}

export function registerInspectorEvents(inspector: InspectorEvents): void {
  inspectorFrontendInstance = inspector;
}

function notifyInspector(callback: (inspector: InspectorEvents) => void): void {
  if (inspectorFrontendInstance) {
    callback(inspectorFrontendInstance);
  }
}

function valueToString(value: unknown): string {
  if (typeof value === 'undefined' || value === null) {
    return '';
  }
  if (typeof value === 'object' && 'unit' in value) {
    return PercentLength.convertToString(value as any);
  }
  return String(value);
}

function propertyFilter([name, value]: [string, unknown]): boolean {
  if (!name || name[0] === '_') {
    return false;
  }
  if (typeof value === 'function') {
    return false;
  }
  if (value !== null && typeof value === 'object') {
    return false;
  }
  if (PROPERTY_BLACKLIST.has(name)) {
    return false;
  }
  return true;
}

function collectSetProperties(view: ViewBase): Array<[string, unknown]> {
  const result: Array<[string, unknown]> = [];
  const seen = new Set<string>();
  const rec = view as unknown as Record<string, unknown>;

  // 1. Registered `@nativescript/core` Property / CssProperty / CoercibleProperty descriptors
  const explicitUndefs = explicitUndefinedProps.get(view);
  for (const prop of getRegisteredProperties(view)) {
    if (prop.isSet(view)) {
      seen.add(prop.name);
      result.push([prop.name, rec[prop.name]]);
    } else if (explicitUndefs?.has(prop.name)) {
      seen.add(prop.name);
      result.push([prop.name, undefined]);
    }
  }

  // 2. Own enumerable custom attributes assigned directly on the view (e.g. `btn['test_prop'] = ...`)
  for (const key of Object.keys(view)) {
    if (!seen.has(key)) {
      seen.add(key);
      result.push([key, rec[key]]);
    }
  }

  return result;
}

function collectComputedCssValues(view: ViewBase): Array<[string, unknown]> {
  const result: Array<[string, unknown]> = [];
  const rec = view as unknown as Record<string, unknown>;
  for (const prop of getRegisteredProperties(view)) {
    if (prop instanceof CssProperty && prop.isSet(view)) {
      result.push([prop.cssName || prop.name, rec[prop.name]]);
    }
  }
  return result;
}

export class DOMNode {
  nodeId: number;
  nodeType: number;
  nodeName: string;
  localName: string;
  nodeValue = '';
  attributes: string[] = [];
  viewRef: WeakRef<ViewBase> & { get(): ViewBase | undefined };

  constructor(view: ViewBase) {
    const weak = new WeakRef(view) as WeakRef<ViewBase> & { get(): ViewBase | undefined };
    if (typeof weak.get !== 'function') {
      Object.defineProperty(weak, 'get', {
        value: () => weak.deref(),
        configurable: true,
      });
    }
    this.viewRef = weak;
    this.nodeType = view.typeName === 'Frame' ? ROOT_NODE_TYPE : ELEMENT_NODE_TYPE;
    this.nodeId = view._domId;
    this.nodeName = view.typeName;
    this.localName = this.nodeName;

    this.loadAttributes();
    registeredDomNodes.set(this.nodeId, this);
  }

  loadAttributes(): void {
    this.attributes = [];
    const view = this.viewRef.deref();
    if (!view) {
      return;
    }
    collectSetProperties(view)
      .filter(propertyFilter)
      .forEach((pair) => {
        this.attributes.push(pair[0], `${pair[1]}`);
      });
  }

  get children(): DOMNode[] {
    const view = this.viewRef.deref();
    if (!view) {
      return [];
    }
    const res: DOMNode[] = [];
    view.eachChild((child) => {
      const c = child as ViewBase & { ensureDomNode(): void; domNode?: DOMNode };
      c.ensureDomNode();
      if (c.domNode) {
        res.push(c.domNode);
      }
      return true;
    });
    return res;
  }

  onChildAdded(childView: ViewBase): void {
    notifyInspector((ins) => {
      const view = this.viewRef.deref();
      if (!view) {
        return;
      }
      let previousChild: ViewBase | undefined;
      view.eachChild((child) => {
        if (child === childView) {
          return false;
        }
        previousChild = child;
        return true;
      });
      const prevId = previousChild ? previousChild._domId : 0;

      const c = childView as ViewBase & { ensureDomNode(): void; domNode?: DOMNode };
      c.ensureDomNode();
      if (c.domNode) {
        ins.childNodeInserted(this.nodeId, prevId, c.domNode);
      }
    });
  }

  onChildRemoved(view: ViewBase): void {
    notifyInspector((ins) => {
      ins.childNodeRemoved(this.nodeId, view._domId);
    });
  }

  attributeModified(name: string, value: unknown): void {
    notifyInspector((ins) => {
      if (!PROPERTY_BLACKLIST.has(name)) {
        ins.attributeModified(this.nodeId, name, valueToString(value));
      }
    });
  }

  attributeRemoved(name: string): void {
    notifyInspector((ins) => {
      ins.attributeRemoved(this.nodeId, name);
    });
  }

  getComputedProperties(): CSSComputedStyleProperty[] {
    const view = this.viewRef.deref();
    if (!view) {
      return [];
    }
    return collectComputedCssValues(view)
      .filter((pair) => pair[0][0] !== '_')
      .map((pair) => ({
        name: pair[0],
        value: valueToString(pair[1]),
      }));
  }

  dispose(): void {
    registeredDomNodes.delete(this.nodeId);
  }

  toObject(): {
    nodeId: number;
    nodeType: number;
    nodeName: string;
    localName: string;
    nodeValue: string;
    children: ReturnType<DOMNode['toObject']>[];
    attributes: string[];
    backendNodeId: number;
  } {
    return {
      nodeId: this.nodeId,
      nodeType: this.nodeType,
      nodeName: this.nodeName,
      localName: this.localName,
      nodeValue: this.nodeValue,
      children: this.children.map((c) => c.toObject()),
      attributes: this.attributes,
      backendNodeId: 0,
    };
  }
}

export { DOMNode as ViewNode };

function getViewByNodeId(nodeId: number): (ViewBase & { domNode?: DOMNode }) | undefined {
  const node = getNodeById(nodeId);
  if (!node) {
    return undefined;
  }
  return node.viewRef.deref() as (ViewBase & { domNode?: DOMNode }) | undefined;
}

export function getDocument(): Record<string, unknown> | undefined {
  const appRoot = (rootViewProvider?.() ?? Frame.topmost()) as
    | (ViewBase & { ensureDomNode(): void; domNode?: DOMNode })
    | undefined;
  if (!appRoot) {
    return undefined;
  }
  appRoot.ensureDomNode();
  return appRoot.domNode?.toObject();
}

export function getComputedStylesForNode(nodeId: number): CSSComputedStyleProperty[] {
  const view = getViewByNodeId(nodeId);
  if (view?.domNode) {
    return view.domNode.getComputedProperties();
  }
  return [];
}

export function removeNode(nodeId: number): void {
  const view = getViewByNodeId(nodeId);
  if (!view) {
    return;
  }
  const parent = view.parent as unknown as {
    removeChild?: (child: ViewBase) => void;
    content?: ViewBase | null;
  } | null;
  if (!parent) {
    return;
  }
  if (typeof parent.removeChild === 'function') {
    parent.removeChild(view);
  } else if (parent.content === view) {
    parent.content = null;
  }
}

export function setAttributeAsText(nodeId: number, text: string, name: string): void {
  const view = getViewByNodeId(nodeId);
  if (!view) {
    return;
  }
  const rec = view as unknown as Record<string, unknown>;
  const hasOriginalAttribute = Boolean(name && name.trim());

  if (text) {
    const eqIdx = text.indexOf('=');
    if (eqIdx > 0) {
      const attrName = text.slice(0, eqIdx).trim();
      const attrValue = text.slice(eqIdx + 1).replace(/['"]+/g, '');

      if (hasOriginalAttribute && name !== attrName) {
        rec[name] = unsetValue;
        rec[attrName] = attrValue;
      } else {
        rec[hasOriginalAttribute ? name : attrName] = attrValue;
      }
    }
  } else if (hasOriginalAttribute) {
    rec[name] = unsetValue;
  }

  view.domNode?.loadAttributes();
}

/**
 * Install `ensureDomNode()`, `domNode`, child-mutation notifications, and
 * `Property` change/reset inspector notifications on `ViewBase.prototype` and
 * `Property.prototype` (idempotent).
 */
export function ensureDomNodeSupport(): void {
  if (hooksInstalled) {
    return;
  }
  hooksInstalled = true;

  const viewProto = ViewBase.prototype as unknown as {
    domNode?: DOMNode;
    ensureDomNode?: () => void;
    insertChild: (child: ViewBase, atIndex: number) => void;
    removeChild: (child: ViewBase) => void;
  };

  if (typeof viewProto.ensureDomNode !== 'function') {
    viewProto.ensureDomNode = function ensureDomNode(this: ViewBase & { domNode?: DOMNode }): void {
      if (!this.domNode) {
        this.domNode = new DOMNode(this);
      }
    };
  }

  const origInsertChild = viewProto.insertChild;
  viewProto.insertChild = function wrappedInsertChild(
    this: ViewBase & { domNode?: DOMNode },
    child: ViewBase,
    atIndex: number,
  ): void {
    origInsertChild.call(this, child, atIndex);
    if (this.domNode) {
      this.domNode.onChildAdded(child);
    }
  };

  const origRemoveChild = viewProto.removeChild;
  viewProto.removeChild = function wrappedRemoveChild(
    this: ViewBase & { domNode?: DOMNode },
    child: ViewBase,
  ): void {
    const wasChild = this._children.includes(child);
    origRemoveChild.call(this, child);
    if (wasChild && this.domNode) {
      this.domNode.onChildRemoved(child);
    }
  };

  const propProto = Property.prototype as unknown as {
    _commitValue: (target: PropertyHost, boxedValue: unknown, origin?: string) => void;
    nativeValueChange: (owner: PropertyHost, value: unknown) => void;
  };

  const origCommitValue = propProto._commitValue;
  propProto._commitValue = function wrappedCommitValue(
    this: Property<PropertyHost, unknown>,
    target: PropertyHost & { domNode?: DOMNode },
    boxedValue: unknown,
    origin?: string,
  ): void {
    let undefSet = explicitUndefinedProps.get(target);
    if (boxedValue === unsetValue) {
      undefSet?.delete(this.name);
      origCommitValue.call(this, target, boxedValue, origin);
      if (target.domNode) {
        target.domNode.attributeRemoved(this.name);
      }
      return;
    }

    if (boxedValue === undefined) {
      if (!undefSet) {
        undefSet = new Set<string>();
        explicitUndefinedProps.set(target, undefSet);
      }
      undefSet.add(this.name);
      origCommitValue.call(this, target, boxedValue, origin);
      if (target.domNode) {
        target.domNode.attributeModified(this.name, undefined);
      }
      return;
    }

    undefSet?.delete(this.name);
    origCommitValue.call(this, target, boxedValue, origin);
    if (target.domNode) {
      const currentVal = (target as unknown as Record<string, unknown>)[this.name];
      target.domNode.attributeModified(this.name, currentVal);
    }
  };

  const origNativeValueChange = propProto.nativeValueChange;
  propProto.nativeValueChange = function wrappedNativeValueChange(
    this: Property<PropertyHost, unknown>,
    owner: PropertyHost & { domNode?: DOMNode },
    value: unknown,
  ): void {
    origNativeValueChange.call(this, owner, value);
    if (owner.domNode) {
      owner.domNode.attributeModified(this.name, value);
    }
  };
}

// Install hooks immediately when devtools-elements is loaded
ensureDomNodeSupport();

export function attachDOMInspectorEventCallbacks(DOMDomainFrontend: InspectorEvents): void {
  ensureDomNodeSupport();
  registerInspectorEvents(DOMDomainFrontend);

  const originalChildNodeInserted = DOMDomainFrontend.childNodeInserted;
  DOMDomainFrontend.childNodeInserted = (
    parentId: number,
    lastId: number,
    node: string | DOMNode | Record<string, unknown>,
  ): void => {
    const serialized =
      node instanceof DOMNode ? node.toObject() : node;
    originalChildNodeInserted(parentId, lastId, serialized);
  };
}

export function attachDOMInspectorCommandCallbacks(DOMDomainBackend: InspectorCommands): void {
  ensureDomNodeSupport();
  DOMDomainBackend.getDocument = getDocument;
  DOMDomainBackend.removeNode = removeNode;
  DOMDomainBackend.setAttributeAsText = setAttributeAsText;
}

export function attachCSSInspectorCommandCallbacks(CSSDomainBackend: InspectorCommands): void {
  ensureDomNodeSupport();
  CSSDomainBackend.getComputedStylesForNode = getComputedStylesForNode;
}
