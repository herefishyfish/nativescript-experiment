import {
  AlignItems,
  DisplayMode,
  FlexDirection,
  FlexWrap,
  PositionType,
  StyleProp,
  WidgetOpcode,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  type Kernel,
  type NodeId,
} from '@ns-experiment/kernel';

/** Canonical legacy NativeScript container layout kinds. */
export enum LegacyLayoutKind {
  STACK = 1,
  FLEXBOX = 2,
  GRID = 3,
  WRAP = 4,
  DOCK = 5,
  ABSOLUTE = 6,
  CONTENT_VIEW = 7,
  PAGE = 8,
  ACTION_BAR = 9,
}

/**
 * Legacy NativeScript tag-to-opcode mapping (PascalCase, lowercase, and kebab-case)
 * plus canonical `@ns-experiment` (`ns-*`) primitive tags.
 */
export const LEGACY_TAG_OPCODES: Readonly<Record<string, number>> = Object.freeze({
  // @ns-experiment canonical tags
  'ns-view': WidgetOpcode.VIEW,
  'ns-text': WidgetOpcode.TEXT,
  'ns-image': WidgetOpcode.IMAGE,
  'ns-scroll': WidgetOpcode.SCROLL,
  'ns-input': WidgetOpcode.INPUT,
  'ns-button': WidgetOpcode.BUTTON,
  'ns-switch': WidgetOpcode.SWITCH,
  'ns-slider': WidgetOpcode.SLIDER,

  // Legacy NativeScript container layouts (0xA0 VIEW)
  StackLayout: WidgetOpcode.VIEW,
  stacklayout: WidgetOpcode.VIEW,
  'stack-layout': WidgetOpcode.VIEW,
  FlexboxLayout: WidgetOpcode.VIEW,
  flexboxlayout: WidgetOpcode.VIEW,
  'flexbox-layout': WidgetOpcode.VIEW,
  GridLayout: WidgetOpcode.VIEW,
  gridlayout: WidgetOpcode.VIEW,
  'grid-layout': WidgetOpcode.VIEW,
  WrapLayout: WidgetOpcode.VIEW,
  wraplayout: WidgetOpcode.VIEW,
  'wrap-layout': WidgetOpcode.VIEW,
  DockLayout: WidgetOpcode.VIEW,
  docklayout: WidgetOpcode.VIEW,
  'dock-layout': WidgetOpcode.VIEW,
  AbsoluteLayout: WidgetOpcode.VIEW,
  absolutelayout: WidgetOpcode.VIEW,
  'absolute-layout': WidgetOpcode.VIEW,
  ContentView: WidgetOpcode.VIEW,
  contentview: WidgetOpcode.VIEW,
  'content-view': WidgetOpcode.VIEW,
  Page: WidgetOpcode.VIEW,
  page: WidgetOpcode.VIEW,
  ActionBar: WidgetOpcode.VIEW,
  actionbar: WidgetOpcode.VIEW,
  'action-bar': WidgetOpcode.VIEW,

  // Legacy NativeScript primitives
  Label: WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Button: WidgetOpcode.BUTTON,
  button: WidgetOpcode.BUTTON,
  Image: WidgetOpcode.IMAGE,
  image: WidgetOpcode.IMAGE,
  ScrollView: WidgetOpcode.SCROLL,
  scrollview: WidgetOpcode.SCROLL,
  'scroll-view': WidgetOpcode.SCROLL,
  TextField: WidgetOpcode.INPUT,
  textfield: WidgetOpcode.INPUT,
  'text-field': WidgetOpcode.INPUT,
  TextView: WidgetOpcode.INPUT,
  textview: WidgetOpcode.INPUT,
  'text-view': WidgetOpcode.INPUT,
  Switch: WidgetOpcode.SWITCH,
  switch: WidgetOpcode.SWITCH,
  Slider: WidgetOpcode.SLIDER,
  slider: WidgetOpcode.SLIDER,
  SearchBar: WidgetOpcode.INPUT,
  searchBar: WidgetOpcode.INPUT,
  searchbar: WidgetOpcode.INPUT,
  'search-bar': WidgetOpcode.INPUT,
  Progress: WidgetOpcode.VIEW,
  progress: WidgetOpcode.VIEW,
  ActivityIndicator: WidgetOpcode.VIEW,
  activityIndicator: WidgetOpcode.VIEW,
  activityindicator: WidgetOpcode.VIEW,
  'activity-indicator': WidgetOpcode.VIEW,
  SegmentedBar: WidgetOpcode.VIEW,
  segmentedBar: WidgetOpcode.VIEW,
  segmentedbar: WidgetOpcode.VIEW,
  'segmented-bar': WidgetOpcode.VIEW,
  ListPicker: WidgetOpcode.VIEW,
  listPicker: WidgetOpcode.VIEW,
  listpicker: WidgetOpcode.VIEW,
  'list-picker': WidgetOpcode.VIEW,
  DatePicker: WidgetOpcode.VIEW,
  datePicker: WidgetOpcode.VIEW,
  datepicker: WidgetOpcode.VIEW,
  'date-picker': WidgetOpcode.VIEW,
  TimePicker: WidgetOpcode.VIEW,
  timePicker: WidgetOpcode.VIEW,
  timepicker: WidgetOpcode.VIEW,
  'time-picker': WidgetOpcode.VIEW,
  Frame: WidgetOpcode.VIEW,
  frame: WidgetOpcode.VIEW,
  ActionItem: WidgetOpcode.VIEW,
  actionItem: WidgetOpcode.VIEW,
  actionitem: WidgetOpcode.VIEW,
  'action-item': WidgetOpcode.VIEW,
  NavigationButton: WidgetOpcode.VIEW,
  navigationButton: WidgetOpcode.VIEW,
  navigationbutton: WidgetOpcode.VIEW,
  'navigation-button': WidgetOpcode.VIEW,
  ListView: WidgetOpcode.VIEW,
  listView: WidgetOpcode.VIEW,
  listview: WidgetOpcode.VIEW,
  'list-view': WidgetOpcode.VIEW,
  TabView: WidgetOpcode.VIEW,
  tabView: WidgetOpcode.VIEW,
  tabview: WidgetOpcode.VIEW,
  'tab-view': WidgetOpcode.VIEW,
  TabViewItem: WidgetOpcode.VIEW,
  tabViewItem: WidgetOpcode.VIEW,
  tabviewitem: WidgetOpcode.VIEW,
  'tab-view-item': WidgetOpcode.VIEW,
});

