#!/usr/bin/env node
/**
 * Live WSLg / Native Linux E2E test exercising the compiled C++17 GTK4 + Cairo + PangoCairo
 * addon (`packages/host-linux/build/ns_linux_host.node`) through `@ns-experiment/host-linux`.
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LinuxWidgetOpcode,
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

  // 1x1 blue PNG data URI to exercise Cairo PNG stream decoding
  const samplePngDataUri =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const events = {
    taps: 0,
    lastText: '',
    lastChecked: false,
    lastSlider: 0,
    lastScrollY: 0,
  };

  // Build a scene using all 8 layout containers + all interactive widgets
  const root = new MockCompatNode('GridLayout', LinuxWidgetOpcode.GRID_LAYOUT, {
    rows: 'auto, *, auto',
    columns: '260, *',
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
      text: 'NativeScript Next — Linux GTK4 + Cairo + PangoCairo Host',
      fontSize: 18,
      fontWeight: 'bold',
      color: '#F6F5F4',
      verticalAlignment: 'center',
    }),
  );

  // Row 1 Col 0: Left sidebar StackLayout with interactive widgets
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

  // Flexbox row for Switch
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
      text: 'Adwaita Switch',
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
      height: 10,
    }),
  );

  // ContentView wrapping an AbsoluteLayout with a rotated badge
  const absCard = sidebar.addChild(
    new MockCompatNode('ContentView', LinuxWidgetOpcode.CONTENT_VIEW, {
      height: 90,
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
      top: 26,
      width: 160,
      height: 32,
      text: 'Rotated 2D Badge',
      textAlignment: 'center',
      backgroundColor: '#9141AC',
      color: '#FFFFFF',
      borderTopLeftRadius: 6,
      rotate: -4,
      scaleX: 1.02,
      scaleY: 1.02,
    }),
  );

  // Row 1 Col 1: ScrollView containing a WrapLayout + tall list of cards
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
      itemWidth: 110,
      itemHeight: 34,
    }),
  );
  for (const tag of ['GTK4 4.14', 'Cairo 1.18', 'PangoCairo', 'SAB Ring', 'C++17 Layout', 'WSLg Ready']) {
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
        text: `Feed Item #${i} — Native C++17 Layout & Cairo Vector Surface`,
        fontSize: 14,
        fontWeight: 'bold',
        color: '#F6F5F4',
      }),
    );
    card.addChild(
      new MockCompatNode('Label', LinuxWidgetOpcode.LABEL, {
        text: 'Rendered directly via PangoCairo with exact pixel font metrics and zero DOM overhead.',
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
    title: 'NativeScript Linux Host E2E',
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

    // Verify PangoCairo measureText
    const mShort = app.runtime.measureText('Hi', 14);
    const mLong = app.runtime.measureText('Hello NativeScript Linux GTK4 + PangoCairo', 14);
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

    // Exercise interactive controls via synthetic input
    assert.equal(app.clickView(tapBtn), true);
    assert.equal(app.clickView(tapBtn), true);
    assert.equal(events.taps, 2, 'Button should fire 2 tap events');

    assert.equal(app.clickView(inputField), true);
    app.runtime.simulateText('Linux GTK4!');
    app.runtime.simulateKey(0x08); // Backspace
    assert.equal(events.lastText, 'Linux GTK4', `Unexpected input text: ${events.lastText}`);

    assert.equal(app.clickView(toggleSwitch), true);
    assert.equal(events.lastChecked, true, 'Switch should toggle to true');

    // Click slider at ~75%
    app.runtime.simulateClick(sliderRect.x + sliderRect.width * 0.75, sliderRect.y + sliderRect.height * 0.5);
    assert.ok(events.lastSlider > 65 && events.lastSlider < 85, `Expected slider near 75, got ${events.lastSlider}`);

    // Scroll ScrollView down
    app.runtime.simulateScroll(scrollRect.x + 80, scrollRect.y + 80, -140, 0);
    assert.ok(events.lastScrollY > 0, `Expected scrollY > 0, got ${events.lastScrollY}`);

    footer.text = `Backend: ${stats0.displayBackend} | Nodes: ${stats0.nodeCount} | Layout: ${stats0.lastLayoutMs.toFixed(2)}ms | Taps: ${events.taps} | Slider: ${Math.round(events.lastSlider)}%`;
    app.syncNow();
    await app.waitFrames(3);

    // Capture real PNG screenshot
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

    // Also test dark -> light switch cleanly
    app.setDarkMode(false);
    await app.waitFrames(2);

    console.log(
      JSON.stringify({
        ok: true,
        displayBackend: stats0.displayBackend,
        nodeCount: stats0.nodeCount,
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
