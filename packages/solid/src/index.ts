import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  appendChild,
  computeLayout,
  createNode,
  destroyNode,
  encodeCreateNodeFlags,
  f32ToU32,
  flush,
  insertBefore,
  removeChild,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  setHostA11yI32,
  setHostA11yStr,
  setHostBgColor,
  setHostClip,
  setHostOpacity,
  setHostVisibility,
  setRoot,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  type Kernel,
  type LayoutBackendSpec,
  type NodeId,
} from '@ns-experiment/kernel';

export {
  LayoutBackendId,
  getDefaultLayoutBackendId,
  resolveLayoutBackendId,
  setDefaultLayoutBackend,
  type LayoutBackendSpec,
} from '@ns-experiment/kernel';

export interface NsSolidNode {
  id: NodeId;
  readonly opcode: number;
  readonly tag: string;
  readonly isText: boolean;
  backendId?: number;
  parent: NsSolidNode | null;
  children: NsSolidNode[];
  textValue?: string;
}

export interface NsSolidRendererOptions {
  /** Optional default layout backend (`'standard'`, `'mason'`, `'yoga'`, or numeric ID). */
  backend?: LayoutBackendSpec | undefined;
  /** Additional custom tag-name to widget opcode mappings (`0xA3..0xFF`). */
  customTags?: Readonly<Record<string, number>> | undefined;
}

const DEFAULT_TAG_OPCODES: Readonly<Record<string, number>> = {
  view: WidgetOpcode.VIEW,
  View: WidgetOpcode.VIEW,
  div: WidgetOpcode.VIEW,
  main: WidgetOpcode.VIEW,
  section: WidgetOpcode.VIEW,
  header: WidgetOpcode.VIEW,
  footer: WidgetOpcode.VIEW,
  stack: WidgetOpcode.VIEW,
  text: WidgetOpcode.TEXT,
  Text: WidgetOpcode.TEXT,
  label: WidgetOpcode.TEXT,
  Label: WidgetOpcode.TEXT,
  span: WidgetOpcode.TEXT,
  p: WidgetOpcode.TEXT,
  image: WidgetOpcode.IMAGE,
  Image: WidgetOpcode.IMAGE,
  img: WidgetOpcode.IMAGE,
  Img: WidgetOpcode.IMAGE,
  scroll: WidgetOpcode.SCROLL,
  Scroll: WidgetOpcode.SCROLL,
  ScrollView: WidgetOpcode.SCROLL,
  input: WidgetOpcode.INPUT,
  Input: WidgetOpcode.INPUT,
  TextField: WidgetOpcode.INPUT,
  'text-field': WidgetOpcode.INPUT,
  button: WidgetOpcode.BUTTON,
  Button: WidgetOpcode.BUTTON,
  switch: WidgetOpcode.SWITCH,
  Switch: WidgetOpcode.SWITCH,
  slider: WidgetOpcode.SLIDER,
  Slider: WidgetOpcode.SLIDER,
  list: 0xa5,
  canvas: 0xa6,
  navigation: 0xa7,
};

function parseRgbaColor(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value >>> 0;
  }
  if (typeof value !== 'string') {
    return null;
  }
  const s = value.trim();
  if (!s.startsWith('#')) {
    return null;
  }
  const hex = s.slice(1);
  if (hex.length === 6) {
    const rgb = Number.parseInt(hex, 16);
    if (!Number.isNaN(rgb)) {
      return (((rgb << 8) | 0xff) >>> 0);
    }
  } else if (hex.length === 8) {
    const rgba = Number.parseInt(hex, 16);
    if (!Number.isNaN(rgba)) {
      return rgba >>> 0;
    }
  }
  return null;
}

