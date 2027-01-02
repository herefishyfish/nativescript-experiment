/**
 * W3C ARIA (`role`, `aria-*`) and `tabIndex` support for Mason and NativeScript `View`s.
 *
 * Maps standard W3C accessibility attributes cleanly onto NativeScript `View` properties
 * (`accessible`, `accessibilityRole`, `accessibilityLabel`, `accessibilityHint`,
 * `accessibilityHidden`, `accessibilityState`, `accessibilityLiveRegion`,
 * `accessibilityValue`, `isEnabled`) across Android, WinUI 3, Linux GTK4, and headless hosts.
 */

import { AccessibilityRole } from '../core-types.js';
import { mapAriaAttrToBatchProp } from '@ns-experiment/layout-mason/batch-protocol';
import { unsetValue } from '../properties.js';
import type { ViewBase } from '../view/view-base.js';
import type { View } from '../view/view.js';

export type MasonAriaBatchSink = (view: ViewBase, propId: number, value: string) => boolean;
let masonAriaBatchSink: MasonAriaBatchSink | null = null;

/** @internal Wire `mason.ts` batch ARIA sink so `OP_SET_ARIA` coalesces into active frame batches. */
export function registerMasonAriaBatchSink(sink: MasonAriaBatchSink | null): void {
  masonAriaBatchSink = sink;
}

/** Mapping from camelCase DOM ARIA property names to standard HTML attribute names. */
export const ARIA_ATTRIBUTES = {
  role: 'role',
  ariaAtomic: 'aria-atomic',
  ariaBusy: 'aria-busy',
  ariaChecked: 'aria-checked',
  ariaDescribedBy: 'aria-describedby',
  ariaDescription: 'aria-description',
  ariaDisabled: 'aria-disabled',
  ariaExpanded: 'aria-expanded',
  ariaHasPopup: 'aria-haspopup',
  ariaHidden: 'aria-hidden',
  ariaInvalid: 'aria-invalid',
  ariaKeyShortcuts: 'aria-keyshortcuts',
  ariaLabel: 'aria-label',
  ariaLabelledBy: 'aria-labelledby',
  ariaLevel: 'aria-level',
  ariaLive: 'aria-live',
  ariaModal: 'aria-modal',
  ariaMultiSelectable: 'aria-multiselectable',
  ariaOrientation: 'aria-orientation',
  ariaPosInSet: 'aria-posinset',
  ariaPressed: 'aria-pressed',
  ariaReadOnly: 'aria-readonly',
  ariaRequired: 'aria-required',
  ariaRoleDescription: 'aria-roledescription',
  ariaSelected: 'aria-selected',
  ariaSetSize: 'aria-setsize',
  ariaValueMax: 'aria-valuemax',
  ariaValueMin: 'aria-valuemin',
  ariaValueNow: 'aria-valuenow',
  ariaValueText: 'aria-valuetext',
} as const;

export type AriaPropertyName = keyof typeof ARIA_ATTRIBUTES;
export type AriaAttributeName = (typeof ARIA_ATTRIBUTES)[AriaPropertyName];

/** Additional camelCase aliases accepted by frameworks (e.g. DOM `ariaLabelledby`). */
const ARIA_PROPERTY_ALIASES: Readonly<Record<string, AriaAttributeName>> = {
  ariaLabelledby: 'aria-labelledby',
  ariaDescribedby: 'aria-describedby',
  ariaValuenow: 'aria-valuenow',
  ariaValuemin: 'aria-valuemin',
  ariaValuemax: 'aria-valuemax',
  ariaValuetext: 'aria-valuetext',
  ariaReadonly: 'aria-readonly',
  ariaMultiselectable: 'aria-multiselectable',
  ariaHaspopup: 'aria-haspopup',
  ariaPosinset: 'aria-posinset',
  ariaSetsize: 'aria-setsize',
  ariaRoledescription: 'aria-roledescription',
  ariaKeyshortcuts: 'aria-keyshortcuts',
};

/** W3C ARIA `role` to NativeScript `AccessibilityRole` mapping. */
export const ARIA_ROLE_MAP: Readonly<Record<string, string>> = Object.freeze({
  button: AccessibilityRole.Button,
  checkbox: AccessibilityRole.Checkbox,
  heading: AccessibilityRole.Header,
  header: AccessibilityRole.Header,
  image: AccessibilityRole.Image,
  img: AccessibilityRole.Image,
  link: AccessibilityRole.Link,
  menuitem: AccessibilityRole.Button,
  menuitemcheckbox: AccessibilityRole.Checkbox,
  menuitemradio: AccessibilityRole.RadioButton,
  none: AccessibilityRole.None,
  presentation: AccessibilityRole.None,
  progressbar: AccessibilityRole.ProgressBar,
  radio: AccessibilityRole.RadioButton,
  searchbox: AccessibilityRole.Search,
  slider: AccessibilityRole.Adjustable,
  spinbutton: AccessibilityRole.SpinButton,
  summary: AccessibilityRole.Summary,
  switch: AccessibilityRole.Switch,
  tab: AccessibilityRole.Tab,
  text: AccessibilityRole.StaticText,
  statictext: AccessibilityRole.StaticText,
});

