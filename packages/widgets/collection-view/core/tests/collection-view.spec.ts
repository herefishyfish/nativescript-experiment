import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  CommandProducer,
  CommandRingBuffer,
  CommandRingReader,
  Opcode,
  WidgetOpcode,
  decodeSlabUtf8,
  f32ToU32,
  resetWireRegistry,
  syncWireRegistry,
  u32ToF32,
  type DecodedCommand,
} from '@ns-experiment/kernel';
import { ObservableArray } from '@ns-experiment/compat';
import {
  COLLECTION_VIEW_WIDGET_NAME,
  CollectionViewController,
  CollectionViewOrientation,
  CollectionViewWidget,
  cvBadge,
  cvBox,
  cvCol,
  cvImage,
  cvRow,
  cvStack,
  cvText,
  defineCollectionTemplate,
  dispatchCollectionViewEvent,
  normalizeCollectionTemplates,
  parseItemTapPayload,
  parseScrollPayload,
  scrollCollectionViewToIndex,
} from '../src/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

interface CapturedCommand extends DecodedCommand {
  readonly payloadText?: string | undefined;
}

function drainAll(ring: CommandRingBuffer): CapturedCommand[] {
  const out: CapturedCommand[] = [];
  CommandRingReader.attach(ring).drain((cmd) => {
    out.push({
      opcode: cmd.opcode,
      flags: cmd.flags,
      propId: cmd.propId,
      nodeId: cmd.nodeId,
      arg0: cmd.arg0,
      arg1: cmd.arg1,
      ...(cmd.slabBytes !== undefined
        ? { slabBytes: cmd.slabBytes, payloadText: decodeSlabUtf8(cmd.slabBytes) }
        : {}),
    });
  });
  return out;
}

function createTestProducer(): { ring: CommandRingBuffer; producer: CommandProducer } {
  const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 128 * 1024 });
  const producer = new CommandProducer(ring);
  return { ring, producer };
}

