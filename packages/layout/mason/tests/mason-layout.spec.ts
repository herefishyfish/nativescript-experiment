import { describe, expect, it } from 'vitest';
import {
  AlignItems,
  AlignSelf,
  DisplayMode,
  EdgeMask,
  FlexDirection,
  JustifyContent,
  PositionType,
  StyleProp,
  StyleUnit,
  WidgetOpcode,
  createKernel,
  type HostAdapter,
  type NodeId,
  type Rect,
} from '@ns-experiment/kernel';
import {
  MASON_STYLE_KEYS,
  MasonAlignItems,
  MasonDimensionType,
  MasonDisplay,
  MasonFlexDirection,
  MasonJustifyContent,
  createMasonLayoutEngine,
  setAlignItems,
  setAlignSelf,
  setDisplay,
  setFlexDirection,
  setFlexGrow,
  setFlexShrink,
  setGap,
  setHeight,
  setJustifyContent,
  setMargin,
  setMaxWidth,
  setMinWidth,
  setPadding,
  setPositionType,
  setWidth,
  toMasonAlignItems,
  toMasonDimensionType,
  toMasonDisplay,
  toMasonFlexDirection,
  toMasonJustifyContent,
} from '../src/index.js';

describe('@ns-experiment/layout-mason Flexbox engine plugged into @ns-experiment/kernel', () => {
  it('computes column layout with padding, margin, gap, and stretch alignment', () => {
    const mason = createMasonLayoutEngine();
    const appliedFrames = new Map<NodeId, Rect>();
    const host: HostAdapter = {
      createView: () => {},
      destroyView: () => {},
      attachChild: () => {},
      detachChild: () => {},
      applyFrame: (id, rect) => appliedFrames.set(id, rect),
      dispatchOp: () => {},
    };

    const kernel = createKernel({ layout: mason, host });
    const root = kernel.createNode(WidgetOpcode.VIEW);
    const a = kernel.createNode(WidgetOpcode.VIEW);
    const b = kernel.createNode(WidgetOpcode.VIEW);
    const c = kernel.createNode(WidgetOpcode.VIEW);

    kernel.setRoot(root);
    kernel.appendChild(root, a);
    kernel.appendChild(root, b);
    kernel.appendChild(root, c);

    setFlexDirection(kernel, root, FlexDirection.COLUMN);
    setPadding(kernel, root, 16, EdgeMask.ALL);
    setGap(kernel, root, 8);

    setHeight(kernel, a, 40);
    setHeight(kernel, b, 60);
    setMargin(kernel, b, 10, EdgeMask.HORIZONTAL);
    setHeight(kernel, c, 50);
    setMargin(kernel, c, 4, EdgeMask.TOP);

    kernel.computeLayout(root, 320, 480);
    kernel.flush();

    expect(kernel.getBoundingClientRect(root)).toEqual({ x: 0, y: 0, width: 320, height: 480 });
    // Inner width = 320 - 32 = 288
    expect(kernel.getBoundingClientRect(a)).toEqual({ x: 16, y: 16, width: 288, height: 40 });
    // y = 16 + 40 + 8(gap) = 64; x = 16 + 10(marginLeft) = 26; width = 288 - 20 = 268
    expect(kernel.getBoundingClientRect(b)).toEqual({ x: 26, y: 64, width: 268, height: 60 });
    // y = 64 + 60 + 8(gap) + 4(marginTop) = 136
    expect(kernel.getBoundingClientRect(c)).toEqual({ x: 16, y: 136, width: 288, height: 50 });

    // HostAdapter receives applied frames automatically during flush
    expect(appliedFrames.get(b)).toEqual({ x: 26, y: 64, width: 268, height: 60 });
  });

  it('computes row layout with flexGrow, flexShrink, and min/max clamping', () => {
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({ layout: mason });

    const row = kernel.createNode(WidgetOpcode.VIEW);
    const fixed = kernel.createNode(WidgetOpcode.VIEW);
    const grow1 = kernel.createNode(WidgetOpcode.VIEW);
    const grow2 = kernel.createNode(WidgetOpcode.VIEW);

    kernel.setRoot(row);
    kernel.appendChild(row, fixed);
    kernel.appendChild(row, grow1);
    kernel.appendChild(row, grow2);

    setFlexDirection(kernel, row, FlexDirection.ROW);
    setGap(kernel, row, 10);
    setWidth(kernel, fixed, 80);
    setHeight(kernel, fixed, 50);
    setFlexGrow(kernel, grow1, 1);
    setFlexGrow(kernel, grow2, 2);
    setMaxWidth(kernel, grow2, 150);

    // Available 400 - 20(gaps) - 80(fixed) = 300 free space -> grow1 gets 100, grow2 gets 200 clamped to 150
    kernel.computeLayout(row, 400, 100);
    kernel.flush();

    expect(kernel.getBoundingClientRect(fixed)).toEqual({ x: 0, y: 0, width: 80, height: 50 });
    expect(kernel.getBoundingClientRect(grow1)).toEqual({ x: 90, y: 0, width: 100, height: 100 });
    expect(kernel.getBoundingClientRect(grow2)).toEqual({ x: 200, y: 0, width: 150, height: 100 });

    // Now test flexShrink with minWidth clamping
    const shrinkRow = kernel.createNode(WidgetOpcode.VIEW);
    const s1 = kernel.createNode(WidgetOpcode.VIEW);
    const s2 = kernel.createNode(WidgetOpcode.VIEW);
    kernel.setRoot(shrinkRow);
    kernel.appendChild(shrinkRow, s1);
    kernel.appendChild(shrinkRow, s2);
    setFlexDirection(kernel, shrinkRow, FlexDirection.ROW);
    setWidth(kernel, s1, 200);
    setFlexShrink(kernel, s1, 1);
    setMinWidth(kernel, s1, 160);
    setWidth(kernel, s2, 200);
    setFlexShrink(kernel, s2, 1);

    // Total 400 into 300 => overflow 100, each shrinks by 50 -> 150 each, s1 clamped to minWidth 160
    kernel.computeLayout(shrinkRow, 300, 50);
    kernel.flush();

    expect(kernel.getBoundingClientRect(s1).width).toBe(160);
    expect(kernel.getBoundingClientRect(s2).width).toBe(150);
  });

  it('supports justifyContent (center, space-between, space-evenly) and alignItems / alignSelf', () => {
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({ layout: mason });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const left = kernel.createNode(WidgetOpcode.VIEW);
    const mid = kernel.createNode(WidgetOpcode.VIEW);
    const right = kernel.createNode(WidgetOpcode.VIEW);

    kernel.setRoot(root);
    kernel.appendChild(root, left);
    kernel.appendChild(root, mid);
    kernel.appendChild(root, right);

    setFlexDirection(kernel, root, FlexDirection.ROW);
    setJustifyContent(kernel, root, JustifyContent.SPACE_BETWEEN);
    setAlignItems(kernel, root, AlignItems.CENTER);

    setWidth(kernel, left, 50);
    setHeight(kernel, left, 20);
    setWidth(kernel, mid, 50);
    setHeight(kernel, mid, 40);
    setAlignSelf(kernel, mid, AlignSelf.FLEX_END);
    setWidth(kernel, right, 50);
    setHeight(kernel, right, 30);
    setAlignSelf(kernel, right, AlignSelf.FLEX_START);

    kernel.computeLayout(root, 350, 100);
    kernel.flush();

    // Free main space = 350 - 150 = 200 -> gap between 3 items = 100
    expect(kernel.getBoundingClientRect(left)).toEqual({ x: 0, y: 40, width: 50, height: 20 });
    expect(kernel.getBoundingClientRect(mid)).toEqual({ x: 150, y: 60, width: 50, height: 40 });
    expect(kernel.getBoundingClientRect(right)).toEqual({ x: 300, y: 0, width: 50, height: 30 });
  });

  it('handles nested containers, percentages, display:none, and absolute inset positioning', () => {
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({ layout: mason });

    const root = kernel.createNode(WidgetOpcode.VIEW);
    const sidebar = kernel.createNode(WidgetOpcode.VIEW);
    const content = kernel.createNode(WidgetOpcode.VIEW);
    const header = kernel.createNode(WidgetOpcode.VIEW);
    const body = kernel.createNode(WidgetOpcode.VIEW);
    const hidden = kernel.createNode(WidgetOpcode.VIEW);
    const badge = kernel.createNode(WidgetOpcode.VIEW);

    kernel.setRoot(root);
    kernel.appendChild(root, sidebar);
    kernel.appendChild(root, content);
    kernel.appendChild(root, hidden);
    kernel.appendChild(root, badge);
    kernel.appendChild(content, header);
    kernel.appendChild(content, body);

    setFlexDirection(kernel, root, FlexDirection.ROW);
    setWidth(kernel, sidebar, 25, StyleUnit.PERCENT);
    setFlexGrow(kernel, content, 1);
    setFlexDirection(kernel, content, FlexDirection.COLUMN);
    setPadding(kernel, content, 10, EdgeMask.ALL);
    setHeight(kernel, header, 50);
    setFlexGrow(kernel, body, 1);

    setDisplay(kernel, hidden, DisplayMode.NONE);
    setWidth(kernel, hidden, 999);

    setPositionType(kernel, badge, PositionType.ABSOLUTE);
    setWidth(kernel, badge, 24);
    setHeight(kernel, badge, 24);
    kernel.setStyleEdgesF32(badge, StyleProp.INSET, 12, EdgeMask.TOP | EdgeMask.RIGHT);

    kernel.computeLayout(root, 400, 300);
    kernel.flush();

    expect(kernel.getBoundingClientRect(sidebar)).toEqual({ x: 0, y: 0, width: 100, height: 300 });
    expect(kernel.getBoundingClientRect(content)).toEqual({ x: 100, y: 0, width: 300, height: 300 });
    expect(kernel.getBoundingClientRect(header)).toEqual({ x: 10, y: 10, width: 280, height: 50 });
    expect(kernel.getBoundingClientRect(body)).toEqual({ x: 10, y: 60, width: 280, height: 230 });
    expect(kernel.getBoundingClientRect(hidden)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(kernel.getBoundingClientRect(badge)).toEqual({ x: 364, y: 12, width: 24, height: 24 });
  });

  it('invokes intrinsic measure callbacks for Text and Image leaf widgets', () => {
    const textContent = new Map<NodeId, string>();
    const mason = createMasonLayoutEngine({
      defaultMeasureByOpcode: new Map([
        [
          WidgetOpcode.TEXT,
          (nodeId, knownW, _knownH, availW) => {
            const str = textContent.get(nodeId) ?? '';
            const charWidth = 8;
            const lineHeight = 20;
            const maxLineWidth = Number.isFinite(knownW)
              ? knownW
              : Number.isFinite(availW)
                ? availW
                : str.length * charWidth;
            const singleLineWidth = str.length * charWidth;
            if (maxLineWidth <= 0 || singleLineWidth <= maxLineWidth) {
              return { width: singleLineWidth, height: lineHeight };
            }
            const charsPerLine = Math.max(1, Math.floor(maxLineWidth / charWidth));
            const lines = Math.ceil(str.length / charsPerLine);
            return { width: maxLineWidth, height: lines * lineHeight };
          },
        ],
      ]),
    });

    const kernel = createKernel({ layout: mason });
    const root = kernel.createNode(WidgetOpcode.VIEW);
    const title = kernel.createNode(WidgetOpcode.TEXT);
    const icon = kernel.createNode(WidgetOpcode.IMAGE);

    kernel.setRoot(root);
    kernel.appendChild(root, icon);
    kernel.appendChild(root, title);
    kernel.flush();

    textContent.set(title, 'NativeScript Experiment MasonKit'); // 32 chars * 8px = 256px
    mason.setMeasureFunc(icon, () => ({ width: 48, height: 48 }));

    setFlexDirection(kernel, root, FlexDirection.ROW);
    setAlignItems(kernel, root, AlignItems.CENTER);
    setPadding(kernel, root, 12, EdgeMask.ALL);
    setGap(kernel, root, 10);

    // Available width 200: innerW = 176. icon (flexShrink=0) takes 48, gap 10, title shrinks/grows to 118px -> wraps to 3 lines (60px)!
    setFlexShrink(kernel, icon, 0);
    setFlexGrow(kernel, title, 1);
    kernel.computeLayout(root, 200, 100);
    kernel.flush();

    expect(kernel.getBoundingClientRect(icon)).toEqual({ x: 12, y: 26, width: 48, height: 48 });
    expect(kernel.getBoundingClientRect(title)).toEqual({ x: 70, y: 20, width: 118, height: 60 });
  });

  it('maps canonical kernel enums accurately to MasonKit C ABI enums & style-key offsets', () => {
    expect(toMasonDisplay(DisplayMode.NONE)).toBe(MasonDisplay.None);
    expect(toMasonDisplay(DisplayMode.FLEX)).toBe(MasonDisplay.Flex);
    expect(toMasonDisplay(DisplayMode.BLOCK)).toBe(MasonDisplay.Block);

    expect(toMasonFlexDirection(FlexDirection.ROW)).toBe(MasonFlexDirection.Row);
    expect(toMasonFlexDirection(FlexDirection.COLUMN)).toBe(MasonFlexDirection.Column);

    expect(toMasonJustifyContent(JustifyContent.SPACE_BETWEEN)).toBe(
      MasonJustifyContent.SpaceBetween,
    );
    expect(toMasonJustifyContent(JustifyContent.FLEX_START)).toBe(MasonJustifyContent.FlexStart);

    expect(toMasonAlignItems(AlignItems.STRETCH)).toBe(MasonAlignItems.Stretch);
    expect(toMasonAlignItems(AlignItems.CENTER)).toBe(MasonAlignItems.Center);

    expect(toMasonDimensionType(StyleUnit.AUTO)).toBe(MasonDimensionType.Auto);
    expect(toMasonDimensionType(StyleUnit.POINTS)).toBe(MasonDimensionType.Points);
    expect(toMasonDimensionType(StyleUnit.PERCENT)).toBe(MasonDimensionType.Percent);

    expect(MASON_STYLE_KEYS.DISPLAY).toBe(0);
    expect(MASON_STYLE_KEYS.FLEX_DIRECTION).toBe(3);
    expect(MASON_STYLE_KEYS.WIDTH_TYPE).toBe(106);
  });
});
