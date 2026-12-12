import { describe, expect, it } from 'vitest';
import { createKernel } from '@ns-experiment/kernel';
import { createMasonLayoutEngine } from '@ns-experiment/layout-mason';
import { View } from '../src/index.js';

describe('compat geometry read barrier', () => {
  it('getMeasuredWidth applies queued commands before reading instead of returning a stale frame', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    const root = new View();
    root.width = 300;
    root.height = 200;
    const child = new View();
    child.width = 80;
    child.height = 40;
    root.addChild(child);
    root.mount(kernel);
    root.layout(0, 0, 300, 200);
    expect(child.getMeasuredWidth()).toBe(80);

    // Legacy pattern: write a property, queue a layout pass, then read synchronously.
    child.width = 120;
    kernel.computeLayout(root.nodeId as never, 300, 200);
    expect(kernel.ring.available).toBeGreaterThan(0);

    expect(child.getMeasuredWidth()).toBe(120);
    expect(kernel.ring.available).toBe(0);

    root.unmount();
    kernel.destroy();
  });

  it('does not flush when nothing is pending', () => {
    const kernel = createKernel({ layout: createMasonLayoutEngine() });
    let flushes = 0;
    const original = kernel.flush.bind(kernel);
    kernel.flush = () => {
      flushes++;
      return original();
    };
    const root = new View();
    root.width = 100;
    root.height = 100;
    root.mount(kernel);
    root.layout(0, 0, 100, 100);
    const before = flushes;
    root.getMeasuredWidth();
    root.getMeasuredHeight();
    expect(flushes).toBe(before);
    root.unmount();
    kernel.destroy();
  });
});
