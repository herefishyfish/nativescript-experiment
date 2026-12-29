import {
  AlignSelf,
  FlexDirection,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  f32ToU32,
  setStyleF32,
  setStyleI32,
  setWidgetProp,
  setWidgetStringProp,
  type Kernel,
  type NodeId,
} from '@ns-experiment/kernel';
import {
  CANVAS_WIDGET_PROPS,
  IMAGE_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_CANVAS,
  SCROLL_WIDGET_PROPS,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  TEXT_WIDGET_PROPS,
} from './protocol.js';
import {
  CANVAS_CONTEXT_TYPE_MAP,
  IMAGE_STRETCH_MAP,
  KEYBOARD_TYPE_MAP,
  TEXT_ALIGN_MAP,
  parseBool,
  parseDim,
  parseFiniteFloat,
  parseFiniteInt,
  parseRgba,
  splitWhitespaceRespectingParens,
} from './prop-tables.js';

export function resolveTextOp(opcode: number): number {
  return opcode === WidgetOpcode.BUTTON ? WidgetOpcode.BUTTON : WidgetOpcode.TEXT;
}

export function applyFlexShorthand(kernel: Kernel, nodeId: NodeId, value: unknown): boolean {
  if (typeof value === 'string') {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === 'none' || trimmed === 'auto') {
      const grow = trimmed === 'auto' ? 1 : 0;
      setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, grow);
      setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, grow);
      setStyleF32(kernel, nodeId, StyleProp.FLEX_BASIS, 0, StyleUnit.AUTO);
      return true;
    }
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      let emitted = false;
      const grow = Number.parseFloat(parts[0]!);
      if (Number.isFinite(grow)) {
        setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, grow);
        emitted = true;
      }
      const second = parts[1]!;
      if (parts.length === 2 && (second === 'auto' || /[%a-z]$/i.test(second))) {
        const basis = parseDim(second);
        if (basis) {
          setStyleF32(kernel, nodeId, StyleProp.FLEX_BASIS, basis.value, basis.unit);
          emitted = true;
        }
      } else {
        const shrink = Number.parseFloat(second);
        if (Number.isFinite(shrink)) {
          setStyleF32(kernel, nodeId, StyleProp.FLEX_SHRINK, shrink);
          emitted = true;
        }
        if (parts[2] !== undefined) {
          const basis = parseDim(parts[2]);
          if (basis) {
            setStyleF32(kernel, nodeId, StyleProp.FLEX_BASIS, basis.value, basis.unit);
            emitted = true;
          }
        }
      }
      return emitted;
    }
  }
  const n = parseFiniteFloat(value);
  if (n === null) return false;
  setStyleF32(kernel, nodeId, StyleProp.FLEX_GROW, n);
  return true;
}

export function applyBorderShorthand(kernel: Kernel, nodeId: NodeId, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.toLowerCase() === 'none') {
    setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(0));
    setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, 0);
    return true;
  }
  let emitted = false;
  for (const part of splitWhitespaceRespectingParens(trimmed)) {
    const rgba = parseRgba(part);
    if (rgba !== null) {
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_COLOR, rgba);
      emitted = true;
      continue;
    }
    const width = Number.parseFloat(part);
    if (Number.isFinite(width)) {
      setWidgetProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.BORDER_WIDTH, f32ToU32(width));
      emitted = true;
    }
  }
  return emitted;
}

export function applyOrientationProp(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  value: unknown,
): boolean {
  const s = String(value).trim().toLowerCase();
  if (opcode === WidgetOpcode.SCROLL) {
    if (s === 'horizontal' || s === 'row') {
      setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, SCROLL_WIDGET_PROPS.ORIENTATION, 1);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'scroll');
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'hidden');
      return true;
    }
    if (s === 'both') {
      setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, SCROLL_WIDGET_PROPS.ORIENTATION, 2);
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'scroll');
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
      return true;
    }
    if (s === 'vertical' || s === 'column') {
      setWidgetProp(kernel, nodeId, WidgetOpcode.SCROLL, SCROLL_WIDGET_PROPS.ORIENTATION, 0);
      setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_X, 'hidden');
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.VIEW, MASON_VIEW_STYLE_PROPS.OVERFLOW_Y, 'scroll');
      return true;
    }
    return false;
  }
  if (s === 'horizontal' || s === 'row') {
    setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.ROW);
    return true;
  }
  if (s === 'vertical' || s === 'column') {
    setStyleI32(kernel, nodeId, StyleProp.FLEX_DIRECTION, FlexDirection.COLUMN);
    return true;
  }
  return false;
}

export function applyAlignmentShorthand(kernel: Kernel, nodeId: NodeId, value: unknown): boolean {
  const a = String(value).trim().toLowerCase();
  const self =
    a === 'left' || a === 'top' || a === 'start'
      ? AlignSelf.FLEX_START
      : a === 'center' || a === 'middle'
        ? AlignSelf.CENTER
        : a === 'right' || a === 'bottom' || a === 'end'
          ? AlignSelf.FLEX_END
          : a === 'stretch'
            ? AlignSelf.STRETCH
            : undefined;
  if (self === undefined) return false;
  setStyleI32(kernel, nodeId, StyleProp.ALIGN_SELF, self);
  return true;
}

