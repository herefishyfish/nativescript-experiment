import { describe, expect, it } from 'vitest';
import {
  JsKernelBackend,
  WidgetOpcode,
  createKernel,
  decodeSlabUtf8,
  type NodeId,
} from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { createNsReactHostConfig } from '../src/index.js';

describe('@ns-experiment/react Custom Reconciler HostConfig', () => {
  it('handles fiber mount, diffProps/commitUpdate, commitTextUpdate, removeChild, and layout flush', () => {
    const texts = new Map<NodeId, string>();
    const mason = createMasonLayoutEngine();
    const kernel = createKernel({
      layout: mason,
      widgets: new Map([
        [
          WidgetOpcode.TEXT,
          (id, propId, _arg0, _arg1, slab) => {
            if (propId === 1 && slab) texts.set(id, decodeSlabUtf8(slab));
          },
        ],
      ]),
    });

    const host = createNsReactHostConfig(kernel);
    expect(host.supportsMutation).toBe(true);

    const container = host.createContainer({ width: 400, height: 300 });
    host.setProp(container.root, 'style', { flexDirection: 'row', padding: 10, gap: 10 });

    const boxA = host.createInstance('view', { width: 100, height: 50, backgroundColor: '#112233' });
    const boxB = host.createInstance('view', { flexGrow: 1, height: 50 });
    const textNode = host.createTextInstance('Initial');

    host.appendInitialChild(boxB, textNode);
    host.appendChildToContainer(container, boxA);
    host.appendChildToContainer(container, boxB);
    host.resetAfterCommit(container);

    expect(kernel.getBoundingClientRect(boxA.id)).toEqual({ x: 10, y: 10, width: 100, height: 50 });
    expect(kernel.getBoundingClientRect(boxB.id)).toEqual({ x: 120, y: 10, width: 270, height: 50 });
    expect(texts.get(textNode.id)).toBe('Initial');

    // Fiber update cycle: diffProps diffs only changed props and React 19 commitUpdate applies them directly
    const payload = host.diffProps(
      'view',
      { width: 100, height: 50, backgroundColor: '#112233' },
      { width: 150, height: 50, backgroundColor: '#112233' },
    );
    expect(payload).toEqual([['width', 150]]);
    host.commitUpdate(
      boxA,
      'view',
      { width: 100, height: 50, backgroundColor: '#112233' },
      { width: 150, height: 50, backgroundColor: '#112233' },
    );
    host.commitTextUpdate(textNode, 'Initial', 'Updated');
    host.resetAfterCommit(container);

    expect(kernel.getBoundingClientRect(boxA.id)).toEqual({ x: 10, y: 10, width: 150, height: 50 });
    expect(kernel.getBoundingClientRect(boxB.id)).toEqual({ x: 170, y: 10, width: 220, height: 50 });
    expect(texts.get(textNode.id)).toBe('Updated');

    // Remove child destroys kernel node
    host.removeChildFromContainer(container, boxA);
    host.resetAfterCommit(container);
    const backend = kernel.backend as JsKernelBackend;
    expect(backend.hasNode(boxA.id)).toBe(false);
    expect(backend.getChildren(container.root.id)).toEqual([boxB.id]);
  });
});
