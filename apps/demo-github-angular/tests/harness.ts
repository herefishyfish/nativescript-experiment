import { Opcode, WidgetOpcode } from '@ns-experiment/kernel';
import { CollectionViewWidget } from '@ns-experiment/widget-collection-view';
import {
  OP_WIDGET_BUTTON,
  type AndroidRuntimeBridge,
  type NsAngularNode,
} from '@nativescript/angular';

export interface MockAndroidHarness {
  readonly bridge: AndroidRuntimeBridge;
  readonly created: Map<number, number>;
  readonly frames: Map<number, { x: number; y: number; w: number; h: number }>;
  readonly widgetProps: Map<string, number>;
  readonly widgetStrings: Map<string, string>;
  readonly hostOps: Array<{ opcode: number; propId: number; nodeId: number; str?: string }>;
  readonly clickable: Map<number, boolean>;
  uiListener: {
    onNodeEvent(nodeId: number, eventName: string): void;
    onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
  } | null;
  backListener: { run(): void } | null;
  tap(nodeId: number): void;
  emitValue(nodeId: number, eventName: string, value: string): void;
  emitEvent(nodeId: number, eventName: string): void;
  pressBack(): boolean;
}

export function createMockAndroidHarness(widthDp = 412, heightDp = 860): MockAndroidHarness {
  const created = new Map<number, number>();
  const frames = new Map<number, { x: number; y: number; w: number; h: number }>();
  const widgetProps = new Map<string, number>();
  const widgetStrings = new Map<string, string>();
  const hostOps: Array<{ opcode: number; propId: number; nodeId: number; str?: string }> = [];
  const clickable = new Map<number, boolean>();

  const harness: MockAndroidHarness = {
    created,
    frames,
    widgetProps,
    widgetStrings,
    hostOps,
    clickable,
    uiListener: null,
    backListener: null,
    tap(nodeId: number) {
      harness.uiListener?.onNodeEvent(nodeId, 'tap');
    },
    emitValue(nodeId: number, eventName: string, value: string) {
      harness.uiListener?.onNodeValueEvent(nodeId, eventName, value);
    },
    emitEvent(nodeId: number, eventName: string) {
      harness.uiListener?.onNodeEvent(nodeId, eventName);
    },
    pressBack() {
      if (!harness.backListener) return false;
      harness.backListener.run();
      return true;
    },
    bridge: {
      installNapiBindings: () => false,
      attachRootContainer: () => ({}),
      setRootNodeId: () => {},
      createView(nodeId, widgetOpcode) {
        created.set(nodeId, widgetOpcode);
      },
      destroyView(nodeId) {
        created.delete(nodeId);
        frames.delete(nodeId);
        clickable.delete(nodeId);
      },
      attachChild: () => {},
      detachChild: () => {},
      applyFrame(nodeId, x, y, width, height) {
        frames.set(nodeId, { x, y, w: width, h: height });
      },
      dispatchHostOp(opcode, propId, nodeId) {
        hostOps.push({ opcode, propId, nodeId });
      },
      dispatchHostOpStr(opcode, propId, nodeId, value) {
        hostOps.push({ opcode, propId, nodeId, str: value });
      },
      onWidgetProp(opcode, nodeId, propId, arg0) {
        widgetProps.set(`${opcode}:${nodeId}:${propId}`, arg0);
      },
      onWidgetStringPropStr(opcode, nodeId, propId, value) {
        widgetStrings.set(`${opcode}:${nodeId}:${propId}`, value);
      },
      verifyRenderedTree: () => created.size > 0,
      snapshotStateJson: () => JSON.stringify({ nodeCount: created.size }),
      emitVerificationLog: () => {},
      getDensity: () => 2.625,
      getViewportWidthDp: () => widthDp,
      getViewportHeightDp: () => heightDp,
      setUiEventListener(listener) {
        harness.uiListener =
          (listener as {
            onNodeEvent(nodeId: number, eventName: string): void;
            onNodeValueEvent(nodeId: number, eventName: string, value: string): void;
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

export function findByTestId(root: NsAngularNode, testId: string): NsAngularNode | null {
  const walk = (node: NsAngularNode): NsAngularNode | null => {
    if (node.attributes.get('testId') === testId || node.attributes.get('testID') === testId) {
      return node;
    }
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    return null;
  };
  return walk(root);
}

export function findClickableByText(root: NsAngularNode, text: string): NsAngularNode | null {
  const hasText = (node: NsAngularNode): boolean => {
    if (node.value.includes(text)) return true;
    for (const child of node.children) {
      if (hasText(child)) return true;
    }
    return false;
  };

  const walk = (node: NsAngularNode): NsAngularNode | null => {
    for (const child of node.children) {
      const found = walk(child);
      if (found) return found;
    }
    if ((node.listeners.get('tap')?.size ?? 0) > 0 && hasText(node)) {
      return node;
    }
    return null;
  };
  return walk(root);
}

export function collectAllTexts(root: NsAngularNode): string[] {
  const out: string[] = [];
  const walk = (node: NsAngularNode): void => {
    if (
      (node.opcode === WidgetOpcode.TEXT || node.opcode === OP_WIDGET_BUTTON) &&
      node.kind === 'element' &&
      node.value
    ) {
      out.push(node.value);
    }
    for (const child of node.children) walk(child);
  };
  walk(root);
  return out;
}

export function collectImageSources(mock: MockAndroidHarness): string[] {
  const out: string[] = [];
  for (const [key, val] of mock.widgetStrings.entries()) {
    if (key.startsWith(`${WidgetOpcode.IMAGE}:`) && key.endsWith(':1')) {
      out.push(val);
    }
  }
  return out;
}

export function findCollectionViewPayload(
  mock: MockAndroidHarness,
): { nodeId: number; templates: unknown[]; items: Array<Record<string, unknown>> } | null {
  const templatesPropId = CollectionViewWidget.propIds.templatesJson;
  const itemsPropId = CollectionViewWidget.propIds.itemsJson;
  const byNode = new Map<number, { itemsRaw?: string; templatesRaw?: string }>();

  for (const [key, val] of mock.widgetStrings.entries()) {
    const [opStr, idStr, propStr] = key.split(':');
    if (Number(opStr) !== WidgetOpcode.DYNAMIC) continue;
    const nodeId = Number(idStr);
    const propId = Number(propStr);
    if (propId !== itemsPropId && propId !== templatesPropId) continue;
    const entry = byNode.get(nodeId) ?? {};
    if (propId === itemsPropId) entry.itemsRaw = val;
    if (propId === templatesPropId) entry.templatesRaw = val;
    byNode.set(nodeId, entry);
  }

  let foundNodeId: number | null = null;
  let itemsRaw: string | null = null;
  let templatesRaw: string | null = null;

  for (const [nodeId, entry] of byNode.entries()) {
    if (!entry.itemsRaw || !entry.templatesRaw) continue;
    foundNodeId = nodeId;
    itemsRaw = entry.itemsRaw;
    templatesRaw = entry.templatesRaw;
  }

  if (foundNodeId === null || !itemsRaw) return null;
  return {
    nodeId: foundNodeId,
    templates: templatesRaw ? (JSON.parse(templatesRaw) as unknown[]) : [],
    items: JSON.parse(itemsRaw) as Array<Record<string, unknown>>,
  };
}

export async function settle(appRef: { tick(): void }): Promise<void> {
  await Promise.resolve();
  await new Promise((r) => setTimeout(r, 0));
  appRef.tick();
  await Promise.resolve();
  appRef.tick();
}

export function mockJsonResponse(
  url: string,
  body: unknown,
  opts: { status?: number; statusText?: string; headers?: Record<string, string> } = {},
): Response {
  const status = opts.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: opts.statusText ?? (status === 201 ? 'Created' : status === 200 ? 'OK' : 'Error'),
    url,
    headers: new Headers(opts.headers ?? {}),
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  } as unknown as Response;
}

export { Opcode, WidgetOpcode };
