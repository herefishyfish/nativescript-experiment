import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  AlignSelf,
  HostVisibility,
  NODE_ID_NULL,
  PositionType,
  StyleProp,
  WidgetOpcode,
  f32ToU32,
  setHostA11yI32,
  setHostA11yStr,
  setHostBgColor,
  setHostClip,
  setHostOpacity,
  setHostVisibility,
  setStyleEdgesF32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  type Kernel,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  GESTURE_TYPE_IDS,
  GESTURE_WIDGET_PROPS,
  IMAGE_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_GESTURES,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
} from './protocol.js';
import {
  A11Y_LIVE_MAP,
  A11Y_ROLE_MAP,
  A11Y_STATE_MAP,
  DIM_STYLE_PROPS,
  ENUM_LAYOUT_PROPS,
  INSET_SIDE_EDGES,
  MARGIN_SIDE_EDGES,
  MASON_VIEW_STRING_ATTRS,
  PADDING_SIDE_EDGES,
  SCALAR_STYLE_PROPS,
  VISIBILITY_MAP,
  collectStyleEntries,
  normalizeStyleKey,
  parseBool,
  parseDim,
  parseEdgeShorthand,
  parseFiniteFloat,
  parseRgba,
} from './prop-tables.js';
import { forwardHeadlessGridTemplate } from './prop-reset.js';
import {
  applyAlignmentShorthand,
  applyBorderShorthand,
  applyFlexShorthand,
  applyOrientationProp,
  applyWidgetSpecificProp,
} from './prop-handlers.js';

export * from './prop-tables.js';
export {
  forwardHeadlessGridTemplate,
  resetSingleStyleProp,
  type ResetStylePropOptions,
} from './prop-reset.js';

export interface ApplyPropOptions {
  readonly onDisabledChange?: ((disabled: boolean) => void) | undefined;
  readonly onGridTemplateColumns?: ((template: string) => void) | undefined;
  readonly onTextChange?: ((text: string) => void) | undefined;
}

/** Shared helper for `enabled`/`isEnabled`/`disabled`/`isDisabled` across form widgets. */
export function applyEnabledFlag(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  enabled: boolean,
  onDisabledChange?: (disabled: boolean) => void,
): boolean {
  onDisabledChange?.(!enabled);
  const flag = enabled ? 1 : 0;
  if (opcode === WidgetOpcode.SWITCH) {
    setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.ENABLED, flag);
    return true;
  }
  if (opcode === WidgetOpcode.SLIDER) {
    setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.ENABLED, flag);
    return true;
  }
  if (opcode === WidgetOpcode.INPUT) {
    setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE, flag);
    return true;
  }
  return onDisabledChange !== undefined;
}

/** Enables a native gesture recognizer (`0xA8`) on `nodeId`. */
export function enableGestureRecognizer(
  kernel: Kernel,
  nodeId: NodeId,
  gestureType: number,
  configFlags = gestureType === GESTURE_TYPE_IDS.SWIPE ? 0b1111 : 0,
): void {
  if (nodeId === NODE_ID_NULL) return;
  setWidgetProp(
    kernel,
    nodeId,
    OP_WIDGET_GESTURES,
    GESTURE_WIDGET_PROPS.ENABLE_RECOGNIZER,
    gestureType >>> 0,
    configFlags >>> 0,
  );
}

/** Disables a native gesture recognizer (`0xA8`) on `nodeId`. */
export function disableGestureRecognizer(
  kernel: Kernel,
  nodeId: NodeId,
  gestureType: number,
): void {
  if (nodeId === NODE_ID_NULL) return;
  setWidgetProp(
    kernel,
    nodeId,
    OP_WIDGET_GESTURES,
    GESTURE_WIDGET_PROPS.DISABLE_RECOGNIZER,
    gestureType >>> 0,
  );
}

const A11Y_BOOL_PROPS: Readonly<Record<string, A11yProp>> = Object.freeze({
  accessible: A11yProp.ENABLED,
  accessibilityEnabled: A11yProp.ENABLED,
  accessibilityHidden: A11yProp.HIDDEN,
  ariaHidden: A11yProp.HIDDEN,
  accessibilityHeading: A11yProp.HEADING,
});

const A11Y_STR_PROPS: Readonly<Record<string, A11yProp>> = Object.freeze({
  ariaLabel: A11yProp.LABEL,
  accessibilityLabel: A11yProp.LABEL,
  accessibilityHint: A11yProp.HINT,
  accessibilityValue: A11yProp.VALUE,
  testId: A11yProp.IDENTIFIER,
  testID: A11yProp.IDENTIFIER,
  accessibilityIdentifier: A11yProp.IDENTIFIER,
});

const WIDGET_BOOL_PROPS: Readonly<Record<string, readonly [opcode: number, propId: number]>> =
  Object.freeze({
    secure: [WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.SECURE],
    editable: [WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.EDITABLE],
    focus: [WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FOCUS],
    checked: [WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.CHECKED],
  });

