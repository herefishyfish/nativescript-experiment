/**
 * On-device Pixel 7 verification app for zero-MasonKit pure-Kotlin Android legacy layouts
 * (`NsLegacyLayouts.kt`) + `@ns-experiment/compat` layout containers, widgets, and legacy plugins.
 *
 * Boots exclusively via `mountAndroidLegacyRoot(root, runtime)` with ZERO MasonKit initialization
 * and ZERO `@ns-experiment/kernel` / SAB layout commands.
 */
import {
  AbsoluteLayout,
  Button,
  ContentView,
  DockLayout,
  FlexboxLayout,
  GridLayout,
  Label,
  Property,
  ScrollView,
  StackLayout,
  View,
  WrapLayout,
  createAndroidNativeViewBridge,
  installNativeViewBridge,
  mountAndroidLegacyRoot,
  type AndroidHostedViewRuntime,
} from '@ns-experiment/compat';
import { runAnimationEngineVerify } from './animation-verify.js';
import { runDynamicWireVerify, type DynamicWireVerifyRuntime } from './dynamic-wire-verify.js';

declare const android: any;
declare const java: any;
declare const com: any;
declare const org: any;

const TAG = 'NS_COMPAT_VERIFY';
const log = (msg: string) => android.util.Log.i(TAG, msg);

interface Runtime extends AndroidHostedViewRuntime, DynamicWireVerifyRuntime {
  getViewportWidthDp(): number;
  getViewportHeightDp(): number;
  getDensity(): number;
  afterNextFrame(done: unknown): void;
}

interface ViewBounds {
  x: number;
  y: number;
  w: number;
  h: number;
  shown: boolean;
  className: string;
}

/* ---- Legacy custom plugin subclassing `View` with ES `#native` private field ---- */
const badgeTextProperty = new Property<NativeBadgePlugin, string>({
  name: 'badgeText',
  defaultValue: '',
});

class NativeBadgePlugin extends View {
  declare badgeText: string;
  #native: any;

  override createNativeView(): unknown {
    this.#native = new android.widget.TextView(this._context);
    this.#native.setTextSize(12);
    this.#native.setTextColor(android.graphics.Color.WHITE);
    this.#native.setGravity(android.view.Gravity.CENTER);
    return this.#native;
  }

  [badgeTextProperty.setNative](value: string): void {
    this.#native?.setText(value);
  }

  get textView(): any {
    return this.#native;
  }
}
badgeTextProperty.register(NativeBadgePlugin);

function measureBounds(nativeView: any): ViewBounds {
  const loc = (Array as unknown as { create(type: string, len: number): number[] }).create('int', 2);
  nativeView.getLocationOnScreen(loc);
  return {
    x: Number(loc[0]),
    y: Number(loc[1]),
    w: Number(nativeView.getWidth()),
    h: Number(nativeView.getHeight()),
    shown: Boolean(nativeView.isShown()),
    className: String(nativeView.getClass().getName()),
  };
}

function isMasonInitializedOnRuntime(runtime: any): boolean {
  try {
    if (typeof runtime.hasBackend === 'function') {
      // BACKEND_MASON = 2; when Mason is not bundled via SPI, MasonKit is absent from the APK.
      if (!runtime.hasBackend(2)) {
        return false;
      }
    }
    const field = runtime.getClass().getDeclaredField('masonInitialized');
    field.setAccessible(true);
    return Boolean(field.getBoolean(runtime));
  } catch {
    return false;
  }
}

function makeLabel(
  text: string,
  bg: string,
  opts?: {
    width?: number;
    height?: number;
    fontSize?: number;
    color?: string;
    marginLeft?: number;
    marginRight?: number;
    marginTop?: number;
    marginBottom?: number;
    verticalAlignment?: 'top' | 'middle' | 'center' | 'bottom' | 'stretch';
    horizontalAlignment?: 'left' | 'center' | 'right' | 'stretch';
  },
): Label {
  const lbl = new Label();
  lbl.text = text;
  lbl.backgroundColor = bg;
  lbl.color = opts?.color ?? '#ffffff';
  lbl.fontSize = opts?.fontSize ?? 11;
  lbl.textAlignment = 'center';
  if (opts?.width !== undefined) lbl.width = opts.width;
  if (opts?.height !== undefined) lbl.height = opts.height;
  if (opts?.marginLeft !== undefined) lbl.marginLeft = opts.marginLeft;
  if (opts?.marginRight !== undefined) lbl.marginRight = opts.marginRight;
  if (opts?.marginTop !== undefined) lbl.marginTop = opts.marginTop;
  if (opts?.marginBottom !== undefined) lbl.marginBottom = opts.marginBottom;
  if (opts?.verticalAlignment !== undefined) lbl.verticalAlignment = opts.verticalAlignment;
  if (opts?.horizontalAlignment !== undefined) lbl.horizontalAlignment = opts.horizontalAlignment;
  return lbl;
}

