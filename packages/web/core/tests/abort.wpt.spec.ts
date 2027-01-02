import { afterEach, describe, expect, it, vi } from 'vitest';
import { AbortController, AbortSignal, DOMException } from '../src/index.js';

describe('WPT: AbortController & AbortSignal', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('aborts signal once with default AbortError or custom reason and fires abort event', () => {
    const controller = new AbortController();
    const { signal } = controller;

    expect(signal.aborted).toBe(false);
    expect(signal.reason).toBeUndefined();
    expect(() => signal.throwIfAborted()).not.toThrow();

    const events: string[] = [];
    signal.onabort = () => events.push('onabort');
    signal.addEventListener('abort', () => events.push('listener'));

    controller.abort();
    controller.abort('second-ignored');

    expect(signal.aborted).toBe(true);
    expect(signal.reason).toBeInstanceOf(DOMException);
    expect((signal.reason as DOMException).name).toBe('AbortError');
    expect(events).toEqual(['onabort', 'listener']);
    expect(() => signal.throwIfAborted()).toThrowError(DOMException);
  });

  it('supports AbortSignal.abort(reason) and AbortSignal.timeout(ms)', () => {
    vi.useFakeTimers();

    const preAborted = AbortSignal.abort('custom-reason');
    expect(preAborted.aborted).toBe(true);
    expect(preAborted.reason).toBe('custom-reason');
    expect(() => preAborted.throwIfAborted()).toThrow('custom-reason');

    const timed = AbortSignal.timeout(100);
    let fired = false;
    timed.addEventListener('abort', () => {
      fired = true;
    });
    expect(timed.aborted).toBe(false);

    vi.advanceTimersByTime(99);
    expect(timed.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(timed.aborted).toBe(true);
    expect(fired).toBe(true);
    expect(timed.reason).toBeInstanceOf(DOMException);
    expect((timed.reason as DOMException).name).toBe('TimeoutError');
  });

  it('supports AbortSignal.any() with live and pre-aborted signals', () => {
    const c1 = new AbortController();
    const c2 = new AbortController();
    const combined = AbortSignal.any([c1.signal, c2.signal]);

    let firedCount = 0;
    combined.addEventListener('abort', () => {
      firedCount++;
    });

    c2.abort('c2-cancelled');
    c1.abort('c1-cancelled');

    expect(combined.aborted).toBe(true);
    expect(combined.reason).toBe('c2-cancelled');
    expect(firedCount).toBe(1);

    const immediate = AbortSignal.any([c1.signal, AbortSignal.abort('r2')]);
    expect(immediate.aborted).toBe(true);
    expect(immediate.reason).toBe('c1-cancelled');
  });
});
