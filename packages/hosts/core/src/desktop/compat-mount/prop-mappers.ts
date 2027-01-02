import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  PositionType,
} from '@ns-experiment/kernel';
import { DesktopWidgetOpcode } from '../protocol.js';
import type { CompatViewNode, SyncedState } from './types.js';

const CSS_EXPR_RE = /(?:calc|clamp|min|max)\s*\(|\d(?:vw|vh|vmin|vmax|rem|em|pt|pc|in|cm|mm)\b/i;
const COMPAT_PROP_KEY_SUFFIX = ':propertyKey';

export function resolveViewOpcode(view: CompatViewNode): number {
  if (typeof view._standardSabOpcode === 'number' && view._standardSabOpcode >= 0xb0) {
    return view._standardSabOpcode;
  }
  const name = view.typeName ?? view.constructor?.name ?? '';
  switch (name) {
    case 'ContentView':
      return DesktopWidgetOpcode.CONTENT_VIEW;
    case 'StackLayout':
      return DesktopWidgetOpcode.STACK_LAYOUT;
    case 'GridLayout':
      return DesktopWidgetOpcode.GRID_LAYOUT;
    case 'FlexboxLayout':
      return DesktopWidgetOpcode.FLEXBOX_LAYOUT;
    case 'DockLayout':
      return DesktopWidgetOpcode.DOCK_LAYOUT;
    case 'WrapLayout':
      return DesktopWidgetOpcode.WRAP_LAYOUT;
    case 'AbsoluteLayout':
      return DesktopWidgetOpcode.ABSOLUTE_LAYOUT;
    case 'ScrollView':
      return DesktopWidgetOpcode.SCROLL_VIEW;
    case 'Label':
      return DesktopWidgetOpcode.LABEL;
    case 'Button':
      return DesktopWidgetOpcode.STD_BUTTON;
    case 'Image':
      return DesktopWidgetOpcode.STD_IMAGE;
    case 'TextField':
      return DesktopWidgetOpcode.TEXT_FIELD;
    case 'TextView':
      return DesktopWidgetOpcode.TEXT_VIEW;
    case 'Switch':
      return DesktopWidgetOpcode.STD_SWITCH;
    case 'Slider':
      return DesktopWidgetOpcode.STD_SLIDER;
    case 'Progress':
      return DesktopWidgetOpcode.STD_PROGRESS;
    case 'ActivityIndicator':
      return DesktopWidgetOpcode.STD_ACTIVITY_INDICATOR;
    case 'SearchBar':
      return DesktopWidgetOpcode.SEARCH_BAR;
    default:
      return typeof view._widgetOpcode === 'number' ? view._widgetOpcode : DesktopWidgetOpcode.VIEW;
  }
}

export function mapDisplay(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'grid') return DisplayMode.GRID;
  if (s === 'flex') return DisplayMode.FLEX;
  if (s === 'block') return DisplayMode.BLOCK;
  if (s === 'none') return DisplayMode.NONE;
  return null;
}

export function mapPosition(v: string | undefined): number {
  const s = (v ?? '').trim().toLowerCase();
  return s === 'absolute' ? PositionType.ABSOLUTE : PositionType.RELATIVE;
}

export function mapAlignContent(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'stretch':
      return 0;
    case 'flex-start':
      return 1;
    case 'flex-end':
      return 2;
    case 'center':
      return 3;
    case 'space-between':
      return 4;
    case 'space-around':
      return 5;
    case 'space-evenly':
      return 6;
    case 'start':
      return 7;
    case 'end':
      return 8;
    default:
      return null;
  }
}

export function mapJustifyItems(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'stretch':
      return 0;
    case 'flex-start':
      return 1;
    case 'flex-end':
      return 2;
    case 'center':
      return 3;
    case 'baseline':
      return 4;
    case 'start':
      return 5;
    case 'end':
      return 6;
    default:
      return null;
  }
}

export function mapJustifySelf(v: string | undefined): number | null {
  if (!v) return null;
  switch (v.trim().toLowerCase()) {
    case 'auto':
      return 0;
    case 'stretch':
      return 1;
    case 'flex-start':
      return 2;
    case 'flex-end':
      return 3;
    case 'center':
      return 4;
    case 'baseline':
      return 5;
    case 'start':
      return 6;
    case 'end':
      return 7;
    default:
      return null;
  }
}

export function readWebProp<T = unknown>(
  view: CompatViewNode,
  key: keyof CompatViewNode,
): T | undefined {
  const direct = view[key];
  if (direct !== undefined) return direct as T;
  const fromStyle = view.style?.[key as string];
  return fromStyle as T | undefined;
}

export function isCssExprValue(raw: unknown): raw is string {
  return typeof raw === 'string' && CSS_EXPR_RE.test(raw);
}

export function readCompatSymbolProps(view: CompatViewNode): Map<string, unknown> | null {
  const syms = Object.getOwnPropertySymbols(view);
  if (syms.length === 0) return null;
  let map: Map<string, unknown> | null = null;
  for (let i = 0; i < syms.length; i++) {
    const sym = syms[i]!;
    const desc = sym.description;
    if (desc && desc.endsWith(COMPAT_PROP_KEY_SUFFIX)) {
      const propName = desc.slice(0, -COMPAT_PROP_KEY_SUFFIX.length);
      if (map === null) map = new Map();
      map.set(propName, Reflect.get(view, sym));
    }
  }
  return map;
}

