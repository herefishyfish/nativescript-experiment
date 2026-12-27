import {
  NODE_ID_NULL,
  WidgetOpcode,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  FORMATTED_STRING_PROP_ID,
  encodeFormattedSpans,
  type FormattedSpanInput,
} from '@ns-experiment/core';
import {
  MASON_VIEW_STYLE_PROPS,
  applyPropToKernel,
  collectStyleEntries,
  forwardHeadlessGridTemplate,
  normalizeStyleKey,
  resetSingleStyleProp,
} from '@ns-experiment/host';
import type { App, Renderer, RendererOptions } from '@vue/runtime-core';
import { convertLegacyGridTracks, formatLegacyGridPlacement } from './legacy.js';

export type NsVueEventListener = (...args: unknown[]) => unknown;

export interface NsVueClassList {
  add(...tokens: string[]): void;
  remove(...tokens: string[]): void;
  contains(token: string): boolean;
  toggle(token: string, force?: boolean): boolean;
}

export interface NsVueNode {
  id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly kind: 'element' | 'text' | 'comment';
  readonly backendId?: number;
  parent: NsVueElement | null;
  text: string;
  destroyed?: boolean;
}

export interface NsVueElement extends NsVueNode {
  readonly kind: 'element';
  readonly children: NsVueNode[];
  readonly props: Record<string, unknown>;
  readonly listeners: Record<string, NsVueEventListener>;
  readonly classes: Set<string>;
  readonly scopeIds: Set<string>;
  idAttr: string | null;
  appliedCssProps: Map<string, string>;
  readonly classList: NsVueClassList;
  readonly style: Record<string, unknown>;
  /** Internal Vue `<Transition>` class tracking set. */
  _vtc?: Set<string> | undefined;
}

export interface NsVueElementInternal extends NsVueElement {
  _propClasses?: Set<string>;
  _imperativeClasses?: Set<string>;
  _classList?: NsVueClassList;
  _style?: Record<string, unknown>;
  _styleBacking?: Record<string, unknown>;
}

export interface NsVueViewport {
  readonly width: number;
  readonly height: number;
}

export interface NsVueRendererConfig {
  backend?: LayoutBackendSpec | undefined;
  customTags?: Readonly<Record<string, number>> | undefined;
  onMutate?: (() => void) | undefined;
  onNodeClickableChange?: ((nodeId: NodeId, clickable: boolean) => void) | undefined;
}

export interface NsVueAppOptions extends NsVueRendererConfig {
  viewport?: NsVueViewport | undefined;
  rootProps?: Record<string, unknown> | undefined;
  props?: Record<string, unknown> | undefined;
  autoFlush?: boolean | undefined;
  onFlush?: ((drained: number) => void) | undefined;
  onAfterFlush?: ((drained: number) => void) | undefined;
  rootElement?: NsVueElement | undefined;
  ops?: NsVueRendererOptions | undefined;
  configureApp?: ((app: App<NsVueElement>) => void) | undefined;
  registerBuiltins?: boolean | undefined;
}

export interface NsVueApp {
  readonly app: App<NsVueElement>;
  readonly root: NsVueElement;
  readonly renderer: Renderer<NsVueElement>;
  readonly ops: NsVueRendererOptions;
  readonly lastFlushMs: number;
  readonly lastFlushUs: number;
  readonly lastFlushed: number;
  readonly totalFlushed: number;
  readonly flushCount: number;
  readonly activeNodeCount: number;
  mount(viewport?: NsVueViewport): number;
  unmount(): number;
  flush(viewport?: NsVueViewport): number;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
}

