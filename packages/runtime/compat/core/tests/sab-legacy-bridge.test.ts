import { afterEach, describe, expect, it } from 'vitest';
import { CommandRingReader, decodeSlabUtf8, u32ToF32, type DecodedCommand } from '@ns-experiment/kernel';
import {
  AbsoluteLayout,
  BACKEND_STANDARD,
  BACKEND_YOGA,
  Button,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  Image,
  ItemSpec,
  Label,
  ScrollView,
  StackLayout,
  StandardA11yProp,
  StandardEdgeMask,
  StandardKernelOpcode,
  StandardLayoutF32Prop,
  StandardLayoutI32Prop,
  StandardLayoutUnit,
  StandardSabOpcode,
  StandardSabRing,
  StandardSabSession,
  StandardWidgetProp,
  View,
  WrapLayout,
  createAndroidNativeViewBridge,
  flushStandardSab,
  getCompatBackendDescriptor,
  installNativeViewBridge,
  installStandardSabSession,
  listCompatBackendDescriptors,
  mountAndroidLegacyRoot,
  mountAndroidStandardRoot,
  packStandardNodeFlags,
  registerCompatBackendDescriptor,
  type AndroidHostedViewRuntime,
  type CompatRect,
  type NativeStandardKernelAddon,
} from '../src/index.js';

interface RecordedCmd extends DecodedCommand {
  readonly text?: string;
}

function createMockSabHarness(opts?: { capacity?: number; slabCapacity?: number }) {
  const ring = StandardSabRing.create({
    capacity: opts?.capacity ?? 1024,
    slabCapacity: opts?.slabCapacity ?? 16 * 1024,
  });
  const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);

  const commands: RecordedCmd[] = [];
  let flushCount = 0;
  let nextHostedHandle = 1;
  const hostedViews = new Map<number, unknown>();
  const nativeViews = new Map<number, { nodeId: number; kind: string }>();
  const getNativeViewCalls: number[] = [];
  const rects = new Map<number, CompatRect>();
  let installedUiListener: {
    onNodeEvent?: (nodeId: number, eventName: string) => void;
  } | null = null;

  const hostContext = { kind: 'MockAndroidActivity' };
  const runtime: AndroidHostedViewRuntime = {
    getHostContext() {
      return hostContext;
    },
    registerHostedView(view: unknown) {
      const h = nextHostedHandle++;
      hostedViews.set(h, view);
      return h;
    },
    getNativeView(nodeId: number) {
      getNativeViewCalls.push(nodeId);
      let existing = nativeViews.get(nodeId);
      if (!existing) {
        existing = { nodeId, kind: `AndroidView#${nodeId}` };
        nativeViews.set(nodeId, existing);
      }
      return existing;
    },
    setUiEventListener(listener: unknown) {
      installedUiListener = listener as typeof installedUiListener;
    },
    hasBackend(id: number) {
      return id === BACKEND_STANDARD;
    },
    getRegisteredBackendNames() {
      return ['standard'];
    },
  };

  const session = new StandardSabSession({
    ring,
    provider: runtime,
    transport: {
      flush() {
        flushCount++;
        return reader.drain((cmd) => {
          const text = cmd.slabBytes ? decodeSlabUtf8(cmd.slabBytes) : undefined;
          commands.push(text !== undefined ? { ...cmd, text } : { ...cmd });
        });
      },
      getRect(nodeId: number) {
        return rects.get(nodeId) ?? null;
      },
    },
  });

  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  installStandardSabSession(session);

  return {
    ring,
    session,
    runtime,
    hostContext,
    commands,
    hostedViews,
    nativeViews,
    getNativeViewCalls,
    rects,
    get flushCount() {
      return flushCount;
    },
    get uiListener() {
      return installedUiListener;
    },
    clearCommands() {
      commands.length = 0;
    },
  };
}

afterEach(() => {
  installStandardSabSession(null);
  installNativeViewBridge(null);
  const g = globalThis as Record<string, unknown>;
  delete g['__nsExperimentNativeKernel'];
  delete g['__ns_kernel_napi'];
});

