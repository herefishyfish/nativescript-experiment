#!/usr/bin/env node
/**
 * Live WSLg / Native Linux E2E test exercising the compiled C++17 GTK4 real platform-view
 * addon (`packages/hosts/linux/build/ns_linux_host.node`) through `@ns-experiment/host-linux`.
 *
 * Proves genuine GTK4 `GtkWidget*` classes (`GtkFixed`, `GtkLabel`, `GtkButton`, `GtkEntry`,
 * `GtkTextView`, `GtkSwitch`, `GtkScale`, `GtkProgressBar`, `GtkSpinner`, `GtkScrolledWindow`,
 * `GtkPicture`), Rust `ns-mason-core` v2 layout + view flattening, real GTK4 signal delivery,
 * and GTK4 `GtkWidgetPaintable` + `GskRenderer` screenshot capture.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LinuxWidgetOpcode,
  createLinuxDesktopRuntime,
  createLinuxPlatformDriver,
  installMasonLinuxBatchGlobal,
  isLinuxNativeHostAvailable,
  isMasonLinuxBatchAvailable,
  mountLinuxCompatRoot,
} from '../dist/index.js';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  AnimControlOp,
  AnimCurveKind,
  AnimFlag,
  AnimKind,
  AnimTrackProp,
  setDynamicPropF32,
  setDynamicPropI32,
  setDynamicPropJson,
  setDynamicPropStr,
} from '@ns-experiment/kernel';
import { registerDesktopApplicationHost } from '@ns-experiment/host/desktop';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

class MockCompatNode {
  constructor(typeName, opcode, props = {}) {
    this.typeName = typeName;
    this._standardSabOpcode = opcode;
    this._children = [];
    this._listeners = new Map();
    Object.assign(this, props);
  }
  addChild(child) {
    this._children.push(child);
    return child;
  }
  on(ev, fn) {
    if (!this._listeners.has(ev)) this._listeners.set(ev, []);
    this._listeners.get(ev).push(fn);
  }
  hasListeners(ev) {
    return (this._listeners.get(ev)?.length ?? 0) > 0;
  }
  notify(data) {
    const fns = this._listeners.get(data.eventName) ?? [];
    for (const fn of fns) fn(data);
  }
}

async function main() {
  assert.equal(process.platform, 'linux', 'native-linux-e2e.mjs must run on Linux/WSL');
  assert.equal(isLinuxNativeHostAvailable(), true, 'ns_linux_host.node must exist');

  // 1x1 blue PNG data URI decoded via GdkTexture into real GtkPicture
  const samplePngDataUri =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const events = {
    taps: 0,
    lastText: '',
    lastChecked: false,
    lastSlider: 0,
    lastScrollY: 0,
  };

  // Build a scene using all 8 layout containers + all real GTK4 interactive widgets
  const root = new MockCompatNode('GridLayout', LinuxWidgetOpcode.GRID_LAYOUT, {
    rows: 'auto, *, auto',
    columns: '280, *',
    backgroundColor: '#1E1E24',
    paddingTop: 16,
    paddingRight: 16,
    paddingBottom: 16,
    paddingLeft: 16,
    rowGap: 12,
    columnGap: 14,
  });

  // Row 0: Header DockLayout spanning 2 columns
  const header = root.addChild(
    new MockCompatNode('DockLayout', LinuxWidgetOpcode.DOCK_LAYOUT, {
      row: 0,
      col: 0,
      colSpan: 2,
      height: 52,
      backgroundColor: '#2A2A32',
      borderTopLeftRadius: 10,
      borderTopWidth: 1,
      borderTopColor: '#3C3C48',
      paddingTop: 10,
      paddingBottom: 10,
      paddingLeft: 16,
      paddingRight: 16,
      stretchLastChild: true,
    }),
  );
  header.addChild(
    new MockCompatNode('Image', LinuxWidgetOpcode.STD_IMAGE, {
      dock: 'left',
      width: 28,
      height: 28,
      marginRight: 12,
      src: samplePngDataUri,
      stretch: 'fill',
      borderTopLeftRadius: 6,
    }),
  );
  header.addChild(
    new MockCompatNode('ActivityIndicator', LinuxWidgetOpcode.STD_ACTIVITY_INDICATOR, {
      dock: 'right',
      width: 24,
      height: 24,
      busy: true,
      color: '#3584E4',
    }),
  );
  header.addChild(
    new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
      text: 'NativeScript Next — Real GTK4 Platform Views Host',
      fontSize: 18,
      fontWeight: 'bold',
      color: '#F6F5F4',
      verticalAlignment: 'center',
    }),
  );

  // Row 1 Col 0: Left sidebar StackLayout with real interactive GTK4 controls
  const sidebar = root.addChild(
    new MockCompatNode('StackLayout', LinuxWidgetOpcode.STACK_LAYOUT, {
      row: 1,
      col: 0,
      orientation: 'vertical',
      backgroundColor: '#26262E',
      borderTopLeftRadius: 10,
      borderTopWidth: 1,
      borderTopColor: '#3A3A44',
      paddingTop: 14,
      paddingRight: 14,
      paddingBottom: 14,
      paddingLeft: 14,
      gap: 12,
    }),
  );

  const counterLabel = sidebar.addChild(
    new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
      text: 'Clicks: 0',
      fontSize: 15,
      fontWeight: '600',
      color: '#99C1F1',
    }),
  );

  const tapBtn = sidebar.addChild(
    new MockCompatNode('Button', LinuxWidgetOpcode.STD_BUTTON, {
      text: 'Increment Counter',
      height: 38,
      backgroundColor: '#3584E4',
      color: '#FFFFFF',
      borderTopLeftRadius: 8,
      fontSize: 14,
      fontWeight: '600',
    }),
  );
  tapBtn.on('tap', () => {
    events.taps++;
    counterLabel.text = `Clicks: ${events.taps}`;
  });

  const inputField = sidebar.addChild(
    new MockCompatNode('TextField', LinuxWidgetOpcode.TEXT_FIELD, {
      text: '',
      hint: 'Type here...',
      height: 38,
      borderTopLeftRadius: 6,
      fontSize: 14,
    }),
  );
  inputField.on('textChange', (ev) => {
    events.lastText = ev.value;
  });

  // Flexbox row for Switch (layout-only container — flattened by ns-mason-core!)
  const switchRow = sidebar.addChild(
    new MockCompatNode('FlexboxLayout', LinuxWidgetOpcode.FLEXBOX_LAYOUT, {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      height: 32,
    }),
  );
  switchRow.addChild(
    new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
      text: 'Adwaita GtkSwitch',
      fontSize: 14,
      color: '#E5E7EB',
    }),
  );
  const toggleSwitch = switchRow.addChild(
    new MockCompatNode('Switch', LinuxWidgetOpcode.STD_SWITCH, {
      checked: false,
      color: '#3584E4',
    }),
  );
  toggleSwitch.on('checkedChange', (ev) => {
    events.lastChecked = Boolean(ev.value);
  });

  const slider = sidebar.addChild(
    new MockCompatNode('Slider', LinuxWidgetOpcode.STD_SLIDER, {
      minValue: 0,
      maxValue: 100,
      value: 25,
      color: '#3584E4',
    }),
  );
  slider.on('valueChange', (ev) => {
    events.lastSlider = Number(ev.value);
    progress.value = events.lastSlider;
  });

  const progress = sidebar.addChild(
    new MockCompatNode('Progress', LinuxWidgetOpcode.STD_PROGRESS, {
      value: 25,
      maxValue: 100,
      color: '#33D17A',
      backgroundColor: '#3A3A46',
      height: 12,
    }),
  );

  // ContentView wrapping an AbsoluteLayout with a badge
  const absCard = sidebar.addChild(
    new MockCompatNode('ContentView', LinuxWidgetOpcode.CONTENT_VIEW, {
      height: 84,
      backgroundColor: '#1E1E24',
      borderTopLeftRadius: 8,
      borderTopWidth: 1,
      borderTopColor: '#383844',
      clipToBounds: true,
    }),
  );
  const absContainer = new MockCompatNode('AbsoluteLayout', LinuxWidgetOpcode.ABSOLUTE_LAYOUT, {});
  absCard.content = absContainer;
  const badge = absContainer.addChild(
    new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
      left: 24,
      top: 24,
      width: 180,
      height: 32,
      text: 'Native GtkLabel Badge',
      textAlignment: 'center',
      backgroundColor: '#9141AC',
      color: '#FFFFFF',
      borderTopLeftRadius: 6,
    }),
  );

  // Row 1 Col 1: GtkScrolledWindow containing a WrapLayout + tall list of cards
  const scrollView = root.addChild(
    new MockCompatNode('ScrollView', LinuxWidgetOpcode.SCROLL_VIEW, {
      row: 1,
      col: 1,
      backgroundColor: '#24242C',
      borderTopLeftRadius: 10,
      borderTopWidth: 1,
      borderTopColor: '#3A3A44',
      paddingTop: 12,
      paddingRight: 16,
      paddingBottom: 12,
      paddingLeft: 12,
    }),
  );
  scrollView.on('scroll', (ev) => {
    events.lastScrollY = ev.scrollY;
  });

  const scrollInner = new MockCompatNode('StackLayout', LinuxWidgetOpcode.STACK_LAYOUT, {
    orientation: 'vertical',
    gap: 10,
  });
  scrollView.content = scrollInner;

  const wrap = scrollInner.addChild(
    new MockCompatNode('WrapLayout', LinuxWidgetOpcode.WRAP_LAYOUT, {
      orientation: 'horizontal',
      gap: 8,
      itemWidth: 112,
      itemHeight: 34,
    }),
  );
  for (const tag of ['GTK 4.14', 'GtkButton', 'GtkEntry', 'GtkSwitch', 'Mason', 'WSLg Native']) {
    wrap.addChild(
      new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
        text: tag,
        textAlignment: 'center',
        backgroundColor: '#32323E',
        color: '#99C1F1',
        borderTopLeftRadius: 16,
        fontSize: 12,
        fontWeight: '600',
      }),
    );
  }

  for (let i = 1; i <= 12; i++) {
    const card = scrollInner.addChild(
      new MockCompatNode('StackLayout', LinuxWidgetOpcode.STACK_LAYOUT, {
        orientation: 'vertical',
        backgroundColor: '#2D2D38',
        borderTopLeftRadius: 8,
        paddingTop: 10,
        paddingBottom: 10,
        paddingLeft: 12,
        paddingRight: 12,
        gap: 4,
      }),
    );
    card.addChild(
      new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
        text: `Feed Item #${i} — Real GTK4 Platform Widget`,
        fontSize: 14,
        fontWeight: 'bold',
        color: '#F6F5F4',
      }),
    );
    card.addChild(
      new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
        text: 'Laid out by Rust ns-mason-core v2 onto real GtkFixed/GtkLabel/GtkScrolledWindow.',
        fontSize: 12,
        color: '#A1A1AA',
        textWrap: true,
      }),
    );
  }

  // Row 2: Footer status bar
  const footer = root.addChild(
    new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
      row: 2,
      col: 0,
      colSpan: 2,
      text: 'Status: Ready',
      fontSize: 12,
      color: '#9A9996',
    }),
  );

  // Mount live under WSLg!
  const app = mountLinuxCompatRoot(root, {
    title: 'NativeScript Linux Host E2E (Real GTK4)',
    width: 960,
    height: 640,
    minWidth: 840,
    minHeight: 540,
    darkMode: true,
    backgroundColor: '#1E1E24',
    hidden: false,
  });

  try {
    await app.waitFrames(3);

    const stats0 = app.getStats();
    assert.ok(stats0.nodeCount >= 30, `Expected >=30 nodes, got ${stats0.nodeCount}`);
    assert.ok(stats0.frameCount >= 1, `Expected frameCount>=1, got ${stats0.frameCount}`);
    assert.ok(stats0.totalCommandsFlushed > 50, `Expected >50 SAB cmds, got ${stats0.totalCommandsFlushed}`);
    assert.ok(
      stats0.displayBackend === 'wayland' || stats0.displayBackend === 'x11',
      `Expected live WSLg display backend (wayland/x11), got ${stats0.displayBackend}`,
    );

    // Inspect EVERY allocated GTK4 widget class via G_OBJECT_TYPE_NAME(widget)!
    const detectedClasses = new Set();
    let flattenedCount = 0;
    for (let id = 1; id <= stats0.nodeCount + 5; id++) {
      const cls = app.runtime.getNativeViewClass(id);
      if (cls) {
        detectedClasses.add(cls);
      } else if (id <= stats0.nodeCount) {
        flattenedCount++;
      }
    }
    for (const requiredClass of [
      'GtkFixed',
      'GtkLabel',
      'GtkButton',
      'GtkEntry',
      'GtkSwitch',
      'GtkScale',
      'GtkProgressBar',
      'GtkSpinner',
      'GtkScrolledWindow',
      'GtkPicture',
    ]) {
      assert.ok(
        detectedClasses.has(requiredClass),
        `Expected real GTK4 class ${requiredClass}, got [${[...detectedClasses].join(', ')}]`,
      );
    }
    assert.ok(flattenedCount >= 1, `Expected >=1 layout-only flattened container, got ${flattenedCount}`);

    // Verify GTK4 PangoContext measureText
    const mShort = app.runtime.measureText('Hi', 14);
    const mLong = app.runtime.measureText('Hello NativeScript Linux Real GTK4 Widgets', 14);
    const mLarge = app.runtime.measureText('Hi', 28);
    assert.ok(mLong.width > mShort.width * 3, `Expected longer text wider: ${mLong.width} vs ${mShort.width}`);
    assert.ok(mLarge.height > mShort.height * 1.5, `Expected 28px taller than 14px: ${mLarge.height} vs ${mShort.height}`);

    // Verify layout rects of all containers
    const btnRect = app.getViewRect(tapBtn);
    const inputRect = app.getViewRect(inputField);
    const switchRect = app.getViewRect(toggleSwitch);
    const sliderRect = app.getViewRect(slider);
    const scrollRect = app.getViewRect(scrollView);
    const badgeRect = app.getViewRect(badge);
    assert.ok(btnRect && btnRect.width > 100 && btnRect.height === 38, `Bad btnRect: ${JSON.stringify(btnRect)}`);
    assert.ok(inputRect && inputRect.y > btnRect.y, `Input should be below button`);
    assert.ok(switchRect && switchRect.width >= 40, `Bad switchRect: ${JSON.stringify(switchRect)}`);
    assert.ok(sliderRect && sliderRect.width > 100, `Bad sliderRect: ${JSON.stringify(sliderRect)}`);
    assert.ok(scrollRect && scrollRect.x > 250 && scrollRect.width > 500, `Bad scrollRect: ${JSON.stringify(scrollRect)}`);
    assert.ok(badgeRect && badgeRect.width > 100, `Bad badgeRect: ${JSON.stringify(badgeRect)}`);

    // Exercise real GTK4 interactive controls (firing real GTK4 signals!)
    assert.equal(app.clickView(tapBtn), true);
    assert.equal(app.clickView(tapBtn), true);
    assert.equal(events.taps, 2, 'GtkButton should fire 2 clicked/tap events');

    assert.equal(app.clickView(inputField), true);
    app.runtime.simulateText('Linux GTK4!');
    app.runtime.simulateKey(0x08); // Backspace
    assert.equal(events.lastText, 'Linux GTK4', `Unexpected GtkEntry text: ${events.lastText}`);

    assert.equal(app.clickView(toggleSwitch), true);
    assert.equal(events.lastChecked, true, 'GtkSwitch should fire state-set and toggle to true');

    // Click GtkScale at ~75%
    app.runtime.simulateClick(sliderRect.x + sliderRect.width * 0.75, sliderRect.y + sliderRect.height * 0.5);
    assert.ok(events.lastSlider > 65 && events.lastSlider < 85, `Expected GtkScale near 75, got ${events.lastSlider}`);

    // Scroll GtkScrolledWindow down
    app.runtime.simulateScroll(scrollRect.x + 80, scrollRect.y + 80, -140, 0);
    assert.ok(events.lastScrollY > 0, `Expected GtkScrolledWindow scrollY > 0, got ${events.lastScrollY}`);

    footer.text = `GTK4 ${stats0.displayBackend} | Nodes: ${stats0.nodeCount} (${flattenedCount} flattened) | Layout: ${stats0.lastLayoutMs.toFixed(2)}ms | Taps: ${events.taps} | Slider: ${Math.round(events.lastSlider)}%`;
    app.syncNow();
    await app.waitFrames(3);

    // Capture real GTK4 widget-tree PNG screenshot via GtkWidgetPaintable + GskRenderer
    const screenshotArg = process.argv.find((a) => a.startsWith('--screenshot='));
    const outPng = screenshotArg
      ? screenshotArg.slice('--screenshot='.length)
      : path.resolve(__dirname, '../build/e2e_verify.png');
    mkdirSync(path.dirname(outPng), { recursive: true });
    app.captureScreenshot(outPng);

    assert.equal(existsSync(outPng), true, 'Screenshot PNG must exist');
    const pngBytes = readFileSync(outPng);
    assert.ok(statSync(outPng).size > 20000, `PNG unexpectedly small (likely blank): ${pngBytes.length} bytes`);
    assert.equal(pngBytes[0], 0x89);
    assert.equal(pngBytes[1], 0x50);
    assert.equal(pngBytes[2], 0x4e);
    assert.equal(pngBytes[3], 0x47);

    // Also test dark -> light Adwaita theme switch cleanly
    app.setDarkMode(false);
    await app.waitFrames(2);

    // Phase 2: Verify PlatformHostDriver, GtkTextView, dynamic widget registry, and view flattening directly via SAB
    const driverRt = createLinuxDesktopRuntime({
      title: 'NativeScript Linux PlatformHostDriver Test',
      width: 640,
      height: 480,
      hidden: true,
      darkMode: true,
    });
    let driverOk = false;
    try {
      const driver = createLinuxPlatformDriver(driverRt);
      assert.equal(driver.platform, 'linux');

      const regJson = driverRt.syncWireRegistry();
      assert.ok(regJson && JSON.parse(regJson).version === 1, 'syncWireRegistry must return valid v1 JSON');

      const p = driverRt.producer;
      const rootId = p.createNode(LinuxWidgetOpcode.STACK_LAYOUT, 0);
      p.setRoot(rootId);
      const flatBoxId = p.createNode(LinuxWidgetOpcode.STACK_LAYOUT, 0); // layout-only => flattened!
      const textViewId = p.createNode(LinuxWidgetOpcode.TEXT_VIEW, 0);
      const btnId = p.createNode(LinuxWidgetOpcode.STD_BUTTON, 0);
      p.appendChild(rootId, flatBoxId);
      p.appendChild(flatBoxId, textViewId);
      p.appendChild(flatBoxId, btnId);
      p.setWidgetStringProp(btnId, LinuxWidgetOpcode.STD_BUTTON, 1, 'Driver Button');
      driverRt.flush();
      driverRt.render();

      assert.equal(driverRt.getNativeViewClass(rootId), 'GtkFixed');
      assert.equal(driverRt.getNativeViewClass(flatBoxId), '', 'Layout-only container must be flattened');
      assert.equal(driverRt.getNativeViewClass(textViewId), 'GtkTextView');
      assert.equal(driverRt.getNativeViewClass(btnId), 'GtkButton');
      assert.equal(driver.capabilities?.getNativeViewClass?.(textViewId), 'GtkTextView');
      assert.equal(driver.capabilities?.getNativeViewClass?.(btnId), 'GtkButton');

      let driverTapped = 0;
      let driverText = '';
      driver.onUiEvent?.((ev) => {
        if (ev.eventName === 'tap') driverTapped = ev.nodeId;
      });
      driver.onNodeValueEvent?.((nid, evName, rawVal) => {
        if (nid === textViewId && evName === 'textChange') driverText = rawVal;
      });

      const bRect = driverRt.getNodeRect(btnId);
      driverRt.simulateClick(bRect.x + bRect.width * 0.5, bRect.y + bRect.height * 0.5);
      assert.equal(driverTapped, btnId, 'PlatformHostDriver must receive GtkButton tap');

      const tvRect = driverRt.getNodeRect(textViewId);
      driverRt.simulateClick(tvRect.x + tvRect.width * 0.5, tvRect.y + tvRect.height * 0.5);
      driverRt.simulateText('Hello GtkTextView');
      assert.equal(driverText, 'Hello GtkTextView', 'PlatformHostDriver must receive GtkTextView textChange');

      // Phase 2b: Verify lazy GTK4 native a11y (0x64/0x65), NSA1 animations (0x68/0x69), and showDialog
      assert.equal(driverRt.getNodeA11y(textViewId), null, 'Unannotated node must have null lazy a11y');
      p.setHostA11yI32(btnId, A11yProp.ENABLED, 1);
      p.setHostA11yI32(btnId, A11yProp.HIDDEN, 0);
      p.setHostA11yI32(btnId, A11yProp.ROLE, A11yRole.BUTTON);
      p.setHostA11yI32(btnId, A11yProp.STATE, A11yState.SELECTED);
      p.setHostA11yI32(btnId, A11yProp.LIVE_REGION, A11yLiveRegion.POLITE);
      p.setHostA11yI32(btnId, A11yProp.HEADING, 1);
      p.setHostA11yStr(btnId, A11yProp.LABEL, 'Confirm Action');
      p.setHostA11yStr(btnId, A11yProp.HINT, 'Executes GTK4 action');
      p.setHostA11yStr(btnId, A11yProp.VALUE, 'active');
      p.setHostA11yStr(btnId, A11yProp.IDENTIFIER, 'gtk-confirm-btn');
      driverRt.flush();

      const gtkA11y = driverRt.getNodeA11y(btnId);
      assert.ok(gtkA11y && gtkA11y.nativeApplied === true, 'GTK4 GtkAccessible a11y must be applied');
      assert.equal(gtkA11y.label, 'Confirm Action');
      assert.equal(gtkA11y.hint, 'Executes GTK4 action');
      assert.equal(gtkA11y.value, 'active');
      assert.equal(gtkA11y.identifier, 'gtk-confirm-btn');
      assert.equal(gtkA11y.role, A11yRole.BUTTON);
      assert.equal(gtkA11y.state, A11yState.SELECTED);

      // Encode NSA1 binary animation program (opacity 1->0.5, translateX 0->36, scaleX 1->1.25)
      const encodeNsa1 = (animId, durationMs, tracks) => {
        let totalBytes = 64;
        for (const tr of tracks) totalBytes += 8 + tr.stops.length * 16;
        const buf = new ArrayBuffer(totalBytes);
        const dv = new DataView(buf);
        dv.setUint32(0, 0x4e534131, true);
        dv.setUint32(4, 1, true);
        dv.setUint32(8, animId, true);
        dv.setUint32(12, AnimKind.TIMING, true);
        dv.setUint32(16, AnimFlag.FILL_FORWARDS, true);
        dv.setFloat32(20, durationMs, true);
        dv.setFloat32(24, 0, true);
        dv.setFloat32(28, 1, true);
        dv.setUint32(32, AnimCurveKind.EASE_OUT, true);
        dv.setUint32(56, tracks.length, true);
        let pos = 64;
        for (const tr of tracks) {
          dv.setUint32(pos, tr.propId, true);
          dv.setUint32(pos + 4, tr.stops.length, true);
          pos += 8;
          for (const s of tr.stops) {
            dv.setFloat32(pos, s.offset, true);
            dv.setFloat32(pos + 4, s.value, true);
            dv.setUint32(pos + 8, 0xffffffff, true);
            dv.setUint32(pos + 12, 0, true);
            pos += 16;
          }
        }
        return new Uint8Array(buf);
      };

      const animEvents = [];
      driver.onAnimationEvent?.((evName, nid, aid) => {
        animEvents.push(`${evName}:${nid}:${aid}`);
      });

      const anim1 = encodeNsa1(201, 50, [
        { propId: AnimTrackProp.OPACITY, stops: [{ offset: 0, value: 1 }, { offset: 1, value: 0.5 }] },
        { propId: AnimTrackProp.TRANSLATE_X, stops: [{ offset: 0, value: 0 }, { offset: 1, value: 36 }] },
        { propId: AnimTrackProp.SCALE_X, stops: [{ offset: 0, value: 1 }, { offset: 1, value: 1.25 }] },
      ]);
      p.submitHostAnimation(btnId, AnimKind.TIMING, anim1);
      driverRt.flush();
      await driverRt.waitFrames(12);

      const vis = driverRt.getNodeVisualState(btnId);
      assert.ok(vis && Math.abs(vis.opacity - 0.5) < 0.05, `Expected opacity ~0.5, got ${vis?.opacity}`);
      assert.ok(Math.abs(vis.translateX - 36) < 1.0, `Expected translateX ~36, got ${vis?.translateX}`);
      assert.ok(Math.abs(vis.scaleX - 1.25) < 0.05, `Expected scaleX ~1.25, got ${vis?.scaleX}`);
      assert.ok(animEvents.includes(`anim:start:${btnId}:201`), `Missing anim:start in ${animEvents}`);
      assert.ok(animEvents.includes(`anim:finish:${btnId}:201`), `Missing anim:finish in ${animEvents}`);

      // Cancel test via OP_HOST_ANIM_CONTROL (0x69)
      const anim2 = encodeNsa1(202, 5000, [
        { propId: AnimTrackProp.TRANSLATE_Y, stops: [{ offset: 0, value: 0 }, { offset: 1, value: 100 }] },
      ]);
      p.submitHostAnimation(btnId, AnimKind.TIMING, anim2);
      driverRt.flush();
      assert.equal(driverRt.getActiveAnimationCount(), 1);
      p.controlHostAnimation(btnId, AnimControlOp.CANCEL, 202, 0);
      driverRt.flush();
      await driverRt.waitFrames(2);
      assert.equal(driverRt.getActiveAnimationCount(), 0);
      assert.ok(animEvents.includes(`anim:cancel:${btnId}:202`), `Missing anim:cancel in ${animEvents}`);

      // Desktop Application host + non-blocking GTK4 dialog test
      const unregDesktopApp = registerDesktopApplicationHost(driverRt);
      const dlg = driverRt.showDialog({ kind: 'confirm', title: 'GTK4 Dialog', message: 'Headless OK?' });
      assert.equal(dlg.backend, 'gtk4-alert-dialog');
      assert.equal(dlg.confirmed, true);
      assert.equal(dlg.nativeShown, false);
      unregDesktopApp();

      // Phase 2c: Verify dumpTreeJson(), 0xA8 gestures (pan/swipe/longPress), burst frames, CSS telemetry
      const treeJsonStr = driverRt.dumpTreeJson?.();
      assert.ok(treeJsonStr && treeJsonStr.length > 20, 'dumpTreeJson() must return valid JSON tree');
      const treeObj = JSON.parse(treeJsonStr);
      assert.equal(treeObj.className, 'GtkFixed');

      const gestureCard = p.createNode(LinuxWidgetOpcode.STACK_LAYOUT, 0);
      p.appendChild(rootId, gestureCard);
      p.setHostBgColor(gestureCard, 0x334455ff);
      p.setStyleF32(gestureCard, 10, 200, 1); // width=200pt
      p.setStyleF32(gestureCard, 11, 80, 1);  // height=80pt
      // Enable 0xA8 gestures: longPress(3), pan(4), swipe(6)
      p.setWidgetProp(gestureCard, 0xa8, 1, 3, 0);
      p.setWidgetProp(gestureCard, 0xa8, 1, 4, 0);
      p.setWidgetProp(gestureCard, 0xa8, 1, 6, 0x0f);
      driverRt.flush();
      driverRt.render();

      const gestEvents = [];
      const unsubGest = driverRt.onEvent((ev) => {
        if (ev.type === 'gesture' && ev.nodeId === gestureCard) {
          gestEvents.push(ev);
        }
      });
      const gRect = driverRt.getNodeRect(gestureCard);
      assert.ok(gRect && gRect.width >= 150, `Expected gestureCard rect, got ${JSON.stringify(gRect)}`);
      driverRt.simulateLongPress?.(gRect.x + 20, gRect.y + 20);
      driverRt.simulateDrag?.(gRect.x + 10, gRect.y + 20, gRect.x + 110, gRect.y + 20, 4, 10);
      driverRt.simulateSwipe?.(gRect.x + 120, gRect.y + 20, gRect.x + 20, gRect.y + 20, 10);
      driverRt.pumpEvents();
      unsubGest();
      assert.ok(gestEvents.some((e) => e.gestureType === 3), 'Expected 0xA8 longPress gesture event');
      assert.ok(gestEvents.some((e) => e.gestureType === 4), 'Expected 0xA8 pan gesture event');
      assert.ok(gestEvents.some((e) => e.gestureType === 6), 'Expected 0xA8 swipe gesture event');

      // Burst frame capture (3 frames using persistent GskRenderer)
      const burstDir = path.join(os.tmpdir(), `ns_linux_burst_${Date.now()}`);
      const burstPaths = driverRt.captureBurstFrames?.(3, 10, burstDir) ?? [];
      assert.equal(burstPaths.length, 3, 'captureBurstFrames must emit 3 PNG paths');
      for (const bp of burstPaths) {
        assert.ok(existsSync(bp) && statSync(bp).size > 500, `Burst PNG missing or empty: ${bp}`);
      }

      // Phase 2d: Async HTTP image loading (local loopback HTTP server -> worker thread -> LRU -> GtkPicture)
      const samplePngBuf = Buffer.from(samplePngDataUri.split(',')[1], 'base64');
      let httpHits = 0;
      const imgServer = http.createServer((_req, res) => {
        httpHits++;
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': String(samplePngBuf.length) });
        res.end(samplePngBuf);
      });
      await new Promise((resolve) => imgServer.listen(0, '127.0.0.1', resolve));
      const { port } = imgServer.address();
      try {
        const remoteImgId = p.createNode(LinuxWidgetOpcode.STD_IMAGE, 0);
        p.appendChild(rootId, remoteImgId);
        p.setStyleF32(remoteImgId, 10, 32, 1);
        p.setStyleF32(remoteImgId, 11, 32, 1);
        p.setWidgetStringProp(remoteImgId, LinuxWidgetOpcode.STD_IMAGE, 1, `http://127.0.0.1:${port}/avatar.png`);
        driverRt.flush();
        driverRt.render();
        // Allow background worker + g_idle_add to deliver decoded GdkTexture
        for (let i = 0; i < 20 && httpHits === 0; i++) {
          await driverRt.waitFrames(1);
        }
        await driverRt.waitFrames(3);
        assert.ok(httpHits >= 1, 'Async HTTP image loader must fetch remote URL on worker thread');
      } finally {
        imgServer.close();
      }

      // Phase 2e: Upgraded ns/CollectionView plugin (declarative templates + GtkGridView + itemTap)
      const parsedReg = JSON.parse(regJson);
      const cvMeta = Array.isArray(parsedReg.widgets)
        ? parsedReg.widgets.find((w) => w.name === 'ns/CollectionView')
        : parsedReg.widgets?.['ns/CollectionView'];
      assert.ok(cvMeta, 'ns/CollectionView plugin must be auto-registered');
      const cvNode = p.createDynamicNode(cvMeta.id, 0);
      p.appendChild(rootId, cvNode);
      p.setStyleF32(cvNode, 10, 400, 1);
      p.setStyleF32(cvNode, 11, 200, 1);
      setDynamicPropJson(p, cvNode, cvMeta.props.templatesJson, [
        {
          name: 'card',
          height: 56,
          root: {
            type: 'row',
            gap: 8,
            padding: 8,
            bgColor: '#2a2a36',
            cornerRadius: 6,
            children: [
              { type: 'text', bind: 'author.name', bold: true, color: '#ffffff' },
              { type: 'badge', bind: 'tag', bgColor: '#3584e4', color: '#ffffff', tapAction: 'tagTap' },
            ],
          },
        },
      ]);
      setDynamicPropStr(p, cvNode, cvMeta.props.templateKeyField, 'kind');
      setDynamicPropF32(p, cvNode, cvMeta.props.colWidth, 180);
      setDynamicPropF32(p, cvNode, cvMeta.props.itemSpacing, 6);
      setDynamicPropF32(p, cvNode, cvMeta.props.contentInsetTop, 4);
      setDynamicPropI32(p, cvNode, cvMeta.props.scrollEventsEnabled, 1);
      setDynamicPropI32(p, cvNode, cvMeta.props.loadMoreThreshold, 2);
      setDynamicPropJson(p, cvNode, cvMeta.props.itemsJson, [
        { kind: 'card', author: { name: 'Ada' }, tag: 'GTK4' },
        { kind: 'card', author: { name: 'Grace' }, tag: 'Grid' },
        { kind: 'card', author: { name: 'Linus' }, tag: 'Linux' },
      ]);
      driverRt.flush();
      driverRt.render();

      let cvTappedIdx = -1;
      driver.onNodeValueEvent?.((nid, evName, rawVal) => {
        if (nid === cvNode && evName === 'itemTap') cvTappedIdx = Number(rawVal);
      });
      const cvRect = driverRt.getNodeRect(cvNode);
      assert.ok(cvRect && cvRect.width >= 300, 'CollectionView must have valid layout rect');
      driverRt.simulateClick(cvRect.x + 20, cvRect.y + 20);
      assert.ok(cvTappedIdx >= 0, `Expected CollectionView itemTap >= 0, got ${cvTappedIdx}`);

      // Verify consolidated single-provider CSS rebuild telemetry
      const driverStats = driverRt.getStats();
      assert.ok(driverStats.cssRebuildCount >= 1 && driverStats.cssRebuildCount <= 20,
        `Expected coalesced cssRebuildCount in [1..20], got ${driverStats.cssRebuildCount}`);

      detectedClasses.add('GtkTextView');
      driver.destroy?.();
      driverOk = true;
    } finally {
      driverRt.close();
    }

    // Phase 3: Native libmasonkit.so dlopen N-API bridge (MBAT v1 -> globalThis.__nsMasonLinuxBatch)
    let masonBatchOk = false;
    if (isMasonLinuxBatchAvailable()) {
      const batch = installMasonLinuxBatchGlobal({ preflight: false });
      try {
        assert.equal(batch.protocolVersion, 1, 'libmasonkit.so must report MBAT protocol version 1');
        assert.equal(globalThis.__nsMasonLinuxBatch, batch, 'installMasonLinuxBatchGlobal must bind global');
        assert.equal(batch.getPreflight(), false);
        // Encode a valid MBAT v1 batch (8B header + 8B record header + 4B CreateNode payload = 20B)
        const mbat = new ArrayBuffer(20);
        const dv = new DataView(mbat);
        dv.setUint32(0, 0x4d424154, true); // magic "MBAT"
        dv.setUint16(4, 1, true);          // version = 1
        dv.setUint16(6, 0, true);          // reserved = 0
        dv.setUint8(8, 0x01);              // OP_CREATE_NODE
        dv.setUint8(9, 0);                 // flags
        dv.setUint16(10, 0, true);         // extra
        dv.setUint32(12, 1, true);         // nodeId = 1
        dv.setUint8(16, 0);                // kind = View
        dv.setUint8(17, 0);                // subkind = 0
        dv.setUint16(18, 0, true);         // nodeFlags = 0
        const execCount = batch.exec(new Uint8Array(mbat), new Uint8Array(0));
        assert.equal(execCount, 1, `Expected MBAT exec count 1, got ${execCount}`);
        assert.ok(batch.getWidget(1) !== null, 'mason_linux_batch_widget(1) must return live GtkWidget*');
        assert.equal(batch.hasEventCallback, true, 'libmasonkit.so must expose mason_linux_batch_set_event_callback');
        assert.equal(batch.hasPointerCapture, true, 'libmasonkit.so must expose mason_linux_batch_set_pointer_capture');
        assert.equal(batch.hasScrollOffset, true, 'libmasonkit.so must expose mason_linux_batch_get_scroll_offset');
        masonBatchOk = true;
      } finally {
        batch.destroy();
        assert.equal(batch.isDestroyed, true);
      }
    }

    console.log(
      JSON.stringify({
        ok: true,
        driverOk,
        masonBatchOk,
        displayBackend: stats0.displayBackend,
        nodeCount: stats0.nodeCount,
        flattenedCount,
        gtkWidgetClasses: [...detectedClasses].sort(),
        totalCommandsFlushed: app.getStats().totalCommandsFlushed,
        cssRebuildCount: app.getStats().cssRebuildCount,
        cssRebuildMs: Number(app.getStats().cssRebuildMs.toFixed(3)),
        lastLayoutMs: Number(stats0.lastLayoutMs.toFixed(3)),
        taps: events.taps,
        inputText: events.lastText,
        switchChecked: events.lastChecked,
        sliderValue: Math.round(events.lastSlider),
        scrollY: Math.round(events.lastScrollY),
        screenshotBytes: pngBytes.length,
        screenshotPath: outPng,
      }),
    );
  } finally {
    app.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