const LEGACY_CONTAINER_KINDS: Readonly<Record<string, LegacyLayoutKind>> = Object.freeze({
  StackLayout: LegacyLayoutKind.STACK,
  stacklayout: LegacyLayoutKind.STACK,
  'stack-layout': LegacyLayoutKind.STACK,
  FlexboxLayout: LegacyLayoutKind.FLEXBOX,
  flexboxlayout: LegacyLayoutKind.FLEXBOX,
  'flexbox-layout': LegacyLayoutKind.FLEXBOX,
  GridLayout: LegacyLayoutKind.GRID,
  gridlayout: LegacyLayoutKind.GRID,
  'grid-layout': LegacyLayoutKind.GRID,
  WrapLayout: LegacyLayoutKind.WRAP,
  wraplayout: LegacyLayoutKind.WRAP,
  'wrap-layout': LegacyLayoutKind.WRAP,
  DockLayout: LegacyLayoutKind.DOCK,
  docklayout: LegacyLayoutKind.DOCK,
  'dock-layout': LegacyLayoutKind.DOCK,
  AbsoluteLayout: LegacyLayoutKind.ABSOLUTE,
  absolutelayout: LegacyLayoutKind.ABSOLUTE,
  'absolute-layout': LegacyLayoutKind.ABSOLUTE,
  ContentView: LegacyLayoutKind.CONTENT_VIEW,
  contentview: LegacyLayoutKind.CONTENT_VIEW,
  'content-view': LegacyLayoutKind.CONTENT_VIEW,
  Page: LegacyLayoutKind.PAGE,
  page: LegacyLayoutKind.PAGE,
  ActionBar: LegacyLayoutKind.ACTION_BAR,
  actionbar: LegacyLayoutKind.ACTION_BAR,
  'action-bar': LegacyLayoutKind.ACTION_BAR,
});

/** O(1) lookup for legacy NativeScript container layout kind; returns `undefined` for standard tags. */
export function getLegacyLayoutKind(tag: string): LegacyLayoutKind | undefined {
  return LEGACY_CONTAINER_KINDS[tag] ?? LEGACY_CONTAINER_KINDS[tag.toLowerCase()];
}