export interface NsVueRendererOptions extends RendererOptions<NsVueNode, NsVueElement> {
  createElement(
    type: string,
    namespace?: 'svg' | 'mathml' | undefined,
    isCustomizedBuiltIn?: string,
    vnodeProps?: Record<string, unknown> | null,
  ): NsVueElement;
  createText(text: string): NsVueNode;
  createTextNode(text: string): NsVueNode;
  createComment(text: string): NsVueNode;
  setText(node: NsVueNode, text: string): void;
  setElementText(el: NsVueElement, text: string): void;
  insert(child: NsVueNode, parent: NsVueElement, anchor?: NsVueNode | null): void;
  insertNode(parent: NsVueElement, child: NsVueNode, anchor?: NsVueNode | null): void;
  remove(child: NsVueNode): void;
  removeNode(parent: NsVueElement, child: NsVueNode): void;
  parentNode(node: NsVueNode): NsVueElement | null;
  nextSibling(node: NsVueNode): NsVueNode | null;
  patchProp(el: NsVueElement, key: string, prevValue: unknown, nextValue: unknown): void;
  setProp(el: NsVueElement, key: string, value: unknown): void;
  setScopeId(el: NsVueElement, id: string): void;
  querySelector(selector: string): NsVueElement | null;
  setRootElement(root: NsVueElement | null): void;
  setOnMutate(hook: (() => void) | undefined): void;
  reapplyStyles(root?: NsVueElement): void;
  mount(root: NsVueElement, viewport?: NsVueViewport): number;
  flush(): number;
  dispose(): void;
  getNodeById(nodeId: NodeId): NsVueNode | undefined;
  getActiveNodeCount(): number;
  flushClickableChanges(): void;
  dispatchNodeEvent(nodeId: NodeId, eventName: string, event?: unknown): boolean;
}

export function isEventPropKey(key: string): boolean {
  if (key.length <= 2 || !key.startsWith('on')) return false;
  const code = key.charCodeAt(2);
  return code >= 65 && code <= 90;
}

function normalizeEventName(raw: string): string {
  if (raw.includes(':')) {
    const colon = raw.indexOf(':');
    const prefix = raw.slice(0, colon).replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
    return `${prefix}:${raw.slice(colon + 1)}`;
  }
  return raw.replace(/-([a-z])/g, (_m, c: string) => c.toUpperCase());
}

function toEventName(key: string): string {
  return normalizeEventName(key[2]!.toLowerCase() + key.slice(3));
}

export function parseClassTokens(value: unknown, out: Set<string>): void {
  if (!value) return;
  if (typeof value === 'string') {
    for (const tok of value.split(/\s+/)) {
      if (tok) out.add(tok);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) parseClassTokens(item, out);
    return;
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v) {
        for (const tok of k.split(/\s+/)) {
          if (tok) out.add(tok);
        }
      }
    }
  }
}

export function syncMergedClasses(el: NsVueElementInternal): void {
  el.classes.clear();
  if (el._propClasses) {
    for (const cls of el._propClasses) el.classes.add(cls);
  }
  if (el._imperativeClasses) {
    for (const cls of el._imperativeClasses) el.classes.add(cls);
  }
  if (el._vtc) {
    for (const cls of el._vtc) el.classes.add(cls);
  }
}

/** Dispatches a named host event (e.g. `'tap'`, `'textChange'`) to listeners registered on `el`. */
export function dispatchNsVueEvent(
  el: NsVueElement,
  eventName: string,
  ...args: unknown[]
): boolean {
  const normalized = normalizeEventName(eventName);
  const primary = el.listeners[normalized] ?? el.listeners[eventName];
  const fallback =
    normalized === 'tap'
      ? el.listeners['click']
      : normalized === 'click'
        ? el.listeners['tap']
        : normalized === 'textChange'
          ? el.listeners['input']
          : normalized === 'input'
            ? el.listeners['textChange']
            : undefined;

  let handled = false;
  if (primary) {
    primary(...args);
    handled = true;
  }
  if (fallback && fallback !== primary) {
    fallback(...args);
    handled = true;
  }
  return handled;
}

export function hasExplicitPosition(el: NsVueElementInternal): boolean {
  if (el.props['position'] !== undefined && el.props['position'] !== null) return true;
  if (el._styleBacking?.['position'] !== undefined) return true;
  const style = el.props['style'];
  return style !== undefined && style !== null && collectStyleEntries(style).has('position');
}

