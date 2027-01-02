import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('@nativescript/core', async () => {
  const [compat, collectionViewWidget, nsCvModule] = await Promise.all([
    import('../../../packages/runtime/compat/core/src/index.js'),
    import('../../../packages/widgets/collection-view/core/src/index.js'),
    import('../../core-dropin/src/collection-view-view.js'),
  ]);
  return {
    ...compat,
    ...collectionViewWidget,
    ...nsCvModule,
  };
});

import {
  CollectionView,
  CollectionViewBase,
  CollectionViewPlugin,
  NsCollectionView,
  colWidthProperty,
  dataPopulatedEvent,
  getLayoutStyle,
  install,
  itemLoadingEvent,
  itemSpacingProperty,
  itemTapEvent,
  itemTemplateProperty,
  itemTemplateSelectorProperty,
  itemTemplatesProperty,
  itemsProperty,
  loadMoreItemsEvent,
  loadMoreThresholdProperty,
  orientationProperty,
  registerLayoutStyle,
  reorderEnabledProperty,
  rowHeightProperty,
  scrollEvent,
  spanSize,
  spanSizeProperty,
  itemReorderStartedEvent,
  itemReorderStartingEvent,
  itemReorderedEvent,
} from '../src/index.js';
import {
  ObservableArray,
  View,
  getElementRegistration,
  getRegisteredModules,
} from '../../../packages/runtime/compat/core/src/index.js';
import {
  cvRow,
  cvText,
  defineCollectionTemplate,
} from '../../../packages/widgets/collection-view/core/src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

describe('@nativescript-community/ui-collectionview drop-in shim', () => {
  it('exports expected community API symbols and extends NsCollectionView', () => {
    expect(CollectionView.prototype).toBeInstanceOf(CollectionViewBase);
    expect(CollectionView.prototype).toBeInstanceOf(NsCollectionView);
    expect(itemsProperty.name).toBe('items');
    expect(itemTemplateProperty.name).toBe('itemTemplate');
    expect(itemTemplatesProperty.name).toBe('itemTemplates');
    expect(itemTemplateSelectorProperty.name).toBe('itemTemplateSelector');
    expect(colWidthProperty.name).toBe('colWidth');
    expect(rowHeightProperty.name).toBe('rowHeight');
    expect(orientationProperty.name).toBe('orientation');
    expect(spanSizeProperty.name).toBe('spanSize');
    expect(spanSize).toBe(spanSizeProperty);
    expect(loadMoreThresholdProperty.name).toBe('loadMoreThreshold');
    expect(itemSpacingProperty.name).toBe('itemSpacing');
    expect(reorderEnabledProperty.name).toBe('reorderEnabled');

    expect(itemTapEvent).toBe('itemTap');
    expect(loadMoreItemsEvent).toBe('loadMoreItems');
    expect(scrollEvent).toBe('scroll');
    expect(CollectionView.itemTapEvent).toBe('itemTap');
    expect(CollectionView.loadMoreItemsEvent).toBe('loadMoreItems');
    expect(CollectionView.scrollEvent).toBe('scroll');
  });

  it('install() registers CollectionView element and module idempotently', () => {
    const ctor1 = install();
    const ctor2 = install();
    expect(ctor1).toBe(CollectionView);
    expect(ctor2).toBe(CollectionView);
    expect(getElementRegistration('CollectionView')?.resolver()).toBe(CollectionView);
    const registeredModules = getRegisteredModules();
    const hasCvModule =
      registeredModules instanceof Set
        ? registeredModules.has('@nativescript-community/ui-collectionview')
        : Array.isArray(registeredModules)
          ? registeredModules.includes('@nativescript-community/ui-collectionview')
          : '@nativescript-community/ui-collectionview' in (registeredModules as Record<string, unknown>);
    expect(hasCvModule).toBe(true);

    const vueRegistered: string[] = [];
    CollectionViewPlugin.install({
      registerElement(name) {
        vueRegistered.push(name);
      },
    });
    expect(vueRegistered).toEqual(['CollectionView']);
  });

  it('forwards colWidth (dp & %), rowHeight, orientation, itemSpacing, and loadMoreThreshold to NsCollectionView', () => {
    const cv = new CollectionView();

    cv.colWidth = '50%';
    expect(cv.spanCount).toBe(2);

    cv.colWidth = '33.33%';
    expect(cv.spanCount).toBe(3);

    cv.colWidth = 140;
    expect(Object.getOwnPropertyDescriptor(NsCollectionView.prototype, 'colWidth')?.get?.call(cv)).toBe(140);

    cv.rowHeight = 72;
    expect(Object.getOwnPropertyDescriptor(NsCollectionView.prototype, 'rowHeight')?.get?.call(cv)).toBe(72);

    cv.orientation = 'horizontal';
    expect(Object.getOwnPropertyDescriptor(NsCollectionView.prototype, 'orientation')?.get?.call(cv)).toBe('horizontal');

    cv.itemSpacing = 8;
    expect(Object.getOwnPropertyDescriptor(NsCollectionView.prototype, 'itemSpacing')?.get?.call(cv)).toBe(8);

    cv.loadMoreThreshold = 6;
    expect(Object.getOwnPropertyDescriptor(NsCollectionView.prototype, 'loadMoreThreshold')?.get?.call(cv)).toBe(6);
  });

  it('supports items (array + ObservableArray), dataPopulated, native templates, keyed templates, and spanSize', () => {
    type Row = { id: number; title: string; kind: 'header' | 'card' };
    const cv = new CollectionView<Row>();

    const populated: number[] = [];
    cv.on(dataPopulatedEvent, () => populated.push(1));

    const headerTpl = defineCollectionTemplate(
      'header',
      cvRow(cvText({ bind: 'title', bold: true })),
      { spanSize: 'full' },
    );
    const cardTpl = defineCollectionTemplate('card', cvRow(cvText({ bind: 'title' })));
    cv.itemTemplates = [headerTpl, cardTpl];
    expect(cv.templates).toHaveLength(2);

    cv.itemTemplateSelector = (item) => item.kind;
    cv.spanSize = (item) => (item.kind === 'header' ? 2 : 1);

    const rows: Row[] = [
      { id: 1, title: 'Section A', kind: 'header' },
      { id: 2, title: 'Card 1', kind: 'card' },
      { id: 3, title: 'Card 2', kind: 'card' },
    ];
    cv.items = rows;
    expect(populated).toHaveLength(1);
    expect(cv.getItemAtIndex(1)?.title).toBe('Card 1');
    expect(cv.getItemTemplateKey(rows[0]!, 0)).toBe('header');
    expect(cv.computeSpanSize(rows[0]!, 0)).toBe(2);
    expect(cv.computeSpanSize(rows[1]!, 1)).toBe(1);

    const obs = new ObservableArray<Row>(rows);
    cv.items = obs;
    expect(cv.getItemAtIndex(2)?.title).toBe('Card 2');

    // Legacy KeyedTemplate + itemLoading event support
    const loadingIndices: number[] = [];
    cv.on(itemLoadingEvent, (ev: any) => loadingIndices.push(ev.index));
    cv.itemTemplates = [
      { key: 'header', createView: () => new View() },
      { key: 'card', createView: () => new View() },
    ];
    const v = cv.getViewForItem(0);
    expect(v).toBeInstanceOf(View);
    expect(v?.bindingContext).toEqual(rows[0]);
    expect(loadingIndices).toEqual([0]);
  });

  it('tracks scroll offsets/visibility, layoutStyle registry, and drag-reorder events', () => {
    const cv = new CollectionView<{ name: string }>();
    cv.items = [{ name: 'A' }, { name: 'B' }, { name: 'C' }];

    const scrollEvents: Array<{ dx: number; dy: number; scrollOffset: number }> = [];
    cv.on(scrollEvent, (ev: any) => {
      scrollEvents.push({ dx: ev.dx, dy: ev.dy, scrollOffset: ev.scrollOffset });
    });

    cv.notify({
      eventName: scrollEvent,
      object: cv,
      offsetX: 0,
      offsetY: 120,
      firstVisible: 1,
      lastVisible: 2,
    } as any);

    expect(cv.verticalOffset).toBe(120);
    expect(cv.findFirstVisibleItemIndex()).toBe(1);
    expect(cv.findLastVisibleItemIndex()).toBe(2);
    expect(cv.isItemAtIndexVisible(1)).toBe(true);
    expect(cv.isItemAtIndexVisible(0)).toBe(false);
    expect(scrollEvents[0]).toEqual({ dx: 0, dy: 120, scrollOffset: 120 });

    const generator = () => ({ kind: 'waterfall' });
    registerLayoutStyle('waterfall', generator);
    expect(getLayoutStyle('waterfall')).toBe(generator);

    const reorderLog: string[] = [];
    cv.reorderEnabled = true;
    cv.on(itemReorderStartingEvent, () => reorderLog.push('starting'));
    cv.on(itemReorderStartedEvent, () => reorderLog.push('started'));
    cv.on(itemReorderedEvent, (ev: any) => reorderLog.push(`reordered:${ev.index}->${ev.targetIndex}`));

    cv.startDragging(0);
    cv.reorderItem(0, 2);
    expect(reorderLog).toEqual(['starting', 'started', 'reordered:0->2']);
  });
});

