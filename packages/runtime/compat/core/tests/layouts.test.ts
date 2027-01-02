import { afterEach, describe, expect, it } from 'vitest';
import {
  ANDROID_MATCH_PARENT,
  ANDROID_WRAP_CONTENT,
  AbsoluteLayout,
  AndroidLegacyAlignment,
  AndroidLegacyDock,
  AndroidLegacyOrientation,
  AndroidVisibility,
  Button,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  Image,
  ItemSpec,
  Label,
  LayoutBase,
  ScrollView,
  StackLayout,
  View,
  WrapLayout,
  clearElementRegistry,
  createAndroidNativeViewBridge,
  createElement,
  flexDirectionProperty,
  installNativeViewBridge,
  mountAndroidLegacyRoot,
  registerCoreElements,
  unsetValue,
} from '../src/index.js';

afterEach(() => {
  clearElementRegistry();
  installNativeViewBridge(null);
  delete (globalThis as Record<string, unknown>)['org'];
  delete (globalThis as Record<string, unknown>)['android'];
});

function rectOf(view: View) {
  const loc = view.getLocationInWindow() ?? { x: 0, y: 0 };
  const size = view.getActualSize();
  return { x: loc.x, y: loc.y, width: size.width, height: size.height };
}

describe('Zero-MasonKit compat layout containers (pure-TS headless geometry)', () => {
  it('LayoutBase & ContentView: child management, single-child replacement, stretching, and explicit size', () => {
    const layout = new LayoutBase();
    const a = new View();
    const b = new View();
    layout.addChild(a);
    layout.addChild(b);
    expect(layout.getChildIndex(a)).toBe(0);
    expect(layout.getChildIndex(b)).toBe(1);

    const visited: Array<{ child: View; isLast: boolean }> = [];
    layout.eachLayoutChild((child, isLast) => visited.push({ child, isLast }));
    expect(visited).toEqual([
      { child: a, isLast: false },
      { child: b, isLast: true },
    ]);

    layout.removeChildren();
    expect(layout.getChildrenCount()).toBe(0);

    // ContentView single-child replacement + auto-stretch + explicit size
    const cv = new ContentView();
    cv.width = 300;
    cv.height = 200;
    cv.padding = 10;

    const first = new View();
    cv.content = first;
    expect(cv.layoutView).toBe(first);
    expect(cv.getChildrenCount()).toBe(1);

    cv.layout(0, 0, 300, 200);
    expect(rectOf(first)).toEqual({ x: 10, y: 10, width: 280, height: 180 });

    // Replace content with explicitly-sized centered view
    const second = new View();
    second.width = 120;
    second.height = 60;
    second.horizontalAlignment = 'center';
    second.verticalAlignment = 'middle';
    cv.content = second;
    expect(first.parent).toBeUndefined();
    expect(cv.getChildrenCount()).toBe(1);

    cv.layout(0, 0, 300, 200);
    expect(rectOf(second)).toEqual({ x: 90, y: 70, width: 120, height: 60 });
  });

  it('StackLayout vertical and horizontal exact computed rects', () => {
    // Vertical StackLayout (default)
    const vStack = new StackLayout();
    vStack.width = 300;
    vStack.height = 240;
    vStack.padding = '10 20';

    const v1 = new View();
    v1.height = 40;
    const v2 = new View();
    v2.width = 100;
    v2.height = 50;
    v2.marginTop = 10;
    const collapsed = new View();
    collapsed.height = 99;
    collapsed.visibility = 'collapse';
    const v3 = new View();
    v3.height = 30;

    vStack.addChild(v1);
    vStack.addChild(v2);
    vStack.addChild(collapsed);
    vStack.addChild(v3);

    vStack.layout(0, 0, 300, 240);

    // Inner width = 300 - 20 - 20 = 260, padTop = 10, padLeft = 20
    // In `@nativescript/core`, default `stretch` with an explicit width centers horizontally: 20 + (260 - 100) / 2 = 100.
    expect(rectOf(v1)).toEqual({ x: 20, y: 10, width: 260, height: 40 });
    expect(rectOf(v2)).toEqual({ x: 100, y: 60, width: 100, height: 50 });
    expect(rectOf(collapsed)).toEqual({ x: 0, y: 0, width: 0, height: 0 });
    expect(rectOf(v3)).toEqual({ x: 20, y: 110, width: 260, height: 30 });

    // Horizontal StackLayout
    const hStack = new StackLayout();
    hStack.orientation = 'horizontal';
    hStack.width = 300;
    hStack.height = 120;
    hStack.padding = 10;

    const h1 = new View();
    h1.width = 70;
    const h2 = new View();
    h2.width = 90;
    h2.height = 40;
    h2.marginLeft = 10;

    hStack.addChild(h1);
    hStack.addChild(h2);

    hStack.layout(0, 0, 300, 120);
    expect(rectOf(h1)).toEqual({ x: 10, y: 10, width: 70, height: 100 });
    expect(rectOf(h2)).toEqual({ x: 90, y: 40, width: 90, height: 40 });

    // Dynamic orientation flip from horizontal -> vertical
    hStack.orientation = 'vertical';
    h1.height = 30;
    hStack.layout(0, 0, 300, 120);
    expect(rectOf(h1)).toEqual({ x: 115, y: 10, width: 70, height: 30 });
    expect(rectOf(h2)).toEqual({ x: 110, y: 40, width: 90, height: 40 });
  });

  it('GridLayout rows="auto,*" with auto-measured nested StackLayout and intrinsic Label', () => {
    const grid = new GridLayout();
    grid.width = 300;
    grid.height = 400;
    grid.rows = 'auto,*';

    const headerStack = new StackLayout();
    headerStack.row = 0;
    const line1 = new View();
    line1.height = 25;
    const line2 = new View();
    line2.height = 35;
    headerStack.addChild(line1);
    headerStack.addChild(line2);

    const body = new View();
    GridLayout.setRow(body, 1);

    grid.addChild(headerStack);
    grid.addChild(body);
    grid.layout(0, 0, 300, 400);

    expect(rectOf(headerStack)).toEqual({ x: 0, y: 0, width: 300, height: 60 });
    expect(rectOf(line1)).toEqual({ x: 0, y: 0, width: 300, height: 25 });
    expect(rectOf(line2)).toEqual({ x: 0, y: 25, width: 300, height: 35 });
    expect(rectOf(body)).toEqual({ x: 0, y: 60, width: 300, height: 340 });
    expect(grid.getRows().map((r) => r.actualLength)).toEqual([60, 340]);

    // Dynamic resize & nested child growth
    line2.height = 55;
    grid.width = 360;
    grid.height = 500;
    grid.layout(0, 0, 360, 500);
    expect(rectOf(headerStack)).toEqual({ x: 0, y: 0, width: 360, height: 80 });
    expect(rectOf(body)).toEqual({ x: 0, y: 80, width: 360, height: 420 });

    // rows="auto, *" with an intrinsically measured Label
    const grid2 = new GridLayout();
    grid2.width = 240;
    grid2.height = 300;
    grid2.rows = 'auto, *';

    const title = new Label();
    title.text = 'Dashboard';
    title.row = 0;
    title.setIntrinsicMeasure((availW) => ({
      width: Number.isFinite(availW) ? availW : 120,
      height: 44,
    }));

    const content = new View();
    content.row = 1;

    grid2.addChild(title);
    grid2.addChild(content);
    grid2.layout(0, 0, 240, 300);

    expect(rectOf(title)).toEqual({ x: 0, y: 0, width: 240, height: 44 });
    expect(rectOf(content)).toEqual({ x: 0, y: 44, width: 240, height: 256 });
  });

  it('GridLayout multi-track pixel, auto, *, 2*, rowSpan, colSpan, padding, margins, and alignment', () => {
    const grid = new GridLayout();
    grid.width = 400;
    grid.height = 320;
    grid.padding = 10; // innerW = 380, innerH = 300
    grid.columns = '80, *, 2*'; // 80, 100, 200
    grid.rows = '60, *, 2*'; // 60, 80, 160

    const banner = new View();
    banner.row = 0;
    banner.col = 0;
    GridLayout.setColumnSpan(banner, 3);
    expect(GridLayout.getColumnSpan(banner)).toBe(3);
    expect(banner.colSpan).toBe(3);

    const sidebar = new View();
    GridLayout.setRow(sidebar, 1);
    GridLayout.setColumn(sidebar, 0);
    GridLayout.setRowSpan(sidebar, 2);
    expect(GridLayout.getRow(sidebar)).toBe(1);
    expect(GridLayout.getColumn(sidebar)).toBe(0);
    expect(GridLayout.getRowSpan(sidebar)).toBe(2);

    const card = new View();
    card.row = 1;
    card.col = 1;
    card.margin = 5;

    const badge = new View();
    badge.row = 2;
    badge.col = 2;
    badge.width = 60;
    badge.height = 40;
    badge.horizontalAlignment = 'center';
    badge.verticalAlignment = 'bottom';

    grid.addChild(banner);
    grid.addChild(sidebar);
    grid.addChild(card);
    grid.addChild(badge);

    grid.layout(0, 0, 400, 320);

    expect(rectOf(banner)).toEqual({ x: 10, y: 10, width: 380, height: 60 });
    expect(rectOf(sidebar)).toEqual({ x: 10, y: 70, width: 80, height: 240 });
    expect(rectOf(card)).toEqual({ x: 95, y: 75, width: 90, height: 70 });
    expect(rectOf(badge)).toEqual({ x: 260, y: 270, width: 60, height: 40 });

    // Programmatic ItemSpec API
    const specGrid = new GridLayout();
    const r0 = new ItemSpec(40, 'pixel');
    const r1 = new ItemSpec(1, 'star');
    specGrid.addRow(r0);
    specGrid.addRow(r1);
    expect(specGrid.getRows()).toHaveLength(2);
    specGrid.removeRow(r0);
    expect(specGrid.getRows()).toEqual([r1]);
  });

  it('GridLayout nested inside FlexboxLayout flexGrow=1 computes exact nested rects', () => {
    const root = new FlexboxLayout();
    root.width = 400;
    root.height = 200;

    const nav = new View();
    nav.width = 100;
    nav.height = 200;

    const grid = new GridLayout();
    grid.flexGrow = 1;
    grid.flexBasis = 0;
    grid.height = 200;
    grid.rows = '50, *';
    grid.columns = '*, 2*';

    const cellA = new View();
    cellA.row = 0;
    cellA.col = 0;
    const cellB = new View();
    cellB.row = 1;
    cellB.col = 1;

    grid.addChild(cellA);
    grid.addChild(cellB);
    root.addChild(nav);
    root.addChild(grid);

    root.layout(0, 0, 400, 200);

    expect(rectOf(grid)).toEqual({ x: 100, y: 0, width: 300, height: 200 });
    expect(rectOf(cellA)).toEqual({ x: 100, y: 0, width: 100, height: 50 });
    expect(rectOf(cellB)).toEqual({ x: 200, y: 50, width: 200, height: 150 });
  });

  it('FlexboxLayout container & child properties (flexDirection, CssProperty, justifyContent, alignItems, alignSelf, order, flexBasis, flexGrow, flexShrink, flexWrap, alignContent)', () => {
    const flex = new FlexboxLayout();
    expect(flex.flexDirection).toBe('row');
    flex.width = 300;
    flex.height = 120;
    flex.justifyContent = 'space-between';
    flex.alignItems = 'center';

    const a = new View();
    a.width = 50;
    a.height = 40;
    FlexboxLayout.setOrder(a, 2);

    const b = new View();
    b.width = 50;
    b.height = 60;
    FlexboxLayout.setAlignSelf(b, 'flex-end');
    FlexboxLayout.setOrder(b, 0);

    const c = new View();
    c.width = 50;
    c.height = 20;
    FlexboxLayout.setAlignSelf(c, 'flex-start');
    FlexboxLayout.setOrder(c, 1);

    flex.addChild(a);
    flex.addChild(b);
    flex.addChild(c);

    flex.layout(0, 0, 300, 120);

    // Order: b (0), c (1), a (2). Free main = 150 -> gap = 75
    expect(rectOf(b)).toEqual({ x: 0, y: 60, width: 50, height: 60 });
    expect(rectOf(c)).toEqual({ x: 125, y: 0, width: 50, height: 20 });
    expect(rectOf(a)).toEqual({ x: 250, y: 40, width: 50, height: 40 });

    // Resetting order back to 0 restores logical order [a, b, c]
    a.order = 0;
    b.order = 0;
    c.order = 0;
    flex.layout(0, 0, 300, 120);
    expect(rectOf(a).x).toBe(0);
    expect(rectOf(b).x).toBe(125);
    expect(rectOf(c).x).toBe(250);

    // CssProperty on flexDirection works even when CSS explicitly sets 'column'
    flexDirectionProperty.setCssValue(flex, 'column');
    expect(flex.flexDirection).toBe('column');
    flexDirectionProperty.setCssValue(flex, unsetValue);
    expect(flex.flexDirection).toBe('row');

    // flexBasis + flexGrow + flexShrink
    const growFlex = new FlexboxLayout();
    growFlex.width = 300;
    growFlex.height = 80;

    const g1 = new View();
    FlexboxLayout.setFlexBasis(g1, 60);
    FlexboxLayout.setFlexGrow(g1, 1);
    g1.height = 80;

    const g2 = new View();
    FlexboxLayout.setFlexBasis(g2, 60);
    FlexboxLayout.setFlexGrow(g2, 2);
    g2.height = 80;

    growFlex.addChild(g1);
    growFlex.addChild(g2);
    growFlex.layout(0, 0, 300, 80);

    expect(rectOf(g1)).toEqual({ x: 0, y: 0, width: 120, height: 80 });
    expect(rectOf(g2)).toEqual({ x: 120, y: 0, width: 180, height: 80 });

    // flexShrink when children overflow
    g1.flexGrow = 0;
    g2.flexGrow = 0;
    g1.flexBasis = 200;
    g2.flexBasis = 200;
    FlexboxLayout.setFlexShrink(g1, 1);
    FlexboxLayout.setFlexShrink(g2, 3);
    growFlex.layout(0, 0, 300, 80);
    expect(rectOf(g1)).toEqual({ x: 0, y: 0, width: 175, height: 80 });
    expect(rectOf(g2)).toEqual({ x: 175, y: 0, width: 125, height: 80 });

    // flexWrap = 'wrap' + alignContent = 'space-between'
    const wrapFlex = new FlexboxLayout();
    wrapFlex.width = 150;
    wrapFlex.height = 120;
    wrapFlex.flexWrap = 'wrap';
    wrapFlex.alignContent = 'space-between';

    const w1 = new View();
    w1.width = 80;
    w1.height = 30;
    const w2 = new View();
    w2.width = 80;
    w2.height = 40;
    wrapFlex.addChild(w1);
    wrapFlex.addChild(w2);

    wrapFlex.layout(0, 0, 150, 120);
    // Line 0 height 30 at y=0, Line 1 height 40 at y = 120 - 40 = 80
    expect(rectOf(w1)).toEqual({ x: 0, y: 0, width: 80, height: 30 });
    expect(rectOf(w2)).toEqual({ x: 0, y: 80, width: 80, height: 40 });
  });

  it('DockLayout exact rects for left/top/right/bottom docking and stretchLastChild true/false', () => {
    const dock = new DockLayout();
    dock.width = 400;
    dock.height = 300;
    expect(dock.stretchLastChild).toBe(true);

    const topBar = new View();
    DockLayout.setDock(topBar, 'top');
    topBar.height = 50;

    const bottomBar = new View();
    DockLayout.setDock(bottomBar, 'bottom');
    bottomBar.height = 40;

    const leftNav = new View();
    DockLayout.setDock(leftNav, 'left');
    leftNav.width = 80;

    const rightPanel = new View();
    DockLayout.setDock(rightPanel, 'right');
    rightPanel.width = 60;

    const center = new View();

    dock.addChild(topBar);
    dock.addChild(bottomBar);
    dock.addChild(leftNav);
    dock.addChild(rightPanel);
    dock.addChild(center);

    dock.layout(0, 0, 400, 300);

    expect(rectOf(topBar)).toEqual({ x: 0, y: 0, width: 400, height: 50 });
    expect(rectOf(bottomBar)).toEqual({ x: 0, y: 260, width: 400, height: 40 });
    expect(rectOf(leftNav)).toEqual({ x: 0, y: 50, width: 80, height: 210 });
    expect(rectOf(rightPanel)).toEqual({ x: 340, y: 50, width: 60, height: 210 });
    expect(rectOf(center)).toEqual({ x: 80, y: 50, width: 260, height: 210 });

    // Flip stretchLastChild = false
    dock.stretchLastChild = false;
    center.width = 100;
    center.dock = 'left';
    dock.layout(0, 0, 400, 300);
    expect(rectOf(center)).toEqual({ x: 80, y: 50, width: 100, height: 210 });

    // Padding + left-before-top docking order
    const dock2 = new DockLayout();
    dock2.width = 320;
    dock2.height = 220;
    dock2.padding = 10;

    const firstLeft = new View();
    firstLeft.dock = 'left';
    firstLeft.width = 100;

    const secondTop = new View();
    secondTop.dock = 'top';
    secondTop.height = 60;

    const fill = new View();
    dock2.addChild(firstLeft);
    dock2.addChild(secondTop);
    dock2.addChild(fill);

    dock2.layout(0, 0, 320, 220);
    expect(rectOf(firstLeft)).toEqual({ x: 10, y: 10, width: 100, height: 200 });
    expect(rectOf(secondTop)).toEqual({ x: 110, y: 10, width: 200, height: 60 });
    expect(rectOf(fill)).toEqual({ x: 110, y: 70, width: 200, height: 140 });
  });

  it('WrapLayout horizontal and vertical exact wrapping rects with itemWidth/itemHeight', () => {
    const hWrap = new WrapLayout();
    hWrap.width = 200;
    hWrap.height = 200;
    hWrap.orientation = 'horizontal';
    hWrap.itemWidth = 80;
    hWrap.itemHeight = 40;

    const items = [new View(), new View(), new View(), new View()];
    for (const item of items) hWrap.addChild(item);

    hWrap.layout(0, 0, 200, 200);
    expect(rectOf(items[0]!)).toEqual({ x: 0, y: 0, width: 80, height: 40 });
    expect(rectOf(items[1]!)).toEqual({ x: 80, y: 0, width: 80, height: 40 });
    expect(rectOf(items[2]!)).toEqual({ x: 0, y: 40, width: 80, height: 40 });
    expect(rectOf(items[3]!)).toEqual({ x: 80, y: 40, width: 80, height: 40 });

    const vWrap = new WrapLayout();
    vWrap.width = 220;
    vWrap.height = 100;
    vWrap.padding = 10; // innerH = 80 -> fits 2 items of height 40 per column
    vWrap.orientation = 'vertical';
    vWrap.itemWidth = 60;
    vWrap.itemHeight = 40;

    const vItems = [new View(), new View(), new View(), new View(), new View()];
    for (const item of vItems) vWrap.addChild(item);

    vWrap.layout(0, 0, 220, 100);
    expect(rectOf(vItems[0]!)).toEqual({ x: 10, y: 10, width: 60, height: 40 });
    expect(rectOf(vItems[1]!)).toEqual({ x: 10, y: 50, width: 60, height: 40 });
    expect(rectOf(vItems[2]!)).toEqual({ x: 70, y: 10, width: 60, height: 40 });
    expect(rectOf(vItems[3]!)).toEqual({ x: 70, y: 50, width: 60, height: 40 });
    expect(rectOf(vItems[4]!)).toEqual({ x: 130, y: 10, width: 60, height: 40 });
  });

  it('AbsoluteLayout exact rects via setLeft/setTop and instance left/top', () => {
    const abs = new AbsoluteLayout();
    abs.width = 300;
    abs.height = 200;
    abs.padding = 10;

    const childA = new View();
    childA.width = 80;
    childA.height = 50;
    AbsoluteLayout.setLeft(childA, 20);
    AbsoluteLayout.setTop(childA, 30);
    expect(AbsoluteLayout.getLeft(childA)).toBe(20);
    expect(AbsoluteLayout.getTop(childA)).toBe(30);

    const childB = new View();
    childB.width = 100;
    childB.height = 40;
    childB.left = 50;
    childB.top = 60;

    abs.addChild(childA);
    abs.addChild(childB);
    abs.layout(0, 0, 300, 200);

    expect(rectOf(childA)).toEqual({ x: 30, y: 40, width: 80, height: 50 });
    expect(rectOf(childB)).toEqual({ x: 60, y: 70, width: 100, height: 40 });

    AbsoluteLayout.setLeft(childA, 120);
    AbsoluteLayout.setTop(childA, 15);
    abs.layout(0, 0, 300, 200);
    expect(rectOf(childA)).toEqual({ x: 130, y: 25, width: 80, height: 50 });
  });

  it('Label, Button, Image, ScrollView & registerCoreElements headless integration', () => {
    registerCoreElements();

    const scroll = createElement<ScrollView>('ScrollView');
    scroll.width = 300;
    scroll.height = 400;

    const stack = createElement<StackLayout>('StackLayout');
    const label = createElement<Label>('Label');
    label.text = 'Hello Compat';
    label.height = 30;

    const btn = createElement<Button>('Button');
    btn.text = 'Submit';
    btn.height = 44;

    const img = createElement<Image>('Image');
    img.src = '~/assets/logo.png';
    img.stretch = 'aspectFill';
    img.width = 64;
    img.height = 64;

    stack.addChild(label);
    stack.addChild(btn);
    stack.addChild(img);
    scroll.content = stack;

    scroll.layout(0, 0, 300, 400);
    expect(rectOf(label)).toEqual({ x: 0, y: 0, width: 300, height: 30 });
    expect(rectOf(btn)).toEqual({ x: 0, y: 30, width: 300, height: 44 });
    expect(rectOf(img)).toEqual({ x: 118, y: 74, width: 64, height: 64 });

    let tapped = 0;
    btn.on(Button.tapEvent, () => {
      tapped++;
    });
    btn._emitTap();
    expect(tapped).toBe(1);

    const scrollEvents: Array<{ x: number; y: number }> = [];
    scroll.on(ScrollView.scrollEvent, (args: any) => {
      scrollEvents.push({ x: args.scrollX, y: args.scrollY });
    });
    scroll.scrollToVerticalOffset(120, true);
    expect(scroll.verticalOffset).toBe(120);
    expect(scrollEvents).toEqual([{ x: 0, y: 120 }]);
  });
});