function parseDimension(value: unknown): { value: number; unit: StyleUnit } | null {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return { value, unit: StyleUnit.POINTS };
  }
  if (typeof value === 'string') {
    const s = value.trim();
    if (s === 'auto') {
      return { value: 0, unit: StyleUnit.AUTO };
    }
    if (s.endsWith('%')) {
      const n = Number.parseFloat(s.slice(0, -1));
      if (Number.isFinite(n)) {
        return { value: n, unit: StyleUnit.PERCENT };
      }
    }
    const n = Number.parseFloat(s);
    if (Number.isFinite(n)) {
      return { value: n, unit: StyleUnit.POINTS };
    }
  }
  return null;
}

const FLEX_DIR_MAP: Readonly<Record<string, FlexDirection>> = {
  row: FlexDirection.ROW,
  column: FlexDirection.COLUMN,
  'row-reverse': FlexDirection.ROW_REVERSE,
  'column-reverse': FlexDirection.COLUMN_REVERSE,
};

const JUSTIFY_MAP: Readonly<Record<string, JustifyContent>> = {
  'flex-start': JustifyContent.FLEX_START,
  'flex-end': JustifyContent.FLEX_END,
  center: JustifyContent.CENTER,
  'space-between': JustifyContent.SPACE_BETWEEN,
  'space-around': JustifyContent.SPACE_AROUND,
  'space-evenly': JustifyContent.SPACE_EVENLY,
};

const ALIGN_ITEMS_MAP: Readonly<Record<string, AlignItems>> = {
  stretch: AlignItems.STRETCH,
  'flex-start': AlignItems.FLEX_START,
  'flex-end': AlignItems.FLEX_END,
  center: AlignItems.CENTER,
  baseline: AlignItems.BASELINE,
};

const ALIGN_SELF_MAP: Readonly<Record<string, AlignSelf>> = {
  auto: AlignSelf.AUTO,
  stretch: AlignSelf.STRETCH,
  'flex-start': AlignSelf.FLEX_START,
  'flex-end': AlignSelf.FLEX_END,
  center: AlignSelf.CENTER,
  baseline: AlignSelf.BASELINE,
};

const DISPLAY_MAP: Readonly<Record<string, number>> = {
  flex: DisplayMode.FLEX,
  block: DisplayMode.BLOCK,
  none: DisplayMode.NONE,
  grid: DisplayMode.GRID,
  inline: 4,
  'inline-block': 5,
  'inline-flex': 6,
  'inline-grid': 7,
};

const FLEX_WRAP_MAP: Readonly<Record<string, FlexWrap>> = {
  nowrap: FlexWrap.NO_WRAP,
  'no-wrap': FlexWrap.NO_WRAP,
  wrap: FlexWrap.WRAP,
  'wrap-reverse': FlexWrap.WRAP_REVERSE,
};

const A11Y_ROLE_MAP: Readonly<Record<string, A11yRole>> = {
  none: A11yRole.NONE,
  button: A11yRole.BUTTON,
  link: A11yRole.LINK,
  header: A11yRole.HEADER,
  heading: A11yRole.HEADER,
  image: A11yRole.IMAGE,
  search: A11yRole.SEARCH,
  summary: A11yRole.SUMMARY,
  statictext: A11yRole.STATIC_TEXT,
  adjustable: A11yRole.ADJUSTABLE,
  slider: A11yRole.ADJUSTABLE,
  checkbox: A11yRole.CHECKBOX,
  switch: A11yRole.SWITCH,
  radiobutton: A11yRole.RADIO_BUTTON,
  tab: A11yRole.TAB,
  progressbar: A11yRole.PROGRESS_BAR,
};

const A11Y_STATE_MAP: Readonly<Record<string, A11yState>> = {
  normal: A11yState.NORMAL,
  selected: A11yState.SELECTED,
  checked: A11yState.CHECKED,
  unchecked: A11yState.UNCHECKED,
  disabled: A11yState.DISABLED,
};

const A11Y_LIVE_MAP: Readonly<Record<string, A11yLiveRegion>> = {
  none: A11yLiveRegion.NONE,
  off: A11yLiveRegion.NONE,
  polite: A11yLiveRegion.POLITE,
  assertive: A11yLiveRegion.ASSERTIVE,
};