describe('pack-collectionview-dropin.mjs tarball verification', () => {
  const tmpOut = mkdtempSync(path.join(os.tmpdir(), 'ns-cv-dropin-test-'));

  afterAll(() => {
    rmSync(tmpOut, { recursive: true, force: true });
  });

  it('packs a valid lightweight .tgz with 0 .aar/.so and 0 @ns-experiment/* imports', () => {
    execFileSync(
      process.execPath,
      [
        path.join(repoRoot, 'scripts', 'pack-collectionview-dropin.mjs'),
        `--out-dir=${tmpOut}`,
        '--version=5.5.0-test.0',
      ],
      { cwd: repoRoot, stdio: 'pipe' },
    );

    const tgzPath = path.join(tmpOut, 'nativescript-community-ui-collectionview-5.5.0-test.0.tgz');
    expect(existsSync(tgzPath)).toBe(true);

    const tarList = execFileSync('tar', ['-tzf', tgzPath], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);

    expect(tarList).toContain('package/package.json');
    expect(tarList).toContain('package/index.js');
    expect(tarList).toContain('package/index.d.ts');
    expect(tarList.filter((f) => /\.(aar|so|jar|dex)$/i.test(f))).toEqual([]);

    const pkgJson = JSON.parse(readFileSync(path.join(tmpOut, 'pkg', 'package.json'), 'utf8'));
    expect(pkgJson.name).toBe('@nativescript-community/ui-collectionview');
    expect(pkgJson.peerDependencies['@nativescript/core']).toBe('*');

    const bundleJs = readFileSync(path.join(tmpOut, 'pkg', 'index.js'), 'utf8');
    const bundleDts = readFileSync(path.join(tmpOut, 'pkg', 'index.d.ts'), 'utf8');
    expect(bundleJs).not.toMatch(/@ns-experiment\//);
    expect(bundleDts).not.toMatch(/@ns-experiment\//);
    expect(bundleJs).toMatch(/from ['"]@nativescript\/core['"]/);
    expect(bundleJs).toContain('CollectionView');
    expect(bundleJs).toContain('spanSize');
    expect(bundleJs).toContain('loadMoreItemsEvent');
  }, 60_000);
});
