import { beforeEach, describe, expect, it } from 'vitest';
import {
  A11yLiveRegion,
  A11yProp,
  A11yRole,
  A11yState,
  HostVisibility,
  Opcode,
  WidgetOpcode,
  u32ToF32,
} from '@ns-experiment/kernel';
import {
  MASON_VIEW_STYLE_PROPS,
  OP_WIDGET_SCROLL,
  createNsXmlHostContext,
  setDialogAdapter,
} from '@ns-experiment/xml';
import { registerAllXmlModules } from '../src/app.js';
import {
  assertNonOverlappingSiblingsRecursive,
  collectAllTexts,
  createMockAndroidHarness,
  findClickableByText,
  findNodeIdByTestId,
  getAbsoluteRect,
  rectsOverlap,
  settle,
} from './harness.js';

describe('@ns-experiment/demo-xml (Targeted per-view widget opcodes, props, layout geometry & a11y metadata)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('Image page: verifies 0xA2 stretch modes (0..3), tintColor, borderRadius, clip & aspect-ratio boxes', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/image/image-page' });
    await settle();

    const heroId = findNodeIdByTestId(mock, 'hero-image')!;
    expect(mock.created.get(heroId)).toBe(WidgetOpcode.IMAGE);
    expect(mock.strings.get(`${WidgetOpcode.IMAGE}:${heroId}:1`)).toBe('res://ns_experiment_logo');
    expect(mock.widgetProps.get(`${WidgetOpcode.IMAGE}:${heroId}:2`)?.arg0).toBe(1); // aspectFit

    // Verify all 4 static side-by-side stretch specimens emit exact enum values 0, 1, 2, 3
    const expectedStretches: ReadonlyArray<[string, number]> = [
      ['img-stretch-none', 0],
      ['img-stretch-aspectFit', 1],
      ['img-stretch-aspectFill', 2],
      ['img-stretch-fill', 3],
    ];
    for (const [tid, expectedEnum] of expectedStretches) {
      const id = findNodeIdByTestId(mock, tid)!;
      expect(mock.created.get(id)).toBe(WidgetOpcode.IMAGE);
      expect(mock.widgetProps.get(`${WidgetOpcode.IMAGE}:${id}:2`)?.arg0).toBe(expectedEnum);
      const rect = mock.frames.get(id)!;
      expect(rect.w).toBe(120);
      expect(rect.h).toBe(64);
    }

    // Verify aspect-ratio boxes (1:1, 16:9, 3:4) have exact non-overlapping screen-space rects
    const r11 = getAbsoluteRect(mock, findNodeIdByTestId(mock, 'img-aspect-1-1')!);
    const r169 = getAbsoluteRect(mock, findNodeIdByTestId(mock, 'img-aspect-16-9')!);
    const r34 = getAbsoluteRect(mock, findNodeIdByTestId(mock, 'img-aspect-3-4')!);
    expect(r11.w / r11.h).toBeCloseTo(1, 2);
    expect(r169.w / r169.h).toBeCloseTo(16 / 9, 2);
    expect(r34.w / r34.h).toBeCloseTo(0.75, 2);
    expect(rectsOverlap(r11, r169)).toBe(false);
    expect(rectsOverlap(r169, r34)).toBe(false);

    // Interactive stretch, tintColor & cornerRadius controls
    mock.tap(findNodeIdByTestId(mock, 'stretch-fill')!);
    mock.tap(findNodeIdByTestId(mock, 'tint-cyan')!);
    mock.tap(findNodeIdByTestId(mock, 'radius-48')!);
    await settle();

    expect(mock.widgetProps.get(`${WidgetOpcode.IMAGE}:${heroId}:2`)?.arg0).toBe(3); // fill
    expect(mock.widgetProps.get(`${WidgetOpcode.IMAGE}:${heroId}:3`)?.arg0).toBe(0x38bdf8ff); // Cyan tint
    expect(
      u32ToF32(
        mock.widgetProps.get(
          `${WidgetOpcode.VIEW}:${heroId}:${MASON_VIEW_STYLE_PROPS.BORDER_RADIUS}`,
        )!.arg0,
      ),
    ).toBeCloseTo(48, 2);
    expect(
      collectAllTexts(host.root).some(
        (t) => t.includes('stretch: fill') && t.includes('tint: Cyan') && t.includes('radius: 48dp'),
      ),
    ).toBe(true);

    // Clear tint resets prop 3 to 0x00000000
    mock.tap(findNodeIdByTestId(mock, 'tint-none')!);
    await settle();
    expect(mock.widgetProps.get(`${WidgetOpcode.IMAGE}:${heroId}:3`)?.arg0).toBe(0);

    host.destroy();
  });

  it('Scroll page: verifies vertical, horizontal carousel, nested vertical & 2D orientation opcodes + sizing', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/scroll/scroll-page' });
    await settle();

    const outerId = findNodeIdByTestId(mock, 'scroll-outer')!;
    const horizId = findNodeIdByTestId(mock, 'scroll-horizontal')!;
    const nestedId = findNodeIdByTestId(mock, 'scroll-nested-vertical')!;
    const modeId = findNodeIdByTestId(mock, 'scroll-mode')!;

    for (const id of [outerId, horizId, nestedId, modeId]) {
      expect(mock.created.get(id)).toBe(OP_WIDGET_SCROLL);
    }

    // Orientation widget prop 1: vertical=0, horizontal=1, both=2
    expect(mock.widgetProps.get(`${OP_WIDGET_SCROLL}:${outerId}:1`)?.arg0).toBe(0);
    expect(mock.widgetProps.get(`${OP_WIDGET_SCROLL}:${horizId}:1`)?.arg0).toBe(1);
    expect(mock.widgetProps.get(`${OP_WIDGET_SCROLL}:${nestedId}:1`)?.arg0).toBe(0);
    expect(mock.widgetProps.get(`${OP_WIDGET_SCROLL}:${modeId}:1`)?.arg0).toBe(2);

    // Overflow X/Y CSS props on horizontal carousel and nested vertical container
    expect(
      mock.strings.get(`${WidgetOpcode.VIEW}:${horizId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_X}`),
    ).toBe('scroll');
    expect(
      mock.strings.get(`${WidgetOpcode.VIEW}:${horizId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`),
    ).toBe('hidden');
    expect(
      mock.strings.get(`${WidgetOpcode.VIEW}:${nestedId}:${MASON_VIEW_STYLE_PROPS.OVERFLOW_Y}`),
    ).toBe('scroll');

    // Nested vertical scroll stays bounded to 176dp; horizontal carousel cards sit side-by-side
    expect(mock.frames.get(nestedId)!.h).toBe(176);
    const card1Rect = mock.frames.get(findNodeIdByTestId(mock, 'carousel-card-1')!)!;
    const card2Rect = mock.frames.get(findNodeIdByTestId(mock, 'carousel-card-2')!)!;
    expect(card2Rect.x).toBeGreaterThanOrEqual(card1Rect.x + card1Rect.w);
    expect(rectsOverlap(card1Rect, card2Rect)).toBe(false);

    // Interactive card selection, card count change & orientation switch
    mock.tap(findNodeIdByTestId(mock, 'carousel-card-3')!);
    mock.tap(findNodeIdByTestId(mock, 'scroll-count-12')!);
    mock.tap(findNodeIdByTestId(mock, 'scroll-orient-horizontal')!);
    await settle();

    expect(collectAllTexts(host.root).some((t) => t.includes('#3 Audio (12 cards total)'))).toBe(
      true,
    );
    expect(mock.widgetProps.get(`${OP_WIDGET_SCROLL}:${modeId}:1`)?.arg0).toBe(1);
    expect(findNodeIdByTestId(mock, 'carousel-card-12')).not.toBeNull();
    assertNonOverlappingSiblingsRecursive(mock, host.root.id, 'Scroll-updated');

    host.destroy();
  });

  it('Animations page: verifies JS spring/timing/stagger/parallel host ops (0x67/0x61) & Native NSA1 offload (0x68)', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/animations/animations-page' });
    await settle();

    const boxAId = findNodeIdByTestId(mock, 'anim-target-a')!;
    const boxBId = findNodeIdByTestId(mock, 'anim-target-b')!;
    const boxCId = findNodeIdByTestId(mock, 'anim-target-c')!;

    // Initial stage boxes are laid out horizontally with zero overlap
    const rA = mock.frames.get(boxAId)!;
    const rB = mock.frames.get(boxBId)!;
    const rC = mock.frames.get(boxCId)!;
    expect(rA.w).toBe(78);
    expect(rB.w).toBe(78);
    expect(rC.w).toBe(78);
    expect(rectsOverlap(rA, rB)).toBe(false);
    expect(rectsOverlap(rB, rC)).toBe(false);

    // Run Spring, Timing, Stagger, Parallel & Finish in Deterministic JS mode
    mock.tap(findNodeIdByTestId(mock, 'anim-spring')!);
    mock.tap(findNodeIdByTestId(mock, 'anim-timing')!);
    mock.tap(findNodeIdByTestId(mock, 'anim-step')!);
    await settle();

    expect(
      mock.hostOps.some((op) => op.opcode === Opcode.HOST_SET_TRANSFORM && op.nodeId === boxAId),
    ).toBe(true);
    expect(
      mock.hostOps.some((op) => op.opcode === Opcode.HOST_SET_OPACITY && op.nodeId === boxBId),
    ).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'anim-stagger')!);
    mock.tap(findNodeIdByTestId(mock, 'anim-parallel')!);
    mock.tap(findNodeIdByTestId(mock, 'anim-finish')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Active / Runs'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('0 / 4'))).toBe(true);

    // Switch to Native NSA1 Program mode -> emits Opcode.HOST_ANIM_SUBMIT (0x68)
    mock.tap(findNodeIdByTestId(mock, 'anim-mode-native')!);
    mock.tap(findNodeIdByTestId(mock, 'anim-spring')!);
    await settle();
    expect(
      mock.hostStrOps.some(
        (op) =>
          op.opcode === Opcode.HOST_ANIM_SUBMIT &&
          op.nodeId === boxAId &&
          op.value.startsWith('1ASN'),
      ) ||
        mock.hostStrOps.some((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT && op.nodeId === boxAId),
    ).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'anim-reset')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('0 ms'))).toBe(true);

    host.destroy();
  });

  it('Accessibility page: verifies every A11yProp (0x64 I32 & 0x65 STR) role, state, live region, heading, hidden & testID', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/accessibility/accessibility-page' });
    await settle();

    const headingId = findNodeIdByTestId(mock, 'a11y-heading-primary')!;
    const tabId = findNodeIdByTestId(mock, 'a11y-role-tab')!;
    const checkboxId = findNodeIdByTestId(mock, 'a11y-role-checkbox')!;
    const linkId = findNodeIdByTestId(mock, 'a11y-role-link')!;
    const disabledBtnId = findNodeIdByTestId(mock, 'a11y-role-disabled')!;
    const progressId = findNodeIdByTestId(mock, 'a11y-role-progress')!;
    const politeId = findNodeIdByTestId(mock, 'a11y-live-polite')!;
    const assertiveId = findNodeIdByTestId(mock, 'a11y-live-assertive')!;
    const groupedId = findNodeIdByTestId(mock, 'a11y-grouped-card')!;
    const hiddenId = findNodeIdByTestId(mock, 'a11y-hidden-node')!;

    // Roles & headings
    expect(mock.a11yI32.get(`${headingId}:${A11yProp.ROLE}`)).toBe(A11yRole.HEADER);
    expect(mock.a11yI32.get(`${headingId}:${A11yProp.HEADING}`)).toBe(1);
    expect(mock.a11yI32.get(`${tabId}:${A11yProp.ROLE}`)).toBe(A11yRole.TAB);
    expect(mock.a11yI32.get(`${checkboxId}:${A11yProp.ROLE}`)).toBe(A11yRole.CHECKBOX);
    expect(mock.a11yI32.get(`${linkId}:${A11yProp.ROLE}`)).toBe(A11yRole.LINK);
    expect(mock.a11yI32.get(`${disabledBtnId}:${A11yProp.ROLE}`)).toBe(A11yRole.BUTTON);
    expect(mock.a11yI32.get(`${progressId}:${A11yProp.ROLE}`)).toBe(A11yRole.PROGRESS_BAR);

    // Enabled, hidden, live regions, labels, hints, values
    expect(mock.a11yI32.get(`${groupedId}:${A11yProp.ENABLED}`)).toBe(1);
    expect(mock.a11yI32.get(`${hiddenId}:${A11yProp.HIDDEN}`)).toBe(1);
    expect(mock.a11yI32.get(`${politeId}:${A11yProp.LIVE_REGION}`)).toBe(A11yLiveRegion.POLITE);
    expect(mock.a11yI32.get(`${assertiveId}:${A11yProp.LIVE_REGION}`)).toBe(
      A11yLiveRegion.ASSERTIVE,
    );
    expect(mock.a11yStrings.get(`${tabId}:${A11yProp.LABEL}`)).toBe('Primary tab item');
    expect(mock.a11yStrings.get(`${tabId}:${A11yProp.HINT}`)).toBe(
      'Double tap to toggle selected state',
    );
    expect(mock.a11yStrings.get(`${progressId}:${A11yProp.VALUE}`)).toBe('50%');

    // Initial interactive states
    expect(mock.a11yI32.get(`${tabId}:${A11yProp.STATE}`)).toBe(A11yState.SELECTED);
    expect(mock.a11yI32.get(`${checkboxId}:${A11yProp.STATE}`)).toBe(A11yState.UNCHECKED);
    expect(mock.a11yI32.get(`${disabledBtnId}:${A11yProp.STATE}`)).toBe(A11yState.NORMAL);

    // Toggle states, advance progress, trigger live regions, toggle hidden
    mock.tap(tabId);
    mock.tap(checkboxId);
    mock.tap(disabledBtnId);
    mock.tap(findNodeIdByTestId(mock, 'a11y-progress-step')!);
    mock.tap(findNodeIdByTestId(mock, 'a11y-btn-polite')!);
    mock.tap(findNodeIdByTestId(mock, 'a11y-btn-assertive')!);
    mock.tap(findNodeIdByTestId(mock, 'a11y-toggle-hidden')!);
    await settle();

    expect(mock.a11yI32.get(`${tabId}:${A11yProp.STATE}`)).toBe(A11yState.NORMAL);
    expect(mock.a11yI32.get(`${checkboxId}:${A11yProp.STATE}`)).toBe(A11yState.CHECKED);
    expect(mock.a11yI32.get(`${disabledBtnId}:${A11yProp.STATE}`)).toBe(A11yState.DISABLED);
    expect(mock.a11yStrings.get(`${progressId}:${A11yProp.VALUE}`)).toBe('75%');
    expect(mock.a11yI32.get(`${hiddenId}:${A11yProp.HIDDEN}`)).toBe(0);
    expect(collectAllTexts(host.root).some((t) => t.includes('Polite update #1 announced'))).toBe(
      true,
    );
    expect(collectAllTexts(host.root).some((t) => t.includes('Urgent alert #1 dispatched'))).toBe(
      true,
    );

    host.destroy();
  });

  it('Display & Opacity page: display:none collapses Box B while visibility:hidden preserves Box C layout space', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/display/display-page' });
    await settle();

    const boxA = findNodeIdByTestId(mock, 'display-box-a')!;
    const boxB = findNodeIdByTestId(mock, 'display-box-b')!;
    const boxC = findNodeIdByTestId(mock, 'display-box-c')!;

    const initA = mock.frames.get(boxA)!;
    const initB = mock.frames.get(boxB)!;
    const initC = mock.frames.get(boxC)!;
    expect(initA.w).toBeGreaterThan(80);
    expect(initB.w).toBeGreaterThan(80);
    expect(initC.w).toBeGreaterThan(80);

    // Collapse Box B -> width becomes 0, Box A & Box C expand
    mock.tap(findClickableByText(host.root, 'Box B Display')!.id);
    await settle();
    expect(mock.frames.get(boxB)!.w).toBe(0);
    expect(mock.frames.get(boxB)!.h).toBe(0);
    expect(mock.frames.get(boxA)!.w).toBeGreaterThan(initA.w);
    expect(mock.frames.get(boxC)!.w).toBeGreaterThan(initC.w);

    // Hide Box C via visibility:hidden -> emits HOST_SET_VISIBILITY(HIDDEN) while preserving its positive width
    const expandedCWidth = mock.frames.get(boxC)!.w;
    mock.tap(findClickableByText(host.root, 'Box C Visibility')!.id);
    await settle();
    expect(
      mock.hostOps.some(
        (op) =>
          op.opcode === Opcode.HOST_SET_VISIBILITY &&
          op.nodeId === boxC &&
          op.arg0 === HostVisibility.HIDDEN,
      ),
    ).toBe(true);
    expect(mock.frames.get(boxC)!.w).toBe(expandedCWidth);

    host.destroy();
  });
});
