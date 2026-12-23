import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JsKernelBackend,
  JustifyContent,
  NODE_ID_NULL,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  f32ToU32,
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
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  TEXT_WIDGET_PROPS,
} from './protocol.js';
import {
  DIM_STYLE_PROPS,
  INSET_SIDE_EDGES,
  MARGIN_SIDE_EDGES,
  MASON_VIEW_STRING_ATTRS,
  PADDING_SIDE_EDGES,
  normalizeStyleKey,
} from './prop-tables.js';

export interface ResetStylePropOptions {
  readonly defaultDisplay?: number | undefined;
  readonly defaultFlexDirection?: FlexDirection | undefined;
  readonly defaultFlexGrow?: number | undefined;
  readonly defaultFontSize?: number | undefined;
  readonly defaultColor?: number | undefined;
}

/** Forwards `gridTemplateColumns` to headless JS layout engines when present. */
export function forwardHeadlessGridTemplate(
  kernel: Kernel,
  nodeId: NodeId,
  template: string,
): void {
  if (kernel.backend instanceof JsKernelBackend) {
    const layout = kernel.backend.getLayoutEngine() as
      | { setGridTemplateColumns?: (id: NodeId, tpl: string) => void }
      | null;
    layout?.setGridTemplateColumns?.(nodeId, template);
  }
}

function resolveTextOp(opcode: number): number {
  return opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
}

/**
 * Resets a single layout, spacing, positioning, typography, or visual style
 * property back to its canonical default on `nodeId`.
 */
export function resetSingleStyleProp(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  key: string,
  options: ResetStylePropOptions = {},
): boolean {
  if (nodeId === NODE_ID_NULL) return false;
  const norm = normalizeStyleKey(key);

  const dimProp = DIM_STYLE_PROPS[norm];
  if (dimProp !== undefined) {
    setStyleF32(kernel, nodeId, dimProp, 0, StyleUnit.AUTO);
    return true;
  }

  const padEdge = PADDING_SIDE_EDGES[norm];
  if (padEdge !== undefined) {
    setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, 0, padEdge);
    return true;
  }

  const marginEdge = MARGIN_SIDE_EDGES[norm];
  if (marginEdge !== undefined) {
    setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, 0, marginEdge);
    return true;
  }

  const insetEdge = INSET_SIDE_EDGES[norm];
  if (insetEdge !== undefined) {
    setStyleEdgesF32(kernel, nodeId, StyleProp.INSET, 0, insetEdge);
    return true;
  }

  switch (norm) {
    case 'flex':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, options.defaultFlexGrow ?? 0);
      setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, 1);
      setStyleF32(kernel, nodeId, StyleProp.FLEX_BASIS, 0, StyleUnit.AUTO);
      return true;
    case 'flexGrow':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, options.defaultFlexGrow ?? 0);
      return true;
    case 'flexShrink':
      setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, 1);
      return true;
    case 'flexDirection':
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, options.defaultFlexDirection ?? FlexDirection.COLUMN);
      return true;
    case 'flexWrap':
      setStyleI32(kernel, nodeId, StyleProp.FLEX_WRAP, FlexWrap.NO_WRAP);
      return true;
    case 'justifyContent':
      setStyleI32(kernel, nodeId, StyleProp.JUSTIFY_CONTENT, JustifyContent.FLEX_START);
      return true;
    case 'alignItems':
      setStyleI32(kernel, nodeId, StyleProp.ALIGN_ITEMS, AlignItems.STRETCH);
      return true;
    case 'alignSelf':
      setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, AlignSelf.AUTO);
      return true;
    case 'display':
      setStyleI32(kernel, nodeId, StyleProp.DISPLAY, options.defaultDisplay ?? DisplayMode.FLEX);
      return true;
    case 'position':
      setStyleI32(kernel, nodeId, StyleProp.POSITION_TYPE, PositionType.RELATIVE);
      return true;
    case 'gap':
      setStyleF32(kernel, nodeId, StyleProp.GAP, 0);
      return true;
    case 'rowGap':
      setStyleF32(kernel, nodeId, StyleProp.ROW_GAP, 0);
      return true;
    case 'columnGap':
      setStyleF32(kernel, nodeId, StyleProp.COLUMN_GAP, 0);
      return true;
    case 'aspectRatio':
      setStyleF32(kernel, nodeId, StyleProp.ASPECT_RATIO, 0, StyleUnit.AUTO);
      return true;
    case 'padding':
      setStyleEdgesF32(kernel, nodeId, StyleProp.PADDING, 0, EdgeMask.ALL);
      return true;
    case 'margin':
      setStyleEdgesF32(kernel, nodeId, StyleProp.MARGIN, 0, EdgeMask.ALL);
      return true;
    case 'opacity':
      setHostOpacity(kernel, nodeId, 1);
      return true;
    case 'backgroundColor':
    case 'background':
      setHostBgColor(kernel, nodeId, 0);
      return true;
    case 'visibility':
      setHostVisibility(kernel, nodeId, HostVisibility.VISIBLE);
      return true;
    case 'clip':
      setHostClip(kernel, nodeId, false);
      return true;
    case 'overflow':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'visible');
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'visible');
      setHostClip(kernel, nodeId, false);
      return true;
    case 'overflowX':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'visible');
      return true;
    case 'overflowY':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'visible');
      return true;
    case 'boxShadow':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BOX_SHADOW, 'none');
      return true;
    case 'borderWidth':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
      return true;
    case 'borderColor':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, 0);
      return true;
    case 'border':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, 0);
      return true;
    case 'borderRadius':
    case 'cornerRadius':
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_RADIUS, f32ToU32(0));
      return true;
    case 'color': {
      const defColor = (options.defaultColor ?? 0) >>> 0;
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.COLOR, defColor);
      } else if (opcode === WidgetOpcode.SWITCH) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.COLOR, defColor);
      } else if (opcode === WidgetOpcode.SLIDER) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.COLOR, defColor);
      } else {
        setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.COLOR, defColor);
      }
      return true;
    }
    case 'fontSize': {
      const defSize = f32ToU32(options.defaultFontSize ?? 14);
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FONT_SIZE, defSize);
      } else {
        setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.FONT_SIZE, defSize);
      }
      return true;
    }
    case 'fontWeight':
    case 'bold':
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.FONT_WEIGHT, 0);
      return true;
    case 'textAlign':
    case 'textAlignment':
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.TEXT_ALIGN, 0);
      return true;
    case 'maxLines':
    case 'whiteSpace':
    case 'textWrap':
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.MAX_LINES, 0);
      return true;
    default: {
      const masonStrProp = MASON_VIEW_STRING_ATTRS[norm];
      if (masonStrProp !== undefined) {
        if (norm === 'gridTemplateColumns') forwardHeadlessGridTemplate(kernel, nodeId, '');
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, masonStrProp, '');
        return true;
      }
      return false;
    }
  }
}