const RANGE_ROLES = new Set(['meter', 'progressbar', 'scrollbar', 'slider']);

export interface AriaAttributesMixin {
  role: string | null;
  ariaAtomic: string | null;
  ariaBusy: string | null;
  ariaChecked: string | null;
  ariaDescribedBy: string | null;
  ariaDescription: string | null;
  ariaDisabled: string | null;
  ariaExpanded: string | null;
  ariaHasPopup: string | null;
  ariaHidden: string | null;
  ariaInvalid: string | null;
  ariaKeyShortcuts: string | null;
  ariaLabel: string | null;
  ariaLabelledBy: string | null;
  ariaLevel: string | null;
  ariaLive: string | null;
  ariaModal: string | null;
  ariaMultiSelectable: string | null;
  ariaOrientation: string | null;
  ariaPosInSet: string | null;
  ariaPressed: string | null;
  ariaReadOnly: string | null;
  ariaRequired: string | null;
  ariaRoleDescription: string | null;
  ariaSelected: string | null;
  ariaSetSize: string | null;
  ariaValueMax: string | null;
  ariaValueMin: string | null;
  ariaValueNow: string | null;
  ariaValueText: string | null;
  tabIndex: number | null;
}

interface AriaState {
  values: Record<string, string>;
  writtenCore: Set<string>;
  disabledByAria: boolean;
  tabIndex: number | null;
}

const ariaStates = new WeakMap<ViewBase, AriaState>();

function getOrCreateAriaState(view: ViewBase): AriaState {
  let state = ariaStates.get(view);
  if (!state) {
    state = {
      values: Object.create(null) as Record<string, string>,
      writtenCore: new Set<string>(),
      disabledByAria: false,
      tabIndex: null,
    };
    ariaStates.set(view, state);
  }
  return state;
}

function normalizeAriaValue(value: unknown): string | undefined {
  if (value === undefined || value === null || value === unsetValue) {
    return undefined;
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  const str = String(value).trim();
  return str.length > 0 ? str : undefined;
}

function normalizeAttributeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === 'role' || trimmed.startsWith('aria-')) {
    return trimmed.toLowerCase();
  }
  if (trimmed in ARIA_ATTRIBUTES) {
    return ARIA_ATTRIBUTES[trimmed as AriaPropertyName];
  }
  if (trimmed in ARIA_PROPERTY_ALIASES) {
    return ARIA_PROPERTY_ALIASES[trimmed]!;
  }
  return trimmed.toLowerCase();
}

function findRootView(view: ViewBase): ViewBase {
  let cur: ViewBase = view;
  while (cur.parent) {
    cur = cur.parent;
  }
  return cur;
}

function findViewByIdInTree(root: ViewBase, id: string): ViewBase | null {
  if (root.id === id) return root;
  const children = root._children;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child) continue;
    const found = findViewByIdInTree(child, id);
    if (found) return found;
  }
  return null;
}

function extractReadableText(node: ViewBase): string {
  const rec = node as unknown as Record<string, unknown>;
  const ariaLbl = ariaStates.get(node)?.values['aria-label'];
  if (ariaLbl) return ariaLbl;
  if (typeof rec['text'] === 'string' && rec['text'].trim()) {
    return rec['text'].trim();
  }
  if (typeof rec['accessibilityLabel'] === 'string' && rec['accessibilityLabel'].trim()) {
    return rec['accessibilityLabel'].trim();
  }
  const parts: string[] = [];
  for (let i = 0; i < node._children.length; i++) {
    const child = node._children[i];
    if (!child) continue;
    const txt = extractReadableText(child);
    if (txt) parts.push(txt);
  }
  return parts.join(' ').trim();
}

function resolveIdRefText(view: ViewBase, idList: string | undefined): string | undefined {
  if (!idList) return undefined;
  const ids = idList.trim().split(/\s+/).filter(Boolean);
  if (ids.length === 0) return undefined;
  const root = findRootView(view);
  const parts: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    const target = findViewByIdInTree(root, ids[i]!);
    if (target) {
      const txt = extractReadableText(target);
      if (txt) parts.push(txt);
    }
  }
  return parts.length > 0 ? parts.join(' ') : undefined;
}

function writeCoreProp(view: ViewBase, state: AriaState, prop: string, value: unknown): void {
  if (value === undefined && !state.writtenCore.has(prop)) {
    return;
  }
  const rec = view as unknown as Record<string, unknown>;
  if (value === undefined) {
    state.writtenCore.delete(prop);
    rec[prop] = undefined;
  } else {
    state.writtenCore.add(prop);
    rec[prop] = value;
  }
}

