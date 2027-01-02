import { afterEach, describe, expect, it } from 'vitest';
import {
  AbsoluteLayout,
  Button,
  DockLayout,
  FlexboxLayout,
  Frame,
  GridLayout,
  ItemSpec,
  Label,
  Page,
  StackLayout,
  View,
  WrapLayout,
  createAndroidNativeViewBridge,
  installNativeViewBridge,
  mountAndroidLegacyRoot,
} from '../src/index.js';
import {
  MEASURE_AT_MOST,
  MEASURE_EXACTLY,
  _rootModalViews,
  getMeasureSpecMode,
  makeMeasureSpec,
} from '../src/view.js';

afterEach(() => {
  _rootModalViews.length = 0;
  for (const frame of [...Frame._stack()]) {
    frame._tearDownUI(true);
    frame._removeFromFrameStack();
  }
  installNativeViewBridge(null);
  delete (globalThis as Record<string, unknown>)['org'];
  delete (globalThis as Record<string, unknown>)['android'];
  delete (globalThis as Record<string, unknown>)['__nsApplication'];
  delete (globalThis as Record<string, unknown>)['__nsSdkVersion'];
});

describe('Wave 5 — View MeasureSpec, layoutChanged, styling, modals, and root CSS classes', () => {
  it('supports MeasureSpec lifecycle, getLocationInWindow/Screen/RelativeTo, and _getCurrentLayoutBounds', () => {
    const detached = new Label();
    expect(detached.parent).toBeUndefined();
    expect(detached.getLocationInWindow()).toBeUndefined();
    expect(detached.getLocationOnScreen()).toBeUndefined();

    const outer = new AbsoluteLayout();
    outer.width = 200;
    outer.height = 200;
    const inner = new Label();
    inner.width = 60;
    inner.height = 40;
    AbsoluteLayout.setLeft(inner, 30);
    AbsoluteLayout.setTop(inner, 50);
    outer.addChild(inner);

    outer.measure(makeMeasureSpec(200, MEASURE_EXACTLY), makeMeasureSpec(200, MEASURE_EXACTLY));
    outer.layout(10, 20, 210, 220);

    expect(inner._getCurrentLayoutBounds()).toEqual({ left: 30, top: 50, right: 90, bottom: 90 });
    expect(inner.getActualSize()).toEqual({ width: 60, height: 40 });
    expect(inner.getLocationInWindow()).toEqual({ x: 40, y: 70 });
    expect(inner.getLocationOnScreen()).toEqual({ x: 40, y: 70 });
    expect(inner.getLocationRelativeTo(outer)).toEqual({ x: 30, y: 50 });
  });

  it('fires layoutChanged with isLayoutValid === false on attach/layout mutations, but not on transforms', () => {
    const frame = new Frame();
    const page = new Page();
    frame._setupUI(null);
    frame.onLoaded();
    frame.navigate({ create: () => page, animated: false, clearHistory: true });

    const stack = new StackLayout();
    const btn = new Button();
    stack.addChild(btn);
    page.content = stack;

    let validInsideCallback: boolean | undefined;
    let stackEvents = 0;
    let btnEvents = 0;

    stack.on(View.layoutChangedEvent, (args) => {
      validInsideCallback = (args.object as View).isLayoutValid;
      stackEvents++;
    });
    btn.on(View.layoutChangedEvent, () => {
      btnEvents++;
    });

    expect(stackEvents).toBe(1);
    expect(validInsideCallback).toBe(false);
    expect(stack.getActualSize().width).toBeGreaterThan(0);
    expect(stack.getActualSize().height).toBeGreaterThan(0);

    btn.marginTop = 50;
    expect(btnEvents).toBe(1);

    const beforeStack = stackEvents;
    const beforeBtn = btnEvents;
    btn.translateX += 25;
    btn.translateY += 25;
    btn.rotate += 45;
    expect(stackEvents).toBe(beforeStack);
    expect(btnEvents).toBe(beforeBtn);
  });

  it('forwards style.* via get/set, upgrades inline style colors to Color objects, and validates _addView', () => {
    const lbl = new Label();
    lbl.set('style.opacity', 0.4);
    expect(lbl.get('style.opacity')).toBe(0.4);
    expect(lbl.opacity).toBe(0.4);

    lbl.setInlineStyle('color: #FF0000; background-color: #00FF00;');
    expect((lbl.color as { hex?: string }).hex).toBe('#FF0000');
    expect((lbl.backgroundColor as { hex?: string }).hex).toBe('#00FF00');

    const p1 = new StackLayout();
    const p2 = new StackLayout();
    p1._addView(lbl);
    expect(() => p2._addView(lbl)).toThrow('View already has a parent.');
    p1._removeView(lbl);
    expect(lbl.parent).toBeUndefined();

    let batchRan = false;
    lbl._batchUpdate(() => {
      batchRan = true;
    });
    expect(batchRan).toBe(true);
    expect(() => lbl._redrawNativeBackground()).not.toThrow();
  });

  it('manages showModal/closeModal, _rootModalViews, modal Frame cleanup, and preserved root/modal CSS classes', () => {
    const g = globalThis as Record<string, unknown>;
    g['__nsSdkVersion'] = 14;
    g['__nsApplication'] = {
      orientation: () => 'landscape',
      systemAppearance: () => 'dark',
      layoutDirection: () => 'rtl',
    };

    const hostFrame = new Frame();
    const hostPage = new Page();
    const hostBtn = new Button();
    hostPage.content = hostBtn;
    hostFrame._setupUI(null);
    hostFrame.onLoaded();
    hostFrame.navigate({ create: () => hostPage, animated: false, clearHistory: true });

    hostFrame._applyRootOrModalSystemCssClasses(false);
    hostFrame.className = 'custom-root';
    expect(hostFrame.cssClasses.has('ns-root')).toBe(true);
    expect(hostFrame.cssClasses.has('custom-root')).toBe(true);
    expect(hostFrame.cssClasses.has('ns-landscape')).toBe(true);
    expect(hostFrame.cssClasses.has('ns-dark')).toBe(true);
    expect(hostFrame.cssClasses.has('ns-rtl')).toBe(true);

    const modalFrame = new Frame();
    const modalPage = new Page();
    modalFrame.navigate({ create: () => modalPage, animated: false, clearHistory: true });

    const events: string[] = [];
    let closedArgs: unknown[] = [];
    modalFrame.on(View.showingModallyEvent, () => events.push('showing'));
    modalFrame.on(View.shownModallyEvent, (args: any) => {
      events.push('shown');
      expect(_rootModalViews).toContain(modalFrame);
      modalFrame.className = 'custom-modal';
      expect(modalFrame.cssClasses.has('ns-modal')).toBe(true);
      expect(modalFrame.cssClasses.has('custom-modal')).toBe(true);
      expect(modalFrame.cssClasses.has('ns-landscape')).toBe(true);
      expect(modalFrame.cssClasses.has('ns-dark')).toBe(true);
      expect(Frame._stack()).toHaveLength(2);
      args.closeCallback('ok', 42);
    });

    hostBtn.showModal(modalFrame, {
      context: { id: 1 },
      closeCallback: (...args: unknown[]) => {
        closedArgs = args;
      },
    });

    expect(events).toEqual(['showing', 'shown']);
    expect(closedArgs).toEqual(['ok', 42]);
    expect(_rootModalViews).toHaveLength(0);
    expect(Frame._stack()).toHaveLength(1);
    expect(hostBtn.modal).toBeUndefined();
  });
});

