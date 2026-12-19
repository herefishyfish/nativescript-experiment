import { afterEach, describe, expect, it } from 'vitest';
import { CommandRingReader, decodeSlabUtf8, type DecodedCommand } from '@ns-experiment/kernel';
import {
  BACKEND_STANDARD,
  FlexboxLayout,
  GestureTypes,
  GridLayout,
  ItemSpec,
  Label,
  ProxyViewContainer,
  ScrollView,
  StackLayout,
  StandardKernelOpcode,
  StandardSabRing,
  StandardSabSession,
  StandardWidgetProp,
  createAndroidNativeViewBridge,
  flushStandardSab,
  installNativeViewBridge,
  installStandardSabSession,
  mountAndroidStandardRoot,
  type AndroidHostedViewRuntime,
} from '../src/index.js';

interface RecordedCmd extends DecodedCommand {
  readonly text?: string;
}

function createCoalescingHarness() {
  const ring = StandardSabRing.create({
    capacity: 16384,
    slabCapacity: 128 * 1024,
  });
  const reader = CommandRingReader.attach(ring.buffer as SharedArrayBuffer);

  const commands: RecordedCmd[] = [];
  let flushCount = 0;
  let nextHostedHandle = 1;
  const getNativeViewCalls: number[] = [];
  const requestNodeLayoutCalls: number[] = [];
  const isLayoutValidCalls: number[] = [];
  const layoutValidMap = new Map<number, boolean>();

  const hostContext = {
    kind: 'MockAndroidActivity',
    getResources: () => ({
      getDisplayMetrics: () => ({ density: 2 }),
    }),
  };

  const runtime: AndroidHostedViewRuntime & {
    isLayoutValid(nodeId: number): boolean;
    requestNodeLayout(nodeId: number): void;
  } = {
    getHostContext() {
      return hostContext;
    },
    registerHostedView() {
      return nextHostedHandle++;
    },
    getNativeView(nodeId: number) {
      getNativeViewCalls.push(nodeId);
      return { nodeId, kind: `AndroidView#${nodeId}` };
    },
    hasBackend(id: number) {
      return id === BACKEND_STANDARD;
    },
    getRegisteredBackendNames() {
      return ['standard'];
    },
    isLayoutValid(nodeId: number) {
      isLayoutValidCalls.push(nodeId);
      return layoutValidMap.get(nodeId) ?? true;
    },
    requestNodeLayout(nodeId: number) {
      requestNodeLayoutCalls.push(nodeId);
      layoutValidMap.set(nodeId, false);
    },
  };

  const session = new StandardSabSession({
    ring,
    provider: runtime,
    transport: {
      flush() {
        flushCount++;
        return reader.drain((cmd) => {
          const text = cmd.slabBytes ? decodeSlabUtf8(cmd.slabBytes) : undefined;
          commands.push(text !== undefined ? { ...cmd, text } : { ...cmd });
        });
      },
      getRect() {
        return { x: 0, y: 0, width: 100, height: 24 };
      },
    },
  });

  installNativeViewBridge(createAndroidNativeViewBridge(runtime));
  installStandardSabSession(session);

  return {
    session,
    runtime,
    commands,
    getNativeViewCalls,
    requestNodeLayoutCalls,
    isLayoutValidCalls,
    layoutValidMap,
    get flushCount() {
      return flushCount;
    },
  };
}

function makeTile(index: number): StackLayout {
  const box = new StackLayout();
  box.width = 88;
  box.margin = 4;
  box.padding = 8;
  box.backgroundColor = '#E8F0FE';
  box.borderRadius = 8;

  const title = new Label();
  title.text = `Tile ${index}`;
  title.fontSize = 14;
  title.color = '#111827';
  title.fontWeight = 'bold';

  const subtitle = new Label();
  subtitle.text = `Subtitle ${index}`;
  subtitle.fontSize = 12;
  subtitle.color = '#6B7280';

  box.addChild(title);
  box.addChild(subtitle);
  return box;
}