describe('@ns-experiment/widget-collection-view', () => {
  beforeEach(() => {
    resetWireRegistry({ keepSchemas: true });
  });

  describe('Zero-opcode Dynamic Wire Registry protocol', () => {
    it('registers ns/CollectionView via defineNativeWidget and respects arbitrary native handshake IDs', () => {
      const customProps: Record<string, number> = {};
      const keys = Object.keys(CollectionViewWidget.schema.props).reverse();
      keys.forEach((k, idx) => {
        customProps[k] = 500 + idx;
      });

      syncWireRegistry({
        version: 1,
        backends: { dynamic: 15, standard: 1 },
        widgets: {
          [COLLECTION_VIEW_WIDGET_NAME]: {
            id: 777,
            backendId: 15,
            props: customProps,
          },
        },
      });

      expect(CollectionViewWidget.widgetTypeId).toBe(777);
      expect(CollectionViewWidget.backendId).toBe(15);
      expect(CollectionViewWidget.propIds.itemsJson).toBe(customProps['itemsJson']);
      expect(CollectionViewWidget.propIds.scrollToIndex).toBe(customProps['scrollToIndex']);

      const { ring, producer } = createTestProducer();
      const nodeId = CollectionViewWidget.create(producer);
      CollectionViewWidget.set(producer, nodeId, 'spanCount', 3);
      scrollCollectionViewToIndex(producer, nodeId, 42, true);

      const cmds = drainAll(ring);
      expect(cmds).toHaveLength(3);

      expect(cmds[0]!.opcode).toBe(Opcode.CREATE_DYNAMIC);
      expect(cmds[0]!.propId).toBe(777);
      expect(cmds[0]!.arg0).toBe(15);

      expect(cmds[1]!.opcode).toBe(WidgetOpcode.DYNAMIC);
      expect(cmds[1]!.propId).toBe(customProps['spanCount']);
      expect(cmds[1]!.arg0).toBe(3);

      expect(cmds[2]!.opcode).toBe(WidgetOpcode.DYNAMIC);
      expect(cmds[2]!.propId).toBe(customProps['scrollToIndex']);
      expect(cmds[2]!.arg0).toBe(42);
      expect(cmds[2]!.arg1).toBe(1);
    });

    it('matches every TS schema property name 1-to-1 with Kotlin NsCollectionViewPlugin handlers', () => {
      const androidPkgRoot = path.join(pkgRoot, '..', 'android');
      const pluginKt = readFileSync(
        path.join(
          androidPkgRoot,
          'platforms',
          'android',
          'src',
          'main',
          'java',
          'org',
          'nativescript',
          'experiment',
          'collectionview',
          'NsCollectionViewPlugin.kt',
        ),
        'utf8',
      );
      const ktPropMatches = [
        ...pluginKt.matchAll(/on(?:Str|I32|I32Pair|Bool|F32|Color|RgbaColor)Prop\(\s*"([^"]+)"\s*\)/g),
      ].map((m) => m[1]!);

      const tsPropKeys = Object.keys(CollectionViewWidget.schema.props).sort();
      expect(ktPropMatches.sort()).toEqual(tsPropKeys);
    });

    it('ships zero-Mason, zero-Glide include.gradle and valid ServiceLoader SPI', () => {
      const androidPkgRoot = path.join(pkgRoot, '..', 'android');
      const includeGradle = readFileSync(
        path.join(androidPkgRoot, 'platforms', 'android', 'include.gradle'),
        'utf8',
      );
      expect(includeGradle).toContain('androidx.recyclerview:recyclerview:1.3.2');
      expect(includeGradle.toLowerCase()).not.toContain('mason');
      expect(includeGradle.toLowerCase()).not.toContain('glide');

      const spiFile = readFileSync(
        path.join(
          androidPkgRoot,
          'platforms',
          'android',
          'src',
          'main',
          'resources',
          'META-INF',
          'services',
          'org.nativescript.experiment.NsWidgetPlugin',
        ),
        'utf8',
      ).trim();
      expect(spiFile).toBe('org.nativescript.experiment.collectionview.NsCollectionViewPlugin');
    });
  });

  describe('Declarative template DSL', () => {
    it('builds nested multi-template schemas with full-width headers and media cards', () => {
      const headerTpl = defineCollectionTemplate(
        'header',
        cvRow(
          { padding: [8, 12], bgColor: '#F3F4F6' },
          cvText({ bind: 'title', fontSize: 13, bold: true, color: '#6B7280' }),
        ),
        { spanSize: 'full', height: 36 },
      );

      const cardTpl = defineCollectionTemplate(
        'card',
        cvCol(
          { bgColor: '#FFFFFF', cornerRadius: 12, padding: 10, gap: 6 },
          cvBox(
            { width: 'match', height: 120 },
            cvImage({
              bind: 'image',
              width: 'match',
              height: 120,
              cornerRadius: 8,
              scaleType: 'centerCrop',
              placeholderColor: '#E5E7EB',
            }),
            cvBadge({
              bind: 'tag',
              bgBind: 'tagColor',
              alignSelf: 'top-end',
              margin: 6,
            }),
          ),
          cvText({ bind: 'title', fontSize: 15, bold: true, maxLines: 1, ellipsize: 'end' }),
          cvText({
            bind: 'subtitle',
            fontSize: 12,
            color: '#6B7280',
            colorBind: 'subtitleColor',
            visibleBind: 'hasSubtitle',
            maxLines: 2,
          }),
        ),
        { spanSize: 1 },
      );

      expect(cvStack).toBe(cvBox);
      const normalized = normalizeCollectionTemplates([headerTpl, cardTpl]);
      expect(normalized).toHaveLength(2);
      expect(normalized[0]!.name).toBe('header');
      expect(normalized[0]!.spanSize).toBe('full');
      expect(normalized[0]!.height).toBe(36);
      expect(normalized[1]!.root.type).toBe('col');

      // Also supports map shorthand
      const fromMap = normalizeCollectionTemplates({
        default: cvRow(cvText({ bind: 'title' })),
        header: headerTpl,
      });
      expect(fromMap.map((t) => t.name)).toEqual(['default', 'header']);
    });

    it('rejects duplicate template names and invalid spanSize / height', () => {
      const leaf = cvText({ bind: 'title' });
      expect(() => defineCollectionTemplate('   ', leaf)).toThrow(RangeError);
      expect(() => defineCollectionTemplate('bad', leaf, { spanSize: 0 })).toThrow(RangeError);
      expect(() => defineCollectionTemplate('bad', leaf, { height: -10 })).toThrow(RangeError);
      expect(() =>
        normalizeCollectionTemplates([
          defineCollectionTemplate('dup', leaf),
          defineCollectionTemplate('dup', leaf),
        ]),
      ).toThrow(/Duplicate collection template name/);
    });
  });

  describe('CollectionViewController mutations & incremental diffs', () => {
    interface FeedItem {
      id: number;
      title: string;
      _template?: string;
    }

    it('emits creation, layout props, templatesJson, and itemsJson cleanly', () => {
      const { ring, producer } = createTestProducer();
      const ctrl = new CollectionViewController<FeedItem>(producer, {
        orientation: 'vertical',
        spanCount: 2,
        colWidth: 180,
        rowHeight: 96,
        itemSpacing: 8,
        loadMoreThreshold: 6,
        scrollThrottleMs: 32,
        backgroundColor: '#112233',
        recyclePoolSize: 20,
        templateKeyField: 'kind',
        templates: {
          default: cvRow(cvText({ bind: 'title' })),
        },
        items: [
          { id: 1, title: 'Alpha' },
          { id: 2, title: 'Beta' },
        ],
      });

      const cmds = drainAll(ring);
      expect(cmds[0]!.opcode).toBe(Opcode.CREATE_DYNAMIC);
      expect(cmds[0]!.nodeId).toBe(ctrl.nodeId);

      const props = CollectionViewWidget.propIds;
      const byProp = new Map(cmds.slice(1).map((c) => [c.propId, c]));

      expect(byProp.get(props.templateKeyField)?.payloadText).toBe('kind');
      expect(byProp.get(props.orientation)?.arg0).toBe(CollectionViewOrientation.VERTICAL);
      expect(byProp.get(props.spanCount)?.arg0).toBe(2);
      expect(u32ToF32(byProp.get(props.colWidth)!.arg0)).toBeCloseTo(180);
      expect(u32ToF32(byProp.get(props.rowHeight)!.arg0)).toBeCloseTo(96);
      expect(u32ToF32(byProp.get(props.itemSpacing)!.arg0)).toBeCloseTo(8);
      expect(byProp.get(props.loadMoreThreshold)?.arg0).toBe(6);
      expect(byProp.get(props.scrollThrottleMs)?.arg0).toBe(32);
      expect(byProp.get(props.backgroundColor)?.arg0).toBe(0xff112233 >>> 0);
      expect(byProp.get(props.recyclePoolSize)?.arg0).toBe(20);
      expect(JSON.parse(byProp.get(props.templatesJson)!.payloadText!)).toHaveLength(1);
      expect(JSON.parse(byProp.get(props.itemsJson)!.payloadText!)).toEqual([
        { id: 1, title: 'Alpha' },
        { id: 2, title: 'Beta' },
      ]);
      expect(ctrl.itemCount).toBe(2);

      ctrl.destroy();
    });

    it('emits incremental patchItemsJson for append, insert, update, move, remove without full reloads', () => {
      const { ring, producer } = createTestProducer();
      const ctrl = new CollectionViewController<FeedItem>(producer, {
        items: [
          { id: 1, title: 'A' },
          { id: 2, title: 'B' },
        ],
      });
      drainAll(ring);

      ctrl.appendItems([{ id: 3, title: 'C' }]);
      ctrl.insertItems(1, [{ id: 10, title: 'Inserted' }]);
      ctrl.updateItem(0, { id: 1, title: 'A-updated' });
      ctrl.moveItem(3, 0);
      ctrl.removeItems(2, 1);

      // Out-of-bounds / empty no-ops should NOT emit wire commands
      ctrl.appendItems([]);
      ctrl.removeItems(99, 1);
      ctrl.updateItem(-1, { id: 0, title: 'nope' });
      ctrl.moveItem(1, 1);

      const cmds = drainAll(ring);
      expect(cmds).toHaveLength(5);
      for (const cmd of cmds) {
        expect(cmd.opcode).toBe(WidgetOpcode.DYNAMIC);
        expect(cmd.propId).toBe(CollectionViewWidget.propIds.patchItemsJson);
      }

      expect(JSON.parse(cmds[0]!.payloadText!)).toEqual([
        { op: 'append', items: [{ id: 3, title: 'C' }] },
      ]);
      expect(JSON.parse(cmds[1]!.payloadText!)).toEqual([
        { op: 'insert', index: 1, items: [{ id: 10, title: 'Inserted' }] },
      ]);
      expect(JSON.parse(cmds[2]!.payloadText!)).toEqual([
        { op: 'update', index: 0, item: { id: 1, title: 'A-updated' } },
      ]);
      expect(JSON.parse(cmds[3]!.payloadText!)).toEqual([{ op: 'move', from: 3, to: 0 }]);
      expect(JSON.parse(cmds[4]!.payloadText!)).toEqual([{ op: 'remove', index: 2, count: 1 }]);

      expect(ctrl.getItems()).toEqual([
        { id: 3, title: 'C' },
        { id: 1, title: 'A-updated' },
        { id: 2, title: 'B' },
      ]);
      ctrl.destroy();
    });

    it('supports horizontal orientation and scrollToIndex animated/instant', () => {
      const { ring, producer } = createTestProducer();
      const ctrl = new CollectionViewController<FeedItem>(producer);
      drainAll(ring);

      ctrl.setOrientation('horizontal').scrollToIndex(15, false).scrollToIndex(25, true);

      const cmds = drainAll(ring);
      expect(cmds).toHaveLength(3);
      expect(cmds[0]!.propId).toBe(CollectionViewWidget.propIds.orientation);
      expect(cmds[0]!.arg0).toBe(CollectionViewOrientation.HORIZONTAL);

      expect(cmds[1]!.propId).toBe(CollectionViewWidget.propIds.scrollToIndex);
      expect(cmds[1]!.arg0).toBe(15);
      expect(cmds[1]!.arg1).toBe(0);

      expect(cmds[2]!.propId).toBe(CollectionViewWidget.propIds.scrollToIndex);
      expect(cmds[2]!.arg0).toBe(25);
      expect(cmds[2]!.arg1).toBe(1);
      ctrl.destroy();
    });

    it('emits contentInsetTop, contentInsetBottom, and scrollLinkedJson for UI-thread scroll linking', () => {
      const { ring, producer } = createTestProducer();
      const links = [
        {
          targetNodeId: 42,
          inputStartDp: 0,
          inputEndDp: 180,
          translateY: [0, -180] as readonly [number, number],
          opacity: [1, 0] as readonly [number, number],
        },
        {
          targetNodeId: 43,
          inputStartDp: 0,
          inputEndDp: 180,
          scaleX: [1, 0.48] as readonly [number, number],
          scaleY: [1, 0.48] as readonly [number, number],
        },
      ];
      const ctrl = new CollectionViewController<FeedItem>(producer, {
        contentInsetTop: 280,
        contentInsetBottom: 24,
        scrollLinks: links,
      });

      const initCmds = drainAll(ring);
      const props = CollectionViewWidget.propIds;
      const byProp = new Map(initCmds.slice(1).map((c) => [c.propId, c]));
      expect(u32ToF32(byProp.get(props.contentInsetTop)!.arg0)).toBeCloseTo(280);
      expect(u32ToF32(byProp.get(props.contentInsetBottom)!.arg0)).toBeCloseTo(24);
      expect(JSON.parse(byProp.get(props.scrollLinkedJson)!.payloadText!)).toEqual(links);

      ctrl.setContentInsetTop(320).setContentInsetBottom(0).setScrollLinks([]);
      const updateCmds = drainAll(ring);
      expect(updateCmds).toHaveLength(3);
      expect(u32ToF32(updateCmds[0]!.arg0)).toBeCloseTo(320);
      expect(u32ToF32(updateCmds[1]!.arg0)).toBeCloseTo(0);
      expect(JSON.parse(updateCmds[2]!.payloadText!)).toEqual([]);
      ctrl.destroy();
    });
  });

  describe('ObservableArray auto-diff bridge', () => {
    interface Row {
      id: number;
      title: string;
    }

    it('translates ObservableArray push, unshift, pop, shift, setItem, and splice into native range patches', () => {
      const { ring, producer } = createTestProducer();
      const arr = new ObservableArray<Row>([
        { id: 1, title: 'One' },
        { id: 2, title: 'Two' },
      ]);

      const ctrl = new CollectionViewController<Row>(producer);
      drainAll(ring);

      const disconnect = ctrl.connectObservableArray(arr);

      // Initial snapshot uses itemsJson
      const initCmds = drainAll(ring);
      expect(initCmds).toHaveLength(1);
      expect(initCmds[0]!.propId).toBe(CollectionViewWidget.propIds.itemsJson);
      expect(ctrl.itemCount).toBe(2);

      // push -> append
      arr.push({ id: 3, title: 'Three' }, { id: 4, title: 'Four' });
      // unshift -> insert at 0
      arr.unshift({ id: 0, title: 'Zero' });
      // setItem -> single update
      arr.setItem(2, { id: 2, title: 'Two*' });
      // pop -> remove last
      arr.pop();
      // shift -> remove 0
      arr.shift();
      // splice same-length replace -> update range
      arr.splice(0, 2, { id: 10, title: 'Ten' }, { id: 20, title: 'Twenty' });
      // splice mixed remove + insert -> atomic [remove, insert]
      arr.splice(1, 1, { id: 21, title: '21' }, { id: 22, title: '22' });

      const patchCmds = drainAll(ring);
      expect(patchCmds).toHaveLength(7);
      const payloads = patchCmds.map((c) => {
        expect(c.propId).toBe(CollectionViewWidget.propIds.patchItemsJson);
        return JSON.parse(c.payloadText!);
      });

      expect(payloads[0]).toEqual([
        {
          op: 'append',
          items: [
            { id: 3, title: 'Three' },
            { id: 4, title: 'Four' },
          ],
        },
      ]);
      expect(payloads[1]).toEqual([
        { op: 'insert', index: 0, items: [{ id: 0, title: 'Zero' }] },
      ]);
      expect(payloads[2]).toEqual([
        { op: 'update', index: 2, item: { id: 2, title: 'Two*' } },
      ]);
      expect(payloads[3]).toEqual([{ op: 'remove', index: 4, count: 1 }]);
      expect(payloads[4]).toEqual([{ op: 'remove', index: 0, count: 1 }]);
      expect(payloads[5]).toEqual([
        {
          op: 'update',
          index: 0,
          items: [
            { id: 10, title: 'Ten' },
            { id: 20, title: 'Twenty' },
          ],
        },
      ]);
      expect(payloads[6]).toEqual([
        { op: 'remove', index: 1, count: 1 },
        {
          op: 'insert',
          index: 1,
          items: [
            { id: 21, title: '21' },
            { id: 22, title: '22' },
          ],
        },
      ]);

      expect(ctrl.getItems()).toEqual(arr.toArray());

      // Disconnect stops further propagation
      disconnect();
      arr.push({ id: 99, title: 'Ignored' });
      expect(drainAll(ring)).toHaveLength(0);
      expect(ctrl.itemCount).toBe(4);

      ctrl.destroy();
    });
  });

  describe('Native event enrichment & lifecycle cleanup', () => {
    it('routes itemTap, loadMoreItems, and opt-in scroll events and cleans up on destroy', () => {
      const { ring, producer } = createTestProducer();
      const ctrl = new CollectionViewController(producer, {
        items: [
          { id: 'a', title: 'First' },
          { id: 'b', title: 'Second' },
          { id: 'c', title: 'Third' },
        ],
      });
      drainAll(ring);

      const taps: Array<{ index: number; item: unknown }> = [];
      const loadMores: number[] = [];
      const scrolls: Array<{ offsetX: number; offsetY: number; firstVisible: number; lastVisible: number }> = [];

      ctrl.onItemTap((e) => taps.push({ index: e.index, item: e.item }));
      ctrl.onLoadMore((e) => loadMores.push(e.itemCount));

      // Attaching first scroll listener automatically enables native scrollEventsEnabled
      const unsubScroll = ctrl.onScroll((e) =>
        scrolls.push({
          offsetX: e.offsetX,
          offsetY: e.offsetY,
          firstVisible: e.firstVisible,
          lastVisible: e.lastVisible,
        }),
      );

      let cmds = drainAll(ring);
      expect(cmds).toHaveLength(1);
      expect(cmds[0]!.propId).toBe(CollectionViewWidget.propIds.scrollEventsEnabled);
      expect(cmds[0]!.arg0).toBe(1);

      expect(dispatchCollectionViewEvent(ctrl.nodeId, 'itemTap', '1')).toBe(true);
      expect(dispatchCollectionViewEvent(ctrl.nodeId, 'loadMoreItems', '3')).toBe(true);
      expect(dispatchCollectionViewEvent(ctrl.nodeId, 'scroll', '0,420,5,14')).toBe(true);

      expect(taps).toEqual([{ index: 1, item: { id: 'b', title: 'Second' } }]);
      expect(loadMores).toEqual([3]);
      expect(scrolls).toEqual([{ offsetX: 0, offsetY: 420, firstVisible: 5, lastVisible: 14 }]);

      // Removing last scroll listener automatically disables native scrollEventsEnabled
      unsubScroll();
      cmds = drainAll(ring);
      expect(cmds).toHaveLength(1);
      expect(cmds[0]!.propId).toBe(CollectionViewWidget.propIds.scrollEventsEnabled);
      expect(cmds[0]!.arg0).toBe(0);

      // Payload parsers tolerate malformed input safely
      expect(parseItemTapPayload('not-a-number')).toBe(-1);
      expect(parseScrollPayload('')).toEqual({
        offsetX: 0,
        offsetY: 0,
        firstVisible: -1,
        lastVisible: -1,
      });

      // Destroy with destroyNativeNode = true emits DESTROY_NODE & unregisters router
      ctrl.destroy(true);
      cmds = drainAll(ring);
      expect(cmds).toHaveLength(1);
      expect(cmds[0]!.opcode).toBe(Opcode.DESTROY_NODE);
      expect(cmds[0]!.nodeId).toBe(ctrl.nodeId);
      expect(dispatchCollectionViewEvent(ctrl.nodeId, 'itemTap', '0')).toBe(false);
      expect(() => ctrl.setSpanCount(3)).toThrow(/destroyed/);

      // Keep f32ToU32 import exercised cleanly
      expect(f32ToU32(1.5)).toBeGreaterThan(0);
    });

    it('auto-chunks large setItems and appendItems payloads below 96 KB / 32 items and flushes between chunks', () => {
      const ring = CommandRingBuffer.create({ capacity: 1024, slabCapacity: 256 * 1024 });
      const producer = new CommandProducer(ring);
      const drainedBatches: CapturedCommand[][] = [];
      let flushCount = 0;

      const flush = (): void => {
        flushCount += 1;
        drainedBatches.push(drainAll(ring));
      };

      const ctrl = new CollectionViewController(producer, { flushChunk: flush });
      flush();
      drainedBatches.length = 0;
      flushCount = 0;

      // 1) Item-count chunking: 100 items -> 4 chunks (32 + 32 + 32 + 4), 3 intermediate flushes
      const many = Array.from({ length: 100 }, (_, i) => ({
        id: i,
        title: `Post #${i}`,
        body: 'x'.repeat(200),
      }));
      ctrl.setItems(many);
      flush();

      const allCmds = drainedBatches.flat();
      expect(allCmds).toHaveLength(4);
      expect(flushCount).toBe(4); // 3 between chunks + 1 trailing flush
      expect(allCmds[0]!.propId).toBe(CollectionViewWidget.propIds.itemsJson);
      expect(JSON.parse(allCmds[0]!.payloadText!)).toHaveLength(32);
      for (let i = 1; i < allCmds.length; i++) {
        expect(allCmds[i]!.propId).toBe(CollectionViewWidget.propIds.patchItemsJson);
      }
      const reconstructed: unknown[] = [...JSON.parse(allCmds[0]!.payloadText!)];
      for (let i = 1; i < allCmds.length; i++) {
        const patches = JSON.parse(allCmds[i]!.payloadText!) as Array<{ op: string; items: unknown[] }>;
        expect(patches).toHaveLength(1);
        expect(patches[0]!.op).toBe('append');
        reconstructed.push(...patches[0]!.items);
      }
      expect(reconstructed).toHaveLength(100);
      expect(ctrl.itemCount).toBe(100);

      // 2) Byte-budget chunking: 20 items x ~10 KB (~200 KB total) must chunk under 96 KB even with <= 32 items
      drainedBatches.length = 0;
      flushCount = 0;
      const bulky = Array.from({ length: 20 }, (_, i) => ({
        id: `big-${i}`,
        text: 'a'.repeat(10_000),
      }));
      ctrl.appendItems(bulky);
      flush();

      const appendCmds = drainedBatches.flat();
      expect(appendCmds.length).toBeGreaterThanOrEqual(3);
      expect(flushCount).toBe(appendCmds.length);
      for (const cmd of appendCmds) {
        expect(cmd.propId).toBe(CollectionViewWidget.propIds.patchItemsJson);
        expect(cmd.slabBytes!.byteLength).toBeLessThanOrEqual(96 * 1024);
      }
      expect(ctrl.itemCount).toBe(120);

      ctrl.destroy();
    });
  });
});
