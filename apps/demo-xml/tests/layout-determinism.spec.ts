import { beforeEach, describe, expect, it } from 'vitest';
import { createNsXmlHostContext, setDialogAdapter } from '@ns-experiment/xml';
import { registerAllXmlModules } from '../src/app.js';
import { demos } from '../src/app/demos.js';
import {
  assertAllVisibleTextsHavePositiveBounds,
  assertNonOverlappingSiblingsRecursive,
  captureLayoutSnapshot,
  collectAllTexts,
  createMockAndroidHarness,
  findNodeIdByTestId,
  settle,
} from './harness.js';

describe('@ns-experiment/demo-xml (Per-page isolated layout, non-overlap & visual determinism)', () => {
  beforeEach(() => {
    registerAllXmlModules();
    setDialogAdapter(null);
  });

  it('Home gallery exposes all 18 demos with positive bounds, zero overlaps, and deterministic layout', async () => {
    expect((globalThis as Record<string, unknown>)['window']).toBeUndefined();
    expect((globalThis as Record<string, unknown>)['document']).toBeUndefined();
    expect(demos.length).toBe(18);

    const mock1 = createMockAndroidHarness(412, 860);
    const host1 = createNsXmlHostContext({ androidRuntime: mock1.bridge });
    host1.mount({ moduleName: 'app-root' });
    await settle();

    const homeTexts = collectAllTexts(host1.root);
    expect(homeTexts.some((t) => t.includes('NativeScript XML'))).toBe(true);
    expect(homeTexts.some((t) => t.includes('MasonKit'))).toBe(true);

    for (const item of demos) {
      expect(homeTexts.some((t) => t.includes(item.title))).toBe(true);
      const navId = findNodeIdByTestId(mock1, `nav-${item.path}`);
      expect(navId, `Missing nav testId for ${item.path}`).not.toBeNull();
      const rect = mock1.frames.get(navId!);
      expect(rect).toBeDefined();
      expect(rect!.w).toBeGreaterThan(200);
      expect(rect!.h).toBe(70);
    }

    assertAllVisibleTextsHavePositiveBounds(mock1, 'Home');
    assertNonOverlappingSiblingsRecursive(mock1, host1.root.id, 'Home');
    const snap1 = captureLayoutSnapshot(mock1, host1.root.id);
    host1.destroy();
    expect(mock1.created.size).toBe(0);

    // Visual regression determinism: second fresh mount produces identical layout geometry
    const mock2 = createMockAndroidHarness(412, 860);
    const host2 = createNsXmlHostContext({ androidRuntime: mock2.bridge });
    host2.mount({ moduleName: 'app-root' });
    await settle();
    const snap2 = captureLayoutSnapshot(mock2, host2.root.id);
    expect(snap2).toEqual(snap1);
    host2.destroy();
    expect(mock2.created.size).toBe(0);
  });

  it.each(demos)(
    'mounts "$path" ($title) cleanly with positive bounds, non-overlapping siblings, deterministic layout & zero node leaks',
    async (item) => {
      const moduleName = `demos/${item.path}/${item.path}-page`;

      const mock1 = createMockAndroidHarness(412, 860);
      const host1 = createNsXmlHostContext({ androidRuntime: mock1.bridge });
      host1.mount({ moduleName });
      await settle();

      expect(host1.getRect(host1.root.id)).toEqual({ x: 0, y: 0, width: 412, height: 860 });

      // Topbar back button is present and positioned cleanly in header band
      const backBtnId = findNodeIdByTestId(mock1, 'back-btn');
      expect(backBtnId, `${item.path} missing demo-topbar back-btn`).not.toBeNull();
      const backRect = mock1.frames.get(backBtnId!)!;
      expect(backRect.w).toBe(92);
      expect(backRect.h).toBe(36);
      expect(backRect.y).toBeLessThan(58);

      // Page title rendered
      const texts = collectAllTexts(host1.root);
      expect(texts.some((t) => t.includes(item.title))).toBe(true);

      // Positive bounds on every visible text/button + zero overlapping siblings across entire tree
      assertAllVisibleTextsHavePositiveBounds(mock1, item.path);
      assertNonOverlappingSiblingsRecursive(mock1, host1.root.id, item.path);

      const snap1 = captureLayoutSnapshot(mock1, host1.root.id);
      expect(snap1.length).toBeGreaterThan(8);

      host1.destroy();
      expect(mock1.created.size, `${item.path} leaked nodes on destroy`).toBe(0);

      // Determinism check: mounting a fresh identical instance yields byte-for-byte identical layout rects
      const mock2 = createMockAndroidHarness(412, 860);
      const host2 = createNsXmlHostContext({ androidRuntime: mock2.bridge });
      host2.mount({ moduleName });
      await settle();

      const snap2 = captureLayoutSnapshot(mock2, host2.root.id);
      expect(snap2).toEqual(snap1);
      host2.destroy();
      expect(mock2.created.size).toBe(0);
    },
  );
});
