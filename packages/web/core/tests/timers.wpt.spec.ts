import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearInterval,
  clearTimeout,
  queueMicrotask,
  setInterval,
  setTimeout,
  setTimerHost,
} from '../src/index.js';

describe('WPT: queueMicrotask & Timers', () => {
  afterEach(() => {
    setTimerHost(undefined);
    vi.useRealTimers();
  });

  it('executes queueMicrotask callbacks before macrotasks in FIFO order', async () => {
    const order: string[] = [];

    await new Promise<void>((resolve) => {
      setTimeout(() => {
        order.push('timeout');
        resolve();
      }, 0);

      queueMicrotask(() => order.push('micro-1'));
      queueMicrotask(() => order.push('micro-2'));
      order.push('sync');
    });

    expect(order).toEqual(['sync', 'micro-1', 'micro-2', 'timeout']);
  });

  it('supports setTimeout/clearTimeout and setInterval/clearInterval with forwarded args', () => {
    vi.useFakeTimers();

    const seen: unknown[] = [];
    const t1 = setTimeout((a, b) => seen.push([a, b]), 25, 'x', 42);
    const t2 = setTimeout(() => seen.push('cancelled'), 10);
    clearTimeout(t2);

    expect(t1).toBeGreaterThan(0);
    vi.advanceTimersByTime(30);
    expect(seen).toEqual([['x', 42]]);

    let ticks = 0;
    const interval = setInterval((step) => {
      ticks += Number(step);
    }, 10, 2);

    vi.advanceTimersByTime(35);
    clearInterval(interval);
    vi.advanceTimersByTime(50);
    expect(ticks).toBe(6);
  });
});