export function readOwnOrStyleProp(
  view: CompatViewNode,
  key: string,
  symProps?: Map<string, unknown> | null,
): unknown {
  if (Object.prototype.hasOwnProperty.call(view, key)) {
    return Reflect.get(view, key);
  }
  if (symProps && symProps.has(key)) {
    return symProps.get(key);
  }
  const st = view.style;
  if (st && Object.prototype.hasOwnProperty.call(st, key)) {
    return st[key];
  }
  return undefined;
}

export function mapDirection(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'rtl') return 1;
  if (s === 'ltr') return 0;
  return null;
}

export function mapWritingMode(v: string | undefined): number | null {
  if (!v) return null;
  const s = v.trim().toLowerCase();
  if (s === 'horizontal-tb') return 0;
  if (s === 'vertical-rl') return 1;
  if (s === 'vertical-lr') return 2;
  return null;
}

export function mapHAlign(v: string | undefined): number {
  if (v === 'left') return 1;
  if (v === 'center') return 2;
  if (v === 'right') return 3;
  return 0;
}

export function mapVAlign(v: string | undefined): number {
  if (v === 'top') return 1;
  if (v === 'middle' || v === 'center') return 2;
  if (v === 'bottom') return 3;
  return 0;
}

export function mapFlexDirection(v: string | undefined): number {
  switch (v) {
    case 'column':
      return FlexDirection.COLUMN;
    case 'row-reverse':
      return FlexDirection.ROW_REVERSE;
    case 'column-reverse':
      return FlexDirection.COLUMN_REVERSE;
    default:
      return FlexDirection.ROW;
  }
}

export function mapFlexWrap(v: string | undefined): number {
  if (v === 'wrap') return FlexWrap.WRAP;
  if (v === 'wrap-reverse') return FlexWrap.WRAP_REVERSE;
  return FlexWrap.NO_WRAP;
}

export function mapJustify(v: string | undefined): number {
  switch (v) {
    case 'flex-end':
      return JustifyContent.FLEX_END;
    case 'center':
      return JustifyContent.CENTER;
    case 'space-between':
      return JustifyContent.SPACE_BETWEEN;
    case 'space-around':
      return JustifyContent.SPACE_AROUND;
    case 'space-evenly':
      return JustifyContent.SPACE_EVENLY;
    default:
      return JustifyContent.FLEX_START;
  }
}

export function mapAlignItems(v: string | undefined): number {
  switch (v) {
    case 'flex-start':
      return AlignItems.FLEX_START;
    case 'flex-end':
      return AlignItems.FLEX_END;
    case 'center':
      return AlignItems.CENTER;
    default:
      return AlignItems.STRETCH;
  }
}

export function mapAlignSelf(v: string | undefined): number {
  switch (v) {
    case 'stretch':
      return AlignSelf.STRETCH;
    case 'flex-start':
      return AlignSelf.FLEX_START;
    case 'flex-end':
      return AlignSelf.FLEX_END;
    case 'center':
      return AlignSelf.CENTER;
    default:
      return AlignSelf.AUTO;
  }
}

export function mapDock(v: string | undefined): number {
  if (v === 'top') return 1;
  if (v === 'right') return 2;
  if (v === 'bottom') return 3;
  return 0;
}

export function mapVisibility(v: string | undefined): HostVisibility {
  const s = (v ?? 'visible').trim().toLowerCase();
  if (s === 'hidden') return HostVisibility.HIDDEN;
  if (s === 'collapse' || s === 'collapsed') return HostVisibility.COLLAPSED;
  return HostVisibility.VISIBLE;
}

export function mapFontWeight(w: string | number | undefined): number {
  if (typeof w === 'number' && Number.isFinite(w)) return Math.round(w);
  const s = String(w ?? '').trim().toLowerCase();
  if (s === 'bold') return 700;
  if (s === 'semibold' || s === '600') return 600;
  if (s === 'medium' || s === '500') return 500;
  if (s === 'light' || s === '300') return 300;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : 400;
}

export function mapTextAlign(v: string | undefined, isButton: boolean): number {
  const s = (v ?? '').trim().toLowerCase();
  if (s === 'center') return 1;
  if (s === 'right' || s === 'end') return 2;
  if (s === 'left' || s === 'start') return 0;
  return isButton ? 1 : 0;
}

export function mapImageStretch(v: string | undefined): number {
  const s = (v ?? 'aspectFit').trim().toLowerCase();
  if (s === 'none') return 0;
  if (s === 'aspectfill') return 2;
  if (s === 'fill') return 3;
  return 1;
}

export function viewHasTap(view: CompatViewNode): boolean {
  if (view.hasListeners?.('tap')) return true;
  const obs = view.getGestureObservers?.(1);
  return Array.isArray(obs) && obs.length > 0;
}

export function getChildrenOf(view: CompatViewNode): CompatViewNode[] {
  if (Array.isArray(view._children) && view._children.length > 0) {
    return view._children;
  }
  if (view.content) return [view.content];
  return [];
}

export function setIfChanged(
  st: SyncedState,
  key: string,
  val: number | string | boolean,
  emit: () => void,
  defaultVal?: number | string | boolean,
): void {
  const prev = st.props.has(key) ? st.props.get(key) : defaultVal;
  if (prev !== val) {
    st.props.set(key, val);
    emit();
  } else if (!st.props.has(key)) {
    st.props.set(key, val);
  }
}
