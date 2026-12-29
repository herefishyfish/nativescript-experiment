#!/usr/bin/env node
/**
 * Live WSLg / Native Linux E2E test exercising the compiled C++17 GTK4 real platform-view
 * addon (`packages/host-linux/build/ns_linux_host.node`) through `@ns-experiment/host-linux`.
 *
 * Proves genuine GTK4 `GtkWidget*` classes (`GtkFixed`, `GtkLabel`, `GtkButton`, `GtkEntry`,
 * `GtkTextView`, `GtkSwitch`, `GtkScale`, `GtkProgressBar`, `GtkSpinner`, `GtkScrolledWindow`,
 * `GtkPicture`), Rust `ns-mason-core` v2 layout + view flattening, real GTK4 signal delivery,
 * and GTK4 `GtkWidgetPaintable` + `GskRenderer` screenshot capture.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LinuxWidgetOpcode,
  createLinuxDesktopRuntime,
  createLinuxPlatformDriver,
  isLinuxNativeHostAvailable,
  mountLinuxCompatRoot,
} from '../dist/index.js';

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
  for (const tag of ['GTK 4.14', 'GtkButton', 'GtkEntry', 'GtkSwitch', 'Mason v2', 'WSLg Native']) {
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
    assert.ok(statSync(outPng).size > 2000, `PNG unexpectedly small: ${pngBytes.length} bytes`);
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

      detectedClasses.add('GtkTextView');
      driver.destroy?.();
      driverOk = true;
    } finally {
      driverRt.close();
    }

    console.log(
      JSON.stringify({
        ok: true,
        driverOk,
        displayBackend: stats0.displayBackend,
        nodeCount: stats0.nodeCount,
        flattenedCount,
        gtkWidgetClasses: [...detectedClasses].sort(),
        totalCommandsFlushed: app.getStats().totalCommandsFlushed,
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