export function applyWidgetSpecificProp(
  kernel: Kernel,
  nodeId: NodeId,
  opcode: number,
  norm: string,
  value: unknown,
  onTextChange?: (text: string) => void,
): boolean | null {
  switch (norm) {
    case 'text':
    case 'textContent': {
      const str = String(value);
      onTextChange?.(str);
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, str);
      } else {
        setWidgetStringProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.TEXT, str);
      }
      return true;
    }
    case 'value':
    case 'modelValue': {
      if (opcode === WidgetOpcode.INPUT) {
        const str = String(value);
        onTextChange?.(str);
        setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.TEXT, str);
        return true;
      }
      if (opcode === WidgetOpcode.SLIDER) {
        const n = parseFiniteFloat(value);
        if (n === null) return false;
        setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.VALUE, f32ToU32(n));
        return true;
      }
      if (norm === 'modelValue' && opcode === WidgetOpcode.SWITCH) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.CHECKED, parseBool(value) ? 1 : 0);
        return true;
      }
      return false;
    }
    case 'hint':
    case 'placeholder':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.HINT, String(value));
      return true;
    case 'keyboardType': {
      const k = typeof value === 'number' ? value : (KEYBOARD_TYPE_MAP[String(value).trim().toLowerCase()] ?? 0);
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.KEYBOARD_TYPE, (k | 0) >>> 0);
      return true;
    }
    case 'maxLength': {
      const n = parseFiniteInt(value);
      if (n === null) return false;
      setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.MAX_LENGTH, Math.max(0, n) >>> 0);
      return true;
    }
    case 'fontSize': {
      const n = parseFiniteFloat(value);
      if (n === null) return false;
      if (opcode === WidgetOpcode.INPUT) {
        setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.FONT_SIZE, f32ToU32(n));
      } else {
        setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.FONT_SIZE, f32ToU32(n));
      }
      return true;
    }
    case 'color': {
      const rgba = parseRgba(value);
      if (rgba === null) return false;
      if (opcode === WidgetOpcode.INPUT) setWidgetProp(kernel, nodeId, WidgetOpcode.INPUT, INPUT_WIDGET_PROPS.COLOR, rgba);
      else if (opcode === WidgetOpcode.SWITCH) setWidgetProp(kernel, nodeId, WidgetOpcode.SWITCH, SWITCH_WIDGET_PROPS.COLOR, rgba);
      else if (opcode === WidgetOpcode.SLIDER) setWidgetProp(kernel, nodeId, WidgetOpcode.SLIDER, SLIDER_WIDGET_PROPS.COLOR, rgba);
      else setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.COLOR, rgba);
      return true;
    }
    case 'textAlign':
    case 'textAlignment': {
      const align = typeof value === 'number' ? value : TEXT_ALIGN_MAP[String(value).trim().toLowerCase()];
      if (align === undefined) return false;
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.TEXT_ALIGN, (align | 0) >>> 0);
      return true;
    }
    case 'whiteSpace': {
      const s = String(value).trim().toLowerCase();
      if (s === 'nowrap') {
        setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.MAX_LINES, 1);
        return true;
      }
      if (s === 'normal' || s === 'pre' || s === 'pre-wrap' || s === 'pre-line' || s === 'break-spaces') {
        setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.MAX_LINES, 0);
        return true;
      }
      return false;
    }
    case 'textWrap':
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.MAX_LINES, parseBool(value) ? 0 : 1);
      return true;
    case 'maxLines': {
      const n = parseFiniteInt(value);
      if (n === null) return false;
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.MAX_LINES, Math.max(0, n) >>> 0);
      return true;
    }
    case 'bold':
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.FONT_WEIGHT, parseBool(value) ? 1 : 0);
      return true;
    case 'fontWeight': {
      const s = String(value).trim().toLowerCase();
      const parsed = Number.parseInt(s, 10);
      const weight =
        Number.isFinite(parsed) && parsed >= 100 && parsed <= 900
          ? parsed >>> 0
          : s === 'bold' || s === 'semibold'
            ? 1
            : 0;
      setWidgetProp(kernel, nodeId, resolveTextOp(opcode), TEXT_WIDGET_PROPS.FONT_WEIGHT, weight);
      return true;
    }
    case 'src':
      setWidgetStringProp(kernel, nodeId, WidgetOpcode.IMAGE, IMAGE_WIDGET_PROPS.SRC, String(value));
      return true;
    case 'stretch':
    case 'objectFit': {
      const raw = String(value).trim();
      const mode = typeof value === 'number' ? value : (IMAGE_STRETCH_MAP[raw] ?? IMAGE_STRETCH_MAP[raw.toLowerCase()]);
      if (mode === undefined) return false;
      setWidgetProp(kernel, nodeId, WidgetOpcode.IMAGE, IMAGE_WIDGET_PROPS.STRETCH, (mode | 0) >>> 0);
      return true;
    }
    case 'pixelRatio': {
      if (opcode !== OP_WIDGET_CANVAS) return false;
      const n = parseFiniteFloat(value);
      if (n === null) return false;
      setWidgetProp(kernel, nodeId, OP_WIDGET_CANVAS, CANVAS_WIDGET_PROPS.PIXEL_RATIO, f32ToU32(n));
      return true;
    }
    case 'contextType': {
      if (opcode !== OP_WIDGET_CANVAS) return false;
      const ctxType =
        typeof value === 'number'
          ? (Number.isFinite(value) ? value : undefined)
          : CANVAS_CONTEXT_TYPE_MAP[String(value).trim().toLowerCase()];
      if (ctxType === undefined) return false;
      setWidgetProp(kernel, nodeId, OP_WIDGET_CANVAS, CANVAS_WIDGET_PROPS.CONTEXT_TYPE, (ctxType | 0) >>> 0);
      return true;
    }
    default:
      return null;
  }
}