describe('Zero-MasonKit Android NsLegacyLayouts native ViewGroup bridge', () => {
  function installMockAndroidRuntime(density = 2) {
    const calls: string[] = [];
    let nextId = 1;

    class MockAndroidView {
      readonly id = nextId++;
      readonly kind: string;
      readonly children: MockAndroidView[] = [];
      constructor(kind: string, _ctx: unknown) {
        this.kind = kind;
        calls.push(`new ${kind}`);
      }
      addView(child: MockAndroidView, index?: number) {
        if (index !== undefined) this.children.splice(index, 0, child);
        else this.children.push(child);
        calls.push(`${this.kind}.addView(${child.kind})`);
      }
      removeView(child: MockAndroidView) {
        const idx = this.children.indexOf(child);
        if (idx !== -1) this.children.splice(idx, 1);
        calls.push(`${this.kind}.removeView(${child.kind})`);
      }
      setPadding(l: number, t: number, r: number, b: number) {
        calls.push(`${this.kind}.setPadding(${l},${t},${r},${b})`);
      }
      setBackgroundColor(argb: number) {
        calls.push(`${this.kind}.setBackgroundColor(${argb})`);
      }
      setAlpha(a: number) {
        calls.push(`${this.kind}.setAlpha(${a})`);
      }
      setVisibility(v: number) {
        calls.push(`${this.kind}.setVisibility(${v})`);
      }
      setClipChildren(c: boolean) {
        calls.push(`${this.kind}.setClipChildren(${c})`);
      }
      setClipToPadding(c: boolean) {
        calls.push(`${this.kind}.setClipToPadding(${c})`);
      }
      setChildSize(child: MockAndroidView, w: number, h: number) {
        calls.push(`${this.kind}.setChildSize(${child.kind},${w},${h})`);
      }
      setChildMargins(child: MockAndroidView, l: number, t: number, r: number, b: number) {
        calls.push(`${this.kind}.setChildMargins(${child.kind},${l},${t},${r},${b})`);
      }
      setChildAlignment(child: MockAndroidView, h: number, v: number) {
        calls.push(`${this.kind}.setChildAlignment(${child.kind},${h},${v})`);
      }
      setChildMinSize(child: MockAndroidView, mw: number, mh: number) {
        calls.push(`${this.kind}.setChildMinSize(${child.kind},${mw},${mh})`);
      }
    }

    class NsContentView extends MockAndroidView {
      content: MockAndroidView | null = null;
      constructor(ctx: unknown) {
        super('NsContentView', ctx);
      }
      setContent(child: MockAndroidView | null) {
        this.content = child;
        calls.push(`NsContentView.setContent(${child ? child.kind : 'null'})`);
      }
    }
    class NsStackLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsStackLayout', ctx);
      }
      setOrientation(o: number) {
        calls.push(`NsStackLayout.setOrientation(${o})`);
      }
    }
    class NsGridLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsGridLayout', ctx);
      }
      setRows(s: string) {
        calls.push(`NsGridLayout.setRows(${s})`);
      }
      setColumns(s: string) {
        calls.push(`NsGridLayout.setColumns(${s})`);
      }
      setChildCell(child: MockAndroidView, r: number, c: number, rs: number, cs: number) {
        calls.push(`NsGridLayout.setChildCell(${child.kind},${r},${c},${rs},${cs})`);
      }
    }
    class NsDockLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsDockLayout', ctx);
      }
      setStretchLastChild(s: boolean) {
        calls.push(`NsDockLayout.setStretchLastChild(${s})`);
      }
      setChildDock(child: MockAndroidView, d: number) {
        calls.push(`NsDockLayout.setChildDock(${child.kind},${d})`);
      }
    }
    class NsWrapLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsWrapLayout', ctx);
      }
      setOrientation(o: number) {
        calls.push(`NsWrapLayout.setOrientation(${o})`);
      }
      setItemWidth(w: number) {
        calls.push(`NsWrapLayout.setItemWidth(${w})`);
      }
      setItemHeight(h: number) {
        calls.push(`NsWrapLayout.setItemHeight(${h})`);
      }
    }
    class NsAbsoluteLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsAbsoluteLayout', ctx);
      }
      setChildPosition(child: MockAndroidView, l: number, t: number) {
        calls.push(`NsAbsoluteLayout.setChildPosition(${child.kind},${l},${t})`);
      }
    }
    class NsFlexboxLayout extends MockAndroidView {
      constructor(ctx: unknown) {
        super('NsFlexboxLayout', ctx);
      }
      setFlexDirection(d: number) {
        calls.push(`NsFlexboxLayout.setFlexDirection(${d})`);
      }
      setFlexWrap(w: number) {
        calls.push(`NsFlexboxLayout.setFlexWrap(${w})`);
      }
      setJustifyContent(j: number) {
        calls.push(`NsFlexboxLayout.setJustifyContent(${j})`);
      }
      setAlignItems(a: number) {
        calls.push(`NsFlexboxLayout.setAlignItems(${a})`);
      }
      setAlignContent(a: number) {
        calls.push(`NsFlexboxLayout.setAlignContent(${a})`);
      }
      setChildFlex(child: MockAndroidView, grow: number, shrink: number, alignSelf: number) {
        calls.push(`NsFlexboxLayout.setChildFlex(${child.kind},${grow},${shrink},${alignSelf})`);
      }
      setChildOrder(child: MockAndroidView, order: number) {
        calls.push(`NsFlexboxLayout.setChildOrder(${child.kind},${order})`);
      }
      setChildFlexBasis(child: MockAndroidView, basisPx: number) {
        calls.push(`NsFlexboxLayout.setChildFlexBasis(${child.kind},${basisPx})`);
      }
    }
    class TextView extends MockAndroidView {
      constructor(ctx: unknown) {
        super('TextView', ctx);
      }
      setText(t: string) {
        calls.push(`TextView.setText(${t})`);
      }
      setTextSize(s: number) {
        calls.push(`TextView.setTextSize(${s})`);
      }
      setTextColor(c: number) {
        calls.push(`TextView.setTextColor(${c})`);
      }
      setGravity(g: number) {
        calls.push(`TextView.setGravity(${g})`);
      }
      setSingleLine(s: boolean) {
        calls.push(`TextView.setSingleLine(${s})`);
      }
      setMaxLines(n: number) {
        calls.push(`TextView.setMaxLines(${n})`);
      }
    }
    class AndroidButton extends TextView {
      constructor(ctx: unknown) {
        super(ctx);
        (this as { kind: string }).kind = 'Button';
      }
    }
    class ImageView extends MockAndroidView {
      static ScaleType = {
        CENTER: 'CENTER',
        FIT_CENTER: 'FIT_CENTER',
        CENTER_CROP: 'CENTER_CROP',
        FIT_XY: 'FIT_XY',
      };
      constructor(ctx: unknown) {
        super('ImageView', ctx);
      }
      setScaleType(st: unknown) {
        calls.push(`ImageView.setScaleType(${String(st)})`);
      }
      setColorFilter(c: number) {
        calls.push(`ImageView.setColorFilter(${c})`);
      }
    }
    class AndroidScrollView extends MockAndroidView {
      constructor(ctx: unknown) {
        super('ScrollView', ctx);
      }
      setVerticalScrollBarEnabled(v: boolean) {
        calls.push(`ScrollView.setVerticalScrollBarEnabled(${v})`);
      }
      smoothScrollTo(x: number, y: number) {
        calls.push(`ScrollView.smoothScrollTo(${x},${y})`);
      }
    }

    (globalThis as Record<string, unknown>)['org'] = {
      nativescript: {
        experiment: {
          NsContentView,
          NsStackLayout,
          NsGridLayout,
          NsDockLayout,
          NsWrapLayout,
          NsAbsoluteLayout,
          NsFlexboxLayout,
        },
      },
    };
    (globalThis as Record<string, unknown>)['android'] = {
      view: {
        View: class AndroidBaseView extends MockAndroidView {
          constructor(ctx: unknown) {
            super('AndroidView', ctx);
          }
        },
        Gravity: { LEFT: 3, CENTER_HORIZONTAL: 1, RIGHT: 5 },
      },
      widget: {
        TextView,
        Button: AndroidButton,
        ImageView,
        ScrollView: AndroidScrollView,
      },
    };

    let legacyRoot: unknown = null;
    const context = {
      getResources: () => ({
        getDisplayMetrics: () => ({ density }),
      }),
    };
    const runtime = {
      getHostContext: () => context,
      registerHostedView: () => 1,
      setLegacyRootView: (v: unknown) => {
        legacyRoot = v;
        calls.push(`runtime.setLegacyRootView(${(v as MockAndroidView).kind})`);
      },
    };

    installNativeViewBridge(createAndroidNativeViewBridge(runtime));
    return { calls, runtime, getLegacyRoot: () => legacyRoot };
  }

  it('instantiates pure-Kotlin NsLegacyLayouts & android.widget.* with zero MasonKit or kernel nodes', () => {
    const { calls, runtime, getLegacyRoot } = installMockAndroidRuntime(2);

    const grid = new GridLayout();
    grid.rows = 'auto,*';
    grid.columns = '80,*';
    grid.padding = 10; // 20px at density 2

    const stack = new StackLayout();
    stack.orientation = 'horizontal';
    stack.row = 0;
    stack.col = 0;
    stack.colSpan = 2;

    const label = new Label();
    label.text = 'Hello Android';
    label.fontSize = 18;
    label.color = '#112233';
    label.width = 100; // 200px
    label.height = '100%'; // MATCH_PARENT (-1)
    label.marginLeft = 5; // 10px
    label.horizontalAlignment = 'center';
    label.verticalAlignment = 'bottom';

    const button = new Button();
    button.text = 'Tap';
    button.visibility = 'hidden';

    stack.addChild(label);
    stack.addChild(button);

    const dock = new DockLayout();
    dock.row = 1;
    dock.col = 0;
    dock.stretchLastChild = false;

    const img = new Image();
    img.dock = 'right';
    img.stretch = 'aspectFill';
    img.tintColor = '#00ff00';
    dock.addChild(img);

    const flex = new FlexboxLayout();
    flex.row = 1;
    flex.col = 1;
    flex.flexWrap = 'wrap';
    flex.justifyContent = 'space-between';
    flex.alignItems = 'center';
    flex.alignContent = 'space-around';

    const abs = new AbsoluteLayout();
    abs.flexGrow = 2;
    abs.flexShrink = 0;
    abs.alignSelf = 'flex-end';
    abs.order = 3;
    abs.flexBasis = 50; // 100px

    const pin = new View();
    pin.left = 15; // 30px
    pin.top = 25; // 50px
    abs.addChild(pin);

    const wrap = new WrapLayout();
    wrap.orientation = 'vertical';
    wrap.itemWidth = 40; // 80px
    wrap.itemHeight = 30; // 60px

    const cv = new ContentView();
    const scroll = new ScrollView();
    scroll.scrollBarIndicatorVisible = false;
    cv.content = scroll;

    flex.addChild(abs);
    flex.addChild(wrap);
    flex.addChild(cv);

    grid.addChild(stack);
    grid.addChild(dock);
    grid.addChild(flex);

    mountAndroidLegacyRoot(grid, runtime);

    // Zero kernel nodes allocated anywhere
    expect(grid.nodeId).toBe(0);
    expect(label.nodeId).toBe(0);
    expect(grid.isLoaded).toBe(true);
    expect(getLegacyRoot()).toBe(grid.nativeView);

    // Verify exact Kotlin contract calls (#125)
    expect(calls).toContain('new NsGridLayout');
    expect(calls).toContain('NsGridLayout.setRows(auto,*)');
    expect(calls).toContain('NsGridLayout.setColumns(80,*)');
    expect(calls).toContain('NsGridLayout.setPadding(20,20,20,20)');
    expect(calls).toContain('NsGridLayout.setChildCell(NsStackLayout,0,0,1,2)');
    expect(calls).toContain(`NsStackLayout.setOrientation(${AndroidLegacyOrientation.HORIZONTAL})`);
    expect(calls).toContain(
      `NsStackLayout.setChildSize(TextView,200,${ANDROID_MATCH_PARENT})`,
    );
    expect(calls).toContain('NsStackLayout.setChildMargins(TextView,10,0,0,0)');
    expect(calls).toContain(
      `NsStackLayout.setChildAlignment(TextView,${AndroidLegacyAlignment.CENTER},${AndroidLegacyAlignment.END})`,
    );
    expect(calls).toContain('TextView.setText(Hello Android)');
    expect(calls).toContain('TextView.setTextSize(18)');
    expect(calls).toContain(`Button.setVisibility(${AndroidVisibility.INVISIBLE})`);
    expect(calls).toContain('NsDockLayout.setStretchLastChild(false)');
    expect(calls).toContain(`NsDockLayout.setChildDock(ImageView,${AndroidLegacyDock.RIGHT})`);
    expect(calls).toContain('ImageView.setScaleType(CENTER_CROP)');
    expect(calls).toContain('NsFlexboxLayout.setFlexDirection(0)');
    expect(calls).toContain('NsFlexboxLayout.setFlexWrap(1)');
    expect(calls).toContain('NsFlexboxLayout.setJustifyContent(3)');
    expect(calls).toContain('NsFlexboxLayout.setAlignItems(3)');
    expect(calls).toContain('NsFlexboxLayout.setAlignContent(5)');
    expect(calls).toContain('NsFlexboxLayout.setChildFlex(NsAbsoluteLayout,2,0,3)');
    expect(calls).toContain('NsFlexboxLayout.setChildOrder(NsAbsoluteLayout,3)');
    expect(calls).toContain('NsFlexboxLayout.setChildFlexBasis(NsAbsoluteLayout,100)');
    expect(calls).toContain('NsAbsoluteLayout.setChildPosition(AndroidView,30,50)');
    expect(calls).toContain(`NsWrapLayout.setOrientation(${AndroidLegacyOrientation.VERTICAL})`);
    expect(calls).toContain('NsWrapLayout.setItemWidth(80)');
    expect(calls).toContain('NsWrapLayout.setItemHeight(60)');
    expect(calls).toContain('NsContentView.setContent(ScrollView)');
    expect(calls).toContain('ScrollView.setVerticalScrollBarEnabled(false)');
    expect(calls).toContain('runtime.setLegacyRootView(NsGridLayout)');

    // ScrollView smooth scroll converts dip -> px (60dp * 2 = 120px)
    scroll.scrollToVerticalOffset(60, true);
    expect(calls).toContain('ScrollView.smoothScrollTo(0,120)');

    // Unset itemWidth passes -1; auto size passes WRAP_CONTENT (-2)
    wrap.itemWidth = Number.NaN;
    expect(calls).toContain('NsWrapLayout.setItemWidth(-1)');
    expect(calls).toContain(
      `NsStackLayout.setChildSize(Button,${ANDROID_WRAP_CONTENT},${ANDROID_WRAP_CONTENT})`,
    );

    // Teardown detaches native views cleanly
    grid.unmount();
    expect(calls).toContain('NsContentView.setContent(null)');
    expect(calls).toContain('NsGridLayout.removeView(NsStackLayout)');
  });
});