function bootstrap(): void {
  const runtime: Runtime = org.nativescript.experiment.NsAndroidRuntime.getInstance(
    com.tns.NativeScriptApplication.getInstance(),
  );

  // Zero-MasonKit path: install ONLY the Android context bridge, never `installNapiBindings()` or `createKernel()`.
  installNativeViewBridge(createAndroidNativeViewBridge(runtime));

  // Root: ContentView (NsContentView) -> ScrollView (android.widget.ScrollView) -> StackLayout (NsStackLayout)
  const root = new ContentView();
  root.backgroundColor = '#0f172a';
  root.padding = 8;

  const scrollView = new ScrollView();
  scrollView.scrollBarIndicatorVisible = false;

  const mainStack = new StackLayout();
  mainStack.orientation = 'vertical';
  mainStack.padding = 4;
  mainStack.backgroundColor = '#0f172a';

  const header = makeLabel('Zero-Mason Kotlin Layouts — Verifying...', '#1e293b', {
    height: 28,
    fontSize: 13,
    color: '#f8fafc',
    marginBottom: 4,
  });
  mainStack.addChild(header);

  /* ---- 1. StackLayout (vertical & horizontal with padding/margins) ---- */
  const stackV = new StackLayout();
  stackV.orientation = 'vertical';
  stackV.padding = 6;
  stackV.backgroundColor = '#1e293b';
  stackV.marginBottom = 6;

  const stackVHeader = makeLabel('1. StackLayout (V + H + pad/margin)', '#334155', {
    height: 20,
    fontSize: 10,
    color: '#e2e8f0',
    marginBottom: 4,
  });
  stackV.addChild(stackVHeader);

  const stackH = new StackLayout();
  stackH.orientation = 'horizontal';
  stackH.padding = 4;
  stackH.height = 40;
  stackH.backgroundColor = '#0f172a';

  const stackHBox1 = makeLabel('H1 80x28', '#2563eb', {
    width: 80,
    height: 28,
    fontSize: 10,
    marginLeft: 4,
    marginRight: 8,
    marginTop: 2,
    verticalAlignment: 'top',
  });
  const stackHBox2 = makeLabel('H2 110 stretch', '#0ea5e9', {
    width: 110,
    fontSize: 10,
    marginLeft: 4,
    marginRight: 4,
    marginTop: 2,
    marginBottom: 2,
    verticalAlignment: 'stretch',
  });
  stackH.addChild(stackHBox1);
  stackH.addChild(stackHBox2);
  stackV.addChild(stackH);
  mainStack.addChild(stackV);

  /* ---- 2. GridLayout (`rows="40, auto, *"`, `columns="80, *, 2*"` + rowSpan/colSpan) ---- */
  const grid = new GridLayout();
  grid.rows = '40, auto, *';
  grid.columns = '80, *, 2*';
  grid.height = 120;
  grid.backgroundColor = '#1e293b';
  grid.marginBottom = 6;

  const gridFixed = makeLabel('80x40', '#7c3aed', { fontSize: 10 });
  GridLayout.setRow(gridFixed, 0);
  GridLayout.setColumn(gridFixed, 0);

  const gridColSpan = makeLabel('2. Grid colSpan=2 (* + 2*)', '#6d28d9', { fontSize: 10 });
  GridLayout.setRow(gridColSpan, 0);
  GridLayout.setColumn(gridColSpan, 1);
  GridLayout.setColumnSpan(gridColSpan, 2);

  const gridRowSpan = makeLabel('rowSpan=2', '#9333ea', { fontSize: 10 });
  GridLayout.setRow(gridRowSpan, 1);
  GridLayout.setColumn(gridRowSpan, 0);
  GridLayout.setRowSpan(gridRowSpan, 2);

  const gridAuto = makeLabel('auto 26dp', '#db2777', { height: 26, fontSize: 10 });
  GridLayout.setRow(gridAuto, 1);
  GridLayout.setColumn(gridAuto, 1);

  const gridAuto2 = makeLabel('r1 c2', '#be185d', { fontSize: 10 });
  GridLayout.setRow(gridAuto2, 1);
  GridLayout.setColumn(gridAuto2, 2);

  const gridStar1 = makeLabel('1* col', '#0284c7', { fontSize: 10 });
  GridLayout.setRow(gridStar1, 2);
  GridLayout.setColumn(gridStar1, 1);

  const gridStar2 = makeLabel('2* col', '#0d9488', { fontSize: 10 });
  GridLayout.setRow(gridStar2, 2);
  GridLayout.setColumn(gridStar2, 2);

  grid.addChild(gridFixed);
  grid.addChild(gridColSpan);
  grid.addChild(gridRowSpan);
  grid.addChild(gridAuto);
  grid.addChild(gridAuto2);
  grid.addChild(gridStar1);
  grid.addChild(gridStar2);
  mainStack.addChild(grid);

  /* ---- 3. DockLayout (left, top, right, bottom + stretchLastChild=true) ---- */
  const dock = new DockLayout();
  dock.stretchLastChild = true;
  dock.height = 100;
  dock.backgroundColor = '#1e293b';
  dock.marginBottom = 6;

  const dockTop = makeLabel('3. Dock TOP (22dp)', '#b45309', { height: 22, fontSize: 10 });
  DockLayout.setDock(dockTop, 'top');

  const dockBottom = makeLabel('Dock BOTTOM (20dp)', '#92400e', { height: 20, fontSize: 10 });
  DockLayout.setDock(dockBottom, 'bottom');

  const dockLeft = makeLabel('LEFT 64', '#047857', { width: 64, fontSize: 10 });
  DockLayout.setDock(dockLeft, 'left');

  const dockRight = makeLabel('RIGHT 72', '#065f46', { width: 72, fontSize: 10 });
  DockLayout.setDock(dockRight, 'right');

  const dockCenter = makeLabel('CENTER (stretchLast)', '#059669', { fontSize: 10 });

  dock.addChild(dockTop);
  dock.addChild(dockBottom);
  dock.addChild(dockLeft);
  dock.addChild(dockRight);
  dock.addChild(dockCenter);
  mainStack.addChild(dock);

  /* ---- 4. WrapLayout (items wrap onto row 2 at exact expected Y offset) ---- */
  const wrap = new WrapLayout();
  wrap.orientation = 'horizontal';
  wrap.width = 240;
  wrap.horizontalAlignment = 'left';
  wrap.padding = 4;
  wrap.backgroundColor = '#1e293b';
  wrap.marginBottom = 6;

  const wrapColors = ['#e11d48', '#db2777', '#9333ea', '#2563eb', '#0284c7'];
  const wrapItems: Label[] = [];
  for (let i = 0; i < 5; i++) {
    const item = makeLabel(`4. W${i + 1}`, wrapColors[i]!, {
      width: 70,
      height: 24,
      fontSize: 10,
      marginRight: 4,
      marginBottom: 4,
    });
    wrapItems.push(item);
    wrap.addChild(item);
  }
  mainStack.addChild(wrap);

  /* ---- 5. AbsoluteLayout (exact left/top pixel coordinates) ---- */
  const abs = new AbsoluteLayout();
  abs.height = 60;
  abs.backgroundColor = '#1e293b';
  abs.marginBottom = 6;

  const absA = makeLabel('5. Abs (12, 8)', '#dc2626', { width: 110, height: 24, fontSize: 10 });
  AbsoluteLayout.setLeft(absA, 12);
  AbsoluteLayout.setTop(absA, 8);

  const absB = makeLabel('Abs (148, 28)', '#ea580c', { width: 120, height: 24, fontSize: 10 });
  AbsoluteLayout.setLeft(absB, 148);
  AbsoluteLayout.setTop(absB, 28);

  abs.addChild(absA);
  abs.addChild(absB);
  mainStack.addChild(abs);

  /* ---- 6. FlexboxLayout (justifyContent="space-between" + flexGrow 1:2) ---- */
  const flexSpaceBetween = new FlexboxLayout();
  flexSpaceBetween.flexDirection = 'row';
  flexSpaceBetween.justifyContent = 'space-between';
  flexSpaceBetween.alignItems = 'center';
  flexSpaceBetween.height = 36;
  flexSpaceBetween.padding = 4;
  flexSpaceBetween.backgroundColor = '#1e293b';
  flexSpaceBetween.marginBottom = 4;

  const flexSb1 = makeLabel('6a. SB-1', '#0891b2', { width: 70, height: 24, fontSize: 10 });
  const flexSb2 = makeLabel('SB-2', '#0284c7', { width: 70, height: 24, fontSize: 10 });
  const flexSb3 = makeLabel('SB-3', '#2563eb', { width: 70, height: 24, fontSize: 10 });
  flexSpaceBetween.addChild(flexSb1);
  flexSpaceBetween.addChild(flexSb2);
  flexSpaceBetween.addChild(flexSb3);
  mainStack.addChild(flexSpaceBetween);

  const flexGrowRow = new FlexboxLayout();
  flexGrowRow.flexDirection = 'row';
  flexGrowRow.alignItems = 'stretch';
  flexGrowRow.height = 36;
  flexGrowRow.padding = 4;
  flexGrowRow.backgroundColor = '#1e293b';
  flexGrowRow.marginBottom = 6;

  const flexFixed = makeLabel('6b. 60', '#4f46e5', { width: 60, fontSize: 10 });
  FlexboxLayout.setFlexGrow(flexFixed, 0);

  const flexGrow1 = makeLabel('grow:1', '#0891b2', { fontSize: 10 });
  FlexboxLayout.setFlexBasis(flexGrow1, 0);
  FlexboxLayout.setFlexGrow(flexGrow1, 1);

  const flexGrow2 = makeLabel('grow:2', '#0d9488', { fontSize: 10 });
  FlexboxLayout.setFlexBasis(flexGrow2, 0);
  FlexboxLayout.setFlexGrow(flexGrow2, 2);

  flexGrowRow.addChild(flexFixed);
  flexGrowRow.addChild(flexGrow1);
  flexGrowRow.addChild(flexGrow2);
  mainStack.addChild(flexGrowRow);

  /* ---- 7. ContentView + Standard Android Label/Button/ScrollView + #native Plugin ---- */
  const contentCard = new ContentView();
  contentCard.padding = 6;
  contentCard.backgroundColor = '#1e293b';

  const pluginStack = new StackLayout();
  pluginStack.orientation = 'vertical';

  const compatLabel = makeLabel('7. Compat Label + Button + ScrollView + #native', '#334155', {
    height: 24,
    fontSize: 10,
    color: '#f8fafc',
    marginBottom: 4,
  });

  const pluginView = new NativeBadgePlugin();
  pluginView.height = 28;
  pluginView.backgroundColor = '#0f766e';
  pluginView.marginBottom = 4;
  pluginView.badgeText = 'Legacy #native plugin TextView';

  const compatButton = new Button();
  compatButton.text = 'Compat Android Button (Tap)';
  compatButton.color = '#ffffff';
  compatButton.fontSize = 11;
  compatButton.height = 40;
  compatButton.backgroundColor = '#2563eb';

  pluginStack.addChild(compatLabel);
  pluginStack.addChild(pluginView);
  pluginStack.addChild(compatButton);
  contentCard.content = pluginStack;
  mainStack.addChild(contentCard);

  scrollView.content = mainStack;
  root.content = scrollView;

  // Boot pure zero-Mason Android legacy root!
  mountAndroidLegacyRoot(root, runtime);

  // Wire interactive tap handler on the standard Android Button
  let taps = 0;
  compatButton.android?.setOnClickListener?.(
    new android.view.View.OnClickListener({
      onClick() {
        taps++;
        pluginView.badgeText = `Legacy #native plugin tapped ${taps}x`;
        log(`TAP ${JSON.stringify({ taps, text: String(pluginView.textView.getText()) })}`);
      },
    }),
  );

  // Verify exact pixel bounds on screen after next layout/draw frame
  runtime.afterNextFrame(
    new java.lang.Runnable({
      run() {
        const d = runtime.getDensity() || 1;
        const px = (dp: number) => Math.round(dp * d);
        const tol = 2;
        const mismatches: string[] = [];

        const check = (name: string, cond: boolean, detail?: string) => {
          if (!cond) {
            mismatches.push(detail ? `${name}: ${detail}` : name);
          }
        };
        const near = (name: string, actual: number, expected: number, tolerance = tol) => {
          if (Math.abs(actual - expected) > tolerance) {
            mismatches.push(`${name}: expected=${expected} actual=${actual} (tol=${tolerance})`);
          }
        };

        const bRoot = measureBounds(root.nativeViewProtected);
        const bScroll = measureBounds(scrollView.nativeViewProtected);
        const bMain = measureBounds(mainStack.nativeViewProtected);

        // 0. Zero-MasonKit & class identity checks
        const masonInitialized = isMasonInitializedOnRuntime(runtime);
        check('zeroMason.masonInitialized', masonInitialized === false, `masonInitialized=${masonInitialized}`);
        check('zeroMason.rootNodeId', root.nodeId === 0, `nodeId=${root.nodeId}`);
        check('zeroMason.rootKernelHost', root.kernelHost === null, `kernelHost=${String(root.kernelHost)}`);
        check('zeroMason.contextIsActivity', pluginView._context instanceof android.app.Activity, 'context is not Activity');

        // ContentView + ScrollView
        check('contentView.root.class', bRoot.className === 'org.nativescript.experiment.NsContentView', bRoot.className);
        check(
          'scrollView.class',
          scrollView.nativeViewProtected instanceof android.widget.ScrollView &&
            (bScroll.className === 'android.widget.ScrollView' ||
              bScroll.className === 'org.nativescript.experiment.NsVerticalScrollView'),
          bScroll.className,
        );
        check('contentView.root.shown', bRoot.shown && bRoot.w > 0 && bRoot.h > 0, JSON.stringify(bRoot));
        check('scrollView.shown', bScroll.shown, JSON.stringify(bScroll));
        near('scrollView.x', bScroll.x, bRoot.x + px(8));
        near('scrollView.y', bScroll.y, bRoot.y + px(8));
        near('scrollView.w', bScroll.w, bRoot.w - 2 * px(8));
        near('scrollView.h', bScroll.h, bRoot.h - 2 * px(8));

        const contentW = bMain.w - 2 * px(4);

        // 1. StackLayout (V & H + padding + margins)
        const bStackV = measureBounds(stackV.nativeViewProtected);
        const bStackVHeader = measureBounds(stackVHeader.nativeViewProtected);
        const bStackH = measureBounds(stackH.nativeViewProtected);
        const bStackH1 = measureBounds(stackHBox1.nativeViewProtected);
        const bStackH2 = measureBounds(stackHBox2.nativeViewProtected);

        check('stackV.class', bStackV.className === 'org.nativescript.experiment.NsStackLayout', bStackV.className);
        check('stackH.class', bStackH.className === 'org.nativescript.experiment.NsStackLayout', bStackH.className);
        check('stack.shown', bStackV.shown && bStackVHeader.shown && bStackH.shown && bStackH1.shown && bStackH2.shown);
        near('stackV.w', bStackV.w, contentW);
        near('stackVHeader.x', bStackVHeader.x, bStackV.x + px(6));
        near('stackVHeader.y', bStackVHeader.y, bStackV.y + px(6));
        near('stackVHeader.w', bStackVHeader.w, bStackV.w - 2 * px(6));
        near('stackVHeader.h', bStackVHeader.h, px(20));
        near('stackH.x', bStackH.x, bStackV.x + px(6));
        near('stackH.y', bStackH.y, bStackVHeader.y + bStackVHeader.h + px(4));
        near('stackH.w', bStackH.w, bStackV.w - 2 * px(6));
        near('stackH.h', bStackH.h, px(40));
        near('stackH1.x', bStackH1.x, bStackH.x + px(4) + px(4));
        near('stackH1.y', bStackH1.y, bStackH.y + px(4) + px(2));
        near('stackH1.w', bStackH1.w, px(80));
        near('stackH1.h', bStackH1.h, px(28));
        near('stackH2.x', bStackH2.x, bStackH1.x + bStackH1.w + px(8) + px(4));
        near('stackH2.y', bStackH2.y, bStackH.y + px(4) + px(2));
        near('stackH2.w', bStackH2.w, px(110));
        near('stackH2.h', bStackH2.h, bStackH.h - 2 * px(4) - 2 * px(2));

        // 2. GridLayout (rows="40, auto, *", columns="80, *, 2*" + rowSpan/colSpan)
        const bGrid = measureBounds(grid.nativeViewProtected);
        const bGridFixed = measureBounds(gridFixed.nativeViewProtected);
        const bGridColSpan = measureBounds(gridColSpan.nativeViewProtected);
        const bGridRowSpan = measureBounds(gridRowSpan.nativeViewProtected);
        const bGridAuto = measureBounds(gridAuto.nativeViewProtected);
        const bGridStar1 = measureBounds(gridStar1.nativeViewProtected);
        const bGridStar2 = measureBounds(gridStar2.nativeViewProtected);

        const gridCol0W = px(80);
        const gridStarSpaceW = bGrid.w - gridCol0W;
        const gridStar1ExpectedW = Math.round(gridStarSpaceW / 3);
        const gridStar2ExpectedW = gridStarSpaceW - gridStar1ExpectedW;
        const gridRow0H = px(40);
        const gridRow1H = px(26);
        const gridRow2H = bGrid.h - gridRow0H - gridRow1H;

        check('grid.class', bGrid.className === 'org.nativescript.experiment.NsGridLayout', bGrid.className);
        check(
          'grid.shown',
          bGrid.shown &&
            bGridFixed.shown &&
            bGridColSpan.shown &&
            bGridRowSpan.shown &&
            bGridAuto.shown &&
            bGridStar1.shown &&
            bGridStar2.shown,
        );
        near('grid.w', bGrid.w, contentW);
        near('grid.h', bGrid.h, px(120));
        near('gridFixed.x', bGridFixed.x, bGrid.x);
        near('gridFixed.y', bGridFixed.y, bGrid.y);
        near('gridFixed.w', bGridFixed.w, gridCol0W);
        near('gridFixed.h', bGridFixed.h, gridRow0H);
        near('gridColSpan.x', bGridColSpan.x, bGrid.x + gridCol0W);
        near('gridColSpan.y', bGridColSpan.y, bGrid.y);
        near('gridColSpan.w', bGridColSpan.w, gridStarSpaceW);
        near('gridColSpan.h', bGridColSpan.h, gridRow0H);
        near('gridAuto.x', bGridAuto.x, bGrid.x + gridCol0W);
        near('gridAuto.y', bGridAuto.y, bGrid.y + gridRow0H);
        near('gridAuto.w', bGridAuto.w, gridStar1ExpectedW);
        near('gridAuto.h', bGridAuto.h, gridRow1H);
        near('gridRowSpan.x', bGridRowSpan.x, bGrid.x);
        near('gridRowSpan.y', bGridRowSpan.y, bGrid.y + gridRow0H);
        near('gridRowSpan.w', bGridRowSpan.w, gridCol0W);
        near('gridRowSpan.h', bGridRowSpan.h, gridRow1H + gridRow2H);
        near('gridStar1.x', bGridStar1.x, bGrid.x + gridCol0W);
        near('gridStar1.y', bGridStar1.y, bGrid.y + gridRow0H + gridRow1H);
        near('gridStar1.w', bGridStar1.w, gridStar1ExpectedW);
        near('gridStar1.h', bGridStar1.h, gridRow2H);
        near('gridStar2.x', bGridStar2.x, bGridStar1.x + bGridStar1.w);
        near('gridStar2.y', bGridStar2.y, bGridStar1.y);
        near('gridStar2.w', bGridStar2.w, gridStar2ExpectedW);
        near('gridStar2.h', bGridStar2.h, gridRow2H);
        near('grid.starRatio1to2', bGridStar2.w, bGridStar1.w * 2, 2);

        // 3. DockLayout (left, top, right, bottom + stretchLastChild=true)
        const bDock = measureBounds(dock.nativeViewProtected);
        const bDockTop = measureBounds(dockTop.nativeViewProtected);
        const bDockBottom = measureBounds(dockBottom.nativeViewProtected);
        const bDockLeft = measureBounds(dockLeft.nativeViewProtected);
        const bDockRight = measureBounds(dockRight.nativeViewProtected);
        const bDockCenter = measureBounds(dockCenter.nativeViewProtected);

        const dockCenterExpectedW = bDock.w - px(64) - px(72);
        const dockCenterExpectedH = bDock.h - px(22) - px(20);

        check('dock.class', bDock.className === 'org.nativescript.experiment.NsDockLayout', bDock.className);
        check(
          'dock.shown',
          bDock.shown && bDockTop.shown && bDockBottom.shown && bDockLeft.shown && bDockRight.shown && bDockCenter.shown,
        );
        near('dock.w', bDock.w, contentW);
        near('dock.h', bDock.h, px(100));
        near('dockTop.x', bDockTop.x, bDock.x);
        near('dockTop.y', bDockTop.y, bDock.y);
        near('dockTop.w', bDockTop.w, bDock.w);
        near('dockTop.h', bDockTop.h, px(22));
        near('dockBottom.x', bDockBottom.x, bDock.x);
        near('dockBottom.y', bDockBottom.y, bDock.y + bDock.h - px(20));
        near('dockBottom.w', bDockBottom.w, bDock.w);
        near('dockBottom.h', bDockBottom.h, px(20));
        near('dockLeft.x', bDockLeft.x, bDock.x);
        near('dockLeft.y', bDockLeft.y, bDock.y + px(22));
        near('dockLeft.w', bDockLeft.w, px(64));
        near('dockLeft.h', bDockLeft.h, dockCenterExpectedH);
        near('dockRight.x', bDockRight.x, bDock.x + bDock.w - px(72));
        near('dockRight.y', bDockRight.y, bDock.y + px(22));
        near('dockRight.w', bDockRight.w, px(72));
        near('dockRight.h', bDockRight.h, dockCenterExpectedH);
        near('dockCenter.x', bDockCenter.x, bDock.x + px(64));
        near('dockCenter.y', bDockCenter.y, bDock.y + px(22));
        near('dockCenter.w', bDockCenter.w, dockCenterExpectedW);
        near('dockCenter.h', bDockCenter.h, dockCenterExpectedH);

        // 4. WrapLayout (row 2 wrap at exact Y offset)
        const bWrap = measureBounds(wrap.nativeViewProtected);
        const bWrapItems = wrapItems.map((it) => measureBounds(it.nativeViewProtected));
        const wrapSlotW = px(70) + px(4);
        const wrapSlotH = px(24) + px(4);

        check('wrap.class', bWrap.className === 'org.nativescript.experiment.NsWrapLayout', bWrap.className);
        check('wrap.shown', bWrap.shown && bWrapItems.every((b) => b.shown));
        near('wrap.w', bWrap.w, px(240));
        near('wrap.h', bWrap.h, 2 * px(4) + 2 * wrapSlotH);
        near('wrap0.x', bWrapItems[0]!.x, bWrap.x + px(4));
        near('wrap0.y', bWrapItems[0]!.y, bWrap.y + px(4));
        near('wrap1.x', bWrapItems[1]!.x, bWrapItems[0]!.x + wrapSlotW);
        near('wrap1.y', bWrapItems[1]!.y, bWrapItems[0]!.y);
        near('wrap2.x', bWrapItems[2]!.x, bWrapItems[1]!.x + wrapSlotW);
        near('wrap2.y', bWrapItems[2]!.y, bWrapItems[0]!.y);
        // Item 3 wraps to row 2 at exact expected Y offset
        near('wrap3.x', bWrapItems[3]!.x, bWrap.x + px(4));
        near('wrap3.y', bWrapItems[3]!.y, bWrap.y + px(4) + wrapSlotH);
        near('wrap4.x', bWrapItems[4]!.x, bWrapItems[3]!.x + wrapSlotW);
        near('wrap4.y', bWrapItems[4]!.y, bWrapItems[3]!.y);

        // 5. AbsoluteLayout (exact left/top coordinates)
        const bAbs = measureBounds(abs.nativeViewProtected);
        const bAbsA = measureBounds(absA.nativeViewProtected);
        const bAbsB = measureBounds(absB.nativeViewProtected);

        check('abs.class', bAbs.className === 'org.nativescript.experiment.NsAbsoluteLayout', bAbs.className);
        check('abs.shown', bAbs.shown && bAbsA.shown && bAbsB.shown);
        near('abs.h', bAbs.h, px(60));
        near('absA.x', bAbsA.x, bAbs.x + px(12));
        near('absA.y', bAbsA.y, bAbs.y + px(8));
        near('absA.w', bAbsA.w, px(110));
        near('absA.h', bAbsA.h, px(24));
        near('absB.x', bAbsB.x, bAbs.x + px(148));
        near('absB.y', bAbsB.y, bAbs.y + px(28));
        near('absB.w', bAbsB.w, px(120));
        near('absB.h', bAbsB.h, px(24));

        // 6. FlexboxLayout (justifyContent="space-between" + flexGrow 1:2)
        const bFlexSb = measureBounds(flexSpaceBetween.nativeViewProtected);
        const bFlexSb1 = measureBounds(flexSb1.nativeViewProtected);
        const bFlexSb2 = measureBounds(flexSb2.nativeViewProtected);
        const bFlexSb3 = measureBounds(flexSb3.nativeViewProtected);
        const sbInnerW = bFlexSb.w - 2 * px(4);
        const sbInnerH = bFlexSb.h - 2 * px(4);
        const sbGap = (sbInnerW - 3 * px(70)) / 2;

        check('flexSb.class', bFlexSb.className === 'org.nativescript.experiment.NsFlexboxLayout', bFlexSb.className);
        check('flexSb.shown', bFlexSb.shown && bFlexSb1.shown && bFlexSb2.shown && bFlexSb3.shown);
        near('flexSb1.x', bFlexSb1.x, bFlexSb.x + px(4));
        near('flexSb2.x', bFlexSb2.x, bFlexSb.x + px(4) + Math.round(px(70) + sbGap));
        near('flexSb3.x', bFlexSb3.x, bFlexSb.x + bFlexSb.w - px(4) - px(70));
        near(
          'flexSb.equalGaps',
          bFlexSb2.x - (bFlexSb1.x + bFlexSb1.w),
          bFlexSb3.x - (bFlexSb2.x + bFlexSb2.w),
          2,
        );
        near('flexSb1.yCenter', bFlexSb1.y, bFlexSb.y + px(4) + Math.floor((sbInnerH - px(24)) / 2));

        const bFlexGrow = measureBounds(flexGrowRow.nativeViewProtected);
        const bFlexFixed = measureBounds(flexFixed.nativeViewProtected);
        const bFlexGrow1 = measureBounds(flexGrow1.nativeViewProtected);
        const bFlexGrow2 = measureBounds(flexGrow2.nativeViewProtected);
        const fgInnerW = bFlexGrow.w - 2 * px(4);
        const fgInnerH = bFlexGrow.h - 2 * px(4);
        const fgRem = fgInnerW - px(60);
        const fg1ExpectedW = Math.round(fgRem / 3);
        const fg2ExpectedW = fgRem - fg1ExpectedW;

        check('flexGrow.class', bFlexGrow.className === 'org.nativescript.experiment.NsFlexboxLayout', bFlexGrow.className);
        check('flexGrow.shown', bFlexGrow.shown && bFlexFixed.shown && bFlexGrow1.shown && bFlexGrow2.shown);
        near('flexFixed.w', bFlexFixed.w, px(60));
        near('flexGrow1.x', bFlexGrow1.x, bFlexFixed.x + bFlexFixed.w);
        near('flexGrow1.w', bFlexGrow1.w, fg1ExpectedW);
        near('flexGrow2.x', bFlexGrow2.x, bFlexGrow1.x + bFlexGrow1.w);
        near('flexGrow2.w', bFlexGrow2.w, fg2ExpectedW);
        near('flexGrow.ratio1to2', bFlexGrow2.w, bFlexGrow1.w * 2, 2);
        near('flexGrow1.hStretch', bFlexGrow1.h, fgInnerH);
        near('flexGrow2.hStretch', bFlexGrow2.h, fgInnerH);

        // 7. ContentView card + standard Android Label/Button + legacy #native plugin
        const bCard = measureBounds(contentCard.nativeViewProtected);
        const bCompatLabel = measureBounds(compatLabel.nativeViewProtected);
        const bPlugin = measureBounds(pluginView.textView);
        const bButton = measureBounds(compatButton.nativeViewProtected);
        const cardInnerW = bCard.w - 2 * px(6);

        check('contentCard.class', bCard.className === 'org.nativescript.experiment.NsContentView', bCard.className);
        check('compatLabel.class', bCompatLabel.className === 'android.widget.TextView', bCompatLabel.className);
        check('plugin.class', bPlugin.className === 'android.widget.TextView', bPlugin.className);
        check('compatButton.class', bButton.className === 'android.widget.Button', bButton.className);
        check('widgets.shown', bCard.shown && bCompatLabel.shown && bPlugin.shown && bButton.shown);
        near('compatLabel.w', bCompatLabel.w, cardInnerW);
        near('compatLabel.h', bCompatLabel.h, px(24));
        near('plugin.w', bPlugin.w, cardInnerW);
        near('plugin.h', bPlugin.h, px(28));
        near('compatButton.w', bButton.w, cardInnerW);
        near('compatButton.h', bButton.h, px(40));
        const pluginText = String(pluginView.textView.getText());
        check(
          'plugin.text',
          pluginText === 'Legacy #native plugin TextView',
          `got="${pluginText}"`,
        );

        // Ensure zero MasonKit view classes anywhere in checked hierarchy
        const allClassNames = [
          bRoot.className,
          bScroll.className,
          bMain.className,
          bStackV.className,
          bStackH.className,
          bGrid.className,
          bDock.className,
          bWrap.className,
          bAbs.className,
          bFlexSb.className,
          bFlexGrow.className,
          bCard.className,
          bCompatLabel.className,
          bPlugin.className,
          bButton.className,
        ];
        const masonClasses = allClassNames.filter((c) => c.toLowerCase().includes('mason'));
        check('zeroMason.noMasonViews', masonClasses.length === 0, JSON.stringify(masonClasses));

        const ok = mismatches.length === 0;
        header.text = ok
          ? 'PASS — 7/7 Zero-Mason Kotlin Layouts Verified'
          : `FAIL — ${mismatches.length} mismatch(es)`;
        header.backgroundColor = ok ? '#15803d' : '#b91c1c';

        const compact = (b: ViewBounds) => ({ x: b.x, y: b.y, w: b.w, h: b.h, shown: b.shown });

        const summary = {
          density: d,
          masonInitialized,
          rootNodeId: root.nodeId,
          contextIsActivity: pluginView._context instanceof android.app.Activity,
          classes: {
            contentViewRoot: bRoot.className,
            scrollView: bScroll.className,
            stackV: bStackV.className,
            stackH: bStackH.className,
            grid: bGrid.className,
            dock: bDock.className,
            wrap: bWrap.className,
            abs: bAbs.className,
            flexSb: bFlexSb.className,
            flexGrow: bFlexGrow.className,
            contentCard: bCard.className,
            label: bCompatLabel.className,
            plugin: bPlugin.className,
            button: bButton.className,
          },
          contentViewRoot: compact(bRoot),
          scrollView: compact(bScroll),
          stack: {
            stackV: compact(bStackV),
            header: compact(bStackVHeader),
            stackH: compact(bStackH),
            h1: compact(bStackH1),
            h2: compact(bStackH2),
          },
          grid: {
            grid: compact(bGrid),
            fixed: compact(bGridFixed),
            colSpan: compact(bGridColSpan),
            rowSpan: compact(bGridRowSpan),
            autoRow: compact(bGridAuto),
            star1: compact(bGridStar1),
            star2: compact(bGridStar2),
          },
          dock: {
            dock: compact(bDock),
            top: compact(bDockTop),
            bottom: compact(bDockBottom),
            left: compact(bDockLeft),
            right: compact(bDockRight),
            center: compact(bDockCenter),
          },
          wrap: {
            wrap: compact(bWrap),
            row1Item0: compact(bWrapItems[0]!),
            row1Item2: compact(bWrapItems[2]!),
            row2Item3: compact(bWrapItems[3]!),
            row2Item4: compact(bWrapItems[4]!),
          },
          absolute: { abs: compact(bAbs), a: compact(bAbsA), b: compact(bAbsB) },
          flexbox: {
            spaceBetween: {
              container: compact(bFlexSb),
              sb1: compact(bFlexSb1),
              sb2: compact(bFlexSb2),
              sb3: compact(bFlexSb3),
            },
            grow: {
              container: compact(bFlexGrow),
              fixed: compact(bFlexFixed),
              grow1: compact(bFlexGrow1),
              grow2: compact(bFlexGrow2),
            },
          },
          widgets: {
            contentCard: compact(bCard),
            label: compact(bCompatLabel),
            plugin: compact(bPlugin),
            pluginText,
            button: compact(bButton),
          },
          mismatchCount: mismatches.length,
          mismatches,
        };

        log(`LAYOUT_RESULT ${JSON.stringify(summary)}`);
        log(ok ? 'PASS' : `FAIL ${JSON.stringify(mismatches)}`);

        // Run Wave 12 zero-opcode Dynamic Wire Registry E2E verification, then live Animation Engine verification
        runDynamicWireVerify(runtime, pluginStack.nativeViewProtected, () => {
          void runAnimationEngineVerify(runtime, mainStack, pluginStack.nativeViewProtected);
        });
      },
    }),
  );
}

bootstrap();