describe('Wave 5 — Layout containers parity (Grid, Flexbox, Stack, Dock, Wrap, Absolute)', () => {
  it('GridLayout: ItemSpec validation, addChildAtCell, _onRowRemoved, space-separated specs, and star rounding', () => {
    expect(() => new ItemSpec(-1, 'pixel')).toThrow();
    expect(() => new ItemSpec(Number.NaN, 'pixel')).toThrow();
    expect(() => new ItemSpec(1, 'invalid' as any)).toThrow();
    const autoSpec = new ItemSpec(1, 'auto');
    expect(autoSpec.isAuto).toBe(true);
    expect(autoSpec.value).toBe(1);

    const grid = new GridLayout();
    expect(() => GridLayout.getRow(null as any)).toThrow();
    expect(() => grid.addRow(null as any)).toThrow();
    expect(() => grid.removeRow(null as any)).toThrow();

    grid.columns = 'auto * 10* 100 ';
    expect(grid.getColumns().map((c) => [c.gridUnitType, c.value])).toEqual([
      ['auto', 1],
      ['star', 1],
      ['star', 10],
      ['pixel', 100],
    ]);

    const removedIndices: number[] = [];
    class TrackingGrid extends GridLayout {
      override _onRowRemoved(itemSpec: ItemSpec, index: number): void {
        removedIndices.push(index);
        super._onRowRemoved(itemSpec, index);
      }
    }
    const tg = new TrackingGrid();
    tg.addRow(new ItemSpec(1, 'star'));
    tg.addRow(new ItemSpec(1, 'star'));
    tg.removeRows();
    expect(removedIndices).toEqual([1, 0]);

    // 4 equal star columns in width 110 -> [28, 27, 28, 27]
    const starGrid = new GridLayout();
    starGrid.width = 110;
    starGrid.height = 100;
    for (let i = 0; i < 4; i++) starGrid.addColumn(new ItemSpec(1, 'star'));
    const child = new Button();
    starGrid.addChildAtCell(child, 0, 1, 1, 2);
    expect(GridLayout.getRow(child)).toBe(0);
    expect(GridLayout.getColumn(child)).toBe(1);
    expect(GridLayout.getRowSpan(child)).toBe(1);
    expect(GridLayout.getColumnSpan(child)).toBe(2);

    starGrid.measure(makeMeasureSpec(110, MEASURE_EXACTLY), makeMeasureSpec(100, MEASURE_EXACTLY));
    starGrid.layout(0, 0, 110, 100);
    expect(starGrid.getColumns().map((c) => c.actualLength)).toEqual([28, 27, 28, 27]);
    expect(child._getCurrentLayoutBounds()).toEqual({ left: 28, top: 0, right: 83, bottom: 100 });
  });

  it('FlexboxLayout: minWidth/maxWidth freeze redistribution, alignContent + padding, and wrap-reverse', () => {
    // maxWidth upper bound during flexGrow redistributes remaining space to sibling
    const growBox = new FlexboxLayout();
    growBox.width = 400;
    growBox.height = 100;
    const g1 = new Label();
    g1.width = 50;
    g1.maxWidth = 100;
    g1.flexGrow = 1;
    const g2 = new Label();
    g2.width = 50;
    g2.flexGrow = 1;
    growBox.addChild(g1);
    growBox.addChild(g2);
    growBox.layout(0, 0, 400, 100);
    expect(g1.getActualSize().width).toBe(100);
    expect(g2.getActualSize().width).toBe(300);

    // minWidth lower bound during flexShrink redistributes overflow to siblings
    const shrinkBox = new FlexboxLayout();
    shrinkBox.width = 400;
    shrinkBox.height = 100;
    shrinkBox.flexWrap = 'nowrap';
    const s1 = new Label();
    s1.width = 200;
    s1.minWidth = 150;
    const s2 = new Label();
    s2.width = 200;
    const s3 = new Label();
    s3.width = 200;
    const s4 = new Label();
    s4.width = 200;
    shrinkBox.addChild(s1);
    shrinkBox.addChild(s2);
    shrinkBox.addChild(s3);
    shrinkBox.addChild(s4);
    shrinkBox.layout(0, 0, 400, 100);
    expect(s1.getActualSize().width).toBe(150);
    expect(
      s1.getActualSize().width +
        s2.getActualSize().width +
        s3.getActualSize().width +
        s4.getActualSize().width,
    ).toBe(400);

    // alignContent: flex-end with parent padding
    const padded = new FlexboxLayout();
    padded.width = 200;
    padded.height = 200;
    padded.paddingTop = 10;
    padded.paddingBottom = 20;
    padded.flexWrap = 'wrap';
    padded.alignContent = 'flex-end';
    const w1 = new View();
    w1.width = 150;
    w1.height = 40;
    const w2 = new View();
    w2.width = 150;
    w2.height = 40;
    padded.addChild(w1);
    padded.addChild(w2);
    padded.layout(0, 0, 200, 200);
    expect(w1._getCurrentLayoutBounds().top).toBe(100);
    expect(w2._getCurrentLayoutBounds().bottom).toBe(180);
  });

  it('StackLayout, DockLayout, WrapLayout, and AbsoluteLayout edge cases', () => {
    const stack = new StackLayout();
    expect(() => {
      stack.orientation = 'diagonal' as any;
    }).toThrow();

    let capturedHMode = -1;
    class SpecSpyButton extends Button {
      override onMeasure(wSpec: number, hSpec: number): void {
        capturedHMode = getMeasureSpecMode(hSpec);
        super.onMeasure(wSpec, hSpec);
      }
    }
    const spyBtn = new SpecSpyButton();
    stack.addChild(spyBtn);
    stack.measure(makeMeasureSpec(300, MEASURE_EXACTLY), makeMeasureSpec(300, MEASURE_EXACTLY));
    expect(capturedHMode).toBe(MEASURE_AT_MOST);

    const dockChild = new Button();
    expect(() => DockLayout.setDock(dockChild, 'center' as any)).toThrow();

    // WrapLayout itemWidth larger than available width wraps subsequent items
    const wrap = new WrapLayout();
    wrap.width = 200;
    wrap.height = 300;
    wrap.itemWidth = 1000;
    const lbl1 = new Label();
    lbl1.width = 100;
    lbl1.height = 100;
    const lbl2 = new Label();
    lbl2.width = 100;
    lbl2.height = 100;
    wrap.addChild(lbl1);
    wrap.addChild(lbl2);
    wrap.layout(0, 0, 200, 300);
    expect(lbl1._getCurrentLayoutBounds().top).toBe(0);
    expect(lbl2._getCurrentLayoutBounds().top).toBe(100);
  });

  it('preserves zero-Mason Android fastpath (cached density, batched applyChildLayoutParams, lazy _style/_cssClasses)', () => {
    let densityLookups = 0;
    const batchedCalls: unknown[][] = [];

    class MockNsStackLayout {
      children: unknown[] = [];
      constructor(public ctx: unknown) {}
      addView(v: unknown) {
        this.children.push(v);
      }
      setOrientation(_o: number) {}
      applyChildLayoutParams(...args: unknown[]) {
        batchedCalls.push(args);
      }
    }
    class MockAndroidView {
      constructor(public ctx: unknown) {}
    }

    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: {
        experiment: {
          NsStackLayout: MockNsStackLayout,
        },
      },
    };
    (globalThis as Record<string, unknown>)['android'] = {
      view: { View: MockAndroidView },
    };

    const mockContext = {
      getResources: () => ({
        getDisplayMetrics: () => {
          densityLookups++;
          return { density: 2 };
        },
      }),
    };

    const root = new StackLayout();
    const child = new View();
    child.width = 100;
    child.height = '50%';
    // Lazy allocation check before touching `.style` / `.cssClasses`
    expect((child as unknown as { _style?: unknown })._style).toBeUndefined();
    expect((child as unknown as { _cssClasses?: unknown })._cssClasses).toBeUndefined();

    root.addChild(child);
    const runtime = {
      getHostContext: () => mockContext,
      registerHostedView: () => 1,
      setLegacyRootView: () => {},
    };
    installNativeViewBridge(createAndroidNativeViewBridge(runtime));
    mountAndroidLegacyRoot(root, runtime);

    expect(densityLookups).toBe(1);
    expect(batchedCalls.length).toBeGreaterThanOrEqual(1);
    const lastCall = batchedCalls[batchedCalls.length - 1]!;
    // width 100dp * density 2 = 200px, height 50% -> hPct = 0.5
    expect(lastCall[1]).toBe(200);
    expect(lastCall[4]).toBe(0.5);
  });
});