describe('Zero-Mason Android Standard SAB bridge (`BACKEND_STANDARD = 1`)', () => {
  it('mounts a full multi-layout tree in 1 flush with ZERO Java proxy allocations and exact wire opcodes', () => {
    const h = createMockSabHarness();

    const grid = new GridLayout();
    grid.rows = '24,*';
    grid.columns = '*,auto';
    grid.backgroundColor = '#112233';

    const stackH = new StackLayout();
    stackH.orientation = 'horizontal';
    stackH.padding = 8;
    stackH.margin = '4 8';
    stackH.borderWidth = 1;
    stackH.borderColor = '#334455';
    stackH.borderRadius = 6;
    GridLayout.setRow(stackH, 0);
    GridLayout.setColumn(stackH, 1);
    GridLayout.setColumnSpan(stackH, 2);

    const lbl = new Label();
    lbl.text = 'Hello 🚀 UTF-8';
    lbl.color = '#ff0088';
    lbl.fontSize = 16;
    lbl.fontWeight = 'bold';
    lbl.fontStyle = 'italic';
    lbl.fontFamily = 'Roboto';
    lbl.textAlignment = 'center';
    lbl.textWrap = true;
    lbl.maxLines = 2;
    lbl.letterSpacing = 0.05;
    lbl.lineHeight = 22;
    lbl.textDecoration = 'underline line-through';
    lbl.textTransform = 'uppercase';
    stackH.addChild(lbl);

    const flex = new FlexboxLayout();
    flex.flexDirection = 'column-reverse';
    flex.flexWrap = 'wrap';
    flex.justifyContent = 'space-evenly';
    flex.alignItems = 'center';
    flex.alignContent = 'space-around';
    flex.clipToBounds = false;

    const flexChild = new ContentView();
    flexChild.width = '80%';
    flexChild.height = 40;
    flexChild.minWidth = 20;
    flexChild.maxWidth = '50%';
    flexChild.flexGrow = 2;
    flexChild.flexShrink = 0;
    flexChild.flexBasis = '100px';
    flexChild.alignSelf = 'baseline';
    FlexboxLayout.setOrder(flexChild, 3);
    FlexboxLayout.setFlexWrapBefore(flexChild, true);
    flexChild.rotate = -15;
    flexChild.scaleX = 0.95;
    flexChild.scaleY = 1.05;
    flexChild.translateX = 12;
    flexChild.translateY = -8;
    flexChild.opacity = 0.75;
    flexChild.visibility = 'hidden';
    flexChild.isEnabled = false;
    (flexChild as any).accessibilityLabel = 'Card box';
    (flexChild as any).accessibilityRole = 'button';
    (flexChild as any).testID = 'card-1';
    flex.addChild(flexChild);

    const dock = new DockLayout();
    dock.stretchLastChild = false;
    const docked = new StackLayout();
    DockLayout.setDock(docked, 'bottom');
    dock.addChild(docked);

    const wrap = new WrapLayout();
    wrap.orientation = 'vertical';
    wrap.itemWidth = 64;
    wrap.itemHeight = 32;

    const abs = new AbsoluteLayout();
    const absChild = new Label();
    absChild.text = 'Abs';
    AbsoluteLayout.setLeft(absChild, 15);
    AbsoluteLayout.setTop(absChild, 25);
    abs.addChild(absChild);

    const scroll = new ScrollView();
    scroll.orientation = 'horizontal';
    scroll.scrollBarIndicatorVisible = false;

    const img = new Image();
    img.src = 'res://icon';
    img.stretch = 'aspectFill';
    img.tintColor = '#00ff00';

    const btn = new Button();
    btn.text = 'Click';

    grid.addChild(stackH);
    grid.addChild(flex);
    grid.addChild(dock);
    grid.addChild(wrap);
    grid.addChild(abs);
    grid.addChild(scroll);
    grid.addChild(img);
    grid.addChild(btn);

    const ret = mountAndroidStandardRoot(grid, h.runtime);

    // 1 single flush for the entire tree, ZERO Java proxy materializations, ZERO hosted views!
    expect(ret).toBeUndefined();
    expect(h.flushCount).toBe(1);
    expect(h.getNativeViewCalls).toEqual([]);
    expect(h.hostedViews.size).toBe(0);
    expect(grid._nativeView).toBeUndefined();
    expect(lbl._nativeView).toBeUndefined();
    expect(grid.isLoaded).toBe(true);
    expect(lbl.isLoaded).toBe(true);

    // Verify CREATE_NODE opcodes & flags = BACKEND_STANDARD | (subtype << 8)
    const creates = h.commands.filter((c) => c.opcode === StandardKernelOpcode.CREATE_NODE);
    const byNode = new Map(creates.map((c) => [c.nodeId, { op: c.arg0, flags: c.arg1 }]));
    expect(byNode.get(grid._sabNodeId)).toEqual({
      op: StandardSabOpcode.GRID_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(stackH._sabNodeId)).toEqual({
      op: StandardSabOpcode.STACK_LAYOUT,
      flags: packStandardNodeFlags(1, BACKEND_STANDARD),
    });
    expect(byNode.get(lbl._sabNodeId)).toEqual({
      op: StandardSabOpcode.LABEL,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(flex._sabNodeId)).toEqual({
      op: StandardSabOpcode.FLEXBOX_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(flexChild._sabNodeId)).toEqual({
      op: StandardSabOpcode.CONTENT_VIEW,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(dock._sabNodeId)).toEqual({
      op: StandardSabOpcode.DOCK_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(wrap._sabNodeId)).toEqual({
      op: StandardSabOpcode.WRAP_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD), // vertical = 0
    });
    expect(byNode.get(abs._sabNodeId)).toEqual({
      op: StandardSabOpcode.ABSOLUTE_LAYOUT,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(scroll._sabNodeId)).toEqual({
      op: StandardSabOpcode.SCROLL_VIEW,
      flags: packStandardNodeFlags(1, BACKEND_STANDARD), // horizontal = 1
    });
    expect(byNode.get(img._sabNodeId)).toEqual({
      op: StandardSabOpcode.IMAGE,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });
    expect(byNode.get(btn._sabNodeId)).toEqual({
      op: StandardSabOpcode.BUTTON,
      flags: packStandardNodeFlags(0, BACKEND_STANDARD),
    });

    // Verify SET_ROOT on root GridLayout
    expect(
      h.commands.some(
        (c) => c.opcode === StandardKernelOpcode.SET_ROOT && c.nodeId === grid._sabNodeId,
      ),
    ).toBe(true);

    // Verify Grid rows/cols specs (1 each!) and packed 2-arg cell placement (WIDGET_PROP propId=50)
    const gridRows = h.commands.filter(
      (c) =>
        c.nodeId === grid._sabNodeId &&
        c.opcode === StandardSabOpcode.GRID_LAYOUT &&
        c.propId === StandardWidgetProp.GRID_ROWS_SPEC,
    );
    expect(gridRows.map((c) => c.text)).toEqual(['24,*']);

    const gridCols = h.commands.filter(
      (c) =>
        c.nodeId === grid._sabNodeId &&
        c.opcode === StandardSabOpcode.GRID_LAYOUT &&
        c.propId === StandardWidgetProp.GRID_COLS_SPEC,
    );
    expect(gridCols.map((c) => c.text)).toEqual(['*,auto']);

    const gridCell = h.commands.find(
      (c) => c.nodeId === stackH._sabNodeId && c.propId === StandardWidgetProp.GRID_ROW_COL_PACKED,
    );
    expect(gridCell).toBeDefined();
    expect(gridCell!.arg0).toBe((0 & 0xffff) | ((1 & 0xffff) << 16));
    expect(gridCell!.arg1).toBe((1 & 0xffff) | ((2 & 0xffff) << 16));

    // Verify StackLayout coalesced padding (1 op ALL), symmetric margin (2 ops HORIZONTAL + VERTICAL),
    // and uniform borderWidth/borderColor/borderRadius
    const stackPads = h.commands.filter(
      (c) =>
        c.nodeId === stackH._sabNodeId &&
        c.opcode === StandardKernelOpcode.LAYOUT_SET_EDGES_F32 &&
        c.propId === StandardLayoutF32Prop.PADDING_LEFT,
    );
    expect(stackPads).toHaveLength(1);
    expect(u32ToF32(stackPads[0]!.arg0)).toBeCloseTo(8, 5);
    expect(stackPads[0]!.arg1).toBe(StandardEdgeMask.ALL);

    const stackMargins = h.commands.filter(
      (c) =>
        c.nodeId === stackH._sabNodeId &&
        c.opcode === StandardKernelOpcode.LAYOUT_SET_EDGES_F32 &&
        c.propId === StandardLayoutF32Prop.MARGIN_LEFT,
    );
    expect(stackMargins).toHaveLength(2);
    expect(stackMargins.map((c) => [u32ToF32(c.arg0), c.arg1])).toEqual([
      [8, StandardEdgeMask.HORIZONTAL],
      [4, StandardEdgeMask.VERTICAL],
    ]);

    const stackBorderColor = h.commands.find(
      (c) =>
        c.nodeId === stackH._sabNodeId &&
        c.opcode === StandardKernelOpcode.LAYOUT_SET_I32 &&
        c.propId === StandardLayoutI32Prop.BORDER_COLOR,
    );
    expect(stackBorderColor?.arg0).toBe(0xff334455 >>> 0);

    // Verify Label UTF-8 text & typography props
    const lblOps = h.commands.filter((c) => c.nodeId === lbl._sabNodeId);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT)?.text).toBe('Hello 🚀 UTF-8');
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT_COLOR)?.arg0).toBe(0xffff0088 >>> 0);
    expect(u32ToF32(lblOps.find((c) => c.propId === StandardWidgetProp.FONT_SIZE)!.arg0)).toBeCloseTo(16, 4);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.FONT_WEIGHT)?.arg0).toBe(700);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.FONT_STYLE)?.arg0).toBe(1);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.FONT_FAMILY)?.text).toBe('Roboto');
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT_ALIGNMENT)?.arg0).toBe(2); // center = 2
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT_WRAP)?.arg0).toBe(1);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.MAX_LINES)?.arg0).toBe(2);
    expect(u32ToF32(lblOps.find((c) => c.propId === StandardWidgetProp.LETTER_SPACING)!.arg0)).toBeCloseTo(0.05, 4);
    expect(u32ToF32(lblOps.find((c) => c.propId === StandardWidgetProp.LINE_HEIGHT)!.arg0)).toBeCloseTo(22, 4);
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT_DECORATION)?.arg0).toBe(3); // underline|strikethrough
    expect(lblOps.find((c) => c.propId === StandardWidgetProp.TEXT_TRANSFORM)?.arg0).toBe(2); // uppercase = 2

    // Verify Flexbox container wire enums (`FLEX_DIRECTION`: 0=row,1=row-reverse,2=column,3=column-reverse)
    const flexOps = h.commands.filter((c) => c.nodeId === flex._sabNodeId);
    expect(flexOps.find((c) => c.propId === StandardLayoutI32Prop.FLEX_DIRECTION)?.arg0).toBe(3);
    expect(flexOps.find((c) => c.propId === StandardLayoutI32Prop.FLEX_WRAP)?.arg0).toBe(1);
    expect(flexOps.find((c) => c.propId === StandardLayoutI32Prop.JUSTIFY_CONTENT)?.arg0).toBe(5); // space-evenly
    expect(flexOps.find((c) => c.propId === StandardLayoutI32Prop.ALIGN_ITEMS)?.arg0).toBe(3);
    expect(flexOps.find((c) => c.propId === StandardLayoutI32Prop.ALIGN_CONTENT)?.arg0).toBe(5);
    expect(flexOps.find((c) => c.opcode === StandardKernelOpcode.HOST_SET_CLIP)?.arg0).toBe(0);

    // Verify ContentView dimensions, flex child, transforms, host, a11y
    const fcOps = h.commands.filter((c) => c.nodeId === flexChild._sabNodeId);
    const widthOp = fcOps.find((c) => c.propId === StandardLayoutF32Prop.WIDTH)!;
    expect(u32ToF32(widthOp.arg0)).toBeCloseTo(0.8, 5);
    expect(widthOp.arg1).toBe(StandardLayoutUnit.PERCENT);
    const heightOp = fcOps.find((c) => c.propId === StandardLayoutF32Prop.HEIGHT)!;
    expect(u32ToF32(heightOp.arg0)).toBeCloseTo(40, 5);
    expect(heightOp.arg1).toBe(StandardLayoutUnit.DIP);
    const basisOp = fcOps.find((c) => c.propId === StandardLayoutF32Prop.FLEX_BASIS)!;
    expect(u32ToF32(basisOp.arg0)).toBeCloseTo(100, 5);
    expect(basisOp.arg1).toBe(StandardLayoutUnit.PX);
    const maxWOp = fcOps.find((c) => c.propId === StandardLayoutF32Prop.MAX_WIDTH)!;
    expect(u32ToF32(maxWOp.arg0)).toBeCloseTo(0.5, 5);
    expect(maxWOp.arg1).toBe(StandardLayoutUnit.PERCENT);
    expect(fcOps.find((c) => c.propId === StandardLayoutI32Prop.ALIGN_SELF)?.arg0).toBe(5);
    expect(fcOps.find((c) => c.propId === StandardLayoutI32Prop.FLEX_ORDER)?.arg0).toBe(3);
    expect(fcOps.find((c) => c.propId === StandardLayoutI32Prop.FLEX_WRAP_BEFORE)?.arg0).toBe(1);
    expect(u32ToF32(fcOps.find((c) => c.propId === StandardLayoutF32Prop.ROTATE)!.arg0)).toBeCloseTo(-15, 4);
    expect(u32ToF32(fcOps.find((c) => c.propId === StandardLayoutF32Prop.SCALE_X)!.arg0)).toBeCloseTo(0.95, 4);
    expect(u32ToF32(fcOps.find((c) => c.propId === StandardLayoutF32Prop.SCALE_Y)!.arg0)).toBeCloseTo(1.05, 4);
    expect(u32ToF32(fcOps.find((c) => c.propId === StandardLayoutF32Prop.TRANSLATE_X)!.arg0)).toBeCloseTo(12, 4);
    expect(u32ToF32(fcOps.find((c) => c.propId === StandardLayoutF32Prop.TRANSLATE_Y)!.arg0)).toBeCloseTo(-8, 4);
    expect(u32ToF32(fcOps.find((c) => c.opcode === StandardKernelOpcode.HOST_SET_OPACITY)!.arg0)).toBeCloseTo(0.75, 4);
    expect(fcOps.find((c) => c.opcode === StandardKernelOpcode.HOST_SET_VISIBILITY)?.arg0).toBe(1);
    expect(fcOps.find((c) => c.propId === StandardLayoutI32Prop.IS_ENABLED)?.arg0).toBe(0);
    expect(
      fcOps.find(
        (c) =>
          c.opcode === StandardKernelOpcode.HOST_SET_A11Y_STR && c.propId === StandardA11yProp.LABEL,
      )?.text,
    ).toBe('Card box');
    expect(
      fcOps.find(
        (c) =>
          c.opcode === StandardKernelOpcode.HOST_SET_A11Y_I32 && c.propId === StandardA11yProp.ROLE,
      )?.arg0,
    ).toBe(1);
    expect(
      fcOps.find(
        (c) =>
          c.opcode === StandardKernelOpcode.HOST_SET_A11Y_STR &&
          c.propId === StandardA11yProp.IDENTIFIER,
      )?.text,
    ).toBe('card-1');

    // Verify Dock, Wrap, Absolute, ScrollView, Image props
    expect(
      h.commands.find(
        (c) => c.nodeId === dock._sabNodeId && c.propId === StandardLayoutI32Prop.STRETCH_LAST_CHILD,
      )?.arg0,
    ).toBe(0);
    expect(
      h.commands.find(
        (c) => c.nodeId === docked._sabNodeId && c.propId === StandardLayoutI32Prop.DOCK,
      )?.arg0,
    ).toBe(3); // bottom = 3
    expect(
      u32ToF32(
        h.commands.find(
          (c) => c.nodeId === wrap._sabNodeId && c.propId === StandardLayoutF32Prop.WRAP_ITEM_WIDTH,
        )!.arg0,
      ),
    ).toBeCloseTo(64, 4);
    expect(
      u32ToF32(
        h.commands.find(
          (c) => c.nodeId === absChild._sabNodeId && c.propId === StandardLayoutF32Prop.ABS_LEFT,
        )!.arg0,
      ),
    ).toBeCloseTo(15, 4);
    expect(
      u32ToF32(
        h.commands.find(
          (c) => c.nodeId === absChild._sabNodeId && c.propId === StandardLayoutF32Prop.ABS_TOP,
        )!.arg0,
      ),
    ).toBeCloseTo(25, 4);
    expect(
      h.commands.find(
        (c) =>
          c.nodeId === scroll._sabNodeId &&
          c.propId === StandardWidgetProp.SCROLL_BAR_INDICATOR_VISIBLE,
      )?.arg0,
    ).toBe(0);
    expect(
      h.commands.find((c) => c.nodeId === img._sabNodeId && c.propId === StandardWidgetProp.IMAGE_SRC)
        ?.text,
    ).toBe('res://icon');
    expect(
      h.commands.find(
        (c) => c.nodeId === img._sabNodeId && c.propId === StandardWidgetProp.IMAGE_STRETCH,
      )?.arg0,
    ).toBe(2); // aspectFill
    expect(
      h.commands.find(
        (c) => c.nodeId === img._sabNodeId && c.propId === StandardWidgetProp.IMAGE_TINT_COLOR,
      )?.arg0,
    ).toBe(0xff00ff00 >>> 0);
  });

  it('lazily materializes nativeView / android on demand and auto-flushes pending SAB mutations before returning it', () => {
    const h = createMockSabHarness();
    const root = new StackLayout();
    const lbl = new Label();
    lbl.text = 'Initial';
    root.addChild(lbl);

    mountAndroidStandardRoot(root, h.runtime);
    expect(h.getNativeViewCalls).toEqual([]);
    expect(h.flushCount).toBe(1);

    // Dynamically mutate before reading nativeView -> queued in SAB ring (not flushed yet)
    lbl.text = 'Updated';
    expect(h.session.pendingCommands).toBeGreaterThan(0);

    // Accessing .android flushes pending commands FIRST, then fetches & caches Android View once
    const androidView = lbl.android;
    expect(androidView).toEqual({ nodeId: lbl._sabNodeId, kind: `AndroidView#${lbl._sabNodeId}` });
    expect(h.flushCount).toBe(2);
    expect(h.session.pendingCommands).toBe(0);
    expect(h.getNativeViewCalls).toEqual([lbl._sabNodeId]);

    // Second access returns cached nativeView with 0 extra getNativeView calls & 0 extra flushes
    expect(lbl.nativeView).toBe(androidView);
    expect(lbl.nativeViewProtected).toBe(androidView);
    expect(h.getNativeViewCalls).toEqual([lbl._sabNodeId]);
    expect(h.flushCount).toBe(2);

    // Subsequent mutation + sync .android read auto-flushes pending mutation
    lbl.text = 'SyncAfterCache';
    expect(h.session.pendingCommands).toBe(1);
    expect(lbl.android).toBe(androidView);
    expect(h.flushCount).toBe(3);
    expect(h.session.pendingCommands).toBe(0);
    expect(h.commands[h.commands.length - 1]?.text).toBe('SyncAfterCache');
  });

  it('reads getActualSize / getLocationInWindow via kernel rect without materializing nativeView', () => {
    const h = createMockSabHarness();
    const root = new StackLayout();
    const box = new StackLayout();
    root.addChild(box);
    mountAndroidStandardRoot(root, h.runtime);

    h.rects.set(box._sabNodeId, { x: 10, y: 20, width: 120, height: 48 });
    box.width = 120; // pending mutation before read barrier
    expect(h.session.pendingCommands).toBe(1);

    expect(box.getActualSize()).toEqual({ width: 120, height: 48 });
    expect(box.getLocationInWindow()).toEqual({ x: 10, y: 20 });
    expect(h.session.pendingCommands).toBe(0);
    // ZERO Java proxy allocations!
    expect(h.getNativeViewCalls).toEqual([]);
  });

  it('coalesces 50 restyle mutations into 1 microtask flush (2 ops/node) and handles insert/remove with 0 proxy allocations', async () => {
    const h = createMockSabHarness();
    const container = new StackLayout();
    const nodes: StackLayout[] = [];
    for (let i = 0; i < 50; i++) {
      const box = new StackLayout();
      box.padding = 2;
      box.borderWidth = 1;
      box.borderColor = '#222222';
      container.addChild(box);
      nodes.push(box);
    }

    mountAndroidStandardRoot(container, h.runtime);
    expect(h.flushCount).toBe(1);
    expect(h.getNativeViewCalls).toEqual([]);
    h.clearCommands();

    // Restyle all 50 nodes (matches bench-compat-legacy relayout-style/restyle)
    for (const n of nodes) {
      n.padding = 4;
      n.borderColor = '#ff5500';
    }
    expect(h.flushCount).toBe(1); // still batched before microtask!
    await Promise.resolve();
    expect(h.flushCount).toBe(2); // drained in 1 single microtask flush!
    expect(h.getNativeViewCalls).toEqual([]);
    // Exactly 1 padding op + 1 borderColor op per node = 100 ops total!
    expect(h.commands).toHaveLength(100);

    // Dynamic insertBefore + removeChild
    h.clearCommands();
    const inserted = new StackLayout();
    inserted.width = 88;
    container.insertChild(inserted, 0);
    await Promise.resolve();
    expect(h.flushCount).toBe(3);
    const insertOp = h.commands.find((c) => c.opcode === StandardKernelOpcode.INSERT_BEFORE);
    expect(insertOp).toBeDefined();
    expect(insertOp!.nodeId).toBe(container._sabNodeId);
    expect(insertOp!.arg0).toBe(inserted._sabNodeId);
    expect(insertOp!.arg1).toBe(nodes[0]!._sabNodeId);

    h.clearCommands();
    const insertedId = inserted._sabNodeId;
    container.removeChild(inserted);
    await Promise.resolve();
    expect(h.flushCount).toBe(4);
    expect(h.getNativeViewCalls).toEqual([]); // ZERO materializations on teardown!
    expect(
      h.commands.some(
        (c) =>
          c.opcode === StandardKernelOpcode.REMOVE_CHILD &&
          c.nodeId === container._sabNodeId &&
          c.arg0 === insertedId,
      ),
    ).toBe(true);
    expect(
      h.commands.some(
        (c) => c.opcode === StandardKernelOpcode.DESTROY_NODE && c.nodeId === insertedId,
      ),
    ).toBe(true);
  });

  it('hosts custom createNativeView() plugins via 0xBB + HOST_ADOPT_VIEW (0x66) inside SAB layouts', () => {
    const h = createMockSabHarness();

    class CustomMapPlugin extends View {
      seenContext: unknown;
      initCalls = 0;
      override createNativeView(): unknown {
        this.seenContext = this._context;
        return { kind: 'GoogleMapView' };
      }
      override initNativeView(): void {
        super.initNativeView();
        this.initCalls++;
      }
    }

    const root = new StackLayout();
    const plugin = new CustomMapPlugin();
    plugin.width = 200;
    plugin.height = 150;
    root.addChild(plugin);

    mountAndroidStandardRoot(root, h.runtime);

    expect(plugin.seenContext).toBe(h.hostContext);
    expect(plugin.initCalls).toBe(1);
    expect(plugin._sabHosted).toBe(true);
    expect(plugin.nativeView).toEqual({ kind: 'GoogleMapView' });
    expect(h.hostedViews.size).toBe(1);

    const createPlugin = h.commands.find(
      (c) => c.opcode === StandardKernelOpcode.CREATE_NODE && c.nodeId === plugin._sabNodeId,
    );
    expect(createPlugin?.arg0).toBe(StandardSabOpcode.VIEW_HOST);
    expect(createPlugin?.arg1).toBe(packStandardNodeFlags(0, BACKEND_STANDARD));

    const adoptOp = h.commands.find(
      (c) => c.opcode === StandardKernelOpcode.HOST_ADOPT_VIEW && c.nodeId === plugin._sabNodeId,
    );
    expect(adoptOp?.arg0).toBe(1);

    // Attached to SAB parent StackLayout
    expect(
      h.commands.some(
        (c) =>
          c.opcode === StandardKernelOpcode.APPEND_CHILD &&
          c.nodeId === root._sabNodeId &&
          c.arg0 === plugin._sabNodeId,
      ),
    ).toBe(true);

    // Swapping nativeView re-hosts via HOST_ADOPT_VIEW
    h.clearCommands();
    plugin.setNativeView({ kind: 'GoogleMapViewV2' });
    flushStandardSab();
    const adoptOp2 = h.commands.find(
      (c) => c.opcode === StandardKernelOpcode.HOST_ADOPT_VIEW && c.nodeId === plugin._sabNodeId,
    );
    expect(adoptOp2?.arg0).toBe(2);
    expect(h.hostedViews.get(2)).toEqual({ kind: 'GoogleMapViewV2' });
  });

  it('supports built-in subclasses overriding initNativeView() without materializing undecorated instances', () => {
    const h = createMockSabHarness();

    class DecoratedStack extends StackLayout {
      nativeInit?: (v: unknown) => void;
      override initNativeView(): void {
        super.initNativeView();
        if (this.nativeInit) {
          this.nativeInit(this.nativeViewProtected);
        }
      }
    }

    const root = new StackLayout();
    const plain = new DecoratedStack();
    const decorated = new DecoratedStack();
    let seenView: unknown = null;
    decorated.nativeInit = (v) => {
      seenView = v;
    };
    root.addChild(plain);
    root.addChild(decorated);

    mountAndroidStandardRoot(root, h.runtime);

    // Only `decorated` materialized; `root` and `plain` stayed 100% lazy!
    expect(seenView).toEqual({ nodeId: decorated._sabNodeId, kind: `AndroidView#${decorated._sabNodeId}` });
    expect(h.getNativeViewCalls).toEqual([decorated._sabNodeId]);
    expect(plain._nativeView).toBeUndefined();
    expect(root._nativeView).toBeUndefined();
  });

  it('dispatches Button tap events through a single shared NsUiEventListener and toggles TAP_ENABLED (12)', () => {
    const h = createMockSabHarness();
    const root = new StackLayout();
    const btn = new Button();
    btn.text = 'Submit';
    let taps = 0;
    const handler = () => {
      taps++;
    };
    btn.on(Button.tapEvent, handler);
    root.addChild(btn);

    mountAndroidStandardRoot(root, h.runtime);

    const tapEnableOp = h.commands.find(
      (c) => c.nodeId === btn._sabNodeId && c.propId === StandardWidgetProp.TAP_ENABLED,
    );
    expect(tapEnableOp?.arg0).toBe(1);
    expect(h.uiListener).not.toBeNull();

    // Simulate native Kotlin callback -> JS tap event
    h.uiListener!.onNodeEvent!(btn._sabNodeId, 'tap');
    expect(taps).toBe(1);

    // Removing last tap listener emits TAP_ENABLED = 0
    h.clearCommands();
    btn.off(Button.tapEvent, handler);
    flushStandardSab();
    const tapDisableOp = h.commands.find(
      (c) => c.nodeId === btn._sabNodeId && c.propId === StandardWidgetProp.TAP_ENABLED,
    );
    expect(tapDisableOp?.arg0).toBe(0);
  });

  it('supports per-edge border colors (51..54), per-corner radii, GridLayout addRow/addColumn, and auto-flush on small ring', () => {
    const h = createMockSabHarness({ capacity: 8, slabCapacity: 32 });

    const grid = new GridLayout();
    grid.addRow(new ItemSpec(50, 'pixel'));
    grid.addRow(new ItemSpec(1, 'star'));
    grid.addColumn(new ItemSpec(1, 'auto'));

    const card = new StackLayout();
    card.borderTopColor = '#ff0000';
    card.borderRightColor = '#00ff00';
    card.borderBottomColor = '#0000ff';
    card.borderLeftColor = '#111111';
    card.borderTopLeftRadius = 12;
    card.borderBottomRightRadius = 12;
    card.borderTopRightRadius = 0;
    card.borderBottomLeftRadius = 0;
    grid.addChild(card);

    mountAndroidStandardRoot(grid, h.runtime);

    // Small ring auto-flushed seamlessly without dropping any commands
    expect(h.flushCount).toBeGreaterThanOrEqual(2);
    expect(
      h.commands.find(
        (c) => c.nodeId === grid._sabNodeId && c.propId === StandardWidgetProp.GRID_ROWS_SPEC,
      )?.text,
    ).toBe('50,*');
    expect(
      h.commands.find(
        (c) => c.nodeId === grid._sabNodeId && c.propId === StandardWidgetProp.GRID_COLS_SPEC,
      )?.text,
    ).toBe('auto');

    // Per-edge border colors 51..54
    expect(
      h.commands.find(
        (c) => c.nodeId === card._sabNodeId && c.propId === StandardLayoutI32Prop.BORDER_COLOR_LEFT,
      )?.arg0,
    ).toBe(0xff111111 >>> 0);
    expect(
      h.commands.find(
        (c) => c.nodeId === card._sabNodeId && c.propId === StandardLayoutI32Prop.BORDER_COLOR_TOP,
      )?.arg0,
    ).toBe(0xffff0000 >>> 0);
    expect(
      h.commands.find(
        (c) => c.nodeId === card._sabNodeId && c.propId === StandardLayoutI32Prop.BORDER_COLOR_RIGHT,
      )?.arg0,
    ).toBe(0xff00ff00 >>> 0);
    expect(
      h.commands.find(
        (c) => c.nodeId === card._sabNodeId && c.propId === StandardLayoutI32Prop.BORDER_COLOR_BOTTOM,
      )?.arg0,
    ).toBe(0xff0000ff >>> 0);

    // Symmetric diagonal radii coalesced into 2 ops (TL|BR and TR|BL)
    const radiiOps = h.commands.filter(
      (c) =>
        c.nodeId === card._sabNodeId &&
        c.opcode === StandardKernelOpcode.LAYOUT_SET_EDGES_F32 &&
        c.propId === StandardLayoutF32Prop.BORDER_RADIUS,
    );
    expect(radiiOps).toHaveLength(2);
    expect(radiiOps.map((c) => [u32ToF32(c.arg0), c.arg1])).toEqual([
      [12, StandardEdgeMask.TOP_LEFT | StandardEdgeMask.BOTTOM_RIGHT],
      [0, StandardEdgeMask.TOP_RIGHT | StandardEdgeMask.BOTTOM_LEFT],
    ]);
  });

  it('auto-discovers globalThis.__nsExperimentNativeKernel in mountAndroidLegacyRoot and falls back cleanly when absent', () => {
    let napiFlushCalls = 0;
    let napiCreatedUi = 0;
    const mockAddon: NativeStandardKernelAddon = {
      ns_kernel_create_ui() {
        napiCreatedUi++;
        return { mockHandle: true };
      },
      ns_kernel_destroy() {},
      ns_kernel_flush(_handle, buf) {
        napiFlushCalls++;
        const reader = CommandRingReader.attach(
          (buf instanceof Uint8Array ? buf.buffer : buf) as SharedArrayBuffer,
        );
        return reader.drain(() => {});
      },
    };

    const g = globalThis as Record<string, unknown>;
    let legacyFallbackRoot: unknown = null;
    const runtime: AndroidHostedViewRuntime = {
      getHostContext: () => ({}),
      registerHostedView: () => 1,
      setLegacyRootView(v) {
        legacyFallbackRoot = v;
      },
      installNapiBindings() {
        g['__nsExperimentNativeKernel'] = mockAddon;
        return true;
      },
      hasBackend(id) {
        return id === BACKEND_STANDARD;
      },
    };

    const root = new StackLayout();
    mountAndroidLegacyRoot(root, runtime);
    expect(napiCreatedUi).toBe(1);
    expect(napiFlushCalls).toBe(1);
    expect(legacyFallbackRoot).toBeNull();
    expect(root._sabNodeId).toBeGreaterThan(0);

    // Reset session & remove N-API -> falls back to direct setLegacyRootView cleanly
    installStandardSabSession(null);
    delete g['__nsExperimentNativeKernel'];
    const fallbackRuntime: AndroidHostedViewRuntime = {
      getHostContext: () => ({}),
      registerHostedView: () => 1,
      setLegacyRootView(v) {
        legacyFallbackRoot = v;
      },
    };
    const root2 = new StackLayout();
    mountAndroidLegacyRoot(root2, fallbackRuntime);
    expect(root2._sabNodeId).toBe(0);
    expect(legacyFallbackRoot).toBeDefined();
  });

  it('exposes pluggable backend descriptor registry (Open/Closed for future Yoga/custom backends)', () => {
    expect(getCompatBackendDescriptor(BACKEND_STANDARD)).toEqual({
      id: BACKEND_STANDARD,
      name: 'standard',
      opcodeMin: 0xb0,
      opcodeMax: 0xc2,
      supportsLazyNativeView: true,
    });

    registerCompatBackendDescriptor({
      id: BACKEND_YOGA,
      name: 'yoga',
      opcodeMin: 0xc0,
      opcodeMax: 0xcf,
      supportsLazyNativeView: true,
    });

    expect(getCompatBackendDescriptor(BACKEND_YOGA)?.name).toBe('yoga');
    expect(listCompatBackendDescriptors().some((d) => d.id === BACKEND_YOGA)).toBe(true);
  });

  it('encodes androidElevation, clipToOutline, includeFontPadding, lineSpacingExtra, and ellipsize with zero proxies', () => {
    const h = createMockSabHarness();

    const card = new StackLayout();
    card.androidElevation = 3;
    card.clipToOutline = true;

    const lbl = new Label();
    lbl.text = 'Hello SAB';
    lbl.includeFontPadding = false;
    lbl.lineSpacingExtra = 3;
    lbl.maxLines = 2;
    lbl.ellipsize = 'end';
    card.addChild(lbl);

    mountAndroidStandardRoot(card, h.runtime);
    expect(h.getNativeViewCalls).toEqual([]);
    expect(h.session.flushCount).toBe(1);
    expect(h.session.totalFlushedOps).toBeGreaterThan(0);

    const elevCmd = h.commands.find(
      (c) =>
        c.opcode === StandardKernelOpcode.LAYOUT_SET_F32 &&
        c.nodeId === card._sabNodeId &&
        c.propId === StandardLayoutF32Prop.ELEVATION,
    );
    expect(elevCmd).toBeDefined();
    expect(u32ToF32(elevCmd!.arg0)).toBeCloseTo(3, 5);

    const clipOutlineCmd = h.commands.find(
      (c) =>
        c.opcode === StandardKernelOpcode.LAYOUT_SET_I32 &&
        c.nodeId === card._sabNodeId &&
        c.propId === StandardLayoutI32Prop.CLIP_TO_OUTLINE,
    );
    expect(clipOutlineCmd?.arg0).toBe(1);

    const fontPadCmd = h.commands.find(
      (c) =>
        c.opcode === StandardSabOpcode.LABEL &&
        c.nodeId === lbl._sabNodeId &&
        c.propId === StandardWidgetProp.INCLUDE_FONT_PADDING,
    );
    expect(fontPadCmd?.arg0).toBe(0);

    const lineExtraCmd = h.commands.find(
      (c) =>
        c.opcode === StandardSabOpcode.LABEL &&
        c.nodeId === lbl._sabNodeId &&
        c.propId === StandardWidgetProp.LINE_SPACING_EXTRA,
    );
    expect(lineExtraCmd).toBeDefined();
    expect(u32ToF32(lineExtraCmd!.arg0)).toBeCloseTo(3, 5);

    const ellipsizeCmd = h.commands.find(
      (c) =>
        c.opcode === StandardSabOpcode.LABEL &&
        c.nodeId === lbl._sabNodeId &&
        c.propId === StandardWidgetProp.ELLIPSIZE,
    );
    expect(ellipsizeCmd?.arg0).toBe(3);
  });

  it('wires tap gestures on SAB Label and StackLayout via WPROP_TAP_ENABLED without native materialization', () => {
    const h = createMockSabHarness();
    const box = new StackLayout();
    const lbl = new Label();
    lbl.text = 'Tap me';

    let boxTaps = 0;
    let lblTaps = 0;
    box.on('tap', () => {
      boxTaps++;
    });
    lbl.on('tap', () => {
      lblTaps++;
    });
    box.addChild(lbl);

    mountAndroidStandardRoot(box, h.runtime);
    expect(h.getNativeViewCalls).toEqual([]);

    const lblTapOp = h.commands.find(
      (c) =>
        c.nodeId === lbl._sabNodeId &&
        c.opcode === StandardSabOpcode.LABEL &&
        c.propId === StandardWidgetProp.TAP_ENABLED,
    );
    expect(lblTapOp?.arg0).toBe(1);

    const boxTapOp = h.commands.find(
      (c) =>
        c.nodeId === box._sabNodeId &&
        c.opcode === StandardSabOpcode.STACK_LAYOUT &&
        c.propId === StandardWidgetProp.TAP_ENABLED,
    );
    expect(boxTapOp?.arg0).toBe(1);

    h.session.dispatchUiEvent(lbl._sabNodeId, 'tap');
    h.session.dispatchUiEvent(box._sabNodeId, 'tap');
    expect(lblTaps).toBe(1);
    expect(boxTaps).toBe(1);
  });

  it('aligns StandardEdgeMask to canonical TRBL bit order (TOP=1, RIGHT=2, BOTTOM=4, LEFT=8)', () => {
    expect(StandardEdgeMask.TOP).toBe(1);
    expect(StandardEdgeMask.RIGHT).toBe(2);
    expect(StandardEdgeMask.BOTTOM).toBe(4);
    expect(StandardEdgeMask.LEFT).toBe(8);
    expect(StandardEdgeMask.VERTICAL).toBe(0x05);
    expect(StandardEdgeMask.HORIZONTAL).toBe(0x0a);
    expect(StandardEdgeMask.ALL).toBe(0x0f);

    const h = createMockSabHarness();
    h.session.setFourEdgesF32(1, StandardLayoutF32Prop.MARGIN_LEFT, 10, 20, 30, 40);
    h.session.flush();
    expect(h.commands.map((c) => [u32ToF32(c.arg0), c.arg1])).toEqual([
      [10, 8], // LEFT
      [20, 1], // TOP
      [30, 2], // RIGHT
      [40, 4], // BOTTOM
    ]);
  });

  it('encodes unpaired low and trailing high surrogates as U+FFFD (0xEF 0xBF 0xBD) valid UTF-8', () => {
    const h = createMockSabHarness();
    const unpairedLow = `A${String.fromCharCode(0xdc00)}B${String.fromCharCode(0xdfff)}`;
    const trailingHigh = `C${String.fromCharCode(0xd800)}`;
    const midHigh = `D${String.fromCharCode(0xd83d)}E`;
    const validPair = 'F🚀G';

    h.session.setWidgetStr(1, StandardSabOpcode.LABEL, StandardWidgetProp.TEXT, unpairedLow);
    h.session.setWidgetStr(2, StandardSabOpcode.LABEL, StandardWidgetProp.TEXT, trailingHigh);
    h.session.setWidgetStr(3, StandardSabOpcode.LABEL, StandardWidgetProp.TEXT, midHigh);
    h.session.setWidgetStr(4, StandardSabOpcode.LABEL, StandardWidgetProp.TEXT, validPair);
    h.session.flush();

    const fatalDecoder = new TextDecoder('utf-8', { fatal: true });
    expect(h.commands).toHaveLength(4);
    // Strict UTF-8 decoder must accept every encoded payload without throwing
    expect(fatalDecoder.decode(h.commands[0]!.slabBytes)).toBe('A\uFFFDB\uFFFD');
    expect(Array.from(h.commands[0]!.slabBytes!)).toEqual([
      0x41, 0xef, 0xbf, 0xbd, 0x42, 0xef, 0xbf, 0xbd,
    ]);
    expect(fatalDecoder.decode(h.commands[1]!.slabBytes)).toBe('C\uFFFD');
    expect(fatalDecoder.decode(h.commands[2]!.slabBytes)).toBe('D\uFFFDE');
    expect(fatalDecoder.decode(h.commands[3]!.slabBytes)).toBe('F🚀G');
  });

  it('isolates animation listener dispatch by animId without colliding with nodeId', () => {
    const h = createMockSabHarness();
    const events: string[] = [];
    const targetEvents: string[] = [];

    h.session.registerAnimationListener(7, (ev, val) => {
      events.push(`${ev}:${val ?? ''}`);
    });
    h.session.registerEventTarget(7, {
      _onSabUiEvent(ev, val) {
        targetEvents.push(`${ev}:${val ?? ''}`);
      },
    });

    // Event on nodeId=7 with NO animId value must NOT trigger or delete animId=7 listener!
    h.session.dispatchUiEvent(7, 'anim:finish');
    expect(events).toEqual([]);
    expect(targetEvents).toEqual(['anim:finish:']);

    // Event on nodeId=7 with an unrelated animId=999 must NOT trigger or delete animId=7 listener!
    h.session.dispatchUiEvent(7, 'anim:cancel', '999');
    expect(events).toEqual([]);

    // Event with matching animId='7' on any nodeId MUST fire the listener cleanly
    h.session.dispatchUiEvent(42, 'anim:start', '7');
    h.session.dispatchUiEvent(42, 'anim:finish', '7');
    expect(events).toEqual(['anim:start:7', 'anim:finish:7']);

    // Listener was auto-removed on anim:finish
    h.session.dispatchUiEvent(42, 'anim:cancel', '7');
    expect(events).toEqual(['anim:start:7', 'anim:finish:7']);
  });

  it('throws RangeError instead of silently dropping oversize string, bytes, or non-draining ring pushes', () => {
    const h = createMockSabHarness({ capacity: 4, slabCapacity: 16 });

    // Oversize string (> 16B slab capacity) throws RangeError after flush retry
    expect(() =>
      h.session.setWidgetStr(1, StandardSabOpcode.LABEL, StandardWidgetProp.TEXT, 'x'.repeat(32)),
    ).toThrow(RangeError);

    // Oversize binary payload (> 16B slab capacity) throws RangeError after flush retry
    expect(() =>
      h.session.submitHostAnimation(1, 1, new Uint8Array(32)),
    ).toThrow(RangeError);

    // Ring whose transport refuses to drain throws RangeError once capacity is exhausted
    const stuckSession = new StandardSabSession({
      capacity: 2,
      slabCapacity: 16,
      transport: {
        flush() {
          return 0;
        },
      },
    });
    stuckSession.beginBatch();
    stuckSession.markDirty(1);
    stuckSession.markDirty(2);
    expect(() => stuckSession.markDirty(3)).toThrow(RangeError);
  });
});
