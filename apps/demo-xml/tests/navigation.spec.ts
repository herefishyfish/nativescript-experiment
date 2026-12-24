import { beforeEach, describe, expect, it } from 'vitest';
import { Opcode, WidgetOpcode } from '@ns-experiment/kernel';
import {
  ActionBarWidget,
  FragmentHostWidget,
  dispatchActionBarEvent,
} from '@ns-experiment/widget-navigation';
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

describe('@ns-experiment/demo-xml (Pages, ActionBars & Transitions — FragmentHost + Toolbar + M3)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('verifies native Toolbar (ns/ActionBar), XML ActionBar, M3/Cupertino transitions, preserved state, pop/popToRoot/clearHistory & Back', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'app-root' });
    await settle();

    // Open Pages, ActionBars & Transitions from Home gallery
    mock.tap(findNodeIdByTestId(mock, 'nav-navigation')!);
    await settle();

    const rootScreenId = findNodeIdByTestId(mock, 'nav-screen-root-1')!;
    const rootToolbarSlotId = findNodeIdByTestId(mock, 'native-toolbar-slot-root-1')!;
    expect(rootScreenId).not.toBeNull();
    expect(rootToolbarSlotId).not.toBeNull();
    expect(mock.frames.get(rootScreenId)!.w).toBe(412);
    expect(mock.frames.get(rootScreenId)!.h).toBe(802);
    expect(mock.frames.get(rootToolbarSlotId)!.h).toBe(58);

    // Real native Android Toolbar ("ns/ActionBar") dynamic widget mounted inside slot
    const rootToolbarNodeId = (mock.children.get(rootToolbarSlotId) ?? [])[0]!;
    expect(rootToolbarNodeId).toBeDefined();
    expect(mock.created.get(rootToolbarNodeId)).toBe(WidgetOpcode.DYNAMIC);
    expect(mock.frames.get(rootToolbarNodeId)!.w).toBe(412);
    expect(mock.frames.get(rootToolbarNodeId)!.h).toBe(58);
    expect(
      mock.strings.get(
        `${WidgetOpcode.DYNAMIC}:${rootToolbarNodeId}:${ActionBarWidget.propIds.title}`,
      ),
    ).toBe('Root Page');
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${rootToolbarNodeId}:${ActionBarWidget.propIds.showBackButton}`,
      )?.arg0,
    ).toBe(0);

    assertAllVisibleTextsHavePositiveBounds(mock, 'Navigation-Root-NativeToolbar');
    assertNonOverlappingSiblingsRecursive(mock, rootScreenId, 'Navigation-Root-NativeToolbar');

    // Native Toolbar actionTap ('style') cycles ActionBar style (Elevated -> Accent -> Compact 48dp)
    expect(dispatchActionBarEvent(rootToolbarNodeId, 'actionTap', 'style')).toBe(true);
    expect(dispatchActionBarEvent(rootToolbarNodeId, 'actionTap', 'style')).toBe(true);
    await settle();
    expect(mock.frames.get(rootToolbarNodeId)!.h).toBe(48);

    // Switch chrome mode to declarative XML <ActionBar> and verify its height & items
    mock.tap(findNodeIdByTestId(mock, 'chrome-xml-root-1')!);
    await settle();
    const rootActionBarId = findNodeIdByTestId(mock, 'action-bar-root-1')!;
    expect(rootActionBarId).not.toBeNull();
    expect(mock.frames.get(rootActionBarId)!.h).toBe(48);
    expect(findNodeIdByTestId(mock, 'action-bar-back-root-1')).toBeNull();
    mock.tap(findNodeIdByTestId(mock, 'ab-style-elevated-root-1')!);
    await settle();
    expect(mock.frames.get(rootActionBarId)!.h).toBe(60);

    // Switch back to Native Toolbar chrome
    mock.tap(findNodeIdByTestId(mock, 'chrome-native-root-1')!);
    await settle();
    expect(mock.frames.get(rootToolbarNodeId)!.h).toBe(58);

    // Mutate Root page counter & TextField note before pushing so we verify state preservation
    mock.tap(findNodeIdByTestId(mock, 'local-inc-root-1')!);
    mock.tap(findNodeIdByTestId(mock, 'local-inc-root-1')!);
    const rootNoteId = findNodeIdByTestId(mock, 'local-note-root-1')!;
    mock.uiListener?.onNodeValueEvent?.(rootNoteId, 'textChange', 'Root saved draft');
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Page Counter: 3'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Saved Note: Root saved draft'))).toBe(
      true,
    );

    // Push Detail #2 via native Toolbar actionTap ('next') with default M3 Shared-Axis X transition
    const m3xBefore = mock.hostStrOps.length;
    expect(dispatchActionBarEvent(rootToolbarNodeId, 'actionTap', 'next')).toBe(true);
    await settle();

    const detailScreenId = findNodeIdByTestId(mock, 'nav-screen-detail-2')!;
    const detailToolbarSlotId = findNodeIdByTestId(mock, 'native-toolbar-slot-detail-2')!;
    const detailToolbarNodeId = (mock.children.get(detailToolbarSlotId) ?? [])[0]!;
    expect(detailScreenId).not.toBeNull();
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${detailToolbarNodeId}:${ActionBarWidget.propIds.showBackButton}`,
      )?.arg0,
    ).toBe(1);
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 2'))).toBe(true);
    expect(
      collectAllTexts(host.root).some((t) => t.includes('Stack: Root Page › Detail #2')),
    ).toBe(true);

    // M3 shared-axis-x emits 2 NSA1 slabs (entering Detail + outgoing Root shift/dim)
    const m3xSubmits = mock.hostStrOps
      .slice(m3xBefore)
      .filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT);
    expect(m3xSubmits.some((op) => op.nodeId === detailScreenId)).toBe(true);
    expect(m3xSubmits.some((op) => op.nodeId === rootScreenId)).toBe(true);

    // Switch to M3 Zoom Z (shared-axis-z) and push Settings #3
    mock.tap(findNodeIdByTestId(mock, 'trans-shared-axis-z-detail-2')!);
    await settle();
    const zoomBefore = mock.hostStrOps.length;
    mock.tap(findNodeIdByTestId(mock, 'btn-push-detail-2')!);
    await settle();

    const settingsScreenId = findNodeIdByTestId(mock, 'nav-screen-settings-3')!;
    expect(settingsScreenId).not.toBeNull();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 3'))).toBe(true);
    const zoomSubmits = mock.hostStrOps
      .slice(zoomBefore)
      .filter((op) => op.opcode === Opcode.HOST_ANIM_SUBMIT);
    expect(zoomSubmits.some((op) => op.nodeId === settingsScreenId)).toBe(true);
    expect(zoomSubmits.some((op) => op.nodeId === detailScreenId)).toBe(true);

    // Native Toolbar navigationTap pops Settings #3 -> Detail #2
    const settingsToolbarSlotId = findNodeIdByTestId(mock, 'native-toolbar-slot-settings-3')!;
    const settingsToolbarNodeId = (mock.children.get(settingsToolbarSlotId) ?? [])[0]!;
    expect(dispatchActionBarEvent(settingsToolbarNodeId, 'navigationTap', '')).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 2'))).toBe(true);

    // Switch to Modal, push Settings #3, then test Android hardware Back
    mock.tap(findNodeIdByTestId(mock, 'trans-modal-detail-2')!);
    mock.tap(findNodeIdByTestId(mock, 'btn-push-detail-2')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 3'))).toBe(true);
    expect(mock.pressBack()).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 2'))).toBe(true);

    // Switch to Fade-Through, push Settings #3, then Pop to Root and verify preserved Root state
    mock.tap(findNodeIdByTestId(mock, 'trans-fade-through-detail-2')!);
    mock.tap(findNodeIdByTestId(mock, 'btn-push-detail-2')!);
    await settle();
    mock.tap(findNodeIdByTestId(mock, 'btn-pop-root-settings-3')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 1'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Page Counter: 3'))).toBe(true);
    expect(collectAllTexts(host.root).some((t) => t.includes('Saved Note: Root saved draft'))).toBe(
      true,
    );

    // Switch to None (instant), push Detail #2, and test Clear History
    mock.tap(findNodeIdByTestId(mock, 'trans-none-root-1')!);
    mock.tap(findNodeIdByTestId(mock, 'btn-push-root-1')!);
    await settle();
    mock.tap(findNodeIdByTestId(mock, 'btn-clear-detail-2')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Depth: 1'))).toBe(true);
    expect(findNodeIdByTestId(mock, 'nav-screen-root-1')).toBeNull();

    // Hardware Back at stack depth 1 returns cleanly to Home gallery
    expect(mock.pressBack()).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('NativeScript XML'))).toBe(true);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });

  it('drives real AndroidX ns/FragmentHost transactions, yields OS Predictive Back, and syncs OS fragmentPop events', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const fragmentBridge = {
      ...mock.bridge,
      hasFragmentHostSupport: () => true,
    };

    const host = createNsXmlHostContext({ androidRuntime: fragmentBridge });
    host.mount({ moduleName: 'app-root' });
    await settle();

    mock.tap(findNodeIdByTestId(mock, 'nav-navigation')!);
    await settle();

    const viewportId = findNodeIdByTestId(mock, 'nav-stack-viewport')!;
    const fragHostNodeId = (mock.children.get(viewportId) ?? [])[0]!;
    expect(fragHostNodeId).toBeDefined();
    expect(mock.created.get(fragHostNodeId)).toBe(WidgetOpcode.DYNAMIC);
    expect(mock.frames.get(fragHostNodeId)!.w).toBe(412);
    expect(mock.frames.get(fragHostNodeId)!.h).toBe(802);

    // Initial setRoot FragmentTransaction dispatched
    const rootCmdRaw = mock.strings.get(
      `${WidgetOpcode.DYNAMIC}:${fragHostNodeId}:${FragmentHostWidget.propIds.commandJson}`,
    );
    expect(rootCmdRaw).toBeDefined();
    const rootCmd = JSON.parse(rootCmdRaw!) as { op: string; key: string; nodeId: number };
    expect(rootCmd.op).toBe('setRoot');
    expect(rootCmd.key).toBe('screen-root');
    expect(rootCmd.nodeId).toBeGreaterThan(0);

    // At depth 1 inside navigation demo, JS back handler is installed to return to Home
    expect(mock.backListener).not.toBeNull();

    // Push Detail #2 with M3 Shared-Axis X -> dispatches real Fragment push command & yields OS Back!
    mock.tap(findNodeIdByTestId(mock, 'btn-push-root-1')!);
    await settle();

    const pushCmd = JSON.parse(
      mock.strings.get(
        `${WidgetOpcode.DYNAMIC}:${fragHostNodeId}:${FragmentHostWidget.propIds.commandJson}`,
      )!,
    ) as { op: string; key: string; nodeId: number; transition: string; addToBackStack: boolean };
    expect(pushCmd.op).toBe('push');
    expect(pushCmd.transition).toBe('shared-axis-x');
    expect(pushCmd.addToBackStack).toBe(true);

    // CRITICAL: When fragment-backed and depth > 1, JS clears host back handler so AndroidX
    // FragmentManager 1.8+ runs native OS Predictive Back on <objectAnimator> XML transitions!
    expect(mock.backListener).toBeNull();

    // Simulate Android OS Predictive Back popping Detail #2 natively
    mock.uiListener?.onNodeValueEvent?.(
      fragHostNodeId,
      'fragmentPop',
      JSON.stringify({
        key: pushCmd.key,
        nodeId: pushCmd.nodeId,
        remainingKeys: ['screen-root'],
        backStackCount: 0,
      }),
    );
    mock.uiListener?.onNodeValueEvent?.(
      fragHostNodeId,
      'fragmentDestroyed',
      JSON.stringify({ key: pushCmd.key, nodeId: pushCmd.nodeId }),
    );
    await settle();

    // Detail #2 unmounted, stack depth synced back to 1, and JS back handler restored for Home return!
    expect(findNodeIdByTestId(mock, 'nav-screen-detail-2')).toBeNull();
    expect(mock.backListener).not.toBeNull();

    // Pressing Back at depth 1 returns cleanly to Demos Home gallery
    expect(mock.pressBack()).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('NativeScript XML'))).toBe(true);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });
});
