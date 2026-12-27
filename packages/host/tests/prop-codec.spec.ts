import { describe, expect, it, vi } from 'vitest';
import {
  A11yProp,
  A11yRole,
  AlignItems,
  AlignSelf,
  CommandRingReader,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  FlexWrap,
  HostVisibility,
  JustifyContent,
  Opcode,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  u32ToF32,
  type DecodedCommand,
} from '@ns-experiment/kernel';
import {
  CANVAS_WIDGET_PROPS,
  GESTURE_TYPE_IDS,
  GESTURE_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_CANVAS,
  OP_WIDGET_GESTURES,
  SLIDER_WIDGET_PROPS,
  SWITCH_WIDGET_PROPS,
  TEXT_WIDGET_PROPS,
  applyPropToKernel,
  collectStyleEntries,
  disableGestureRecognizer,
  enableGestureRecognizer,
  normalizeStyleKey,
  parseBool,
  parseDim,
  parseEdgeShorthand,
  parseRgba,
  resetSingleStyleProp,
} from '../src/index.js';

function drainRaw(kernel: ReturnType<typeof createKernel>): DecodedCommand[] {
  const reader = CommandRingReader.attach(kernel.ring.buffer);
  const out: DecodedCommand[] = [];
  reader.drain((cmd) => out.push(cmd));
  return out;
}