describe('Standard SAB flush coalescing', () => {
  afterEach(() => {
    installStandardSabSession(null);
    installNativeViewBridge(null);
  });

  it('mounts a full multi-level subtree in exactly 1 flush with 0 proxy materializations', () => {
    const h = createCoalescingHarness();

    const scroll = new ScrollView();
    const container = new FlexboxLayout();
    container.flexDirection = 'row';
    container.flexWrap = 'wrap';
    container.padding = 4;
    for (let i = 0; i < 60; i++) {
      container.addChild(makeTile(i));
    }
    scroll.content = container;

    mountAndroidStandardRoot(scroll, h.runtime);

    expect(h.flushCount).toBe(1);
    expect(h.session.flushCount).toBe(1);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);
    expect(h.session.pendingCommands).toBe(0);
  });

  it('coalesces a batch of 100 insertChild calls into a mounted parent into 1 flush (not 100)', async () => {
    const h = createCoalescingHarness();

    const container = new FlexboxLayout();
    container.flexDirection = 'row';
    container.flexWrap = 'wrap';
    for (let i = 0; i < 20; i++) {
      container.addChild(makeTile(i));
    }
    mountAndroidStandardRoot(container, h.runtime);
    expect(h.flushCount).toBe(1);

    const inserted: StackLayout[] = [];
    for (let i = 0; i < 100; i++) {
      const tile = makeTile(1000 + i);
      inserted.push(tile);
      container.insertChild(tile, i);
    }

    // ZERO mid-loop synchronous flushes!
    expect(h.flushCount).toBe(1);
    expect(h.session.pendingCommands).toBeGreaterThan(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    // Explicit flush drains all 100 inserted subtrees in 1 single batch
    flushStandardSab();
    expect(h.flushCount).toBe(2);
    expect(h.session.flushCount).toBe(2);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    // Scheduled microtask is now a no-op (no extra flush)
    await Promise.resolve();
    expect(h.flushCount).toBe(2);
  });

  it('coalesces a batch of 100 addChild calls via microtask into 1 flush with 0 proxies', async () => {
    const h = createCoalescingHarness();

    const container = new StackLayout();
    mountAndroidStandardRoot(container, h.runtime);
    expect(h.flushCount).toBe(1);

    for (let i = 0; i < 100; i++) {
      container.addChild(makeTile(i));
    }

    expect(h.flushCount).toBe(1);
    expect(h.session.pendingCommands).toBeGreaterThan(0);

    await Promise.resolve();
    expect(h.flushCount).toBe(2);
    expect(h.session.flushCount).toBe(2);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);
  });

  it('coalesces 100 removeChild calls, relayout-style, and relayout-resize into 1 flush each with 0 proxies', async () => {
    const h = createCoalescingHarness();

    const outer = new StackLayout();
    const frame = new StackLayout();
    frame.width = '100%';

    const innerNodes: StackLayout[] = [];
    for (let i = 0; i < 100; i++) {
      const row = makeTile(i);
      innerNodes.push(row);
      frame.addChild(row);
    }
    outer.addChild(frame);

    mountAndroidStandardRoot(outer, h.runtime);
    expect(h.flushCount).toBe(1);

    // 1. relayout-resize: width % update -> 1 coalesced flush, 0 proxies
    frame.width = '80%';
    expect(h.flushCount).toBe(1);
    flushStandardSab();
    expect(h.flushCount).toBe(2);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    // 2. relayout-style: mutate padding & borderColor on all 100 nodes -> 1 coalesced flush, 0 proxies
    for (let i = 0; i < innerNodes.length; i++) {
      innerNodes[i]!.padding = 4;
      innerNodes[i]!.borderColor = '#2563EB';
    }
    expect(h.flushCount).toBe(2);
    flushStandardSab();
    expect(h.flushCount).toBe(3);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    // 3. batch removeChild of all 100 children -> 1 coalesced flush, 0 proxies
    for (let i = 0; i < innerNodes.length; i++) {
      frame.removeChild(innerNodes[i]!);
    }
    expect(h.flushCount).toBe(3);
    expect(h.session.pendingCommands).toBeGreaterThan(0);
    flushStandardSab();
    expect(h.flushCount).toBe(4);
    expect(h.session.flushCount).toBe(4);
    expect(h.getNativeViewCalls).toHaveLength(0);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    await Promise.resolve();
    expect(h.flushCount).toBe(4);
  });

  it('defers and deduplicates requestNodeLayout while commands are pending, while preserving standalone requestLayout()', () => {
    const h = createCoalescingHarness();

    const grid = new GridLayout();
    grid.columns = '*';
    grid.rows = 'auto';
    const child = new Label();
    child.text = 'Initial';
    grid.addChild(child);

    mountAndroidStandardRoot(grid, h.runtime);
    expect(h.flushCount).toBe(1);

    // Standalone requestLayout() when ring is idle forwards immediately (0 flushes) so isLayoutValid flips false
    h.layoutValidMap.set(child._sabNodeId, true);
    expect(child.isLayoutValid).toBe(true);
    child.requestLayout();
    expect(h.flushCount).toBe(1);
    expect(h.requestNodeLayoutCalls).toEqual([child._sabNodeId]);
    expect(child.isLayoutValid).toBe(false);

    // Reset tracking for mid-batch test
    h.requestNodeLayoutCalls.length = 0;
    h.layoutValidMap.set(grid._sabNodeId, true);

    // Adding 10 rows to a mounted GridLayout calls grid.requestLayout() 10 times:
    // MUST NOT flush 10 times; MUST coalesce into 1 flush + 1 deduplicated requestNodeLayout!
    for (let i = 0; i < 10; i++) {
      grid.addRow(new ItemSpec(1, 'auto'));
    }
    expect(h.flushCount).toBe(1);
    expect(h.requestNodeLayoutCalls).toHaveLength(0);

    // Reading isLayoutValid acts as a read barrier: flushes once, drains deduplicated requestNodeLayout, returns false
    expect(grid.isLayoutValid).toBe(false);
    expect(h.flushCount).toBe(2);
    expect(h.requestNodeLayoutCalls).toEqual([grid._sabNodeId]);
    expect(h.getNativeViewCalls).toHaveLength(0);
  });

  it('preserves ProxyViewContainer JS invalidation on structural insert/remove and re-syncs SAB tap gestures on remount', () => {
    const h = createCoalescingHarness();

    const root = new StackLayout();
    const proxy = new ProxyViewContainer();
    const proxiedChild = new Label();
    proxiedChild.text = 'In proxy';
    proxy.addChild(proxiedChild);
    root.addChild(proxy);

    const tapped = new Label();
    tapped.text = 'Tap me';
    tapped.on(GestureTypes.tap, () => {});
    root.addChild(tapped);

    mountAndroidStandardRoot(root, h.runtime);
    expect(h.flushCount).toBe(1);
    expect(
      h.commands.some(
        (c) =>
          c.nodeId === tapped._sabNodeId &&
          c.propId === StandardWidgetProp.TAP_ENABLED &&
          c.arg0 === 1,
      ),
    ).toBe(true);

    // Structural addChild on pure-SAB StackLayout invalidates JS _isLayoutValid without flushing
    root.isLayoutValid = true;
    const extra = new Label();
    extra.text = 'Extra';
    root.addChild(extra);
    expect(h.flushCount).toBe(1);
    expect(root._isLayoutValid).toBe(false);

    // Child property write bubbles JS invalidation through ProxyViewContainer to root without flushing
    root.isLayoutValid = true;
    proxy.isLayoutValid = true;
    proxiedChild.isLayoutValid = true;
    proxiedChild.width = 180;
    expect(h.flushCount).toBe(1);
    expect(proxiedChild._isLayoutValid).toBe(false);
    expect(proxy.isLayoutValid).toBe(false);
    expect(root._isLayoutValid).toBe(false);
    flushStandardSab();
    expect(h.flushCount).toBe(2);

    // Remove and re-add the tapped label: SAB TAP_ENABLED=1 must re-emit on the new SAB nodeId
    h.commands.length = 0;
    root.removeChild(tapped);
    root.addChild(tapped);
    expect(h.flushCount).toBe(2);
    flushStandardSab();
    expect(h.flushCount).toBe(3);
    expect(
      h.commands.some(
        (c) =>
          c.opcode !== StandardKernelOpcode.DESTROY_NODE &&
          c.nodeId === tapped._sabNodeId &&
          c.propId === StandardWidgetProp.TAP_ENABLED &&
          c.arg0 === 1,
      ),
    ).toBe(true);
    expect(h.getNativeViewCalls).toHaveLength(0);
  });
});