export function collectExplicitInlineKeys(el: NsVueElementInternal): Set<string> {
  const keys = new Set<string>();
  for (const [k, v] of Object.entries(el.props)) {
    if (v === undefined || v === null) continue;
    if (
      k === 'class' ||
      k === 'id' ||
      k === 'style' ||
      k === 'backend' ||
      k.startsWith('data-v-') ||
      isEventPropKey(k)
    ) {
      continue;
    }
    keys.add(normalizeStyleKey(k));
  }
  const styleVal = el.props['style'];
  if (styleVal !== undefined && styleVal !== null) {
    for (const sk of collectStyleEntries(styleVal).keys()) keys.add(sk);
  }
  if (el._styleBacking) {
    for (const [sk, sv] of Object.entries(el._styleBacking)) {
      if (sv !== undefined && sv !== null && sv !== '') keys.add(sk);
    }
  }
  return keys;
}

export function isConnectedToRoot(el: NsVueElement, root: NsVueElement | null): boolean {
  if (!root || root.destroyed) return false;
  let cur: NsVueElement | null = el;
  while (cur) {
    if (cur === root) return true;
    cur = cur.parent;
  }
  return false;
}

export function applyVueProp(
  kernel: Kernel,
  el: NsVueElement,
  key: string,
  value: unknown,
  syncClickable: (node: NsVueElement) => void,
  prevValue?: unknown,
): void {
  if (el.id === NODE_ID_NULL || el.destroyed || key === 'backend') return;

  if (key === 'style') {
    const nextMap = collectStyleEntries(value);
    let prevMap: Map<string, unknown> | null = null;
    if (prevValue) {
      prevMap = collectStyleEntries(prevValue);
      for (const prevKey of prevMap.keys()) {
        if (!nextMap.has(prevKey)) {
          const cssFallback = el.appliedCssProps.get(prevKey);
          if (cssFallback !== undefined) {
            applyVueProp(kernel, el, prevKey, cssFallback, syncClickable);
          } else {
            resetSingleStyleProp(kernel, el.id, el.opcode, prevKey);
          }
        }
      }
    }
    for (const [sk, sv] of nextMap) {
      if (!prevMap || !Object.is(prevMap.get(sk), sv)) {
        applyVueProp(kernel, el, sk, sv, syncClickable);
      }
    }
    return;
  }

  if (isEventPropKey(key) || key === 'tap') {
    const eventName = key === 'tap' ? 'tap' : toEventName(key);
    if (typeof value === 'function') {
      el.listeners[eventName] = value as NsVueEventListener;
    } else if (Array.isArray(value)) {
      const fns = value.filter((fn): fn is NsVueEventListener => typeof fn === 'function');
      if (fns.length > 0) {
        el.listeners[eventName] = (...args: unknown[]) => {
          for (const fn of fns) fn(...args);
        };
      } else {
        delete el.listeners[eventName];
      }
    } else {
      delete el.listeners[eventName];
    }
    if (eventName === 'tap' || eventName === 'click') syncClickable(el);
    return;
  }

  const norm = normalizeStyleKey(key);
  if (norm === 'modelValue') return;

  if (norm === 'formattedText' && el.opcode === WidgetOpcode.TEXT) {
    const encoded =
      typeof value === 'string'
        ? value
        : Array.isArray(value)
          ? encodeFormattedSpans(value as readonly FormattedSpanInput[])
          : '[]';
    setWidgetStringProp(kernel, el.id, WidgetOpcode.TEXT, FORMATTED_STRING_PROP_ID, encoded);
    return;
  }

  if (value === undefined || value === null) {
    const cssFallback = el.appliedCssProps.get(norm);
    if (cssFallback !== undefined) {
      applyVueProp(kernel, el, norm, cssFallback, syncClickable);
    } else {
      resetSingleStyleProp(kernel, el.id, el.opcode, norm);
    }
    return;
  }

  if (norm === 'columns') {
    const str = convertLegacyGridTracks(value);
    if (str) {
      forwardHeadlessGridTemplate(kernel, el.id, str);
      setWidgetStringProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_COLUMNS, str);
    }
    return;
  }
  if (norm === 'rows') {
    const str = convertLegacyGridTracks(value);
    if (str) {
      setWidgetStringProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_TEMPLATE_ROWS, str);
    }
    return;
  }
  if (norm === 'row' || norm === 'rowSpan') {
    const placement = formatLegacyGridPlacement(el.props['row'], el.props['rowSpan'] ?? el.props['row-span']);
    if (placement) {
      setWidgetStringProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_ROW, placement);
    }
    return;
  }
  if (norm === 'col' || norm === 'column' || norm === 'colSpan' || norm === 'columnSpan') {
    const placement = formatLegacyGridPlacement(
      el.props['col'] ?? el.props['column'],
      el.props['colSpan'] ?? el.props['col-span'] ?? el.props['columnSpan'] ?? el.props['column-span'],
    );
    if (placement) {
      setWidgetStringProp(kernel, el.id, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.GRID_COLUMN, placement);
    }
    return;
  }

  applyPropToKernel(kernel, el.id, el.opcode, norm, value, {
    onTextChange: (nextText) => {
      el.text = nextText;
    },
  });
}