describe('@ns-experiment/host prop-codec', () => {
  it('parses colors, dimensions, edge shorthands, booleans, and style collections', () => {
    expect(parseRgba('red')).toBe(0xff0000ff);
    expect(parseRgba('fuchsia')).toBe(0xff00ffff);
    expect(parseRgba('transparent')).toBe(0x00000000);
    expect(parseRgba('#0f8')).toBe(0x00ff88ff);
    expect(parseRgba('#112233')).toBe(0x112233ff);
    expect(parseRgba('#11223344')).toBe(0x11223344);
    expect(parseRgba('rgba(255, 0, 128, 0.5)')).toBe(0xff008080);
    expect(parseRgba('not-a-color')).toBeNull();

    expect(parseDim(42)).toEqual({ value: 42, unit: StyleUnit.POINTS });
    expect(parseDim('auto')).toEqual({ value: 0, unit: StyleUnit.AUTO });
    expect(parseDim('50%')).toEqual({ value: 50, unit: StyleUnit.PERCENT });
    expect(parseDim('16px')).toEqual({ value: 16, unit: StyleUnit.POINTS });
    expect(parseDim('')).toBeNull();

    expect(parseEdgeShorthand(8)).toEqual([{ edge: EdgeMask.ALL, amount: 8 }]);
    expect(parseEdgeShorthand('4 12')).toEqual([
      { edge: EdgeMask.VERTICAL, amount: 4 },
      { edge: EdgeMask.HORIZONTAL, amount: 12 },
    ]);
    expect(parseEdgeShorthand('1 2 3')).toEqual([
      { edge: EdgeMask.TOP, amount: 1 },
      { edge: EdgeMask.HORIZONTAL, amount: 2 },
      { edge: EdgeMask.BOTTOM, amount: 3 },
    ]);
    expect(parseEdgeShorthand('1, 2, 3, 4')).toEqual([
      { edge: EdgeMask.TOP, amount: 1 },
      { edge: EdgeMask.RIGHT, amount: 2 },
      { edge: EdgeMask.BOTTOM, amount: 3 },
      { edge: EdgeMask.LEFT, amount: 4 },
    ]);

    expect(parseBool(true)).toBe(true);
    expect(parseBool(false)).toBe(false);
    expect(parseBool('')).toBe(true);
    expect(parseBool('false')).toBe(false);
    expect(parseBool('yes')).toBe(true);
    expect(normalizeStyleKey('background-color')).toBe('backgroundColor');

    const collected = collectStyleEntries([
      'background-color: rgba(1, 2, 3, 0.5); border-radius: 8px',
      { fontSize: 16, '--ignored': '1' },
    ]);
    expect(collected.get('backgroundColor')).toBe('rgba(1, 2, 3, 0.5)');
    expect(collected.get('borderRadius')).toBe('8px');
    expect(collected.get('fontSize')).toBe(16);
    expect(collected.has('--ignored')).toBe(false);
  });

  it('dispatches multi-token flex, border with rgba(), canvas props, enabled/disabled, and gestures', () => {
    const kernel = createKernel();
    const viewId = kernel.createNode(WidgetOpcode.VIEW);
    const canvasId = kernel.createNode(OP_WIDGET_CANVAS);
    const swId = kernel.createNode(WidgetOpcode.SWITCH);
    const slId = kernel.createNode(WidgetOpcode.SLIDER);
    const inId = kernel.createNode(WidgetOpcode.INPUT);
    drainRaw(kernel);

    // Multi-token flex
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'flex', '2 0 50%')).toBe(true);
    let cmds = drainRaw(kernel);
    expect(cmds).toHaveLength(3);
    expect(cmds[0]!.propId).toBe(StyleProp.FLEX_GROW);
    expect(u32ToF32(cmds[0]!.arg0)).toBeCloseTo(2);
    expect(cmds[1]!.propId).toBe(StyleProp.FLEX_SHRINK);
    expect(u32ToF32(cmds[1]!.arg0)).toBeCloseTo(0);
    expect(cmds[2]!.propId).toBe(StyleProp.FLEX_BASIS);
    expect(u32ToF32(cmds[2]!.arg0)).toBeCloseTo(50);
    expect(cmds[2]!.arg1).toBe(StyleUnit.PERCENT);

    // Border shorthand with rgba(...) containing spaces
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'border', '2px solid rgba(255, 0, 0, 1)')).toBe(true);
    cmds = drainRaw(kernel);
    expect(cmds).toContainEqual(
      expect.objectContaining({
        opcode: WidgetOpcode.VIEW,
        propId: MASON_VIEW_STYLE_PROPS.BORDER_WIDTH,
      }),
    );
    expect(cmds).toContainEqual(
      expect.objectContaining({
        opcode: WidgetOpcode.VIEW,
        propId: MASON_VIEW_STYLE_PROPS.BORDER_COLOR,
        arg0: 0xff0000ff,
      }),
    );

    // Canvas pixelRatio & contextType (only on OP_WIDGET_CANVAS)
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'pixelRatio', 2)).toBe(false);
    expect(applyPropToKernel(kernel, canvasId, OP_WIDGET_CANVAS, 'pixelRatio', 2.5)).toBe(true);
    expect(applyPropToKernel(kernel, canvasId, OP_WIDGET_CANVAS, 'contextType', 'webgl')).toBe(true);
    cmds = drainRaw(kernel);
    expect(cmds[0]).toMatchObject({ opcode: OP_WIDGET_CANVAS, propId: CANVAS_WIDGET_PROPS.PIXEL_RATIO });
    expect(u32ToF32(cmds[0]!.arg0)).toBeCloseTo(2.5);
    expect(cmds[1]).toMatchObject({ opcode: OP_WIDGET_CANVAS, propId: CANVAS_WIDGET_PROPS.CONTEXT_TYPE, arg0: 1 });

    // Shared enabled / isEnabled / disabled / isDisabled helper
    const onDisabled = vi.fn();
    expect(applyPropToKernel(kernel, swId, WidgetOpcode.SWITCH, 'disabled', true, { onDisabledChange: onDisabled })).toBe(true);
    expect(applyPropToKernel(kernel, slId, WidgetOpcode.SLIDER, 'isDisabled', false, { onDisabledChange: onDisabled })).toBe(true);
    expect(applyPropToKernel(kernel, inId, WidgetOpcode.INPUT, 'isEnabled', false, { onDisabledChange: onDisabled })).toBe(true);
    expect(onDisabled.mock.calls).toEqual([[true], [false], [true]]);
    cmds = drainRaw(kernel);
    expect(cmds[0]).toMatchObject({ opcode: WidgetOpcode.SWITCH, propId: SWITCH_WIDGET_PROPS.ENABLED, arg0: 0 });
    expect(cmds[1]).toMatchObject({ opcode: WidgetOpcode.SLIDER, propId: SLIDER_WIDGET_PROPS.ENABLED, arg0: 1 });
    expect(cmds[2]).toMatchObject({ opcode: WidgetOpcode.INPUT, propId: INPUT_WIDGET_PROPS.EDITABLE, arg0: 0 });

    // Gestures & A11y
    enableGestureRecognizer(kernel, viewId, GESTURE_TYPE_IDS.SWIPE);
    disableGestureRecognizer(kernel, viewId, GESTURE_TYPE_IDS.SWIPE);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'role', 'button')).toBe(true);
    cmds = drainRaw(kernel);
    expect(cmds[0]).toMatchObject({
      opcode: OP_WIDGET_GESTURES,
      propId: GESTURE_WIDGET_PROPS.ENABLE_RECOGNIZER,
      arg0: GESTURE_TYPE_IDS.SWIPE,
      arg1: 0b1111,
    });
    expect(cmds[1]).toMatchObject({
      opcode: OP_WIDGET_GESTURES,
      propId: GESTURE_WIDGET_PROPS.DISABLE_RECOGNIZER,
      arg0: GESTURE_TYPE_IDS.SWIPE,
    });
    expect(cmds[2]).toMatchObject({
      opcode: Opcode.HOST_SET_A11Y_I32,
      propId: A11yProp.ROLE,
      arg0: A11yRole.BUTTON,
    });

    kernel.destroy();
  });

  it('comprehensively resets all layout, spacing, positioning, typography, and visual style props', () => {
    const kernel = createKernel();
    const textId = kernel.createNode(WidgetOpcode.TEXT);
    drainRaw(kernel);

    const propsToReset = [
      'width', 'height', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'flexBasis',
      'flex', 'flexGrow', 'flexShrink', 'flexDirection', 'flexWrap',
      'justifyContent', 'alignItems', 'alignSelf', 'display', 'aspectRatio',
      'gap', 'rowGap', 'columnGap',
      'padding', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'paddingHorizontal', 'paddingVertical',
      'margin', 'marginTop', 'marginRight', 'marginBottom', 'marginLeft', 'marginHorizontal', 'marginVertical',
      'position', 'left', 'top', 'right', 'bottom',
      'color', 'fontSize', 'fontWeight', 'bold', 'textAlign', 'maxLines', 'whiteSpace', 'textWrap',
      'overflow', 'overflowX', 'overflowY', 'boxShadow', 'clip',
      'opacity', 'backgroundColor', 'visibility',
      'border', 'borderWidth', 'borderColor', 'borderRadius',
    ];

    for (const prop of propsToReset) {
      expect(resetSingleStyleProp(kernel, textId, WidgetOpcode.TEXT, prop)).toBe(true);
    }

    const cmds = drainRaw(kernel);
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.FLEX_DIRECTION, arg0: FlexDirection.COLUMN }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.FLEX_WRAP, arg0: FlexWrap.NO_WRAP }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.JUSTIFY_CONTENT, arg0: JustifyContent.FLEX_START }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.ALIGN_ITEMS, arg0: AlignItems.STRETCH }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.ALIGN_SELF, arg0: AlignSelf.AUTO }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.DISPLAY, arg0: DisplayMode.FLEX }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.POSITION_TYPE, arg0: PositionType.RELATIVE }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_EDGES_F32, propId: StyleProp.PADDING, arg1: EdgeMask.TOP }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_EDGES_F32, propId: StyleProp.MARGIN, arg1: EdgeMask.BOTTOM }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_EDGES_F32, propId: StyleProp.INSET, arg1: EdgeMask.LEFT }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_F32, propId: StyleProp.ROW_GAP, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_F32, propId: StyleProp.COLUMN_GAP, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: WidgetOpcode.TEXT, propId: TEXT_WIDGET_PROPS.COLOR, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: WidgetOpcode.TEXT, propId: TEXT_WIDGET_PROPS.FONT_WEIGHT, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: WidgetOpcode.TEXT, propId: TEXT_WIDGET_PROPS.TEXT_ALIGN, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: WidgetOpcode.TEXT, propId: TEXT_WIDGET_PROPS.MAX_LINES, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.HOST_SET_CLIP, arg0: 0 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.HOST_SET_VISIBILITY, arg0: HostVisibility.VISIBLE }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: WidgetOpcode.VIEW, propId: MASON_VIEW_STYLE_PROPS.BORDER_COLOR, arg0: 0 }));

    const shadowCmd = cmds.find(
      (c) => c.opcode === WidgetOpcode.VIEW && c.propId === MASON_VIEW_STYLE_PROPS.BOX_SHADOW,
    );
    expect(shadowCmd?.slabBytes && decodeSlabUtf8(shadowCmd.slabBytes)).toBe('none');

    kernel.destroy();
  });
});
