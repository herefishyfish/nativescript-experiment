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
  DISPLAY_MAP,
  GESTURE_TYPE_IDS,
  GESTURE_WIDGET_PROPS,
  INPUT_WIDGET_PROPS,
  LAYOUT_AFFECTING_PROPS,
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
import {
  ENUM_LAYOUT_PROPS,
  MASON_EXT_STYLE_PROPS,
  MASON_RING_OP_APPLY_CSS_BLOCK,
  MASON_RING_OP_LAYOUT_SET_STR,
  applyCssBlockToKernel,
} from '../src/prop-codec.js';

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

  it('parses CSS Color 4 (#rgba, modern rgb, hsl/hsla, hwb, oklab, oklch) and extended CSS units/math in parseDim', () => {
    // CSS Color 4
    expect(parseRgba('#0f8a')).toBe(0x00ff88aa);
    expect(parseRgba('rgb(255 0 128 / 50%)')).toBe(0xff008080);
    expect(parseRgba('rgb(100% 0% 50% / 0.5)')).toBe(0xff008080);
    expect(parseRgba('hsl(0, 100%, 50%)')).toBe(0xff0000ff);
    expect(parseRgba('hsl(120deg 100% 50% / 50%)')).toBe(0x00ff0080);
    expect(parseRgba('hsla(0.5turn 100% 50% / 1)')).toBe(0x00ffffff);
    expect(parseRgba('hwb(0 0% 0%)')).toBe(0xff0000ff);
    expect(parseRgba('hwb(240 50% 50%)')).toBe(0x808080ff);
    expect(parseRgba('oklab(1 0 0)')).toBe(0xffffffff);
    expect(parseRgba('oklab(0 0 0 / 50%)')).toBe(0x00000080);
    // Red in oklch: L=0.627955 C=0.257683 H=29.23388 -> #ff0000
    const oklchRed = parseRgba('oklch(0.627955 0.257683 29.23388)')!;
    expect((oklchRed >>> 24) & 0xff).toBeGreaterThanOrEqual(253);
    expect((oklchRed >>> 16) & 0xff).toBeLessThanOrEqual(2);
    expect((oklchRed >>> 8) & 0xff).toBeLessThanOrEqual(2);
    expect(oklchRed & 0xff).toBe(255);

    // Extended CSS units & math functions
    expect(parseDim('2rem')).toEqual({ value: 32, unit: StyleUnit.POINTS });
    expect(parseDim('1.5em', { fontSize: 20 })).toEqual({ value: 30, unit: StyleUnit.POINTS });
    expect(parseDim('50vw', { viewportWidth: 800, viewportHeight: 600 })).toEqual({
      value: 400,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('25vh', { viewportWidth: 800, viewportHeight: 600 })).toEqual({
      value: 150,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('10vmin', { viewportWidth: 800, viewportHeight: 600 })).toEqual({
      value: 60,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('10vmax', { viewportWidth: 800, viewportHeight: 600 })).toEqual({
      value: 80,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('calc(10px + 2rem)')).toEqual({ value: 42, unit: StyleUnit.POINTS });
    expect(parseDim('min(100px, 2rem)')).toEqual({ value: 32, unit: StyleUnit.POINTS });
    expect(parseDim('max(10px, 2rem)')).toEqual({ value: 32, unit: StyleUnit.POINTS });
    expect(parseDim('clamp(12px, 50vw, 120px)', { viewportWidth: 800 })).toEqual({
      value: 120,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('calc(100% - 25%)')).toEqual({ value: 75, unit: StyleUnit.PERCENT });
    expect(parseDim('calc(100% - 32px)')).toEqual({
      value: 0,
      unit: StyleUnit.AUTO,
      cssExpr: 'calc(100% - 32px)',
    });
    expect(parseDim('calc(100% - 32px)', { containerSize: 400 })).toEqual({
      value: 368,
      unit: StyleUnit.POINTS,
    });
    expect(parseDim('min-content')).toEqual({
      value: 0,
      unit: StyleUnit.AUTO,
      keyword: 'min-content',
      cssExpr: 'min-content',
    });
    expect(parseDim('max-content')).toEqual({
      value: 0,
      unit: StyleUnit.AUTO,
      keyword: 'max-content',
      cssExpr: 'max-content',
    });
    expect(parseDim('fit-content(240px)')).toEqual({
      value: 0,
      unit: StyleUnit.AUTO,
      keyword: 'fit-content',
      cssExpr: 'fit-content(240px)',
    });

    // Expanded layout maps & sets
    expect(DISPLAY_MAP['flow-root']).toBe(8);
    expect(ENUM_LAYOUT_PROPS['boxSizing']?.prop).toBe(MASON_EXT_STYLE_PROPS.BOX_SIZING);
    expect(ENUM_LAYOUT_PROPS['direction']?.prop).toBe(MASON_EXT_STYLE_PROPS.DIRECTION);
    expect(ENUM_LAYOUT_PROPS['float']?.prop).toBe(MASON_EXT_STYLE_PROPS.FLOAT);
    expect(ENUM_LAYOUT_PROPS['clear']?.prop).toBe(MASON_EXT_STYLE_PROPS.CLEAR);
    expect(LAYOUT_AFFECTING_PROPS.has('gridTemplateAreas')).toBe(true);
    expect(LAYOUT_AFFECTING_PROPS.has('marginInlineStart')).toBe(true);
    expect(LAYOUT_AFFECTING_PROPS.has('placeItems')).toBe(true);
    expect(LAYOUT_AFFECTING_PROPS.has('zIndex')).toBe(true);
  });

  it('routes Mason v2.1.0 layout props and rich CSS blocks via NS_MASON_RING_OP_APPLY_CSS_BLOCK (0x25)', () => {
    const kernel = createKernel();
    const viewId = kernel.createNode(WidgetOpcode.VIEW);
    const textId = kernel.createNode(WidgetOpcode.TEXT);
    drainRaw(kernel);

    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'position', 'fixed')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'zIndex', 42)).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'direction', 'rtl')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'boxSizing', 'content-box')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'float', 'left')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'clear', 'both')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'gridTemplateAreas', ['a a', 'b c'])).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'gridArea', 'a')).toBe(true);
    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.VIEW, 'aspectRatio', '16 / 9')).toBe(true);

    let cmds = drainRaw(kernel);
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: StyleProp.POSITION_TYPE, arg0: 3 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: MASON_EXT_STYLE_PROPS.Z_INDEX, arg0: 42 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: MASON_EXT_STYLE_PROPS.DIRECTION, arg0: 1 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: MASON_EXT_STYLE_PROPS.BOX_SIZING, arg0: 1 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: MASON_EXT_STYLE_PROPS.FLOAT, arg0: 1 }));
    expect(cmds).toContainEqual(expect.objectContaining({ opcode: Opcode.LAYOUT_SET_I32, propId: MASON_EXT_STYLE_PROPS.CLEAR, arg0: 3 }));
    const areasCmd = cmds.find(
      (c) => c.opcode === MASON_RING_OP_LAYOUT_SET_STR && c.propId === MASON_EXT_STYLE_PROPS.GRID_TEMPLATE_AREAS,
    );
    expect(areasCmd?.slabBytes && decodeSlabUtf8(areasCmd.slabBytes)).toBe('"a a" "b c"');
    const areaCmd = cmds.find(
      (c) => c.opcode === MASON_RING_OP_LAYOUT_SET_STR && c.propId === MASON_EXT_STYLE_PROPS.GRID_AREA,
    );
    expect(areaCmd?.slabBytes && decodeSlabUtf8(areaCmd.slabBytes)).toBe('a');

    // Batched style object emits rich CSS declarations in ONE single 0x25 APPLY_CSS_BLOCK command!
    expect(
      applyPropToKernel(kernel, textId, WidgetOpcode.TEXT, 'style', {
        width: 'calc(100% - 24px)',
        marginInlineStart: '12px',
        paddingBlock: '8px',
        placeItems: 'center',
        background: 'linear-gradient(90deg, #ff0080, #38bdf8)',
        boxShadow: '0 4px 12px rgba(0,0,0,0.25), inset 0 1px 0 #ffffff40',
        textShadow: '0 1px 2px rgba(0,0,0,0.5)',
        filter: 'blur(2px) brightness(1.1)',
        backdropFilter: 'blur(8px)',
        clipPath: 'polygon(0% 0%, 100% 0%, 100% 80%, 0% 100%)',
        transform: 'translateX(8px) rotate(3deg)',
        transformOrigin: 'center top',
        borderTopLeftRadius: '16px',
        borderBottom: '2px dashed #22d3ee',
        lineHeight: 1.4,
        letterSpacing: '0.5px',
        wordSpacing: '2px',
        textDecoration: 'underline dashed #f43f5e',
        textTransform: 'uppercase',
        textOverflow: 'ellipsis',
        textIndent: '12px',
        lineClamp: 2,
        fontVariantNumeric: 'tabular-nums',
        caretColor: '#38bdf8',
        objectPosition: 'center center',
        pointerEvents: 'none',
        cursor: 'pointer',
        color: 'rebeccapurple',
      }),
    ).toBe(true);

    cmds = drainRaw(kernel);
    const cssBlocks = cmds.filter((c) => c.opcode === MASON_RING_OP_APPLY_CSS_BLOCK);
    expect(cssBlocks).toHaveLength(1);
    const cssText = decodeSlabUtf8(cssBlocks[0]!.slabBytes!);
    expect(cssText).toContain('width: calc(100% - 24px)');
    expect(cssText).toContain('margin-inline-start: 12px');
    expect(cssText).toContain('padding-block: 8px');
    expect(cssText).toContain('place-items: center');
    expect(cssText).toContain('background: linear-gradient(90deg, #ff0080, #38bdf8)');
    expect(cssText).toContain('box-shadow: 0 4px 12px rgba(0,0,0,0.25), inset 0 1px 0 #ffffff40');
    expect(cssText).toContain('text-shadow: 0 1px 2px rgba(0,0,0,0.5)');
    expect(cssText).toContain('filter: blur(2px) brightness(1.1)');
    expect(cssText).toContain('backdrop-filter: blur(8px)');
    expect(cssText).toContain('clip-path: polygon(0% 0%, 100% 0%, 100% 80%, 0% 100%)');
    expect(cssText).toContain('transform: translateX(8px) rotate(3deg)');
    expect(cssText).toContain('transform-origin: center top');
    expect(cssText).toContain('border-top-left-radius: 16px');
    expect(cssText).toContain('border-bottom: 2px dashed #22d3ee');
    expect(cssText).toContain('line-height: 1.4');
    expect(cssText).toContain('letter-spacing: 0.5px');
    expect(cssText).toContain('text-decoration: underline dashed #f43f5e');
    expect(cssText).toContain('text-transform: uppercase');
    expect(cssText).toContain('line-clamp: 2');
    expect(cssText).toContain('font-variant-numeric: tabular-nums');
    expect(cssText).toContain('pointer-events: none');
    expect(cssText).toContain('cursor: pointer');
    expect(cssText).toContain('color: rebeccapurple');

    // Direct helper
    expect(applyCssBlockToKernel(kernel, viewId, 'background-color: cornflowerblue')).toBe(true);
    cmds = drainRaw(kernel);
    expect(cmds).toHaveLength(1);
    expect(cmds[0]!.opcode).toBe(MASON_RING_OP_APPLY_CSS_BLOCK);
    expect(decodeSlabUtf8(cmds[0]!.slabBytes!)).toBe('background-color: cornflowerblue');

    // Numeric lineHeight >= 6 emits px (dip); small ratios remain unitless multipliers.
    // Numeric letterSpacing / wordSpacing / textIndent always emit px.
    expect(
      applyPropToKernel(kernel, viewId, WidgetOpcode.TEXT, 'style', {
        lineHeight: 21,
        letterSpacing: 1.5,
        wordSpacing: 2,
        textIndent: 12,
      }),
    ).toBe(true);
    cmds = drainRaw(kernel);
    const numCss = decodeSlabUtf8(cmds.find((c) => c.opcode === MASON_RING_OP_APPLY_CSS_BLOCK)!.slabBytes!);
    expect(numCss).toContain('line-height: 21px');
    expect(numCss).toContain('letter-spacing: 1.5px');
    expect(numCss).toContain('word-spacing: 2px');
    expect(numCss).toContain('text-indent: 12px');

    expect(applyPropToKernel(kernel, viewId, WidgetOpcode.TEXT, 'lineHeight', 1.5)).toBe(true);
    cmds = drainRaw(kernel);
    expect(decodeSlabUtf8(cmds[0]!.slabBytes!)).toBe('line-height: 1.5');

    kernel.destroy();
  });
});
