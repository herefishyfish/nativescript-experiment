import { expect } from 'vitest';
import { A11yProp, Opcode, WidgetOpcode } from '@ns-experiment/kernel';
import {
  NsXmlElement,
  OP_WIDGET_BUTTON,
  OP_WIDGET_SCROLL,
  type AndroidRuntimeBridge,
} from '@ns-experiment/xml';
import { VERIFY_TAG } from '../src/app.js';

export interface FrameRect {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface WidgetPropRecord {
  readonly opcode: number;
  readonly nodeId: number;
  readonly propId: number;
  readonly arg0: number;
  readonly arg1: number;
}

export interface HostOpRecord {
  readonly opcode: number;
  readonly propId: number;
  readonly nodeId: number;
  readonly arg0: number;
  readonly arg1: number;
}

export interface HostStrOpRecord {
  readonly opcode: number;
  readonly propId: number;
  readonly nodeId: number;
  readonly value: string;
}

export interface DetachedChildRecord {
  readonly parentId: number;
  readonly childId: number;
}

export interface LayoutSnapshotEntry {
  readonly opcode: number;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export interface MockAndroidHarness {
  readonly bridge: AndroidRuntimeBridge;
  readonly created: Map<number, number>;
  readonly createdFlags: Map<number, number>;
  readonly children: Map<number, number[]>;
  readonly detached: DetachedChildRecord[];
  readonly frames: Map<number, FrameRect>;
  readonly strings: Map<string, string>;
  readonly widgetProps: Map<string, { arg0: number; arg1: number }>;
  readonly widgetPropLog: WidgetPropRecord[];
  readonly hostOps: HostOpRecord[];
  readonly hostStrOps: HostStrOpRecord[];
  readonly a11yI32: Map<string, number>;
  readonly a11yStrings: Map<string, string>;
  readonly clickable: Map<number, boolean>;
  readonly logs: string[];
  uiListener: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent?(nodeId: number, eventName: string, value: string): void;
  } | null;
  viewportListener: { onViewportChanged(w: number, h: number): void } | null;
  backListener: { run(): void } | null;
  tap(nodeId: number): void;
  pressBack(): boolean;
  resize(widthDp: number, heightDp: number): void;
}

export function createMockAndroidHarness(widthDp = 412, heightDp = 860): MockAndroidHarness {
  const created = new Map<number, number>();
  const createdFlags = new Map<number, number>();
  const children = new Map<number, number[]>();
  const detached: DetachedChildRecord[] = [];
  const frames = new Map<number, FrameRect>();
  const strings = new Map<string, string>();
  const widgetProps = new Map<string, { arg0: number; arg1: number }>();
  const widgetPropLog: WidgetPropRecord[] = [];
  const hostOps: HostOpRecord[] = [];
  const hostStrOps: HostStrOpRecord[] = [];
  const a11yI32 = new Map<string, number>();
  const a11yStrings = new Map<string, string>();
  const clickable = new Map<number, boolean>();
  const logs: string[] = [];

  const harness: MockAndroidHarness = {
    created,
    createdFlags,
    children,
    detached,
    frames,
    strings,
    widgetProps,
    widgetPropLog,
    hostOps,
    hostStrOps,
    a11yI32,
    a11yStrings,
    clickable,
    logs,
    uiListener: null,
    viewportListener: null,
    backListener: null,
    tap(nodeId: number) {
      if (!clickable.get(nodeId)) {
        throw new Error(`Node ${nodeId} is not marked clickable via setNodeClickable`);
      }
      harness.uiListener?.onNodeEvent(nodeId, 'tap');
    },
    pressBack() {
      if (!harness.backListener) return false;
      harness.backListener.run();
      return true;
    },
    resize(w: number, h: number) {
      harness.viewportListener?.onViewportChanged(w, h);
    },
    bridge: {
      installNapiBindings: () => true,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      createView(nodeId, widgetOpcode, flags) {
        created.set(nodeId, widgetOpcode);
        createdFlags.set(nodeId, flags);
        if (!children.has(nodeId)) {
          children.set(nodeId, []);
        }
      },
      destroyView(nodeId) {
        created.delete(nodeId);
        createdFlags.delete(nodeId);
        children.delete(nodeId);
        frames.delete(nodeId);
        clickable.delete(nodeId);
      },
      attachChild(parentId, childId, index) {
        let list = children.get(parentId);
        if (!list) {
          list = [];
          children.set(parentId, list);
        }
        const existingIdx = list.indexOf(childId);
        if (existingIdx !== -1) list.splice(existingIdx, 1);
        const clamped = Math.max(0, Math.min(index, list.length));
        list.splice(clamped, 0, childId);
      },
      detachChild(parentId, childId) {
        detached.push({ parentId, childId });
        const list = children.get(parentId);
        if (!list) return;
        const idx = list.indexOf(childId);
        if (idx !== -1) list.splice(idx, 1);
      },
      applyFrame(nodeId, x, y, width, height) {
        frames.set(nodeId, { x, y, w: width, h: height });
      },
      dispatchHostOp(opcode, propId, nodeId, arg0, arg1) {
        hostOps.push({ opcode, propId, nodeId, arg0, arg1 });
        if (opcode === Opcode.HOST_SET_A11Y_I32) {
          a11yI32.set(`${nodeId}:${propId}`, arg0);
        }
      },
      dispatchHostOpStr(opcode, propId, nodeId, value) {
        hostStrOps.push({ opcode, propId, nodeId, value });
        if (opcode === Opcode.HOST_SET_A11Y_STR) {
          a11yStrings.set(`${nodeId}:${propId}`, value);
        }
      },
      onWidgetProp(opcode, nodeId, propId, arg0, arg1) {
        widgetProps.set(`${opcode}:${nodeId}:${propId}`, { arg0, arg1 });
        widgetPropLog.push({ opcode, nodeId, propId, arg0, arg1 });
      },
      onWidgetStringPropStr(opcode, nodeId, propId, value) {
        strings.set(`${opcode}:${nodeId}:${propId}`, value);
      },
      verifyRenderedTree() {
        let hasView = false;
        let hasText = false;
        let hasImage = false;
        for (const [id, opcode] of created.entries()) {
          const rect = frames.get(id);
          if (!rect || rect.w <= 0 || rect.h <= 0) continue;
          if (opcode === WidgetOpcode.VIEW || opcode === OP_WIDGET_SCROLL) hasView = true;
          if (opcode === WidgetOpcode.TEXT || opcode === OP_WIDGET_BUTTON) hasText = true;
          if (opcode === WidgetOpcode.IMAGE) hasImage = true;
        }
        return hasView && hasText && (hasImage || created.size > 3);
      },
      snapshotStateJson() {
        const nodes = [...created.entries()].map(([id, opcode]) => ({
          id,
          opcode: `0x${opcode.toString(16).toUpperCase()}`,
          text:
            strings.get(`${WidgetOpcode.TEXT}:${id}:1`) ??
            strings.get(`${OP_WIDGET_BUTTON}:${id}:1`) ??
            null,
          src: strings.get(`${WidgetOpcode.IMAGE}:${id}:1`) ?? null,
        }));
        return JSON.stringify({ nodeCount: created.size, nodes });
      },
      emitVerificationLog(tag = VERIFY_TAG) {
        logs.push(`[${tag}] PASS native_render_tree nodes=${created.size}`);
      },
      getDensity: () => 2.625,
      getViewportWidthDp: () => widthDp,
      getViewportHeightDp: () => heightDp,
      setViewportListener(listener) {
        harness.viewportListener =
          (listener as { onViewportChanged(w: number, h: number): void } | null) ?? null;
      },
      setUiEventListener(listener) {
        harness.uiListener =
          (listener as {
            onNodeEvent(nodeId: number, eventName: string): void;
            onNodeValueEvent?(nodeId: number, eventName: string, value: string): void;
          } | null) ?? null;
      },
      setNodeClickable(nodeId, isClickable) {
        clickable.set(nodeId, isClickable);
      },
      setBackPressListener(listener) {
        harness.backListener = (listener as { run(): void } | null) ?? null;
      },
      dispatchBackPressed() {
        return harness.pressBack();
      },
    },
  };

  return harness;
}

/** Finds the nearest clickable element whose subtree contains text matching `matcher`. */
export function findClickableByText(
  root: NsXmlElement,
  matcher: string | RegExp,
): NsXmlElement | null {
  const matchesText = (node: NsXmlElement): boolean => {
    if (typeof matcher === 'string') {
      if (node.text.includes(matcher)) return true;
    } else if (matcher.test(node.text)) {
      return true;
    }
    for (const child of node.children) {
      if (matchesText(child)) return true;
    }
    return false;
  };

  const walk = (node: NsXmlElement): NsXmlElement | null => {
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    const isClickable =
      (node.listeners.get('tap')?.size ?? 0) > 0 ||
      (node.listeners.get('click')?.size ?? 0) > 0;
    if (isClickable && matchesText(node)) {
      return node;
    }
    return null;
  };
  return walk(root);
}

/** Finds a nodeId by its `A11yProp.IDENTIFIER` (`testId`). */
export function findNodeIdByTestId(mock: MockAndroidHarness, testId: string): number | null {
  for (const [key, val] of mock.a11yStrings.entries()) {
    if (val !== testId) continue;
    const [rawId, rawProp] = key.split(':');
    const id = Number(rawId);
    const prop = Number(rawProp);
    if (prop === A11yProp.IDENTIFIER && mock.created.has(id)) {
      return id;
    }
  }
  return null;
}

export function collectAllTexts(root: NsXmlElement): string[] {
  const out: string[] = [];
  const walk = (node: NsXmlElement): void => {
    if (
      (node.opcode === WidgetOpcode.TEXT || node.opcode === OP_WIDGET_BUTTON) &&
      node.text
    ) {
      out.push(node.text);
    }
    for (const child of node.children) {
      walk(child);
    }
  };
  walk(root);
  return out;
}

export function getAbsoluteRect(mock: MockAndroidHarness, nodeId: number): FrameRect {
  const parentByChild = new Map<number, number>();
  for (const [parentId, kids] of mock.children.entries()) {
    for (const kidId of kids) {
      parentByChild.set(kidId, parentId);
    }
  }
  const own = mock.frames.get(nodeId) ?? { x: 0, y: 0, w: 0, h: 0 };
  let x = own.x;
  let y = own.y;
  let cur = parentByChild.get(nodeId);
  while (cur !== undefined) {
    const pr = mock.frames.get(cur);
    if (pr) {
      x += pr.x;
      y += pr.y;
    }
    cur = parentByChild.get(cur);
  }
  return { x, y, w: own.w, h: own.h };
}

export function rectsOverlap(a: FrameRect, b: FrameRect, epsilon = 0.5): boolean {
  if (a.w <= epsilon || a.h <= epsilon || b.w <= epsilon || b.h <= epsilon) {
    return false;
  }
  return (
    a.x + a.w > b.x + epsilon &&
    b.x + b.w > a.x + epsilon &&
    a.y + a.h > b.y + epsilon &&
    b.y + b.h > a.y + epsilon
  );
}

export function assertAllVisibleTextsHavePositiveBounds(
  mock: MockAndroidHarness,
  screenName: string,
  allowZeroCount = 0,
): void {
  const zeroTexts: Array<{ id: number; opcode: number; text: string | undefined; rect: unknown }> =
    [];
  for (const [id, opcode] of mock.created.entries()) {
    if (opcode !== WidgetOpcode.TEXT && opcode !== OP_WIDGET_BUTTON) continue;
    const rect = mock.frames.get(id);
    if (!rect || rect.w <= 0 || rect.h <= 0) {
      zeroTexts.push({
        id,
        opcode,
        text: mock.strings.get(`${opcode}:${id}:1`),
        rect,
      });
    }
  }
  expect(
    zeroTexts.length,
    `${screenName} had zero-sized text/button nodes: ${JSON.stringify(zeroTexts)}`,
  ).toBeLessThanOrEqual(allowZeroCount);
}

export function assertNonOverlappingSiblingsRecursive(
  mock: MockAndroidHarness,
  rootNodeId: number,
  screenName: string,
): void {
  const overlaps: Array<{
    parentId: number;
    childA: { id: number; rect: FrameRect };
    childB: { id: number; rect: FrameRect };
  }> = [];

  const visit = (nodeId: number): void => {
    const kids = mock.children.get(nodeId) ?? [];
    const visibleKids: Array<{ id: number; rect: FrameRect }> = [];
    for (const kidId of kids) {
      if (!mock.created.has(kidId)) continue;
      const r = mock.frames.get(kidId);
      if (r && r.w > 0.5 && r.h > 0.5) {
        visibleKids.push({ id: kidId, rect: r });
      }
      visit(kidId);
    }

    for (let i = 0; i < visibleKids.length; i++) {
      for (let j = i + 1; j < visibleKids.length; j++) {
        const a = visibleKids[i]!;
        const b = visibleKids[j]!;
        if (rectsOverlap(a.rect, b.rect)) {
          overlaps.push({ parentId: nodeId, childA: a, childB: b });
        }
      }
    }
  };

  visit(rootNodeId);
  expect(
    overlaps,
    `${screenName} had overlapping sibling rects: ${JSON.stringify(overlaps.slice(0, 5))}`,
  ).toEqual([]);
}

export function captureLayoutSnapshot(
  mock: MockAndroidHarness,
  rootNodeId: number,
): LayoutSnapshotEntry[] {
  const out: LayoutSnapshotEntry[] = [];
  const walk = (id: number): void => {
    const opcode = mock.created.get(id);
    if (opcode === undefined) return;
    const r = mock.frames.get(id) ?? { x: 0, y: 0, w: 0, h: 0 };
    out.push({
      opcode,
      x: Math.round(r.x * 100) / 100,
      y: Math.round(r.y * 100) / 100,
      w: Math.round(r.w * 100) / 100,
      h: Math.round(r.h * 100) / 100,
    });
    for (const kid of mock.children.get(id) ?? []) {
      walk(kid);
    }
  };
  walk(rootNodeId);
  return out;
}

export async function settle(): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  await Promise.resolve();
}