/**
 * Emits default MasonKit layout styles ONLY for legacy NativeScript container tags
 * (`StackLayout`, `FlexboxLayout`, `GridLayout`, `WrapLayout`, `DockLayout`,
 * `AbsoluteLayout`, `ContentView`, `Page`, `ActionBar`).
 *
 * Zero kernel commands are emitted for standard `@ns-experiment` or HTML tags.
 */
export function applyLegacyContainerDefaults(
  kernel: Kernel,
  nodeId: NodeId,
  tag: string,
): LegacyLayoutKind | undefined {
  const kind = getLegacyLayoutKind(tag);
  if (kind === undefined) return undefined;

  switch (kind) {
    case LegacyLayoutKind.STACK:
    case LegacyLayoutKind.DOCK:
    case LegacyLayoutKind.CONTENT_VIEW:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      break;
    case LegacyLayoutKind.FLEXBOX:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      break;
    case LegacyLayoutKind.GRID:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.GRID);
      break;
    case LegacyLayoutKind.WRAP:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_WRAP, FlexWrap.WRAP);
      break;
    case LegacyLayoutKind.ABSOLUTE:
      setStyleI32(kernel, nodeId, StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      break;
    case LegacyLayoutKind.PAGE:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, 1);
      break;
    case LegacyLayoutKind.ACTION_BAR:
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, DisplayMode.FLEX);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      setStyleI32(kernel, nodeId, StyleProp.ALIGN_ITEMS, AlignItems.CENTER);
      break;
  }
  return kind;
}

/**
 * Converts legacy NativeScript `GridLayout` `rows` / `columns` track definitions
 * (e.g. `"auto, *, 2*, 60"`) into CSS Grid track syntax (`"auto 1fr 2fr 60px"`).
 * Preserves CSS Grid expressions like `repeat(3, 1fr)` verbatim.
 */
export function convertLegacyGridTracks(raw: unknown): string {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return '';
  if (trimmed.includes('(')) return trimmed;
  const parts = trimmed.includes(',') ? trimmed.split(',') : trimmed.split(/\s+/);
  const tracks: string[] = [];
  for (const part of parts) {
    const tok = part.trim();
    if (!tok) continue;
    if (tok === '*') {
      tracks.push('1fr');
    } else if (tok.endsWith('*')) {
      const weight = Number.parseFloat(tok.slice(0, -1));
      tracks.push(`${Number.isFinite(weight) && weight > 0 ? weight : 1}fr`);
    } else if (tok.toLowerCase() === 'auto') {
      tracks.push('auto');
    } else if (/^[0-9]+(?:\.[0-9]+)?$/.test(tok)) {
      tracks.push(`${tok}px`);
    } else {
      tracks.push(tok);
    }
  }
  return tracks.join(' ');
}

/**
 * Converts 0-based legacy NativeScript `GridLayout` child placement (`row`/`col` +
 * optional `rowSpan`/`colSpan`) into 1-based CSS Grid line placement (`"2 / span 2"`).
 */
export function formatLegacyGridPlacement(
  indexRaw: unknown,
  spanRaw: unknown,
): string | null {
  const idx =
    indexRaw !== undefined && indexRaw !== null && indexRaw !== ''
      ? Number.parseInt(String(indexRaw), 10)
      : Number.NaN;
  const span =
    spanRaw !== undefined && spanRaw !== null && spanRaw !== ''
      ? Number.parseInt(String(spanRaw), 10)
      : Number.NaN;

  const hasLine = Number.isFinite(idx) && idx >= 0;
  const hasSpan = Number.isFinite(span) && span > 1;

  if (hasLine && hasSpan) return `${idx + 1} / span ${span}`;
  if (hasLine) return `${idx + 1}`;
  if (hasSpan) return `span ${span}`;
  return null;
}

/** Maps legacy NativeScript `orientation` attribute on `StackLayout`, `WrapLayout`, and `ScrollView`. */
export function applyLegacyOrientation(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  value: unknown,
): void {
  const dir = String(value ?? '').trim().toLowerCase();
  if (dir === 'horizontal' || dir === 'row') {
    setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    if (opcode === WidgetOpcode.SCROLL) {
      setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, 1, 1);
    }
  } else if (dir === 'vertical' || dir === 'column') {
    setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
    if (opcode === WidgetOpcode.SCROLL) {
      setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, 1, 0);
    }
  } else if (dir === 'both' && opcode === WidgetOpcode.SCROLL) {
    setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, 1, 2);
  }
}