const KEYBOARD_TYPE_MAP: Readonly<Record<string, number>> = {
  default: 0,
  text: 0,
  email: 1,
  number: 2,
  phone: 3,
  url: 4,
  decimal: 5,
};

function parseBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const s = String(value ?? '').trim().toLowerCase();
  return s === '' || s === 'true' || s === '1' || s === 'yes';
}

const VISIBILITY_MAP: Readonly<Record<string, HostVisibility>> = {
  visible: HostVisibility.VISIBLE,
  hidden: HostVisibility.HIDDEN,
  collapsed: HostVisibility.COLLAPSED,
};

const TEXT_ALIGN_MAP: Readonly<Record<string, number>> = {
  left: 0,
  center: 1,
  right: 2,
};

const IMAGE_STRETCH_MAP: Readonly<Record<string, number>> = {
  none: 0,
  aspectFit: 1,
  aspectFill: 2,
  fill: 3,
};

export function applyPropToKernel(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  name: string,
  value: unknown,
): void {
  if (name === 'style' && typeof value === 'object' && value !== null) {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      applyPropToKernel(kernel, nodeId, opcode, k, v);
    }
    return;
  }

  switch (name) {
    // Dimensions
    case 'width':
    case 'height':
    case 'minWidth':
    case 'minHeight':
    case 'maxWidth':
    case 'maxHeight':
    case 'flexBasis': {
      const dim = parseDimension(value);
      if (dim) {
        const prop =
          name === 'width'
            ? StyleProp.WIDTH
            : name === 'height'
              ? StyleProp.HEIGHT
              : name === 'minWidth'
                ? StyleProp.MIN_WIDTH
                : name === 'minHeight'
                  ? StyleProp.MIN_HEIGHT
                  : name === 'maxWidth'
                    ? StyleProp.MAX_WIDTH
                    : name === 'maxHeight'
                      ? StyleProp.MAX_HEIGHT
                      : StyleProp.FLEX_BASIS;
        setStyleF32(kernel, nodeId, prop, dim.value, dim.unit);
      }
      return;
    }

    case 'flexGrow':
      if (typeof value === 'number') setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, value);
      return;
    case 'flexShrink':
      if (typeof value === 'number') setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, value);
      return;
    case 'gap':
      if (typeof value === 'number') setStyleF32(kernel, nodeId, StyleProp.GAP, value);
      return;
    case 'rowGap':
      if (typeof value === 'number') setStyleF32(kernel, nodeId, StyleProp.ROW_GAP, value);
      return;
    case 'columnGap':
      if (typeof value === 'number') setStyleF32(kernel, nodeId, StyleProp.COLUMN_GAP, value);
      return;

    // Layout enums
    case 'display': {
      const mapped = typeof value === 'number' ? value : DISPLAY_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.DISPLAY, mapped);
      return;
    }
    case 'flexDirection': {
      const mapped = typeof value === 'number' ? value : FLEX_DIR_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, mapped);
      return;
    }
    case 'flexWrap': {
      const mapped = typeof value === 'number' ? value : FLEX_WRAP_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.FLEX_WRAP, mapped);
      return;
    }
    case 'gridTemplateColumns':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 100, String(value ?? ''));
      return;
    case 'gridTemplateRows':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 101, String(value ?? ''));
      return;
    case 'gridColumn':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 102, String(value ?? ''));
      return;
    case 'gridRow':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 103, String(value ?? ''));
      return;
    case 'boxShadow':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 104, String(value ?? ''));
      return;
    case 'overflowX':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 108, String(value ?? ''));
      return;
    case 'overflowY':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, 109, String(value ?? ''));
      return;
    case 'justifyContent': {
      const mapped = typeof value === 'number' ? value : JUSTIFY_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.JUSTIFY_CONTENT, mapped);
      return;
    }
    case 'alignItems': {
      const mapped = typeof value === 'number' ? value : ALIGN_ITEMS_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_ITEMS, mapped);
      return;
    }
    case 'alignSelf': {
      const mapped = typeof value === 'number' ? value : ALIGN_SELF_MAP[String(value)];
      if (mapped !== undefined) setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, mapped);
      return;
    }
    case 'position': {
      const mapped =
        typeof value === 'number'
          ? value
          : value === 'absolute'
            ? PositionType.ABSOLUTE
            : PositionType.RELATIVE;
      setStyleI32(kernel, nodeId, StyleProp.POSITION_TYPE, mapped);
      return;
    }

    // Edges
    case 'padding':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, value, EdgeMask.ALL);
      return;
    case 'paddingTop':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, value, EdgeMask.TOP);
      return;
    case 'paddingRight':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, value, EdgeMask.RIGHT);
      return;
    case 'paddingBottom':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, value, EdgeMask.BOTTOM);
      return;
    case 'paddingLeft':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, value, EdgeMask.LEFT);
      return;
    case 'margin':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, value, EdgeMask.ALL);
      return;
    case 'marginTop':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, value, EdgeMask.TOP);
      return;
    case 'marginRight':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, value, EdgeMask.RIGHT);
      return;
    case 'marginBottom':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, value, EdgeMask.BOTTOM);
      return;
    case 'marginLeft':
      if (typeof value === 'number') setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, value, EdgeMask.LEFT);
      return;

    // Host ops
    case 'backgroundColor': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) setHostBgColor(kernel, nodeId, rgba);
      return;
    }
    case 'opacity':
      if (typeof value === 'number') setHostOpacity(kernel, nodeId, value);
      return;
    case 'visibility': {
      const vis = typeof value === 'number' ? (value as HostVisibility) : VISIBILITY_MAP[String(value)];
      if (vis !== undefined) setHostVisibility(kernel, nodeId, vis);
      return;
    }
    case 'clip':
      setHostClip(kernel, nodeId, Boolean(value));
      return;

    // Built-in & form control widget props (View=0xA0, Text=0xA1, Image=0xA2, Input=0xA4, Button=0xAA, Switch=0xAB, Slider=0xAC)
    case 'text':
    case 'textContent':
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, 1, String(value ?? ''));
      } else {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetStringProp(kernel, nodeId, textOp, 1, String(value ?? ''));
      }
      return;
    case 'value':
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, 1, String(value ?? ''));
      } else if (opcode === WidgetOpcode.SLIDER && typeof value === 'number') {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 1, f32ToU32(value));
      }
      return;
    case 'hint':
    case 'placeholder':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, 2, String(value ?? ''));
      return;
    case 'keyboardType': {
      const k =
        typeof value === 'number'
          ? value
          : (KEYBOARD_TYPE_MAP[String(value ?? '').toLowerCase()] ?? 0);
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 3, (k | 0) >>> 0);
      return;
    }
    case 'secure':
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 4, parseBool(value) ? 1 : 0);
      return;
    case 'editable':
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 5, parseBool(value) ? 1 : 0);
      return;
    case 'maxLength':
      if (typeof value === 'number') {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 6, Math.max(0, value) >>> 0);
      }
      return;
    case 'focus':
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 7, parseBool(value) ? 1 : 0);
      return;
    case 'checked':
      setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, 1, parseBool(value) ? 1 : 0);
      return;
    case 'offColor':
    case 'offBackgroundColor': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, 4, rgba);
      return;
    }
    case 'minValue':
    case 'min':
      if (typeof value === 'number') setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 2, f32ToU32(value));
      return;
    case 'maxValue':
    case 'max':
      if (typeof value === 'number') setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 3, f32ToU32(value));
      return;
    case 'step':
      if (typeof value === 'number') setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 4, f32ToU32(value));
      return;
    case 'enabled':
    case 'isEnabled': {
      const flag = parseBool(value) ? 1 : 0;
      if (opcode === WidgetOpcode.SWITCH) setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, 2, flag);
      else if (opcode === WidgetOpcode.SLIDER) setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 5, flag);
      else if (opcode === WidgetOpcode.INPUT) setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 5, flag);
      return;
    }
    case 'fontSize':
      if (typeof value === 'number') {
        if (opcode === WidgetOpcode.INPUT) {
          setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 8, f32ToU32(value));
        } else {
          const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, nodeId, textOp, 2, f32ToU32(value));
        }
      }
      return;
    case 'color': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) {
        if (opcode === WidgetOpcode.INPUT) setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 9, rgba);
        else if (opcode === WidgetOpcode.SWITCH) setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, 3, rgba);
        else if (opcode === WidgetOpcode.SLIDER) setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, 6, rgba);
        else {
          const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
          setWidgetProp(kernel, nodeId, textOp, 3, rgba);
        }
      }
      return;
    }
    case 'placeholderColor':
    case 'hintColor': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, 10, rgba);
      return;
    }
    case 'textAlign': {
      const align = typeof value === 'number' ? value : TEXT_ALIGN_MAP[String(value)];
      if (align !== undefined) {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, nodeId, textOp, 4, align);
      }
      return;
    }
    case 'maxLines':
      if (typeof value === 'number') {
        const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
        setWidgetProp(kernel, nodeId, textOp, 5, value | 0);
      }
      return;
    case 'bold': {
      const textOp = opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
      setWidgetProp(kernel, nodeId, textOp, 6, parseBool(value) ? 1 : 0);
      return;
    }
    case 'accessible':
    case 'accessibilityEnabled':
      setHostA11yI32(kernel, nodeId, A11yProp.ENABLED, parseBool(value) ? 1 : 0);
      return;
    case 'accessibilityHidden':
    case 'aria-hidden':
    case 'ariaHidden':
      setHostA11yI32(kernel, nodeId, A11yProp.HIDDEN, parseBool(value) ? 1 : 0);
      return;
    case 'role':
    case 'accessibilityRole': {
      const role =
        typeof value === 'number'
          ? value
          : (A11Y_ROLE_MAP[String(value ?? '').toLowerCase()] ?? A11yRole.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.ROLE, role);
      return;
    }
    case 'accessibilityState': {
      const state =
        typeof value === 'number'
          ? value
          : (A11Y_STATE_MAP[String(value ?? '').toLowerCase()] ?? A11yState.NORMAL);
      setHostA11yI32(kernel, nodeId, A11yProp.STATE, state);
      return;
    }
    case 'aria-live':
    case 'ariaLive':
    case 'accessibilityLiveRegion': {
      const live =
        typeof value === 'number'
          ? value
          : (A11Y_LIVE_MAP[String(value ?? '').toLowerCase()] ?? A11yLiveRegion.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.LIVE_REGION, live);
      return;
    }
    case 'accessibilityHeading':
      setHostA11yI32(kernel, nodeId, A11yProp.HEADING, parseBool(value) ? 1 : 0);
      return;
    case 'aria-label':
    case 'ariaLabel':
    case 'accessibilityLabel':
      setHostA11yStr(kernel, nodeId, A11yProp.LABEL, String(value ?? ''));
      return;
    case 'accessibilityHint':
      setHostA11yStr(kernel, nodeId, A11yProp.HINT, String(value ?? ''));
      return;
    case 'accessibilityValue':
      setHostA11yStr(kernel, nodeId, A11yProp.VALUE, String(value ?? ''));
      return;
    case 'testId':
    case 'testID':
    case 'accessibilityIdentifier':
      setHostA11yStr(kernel, nodeId, A11yProp.IDENTIFIER, String(value ?? ''));
      return;
    case 'src':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.IMAGE, 1, String(value ?? ''));
      return;
    case 'stretch': {
      const mode = typeof value === 'number' ? value : IMAGE_STRETCH_MAP[String(value)];
      if (mode !== undefined) setWidgetProp(kernel, nodeId, WidgetOpcode.IMAGE, 2, mode);
      return;
    }
    case 'tintColor': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) setWidgetProp(kernel, nodeId, WidgetOpcode.IMAGE, 3, rgba);
      return;
    }
    case 'cornerRadius':
    case 'borderRadius':
      if (typeof value === 'number') {
        setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, 1, f32ToU32(value));
      }
      return;
    case 'borderWidth':
      if (typeof value === 'number') {
        setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, 2, f32ToU32(value));
      }
      return;
    case 'borderColor': {
      const rgba = parseRgbaColor(value);
      if (rgba !== null) setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, 3, rgba);
      return;
    }
    default:
      if (typeof value === 'string') {
        // Ignore unknown string props unless numeric prop id
        return;
      }
      if (typeof value === 'number' && name.startsWith('prop:')) {
        const propId = Number.parseInt(name.slice(5), 10);
        if (Number.isInteger(propId) && propId > 0) {
          setWidgetProp(kernel, nodeId, opcode, propId, value >>> 0);
        }
      }
  }
}

