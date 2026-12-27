import { beforeEach, describe, expect, it } from 'vitest';
import {
  ActivityIndicatorWidget,
  BottomSheetWidget,
  FORMATTED_STRING_PROP_ID,
  ProgressWidget,
  SPAN_TAP_EVENT,
  TextViewWidget,
  WebViewWidget,
  dispatchCoreWidgetEvent,
} from '@ns-experiment/core';
import { WidgetOpcode, u32ToF32 } from '@ns-experiment/kernel';
import {
  GESTURES_WIDGET_OPCODE,
  GestureProp,
  GestureState,
  GestureType,
  SwipeDirection,
} from '@ns-experiment/widget-gestures';
import { createNsXmlHostContext, setDialogAdapter } from '@ns-experiment/xml';
import { registerAllXmlModules } from '../src/app.js';
import {
  assertAllVisibleTextsHavePositiveBounds,
  assertNonOverlappingSiblingsRecursive,
  collectAllTexts,
  createMockAndroidHarness,
  findNodeIdByTestId,
  settle,
} from './harness.js';

describe('@ns-experiment/demo-xml (Native Gestures 0xA8, FormattedString propId=120 & Core Universal Widgets)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('Gestures page: enables/disables all 6 native 0xA8 recognizers and parses native Android gesture JSON events', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/gestures/gestures-page' });
    await settle();

    const padId = findNodeIdByTestId(mock, 'gesture-pad')!;
    expect(padId).not.toBeNull();
    assertAllVisibleTextsHavePositiveBounds(mock, 'Gestures');
    assertNonOverlappingSiblingsRecursive(mock, host.root.id, 'Gestures');

    const enabledTypes = new Set(
      mock.widgetPropLog
        .filter(
          (e) =>
            e.opcode === GESTURES_WIDGET_OPCODE &&
            e.nodeId === padId &&
            e.propId === GestureProp.ENABLE_RECOGNIZER,
        )
        .map((e) => e.arg0),
    );
    expect(enabledTypes).toEqual(
      new Set([
        GestureType.TAP,
        GestureType.DOUBLE_TAP,
        GestureType.LONG_PRESS,
        GestureType.PAN,
        GestureType.SWIPE,
        GestureType.PINCH,
      ]),
    );

    // Real Android NsAndroidRuntime.emitNodeValueEvent(padId, "gesture", json) delivery
    mock.uiListener?.onNodeValueEvent?.(
      padId,
      'gesture',
      JSON.stringify({
        type: GestureType.DOUBLE_TAP,
        name: 'doubleTap',
        state: GestureState.ENDED,
        x: 180,
        y: 66,
      }),
    );
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('DOUBLE-TAP'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Events handled: 1'))).toBe(true);

    // Deterministic simulator buttons for Pan, Swipe, Pinch
    mock.tap(findNodeIdByTestId(mock, 'sim-pan')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Δ(42, -18)'))).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'sim-swipe')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('dir=LEFT'))).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'sim-pinch')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('scale=1.45x'))).toBe(true);

    // Disabling Pinch emits DISABLE_RECOGNIZER (propId=2) and ignores further pinch events
    mock.tap(findNodeIdByTestId(mock, 'toggle-pinch')!);
    await settle();
    expect(
      mock.widgetPropLog.some(
        (e) =>
          e.opcode === GESTURES_WIDGET_OPCODE &&
          e.nodeId === padId &&
          e.propId === GestureProp.DISABLE_RECOGNIZER &&
          e.arg0 === GestureType.PINCH,
      ),
    ).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'sim-pinch')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('PINCH IGNORED'))).toBe(true);

    // Native swipe right delivered directly over uiListener
    mock.uiListener?.onNodeValueEvent?.(
      padId,
      'gesture',
      JSON.stringify({
        type: GestureType.SWIPE,
        name: 'swipe',
        state: GestureState.ENDED,
        x: 200,
        y: 70,
        direction: SwipeDirection.RIGHT,
      }),
    );
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('dir=RIGHT'))).toBe(true);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });

  it('Rich Text page: emits FormattedString propId=120 compact spans across presets and handles native spanTap events', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/rich-text/rich-text-page' });
    await settle();

    const heroId = findNodeIdByTestId(mock, 'rich-hero')!;
    const specimenId = findNodeIdByTestId(mock, 'rich-specimen')!;
    expect(mock.created.get(heroId)).toBe(WidgetOpcode.TEXT);
    expect(mock.created.get(specimenId)).toBe(WidgetOpcode.TEXT);
    assertAllVisibleTextsHavePositiveBounds(mock, 'RichText');
    assertNonOverlappingSiblingsRecursive(mock, host.root.id, 'RichText');

    // Initial GitHub preset encoded onto propId=120 with bold, mono, strike, mention, issue & URL link
    const ghJson = mock.strings.get(`${WidgetOpcode.TEXT}:${heroId}:${FORMATTED_STRING_PROP_ID}`);
    expect(ghJson).toBeDefined();
    const ghSpans = JSON.parse(ghJson!) as Array<Record<string, unknown>>;
    expect(ghSpans.some((s) => s['b'] === true && s['t'] === 'boxShadow')).toBe(true);
    expect(ghSpans.some((s) => s['mono'] === true && s['t'] === 'NsMasonBackend.kt')).toBe(true);
    expect(ghSpans.some((s) => s['strike'] === true)).toBe(true);
    expect(ghSpans.some((s) => s['link'] === 'mention:nstudio')).toBe(true);
    expect(ghSpans.some((s) => s['link'] === 'issue:412')).toBe(true);
    expect(ghSpans.some((s) => s['link'] === 'https://nativescript.org')).toBe(true);

    // Static specimen exercises color, bold, italic, underline, strike, mono, bg, fontSize & link
    const specSpans = JSON.parse(
      mock.strings.get(`${WidgetOpcode.TEXT}:${specimenId}:${FORMATTED_STRING_PROP_ID}`)!,
    ) as Array<Record<string, unknown>>;
    expect(specSpans.some((s) => s['i'] === true)).toBe(true);
    expect(specSpans.some((s) => s['u'] === true)).toBe(true);
    expect(specSpans.some((s) => s['bg'] === '#0F172A' && s['mono'] === true)).toBe(true);
    expect(specSpans.some((s) => s['link'] === 'showcase:docs')).toBe(true);

    // Switch to Podcast preset -> detects clickable timestamps (timestamp:45, timestamp:750)
    mock.tap(findNodeIdByTestId(mock, 'rich-preset-podcast')!);
    await settle();
    const podSpans = JSON.parse(
      mock.strings.get(`${WidgetOpcode.TEXT}:${heroId}:${FORMATTED_STRING_PROP_ID}`)!,
    ) as Array<Record<string, unknown>>;
    expect(podSpans.some((s) => s['link'] === 'timestamp:45')).toBe(true);
    expect(podSpans.some((s) => s['link'] === 'timestamp:750')).toBe(true);

    // Real native spanTap callback updates live readout
    mock.uiListener?.onNodeValueEvent?.(heroId, SPAN_TAP_EVENT, 'timestamp:750');
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('spanTap #1: "timestamp:750"'))).toBe(
      true,
    );

    mock.tap(findNodeIdByTestId(mock, 'rich-sim-issue')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('spanTap #2: "issue:412"'))).toBe(
      true,
    );

    host.destroy();
    expect(mock.created.size).toBe(0);
  });

  it('Core Native Widgets page: verifies ns/TextView, ns/ActivityIndicator, ns/Progress, ns/BottomSheet & ns/WebView', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/core-widgets/core-widgets-page' });
    await settle();

    assertAllVisibleTextsHavePositiveBounds(mock, 'CoreWidgets');
    assertNonOverlappingSiblingsRecursive(mock, host.root.id, 'CoreWidgets');

    const tvSlotId = findNodeIdByTestId(mock, 'cw-textview-slot')!;
    const spinnerSlotId = findNodeIdByTestId(mock, 'cw-spinner-slot')!;
    const progressSlotId = findNodeIdByTestId(mock, 'cw-progress-slot')!;
    const webSlotId = findNodeIdByTestId(mock, 'cw-webview-slot')!;

    const tvNodeId = (mock.children.get(tvSlotId) ?? [])[0]!;
    const spinnerNodeId = (mock.children.get(spinnerSlotId) ?? [])[0]!;
    const progressNodeId = (mock.children.get(progressSlotId) ?? [])[0]!;
    const webNodeId = (mock.children.get(webSlotId) ?? [])[0]!;

    for (const id of [tvNodeId, spinnerNodeId, progressNodeId, webNodeId]) {
      expect(mock.created.get(id)).toBe(WidgetOpcode.DYNAMIC);
      const r = mock.frames.get(id)!;
      expect(r.w).toBeGreaterThan(0);
      expect(r.h).toBeGreaterThan(0);
    }

    // Identify modal BottomSheet dynamic node
    const dynamicIds = [...mock.created.entries()]
      .filter(([, op]) => op === WidgetOpcode.DYNAMIC)
      .map(([id]) => id);
    const inlineSet = new Set([tvNodeId, spinnerNodeId, progressNodeId, webNodeId]);
    const sheetNodeId = dynamicIds.find((id) => !inlineSet.has(id))!;
    expect(sheetNodeId).toBeDefined();

    // 1. ns/TextView: verify initial multiline text + native textChange + Sample/Clear buttons
    expect(
      mock.strings.get(`${WidgetOpcode.DYNAMIC}:${tvNodeId}:${TextViewWidget.propIds.text}`),
    ).toContain('Line 1:');
    mock.uiListener?.onNodeValueEvent?.(tvNodeId, 'textChange', 'Line A\nLine B\nLine C');
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('3 lines'))).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'cw-tv-clear')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('0 chars'))).toBe(true);

    // 2. ns/ActivityIndicator + ns/Progress: toggle busy & update progress value
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${spinnerNodeId}:${ActivityIndicatorWidget.propIds.busy}`,
      )?.arg0,
    ).toBe(1);
    mock.tap(findNodeIdByTestId(mock, 'cw-toggle-busy')!);
    mock.tap(findNodeIdByTestId(mock, 'cw-prog-100')!);
    await settle();
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${spinnerNodeId}:${ActivityIndicatorWidget.propIds.busy}`,
      )?.arg0,
    ).toBe(0);
    expect(
      u32ToF32(
        mock.widgetProps.get(
          `${WidgetOpcode.DYNAMIC}:${progressNodeId}:${ProgressWidget.propIds.value}`,
        )!.arg0,
      ),
    ).toBeCloseTo(100, 1);

    // 3. ns/BottomSheet: open modal sheet, verify actionsJson, route actionTap ('reset')
    mock.tap(findNodeIdByTestId(mock, 'cw-open-sheet')!);
    await settle();
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${sheetNodeId}:${BottomSheetWidget.propIds.open}`,
      )?.arg0,
    ).toBe(1);
    const actionsRaw = mock.strings.get(
      `${WidgetOpcode.DYNAMIC}:${sheetNodeId}:${BottomSheetWidget.propIds.actionsJson}`,
    );
    expect(actionsRaw).toBeDefined();
    expect((JSON.parse(actionsRaw!) as unknown[]).length).toBe(3);

    expect(dispatchCoreWidgetEvent(sheetNodeId, 'actionTap', 'reset')).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('actionTap: "reset"'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Determinate Progress: 0%'))).toBe(
      true,
    );

    // 4. ns/WebView: verify inline HTML, switch to URL, reload & loadFinished event
    expect(
      mock.strings.get(`${WidgetOpcode.DYNAMIC}:${webNodeId}:${WebViewWidget.propIds.html}`),
    ).toContain('Native Android WebView');
    mock.tap(findNodeIdByTestId(mock, 'cw-web-url')!);
    await settle();
    expect(
      mock.strings.get(`${WidgetOpcode.DYNAMIC}:${webNodeId}:${WebViewWidget.propIds.src}`),
    ).toBe('https://nativescript.org');

    mock.uiListener?.onNodeValueEvent?.(webNodeId, 'loadFinished', 'https://nativescript.org');
    await settle();
    expect(
      collectAllTexts(host.root).some((t) => t.includes('Finished: https://nativescript.org')),
    ).toBe(true);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });
});
