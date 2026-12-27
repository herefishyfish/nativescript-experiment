import { beforeEach, describe, expect, it } from 'vitest';
import { WidgetOpcode } from '@ns-experiment/kernel';
import {
  CollectionViewWidget,
  dispatchCollectionViewEvent,
} from '@ns-experiment/widget-collection-view';
import { createNsXmlHostContext, setDialogAdapter } from '@ns-experiment/xml';
import { registerAllXmlModules } from '../src/app.js';
import { onUnloaded as onCollectionViewUnloaded } from '../src/app/demos/collection-view/collection-view-page.js';
import {
  collectAllTexts,
  createMockAndroidHarness,
  findNodeIdByTestId,
  settle,
} from './harness.js';

describe('@ns-experiment/demo-xml (CollectionView widget & teardown)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('CollectionView page: verifies dynamic ns/CollectionView templates, incremental patches, layout switch, event dispatch & clean unload teardown', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'demos/collection-view/collection-view-page' });
    await settle();

    const cvHostId = findNodeIdByTestId(mock, 'collection-view-host')!;
    const dynamicEntry = [...mock.created.entries()].find(
      ([, op]) => op === WidgetOpcode.DYNAMIC,
    );
    expect(dynamicEntry).toBeDefined();
    const cvNodeId = dynamicEntry![0];
    expect(mock.children.get(cvHostId)).toContain(cvNodeId);

    // Dynamic node has positive layout bounds inside collection-view-host
    const cvRect = mock.frames.get(cvNodeId)!;
    expect(cvRect.w).toBeGreaterThan(250);
    expect(cvRect.h).toBe(204);

    // Verify compiled templatesJson (3 templates: section, card, compact) & initial 12 itemsJson
    const templatesRaw = mock.strings.get(
      `${WidgetOpcode.DYNAMIC}:${cvNodeId}:${CollectionViewWidget.propIds.templatesJson}`,
    );
    expect(templatesRaw).toBeDefined();
    const templates = JSON.parse(templatesRaw!) as Array<{ name: string }>;
    expect(templates.map((t) => t.name)).toEqual(['section', 'card', 'compact']);

    const itemsRaw = mock.strings.get(
      `${WidgetOpcode.DYNAMIC}:${cvNodeId}:${CollectionViewWidget.propIds.itemsJson}`,
    );
    expect(itemsRaw).toBeDefined();
    expect((JSON.parse(itemsRaw!) as unknown[]).length).toBe(12);

    // Switch to 2-column grid -> emits spanCount=2
    mock.tap(findNodeIdByTestId(mock, 'cv-layout-grid')!);
    await settle();
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${cvNodeId}:${CollectionViewWidget.propIds.spanCount}`,
      )?.arg0,
    ).toBe(2);

    // Incremental append/update/move/remove patches emit patchItemsJson
    mock.tap(findNodeIdByTestId(mock, 'cv-append')!);
    await settle();
    expect(collectAllTexts(host.root)).toContain('17 / 3');
    const appendPatch = JSON.parse(
      mock.strings.get(
        `${WidgetOpcode.DYNAMIC}:${cvNodeId}:${CollectionViewWidget.propIds.patchItemsJson}`,
      )!,
    ) as Array<{ op: string; items?: unknown[] }>;
    expect(appendPatch[0]?.op).toBe('append');
    expect(appendPatch[0]?.items?.length).toBe(5);

    mock.tap(findNodeIdByTestId(mock, 'cv-update')!);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('Pinned Card #2'))).toBe(true);

    mock.tap(findNodeIdByTestId(mock, 'cv-move')!);
    mock.tap(findNodeIdByTestId(mock, 'cv-remove')!);
    mock.tap(findNodeIdByTestId(mock, 'cv-scroll')!);
    await settle();
    expect(collectAllTexts(host.root)).toContain('16 / 3');
    expect(
      mock.widgetProps.get(
        `${WidgetOpcode.DYNAMIC}:${cvNodeId}:${CollectionViewWidget.propIds.scrollToIndex}`,
      )?.arg0,
    ).toBe(9);

    // Native itemTap & itemAction event routing via dispatchCollectionViewEvent
    expect(dispatchCollectionViewEvent(cvNodeId, 'itemTap', '1')).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('itemTap[#1]:'))).toBe(true);

    expect(dispatchCollectionViewEvent(cvNodeId, 'itemAction', '1:pin')).toBe(true);
    await settle();
    expect(collectAllTexts(host.root).some((t) => t.includes('itemAction[pin@1]:'))).toBe(true);

    // Regression: onUnloaded must detach controllerNodeId from cv-host leaving no dangling child
    const page = host.currentPage!;
    onCollectionViewUnloaded({
      eventName: 'unloaded',
      object: page.element,
      page,
      context: undefined,
      isBackNavigation: true,
    });
    await settle();

    expect(mock.children.get(cvHostId)).toEqual([]);
    expect(mock.created.has(cvNodeId)).toBe(false);
    expect(
      mock.detached.some((d) => d.parentId === cvHostId && d.childId === cvNodeId),
    ).toBe(true);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });

  it('CollectionView back navigation detaches controller child from cv-host before destroying', async () => {
    const mock = createMockAndroidHarness(412, 860);
    const host = createNsXmlHostContext({ androidRuntime: mock.bridge });
    host.mount({ moduleName: 'app-root' });
    await settle();

    mock.tap(findNodeIdByTestId(mock, 'nav-collection-view')!);
    await settle();

    const cvHostId = findNodeIdByTestId(mock, 'collection-view-host')!;
    const cvNodeId = [...mock.created.entries()].find(([, op]) => op === WidgetOpcode.DYNAMIC)![0];
    expect(mock.children.get(cvHostId)).toContain(cvNodeId);

    expect(mock.pressBack()).toBe(true);
    await settle();

    expect(
      mock.detached.some((d) => d.parentId === cvHostId && d.childId === cvNodeId),
    ).toBe(true);
    expect(mock.children.get(cvHostId) ?? []).not.toContain(cvNodeId);
    expect(mock.created.has(cvNodeId)).toBe(false);

    host.destroy();
    expect(mock.created.size).toBe(0);
  });
});