export function createElementClassList(
  el: NsVueElementInternal,
  onDirty: (target: NsVueElementInternal) => void,
): NsVueClassList {
  const classList: NsVueClassList = {
    add(...tokens: string[]) {
      let dirty = false;
      const imp = (el._imperativeClasses ??= new Set<string>());
      for (const raw of tokens) {
        for (const tok of raw.split(/\s+/)) {
          if (!tok) continue;
          imp.add(tok);
          if (!el.classes.has(tok)) {
            el.classes.add(tok);
            dirty = true;
          }
        }
      }
      if (dirty) onDirty(el);
    },
    remove(...tokens: string[]) {
      let dirty = false;
      for (const raw of tokens) {
        for (const tok of raw.split(/\s+/)) {
          if (!tok) continue;
          el._imperativeClasses?.delete(tok);
          el._propClasses?.delete(tok);
          if (el.classes.delete(tok)) dirty = true;
        }
      }
      if (dirty) onDirty(el);
    },
    contains: (token: string) => el.classes.has(token),
    toggle(token: string, force?: boolean) {
      const shouldAdd = force !== undefined ? force : !el.classes.has(token);
      if (shouldAdd) classList.add(token);
      else classList.remove(token);
      return shouldAdd;
    },
  };
  return classList;
}

export function createElementStyleProxy(
  kernel: Kernel,
  el: NsVueElementInternal,
  syncClickable: (node: NsVueElement) => void,
  notifyMutate: () => void,
): Record<string, unknown> {
  const backing = (el._styleBacking ??= {});
  return new Proxy(backing, {
    get(target, prop) {
      if (typeof prop !== 'string') return Reflect.get(target, prop);
      const norm = normalizeStyleKey(prop);
      return target[norm] !== undefined ? target[norm] : (el.appliedCssProps.get(norm) ?? '');
    },
    set(target, prop, val) {
      if (typeof prop !== 'string') return Reflect.set(target, prop, val);
      const norm = normalizeStyleKey(prop);
      if (val === '' || val === null || val === undefined) {
        delete target[norm];
        const cssVal = el.appliedCssProps.get(norm);
        if (cssVal !== undefined) applyVueProp(kernel, el, norm, cssVal, syncClickable);
        else resetSingleStyleProp(kernel, el.id, el.opcode, norm);
      } else {
        target[norm] = val;
        applyVueProp(kernel, el, norm, val, syncClickable);
      }
      notifyMutate();
      return true;
    },
  });
}