export interface NsSolidRenderer {
  createElement(tag: string, backend?: LayoutBackendSpec): NsSolidNode;
  createTextNode(value: string): NsSolidNode;
  replaceText(textNode: NsSolidNode, value: string): void;
  setProperty(node: NsSolidNode, name: string, value: unknown, prev?: unknown): void;
  setProp(node: NsSolidNode, name: string, value: unknown, prev?: unknown): void;
  insertNode(parent: NsSolidNode, node: NsSolidNode, anchor?: NsSolidNode): void;
  isTextNode(node: NsSolidNode): boolean;
  removeNode(parent: NsSolidNode, node: NsSolidNode): void;
  getParentNode(node: NsSolidNode): NsSolidNode | undefined;
  getFirstChild(node: NsSolidNode): NsSolidNode | undefined;
  getNextSibling(node: NsSolidNode): NsSolidNode | undefined;
  mount(rootNode: NsSolidNode, viewport?: { width: number; height: number }): number;
  flush(): number;
}

/**
 * Creates a SolidJS Universal Renderer (`solid-js/universal`) host over
 * `@ns-experiment/kernel`'s flat `NodeId` SAB intrinsics.
 */
export function createNsSolidRenderer(
  kernel: Kernel,
  options: NsSolidRendererOptions = {},
): NsSolidRenderer {
  if (options.backend !== undefined) {
    setDefaultLayoutBackend(options.backend);
  }

  const tagMap: Record<string, number> = {
    ...DEFAULT_TAG_OPCODES,
    ...(options.customTags ?? {}),
  };

  const appliedProps = new WeakMap<NsSolidNode, Map<string, unknown>>();

  const rebindBackend = (node: NsSolidNode, spec: LayoutBackendSpec): void => {
    const nextBackendId = resolveLayoutBackendId(spec);
    if ((node.backendId ?? 0) === nextBackendId) return;

    const oldId = node.id;
    const parent = node.parent;
    const siblingIdx = parent ? parent.children.indexOf(node) : -1;
    if (parent) {
      removeChild(kernel, parent.id, oldId);
    }
    destroyNode(kernel, oldId);

    const flags = nextBackendId !== 0 ? encodeCreateNodeFlags(nextBackendId) : 0;
    const newId = createNode(kernel, node.opcode, flags);
    node.id = newId;
    node.backendId = nextBackendId;

    const saved = appliedProps.get(node);
    if (saved) {
      for (const [k, v] of saved) {
        applyPropToKernel(kernel, newId, node.opcode, k, v);
      }
    }
    if (node.isText && node.textValue !== undefined) {
      setWidgetStringProp(kernel, newId, WidgetOpcode.TEXT, 1, node.textValue);
    }
    for (const child of node.children) {
      appendChild(kernel, newId, child.id);
    }
    if (parent) {
      const nextSibling = siblingIdx !== -1 ? parent.children[siblingIdx + 1] : undefined;
      if (nextSibling) {
        insertBefore(kernel, parent.id, newId, nextSibling.id);
      } else {
        appendChild(kernel, parent.id, newId);
      }
    }
  };

  const setProperty = (node: NsSolidNode, name: string, value: unknown, _prev?: unknown): void => {
    if (name === 'backend') {
      rebindBackend(node, value as LayoutBackendSpec);
      return;
    }
    if (name === 'textContent' || (node.isText && name === 'text')) {
      node.textValue = String(value ?? '');
    }
    let propsMap = appliedProps.get(node);
    if (!propsMap) {
      propsMap = new Map();
      appliedProps.set(node, propsMap);
    }
    propsMap.set(name, value);
    applyPropToKernel(kernel, node.id, node.opcode, name, value);
  };

  return {
    createElement(tag: string, backend?: LayoutBackendSpec): NsSolidNode {
      const opcode = tagMap[tag] ?? WidgetOpcode.VIEW;
      const backendId = backend !== undefined ? resolveLayoutBackendId(backend) : 0;
      const flags = backendId !== 0 ? encodeCreateNodeFlags(backendId) : 0;
      const id = createNode(kernel, opcode, flags);
      return {
        id,
        opcode,
        tag,
        isText: opcode === WidgetOpcode.TEXT,
        backendId,
        parent: null,
        children: [],
      };
    },

    createTextNode(value: string): NsSolidNode {
      const id = createNode(kernel, WidgetOpcode.TEXT);
      setWidgetStringProp(kernel, id, WidgetOpcode.TEXT, 1, value);
      return {
        id,
        opcode: WidgetOpcode.TEXT,
        tag: '#text',
        isText: true,
        parent: null,
        children: [],
        textValue: value,
      };
    },

    replaceText(textNode: NsSolidNode, value: string): void {
      textNode.textValue = value;
      setWidgetStringProp(kernel, textNode.id, WidgetOpcode.TEXT, 1, value);
    },

    setProperty,
    setProp: setProperty,

    insertNode(parent: NsSolidNode, node: NsSolidNode, anchor?: NsSolidNode): void {
      if (node.parent) {
        const oldIdx = node.parent.children.indexOf(node);
        if (oldIdx !== -1) {
          node.parent.children.splice(oldIdx, 1);
        }
      }
      node.parent = parent;
      if (anchor) {
        const idx = parent.children.indexOf(anchor);
        if (idx !== -1) {
          parent.children.splice(idx, 0, node);
          insertBefore(kernel, parent.id, node.id, anchor.id);
          return;
        }
      }
      parent.children.push(node);
      appendChild(kernel, parent.id, node.id);
    },

    isTextNode(node: NsSolidNode): boolean {
      return node.isText;
    },

    removeNode(parent: NsSolidNode, node: NsSolidNode): void {
      const idx = parent.children.indexOf(node);
      if (idx !== -1) {
        parent.children.splice(idx, 1);
      }
      node.parent = null;
      removeChild(kernel, parent.id, node.id);
      destroyNode(kernel, node.id);
    },

    getParentNode(node: NsSolidNode): NsSolidNode | undefined {
      return node.parent ?? undefined;
    },

    getFirstChild(node: NsSolidNode): NsSolidNode | undefined {
      return node.children[0];
    },

    getNextSibling(node: NsSolidNode): NsSolidNode | undefined {
      if (!node.parent) {
        return undefined;
      }
      const idx = node.parent.children.indexOf(node);
      return idx !== -1 ? node.parent.children[idx + 1] : undefined;
    },

    mount(rootNode: NsSolidNode, viewport?: { width: number; height: number }): number {
      setRoot(kernel, rootNode.id);
      if (viewport) {
        computeLayout(kernel, rootNode.id, viewport.width, viewport.height);
      }
      return flush(kernel);
    },

    flush(): number {
      return flush(kernel);
    },
  };
}