const WIDGET_F32_PROPS: Readonly<Record<string, readonly [opcode: number, propId: number]>> =
  Object.freeze({
    minValue: [WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MIN_VALUE],
    min: [WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MIN_VALUE],
    maxValue: [WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MAX_VALUE],
    max: [WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.MAX_VALUE],
    step: [WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.STEP],
    cornerRadius: [WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS],
    borderRadius: [WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS],
    borderWidth: [WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH],
  });

const WIDGET_COLOR_PROPS: Readonly<Record<string, readonly [opcode: number, propId: number]>> =
  Object.freeze({
    placeholderColor: [WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR],
    hintColor: [WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT_COLOR],
    offColor: [WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR],
    offBackgroundColor: [WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.OFF_COLOR],
    tintColor: [WidgetOpcode.IMAGE, IMAGE_WIDGET_PROPS.TINT_COLOR],
    borderColor: [WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR],
  });

/**
 * Canonical table-driven property/style dispatcher translating framework props
 * and CSS declarations into zero-DOM `@ns-experiment/kernel` SAB commands.
 */
export function applyPropToKernel(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  name: string,
  value: unknown,
  options: ApplyPropOptions = {},
): boolean {
  if (nodeId === NODE_ID_NULL) return false;
  if (name === 'style') {
    let emitted = false;
    for (const [k, v] of collectStyleEntries(value)) {
      if (applyPropToKernel(kernel, nodeId, opcode, k, v, options)) emitted = true;
    }
    return emitted;
  }
  if (value === undefined || value === null) return false;

  const norm = normalizeStyleKey(name);

  // Table-driven fast paths
  const dimProp = DIM_STYLE_PROPS[norm];
  if (dimProp !== undefined) {
    const dim = parseDim(value);
    if (!dim) return false;
    setStyleF32(kernel, nodeId, dimProp, dim.value, dim.unit);
    return true;
  }
  const scalarProp = SCALAR_STYLE_PROPS[norm];
  if (scalarProp !== undefined) {
    const n = parseFiniteFloat(value);
    if (n === null) return false;
    setStyleF32(kernel, nodeId, scalarProp, n);
    return true;
  }
  const enumDesc = ENUM_LAYOUT_PROPS[norm];
  if (enumDesc !== undefined) {
    const mapped = typeof value === 'number' ? value : enumDesc.table[String(value).trim().toLowerCase()];
    if (mapped === undefined) return false;
    setStyleI32(kernel, nodeId, enumDesc.prop, mapped);
    return true;
  }
  const padEdge = PADDING_SIDE_EDGES[norm];
  if (padEdge !== undefined) {
    const n = parseFiniteFloat(value);
    if (n === null) return false;
    setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, n, padEdge);
    return true;
  }
  const marginEdge = MARGIN_SIDE_EDGES[norm];
  if (marginEdge !== undefined) {
    const n = parseFiniteFloat(value);
    if (n === null) return false;
    setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, n, marginEdge);
    return true;
  }
  const insetEdge = INSET_SIDE_EDGES[norm];
  if (insetEdge !== undefined) {
    const n = parseFiniteFloat(value);
    if (n === null) return false;
    setStyleEdgesF32(kernel, nodeId, StyleProp.INSET, n, insetEdge);
    return true;
  }
  const masonStrProp = MASON_VIEW_STRING_ATTRS[norm];
  if (masonStrProp !== undefined) {
    const str = String(value).trim();
    if (!str) return false;
    if (norm === 'gridTemplateColumns') {
      forwardHeadlessGridTemplate(kernel, nodeId, str);
      options.onGridTemplateColumns?.(str);
    }
    setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, masonStrProp, str);
    return true;
  }
  const a11yBool = A11Y_BOOL_PROPS[norm];
  if (a11yBool !== undefined) {
    setHostA11yI32(kernel, nodeId, a11yBool, parseBool(value) ? 1 : 0);
    return true;
  }
  const a11yStr = A11Y_STR_PROPS[norm];
  if (a11yStr !== undefined) {
    setHostA11yStr(kernel, nodeId, a11yStr, String(value));
    return true;
  }
  const widgetBool = WIDGET_BOOL_PROPS[norm];
  if (widgetBool !== undefined) {
    setWidgetProp(kernel, nodeId, widgetBool[0], widgetBool[1], parseBool(value) ? 1 : 0);
    return true;
  }
  const widgetF32 = WIDGET_F32_PROPS[norm];
  if (widgetF32 !== undefined) {
    const n = parseFiniteFloat(value);
    if (n === null) return false;
    setWidgetProp(kernel, nodeId, widgetF32[0], widgetF32[1], f32ToU32(n));
    return true;
  }
  const widgetColor = WIDGET_COLOR_PROPS[norm];
  if (widgetColor !== undefined) {
    const rgba = parseRgba(value);
    if (rgba === null) return false;
    setWidgetProp(kernel, nodeId, widgetColor[0], widgetColor[1], rgba);
    return true;
  }

  const widgetResult = applyWidgetSpecificProp(kernel, nodeId, opcode, norm, value, options.onTextChange);
  if (widgetResult !== null) return widgetResult;

  switch (norm) {
    case 'flex':
      return applyFlexShorthand(kernel, nodeId, value);
    case 'border':
      return applyBorderShorthand(kernel, nodeId, value);
    case 'orientation':
      return applyOrientationProp(kernel, nodeId, opcode, value);
    case 'horizontalAlignment':
    case 'verticalAlignment':
      return applyAlignmentShorthand(kernel, nodeId, value);
    case 'dock': {
      const d = String(value).trim().toLowerCase();
      if (d === 'left') {
        setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, AlignSelf.FLEX_START);
        return true;
      }
      if (d === 'right') {
        setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, AlignSelf.FLEX_END);
        return true;
      }
      return false;
    }
    case 'position': {
      const m =
        typeof value === 'number'
          ? value
          : String(value).trim().toLowerCase() === 'absolute'
            ? PositionType.ABSOLUTE
            : PositionType.RELATIVE;
      setStyleI32(kernel, nodeId, StyleProp.POSITION_TYPE, m);
      return true;
    }
    case 'padding': {
      const edges = parseEdgeShorthand(value);
      if (!edges) return false;
      for (const e of edges) setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, e.amount, e.edge);
      return true;
    }
    case 'margin': {
      const edges = parseEdgeShorthand(value);
      if (!edges) return false;
      for (const e of edges) setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, e.amount, e.edge);
      return true;
    }
    case 'overflow': {
      const str = String(value).trim().toLowerCase();
      if (!str) return false;
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, str);
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, str);
      if (str === 'hidden' || str === 'clip') setHostClip(kernel, nodeId, true);
      else if (str === 'visible') setHostClip(kernel, nodeId, false);
      return true;
    }
    case 'overflowX':
    case 'overflowY': {
      const str = String(value).trim().toLowerCase();
      if (!str) return false;
      const propId =
        norm === 'overflowX' ? MASON_VIEW_STYLE_PROPS.OVERFLOW_X : MASON_VIEW_STYLE_PROPS.OVERFLOW_Y;
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, propId, str);
      return true;
    }
    case 'backgroundColor':
    case 'background': {
      const rgba = parseRgba(value);
      if (rgba !== null) {
        setHostBgColor(kernel, nodeId, rgba);
        return true;
      }
      if (typeof value === 'string' && value.trim().length > 0) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BACKGROUND, value.trim());
        return true;
      }
      return false;
    }
    case 'opacity': {
      const n = parseFiniteFloat(value);
      if (n === null) return false;
      setHostOpacity(kernel, nodeId, n);
      return true;
    }
    case 'visibility': {
      const vis =
        typeof value === 'number'
          ? (value as HostVisibility)
          : VISIBILITY_MAP[String(value).trim().toLowerCase()];
      if (vis === undefined) return false;
      setHostVisibility(kernel, nodeId, vis);
      return true;
    }
    case 'clip':
      setHostClip(kernel, nodeId, parseBool(value));
      return true;
    case 'enabled':
    case 'isEnabled':
      return applyEnabledFlag(kernel, nodeId, opcode, parseBool(value), options.onDisabledChange);
    case 'disabled':
    case 'isDisabled':
      return applyEnabledFlag(kernel, nodeId, opcode, !parseBool(value), options.onDisabledChange);
    case 'role':
    case 'accessibilityRole': {
      const role = typeof value === 'number' ? value : (A11Y_ROLE_MAP[String(value).trim().toLowerCase()] ?? A11yRole.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.ROLE, role);
      return true;
    }
    case 'accessibilityState': {
      const state = typeof value === 'number' ? value : (A11Y_STATE_MAP[String(value).trim().toLowerCase()] ?? A11yState.NORMAL);
      setHostA11yI32(kernel, nodeId, A11yProp.STATE, state);
      return true;
    }
    case 'ariaLive':
    case 'accessibilityLiveRegion': {
      const live = typeof value === 'number' ? value : (A11Y_LIVE_MAP[String(value).trim().toLowerCase()] ?? A11yLiveRegion.NONE);
      setHostA11yI32(kernel, nodeId, A11yProp.LIVE_REGION, live);
      return true;
    }
    default:
      if (typeof value === 'number' && name.startsWith('prop:')) {
        const propId = Number.parseInt(name.slice(5), 10);
        if (Number.isInteger(propId) && propId > 0) {
          setWidgetProp(kernel, nodeId, opcode, propId, value >>> 0);
          return true;
        }
      }
      return false;
  }
}