function parseFiniteNumber(raw: string | undefined): number | undefined {
  if (raw === undefined || raw === '') return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function forwardAriaToNativeBridges(view: ViewBase, attr: string, value: string): void {
  const propId = mapAriaAttrToBatchProp(attr);
  if (propId !== 0 && masonAriaBatchSink && masonAriaBatchSink(view, propId, value)) {
    return;
  }
  const g = globalThis as Record<string, any>;
  const nodeId = (view as unknown as { nodeId?: number; _sabNodeId?: number }).nodeId || 0;
  if (nodeId > 0) {
    if (propId !== 0) {
      try {
        g['NativeScript']?.Experiment?.Mason?.NsMasonBatchWinUIBackend?.SetAria?.(nodeId, propId, value);
      } catch {
        // Optional native hook
      }
    }
    try {
      g['__nsMasonLinux']?.setAria?.(nodeId, attr, value);
    } catch {
      // Optional native hook
    }
  }
  const v = view as unknown as View & { _syncAndroidAccessibilityDelegate?: () => void };
  if (view._hasNativeView && typeof v._syncAndroidAccessibilityDelegate === 'function') {
    try {
      v._syncAndroidAccessibilityDelegate();
    } catch {
      // Ignore in headless/mock contexts
    }
  }
}

/**
 * Recompute and synchronize all NativeScript `View` accessibility properties from
 * the W3C ARIA attributes and `tabIndex` currently stored on `view`.
 */
export function applyAriaToView(view: ViewBase, changedAttr?: string): void {
  const state = ariaStates.get(view);
  if (!state) return;
  const values = state.values;
  const get = (attr: string): string | undefined => values[attr];

  const rawRole = get('role')?.toLowerCase();
  const mappedRole = rawRole ? (ARIA_ROLE_MAP[rawRole] ?? rawRole) : undefined;

  const hiddenRaw = get('aria-hidden');
  const isHidden = hiddenRaw === 'true';
  const hiddenValue = hiddenRaw === 'true' ? true : hiddenRaw === 'false' ? false : undefined;

  const disabledRaw = get('aria-disabled');
  const isDisabled = disabledRaw === 'true';

  const checkedRaw = get('aria-checked');
  const selectedRaw = get('aria-selected');
  const pressedRaw = get('aria-pressed');
  const expandedRaw = get('aria-expanded');

  let a11yState: string | undefined;
  if (isDisabled) {
    a11yState = 'disabled';
  } else if (checkedRaw === 'true') {
    a11yState = 'checked';
  } else if (checkedRaw === 'mixed') {
    a11yState = 'mixed';
  } else if (checkedRaw === 'false') {
    a11yState = 'unchecked';
  } else if (selectedRaw === 'true' || pressedRaw === 'true') {
    a11yState = 'selected';
  } else if (expandedRaw === 'true') {
    a11yState = 'expanded';
  } else if (expandedRaw === 'false') {
    a11yState = 'collapsed';
  }

  const label = get('aria-label') ?? resolveIdRefText(view, get('aria-labelledby'));
  const hint = get('aria-description') ?? resolveIdRefText(view, get('aria-describedby'));

  const liveRaw = get('aria-live')?.toLowerCase();
  const liveRegion = liveRaw === 'off' ? 'none' : liveRaw;

  const valueNowRaw = get('aria-valuenow');
  const valueMinRaw =
    get('aria-valuemin') ?? (rawRole && RANGE_ROLES.has(rawRole) ? '0' : undefined);
  const valueMaxRaw =
    get('aria-valuemax') ?? (rawRole && RANGE_ROLES.has(rawRole) ? '100' : undefined);
  const valueText = get('aria-valuetext') ?? valueNowRaw;

  const accessible =
    isHidden || rawRole === 'none' || rawRole === 'presentation'
      ? false
      : mappedRole !== undefined ||
          label !== undefined ||
          (state.tabIndex !== null && state.tabIndex >= 0)
        ? true
        : undefined;

  writeCoreProp(view, state, 'accessible', accessible);
  writeCoreProp(view, state, 'accessibilityRole', mappedRole);
  writeCoreProp(view, state, 'accessibilityLabel', label);
  writeCoreProp(view, state, 'accessibilityHint', hint);
  writeCoreProp(view, state, 'accessibilityHidden', hiddenValue);
  writeCoreProp(view, state, 'accessibilityState', a11yState);
  writeCoreProp(view, state, 'accessibilityLiveRegion', liveRegion);
  writeCoreProp(view, state, 'accessibilityValue', valueText);
  writeCoreProp(view, state, 'accessibilityValueNow', parseFiniteNumber(valueNowRaw));
  writeCoreProp(view, state, 'accessibilityValueMin', parseFiniteNumber(valueMinRaw));
  writeCoreProp(view, state, 'accessibilityValueMax', parseFiniteNumber(valueMaxRaw));

  // Sync `aria-disabled` -> `View.isEnabled` cleanly without clobbering unrelated state
  if ('isEnabled' in view) {
    const viewWithEnabled = view as unknown as { isEnabled: boolean };
    if (isDisabled) {
      state.disabledByAria = true;
      if (viewWithEnabled.isEnabled !== false) {
        viewWithEnabled.isEnabled = false;
      }
    } else if (state.disabledByAria) {
      state.disabledByAria = false;
      if (viewWithEnabled.isEnabled !== true) {
        viewWithEnabled.isEnabled = true;
      }
    }
  }

  if (changedAttr) {
    forwardAriaToNativeBridges(view, changedAttr, values[changedAttr] ?? '');
  }
}

/** Set or remove a W3C ARIA attribute (`role` or `aria-*`, or camelCase equivalent) on `view`. */
export function setAriaAttribute(view: ViewBase, name: string, value: unknown): void {
  const attr = normalizeAttributeName(name);
  const state = getOrCreateAriaState(view);
  const normalized = normalizeAriaValue(value);
  if (normalized === undefined) {
    delete state.values[attr];
  } else {
    state.values[attr] = normalized;
  }
  applyAriaToView(view, attr);
}

/** Read a W3C ARIA attribute (`role` or `aria-*`, or camelCase equivalent) from `view`. */
export function getAriaAttribute(view: ViewBase, name: string): string | null {
  const attr = normalizeAttributeName(name);
  const state = ariaStates.get(view);
  return state?.values[attr] ?? null;
}

/** Return a shallow snapshot of all ARIA attributes currently set on `view`. */
export function getAllAriaAttributes(view: ViewBase): Record<string, string> {
  const state = ariaStates.get(view);
  if (!state) return {};
  return { ...state.values };
}

/** Set W3C `tabIndex` on `view` (`null`/`undefined` resets to default). */
export function setTabIndex(view: ViewBase, value: number | string | null | undefined): void {
  const state = getOrCreateAriaState(view);
  if (value === null || value === undefined || value === '') {
    state.tabIndex = null;
  } else {
    const parsed = typeof value === 'number' ? Math.trunc(value) : Number.parseInt(String(value), 10);
    state.tabIndex = Number.isFinite(parsed) ? parsed : null;
  }
  applyAriaToView(view, 'tabindex');
}

/** Read W3C `tabIndex` from `view` (`null` when unset). */
export function getTabIndex(view: ViewBase): number | null {
  return ariaStates.get(view)?.tabIndex ?? null;
}

const installedPrototypes = new WeakSet<object>();

/**
 * Define W3C `role`, `aria*` (camelCase), `aria-*` (kebab-case), and `tabIndex` / `tabindex`
 * property accessors on a `View` / `MasonView` / `MasonText` prototype. Idempotent.
 */
export function defineAriaProperties(prototype: object): void {
  if (installedPrototypes.has(prototype)) return;
  installedPrototypes.add(prototype);

  for (const propName of Object.keys(ARIA_ATTRIBUTES) as AriaPropertyName[]) {
    const attrName = ARIA_ATTRIBUTES[propName];
    const descriptor: PropertyDescriptor = {
      configurable: true,
      enumerable: true,
      get(this: ViewBase) {
        return getAriaAttribute(this, attrName);
      },
      set(this: ViewBase, value: unknown) {
        setAriaAttribute(this, attrName, value);
      },
    };
    Object.defineProperty(prototype, propName, descriptor);
    if (attrName !== propName) {
      Object.defineProperty(prototype, attrName, descriptor);
    }
  }

  for (const aliasName of Object.keys(ARIA_PROPERTY_ALIASES)) {
    const attrName = ARIA_PROPERTY_ALIASES[aliasName]!;
    if (!Object.prototype.hasOwnProperty.call(prototype, aliasName)) {
      Object.defineProperty(prototype, aliasName, {
        configurable: true,
        enumerable: false,
        get(this: ViewBase) {
          return getAriaAttribute(this, attrName);
        },
        set(this: ViewBase, value: unknown) {
          setAriaAttribute(this, attrName, value);
        },
      });
    }
  }

  const tabIndexDesc: PropertyDescriptor = {
    configurable: true,
    enumerable: true,
    get(this: ViewBase) {
      return getTabIndex(this);
    },
    set(this: ViewBase, value: number | string | null | undefined) {
      setTabIndex(this, value);
    },
  };
  Object.defineProperty(prototype, 'tabIndex', tabIndexDesc);
  Object.defineProperty(prototype, 'tabindex', tabIndexDesc);
}
